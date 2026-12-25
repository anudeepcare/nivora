import { account, failure, privateJson, HttpError, limit } from "@/lib/server";
import { accessDb, exactOwner, accessEnabled } from "@/lib/access-server";
import { accessTime, cleanAccessConfig } from "@/lib/access-policy";
async function owner(request: Request) {
  const { user } = await account(request, { market: false });
  if (!exactOwner(user.id))
    throw new HttpError("Workspace owner access required.", 403);
  return user;
}
export async function GET(request: Request) {
  try {
    await owner(request);
    const db = accessDb();
    const [c, g, a, u] = await Promise.all([
      db.from("auryn_access_config").select("body").eq("id", true).single(),
      db
        .from("auryn_beta_grants")
        .select("user_id,email,expires_at,revoked_at,cohort", {
          count: "exact",
        })
        .order("updated_at", { ascending: false })
        .limit(100),
      db
        .from("auryn_access_audit")
        .select("actor,action,target,created_at")
        .order("created_at", { ascending: false })
        .limit(30),
      db
        .from("auryn_access_usage")
        .select("bucket", { count: "exact", head: true })
        .eq("month", new Date().toISOString().slice(0, 7) + "-01"),
    ]);
    if (c.error || g.error || a.error || u.error)
      throw new HttpError(
        "Apply the beta-access migration before opening owner controls.",
        503,
      );
    return privateJson({
      config: cleanAccessConfig(c.data.body),
      grants: g.data,
      grantCount: g.count ?? null,
      audit: a.data,
      usage: u.count ?? 0,
      billingReady: false,
      enabled: accessEnabled(),
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const user = await owner(request);
    await limit(`owner-access:${user.id}`, 12);
    const raw = await request.text();
    if (raw.length > 8192) throw new HttpError("Request too large.", 413);
    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      throw new HttpError("Invalid access request.");
    }
    if (!b || typeof b !== "object" || Array.isArray(b))
      throw new HttpError("Invalid access request.");
    const db = accessDb();
    let body: unknown,
      target: string | null = null;
    if (b.action === "settings") {
      try {
        // The owner form sends a complete document, never a partial patch.
        if (
          !b.config ||
          ["rules", "freeWatchlist", "proWatchlist", "proAi"].some(
            (key) => !Object.hasOwn(b.config, key),
          )
        )
          throw new Error();
        body = {
          ...cleanAccessConfig(b.config),
          __enabled: accessEnabled(),
        };
      } catch {
        throw new HttpError(
          "Check the feature rules and limits before saving.",
        );
      }
    } else if (b.action === "grant") {
      if (
        typeof b.email !== "string" ||
        b.email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)
      )
        throw new HttpError("Enter the exact email of an existing account.");
      if (
        typeof b.expiresAt !== "string" ||
        !/(?:Z|[+-]\d{2}:\d{2})$/.test(b.expiresAt)
      )
        throw new HttpError(
          "Choose an expiry with a timezone. Refresh the page and try again.",
        );
      const end = accessTime(b.expiresAt, false);
      if (
        !Number.isFinite(end) ||
        end <= Date.now() ||
        end > Date.now() + 366 * 86400000
      )
        throw new HttpError("Choose an expiry within the next year.");
      if (
        (b.cohort !== undefined &&
          (typeof b.cohort !== "string" ||
            !b.cohort.trim() ||
            b.cohort.length > 40)) ||
        (b.reason !== undefined &&
          (typeof b.reason !== "string" || b.reason.length > 240))
      )
        throw new HttpError("Check the group and grant note.");
      const r = await db.rpc("auryn_access_find_user", {
        p_email: b.email.trim(),
      });
      if (r.error) throw new HttpError("Account lookup unavailable.", 503);
      if (!r.data?.[0])
        throw new HttpError("That person must create an AURYN account first.");
      if (
        !Array.isArray(r.data) ||
        r.data.length !== 1 ||
        typeof r.data[0].id !== "string" ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(r.data[0].id) ||
        typeof r.data[0].email !== "string" ||
        r.data[0].email.toLowerCase() !== b.email.trim().toLowerCase()
      )
        throw new HttpError("Account identity could not be confirmed.", 503);
      target = r.data[0].id;
      if (target === user.id)
        throw new HttpError("Your owner account already has full access.");
      body = {
        email: r.data[0].email,
        expiresAt: new Date(end).toISOString(),
        cohort: b.cohort?.trim() ?? "friends",
        reason: b.reason ?? "",
      };
    } else if (b.action === "revoke") {
      if (
        typeof b.userId !== "string" ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(b.userId)
      )
        throw new HttpError("Select a valid account.");
      target = b.userId;
      body = {};
    } else if (b.action === "revoke-cohort") {
      if (
        typeof b.cohort !== "string" ||
        !b.cohort.trim() ||
        b.cohort.length > 40
      )
        throw new HttpError("Select a beta group.");
      body = { cohort: b.cohort.trim() };
    } else throw new HttpError("Unknown owner action.");
    const r = await db.rpc("auryn_access_manage", {
      p_actor: user.id,
      p_action: b.action,
      p_target: target,
      p_body: body,
    });
    if (r.error || !r.data)
      throw new HttpError(
        "Access could not be updated. No payment subscription was changed.",
        503,
      );
    if (b.action === "grant") {
      const saved = await db
        .from("auryn_beta_grants")
        .select("user_id,email,expires_at,revoked_at,cohort")
        .eq("user_id", target)
        .single();
      const expected = (body as { expiresAt: string }).expiresAt;
      if (
        saved.error ||
        !saved.data ||
        saved.data.user_id !== target ||
        saved.data.email !== (body as { email: string }).email ||
        saved.data.cohort !== (body as { cohort: string }).cohort ||
        Date.parse(saved.data.expires_at) !== Date.parse(expected) ||
        saved.data.revoked_at
      )
        throw new HttpError(
          "The saved expiry could not be confirmed. Reload member access before retrying.",
          503,
        );
      return privateJson({ saved: true, grant: saved.data });
    }
    return privateJson({ saved: true });
  } catch (e) {
    return failure(e);
  }
}
