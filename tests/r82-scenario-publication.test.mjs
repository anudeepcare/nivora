import test from "node:test";
import assert from "node:assert/strict";
import { demoData } from "./fixtures/demo.ts";
import {
  equityScenarioDisplay,
  analystBand,
} from "../lib/equity-scenario-display.ts";
import { publishedAtlas, outsideAtlasRange } from "../lib/atlas-publication.ts";
import { withTargetBand, needsTargetBand } from "../lib/analyst-target-band.ts";
import { extremeProjection } from "../lib/scenario-projection.ts";
import { aurynDecision } from "../lib/auryn-decision.ts";

// The two sets of numbers are screen transcriptions for arithmetic and
// presentation tests only. The timestamp and provider envelopes are simulated.
const examples = [
  ["MU", 771.03, [2607.14, 3363.38, 4227.84], [361, 1287.37, 3000], 46, 67.0],
  ["CRDO", 96.99, [246.95, 390.03, 687.94], [105, 197.01, 310], 21, 103.1],
  ["MP", 40.08, [3.8, 5, 25.01], [40, 62.94, 100], 16, 57.0],
  ["GOOGL", 289.42, [239.85, 326.72, 454.52], [300, 391.76, 500], 56, 35.4],
  ["KTOS", 33.9, [30.71, 52.44, 77.33], [45, 70.88, 120], 25, 109.1],
  ["CBRS", 130.3, null, [105, 197.29, 280], 14, 51.4],
];
function replay([symbol, price, cases, targets, count]) {
  const r = structuredClone(demoData.research.MSFT);
  r.company.symbol = symbol;
  r.company.exchange = symbol === "MP" ? "NYSE" : "NASDAQ";
  r.priceObservedAt = r.retrievedAt = "2026-12-24T17:15:00Z";
  r.quote = {
    ...r.quote,
    price: price * 1.03,
    stale: false,
    asOf: r.retrievedAt,
  };
  r.history = [
    {
      time: "2026-12-23",
      open: price,
      close: price,
      low: price,
      high: price,
      volume: 100,
    },
  ];
  r.facts = [];
  r.evidence = {
    updatedAt: "2026-12-23",
    profile: {},
    estimates: [],
    multiples: {},
  };
  const [targetLow, targetMean, targetHigh] = targets;
  assert.ok(needsTargetBand(r));
  const research = withTargetBand(r, {
    dataset: "consensus",
    symbol,
    status: "available",
    isPreview: false,
    retrievedAt: r.retrievedAt,
    data: {
      ticker: symbol,
      numberOfAnalysts: count,
      targetLow,
      targetMean,
      targetHigh,
      updatedAt: "2026-12-24T09:00:00Z",
    },
  });
  const model = {
    cases,
    price,
    priceDate: "2026-12-23",
    priceBasis: "settled-close",
    reasons: [],
    methods: [],
    upside: cases ? (cases[1] / price - 1) * 100 : null,
  };
  return { research, model };
}
for (const item of examples) {
  const [symbol, price, cases, targets, count, pct] = item;
  test(
    symbol +
      " screen values preserve the settled comparison and keep the two outputs separate",
    () => {
      const { research, model } = replay(item);
      const target = analystBand(research);
      assert.deepEqual(target.values, targets);
      assert.equal(target.reference, price);
      assert.equal(target.referenceBasis, "settled-close");
      assert.equal(target.analystCount, count);
      assert.equal(
        Number(((target.values[1] / price - 1) * 100).toFixed(1)),
        pct,
      );
      const display = equityScenarioDisplay(research, model);
      if (["GOOGL", "KTOS"].includes(symbol)) {
        assert.equal(display.basis, "atlas");
        assert.deepEqual(display.values, cases);
        assert.equal(publishedAtlas(model), model);
      } else {
        assert.equal(display.basis, "analyst-band");
        assert.deepEqual(display.values, targets);
        assert.equal(publishedAtlas(model).cases, null);
        assert.equal(publishedAtlas(model).upside, null);
        if (cases) assert.match(display.review, /0.25×/);
      }
      assert.deepEqual(model.cases, cases);
    },
  );
}
test("CBRS screenshot earnings sensitivity is ineligible for automatic display", () => {
  const cases = [398.42, 897.64, 1626.24].map((target) => ({ target }));
  assert.ok(extremeProjection({ basis: "earnings", cases }, 130.3));
});
test("extreme model without reliable targets never becomes a synthetic range", () => {
  const { research, model } = replay(examples[2]);
  for (const data of [
    { targetAsOf: "2024-09-01" },
    { targetAsOf: "2027-01-02" },
    { high: null },
    { low: 200 },
    { target: 0 },
  ]) {
    const r = structuredClone(research);
    Object.assign(r.evidence.consensus, data);
    const s = equityScenarioDisplay(r, model);
    assert.equal(s.values, null);
    assert.equal(s.basis, "unavailable");
    assert.ok(s.review);
  }
});
test("publication bounds are inclusive and high upside alone is not a calculation error", () => {
  for (const base of [25, 200, 250])
    assert.equal(outsideAtlasRange(base, 100), false);
  for (const base of [24.99, 250.01]) assert.ok(outsideAtlasRange(base, 100));
});
test("analyst targets cannot trigger a Buy or change intrinsic value", () => {
  const r = structuredClone(demoData.research.MSFT);
  const run = () => aurynDecision(r, { now: Date.parse(r.retrievedAt) });
  const before = run();
  r.evidence = {
    ...r.evidence,
    consensus: {
      low: 1,
      target: 50000,
      high: 60000,
      targetAsOf: r.retrievedAt,
    },
  };
  const after = run();
  assert.deepEqual(after.actions, before.actions);
  assert.deepEqual(after.atlas.cases, before.atlas.cases);
});

test("a deep decline can be undervalued while waiting for trend recovery", () => {
  const r = structuredClone(demoData.research.MSFT);
  const n = r.history.length;
  for (const [i, h] of r.history.entries()) {
    const k = i < n - 240 ? 1 : 1 - ((i - (n - 240)) / 240) * 0.65;
    for (const p of ["open", "high", "low", "close"]) h[p] *= k;
  }
  r.quote.price = r.history.at(-1).close;
  const d = aurynDecision(r, { now: Date.parse(r.retrievedAt) });
  assert.equal(d.atlas.status, "Undervalued");
  assert.equal(d.actions.entry, "Wait");
  assert.equal(d.pace.eligibleLevel, 4);
  const average200 =
    r.history.slice(-200).reduce((sum, bar) => sum + bar.close, 0) / 200;
  assert.ok(
    d.entryReason.includes(`Close above $${average200.toFixed(2)} (200D)`),
    d.entryReason,
  );
});
