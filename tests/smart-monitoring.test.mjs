import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  tier,
  forms,
  parseSmart,
  initialSmart,
  classify,
} from "../lib/smart-policy.ts";
test("smart tiers suppress reversals within a band and skip intermediate pushes", () => {
  assert.deepEqual(
    [2, 3, 4.99, 5, -10.01, 15, 26].map((n) => tier(n, 0)),
    [0, 3, 3, 5, 10, 15, 20],
  );
  assert.equal(tier(-8, 10), 0);
  assert.equal(tier(21, 5), 20);
  assert.equal(tier(NaN, 0), 0);
});
test("favorites, consent, headlines and EDGAR validation", () => {
  assert.equal(
    parseSmart({ ...initialSmart, favorites: "app, APP BTC/USD" }).favorites,
    "APP,BTC/USD",
  );
  assert.equal(parseSmart({ ...initialSmart, watch: "false" }), null);
  assert.equal(classify("Company announces a public offering"), "Financing");
  assert.equal(classify("Earnings released"), "Results and outlook");
  const row = {
    form: ["10-K", "8-K"],
    accessionNumber: ["0001234567-26-123456", "junk"],
    primaryDocument: ["x.htm", "../"],
    filingDate: ["2026-01-10", "2026-01-10"],
  };
  assert.equal(forms(row, "0012", "2026-01-11").length, 1);
  assert.equal(
    forms(row, "0012", "2026-01-11")[0].url,
    "https://www.sec.gov/Archives/edgar/data/12/000123456726123456/x.htm",
  );
});
test("real migrations, consent, push budget, inbox, closing mail and isolation", async () => {
  const db = new PGlite();
  const user = "00000000-0000-4000-8000-000000000001",
    device = "00000000-0000-4000-8000-000000000002";
  const migrate = async (name) =>
    db.exec(
      await readFile(
        new URL("../supabase/migrations/" + name + ".sql", import.meta.url),
        "utf8",
      ),
    );
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);insert into auth.users values('${user}');
 create function auth.uid() returns uuid language sql stable as $$select '${user}'::uuid$$;grant usage on schema auth to authenticated;`);
    for (const name of [
      "202610170000_workspace_base",
      "202610170003_research_workspace",
      "202612200001_alerts_delivery",
      "202612210001_alert_privacy",
      "202612210002_daily_email_only",
      "202612210003_signal_delivery",
      "202612210003_signal_delivery",
    ])
      await migrate(name);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select * from auryn_signal_state"));
    await db.exec("set role service_role");
    await db.query("select user_id,symbol from watchlist_items");
    await db.query(
      "insert into auryn_notify_settings(user_id,settings,mailbox)values($1,$2,'fixture')",
      [
        user,
        JSON.stringify({
          email: true,
          automatic: true,
          smart: { mode: "Balanced" },
          portfolioBrief: true,
        }),
      ],
    );
    await db.query("select auryn_attach_device($1,$2,'ios','fixture','{}')", [
      user,
      device,
    ]);
    const post = async (rule, key) =>
      db.query(
        "insert into auryn_alert_events(user_id,rule_key,event_key,symbol,title,detail,snapshot_id) values($1,$2,$3,'APP','test','example','sample') on conflict do nothing",
        [user, rule, key],
      );
    await post("internal:smart-inbox", "a");
    for (let i = 0; i < 10; i++) await post("internal:smart-move", "b" + i);
    await post("internal:smart-urgent", "c");
    await post("internal:portfolio-brief", "d");
    await post("internal:portfolio-brief", "e");
    const queue = async () =>
      (await db.query("select channel,story_key from auryn_notify_queue")).rows;
    const rows = await queue();
    assert.equal(rows.filter((r) => r.channel === "ios").length, 7);
    assert.equal(rows.filter((r) => r.channel === "email").length, 1);
    assert.match(rows.find((r) => r.channel === "email").story_key, /^close:/);
    await db.query("update auryn_notify_settings set settings='{}'");
    assert.equal((await queue()).length, 0);
  } finally {
    await db.close();
  }
});

import ts from "typescript";
import * as policy from "../lib/smart-policy.ts";
import * as crypto from "node:crypto";
test("scanner combines three sources and tracks both directions without repeat pushes", async () => {
  const source = await readFile("lib/smart-scan.ts", "utf8");
  const mod = {};
  const stubs = {
    "node:crypto": crypto,
    "./smart-policy": policy,
    "./format": { symbolInput: (s) => s },
    "./home-feed": { marketDay: () => "2026-12-21" },
    "./quote-clock": {
      usQuoteClock: () => ({ scheduled: true, minutes: 640, close: 960 }),
    },
    "./alert-updates": { dayMove: (_, q) => q.changePct },
  };
  new Function(
    "require",
    "exports",
    ts.transpile(source, {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    }),
  )((k) => stubs[k], mod);
  let memory = null,
    move = 3,
    calls = 0;
  const events = [];
  const db = {
    from(table) {
      return {
        select() {
          return this;
        },
        eq(_, id) {
          assert.equal(id, "tester");
          return this;
        },
        limit() {
          return {
            data:
              table === "watchlist_items"
                ? [{ symbol: "APP" }]
                : [{ symbol: "APP", shares: 3, currency: "USD" }],
          };
        },
        maybeSingle() {
          return { data: memory };
        },
        upsert(rows) {
          if (table === "auryn_signal_state") memory = structuredClone(rows);
          else events.push(...rows);
          return {};
        },
      };
    },
  };
  const quote = Object.assign(
    async (symbol) => {
      calls++;
      return {
        company: { symbol },
        quote: {
          price: 100 + move,
          currency: "USD",
          previousClose: 100,
          asOf: new Date().toISOString(),
          changePct: move,
        },
      };
    },
    { cached: () => false },
  );
  const options = {
    ...initialSmart,
    mode: "Balanced",
    favorites: "APP",
    news: false,
    research: false,
    filings: false,
  };
  for (move of [3, 5, 7, 10, 6, -5, -8])
    assert.equal(
      await mod.smartScan(
        db,
        "tester",
        options,
        { open: () => true, remaining: () => 30, quote },
        false,
        "America/Chicago",
      ),
      0,
    );
  assert.equal(calls, 7);
  assert.deepEqual(
    events.map((e) => e.rule_key),
    [
      "internal:smart-inbox",
      "internal:smart-move",
      "internal:smart-urgent",
      "internal:smart-move",
    ],
  );
});
