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
  firstYearGrowth = initialGrowth,
): number | null {
  if (
    ![
      cashPerShare,
      initialGrowth,
      discount,
      terminalGrowth,
      dilution,
      firstYearGrowth,
    ].every(finite) ||
    cashPerShare <= 0 ||
    firstYearGrowth <= -1 ||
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
      year === 1
        ? firstYearGrowth
        : initialGrowth + ((terminalGrowth - initialGrowth) * (year - 1)) / 9;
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
    if (positive(multiple))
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
// Settled bars are ordered. A binary search avoids rescanning the
// entire multi-year history for every dated filing on every stock.
function afterFiling(history: Research["history"], filed: string) {
  let lo = 0,
    hi = history.length;
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (history[mid].time <= filed) lo = mid + 1;
    else hi = mid;
  }
  return history[lo];
}
/** Use dated earnings history on the provider's reported basis.
 * Four consecutive reported quarters, each with a dated report. The next
 * settled close after the last report is the historical observation.
 * If the provider indicates a split, conservatively discard pre-split EPS.
 */
export function historicalProviderEarningsMultiples(
  r: Research,
  day: string,
  history = settledPriceBars(r, Date.parse(r.priceObservedAt ?? r.retrievedAt)),
) {
  const split = r.evidence?.lastSplitDate;
  const unique = new Map<
    string,
    NonNullable<Research["evidence"]>["earnings"][number]
  >();
  const conflicted = new Set<string>();
  for (const raw of r.evidence?.earnings ?? []) {
    let row = raw;
    // A reporting week can end before a provider's standardized month end.
    // Only an actual, same-period filing can establish later availability.
    // Do not move prices earlier, change EPS or infer a filing by adding days.
    if (
      raw.period > raw.date &&
      Date.parse(raw.period) - Date.parse(raw.date) <= 7 * 86400000
    ) {
      const filing = r.facts
        ?.filter(
          (f) =>
            f.scope === "quarterly" &&
            f.end === raw.period &&
            f.currency === r.quote.currency &&
            f.id.startsWith(
              "eodhd:" + r.company.symbol + ":Income_Statement:quarterly:",
            ) &&
            f.filed >= raw.period &&
            f.filed < day &&
            Number.isFinite(Date.parse(f.filed)),
        )
        .map((f) => f.filed)
        .sort()
        .at(-1);
      if (filing) row = { ...raw, date: filing };
    }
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
    const bar = afterFiling(history, filed);
    if (
      !bar ||
      bar.time > day ||
      Date.parse(bar.time) - Date.parse(filed) > 10 * 86400000
    )
      continue;
    // Restatements can release several windows on the same day. Only the
    // newest trailing year was priced at that close.
    while (out.length && out.at(-1)!.priceDate >= bar.time) out.pop();
    const multiple = bar.close / eps;
    // Do not censor the latest reported EPS because the price implies a high
    // or low multiple. Keep the real observation, bound its influence during
    // the fit and flag unusual levels separately at the decision gate.
    if (positive(multiple))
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

// Input rows run from oldest to newest. Normalize EPS and multiple as a
// pair, so a trough multiple isn't blindly applied to peak projected EPS.
// No current quote, analyst price target, ticker or direction enters the fit.
export function cycleAdjustedMultiples(
  rows: { multiple: number; eps: number }[],
  forecast: number,
  basis: "earnings" | "sales" = "earnings",
  years = 1,
) {
  if (
    !positive(years) ||
    rows.length < 4 ||
    !positive(forecast) ||
    rows.some((x) => !positive(x.eps) || !positive(x.multiple))
  )
    return null;
  const median = quantile(
    rows.slice(-8).map((x) => x.eps),
    0.5,
  );
  const shift = Math.max(forecast / median, median / forecast);
  const normalization = 0.5 * clamp((shift - 1.25) / 0.75, 0, 1);
  // Separate the earnings level already reported from the forecast change.
  // Pair historical multiples with a geometric blend of the contemporaneous
  // and latest denominator. A single low EPS cannot dominate through a huge P/E.
  const latest = rows.at(-1)!.eps;
  const logs = rows.map(
    (x) =>
      Math.log(x.multiple) +
      0.5 * Math.log(x.eps / latest) +
      normalization * Math.log(latest / forecast),
  );
  if (!logs.every(Number.isFinite)) return null;
  const recent = logs.slice(-8);
  const pivot = quantile(recent, 0.5);
  const mad = quantile(
    recent.map((v) => Math.abs(v - pivot)),
    0.5,
  );
  // Bound isolated observations, never clamp price targets or model upside.
  // A nonzero tolerance preserves small changes when a sample has many ties.
  const radius = 2.5 * Math.max(Math.log(1.1), 1.4826 * mad);
  const robust = logs.map((v) => clamp(v, pivot - radius, pivot + radius));
  const weights = rows.map((_, i) => 0.5 ** ((rows.length - i - 1) / 1.5));
  const sum = weights.reduce((a, b) => a + b, 0);
  const mean = (values: number[]) =>
    values.reduce((a, b, i) => a + b * weights[i], 0) / sum;
  const historical = mean(robust);
  // Preserve historical spread independently of the persistence estimate.
  const sigma = Math.sqrt(mean(robust.map((v) => (v - historical) ** 2)));
  // Pre-2026 earnings observations support a persistence blend. Its influence
  // declines outside the robust band. Sales has no corresponding calibration.
  const persistenceLimit = 1 - 0.25 * clamp((years - 0.25) / 0.75, 0, 1);
  const persistence =
    basis === "earnings"
      ? (persistenceLimit * radius) /
        Math.max(radius, Math.abs(logs.at(-1)! - pivot))
      : 0;
  const center = historical + persistence * (robust.at(-1)! - historical);
  const clipped = robust.filter((v, i) => v !== logs[i]).length;
  const latestOutlier = robust.at(-1) !== logs.at(-1);
  const pe = [-1, 0, 1].map((sign) => Math.exp(center + sign * sigma));
  if (!ordered(pe)) return null;
  return {
    pe,
    clipped,
    persistence,
    latestOutlier,
    normalization,
    shift,
    sigma,
    effectiveSampleSize: sum ** 2 / weights.reduce((s, w) => s + w * w, 0),
  };
}
type Forecast = ReturnType<typeof annualForecastIntegrity>["rows"][number];
// Same-listing price/sales is a relative scenario. Restrict to operating
// companies with dated, matching period-end shares and four-quarter sales.
export function salesScenario(
  r: Research,
  forecast: Forecast,
  history: Research["history"],
  day: string,
  split: string | null,
  now: number,
): Method | null {
  const years = (Date.parse(forecast.date) - now) / (365.25 * 86400000);
  const { revenueLow: lo, revenue: mid, revenueHigh: hi } = forecast;
  if (
    r.evidence?.source !== "EODHD" ||
    r.company.foreignListing ||
    forecast.currency !== "USD" ||
    r.quote.currency !== "USD" ||
    !positive(years) ||
    years > 1.5 ||
    years < 90 / 365.25 ||
    !Number.isInteger(forecast.revenueAnalysts) ||
    (forecast.revenueAnalysts ?? 0) < 3 ||
    !positive(lo) ||
    !positive(mid) ||
    !positive(hi) ||
    lo > mid ||
    mid > hi
  )
    return null;
  const rev = new Map<string, { value: number; filed: string }>(),
    shares = new Map<string, { value: number; filed: string }>();
  const invalid = new Set<string>();
  for (const x of r.facts) {
    const map =
      // Keep the quarterly balance sheet series throughout. The separate
      // annual series can carry a different denominator for the same FY.
      x.metric === "shares" &&
      x.scope === "instant" &&
      x.unit === "shares" &&
      x.id.includes(":Balance_Sheet:quarterly:")
        ? shares
        : x.metric === "revenue" &&
            x.scope === "quarterly" &&
            x.currency === "USD" &&
            x.unit === "USD"
          ? rev
          : null;
    if (
      !map ||
      !x.filed ||
      !(Date.parse(x.filed) > Date.parse(x.end)) ||
      x.filed > day
    )
      continue;
    const previous = map.get(x.end);
    if (!positive(x.value) || (previous && previous.value !== x.value)) {
      invalid.add(x.end);
      continue;
    }
    if (!previous || x.filed > previous.filed)
      map.set(x.end, { value: x.value, filed: x.filed });
  }
  const ends = [...rev.keys()].sort(),
    latest = ends.at(-1);
  if (
    !latest ||
    now - Date.parse(latest) > 180 * 86400000 ||
    invalid.has(latest)
  )
    return null;
  const observations: {
    multiple: number;
    eps: number;
    end: string;
    shares: number;
    date: string;
  }[] = [];
  for (let i = 3; i < ends.length; i++) {
    const end = ends[i],
      s = shares.get(end),
      window = ends.slice(i - 3, i + 1);
    if (
      !s ||
      (split && end < split) ||
      window.some((d, j) => {
        const delta = (Date.parse(d) - Date.parse(window[j - 1])) / 86400000;
        return invalid.has(d) || (j > 0 && (delta < 65 || delta > 115));
      })
    )
      continue;
    const filed = [s.filed, ...window.map((d) => rev.get(d)!.filed)]
      .sort()
      .at(-1)!;
    const bar = afterFiling(history, filed);
    if (
      !bar ||
      bar.time >= day ||
      !positive(bar.close) ||
      Date.parse(bar.time) - Date.parse(filed) > 10 * 86400000
    )
      continue;
    const sales = window.reduce((a, d) => a + rev.get(d)!.value, 0);
    const perShare = sales / s.value;
    while (observations.length && observations.at(-1)!.date >= bar.time)
      observations.pop();
    observations.push({
      multiple: bar.close / perShare,
      eps: perShare,
      end,
      shares: s.value,
      date: bar.time,
    });
  }
  const rows = observations.slice(-12),
    last = rows.at(-1),
    prior = rows.at(-5);
  if (
    !last ||
    last.end !== latest ||
    rows.length < 4 ||
    rows.some(
      (x, j) =>
        j > 0 &&
        Date.parse(x.end) - Date.parse(rows[j - 1].end) > 115 * 86400000,
    )
  )
    return null;
  const dilution = prior ? Math.max(0, last.shares / prior.shares - 1) : 0;
  if (
    dilution > 0.25 ||
    rows.some(
      (x, i) => i > 0 && Math.abs(x.shares / rows[i - 1].shares - 1) > 0.2,
    )
  )
    return null;
  const sharesAtEnd = last.shares * (1 + dilution) ** years;
  const forecastSales = mid / sharesAtEnd;
  if (forecastSales > last.eps * 2 || forecastSales < last.eps * 0.5)
    return null;
  const fit = cycleAdjustedMultiples(rows, forecastSales, "sales");
  if (!fit) return null;
  const values = [lo, mid, hi].map(
    (sales, j) =>
      ((sales / sharesAtEnd) * fit.pe[j]) / [1.13, 1.1, 1.09][j] ** years,
  );
  if (!ordered(values)) return null;
  return {
    name: "Sales model",
    values,
    basis: "present-value",
    inputs: `FY ending ${forecast.date} · Low, mean and high revenue per projected share $${[lo, mid, hi].map((v) => (v / sharesAtEnd).toFixed(2)).join(" / $")}. ${rows.length} post-filing price/sales observations (${rows[0].date} to ${last.date}). Modeled P/S ${fit.pe.map((v) => v.toFixed(2)).join(" / ")}×. Quarterly balance-sheet share basis. Robust geometric fit, 1.5-report half-life, ${fit.clipped} outliers limited. Annual share growth ${(100 * dilution).toFixed(1)}%. Discount rates 13% / 10% / 9%. Relative sales sensitivity excludes a financing forecast.`,
  };
}

/** A step above the ordinary growth cap needs both historical and forward
 * support. This is a ceiling on the exceptional year only. Revenue estimates
 * are not substituted for cash flows or assumed to extend for ten years. */
export function forwardSalesGrowth(r: Research, currency: string, now: number) {
  const evidence = r.evidence;
  if (
    !evidence ||
    evidence.source !== "EODHD" ||
    evidence.estimateObservation?.source === "SentiSense analyst estimates"
  )
    return null;
  const observed = Date.parse(
    evidence.estimateObservation?.observedAt ?? evidence.updatedAt ?? "",
  );
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(observed) ||
    observed > now ||
    now - observed > 120 * 86400000
  )
    return null;
  const series = annualForecastIntegrity(evidence.estimates ?? []);
  if (
    series.conflicts.some(
      (key) =>
        key.endsWith("|" + currency) &&
        Date.parse(key.split("|")[0]) >= now - 86400000,
    )
  )
    return null;
  const [a, b] = series.rows.filter(
    (x) => x.currency === currency && Date.parse(x.date) >= now - 86400000,
  );
  const usable = (x: Forecast | undefined) =>
    x &&
    positive(x.revenue) &&
    Number.isInteger(x.revenueAnalysts) &&
    (x.revenueAnalysts ?? 0) >= 3 &&
    (x.revenueLow == null ||
      (positive(x.revenueLow) && x.revenueLow <= x.revenue)) &&
    (x.revenueHigh == null ||
      (positive(x.revenueHigh) && x.revenueHigh >= x.revenue));
  if (
    !usable(a) ||
    !usable(b) ||
    !positive(a.revenue) ||
    !positive(b.revenue) ||
    Date.parse(a.date) - now > 366 * 86400000
  )
    return null;
  const days = (Date.parse(b.date) - Date.parse(a.date)) / 86400000;
  if (days < 330 || days > 400) return null;
  const rate = b.revenue / a.revenue - 1;
  return finite(rate) ? { rate, start: a.date, end: b.date } : null;
}

function computeAtlasV2(r: Research) {
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt),
    day = new Date(Number.isFinite(now) ? now : 0).toISOString().slice(0, 10);
  const history = settledPriceBars(r, now);
  const close = history.at(-1);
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
    description: r.evidence?.profile?.description ?? r.company.description,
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
    const opposed = !!(
      earnings &&
      cashFlow &&
      price &&
      Math.min(earnings.values[1], cashFlow.values[1]) / price < 0.9 &&
      Math.max(earnings.values[1], cashFlow.values[1]) / price > 1.1
    );
    if (opposed)
      reasons.push(
        "Earnings and cash flow fall on opposite sides of the fair value band. Valuation cannot confirm entry.",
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
            opposed ||
            methods.some((m) => m.name === "Sales model") ||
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
      p && p.currency !== r.quote.currency
        ? "Reporting and quote currencies differ. A dated FX and listing conversion is needed."
        : "A matching current close and dated company financials are required.",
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
  // Fast growth alone should not discard observed free cash flow. For these
  // companies require a second eligible earnings method and two profitable,
  // cash-positive periods. Keep the same growth, dilution and divergence guards.
  let corroboratingCash: Method | null = null;
  const accelerated = revenueGrowth !== null && revenueGrowth > 0.4;
  // Separate valuation policy from Pace. Avoid automatic DCF for capital-intensive
  // buildout, pre-revenue ventures, banks, REITs or unmatched listing bases.
  if (
    coverage.family === "operating-company" &&
    positive(cashPerShare) &&
    positive(p.fcf) &&
    positive(q?.fcf) &&
    revenueGrowth !== null &&
    (!accelerated || positive(q?.netIncome)) &&
    positive(p.netIncome) &&
    dilution <= 0.15
  ) {
    // Hold the current margin constant. A one-year step above the normal
    // fade requires both sales and cash to have grown at least that fast.
    // An unusually strong first year never steepens years 2 through 10.
    const growth = clamp(revenueGrowth, -0.25, 0.25);
    const observedStep =
      positive(q?.netIncome) && cashGrowth !== null
        ? Math.max(growth, Math.min(0.5, revenueGrowth, cashGrowth))
        : growth;
    const outlook =
      observedStep > growth ? forwardSalesGrowth(r, p.currency, now) : null;
    const firstYear = outlook
      ? Math.max(growth, Math.min(observedStep, outlook.rate))
      : growth;
    const stepEvidence =
      observedStep > growth
        ? outlook
          ? ` Forward sales ${outlook.start} to ${outlook.end}: ${(100 * outlook.rate).toFixed(1)}%. Only corroborated growth above the normal cap enters year one.`
          : " No comparable forward sales pair. No extra year-one growth."
        : "";
    const annualCash = cashPerShare;
    const values = [
      atlasDiscountedCashValue(
        annualCash * 0.85,
        clamp(growth - 0.08, -0.4, 0.15),
        0.13,
        0.015,
        Math.min(0.2, dilution + 0.02),
      ),
      atlasDiscountedCashValue(
        annualCash,
        growth,
        0.1,
        0.025,
        dilution,
        firstYear,
      ),
      atlasDiscountedCashValue(
        annualCash,
        clamp(growth + 0.07, -0.2, 0.32),
        0.09,
        0.03,
        dilution,
        Math.max(-0.2, firstYear + 0.07),
      ),
    ].map((n) => n ?? NaN);
    if (ordered(values)) {
      const cashModel: Method = {
        name: "Cash-flow proxy",
        values,
        basis: "present-value",
        inputs: `Trailing cash/share ${annualCash.toFixed(2)} (${denominator}); year one ${(firstYear * 100).toFixed(1)}% growth, 10-year fade based on ${(growth * 100).toFixed(1)}% sales growth after limits; assumed discount 13% / 10% / 9%; terminal growth 1.5% / 2.5% / 3%; ${observedDilution === null ? "assumed" : "observed"} base dilution ${(dilution * 100).toFixed(1)}%.${stepEvidence}${accelerated ? " Fast revenue growth. Used only alongside dated earnings." : ""}`,
      };
      if (accelerated) corroboratingCash = cashModel;
      else methods.push(cashModel);
    }
  }
  const dated = Date.parse(
    r.evidence?.estimateObservation?.observedAt ?? r.evidence?.updatedAt ?? "",
  );
  // An observed historic earnings range is independent of today's price. The
  // multiple sample is taken only from same-currency reported statement periods.

  const multiples =
    r.evidence?.source === "EODHD"
      ? historicalProviderEarningsMultiples(r, day, history)
      : datedEarningsMultiples(
          split ? rows.filter((x) => x.end >= split) : rows,
          p,
          history,
          day,
        );
  const recentReport = multiples.at(-1);
  const outdated =
    r.evidence?.source === "EODHD" &&
    !!recentReport &&
    (now - Date.parse(recentReport.priceDate) > 185 * 86400000 ||
      (r.evidence.earnings ?? []).some(
        (q) =>
          q.period > recentReport.period &&
          q.date < day &&
          q.period <= day &&
          finite(q.actual),
      ));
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
    else if (outdated)
      reasons.push(
        "A current trailing earnings window with a matching post-report close is required.",
      );
    else if (multiples.length < 4)
      reasons.push(
        "The earnings model needs four distinct post-report P/E observations on a comparable share basis after any trailing loss. Available " +
          multiples.length +
          ".",
      );
  }
  if (
    eligibleEarnings &&
    !r.company.foreignListing &&
    // Alternate annual EPS lacks a comparable accounting-basis tag. Keep
    // those estimates for conditional cases, outside the entry decision.
    r.evidence?.estimateObservation?.source !==
      "SentiSense analyst estimates" &&
    !outdated &&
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
    const regime = cycleAdjustedMultiples(
      multiples,
      forecast.eps,
      "earnings",
      years,
    );
    if (!regime) {
      reasons.push("No comparable multiple range.");
      return result();
    }
    extrapolatedEarnings =
      forecast.eps / latestEPS > 2.5 ||
      forecast.eps / latestEPS < 0.4 ||
      regime.shift > 3;
    if (extrapolatedEarnings)
      reasons.push(
        "Forecast earnings differ materially from recent trailing earnings. Check the earnings bridge before relying on this valuation for entry.",
      );
    const { pe } = regime;
    concentratedEarnings =
      regime.effectiveSampleSize < 3.5 ||
      regime.sigma > Math.log(2) ||
      regime.latestOutlier ||
      multiples.at(-1)!.multiple < 3 ||
      multiples.at(-1)!.multiple > 100 ||
      multiples.filter((x) => x.multiple >= 3 && x.multiple <= 100).length < 4;
    if (concentratedEarnings)
      reasons.push(
        "The multiple sample is thin, widely dispersed or includes an unusual latest reading.",
      );
    const lowerInput = forecast.epsLow ?? forecast.eps * 0.8;
    const low =
      forecast.eps > latestEPS * 1.5
        ? Math.min(lowerInput, latestEPS)
        : lowerInput;
    const high = forecast.epsHigh ?? forecast.eps * 1.2;
    const stresses = [
      low < lowerInput
        ? "low stressed to trailing EPS"
        : forecast.epsLow == null && "low −20%",
      forecast.epsHigh == null && "high +20%",
    ].filter(Boolean);
    const values = [
      (low * pe[0]) / 1.13 ** years,
      (forecast.eps * pe[1]) / 1.1 ** years,
      (high * pe[2]) / 1.09 ** years,
    ];
    if (ordered(values)) {
      if (corroboratingCash) methods.push(corroboratingCash);
      if (sectorEarnings)
        reasons.push(
          "Sector earnings sensitivity: capital, credit and reserve requirements are not modeled; not an entry valuation. Consolidated cash flow is excluded.",
        );
      methods.push({
        name: "Earnings model",
        values,
        basis: "present-value",
        inputs: `FY ending ${forecast.date} · EPS ${low.toFixed(2)} / ${forecast.eps.toFixed(2)} / ${high.toFixed(2)}.${stresses.length ? " Scenario stress assumptions (" + stresses.join(", ") + ")." : ""} Uses ${multiples.length} post-report historical P/E observations (${multiples[0].priceDate} to ${multiples.at(-1)!.priceDate}). Latest trailing EPS ${latestEPS.toFixed(2)} on the report series. The diluted EPS in Financials can use a different accounting basis. 1.5-report half-life, historical effective sample ${regime.effectiveSampleSize.toFixed(1)}. Half of each historical EPS gap is normalized to the latest trailing year. Forecast adjustment ${(regime.normalization * 100).toFixed(0)}%. The latest adjusted post-report P/E receives a ${(regime.persistence * 100).toFixed(1)}% blend with the robust historical center in log space. Limited outliers ${regime.clipped}. Bear and bull use one historical log standard deviation either side. Modeled P/E ${pe.map((x) => x.toFixed(1)).join(" / ")}×. Discount rates 13% / 10% / 9%.`,
      });
    }
  }
  if (
    !methods.length &&
    coverage.family === "operating-company" &&
    r.evidence?.estimateObservation?.source !==
      "SentiSense analyst estimates" &&
    dated <= now + 60000 &&
    now - dated <= 120 * 86400000 &&
    (!split || dated >= Date.parse(split))
  ) {
    const sales = integrity.rows.find(
      (x) => x.currency === p.currency && eligibleDate(x.date),
    );
    if (
      sales &&
      !integrity.conflicts.some(
        (k) =>
          k.endsWith("|" + p.currency) &&
          eligibleDate(k.split("|")[0]) &&
          k.split("|")[0] <= sales.date,
      )
    ) {
      const candidate = salesScenario(r, sales, history, day, split, now);
      if (candidate) {
        methods.push(candidate);
        reasons.push(
          "Sales multiples are sensitive to margins and funding. Excluded from entry valuation.",
        );
      }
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
