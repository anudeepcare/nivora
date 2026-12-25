// Read-only: presence and fail-closed configuration checks. Never emits values,
// performs network calls, changes settings, or claims that credentials work.
const env = process.env;
const present = (name) => typeof env[name] === "string" && env[name].trim().length > 0;
const required = [
  ["NEXT_PUBLIC_SUPABASE_URL"], ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
  ["SUPABASE_SERVICE_ROLE_KEY"], ["AURYN_OWNER_USER_ID"],
  ["EODHD_API_KEY", "EODHD_API_TOKEN"], ["SENTISENSE_API_KEY", "SENTISENSE_API_TOKEN"],
];
if (env.AURYN_AI_ENABLED === "true") required.push(["OPENAI_API_KEY"], ["OPENAI_MODEL"]);
const production = env.AURYN_ENVIRONMENT === "production" || env.VERCEL_ENV === "production";
const missing = required.filter((names) => !names.some(present)).map((names) => names.join(" or "));
const exposed = Object.keys(env).filter((name) => present(name) &&
  /^NEXT_PUBLIC_(?:(?:SENTISENSE|EODHD|TWELVE_DATA|OPENAI|ALPACA|RESEND)_.*(?:KEY|TOKEN|SECRET)|SUPABASE_SERVICE_ROLE_KEY|STRIPE_(?:SECRET_KEY|WEBHOOK_SECRET)|AURYN_.*(?:PRIVATE_KEY|SIGNING_KEY)|CRON_SECRET|SEC_USER_AGENT)$/i.test(name));
const unsafe = [];
if (present("SUPABASE_SERVICE_ROLE_KEY") &&
  env.SUPABASE_SERVICE_ROLE_KEY === env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  unsafe.push("Supabase server and public keys must be different.");
if (/^sb_secret_/.test(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ""))
  unsafe.push("Supabase public key must not be a server secret.");
if (production) {
  for (const flag of ["AURYN_REQUIRE_DISTRIBUTED_BUDGET","AURYN_SHARED_MARKET_GUARD","AURYN_EXTERNAL_DATA_LICENSED"])
    if (env[flag] !== "true") unsafe.push(flag + " must be enabled only after its migration or commercial licensing has been verified.");
  if (env.AURYN_ACCESS_ENABLED === "false") unsafe.push("Do not disable account access checks.");
  if (env.AURYN_ENABLE_PREVIEW === "true") unsafe.push("Disable fixture preview in commercial production.");
  if (env.AURYN_BILLING_MODE === "live") {
    for (const name of ["STRIPE_SECRET_KEY","STRIPE_PRO_PRICE_ID","STRIPE_WEBHOOK_SECRET"]) if (!present(name)) missing.push(name);
    if (present("STRIPE_SECRET_KEY") && !/^(?:sk|rk)_live_/.test(env.STRIPE_SECRET_KEY)) unsafe.push("Live billing requires a live server credential.");
  }
}
console.log(JSON.stringify({
  configurationPresent: missing.length === 0 && exposed.length === 0 && unsafe.length === 0,
  missing, unsafePublicVariables: exposed, unsafeConfiguration: unsafe,
  verification: "Presence and configuration only. Database migrations, account access, provider credentials, plan entitlements, licensing and live coverage are not verified.",
  nextChecks: ["Apply and verify repository Supabase migrations in an isolated test environment.", "Verify account access settings and auryn_request_allow RPC.", "Test login and authenticated provider requests on a protected preview."],
}, null, 2));
process.exitCode = missing.length || exposed.length || unsafe.length ? 1 : 0;
