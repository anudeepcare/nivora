import test from "node:test";
import assert from "node:assert/strict";
import { demoData } from "./fixtures/demo.ts";
import { normalizeEodBars } from "../lib/eodhd-normalize.ts";
import { indicators } from "../lib/analysis.ts";
import { priceRiskScenarios } from "../lib/price-risk-scenarios.ts";
import { scenarioLenses } from "../lib/scenario-lenses.ts";
import { selectPriceReference } from "../lib/price-reference.ts";
import {
  validateInput,
  compareFeed,
  chartInput,
} from "../scripts/data-release.mjs";
import fs from "node:fs";

const r = demoData.research.MSFT;
const model = { label: "Fixture", bear: 80, base: 100, bull: 120 };
const now = Date.parse(r.priceObservedAt ?? r.retrievedAt);
const daily = {
  date: "2026-10-16",
  open: 10,
  low: 8,
  high: 13,
  close: 10,
  volume: 123,
};

test("a stale or pre-close quote cannot displace a more recent settled close", () => {
  for (const quote of [
    { ...r.quote, price: 1e6, stale: true },
    { ...r.quote, price: 1e6, stale: false, asOf: "2026-10-16T15:30:00Z" },
  ]) {
    const research = { ...r, quote };
    const ref = selectPriceReference(research, now);
    assert.equal(ref?.basis, "settled-close");
    for (const horizon of [63, 252]) {
      const result = priceRiskScenarios(research, { horizon });
      assert.equal(result.available, true);
      assert.equal(result.referenceBasis, ref.basis);
      assert.equal(result.reference, ref.price);
      assert.equal(result.referenceDate, ref.asOf);
    }
  }
});
test("no eligible quote or close means no reference even with a supplied model", () => {
  const research = { ...r, history: [], quote: { ...r.quote, stale: true } };
  assert.equal(scenarioLenses(research, { model }).available, false);
  const expired = {
    ...r,
    priceObservedAt: new Date(now + 6 * 86400000).toISOString(),
  };
  assert.equal(priceRiskScenarios(expired).available, false);
  assert.equal(
    scenarioLenses(r, { model, now: now + 6 * 86400000 }).available,
    false,
  );
  const quote = {
    ...r.quote,
    price: 150,
    stale: false,
    asOf: new Date(now).toISOString(),
  };
  assert.equal(
    scenarioLenses({ ...research, quote }, { model }).reference.price,
    150,
  );
});
test("the scenario date override applies to the return sample as well as the anchor", () => {
  const before = now - 14 * 86400000;
  const view = scenarioLenses(r, { now: before });
  assert.equal(view.available, true);
  const historical = view.lenses.filter((x) => x.kind === "history");
  assert.ok(historical.length > 0);
  assert.ok(historical.every((x) => Date.parse(x.asOf) <= before));
});
test("duplicate daily prices cannot silently depend on provider order", () => {
  const conflict = { ...daily, close: 11 };
  for (const raw of [
    [daily, conflict, daily],
    [conflict, daily, conflict],
  ]) {
    assert.deepEqual(normalizeEodBars(raw, false, [], r.retrievedAt), []);
  }
  assert.equal(
    normalizeEodBars([daily, daily], false, [], r.retrievedAt).length,
    1,
  );
  assert.deepEqual(
    normalizeEodBars(
      [null, { ...daily, date: "2026-02-30" }],
      false,
      [],
      r.retrievedAt,
    ),
    [],
  );
});
test("unknown or conflicting daily volume cannot produce a relative-volume signal", () => {
  const raw = [daily, { ...daily, volume: 456 }];
  const b = normalizeEodBars(raw, false, [], r.retrievedAt);
  assert.equal(b.length, 1);
  assert.equal(b[0].volume, 0);
  assert.deepEqual(
    b,
    normalizeEodBars(raw.reverse(), false, [], r.retrievedAt),
  );
  const history = r.history
    .filter((x) => x.time < r.retrievedAt.slice(0, 10))
    .slice(-21)
    .map((x) => ({ ...x, volume: 100 }));
  assert.equal(indicators(history, r.retrievedAt).volumeRatio, 1);
  for (const i of [0, 20]) {
    const rows = history.map((x, j) => (i === j ? { ...x, volume: 0 } : x));
    assert.equal(indicators(rows, r.retrievedAt).volumeRatio, null);
  }
});

