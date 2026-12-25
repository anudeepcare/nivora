import { outsideAtlasRange } from "./atlas-publication.ts";
import { evidenceMemo } from "./evidence-memo.ts";
import type { Research, FinancialPeriod } from "./types";
import { latestFinancialEvidence } from "./analysis.ts";
import { metricEvidence } from "./research-integrity.ts";
import { reportedCashPerShare } from "./research-summary.ts";
import {
  predatesSplit,
  settledPriceBars,
  selectPriceReference,
} from "./price-reference.ts";
import { modelCoverage } from "./research-depth.ts";
import { annualForecastIntegrity } from "./annual-forecast-integrity.ts";
import { listingReconciliation } from "./listing-reconciliation.ts";

type Triple = [number, number, number];
type Method = {
  name: string;
  values: Triple;
  inputs: string;
  basis: "present-value";
};
const positive = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0;
const finite = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);
const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));
const quantile = (values: number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b),
    i = (sorted.length - 1) * q;
  return (
    sorted[Math.floor(i)] +
    (sorted[Math.ceil(i)] - sorted[Math.floor(i)]) * (i % 1)
  );
};
/** Regime-weight the same historical observations, never the current price or
 * analyst price targets. In a cyclical earnings expansion, old low-EPS/high-P/E
 * quarters are a poor reference for the current forecast earnings regime. */
export function earningsRegimeMultiples(
  rows: { multiple: number; eps: number }[],
  forecast: number,
  latestEPS: number,
) {
  const observations = rows.filter(
    (x) => positive(x.multiple) && positive(x.eps),
  );
  const mult = observations.map((x) => x.multiple);
  const eps = observations.map((x) => x.eps);
  const median = quantile(eps, 0.5);
  const ratio = forecast / median;
  const weighted =
    observations.length >= 6 &&
    positive(forecast) &&
    positive(latestEPS) &&
    forecast / latestEPS >= 0.5 &&
    forecast / latestEPS <= 2 &&
    Math.max(...eps) / Math.min(...eps) >= 2 &&
    (ratio < 0.67 || ratio > 1.5) &&
    ratio >= 0.5 &&
    forecast <= 2 * Math.max(...eps);
  if (!weighted)
    return {
      pe: [0.25, 0.5, 0.75].map((q) => quantile(mult, q)),
      weighted: false,
      effectiveSampleSize: observations.length,
    };
  const sorted = observations
    .map((x) => ({
      multiple: x.multiple,
      weight: 1 / (Math.abs(Math.log(forecast / x.eps)) + 0.2) ** 2,
    }))
    .sort((a, b) => a.multiple - b.multiple);
  const total = sorted.reduce((n, x) => n + x.weight, 0);
  return {
    pe: [0.25, 0.5, 0.75].map((q) => {
      let sum = 0;
      return sorted.find((x) => (sum += x.weight) >= total * q)!.multiple;
    }),
    weighted: true,
    effectiveSampleSize:
      total ** 2 / sorted.reduce((n, x) => n + x.weight ** 2, 0),
  };
}
function ordered(values: number[]): values is Triple {
  return (
    values.length === 3 &&
    values.every(positive) &&
    values[0] <= values[1] &&
    values[1] <= values[2]
  );
}

/** Explicit cash-to-equity present value. Percentages are decimal fractions.
 * Starting cash is reported trailing cash after capital expenditure, not a target-derived input.
 * Future share dilution is applied once, to company cash flows per existing share.
 */
export function atlasDiscountedCashValue(
  cashPerShare: number,
  initialGrowth: number,
  discount: number,
  terminalGrowth: number,
  dilution: number,
): number | null {
  if (
    ![cashPerShare, initialGrowth, discount, terminalGrowth, dilution].every(
      finite,
    ) ||
    cashPerShare <= 0 ||
    initialGrowth <= -1 ||
    terminalGrowth <= -1 ||
    discount <= 0 ||
    dilution < 0 ||
    discount <= terminalGrowth
  )
    return null;
  let cash = cashPerShare,
    present = 0;
  for (let year = 1; year <= 10; year++) {
    const growth =
      initialGrowth + ((terminalGrowth - initialGrowth) * (year - 1)) / 9;
    cash *= (1 + growth) / (1 + dilution);
    present += cash / (1 + discount) ** year;
  }
  const g = (1 + terminalGrowth) / (1 + dilution) - 1;
  if (discount <= g) return null;
  const value =
    present + (cash * (1 + g)) / (discount - g) / (1 + discount) ** 10;
  return positive(value) ? value : null;
}

