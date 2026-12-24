import type { Research } from "./types";
import { scenarioResearchInput } from "./scenario-reference.ts";
import { consensusOutlook, researchOutlook } from "./outlook.ts";
import { annualForecastIntegrity } from "./annual-forecast-integrity.ts";
import { priceRiskScenarios } from "./price-risk-scenarios.ts";
import { predatesSplit } from "./price-reference.ts";

const DAY = 86400000;
const finite = (n: number | null | undefined): n is number =>
  n != null && Number.isFinite(n);
export function estimateGrowth(
  current: number | null,
  prior: number | null,
): string {
  if (!finite(current) || !finite(prior)) return "Comparison unavailable";
  if (prior === 0)
    return current === 0
      ? "Unchanged"
      : "Zero prior base; percentage unavailable";
  if (prior < 0 && current === 0) return "Loss to breakeven";
  if (prior < 0 && current > 0) return "Loss to profit";
  if (prior >= 0 && current < 0) return "Profit to loss";
  if (prior <= 0)
    return current > prior
      ? "Loss narrows"
      : current < prior
        ? "Loss widens"
        : "Unchanged";
  return `${current > prior ? "+" : ""}${((current / prior - 1) * 100).toFixed(1)}%`;
}
export function orderedEstimateRange(
  low: number | null,
  value: number | null,
  high: number | null,
) {
  return finite(low) &&
    finite(value) &&
    finite(high) &&
    low <= value &&
    value <= high
    ? { low, high }
    : null;
}
export function targetsEstimates(r: Research) {
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt);
  const estimateObservedAt =
    r.evidence?.estimateObservation?.observedAt ?? r.evidence?.updatedAt;
  const stamp = Date.parse(estimateObservedAt ?? "");
  // A split changes EPS, not the company's total forecast revenue.
  const beforeSplit = predatesSplit(r, stamp, now);
  const fresh =
    Number.isFinite(now) &&
    Number.isFinite(stamp) &&
    stamp <= now + DAY &&
    now - stamp <= 120 * DAY;
  const integrity = annualForecastIntegrity(r.evidence?.estimates ?? []);
  const rows =
    fresh && r.company.assetType === "stock"
      ? integrity.rows
          .filter((x) => {
            const end = Date.parse(x.date);
            const fiscal = /^FY(\d{4})$/i.exec(x.period);
            return (
              /^annual$/i.test(x.frequency) &&
              Number.isFinite(end) &&
              new Date(end).toISOString().slice(0, 10) === x.date &&
              end >= now - 120 * DAY &&
              end <= now + 1461 * DAY &&
              !r.facts.some(
                (fact) =>
                  fact?.scope === "annual" &&
                  fact.filed >= fact.end &&
                  fact.end === x.date &&
                  (fact.metric === "revenue" || fact.metric === "eps") &&
                  Date.parse(fact.filed) <= now,
              ) &&
              (!fiscal ||
                Math.abs(Number(fiscal[1]) - Number(x.date.slice(0, 4))) <=
                  1) &&
              !!x.currency &&
              /^[A-Z]{3}$/.test(x.currency) &&
              x.currency === r.evidence?.reportingCurrency &&
              ((!beforeSplit && finite(x.eps)) ||
                (finite(x.revenue) && x.revenue >= 0))
            );
          })
          .sort((a, b) => a.date.localeCompare(b.date))
          .filter(
            (x, index, all) =>
              all.findIndex(
                (v) => v.date === x.date && v.currency === x.currency,
              ) === index,
          )
          .slice(0, 6)
          .map((x) => ({
            ...x,
            period: /^FY\d{4}$/i.test(x.period)
              ? x.period.toUpperCase()
              : `FY${x.date.slice(0, 4)}`,
            providerPeriod: x.period,
            eps: !beforeSplit && finite(x.eps) ? x.eps : null,
            epsLow: beforeSplit ? null : x.epsLow,
            epsHigh: beforeSplit ? null : x.epsHigh,
            revenue: finite(x.revenue) && x.revenue >= 0 ? x.revenue : null,
            epsRange: beforeSplit
              ? null
              : orderedEstimateRange(x.epsLow, x.eps, x.epsHigh),
            revenueRange:
              x.revenueLow != null && x.revenueLow >= 0
                ? orderedEstimateRange(x.revenueLow, x.revenue, x.revenueHigh)
                : null,
            analysts:
              !beforeSplit &&
              finite(x.analysts) &&
              x.analysts > 0 &&
              Number.isInteger(x.analysts)
                ? x.analysts
                : null,
          }))
      : [];
  return {
    consensus: consensusOutlook(r),
    targetAnalysts: r.evidence?.consensus?.targetAnalysts ?? null,
    estimates: rows,
    asOf: fresh ? (estimateObservedAt ?? null) : null,
    source:
      r.evidence?.estimateObservation?.source ?? r.evidence?.source ?? null,
    estimatesReason: !fresh
      ? "A current, dated estimate dataset is unavailable."
      : beforeSplit
        ? "EPS estimates predate a stock split."
        : integrity.conflicts.length
          ? "Conflicting same-period analyst estimates require source reconciliation; affected periods withheld."
          : "No annual estimates with valid fiscal dates and a known reporting currency are available.",
    forecast: researchOutlook(scenarioResearchInput(r)),
    risk: priceRiskScenarios(r),
  };
}
