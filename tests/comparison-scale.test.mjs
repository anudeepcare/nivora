import test from "node:test";
import assert from "node:assert/strict";
import { comparisonScale } from "../lib/format.ts";

test("a bull case below the quote remains negative and the tick is at the right edge", () => {
  const c = comparisonScale([62.14, 124.04, 213.09], 270.87);
  assert.equal(c.gap(213.09), "-21.3%");
  assert.equal(c.marker.left, "100%");
  assert.match(c.comparison, /below/);
  assert.ok(parseFloat(c.bar(213.09).width) < 80);
});
test("all cases share zero and the dated price even with losses and negative valuations", () => {
  const c = comparisonScale([-100, 50, 100], 50);
  assert.deepEqual(c.bar(-100), { left: "0%", width: "50%" });
  assert.deepEqual(c.bar(100), { left: "50%", width: "50%" });
  assert.equal(c.bar(0).width, "0%");
  assert.equal(c.marker.left, "75%");
  assert.equal(c.gap(50), "0.0%");
  assert.match(c.comparison, /within/);
});
test("no zero, NaN or fictitious gap when a price is missing", () => {
  for (const r of [null, undefined, NaN, Infinity, 0, -10]) {
    const s = comparisonScale([0, 0, 0], r);
    assert.equal(s.marker, null);
    assert.equal(s.gap(50), null);
    assert.equal(s.comparison, null);
    assert.deepEqual(s.bar(0), { left: "0%", width: "0%" });
  }
  assert.equal(comparisonScale([], 50).comparison, null);
});
test("equal cases and a lower reference retain their correct scale", () => {
  const c = comparisonScale([100, 100, 100], 75);
  assert.equal(c.marker.left, "75%");
  assert.equal(c.gap(100), "+33.3%");
  assert.match(c.comparison, /above/);
});
