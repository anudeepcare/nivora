import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { stockFactRows } from "../tests/helpers/header-facts.mjs";
import { classifyPaceV7 } from "../lib/pace-classifier-v7.ts";
import {
  researchAccumulation,
  ACCUMULATION_VERSION,
} from "../lib/accumulation-policy-v7.ts";
import { weekEndSession } from "../lib/accumulation-weekly.ts";
import { pacePriceZones } from "../lib/pace-price-zones.ts";
import { paceLadder } from "../lib/pace-ladder.ts";
import { indicators } from "../lib/analysis.ts";
import { professionalStudies } from "../lib/professional-studies.ts";
import { advancedStudies } from "../lib/advanced-research.ts";
import { technicalContext } from "../lib/technical-context.ts";
import { priceRiskScenarios } from "../lib/price-risk-scenarios.ts";
import { scenarioLenses } from "../lib/scenario-lenses.ts";
import { paceModelV7 } from "../lib/pace-model-v7.ts";
const dayMs = 86400000;
const read = (path) => JSON.parse(fs.readFileSync(path, "utf8"));
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const validDate = (x) =>
  typeof x === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  Number.isFinite(Date.parse(x)) &&
  iso(Date.parse(x)) === x;
const sum = (values) => values.reduce((a, b) => a + b, 0);
function same(actual, expected, key) {
  if (expected === null) assert.equal(actual, null, key);
  else
    assert(
      Number.isFinite(actual) && Math.abs(actual - expected) < 1e-7,
      key + " disagrees with recomputation",
    );
}
function frozen() {
  const dir = "verification/analyst-and-pace-20261112/";
  const raw = fs.readFileSync(dir + "features.json");
  const data = JSON.parse(raw),
    study = read(dir + "candidate-study.json");
  const hash = createHash("sha256").update(raw).digest("hex");
  assert.equal(hash, study.inputSha256, "Pace fixture fingerprint changed");
  const expected = new Map(study.rows.map((r) => [r.symbol, r]));
  assert.equal(expected.size, study.rows.length);
  assert.equal(new Set(data.map((r) => r.symbol)).size, data.length);
  const out = {
    inputSha256: hash,
    total: data.length,
    excluded: [],
    reproduced: 0,
    development: { n: 0, differences: [] },
    heldOutFromFit: { n: 0, differences: [] },
  };
  const labels = [
    "1X DCA",
    "2X DCA",
    "3X DCA",
    "4X DCA",
    "LIGHT TRIM",
    "STRONG TRIM",
  ];
  for (const row of data) {
    const e = expected.get(row.symbol);
    if (!row.features) {
      assert.equal(e, undefined);
      out.excluded.push(row.symbol);
      continue;
    }
    assert(
      e && ["development", "heldOutFromFit"].includes(e.split),
      row.symbol,
    );
    assert(
      row.features.length === 42 && row.features.every(Number.isFinite),
      row.symbol,
    );
    assert(row.priceAligned && row.providerDate === row.closeDate, row.symbol);
    assert(
      labels.includes(row.expected) && labels[e.reference - 1] === row.expected,
      row.symbol,
    );
    const result = classifyPaceV7(row.features);
    assert.equal(
      result,
      e.candidate,
      "Frozen Pace prediction changed for " + row.symbol,
    );
    out.reproduced++;
    out[e.split].n++;
    if (result !== e.reference) out[e.split].differences.push(row.symbol);
  }
  assert.equal(out.reproduced, expected.size);
  assert.deepEqual(
    [data.length, out.reproduced, out.heldOutFromFit.n],
    [997, 995, 223],
  );
  return out;
}

export function validateInput(record, symbol, day) {
  assert(validDate(day), "Expected a completed session YYYY-MM-DD");
  assert.equal(record.symbol, symbol, "Symbol mismatch");
  assert.equal(record.currency, "USD", "This run requires USD equities");
  assert(
    typeof record.source === "string" &&
      record.source.trim() &&
      typeof record.exchange === "string" &&
      record.exchange.trim(),
    "Missing data source or exchange",
  );
  assert(
    Array.isArray(record.history) && record.history.length >= 252,
    "Need at least 252 sessions",
  );
  const seen = new Set();
  for (const b of record.history) {
    assert(
      b &&
        validDate(b.time) &&
        b.time <= day &&
        ![0, 6].includes(new Date(b.time).getUTCDay()),
      "Invalid or future session",
    );
    assert(!seen.has(b.time), "Duplicate session " + b.time);
    seen.add(b.time);
    assert(
      [b.low, b.open, b.close, b.high].every(
        (v) => Number.isFinite(v) && v > 0,
      ) &&
        b.low <= Math.min(b.open, b.close) &&
        b.high >= Math.max(b.open, b.close),
      "Invalid prices " + b.time,
    );
    assert(
      Number.isFinite(b.volume) && b.volume >= 0,
      "Invalid volume " + b.time,
    );
  }
  assert(seen.has(day), "Missing requested close " + day);
  const bars = [...record.history].sort((a, b) => a.time.localeCompare(b.time));
  assert(
    bars.slice(-21).every((b) => b.volume > 0),
    "Volume absent from current comparison",
  );
  return bars;
}

