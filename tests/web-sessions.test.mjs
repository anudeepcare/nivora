import assert from "node:assert/strict";
import test from "node:test";
import {
  quoteLabel,
  quoteStatus,
  quoteTradingDay,
  previousSessionLabel,
  sessionNote,
  sessionMove,
  visibleMove,
  extendedWindow,
} from "../lib/format.ts";
import {
  normalizePriceTick,
  mergePriceTick,
  disconnectedSession,
} from "../lib/live-price.ts";
import { retainResearchQuote } from "../lib/research-quote.ts";
import { mergePortfolioQuotes } from "../lib/portfolio-quotes.ts";
const close = {
  currency: "USD",
  price: 100,
  previousClose: 90,
  asOf: "2026-12-18T21:00:00Z",
  changePct: 11.1111,
  session: "Regular close",
  source: "EODHD · delayed / indicative",
  stale: true,
};
function next(base, price, time, symbol = "APP") {
  const stamp = Date.parse(time);
  const tick = normalizePriceTick(
    { s: symbol, p: price, t: stamp, ms: "extended-hours" },
    "us",
    new Set([symbol]),
    stamp,
  );
  assert.ok(tick);
  return mergePriceTick(base, tick, stamp);
}

test("a prior regular close is kept through postmarket trades and rolled forward once across a weekend", () => {
  for (const symbol of ["APP", "ASTS", "IREN", "BRK.B"]) {
    const trade = next(close, 99, "2026-12-18T22:30:00Z", symbol);
    assert.equal(trade.sessionClose, 100);
    assert.equal(trade.previousClose, 90);
    assert.ok(Math.abs(sessionMove(symbol, trade) + 1) < 1e-8);
    assert.ok(Math.abs(visibleMove(symbol, trade) - 10) < 1e-8);
    assert.match(quoteLabel(symbol, trade), /after-hours/i);
    assert.match(
      sessionNote(symbol, trade, "quote", new Date(trade.asOf)),
      /Regular close \$100/,
    );
    const later = next(trade, 98, "2026-12-19T00:00:00Z", symbol);
    assert.equal(quoteTradingDay(symbol, later), "2026-12-18");
    const pre = next(later, 106, "2026-12-21T12:00:00Z", symbol);
    assert.equal(pre.previousClose, 100);
    assert.equal(pre.sessionClose, null);
    assert.ok(Math.abs(pre.changePct - 6) < 1e-8);
    const follow = next(pre, 105, "2026-12-21T12:01:00Z", symbol);
    assert.ok(Math.abs(follow.changePct - 5) < 1e-8);
    assert.match(quoteLabel(symbol, follow), /premarket/i);
    assert.match(
      disconnectedSession(follow.session),
      /premarket trade · reconnecting/,
    );
    assert.doesNotMatch(
      quoteLabel(symbol, { ...follow, stale: true }),
      /live/i,
    );
  }
});

test("the second tick cannot resurrect a stale percentage basis", () => {
  for (const asOf of [
    "2026-12-18T20:59:59Z",
    "2026-12-17T21:00:00Z",
    "invalid",
    "2026-12-18",
  ]) {
    const first = next({ ...close, asOf }, 106, "2026-12-21T12:00:00Z");
    assert.equal(first.previousClose, null);
    const second = next(first, 105, "2026-12-21T12:01:00Z");
    assert.equal(second.previousClose, null);
    assert.equal(second.changePct, null);
    assert.equal(visibleMove("APP", second), null);
  }
  const missingClose = {
    ...close,
    session: "After-hours · delayed",
    sessionClose: null,
  };
  assert.equal(sessionMove("APP", missingClose), null);
  assert.equal(
    visibleMove("APP", { ...close, changePct: 0, previousClose: null }),
    null,
  );
  assert.equal(
    visibleMove("APP", { ...close, changePct: 0, previousClose: 100 }),
    0,
  );
});

