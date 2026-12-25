import { atlasNeedsReview, reviewReason } from "./atlas-publication.ts";
import { consensusOutlook } from "./outlook.ts";
import { targetsEstimates } from "./targets-estimates.ts";
import { atlasV2 } from "./atlas-value-v2.ts";
import { conditionalProjection } from "./scenario-projection.ts";
import { scenarioResearchInput } from "./scenario-reference.ts";
import type { Research } from "./types.ts";

type Triple = [number, number, number];
export type ScenarioDisplay = {
  methodBases?: { earnings: number; cash: number };
  basis:
    | "atlas"
    | "earnings-sensitivity"
    | "revenue-sensitivity"
    | "analyst-band"
    | "unavailable";
  values: Triple | null;
  reference: number | null;
  date: string | null;
  label: string;
  detail: string;
  referenceBasis?: "quote" | "settled-close" | null;
  analystCount?: number | null;
  observed?: string;
  fiscalEnd?: string;
  review?: string;
};
function triple(values: number[]): Triple | null {
  return values.length === 3 &&
    values.every((n) => Number.isFinite(n) && n >= 0) &&
    values[1] > 0 &&
    values[0] < values[2] &&
    values[0] <= values[1] &&
    values[1] <= values[2]
    ? [values[0], values[1], values[2]]
    : null;
}

export function analystBand(r: Research): ScenarioDisplay | null {
  const c = consensusOutlook(r);
  if (
    c?.low != null &&
    c.high != null &&
    c.low < c.target &&
    c.target < c.high &&
    Date.parse(c.asOf) <= Date.parse(r.priceObservedAt ?? r.retrievedAt) &&
    !(Date.parse(c.asOf) < Date.parse(r.evidence?.lastSplitDate ?? ""))
  ) {
    const count = r.evidence?.consensus?.targetAnalysts;
    return {
      basis: "analyst-band",
      referenceBasis: c.referenceBasis,
      analystCount: count,
      observed: c.asOf,
      values: [c.low, c.target, c.high],
      reference: c.referenceStatus === "current" ? c.referencePrice : null,
      date: c.referenceAsOf,
      label: "Analyst price targets",
      detail:
        "Low, mean and high analyst targets" +
        (count ? " · " + count + " analysts" : "") +
        " · " +
        c.asOf.slice(0, 10) +
        ". These reflect analyst opinion. Each percentage uses the same dated price.",
    };
  }
  return null;
}

/** One presentation contract. A fallback cannot become Atlas fair value or change Pace. */
export function equityScenarioDisplay(
  r: Research,
  m = atlasV2(r),
): ScenarioDisplay {
  const review = atlasNeedsReview(m) ? reviewReason : undefined;
  if (!review && m.cases && triple(m.cases)) {
    const cash = m.methods?.find((x) => x.name === "Cash-flow proxy")
      ?.values[1];
    const earnings = m.methods?.find((x) => x.name === "Earnings model")
      ?.values[1];
    return {
      ...(m.primaryMethod === "Combined present value" && cash && earnings
        ? { methodBases: { earnings, cash } }
        : {}),
      basis: "atlas",
      values: m.cases,
      reference: m.price,
      date: m.priceDate,
      referenceBasis: m.priceBasis,
      label: "Present-value scenarios",
      detail: m.primaryMethod ?? "Atlas model",
    };
  }
  // Present one complete analyst cohort before any price-anchored sensitivity.
  const targets = analystBand(r);
  if (targets) return review ? { ...targets, review } : targets;
  const forecast = review ? null : conditionalProjection(r);
  const proxy =
    !r.evidence?.listingObservations &&
    r.evidence?.reportedShareObservation?.sourceField ===
      "outstandingShares.quarterly.weightedDilutedProxy";
  if (
    forecast &&
    (forecast.basis === "revenue" ||
      forecast.multipleSource === "reported-compatible" ||
      forecast.multipleSource === "price-implied")
  ) {
    const input = scenarioResearchInput({ ...r, history: r.history ?? [] });
    const values = triple(forecast.cases.map((c) => c.target));
    if (values)
      return {
        basis:
          forecast.basis === "revenue"
            ? "revenue-sensitivity"
            : "earnings-sensitivity",
        values,
        reference: input.quote.price,
        date: input.quote.asOf,
        fiscalEnd: forecast.end,
        label:
          forecast.basis === "revenue"
            ? "Conditional revenue scenarios"
            : "Conditional earnings scenarios",
        detail:
          "Fiscal year ending " +
          forecast.end +
          " · " +
          (forecast.basis === "revenue"
            ? "Revenue × EV/revenue, less dated net debt, with dilution stress. " +
              (proxy
                ? "Uses quarterly weighted diluted shares as a proxy. "
                : "") +
              "Funding and capex not forecast."
            : forecast.multipleSource === "price-implied"
              ? "EPS × price-implied P/E with multiple stress."
              : "EPS × compatible reported P/E with multiple stress.") +
          " Future price sensitivity, not fair value.",
      };
  }
  return {
    basis: "unavailable",
    values: null,
    reference: m.price,
    date: m.priceDate,
    label: "Scenarios unavailable",
    review,
    detail: review ?? m.reasons[0] ?? "Model inputs need review.",
  };
}

// Preserve the native unit when a per-share conversion is unsupported.
export function businessRange(r: Research) {
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt);
  for (const row of targetsEstimates(r).estimates) {
    if (Date.parse(row.date) - now < 90 * 86400000) continue;
    const revenue =
      row.revenueRange && row.revenueRange.low < row.revenueRange.high
        ? row.revenueRange
        : null;
    const range = revenue ?? row.epsRange;
    if (!range || range.low === range.high) continue;
    return {
      metric: revenue ? "Revenue" : "EPS",
      currency: row.currency!,
      end: row.date,
      values: [range.low, revenue ? row.revenue! : row.eps!, range.high],
    };
  }
  return null;
}
