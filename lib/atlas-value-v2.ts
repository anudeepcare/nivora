import { outsideAtlasRange } from "./atlas-publication.ts";
import { evidenceMemo } from "./evidence-memo.ts";
import type { Research, FinancialPeriod } from "./types";
import { annualRows, latestFinancialEvidence } from "./analysis.ts";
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
  discountTest?: Triple;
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

// A fixed bound on cash flow's influence preserves monotonicity. At the old
// 1/2.5 threshold, equal weights already moved the base down by 30%. Apply
// the same maximum movement in either direction. Nothing uses today's quote.
export function blendedPresentValue(earnings: number, cash: number) {
  if (!positive(earnings) || !positive(cash)) return NaN;
  const effectiveCash = clamp(cash, 0.4 * earnings, 1.6 * earnings);
  const sum = earnings + effectiveCash;
  return finite(sum) ? sum / 2 : earnings / 2 + effectiveCash / 2;
}
function combineMethods(
  methods: (Pick<Method, "values"> & { name?: string })[],
  amounts: number[],
) {
  const e = methods.findIndex((m) => m.name === "Earnings model");
  const c = methods.findIndex((m) => m.name === "Cash-flow proxy");
  return methods.length === 2 && e >= 0 && c >= 0
    ? blendedPresentValue(amounts[e], amounts[c])
    : amounts.reduce((sum, v) => sum + v, 0) / amounts.length;
}

// Compare forecasts with forecasts, never classify an earnings miss as
// incompatible data. A discrepancy can also reflect estimate revision timing.
export function earningsBasisCheck(r: Research, period: string, day: string) {
  const ev = r.evidence;
  const currency = r.quote.currency;
  if (
    ev?.source !== "EODHD" ||
    !realDay(period) ||
    !realDay(day) ||
    period >= day
  )
    return null;
  const stamp = Date.parse(
    ev.estimateObservation?.observedAt ?? ev.updatedAt ?? "",
  );
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt);
  if (
    !finite(now) ||
    !finite(stamp) ||
    stamp > now ||
    now - stamp > 120 * 86400000 ||
    ev.estimateObservation?.source === "SentiSense analyst estimates"
  )
    return null;
  const rows = (ev.earnings ?? []).filter(
    (x) =>
      x.period <= period &&
      finite(x.actual) &&
      (x.currency ?? ev.reportingCurrency) === currency &&
      earningsAvailability(r, x, day) &&
      (!ev.lastSplitDate ||
        ev.lastSplitDate > day ||
        x.period >= ev.lastSplitDate),
  );
  const periods = [...new Set(rows.map((x) => x.period))].sort().slice(-4);
  if (
    periods.length !== 4 ||
    periods.at(-1) !== period ||
    periods.some((p, i) => {
      if (!i) return false;
      const delta = (Date.parse(p) - Date.parse(periods[i - 1])) / 86400000;
      return delta < 65 || delta > 115;
    })
  )
    return null;
  let compared = 0,
    outside = 0,
    alignedMisses = 0;
  for (const p of periods) {
    const history = rows.filter((y) => y.period === p);
    const trends = (ev.estimates ?? []).filter(
      (y) =>
        y.date === p &&
        /^quarterly$/i.test(y.frequency) &&
        y.currency === currency,
    );
    if (history.length !== 1 || trends.length !== 1) continue;
    const { estimate, actual } = history[0];
    const { epsLow: low, epsHigh: high, eps } = trends[0];
    if (
      !finite(actual) ||
      !finite(estimate) ||
      !finite(low) ||
      !finite(high) ||
      !finite(eps) ||
      low > eps ||
      eps > high
    )
      continue;
    compared++;
    // Allow half a cent of rounding between the two estimate feeds.
    const below = estimate < low - 0.00500001,
      above = estimate > high + 0.00500001;
    if (below || above) {
      outside++;
      if (
        (below && actual < low - 0.00500001) ||
        (above && actual > high + 0.00500001)
      )
        alignedMisses++;
    }
  }
  return { compared, outside, review: outside >= 2 || alignedMisses > 0 };
}

// Optimistic multiple at the forecast fiscal end for uncertain EPS bases.
// A unit of EPS is treated as wholly distributable even during growth. Five
// years at an upper sales path then five years fading to stable growth.
// It is a plausibility check, not another independent model or a price cap.
export function earningsSupport(recent: number, upper: number) {
  if (!finite(recent) || !finite(upper) || recent <= -1 || upper <= -1)
    return null;
  const terminal = 0.03,
    rate = 0.09;
  const growth = clamp(Math.max(recent, upper), terminal, 0.25);
  let cash = 1,
    pv = 0;
  for (let year = 1; year <= 10; year++) {
    const g = growth + ((terminal - growth) * Math.max(0, year - 5)) / 5;
    cash *= (1 + g) / (1 + rate);
    pv += cash;
  }
  return { growth, multiple: pv + (cash * (1 + terminal)) / (rate - terminal) };
}

/** Reprice the same base assumptions at 9%, 10% and 11%. The band is
 * ordered by increasing discount rate. No case or market price is a target. */
export function rateSensitivity(
  methods: (Pick<Method, "discountTest" | "values"> & { name?: string })[],
  price: number | null,
) {
  if (
    !methods.length ||
    !methods.every(
      (m) =>
        m.discountTest &&
        m.discountTest[1] === m.values[1] &&
        ordered([...m.discountTest].reverse()),
    )
  )
    return;
  const [at9, at10, at11] = [0, 1, 2].map((i) =>
    combineMethods(
      methods,
      methods.map((m) => m.discountTest![i]),
    ),
  );
  if (!ordered([at11, at10, at9])) return;
  const changesSide =
    positive(price) && at11 <= price && price <= at9 && at9 > at11;
  const fragile =
    changesSide &&
    positive(price) &&
    (at10 / price > 1.1 || at10 / price < 0.9);
  return { at9, at10, at11, changesSide, fragile };
}
function multipleTest(future: number, years: number, base: number): Triple {
  return [future / 1.09 ** years, base, future / 1.11 ** years];
}

/** Half-life of one year for the transitory component, normalized to the
 * same endpoint as the ten-year growth fade. A constant path is unchanged.
 * The steady-state rate is an assumption, never an observed terminal fact. */
export function netIssuancePath(initial: number, stable: number, year: number) {
  if (
    !finite(initial) ||
    !finite(stable) ||
    initial < 0 ||
    stable < 0 ||
    stable > initial ||
    !Number.isInteger(year) ||
    year < 1
  )
    return NaN;
  if (year >= 10) return stable;
  const remaining = (2 ** (1 - year) - 2 ** -9) / (1 - 2 ** -9);
  return stable + (initial - stable) * remaining;
}

/** Convert an equity-paid operating expense into equivalent cash pay, on
 * the same share basis. A capital-spending fade applies only to pre-stock-pay
 * FCF, not the employee cost that tracks sales. Do not combine this path with
 * a deduction for the same awards in projected net share issuance. */
