import test from "node:test";
import assert from "node:assert/strict";
import { cycleAdjustedMultiples } from "../lib/atlas-value-v2.ts";

const series = (last = 1) =>
  [1, 1.1, 0.9, 1.15, 0.85, 1, 1, last].map((eps, i) => ({
    eps,
    multiple: (20 + i) / eps,
  }));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + " vs " + b);

test("a stronger earnings or sales forecast cannot lower the corresponding fitted value", () => {
  // Exercise both tails, contractions, recoveries, and a steady regime.
  for (const last of [0.25, 0.72, 1, 1.3, 4]) {
    for (const basis of ["earnings", "sales"]) {
      const rows = series(last);
      let previous;
      for (let step = -160; step <= 160; step++) {
        const forecast = last * 2 ** (step / 40);
        const fit = cycleAdjustedMultiples(rows, forecast, basis);
        const projected = fit.pe.map((multiple) => multiple * forecast);
        if (previous) {
          for (const i of [0, 1, 2]) {
            assert.ok(projected[i] > previous.projected[i]);
          }
          assert.equal(fit.clipped, previous.fit.clipped);
          assert.equal(fit.persistence, previous.fit.persistence);
          assert.equal(fit.sigma, previous.fit.sigma);
        }
        previous = { projected, fit };
      }
    }
  }
});

test("forecast revisions join continuously at 1.25x and 2x and respect the historical guard", () => {
  const rows = series();
  const fit = (f) => cycleAdjustedMultiples(rows, f);
  for (const f of [0.5, 0.8, 1.25, 2]) {
    const expected = f === 0.5 || f === 2 ? 0.5 : 0;
    near(fit(f).normalization, expected);
    near(fit(f * (1 - 1e-12)).normalization, expected);
    near(fit(f * (1 + 1e-12)).normalization, expected);
  }
  for (const f of [1.1, 1.6, 2.3]) {
    near(fit(f).normalization, fit(1 / f).normalization);
  }
  for (const last of [0.4, 3]) {
    assert.equal(cycleAdjustedMultiples(series(last), last).normalization, 0.5);
  }
});

test("historical depth and final effective weights are independently reproducible", () => {
  const rows = series();
  const fit = cycleAdjustedMultiples(rows, 1);
  const raw = rows.map((_, i) => 2 ** (i / 1.5));
  const total = raw.reduce((a, b) => a + b);
  const historical = raw.map((w) => w / total);
  const final = historical.map((w) => w * (1 - fit.persistence));
  final[final.length - 1] += fit.persistence;
  const depth = (weights) => 1 / weights.reduce((s, w) => s + w * w, 0);
  near(fit.effectiveSampleSize, depth(historical));
  near(fit.finalEffectiveSampleSize, depth(final));
  near(fit.latestWeight, final.at(-1));
  assert.ok(fit.finalEffectiveSampleSize < fit.effectiveSampleSize);
  const sales = cycleAdjustedMultiples(rows, 1, "sales");
  near(sales.effectiveSampleSize, sales.finalEffectiveSampleSize);
  const quarter = cycleAdjustedMultiples(rows, 1, "earnings", 0.25);
  near(quarter.finalEffectiveSampleSize, 1);
  near(quarter.latestWeight, 1);
});