function weekly(bars, period) {
  const weeks = bars
    .filter((b) => b.time === weekEndSession(b.time))
    .slice(-period);
  if (weeks.length < period) return null;
  const friday = (b) =>
    Date.parse(b.time) + (5 - new Date(b.time).getUTCDay()) * dayMs;
  if (weeks.some((b, i) => i && friday(b) - friday(weeks[i - 1]) !== 7 * dayMs))
    return null;
  return (
    (sum(weeks.map((b, i) => b.close * (i + 1))) * 2) / period / (period + 1)
  );
}

export function compareFeed(checks, day, metrics) {
  const diff = [];
  for (const [key, value] of Object.entries(metrics)) {
    const other = checks?.[key];
    assert(
      other?.date === day && Number.isFinite(other?.value),
      "Missing or out-of-date " + key,
    );
    const tolerance =
      key === "volume" ? 0 : ["close", "prior"].includes(key) ? 0.005 : 0.01;
    if (Math.abs(value - other.value) > tolerance + 1e-9) diff.push(key);
  }
  return diff;
}
async function checkStock(record, symbol, day, compare) {
  const bars = validateInput(record, symbol, day);
  const asOf = iso(Date.parse(day) + dayMs) + "T12:00:00Z",
    last = bars.at(-1);
  // Deliberately omit a live quote. All screens must then agree on the settled price.
  const r = {
    company: {
      symbol,
      assetType: "stock",
      exchange: record.exchange,
      currency: "USD",
      name: symbol,
    },
    history: bars,
    facts: [],
    filings: [],
    issues: [],
    quote: {
      price: null,
      asOf: null,
      stale: true,
      source: "unavailable",
      currency: "USD",
      session: "closed",
    },
    retrievedAt: asOf,
    priceObservedAt: asOf,
  };
  const i = indicators(bars, asOf),
    a = advancedStudies(bars, asOf),
    t = technicalContext(bars, asOf),
    s = professionalStudies(bars, asOf, 252);
  const header = stockFactRows(r),
    range = header.find((x) => x.range);
  const boundary = iso(Date.parse(day) - 364 * dayMs);
  const trailing = bars.filter((b) => b.time >= boundary);
  const covered =
    bars[0].time <= boundary &&
    trailing.length >= 240 &&
    trailing.every(
      (b, i) =>
        !i ||
        Date.parse(b.time) - Date.parse(trailing[i - 1].time) <= 7 * dayMs,
    );
  const closes = (covered ? trailing : bars).map((b) => b.close);
  assert.equal(
    range?.label,
    covered ? "52-week closing range" : "Available closing range",
  );
  assert.deepEqual(range.range, {
    last: last.close,
    end: day,
    low: Math.min(...closes),
    high: Math.max(...closes),
  });
  const relative =
    last.volume / (sum(bars.slice(-21, -1).map((b) => b.volume)) / 20);
  same(i.volumeRatio, relative, "Volume");
  same(a.relativeVolume, relative, "Advanced volume");
  assert.equal(
    header.find((x) => x.label.startsWith("Relative volume"))?.value,
    relative.toFixed(2) + "×",
  );
  for (const n of [50, 200]) {
    const ma = sum(bars.slice(-n).map((b) => b.close)) / n;
    same(i["ma" + n], ma, "SMA " + n);
    same(s["ma" + n], ma, "Professional SMA " + n);
    same(t["wma" + n + "Week"], weekly(bars, n), "Weekly WMA " + n);
  }
  const window = bars.slice(-63);
  const extremes = [
    window.reduce((l, b) => (l.low <= b.low ? l : b)),
    window.reduce((h, b) => (h.high >= b.high ? h : b)),
  ];
  const [lo, hi] = extremes;
  if (lo.time === hi.time) assert.equal(a.fib, null);
  else {
    assert.deepEqual(
      a.fib?.levels.map((x) => x.ratio),
      [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1],
    );
    const [start, end] =
      lo.time < hi.time ? [hi.high, lo.low] : [lo.low, hi.high];
    for (const x of a.fib.levels)
      same(x.price, start * (1 - x.ratio) + end * x.ratio, "Retracement");
  }
  const sl = scenarioLenses(r);
  same(sl.reference?.price, last.close, "Scenario price");
  for (const [id, horizon] of [
    ["history-3m", 63],
    ["history-12m", 252],
  ]) {
    const lens = sl.lenses.find((x) => x.id === id),
      risk = priceRiskScenarios(r, { horizon });
    const available = horizon === 63 || bars.length >= 756;
    assert.equal(risk.available, available, id);
    assert.equal(!!lens, available, id);
    if (!available) continue;
    assert.equal(risk.through, day);
    same(risk.reference, last.close, "Historical price");
    assert(
      lens.bear > 0 &&
        lens.bear <= lens.base &&
        lens.base <= lens.bull &&
        Number.isFinite(lens.bull),
      id,
    );
  }
  const p = researchAccumulation(bars, asOf),
    signal = p.forming ?? p.confirmed;
  assert.equal(signal?.date, day, "Pace date");
  same(signal.close, last.close, "Pace reference");
  if (
    day >= paceModelV7.trainedThrough &&
    asOf.slice(0, 10) >= paceModelV7.availableFrom
  )
    assert.equal(signal.policyVersion, ACCUMULATION_VERSION);
  const zones = await pacePriceZones(
    bars,
    asOf,
    p.forming ? "forming" : "confirmed",
  );
  const active = paceLadder(zones).filter((x) => x.current);
  assert.equal(active.length, 1, "Current Pace band count");
  assert.equal(active[0].level, signal.multiplier, "Pace band");
  const metrics = {
    close: last.close,
    prior: bars.at(-2).close,
    volume: last.volume,
    sma50: i.ma50,
    sma200: i.ma200,
    rsi14: i.rsi,
  };
  assert(
    Object.values(metrics).every(Number.isFinite),
    "Unavailable comparison",
  );
  const differences = compare ? compareFeed(record.checks, day, metrics) : [];
  const unavailable = [];
  if (t.wma200Week === null) unavailable.push("200-week WMA");
  if (t.wma50Week === null) unavailable.push("50-week WMA");
  if (bars.length < 756) unavailable.push("12-month history lens");
  if (!a.fib) unavailable.push("Retracements");
  if (!covered) unavailable.push("52-week coverage");
  return {
    symbol,
    day,
    source: record.source,
    bars: bars.length,
    zeroVolume: bars.filter((b) => b.volume === 0).length,
    policy: signal.policyVersion,
    unavailable,
    differences,
    metrics,
    relative,
    low: range.range.low,
    high: range.range.high,
    wma50: t.wma50Week,
    wma200: t.wma200Week,
  };
}

