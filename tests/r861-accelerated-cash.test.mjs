import test from "node:test";
import assert from "node:assert/strict";
import { atlasV2 } from "../lib/atlas-value-v2.ts";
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

// Compute the discounted stream independently, including its geometric tail.
function expectedBase(firstYear) {
  const ratio = 1.025 / (1.1 * 1.01);
  let value = 0,
    term = 3;
  for (let i = 0; i < 10; i++) {
    term *= (i === 0 ? 1 + firstYear : 1.25 - i * 0.025) / (1.1 * 1.01);
    value += term;
  }
  return value + (term * ratio) / (1 - ratio);
}

function withForecast(rate, growth = 0.6) {
  const r = sample({ growth });
  const [next] = r.evidence.estimates;
  next.revenue = 1e9;
  next.revenueAnalysts = 5;
  r.evidence.estimates.push({
    date: "2028-06-30",
    period: "FY2028",
    frequency: "annual",
    currency: "USD",
    revenue: 1e9 * (1 + rate),
    revenueAnalysts: 5,
  });
  return r;
}

test("fast growth uses corroborated cash exactly once, respecting the blend limit for every case", () => {
  const projected = atlasV2(withForecast(0.65));
  const cash = projected.methods.find((m) => m.name === "Cash-flow proxy");
  const earnings = projected.methods.find((m) => m.name === "Earnings model");
  assert.equal(projected.methods.length, 2);
  assert.equal(projected.primaryMethod, "Combined present value");
  assert.ok(Math.abs(cash.values[1] - expectedBase(0.5)) < 1e-8);
  assert.deepEqual(
    projected.cases,
    earnings.values.map(
      (v, i) => (v + Math.min(v * 1.6, Math.max(v * 0.4, cash.values[i]))) / 2,
    ),
  );
  assert.deepEqual(atlasV2(withForecast(0.65, 2)).cases, projected.cases);
});

test("extra year-one cash growth is limited by the forward sales pair and withheld without it", () => {
  for (const [r, expected] of [
    [sample(), 0.25],
    [withForecast(0.32), 0.32],
    [withForecast(0.2), 0.25],
  ]) {
    const projected = atlasV2(r);
    const cash = projected.methods.find((m) => m.name === "Cash-flow proxy");
    assert.ok(Math.abs(cash.values[1] - expectedBase(expected)) < 1e-8);
  }
});

test("fast growth cannot qualify cash alone without valid, fresh earnings evidence", () => {
  for (const invalid of [
    { estimates: [] },
    { earnings: [] },
    { updatedAt: "2026-01-01" },
    { lastSplitDate: "2026-10-12" },
  ]) {
    const r = sample();
    Object.assign(r.evidence, invalid);
    assert.deepEqual(atlasV2(r).methods, [], JSON.stringify(invalid));
  }
  const slow = sample({ growth: 0.4 });
  slow.evidence.estimates = [];
  assert.equal(atlasV2(slow).primaryMethod, "Cash-flow proxy");
});

test("fast growth still requires positive cash and earnings in both periods", () => {
  for (const options of [
    { priorProfit: 0 },
    { priorProfit: -1 },
    { priorCash: 0 },
    { annualCash: -0.1 },
  ]) {
    const model = atlasV2(sample(options));
    assert.deepEqual(
      model.methods.map((m) => m.name),
      ["Earnings model"],
      JSON.stringify(options),
    );
    assert.deepEqual(model.cases, model.methods[0].values);
  }
});

test("divergent cash stays visible and cannot move any case by more than 30% from earnings", () => {
  for (const annualCash of [0.1, 10]) {
    const model = atlasV2(sample({ annualCash }));
    assert.equal(model.methods.length, 2);
    assert.equal(model.primaryMethod, "Combined present value");
    assert.equal(model.status, "High sensitivity");
    const e = model.methods.find((m) => m.name === "Earnings model");
    const c = model.methods.find((m) => m.name === "Cash-flow proxy");
    assert.ok(
      annualCash === 0.1
        ? c.values[1] < 0.4 * e.values[1]
        : c.values[1] > 1.6 * e.values[1],
    );
    assert.ok(
      Math.abs(
        model.cases[1] / e.values[1] - (annualCash === 0.1 ? 0.7 : 1.3),
      ) < 1e-12,
    );
    for (const [i, v] of model.cases.entries())
      assert.ok(Math.abs(v / e.values[i] - 1) < 0.30000001);
    assert.ok(model.reasons.some((x) => x.includes("30%")));
  }
});
