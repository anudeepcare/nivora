import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverAlert, type AlertTarget } from "./alert-delivery";
import { inQuietHours, defaults, parseSettings } from "./notification-settings";
import { verifiedMailbox } from "./notification-account";
import { getAccess } from "./access-server";
type Work = {
  id: string;
  user_id: string;
  device_id: string | null;
  channel: "web" | "ios" | "email";
  event_id: string | null;
  title: string;
  detail: string;
  attempts: number;
  lease: string;
  created: string;
};
function requireResult<T extends { error: unknown }>(v: T) {
  if (v.error) throw Error("Alert storage is busy.");
  return v;
}
async function processOne(db: SupabaseClient, job: Work) {
  const done = async (status: string, delay = 0, charge = true) => {
    const wait = delay > 0 && (!charge || job.attempts < 4);
    requireResult(
      await db
        .from("auryn_notify_queue")
        .update({
          status: wait ? "waiting" : status,
          lease: null,
          attempts: job.attempts - (charge ? 0 : 1),
          available: new Date(Date.now() + delay * 1000).toISOString(),
        })
        .eq("id", job.id)
        .eq("lease", job.lease),
    );
    return wait ? "deferred" : status;
  };
  const retry = () => done("failed", 300 * Math.pow(2, job.attempts - 1));
  try {
    const id = job.user_id;
    const [prefs, account, access] = await Promise.all([
      db
        .from("auryn_notify_settings")
        .select("settings,mailbox")
        .eq("user_id", id)
        .maybeSingle(),
      db.auth.admin.getUserById(id),
      getAccess(id),
    ]);
    const saved = requireResult(prefs).data;
    const user = requireResult(account).data.user;
    if (
      !user ||
      user.id !== id ||
      !access.admitted ||
      access.sampleOnly ||
      !access.features.advanced ||
      (user.banned_until && Date.parse(user.banned_until) > Date.now())
    )
      return done("skipped");
    const s = saved ? parseSettings(saved.settings) : defaults;
    if (!s) return done("skipped");
    const test = !job.event_id;
    if (!test && inQuietHours(s, new Date()))
      return done("expired", 300, false);
    if (test && Date.now() - Date.parse(job.created) > 20 * 60000)
      return done("expired");
    let target: AlertTarget;
    let original: string | undefined;
    if (job.channel === "email") {
      if (
        !s.email ||
        !saved?.mailbox ||
        !user.email ||
        saved.mailbox !== verifiedMailbox(user)
      )
        return done("skipped");
      target = { channel: "email", verified: true, email: user.email };
      if (!requireResult(await db.rpc("auryn_reserve_mail")).data)
        return done("capped");
    } else {
      const device = requireResult(
        await db
          .from("auryn_notify_devices")
          .select("platform,target,fingerprint")
          .eq("user_id", id)
          .eq("id", job.device_id)
          .maybeSingle(),
      ).data;
      if (
        !device ||
        device.platform !== job.channel ||
        device.target.channel !== job.channel
      )
        return done("skipped");
      target = device.target as AlertTarget;
      original = device.fingerprint;
    }
    const result = await deliverAlert(target, {
      id: job.id,
      title: job.title,
      body: job.detail,
      preview: s.preview,
      test,
    });
    if (result === "retry") return retry();
    if (result === "invalid" && original) {
      requireResult(
        await db
          .from("auryn_notify_devices")
          .delete()
          .eq("user_id", id)
          .eq("id", job.device_id)
          .eq("fingerprint", original),
      );
    }
    return done(result);
  } catch {
    return retry();
  }
}
export async function dispatch(db: SupabaseClient, until: number) {
  const counts: Record<string, number> = {};
  for (let i = 0; i < 6 && Date.now() < until - 5000; i++) {
    const batch = requireResult(
      await db.rpc("auryn_claim_alerts", { p_limit: 3 }),
    ).data as Work[];
    if (!batch?.length) break;
    const results = await Promise.allSettled(
      batch.map((j) => processOne(db, j)),
    );
    for (const r of results) {
      const state = r.status === "fulfilled" ? r.value : "interrupted";
      counts[state] = (counts[state] ?? 0) + 1;
    }
  }
  return counts;
}
