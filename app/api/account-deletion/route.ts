import { createHash, createHmac } from "node:crypto";
import { account, failure, HttpError, privateJson } from "@/lib/server";
import { accessDb } from "@/lib/access-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const unavailable = () =>
  new HttpError(
    "Account deletion requests are temporarily unavailable. Try again later.",
    503,
  );

// Reuse the owner-only support inbox. Public contact messages always have a
// slash-prefixed page and a hex sender hash. Neither field is client-controlled here.
// The private sender column binds a request to the original immutable account ID,
// even after an address change. It is never sent to the public client.
async function deletion(request: Request, submit: boolean) {
  try {
    const { user } = await account(request, { market: false });
    if (request.headers.has("x-auryn-preview-plan") || user.is_anonymous) {
      throw new HttpError("Exit preview and sign in to your account.", 403);
    }
    const email = user.email?.trim().toLowerCase();
    if (!email || !user.email_confirmed_at)
      throw new HttpError("Verify your email before requesting deletion.", 403);
    const sender = "account-deletion:" + user.id;
    const db = accessDb();
    const { data: last, error } = await db
      .from("auryn_support_requests")
      .select("id,status,page,created_at")
      .eq("sender_hash", sender)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw unavailable();
    if (last && last.status !== "resolved") {
      const match = /^Account deletion · (\d+) days?$/.exec(last.page);
      if (!match) throw unavailable();
      return privateJson({
        pending: true,
        reference: last.id,
        days: Number(match[1]),
        submitted: last.created_at,
      });
    }

    const setting = process.env.AURYN_DELETION_DAYS;
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!setting || !/^[1-9]\d{0,2}$/.test(setting) || !secret)
      throw unavailable();
    const days = Number(setting);
    // Identical retries use the same UUID under the RPC's advisory lock. A new
    // request after an operator resolved a prior request gets a new ID.
    const hash = createHmac("sha256", secret)
      .update(sender + "|" + (last?.id ?? ""))
      .digest("hex");
    const id = [
      hash.slice(0, 8),
      hash.slice(8, 12),
      "4" + hash.slice(13, 16),
      "a" + hash.slice(17, 20),
      hash.slice(20, 32),
    ].join("-");
    const confirmation = createHmac("sha256", secret)
      .update(JSON.stringify([id, email, days]))
      .digest("hex");
    if (!submit)
      return privateJson({ pending: false, days, email, confirmation });

    if (
      request.headers.get("content-type")?.split(";")[0].trim() !==
        "application/json" ||
      Number(request.headers.get("content-length") ?? 0) > 512
    )
      throw new HttpError("Check the deletion request.");
    const raw = await request.text();
    let body;
    try {
      body = raw.length <= 512 ? JSON.parse(raw) : null;
    } catch {
      throw new HttpError("Check the deletion request.");
    }
    if (
      !body ||
      body.action !== "request-deletion" ||
      body.confirmation !== confirmation ||
      Object.keys(body).length !== 2
    )
      throw new HttpError(
        "Reopen Delete account and confirm the current account.",
      );
    const record = {
      id,
      email,
      category: "Privacy concern",
      page: "Account deletion · " + days + (days === 1 ? " day" : " days"),
      message:
        "I request permanent deletion of my AURYN account and associated personal data. Please confirm completion by email.",
    };
    const saved = await db.rpc("auryn_submit_support", {
      p_body: record,
      p_sender: sender,
      p_hash: createHash("sha256").update(JSON.stringify(record)).digest("hex"),
    });
    if (saved.error?.message.includes("limit reached"))
      throw new HttpError("Please try again later.", 429);
    if (saved.error || saved.data !== id) throw unavailable();
    return privateJson({ pending: true, reference: id, days });
  } catch (error) {
    return failure(error);
  }
}

export function GET(request: Request) {
  return deletion(request, false);
}
export function POST(request: Request) {
  return deletion(request, true);
}
