import test from "node:test";
import assert from "node:assert/strict";
import { demoData } from "./fixtures/demo.ts";
import { atlasV2 } from "../lib/atlas-value-v2.ts";
import {
  methodComparison,
  equityScenarioDisplay,
} from "../lib/equity-scenario-display.ts";

test("Method comparison uses a symmetric spread and identifies opposing readings", () => {
  const compare = (e, c) =>
    methodComparison(e, c, "Combined present value", 100);
  assert.equal(compare(80, 120), compare(120, 80));
  assert.match(compare(80, 120), /opposite sides.*40% apart/);
  assert.doesNotMatch(compare(110, 130), /opposite sides/);
  assert.equal(compare(-1, 120), undefined);
  assert.match(methodComparison(20, 120, "Earnings model", 100), /stress test/);
});
test("Tickers cannot restore eligibility when company type is missing", () => {
  const base = structuredClone(demoData.research.MSFT);
  delete base.company.sector;
  delete base.company.description;
  delete base.evidence;
  const m = atlasV2(base);
  assert.ok(m.cases);
  assert.equal(m.status, "High sensitivity");
  assert.ok(m.reasons.some((s) => s.includes("classification")));
  for (const symbol of ["IREN", "SOFI", "JPM", "NEWCO"]) {
    const r = structuredClone(base);
    r.company.symbol = symbol;
    assert.deepEqual(atlasV2(r), m);
  }
});
test("A withheld Atlas model never leaks a method spread into another scenario", () => {
  const r = demoData.research.MSFT;
  const model = {
    ...atlasV2(r),
    cases: [600, 1300, 1900],
    price: 100,
    methods: [
      { name: "Cash-flow proxy", values: [500, 1400, 1700] },
      { name: "Earnings model", values: [700, 1200, 2100] },
    ],
  };
  const withheld = equityScenarioDisplay(r, model);
  assert.notEqual(withheld.basis, "atlas");
  assert.equal(withheld.methodNote, undefined);
  assert.equal(withheld.methodBases, undefined);
});
