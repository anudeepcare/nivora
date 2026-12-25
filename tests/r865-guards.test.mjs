import test from "node:test";
import assert from "node:assert/strict";
import {
  atlasV2,
  earningsAvailability,
  historicalProviderEarningsMultiples,
  precedingCashMargin,
  forwardSalesGrowth,
} from "../lib/atlas-value-v2.ts";
import { demoData } from "./fixtures/demo.ts";

// Synthetic stock. A constant series isolates the free cash flow eligibility rule.
function sample({
  annualCash = 3,
  priorCash = 2,
  growth = 0.6,
  priorProfit = 1,
} = {}) {
  const r = structuredClone(demoData.research.MSFT);
  r.company.symbol = "TEST";
  r.quote.price = r.quote.previousClose = 100;
  for (const bar of r.history) {
    Object.assign(bar, { open: 100, high: 100, low: 100, close: 100 });
  }
  const count = r.facts.find((f) => f.metric === "shares").value;
  for (const f of r.facts) {
    const current = f.end > "2025-06-30";
    const shares = count / (f.scope === "annual" ? 1 : 4);
    if (f.metric === "revenue")
      f.value = shares * 10 * (current ? 1 + growth : 1);
    if (f.metric === "netIncome")
      f.value = shares * (current ? 5 : priorProfit);
    if (f.metric === "operatingCashFlow")
      f.value = shares * (1 + (current ? annualCash : priorCash));
    if (f.metric === "capex") f.value = shares;
  }
  r.evidence = {
    source: "EODHD",
    updatedAt: "2026-10-16",
    reportingCurrency: "USD",
    profile: { sector: "Technology", industry: "Semiconductors" },
    earnings: Array.from({ length: 12 }, (_, i) => {
      const end = Date.UTC(2023, 9 + i * 3, 0);
      return {
        period: new Date(end).toISOString().slice(0, 10),
        date: new Date(end + 30 * 86400000).toISOString().slice(0, 10),
        actual: 1.25,
        currency: "USD",
      };
    }),
    estimates: [
      {
        date: "2027-06-30",
        period: "FY2027",
        frequency: "annual",
        currency: "USD",
        eps: 5,
        epsLow: 4,
        epsHigh: 6,
        analysts: 12,
      },
    ],
  };
  return r;
}

