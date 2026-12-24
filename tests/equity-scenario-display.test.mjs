import test from "node:test";
import assert from "node:assert/strict";
import { equityScenarioDisplay } from "../lib/equity-scenario-display.ts";
import { priceRiskScenarios } from "../lib/price-risk-scenarios.ts";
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
  assert.equal(display.basis, "unavailable");
  assert.equal(display.values, null);
  assert.equal(priceRiskScenarios(r).available, true);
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
test("observed IREN preserves all three fiscal revenue estimates when share conversion lacks evidence", async () => {
  const { businessRange } = await import("../lib/equity-scenario-display.ts");
  const { readFile } = await import("node:fs/promises");
  const r = JSON.parse(
    await readFile(
      new URL("./fixtures/iren-observed-20261019.json", import.meta.url),
    ),
  );
  assert.deepEqual(businessRange(r), {
    metric: "Revenue",
    end: "2027-06-30",
    currency: "USD",
    values: [2515000000, 2807607140, 3279000000],
  });
});
test("rejects damaged Atlas triples before rendering", () => {
  const r = {
    ...demoData.research.MSFT,
    facts: [],
    evidence: undefined,
    history: [],
  };
  for (const cases of [
    [1, NaN, 3],
    [3, 2, 1],
    [-1, 2, 3],
    [1, 2, Infinity],
    [1, 2],
    [0, 0, 0],
  ]) {
    assert.equal(
      equityScenarioDisplay(r, { ...atlasV2(r), cases }).values,
      null,
    );
  }
});
