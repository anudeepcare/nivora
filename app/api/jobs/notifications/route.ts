import { smartScan } from "@/lib/smart-scan";
import { accessDb, getAccess } from "@/lib/access-server";
import { privateJson, HttpError, failure } from "@/lib/server";
import { backgroundWork } from "@/lib/provider-budget";
import { checkAlerts, createAlertRun } from "@/lib/monitor";
import { checkBrief } from "@/lib/alert-brief";
import { dispatch } from "@/lib/alert-dispatch";
import { validId, parseSettings } from "@/lib/notification-settings";
import { alertDb, online } from "@/lib/notification-account";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    const ticket = request.headers
      .get("authorization")
      ?.match(/^Bearer ([\da-f-]+)$/i)?.[1];
    if (!online() || !validId(ticket))
      throw new HttpError("Scheduler authorization required.", 401);
    const db = alertDb(accessDb());
    const accepted = await db.rpc("auryn_consume_tick", { p_ticket: ticket });
    if (accepted.error || accepted.data !== true)
      throw new HttpError("Invalid or expired schedule.", 401);
    const start = Date.now();
    // Flush existing work first so a slow upstream cannot starve test messages.
    const pending = await dispatch(db, start + 9500);
    const run = createAlertRun(36, start + 39000);
    let checked = 0,
      unavailable = 0,
      scanned = 0;
    // Only advance accounts actually attempted. A long first report must
    // leave the remaining accounts at the front of the next scheduled run.
    for (let i = 0; i < 8 && run.open() && run.remaining() > 0; i++) {
      const { data, error } = await db.rpc("auryn_scan_accounts");
      if (error) throw new HttpError("Monitoring unavailable.", 503);
      const row = data?.[0];
      if (!row) break;
      try {
        const id = row.user_id,
          settings = parseSettings(row.settings);
        if (!settings?.automatic) continue;
        const access = await getAccess(id);
        if (!access.admitted || access.sampleOnly || !access.features.advanced)
          continue;
        scanned++;
        await backgroundWork(async () => {
          // Share a bounded quote cache across manual rules and holdings.
          // A broken custom rule must not cancel an unrelated daily brief.
          const portfolio = access.features.portfolio === true;
          const options = {
            ...settings,
            portfolioDrop: portfolio ? settings.portfolioDrop : 0,
            holdingMoves: portfolio && settings.holdingMoves,
            portfolioBrief:
              portfolio && settings.email && settings.portfolioBrief,
          };
          if (!portfolio || process.env.AURYN_SMART_ALERTS !== "enabled")
            delete options.smart;
          try {
            const result = await checkAlerts(
              db,
              id,
              undefined,
              run,
              settings.zone,
            );
            checked += result.checked;
            unavailable += result.errors.length;
          } catch {
            unavailable++;
          }
          if (
            run.open() &&
            (options.digest ||
              options.portfolioDrop ||
              options.holdingMoves ||
              options.portfolioBrief)
          ) {
            const summary = await checkBrief(db, id, options, run);
            unavailable += summary.failed;
          }
          if (
            portfolio &&
            settings.smart &&
            process.env.AURYN_SMART_ALERTS === "enabled" &&
            run.open()
          )
            unavailable += await smartScan(
              db,
              id,
              settings.smart,
              run,
              !!access.features.news,
              settings.zone,
            );
        });
      } catch {
        unavailable++;
      }
    }
    const fresh = await dispatch(db, start + 54500);
    return privateJson({ scanned, checked, unavailable, pending, fresh });
  } catch (e) {
    return failure(e);
  }
}
