// Node 24. Run on local Research maps and the trusted matching iOS bundle.
// This is a check of current indicator arithmetic. No future returns are used.
import fs from "node:fs";
import vm from "node:vm";
import { indicators } from "../../lib/analysis.ts";
import { priceStudies } from "../../lib/price-studies.ts";
import { expandedStudies } from "../../lib/technical-expanded.ts";
import { settledResearch } from "../../lib/price-reference.ts";
const [bundle, ...files] = process.argv.slice(2);
if (!bundle || !files.length)
  throw Error("Supply the iOS calculator and Research map files");
const loader = vm.runInNewContext(
  fs
    .readFileSync(bundle, "utf8")
    .replace('return load("main.ts").run;', "return load;") + ";calculateAuryn",
);
const native = [
  loader("lib/analysis.ts").indicators,
  loader("lib/price-studies.ts").priceStudies,
  loader("lib/technical-expanded.ts").expandedStudies,
];
const totals = {},
  seen = new Set();
let parityErrors = 0;
function compare(name, a, b) {
  const t = (totals[name] ??= {
    checked: 0,
    unavailable: 0,
    failures: 0,
    maxAbsoluteDelta: 0,
  });
  if (a == null && b == null) {
    t.unavailable++;
    return;
  }
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    t.failures++;
    return;
  }
  const error = Math.abs(a - b);
  t.maxAbsoluteDelta = Math.max(error, t.maxAbsoluteDelta);
  if (error > 1e-8 * Math.max(1, Math.abs(b))) t.failures++;
  t.checked++;
}
const mean = (a) => a.reduceRight((s, v) => s + v, 0) / a.length;
// Exponentially weighted absolute levels, seeded by the first simple average.
function smooth(a, n, alpha = 1 / n) {
  if (a.length < n) return [];
  const out = [mean(a.slice(0, n))];
  for (const v of a.slice(n)) out.push(v * alpha + out.at(-1) * (1 - alpha));
  return out;
}
for (const file of files) {
  for (const [symbol, input] of Object.entries(
    JSON.parse(fs.readFileSync(file)),
  )) {
    if (seen.has(symbol)) throw Error("Overlapping panels");
    seen.add(symbol);
    const r = settledResearch(input),
      bars = r.history.slice().sort((a, b) => a.time.localeCompare(b.time)),
      day = r.retrievedAt;
    const apply = ([i, p, e]) => [
      i(bars, day, true),
      p(bars, day, true),
      e(bars, day, [], true),
    ];
    const web = apply([indicators, priceStudies, expandedStudies]);
    if (JSON.stringify(web) !== JSON.stringify(apply(native))) parityErrors++;
    const [i, p, e] = web,
      c = bars.map((b) => b.close),
      last = c.at(-1);
    const change = c.slice(1).map((x, j) => x - c[j]);
    const up = smooth(
        change.map((x) => Math.max(0, x)),
        14,
      ).at(-1),
      down = smooth(
        change.map((x) => Math.max(0, -x)),
        14,
      ).at(-1);
    compare(
      "RSI14",
      i.rsi,
      c.length < 15 ? null : up + down > 0 ? (100 * up) / (up + down) : 50,
    );
    for (const n of [50, 200])
      compare("SMA" + n, i["ma" + n], c.length >= n ? mean(c.slice(-n)) : null);
    const ema = (n) => smooth(c, n, 2 / (n + 1)),
      fast = ema(12),
      slow = ema(26),
      line = slow.map((v, k) => fast[k + 14] - v),
      signal = smooth(line, 9, 0.2).at(-1);
    compare("EMA20", p.ema20, ema(20).at(-1));
    compare("MACD", p.macd, line.at(-1));
    compare("signal", p.signal, signal);
    compare(
      "histogram",
      p.histogram,
      signal != null ? line.at(-1) - signal : null,
    );
    const window = c.slice(-20),
      mid = mean(window),
      variance = mean(window.map((v) => (v - mid) ** 2));
    for (const [name, k] of [
      ["low", -2],
      ["mid", 0],
      ["high", 2],
    ])
      compare(
        "band_" + name,
        p.bands?.[name],
        c.length >= 20 ? mid + k * Math.sqrt(variance) : null,
      );
    const tr = bars
      .slice(1)
      .map((b, k) => Math.max(b.high, c[k]) - Math.min(b.low, c[k]));
    compare("ATR_Wilder", e.atr, smooth(tr, 14).at(-1));
    compare(
      "ATR_simple_pct",
      i.atr,
      tr.length >= 14 ? (100 * mean(tr.slice(-14))) / last : null,
    );
    compare(
      "ROC20",
      e.roc20,
      c.length >= 21 ? (100 * (last - c.at(-21))) / c.at(-21) : null,
    );
    const stoch = [2, 1, 0].map((offset) => {
      const t = bars.slice(0, bars.length - offset).slice(-14);
      if (t.length < 14) return null;
      const min = Math.min(...t.map((x) => x.low)),
        max = Math.max(...t.map((x) => x.high));
      return min === max ? null : (100 * (t.at(-1).close - min)) / (max - min);
    });
    compare("stochK", e.stochasticK, stoch.at(-1));
    compare("stochD", e.stochasticD, stoch.includes(null) ? null : mean(stoch));
    const vol = bars.slice(-21).map((x) => x.volume);
    compare(
      "relativeVolume",
      e.relativeVolume,
      vol.length === 21 && vol.every((x) => x > 0)
        ? vol.at(-1) / mean(vol.slice(0, 20))
        : null,
    );
  }
}
const count = (k) => Object.values(totals).reduce((s, t) => s + t[k], 0);
const result = {
  stocks: seen.size,
  parityErrors,
  checked: count("checked"),
  failures: count("failures"),
  unavailable: count("unavailable"),
  totals,
};
console.log(JSON.stringify(result, null, 2));
if (!seen.size || parityErrors || result.failures) process.exitCode = 1;
