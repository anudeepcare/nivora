import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateDecision,
  annualizedReturn,
  aurynDecision,
  cashFlowValuation,
} from "../lib/auryn-decision.ts";
import { demoData } from "./fixtures/demo.ts";

const good = {
  ownsPosition: false,
  priceUsable: true,
  financialsUsable: true,
  business: "strong",
  value: "attractive",
  extended: false,
  distress: false,
  deterioration: false,
  insolvency: false,
};
test("a supported entry is Buy, or Add only when already owned", () => {
  assert.equal(evaluateDecision(good), "Buy");
  assert.equal(evaluateDecision({ ...good, ownsPosition: true }), "Add");
});
test("owning a stock with missing critical evidence does not manufacture Hold", () => {
  assert.equal(
    evaluateDecision({ ...good, ownsPosition: true, financialsUsable: false }),
    "Review",
  );
  assert.equal(
    evaluateDecision({ ...good, ownsPosition: true, value: "unassessed" }),
    "Review",
  );
});
test("Hold requires a supported business and confirmed P0", () => {
  assert.equal(
    evaluateDecision({ ...good, ownsPosition: true, value: "fair", confirmedPace: 0 }),
    "Hold",
  );
  assert.equal(
    evaluateDecision({ ...good, ownsPosition: false, value: "fair", confirmedPace: 0 }),
    "Wait",
  );
});
test("material deterioration changes action without averaging away financing risk", () => {
  assert.equal(
    evaluateDecision({ ...good, ownsPosition: true, distress: true }),
    "Reduce",
  );
  assert.equal(
    evaluateDecision({ ...good, ownsPosition: false, distress: true }),
    "Avoid",
  );
  assert.equal(
    evaluateDecision({ ...good, ownsPosition: true, insolvency: true }),
    "Sell",
  );
});
test("equal total returns have different annualized returns at different horizons", () => {
  assert.ok(Math.abs(annualizedReturn(120, 100, 1) - 20) < 1e-10);
  assert.ok(Math.abs(annualizedReturn(120, 100, 3) - 6.265856918) < 1e-7);
  assert.equal(annualizedReturn(120, 0, 3), null);
  assert.equal(annualizedReturn(120, 100, 0), null);
});
test("cash flow valuation has no dependence on current price or analyst coverage", () => {
  const x = { cashPerShare: 5, growth: 5, dilution: 1 };
  const v = cashFlowValuation(x);
  assert.ok(v && v.bear < v.base && v.base < v.bull);
  assert.equal(cashFlowValuation({ ...x, cashPerShare: -5 }), null);
});
test("annual dilution is charged through all forecast years and terminal cash flow", () => {
  const v = cashFlowValuation({ cashPerShare: 5, growth: 10, dilution: 10 });
  assert.ok(
    v.base > 31 && v.base < 31.1,
    `ongoing dilution base value ${v.base}`,
  );
});
test("infrastructure and frontier businesses never inherit generic cash-flow valuation", () => {
  for (const symbol of ["IREN", "ASTS"]) {
    const r = structuredClone(demoData.research.MSFT);
    r.company = structuredClone(demoData.research[symbol].company);
    r.evidence = undefined;
    r.history = [];
    r.quote = { ...r.quote, price: 50, asOf: r.retrievedAt, stale: false };
    const d = aurynDecision(r, { now: Date.parse(r.retrievedAt) });
    assert.equal(d.valuation, null);
    assert.notEqual(d.action, "Buy");
    assert.ok(d.reasons.length);
  }
});
test("share-count age advances with the current price observation", () => {
  const r = structuredClone(demoData.research.MSFT);
  r.evidence = undefined;
  r.history = [];
  r.quote = {
    ...r.quote,
    price: 50,
    asOf: "2027-05-01T16:00:00Z",
    stale: false,
    session: "Last available quote",
  };
  const d = aurynDecision(r, { now: Date.parse("2027-05-01T16:01:00Z") });
  assert.equal(d.valuation, null);
  assert.notEqual(d.action, "Buy");
});
test("an expired price cannot stay actionable when a PWA reopens", () => {
  const r = structuredClone(demoData.research.MSFT);
  const d = aurynDecision(r, {
    now: Date.parse("2026-11-30T18:00:00Z"),
    ownsPosition: true,
  });
  assert.equal(d.action, "Review");
  assert.equal(d.status, "paused");
  assert.match(d.headline, /price/i);
  assert.ok(d.reasons.length > 0);
});
test("missing optional analyst estimates preserves financial and Pace evidence", () => {
  const r = structuredClone(demoData.research.MSFT);
  r.evidence = undefined;
  const d = aurynDecision(r, { now: Date.parse(r.retrievedAt) });
  assert.ok(d.reasons.some((x) => /cash|revenue|margin/i.test(x)));
  assert.ok(d.valuation && d.valuation.basis === "cash-flow");
  assert.notEqual(d.business, "missing");
});
test("price-only instruments keep price research without fabricated corporate verdicts", () => {
  const r = structuredClone(demoData.research.MSFT);
  r.company.assetType = "crypto";
  r.company.symbol = "BTC/USD";
  r.facts = [];
  r.evidence = undefined;
  const d = aurynDecision(r, { now: Date.parse(r.retrievedAt) });
  assert.equal(d.action, "Review");
  assert.equal(d.valuation, null);
  assert.ok(d.reference);
  assert.match(d.headline, /price/i);
});
test("conflicting financial observations pause the decision while preserving other facts", () => {
  const r = structuredClone(demoData.research.MSFT);
  r.evidence = undefined;
  r.history = [];
  r.quote = {
    ...r.quote,
    price: 50,
    asOf: r.retrievedAt,
    stale: false,
    session: "Regular session",
  };
  const source = r.facts
    .filter((f) => f.metric === "operatingCashFlow" && f.scope === "annual")
    .at(-1);
  r.facts.push({ ...source, id: "zzz-conflict", value: -source.value });
  const d = aurynDecision(r, { now: Date.parse(r.retrievedAt) });
  assert.equal(d.action, "Review");
  assert.equal(d.status, "paused");
  assert.match(d.headline, /conflict|disagree/i);
  assert.ok(d.reasons.some((x) => /Revenue/.test(x)));
});
test("lower prices preserve a supported earnings entry when business inputs do not change", () => {
  const r = structuredClone(demoData.research.MSFT);
  // Isolate the earnings model. Two annual periods alone can also support cash flow.
  r.facts = r.facts.filter(
    (f) => f.scope !== "annual" || f.end >= "2025-01-01",
  );
  r.history = [];
  r.quote = {
    ...r.quote,
    asOf: r.retrievedAt,
    stale: false,
    session: "Last available quote",
  };
  r.evidence = {
    updatedAt: "2026-10-16",
    reportingCurrency: "USD",
    profile: { sector: "Technology", industry: "Software" },
    multiples: { ForwardPE: 20 },
    estimates: [
      {
        date: "2029-06-30",
        period: "FY2029",
        frequency: "annual",
        currency: "USD",
        eps: 12,
        epsLow: 10,
        epsHigh: 14,
        analysts: 15,
      },
      {
        date: "2027-03-31",
        period: "FY2027",
        frequency: "annual",
        currency: "USD",
        eps: 6.5,
        epsLow: 5,
        epsHigh: 8,
        analysts: 15,
      },
    ],
  };
  // Eight quarters support five rolling P/E observations, each 220 / 10 = 22.
  // The snapshot multiple (20) must never substitute for these observations.
  r.facts = r.facts.filter(f => !["shares", "weightedShares"].includes(f.metric));
  r.evidence.source = "EODHD";
  const after = (day, days) => new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);
  r.evidence.earnings = [
    "2024-09-30", "2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30",
    "2025-12-31", "2026-03-31", "2026-06-30"
  ].map(period => ({period, date: after(period, 30), currency: "USD", actual: 2.5}));
  r.history = r.evidence.earnings.slice(-5).map(row => ({
    time: after(row.date, 5), open: 220, high: 220, low: 220, close: 220, volume: 500,
  }));
  // The nearest fiscal year now qualifies 90 days before year end. The
  // distant FY2029 cannot make $160 look cheap when FY2027 EPS is only $6.50.
  const tooHigh = aurynDecision(
    { ...r, quote: { ...r.quote, price: 160 } },
    { now: Date.parse(r.retrievedAt) },
  );
  assert.equal(tooHigh.action, "Review");
  assert.match(tooHigh.atlas.methods[0].inputs, /FY ending 2027-03-31/);
  for (const price of [100, 95, 90]) {
    const d = aurynDecision(
      { ...r, quote: { ...r.quote, price } },
      { now: Date.parse(r.retrievedAt) },
    );
    assert.equal(d.valuation.basis, "earnings");
    assert.equal(d.action, "Buy", `price ${price}`);
  }
  const alternate = aurynDecision(
    { ...r, evidence: { ...r.evidence, estimateObservation: {
      source: "SentiSense analyst estimates", observedAt: r.retrievedAt,
    } }, quote: { ...r.quote, price: 100 } },
    { now: Date.parse(r.retrievedAt) },
  );
  assert.equal(alternate.valuation, null);
  assert.equal(alternate.action, "Review");
  r.history = r.history.slice(1);
  const thin = aurynDecision(
    { ...r, quote: { ...r.quote, price: 100 } },
    { now: Date.parse(r.retrievedAt) },
  );
  assert.equal(thin.atlas.status, "High sensitivity");
  assert.equal(thin.action, "Review");
  r.history = r.history.slice(1);
  const shortHistory = aurynDecision(
    { ...r, quote: { ...r.quote, price: 100 } },
    { now: Date.parse(r.retrievedAt) },
  );
  assert.equal(shortHistory.valuation, null);
  assert.equal(shortHistory.action, "Review");
  // A user sensitivity must never supply the objective decision gate's multiple.
  delete r.evidence.multiples.ForwardPE;
  const missingMultiple = aurynDecision(
    { ...r, quote: { ...r.quote, price: 100 } },
    { now: Date.parse(r.retrievedAt) },
  );
  assert.notEqual(missingMultiple.valuation?.basis, "earnings");
  assert.notEqual(missingMultiple.action, "Buy");
});

test('rapid revenue growth does not inherit a mature cash-flow headline model',()=>{
 const r=structuredClone(demoData.research.MSFT);r.evidence=undefined;
 const rows=r.facts.filter(f=>f.metric==='revenue'&&f.scope==='annual').sort((a,b)=>a.end.localeCompare(b.end));
 const latest=rows.at(-1),prior=rows.at(-2);latest.value=prior.value*1.465;
 const d=aurynDecision(r,{now:Date.parse(r.retrievedAt)});
 assert.notEqual(d.valuation?.basis,'cash-flow');
 assert.ok(d.reasons.some(x=>/growth/i.test(x)));
});
