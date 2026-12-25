import test from "node:test";
import assert from "node:assert/strict";
import { closingWindow } from "../lib/price-reference.ts";
import { evidenceOdds } from "../lib/evidence-odds.ts";
import { forwardSalesGrowth } from "../lib/atlas-value-v2.ts";
import { modelCoverage } from "../lib/research-depth.ts";
import { assessDecision } from "../lib/auryn-decision.ts";

test("A holiday changes the session count, never the drawdown window", () => {
  const start = Date.parse("2023-01-01");
  const bars = Array.from({ length: 366 }, (_, i) => ({
    time: new Date(start + i * 86400000).toISOString().slice(0, 10),
    close: i === 0 ? 200 : i === 1 ? 125 : 100,
  })).filter((b, i) => i === 0 || i === 1 || i === 365 || i % 10 < 6);
  assert.equal(closingWindow(bars)[0], bars[1]);
  const odds = evidenceOdds(
    { company: { assetType: "stock" }, history: bars },
    { operatingMargin: 5, fcf: 5 },
  );
  assert.equal(odds.windowSessions, bars.length - 1);
  assert.ok(Math.abs(odds.offHigh - 20) < 1e-9);
  assert.equal(odds.average200, 100);
});
test("forward sales corroboration rejects stale, duplicate-conflict, mismatched, partial and future observations", () => {
  const now = Date.parse("2025-12-23");
  const annual = (year, revenue) => ({
    date: year + "-12-31",
    currency: "USD",
    frequency: "Annual",
    period: "FY" + year,
    revenue,
    revenueAnalysts: 4,
  });
  const a = annual(2025, 100),
    b = annual(2026, 132);
  const pair = (estimates, updatedAt = "2025-12-22") =>
    forwardSalesGrowth(
      { evidence: { source: "EODHD", estimates, updatedAt } },
      "USD",
      now,
    );
  assert.ok(Math.abs(pair([b, a, a]).rate - 0.32) < 1e-10);
  for (const arr of [
    [a],
    [a, b, { ...a, revenue: 110 }],
    [a, { ...b, frequency: "quarterly" }],
    [a, { ...b, revenueAnalysts: 1 }],
    [a, { ...b, currency: "EUR" }],
    [a, { ...b, revenueLow: 150 }],
    [a, annual(2027, 132)],
  ])
    assert.equal(pair(arr), null);
  for (const d of ["2024-12-24", "bad", "2025-12-26"])
    assert.equal(pair([a, b], d), null);
});
test("Business descriptions outrank ticker exceptions when available", () => {
  const profile = {
    industry: "Software",
    description: "Enterprise software services.",
  };
  for (const s of ["PGY", "RKLB", "IREN", "SAMPLE"])
    assert.deepEqual(
      modelCoverage(s, "stock", profile),
      modelCoverage("TESTX", "stock", profile),
    );
});
test("A sensitive valuation or unconfirmed first month cannot authorize new purchases", () => {
  for (const ownsPosition of [false, true]) {
    const base = {
      ownsPosition,
      priceUsable: true,
      financialsUsable: true,
      business: "strong",
      extended: false,
    };
    for (const confirmedPace of [2, 3, 4])
      assert.equal(
        assessDecision({
          ...base,
          confirmedPace,
          sensitiveValuation: true,
          value: "unassessed",
        }).action,
        ownsPosition ? "Hold" : "Review",
      );
    assert.equal(
      assessDecision({
        ...base,
        confirmedPace: null,
        awaitingFirstClose: true,
        value: "attractive",
      }).action,
      "Review",
    );
  }
});
