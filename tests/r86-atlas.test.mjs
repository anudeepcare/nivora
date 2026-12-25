import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cycleAdjustedMultiples,
  historicalProviderEarningsMultiples,
} from "../lib/atlas-value-v2.ts";
import {
  adaptiveSettledBars,
  trendAccumulationReading,
  prepareTrendReading,
} from "../lib/accumulation-policy-v3.ts";
const stock = () => ({
  company: { symbol: "SAMPLE" },
  quote: { currency: "USD" },
  evidence: {
    source: "EODHD",
    earnings: ["2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31"].map(
      (period, i) => ({
        period,
        date: ["2025-09-24", "2025-12-17", "2026-03-05", "2026-05-28"][i],
        currency: "USD",
        actual: 1,
      }),
    ),
  },
  facts: [
    {
      id: "eodhd:SAMPLE:Income_Statement:quarterly:2026-05-31:revenue",
      scope: "quarterly",
      end: "2026-05-31",
      filed: "2026-06-03",
      currency: "USD",
    },
  ],
});
const bars = [
  { time: "2026-05-29", close: 90 },
  { time: "2026-06-03", close: 180 },
  { time: "2026-06-04", close: 480 },
];
const collect = (r, day = "2026-06-05") =>
  historicalProviderEarningsMultiples(r, day, bars);
test("earnings retain extreme P/E rows and use the later, confirmed filing for a standardized quarter end", () => {
  const r = stock();
  assert.deepEqual(collect(r), [
    {
      period: "2026-05-31",
      filed: "2026-06-03",
      priceDate: "2026-06-04",
      multiple: 120,
      eps: 4,
    },
  ]);
  assert.equal(r.evidence.earnings.at(-1).date, "2026-05-28");
  assert.deepEqual(collect(r, "2026-06-03"), []);
});
test("period bridge refuses late, cross-issuer, pre-period, unmatched, malformed and conflicting data", () => {
  for (const override of [
    { id: "eodhd:OTHER:Income_Statement:quarterly:2026-05-31:revenue" },
    { filed: "2026-06-06" },
    { filed: "bad" },
    { filed: "2026-05-30" },
    { currency: "CAD" },
    { scope: "annual" },
    { end: "2025-05-31" },
  ]) {
    const r = stock();
    Object.assign(r.facts[0], override);
    assert.deepEqual(collect(r), []);
  }
  const r = stock();
  r.evidence.earnings.at(-1).date = "2026-05-10";
  assert.deepEqual(collect(r), []);
  const x = stock();
  x.evidence.earnings.push({ ...x.evidence.earnings.at(-1), actual: 2 });
  assert.deepEqual(collect(x), []);
});
test("a single denominator spike has bounded influence, true regime changes remain, and stable multiples reproduce", () => {
  const fit = (a) =>
    cycleAdjustedMultiples(
      a.map((multiple) => ({ eps: 2, multiple })),
      2,
    );
  assert.ok(Math.abs(fit([20, 20, 20, 20]).pe[1] - 20) < 1e-10);
  const spike = fit([20, 20, 20, 20, 20, 20, 20, 900]);
  assert.ok(
    spike.pe[1] < 23 &&
      spike.pe[1] > 20 &&
      spike.latestOutlier &&
      spike.clipped === 1,
  );
  assert.ok(fit([20, 20, 20, 20, 40, 40, 40, 40]).pe[1] > 35);
});
test("calendar reuse never hides a corrected OHLC, an invalid date or a weekend", () => {
  const b = { time: "2026-12-21", open: 10, high: 12, low: 9, close: 11 };
  const at = "2026-12-24T23:00:00Z";
  assert.equal(adaptiveSettledBars([b], at).length, 1);
  b.close = 13;
  assert.deepEqual(adaptiveSettledBars([b], at), []);
  b.close = 10;
  assert.deepEqual(
    adaptiveSettledBars(
      [
        { ...b, time: "2026-02-31" },
        { ...b, time: "2026-12-20" },
      ],
      at,
    ),
    [],
  );
  assert.equal(
    adaptiveSettledBars([{ ...b, time: "2026-12-20" }], at, "crypto").length,
    1,
  );
});
test("prepared trend sweeps match point evaluations at every probed price", () => {
  const past = Array.from({ length: 24 }, (_, i) => ({
    close: 50 + Math.sin(i) * 12 + i,
  }));
  const fit = prepareTrendReading(past);
  for (let i = 1; i < 101; i++) {
    const bar = { time: "2026-12-24", close: 10 + 2 * i };
    assert.deepEqual(fit(bar), trendAccumulationReading(past, bar));
  }
});

test("earnings persistence adapts to the forecast horizon and still rejects isolated extremes", () => {
  const sample = [18, 19, 20, 21, 22].map((multiple) => ({ eps: 2, multiple }));
  const at = (years) => cycleAdjustedMultiples(sample, 2, "earnings", years);
  assert.equal(at(NaN), null);
  assert.equal(at(0), null);
  assert.equal(at(0.25).persistence, 1);
  assert.ok(Math.abs(at(0.25).pe[1] - 22) < 1e-10);
  assert.ok(Math.abs(at(0.625).persistence - 0.875) < 1e-10);
  assert.ok(Math.abs(at(1).persistence - 0.75) < 1e-10);
  assert.equal(at(1).pe[1], at(2).pe[1]);
  assert.equal(cycleAdjustedMultiples(sample, 2, "sales", 0.25).persistence, 0);
  sample[4].multiple = 999;
  assert.ok(at(0.25).persistence < 0.1 && at(0.25).latestOutlier);
});