test("a delayed trade is distinct from an unverified snapshot even if the snapshot timestamp is newer", () => {
  const trade = {
    ...close,
    session: "Premarket · delayed",
    price: 102,
    asOf: "2026-12-21T12:45:00Z",
    stale: false,
  };
  const snapshot = {
    ...close,
    session: "Last available quote",
    asOf: "2026-12-21T13:00:00Z",
  };
  for (const [a, b] of [
    [trade, snapshot],
    [snapshot, trade],
  ]) {
    assert.equal(retainResearchQuote(a, b), trade);
    const merged = mergePortfolioQuotes(
      { APP: { quote: a } },
      { APP: { quote: b } },
      ["APP"],
    );
    assert.equal(merged.APP.quote, trade);
  }
  assert.equal(
    retainResearchQuote(trade, { ...snapshot, asOf: "2026-12-21T15:00:00Z" })
      .price,
    100,
  );
  assert.equal(
    quoteTradingDay("APP", { ...snapshot, asOf: "2026-12-21T00:00:00Z" }),
    "2026-12-21",
  );
  assert.match(
    quoteLabel("APP", { ...snapshot, asOf: "2026-12-21T00:00:00Z" }),
    /Dec 21/,
  );
  const seen = new Date("2026-12-21T13:00:00Z");
  assert.match(
    sessionNote("APP", { ...trade, stale: true }, "settled-close", seen),
    /Earlier premarket.*\$102/,
  );
  assert.equal(quoteStatus("APP", close, seen), "At close");
  assert.equal(
    sessionNote("APP", snapshot, "settled-close", seen),
    "No premarket price",
  );
  assert.equal(sessionNote("BTC/USD", snapshot, "settled-close", seen), null);
  assert.equal(quoteStatus("BTC/USD", close, seen), "Older quote");
});

test("holiday, shortened session and DST windows never signal a trade", () => {
  for (const day of [
    "2026-12-25",
    "2026-12-26",
    "2027-01-01",
    "2027-07-05",
    "2028-07-04",
  ]) {
    const now = new Date(day + "T11:00:00Z");
    assert.equal(extendedWindow(now), null);
    assert.equal(sessionNote("APP", close, "settled-close", now), null);
  }
  const eve = "2026-12-24T18:00:00Z";
  assert.match(
    previousSessionLabel("APP", eve, new Date("2026-12-28T13:00:00Z")),
    /At close/,
  );
  assert.equal(
    previousSessionLabel("APP", eve, new Date("2026-12-28T14:30:00Z")),
    null,
  );
  assert.equal(extendedWindow(new Date("2026-12-24T18:01:00Z")), "After-hours");
  assert.equal(extendedWindow(new Date("2026-12-24T22:00:00Z")), null);
  assert.equal(extendedWindow(new Date("2026-07-10T08:00:00Z")), "Premarket");
  assert.equal(extendedWindow(new Date("2026-07-10T13:30:00Z")), null);
  assert.equal(extendedWindow(new Date("2026-12-21T08:00:00Z")), null);
  assert.equal(extendedWindow(new Date("2026-12-21T09:00:00Z")), "Premarket");
});

test("secondary research captions distinguish a preceding close, an older intraday observation and a delayed trade", async () => {
  const { referenceCaption } = await import("../lib/format.ts");
  const monday = new Date("2026-12-21T13:00:00Z");
  assert.equal(referenceCaption("APP", close, "Reference", monday), "At close");
  assert.equal(
    referenceCaption(
      "APP",
      { ...close, asOf: "2026-12-18T20:29:00Z" },
      "Reference",
      monday,
    ),
    "Older quote",
  );
  assert.equal(
    referenceCaption(
      "APP",
      { ...close, stale: false, session: "Premarket · delayed" },
      "Reference",
      monday,
    ),
    "Premarket",
  );
});

test("dated snapshots and late prints avoid a fabricated close or a perpetual warning", () => {
  const monday = new Date("2026-12-21T13:00:00Z");
  const marker = {
    ...close,
    asOf: "2026-12-18T00:00:00Z",
    session: "Last available quote",
  };
  assert.match(quoteLabel("APP", marker, monday), /^As of Dec 18/);
  assert.equal(
    quoteStatus("APP", { ...marker, asOf: "2026-12-18T20:59:00Z" }, monday),
    "Last price",
  );
  assert.equal(
    quoteStatus("APP", { ...marker, asOf: "2026-12-18T19:59:00Z" }, monday),
    "Older quote",
  );
  assert.equal(
    quoteStatus("APP", close, new Date("2026-12-21T15:00:00Z")),
    "Prior close",
  );
  assert.equal(
    quoteStatus("APP", close, new Date("2026-12-21T22:00:00Z")),
    "Older quote",
  );
  assert.equal(quoteStatus("BTC/USD", marker, monday), "Older quote");
});
