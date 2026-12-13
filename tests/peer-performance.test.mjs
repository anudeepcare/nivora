import test from "node:test";
import assert from "node:assert/strict";
import { demoData } from "./fixtures/demo.ts";
import {
  peerMedian,
  peerPerformance,
  priceMove,
  priceWindow,
} from "../lib/peer-performance.ts";
import { recentCompanies, rememberCompany } from "../lib/quick-search.ts";
import { clearResources } from "../lib/resource-cache.ts";
const { APP, MSFT, AAPL, NVDA } = demoData.research;
test("peer median excludes the subject, invalid values and singletons while keeping zero and losses", () => {
  assert.equal(peerMedian([100, 0, null, -3]), 0);
  assert.equal(peerMedian([null, NaN, Infinity, 8]), null);
  assert.equal(peerMedian([-12, 2]), -5);
  const model = peerPerformance(APP, [APP, MSFT, MSFT], 12);
  assert.deepEqual(
    model.rows.map((r) => r.company.symbol),
    ["APP", "MSFT"],
  );
  assert.deepEqual(model.medians, { growth: null, margin: null, change: null });
});
test("a peer cannot substitute a nearby close and change the comparison window", () => {
  const bars = [
    { time: "2023-02-28", close: 50 },
    { time: "2024-02-29", close: 25 },
  ];
  const range = priceWindow(bars, 12);
  assert.equal(range.from, "2023-02-28");
  assert.equal(priceMove(bars, range), -50);
  assert.equal(
    priceMove([{ time: "2023-02-27", close: 40 }, bars[1]], range),
    null,
  );
  assert.equal(priceWindow(bars, 3), null);
  assert.equal(priceMove([{ ...bars[0], close: 0 }, bars[1]], range), null);
});
test("all three windows use dated prices, with independent financial and price coverage", () => {
  for (const months of [3, 6, 12]) {
    const model = peerPerformance(
      APP,
      [{ ...MSFT, facts: [] }, { ...AAPL, history: [] }, NVDA],
      months,
    );
    const { rows, medians, range } = model;
    assert.equal(range.to, "2026-10-16");
    assert.ok(
      Math.abs(
        (Date.parse(range.to) - Date.parse(range.from)) / 86400000 -
          30.44 * months,
      ) < 5,
    );
    assert.equal(rows[1].growth, null);
    assert.equal(rows[1].margin, null);
    assert.equal(rows[2].change, null);
    assert.ok(
      Number.isFinite(medians.growth) && Number.isFinite(medians.change),
    );
    assert.equal(medians.margin, 45.2);
  }
});
test("a mismatched quote currency or a conflicting last close never produces a peer return", () => {
  const last = NVDA.history.at(-1);
  const conflict = {
    ...last,
    close: last.low === last.close ? last.high : last.low,
  };
  assert.notEqual(conflict.close, last.close);
  const m = peerPerformance(
    APP,
    [
      { ...NVDA, history: [...NVDA.history, conflict] },
      { ...MSFT, quote: { ...MSFT.quote, currency: "CAD" } },
    ],
    12,
  );
  assert.equal(m.rows[1].change, null);
  assert.equal(m.rows[2].change, null);
});
test("only opened companies are recent, in view order, bounded and removed on account clear", () => {
  const cache = new Map([["research/MSFT", { value: MSFT, at: Date.now() }]]);
  assert.deepEqual(recentCompanies(cache), []);
  for (const r of Object.values(demoData.research))
    rememberCompany(cache, r.company);
  rememberCompany(cache, APP.company);
  assert.equal(recentCompanies(cache)[0].symbol, "APP");
  assert.equal(new Set(recentCompanies(cache).map((r) => r.symbol)).size, 4);
  assert.equal(recentCompanies(cache).length, 4);
  clearResources(cache);
  assert.deepEqual(recentCompanies(cache), []);
});
test("two listings of the same company cannot supply a two-company median", () => {
  const ordinary = {
    ...MSFT,
    company: { ...MSFT.company, name: "Example Electric Corporation" },
  };
  const adr = {
    ...MSFT,
    company: {
      ...MSFT.company,
      name: "Example Electric Corp ADR",
      symbol: "EXADR",
    },
  };
  const model = peerPerformance(APP, [ordinary, adr], 12);
  assert.deepEqual(model.medians, { growth: null, margin: null, change: null });
});
