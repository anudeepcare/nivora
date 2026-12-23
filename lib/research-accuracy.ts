import type { Research, FinancialPeriod, Metric } from "./types";
import { latestFinancialEvidence } from "./analysis.ts";
import { listingReconciliation } from "./listing-reconciliation.ts";
import { consensusOutlook } from "./outlook.ts";
import { referenceAtlas } from "./reference-atlas.ts";
import { metricEvidence } from "./research-integrity.ts";
import { ratio } from "./financial-formulas.ts";

export type AccuracyMetric = {
  key: string;
  label: string;
  value: number | null;
  unit: "money" | "percent";
  detail: string;
};
const finite = (n: unknown): number | null =>
  typeof n === "number" && Number.isFinite(n) ? n : null;
const difference = (a: number, b: number) =>
  (Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1)) * 100;
/** A single dated presentation contract. Reported values are never adjusted to match another vendor.
 * The checks below diagnose discrepancies, not forecast confidence. */
export function researchAccuracy(
  r: Research,
  now = Date.parse(r.priceObservedAt ?? r.retrievedAt),
  fiscalEnd?: string,
) {
  const atlas = referenceAtlas(r, now, fiscalEnd);
  const { latest, prior, periodBasis, rows } = latestFinancialEvidence(r);
  const period =
    latest &&
    latest.currency === (r.evidence?.reportingCurrency ?? r.quote.currency)
      ? latest
      : undefined;
  const crypto = r.company.assetType === "crypto";
  const validPrior =
    period &&
    prior &&
    prior.currency === period.currency &&
    prior.basis === period.basis
      ? prior
      : undefined;
  const fields: Metric[] = [
    "revenue",
    "netIncome",
    "operatingIncome",
    "operatingCashFlow",
    "capex",
  ];
  const conflicts = new Set<Metric>(
    crypto
      ? []
      : fields.filter(
          (field) => metricEvidence(r, [field]).status === "Conflicting",
        ),
  );
  const priorConflict =
    !crypto &&
    metricEvidence(r, ["revenue"], false, "prior").status === "Conflicting";
  const growth =
    !conflicts.has("revenue") &&
    !priorConflict &&
    period?.revenue != null &&
    validPrior?.revenue != null &&
    validPrior.revenue > 0
      ? (period.revenue / validPrior.revenue - 1) * 100
      : null;
  const cashFlow =
    !conflicts.has("operatingCashFlow") &&
    !conflicts.has("capex") &&
    period?.operatingCashFlow != null &&
    period.capex != null
      ? period.operatingCashFlow - Math.abs(period.capex)
      : null;
  const fcf =
    cashFlow != null &&
    period?.fcf != null &&
    difference(cashFlow, period.fcf) <= 0.0001
      ? finite(cashFlow)
      : null;
  const metric = (
    key: string,
    label: string,
    value: unknown,
    unit: AccuracyMetric["unit"],
    detail: string,
  ): AccuracyMetric => ({ key, label, value: finite(value), unit, detail });
  const metrics = crypto
    ? []
    : [
        metric(
          "revenue",
          "Revenue",
          conflicts.has("revenue") ? null : period?.revenue,
          "money",
          "Reported revenue",
        ),
        metric(
          "growth",
          "Revenue growth",
          growth,
          "percent",
          "Comparable prior twelve months / fiscal year",
        ),
        metric(
          "netIncome",
          "Net income",
          conflicts.has("netIncome") ? null : period?.netIncome,
          "money",
          "Reported income, including non-operating items",
        ),
        metric(
          "operatingMargin",
          "Operating margin",
          conflicts.has("revenue") || conflicts.has("operatingIncome")
            ? null
            : ratio(period?.operatingIncome, period?.revenue, 100),
          "percent",
          "Operating income / revenue",
        ),
        metric(
          "fcf",
          "Free cash flow",
          fcf,
          "money",
          "Operating cash flow less reported capital expenditure; may differ from other FCF definitions",
        ),
        metric(
          "fcfMargin",
          "Free cash flow margin",
          conflicts.has("revenue") ? null : ratio(fcf, period?.revenue, 100),
          "percent",
          "Calculated free cash flow / revenue",
        ),
      ];
  const checks = [...atlas.brief.checks];
  if (!crypto) {
    if (conflicts.size || priorConflict)
      checks.push({
        label: "Statement conflicts",
        status: "conflicting",
        detail:
          "Same-period evidence disagrees for " +
          [...conflicts, ...(priorConflict ? ["prior revenue"] : [])].join(
            ", ",
          ) +
          ". Affected metrics are withheld.",
      });
    const providerRevenue = finite(r.evidence?.highlights?.RevenueTTM);
    const providerDate = r.evidence?.updatedAt;
    const compareTtm =
      periodBasis === "TTM" &&
      period?.revenue != null &&
      providerRevenue != null &&
      providerRevenue > 0;
    checks.push({
      label: "Revenue cross-check",
      status: compareTtm
        ? difference(period!.revenue!, providerRevenue!) > 5
          ? "conflicting"
          : "available"
        : "missing",
      detail: compareTtm
        ? `Statement TTM and provider headline differ by ${difference(period!.revenue!, providerRevenue!).toFixed(1)}%. Provider updated ${providerDate ?? "unknown"}; confirm reporting periods before treating a difference as an error.`
        : "No comparable provider TTM headline available.",
    });
    checks.push({
      label: "Cash-flow reconciliation",
      status:
        conflicts.has("operatingCashFlow") || conflicts.has("capex")
          ? "conflicting"
          : fcf != null
            ? "available"
            : "missing",
      detail:
        fcf != null
          ? "FCF equals operating cash flow less absolute capital expenditure within the same statement periods. Other vendors may include different investment outflows."
          : "Matching operating cash flow and capital expenditure are required; missing values are not zero.",
    });
  }
  const listing = listingReconciliation(r);
  const rawCap = finite(r.evidence?.highlights?.MarketCapitalization);
  const cap =
    listing.status === "conflicting"
      ? null
      : listing.basis === "market-cap-reconciled" &&
          rawCap != null &&
          rawCap > 0
        ? rawCap
        : null;
  const analyst = crypto ? null : consensusOutlook(r);
  const range = atlas.referenceRange;
  const cases =
    !conflicts.size &&
    atlas.cases.length === 3 &&
    atlas.cases.every((c) => Number.isFinite(c.value) && c.value > 0) &&
    atlas.cases[0].value <= atlas.cases[1].value &&
    atlas.cases[1].value <= atlas.cases[2].value
      ? atlas.cases
      : [];
  const priceRisk = range?.source === "history" ? range : null;
  const classification = cases.length
    ? /price-anchored/i.test(atlas.outcome.method)
      ? "price-sensitivity"
      : "conditional-model"
    : "unavailable";
  return {
    atlas,
    period,
    prior: validPrior,
    periodBasis,
    rows: rows.filter(
      (p: FinancialPeriod) =>
        p.currency === period?.currency && p.basis === period?.basis,
    ),
    metrics,
    checks,
    analyst,
    cap,
    rawCap,
    listing,
    cases,
    priceRisk,
    classification,
    conflicts: [...conflicts],
  };
}
