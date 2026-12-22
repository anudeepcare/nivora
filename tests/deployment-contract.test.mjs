import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { deploymentFor } from "../lib/deployment.ts";
import { online } from "../lib/notification-account.ts";
import { supportDeliveryStatus } from "../lib/support-status.ts";
import { GET as manifest } from "../app/staging.webmanifest/route.ts";

const id = "com.auryninvest.companion";
const prod = "culqkfmyqfpcuklonnog";
const testRef = "abcdefghijklmnopqrst";
const fixture = (tier = "staging") => ({
  AURYN_ENVIRONMENT: tier,
  VERCEL: "1",
  VERCEL_ENV: tier === "staging" ? "preview" : "production",
  NEXT_PUBLIC_SUPABASE_URL:
    "https://" + (tier === "staging" ? testRef : prod) + ".supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-example",
});
test("Deployment contract publishes only the selected identity", () => {
  assert.deepEqual(deploymentFor({}), {
    environment: "local",
    contract: 1,
    projectRef: "",
    bundleId: "",
  });
  assert.deepEqual(deploymentFor(fixture("production")), {
    environment: "production",
    contract: 1,
    projectRef: prod,
    bundleId: id,
  });
  assert.deepEqual(deploymentFor(fixture()), {
    environment: "staging",
    contract: 1,
    projectRef: testRef,
    bundleId: id + ".staging",
  });
});
test("No preview can inherit production project or targeting settings", () => {
  const live = fixture("production");
  for (const bad of [
    { VERCEL: "1" },
    { VERCEL_ENV: "preview" },
    { NEXT_PUBLIC_SUPABASE_URL: live.NEXT_PUBLIC_SUPABASE_URL },
    { ...live, VERCEL_ENV: "preview" },
    { ...live, AURYN_APNS_TOPIC: id + ".staging" },
    { ...live, NEXT_PUBLIC_SUPABASE_URL: fixture().NEXT_PUBLIC_SUPABASE_URL },
    { ...live, SUPABASE_SERVICE_ROLE_KEY: "" },
    ...[
      { VERCEL_ENV: "production" },
      { AURYN_ENVIRONMENT: "beta" },
      { AURYN_ENVIRONMENT: "production" },
      { NEXT_PUBLIC_SUPABASE_URL: live.NEXT_PUBLIC_SUPABASE_URL },
      {
        NEXT_PUBLIC_SUPABASE_URL:
          "https://" + testRef + ".supabase.co.example.invalid",
      },
      { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_invalid" },
      { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: live.SUPABASE_SERVICE_ROLE_KEY },
      { AURYN_APNS_TOPIC: id },
      { AURYN_APP_URL: "https://www.auryninvest.com" },
      { STRIPE_SECRET_KEY: "sk_live_fake" },
      { AURYN_BILLING_MODE: "live" },
      { AURYN_BILLING_LIVE_ENABLED: "true" },
      { AURYN_PAPER_EXECUTION_ENABLED: "true" },
      { AURYN_PAPER_SCHEDULE_ENABLED: "true" },
      { AURYN_SUPPORT_EMAIL_ENABLED: "true" },
      { AURYN_ALERT_PILOT: "enabled" },
      { RESEND_API_KEY: "example" },
      { AURYN_APNS_PRIVATE_KEY: "example" },
      { AURYN_VAPID_PRIVATE_KEY: "example" },
    ].map((v) => ({ ...fixture(), ...v })),
  ])
    assert.throws(() => deploymentFor(bad));
});
test("iOS probe returns a no-store response and fails closed on deployment mismatch", async () => {
  const source = readFileSync("app/api/environment/route.ts", "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const env = { ...fixture(), NEXT_PUBLIC_AURYN_ENVIRONMENT: "staging" };
  const api = {};
  new Function("require", "exports", "process", code)(
    (path) => {
      assert.equal(path, "@/lib/deployment");
      return { deploymentFor };
    },
    api,
    { env },
  );
  const response = api.GET();
  assert.deepEqual(await response.json(), deploymentFor(env));
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  env.NEXT_PUBLIC_AURYN_ENVIRONMENT = "production";
  assert.equal(api.GET().status, 503);
  env.NEXT_PUBLIC_SUPABASE_URL = "invalid";
  const unavailable = api.GET();
  assert.equal(unavailable.status, 503);
  assert.doesNotMatch(
    await unavailable.text(),
    /server-only-example|invalid|sb_publishable_/,
  );
});
test("Preview shares the app name and retains its own links and indexing rules; mail and alerts stay offline", async (t) => {
  const original = process.env;
  t.after(() => {
    process.env = original;
  });
  process.env = {
    ...fixture(),
    NEXT_PUBLIC_AURYN_ENVIRONMENT: "staging",
    AURYN_ALERT_PILOT: "enabled",
    AURYN_SUPPORT_EMAIL_ENABLED: "true",
    AURYN_SUPPORT_FROM: "example@example.invalid",
    RESEND_API_KEY: "fixture",
  };
  const links = await import("../lib/site-metadata.ts?stage");
  for (const page of links.publicPaths) {
    const metadata = links.routeMetadata(page);
    assert.equal(metadata.robots.index, false);
    assert.doesNotMatch(metadata.title, /Staging/);
    assert.equal(
      metadata.alternates.canonical,
      "https://staging.auryninvest.com" + page,
    );
  }
  const info = await manifest().json();
  assert.equal(info.name, "AURYN");
  assert.equal(info.start_url, "/overview");
  assert.equal(online(), false);
  assert.equal(supportDeliveryStatus().ready, false);
  process.env.VERCEL_ENV = "production";
  assert.equal(online(), false);
  assert.equal(supportDeliveryStatus().ready, false);
});
test("Live account preview requires explicit branch, target and matching project",()=>{
 const env={...fixture("production"),AURYN_ENVIRONMENT:"staging-live",VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"preprod",RESEND_API_KEY:"inert",AURYN_SUPPORT_EMAIL_ENABLED:"true",AURYN_BILLING_LIVE_ENABLED:"true"};
 assert.deepEqual(deploymentFor(env),{environment:"staging-live",projectRef:prod,bundleId:id+".staging",contract:1});
 for(const bad of [{VERCEL_ENV:"production"},{VERCEL_GIT_COMMIT_REF:"main"},{AURYN_ALERT_PILOT:"enabled"},{AURYN_BILLING_MODE:"live"},{STRIPE_SECRET_KEY:"sk_live_example"},{NEXT_PUBLIC_SUPABASE_URL:fixture().NEXT_PUBLIC_SUPABASE_URL}])assert.throws(()=>deploymentFor({...env,...bad}));
});
