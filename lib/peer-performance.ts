import { issuerKey } from "./peer-issuer.ts";
import type { Research } from "./types";
import { latestFinancialEvidence } from "./analysis.ts";
import { comparableGrowth } from "./research-summary.ts";
import { settledPriceBars } from "./price-reference.ts";
import { providerIdentity } from "./provider-symbol.ts";

export type PeerWindow = 3 | 6 | 12;
type Observation = { time: string; close: number };
export type PeerMetric = "growth" | "margin" | "change";
export const peerMetrics: PeerMetric[] = ["growth", "margin", "change"];

function finite(n: number | null | undefined) {
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

// One pair of actual closes for the whole comparison. Never move an endpoint
// for an individual peer or use its current quote in place of a missing bar.
export function priceWindow(bars: Observation[], months: PeerWindow) {
  const last = bars.at(-1);
  if (!last) return null;
  const end = new Date(last.time);
  const start = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - months + 1, 0),
  );
  start.setUTCDate(Math.min(end.getUTCDate(), start.getUTCDate()));
  const target = start.toISOString().slice(0, 10);
  const first = bars.findLast((b) => b.time <= target);
  if (!first || start.getTime() - Date.parse(first.time) > 7 * 86400000)
    return null;
  return { from: first.time, to: last.time };
}
export function priceMove(
  bars: Observation[],
  range: ReturnType<typeof priceWindow>,
) {
  if (!range) return null;
  const a = bars.find((b) => b.time === range.from)?.close;
  const b = bars.find((b) => b.time === range.to)?.close;
  return a && a > 0 && b && b > 0 ? finite((b / a - 1) * 100) : null;
}
export function peerMedian(values: (number | null)[]) {
  const valid = values
    .map(finite)
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  if (valid.length < 2) return null;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 ? valid[mid] : valid[mid - 1] / 2 + valid[mid] / 2;
}
export function peerPerformance(
  stock: Research,
  others: Research[],
  months: PeerWindow,
) {
  const seen = new Set<string>();
  const reports = [stock, ...others].filter((r) => {
    const key = providerIdentity(r.company.symbol);
    if (seen.has(key) || r.company.assetType !== "stock") return false;
    seen.add(key);
    return true;
  });
  const prices = reports.map((r) =>
    settledPriceBars(r, Date.parse(r.retrievedAt)),
  );
  const range = priceWindow(prices[0] ?? [], months);
  const rows = reports.map((r, i) => {
    const { latest, prior, periodBasis } = latestFinancialEvidence(r);
    const rev = finite(latest?.revenue),
      income = finite(latest?.operatingIncome);
    return {
      company: r.company,
      end: latest?.end,
      periodBasis,
      growth: latest ? finite(comparableGrowth(latest, prior)) : null,
      margin:
        rev !== null && rev > 0 && income !== null
          ? finite((100 * income) / rev)
          : null,
      change: priceMove(prices[i], range),
    };
  });
  const medians = {} as Record<PeerMetric, number | null>;
  const scales = {} as Record<PeerMetric, { zero: number; span: number }>;
  for (const key of peerMetrics) {
    const peers = rows
      .slice(1)
      .filter(
        (row) =>
          key === "change" ||
          (rows[0].end &&
            row.end &&
            row.periodBasis === rows[0].periodBasis &&
            Math.abs(Date.parse(row.end) - Date.parse(rows[0].end)) <=
              125 * 86400000),
      );
    const issuers = new Set([
      issuerKey(stock.company.name, stock.company.symbol),
    ]);
    const observations = peers.filter((row) => {
      const id = issuerKey(row.company.name, row.company.symbol);
      if (issuers.has(id) || row[key] === null) return false;
      issuers.add(id);
      return true;
    });
    medians[key] = peerMedian(observations.map((r) => r[key]));
    const values = rows.map((r) => r[key] ?? 0);
    const low = Math.min(0, ...values),
      high = Math.max(0, ...values);
    const span = high - low || 1;
    scales[key] = { zero: (-low / span) * 100, span };
  }
  return { rows, medians, scales, range };
}
