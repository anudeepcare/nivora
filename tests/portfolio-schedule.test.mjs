import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";
import * as settings from "../lib/notification-settings.ts";

// Run the same route as the installed scheduler with a local one-time ticket
// and no network. All fixtures are replaced between requests.
const source = ts.transpileModule(
  readFileSync("app/api/jobs/notifications/route.ts", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;

async function run(accounts, accepted = true) {
  const events = [],
    summaries = [];
  const remaining = [...accounts];
  const db = {
    rpc: async (name) => {
      if (name === "auryn_consume_tick") return { data: accepted };
      assert.equal(name, "auryn_scan_accounts");
      const row = remaining.shift();
      return {
        data: row
          ? [
              {
                user_id: row.id,
                settings: {
                  ...settings.defaults,
                  automatic: true,
                  ...row.options,
                },
              },
            ]
          : [],
      };
    },
  };
  const budget = { open: () => true, remaining: () => 36 };
  const modules = {
    "smart-scan": { smartScan: async () => 0 },
    "access-server": {
      accessDb: () => db,
      getAccess: async (id) => {
        const row = accounts.find((r) => r.id === id);
        return {
          admitted: true,
          sampleOnly: !!row.sample,
          features: { advanced: true, portfolio: !row.restricted },
        };
      },
    },
    server: {
      privateJson: (x) => x,
      HttpError: class extends Error {
        constructor(m, status) {
          super(m);
          this.status = status;
        }
      },
      failure: (e) => ({ error: e.status || 500 }),
    },
    "provider-budget": { backgroundWork: (fn) => fn() },
    monitor: {
      createAlertRun: () => budget,
      checkAlerts: async (_, id, __, shared, zone) => {
        assert.equal(shared, budget);
        assert.equal(
          zone,
          accounts.find((a) => a.id === id).options?.zone ??
            settings.defaults.zone,
        );
        events.push("check " + id);
        if (accounts.find((a) => a.id === id).broken)
          throw Error("Optional upstream failed");
        return { checked: 1, errors: [] };
      },
    },
    "alert-dispatch": {
      dispatch: async () => {
        events.push("dispatch");
        return {};
      },
    },
    "alert-brief": {
      checkBrief: async (_, id, opts, shared) => {
        assert.equal(shared, budget);
        events.push("brief " + id);
        summaries.push(opts);
        return { failed: 0 };
      },
    },
    "notification-account": { alertDb: db => db, online: () => true },
    "notification-settings": settings,
  };
  const api = {};
  new Function("require", "exports", source)((name) => {
    const mod = modules[name.replace("@/lib/", "")];
    assert.ok(mod, name);
    return mod;
  }, api);
  const result = await api.POST(
    new Request("https://example.invalid/notifications", {
      method: "POST",
      headers: { authorization: "Bearer 00000000-0000-0000-0000-000000000001" },
    }),
  );
  return { result, events, summaries };
}
test("each portfolio preference runs alone and a broken price rule does not cancel the closing brief", async () => {
  const { result, events, summaries } = await run([
    { id: "move", options: { holdingMoves: true, zone: "Asia/Kolkata" } },
    {
      id: "mail",
      options: { email: true, portfolioBrief: true },
      broken: true,
    },
  ]);
  assert.deepEqual(events, [
    "dispatch",
    "check move",
    "brief move",
    "check mail",
    "brief mail",
    "dispatch",
  ]);
  assert.equal(result.unavailable, 1);
  assert.equal(result.checked, 1);
  assert.equal(result.scanned, 2);
  assert.deepEqual(
    summaries.map((o) => [
      o.holdingMoves,
      o.portfolioBrief,
      o.digest,
      o.portfolioDrop,
    ]),
    [
      [true, false, false, 0],
      [false, true, false, 0],
    ],
  );
});
test("disabled, sample, invalid and restricted accounts cannot schedule portfolio briefs", async () => {
  const options = {
    email: true,
    holdingMoves: true,
    portfolioBrief: true,
    portfolioDrop: 5,
  };
  const { events, result, summaries } = await run([
    { id: "off", options: { automatic: false } },
    { id: "demo", sample: true, options },
    { id: "invalid", options: { ...options, email: false } },
    { id: "denied", options, restricted: true },
    { id: "digest", options: { ...options, digest: true }, restricted: true },
    { id: "legacy" },
  ]);
  assert.deepEqual(events, [
    "dispatch",
    "check denied",
    "check digest",
    "brief digest",
    "check legacy",
    "dispatch",
  ]);
  assert.equal(result.scanned, 3);
  assert.equal(result.unavailable, 0);
  assert.deepEqual(summaries, [
    { ...settings.defaults, automatic: true, email: true, digest: true },
  ]);
});
test("a rejected scheduler ticket cannot dispatch even previously queued events", async () => {
  const { result, events } = await run(
    [{ id: "move", options: { holdingMoves: true } }],
    false,
  );
  assert.equal(result.error, 401);
  assert.deepEqual(events, []);
});
