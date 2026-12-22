import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import ts from "typescript";
import { evaluateAlert } from "../lib/alert-policy.ts";
import { cleanDocument } from "../lib/documents.ts";
import { quoteHealth } from "../lib/quote-health.ts";
import {
  dayMove,
  dayEvent,
  headlineEvent,
  compareReading,
} from "../lib/alert-updates.ts";

const now = Date.parse("2026-10-26T19:45:00Z");
const prev = "2026-10-25T19:45:00Z";
const q = {
  price: 90,
  changePct: 0,
  previousClose: 100,
  source: "Delayed",
  session: "Regular",
  currency: "USD",
  asOf: "2026-10-26T19:30:00Z",
  stale: false,
};
const rule = (type, threshold = 0) =>
  cleanDocument("alert", { symbol: "IREN", type, threshold, enabled: true });

test("Day changes use a previous close before falling back to reported percent", () => {
  assert.equal(dayMove("IREN", q, now), -10);
  assert.equal(
    dayMove("IREN", { ...q, previousClose: null, changePct: -11 }, now),
    -11,
  );
  assert.equal(
    dayMove("IREN", { ...q, previousClose: null, changePct: null }, now),
    null,
  );
  assert.equal(
    dayMove("BTC/USD", { ...q, previousClose: null, changePct: -11 }, now),
    null,
  );
  for (const patch of [
    { price: null },
    { price: NaN },
    { price: 0 },
    { stale: true },
    { asOf: null },
    { asOf: prev },
    { asOf: "2026-10-26T19:46:00Z" },
    { asOf: "2026-10-26T18:55:00Z" },
  ]) {
    assert.equal(dayEvent(rule("day-down", 10), { ...q, ...patch }, now), null);
  }
});

test("Day events trigger inclusively once per trading date per rule", () => {
  const down = rule("day-down", 10),
    up = rule("day-up", 10);
  const event = dayEvent(down, q, now);
  assert.equal(event.event_key, "price:day-down:2026-10-26");
  assert.equal(
    dayEvent(down, { ...q, price: 80 }, now).event_key,
    event.event_key,
  );
  assert.equal(dayEvent(down, { ...q, price: 90.0001 }, now), null);
  assert.equal(dayEvent(up, q, now), null);
  assert.equal(
    dayEvent(up, { ...q, price: 110 }, now).event_key,
    "price:day-up:2026-10-26",
  );
  assert.equal(dayEvent(up, { ...q, price: 109.999 }, now), null);
  const next = new Date(now + 86400000).toISOString();
  assert.notEqual(
    dayEvent(down, { ...q, asOf: next }, now + 86400000).event_key,
    event.event_key,
  );
  const utcNext = Date.parse("2026-10-27T00:05:00Z");
  assert.equal(
    dayEvent(down, { ...q, asOf: "2026-10-27T00:00:00Z" }, utcNext).event_key,
    event.event_key,
  );
});

test("Input validation, including rejecting accidental price rule fallback", () => {
  for (const [name, invalid] of [
    ["day-down", 101],
    ["day-up", 1001],
    ["day-down", 0],
    ["day-down", "10"],
    ["atlas-change", 0.09],
    ["atlas-change", 10.1],
  ])
    assert.throws(() => rule(name, invalid));
  for (const name of [
    "day-down",
    "day-up",
    "atlas-change",
    "pace-change",
    "analyst-news",
    "insider-news",
    "company-news",
  ]) {
    const r = rule(name, 10);
    assert.equal(
      evaluateAlert(
        r,
        { snapshotId: "x", price: 1, stale: false, filings: [] },
        "",
      ),
      null,
    );
  }
  assert.equal(
    evaluateAlert(
      rule("price-below", 10),
      { snapshotId: "x", price: 10, stale: false, filings: [] },
      "",
    ).event_key,
    "price:price-below:10",
  );
});

test("Headline checks ignore old, undated or future items and deduplicate across link variants", () => {
  const analyst = {
    title: "Analyst raises price target",
    publishedAt: "2026-10-26T19:25:00Z",
    url: "https://example.org/1",
  };
  const insider = {
    ...analyst,
    title: "Director sold shares",
    publishedAt: "2026-10-26T19:30:00Z",
  };
  const feed = [
    { ...analyst, publishedAt: null },
    { ...analyst, publishedAt: "2026-10-26T20:00:00Z" },
    insider,
    analyst,
  ];
  assert.equal(
    headlineEvent(rule("company-news"), feed, "2026-10-26T19:30:00Z", now),
    null,
  );
  const all = headlineEvent(rule("company-news"), feed, prev, now);
  assert.match(all.detail, /Director sold/);
  assert.equal(
    headlineEvent(rule("insider-news"), feed, prev, now).event_key,
    all.event_key,
  );
  const hit = headlineEvent(rule("analyst-news"), feed, prev, now);
  assert.match(hit.detail, /Analyst/);
  assert.equal(
    headlineEvent(
      rule("analyst-news"),
      [{ ...analyst, url: "https://example.org/1?x=y" }],
      prev,
      now,
    ).event_key,
    hit.event_key,
  );
  assert.equal(
    headlineEvent(rule("company-news"), feed, prev, now + 2 * 86400000),
    null,
  );
});

test("Pace ignores first, duplicate and earlier periods even when levels vary", () => {
  const pace = rule("pace-change");
  const a = { at: "2026-08", value: 1, basis: "v7" };
  assert.equal(compareReading(pace, a, null, "a").event, null);
  assert.equal(compareReading(pace, { ...a, value: 3 }, a, "a").baseline, null);
  assert.equal(
    compareReading(pace, { ...a, at: "2026-07", value: 3 }, a, "a").baseline,
    null,
  );
  assert.equal(
    compareReading(pace, { ...a, at: "2026-09" }, a, "a").event,
    null,
  );
  assert.equal(
    compareReading(pace, { ...a, at: "2026-09", value: 0 }, a, "a").event
      .event_key,
    "monthly:change:2026-09",
  );
});

