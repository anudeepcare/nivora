import test from "node:test";
import assert from "node:assert/strict";
import { atlasV2, rateSensitivity } from "../lib/atlas-value-v2.ts";
import { equityScenarioDisplay } from "../lib/equity-scenario-display.ts";
import { demoData } from "./fixtures/demo.ts";
const m = (x) => ({ discountTest: x, values: [40, x[1], 200] });
test("discount stress holds model weights fixed, withholds malformed inputs and distinguishes crossing from a clear reversal", () => {
  assert.deepEqual(
    rateSensitivity([m([120, 110, 102]), m([140, 130, 96])], 100),
    { at9: 130, at10: 120, at11: 99, changesSide: true, fragile: true },
  );
  assert.equal(rateSensitivity([m([103, 86, 74])], 100).fragile, true);
  assert.equal(rateSensitivity([m([104, 99, 91])], 100).fragile, false);
  assert.equal(rateSensitivity([m([134, 120, 103])], 100).fragile, false);
  for (const xs of [
    [],
    [m([102, 100, 103])],
    [m([101, 100, NaN])],
    [{ values: [1, 2, 3] }],
  ])
    assert.equal(rateSensitivity(xs, 100), undefined);
});
test("rates match the actual published base and never leak into another model or target band", () => {
  const r = demoData.research.MSFT,
    model = atlasV2(r);
  assert.ok(
    model.rates.at9 > model.rates.at10 && model.rates.at10 > model.rates.at11,
  );
  assert.equal(model.rates.at10, model.cases[1]);
  assert.deepEqual(equityScenarioDisplay(r, model).rates, model.rates);
  assert.equal(
    equityScenarioDisplay(r, { ...model, cases: null }).rates,
    undefined,
  );
  assert.equal(
    equityScenarioDisplay(r, { ...model, price: model.cases[1] / 4 }).rates,
    undefined,
  );
});
