import test from "node:test";
import assert from "node:assert/strict";
import {
  atlasV2,
  historicalProviderEarningsMultiples,
  datedEarningsMultiples,
} from "../lib/atlas-value-v2.ts";
import {
  conditionalProjection,
  extremeProjection,
  selectedScenarioProjection,
} from "../lib/scenario-projection.ts";
import { demoData } from "./fixtures/demo.ts";
import { analystBand, businessRange } from "../lib/equity-scenario-display.ts";
import { consensusOutlook, researchOutlook } from "../lib/outlook.ts";
import { selectPriceReference } from "../lib/price-reference.ts";
import { targetsEstimates } from "../lib/targets-estimates.ts";

// Intentionally synthetic. No company-specific overrides or market targets.
function sample() {
  const r = structuredClone(demoData.research.MSFT);
  r.company.symbol = "TEST";
  r.quote.price = 100;
  r.quote.previousClose = 100;
  for (const bar of r.history)
    Object.assign(bar, { open: 100, high: 100, low: 100, close: 100 });
  r.facts = r.facts.filter((f) => f.metric !== "capex");
  const earnings = Array.from({ length: 12 }, (_, i) => {
    const end = Date.UTC(2023, 9 + i * 3, 0);
    return {
      period: new Date(end).toISOString().slice(0, 10),
      date: new Date(end + 30 * 86400000).toISOString().slice(0, 10),
      actual: 1.25,
      currency: "USD",
    };
  });
  r.evidence = {
    source: "EODHD",
    updatedAt: "2026-10-16",
    reportingCurrency: "USD",
    profile: { sector: "Technology", industry: "Semiconductors" },
    multiples: { ForwardPE: 20 },
    earnings,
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
const history = (r) =>
  historicalProviderEarningsMultiples(r, r.retrievedAt.slice(0, 10));
test("a profitable sequence uses post-report closes and discloses actual P/E observation dates", () => {
  const r = sample(),
    hist = history(r);
  assert.equal(hist.length, 9);
  assert.ok(hist.every((p) => p.multiple === 20 && p.priceDate > p.filed));
  const m = atlasV2(r);
  assert.equal(m.primaryMethod, "Earnings model");
  // Discount from Friday's settled close regardless of the weekend refresh time.
  assert.equal(m.priceDate, "2026-10-16");
  const later = structuredClone(r);
  later.retrievedAt = "2026-10-17T15:00:00Z";
  assert.deepEqual(atlasV2(later).cases, m.cases);
  const years =
    (Date.parse("2027-06-30") - Date.parse("2026-10-16")) /
    (365.25 * 86400000);
  assert.ok(Math.abs(m.cases[1] - 100 / 1.1 ** years) < 1e-8);
  assert.ok(m.methods[0].inputs.includes(hist.at(-1).priceDate));
});
test("loss and rebound do not reuse pre-loss P/E to qualify earnings", () => {
  const r = sample();
  r.evidence.earnings[7].actual = -5;
  assert.equal(history(r).length, 1);
  assert.equal(atlasV2(r).cases, null);
  const profitable = sample();
  profitable.evidence.earnings[4].actual = -5;
  assert.equal(history(profitable).length, 4);
  assert.ok(atlasV2(profitable).cases);
});
test("reported losses, invalid ranges and contradictory fiscal labels never become fabricated positive cases", () => {
  for (const change of [
    { epsLow: -1 },
    { epsLow: 6 },
    { epsHigh: 4 },
    { period: "FY2031" },
    { analysts: 3.5 },
  ]) {
    const r = sample();
    Object.assign(r.evidence.estimates[0], change);
    assert.equal(atlasV2(r).cases, null, JSON.stringify(change));
  }
  const absent = sample();
  absent.evidence.estimates[0].epsLow = null;
  assert.match(atlasV2(absent).methods[0].inputs, /stress/);
});
test("a later profitable year cannot silently replace a nearer loss year", () => {
  const r = sample();
  r.evidence.estimates.push({
    ...r.evidence.estimates[0],
    date: "2029-06-30",
    period: "FY2029",
  });
  Object.assign(r.evidence.estimates[0], { eps: -1, epsLow: -2, epsHigh: 0.5 });
  assert.equal(atlasV2(r).cases, null);
});
test("P/E observations cannot count the same report price four times", () => {
  const r = sample();
  for (const q of r.evidence.earnings) q.date = "2026-09-01";
  assert.ok(history(r).length <= 1);
  assert.equal(atlasV2(r).cases, null);
});
test("an explicit EPS loss cannot be replaced with positive net income per share", () => {
  const row = {
    currency: "USD",
    basis: "GAAP",
    start: "2024-07-01",
    end: "2025-06-30",
    filed: "2025-07-30",
    weightedShares: 100,
    eps: -1,
    netIncome: 500,
  };
  const bars = [{ time: "2025-07-31", close: 100 }];
  assert.deepEqual(datedEarningsMultiples([row], row, bars, "2026-10-01"), []);
  const missing = { ...row, eps: null };
  assert.equal(
    datedEarningsMultiples([missing], missing, bars, "2026-10-01")[0].multiple,
    20,
  );
});
test("pre-split estimates and pre-split share denominators cannot value post-split stock", () => {
  const stock = sample();
  stock.evidence.updatedAt = "2026-10-02";
  stock.evidence.lastSplitDate = "2026-10-12";
  assert.equal(conditionalProjection(stock), null);
  assert.equal(researchOutlook(stock).available, false);
  assert.equal(businessRange(stock), null);
  Object.assign(stock.evidence.estimates[0], {
    revenue: 3e9,
    revenueLow: 2e9,
    revenueHigh: 4e9,
  });
  assert.equal(businessRange(stock).metric, "Revenue");
  assert.equal(targetsEstimates(stock).estimates[0].eps, null);
  assert.equal(atlasV2(stock).cases, null);
  const cash = structuredClone(demoData.research.MSFT);
  cash.evidence = {
    source: "EODHD",
    reportingCurrency: "USD",
    estimates: [],
    earnings: [],
    lastSplitDate: "2026-10-12",
  };
  assert.equal(atlasV2(cash).cases, null);
});
test("post-split targets retain their values but never compare against a pre-split close or quote", () => {
  for (const hasClose of [true, false]) {
    const r = sample();
    r.evidence.lastSplitDate = "2026-10-16";
    r.evidence.consensus = {
      target: 60,
      low: 50,
      high: 70,
      targetAsOf: "2026-10-16",
    };
    r.history = hasClose ? r.history.filter((x) => x.time < "2026-10-16") : [];
    Object.assign(r.quote, {
      price: 100,
      asOf: "2026-10-15T20:00:00Z",
      stale: false,
      session: "Closed",
    });
    const consensus = consensusOutlook(r);
    assert.equal(consensus.referenceStatus, "unavailable");
    assert.equal(consensus.referencePrice, null);
    assert.equal(consensus.referenceAsOf, null);
    assert.equal(consensus.change, null);
    assert.deepEqual(analystBand(r).values, [50, 60, 70]);
    assert.equal(analystBand(r).reference, null);
    assert.equal(selectPriceReference(r, Date.parse(r.retrievedAt)), null);
    assert.equal(conditionalProjection(r), null);
    const atlas = atlasV2(r);
    assert.equal(atlas.price, null);
    assert.equal(atlas.priceDate, null);
    assert.equal(atlas.cases, null);
  }
});
test("a split-day close remains comparable and a later quote cannot replace it", () => {
  const r = sample();
  r.evidence.lastSplitDate = "2026-10-16";
  r.evidence.consensus = {
    target: 125,
    low: 50,
    high: 175,
    targetAsOf: "2026-10-16",
  };
  r.quote.price = 105;
  const c = consensusOutlook(r);
  assert.equal(c.referencePrice, 100);
  assert.equal(c.change, 25);
  assert.equal(atlasV2(r).price, 100);
  assert.equal(analystBand(r).reference, 100);
});
test("an EPS jump uses a traceable partial normalization independent of analyst targets", () => {
  const r = sample();
  Object.assign(r.evidence.estimates[0], { eps: 22, epsLow: 18, epsHigh: 25 });
  const model = atlasV2(r);
  assert.equal(model.status, "High sensitivity");
  const years =
    (Date.parse("2027-06-30") - Date.parse("2026-10-16")) /
    (365.25 * 86400000);
  assert.ok(Math.abs(model.cases[1] - (22 * 20 * Math.sqrt(5/22)) / 1.1 ** years) < 1e-8);
  const other = structuredClone(r);
  other.evidence.consensus = { target: 120, low: 90, high: 140 };
  assert.deepEqual(atlasV2(other).cases, model.cases);
});
test("a conflicting nearer year cannot silently shift earnings to the next year's multiple", () => {
  const r = sample(),
    [near] = r.evidence.estimates;
  r.evidence.estimates.push(
    { ...near, eps: 5.2 },
    { ...near, date: "2028-06-30", period: "FY2028" },
  );
  assert.equal(atlasV2(r).cases, null);
});
test("the same extreme base check covers both projection types without capping genuine 100% moves", () => {
  for (const basis of ["earnings", "revenue"]) {
    const o = { basis, cases: [{}, { multiple: 12, target: 200 }, {}] };
    assert.equal(extremeProjection(o, 100), false);
    o.cases[1].target = 300;
    assert.equal(extremeProjection(o, 100), false);
    o.cases[1].target = 300.01;
    assert.equal(extremeProjection(o, 100), true);
  }
});
test("automatic long-horizon earnings stress cannot turn a near-zero EPS denominator into a headline", () => {
  for (const source of ["price-implied", "reported-compatible"]) {
    const r = sample();
    Object.assign(r.evidence.estimates[0], {
      epsLow: 0.04,
      eps: 0.05,
      epsHigh: 0.06,
    });
    r.evidence.multiples =
      source === "price-implied" ? {} : { ForwardPE: 2000 };
    const future = {
      ...r.evidence.estimates[0],
      date: "2029-06-30",
      period: "FY2029",
      epsLow: 0.2,
      eps: 0.34,
      epsHigh: 0.47,
    };
    r.evidence.estimates.push(future);
    const whatIf = selectedScenarioProjection(r, false, future.date);
    assert.equal(whatIf.multipleSource, source);
    assert.equal(whatIf.cases[1].target, 680);
    assert.equal(conditionalProjection(r), null);
    assert.equal(conditionalProjection(r, future.date).cases[1].target, 680);
    assert.equal(conditionalProjection(r, "2027-06-30").cases[1].target, 100);
  }
});
test("R83 uses the nearest fiscal year 90–179 days away and does not skip a loss", () => {
  const r = sample();
  const near = {
    ...r.evidence.estimates[0],
    date: "2027-03-01",
    period: "FY2027",
    eps: 4,
    epsLow: 3,
    epsHigh: 5,
  };
  r.evidence.estimates.unshift(near);
  const m = atlasV2(r);
  assert.match(m.methods[0].inputs, /FY ending 2027-03-01/);
  const years = (Date.parse(near.date) - Date.parse("2026-10-16")) / (365.25 * 86400000);
  assert.ok(Math.abs(m.cases[1] - 80 / 1.1 ** years) < 1e-8);
  const loss = structuredClone(r);
  Object.assign(loss.evidence.estimates[0], { eps: -1, epsLow: -2, epsHigh: 1 });
  assert.equal(atlasV2(loss).cases, null);
});

test("R84 financial sector earnings cases never use consolidated cash flow or qualify as a high-confidence valuation", () => {
  for (const profile of [
    {sector:"Financial Services",industry:"Banks - Diversified"},
    {sector:"Healthcare",industry:"Healthcare Plans"},
    {sector:"Financial Services",industry:"Capital Markets"},
  ]) {
    const r=sample();
    r.evidence.profile=profile;
    const m=atlasV2(r);
    assert.equal(m.methods.length,1);
    assert.equal(m.primaryMethod,"Earnings model");
    assert.equal(m.status,"High sensitivity");
    assert.match(m.reasons.join(" "),/capital, credit and reserve/);
    assert.ok(m.cases[0]<m.cases[2]);
    const missing=structuredClone(r);
    missing.evidence.estimates=[];
    assert.equal(atlasV2(missing).cases,null);
  }
});
