import test from "node:test";
import assert from "node:assert/strict";
import { demoData } from "./fixtures/demo.ts";
import { referenceAtlas } from "../lib/reference-atlas.ts";

function example(scale, loss = false) {
  const r = structuredClone(demoData.research.MSFT);
  for (const b of r.history.slice(-30))
    for (const key of ["open", "high", "low", "close"]) b[key] *= scale;
  r.quote.price *= scale;
  if (loss)
    for (const f of r.facts)
      if (["operatingIncome", "operatingCashFlow"].includes(f.metric))
        f.value = -Math.abs(f.value);
  r.evidence = { updatedAt: r.retrievedAt, consensus: { target: 550 } };
  return r;
}
test("The same P4 price zone explains distinct risk checks even with a high analyst target", () => {
  const falling = referenceAtlas(example(0.48));
  const losses = referenceAtlas(example(0.48, true));
  assert.equal(falling.pace, 4);
  assert.equal(losses.pace, 4);
  assert.equal(falling.actionLabels.holding, "Hold");
  assert.equal(losses.actionLabels.holding, "Reduce");
  assert.match(falling.context.why, /30%/);
  assert.match(losses.context.title, /Operating loss/);
  assert.ok(losses.targetComparison.change > 0);
  const old = example(0.48, true);
  old.evidence.updatedAt = "2020-01-01";
  assert.equal(referenceAtlas(old).targetComparison, null);
});
test("An eligible entry keeps the positive assessment", () => {
  const initial = referenceAtlas(example(0.78));
  assert.equal(initial.actionLabels.entry, "Wait before buying");
  assert.equal(initial.actionLabels.holding, "Hold");
  const stronger = example(0.78);
  for (const f of stronger.facts)
    if (f.metric === "operatingCashFlow") f.value *= 2;
  const a = referenceAtlas(stronger);
  assert.match(a.actionLabels.entry, /Buy/);
  assert.match(a.context.title, /checks pass/);
});
