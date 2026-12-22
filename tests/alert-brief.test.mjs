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
        upsert(rows, opts) {
          assert.ok(!lots && opts.ignoreDuplicates);
          assert.equal(opts.onConflict, "user_id,rule_key,event_key");
          const inserted = [];
          for (const r of rows) {
            assert.equal(r.snapshot_id, r.event_key);
            assert.equal(r.user_id, user);
            if (r.rule_key !== "internal:holding-move")
              assert.equal(r.symbol, "ACCOUNT");
            const found = data.some(
              (old) =>
                old.user_id === r.user_id &&
                old.rule_key === r.rule_key &&
                old.event_key === r.event_key,
            );
            if (!found) {
              data.push({ created_at: db.now, ...r });
              inserted.push({ id: data.length });
            }
          }
          return { select: async () => ({ data: inserted }) };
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
  db.budget = 36;
  db.cached = new Set();
  db.run.remaining = () => db.budget;
  db.run.quote = { cached: (symbol) => db.cached.has(symbol) };
  db.run.open = () => !db.expired;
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

const moving = { holdingMoves: true, portfolioDrop: 0 };
const insights = { portfolioBrief: true, portfolioDrop: 0 };
const close = "2026-03-09T20:00:00Z";
function timestamp(db, date) {
  for (const { quote } of Object.values(db.rows)) quote.asOf = date;
}

test("Exactly ±5% triggers once per ticker, direction, user and New York date, even with repeated lots and concurrent polls", async () => {
  const db = fixture();
  db.rows.APP = price("APP", 9.5, 10);
  db.rows.IREN = price("IREN", 10.5, 10);
  db.rows.IREN.quote.changePct = -22; // A real previous close takes precedence.
  const stranger = {
    user_id: "stranger",
    rule_key: "internal:holding-move",
    event_key: "holding-move:2026-03-09:APP:down",
  };
  db.events.push(stranger);
  const checks = await Promise.all([db.scan(moving), db.scan(moving)]);
  assert.equal(checks[0].created + checks[1].created, 2);
  assert.deepEqual(await db.scan(moving), { created: 0, failed: 0 });
  const own = db.events.filter((row) => row.user_id === user);
  assert.deepEqual(
    own.map((row) => row.event_key),
    ["holding-move:2026-03-09:APP:down", "holding-move:2026-03-09:IREN:up"],
  );
  assert.equal(own[0].rule_key, "internal:holding-move");
  assert.equal(own[0].title, "Holding move · APP down 5.00%");
  assert.equal(own[1].title, "Holding move · IREN up 5.00%");
  assert.equal(own[1].symbol, "IREN");
  assert.match(own[0].detail, /previous close/);
  assert.match(own[0].detail, /Mar 9, 2026.*10:15 AM CDT/);
  assert.deepEqual(db.lookups[0], ["APP", "IREN"]);
  db.rows.APP.quote.price = 10.6;
  assert.equal((await db.scan(moving)).created, 1);
  assert.equal(db.events.at(-1).event_key, "holding-move:2026-03-09:APP:up");
  const tomorrow = "2026-03-10T15:15:00.000Z";
  timestamp(db, tomorrow);
  assert.equal((await db.scan(moving, tomorrow)).created, 2);
  assert.equal(db.events.at(-1).event_key, "holding-move:2026-03-10:IREN:up");
});

test("Sub-threshold moves never trigger, including values that round to 5.00%", async () => {
  const db = fixture();
  db.rows.APP.quote.price = 95.0001;
  db.rows.IREN.quote.price = 104.9999;
  assert.deepEqual(await db.scan(moving), { created: 0, failed: 0 });
  assert.equal(db.events.length, 0);
});

test("Daily insights cover distinct USD stocks, weight repeated lots, rank percentage changes and share one lookup with the aggregate drop and alerts", async () => {
  const db = fixture();
  timestamp(db, close);
  const all = { holdingMoves: true, portfolioBrief: true };
  assert.deepEqual(await db.scan(all, close), { created: 4, failed: 0 });
  assert.deepEqual(db.lookups, [["APP", "IREN"]]);
  const event = db.events.find(
    (row) => row.rule_key === "internal:portfolio-brief",
  );
  assert.equal(event.title, "Daily portfolio insights");
  assert.equal(event.event_key, "portfolio-brief:2026-03-09");
  assert.match(event.detail, /Weighted stock move -10\.00%/);
  assert.match(event.detail, /1 up, 1 down, 0 flat/);
  assert.match(event.detail, /Top gainer IREN \+20\.00%/);
  assert.match(event.detail, /Top loser APP -20\.00%/);
  assert.doesNotMatch(event.detail, /OTHER|20000|\$|shares|stranger/);
  assert.equal((await db.scan(all, close)).created, 0);
  assert.equal((await db.scan(insights, close)).created, 0);
  assert.equal(db.lookups.length, 2); // already-briefed account makes no brief-only request
});

test("Breadth counts flat and rising tickers once, picks the highest percentage gainer, omits nonexistent losers", async () => {
  const db = fixture();
  db.rows.APP.quote.price = 110; // largest dollar gain at three units, not largest percentage
  db.rows.NBIS = price("NBIS", 100);
  db.lots.push(shares("NBIS"));
  timestamp(db, close);
  await db.scan(insights, close);
  const text = db.events[0].detail;
  assert.match(text, /2 up, 0 down, 1 flat/);
  assert.match(text, /Top gainer IREN \+20\.00%/);
  assert.doesNotMatch(text, /Top loser/);
  assert.match(text, /Weighted stock move \+10\.00%/);
});

test("Partial coverage omits the weighted percent, computes breadth only from verified stocks, excludes stale and conflicting lots", async () => {
  for (const alter of [
    (db) => delete db.rows.IREN,
    (db) => (db.rows.IREN.quote.stale = true),
    (db) => (db.rows.IREN.quote.price = NaN),
    (db) => (db.rows.IREN.quote.asOf = "2026-03-09T19:14:59Z"),
    (db) => (db.rows.IREN.quote.asOf = "2026-03-09T20:00:01Z"),
    (db) => (db.rows.IREN.quote.asOf = "2026-03-06T20:00:00Z"),
    (db) => (db.rows.IREN.company.symbol = "ASTS"),
    (db) => (db.rows.IREN.company.assetType = "crypto"),
    (db) => (db.rows.IREN.company.currency = "EUR"),
    (db) => (db.rows.IREN.quote.currency = "EUR"),
    (db) => (db.rows.IREN.quote.session = "After-hours"),
    (db) => {
      db.rows.IREN.quote.previousClose = null;
      db.rows.IREN.quote.changePct = 50;
    },
    (db) => (db.rows.IREN.quote.previousClose = 0),
    (db) => (db.lots[1].currency = "CAD"),
    (db) => (db.lots[1].shares = 0),
    (db) => db.lots.push({ ...shares("IREN"), currency: "EUR" }),
  ]) {
    const db = fixture();
    timestamp(db, close);
    alter(db);
    assert.deepEqual(
      await db.scan({ ...moving, portfolioBrief: true }, close),
      { created: 2, failed: 0 },
      String(alter),
    );
    const brief = db.events.find(
      (event) => event.rule_key === "internal:portfolio-brief",
    );
    assert.match(brief.detail, /Partial coverage/);
    assert.match(brief.detail, /0 up, 1 down, 0 flat/);
    assert.doesNotMatch(brief.detail, /Weighted stock move|IREN|Top gainer/);
    assert.deepEqual(
      db.events
        .filter((event) => event.rule_key === "internal:holding-move")
        .map((event) => event.symbol),
      ["APP"],
    );
  }
});

test("No close or holding event is inferred for an incomplete portfolio, missing data, or an expired job", async () => {
  for (const alter of [
    (db) => (db.rows = {}),
    (db) => (db.truncated = true),
    (db) =>
      (db.lots = [shares("USD", 1, "CASH"), shares("BTC/USD", 1, "CRYPTO")]),
    (db) => (db.expired = true),
    (db) => {
      for (const row of Object.values(db.rows)) row.quote.session = "Premarket";
    },
    (db) => {
      for (const row of Object.values(db.rows))
        row.quote.asOf = "2026-03-09T20:01:00Z";
    },
  ]) {
    const db = fixture();
    timestamp(db, close);
    alter(db);
    assert.deepEqual(
      await db.scan(
        { ...moving, portfolioBrief: true },
        "2026-03-09T20:05:00Z",
      ),
      { created: 0, failed: 0 },
      String(alter),
    );
    assert.equal(db.events.length, 0);
  }
});

test("Weekday close follows New York time including DST and the delayed-quote cutoff, independently of the account zone", async () => {
  for (const [at, observed, expected] of [
    ["2026-03-06T20:59:59Z", "2026-03-06T20:55:00Z", 0],
    ["2026-03-06T21:00:00Z", "2026-03-06T20:55:00Z", 1],
    ["2026-03-07T21:00:00Z", "2026-03-07T21:00:00Z", 0],
    ["2026-03-09T19:59:59Z", "2026-03-09T19:55:00Z", 0],
    ["2026-03-09T20:00:00Z", "2026-03-09T19:55:00Z", 1],
    ["2026-03-09T20:45:00Z", close, 1],
    ["2026-03-09T20:46:00Z", close, 0],
  ]) {
    const db = fixture();
    timestamp(db, observed);
    const options = { ...insights, zone: "Asia/Tokyo" };
    const checks = await Promise.all([
      db.scan(options, at),
      db.scan(options, at),
    ]);
    assert.equal(checks[0].created + checks[1].created, expected, at);
    if (!expected) assert.equal(db.lookups.length, 0);
  }
});

test("Large portfolios rotate below the shared budget, reuse cached quotes, and cannot produce a partial aggregate", async () => {
  const db = fixture();
  const names = Array.from({ length: 80 }, (_, i) => "T" + i);
  db.lots = names.map((name) => shares(name));
  for (const name of names) db.rows[name] = price(name, 90);
  db.cached.add("T0");
  db.budget = 35;
  timestamp(db, close);
  const options = { holdingMoves: true, portfolioBrief: true };
  for (const at of [close, "2026-03-09T20:05:00Z", "2026-03-09T20:10:00Z"]) {
    await db.scan(options, at);
  }
  for (const lookup of db.lookups) {
    assert.equal(lookup.length, 36);
    assert.ok(lookup.includes("T0"));
    assert.equal(new Set(lookup).size, 36);
  }
  assert.equal(new Set(db.lookups.flat()).size, 80);
  assert.equal(
    db.events.filter((row) => row.rule_key === "internal:holding-move").length,
    80,
  );
  assert.ok(!db.events.some((row) => row.rule_key === "internal:portfolio"));
  assert.match(
    db.events.find((row) => row.rule_key === "internal:portfolio-brief").detail,
    /36 of 80/,
  );
  db.budget = 0;
  db.cached.clear();
  await db.scan(options, "2026-03-09T20:15:00Z");
  assert.equal(db.lookups.length, 3);
});

test("An event for another account never suppresses this user's brief, and a non-USD asset precludes an overall return", async () => {
  const db = fixture();
  db.events.push({
    user_id: "stranger",
    rule_key: "internal:portfolio-brief",
    event_key: "portfolio-brief:2026-03-09",
  });
  db.lots.push({ ...shares("SAP"), currency: "EUR" });
  timestamp(db, close);
  const options = { portfolioBrief: true };
  assert.deepEqual(await db.scan(options, close), { created: 1, failed: 0 });
  assert.equal(db.events.at(-1).user_id, user);
  assert.equal(db.events.at(-1).rule_key, "internal:portfolio-brief");
  assert.match(db.events.at(-1).detail, /Overall move unavailable/);
  assert.doesNotMatch(db.events.at(-1).detail, /Weighted stock move|SAP/);
  assert.deepEqual(db.lookups, [["APP", "IREN"]]);
});

test("Only the original drop rule can use provider changes without an explicit close", async () => {
  const db = fixture();
  for (const { quote } of Object.values(db.rows)) {
    quote.previousClose = null;
    quote.changePct = -12;
  }
  timestamp(db, close);
  assert.deepEqual(
    await db.scan({ holdingMoves: true, portfolioBrief: true }, close),
    { created: 1, failed: 0 },
  );
  assert.equal(db.events[0].rule_key, "internal:portfolio");
});

test("Automatic holding observations exclude the seconds just after the regular close and respect disabled flags", async () => {
  const db = fixture();
  timestamp(db, "2026-03-09T20:00:01Z");
  await db.scan({ ...moving, portfolioBrief: true }, "2026-03-09T20:04:00Z");
  assert.equal(db.events.length, 0);
  timestamp(db, close);
  await db.scan(
    { holdingMoves: false, portfolioBrief: false, portfolioDrop: 0 },
    close,
  );
  assert.equal(db.lookups.length, 1);
  assert.equal(db.events.length, 0);
});

test("A 72-stock portfolio reaches both pages when account scans skip five-minute ticks", async () => {
  const names = Array.from({ length: 72 }, (_, i) => "T" + i);
  for (const interval of [10, 5, 20, 40]) {
    // Check each phase of the account schedule, including either side of a pass boundary.
    for (let phase = 0; phase < interval * 2; phase += 5) {
      const db = fixture();
      db.lots = names.map((name) => shares(name));
      db.rows = Object.fromEntries(
        names.map((name) => [name, price(name, 105)]),
      );
      let created = 0;
      for (let scan = 0; scan < 3; scan++) {
        const now = new Date(
          Date.parse(open) + (phase + scan * interval) * 60000,
        ).toISOString();
        timestamp(db, now);
        const result = await db.scan(moving, now);
        assert.equal(result.failed, 0);
        created += result.created;
        assert.equal(new Set(db.lookups.at(-1)).size, db.budget);
      }
      const description = interval + " minute cadence with phase " + phase;
      assert.equal(new Set(db.lookups.flat()).size, names.length, description);
      assert.equal(created, names.length, description);
    }
  }
});

test("Portfolio observations use the delivery zone's actual date and offset but deduplicate by trading date", async () => {
  const db = fixture();
  const at = "2026-12-21T20:55:00Z";
  timestamp(db, at);
  assert.equal(
    (await db.scan({ ...moving, zone: "Asia/Tokyo" }, at)).created,
    2,
  );
  assert.match(db.events[0].event_key, /:2026-12-21:/);
  assert.match(db.events[0].detail, /Dec 22, 2026.*5:55 AM/);
  assert.doesNotMatch(db.events[0].detail, /\bET\b/);
  assert.equal(
    (await db.scan({ ...moving, zone: "America/Chicago" }, at)).created,
    0,
  );
});

test("US holidays skip the market request. Short days send one closing brief and ignore post-close trades.", async () => {
  for (const date of ["2026-12-25", "2027-11-25", "2028-07-04"]) {
    const db = fixture();
    const at = date + "T16:15:00Z";
    timestamp(db, at);
    assert.equal(
      (await db.scan({ ...moving, portfolioBrief: true }, at)).created,
      0,
    );
    assert.deepEqual(db.lookups, []);
  }
  for (const close of [
    "2026-12-24T18:00:00Z",
    "2027-11-26T18:00:00Z",
    "2028-07-03T17:00:00Z",
  ]) {
    const db = fixture();
    const when = (s) => new Date(Date.parse(close) + s * 1000).toISOString();
    timestamp(db, when(-1));
    assert.equal((await db.scan(insights, when(-1))).created, 0);
    timestamp(db, close);
    assert.equal((await db.scan(insights, close)).created, 1);
    assert.equal((await db.scan(insights, when(300))).created, 0);
    assert.equal(
      db.events[0].event_key,
      "portfolio-brief:" + close.slice(0, 10),
    );
    const late = fixture();
    timestamp(late, when(1));
    assert.equal(
      (
        await late.scan(
          { ...moving, portfolioBrief: true, portfolioDrop: 1 },
          when(300),
        )
      ).created,
      0,
    );
    assert.equal(late.lookups.length, 1);
    assert.equal(
      (await late.scan({ ...moving, portfolioBrief: true }, when(46 * 60)))
        .created,
      0,
    );
    assert.equal(late.lookups.length, 1);
    const delayed = fixture();
    timestamp(delayed, close);
    assert.equal((await delayed.scan(insights, when(45 * 60))).created, 1);
  }
});

test("independent stock and crypto thresholds, stale isolation and daily deduplication", async () => {
  for (const missing of ["none", "BTC/USD", "APP"]) {
    const db = fixture();
    db.lots.push(
      shares("BTC/USD", 1, "CRYPTO"),
      shares("BTC/USD", 2, "CRYPTO"),
    );
    const btc = price("BTC/USD", 88);
    btc.company.assetType = "crypto";
    btc.quote.session = "Continuous market";
    db.rows["BTC/USD"] = btc;
    delete db.rows[missing];
    await db.scan();
    await db.scan();
    assert.equal(
      db.events.filter((e) => e.title.startsWith("Stock holdings")).length,
      missing === "APP" ? 0 : 1,
    );
    assert.equal(
      db.events.filter((e) => e.title.startsWith("Crypto holdings")).length,
      missing === "BTC/USD" ? 0 : 1,
    );
  }
});
test("crypto holding can trigger when stock market is closed, never on a stale quote", async () => {
  const db = fixture(),
    weekend = "2026-03-08T15:00:00Z";
  db.lots.push(shares("ETH/USD", 1, "CRYPTO"));
  const eth = price("ETH/USD", 107);
  eth.company.assetType = "crypto";
  eth.quote.session = "Continuous market";
  db.rows["ETH/USD"] = eth;
  await db.scan(moving, weekend);
  assert.equal(db.events.length, 0);
  eth.quote.asOf = weekend;
  await db.scan(moving, weekend);
  await db.scan(moving, weekend);
  assert.deepEqual(
    db.events.map((x) => x.symbol),
    ["ETH/USD"],
  );
});
test("continuous quotes observed after the scan started must already have arrived", async (t) => {
  const db = fixture(), started = "2026-03-08T15:00:00Z";
  const received = Date.parse(started) + 4000;
  t.mock.method(Date, "now", () => received);
  db.lots.push(shares("BTC/USD", 1, "CRYPTO"));
  const btc = price("BTC/USD", 107);
  btc.company.assetType = "crypto";
  btc.quote.session = "Continuous market";
  db.rows["BTC/USD"] = btc;
  btc.quote.asOf = new Date(received + 1000).toISOString();
  await db.scan(moving, started);
  assert.equal(db.events.length, 0);
  btc.quote.asOf = new Date(received - 1000).toISOString();
  await db.scan(moving, started);
  assert.deepEqual(db.events.map(e => e.symbol), ["BTC/USD"]);
});
test("only dated EODHD indicative crypto qualifies through 20 minutes", async () => {
  for (const [minutes, stale, source, expected] of [
    [15,false,"EODHD · delayed / indicative",1],
    [21,false,"EODHD · delayed / indicative",0],
    [15,true,"EODHD · delayed / indicative",0],
    [15,false,"Live",0],
  ]) {
    const db = fixture();
    db.lots.push(shares("BTC/USD",1,"CRYPTO"));
    const btc = price("BTC/USD",107);
    btc.company.assetType = "crypto";
    Object.assign(btc.quote,{source,stale,session:"Continuous market · indicative",asOf:new Date(Date.parse(open)-minutes*60000).toISOString()});
    db.rows["BTC/USD"] = btc;
    await db.scan(moving,open);
    assert.equal(db.events.filter(e=>e.symbol==="BTC/USD").length,expected);
  }
});
