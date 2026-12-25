import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blendedPresentValue as blend,
  earningsBasisCheck as basis,
  earningsSupport as support,
  rateSensitivity,
} from "../lib/atlas-value-v2.ts";
import { methodComparison } from "../lib/equity-scenario-display.ts";
test("Continuous blend, even when the old threshold is crossed in either direction", () => {
  for (const e of [0.1, 1, 100, 12345]) {
    let prior = 0;
    for (let i = 1; i <= 5000; i++) {
      const c = (e * i) / 1000,
        v = blend(e, c);
      assert.ok(v >= prior && v / e > 0.69999999 && v / e < 1.30000001);
      assert.ok(
        Math.abs(v / e - Math.min(1.3, Math.max(0.7, (1 + c / e) / 2))) < 1e-12,
      );
      if (i > 1) assert.ok(v - prior < 0.000501 * e);
      prior = v;
    }
  }
  for (const c of [0.01, 1, 1000]) {
    let last = 0;
    for (let i = 1; i <= 5000; i++) {
      let v = blend(i / 10, c);
      assert.ok(v >= last);
      last = v;
    }
  }
  for (const x of [0, -1, null, NaN, Infinity]) {
    assert.ok(Number.isNaN(blend(x, 1)));
    assert.ok(Number.isNaN(blend(1, x)));
  }
});
test("Both rate moves combine the same cash and earnings estimates, in either order", () => {
  const m = (name, discountTest) => ({
    name,
    discountTest,
    values: [10, discountTest[1], 500],
  });
  const cash = m("Cash-flow proxy", [300, 110, 32]),
    earnings = m("Earnings model", [110, 100, 90]);
  for (const methods of [
    [cash, earnings],
    [earnings, cash],
  ]) {
    const r = rateSensitivity(methods, 105);
    assert.deepEqual([r.at9, r.at10, r.at11], [143, 105, 63]);
  }
  assert.match(methodComparison(100, 25, "Combined present value", 80), /30%/);
  assert.match(methodComparison(100, 165, "Combined present value", 80), /30%/);
});
test("Full payout check has a perpetual growth identity, a finite upper path and no issuer input", () => {
  const stable = support(0.03, 0.03);
  assert.ok(Math.abs(stable.multiple - 1.03 / 0.06) < 1e-9);
  assert.equal(support(0.02, 0.25).multiple, support(4, 12).multiple);
  assert.ok(support(0.1, 0.15).multiple > support(0.1, 0.05).multiple);
  assert.equal(support(0.1, NaN), null);
  assert.equal(support(-1, 0.2), null);
});
function record() {
  const dates = ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"];
  const stamp = "2026-12-24T20:00:00Z";
  return {
    retrievedAt: stamp,
    quote: { currency: "USD" },
    evidence: {
      source: "EODHD",
      updatedAt: stamp,
      reportingCurrency: "USD",
      earnings: dates.map((period) => ({
        period,
        date: new Date(Date.parse(period) + 30 * 86400000)
          .toISOString()
          .slice(0, 10),
        actual: 0.1,
        estimate: 1.0,
      })),
      estimates: dates.map((date) => ({
        frequency: "Quarterly",
        currency: "USD",
        date,
        eps: 1,
        epsLow: 0.9,
        epsHigh: 1.1,
      })),
    },
  };
}
function audit(r) {
  return basis(r, "2026-09-30", "2026-12-24");
}
test("An actual miss alone never proves a feed conflict, and EPS rounding is respected", () => {
  const r = record();
  r.evidence.earnings[2].estimate = 0.895;
  assert.deepEqual(audit(r), { compared: 4, outside: 0, review: false });
  r.evidence.earnings[2].estimate = 0.85;
  assert.equal(audit(r).review, true);
  r.evidence.earnings[2].actual = 1.4;
  assert.equal(audit(r).review, false);
  r.evidence.earnings[0].estimate = 1.5;
  assert.equal(audit(r).review, true);
});
test("Estimate comparison rejects stale or future data and skips mismatched or duplicate quarters", () => {
  for (const updatedAt of ["2027-01-10", "2026-01-01", "bad"]) {
    const r = record();
    r.evidence.updatedAt = updatedAt;
    assert.equal(audit(r), null);
  }
  const r = record();
  r.evidence.estimates[0].currency = "EUR";
  r.evidence.estimates[1].epsLow = 1.3;
  r.evidence.estimates.push({ ...r.evidence.estimates[2] });
  assert.deepEqual(audit(r), { compared: 1, outside: 0, review: false });
  r.evidence.earnings[1].date = "2027-01-01";
  assert.equal(audit(r), null);
});
