import { createHash } from "node:crypto";
import type { User } from "@supabase/supabase-js";
export function verifiedMailbox(user: User | undefined | null) {
  const value = user?.email?.trim().toLowerCase();
  if (
    !user?.email_confirmed_at ||
    !value ||
    user.is_anonymous ||
    (user.banned_until && Date.parse(user.banned_until) > Date.now())
  )
    return null;
  return createHash("sha256")
    .update(user.id + "|" + value)
    .digest("hex");
}
import type { SupabaseClient } from "@supabase/supabase-js";

export function stagingAlerts() {
  return process.env.AURYN_ENVIRONMENT === "staging-live" &&
    process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_GIT_COMMIT_REF === "preprod";
}

// Each live build owns its delivery data. Only the account and research inputs are shared.
export function alertDb(db: SupabaseClient): SupabaseClient {
  if (!stagingAlerts()) return db;
  const scoped = new Set(["auryn_alert_events", "auryn_signal_state", "auryn_notify_settings",
    "auryn_notify_devices", "auryn_notify_queue", "auryn_claim_alerts", "auryn_consume_tick",
    "auryn_scan_accounts", "auryn_attach_device", "auryn_reserve_mail"]);
  return new Proxy(db, {
    get(client, key) {
      if (key === "from" || key === "rpc") {
        return (name: string, ...args: unknown[]) => {
          const resource = scoped.has(name) ? name.replace(/^auryn_/, "auryn_stage_") : name;
          return Reflect.apply(client[key], client, [resource, ...args]);
        };
      }
      return Reflect.get(client,key,client);
    }
  });
}

export function online() {
  if (stagingAlerts()) return !!process.env.AURYN_STAGING_APNS_PRIVATE_KEY;
  return (
    process.env.VERCEL_ENV === "production" &&
    process.env.AURYN_ENVIRONMENT === "production" &&
    process.env.AURYN_ALERT_PILOT === "enabled"
  );
}
