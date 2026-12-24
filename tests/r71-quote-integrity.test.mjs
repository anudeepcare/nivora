import test from "node:test";
import assert from "node:assert/strict";
import { normalizeQuote } from "../lib/market.ts";
import { normalizeEodQuote } from "../lib/eodhd-normalize.ts";
import { visibleMove } from "../lib/format.ts";
import { movementContext } from "../lib/movement-context.ts";
import { homePriceMoves } from "../lib/product-attention.ts";
import { dayMove } from "../lib/alert-updates.ts";
import { quoteHealth } from "../lib/quote-health.ts";
import { selectPriceReference } from "../lib/price-reference.ts";
import { demoData } from "./fixtures/demo.ts";
const now = Date.parse("2026-12-23T22:00:00Z");
const stamp = Date.parse("2026-12-23T21:00:00Z");
const q = (price, previousClose, changePct) => ({
  price,
  previousClose,
  changePct,
  currency: "USD",
  asOf: new Date(stamp).toISOString(),
  source: "EODHD · delayed / indicative",
  session: "Regular close",
  stale: false,
});
const close = (time, price) => ({
  time,
  open: price,
  high: price,
  low: price,
  close: price,
  volume: 100,
});
function research(quote, prior, latest = quote.price) {
  const r = structuredClone(demoData.research.MSFT);
  return {
    ...r,
    company: {
      ...r.company,
      symbol: "IREN",
      exchange: "NASDAQ",
      currency: "USD",
    },
    quote,
    retrievedAt: new Date(now).toISOString(),
    history: [close("2026-12-22", prior), close("2026-12-23", latest)],
  };
}
const approx = (actual, expected) =>
  assert.ok(
    actual != null && Math.abs(actual - expected) < 1e-8,
    "expected " + expected + " but got " + actual,
  );
for (const [symbol, price, previousClose, wrong] of [
  ["IREN", 12.65, 12.34, 0.3],
  ["NBIS", 95.31, 93.03, 0.1],
]) {
  const expected = ((price - previousClose) * 100) / previousClose;
  test(
    symbol + " provider quote uses the same close-based change as screens",
    () => {
      approx(
        normalizeEodQuote(
          symbol,
          {
            code: symbol + ".US",
            close: price,
            previousClose,
            change_p: wrong,
            timestamp: stamp / 1000,
          },
          now,
        ).changePct,
        expected,
      );
      approx(
        normalizeQuote(
          {
            close: price,
            previous_close: previousClose,
            percent_change: wrong,
            timestamp: stamp / 1000,
            currency: "USD",
          },
          symbol,
          now,
        ).changePct,
        expected,
      );
      approx(
        quoteHealth(q(price, previousClose, wrong), stamp).changePct,
        expected,
      );
      approx(visibleMove(symbol, q(price, previousClose, wrong)), expected);
    },
  );
  test(
    symbol +
      " research compares the regular session to dated prior bar when provider reference is missing or rolled",
    () => {
      for (const prior of [null, price]) {
        const r = research(q(price, prior, wrong), previousClose);
        approx(
          movementContext(
            { ...r, retrievedAt: new Date(stamp + 5 * 60000).toISOString() },
            [],
            { now: stamp + 5 * 60000 },
          ).change,
          expected,
        );
      }
    },
  );
  test(
    symbol +
      " home holding impact matches the prior close rather than reported percent",
    () => {
      const holding = {
        symbol,
        quantity: 100,
        cost: 10,
        currency: "USD",
        assetType: "stock",
      };
      const result = homePriceMoves(
        [holding],
        { [symbol]: q(price, previousClose, wrong) },
        new Date(now).toISOString(),
      );
      approx(result[0].impact, (price - previousClose) * 100);
      approx(result[0].changePct, expected);
    },
  );
}
test("same-day settled regular close is selected over discrepant regular close quote", () => {
  const r = research(q(24.09, 23.56, 2.2), 23.56, 24.08);
  const reference = selectPriceReference(r, now);
  assert.equal(reference.price, 24.08);
  assert.equal(reference.basis, "settled-close");
  approx(
    movementContext(r, [], { now }).change,
    ((24.08 - 23.56) * 100) / 23.56,
  );
});
test("unconfirmed 96.87% discontinuity never creates a normal move or home impact", () => {
  const quote = q(12.66, 404.47, -96.87);
  const pos = {
    symbol: "IREN",
    quantity: 100,
    cost: 10,
    currency: "USD",
    assetType: "stock",
  };
  assert.equal(visibleMove("IREN", quote), null);
  assert.equal(dayMove("IREN", quote, stamp), null);
  assert.deepEqual(
    homePriceMoves([pos], { IREN: quote }, new Date(now).toISOString()),
    [],
  );
});

test("V2 regular closing quote does not use an undated percentage after the close reference rolls", async () => {
  const { normalizeSessionQuote } = await import("../lib/eodhd-session.ts");
  const row = {
    symbol: "IREN.US",
    currency: "USD",
    lastTradeTime: stamp,
    lastTradePrice: 12.65,
    previousCloseDate: "2026-12-23 21:00:00",
    previousClosePrice: 12.65,
    changePercent: 0.3,
  };
  const quote = normalizeSessionQuote(
    "IREN",
    { data: { "IREN.US": row } },
    stamp + 60_000,
  );
  assert.equal(quote.previousClose, null);
  assert.equal(quote.changePct, null);
  assert.equal(quote.sessionClose, 12.65);
});

test("today and Ask use the same close-based change for a cached quote", async () => {
  const { homeDay } = await import("../lib/home-day.ts");
  const { evidence } = await import("../lib/local-insight.ts");
  const quote = q(12.65, 12.34, 0.3);
  const pos = {
    symbol: "IREN",
    quantity: 100,
    cost: 10,
    currency: "USD",
    assetType: "stock",
  };
  approx(
    homeDay([pos], { IREN: quote }, [], new Date(now).toISOString()).net,
    31,
  );
  const e = evidence(research(quote, 12.34)).find((x) => x.tag === "Price");
  assert.match(e.text, /2\.51%/);
  assert.doesNotMatch(e.text, /0\.30%/);
});

test("old extreme price notification is preserved but presented as verification required", async () => {
  const { researchInbox } = await import("../lib/research-inbox.ts");
  const events = [
    {
      id: "bad",
      symbol: "IREN",
      created_at: "2026-12-22T14:34:00Z",
      event_key: "price:day-down:2026-12-22",
      title: "IREN down 96.87%",
      detail: "Daily move on Dec 22. Observed 12.66 USD.",
    },
    {
      id: "real",
      symbol: "IREN",
      created_at: "2026-12-22T15:00:00Z",
      event_key: "holding-move:2026-12-22:IREN:down",
      title: "Holding move · IREN down 9.52%",
      detail: "Reported prior close.",
    },
  ];
  const items = researchInbox({
    today: "2026-12-23",
    events: [],
    positions: [],
    followed: ["IREN"],
    alerts: events,
  });
  const bad = items.find((x) => x.id === "alert:bad"),
    good = items.find((x) => x.id === "alert:real");
  assert.match(bad.title, /verification required/i);
  assert.match(bad.detail, /96\.87%/);
  assert.match(bad.detail, /unverified/i);
  assert.equal(good.title, events[1].title);
});