export function economicCashFlow(
  grossPerShare: number,
  compensationToCash: number,
  grossMarginRatio: number,
  matureCompensationToCash = compensationToCash,
) {
  if (
    !positive(grossPerShare) ||
    !finite(compensationToCash) ||
    compensationToCash < 0 ||
    compensationToCash >= 1 ||
    !positive(grossMarginRatio) ||
    !finite(matureCompensationToCash) ||
    matureCompensationToCash < 0 ||
    grossMarginRatio <= matureCompensationToCash
  )
    return null;
  const cashPerShare = grossPerShare * (1 - compensationToCash);
  const marginRatio =
    (grossMarginRatio - matureCompensationToCash) / (1 - compensationToCash);
  return positive(cashPerShare) && positive(marginRatio)
    ? { cashPerShare, marginRatio }
    : null;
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
  matureMarginRatio = 1,
  advance = 0,
  stableDilution = dilution,
): number | null {
  if (
    ![
      cashPerShare,
      initialGrowth,
      discount,
      terminalGrowth,
      dilution,
      firstYearGrowth,
      matureMarginRatio,
      stableDilution,
    ].every(finite) ||
    cashPerShare <= 0 ||
    matureMarginRatio <= 0 ||
    (advance !== 0 && advance !== 0.5) ||
    firstYearGrowth <= -1 ||
    initialGrowth <= -1 ||
    terminalGrowth <= -1 ||
    discount <= 0 ||
    dilution < 0 ||
    stableDilution < 0 ||
    stableDilution > dilution ||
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
    // The first-year observation is preserved. Transitory net issuance
    // decays toward a stable rate; reach that rate in year ten.
    cash *=
      (1 + growth) / (1 + netIssuancePath(dilution, stableDilution, year));
    // Cash is still expressed at the starting margin. Apply the annual
    // level once, without compounding margin changes into sales growth.
    const shareOfFade = (year - 1) / 9;
    present +=
      (cash * (1 + shareOfFade * (matureMarginRatio - 1))) /
      (1 + discount) ** year;
  }
  const g = (1 + terminalGrowth) / (1 + stableDilution) - 1;
  if (discount <= g) return null;
  const value =
    present +
    (cash * matureMarginRatio * (1 + g)) /
      (discount - g) /
      (1 + discount) ** 10;
  const adjusted = value * (1 + discount) ** advance;
  return positive(adjusted) ? adjusted : null;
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

const realDay = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  finite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;

// Some feeds use the period end as a placeholder for the release date.
// A later issuer-matched filing can establish availability. Never backdate.
export function earningsAvailability(
  r: Research,
  row: { period: string; date: string },
  day: string,
) {
  if (!realDay(row.period) || !realDay(row.date) || row.date >= day)
    return null;
  if (row.date > row.period) return row.date;
  if (Date.parse(row.period) - Date.parse(row.date) > 7 * 86400000) return null;
  return (
    r.facts
      ?.filter(
        (f) =>
          f.scope === "quarterly" &&
          f.end === row.period &&
          f.currency === r.quote.currency &&
          f.id.startsWith(
            "eodhd:" + r.company.symbol + ":Income_Statement:quarterly:",
          ) &&
          realDay(f.filed) &&
          f.filed > row.period &&
          f.filed < day,
      )
      .map((f) => f.filed)
      .sort()
      .at(-1) ?? null
  );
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
    const date = earningsAvailability(r, raw, day);
    if (
      !date ||
      (split && raw.period < split && split <= day) ||
      (raw.currency ?? r.evidence?.reportingCurrency) !== r.quote.currency ||
      !finite(raw.actual)
    )
      continue;
    const row = { ...raw, date };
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
    const span =
      (Date.parse(last.period) - Date.parse(window[0].period)) / 86400000;
    if (
      span < 240 ||
      span > 300 ||
      window.some(
        (x, j) =>
          j > 0 &&
          (Date.parse(x.period) - Date.parse(window[j - 1].period) <
            65 * 86400000 ||
            Date.parse(x.period) - Date.parse(window[j - 1].period) >
              115 * 86400000),
      )
    ) {
      // A missing or conflicting quarter breaks continuity just like a loss.
      out.length = 0;
      continue;
    }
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

// Keep historical regime shifts independent of forecast revisions. Between
// 1.25x and 2x, interpolate the log adjustment, not the exponent. That keeps
// forecast × fitted multiple increasing even when latest EPS is far from the
// median. Above 2x use the geometric midpoint, symmetrically for declines.
function forecastNormalization(
  forecast: number,
  latest: number,
  median: number,
) {
  const regime = Math.max(latest / median, median / latest);
  const historical = 0.5 * clamp((regime - 1.25) / 0.75, 0, 1);
  const distance = Math.abs(Math.log(forecast / latest));
  const start = Math.log(1.25);
  const end = Math.log(2);
  if (distance <= start) return historical;
  if (distance >= end) return 0.5;
  const adjustment = (0.5 * end * (distance - start)) / (end - start);
  return Math.max(historical, adjustment / distance);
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
  // Separate the earnings level already reported from the forecast change.
  // Pair historical multiples with a geometric blend of the contemporaneous
  // and latest denominator. A single low EPS cannot dominate through a huge P/E.
  const latest = rows.at(-1)!.eps;
  const normalization = forecastNormalization(forecast, latest, median);
  // The forecast adjustment is common to all observations. Apply it once,
  // after fitting, so revisions cannot change outliers or historical weights.
  const logs = rows.map(
    (x) => Math.log(x.multiple) + 0.5 * Math.log(x.eps / latest),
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
  const center =
    historical +
    persistence * (robust.at(-1)! - historical) +
    normalization * Math.log(latest / forecast);
  // Distinguish historical depth from concentration after persistence.
  const finalWeights = weights.map(
    (w, i) =>
      ((1 - persistence) * w) / sum +
      (i === weights.length - 1 ? persistence : 0),
  );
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
    finalEffectiveSampleSize: 1 / finalWeights.reduce((s, w) => s + w * w, 0),
    latestWeight: finalWeights.at(-1)!,
  };
}
type Forecast = ReturnType<typeof annualForecastIntegrity>["rows"][number];
// Same-listing price/sales is a relative scenario. Restrict to operating
// companies with dated, matching period-end shares and four-quarter sales.
// Discount on the same calendar basis as the displayed daily reference.
// Keep the actual observation time for reporting availability and stale data.
export function valuationDay(asOf: string | undefined, now: number) {
  const day = asOf?.slice(0, 10);
  return day && realDay(day) && Date.parse(day) <= now
    ? Date.parse(day)
    : Math.floor(now / 86400000) * 86400000;
}
export function methodsDisagree(cash: number, earnings: number) {
  return (
    positive(cash) &&
    positive(earnings) &&
    Math.max(cash, earnings) > 1.6 * Math.min(cash, earnings)
  );
}
export function salesScenario(
  r: Research,
  forecast: Forecast,
  history: Research["history"],
  day: string,
  split: string | null,
  now: number,
  discountFrom = now,
): Method | null {
  const years =
    (Date.parse(forecast.date) - discountFrom) / (365.25 * 86400000);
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
  // The share count is a period-end observation. Advancing the valuation
  // clock alone must not erase dilution between that date and today.
  const shareYears =
    (Date.parse(forecast.date) - Date.parse(last.end)) / (365.25 * 86400000);
  if (!positive(shareYears)) return null;
  const sharesAtEnd = last.shares * (1 + dilution) ** shareYears;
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
    discountTest: multipleTest(forecastSales * fit.pe[1], years, values[1]),
    basis: "present-value",
    inputs: `FY ending ${forecast.date} · Low, mean and high revenue per projected share $${[lo, mid, hi].map((v) => (v / sharesAtEnd).toFixed(2)).join(" / $")}. ${rows.length} post-filing price/sales observations (${rows[0].date} to ${last.date}). Modeled P/S ${fit.pe.map((v) => v.toFixed(2)).join(" / ")}×. Quarterly balance-sheet share basis. Robust geometric fit, 1.5-report half-life, ${fit.clipped} outliers limited. Annual share growth ${(100 * dilution).toFixed(1)}% from ${last.end} to ${forecast.date}${prior ? "" : " (flat assumption without a prior-year comparison)"}. Discount rates 13% / 10% / 9%. Relative sales sensitivity excludes a financing forecast.`,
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
    (!/^FY\d{4}$/i.test(x.period) ||
      Math.abs(Number(x.period.slice(2)) - Number(x.date.slice(0, 4))) <= 1) &&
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
  // Upper envelope, not a probability bound. Use all four endpoints or none.
  const upper =
    positive(a.revenueLow) &&
    positive(a.revenueHigh) &&
    positive(b.revenueLow) &&
    positive(b.revenueHigh)
      ? b.revenueHigh / a.revenueLow - 1
      : null;
  return finite(rate)
    ? { rate, start: a.date, end: b.date, upper: finite(upper) ? upper : null }
    : null;
}

/** Fiscal quarters do not always end on the calendar date carried by the
 * provider's weighted-share series. Use two dated quarterly balance sheets
 * only as a dilution proxy. Never mix them with average shares or infer EPS. */
function fiscalShareDilution(
  r: Research,
  current: FinancialPeriod,
  prior: FinancialPeriod | null | undefined,
  now: number,
  split: string | null,
) {
  if (
    !prior ||
    r.evidence?.source !== "EODHD" ||
    r.company.foreignListing ||
    current.basis !== "Provider" ||
    prior.basis !== current.basis ||
    prior.currency !== current.currency ||
    (split && prior.end < split)
  )
    return null;
  const span = (Date.parse(current.end) - Date.parse(prior.end)) / 86400000;
  const age = (now - Date.parse(current.end)) / 86400000;
  if (!(span >= 330 && span <= 400 && age >= 0 && age <= 180)) return null;
  const count = (end: string) => {
    const values = new Set<number>();
    for (const fact of r.facts) {
      if (
        fact.metric !== "shares" ||
        fact.end !== end ||
        fact.scope !== "instant" ||
        fact.unit !== "shares" ||
        fact.currency != null ||
        fact.basis !== current.basis ||
        !fact.id?.includes(":Balance_Sheet:quarterly:") ||
        !Number.isSafeInteger(fact.value) ||
        fact.value <= 0
      )
        continue;
      const filed = Date.parse(fact.filed);
      if (filed >= Date.parse(end) && filed <= now) values.add(fact.value);
    }
    return values.size === 1 ? values.values().next().value : null;
  };
  const latest = count(current.end);
  const previous = count(prior.end);
  return positive(latest) && positive(previous)
    ? Math.max(0, latest / previous - 1)
    : null;
}

// A separate downside check. Include loss years and require contiguous,
// non-overlapping, already filed annual accounts on the same monetary basis.
function fiscalCashMargins(
  periods: FinancialPeriod[],
  current: FinancialPeriod,
  day: string,
) {
  let next = current.start;
  const margins: number[] = [];
  const history = periods
    .filter((x) => x.end < current.start)
    .sort((a, b) => b.end.localeCompare(a.end));
  for (const x of history) {
    if (margins.length === 5) break;
    const gap = (Date.parse(next) - Date.parse(x.end)) / 86400000;
    const length = (Date.parse(x.end) - Date.parse(x.start)) / 86400000 + 1;
    if (
      x.currency !== current.currency ||
      x.basis !== current.basis ||
      !realDay(x.filed) ||
      !realDay(x.end) ||
      !realDay(x.start) ||
      x.filed < x.end ||
      x.filed > day ||
      !(gap >= 1 && gap <= (margins.length ? 35 : 366)) ||
      !(length >= 330 && length <= 400) ||
      !positive(x.revenue) ||
      !finite(x.fcf) ||
      !finite(x.fcf / x.revenue)
    )
      return null;
    margins.push(x.fcf / x.revenue);
    next = x.start;
  }
  if (margins.length < 3) return null;
  return margins;
}
export function precedingCashMargin(
  periods: FinancialPeriod[],
  current: FinancialPeriod,
  day: string,
) {
  const margins = fiscalCashMargins(periods, current, day);
  return margins
    ? { median: quantile(margins, 0.5), years: margins.length }
    : null;
}
// Avoid carrying an extreme trailing margin into perpetuity. Only use a
// continuous range of positive, like-for-like earlier fiscal years. There
// is no assumption of a recovery if earlier cash flows included losses.
export function matureCashMargin(
  periods: FinancialPeriod[],
  current: FinancialPeriod,
  day: string,
) {
  if (!positive(current.revenue) || !positive(current.fcf)) return null;
  const margins = fiscalCashMargins(periods, current, day);
  if (!margins?.every(positive)) return null;
  const margin = current.fcf / current.revenue;
  if (!finite(current.capex) || current.capex < 0) return null;
  const capital = periods
    .filter((x) => x.end < current.start)
    .sort((a, b) => b.end.localeCompare(a.end))
    .slice(0, margins.length)
    .map((x) =>
      positive(x.revenue) && finite(x.capex) && x.capex >= 0
        ? x.capex / x.revenue
        : NaN,
    );
  if (!capital.every(finite)) return null;
  // Only normalize the part explained by investment intensity outside
  // its observed range. Never mechanically reverse operating gains/losses.
  const intensity = current.capex / current.revenue;
  // Shifts within ordinary year-to-year variation are weak evidence for
  // reversion. Require both a new extreme and a Tukey outlier. The excess
  // is continuous at the boundary, so no sudden change in value occurs.
  const low = quantile(capital, 0.25),
    high = quantile(capital, 0.75);
  const extension = 1.5 * (high - low);
  const lower = Math.min(...capital, low - extension),
    upper = Math.max(...capital, high + extension);
  const excess = intensity - clamp(intensity, lower, upper);
  const toward = clamp(
    margin,
    quantile(margins, 0.25),
    quantile(margins, 0.75),
  );
  const target = clamp(
    margin + excess,
    Math.min(margin, toward),
    Math.max(margin, toward),
  );
  const ratio = target / margin;
  if (!positive(ratio) || Math.abs(ratio - 1) < 1e-10) return null;
  return { ratio, target, margin, years: margins.length };
}

/** A one-year stock-pay spike/decline is not a permanent sales margin.
 * Normalize only an outlier outside both the observed range and the Tukey
 * fence, using comparable already-filed annual observations. Otherwise
 * retain current compensation as a fraction of sales. Do not infer a zero
 * charge from a missing fact. */
export function matureStockPayMargin(
  periods: FinancialPeriod[],
  current: FinancialPeriod,
  day: string,
) {
  if (
    !positive(current.revenue) ||
    !finite(current.stockCompensation) ||
    current.stockCompensation < 0 ||
    current.stockCompensation > current.revenue
  )
    return null;
  const margin = current.stockCompensation / current.revenue;
  const history = periods
    .filter((x) => x.end < current.start)
    .sort((a, b) => b.end.localeCompare(a.end))
    .slice(0, 5);
  const margins: number[] = [];
  let next = current.start;
  for (const p of history) {
    const gap = (Date.parse(next) - Date.parse(p.end)) / 86400000;
    const length = (Date.parse(p.end) - Date.parse(p.start)) / 86400000 + 1;
    if (
      p.currency !== current.currency ||
      p.basis !== current.basis ||
      !realDay(p.filed) ||
      !realDay(p.start) ||
      !realDay(p.end) ||
      p.filed < p.end ||
      p.filed > day ||
      gap < 1 ||
      gap > (margins.length ? 35 : 366) ||
      length < 330 ||
      length > 400 ||
      !positive(p.revenue) ||
      !finite(p.stockCompensation) ||
      p.stockCompensation < 0 ||
      p.stockCompensation > p.revenue
    )
      return null;
    margins.push(p.stockCompensation / p.revenue);
    next = p.start;
  }
  if (margins.length < 3 || !margins.every(positive)) return null;
  const q1 = quantile(margins, 0.25),
    q3 = quantile(margins, 0.75),
    iqr = q3 - q1;
  const lo = Math.min(...margins, q1 - 1.5 * iqr),
    hi = Math.max(...margins, q3 + 1.5 * iqr);
  const target = clamp(margin, Math.max(0, lo), Math.min(1, hi));
  return Math.abs(target - margin) > 1e-10
    ? { margin, target, years: margins.length }
    : null;
}

// For a questionable P/E history use the central sales path for the base
// payout ceiling. Upper sales and optimistic rates belong in sensitivity.
export function basePayoutMultiple(sales: number, discount = 0.1) {
  if (!finite(sales) || sales <= -1) return null;
  const growth = clamp(sales, 0, 0.25);
  const multiple = atlasDiscountedCashValue(1, growth, discount, 0.025, 0);
  return positive(multiple) ? { growth, multiple } : null;
}

// The optimistic payout boundary is allowed on up to the same 1.5×
// earnings step as the existing stress case. Above that, a central path
// can support more value. With other evidence fixed the future dollar cap
// is max(central × forecast, optimistic × min(forecast,1.5 × trailing)),
// capped by the old optimistic boundary. No cliff for an EPS revision.
export function guardedPayoutMultiple(
  upper: number,
  sales: number,
  latest: number,
  forecast: number,
  lossWithoutCash: boolean,
  positiveBasis: boolean,
  rate = 0.1,
) {
  if (![upper, latest, forecast].every(positive)) return null;
  const core = basePayoutMultiple(sales, rate);
  if (!core) return null;
  const expansion = positiveBasis && forecast > 1.5 * latest;
  const mode = lossWithoutCash ? "recovery" : expansion ? "expansion" : "upper";
  const multiple = Math.min(
    upper,
    lossWithoutCash
      ? core.multiple
      : expansion
        ? Math.max(core.multiple, upper * ((1.5 * latest) / forecast))
        : upper,
  );
  return { multiple, mode, growth: core.growth };
}

// Reverse calculations are price diagnostics only. The forward model and
// decision thresholds must not read the solved growth or return on equity.
type PriceExpectations = {
  title: string;
  at9: number;
  at10: number;
  at11: number;
  explanation: string;
  comparison?: string;
};
export function requiredCashGrowth(
  price: number,
  cash: number,
  discount: number,
  dilution: number,
  marginRatio = 1,
  advance = 0,
  stableDilution = dilution,
) {
  if (
    !positive(price) ||
    !positive(cash) ||
    !positive(discount) ||
    discount <= 0.025 ||
    !finite(dilution) ||
    dilution < 0 ||
    !positive(marginRatio)
  )
    return null;
  // With a positive starting margin the present value strictly increases in
  // growth. Bracket it before solving. Never report the nearest bound as a root.
  const value = (g: number) =>
    atlasDiscountedCashValue(
      cash,
      g,
      discount,
      0.025,
      dilution,
      g,
      marginRatio,
      advance,
      stableDilution,
    );
  let lo = -0.9,
    hi = 1;
  const lower = value(lo),
    upper = value(hi);
  if (!positive(lower) || !positive(upper) || price < lower || price > upper)
    return null;
  for (let step = 0; step < 48; step++) {
    const mid = (lo + hi) / 2,
      pv = value(mid);
    if (!positive(pv)) return null;
    if (pv < price) lo = mid;
    else hi = mid;
  }
  const root = (lo + hi) / 2,
    check = value(root);
  return positive(check) && Math.abs(check / price - 1) < 1e-9 ? root : null;
}
export function impliedBookReturn(
  price: number,
  book: number,
  rate: number,
  growth = 0.025,
) {
  if (
    !positive(price) ||
    !positive(book) ||
    !positive(rate) ||
    !finite(growth) ||
    growth < 0 ||
    rate <= growth
  )
    return null;
  const roe = growth + (price / book) * (rate - growth);
  return positive(roe) && roe > growth ? roe : null;
}
function priceTest(
  title: string,
  solve: (r: number) => number | null,
  explanation: string,
  comparison?: string,
) {
  const at9 = solve(0.09),
    at10 = solve(0.1),
    at11 = solve(0.11);
  if (
    !finite(at9) ||
    !finite(at10) ||
    !finite(at11) ||
    at9 > at10 ||
    at10 > at11
  )
    return;
  return {
    title,
    at9,
    at10,
    at11,
    explanation,
    ...(comparison ? { comparison } : {}),
  };
}
export function newerReportingPeriod(
  r: Research,
  p: FinancialPeriod,
  day: string,
) {
  if (!realDay(day) || !realDay(p.end)) return;
  const cut = Math.min(Date.parse(day), Date.parse(r.retrievedAt.slice(0, 10)));
  // Only compare dates when a currency field is missing. Never use such a
  // report to value earnings. An upcoming or estimated release is not evidence.
  const valid = (period: string, date: string) =>
    realDay(period) &&
    realDay(date) &&
    Date.parse(period) - Date.parse(p.end) >= 65 * 86400000 &&
    date >= period &&
    Date.parse(date) <= cut;
  const dates = [
    ...(r.evidence?.earnings ?? [])
      .filter((x) => finite(x.actual) && valid(x.period, x.date))
      .map((x) => x.period),
    ...r.facts
      .filter(
        (f) =>
          f.metric === "revenue" &&
          (f.scope === "quarterly" || f.scope === "annual") &&
          finite(f.value) &&
          valid(f.end, f.filed),
      )
      .map((f) => f.end),
  ];
  return dates.sort().at(-1);
}
// If shares are flat or falling, buybacks can mask compensation paid in
// equity. Model equivalent cash pay instead, with no additional issuance.
// This scenario is deliberately independent of the primary valuation.
export function cashPayCheck(
  cashValue: number,
  earnings: number | null,
  fcf: number,
  sbc: number,
  sales: number,
  price: number,
  netDilution: number,
) {
  if (
    ![cashValue, fcf, sbc, sales, price].every(positive) ||
    netDilution !== 0 ||
    (earnings !== null && !positive(earnings))
  )
    return null;
  if (sbc > sales)
    return {
      warn: true,
      note: "Reported stock pay exceeds sales. Verify the units and reporting period before using the cash estimate.",
    };
  if (sbc >= fcf)
    return {
      warn: true,
      note: "Cash after capital spending would be exhausted if employee stock awards were paid in cash. Check the cost of replacing those awards.",
    };
  const blend = (v: number) =>
    earnings == null ? v : blendedPresentValue(earnings, v);
  const base = blend(cashValue),
    alternative = blend(cashValue * (1 - sbc / fcf));
  if (!positive(base) || !positive(alternative)) return null;
  const band = (v: number) => (v / price < 0.9 ? -1 : v / price > 1.1 ? 1 : 0);
  const warn = band(base) !== band(alternative);
  const note =
    "With flat shares, replacing stock awards with cash at " +
    ((100 * sbc) / fcf).toFixed(1) +
    "% of free cash flow gives " +
    alternative.toFixed(2) +
    " per share versus " +
    base.toFixed(2) +
    " in the base case. " +
    (warn
      ? "This changes the valuation band."
      : "The valuation band is unchanged.");
  return { warn, note, alternative };
}

// Uniform accrual of an annual distribution up to the exit date. This is
// separate from the ex-distribution share price. Cash flow already covers it.
export function interimDividendValue(
  annual: number,
  years: number,
  rate: number,
) {
  if (!positive(annual) || !positive(years) || years > 2 || !positive(rate))
    return 0;
  const k = Math.log1p(rate);
  const pv = (annual * -Math.expm1(-years * k)) / k;
  return positive(pv) ? pv : 0;
}
const dayMs = 86400000;
export function supportedDividend(
  r: Research,
  p: FinancialPeriod,
  q: FinancialPeriod | null | undefined,
  now: number,
) {
  const ev = r.evidence,
    dps = ev?.highlights?.DividendShare;
  const seen = Date.parse(ev?.updatedAt ?? "");
  const age = (now - Date.parse(p.end)) / dayMs;
  const between = (Date.parse(p.end) - Date.parse(q?.end ?? "")) / dayMs;
  if (
    !positive(dps) ||
    ev?.source !== "EODHD" ||
    ev.reportingCurrency !== "USD" ||
    p.currency !== "USD" ||
    r.quote.currency !== p.currency ||
    r.company.foreignListing ||
    ev.profile?.country !== "USA" ||
    !(
      age >= 0 &&
      age <= 185 &&
      seen <= now &&
      seen >= Date.parse(p.filed) &&
      now - seen <= 120 * dayMs &&
      between >= 330 &&
      between <= 400
    ) ||
    !q ||
    p.basis !== q.basis ||
    p.currency !== q.currency ||
    !positive(q.dividends) ||
    !positive(p.dividends) ||
    !positive(p.netIncome) ||
    p.netIncome < p.dividends ||
    (ev.lastSplitDate && ev.lastSplitDate > q.end) ||
    ev.statementReview?.unresolved
  )
    return 0;
  const shares = r.facts
    .filter(
      (x) =>
        x.end === p.end &&
        x.metric === "shares" &&
        x.scope === "instant" &&
        x.unit === "shares" &&
        x.basis === p.basis &&
        realDay(x.filed) &&
        x.filed >= p.end &&
        Date.parse(x.filed) <= now,
    )
    .map((x) => x.value);
  const n = shares[0] ?? p.weightedShares;
  if (!positive(n) || shares.some((v) => v !== n)) return 0;
  const paid = p.dividends / n;
  // A rate alone can include specials and totals may include preferred shares.
  return Math.abs(paid / dps - 1) <= 0.15 ? Math.min(paid, dps) : 0;
}

// Advance the entire growing perpetuity, including its explicit years, only
// for distributed receipts. A lumpy or incomplete history stays at year end.
export function cashTiming(
  r: Research,
  p: FinancialPeriod,
  day: string,
  annualOffset = 0,
) {
  if (
    !positive(p.operatingCashFlow) ||
    !positive(p.revenue) ||
    !p.start ||
    !realDay(p.start) ||
    !realDay(p.end) ||
    p.end > day ||
    !r.evidence?.source ||
    r.evidence.reportingCurrency !== p.currency ||
    !realDay(day) ||
    !realDay(r.evidence.updatedAt ?? "") ||
    r.evidence.updatedAt! > day ||
    Date.parse(day) - Date.parse(r.evidence.updatedAt!) > 120 * dayMs ||
    Date.parse(day) - Date.parse(p.end) > (185 + annualOffset) * dayMs
  )
    return 0;
  let periods = "";
  for (const key of ["revenue", "operatingCashFlow"] as const) {
    const rows = r.facts
      .filter(
        (f) =>
          f.metric === key &&
          f.basis === p.basis &&
          f.scope === "quarterly" &&
          f.end >= p.start! &&
          f.end <= p.end &&
          realDay(f.filed) &&
          f.filed >= f.end &&
          f.filed <= day,
      )
      .sort((a, b) => a.end.localeCompare(b.end));
    const total = p[key];
    if (
      rows.length !== 4 ||
      rows[0].start !== p.start ||
      rows[3].end !== p.end ||
      !positive(total) ||
      Math.abs(rows.reduce((t, x) => t + x.value, 0) / total - 1) > 0.001
    )
      return 0;
    const ends = rows.map((x) => x.end).join("|");
    if (periods && periods !== ends) return 0;
    periods = ends;
    for (const [i, x] of rows.entries()) {
      if (
        !x.start ||
        !realDay(x.start) ||
        !realDay(x.end) ||
        x.unit !== p.currency ||
        x.currency !== p.currency ||
        !positive(x.value) ||
        x.value / total < 0.1 ||
        x.value / total > 0.4
      )
        return 0;
      const length = (Date.parse(x.end) - Date.parse(x.start)) / dayMs + 1;
      if (
        length < 75 ||
        length > 105 ||
        (i && Date.parse(x.start) - Date.parse(rows[i - 1].end) !== dayMs)
      )
        return 0;
    }
  }
  return 0.5;
}

// Align two annual forecasts to the next twelve months from the trailing
// statement date. Avoid projecting a new run rate from one unusually strong
// quarter. A gap, revision conflict or partial range leaves the old path intact.
export function rollingSales(
  r: Research,
  p: FinancialPeriod,
  now: number,
  pair: ReturnType<typeof forwardSalesGrowth>,
) {
  if (
    !pair ||
    pair.upper == null ||
    !positive(p.revenue) ||
    !p.start ||
    !realDay(p.start) ||
    !realDay(p.end) ||
    Date.parse(p.end) > now ||
    now - Date.parse(p.end) > 185 * dayMs ||
    r.evidence?.statementReview?.unresolved
  )
    return null;
  const span = (Date.parse(p.end) - Date.parse(p.start)) / dayMs + 1;
  const weight =
    (Date.parse(p.end) + 365.25 * dayMs - Date.parse(pair.start)) /
    (Date.parse(pair.end) - Date.parse(pair.start));
  if (span < 330 || span > 400 || !(weight >= 0 && weight <= 1)) return null;
  const rows = annualForecastIntegrity(r.evidence?.estimates ?? []).rows;
  const a = rows.find(
    (x) => x.currency === p.currency && x.date === pair.start,
  );
  const b = rows.find((x) => x.currency === p.currency && x.date === pair.end);
  if (
    !a ||
    !b ||
    !positive(a.revenue) ||
    !positive(b.revenue) ||
    !positive(a.revenueLow) ||
    !positive(a.revenueHigh) ||
    !positive(b.revenueLow) ||
    !positive(b.revenueHigh)
  )
    return null;
  // Geometric interpolation preserves a constant annual growth rate. Do not
  // let extreme changes in scale or an unbounded estimate range set the fade.
  const scale = a.revenue / p.revenue;
  if (
    scale < 0.5 ||
    scale > 2 ||
    a.revenueHigh / a.revenueLow > 2 ||
    b.revenueHigh / b.revenueLow > 2
  )
    return null;
  const estimate = scale * (b.revenue / a.revenue) ** weight - 1;
  return finite(estimate) ? estimate : null;
}

export function residualBookCheck(book: number, eps: number, rate = 0.1) {
  if (
    !positive(book) ||
    !positive(eps) ||
    !positive(rate) ||
    rate <= 0.025 ||
    eps / book < 0.025
  )
    return null;
  let v = book;
  for (let i = 0; i < 10; i++)
    v +=
      ((eps - rate * book) * (1 - i / 9) * 1.025 ** i) / (1 + rate) ** (i + 1);
  return positive(v) ? v : null;
}

// Banks and insurers can earn unusual spreads or incur unusual losses for
// a year. Use an independently observed price/book history to check their
// earnings multiple. All records must predate the valuation.
export function bookHistory(
  r: Research,
  p: FinancialPeriod,
  history: Research["history"],
  day: string,
) {
  const e = r.evidence,
    eps = e?.trailingEps,
    anchor = e?.highlights?.BookValue;
  if (
    !positive(anchor) ||
    eps?.status !== "aligned" ||
    eps.periodEnd !== p.end ||
    eps.currency !== p.currency ||
    !positive(eps.value) ||
    r.company.foreignListing ||
    e?.statementReview?.unresolved ||
    !positive(p.equity) ||
    metricEvidence(r, ["equity"]).status === "Conflicting"
  )
    return null;
  const byEnd = new Map<
    string,
    { equity?: number; shares?: number; filed: string; invalid?: boolean }
  >();
  for (const f of r.facts) {
    if (
      (f.metric !== "shares" && f.metric !== "equity") ||
      f.scope !== "instant" ||
      f.basis !== p.basis ||
      !realDay(f.end) ||
      !realDay(f.filed) ||
      f.end > p.end ||
      f.filed > day ||
      f.filed < f.end ||
      (e?.lastSplitDate && f.end < e.lastSplitDate) ||
      f.unit !== (f.metric === "shares" ? "shares" : p.currency) ||
      (f.currency != null && f.currency !== p.currency)
    )
      continue;
    const data = byEnd.get(f.end) ?? { filed: f.filed };
    if (
      !positive(f.value) ||
      (data[f.metric] !== undefined && data[f.metric] !== f.value)
    )
      data.invalid = true;
    data[f.metric] = f.value;
    if (f.filed > data.filed) data.filed = f.filed;
    byEnd.set(f.end, data);
  }
  const ratios: number[] = [];
  let latest = 0,
    prev = "",
    lastPrice = "",
    shares = 0;
  for (const [date, o] of [...byEnd].sort(([a], [b]) => b.localeCompare(a))) {
    if (
      o.invalid ||
      !positive(o.equity) ||
      !positive(o.shares) ||
      (!prev && (date !== p.end || o.equity !== p.equity))
    )
      break;
    const diff = (Date.parse(prev) - Date.parse(date)) / dayMs;
    if (
      prev &&
      (diff < 65 || diff > 115 || Math.abs(o.shares / shares - 1) > 0.1)
    )
      break;
    const book = o.equity / o.shares;
    const bar = afterFiling(history, o.filed);
    if (
      !bar ||
      !positive(bar.close) ||
      bar.time.slice(0, 10) >= day ||
      bar.time.slice(0, 10) <= o.filed ||
      Date.parse(bar.time) - Date.parse(o.filed) > 10 * dayMs ||
      (lastPrice && bar.time >= lastPrice)
    )
      break;
    if (!prev) latest = book;
    ratios.push(bar.close / book);
    lastPrice = bar.time;
    shares = o.shares;
    prev = date;
    if (ratios.length === 8) break;
  }
  if (
    ratios.length < 4 ||
    Math.abs(latest / anchor - 1) > 0.1 ||
    !ratios.every(positive)
  )
    return null;
  return { book: latest, pb: quantile(ratios, 0.5), n: ratios.length };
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
  const discountFrom = valuationDay(reference?.asOf, now);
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
  const uncertainFamily = coverage.classificationSource === "fallback";
  const eligibleEarnings =
    coverage.family === "operating-company" || sectorEarnings;
  const methods: Method[] = [];
  const reasons: string[] = [];
  let expectations: PriceExpectations | undefined;
  const checks: string[] = [];
  let compensationAlternative: number | undefined;
  let cashFade = 1;
  let cashProjectionPerShare: number | null = null;
  let stockPayRatio = 0;
  let beforeStockPay: number | null = null;
  let concentratedEarnings = false;
  let limitedGrowth = false;
  let historicalCash: number | null = null;
  let marginRisk = false;
  let flatCashBase: number | null = null;
  let basisRisk = false;
  let extrapolatedEarnings = false;
  const review = r.evidence?.statementReview;
  if (p && review && p.end === review.period && review.differences.length) {
    checks.push(review.summary);
    if (
      review.unresolved ||
      review.differences.some((x) => x.resolution === "cash-proxy")
    ) {
      basisRisk = true;
      reasons.unshift(review.summary);
    }
  }
  const result = () => {
    const earnings = methods.find((m) => m.name === "Earnings model");
    const cashFlow = methods.find((m) => m.name === "Cash-flow proxy");
    const dislocated = !!(
      earnings &&
      cashFlow &&
      (cashFlow.values[1] < 0.4 * earnings.values[1] ||
        cashFlow.values[1] > 1.6 * earnings.values[1])
    );
    if (
      earnings &&
      cashFlow &&
      methodsDisagree(cashFlow.values[1], earnings.values[1])
    ) {
      basisRisk = true;
      const conflict =
        "One method is more than 60% above the other. Check whether earnings convert into cash before relying on the midpoint.";
      checks.unshift(conflict);
      if (!dislocated) reasons.unshift(conflict);
    }
    if (
      cashFlow &&
      positive(flatCashBase) &&
      Math.abs(cashFlow.values[1] / flatCashBase - 1) > 0.1
    ) {
      checks.unshift(
        "If the current cash margin persists, cash flow alone supports " +
          flatCashBase.toFixed(2) +
          " per share versus " +
          cashFlow.values[1].toFixed(2) +
          " with the modeled margin change.",
      );
    }
    if (dislocated)
      reasons.unshift(
        "Cash flow would move the earnings value by more than 30%. Atlas limits its effect in the blend and keeps both estimates visible. Review the gap before relying on it.",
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
    if (uncertainFamily && methods.length)
      reasons.push(
        "The business classification is missing. Confirm that the model fits this company before using the estimate.",
      );
    const calculated = methods.length
      ? [0, 1, 2].map((i) =>
          combineMethods(
            methods,
            methods.map((m) => m.values[i]),
          ),
        )
      : [];
    const cases = ordered(calculated) ? calculated : null;
    const rates = cases ? rateSensitivity(methods, price) : undefined;
    if (rates?.fragile)
      reasons.unshift(
        "A one-point change in the discount rate can reverse the valuation signal. Recheck the required return before relying on it.",
      );
    return {
      price,
      ...(expectations ? { expectations } : {}),
      ...(checks.length ? { checks: checks.join(" ") } : {}),
      ...(positive(compensationAlternative) ? { compensationAlternative } : {}),
      priceDate: reference?.asOf ?? null,
      priceBasis: reference?.basis ?? null,
      period: p?.end ?? null,
      currency: r.quote.currency,
      family: coverage.family,
      methods,
      primaryMethod:
        methods.length === 1
          ? methods[0].name
          : methods.length > 1
            ? "Combined present value"
            : null,
      cases,
      rates,
      status:
        cases && price
          ? rates?.fragile ||
            dislocated ||
            opposed ||
            uncertainFamily ||
            methods.some((m) => m.name === "Sales model") ||
            (sectorEarnings && !!earnings) ||
            (marginRisk && !!cashFlow) ||
            basisRisk ||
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
      reasons,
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
    !finite(now) ||
    !realDay(p.end) ||
    !realDay(p.filed) ||
    p.end > p.filed ||
    p.filed > day ||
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
  const datedSales =
    coverage.family === "operating-company"
      ? forwardSalesGrowth(r, p.currency, now)
      : null;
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

  // Freeze seasonal timing before the latest trailing year. A change in the
  // latest cash receipt must never switch the discount convention and reverse
  // its value effect. Rapid changes in sales make prior seasonality unreliable.
  const yearGap = (Date.parse(p.end) - Date.parse(q?.end ?? "")) / dayMs;
  const advance =
    q &&
    yearGap >= 330 &&
    yearGap <= 400 &&
    revenueGrowth !== null &&
    Math.abs(revenueGrowth) <= 0.4 &&
    !r.evidence?.statementReview?.unresolved
      ? cashTiming(r, q, day, yearGap)
      : 0;
  const observedDilution =
    positive(weighted) &&
    positive(q?.weightedShares) &&
    (!split || q.end >= split)
      ? Math.max(0, weighted / q.weightedShares - 1)
      : null;
  const fiscalDilution =
    observedDilution == null ? fiscalShareDilution(r, p, q, now, split) : null;
  const dilution = observedDilution ?? fiscalDilution ?? 0.01;
  const dilutionBasis =
    observedDilution != null
      ? "observed"
      : fiscalDilution != null
        ? "year-over-year fiscal-end share proxy for"
        : "assumed";
  // Observed one-year net issuance is not a permanent company attribute.
  // Retain the model's previous 1% assumption as a long-run upper bound on
  // the base path, while preserving zero and sub-1% observed rates.
  const stableDilution = Math.min(dilution, 0.01);
  const cashPV = (
    cash: number,
    g: number,
    rate: number,
    terminal: number,
    dil: number,
    first = g,
    margin = 1,
  ) =>
    atlasDiscountedCashValue(
      cash,
      g,
      rate,
      terminal,
      dil,
      first,
      margin,
      advance,
      Math.min(dil, stableDilution + Math.max(0, dil - dilution)),
    );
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
    // Start at the trailing cash margin. A one-year step above the normal
    // fade requires both sales and cash to have grown at least that fast.
    // An unusually strong first year never steepens years 2 through 10.
    const historical = clamp(revenueGrowth, -0.25, 0.25);
    const observedStep =
      positive(q?.netIncome) && cashGrowth !== null
        ? Math.max(historical, Math.min(0.5, revenueGrowth, cashGrowth))
        : historical;
    const outlook = historical > 0 ? datedSales : null;
    // Do not project a boom faster than even the most favorable combination
    // of the two fiscal-year sales ranges. Apply a decline only once.
    const ceiling = outlook?.upper ?? null;
    const bounded =
      historical > 0 && ceiling !== null
        ? Math.min(historical, Math.max(-0.25, ceiling))
        : historical;
    limitedGrowth = bounded < historical - 1e-9;
    // Do not use a forecast to override the upper-envelope downside guard.
    const projected =
      limitedGrowth || accelerated || !datedSales || datedSales.rate < 0
        ? null
        : rollingSales(r, p, now, datedSales);
    const blended =
      projected === null
        ? historical
        : Math.expm1(
            (Math.log1p(historical) +
              Math.log1p(clamp(projected, -0.25, 0.25))) /
              2,
          );
    const growth = limitedGrowth
      ? Math.max(0, bounded)
      : projected === null
        ? historical
        : Math.min(blended, datedSales?.upper ?? 0.25);
    const firstYear = limitedGrowth
      ? bounded
      : projected !== null
        ? growth
        : outlook
          ? Math.max(growth, Math.min(observedStep, outlook.rate))
          : growth;
    let stepEvidence =
      limitedGrowth && outlook && ceiling != null
        ? ` Sales range check for ${outlook.start} to ${outlook.end}. Mean growth ${(100 * outlook.rate).toFixed(1)}%. Next high versus earlier low ${(100 * ceiling).toFixed(1)}%. Past growth ${(100 * revenueGrowth).toFixed(1)}% remains a bull assumption after limits.`
        : projected !== null && datedSales
          ? ` Trailing sales growth ${(100 * revenueGrowth).toFixed(1)}%. Forward sales growth ${(projected * 100).toFixed(1)}% interpolated to the next year from ${p.end} using forecasts ending ${datedSales.start} and ${datedSales.end}. Equal log weights after ±25% limits, subject to the sales range ceiling.`
          : observedStep > growth
            ? outlook
              ? ` Forward sales ${outlook.start} to ${outlook.end}: ${(100 * outlook.rate).toFixed(1)}%. Only corroborated growth above the normal cap enters year one.`
              : " No comparable forward sales pair. No extra year-one growth."
            : "";
    stepEvidence += advance
      ? " Midyear discounting assumes receipts throughout the year based on four reconciled quarters of sales and operating cash in the prior comparable year."
      : " Uses year-end discounting.";
    if (outlook && outlook.rate < 0 && positive(p.revenue)) {
      const historic = precedingCashMargin(annualRows(r), p, day);
      const margin = p.fcf / p.revenue;
      if (historic && historic.median < margin) {
        const stress = positive(historic.median)
          ? cashPV(
              (cashPerShare * historic.median) / margin,
              0,
              0.1,
              0.025,
              dilution,
              outlook.rate,
            )
          : null;
        if (
          !positive(stress) ||
          (stress < price * 0.9 && margin > 2 * historic.median)
        )
          marginRisk = true;
        stepEvidence +=
          ` Reported cash margin stress before stock-pay adjustment. Current ${(100 * margin).toFixed(1)}%, median of ${historic.years} previous years ${(100 * historic.median).toFixed(1)}%.` +
          (positive(stress)
            ? ` At the median margin and ${(100 * outlook.rate).toFixed(1)}% first-year sales growth, then a fade from zero, value is ${stress.toFixed(2)} per share at 10%.`
            : " No positive normalized cash value.");
      }
    }
    let annualCash = cashPerShare;
    const mature = matureCashMargin(annualRows(r), p, day);
    const grossTransition = mature?.ratio ?? 1;
    let transition = grossTransition;
    let stockPayWithheld = false;
    if (dilution === 0 && positive(p.stockCompensation)) {
      if (
        metricEvidence(r, ["stockCompensation"]).status === "Conflicting" ||
        !positive(p.revenue) ||
        p.stockCompensation > p.revenue
      ) {
        basisRisk = true;
        reasons.unshift(
          "Stock compensation records disagree or have an implausible scale. Reconcile the filing before relying on cash value.",
        );
      } else {
        const ratio = p.stockCompensation / p.fcf;
        const stockPayMature = matureStockPayMargin(annualRows(r), p, day);
        const matureRatio = stockPayMature
          ? stockPayMature.target / (p.fcf / p.revenue)
          : ratio;
        const economic = economicCashFlow(
          annualCash,
          ratio,
          grossTransition,
          matureRatio,
        );
        // Flat or falling observed share counts may hide recurring stock
        // awards offset by repurchases. Use equivalent cash pay rather than
        // assuming zero employee cost. A nonpositive cash path cannot
        // support a standalone positive margin-based cash model.
        if (economic) {
          stockPayRatio = ratio;
          beforeStockPay = cashPV(
            annualCash,
            growth,
            0.1,
            0.025,
            dilution,
            firstYear,
            grossTransition,
          );
          annualCash = economic.cashPerShare;
          transition = economic.marginRatio;
          stepEvidence += ` Stock-based compensation is treated as an economic cash cost at ${(100 * ratio).toFixed(1)}% of trailing reported free cash flow (flat/falling observed shares). The charge tracks its own sales margin, not the capital-spending recovery; no base-case additional dilution is charged for these awards. Before compensation, cash value is ${beforeStockPay?.toFixed(2) ?? "unavailable"} per share.`;
          if (stockPayMature) {
            stepEvidence += ` The stock-pay share of sales fades from ${(100 * stockPayMature.margin).toFixed(1)}% to ${(100 * stockPayMature.target).toFixed(1)}% by year ten. This only removes the exceptional portion beyond the ordinary variation in ${stockPayMature.years} comparable years; it never assumes awards cease.`;
          }
          if (ratio > 0.1 || stockPayMature) {
            basisRisk = true;
            reasons.push(
              "Stock compensation materially affects cash available to owners. Review the actual award and repurchase costs.",
            );
          }
        } else {
          basisRisk = true;
          stockPayWithheld = true;
          reasons.push(
            "The reported cash flow cannot support a positive current and mature cash margin after stock compensation. The cash model is excluded; eligible earnings evidence remains separate.",
          );
        }
      }
    }
    cashProjectionPerShare = annualCash;
    cashFade = transition;
    if (mature && !stockPayWithheld) {
      const flat = cashPV(annualCash, growth, 0.1, 0.025, dilution, firstYear);
      const adjusted = cashPV(
        annualCash,
        growth,
        0.1,
        0.025,
        dilution,
        firstYear,
        transition,
      );
      if (positive(flat) && positive(adjusted)) {
        flatCashBase = flat;
        stepEvidence +=
          " Reported cash margin before the stock-pay adjustment fades from " +
          (100 * mature.margin).toFixed(1) +
          "% in year one to " +
          (100 * mature.target).toFixed(1) +
          "% in year ten, allowing only exceptional investment beyond the usual variation in " +
          mature.years +
          " prior cash-positive years to normalize toward the central margin range. Holding the cash margin flat gives " +
          flat.toFixed(2) +
          " per share at 10%.";
        if (Math.abs(adjusted / flat - 1) > 0.1) {
          basisRisk = true;
          reasons.push(
            "The cash value changes by more than 10% if the margin stays flat. Check investment spending and operating cash flow.",
          );
        }
      }
    }
    if (stableDilution < dilution) {
      const unchanged = atlasDiscountedCashValue(
        annualCash,
        growth,
        0.1,
        0.025,
        dilution,
        firstYear,
        transition,
        advance,
      );
      stepEvidence += ` Net share issuance starts at ${(100 * dilution).toFixed(1)}%, its excess above the stable ${(100 * stableDilution).toFixed(1)}% rate decays with a one-year half-life, and it reaches that stable rate in year ten. The constant dilution assumption gives ${unchanged?.toFixed(2) ?? "unavailable"} per share.`;
      const faded = cashPV(
        annualCash,
        growth,
        0.1,
        0.025,
        dilution,
        firstYear,
        transition,
      );
      if (positive(faded) && positive(unchanged) && faded / unchanged > 1.1) {
        basisRisk = true;
        reasons.push(
          "A sustained share-issuance rate changes modeled value materially. Verify the financing plan before relying on this valuation.",
        );
      }
    }
    const values = [
      cashPV(
        annualCash * 0.85,
        clamp(Math.min(historical, growth) - 0.08, -0.4, 0.15),
        0.13,
        0.015,
        Math.min(0.2, dilution + 0.02),
        clamp(firstYear - 0.08, -0.4, 0.15),
        Math.min(1, transition),
      ),
      cashPV(annualCash, growth, 0.1, 0.025, dilution, firstYear, transition),
      cashPV(
        annualCash,
        clamp(Math.max(historical, growth) + 0.07, -0.2, 0.32),
        0.09,
        0.03,
        dilution,
        Math.max(-0.2, Math.max(historical, firstYear) + 0.07),
        Math.max(1, transition),
      ),
    ].map((n) => n ?? NaN);
    if (!stockPayWithheld && ordered(values)) {
      const cashModel: Method = {
        name: "Cash-flow proxy",
        values,
        discountTest: [
          cashPV(
            annualCash,
            growth,
            0.09,
            0.025,
            dilution,
            firstYear,
            transition,
          ) ?? NaN,
          values[1],
          cashPV(
            annualCash,
            growth,
            0.11,
            0.025,
            dilution,
            firstYear,
            transition,
          ) ?? NaN,
        ],
        basis: "present-value",
        inputs: `Trailing cash/share ${cashPerShare.toFixed(2)} (${denominator}); year one ${(firstYear * 100).toFixed(1)}% growth, 10-year fade based on ${(growth * 100).toFixed(1)}% sales growth after limits; assumed discount 13% / 10% / 9%; terminal growth 1.5% / 2.5% / 3%; ${dilutionBasis} base dilution ${(dilution * 100).toFixed(1)}%.${stepEvidence}${accelerated ? " Fast revenue growth. Used only alongside dated earnings." : ""}`,
      };
      if (limitedGrowth) {
        historicalCash = cashPV(
          annualCash,
          historical,
          0.1,
          0.025,
          dilution,
          historical,
          transition,
        );
        if (positive(historicalCash))
          cashModel.inputs += ` Before the sales range check the cash value was ${historicalCash.toFixed(2)} per share. Atlas applies the same blend rule before and after this check.`;
      }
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
    const days = (Date.parse(date) - discountFrom) / 86400000;
    return days >= 90 && days <= 4 * 365.25;
  };
  const forecast = integrity.rows.find(
    (x) => x.currency === p.currency && eligibleDate(x.date),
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
    if (forecast.eps == null)
      reasons.push(
        "The nearest eligible fiscal year has no EPS estimate. Later profits cannot fill that gap.",
      );
    else if (!validRange)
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
      (Date.parse(forecast.date) - discountFrom) / (365.25 * 86400000),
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
    const basis = earningsBasisCheck(r, recentReport!.period, day);
    const lastYear = (r.evidence?.earnings ?? []).filter(
      (x) =>
        finite(x.actual) &&
        x.period <= recentReport!.period &&
        x.date < day &&
        Date.parse(recentReport!.period) - Date.parse(x.period) <
          330 * 86400000 &&
        (x.currency ?? r.evidence?.reportingCurrency) === p.currency,
    );
    if (
      lastYear.length === 4 &&
      new Set(lastYear.map((x) => x.period)).size === 4 &&
      lastYear.some((x) => x.actual! > latestEPS / 2)
    ) {
      basisRisk = true;
      reasons.push(
        "One quarter accounts for more than half of trailing earnings. Check seasonal or one-time items before carrying that result forward.",
      );
    }
    if (lastYear.some((x) => x.basisReview)) {
      reasons.push(
        "A quarterly comparison needs review. Historical P/E uses the provider series. GAAP data, where available, appear separately.",
      );
    }
    const diluted = r.evidence?.trailingEps;
    const matchingPeriod =
      diluted &&
      (diluted.periodEnd === recentReport!.period ||
        (diluted.source === "SentiSense" &&
          diluted.status === "aligned" &&
          diluted.eodhdPeriodEnd === recentReport!.period &&
          Math.abs(
            Date.parse(diluted.periodEnd) - Date.parse(recentReport!.period),
          ) <=
            14 * 86400000));
    const signConflict = !!(
      diluted &&
      diluted.currency === p.currency &&
      matchingPeriod &&
      finite(diluted.value) &&
      diluted.value <= 0
    );
    if (signConflict) {
      basisRisk = true;
      reasons.unshift(
        "Diluted EPS is zero or negative for the same period as positive earnings on the report series. Reconcile the accounting basis before relying on this estimate.",
      );
    }
    if (basis?.review) {
      basisRisk = true;
      reasons.unshift(
        `The earnings history estimate was outside the quarterly consensus range in ${basis.outside} of ${basis.compared} matched quarters. Check adjusted versus diluted EPS and revision dates. The earnings basis is uncertain.`,
      );
    }
    if (
      !signConflict &&
      diluted &&
      diluted.currency === p.currency &&
      matchingPeriod &&
      positive(diluted.value) &&
      Math.max(latestEPS / diluted.value, diluted.value / latestEPS) > 2.5
    ) {
      basisRisk = true;
      reasons.unshift(
        "Reported diluted EPS and the four quarterly earnings figures differ by more than 2.5×. Reconcile adjustments and one-time items before using this estimate.",
      );
    }
    const upperCheck =
      (basis?.review || signConflict) &&
      datedSales?.upper != null &&
      revenueGrowth !== null &&
      (forecast.date === datedSales.start || forecast.date === datedSales.end)
        ? earningsSupport(revenueGrowth, datedSales.upper)
        : null;
    const pe: Triple = [...regime.pe];
    const lossWithoutCash = !!(
      signConflict &&
      finite(q?.fcf) &&
      q.fcf <= 0 &&
      finite(p.netIncome) &&
      p.netIncome <= 0
    );
    const payoutCheck = (rate: number) =>
      upperCheck && datedSales
        ? guardedPayoutMultiple(
            upperCheck.multiple,
            datedSales.rate,
            latestEPS,
            forecast.eps!,
            lossWithoutCash,
            !!matchingPeriod && !!diluted && positive(diluted.value),
            rate,
          )
        : null;
    const support = payoutCheck(0.1);
    let supportNote = "";
    if (support && pe[1] > support.multiple) {
      const original = pe[1];
      pe[1] = support.multiple;
      pe[0] = Math.min(pe[0], pe[1]);
      basisRisk = true;
      supportNote = ` Earnings basis check. Fitted P/E ${original.toFixed(1)}×. Base limited to ${pe[1].toFixed(1)}× under a full payout test. The optimistic limit is ${upperCheck!.multiple.toFixed(1)}×. ${support.mode === "recovery" ? "A reported loss with nonpositive prior cash flow requires the central sales path." : support.mode === "expansion" ? "EPS above 1.5× trailing earnings cannot compound at the full optimistic multiple." : "Upper sales growth is limited to 25% and fades to 3% by year ten at a 9% discount."} ${support.mode !== "upper" ? "Central sales growth " + (100 * support.growth).toFixed(1) + "% after limits fades to 2.5% by year ten at 10%." : ""} The bull multiple stays unchanged.`;
      reasons.unshift(
        `Uncertain EPS basis. The growth check lowers base P/E from ${original.toFixed(1)}× to ${pe[1].toFixed(1)}×. Treat this as a sensitivity only.`,
      );
    }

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
    const dividend = supportedDividend(r, p, q, now);
    const payoutYears = Math.min(
      years,
      Math.max(
        0,
        (Date.parse(forecast.date) - discountFrom) / (365.25 * dayMs),
      ),
    );
    const financialBook =
      (coverage.family === "financial" || coverage.family === "insurance") &&
      dividend > 0 &&
      years <= 1.5 &&
      positive(low) &&
      low >= dividend &&
      !signConflict &&
      !basis?.review &&
      !newerReportingPeriod(r, p, day) &&
      Date.parse(p.end) <= discountFrom
        ? bookHistory(r, p, history, day)
        : null;
    const exit = (eps: number, multiple: number) => {
      const earningsExit = eps * multiple;
      if (!financialBook) return earningsExit;
      // Roll book forward only for the projection horizon. Unreported
      // stub earnings, buybacks and other comprehensive income are excluded.
      const bookExit =
        financialBook.pb * (financialBook.book + years * (eps - dividend));
      return Math.sqrt(earningsExit) * Math.sqrt(bookExit);
    };
    if (financialBook) {
      const note = `Financial sector cross-check. The projected exit price combines the earnings price with a book estimate using equal log weights. Median price to book ${financialBook.pb.toFixed(2)}× from ${financialBook.n} consecutive post-report closes. Book value starts at ${financialBook.book.toFixed(2)} per share and adds forecast earnings after dividends over the horizon. Buybacks, other comprehensive income and capital requirements can change this result.`;
      supportNote += " " + note;
      checks.push(note);
    }
    const total = (eps: number, multiple: number, rate: number) =>
      exit(eps, multiple) / (1 + rate) ** years +
      interimDividendValue(Math.min(eps, dividend), payoutYears, rate);
    const values = [
      total(low, pe[0], 0.13),
      total(forecast.eps, pe[1], 0.1),
      total(high, pe[2], 0.09),
    ];
    if (dividend && payoutYears > 0) {
      const payout = interimDividendValue(
        Math.min(forecast.eps, dividend),
        payoutYears,
        0.1,
      );
      supportNote += ` Interim dividends add ${payout.toFixed(2)} per share to base earnings value. Assumes a level annual payment of ${dividend.toFixed(2)} limited to scenario EPS through the forecast date. Payments can change. Cash flow already includes distributable funds.`;
    }
    if (ordered(values)) {
      if (corroboratingCash) methods.push(corroboratingCash);
      if (sectorEarnings)
        reasons.push(
          "Sector earnings sensitivity: capital, credit and reserve requirements are not modeled; not an entry valuation. Consolidated cash flow is excluded.",
        );
      methods.push({
        name: "Earnings model",
        values,
        discountTest: [0.09, 0.1, 0.11].map((rate) =>
          rate === 0.1
            ? values[1]
            : total(
                forecast.eps!,
                support && datedSales
                  ? Math.min(regime.pe[1], payoutCheck(rate)?.multiple ?? NaN)
                  : pe[1],
                rate,
              ),
        ) as Triple,
        basis: "present-value",
        inputs: `FY ending ${forecast.date} · EPS ${low.toFixed(2)} / ${forecast.eps.toFixed(2)} / ${high.toFixed(2)}.${stresses.length ? " Scenario stress assumptions (" + stresses.join(", ") + ")." : ""} Uses ${multiples.length} post-report historical P/E observations (${multiples[0].priceDate} to ${multiples.at(-1)!.priceDate}). Latest trailing EPS ${latestEPS.toFixed(2)} on the report series. The diluted EPS in Financials can use a different accounting basis. 1.5-report half-life, historical effective sample ${regime.effectiveSampleSize.toFixed(1)}. Half of each historical EPS gap is normalized to the latest trailing year. Forecast adjustment ${(regime.normalization * 100).toFixed(0)}%. Blending the latest adjusted P/E with the historical center gives the latest observation ${(regime.latestWeight * 100).toFixed(1)}% of the final log weight. Effective sample after blending ${regime.finalEffectiveSampleSize.toFixed(1)}. Limited outliers ${regime.clipped}. Bear and bull start one historical log standard deviation either side before the earnings basis check. Modeled P/E ${pe.map((x) => x.toFixed(1)).join(" / ")}×. Discount rates 13% / 10% / 9%.${supportNote}`,
      });
    }
  }
  const includesCash = methods.some((m) => m.name === "Cash-flow proxy");
  const includesEarnings = methods.some((m) => m.name === "Earnings model");
  if (includesCash) {
    // Under U.S. GAAP operating cash flow is after cash interest, but cash
    // after capex is not full free cash flow to equity: net borrowing is
    // absent. Do not add/subtract a change in book debt as if it were cash.
    const cashMethod = methods.find((m) => m.name === "Cash-flow proxy")!;
    cashMethod.inputs +=
      " Cash after reported capex is a proxy for cash available to equity, assuming zero net borrowing. Debt issuance, repayment and refinancing are not forecast. The bear case includes a separate +2 percentage-point net issuance stress.";
    if (dilution > 0 && positive(p.stockCompensation)) {
      cashMethod.inputs +=
        " Stock pay is not deducted in addition to net share issuance because existing records cannot allocate issuance to compensation versus other financing. Repurchases may obscure the employee cost.";
      if (positive(p.fcf) && p.stockCompensation / p.fcf > 0.1) {
        basisRisk = true;
        reasons.push(
          "Net issuance and stock compensation may overlap. A separately reconciled award and repurchase schedule is needed for a precise owner-cash estimate.",
        );
      }
    }
  }
  if (
    methods.length &&
    coverage.family === "operating-company" &&
    finite(p.operatingIncome) &&
    p.operatingIncome <= 0 &&
    positive(p.netIncome)
  ) {
    basisRisk = true;
    reasons.unshift(
      "Reported net income is positive but operating income is not. Reconcile non-operating income, tax and financing effects before treating earnings or cash generation as recurring.",
    );
  }
  if (
    includesCash &&
    positive(p.interestExpense) &&
    finite(p.operatingIncome) &&
    p.operatingIncome / p.interestExpense < 3
  ) {
    basisRisk = true;
    reasons.unshift(
      "Operating income covers reported interest expense less than 3×. The cash-flow proxy omits net borrowing and debt maturities; financing assumptions need review before relying on valuation for entry.",
    );
  }
  // Only dated history can support a price-implied narrative. It never
  // selects the method, changes a multiple or qualifies an entry.
  const newer =
    includesCash || sectorEarnings
      ? newerReportingPeriod(r, p, day)
      : undefined;
  if (includesCash && newer) {
    basisRisk = true;
    const lag =
      "Cash flow ends " +
      p.end +
      " but newer results cover " +
      newer +
      ". Review the missing cash period before relying on this value.";
    checks.push(lag);
    reasons.unshift(lag);
  }
  if (
    includesCash &&
    positive(cashProjectionPerShare) &&
    positive(p.fcf) &&
    positive(p.revenue)
  ) {
    const cash = methods.find((m) => m.name === "Cash-flow proxy")!;
    const earnings =
      methods.find((m) => m.name === "Earnings model")?.values[1] ?? null;
    if (!newer && now - Date.parse(p.end) <= 185 * 86400000) {
      expectations = priceTest(
        "Implied cash flow growth",
        (rate) =>
          requiredCashGrowth(
            price,
            cashProjectionPerShare,
            rate,
            dilution,
            cashFade,
            advance,
            stableDilution,
          ),
        "First-year growth before margin changes needed to support the reference price using cash after capital spending and modeled stock pay if applicable. Growth fades to 2.5% in year ten. Initial annual share growth is " +
          (dilution * 100).toFixed(1) +
          "%, stable rate " +
          (stableDilution * 100).toFixed(1) +
          "%. " +
          (cashFade === 1
            ? "The cash margin stays flat."
            : "The cash margin follows the Atlas recovery or decline assumption.") +
          (advance
            ? " Assumes midyear receipts."
            : " Assumes year-end receipts.") +
          " This is a price test, not a forecast.",
        cashGrowth == null
          ? undefined
          : "Reported free cash flow changed " +
              (cashGrowth * 100).toFixed(1) +
              "% over the last comparable year.",
      );
    }
    if (stockPayRatio > 0 && positive(beforeStockPay)) {
      const before =
        earnings == null
          ? beforeStockPay
          : blendedPresentValue(earnings, beforeStockPay);
      const after =
        earnings == null
          ? cash.values[1]
          : blendedPresentValue(earnings, cash.values[1]);
      const band = (v: number) =>
        v / price < 0.9 ? -1 : v / price > 1.1 ? 1 : 0;
      const changedBand = band(before) !== band(after);
      const note =
        `Stock-pay treatment: base ${after.toFixed(2)} versus ${before.toFixed(2)} per share before deducting economic compensation. The cash-flow model does not deduct the same stock awards twice.` +
        (changedBand ? " The treatment changes the valuation band." : "");
      checks.push(note);
      if (changedBand) {
        basisRisk = true;
        reasons.unshift(note);
      }
    } else if (dilution === 0 && positive(p.stockCompensation)) {
      if (metricEvidence(r, ["stockCompensation"]).status === "Conflicting") {
        basisRisk = true;
        const msg =
          "Stock compensation records disagree. Check the filing before using free cash flow.";
        checks.push(msg);
        reasons.unshift(msg);
      } else {
        const stress = cashPayCheck(
          cash.values[1],
          earnings,
          p.fcf,
          p.stockCompensation,
          p.revenue,
          price,
          dilution,
        );
        if (stress) {
          checks.push(stress.note);
          if ("alternative" in stress)
            compensationAlternative = stress.alternative;
          if (stress.warn) {
            basisRisk = true;
            reasons.unshift(stress.note);
          }
        }
      }
    }
  }
  if (
    sectorEarnings &&
    includesEarnings &&
    !newer &&
    !r.company.foreignListing &&
    positive(p.equity) &&
    (!split || p.end >= split) &&
    now - Date.parse(p.end) <= 185 * 86400000 &&
    metricEvidence(r, ["equity"]).status !== "Conflicting"
  ) {
    const reported = r.facts.filter(
      (f) =>
        f.metric === "shares" &&
        f.scope === "instant" &&
        f.unit === "shares" &&
        f.basis === p.basis &&
        f.end === p.end &&
        realDay(f.filed) &&
        f.filed >= p.end &&
        f.filed <= day &&
        f.filed <= r.retrievedAt.slice(0, 10) &&
        (f.currency == null || f.currency === p.currency) &&
        positive(f.value),
    );
    const shares = reported[0]?.value;
    const book = positive(shares) ? p.equity / shares : null;
    const cross = r.evidence?.highlights?.BookValue;
    if (
      positive(book) &&
      reported.every((f) => f.value === shares) &&
      (!positive(cross) || Math.abs(book / cross - 1) <= 0.1)
    ) {
      const roe =
        positive(q?.equity) && finite(p.netIncome)
          ? p.netIncome / ((p.equity + q.equity) / 2)
          : null;
      const eps = r.evidence?.trailingEps;
      if (
        positive(cross) &&
        eps?.source === "SentiSense" &&
        eps.status === "aligned" &&
        eps.currency === p.currency &&
        eps.periodEnd === p.end &&
        positive(eps.value) &&
        positive(roe) &&
        Math.abs(eps.value / book / roe - 1) <= 0.15
      ) {
        const test = residualBookCheck(book, eps.value);
        if (test)
          checks.push(
            `Residual income check only. ${test.toFixed(2)} per share using book value ${book.toFixed(2)}, trailing EPS ${eps.value.toFixed(2)}, 10% required return and 2.5% book growth. Excess return fades to zero by year ten. Capital requirements and preferred claims can change this estimate.`,
          );
      }
      expectations = priceTest(
        "Implied return on equity",
        (rate) => impliedBookReturn(price, book, rate),
        "The sustained return on equity needed to support the price at 2.5% stable growth. Book value uses reported shareholder equity and period-end shares. Preferred claims and capital rules can affect this approximation.",
        finite(roe)
          ? "Recent return on average equity was " +
              (roe * 100).toFixed(1) +
              "%. A single year may be unusual."
          : undefined,
      );
    }
  }
  if (includesCash && limitedGrowth && historicalCash) {
    const cashIndex = methods.findIndex((m) => m.name === "Cash-flow proxy");
    const adjusted = methods[cashIndex].values[1];
    const old = historicalCash;
    const earnings = methods.find((m) => m.name === "Earnings model")
      ?.values[1];
    const combined = (v: number) =>
      earnings ? blendedPresentValue(earnings, v) : v;
    const band = (v: number) =>
      v < price * 0.9 ? -1 : v > price * 1.1 ? 1 : 0;
    if (
      combined(adjusted) < 0.9 * combined(old) ||
      band(combined(adjusted)) !== band(combined(old)) ||
      (earnings && (old < 0.4 * earnings || old > 1.6 * earnings))
    )
      basisRisk = true;
    reasons.unshift(
      "The sales range limits projected cash growth. The bull case keeps the faster path.",
    );
  }
  if (
    includesCash &&
    positive(p.fcf) &&
    positive(p.revenue) &&
    !(positive(revenueGrowth) && datedSales && datedSales.rate < 0)
  ) {
    const normal = precedingCashMargin(annualRows(r), p, day);
    const compensationMargin = (stockPayRatio * p.fcf) / p.revenue;
    const margin = p.fcf / p.revenue - compensationMargin;
    const historicalMargin = normal ? normal.median - compensationMargin : null;
    if (normal && historicalMargin !== null && margin > 2 * historicalMargin) {
      const cash = methods.find((m) => m.name === "Cash-flow proxy")!;
      const earnings = methods.find((m) => m.name === "Earnings model")
        ?.values[1];
      const blend = (v: number) =>
        earnings ? blendedPresentValue(earnings, v) : v;
      const estimate = blend(cash.values[1]);
      const flatCash = flatCashBase ?? cash.values[1];
      const stress =
        historicalMargin > 0
          ? blend((flatCash * historicalMargin) / margin)
          : null;
      const stressCash = (flatCash * historicalMargin) / margin;
      if (
        estimate > price * 1.1 &&
        (!positive(stress) ||
          stress < price * 0.9 ||
          (cash.values[1] > price * 1.1 && stressCash < price * 0.9))
      )
        marginRisk = true;
      cash.inputs += ` Cash margin stress only. Current ${(100 * margin).toFixed(1)}%, median of ${normal.years} previous years ${(100 * historicalMargin).toFixed(1)}% on the same current stock-pay basis. ${positive(stress) ? "At the prior margin with other assumptions fixed, the base would be " + stress.toFixed(2) + " per share." : "The historical margin cannot support a positive cash model."}`;
      if (positive(stressCash))
        cash.inputs += ` Cash alone at that margin is ${stressCash.toFixed(2)} per share.`;
    }
  }
  if (marginRisk && includesCash)
    reasons.unshift(
      "The latest cash margin is unusually high relative to prior years. Review the lower-margin sensitivity before relying on this estimate.",
    );
  if (
    includesCash &&
    !includesEarnings &&
    split &&
    multiples.length < 4 &&
    now - Date.parse(split) <= 2 * 365.25 * 86400000
  ) {
    basisRisk = true;
    reasons.unshift(
      "After the share split or other adjustment, fewer than four comparable P/E observations are available. Cash flow alone cannot confirm entry.",
    );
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
      const candidate = salesScenario(
        r,
        sales,
        history,
        day,
        split,
        now,
        discountFrom,
      );
      if (candidate) {
        methods.push(candidate);
        reasons.push(
          "Sales multiples are sensitive to margins and funding. Excluded from entry valuation.",
        );
      }
    }
  }
  const ends = integrity.rows.filter(
    (x) =>
      x.currency === p.currency &&
      Date.parse(x.date) >= now - 86400000 &&
      Date.parse(x.date) < now + 2 * 366 * 86400000,
  );
  if (
    methods.length &&
    ends.some(
      (x, i) =>
        i > 0 &&
        Date.parse(x.date) - Date.parse(ends[i - 1].date) < 330 * 86400000,
    )
  ) {
    basisRisk = true;
    reasons.unshift(
      "Annual forecasts have overlapping fiscal calendars or a short transition period. Reconcile the filing dates and trailing results before using this estimate.",
    );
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
      "Atlas averages earnings and cash flow in each scenario. The blend stays within 30% of earnings, including during the discount-rate test. Both original model values remain available.",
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
