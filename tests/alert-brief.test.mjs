import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Exercise the real quote policy and portfolio calculation. Stop only at
// the market-data request boundary, so this test cannot issue network calls.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier === "./monitor" &&
      context.parentURL?.endsWith("/lib/alert-brief.ts")
    ) {
      return {
        shortCircuit: true,
        url: "data:text/javascript,export const alertQuotes = (run,symbols) => run(symbols)",
      };
    }
    return next(specifier, context);
  },
});
const { checkBrief } = await import("../lib/alert-brief.ts");
hooks.deregister();

const user = "self";
const settings = { digest: false, portfolioDrop: 10, zone: "America/Chicago" };
const open = "2026-03-09T15:15:00.000Z";
const shares = (symbol, quantity = 1, asset_type = "EQUITY") => ({
  user_id: user,
  symbol,
  shares: quantity,
  currency: "USD",
  asset_type,
});
const price = (symbol, price, previousClose = 100) => ({
  company: { symbol, assetType: "stock", currency: "USD" },
  quote: {
    stale: false,
    currency: "USD",
    asOf: open,
    session: "Delayed",
    price,
    previousClose,
    changePct: 0,
  },
});
function fixture() {
  const db = {
    now: open,
    events: [],
    lookups: [],
    rows: { APP: price("APP", 80), IREN: price("IREN", 120) },
    lots: [
      shares("APP"),
      shares("IREN"),
      shares("APP", 2),
      shares("USD", 20000, "CASH"),
      { ...shares("OTHER", 3000), user_id: "stranger" },
    ],
    from(table) {
      assert.ok(["portfolio_positions", "auryn_alert_events"].includes(table));
      const lots = table === "portfolio_positions";
      const data = lots ? db.lots : db.events;
      let records = [...data],
        owned = false;
      return {
        select() {
          return this;
        },
        eq(k, v) {
          if (k === "user_id") owned = v === user;
          records = records.filter((r) => r[k] === v);
          return this;
        },
        gt(k, v) {
          records = records.filter((r) => r[k] > v);
          return this;
        },
        lte(k, v) {
          records = records.filter((r) => r[k] <= v);
          return this;
        },
        not(k, op, v) {
          assert.equal(op, "like");
          records = records.filter((r) => !r[k].startsWith(v.slice(0, -1)));
          return this;
        },
        order(k) {
          records.sort((a, b) => b[k].localeCompare(a[k]));
          return this;
        },
        async limit(n) {
          assert.ok(owned);
          return {
            data: records.slice(0, n),
            count: records.length + (lots && db.truncated ? 1 : 0),
          };
        },
        upsert(r, opts) {
          assert.ok(!lots && opts.ignoreDuplicates && r.snapshot_id);
          assert.equal(opts.onConflict, "user_id,rule_key,event_key");
          assert.equal(r.user_id, user);
          assert.equal(r.symbol, "ACCOUNT");
          const found = data.some(
            (old) =>
              old.user_id === r.user_id &&
              old.rule_key === r.rule_key &&
              old.event_key === r.event_key,
          );
          if (!found) data.push({ ...r, created_at: db.now });
          return { select: async () => ({ data: found ? [] : [{ id: 1 }] }) };
        },
      };
    },
    run(symbols) {
      db.lookups.push(symbols);
      return db.rows;
    },
    scan(overrides = {}, at = open) {
      db.now = at;
      return checkBrief(
        db,
        user,
        { ...settings, ...overrides },
        db.run,
        new Date(at),
      );
    },
    morning(at) {
      return db.scan({ portfolioDrop: 0, digest: true }, at);
    },
  };
  return db;
}

test("USD holdings use previous-close weights, aggregate repeat lots and skip cash. One event per market day.", async () => {
  const db = fixture();
  assert.deepEqual(await db.scan({ portfolioDrop: 10.01 }), {
    created: 0,
    failed: 0,
  });
  assert.deepEqual(await db.scan(), { created: 1, failed: 0 });
  assert.deepEqual(await db.scan(), { created: 0, failed: 0 });
  assert.deepEqual(db.lookups, [
    ["APP", "IREN"],
    ["APP", "IREN"],
  ]);
  assert.equal(db.events[0].event_key, "portfolio:2026-03-09");
  assert.match(db.events[0].title, /10\.00%/);
  assert.equal(db.events.length, 1);
});