function comparableEarnings(p: FinancialPeriod) {
  // A diluted share-weighted approximation is only used when both reported
  // numerator and denominator qualify. It is not a reported diluted EPS fact.
  // A loss (including zero EPS) is evidence. Consolidated income cannot
  // replace it with a positive number attributable to different shareholders.
  if (p.eps != null) return finite(p.eps) ? p.eps : null;
  return finite(p.netIncome) && positive(p.weightedShares)
    ? p.netIncome / p.weightedShares
    : null;
}

/** Historical multiple observations use prices AFTER the statement was filed,
 * never earlier prices. Exclude suspected share-basis changes; do not project
 * a current-price-implied multiple or use analyst target as a model input. */
export function datedEarningsMultiples(
  rows: FinancialPeriod[],
  current: FinancialPeriod,
  history: Research["history"],
  asOf: string,
) {
  const out: {
    period: string;
    filed: string;
    priceDate: string;
    multiple: number;
    eps: number;
  }[] = [];
  if (!positive(current.weightedShares)) return out;
  const eligible = new Map<string, FinancialPeriod>();
  const conflicted = new Set<string>();
  const chronological = [...history].sort((a, b) =>
    a.time.localeCompare(b.time),
  );
  for (const row of rows) {
    if (
      row.currency !== current.currency ||
      row.basis !== current.basis ||
      row.end > current.end ||
      !positive(row.weightedShares) ||
      row.weightedShares / current.weightedShares < 0.65 ||
      row.weightedShares / current.weightedShares > 1.5 ||
      !Number.isFinite(Date.parse(row.filed)) ||
      row.filed < row.end ||
      row.filed >= asOf
    )
      continue;
    const eps = comparableEarnings(row);
    if (eps == null) continue;
    const existing = eligible.get(row.end);
    if (
      existing &&
      (existing.start !== row.start ||
        comparableEarnings(existing) !== eps ||
        existing.weightedShares !== row.weightedShares)
    ) {
      conflicted.add(row.end);
    }
    if (!existing || row.filed > existing.filed) eligible.set(row.end, row);
  }
  for (const row of [...eligible.values()].sort((a, b) =>
    a.end.localeCompare(b.end),
  )) {
    if (conflicted.has(row.end)) continue;
    const eps = comparableEarnings(row);
    if (!positive(eps)) {
      // Do not let only the profitable side of a cycle survive selection.
      out.length = 0;
      continue;
    }
    const bar = chronological.find(
      (x) =>
        x.time.slice(0, 10) > row.filed &&
        x.time.slice(0, 10) <= asOf &&
        positive(x.close),
    );
    if (!bar || Date.parse(bar.time) - Date.parse(row.filed) > 10 * 86400000)
      continue;
    while (out.length && out.at(-1)!.priceDate >= bar.time) out.pop();
    const multiple = bar.close / eps;
    if (multiple >= 3 && multiple <= 100)
      out.push({
        period: row.end,
        filed: row.filed,
        priceDate: bar.time,
        multiple,
        eps,
      });
  }
  return out;
}
/** Use dated earnings history on the provider's reported basis.
 * Four consecutive reported quarters, each with a dated report. The next
 * settled close after the last report is the historical observation.
 * If the provider indicates a split, conservatively discard pre-split EPS.
 */
