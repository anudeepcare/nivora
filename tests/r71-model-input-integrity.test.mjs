import test from "node:test";
import assert from "node:assert/strict";
import { researchOutlook } from "../lib/outlook.ts";
import { targetsEstimates } from "../lib/targets-estimates.ts";
import { datedEarningsMultiples } from "../lib/atlas-value-v2.ts";
import { readFileSync } from "node:fs";

const row = {
  date: "2029-10-17",
  period: "FY2029",
  frequency: "annual",
  currency: "USD",
  eps: 8,
  epsLow: 6,
  epsHigh: 10,
  analysts: 15,
};
const anchor = {
  ...row,
  date: "2026-12-31",
  period: "FY2026",
  eps: 5,
  epsLow: 4,
  epsHigh: 6,
};
function research(estimates) {
  return {
    company: { symbol: "CRM", assetType: "stock", currency: "USD" },
    quote: {
      price: 100,
      currency: "USD",
      stale: false,
      asOf: "2026-10-16T20:00:00Z",
    },
    facts: [],
    history: [],
    retrievedAt: "2026-10-17T12:00:00Z",
    evidence: {
      updatedAt: "2026-10-16",
      reportingCurrency: "USD",
      profile: { sector: "Technology", industry: "Software" },
      multiples: { ForwardPE: 20 },
      estimates,
    },
  };
}

test("conflicting same-period analyst forecasts are withheld on Forecasts and in conditional valuations in either order", () => {
  const conflicting = { ...row, eps: 12, epsLow: 9, epsHigh: 14 };
  for (const rows of [
    [row, conflicting, anchor],
    [conflicting, row, anchor],
  ]) {
    const r = research(rows);
    assert.equal(researchOutlook(r, { fiscalEnd: row.date }).available, false);
    assert.ok(!targetsEstimates(r).estimates.some((x) => x.date === row.date));
  }
});
test("identical repeated analyst evidence cannot change the case or repeat in Forecasts", () => {
  assert.deepEqual(
    researchOutlook(research([row, row, anchor])),
    researchOutlook(research([row, anchor])),
  );
  assert.equal(
    targetsEstimates(research([row, row, anchor])).estimates.filter(
      (x) => x.date === row.date,
    ).length,
    1,
  );
});

const historical = {
  currency: "USD",
  basis: "GAAP",
  start: "2024-07-01",
  end: "2025-06-30",
  filed: "2025-07-30",
  weightedShares: 1e8,
  eps: 5,
};
const prices = [
  { time: "2025-07-31", close: 150 },
  { time: "2025-08-01", close: 155 },
];
test("the historical sample counts one financial period once and does not depend on price ordering", () => {
  assert.deepEqual(
    datedEarningsMultiples(
      [historical, historical],
      historical,
      [...prices].reverse(),
      "2026-01-01",
    ),
    [
      {
        period: "2025-06-30",
        filed: "2025-07-30",
        priceDate: "2025-07-31",
        multiple: 30,
        eps: 5,
      },
    ],
  );
});
test("conflicting EPS in a single same-filing period cannot manufacture more P/E evidence", () => {
  assert.deepEqual(
    datedEarningsMultiples(
      [historical, { ...historical, eps: 6 }],
      historical,
      prices,
      "2026-01-01",
    ),
    [],
  );
});
test("fresh 50-stock independent quote sample reconciles arithmetic", () => {
  const { rows } = JSON.parse(
    readFileSync("verification/r71-twelve-data-50-close-check.json", "utf8"),
  );
  assert.equal(rows.length, 50);
  assert.equal(new Set(rows.map((x) => x.symbol)).size, 50);
  for (const q of rows) {
    assert.equal(q.currency, "USD");
    assert.equal(q.sessionDate, "2026-12-23");
    assert.ok(q.close > 0 && q.previousClose > 0);
    assert.ok(
      Math.abs(q.providerChangePct - (q.close / q.previousClose - 1) * 100) <
        0.01,
      q.symbol,
    );
  }
});
