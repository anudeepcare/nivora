import test from "node:test";
import assert from "node:assert/strict";
import { assessDecision, aurynDecision } from "../lib/auryn-decision.ts";
import { pacePresentation } from "../lib/pace-presentation.ts";
import { demoData } from "./fixtures/demo.ts";

const base = {
  ownsPosition: false,
  financialsUsable: true,
  priceUsable: true,
  business: "strong",
  value: "attractive",
  extended: false,
  distress: false,
  deterioration: false,
  insolvency: false,
};
test("healthy businesses outside accumulation zones do not become Buy even at attractive model values", () => {
  for (const value of ["attractive", "fair", "expensive", "unassessed"]) {
    assert.deepEqual(assessDecision({ ...base, value, confirmedPace: 1 }), {
      action: "Watch",
      code: "zone",
    });
    assert.deepEqual(
      assessDecision({ ...base, value, confirmedPace: 1, ownsPosition: true }),
      { action: "Hold", code: "zone" },
    );
    assert.equal(
      assessDecision({ ...base, value, confirmedPace: 0 }).action,
      "Wait",
    );
  }
});
test("eligible zones produce distinct actions without promising purchase multiples", () => {
  for (const [level, entry, holding] of [
    [2, "Buy small", "Add small"],
    [3, "Buy gradually", "Add gradually"],
    [4, "Buy in stages", "Add in stages"],
  ]) {
    assert.equal(
      assessDecision({ ...base, confirmedPace: level }).action,
      "Buy",
    );
    for (const [action, label] of [
      ["Buy", entry],
      ["Add", holding],
    ]) {
      const p = pacePresentation(action, level);
      assert.equal(p.actionLabel, label);
      assert.doesNotMatch(p.detail, /×|times your|fourfold/);
      assert.match(p.detail, /budget|limit/);
    }
  }
  assert.doesNotMatch(pacePresentation("Hold", 1).detail, /P0/);
});
test("a completed P2 and forming P4 keep their independent identities through decisions", () => {
  const r = structuredClone(demoData.research.MSFT);
  r.evidence = undefined;
  r.history = r.history.map((row) => {
    const close =
      row.time >= "2026-10-01" ? 60 : row.time >= "2026-09-01" ? 85 : 100;
    return { ...row, open: close, high: close, low: close, close };
  });
  assert.deepEqual(
    [...new Set(r.history.map((r) => r.close))].sort((a, b) => a - b),
    [60, 85, 100],
  );
  const d = aurynDecision(r, { now: Date.parse(r.retrievedAt) });
  assert.equal(d.brief.accumulation.multiplier, 2);
  assert.equal(d.brief.accumulation.forming.multiplier, 4);
  // Evidence rule, 10 Nov 2026: the fixture is a deep fall, so the call waits; the
  // completed and forming zones keep their separate identities below.
  assert.equal(d.actionLabel, "Wait · recovery");
  assert.match(d.entryReason, /P3\+ at month-end/);
  assert.match(d.entryReason, /200D/);
  assert.ok(!d.entryReason.includes(" more"));
});
test("P4 cannot bypass any business risk or essential data check", () => {
  for (const level of [0, 1, 2, 3, 4]) {
    for (const risk of ["distress", "deterioration", "insolvency"])
      assert.equal(
        assessDecision({ ...base, confirmedPace: level, [risk]: true }).action,
        "Avoid",
      );
    assert.equal(
      assessDecision({ ...base, confirmedPace: level, financialsUsable: false })
        .action,
      "Review",
    );
  }
});
test("deep recovery requires all checks and a confirmed deep zone", () => {
  for (const confirmedPace of [3, 4]) {
    const x = {
      ...base,
      confirmedPace,
      value: "fair",
      record: { business: "pass", deepFall: true, uptrend: true },
    };
    assert.equal(assessDecision(x).action, "Buy");
    assert.equal(assessDecision({ ...x, ownsPosition: true }).action, "Add");
    for (const change of [
      { extended: true },
      { value: "expensive" },
      { value: "unassessed" },
      { confirmedPace: 2 },
      { record: { ...x.record, uptrend: false } },
      { record: { ...x.record, business: "fail" } },
    ])
      assert.equal(assessDecision({ ...x, ...change }).action, "Wait");
    assert.equal(assessDecision({ ...x, distress: true }).action, "Avoid");
  }
  assert.equal(pacePresentation("Buy", 1).actionLabel, "Buy · trend");
});

test("invalid Pace readings cannot activate an entry and P1 trend requires observed value", () => {
  for (const ownsPosition of [true, false]) {
    for (const confirmedPace of [-1, 1.5, 5, NaN, Infinity, "4"])
      assert.equal(
        assessDecision({ ...base, ownsPosition, confirmedPace }).action,
        "Review",
      );
    const trend = {
      ...base,
      ownsPosition,
      confirmedPace: 1,
      record: { business: "pass", uptrend: true, deepFall: false },
    };
    assert.equal(
      assessDecision({ ...trend, value: "unassessed" }).action,
      ownsPosition ? "Hold" : "Watch",
    );
    assert.equal(
      assessDecision({ ...trend, value: "fair" }).action,
      ownsPosition ? "Add" : "Buy",
    );
  }
});
