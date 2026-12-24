import test from "node:test";
import assert from "node:assert/strict";
import { equityScenarioDisplay } from "../lib/equity-scenario-display.ts";
import { atlasV2 } from "../lib/atlas-value-v2.ts";
import { demoData } from "./fixtures/demo.ts";
test("presentation scenarios keep qualified Atlas values identical", () => {
  const r = demoData.research.MSFT,
    m = atlasV2(r),
    display = equityScenarioDisplay(r, m);
  assert.ok(m.cases);
  assert.equal(display.basis, "atlas");
  assert.deepEqual(display.values, m.cases);
  assert.equal(display.reference, m.price);
});
test("missing models never acquire a false intrinsic fair value", () => {
  const r = { ...demoData.research.MSFT, facts: [], evidence: undefined };
  const m = atlasV2(r),
    display = equityScenarioDisplay(r, m);
  assert.equal(m.cases, null);
  assert.equal(m.upside, null);
  assert.equal(display.basis, "historical-risk");
  assert.ok(display.values.every(Number.isFinite));
  assert.ok(
    display.values[0] <= display.values[1] &&
      display.values[1] <= display.values[2],
  );
  assert.match(display.detail, /not targets or fair value/);
});
test("missing evidence and history fail closed", () => {
  const r = {
    ...demoData.research.MSFT,
    facts: [],
    evidence: undefined,
    history: [],
  };
  const display = equityScenarioDisplay(r);
  assert.equal(display.basis, "unavailable");
  assert.equal(display.values, null);
});
