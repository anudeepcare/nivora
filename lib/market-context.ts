import { uniqueIssuers } from "./peer-issuer.ts";
import type { Candle } from "./types";
const clean = (rows: Candle[], asOf: string) =>
  [
    ...new Map(
      rows
        .filter(
          (b) =>
            /^\d{4}-\d{2}-\d{2}$/.test(b.time) &&
            Number.isFinite(Date.parse(b.time)) &&
            b.time < asOf.slice(0, 10) &&
            Number.isFinite(b.close) &&
            b.close > 0,
        )
        .map((b) => [b.time, b.close]),
    ).entries(),
  ].sort((a, b) => a[0].localeCompare(b[0]));
export function benchmarkContext(
  stock: Candle[],
  benchmark: Candle[],
  asOf: string,
) {
  const lookup = new Map(clean(benchmark, asOf)),
    pairs = clean(stock, asOf).flatMap(([time, close]) =>
      lookup.has(time)
        ? [{ time, stock: close, benchmark: lookup.get(time)! }]
        : [],
    ),
    last = pairs.at(-1);
  const stale =
    !last || Date.parse(asOf) - Date.parse(last.time) > 10 * 86400000;
  const fit = (length: number) => {
    if (stale || pairs.length < length + 1)
      return { beta: null, correlation: null, r2: null };
    const sample = pairs.slice(-length - 1),
      returns = sample
        .slice(1)
        .map((p, i) => [
          p.stock / sample[i].stock - 1,
          p.benchmark / sample[i].benchmark - 1,
        ]),
      mx = returns.reduce((s, p) => s + p[0], 0) / length,
      my = returns.reduce((s, p) => s + p[1], 0) / length;
    let xy = 0,
      xx = 0,
      yy = 0;
    for (const [x, y] of returns) {
      xy += (x - mx) * (y - my);
      xx += (x - mx) ** 2;
      yy += (y - my) ** 2;
    }
    const correlation =
      xx > 0 && yy > 0
        ? Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy)))
        : null;
    return {
      beta: yy > 0 ? xy / yy : null,
      correlation,
      r2: correlation == null ? null : correlation ** 2 * 100,
    };
  };
  const a = fit(60),
    b = fit(252);
  return {
    matched: pairs.length,
    asOf: last?.time ?? null,
    stale,
    beta60: a.beta,
    correlation60: a.correlation,
    rSquared60: a.r2,
    beta252: b.beta,
    correlation252: b.correlation,
    horizons: [20, 60, 120].map((sessions) => {
      const first = pairs.at(-sessions - 1),
        valid = !stale && !!first && !!last;
      const stock = valid ? (last.stock / first.stock - 1) * 100 : null,
        benchmark = valid ? (last.benchmark / first.benchmark - 1) * 100 : null;
      return {
        sessions,
        stock,
        benchmark,
        excess: stock != null && benchmark != null ? stock - benchmark : null,
      };
    }),
    line: pairs
      .slice(-121)
      .map((p) => ({ time: p.time, relative: p.stock / p.benchmark })),
  };
}
export type PeerCandidate = {
  symbol: string;
  name: string;
  marketCap: number | null;
  sector: string;
  industry: string;
};
export function selectPeers(
  raw: unknown,
  symbol: string,
  field: "industry" | "sector",
  value: string,
  marketCap: number | null,
  subjectName?: string,
): PeerCandidate[] {
  const rows = (raw as any)?.data;
  if (!Array.isArray(rows)) return [];
  const result = new Map<string, PeerCandidate>();
  for (const p of rows) {
    if (
      !p ||
      typeof p.code !== "string" ||
      !/^[A-Z][A-Z0-9.-]{0,14}$/.test(p.code) ||
      p.code === symbol ||
      String(p.exchange).toUpperCase() !== "US" ||
      p[field] !== value
    )
      continue;
    result.set(p.code, {
      symbol: p.code,
      name: typeof p.name === "string" ? p.name : p.code,
      marketCap:
        typeof p.market_capitalization === "number" &&
        Number.isFinite(p.market_capitalization) &&
        p.market_capitalization > 0
          ? p.market_capitalization
          : null,
      sector: typeof p.sector === "string" ? p.sector : "",
      industry: typeof p.industry === "string" ? p.industry : "",
    });
  }
  const ranked = [...result.values()].sort((a, b) => {
    const distance = (p: PeerCandidate) =>
      marketCap && marketCap > 0 && p.marketCap
        ? Math.abs(Math.log(p.marketCap / marketCap))
        : Infinity;
    return distance(a) - distance(b) || (b.marketCap ?? 0) - (a.marketCap ?? 0);
  });
  return uniqueIssuers(ranked, subjectName).slice(0, 5);
}
export type SegmentRow = {
  axis: string;
  member: string;
  concept: string;
  value: number;
  unit: string;
  period: string;
};
export function normalizeSegments(raw: unknown, asOf?: string) {
  const source = (raw as any)?.data,
    rows = Array.isArray(source)
      ? source
      : Array.isArray(source?.segments)
        ? source.segments
        : [],
    groups = new Map<string, SegmentRow[]>();
  for (const x of rows) {
    if (
      !x ||
      !["Geographic", "ProductOrService"].includes(x.axis) ||
      typeof x.member !== "string" ||
      !x.member ||
      typeof x.concept !== "string" ||
      !x.concept ||
      typeof x.value !== "number" ||
      !Number.isFinite(x.value) ||
      typeof x.unit !== "string" ||
      !/^[A-Z]{3}$/.test(x.unit) ||
      typeof x.period_end !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(x.period_end) ||
      !Number.isFinite(Date.parse(x.period_end)) ||
      (asOf && x.period_end > asOf.slice(0, 10))
    )
      continue;
    const r = {
        axis: x.axis,
        member: x.member.slice(0, 200),
        concept: x.concept.slice(0, 200),
        value: x.value,
        unit: x.unit,
        period: x.period_end,
      },
      key = JSON.stringify([r.axis, r.member, r.concept, r.unit, r.period]);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  let conflicts = 0;
  const normalized: SegmentRow[] = [];
  for (const group of groups.values()) {
    if (new Set(group.map((x) => x.value)).size > 1) {
      conflicts++;
      continue;
    }
    normalized.push(group[0]);
  }
  return {
    rows: normalized.sort(
      (a, b) =>
        b.period.localeCompare(a.period) ||
        a.axis.localeCompare(b.axis) ||
        b.value - a.value,
    ),
    conflicts,
  };
}