// The authenticated 5Y chart response has no symbol field. Require a separate
// explicit symbol on the export and cross-check all six values independently.
export function chartInput(exported, reference, symbol, day) {
  const chart = exported?.chart;
  assert.equal(exported?.symbol, symbol, "Chart symbol mismatch");
  assert.equal(reference?.symbol, symbol, "Reference symbol mismatch");
  assert.equal(
    chart?.source,
    "EODHD",
    "Expected primary EODHD chart without fallback or stale cache label",
  );
  assert.equal(chart?.range, "5Y", "Expected five-year chart");
  assert.equal(reference?.day, day, "Reference session mismatch");
  assert(
    chart.candles?.some((b) => b?.time === day),
    "Missing requested chart session",
  );
  assert(
    chart.candles.every((b) => validDate(b?.time)),
    "Invalid chart date",
  );
  return {
    symbol,
    history: chart.candles.filter((b) => b.time <= day),
    source: chart.source,
    exchange: reference.exchange,
    currency: reference.currency,
    checks: reference.checks,
  };
}

async function run(args) {
  const [folder, day, referenceFile] = args;
  const reference = referenceFile ? read(referenceFile) : null;
  assert(
    args.length === 0 || ([2, 3].includes(args.length) && validDate(day)),
    "Usage: npm run audit:data -- <snapshot-directory> YYYY-MM-DD [reference-file]",
  );
  const results = {
    mode: referenceFile ? "chart-export" : folder ? "snapshot" : "offline",
    frozen: frozen(),
    rows: [],
    errors: [],
  };
  const fixtures = folder ? null : read("tests/fixtures/pace-v6-bars.json");
  const universe = folder
    ? read(folder + "/universe.json")
    : fixtures.map((x) => x.symbol);
  assert(
    Array.isArray(universe) &&
      universe.length > 0 &&
      universe.every(
        (x) => typeof x === "string" && /^[A-Z][A-Z0-9.-]{0,14}$/.test(x),
      ) &&
      new Set(universe).size === universe.length,
    "Invalid or duplicate symbols",
  );
  if (referenceFile) {
    assert(
      reference &&
        reference.source &&
        reference.day === day &&
        Array.isArray(reference.rows),
      "Missing dated comparison set",
    );
    assert.deepEqual(
      reference.rows.map((r) => r.symbol).sort(),
      [...universe].sort(),
      "Chart and reference universes differ",
    );
    results.referenceSource = reference.source;
  }
  for (const symbol of universe) {
    try {
      const record = folder
        ? read(folder + "/raw/" + symbol + ".json")
        : {
            symbol,
            exchange: "NASDAQ",
            currency: "USD",
            source: "Historical fixture",
            history: fixtures.find((x) => x.symbol === symbol).bars,
          };
      results.rows.push(
        await checkStock(
          referenceFile
            ? chartInput(
                record,
                reference.rows.find((row) => row.symbol === symbol),
                symbol,
                day,
              )
            : record,
          symbol,
          day ?? "2026-11-06",
          !!folder,
        ),
      );
    } catch (e) {
      results.errors.push({ symbol, error: e.message });
    }
  }
  results.status = results.errors.length
    ? "failed"
    : results.rows.some((r) => r.differences.length || r.zeroVolume)
      ? "review"
      : "passed";
  console.log(JSON.stringify(results, null, 2));
  if (results.status === "failed") process.exitCode = 1;
  else if (results.status === "review") process.exitCode = 2;
}
if (import.meta.main) await run(process.argv.slice(2));