const fixture = JSON.parse(
  fs.readFileSync("tests/fixtures/pace-v6-bars.json", "utf8"),
)[0];
const record = {
  symbol: fixture.symbol,
  history: fixture.bars,
  exchange: "NASDAQ",
  currency: "USD",
  source: "fixture",
};
const session = record.history[0].time;
test("release validation rejects duplicate, invalid, stale and future sessions before calculations", () => {
  const check = (history) =>
    validateInput({ ...record, history }, fixture.symbol, session);
  const [last, ...rest] = record.history;
  assert.equal(check(record.history).at(-1).time, session);
  assert.throws(() => check([last, ...rest, last]), /Duplicate/);
  assert.throws(
    () => check([{ ...last, low: last.high + 1 }, ...rest]),
    /Invalid prices/,
  );
  assert.throws(() => check(rest), /Missing requested close/);
  assert.throws(
    () => check([{ ...last, time: "2030-02-04" }, ...rest]),
    /future/,
  );
  assert.throws(
    () => check([{ ...last, volume: 0 }, ...rest]),
    /Volume absent/,
  );
  assert.throws(
    () => validateInput(record, "WRONG", session),
    /Symbol mismatch/,
  );
});
test("release comparisons distinguish rounding, price drift and stale provider data", () => {
  const metrics = { close: 15.3, volume: 1500 };
  const sample = {
    close: { value: 15.301, date: session },
    volume: { value: 1500, date: session },
  };
  assert.deepEqual(compareFeed(sample, session, metrics), []);
  assert.deepEqual(
    compareFeed(sample, session, { close: 15.25, volume: 1501 }),
    ["close", "volume"],
  );
  assert.throws(
    () => compareFeed(sample, "2025-10-02", metrics),
    /out-of-date/,
  );
  assert.throws(() => compareFeed({}, session, metrics), /Missing/);
});

test("conflicting split ratios cannot silently rescale an entire series", () => {
  const before = { ...daily, date: "2026-10-14" };
  const a = { date: "2026-10-15", split: "2/1" },
    b = { ...a, split: "4/1" };
  const adjusted = (splits) =>
    normalizeEodBars([before, daily], false, splits, r.retrievedAt);
  assert.equal(adjusted([a, a])[0].close, 5);
  assert.deepEqual(adjusted([a, b]), []);
  assert.deepEqual(adjusted([null]), []);
  assert.deepEqual(adjusted([{ ...a, split: "2/0" }]), []);
  assert.deepEqual(
    adjusted([{ date: "2027-01-04", split: "3/1" }]),
    adjusted([]),
  );
});

test("chart export requires the intended stock, session, period and primary source", () => {
  const ref = { ...record, day: session, checks: {} };
  const chart = { source: "EODHD", range: "5Y", candles: record.history };
  const check = (changes = {}, symbol = record.symbol) =>
    chartInput(
      { symbol, chart: { ...chart, ...changes } },
      ref,
      record.symbol,
      session,
    );
  assert.deepEqual(check().history, record.history);
  assert.throws(
    () => check({ source: "EODHD · cached observations" }),
    /primary/,
  );
  assert.throws(() => check({ source: "Twelve Data" }), /primary/);
  assert.throws(() => check({ range: "1M" }), /five-year/);
  assert.throws(() => check({}, "DIFFERENT"), /symbol/);
  assert.throws(
    () =>
      chartInput(
        { symbol: record.symbol, chart },
        ref,
        record.symbol,
        "2020-01-01",
      ),
    /session/,
  );
});
