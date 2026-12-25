import { closingWindow, settledResearch } from "./price-reference.ts";
import type { Candle, Research } from "./types";
import { priceStudies } from "./price-studies.ts";
export function expandedStudies(
  bars: Candle[],
  asOf: string,
  benchmark: Candle[] = [],
  settled = false,
) {
  const rows = [
    ...new Map(
      bars
        .filter(
          (b) =>
            b.time.length === 10 &&
            (b.time < asOf.slice(0, 10) ||
              (settled && b.time === asOf.slice(0, 10))) &&
            [b.open, b.high, b.low, b.close].every(
              (x) => Number.isFinite(x) && x > 0,
            ),
        )
        .map((b) => [b.time, b]),
    ).values(),
  ].sort((a, b) => a.time.localeCompare(b.time));
  const last = rows.at(-1),
    studies = priceStudies(rows, asOf, settled),
    n = 14;
  let tr = 0,
    plus = 0,
    minus = 0,
    atr: number | null = null,
    adx: number | null = null,
    obv = 0;
  const dx: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1],
      b = rows[i],
      range = Math.max(
        b.high - b.low,
        Math.abs(b.high - a.close),
        Math.abs(b.low - a.close),
      ),
      up = b.high - a.high,
      down = a.low - b.low,
      p = up > down && up > 0 ? up : 0,
      m = down > up && down > 0 ? down : 0;
    obv += b.close > a.close ? b.volume : b.close < a.close ? -b.volume : 0;
    if (i <= n) {
      tr += range;
      plus += p;
      minus += m;
    } else {
      tr = tr - tr / n + range;
      plus = plus - plus / n + p;
      minus = minus - minus / n + m;
    }
    if (i >= n) {
      atr = tr / n;
      const total = plus + minus;
      dx.push(total > 0 ? (100 * Math.abs(plus - minus)) / total : 0);
      if (dx.length === n) adx = dx.reduce((s, v) => s + v, 0) / n;
      else if (dx.length > n) adx = (adx! * (n - 1) + dx.at(-1)!) / n;
    }
  }
  const validVolume = (b: Candle) => Number.isFinite(b.volume) && b.volume > 0;
  const avgVolume =
    rows.length >= 21 && rows.slice(-21).every(validVolume)
      ? rows.slice(-21, -1).reduce((s, b) => s + b.volume, 0) / 20
      : 0;
  const bb = studies.bands,
    width = bb ? bb.high - bb.low : 0,
    peak = rows.length
      ? Math.max(...closingWindow(rows).map((b) => b.close))
      : 0;
  const benchmarkByDay = new Map(
    benchmark
      .filter((b) => b.time < asOf.slice(0, 10))
      .map((b) => [b.time, b.close]),
  );
  const shared = rows
    .filter((b) => (benchmarkByDay.get(b.time) ?? 0) > 0)
    .slice(-64);
  const stochastic = rows.slice(-3).map((b, i, tail) => {
    const end = rows.length - tail.length + i + 1;
    const sample = rows.slice(Math.max(0, end - 14), end);
    if (sample.length < 14) return null;
    const high = Math.max(...sample.map((v) => v.high)),
      low = Math.min(...sample.map((v) => v.low));
    return high > low ? (100 * (b.close - low)) / (high - low) : null;
  });
  const relativeReturn =
    shared.length === 64
      ? 100 *
        (shared.at(-1)!.close / shared[0].close -
          1 -
          (benchmarkByDay.get(shared.at(-1)!.time)! /
            benchmarkByDay.get(shared[0].time)! -
            1))
      : null;
  return {
    stochasticK: stochastic.at(-1) ?? null,
    stochasticD:
      stochastic.length === 3 && stochastic.every((v) => v != null)
        ? stochastic.reduce<number>((sum, v) => sum + v!, 0) / 3
        : null,
    roc20:
      rows.length >= 21 && last
        ? (last.close / rows[rows.length - 21].close - 1) * 100
        : null,
    plusDI: rows.length > n ? (tr > 0 ? (plus / tr) * 100 : 0) : null,
    minusDI: rows.length > n ? (tr > 0 ? (minus / tr) * 100 : 0) : null,
    adx,
    atr,
    atrPct: atr != null && last ? (atr / last.close) * 100 : null,
    obv: rows.length >= 2 && rows.every(validVolume) ? obv : null,
    relativeVolume: avgVolume > 0 && last ? last.volume / avgVolume : null,
    bandwidth: bb && bb.mid > 0 ? (width / bb.mid) * 100 : null,
    percentB:
      bb && width > 0 && last ? ((last.close - bb.low) / width) * 100 : null,
    drawdown: peak > 0 && last ? (last.close / peak - 1) * 100 : null,
    relativeReturn,
  };
}

// Only a full report can establish whether a same-day candle has settled.
export function reportExpandedStudies(input: Research) {
  const r = settledResearch(input);
  return expandedStudies(r.history, r.retrievedAt, [], true);
}
