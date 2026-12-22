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
export function online() {
  return (
    process.env.VERCEL_ENV === "production" &&
    process.env.AURYN_ENVIRONMENT === "production" &&
    process.env.AURYN_ALERT_PILOT === "enabled"
  );
}
