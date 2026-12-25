/**
 * Offline replay with Node 24. Arguments are the two licensed EODHD folders
 * (*.fund.json, *.daily.csv), the matching R86.2 private audit-live250.json
 * files and the R86.2 external-reference.json comparison used to select 207.
 * Run from the web project with
 * node --experimental-strip-types verification/r86.3/earnings-study.mjs \
 *   PRIMARY_DIR ADDITIONAL_DIR PRIMARY_AUDIT ADDITIONAL_AUDIT REFERENCE_JSON \
 *   > verification/r86.3/earnings-study.json
 * All report figures are aggregates. No reference prices or targets enter a fit.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cycleAdjustedMultiples } from "../../lib/atlas-value-v2.ts";
const [primary, extra, primaryAudit, extraAudit, reference] =
  process.argv.slice(2);
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const cutoff = "2026-12-24";
const day = 86400000;
const age = (a, b) => (Date.parse(a) - Date.parse(b)) / day;
const valid = (x) =>
  typeof x === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(x) &&
  Number.isFinite(Date.parse(x)) &&
  new Date(x).toISOString().slice(0, 10) === x;
const rounded = (n) => Number(n.toFixed(6));
function quantile(arr, q = 0.5) {
  const a = [...arr].sort((x, y) => x - y);
  const at = q * (a.length - 1);
  return a[Math.floor(at)] + (a[Math.ceil(at)] - a[Math.floor(at)]) * (at % 1);
}
// A common shift to all log multiples moves the fitted center by that shift.
// It leaves clipping, dispersion and persistence unchanged. Recover the old
// fit via this identity and check it against every archived earnings base.
function fits(points, forecast, term) {
  const newFit = cycleAdjustedMultiples(points, forecast, "earnings", term);
  const median = quantile(points.slice(-8).map((x) => x.eps));
  const shift = Math.max(forecast / median, median / forecast);
  const oldExponent = Math.min(0.5, Math.max(0, ((shift - 1.25) * 2) / 3));
  const ratio =
    (points.at(-1).eps / forecast) ** (oldExponent - newFit.normalization);
  const current = newFit.pe.map((pe) => forecast * pe);
  return { old: current.map((v) => v * ratio), current };
}
function reversals(row, vendor, now) {
  const old = row.atlas.methods.find((x) => x.name === "Earnings model");
  if (!old) return null;
  const date = old.inputs.split(" ")[2];
  const term = age(date, now) / 365.25;
  const annual = vendor.Earnings.Trend[date];
  const mean = Number(annual.earningsEstimateAvg);
  const lo = Number(annual.earningsEstimateLow ?? 0.8 * mean);
  const hi = Number(annual.earningsEstimateHigh ?? 1.2 * mean);
  assert(lo > 0 && lo <= mean && mean <= hi);
  const center = fits(row.multiples, mean, term);
  const error = Math.abs(center.old[1] / 1.1 ** term - old.values[1]);
  assert(error < 1e-6, "Archived earnings fit mismatch");
  let prev = null;
  const out = { old: false, current: false, error, flat: lo === hi };
  for (let j = 0; j <= 100; j++) {
    const f = lo + (j * (hi - lo)) / 100;
    const z = fits(row.multiples, f, term);
    if (prev)
      for (const key of ["old", "current"]) {
        if (z[key].some((v, i) => v < prev[key][i] - 1e-10)) out[key] = true;
      }
    prev = z;
  }
  return out;
}
function publishedReports(vendor, dir, ticker) {
  const split = vendor.SplitsDividends?.LastSplitDate;
  const floor = valid(split) && split <= cutoff ? split : "";
  const income = vendor.Financials.Income_Statement;
  const close = readFileSync(join(dir, ticker + ".daily.csv"), "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(","))
    .filter(([d]) => valid(d) && d <= cutoff)
    .map((row) => ({ day: row[0], price: Number(row[4]) }))
    .filter((x) => x.price > 0)
    .sort((a, b) => a.day.localeCompare(b.day));
  const reports = [];
  for (const entry of Object.values(vendor.Earnings.History)) {
    const period = entry.date;
    let release = entry.reportDate;
    if (
      (entry.currency || income.currency_symbol) !== "USD" ||
      !valid(period) ||
      !valid(release) ||
      !Number.isFinite(entry.epsActual) ||
      period < floor ||
      release >= cutoff
    )
      continue;
    if (period > release && age(period, release) <= 7) {
      const filing = income.quarterly[period]?.filing_date;
      if (valid(filing) && filing >= period && filing < cutoff)
        release = filing;
    }
    if (period > release) continue;
    const priced = close.find((x) => x.day > release);
    if (!priced || age(priced.day, release) > 10) continue;
    reports.push({ period, release, eps: entry.epsActual, ...priced });
  }
  // Each report is processed in order of release. A broken quarter sequence,
  // repeated close or out-of-order period resets the current history.
  return reports.sort(
    (a, b) =>
      a.release.localeCompare(b.release) || a.period.localeCompare(b.period),
  );
}
function historical(vendor, dir, ticker) {
  const reports = publishedReports(vendor, dir, ticker);
  const outcomes = [];
  let quarters = [],
    points = [];
  for (let j = 0; j < reports.length; j++) {
    const r = reports[j];
    if (
      j &&
      (!(
        age(r.period, reports[j - 1].period) >= 65 &&
        age(r.period, reports[j - 1].period) <= 115
      ) ||
        r.day <= reports[j - 1].day)
    ) {
      quarters = [];
      points = [];
    }
    quarters = [...quarters.slice(-3), r.eps];
    if (quarters.length < 4) continue;
    const trailing = quarters.reduce((a, b) => a + b, 0);
    if (trailing <= 0) {
      points = [];
      continue;
    }
    points = [
      ...points.slice(-15),
      { eps: trailing, multiple: r.price / trailing },
    ];
    if (points.length < 4) continue;
    // Undated historical estimates could include the next quarter's revisions.
    // Repeat the last published quarter as the single missing quarter instead.
    const forecast = quarters.slice(1).reduce((a, b) => a + b, r.eps);
    if (forecast <= 0) continue;
    const estimated = fits(points, forecast, 0.25);
    // Only here do we use the following release, solely for outcome matching.
    const next = reports[j + 1];
    if (
      !next ||
      next.release <= r.day ||
      age(next.period, r.period) < 65 ||
      age(next.period, r.period) > 115
    )
      continue;
    const err = (v) => 100 * Math.abs(v / next.price - 1);
    outcomes.push({
      ticker,
      year: next.day.slice(0, 4),
      old: err(estimated.old[1]),
      current: err(estimated.current[1]),
      unchanged: err(r.price),
    });
  }
  return outcomes;
}
function summary(rows) {
  const stats = {
    observations: rows.length,
    issuers: new Set(rows.map((x) => x.ticker)).size,
  };
  if (!rows.length) return stats;
  for (const key of ["old", "current", "unchanged"]) {
    const x = rows.map((row) => row[key]);
    stats[key] = {
      medianAbsolutePct: rounded(quantile(x)),
      p90AbsolutePct: rounded(quantile(x, 0.9)),
      meanAbsolutePct: rounded(x.reduce((a, b) => a + b, 0) / x.length),
    };
  }
  return stats;
}
function cohort(dir, audit, filter) {
  const { audit: all, now } = json(audit);
  const rows = all.filter(filter);
  const tests = [],
    outcomes = [];
  let estimateCount = 0;
  for (const row of rows) {
    const vendor = json(join(dir, row.symbol + ".fund.json"));
    assert.equal(vendor.General.Code, row.symbol);
    estimateCount += Object.values(vendor.Earnings.History).filter(
      (x) => x.epsEstimate != null,
    ).length;
    const test = reversals(row, vendor, now);
    if (test) tests.push(test);
    outcomes.push(...historical(vendor, dir, row.symbol));
  }
  const reversal = {
    earningsMethods: tests.length,
    otherOrNoMethod: rows.length - tests.length,
    flatForecastRanges: tests.filter((x) => x.flat).length,
    maxArchivedErrorUsd: Math.max(...tests.map((x) => x.error)),
    oldReversals: tests.filter((x) => x.old).length,
    currentReversals: tests.filter((x) => x.current).length,
  };
  assert.equal(reversal.currentReversals, 0);
  return {
    companies: rows.length,
    undatedQuarterlyEstimates: estimateCount,
    reversal,
    nextReport: {
      overall: summary(outcomes),
      before2026: summary(outcomes.filter((x) => x.year < "2026")),
      during2026: summary(outcomes.filter((x) => x.year === "2026")),
    },
  };
}
const paired = json(reference).rows;
const report = {
  cutoff,
  method: [
    "The primary cohort is the 207 firms with paired gaps in the archived comparison. The additional cohort is separate. Neither comparison prices nor reference fair values enter the calculations.",
    "The revision sweep tests 101 evenly spaced EPS forecasts inside each provider range. A missing side uses the original 20% stress. The sweep checks forecast times each fitted multiple with history and horizon fixed. It does not test the final blended valuation or simultaneous changes to other inputs.",
    "The quarterly study uses dated USD actuals and the next raw close strictly after each release. A provider period up to seven days after release requires a later matching filing date. Periods before the last split are excluded. Four successive positive trailing-year P/E observations are required.",
    "There is no timestamp for when each historical consensus estimate became available. The synthetic next-quarter EPS repeats the latest reported quarter. Add it to the three most recent published quarters. Only positive projections qualify.",
    "At a fixed quarter-year horizon, compare the two undiscounted earnings projections and the unchanged starting close against exactly the same next-report closes. Errors use the next close as the denominator. Each matched outcome counts once.",
    "This is a retrospective sensitivity check, with overlapping observations, current-cohort selection, possible revisions and survivor bias. It does not validate an analyst forecast, a live strategy or intrinsic value.",
  ],
  primary: cohort(
    primary,
    primaryAudit,
    (x) => paired[x.symbol]?.gapChangePct != null,
  ),
  additional: cohort(extra, extraAudit, () => true),
};
assert.equal(report.primary.companies, 207);
assert.equal(report.additional.companies, 414);
console.log(JSON.stringify(report, null, 2));
