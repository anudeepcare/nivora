import { atlasNeedsReview, reviewReason } from "./atlas-publication.ts";
import { consensusOutlook } from "./outlook.ts";
import { targetsEstimates } from "./targets-estimates.ts";
import { atlasV2, earningsAvailability } from "./atlas-value-v2.ts";
import { conditionalProjection } from "./scenario-projection.ts";
import { scenarioResearchInput } from "./scenario-reference.ts";
import type { Research } from "./types.ts";

import { latestFinancialEvidence } from "./analysis.ts";
import { metricEvidence } from "./research-integrity.ts";
type TrendRow = {
  label: string;
  actual: string;
  estimate: string;
  explanation: string;
};
type FundamentalTrends = {
  end: string;
  currency: "USD";
  rows: TrendRow[];
};
const dayMs = 86400000;
const pos = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x) && x > 0;
const sum4 = (x: number[]) => x.reduce((a, b) => a + b, 0);
const median3 = (a: number, b: number, c: number) =>
  [a, b, c].sort((x, y) => x - y)[1];

// Forecast a four-quarter sum. A one-off jump does not by itself imply
// recurrence. Project half of the change supported by both annual and
// seasonally matched quarterly evidence. Losses and zero remain meaningful.
export function reportedEpsTrend(values: number[]) {
  if (values.length !== 8 || !values.every(Number.isFinite)) return null;
  const current = sum4(values.slice(4));
  const change = current - sum4(values.slice(0, 4));
  const differences = values
    .slice(4)
    .map((v, i) => v - values[i])
    .sort((a, b) => a - b);
  const supported = median3(0, change, 2 * (differences[1] + differences[2]));
  const next = current + 0.5 * supported;
  return [current, change, supported, next].every(Number.isFinite)
    ? { current, next }
    : null;
}
function dollars(n: number) {
  for (const [scale, unit] of [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ] as const)
    if (Math.abs(n) >= scale) return "$" + (n / scale).toFixed(2) + unit;
  return "$" + n.toFixed(2);
}
const shareAmount = (n: number) =>
  (n < 0 ? "−$" : "$") + Math.abs(n).toFixed(2);
export function fundamentalTrends(
  r: Research,
  family: string,
): FundamentalTrends | undefined {
  if (
    r.evidence?.source !== "EODHD" ||
    !r.facts?.length ||
    r.company.assetType !== "stock" ||
    r.company.foreignListing ||
    r.quote.currency !== "USD" ||
    r.company.currency !== "USD" ||
    r.evidence.reportingCurrency !== "USD"
  )
    return;
  const now = Math.min(
    Date.parse(r.retrievedAt),
    Date.parse(r.priceObservedAt ?? r.retrievedAt),
  );
  if (!Number.isFinite(now)) return;
  const day = new Date(now).toISOString().slice(0, 10);
  const { latest: p, prior: q } = latestFinancialEvidence(r);
  if (
    !p ||
    p.currency !== "USD" ||
    !(p.end <= p.filed && p.filed <= day) ||
    !(now - Date.parse(p.end) <= 180 * dayMs)
  )
    return;
  const rows: TrendRow[] = [];
  if (
    family === "operating-company" &&
    q &&
    q.basis === p.basis &&
    q.currency === p.currency &&
    q.end <= q.filed &&
    q.filed <= day &&
    pos(p.revenue) &&
    pos(q.revenue) &&
    metricEvidence(r, ["revenue"]).status !== "Conflicting"
  ) {
    const rate = p.revenue / q.revenue - 1;
    const capped = Math.max(-0.25, Math.min(0.25, rate));
    const sales = p.revenue * (1 + capped);
    if (Number.isFinite(rate) && pos(sales))
      rows.push({
        label: "Sales",
        actual: dollars(p.revenue),
        estimate: dollars(sales),
        explanation:
          "Sales grew " +
          (rate * 100).toFixed(1) +
          "% year over year. The projection limits the annual change to ±25%.",
      });
    if (
      pos(p.fcf) &&
      pos(q.fcf) &&
      pos(p.netIncome) &&
      pos(q.netIncome) &&
      pos(p.fcf * (1 + capped)) &&
      metricEvidence(r, ["operatingCashFlow"]).status !== "Conflicting" &&
      metricEvidence(r, ["capex"]).status !== "Conflicting"
    )
      rows.push({
        label: "Free cash flow",
        actual: dollars(p.fcf),
        estimate: dollars(p.fcf * (1 + capped)),
        explanation:
          "Operating cash less capital spending. Holds the latest cash margin of " +
          ((100 * p.fcf) / p.revenue).toFixed(1) +
          "% steady at the projected sales level.",
      });
  }
  const split = r.evidence.lastSplitDate;
  const series = new Map<string, { date: string; eps: number }>();
  const bad = new Set<string>();
  for (const e of r.evidence.earnings ?? []) {
    if (
      (e.currency ?? r.evidence.reportingCurrency) !== "USD" ||
      typeof e.actual !== "number" ||
      !Number.isFinite(e.actual) ||
      e.period > p.end ||
      (split && split <= day && e.period < split) ||
      e.date >= day ||
      !Number.isFinite(Date.parse(e.date)) ||
      !Number.isFinite(Date.parse(e.period))
    )
      continue;
    const date = earningsAvailability(r, e, day);
    if (!date) continue;
    const old = series.get(e.period);
    if (old && old.eps !== e.actual) bad.add(e.period);
    if (!old || date > old.date) series.set(e.period, { date, eps: e.actual });
  }
  const periods = [...series.keys()].sort().slice(-8);
  const valid =
    periods.length === 8 &&
    periods.at(-1) === p.end &&
    periods.every((t, i) => {
      const distance = (j: number) =>
        (Date.parse(t) - Date.parse(periods[i - j])) / dayMs;
      return (
        !bad.has(t) &&
        (i === 0 ||
          (distance(1) >= 65 &&
            distance(1) <= 115 &&
            series.get(t)!.date > series.get(periods[i - 1])!.date)) &&
        (i < 4 || (distance(4) >= 330 && distance(4) <= 400))
      );
    });
  const eps = valid
    ? reportedEpsTrend(periods.map((t) => series.get(t)!.eps))
    : null;
  if (eps) {
    const reported = r.evidence.trailingEps;
    const separate =
      reported?.periodEnd === p.end &&
      reported.currency === "USD" &&
      typeof reported.value === "number" &&
      Number.isFinite(reported.value) &&
      Math.abs(reported.value - eps.current) >= 0.005
        ? " Diluted EPS on the financial statements is " +
          shareAmount(reported.value) +
          "."
        : "";
    rows.push({
      label: "EPS · report series",
      actual: shareAmount(eps.current),
      estimate: shareAmount(eps.next),
      explanation:
        "Sum of four provider earnings reports." +
        separate +
        " We carry forward half the change supported by both the annual total and the median quarter compared with a year earlier. Conflicting trends imply flat EPS.",
    });
  }
  if (rows.length) return { end: p.end, currency: "USD", rows };
}

