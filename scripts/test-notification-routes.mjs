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
    AURYN_ENVIRONMENT: "production",
  AURYN_SHARED_RATE_LIMIT: "true",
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
  rules = null,
  failRead = false,
  failHistory = false,
  historyReads = 0,
  historyRows = [],
  devices = [],
  queue = [],
  email = [],
  budget = 0,
  completed = 0;
const ticket = randomUUID();
const claimed = new Map();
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
  if (rules && path.endsWith("/auryn_access_config"))
    return Response.json({
      body: { mode: "beta", rules },
      enforced: true,
      owner_id: process.env.AURYN_OWNER_USER_ID,
    });
  const access = fixtureAccessResponse(input);
  if (access) return access;
  if (path.endsWith("/auryn_notify_settings")) {
    if (opts.method === "POST") {
      assert.equal(body.user_id, owner);
      state = body;
      return new Response(null, { status: 201 });
    }
    assert.equal(u.searchParams.get("user_id"), "eq." + owner);
    if (u.searchParams.get("select")?.includes("last_scan")) {
      assert.equal(u.searchParams.get("select"), "settings,mailbox,last_scan");
    }
    if (failRead)
      return Response.json({ message: "Unavailable" }, { status: 400 });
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
    if (!opts.method || opts.method === "GET") {
      if (u.searchParams.get("event_id") === "is.null") {
        historyReads++;
        const q = u.searchParams;
        assert.equal(q.get("user_id"), "eq." + owner);
        assert.equal(q.get("select"), "channel,device_id,created,status");
        assert.equal(q.get("order"), "created.desc");
        assert.equal(q.get("limit"), "96");
        const cutoff = Date.parse(q.get("created").slice(4));
        assert.ok(Math.abs(Date.now() - 86_400_000 - cutoff) < 5000);
        if (failHistory)
          return Response.json({ message: "Offline" }, { status: 400 });
        return Response.json(
          historyRows
            .filter(
              (row) =>
                row.user_id === owner &&
                row.event_id === null &&
                Date.parse(row.created) >= cutoff,
            )
            .sort((a, b) => Date.parse(b.created) - Date.parse(a.created)),
        );
      }
      const id = u.searchParams.get("id").slice(3);
      const row = claimed.get(id);
      assert.ok(row);
      assert.equal(u.searchParams.get("user_id"), "eq." + owner);
      assert.equal(u.searchParams.get("lease"), "eq." + row.lease);
      assert.equal(u.searchParams.get("status"), "eq.waiting");
      return Response.json([{ id }]);
    }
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
  if (path.endsWith("/rpc/auryn_claim_alerts")) {
    const batch = queue.splice(0, 3);
    for (const job of batch) claimed.set(job.id, job);
    return Response.json(batch);
  }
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
assert.equal(s.settings.holdingMoves, false);
assert.equal(s.settings.portfolioBrief, false);
assert.equal(s.zoneSaved, false);
assert.equal(s.lastScan, null);
assert.deepEqual(s.recentTests, []);
state = {
  settings: { ...s.settings, zone: "Not/AZone" },
  last_scan: "invalid",
};
const invalidZone = await run(prefs);
assert.equal(invalidZone.zoneSaved, false);
assert.equal(invalidZone.lastScan, null);
state = null;
assert.equal(s.capabilities.portfolio, true);
assert.equal(s.capabilities.email, true);
assert.equal(s.capabilities.web, true);
assert.equal(s.capabilities.ios, true);
await run(prefs, { op: "test", channel: "email" }, "mock", 403);
const save = (settings, status = 200) =>
  run(prefs, { op: "settings", settings }, "mock", status);
const enabled = {
  ...s.settings,
  email: true,
  automatic: true,
  quiet: true,
  portfolioDrop: 5,
  holdingMoves: true,
  portfolioBrief: true,
};
const legacy = { ...enabled };
delete legacy.holdingMoves;
delete legacy.portfolioBrief;
for (const invalid of [
  null,
  [],
  { holdingMoves: true },
  { ...enabled, holdingMoves: 1 },
  { ...enabled, portfolioBrief: "true" },
  { ...enabled, email: false },
  { ...enabled, automatic: false },
  { ...enabled, automatic: false, portfolioBrief: false },
])
  await save(invalid, 400);
assert.equal(state, null);

// Exercise both account gates independently on a non-owner.
process.env.AURYN_OWNER_USER_ID = randomUUID();
for (const disabled of ["advanced", "portfolio"]) {
  rules = { advanced: "free", portfolio: "free", [disabled]: "off" };
  const restricted = await run(prefs);
  assert.equal(restricted.capabilities.automatic, disabled !== "advanced");
  assert.equal(restricted.capabilities.portfolio, false);
  await save(
    { ...enabled, portfolioDrop: 0, email: false, portfolioBrief: false },
    403,
  );
  await save({ ...enabled, portfolioDrop: 0, holdingMoves: false }, 403);
}
rules = null;
process.env.AURYN_OWNER_USER_ID = owner;
actor.email_confirmed_at = null;
await save(enabled, 403);
actor.email_confirmed_at = "2026-01-01";
assert.equal(state, null);

assert.equal(s.capabilities.portfolioPreset, true);
assert.equal(
  (await save({ ...enabled, dailyEmailOnly: true })).settings.dailyEmailOnly,
  true,
);
assert.equal(
  (await save(enabled)).settings.dailyEmailOnly,
  true,
  "legacy updates preserve the email limit",
);
assert.equal(
  (await save({ ...enabled, portfolioBrief: false })).settings.email,
  false,
);
assert.equal(
  (await save({ ...enabled, dailyEmailOnly: true })).settings.dailyEmailOnly,
  true,
);
assert.deepEqual(
  (await save({ ...enabled, dailyEmailOnly: false })).settings,
  { ...enabled, dailyEmailOnly: true },
);
assert.equal(
  (await save({ ...enabled, dailyMovePush: true })).settings.dailyMovePush,
  true,
);
assert.equal((await save(enabled)).settings.dailyMovePush, true);
assert.equal((await save(legacy)).settings.dailyMovePush, true);
assert.equal(
  (await save({ ...enabled, dailyMovePush: false })).settings.dailyMovePush,
  undefined,
);
await save({ ...s.settings });
s = await save(legacy);
assert.equal(s.settings.holdingMoves, false);
assert.equal(s.settings.portfolioBrief, false);
s = await save(enabled);
assert.equal(s.settings.automatic, true);
assert.deepEqual(s.settings, { ...enabled, dailyEmailOnly: true });
const saved = state;
failRead = true;
await save(legacy, 503);
assert.equal(
  state,
  saved,
  "A failed legacy read cannot overwrite existing consent",
);
failRead = false;
s = await save({ ...legacy, quiet: false });
assert.deepEqual(s.settings, { ...enabled, dailyEmailOnly: true, quiet: false });
s = await save({ ...legacy, holdingMoves: false });
assert.deepEqual(s.settings, { ...enabled, dailyEmailOnly: true, holdingMoves: false });
s = await save({ ...legacy, email: false, holdingMoves: true });
assert.equal(s.settings.holdingMoves, true);
assert.equal(s.settings.portfolioBrief, false);
assert.equal(state.mailbox, null);
await save(enabled);
s = await save({ ...legacy, automatic: false });
assert.equal(s.settings.holdingMoves, false);
assert.equal(s.settings.portfolioBrief, false);
await save(enabled);
const recipient = actor.email;
actor.email = "new-address@example.invalid";
s = await run(prefs);
assert.equal(s.settings.email, false);
assert.equal(s.settings.portfolioBrief, false);
s = await save(legacy);
assert.equal(s.settings.email, true);
assert.equal(
  s.settings.portfolioBrief,
  false,
  "Brief consent cannot transfer to another address",
);
assert.equal(s.settings.holdingMoves, true);
actor.email = recipient;
s = await save(enabled);
assert.equal(queue.length, 0);
assert.equal(email.length, 0);
assert.equal(s.zoneSaved, true);
state.last_scan = new Date().toISOString();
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
assert.equal(s.lastScan, state.last_scan);
const anotherId = randomUUID();
const webId = randomUUID();
const stamp = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const recent = {
  user_id: owner,
  event_id: null,
  device_id: id.toUpperCase(),
  channel: "ios",
  created: stamp(2),
  status: "waiting",
  title: "Hidden title",
  detail: "Hidden details",
};
historyRows = [
  { ...recent, created: stamp(0), user_id: randomUUID(), status: "sent" },
  { ...recent, created: stamp(1), event_id: randomUUID(), status: "sent" },
  { ...recent, created: stamp(10), device_id: id, status: "sent" },
  recent,
  {
    ...recent,
    channel: "email",
    device_id: null,
    created: stamp(3),
    status: "sent",
  },
  {
    ...recent,
    channel: "web",
    device_id: webId,
    created: stamp(4),
    status: "failed",
  },
  { ...recent, device_id: anotherId, created: stamp(21) },
  { ...recent, device_id: randomUUID(), created: stamp(24 * 60 + 1) },
];
const diagnostics = await run(prefs);
assert.deepEqual(diagnostics.recentTests, [
  { channel: "ios", deviceId: id, status: "queued", created: recent.created },
  {
    channel: "email",
    deviceId: null,
    status: "accepted",
    created: historyRows[4].created,
  },
  {
    channel: "web",
    deviceId: webId,
    status: "failed",
    created: historyRows[5].created,
  },
  {
    channel: "ios",
    deviceId: anotherId,
    status: "failed",
    created: historyRows[6].created,
  },
]);
assert(!JSON.stringify(diagnostics).includes("Hidden"));
failHistory = true;
const offline = await save(enabled);
assert.deepEqual(offline.settings, { ...enabled, dailyEmailOnly: true });
assert.deepEqual(offline.recentTests, []);
failHistory = false;
historyRows = [];
const readCount = historyReads;
await run(prefs, { op: "test", channel: "ios", id: randomUUID() }, "mock", 403);
assert.equal(historyReads, readCount);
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
  "Built routes passed. Verified access, opt-in, device ownership, delivery, test status, scan history, replay prevention, quota and recipient isolation. Synthetic data only.",
);