export function historicalProviderEarningsMultiples(r: Research, day: string) {
  const history = settledPriceBars(
    r,
    Date.parse(r.priceObservedAt ?? r.retrievedAt),
  );
  const split = r.evidence?.lastSplitDate;
  const unique = new Map<
    string,
    NonNullable<Research["evidence"]>["earnings"][number]
  >();
  const conflicted = new Set<string>();
  for (const row of r.evidence?.earnings ?? []) {
    if (
      !row.period ||
      row.period > row.date ||
      row.date >= day ||
      (split && row.period < split && split <= day) ||
      (row.currency ?? r.evidence?.reportingCurrency) !== r.quote.currency ||
      !finite(row.actual) ||
      !Number.isFinite(Date.parse(row.period)) ||
      !Number.isFinite(Date.parse(row.date))
    )
      continue;
    const previous = unique.get(row.period);
    if (previous && previous.actual !== row.actual) conflicted.add(row.period);
    // A revised report date cannot be treated as known at an earlier close.
    if (!previous || row.date > previous.date) unique.set(row.period, row);
  }
  const rows = [...unique.values()]
    .filter((x) => !conflicted.has(x.period))
    .sort((a, b) => a.period.localeCompare(b.period));
  const out: {
    period: string;
    filed: string;
    priceDate: string;
    multiple: number;
    eps: number;
  }[] = [];
  for (let i = 3; i < rows.length; i++) {
    const window = rows.slice(i - 3, i + 1),
      last = window[3];
    if (
      window.some(
        (x, j) =>
          j > 0 &&
          (Date.parse(x.period) - Date.parse(window[j - 1].period) <
            65 * 86400000 ||
            Date.parse(x.period) - Date.parse(window[j - 1].period) >
              115 * 86400000),
      )
    )
      continue;
    const eps = window.reduce((n, x) => n + x.actual!, 0);
    if (!positive(eps)) {
      // A negative trailing year breaks the positive P/E sample. The old
      // cycle cannot qualify a rebound with too few post-loss observations.
      out.length = 0;
      continue;
    }
    const filed = window
      .map((x) => x.date)
      .sort()
      .at(-1)!;
    const bar = history.find((x) => x.time > filed && x.time <= day);
    if (!bar || Date.parse(bar.time) - Date.parse(filed) > 10 * 86400000)
      continue;
    // Restatements can release several windows on the same day. Only the
    // newest trailing year was priced at that close.
    while (out.length && out.at(-1)!.priceDate >= bar.time) out.pop();
    const multiple = bar.close / eps;
    if (multiple >= 3 && multiple <= 100)
      out.push({
        period: last.period,
        filed,
        priceDate: bar.time,
        multiple,
        eps,
      });
  }
  return out.slice(-16);
}