test("No total is inferred from unsupported, missing, stale, mixed or truncated observations", async () => {
  for (const alter of [
    (db) => delete db.rows.IREN,
    (db) => (db.rows.IREN.quote.stale = true),
    (db) => (db.rows.IREN.quote.asOf = "2026-03-09T14:29:59.000Z"),
    (db) => (db.rows.IREN.quote.asOf = "2026-03-09T15:15:01.000Z"),
    (db) => (db.rows.IREN.quote.asOf = "2026-03-08T15:10:00.000Z"),
    (db) => (db.rows.IREN.quote.currency = "EUR"),
    (db) => (db.rows.IREN.company.symbol = "IRN"),
    (db) => (db.rows.IREN.company.assetType = "crypto"),
    (db) => db.lots.push(shares("BTC/USD", 1, "CRYPTO")),
    (db) => (db.lots[1].currency = null),
    (db) => (db.lots[1].shares = -1),
    (db) => (db.truncated = true),
    (db) =>
      (db.rows.IREN.quote.previousClose = db.rows.IREN.quote.changePct = null),
  ]) {
    const db = fixture();
    alter(db);
    await db.scan();
    assert.equal(db.events.length, 0, String(alter));
  }
});

test("No market requests during weekends, premarket, after hours or disabled monitoring", async () => {
  const db = fixture();
  await db.scan({}, "2026-03-08T15:00:00Z");
  await db.scan({}, "2026-03-09T13:29:00Z");
  await db.scan({}, "2026-03-09T20:46:00Z");
  await db.scan({ portfolioDrop: 0 });
  assert.equal(db.lookups.length, 0);
});

test("Digest respects timezone, account boundaries and stored activity. No user-authored text in notifications.", async () => {
  const db = fixture();
  const base = {
    symbol: "APP",
    user_id: user,
    event_key: "news:1",
    created_at: "2026-03-09T09:00:00.000Z",
    title: "LOOK AT THIS LINK",
  };
  db.events.push(
    base,
    { ...base, user_id: "stranger", symbol: "OTHER" },
    { ...base, event_key: "test:1" },
    { ...base, event_key: "digest:old" },
    { ...base, event_key: "price:1", symbol: "IREN" },
    { ...base, created_at: "2026-03-08T12:59:59.000Z" },
  );
  await db.morning("2026-03-09T12:59:00.000Z");
  assert.equal(db.events.length, 6);
  await Promise.all([
    db.morning("2026-03-09T13:00:00.000Z"),
    db.morning("2026-03-09T13:00:00.000Z"),
  ]);
  await db.morning("2026-03-09T13:40:00.000Z");
  assert.equal(db.events.length, 7);
  const latest = db.events.at(-1);
  assert.equal(latest.event_key, "digest:2026-03-09");
  assert.match(latest.detail, /^2 alerts/);
  assert.match(latest.detail, /IREN price/);
  assert.match(latest.detail, /APP news/);
  assert.doesNotMatch(latest.detail, /OTHER|LINK/);
  assert.equal(db.lookups.length, 0);
});

test("Local 8 AM follows both DST changes without a duplicate or skipped hour of activity", async () => {
  const db = fixture();
  const add = (created_at) =>
    db.events.push({
      user_id: user,
      event_key: "price:1",
      symbol: "APP",
      created_at,
    });
  await db.morning("2026-03-07T14:00:00.000Z");
  assert.match(db.events.at(-1).detail, /No new alerts/);
  add("2026-03-07T13:30:00.000Z");
  await db.morning("2026-03-08T13:00:00.000Z");
  assert.match(db.events.at(-1).detail, /No new alerts/);
  await db.morning("2026-10-31T13:00:00.000Z");
  add("2026-10-31T13:30:00.000Z");
  await db.morning("2026-11-01T14:00:00.000Z");
  assert.match(db.events.at(-1).detail, /^1 alert since your last briefing/);
});
