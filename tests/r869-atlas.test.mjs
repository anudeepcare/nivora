import test from "node:test";
import assert from "node:assert/strict";
import {
  interimDividendValue,
  supportedDividend,
  cashTiming,
  rollingSales,
  residualBookCheck,
  bookHistory,
  atlasDiscountedCashValue,
  requiredCashGrowth,
} from "../lib/atlas-value-v2.ts";
const now = Date.parse("2026-12-25");
const p = {
  start: "2025-10-01",
  end: "2026-09-30",
  filed: "2026-11-10",
  basis: "Provider",
  currency: "USD",
  operatingCashFlow: 100,
  revenue: 1000,
  dividends: 200,
  weightedShares: 100,
  netIncome: 300,
};
const q = { ...p, end: "2025-09-30" };
function sample() {
  const facts = [];
  const span = [
    ["2025-10-01", "2025-12-31"],
    ["2026-01-01", "2026-03-31"],
    ["2026-04-01", "2026-06-30"],
    ["2026-07-01", "2026-09-30"],
  ];
  for (const [start, end] of span)
    for (const metric of ["operatingCashFlow", "revenue"])
      facts.push({
        metric,
        start,
        end,
        value: p[metric] / 4,
        filed: p.filed,
        unit: "USD",
        basis: p.basis,
        currency: "USD",
        scope: "quarterly",
      });
  return {
    company: { symbol: "DUMMY" },
    quote: { currency: "USD" },
    facts,
    evidence: {
      source: "EODHD",
      reportingCurrency: "USD",
      updatedAt: "2026-12-24",
      profile: { country: "USA" },
      highlights: { DividendShare: 2.05 },
    },
  };
}
test("Interim distributions stop on exit and use an effective annual discount rate", () => {
  assert.equal(interimDividendValue(2, 0, 0.1), 0);
  assert.equal(interimDividendValue(2, 3, 0.1), 0);
  assert.equal(interimDividendValue(Infinity, 1, 0.1), 0);
  for (const years of [0.1, 0.5, 1.4, 2]) {
    const value = interimDividendValue(2, years, 0.1);
    assert(value > (2 * years) / 1.1 ** years && value < 2 * years);
    assert(value > interimDividendValue(2, years, 0.11));
  }
});
test("Cash-paid cross-check rejects splits, stale data, losses, undeclared basis and excess payouts", () => {
  const r = sample();
  assert.equal(supportedDividend(r, p, q, now), 2);
  for (const change of [
    { dividends: 100 },
    { netIncome: 0 },
    { netIncome: 100 },
    { weightedShares: null },
    { currency: "EUR" },
  ])
    assert.equal(supportedDividend(r, { ...p, ...change }, q, now), 0);
  assert.equal(supportedDividend(r, p, { ...q, dividends: 0 }, now), 0);
  for (const change of [
    { lastSplitDate: "2026-01-12" },
    { updatedAt: "2026-11-01" },
    { updatedAt: "2026-12-26" },
    { highlights: {} },
    { statementReview: { unresolved: 1 } },
  ])
    assert.equal(
      supportedDividend(
        { ...r, evidence: { ...r.evidence, ...change } },
        p,
        q,
        now,
      ),
      0,
    );
});
test("Cash timing requires four contiguous, balanced and reconciled quarters on a common basis", () => {
  const r = sample();
  assert.equal(cashTiming(r, p, "2026-12-25"), 0.5);
  for (const change of [
    { start: "2025-10-03" },
    { currency: "EUR" },
    { filed: "2027-01-01" },
    { value: 24 },
    { scope: "annual" },
  ]) {
    let t = sample();
    Object.assign(t.facts[0], change);
    assert.equal(cashTiming(t, p, "2026-12-25"), 0);
  }
  r.facts[0].value = 49;
  r.facts[2].value = 1;
  assert.equal(cashTiming(r, p, "2026-12-25"), 0);
});
test("Midyear shift includes the continuing value, reverse growth solves the same price", () => {
  const end = atlasDiscountedCashValue(4, 0.09, 0.1, 0.025, 0.01, 0.09, 1.1);
  const mid = atlasDiscountedCashValue(
    4,
    0.09,
    0.1,
    0.025,
    0.01,
    0.09,
    1.1,
    0.5,
  );
  assert.equal(mid, end * Math.sqrt(1.1));
  assert(
    Math.abs(requiredCashGrowth(mid, 4, 0.1, 0.01, 1.1, 0.5) - 0.09) < 1e-7,
  );
  assert.equal(
    atlasDiscountedCashValue(4, 0.09, 0.1, 0.025, 0.01, 0.09, 1.1, 1),
    null,
  );
});
test("Rolling fiscal growth aligns to the statement year and refuses to extrapolate", () => {
  const r = sample(),
    pair = { start: "2026-12-31", end: "2027-12-31", upper: 0.3, rate: 0.1 };
  r.evidence.estimates = [pair.start, pair.end].map((date, i) => ({
    date,
    frequency: "annual",
    period: "FY" + date.slice(0, 4),
    currency: "USD",
    revenue: 1000 + i * 100,
    revenueAnalysts: 8,
    revenueLow: 950 + i * 100,
    revenueHigh: 1100 + i * 100,
  }));
  const rate = rollingSales(r, p, now, pair);
  assert(rate > 0.07 && rate < 0.08);
  assert.equal(rollingSales(r, p, now, { ...pair, upper: null }), null);
  assert.equal(rollingSales(r, p, now, { ...pair, start: "2027-10-01" }), null);
  r.evidence.estimates[0].revenueHigh = 9000;
  assert.equal(rollingSales(r, p, now, pair), null);
});
test("Residual income at the cost of equity equals book and excess return is finite", () => {
  assert.equal(residualBookCheck(100, 10), 100);
  assert(residualBookCheck(100, 12) > 100);
  assert(residualBookCheck(100, 5) < 100);
  assert.equal(residualBookCheck(100, -2), null);
  assert.equal(residualBookCheck(100, 12, 0.025), null);
});
test("Book multiple uses post-report prices only and excludes stale, mixed or inconsistent histories", () => {
  const r = sample();
  const statement = { ...p, equity: 1000 };
  r.retrievedAt = "2026-12-25T00:00:00Z";
  r.evidence.highlights.BookValue = 10;
  r.evidence.trailingEps = {
    periodEnd: p.end,
    currency: p.currency,
    status: "aligned",
    value: 1.5,
  };
  const bars = [];
  const dates = [
    ["2025-12-31", "2026-01-25", "2026-01-26"],
    ["2026-03-31", "2026-04-26", "2026-04-27"],
    ["2026-06-30", "2026-07-26", "2026-07-27"],
    ["2026-09-30", "2026-10-25", "2026-10-26"],
  ];
  for (const [end, filed, close] of dates) {
    for (const metric of ["equity", "shares"])
      r.facts.push({
        metric,
        end,
        filed,
        basis: p.basis,
        scope: "instant",
        value: metric === "equity" ? 1000 : 100,
        unit: metric === "equity" ? "USD" : "shares",
      });
    bars.push({ time: filed, close: 900 }, { time: close, close: 20 });
  }
  for (const [i, f] of r.facts.entries()) {
    f.id = String(i);
    f.accession = f.filed;
    f.form = "10-Q";
    f.sourceUrl = "https://example.org/data";
  }
  const calc = () => bookHistory(r, statement, bars, "2026-12-25");
  assert.deepEqual(calc(), { book: 10, pb: 2, n: 4 });
  r.evidence.highlights.BookValue = 5;
  assert.equal(calc(), null);
  r.evidence.highlights.BookValue = 10;
  r.evidence.lastSplitDate = "2026-06-01";
  assert.equal(calc(), null);
  delete r.evidence.lastSplitDate;
  bars.at(-1).time = "2026-12-25";
  assert.equal(calc(), null);
});
