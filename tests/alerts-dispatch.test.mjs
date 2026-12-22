import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as Settings from "../lib/notification-settings.ts";
import { verifiedMailbox } from "../lib/notification-account.ts";

// Load the shipped Node worker without connecting to the provider or any account.
const code = ts.transpileModule(readFileSync("lib/alert-dispatch.ts", "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
async function scenario({
  email = true,
  available = true,
  stale = false,
  cancelled = false,
  preview = false,
  quiet = false,
  denied = false,
  channel = "email",
  outcome = "sent",
  expired = false,
  test = false,
  rule = channel === "email" ? "internal:portfolio-brief" : "custom",
  portfolio = true,
  prefsOverride = channel === "email" && rule === "internal:portfolio-brief"
    ? { automatic: true, portfolioBrief: email }
    : {},
} = {}) {
  const calls = [],
    changes = [],
    reservations = [];
  const u = {
    id: "aaa",
    email: "test@example.invalid",
    email_confirmed_at: "2026-01-01",
  };
  const prefs = {
    settings: { ...Settings.defaults, preview, email, quiet, ...prefsOverride },
    mailbox: stale ? "previous" : verifiedMailbox(u),
  };
  const job = {
    id: "event1",
    user_id: u.id,
    channel,
    event_id: test ? null : "real",
    title: "Example",
    detail: "Sample",
    attempts: 1,
    device_id: "device",
    lease: "lease-one",
    created: new Date(Date.now() - (expired ? 7200000 : 0)).toISOString(),
  };
  const queue = [job];
  const tables = {
    auryn_notify_settings: prefs,
    auryn_notify_queue: cancelled ? null : job,
    auryn_alert_events: { rule_key: rule },
    auryn_notify_devices: {
      platform: channel,
      fingerprint: "f1",
      target: { channel },
    },
  };
  const db = {
    auth: {
      admin: {
        getUserById: async (id) => ({ data: { user: id === u.id ? u : null } }),
      },
    },
    rpc: async (name) => {
      if (name === "auryn_claim_alerts") return { data: queue.splice(0, 1) };
      if (name !== "auryn_reserve_mail") throw Error(name);
      reservations.push(name);
      return { data: available };
    },
    from: (table) => {
      let patch = null;
      const eq = {};
      const chain = {
        select: () => chain,
        delete: () => {
          patch = "removed";
          return chain;
        },
        update: (v) => {
          patch = v;
          return chain;
        },
        eq: (key, v) => {
          eq[key] = v;
          return chain;
        },
        maybeSingle: async () => ({
          data:
            eq.user_id === u.id &&
            (table !== "auryn_notify_queue" ||
              (eq.id === job.id &&
                eq.lease === job.lease &&
                eq.status === "waiting"))
              ? tables[table]
              : null,
        }),
        then: (f) => {
          changes.push({ table, patch, eq });
          f({ error: null });
        },
      };
      return chain;
    },
  };
  const context = {
    "./notification-settings": { ...Settings, inQuietHours: (s) => s.quiet },
    "./notification-account": { verifiedMailbox },
    "./access-server": {
      getAccess: async () => ({
        admitted: true,
        sampleOnly: denied,
        features: { advanced: true, portfolio },
      }),
    },
    "./alert-delivery": {
      deliverAlert: async (t, m) => {
        calls.push({ t, m });
        return outcome;
      },
    },
  };
  const exp = {};
  new Function("exports", "require", code)(exp, (n) => context[n]);
  const result = await exp.dispatch(db, Date.now() + 20000);
  return { result, calls, changes, reservations };
}
test("mailbox or plan changes and opt-outs invalidate queued messages", async () => {
  for (const opts of [{ stale: true }, { email: false }, { denied: true }]) {
    const x = await scenario(opts);
    assert.equal(x.result.skipped, 1);
    assert.equal(x.calls.length, 0);
    assert.equal(x.reservations.length, 0);
  }
  const atCap = await scenario({ available: false });
  assert.equal(atCap.result.capped, 1);
  assert.equal(atCap.calls.length, 0);
  const ok = await scenario();
  assert.equal(ok.calls[0].t.email, "test@example.invalid");
  assert.equal(ok.result.sent, 1);
});
test("quiet hours defer real events without spending a retry or email, explicit tests expire", async () => {
  const x = await scenario({ quiet: true });
  assert.equal(x.calls.length, 0);
  assert.equal(x.reservations.length, 0);
  assert.equal(x.result.deferred, 1);
  assert.equal(x.changes[0].patch.attempts, 0);
  const demo = await scenario({ test: true, quiet: true });
  assert.equal(demo.calls[0].m.test, true);
  const old = await scenario({ test: true, expired: true });
  assert.equal(old.result.expired, 1);
  assert.equal(old.calls.length, 0);
});
test("push is private by default and expiry only removes the rejected installation", async () => {
  const x = await scenario({ channel: "web", outcome: "invalid" });
  assert.equal(x.calls[0].m.preview, false);
  assert.equal(x.reservations.length, 0);
  assert.deepEqual(x.changes[0].eq, {
    user_id: "aaa",
    id: "device",
    fingerprint: "f1",
  });
  const y = await scenario({ channel: "ios", outcome: "retry", preview: true });
  assert.equal(y.result.deferred, 1);
  assert.equal(y.calls[0].m.preview, true);
  assert.deepEqual(y.changes[0].eq, { id: "event1", lease: "lease-one" });
});

test("stock move delivery follows per-holding consent and the selected channels", async () => {
  const rule = "internal:holding-move";
  const prefsOverride = { automatic: true, holdingMoves: true };
  for (const channel of ["ios", "web", "email"]) {
    const enabled = await scenario({ rule, channel, prefsOverride });
    if (channel === "email") {
      assert.equal(enabled.result.skipped, 1);
      assert.equal(enabled.calls.length, 0);
      assert.equal(enabled.reservations.length, 0);
      continue;
    }
    assert.equal(enabled.result.sent, 1);
    assert.equal(enabled.calls[0].m.preview, false);
    for (const extra of [
      { portfolio: false, prefsOverride },
      {},
      { prefsOverride: { automatic: true } },
    ]) {
      const skip = await scenario({ rule, channel, ...extra });
      assert.equal(skip.result.skipped, 1);
      assert.equal(skip.reservations.length + skip.calls.length, 0);
    }
  }
});
test("closing insights are email-only and recheck permission, address and quota", async () => {
  const rule = "internal:portfolio-brief";
  const prefsOverride = { automatic: true, portfolioBrief: true };
  const ok = await scenario({ rule, prefsOverride });
  assert.equal(ok.result.sent, 1);
  assert.equal(ok.reservations.length, 1);
  for (const extra of [
    { channel: "ios" },
    { channel: "web" },
    { portfolio: false },
    { stale: true },
    { prefsOverride: { automatic: true } },
    { prefsOverride: { automatic: false } },
    { email: false },
  ]) {
    const skip = await scenario({ rule, prefsOverride, ...extra });
    assert.equal(skip.result.skipped, 1);
    assert.equal(skip.reservations.length + skip.calls.length, 0);
  }
  const delayed = await scenario({ rule, prefsOverride, quiet: true });
  assert.equal(delayed.result.deferred, 1);
  assert.equal(delayed.reservations.length, 0);
  assert.equal(
    (await scenario({ rule, prefsOverride, available: false })).result.capped,
    1,
  );
});

test("a lease revoked during dispatch cannot send or overwrite the replacement", async () => {
  for (const channel of ["web", "ios", "email"]) {
    const x = await scenario({ channel, cancelled: true });
    assert.equal(x.calls.length, 0);
    assert.equal(x.changes.length, 0);
    assert.equal(x.result.skipped, 1);
  }
});

test("portfolio preset sends 5% moves by push, only the closing brief by mail", async () => {
  const prefsOverride = {
    automatic: true,
    portfolioBrief: true,
    holdingMoves: true,
    dailyEmailOnly: true,
  };
  for (const rule of [
    "internal:holding-move",
    "internal:morning",
    "manual:price",
    "internal:portfolio",
  ]) {
    const skip = await scenario({ rule, channel: "email", prefsOverride });
    assert.equal(skip.result.skipped, 1);
    assert.equal(skip.reservations.length + skip.calls.length, 0);
  }
  for (const channel of ["ios", "web"]) {
    const ok = await scenario({
      rule: "internal:holding-move",
      channel,
      prefsOverride,
    });
    assert.equal(ok.result.sent, 1);
  }
  const letter = await scenario({
    rule: "internal:portfolio-brief",
    channel: "email",
    prefsOverride,
  });
  assert.equal(letter.result.sent, 1);
  assert.equal(letter.reservations.length, 1);
  const full = { ...Settings.defaults, ...prefsOverride, email: true };
  assert.deepEqual(Settings.parseSettings(full), full);
  for (const override of [
    { automatic: false },
    { email: false },
    { portfolioBrief: false },
    { dailyEmailOnly: "false" },
  ])
    assert.equal(Settings.parseSettings({ ...full, ...override }), null);
});