function computeAtlasV2(r: Research) {
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt),
    day = new Date(Number.isFinite(now) ? now : 0).toISOString().slice(0, 10);
  const close = settledPriceBars(r, now).at(-1);
  const preSplitClose = close && predatesSplit(r, Date.parse(close.time), now);
  const closingReference =
    close &&
    !preSplitClose &&
    positive(close.close) &&
    now - Date.parse(close.time) <= 5 * 86400000
      ? {
          price: close.close,
          asOf: close.time,
          basis: "settled-close" as const,
        }
      : null;
  const reference = closingReference ?? selectPriceReference(r, now);
  const price = reference?.price ?? null;
  const { latest: p, prior: q, rows } = latestFinancialEvidence(r);
  const coverage = modelCoverage(r.company.symbol, r.company.assetType, {
    sector: r.evidence?.profile?.sector ?? r.company.sector,
    industry: r.evidence?.profile?.industry,
  });
  const sectorEarnings = [
    "financial",
    "insurance",
    "specialized-financial",
  ].includes(coverage.family);
  const eligibleEarnings =
    coverage.family === "operating-company" || sectorEarnings;
  const methods: Method[] = [];
  const reasons: string[] = [];
  let concentratedEarnings = false;
  let extrapolatedEarnings = false;
  const result = () => {
    const earnings = methods.find((m) => m.name === "Earnings model");
    const cashFlow = methods.find((m) => m.name === "Cash-flow proxy");
    const dislocated = !!(
      earnings &&
      cashFlow &&
      (earnings.values[1] / cashFlow.values[1] > 2.5 ||
        cashFlow.values[1] / earnings.values[1] > 2.5)
    );
    const calculated =
      dislocated && earnings
        ? earnings.values
        : methods.length
          ? [0, 1, 2].map(
              (i) =>
                methods.reduce((sum, m) => sum + m.values[i], 0) /
                methods.length,
            )
          : [];
    const cases = ordered(calculated) ? calculated : null;
    return {
      price,
      priceDate: reference?.asOf ?? null,
      priceBasis: reference?.basis ?? null,
      period: p?.end ?? null,
      currency: r.quote.currency,
      family: coverage.family,
      methods,
      primaryMethod: dislocated
        ? "Earnings model"
        : methods.length === 1
          ? methods[0].name
          : methods.length > 1
            ? "Combined present value"
            : null,
      cases,
      status:
        cases && price
          ? dislocated ||
            (sectorEarnings && !!earnings) ||
            concentratedEarnings ||
            extrapolatedEarnings ||
            outsideAtlasRange(cases[1], price)
            ? "High sensitivity"
            : cases[1] / price > 1.1
              ? "Undervalued"
              : cases[1] / price < 0.9
                ? "Overvalued"
                : "Near fair value"
          : "Model not established",
      upside: cases && price ? (cases[1] / price - 1) * 100 : null,
      reasons: dislocated
        ? [
            ...reasons,
            "Cash-flow and earnings estimates diverge materially: the dated earnings model is the primary reference; cash-flow is a stress sensitivity, not an equal-weight blend.",
          ]
        : reasons,
    };
  };
  if (
    !reference &&
    (preSplitClose || predatesSplit(r, Date.parse(r.quote.asOf ?? ""), now))
  ) {
    reasons.push("A post-split reference price is needed.");
    return result();
  }
  if (
    r.company.assetType !== "stock" ||
    !p ||
    !price ||
    p.currency !== r.quote.currency ||
    p.currency !== r.company.currency ||
    now - Date.parse(p.end) > 550 * 86400000
  ) {
    reasons.push(
      "A matching current close and dated company financials are required.",
    );
    return result();
  }
  const lastSplit = r.evidence?.lastSplitDate;
  const split = lastSplit && lastSplit <= day ? lastSplit : null;
  const listing = listingReconciliation(r);
  if (
    listing.status === "conflicting" ||
    [
      "revenue",
      "netIncome",
      "operatingCashFlow",
      "capex",
      "weightedShares",
      "shares",
    ].some(
      (m) =>
        metricEvidence(r, [m as Parameters<typeof metricEvidence>[1][number]])
          .status === "Conflicting",
    )
  ) {
    reasons.push(
      "Reported financial or share observations conflict. Model withheld until reconciled.",
    );
    return result();
  }
  const revenueGrowth =
    positive(p.revenue) &&
    positive(q?.revenue) &&
    q?.currency === p.currency &&
    q.basis === p.basis
      ? p.revenue / q.revenue - 1
      : null;
  // A split changes the share denominator, even when cash totals are current.
  const share = reportedCashPerShare(
    split
      ? {
          ...r,
          facts: r.facts.filter((f) => f.metric !== "shares" || f.end >= split),
        }
      : r,
    p,
    now,
  );
  const weighted = !split || p.end >= split ? p.weightedShares : null;
  const cashPerShare =
    share.cash ??
    (!r.company.foreignListing && positive(weighted) && positive(p.fcf)
      ? p.fcf / weighted
      : null) ??
    (!r.company.foreignListing &&
    listing.status === "available" &&
    r.evidence?.reportedShareObservation?.sourceField !==
      "outstandingShares.quarterly.weightedDilutedProxy" &&
    positive(listing.shares) &&
    positive(p.fcf) &&
    listing.sharesAsOf &&
    (!split || listing.sharesAsOf >= split) &&
    now - Date.parse(listing.sharesAsOf) <= 120 * 86400000
      ? p.fcf / listing.shares
      : null);
  const denominator =
    share.cash != null
      ? r.evidence?.source === "EODHD"
        ? "reported balance-sheet share proxy"
        : "reported ordinary shares"
      : positive(weighted)
        ? "period-average diluted shares (proxy)"
        : "dated listing share bridge";

  const observedDilution =
    positive(weighted) &&
    positive(q?.weightedShares) &&
    (!split || q.end >= split)
      ? Math.max(0, weighted / q.weightedShares - 1)
      : null;
  const dilution = observedDilution ?? 0.01;
  const cashGrowth =
    positive(p.fcf) && positive(q?.fcf) ? p.fcf / q.fcf - 1 : null;
  // Separate valuation policy from Pace. Avoid automatic DCF for capital-intensive
  // buildout, pre-revenue ventures, banks, REITs or unmatched listing bases.
  if (
    coverage.family === "operating-company" &&
    positive(cashPerShare) &&
    positive(p.fcf) &&
    positive(q?.fcf) &&
    revenueGrowth !== null &&
    revenueGrowth <= 0.4 &&
    positive(p.netIncome) &&
    dilution <= 0.15
  ) {
    const growth = clamp(
      (revenueGrowth + clamp(cashGrowth ?? revenueGrowth, -0.25, 0.35)) / 2,
      -0.25,
      0.25,
    );
    const annualCash = cashPerShare;
    const values = [
      atlasDiscountedCashValue(
        annualCash * 0.85,
        clamp(growth - 0.08, -0.4, 0.15),
        0.13,
        0.015,
        Math.min(0.2, dilution + 0.02),
      ),
      atlasDiscountedCashValue(annualCash, growth, 0.1, 0.025, dilution),
      atlasDiscountedCashValue(
        annualCash,
        clamp(growth + 0.07, -0.2, 0.32),
        0.09,
        0.03,
        dilution,
      ),
    ].map((n) => n ?? NaN);
    if (ordered(values))
      methods.push({
        name: "Cash-flow proxy",
        values,
        basis: "present-value",
        inputs: `Trailing cash/share ${annualCash.toFixed(2)} (${denominator}); base initial growth ${(growth * 100).toFixed(1)}%; 10-year fade; assumed discount 13% / 10% / 9%; terminal growth 1.5% / 2.5% / 3%; ${observedDilution === null ? "assumed" : "observed"} base dilution ${(dilution * 100).toFixed(1)}%.`,
      });
  }
  const dated = Date.parse(
    r.evidence?.estimateObservation?.observedAt ?? r.evidence?.updatedAt ?? "",
  );
  const history = settledPriceBars(r, now);
  // An observed historic earnings range is independent of today's price. The
  // multiple sample is taken only from same-currency reported statement periods.
  const providerMultiples = historicalProviderEarningsMultiples(r, day);
  const multiples =
    r.evidence?.source === "EODHD"
      ? providerMultiples
      : datedEarningsMultiples(
          split ? rows.filter((x) => x.end >= split) : rows,
          p,
          history,
          day,
        );
  const integrity = annualForecastIntegrity(r.evidence?.estimates ?? []);
  // Select the nearest fiscal year *before* validating EPS. Searching for
  // the first profitable year instead biases loss/recovery cases upward.
  const eligibleDate = (date: string) => {
    const days = (Date.parse(date) - now) / 86400000;
    return days >= 90 && days <= 4 * 365.25;
  };
  const forecast = integrity.rows.find(
    (x) => x.currency === p.currency && x.eps != null && eligibleDate(x.date),
  );
  const nearerConflict =
    forecast &&
    integrity.conflicts.some((key) => {
      const [end, currency] = key.split("|");
      return (
        currency === p.currency && end < forecast.date && eligibleDate(end)
      );
    });
  const fiscal = /^FY(\d{4})$/i.exec(forecast?.period ?? "");
  const validRange =
    forecast &&
    positive(forecast.eps) &&
    (forecast.epsLow == null ||
      (positive(forecast.epsLow) && forecast.epsLow <= forecast.eps)) &&
    (forecast.epsHigh == null ||
      (positive(forecast.epsHigh) && forecast.epsHigh >= forecast.eps));
  const validPeriod =
    forecast &&
    (!fiscal ||
      Math.abs(Number(fiscal[1]) - Number(forecast.date.slice(0, 4))) <= 1);
  if (forecast && eligibleEarnings) {
    if (!validRange)
      reasons.push(
        "The nearest annual earnings range includes a loss or inconsistent estimates.",
      );
    else if (!validPeriod)
      reasons.push("The forecast year and fiscal end disagree.");
    else if (split && dated < Date.parse(split))
      reasons.push("The latest EPS forecast predates a stock split.");
    else if (multiples.length < 4)
      reasons.push(
        "The earnings model needs four distinct post-report P/E observations on a comparable share basis after any trailing loss.",
      );
  }
  if (
    eligibleEarnings &&
    !r.company.foreignListing &&
    // Alternate annual EPS lacks a comparable accounting-basis tag. Keep
    // those estimates for conditional cases, outside the entry decision.
    r.evidence?.estimateObservation?.source !==
      "SentiSense analyst estimates" &&
    multiples.length >= 4 &&
    forecast &&
    validPeriod &&
    !nearerConflict &&
    Number.isInteger(forecast.analysts) &&
    (forecast.analysts ?? 0) >= 3 &&
    validRange &&
    positive(forecast.eps) &&
    Number.isFinite(dated) &&
    (!split || dated >= Date.parse(split)) &&
    dated <= now + 60000 &&
    now - dated <= 120 * 86400000
  ) {
    const years = Math.max(
      90 / 365.25,
      (Date.parse(forecast.date) - now) / (365.25 * 86400000),
    );
    const latestEPS = multiples.at(-1)!.eps;
    const regime = earningsRegimeMultiples(multiples, forecast.eps, latestEPS);
    extrapolatedEarnings =
      forecast.eps / latestEPS > 2.5 || forecast.eps / latestEPS < 0.4;
    if (extrapolatedEarnings)
      reasons.push(
        "Forecast earnings differ materially from the latest comparable trailing earnings. Check the earnings bridge before relying on this valuation for entry.",
      );
    const { pe } = regime;
    concentratedEarnings = regime.weighted && regime.effectiveSampleSize < 2.5;
    if (concentratedEarnings)
      reasons.push(
        "The historical earnings-regime weights are concentrated; the earnings case is informative but not a high-confidence entry signal.",
      );
    const low = forecast.epsLow ?? forecast.eps * 0.8;
    const high = forecast.epsHigh ?? forecast.eps * 1.2;
    const stresses = [
      forecast.epsLow == null && "low −20%",
      forecast.epsHigh == null && "high +20%",
    ].filter(Boolean);
    const values = [
      (low * pe[0]) / 1.13 ** years,
      (forecast.eps * pe[1]) / 1.1 ** years,
      (high * pe[2]) / 1.09 ** years,
    ];
    if (ordered(values)) {
      if (sectorEarnings)
        reasons.push(
          "Sector earnings sensitivity: capital, credit and reserve requirements are not modeled; not an entry valuation. Consolidated cash flow is excluded.",
        );
      methods.push({
        name: "Earnings model",
        values,
        basis: "present-value",
        inputs: `FY ending ${forecast.date} · EPS ${low.toFixed(2)} / ${forecast.eps.toFixed(2)} / ${high.toFixed(2)}.${stresses.length ? " Missing bounds use stress assumptions (" + stresses.join(", ") + ")." : ""} Applies the 25th, 50th and 75th ${regime.weighted ? "earnings-regime weighted" : "unweighted"} percentiles of ${multiples.length} post-report historical P/E observations (${multiples[0].priceDate} to ${multiples.at(-1)!.priceDate}) to forecast EPS. ${regime.weighted ? "Reported EPS similarity weights; effective sample " + regime.effectiveSampleSize.toFixed(1) + ". " : ""}Trailing P/E ${pe.map((x) => x.toFixed(1)).join(" / ")}×. Discount rates 13% / 10% / 9%.`,
      });
    }
  }
  if (integrity.conflicts.some((key) => key.endsWith("|" + p.currency)))
    reasons.push(
      "Conflicting annual forecast periods were withheld pending source reconciliation.",
    );
  if (!methods.length)
    reasons.push(
      coverage.family === "infrastructure"
        ? "Capacity, complete capex and financing assumptions must reconcile before an automatic present-value model can be published. Analyst forecasts remain separate."
        : "The available cash-flow and historic earnings evidence does not qualify for an independent model. Analyst estimates and an assumption-driven calculator remain available.",
    );
  if (methods.length > 1)
    reasons.push(
      "When the methods agree within 2.5×, their present values receive equal weight; wider disagreement uses the dated earnings reference and exposes the cash-flow stress case. This is an uncalibrated model policy, not a forecast guarantee.",
    );
  return result();
}

/** In source-level audits, components must be mutually exclusive outflows.
 * Never sum a reported all-in capex subtotal with its constituent lines. */
export function reconcileCapex(
  operatingCash: number,
  exclusiveOutflows: number[],
) {
  if (
    !finite(operatingCash) ||
    !exclusiveOutflows.length ||
    !exclusiveOutflows.every(finite)
  )
    return null;
  const capex = exclusiveOutflows.reduce((s, v) => s + Math.abs(v), 0);
  const fcf = operatingCash - capex;
  return finite(capex) && finite(fcf) ? { capex, fcf } : null;
}

const cachedAtlas = evidenceMemo<ReturnType<typeof computeAtlasV2>>();
export function atlasV2(r: Research) {
  return cachedAtlas(r, r.priceObservedAt ?? r.retrievedAt, () =>
    computeAtlasV2(r),
  );
}
