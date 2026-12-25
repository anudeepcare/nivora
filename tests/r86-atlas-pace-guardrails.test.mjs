import test from "node:test";
import assert from "node:assert/strict";
import { assessDecision, aurynDecision } from "../lib/auryn-decision.ts";
import { atlasEvidence, datedAtlas } from "../lib/reference-atlas.ts";
import { demoData } from "./fixtures/demo.ts";

test("P1 trend cannot bypass the deep-drawdown recovery gate for either audience", () => {
  const pass = { business: "pass", uptrend: true, deepFall: true };
  const common = {
    business: "strong",
    financialsUsable: true,
    priceUsable: true,
    extended: false,
    distress: false,
    deterioration: false,
    insolvency: false,
    record: pass,
  };
  for (const ownsPosition of [false, true]) {
    for (const value of ["attractive", "fair"]) {
      const input = { ...common, ownsPosition, value };
      for (const confirmedPace of [1, 2])
        assert.deepEqual(assessDecision({ ...input, confirmedPace }), {
          action: ownsPosition ? "Hold" : "Wait",
          code: "steady",
        });
      for (const confirmedPace of [3, 4])
        assert.deepEqual(assessDecision({ ...input, confirmedPace }), {
          action: ownsPosition ? "Add" : "Buy",
          code: "trend",
        });
      assert.equal(
        assessDecision({
          ...input,
          confirmedPace: 1,
          record: { ...pass, deepFall: false },
        }).action,
        ownsPosition ? "Add" : "Buy",
      );
    }
  }
});

test("expired Pace drops cached entry, holder, eligibility and context, preserving dated model and closing evidence", () => {
  const r = structuredClone(demoData.research.MSFT);
  r.evidence = undefined;
  r.history = r.history.map((bar) => {
    const close = bar.time >= "2026-09-01" ? 80 : 100;
    return { ...bar, open: close, high: close, low: close, close };
  });
  r.quote = { ...r.quote, price: 80, previousClose: 80 };
  const snapshot = atlasEvidence(r),
    now = Date.parse(r.retrievedAt);
  const first = datedAtlas(snapshot, now);
  assert.equal(first.actionLabels.entry, "Buy small");
  assert.equal(first.eligiblePace, 2);
  const later = now + 6 * 86400000,
    expired = datedAtlas(first, later);
  assert.deepEqual(
    expired.actionLabels,
    aurynDecision(r, { now: later }).actionLabels,
  );
  assert.equal(expired.eligiblePace, null);
  assert.equal(expired.pace, null);
  assert.equal(expired.hasCompleted, true);
  assert.equal(expired.context, null);
  assert.equal(expired.reference, null);
  assert.match(expired.entryReason, /price/i);
  assert.equal(expired.model, first.model);
  assert.equal(first.actionLabels.entry, "Buy small");
});

test("a valuation-only entry expires when its live price does, even without historical Pace", () => {
  const r = structuredClone(demoData.research.MSFT);
  r.history = [];
  r.evidence = undefined;
  r.quote = {
    ...r.quote,
    price: 75,
    session: "Live",
    stale: false,
    asOf: r.retrievedAt,
  };
  const snapshot = atlasEvidence(r),
    now = Date.parse(r.retrievedAt);
  assert.match(datedAtlas(snapshot, now).actionLabels.entry, /^Buy/);
  const expired = datedAtlas(snapshot, now + 121000);
  assert.deepEqual(expired.actionLabels, {
    entry: "Review",
    holding: "Review",
  });
  assert.equal(expired.reference, null);
});