test("Atlas accumulates comparable changes since the first reading then re-arms", () => {
  const atlas = rule("atlas-change", 1);
  const a = { at: "2026-10-21", value: 7.6, basis: "v8" };
  const slight = compareReading(
    atlas,
    { ...a, at: "2026-10-22", value: 8 },
    a,
    "b",
  );
  assert.equal(slight.event, null);
  assert.equal(slight.baseline.value, a.value);
  const next = compareReading(
    atlas,
    { ...a, at: "2026-10-23", value: 8.6 },
    slight.baseline,
    "c",
  );
  assert.match(next.event.detail, /7.60 → 8.60/);
  assert.equal(next.baseline.value, 8.6);
  assert.equal(
    compareReading(
      atlas,
      { ...a, at: "2026-10-24", value: 5, basis: "v9" },
      next.baseline,
      "d",
    ).event,
    null,
  );
});

// Isolate actual monitor declarations. No provider or Supabase credentials are used.
function loadMonitor(quote) {
  const source = ts.createSourceFile(
    "monitor.ts",
    fs.readFileSync("lib/monitor.ts", "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const declarations = source.statements
    .filter((n) => ts.isFunctionDeclaration(n))
    .map((fn) => fn.getText(source).replace("export ", ""))
    .join("\n");
  const js = ts.transpileModule(declarations, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText;
  const bindings = {
    cleanDocument,
    quote,
    quoteHealth,
    createHash,
    evaluateAlert,
    dayEvent,
    dayMove,
    eodNews: assert.fail,
    research: assert.fail,
  };
  return new Function(
    ...Object.keys(bindings),
    js + ";return {createAlertRun,alertQuotes,checkAlerts}",
  )(...Object.values(bindings));
}

test("The shared schedule reuses one ticker while keeping recipients and event keys separate", async () => {
  let calls = 0;
  const { checkAlerts, createAlertRun, alertQuotes } = loadMonitor(
    async (symbol) => {
      calls++;
      return {
        company: { symbol },
        quote: { ...q, asOf: new Date().toISOString() },
      };
    },
  );
  const run = createAlertRun(1);
  const keys = new Set();
  const records = [
    { key: "example", body: rule("day-down", 10), created_at: prev },
  ];
  const query = {
    select: () => query,
    eq: () => query,
    then: (done) => Promise.resolve({ data: records, count: 1 }).then(done),
  };
  const db = {
    from: (table) =>
      table === "auryn_documents"
        ? query
        : {
            upsert: (row) => ({
              select: async () => {
                const key = [row.user_id, row.rule_key, row.event_key].join(
                  "/",
                );
                if (keys.has(key)) return { data: [] };
                keys.add(key);
                return { data: [{ id: key }] };
              },
            }),
          },
  };
  assert.equal((await checkAlerts(db, "u1", undefined, run)).created, 1);
  assert.equal((await checkAlerts(db, "u2", undefined, run)).created, 1);
  assert.equal((await checkAlerts(db, "u1", undefined, run)).created, 0);
  assert.equal((await alertQuotes(run, ["IREN", "IREN"])).IREN.quote.price, 90);
  assert.equal(Object.keys(await alertQuotes(run, ["IREN", "ASTS"])).length, 0);
  assert.equal(keys.size, 2);
  assert.equal(calls, 1);
});

test("Source budgets and deadlines do not start incomplete portfolios", async () => {
  let calls = 0;
  const { createAlertRun, alertQuotes } = loadMonitor(async () => {
    calls++;
    throw Error("unavailable");
  });
  const symbols = ["IREN", "NBIS"];
  const run = createAlertRun(1);
  assert.equal(Object.keys(await alertQuotes(run, symbols)).length, 0);
  assert.equal(
    Object.keys(await alertQuotes(createAlertRun(5, 0), symbols)).length,
    0,
  );
  assert.equal(calls, 0);
  await alertQuotes(run, ["IREN"]);
  await alertQuotes(run, ["IREN"]);
  assert.equal(calls, 1);
});

test("Alert observations follow the delivery zone including a date rollover without changing event identity", () => {
  const down = rule("day-down", 10);
  const us = dayEvent(down, q, now, "America/Chicago");
  const jp = dayEvent(down, q, now, "Asia/Tokyo");
  assert.equal(us.event_key, jp.event_key);
  assert.match(us.detail, /Oct 26, 2026.*2:30 PM CDT/);
  assert.match(jp.detail, /Oct 27, 2026.*4:30 AM/);
  const news = (zone) =>
    headlineEvent(
      rule("company-news"),
      [{ publishedAt: q.asOf, title: "Test" }],
      prev,
      now,
      zone,
    );
  assert.equal(news("Asia/Tokyo").event_key, news("America/Chicago").event_key);
  assert.match(news("Asia/Tokyo").detail, /Oct 27, 2026.*4:30 AM/);
});

test("bad IREN baseline cannot create a daily move alert",()=>{
 const bad={...q,price:12.555,previousClose:405,changePct:-96.9};
 assert.equal(dayMove("IREN",bad,now),null);
 assert.equal(dayMove("IREN",quoteHealth(bad,now),now),null);
 assert.ok(Math.abs(dayMove("IREN",{...bad,previousClose:13.50},now)+7)<1e-6);
});