import { enterpriseExpectations } from "../lib/expectation-engine.ts";
import { fundedScenario } from "../lib/funded-scenarios.ts";
import { selectPriceReference } from "../lib/price-reference.ts";
function declining(cash = 3) {
  const r = sample({ annualCash: cash, growth: 0.25 });
  const a = r.evidence.estimates[0];
  Object.assign(a, {
    revenue: 100,
    revenueLow: 95,
    revenueHigh: 110,
    revenueAnalysts: 10,
  });
  r.evidence.estimates.push({
    frequency: "annual",
    period: "FY2028",
    date: "2028-06-30",
    currency: "USD",
    revenue: 80,
    revenueLow: 70,
    revenueHigh: 90,
    revenueAnalysts: 9,
  });
  return r;
}
test("Missing near-year EPS does not pull a remote profit into the model", () => {
  const r = sample();
  const a = r.evidence.estimates[0];
  r.evidence.estimates.push({
    ...a,
    date: "2028-06-30",
    period: "FY2028",
    eps: 6,
  });
  delete a.eps;
  const v = atlasV2(r);
  assert.equal(v.cases, null);
  assert.ok(v.reasons.some((s) => s.includes("no EPS estimate")));
});
test("Conflicts or missing quarters break a P/E cycle, malformed dates do not roll over", () => {
  const r = sample(),
    q = r.evidence.earnings;
  const n = (x) =>
    historicalProviderEarningsMultiples(x, x.retrievedAt.slice(0, 10)).length;
  assert.equal(n(r), 9);
  const a = structuredClone(r);
  a.evidence.earnings.push({ ...q[7], actual: 2 });
  assert.equal(n(a), 1);
  q.splice(7, 1);
  assert.equal(n(r), 1);
  for (const d of ["2025-02-29", "2026-04-31", "bad", "2026-01-01T00:00:00Z"])
    assert.equal(
      earningsAvailability(r, { period: "2024-12-31", date: d }, "2026-10-17"),
      null,
    );
});
test("Placeholder report dates need a later issuer-matched income filing", () => {
  const r = sample(),
    row = { period: "2026-06-30", date: "2026-06-30" };
  r.facts = [
    {
      id: "eodhd:OTHER:Income_Statement:quarterly:2026-06-30",
      currency: "USD",
      scope: "quarterly",
      end: row.period,
      filed: "2026-08-02",
    },
  ];
  const read = () => earningsAvailability(r, row, "2026-10-17");
  assert.equal(read(), null);
  r.facts[0].id = r.facts[0].id.replace("OTHER", "TEST");
  assert.equal(read(), "2026-08-02");
  r.facts[0].filed = "2026-10-18";
  assert.equal(read(), null);
});
test("Different EPS signs on matching periods disable a directional signal", () => {
  const r = sample();
  r.evidence.trailingEps = {
    periodEnd: r.evidence.earnings.at(-1).period,
    value: -1,
    currency: "USD",
  };
  const model = atlasV2(r);
  assert.equal(model.status, "High sensitivity");
  assert.ok(model.reasons.some((s) => s.startsWith("Diluted EPS")));
  const other = structuredClone(r);
  other.evidence.trailingEps.periodEnd = "2024-01-30";
  assert.ok(!atlasV2(other).reasons.some((s) => s.startsWith("Diluted EPS")));
});
test("Cash margin sensitivity includes losses and rejects overlaps, stale gaps or changed currencies", () => {
  const history = [-2, 2, 7].map((fcf, i) => ({
    fcf,
    revenue: 100,
    start: 2021 + i + "-01-01",
    end: 2021 + i + "-12-31",
    filed: 2022 + i + "-02-28",
    currency: "USD",
    basis: "GAAP",
  }));
  const evaluate = (x) =>
    precedingCashMargin(
      x,
      { start: "2024-10-01", currency: "USD", basis: "GAAP" },
      "2026-12-24",
    );
  assert.deepEqual(evaluate(history), { median: 0.02, years: 3 });
  assert.deepEqual(evaluate([...history].reverse()), evaluate(history));
  for (const bad of [
    { currency: "EUR" },
    { filed: "2027-01-01" },
    { fcf: null },
    { basis: "IFRS" },
    { end: "2023-01-02" },
    { start: "2021-09-01" },
  ])
    assert.equal(
      evaluate([history[0], { ...history[1], ...bad }, history[2]]),
      null,
    );
  assert.equal(evaluate([...history, history[2]]), null);
  assert.equal(evaluate(history.slice(1)), null);
});
test("A complete sales envelope limits the cash projection without changing evidence or matching on a ticker", () => {
  const r = declining(5),
    base = structuredClone(r);
  delete base.evidence.estimates[1].revenueHigh;
  const read = (x) => forwardSalesGrowth(x, "USD", Date.parse(x.retrievedAt));
  assert.equal(read(r).upper, 90 / 95 - 1);
  assert.equal(read(base).upper, null);
  const v = atlasV2(r),
    previous = atlasV2(base);
  assert.ok(v.cases[1] < previous.cases[1]);
  assert.equal(v.cases[2], previous.cases[2]);
  assert.equal(v.rates.at10, v.cases[1]);
  assert.equal(v.status, "High sensitivity");
  assert.equal(r.evidence.estimates[1].revenue, 80);
  for (const symbol of ["XYZZ", "SECTOR", "NEW"]) {
    const copy = structuredClone(r);
    copy.company.symbol = symbol;
    assert.deepEqual(atlasV2(copy), v);
  }
  const bad = structuredClone(r);
  bad.evidence.estimates[1].period = "FY2021";
  assert.equal(read(bad), null);
});
test("A weaker outlook cannot lift the blend when cash falls across its previous cutoff", () => {
  const r = declining(9),
    base = structuredClone(r);
  delete base.evidence.estimates[1].revenueLow;
  const v = atlasV2(r),
    old = atlasV2(base);
  assert.equal(v.primaryMethod, "Combined present value");
  assert.equal(old.primaryMethod, v.primaryMethod);
  assert.equal(v.status, "High sensitivity");
  assert.deepEqual(
    v.methods.find((x) => x.name === "Earnings model"),
    old.methods.find((x) => x.name === "Earnings model"),
  );
  assert.ok(v.methods[0].values[1] < old.methods[0].values[1]);
  assert.ok(v.cases[1] <= old.cases[1]);
  assert.equal(v.rates.at10, v.cases[1]);
  assert.equal(v.cases[2], old.cases[2]);
});
test("Stale, unpriced, mismatched or pre-split evidence cannot be used as a current reference", () => {
  const r = sample();
  r.history = [];
  const now = Date.parse(r.retrievedAt);
  for (const patch of [
    { price: 0 },
    { price: NaN },
    { stale: true },
    { currency: "CAD" },
    { asOf: "2021-01-01" },
  ]) {
    const b = structuredClone(r);
    Object.assign(b.quote, patch);
    assert.equal(selectPriceReference(b, now), null);
  }
  r.evidence.lastSplitDate = "2026-10-16";
  r.quote.asOf = "2026-10-15";
  assert.equal(selectPriceReference(r, now), null);
});
test("Tax sensitivity uses a corporate rate, zero is explicit, and rejects missing or non-finite inputs", () => {
  const p = {
    revenue: 1000,
    shares: 100,
    cash: 100,
    debt: 200,
    growth: 5,
    margin: 20,
    tax: 25,
    returnOnCapital: 10,
    discount: 10,
    terminalGrowth: 2,
    years: 5,
  };
  const run = (tax) => enterpriseExpectations({ ...p, tax });
  for (const tax of [0, 20, 25, 30, 60]) {
    const v = run(tax);
    assert.equal(v.available, true);
    assert.ok(Math.abs(v.rows[0].nopat - 210 * (1 - tax / 100)) < 1e-8);
  }
  assert.ok(run(20).price > run(25).price && run(25).price > run(30).price);
  for (const tax of [61, -1, "0", null, NaN, Infinity])
    assert.equal(run(tax).available, false);
  for (const k of Object.keys(p)) {
    const x = { ...p };
    delete x[k];
    assert.equal(enterpriseExpectations(x).available, false);
  }
  assert.equal(
    enterpriseExpectations({ ...p, shares: Number.MIN_VALUE }).available,
    false,
  );
  assert.equal(
    enterpriseExpectations({
      ...p,
      growth: 20,
      returnOnCapital: 10,
      years: 10,
      cash: 1e7,
      discount: 45,
    }).available,
    false,
  );
  assert.equal(enterpriseExpectations(null).available, false);
  assert.equal(fundedScenario(null).available, false);
});

test("A forecast constraint cannot give less cash a higher base by removing a method", () => {
  const values = [2, 3, 4, 5, 6, 7, 8].map((cash) => atlasV2(declining(cash)));
  assert.ok(values.at(-1).cases[1] > values[0].cases[1]);
  for (const [i, v] of values.entries()) {
    assert.equal(v.primaryMethod, "Combined present value");
    assert.equal(
      v.cases[1],
      (v.methods[1].values[1] +
        Math.min(
          1.6 * v.methods[1].values[1],
          Math.max(0.4 * v.methods[1].values[1], v.methods[0].values[1]),
        )) /
        2,
    );
    assert.equal(v.rates.at10, v.cases[1]);
    if (i > 0) assert.ok(v.cases[1] >= values[i - 1].cases[1]);
  }
});
