// Shared by the Next build and the public, read-only iOS compatibility check.
// Never return the raw environment, API keys, secrets or provider diagnostics.
type Variables = Record<string, string | undefined>;
const productionRef = "culqkfmyqfpcuklonnog";
const appId = "com.auryninvest.companion";
export function deploymentFor(env: Variables) {
  const livePreview = env.AURYN_ENVIRONMENT === "staging-live";
  if (
    livePreview &&
    (env.VERCEL_ENV !== "preview" || env.VERCEL_GIT_COMMIT_REF !== "preprod")
  )
    throw Error("Live preview requires the preprod branch on Vercel Preview.");
  if (env.AURYN_STAGING_APNS_PRIVATE_KEY && !livePreview) throw Error("Limit the staging APNs secret to the preprod branch.");
  const label = livePreview ? "staging" : env.AURYN_ENVIRONMENT;
  const tier = env.VERCEL_ENV;
  const local = !tier || tier === "development";
  if (!label && local && env.VERCEL !== "1") {
    if (env.NEXT_PUBLIC_SUPABASE_URL?.includes(productionRef))
      throw Error("Local builds cannot use the production database.");
    return {
      environment: "local",
      projectRef: "",
      bundleId: "",
      contract: 1,
    } as const;
  }
  if (label !== "staging" && label !== "production")
    throw Error(
      "Set AURYN_ENVIRONMENT to staging or production for hosted deployments.",
    );
  if (
    label === "production"
      ? tier !== "production"
      : tier !== "preview" && !local
  )
    throw Error(
      "AURYN_ENVIRONMENT conflicts with the Vercel deployment target.",
    );
  const projectRef = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(
    env.NEXT_PUBLIC_SUPABASE_URL || "",
  )?.[1];
  if (
    !projectRef ||
    (projectRef === productionRef) !== (label === "production" || livePreview)
  )
    throw Error(
      "Set the Supabase URL for this environment. Staging needs its own project.",
    );
  if (
    !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    !env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  )
    throw Error(
      "Configure the Supabase public and server keys separately for this environment.",
    );
  if (
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ===
      env.SUPABASE_SERVICE_ROLE_KEY ||
    /^sb_secret_/.test(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  )
    throw Error("Never set a server key as the public Supabase key.");
  const bundleId = label === "staging" ? appId + ".staging" : appId;
  if (env.AURYN_APNS_TOPIC && env.AURYN_APNS_TOPIC !== bundleId)
    throw Error("APNs topic must match this deployment’s bundle identifier.");
  const domain = label === "staging" ? "staging" : "www";
  if (
    env.AURYN_APP_URL &&
    env.AURYN_APP_URL.replace(/\/$/, "") !==
      "https://" + domain + ".auryninvest.com"
  )
    throw Error("AURYN_APP_URL must match the selected environment.");
  if (label === "staging") {
    if (
      env.AURYN_BILLING_MODE === "live" ||
      (!livePreview && env.AURYN_BILLING_LIVE_ENABLED === "true") ||
      /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY || "")
    )
      throw Error("Staging may only use Stripe test settings.");
    if (
      env.AURYN_ALERT_PILOT === "enabled" ||
      (!livePreview && env.AURYN_SUPPORT_EMAIL_ENABLED === "true") ||
      (!livePreview && env.RESEND_API_KEY) ||
      env.AURYN_APNS_PRIVATE_KEY ||
      env.AURYN_VAPID_PRIVATE_KEY
    )
      throw Error("Remove live messaging configuration from staging.");
    if (
      env.AURYN_PAPER_EXECUTION_ENABLED === "true" ||
      env.AURYN_PAPER_SCHEDULE_ENABLED === "true"
    )
      throw Error("Disable paper execution and scheduling on staging.");
  }
  if (livePreview)
    return {
      environment: "staging-live",
      projectRef,
      bundleId,
      contract: 1,
    } as const;
  return { environment: label, projectRef, bundleId, contract: 1 } as const;
}
