import test from "node:test";
import assert from "node:assert/strict";
import {
  pacePresentation,
  PACE_DESCRIPTIONS,
  PACE_LEVELS,
} from "../lib/pace-presentation.ts";
import { approvedResearch } from "../lib/approved-research.ts";
import { stockPillars } from "../lib/stock-pillars.ts";
import { demoData } from "./fixtures/demo.ts";

function scenario(price) {
  const r = structuredClone(demoData.research.MSFT);
  r.evidence = undefined;
  r.history = r.history.map((bar, i) => {
    const close = i < r.history.length - 30 ? 250 : price;
    return { ...bar, open: close, high: close, low: close, close };
  });
  r.quote.price = price;
  return r;
}

test("actionable Pace uses eligible levels while the raw zone remains visible", () => {
  for (const action of ["Buy", "Add"]) {
    for (const level of [1, 2, 3]) {
      const view = pacePresentation(action, 4, level);
      assert.equal(view.code, "P4");
      assert.equal(view.effectiveCode, "P" + level);
      assert.equal(
        view.actionLabel,
        pacePresentation(action, level).actionLabel,
      );
      if (level > 1) {
        assert.equal(view.label, PACE_LEVELS[level]);
        assert.equal(view.detail, PACE_DESCRIPTIONS[level]);
      } else assert.match(view.detail, /trend/i);
    }
    assert.equal(pacePresentation(action, 4, null).effectiveCode, null);
    assert.equal(pacePresentation(action, 4, 0).effectiveCode, null);
    assert.equal(pacePresentation(action, 2, 4).effectiveCode, "P2");
    assert.equal(pacePresentation(action, null, 4).effectiveCode, null);
  }
});

test("Atlas discount and the more conservative entry price remain distinct", () => {
  const { edge, decision, factors } = approvedResearch(scenario(130));
  assert.ok(decision.valuation.entryPrice < decision.valuation.referencePrice);
  assert.equal(decision.atlas.status, "Undervalued");
  assert.equal(edge.valueLabel, decision.atlas.status);
  assert.equal(edge.value, "supported");
  assert.equal(factors.find((f) => f.id === "value").side, "buy");
  assert.equal(edge.pacePresentation.actionLabel, decision.actionLabel);
  const neutral = approvedResearch(scenario(170));
  assert.equal(neutral.edge.valueLabel, "Near fair value");
  assert.equal(
    neutral.factors.some((f) => f.id === "value"),
    false,
  );
  assert.equal(approvedResearch(scenario(200)).edge.value, "demanding");
  assert.equal(approvedResearch(scenario(50)).edge.value, "unestablished");
});

test("deep drawdown timing follows the shared decision for buyers and holders", () => {
  const r = scenario(130);
  const { decision } = approvedResearch(r);
  for (const [action, actionLabel] of [
    ["Buy", "Buy small"],
    ["Add", "Add small"],
    ["Wait", "Wait"],
    ["Hold", "Hold"],
  ]) {
    const result = stockPillars(r, {
      ...decision,
      action,
      actionLabel,
      pace: { ...decision.pace, level: 4, eligibleLevel: 2 },
      headline: "Shared decision rationale.",
    });
    assert.ok(result.odds.offHigh > 30);
    const timing = result.pillars.find((x) => x.id === "timing");
    assert.equal(timing.answer, actionLabel);
    assert.match(timing.why, /Shared decision rationale/);
    assert.match(timing.why, /Current Pace is P4. P2 is eligible/);
  }
});
