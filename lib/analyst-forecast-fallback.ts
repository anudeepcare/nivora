import type { Research } from "./types.ts";
import type { SentiSenseResult } from "./sentisense-api.ts";
import { annualForecastIntegrity } from "./annual-forecast-integrity.ts";
import { sameProviderSymbol, US_EXCHANGES } from "./provider-symbol.ts";

type Evidence = NonNullable<Research["evidence"]>;
type Estimate = Evidence["estimates"][number];
const day = 86400000;
const record = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const finite = (x: unknown): number | null => {
  const n =
    typeof x === "string" &&
    /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(x.trim())
      ? Number(x)
      : x;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const date = (x: unknown): x is string =>
  typeof x === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  Number.isFinite(Date.parse(x)) &&
  new Date(Date.parse(x)).toISOString().slice(0, 10) === x;
const annual = /^(ANNUAL|YEAR|YEARLY|FY|CURRENT_YEAR|NEXT_YEAR|FISCAL_YEAR)$/i;
const recent = (stamp: string | null | undefined, now: number) => {
  const at = Date.parse(stamp ?? "");
  return Number.isFinite(at) && at <= now && now - at <= 120 * day;
};
const suitable = (x: Estimate, currency: string, now: number) =>
  x.currency === currency &&
  Date.parse(x.date) >= now + 90 * day &&
  Date.parse(x.date) <= now + 1461 * day &&
  ((x.eps != null &&
    x.eps > 0 &&
    x.epsLow != null &&
    x.epsLow > 0 &&
    x.epsHigh != null &&
    x.epsLow < x.epsHigh &&
    x.epsLow <= x.eps &&
    x.eps <= x.epsHigh) ||
    (x.revenue != null &&
      x.revenue > 0 &&
      x.revenueLow != null &&
      x.revenueLow > 0 &&
      x.revenueHigh != null &&
      x.revenueLow < x.revenueHigh &&
      x.revenueLow <= x.revenue &&
      x.revenue <= x.revenueHigh));
export function usableAnnualCohort(
  estimates: Estimate[],
  currency: string,
  observedAt: string | null | undefined,
  now: number,
) {
  return (
    recent(observedAt, now) &&
    annualForecastIntegrity(estimates).rows.some((x) =>
      suitable(x, currency, now),
    )
  );
}
export function needsAnalystFallback(r: Research) {
  const e = r.evidence,
    now = Date.parse(r.retrievedAt);
  return (
    r.company.assetType === "stock" &&
    !!e &&
    !!e.reportingCurrency &&
    e.reportingCurrency === r.company.currency &&
    !usableAnnualCohort(
      e.estimates,
      r.company.currency,
      e.estimateObservation?.observedAt ?? e.updatedAt,
      now,
    )
  );
}
/** Whole-cohort substitution. Never mix different analysts or interpret revenue
 * consensus as a low/high range. Currency and fiscal period must be explicit. */
export function fallbackAnalystEvidence(
  r: Research,
  result: SentiSenseResult,
): Evidence | undefined {
  const prior = r.evidence;
  if (
    !prior ||
    !needsAnalystFallback(r) ||
    result.status !== "available" ||
    result.isPreview ||
    result.dataset !== "estimates" ||
    !sameProviderSymbol(result.symbol, r.company.symbol) ||
    !record(result.data)
  )
    return prior;
  const d = result.data;
  // https://sentisense.ai/docs/api/analyst-ratings/ documents /estimates
  // EPS in USD per share and revenue in whole USD. Its standard envelope
  // has no reportedCurrency. Do not transfer this convention to other
  // payloads, a different share class or a non-USD reporting company.
  const documented =
    !Object.hasOwn(d, "reportedCurrency") &&
    typeof d.ticker === "string" &&
    sameProviderSymbol(d.ticker, r.company.symbol) &&
    Array.isArray(d.surprises) &&
    prior.reportingCurrency === "USD" &&
    r.company.currency === "USD" &&
    r.quote.currency === "USD" &&
    (US_EXCHANGES as readonly string[]).includes(r.company.exchange) &&
    (d.currency == null || d.currency === "USD");
  const currency = documented ? "USD" : d.reportedCurrency;
  if (
    typeof currency !== "string" ||
    currency !== prior.reportingCurrency ||
    currency !== r.company.currency ||
    !Array.isArray(d.estimates) ||
    (typeof d.ticker === "string" &&
      !sameProviderSymbol(d.ticker, r.company.symbol)) ||
    (typeof d.symbol === "string" &&
      !sameProviderSymbol(d.symbol, r.company.symbol))
  )
    return prior;
  const now = Date.parse(r.retrievedAt);
  const timestamp = result.asOf ?? result.retrievedAt;
  if (!recent(timestamp, now)) return prior;
  const rows: Estimate[] = [];
  for (const raw of d.estimates) {
    if (
      !record(raw) ||
      typeof raw.periodType !== "string" ||
      !annual.test(raw.periodType.trim()) ||
      (raw.currency != null && raw.currency !== currency) ||
      (raw.reportedCurrency != null && raw.reportedCurrency !== currency) ||
      (raw.ticker != null &&
        (typeof raw.ticker !== "string" ||
          !sameProviderSymbol(raw.ticker, r.company.symbol))) ||
      (raw.symbol != null &&
        (typeof raw.symbol !== "string" ||
          !sameProviderSymbol(raw.symbol, r.company.symbol))) ||
      !date(raw.fiscalPeriodEnd)
    )
      continue;
    if (
      documented &&
      !(
        (raw.periodType === "CURRENT_YEAR" && raw.periodLabel === "0y") ||
        (raw.periodType === "NEXT_YEAR" && raw.periodLabel === "+1y")
      )
    )
      continue;
    const end = raw.fiscalPeriodEnd;
    const label = typeof raw.periodLabel === "string" ? raw.periodLabel : "";
    if (/^(?:Q[1-4]|[+-]?\d+q)(?:$|\s)/i.test(label.trim())) continue;
    const fiscal = /^(?:FY\s*)?(\d{4})$/i.exec(label);
    if (fiscal && Math.abs(Number(fiscal[1]) - Number(end.slice(0, 4))) > 1)
      continue;
    if (Date.parse(end) < now - 120 * day || Date.parse(end) > now + 1461 * day)
      continue;
    const eps = finite(raw.estimateMean),
      low = finite(raw.estimateLow),
      high = finite(raw.estimateHigh);
    const revenue = finite(raw.revenueMean);
    const revenueLow = finite(raw.revenueLow),
      revenueHigh = finite(raw.revenueHigh);
    const boundedRevenue =
      revenue != null &&
      revenueLow != null &&
      revenueLow >= 0 &&
      revenueHigh != null &&
      revenueLow <= revenue &&
      revenue <= revenueHigh;
    if (eps === null && (revenue === null || revenue < 0)) continue;
    const validRange =
      low !== null &&
      high !== null &&
      eps !== null &&
      low <= eps &&
      eps <= high;
    const n = finite(raw.numberOfAnalysts);
    const nr = finite(raw.numberOfAnalystsRevenue);
    rows.push({
      date: end,
      period: fiscal ? "FY" + fiscal[1] : "FY" + end.slice(0, 4),
      frequency: "annual",
      currency,
      eps,
      epsLow: validRange ? low : null,
      epsHigh: validRange ? high : null,
      revenue: revenue !== null && revenue >= 0 ? revenue : null,
      revenueLow: boundedRevenue ? revenueLow : null,
      revenueHigh: boundedRevenue ? revenueHigh : null,
      analysts: n !== null && n > 0 && Number.isInteger(n) ? n : null,
      revenueAnalysts:
        nr !== null && nr > 0 && Number.isInteger(nr) ? nr : null,
    });
  }
  const clean = annualForecastIntegrity(rows);
  if (!clean.rows.length || clean.conflicts.length) return prior;
  if (!clean.rows.some((row) => suitable(row, currency, now))) return prior;
  return {
    ...prior,
    estimates: [
      ...prior.estimates.filter(
        (x) => !/^(annual|year|yearly)$/i.test(x.frequency),
      ),
      ...clean.rows,
    ],
    estimateObservation: {
      source: "SentiSense analyst estimates",
      observedAt: timestamp,
    },
  };
}
