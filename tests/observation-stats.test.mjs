import test from "node:test";
import assert from "node:assert/strict";
import { observationStats } from "../lib/financial-explorer.ts";

test("Observation ranges keep reported zeroes and skip missing comparisons", () => {
  const points = [null, -4, 0, null, 2, 2].map((value, i) => ({
    end: String(2020 + i),
    value,
  }));
  assert.deepEqual(observationStats(points), {
    minimum: points[1],
    maximum: points[4],
    count: 4,
    changes: [null, null, 4, null, null, 0],
  });
});
test("Missing history has no inferred range", () => {
  assert.deepEqual(observationStats([]), {
    minimum: undefined,
    maximum: undefined,
    count: 0,
    changes: [],
  });
});