type Triple = [number, number, number];
export type ScenarioDisplay = {
  fundamentals?: FundamentalTrends;
  methodNote?: string;
  expectations?: ReturnType<typeof atlasV2>["expectations"];
  checks?: string;
  rates?: ReturnType<typeof atlasV2>["rates"];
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

/** Compare like-for-like present values. The spread is not a probability. */
export function methodComparison(
  earnings: number,
  cash: number,
  method: string | null,
  price: number | null,
) {
  if (![earnings, cash].every((n) => Number.isFinite(n) && n > 0)) return;
  if (method === "Earnings model")
    return "Only earnings set the range. Cash flow is a stress test because the estimates differed by more than 2.5× before any sales range limit.";
  if (cash < 0.4 * earnings || cash > 1.6 * earnings)
    return "Wide gap. Cash flow can shift the earnings estimate by up to 30% in either direction. The original estimates are shown above.";
  const spread = Math.round(
    (200 * Math.abs(earnings - cash)) / (earnings + cash),
  );
  const mixed =
    price &&
    Math.min(earnings, cash) < price &&
    price < Math.max(earnings, cash);
  return (
    (mixed ? "The estimates fall on opposite sides of the price. " : "") +
    (spread === 0 ? "Less than 1%" : spread + "%") +
    " apart relative to their average. Each contributes half."
  );
}

/** One presentation contract. A fallback cannot become Atlas fair value or change Pace. */
export function equityScenarioDisplay(
  r: Research,
  m = atlasV2(r),
): ScenarioDisplay {
  const display = scenarioOnly(r, m);
  const trends = fundamentalTrends(r, m.family);
  return trends ? { ...display, fundamentals: trends } : display;
}
function scenarioOnly(
  r: Research,
  m: ReturnType<typeof atlasV2>,
): ScenarioDisplay {
  const review = atlasNeedsReview(m) ? reviewReason : undefined;
  if (!review && m.cases && triple(m.cases)) {
    const cash = m.methods?.find((x) => x.name === "Cash-flow proxy")
      ?.values[1];
    const earnings = m.methods?.find((x) => x.name === "Earnings model")
      ?.values[1];
    return {
      ...(cash && earnings
        ? {
            methodBases: { earnings, cash },
            methodNote: methodComparison(
              earnings,
              cash,
              m.primaryMethod,
              m.price,
            ),
          }
        : {}),
      ...(m.expectations ? { expectations: m.expectations } : {}),
      ...(m.checks ? { checks: m.checks } : {}),
      ...(m.rates && m.cases[1] === m.rates.at10 ? { rates: m.rates } : {}),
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
