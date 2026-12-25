import test from "node:test";
import assert from "node:assert/strict";
import {
  atlasDiscountedCashValue,
  requiredCashGrowth,
  impliedBookReturn,
  newerReportingPeriod,
  cashPayCheck,
  methodsDisagree,
  valuationDay,
  atlasV2,
} from "../lib/atlas-value-v2.ts";
import { equityScenarioDisplay } from "../lib/equity-scenario-display.ts";
import { demoData } from "./fixtures/demo.ts";

test("price-implied growth recovers the initial growth including negative growth, margin change and dilution", () => {
  for (const g of [-0.5, -0.08, 0, 0.025, 0.12, 0.44, 0.85])
    for (const discount of [0.09, 0.1, 0.11])
      for (const dil of [0, 0.015, 0.15])
        for (const ratio of [0.5, 1, 2]) {
          const price = atlasDiscountedCashValue(
            10,
            g,
            discount,
            0.025,
            dil,
            g,
            ratio,
          );
          assert.ok(
            Math.abs(requiredCashGrowth(price, 10, discount, dil, ratio) - g) <
              1e-10,
          );
        }
  // Flat nominal cash growth equal to terminal growth is a growing perpetuity.
  assert.ok(
    Math.abs(
      requiredCashGrowth((10 * 1.025) / (0.1 - 0.025), 10, 0.1, 0) - 0.025,
    ) < 1e-10,
  );
});
test("growth outside the solver range, zero inputs, or an invalid discount never land on a boundary", () => {
  for (const args of [
    [1e12, 1, 0.1, 0],
    [1e-12, 10, 0.1, 0],
    [0, 2, 0.1, 0],
    [1, 0, 0.1, 0],
    [1, 5, 0.025, 0],
    [5, 3, 0.1, -0.1],
    [5, 3, 0.1, 0, NaN],
  ])
    assert.equal(requiredCashGrowth(...args), null);
});
test("book equity check uses justified P/B and scales with per-share units", () => {
  for (const rate of [0.09, 0.1, 0.11]) {
    assert.ok(Math.abs(impliedBookReturn(50, 50, rate) - rate) < 1e-14);
    for (const ratio of [0.5, 1, 1.75, 3, 4]) {
      const roe = impliedBookReturn(100 * ratio, 100, rate);
      assert.ok(Math.abs((roe - 0.025) / (rate - 0.025) - ratio) < 1e-10);
      assert.equal(roe, impliedBookReturn(50 * ratio, 50, rate));
    }
  }
  for (const b of [-1, NaN, 0, null])
    assert.equal(impliedBookReturn(1, b, 0.1), null);
  assert.equal(impliedBookReturn(1, 5, 0.02), null);
});
test("stock pay is charged once in a separate flat share test", () => {
  assert.equal(cashPayCheck(110, null, 100, 30, 300, 105, 0.05), null);
  assert.equal(cashPayCheck(110, null, 100, 30, 300, 105, 0).alternative, 77);
  assert.equal(cashPayCheck(110, null, 100, 30, 300, 105, 0).warn, true);
  assert.equal(cashPayCheck(110, 100, 100, 30, 300, 105, 0).alternative, 88.5);
  for (const charge of [100, 5000]) {
    const alt = cashPayCheck(110, 100, 100, charge, 300, 105, 0);
    assert.equal(alt.warn, true);
    assert.equal(alt.alternative, undefined);
  }
});
test("report dates can flag stale cash flows without inventing a currency or counting estimates", () => {
  const r = {
      facts: [],
      retrievedAt: "2026-12-25T02:00:00Z",
      evidence: { earnings: [] },
    },
    p = { end: "2026-06-30" };
  const run = () => newerReportingPeriod(r, p, "2026-12-25");
  for (const x of [
    { date: "2027-01-02", period: "2026-09-30", actual: 1 },
    { date: "2026-10-28", period: "2026-09-30", actual: null },
    { date: "2026-10-28", period: "2026-09-31", actual: 3 },
    { date: "2026-07-12", period: "2026-07-06", actual: 3 },
  ])
    r.evidence.earnings.push(x);
  assert.equal(run(), undefined);
  r.evidence.earnings.push({
    date: "2026-10-29",
    period: "2026-09-30",
    actual: 0,
  });
  assert.equal(run(), "2026-09-30");
  r.evidence.earnings = [];
  r.facts.push({
    metric: "revenue",
    scope: "quarterly",
    value: 100,
    filed: "2026-11-15",
    end: "2026-09-30",
  });
  assert.equal(run(), "2026-09-30");
});
test("valuation date and method disagreement checks do not depend on refresh time or which estimate is larger", () => {
  for (const hour of [1, 7, 23])
    assert.equal(
      valuationDay("2026-12-24", Date.UTC(2026, 11, 25, hour)),
      Date.UTC(2026, 11, 24),
    );
  for (const pair of [
    [101, 200],
    [200, 101],
  ])
    assert.ok(methodsDisagree(...pair));
  for (const pair of [
    [100, 160],
    [160, 100],
    [0, 100],
    [null, 42],
  ])
    assert.equal(methodsDisagree(...pair), false);
});
test("an unpublished estimate cannot leak a price diagnostic in another model's detail view", () => {
  const r = demoData.research.MSFT,
    m = atlasV2(r),
    temp = { ...m, checks: "private diagnostic", expectations: { at10: 0.08 } };
  assert.equal(equityScenarioDisplay(r, temp).checks, temp.checks);
  for (const x of [
    { ...temp, cases: null },
    { ...temp, price: m.cases[1] / 4 },
  ]) {
    const d = equityScenarioDisplay(r, x);
    assert.equal(d.checks, undefined);
    assert.equal(d.expectations, undefined);
  }
});
