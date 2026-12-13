import test from "node:test";
import assert from "node:assert/strict";
import { holdingImpact } from "../lib/holding-impact.ts";
test("Only the selected position changes and cash stays outside investment weights", () => {
  assert.deepEqual(holdingImpact(1000, 3000, 3700, -20), {
    delta: -200,
    nextNet: 3500,
    nextWeight: (800 / 2800) * 100,
  });
  assert.deepEqual(holdingImpact(1000, 3000, -200, 20), {
    delta: 200,
    nextNet: 0,
    nextWeight: 37.5,
  });
});
test("Reset preserves net and a single holding retains its weight", () => {
  assert.deepEqual(holdingImpact(100, 500, 610, 0), {
    delta: 0,
    nextNet: 610,
    nextWeight: 20,
  });
  for (const move of [-50, 50])
    assert.equal(holdingImpact(500, 500, 610, move).nextWeight, 100);
});
test("Invalid or missing prices cannot create a scenario", () => {
  for (const args of [
    [0, 500, 600, 10],
    [800, 200, 600, 10],
    [10, 200, 600, 51],
    [NaN, 500, 600, 10],
    [10, 500, Infinity, 10],
  ])
    assert.equal(holdingImpact(...args), null);
});
