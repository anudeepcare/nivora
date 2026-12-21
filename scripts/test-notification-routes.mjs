// Run after npm run build. All providers, Supabase and identities are mocked in this process.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID, generateKeyPairSync } from "node:crypto";
import {
  setupFixtureAccess,
  fixtureAccessResponse,
} from "./fixture-access.mjs";
import webpush from "web-push";
const require = createRequire(import.meta.url);
const load = (p) =>
  require("../.next/server/app/api/" + p + "/route.js").routeModule.userland;
setupFixtureAccess();
const owner = process.env.AURYN_OWNER_USER_ID;
const actor = {
  id: owner,
  email: "owner@example.invalid",
  email_confirmed_at: "2026-01-01",
  app_metadata: {},
  user_metadata: {},
};
const vapid = webpush.generateVAPIDKeys();
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://alerts.example.invalid",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "example-only",
  VERCEL_ENV: "production",
  AURYN_ALERT_PILOT: "enabled",
  RESEND_API_KEY: "example-only",
  AURYN_ALERT_FROM: "pilot@example.invalid",
  AURYN_VAPID_SUBJECT: "mailto:pilot@example.invalid",
  AURYN_VAPID_PUBLIC_KEY: vapid.publicKey,
  AURYN_VAPID_PRIVATE_KEY: vapid.privateKey,
  AURYN_APNS_TEAM_ID: "AAA1234567",
  AURYN_APNS_KEY_ID: "AAA1234567",
  AURYN_APNS_TOPIC: "com.auryninvest.companion",
  AURYN_APNS_PRIVATE_KEY: generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  }).privateKey.export({ type: "pkcs8", format: "pem" }),
});
let state = null,
  devices = [],
  queue = [],
  email = [],
  budget = 0,
  completed = 0;
const ticket = randomUUID();
let used = false;
globalThis.fetch = async (input, opts = {}) => {
  const u = new URL(String(input)),
    path = u.pathname;
  const body =
    opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : null;
  if (u.hostname === "api.resend.com" && path === "/emails") {
    email.push(body);
    return Response.json({ id: "fixture" });
  }
  assert.equal(u.hostname, "alerts.example.invalid");
  if (path === "/auth/v1/user" || path === "/auth/v1/admin/users/" + owner)
    return Response.json(actor);
  const access = fixtureAccessResponse(input);
  if (access) return access;
  if (path.endsWith("/auryn_notify_settings")) {
    if (opts.method === "POST") {
      assert.equal(body.user_id, owner);
      state = body;
      return new Response(null, { status: 201 });
    }
    assert.equal(u.searchParams.get("user_id"), "eq." + owner);
    return Response.json(state ? [state] : []);
  }
  if (path.endsWith("/auryn_notify_devices")) {
    assert.equal(u.searchParams.get("user_id"), "eq." + owner);
    if (opts.method === "DELETE")
      devices = devices.filter(
        (d) => "eq." + d.id !== u.searchParams.get("id"),
      );
    return Response.json(devices);
  }
  if (path.endsWith("/rpc/auryn_attach_device")) {
    assert.equal(body.p_user, owner);
    devices.push({ id: body.p_id, platform: body.p_platform });
    return Response.json(true);
  }
  if (path.endsWith("/auryn_notify_queue")) {
    if (opts.method === "POST")
      queue.push({
        ...body,
        id: randomUUID(),
        event_id: null,
        attempts: 1,
        lease: randomUUID(),
        created: new Date().toISOString(),
      });
    if (opts.method === "PATCH") {
      assert.equal(body.status, "sent");
      completed++;
    }
    return new Response(null, { status: 201 });
  }
  if (path.endsWith("/rpc/auryn_consume_tick")) {
    const ok = !used && body.p_ticket === ticket;
    if (ok) used = true;
    return Response.json(ok);
  }
  if (path.endsWith("/rpc/auryn_claim_alerts"))
    return Response.json(queue.splice(0, 3));
  if (path.endsWith("/rpc/auryn_scan_accounts")) return Response.json([]);
  if (path.endsWith("/rpc/auryn_reserve_mail")) {
    budget++;
    return Response.json(true);
  }
  throw Error("Unexpected mock request " + path);
};
const prefs = load("notifications"),
  job = load("jobs/notifications");
async function run(route, body, token = "mock", status = 200) {
  const method = body ? "POST" : "GET";
  const request = new Request(
    "https://app.example.invalid/api/" +
      (route === prefs ? "notifications" : "jobs/notifications"),
    {
      method,
      headers: token ? { Authorization: "Bearer " + token } : {},
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const r = await route[method](request);
  const val = await r.json();
  assert.equal(r.status, status, JSON.stringify(val));
  return val;
}
await run(prefs, null, "", 401);
let s = await run(prefs);
assert.equal(s.settings.email, false);
assert.equal(s.settings.automatic, false);
assert.equal(s.capabilities.email, true);
assert.equal(s.capabilities.web, true);
assert.equal(s.capabilities.ios, true);
await run(prefs, { op: "test", channel: "email" }, "mock", 403);
s = await run(prefs, {
  op: "settings",
  settings: {
    ...s.settings,
    email: true,
    automatic: true,
    quiet: true,
    portfolioDrop: 5,
  },
});
assert.equal(s.settings.automatic, true);
const id = randomUUID();
await run(
  prefs,
  {
    op: "register",
    id,
    platform: "web",
    subscription: { endpoint: "https://example.invalid" },
  },
  "mock",
  400,
);
s = await run(prefs, {
  op: "register",
  id,
  platform: "ios",
  token: "aa".repeat(32),
  environment: "sandbox",
});
assert.deepEqual(s.devices, [{ platform: "ios", id }]);
assert(!JSON.stringify(s).includes("aa".repeat(32)));
await run(prefs, { op: "test", channel: "ios", id: randomUUID() }, "mock", 403);
s = await run(prefs, { op: "remove", id });
assert.deepEqual(s.devices, []);
assert.deepEqual(
  await run(prefs, {
    op: "test",
    channel: "email",
    to: "elsewhere@example.invalid",
  }),
  { queued: true },
);
await run(job, {}, randomUUID(), 401);
assert.equal(email.length, 0);
const result = await run(job, {}, ticket);
assert.equal(result.pending.sent, 1);
await run(job, {}, ticket, 401);
assert.equal(completed, 1);
assert.equal(email.length, 1);
assert.equal(budget, 1);
assert.deepEqual(email[0].to, [actor.email]);
assert.match(email[0].subject, /Test notification/);
assert(!email[0].text.includes("elsewhere"));
console.log(
  "Built routes passed. Verified access, opt-in, device ownership, delivery, replay prevention, quota and recipient isolation. Synthetic data only.",
);
