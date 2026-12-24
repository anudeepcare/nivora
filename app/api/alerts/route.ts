import { online } from "@/lib/notification-account";
import { qualifyHistoricalPriceAlert } from "@/lib/alert-integrity";
import { accessDb, requestAccess } from "@/lib/access-server";
import { account, failure, HttpError, privateJson, limit } from "@/lib/server";
import { checkAlerts } from "@/lib/monitor";
export async function GET(request: Request) {
  try {
    const { user, db } = await account(request, { market: false });
    const r = await db
      .from("auryn_alert_events")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (r.error)
      throw new HttpError(
        "Alert history is unavailable. Apply the workspace migration.",
        503,
      );
    return privateJson({
      events: (r.data ?? []).map(qualifyHistoricalPriceAlert),
    });
  } catch (e) {
    return failure(e);
  }
}
function clientZone(value: unknown) {
  if (typeof value !== "string" || !value || value.length > 80) return;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: value,
    }).resolvedOptions().timeZone;
  } catch {
    return;
  }
}
export async function POST(request: Request) {
  try {
    const { user, db } = await account(request, { market: false });
    const body = await request.json();
    if (body?.op === "read") await limit(`alert-read:${user.id}`, 30, 60000);
    else await limit(`alerts:${user.id}`, 2, 60000);
    if (body?.op === "check") {
      const trusted =
        online() && !(await requestAccess(request, user.id)).preview;
      const store = trusted ? accessDb() : db;
      let zone = clientZone(body.zone);
      // Older clients do not include a device zone. Read only this account's
      // preferences in production, without requiring alert delivery for checks.
      if (trusted && !zone) {
        const saved = await store
          .from("auryn_notify_settings")
          .select("settings")
          .eq("user_id", user.id)
          .maybeSingle();
        zone = clientZone(saved.data?.settings?.zone);
      }
      return privateJson(
        await checkAlerts(store, user.id, request, undefined, zone),
      );
    }
    if (body?.op === "read") {
      const r = await db
        .from("auryn_alert_events")
        .update({ read_at: new Date().toISOString() })
        .eq("user_id", user.id)
        .eq("id", String(body.id));
      if (r.error) throw new HttpError("Could not mark this alert read.", 503);
      return privateJson({ saved: true });
    }
    throw new HttpError("Unsupported alert action.");
  } catch (e) {
    return failure(e);
  }
}
