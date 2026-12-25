import test from "node:test";
import assert from "node:assert/strict";
import { withTargetBand, needsTargetBand } from "../lib/analyst-target-band.ts";
import { consensusOutlook } from "../lib/outlook.ts";
import { equityScenarioDisplay } from "../lib/equity-scenario-display.ts";
import { demoData } from "./fixtures/demo.ts";
const source = demoData.research.MSFT;
const r = {
  ...source,
  priceObservedAt: undefined,
  company: { ...source.company, exchange: "NASDAQ" },
  retrievedAt: "2026-12-23T22:00:00Z",
  quote: {
    ...source.quote,
    price: 101,
    asOf: "2026-12-23T21:00:00Z",
    stale: false,
  },
  history: [],
  facts: [],
  evidence: {
    ...source.evidence,
    consensus: { target: 108, rating: 3 },
    updatedAt: "2026-06-01",
    estimates: [],
  },
};
const complete = {
  dataset: "consensus",
  symbol: "MSFT",
  status: "available",
  isPreview: false,
  retrievedAt: r.retrievedAt,
  data: {
    ticker: "MSFT",
    numberOfAnalysts: 8,
    targetLow: "70",
    targetMean: 114,
    targetHigh: 155,
    updatedAtEpoch: Date.parse("2026-12-21T12:00:00Z") / 1000,
  },
};
const none = { cases: null, reasons: ["No eligible model"], price: 101 };
test("one dated target band replaces a lone target without changing fundamentals or model priority", () => {
  const next = withTargetBand(r, complete);
  assert.notEqual(next, r);
  assert.equal(next.evidence.updatedAt, r.evidence.updatedAt);
  assert.equal(next.evidence.consensus.rating, 3);
  assert.equal(next.evidence.consensus.targetAnalysts, 8);
  assert.equal(consensusOutlook(next).asOf, "2026-12-21T12:00:00.000Z");
  assert.equal(consensusOutlook(next).referencePrice, 101);
  assert.equal(equityScenarioDisplay(next, none).basis, "analyst-band");
  assert.deepEqual(equityScenarioDisplay(next, none).values, [70, 114, 155]);
  assert.equal(
    equityScenarioDisplay(next, { ...none, cases: [55, 84, 102] }).basis,
    "atlas",
  );
  assert.equal(needsTargetBand(next), false);
  assert.equal(equityScenarioDisplay(r, none).values, null);
  assert.equal(r.evidence.consensus.target, 108);
});
test("partial, conflicting, stale, future, mismatched and pre-split ranges never produce targets", () => {
  for (const d of [
    { ticker: "IREN" },
    { targetLow: 119 },
    { targetMean: 155 },
    { targetHigh: null },
    { targetHigh: Infinity },
    { numberOfAnalysts: 1 },
    { currency: "CAD" },
    { updatedAtEpoch: 2 },
    { updatedAtEpoch: 2000000000 },
    { updatedAt: "2026-12-18T00:00:00Z" },
  ]) {
    assert.equal(
      withTargetBand(r, { ...complete, data: { ...complete.data, ...d } }),
      r,
    );
  }
  for (const x of [
    { isPreview: true },
    { status: "unavailable" },
    { symbol: "META" },
    { dataset: "estimates" },
  ])
    assert.equal(withTargetBand(r, { ...complete, ...x }), r);
  for (const x of [
    { ...r, company: { ...r.company, exchange: "TSX" } },
    { ...r, quote: { ...r.quote, currency: "EUR" } },
    { ...r, evidence: { ...r.evidence, lastSplitDate: "2026-12-22" } },
  ])
    assert.equal(withTargetBand(x, complete), x);
});
test("an expired price leaves the dated targets intact with no implied upside", () => {
  const original = {
    ...r,
    quote: { ...r.quote, asOf: "2026-11-12", stale: true },
  };
  const displayed = equityScenarioDisplay(
    withTargetBand(original, complete),
    none,
  );
  assert.equal(displayed.reference, null);
  assert.deepEqual(displayed.values, [70, 114, 155]);
});
test("stale primary ranges are rejected consistently and trigger an independent replacement",()=>{
 const valid=withTargetBand(r,complete);
 for(const e of [{lastSplitDate:"2026-12-22"},{consensus:{...valid.evidence.consensus,targetAsOf:"2026-12-24T00:00:00Z"}}]){
  const x={...valid,evidence:{...valid.evidence,...e}};
  assert.equal(needsTargetBand(x),true);
  assert.equal(consensusOutlook(x),null);
  assert.equal(equityScenarioDisplay(x,none).values,null);
 }
});

test("a related share class cannot supply another listing's target range", () => {
  const listing = { ...r, company: { ...r.company, symbol: "GOOG" } };
  const own = { ...complete, symbol: "GOOG", data: { ...complete.data, ticker: "GOOG" } };
  assert.equal(withTargetBand(listing, own).evidence.consensus.target, 114);
  for (const other of [
    { ...own, symbol: "GOOGL" },
    { ...own, data: { ...own.data, ticker: "GOOGL" } },
    { ...own, data: { ...own.data, symbol: "GOOGL" } },
  ]) assert.equal(withTargetBand(listing, other), listing);
});
