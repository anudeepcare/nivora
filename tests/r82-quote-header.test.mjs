import assert from "node:assert/strict";
import test from "node:test";
import { stockHeaderSession, sessionMove } from "../lib/format.ts";
import {
  selectPriceReference,
  settledPriceBars,
} from "../lib/price-reference.ts";

const now = new Date("2026-12-24T21:41:00Z");
const q = {
  currency: "USD",
  session: "Live · after-hours",
  price: 757.6,
  previousClose: 771.03,
  sessionClose: null,
  asOf: now.toISOString(),
  changePct: -1.74,
  source: "EODHD · streaming venue trades",
  stale: false,
};
function bar(time, close) {
  return { time, open: close, close, high: close, low: close, volume: 100 };
}
const previous = bar("2026-12-23", 771.03);

test("MU on an early close day never labels the prior day move as after-hours", () => {
  const r = {
    company: {
      symbol: "MU",
      exchange: "NASDAQ",
      assetType: "stock",
      currency: "USD",
    },
    history: [previous, bar("2026-12-24", 756.3)],
    quote: q,
    retrievedAt: now.toISOString(),
  };
  const basis = selectPriceReference(r, now.getTime()).basis;
  const latest = settledPriceBars(r, now.getTime()).at(-1);
  assert.equal(basis, "quote");
  assert.equal(latest.time, previous.time);
  const header = stockHeaderSession("MU", q, basis, latest, now);
  assert.equal(header.change, null);
  assert.equal(header.note, null);
  assert.equal(header.rangeNote, "Range close $771.03 · Dec 23, 2026");
});

test("A verified regular close and the chart close retain their different dates", () => {
  const header = stockHeaderSession(
    "MU",
    { ...q, sessionClose: 756.3 },
    "quote",
    previous,
    now,
  );
  assert.ok(Math.abs(header.change - (757.6 / 756.3 - 1) * 100) < 1e-8);
  assert.equal(header.note, "Regular close $756.30 · Dec 24, 2026");
  assert.equal(header.rangeNote, "Range close $771.03 · Dec 23, 2026");
});

test("A validated same-day close supports the session comparison without duplication", () => {
  const when = new Date("2026-12-23T22:45:00Z");
  const trade = { ...q, price: 99, asOf: when.toISOString() };
  const header = stockHeaderSession(
    "MU",
    trade,
    "quote",
    bar("2026-12-23", 100),
    when,
  );
  assert.equal(header.change, -1);
  assert.equal(header.note, "Regular close $100.00 · Dec 23, 2026");
  assert.equal(header.rangeNote, null);
  assert.equal(trade.sessionClose, null);
});

test("Stale secondary CRDO quote carries the local date and price with no live claim", () => {
  const old = { ...q, stale: true, asOf: "2026-12-24T18:46:00Z", price: 93.85 };
  const header = stockHeaderSession(
    "CRDO",
    old,
    "settled-close",
    bar("2026-12-23", 96.99),
    now,
  );
  assert.equal(header.phase, null);
  assert.equal(header.change, null);
  assert.equal(header.rangeNote, null);
  assert.match(header.note, /^Last after-hours trade · .+ · .+ · \$93\.85$/);
  assert.doesNotMatch(header.note, /live/i);
});

test("Premarket uses the previous trading close across Christmas and a weekend", () => {
  const when = new Date("2026-12-28T12:20:00Z");
  const pre = {
    ...q,
    session: "Live · premarket",
    previousClose: null,
    asOf: when.toISOString(),
    price: 101,
  };
  const header = stockHeaderSession(
    "GOOGL",
    pre,
    "quote",
    bar("2026-12-24", 100),
    when,
  );
  assert.equal(header.change, 1);
  assert.equal(header.note, "Previous close $100.00 · Dec 24, 2026");
  assert.equal(header.rangeNote, null);
  assert.equal(
    stockHeaderSession("GOOGL", pre, "quote", previous, when).change,
    null,
  );
});

test("No unsupported changes from malformed or discontinuous observations", () => {
  for (const sessionClose of [0, -1, NaN, Infinity, 100, 1800]) {
    assert.equal(sessionMove("MU", { ...q, sessionClose }), null);
  }
  assert.equal(
    stockHeaderSession(
      "MU",
      { ...q, asOf: "bad", sessionClose: 756 },
      "quote",
      previous,
      now,
    ).change,
    null,
  );
  assert.equal(
    stockHeaderSession(
      "MU",
      { ...q, sessionClose: 757.6 },
      "quote",
      previous,
      now,
    ).change,
    0,
  );
  const continuous = stockHeaderSession(
    "BTC/USD",
    { ...q, session: "Live · continuous" },
    "quote",
    previous,
    now,
  );
  assert.equal(continuous.phase, null);
  assert.equal(continuous.note, null);
  assert.equal(continuous.rangeNote, null);
});

test("A valid session price remains dated if the observation outlasts the window", () => {
  const latestTrade = {
    ...q,
    asOf: "2026-12-24T21:59:30Z",
    sessionClose: 756.3,
  };
  const header = stockHeaderSession(
    "MU",
    latestTrade,
    "quote",
    previous,
    new Date("2026-12-24T22:00:10Z"),
  );
  assert.equal(header.note, "Regular close $756.30 · Dec 24, 2026");
  assert.equal(header.rangeNote, "Range close $771.03 · Dec 23, 2026");
  for (const trade of [
    { ...q, sessionClose: 100 },
    { ...q, sessionClose: 756.3, asOf: "2026-12-24T17:30:30Z" },
  ]) {
    const invalid = stockHeaderSession("MU", trade, "quote", previous, now);
    assert.equal(invalid.change, null);
    assert.equal(invalid.note, null);
    assert.equal(invalid.rangeNote, "Range close $771.03 · Dec 23, 2026");
  }
});
