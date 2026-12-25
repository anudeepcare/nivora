// Node 20+ • node cross-feed.mjs SAMPLE_DIRECTORY RESEARCH_JSON [RESEARCH_JSON ...]
// Inputs are local, authorized exports. Each .sample holds [metadata, get_financials].
// Only pooled counts go to stdout. No network or application code is used.
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DAY = 86400000;
const finite = Number.isFinite;
const iso = (x) =>
  typeof x === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  finite(Date.parse(x)) &&
  new Date(x).toISOString().slice(0, 10) === x;
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const metrics = [
  "revenue",
  "operatingIncome",
  "netIncome",
  "operatingCashFlow",
  "freeCashFlow",
];
const same = (a, b) =>
  typeof a === "string" &&
  a.toUpperCase().replace(".", "-") === b.toUpperCase().replace(".", "-");
const inUSD = (x) =>
  x == null || x === "USD" || (x.code === "USD" && x.isUsd === true);
const tolerance = (a, b) =>
  Math.max(1_000_000, 0.01 * Math.max(Math.abs(a), Math.abs(b)));

export function compareQuarter(symbol, r, sample) {
  const report = sample?.[1],
    e = r.evidence,
    t = e?.trailingEps;
  const statements = report?.data?.statements,
    periods = statements?.periods,
    q = periods?.[0],
    trail = report?.data?.pe?.trailing;
  if (!report || !q || !trail) return { excluded: "missingPacketOrPeriod" };
  if (
    report.tool !== "get_financials" ||
    report.schemaVersion !== 1 ||
    statements.timeframe !== "quarterly" ||
    !Array.isArray(periods) ||
    e?.source !== "EODHD" ||
    r.company?.assetType !== "stock" ||
    r.company.symbol !== symbol ||
    !same(report.ticker, symbol) ||
    r.demo
  )
    return { excluded: "sourceOrIdentity" };
  for (const part of [
    report,
    report.data,
    statements,
    trail,
    q,
    q.income,
    q.cashFlow,
  ].filter(Boolean)) {
    if (
      part.isPreview ||
      part.sampleCompany ||
      part.available === false ||
      [part.ticker, part.symbol].some((v) => v != null && !same(v, symbol))
    )
      return { excluded: "sourceOrIdentity" };
    if (!inUSD(part.currency) || !inUSD(part.reportedCurrency))
      return { excluded: "currency" };
  }
  if (
    r.company.currency !== "USD" ||
    r.quote?.currency !== "USD" ||
    e.reportingCurrency !== "USD" ||
    statements.currency?.code !== "USD" ||
    statements.currency.isUsd !== true
  )
    return { excluded: "currency" };
  if (
    !t ||
    t.source !== "SentiSense" ||
    t.status !== "aligned" ||
    t.currency !== "USD" ||
    t.value !== t.sentisense ||
    trail.epsTTM !== t.sentisense ||
    !finite(t.sentisense) ||
    !finite(t.eodhd) ||
    trail.basis !== "GAAP_DILUTED" ||
    trail.unavailableReason != null ||
    trail.statementsOverdue !== false
  )
    return { excluded: "noAlignedTrailingAnchor" };
  const end = t.eodhdPeriodEnd,
    other = t.sentiPeriodEnd,
    at = Date.parse(r.retrievedAt),
    seen = Date.parse(report.generatedAt);
  if (
    !iso(end) ||
    !iso(other) ||
    other !== t.periodEnd ||
    other !== trail.periodEndDate ||
    Math.abs(Date.parse(end) - Date.parse(other)) > 14 * DAY ||
    !finite(at) ||
    !finite(seen) ||
    seen > at ||
    at - seen > DAY ||
    Date.parse(other) > seen ||
    Date.parse(end) > at ||
    at - Date.parse(other) > 180 * DAY ||
    at - Date.parse(end) > 180 * DAY
  )
    return { excluded: "periodOrClock" };
  // Undated exported quarters are newest first. Do not use the five fields
  // under test to decide if the dates match.
  const ordinal = (p) =>
    /^Q[1-4]$/.test(p?.fiscalPeriod) && /^\d{4}$/.test(p?.fiscalYear)
      ? 4 * Number(p.fiscalYear) + Number(p.fiscalPeriod[1])
      : NaN;
  if (
    !finite(ordinal(q)) ||
    Math.abs(Number(q.fiscalYear) - Number(other.slice(0, 4))) > 1 ||
    periods.some((p, i) => i > 0 && !(ordinal(p) < ordinal(periods[i - 1]))) ||
    (q.periodEndDate != null && q.periodEndDate !== other) ||
    (q.periodMonths != null && q.periodMonths !== 3) ||
    [q.filingDate, q.secFiling?.filed].some(
      (d) => d != null && (!iso(d) || d < other || Date.parse(d) > seen),
    )
  )
    return { excluded: "unconfirmedFiscalQuarter" };
  const scope = r.facts.filter(
    (f) =>
      f.scope === "quarterly" &&
      f.basis === "Provider" &&
      [
        "revenue",
        "netIncome",
        "operatingIncome",
        "operatingCashFlow",
        "capex",
      ].includes(f.metric),
  );
  if (
    scope.some(
      (f) =>
        f.end > end &&
        iso(f.filed) &&
        Date.parse(f.filed) <= at &&
        f.filed >= f.end,
    )
  )
    return { excluded: "newerStatement" };
  const facts = scope.filter((f) => f.end === end);
  if (
    !facts.length ||
    new Set(facts.map((f) => f.start)).size !== 1 ||
    facts.some((f) => {
      const days = 1 + (Date.parse(end) - Date.parse(f.start)) / DAY;
      const statement = ["operatingCashFlow", "capex"].includes(f.metric)
        ? "Cash_Flow"
        : "Income_Statement";
      return (
        f.id !==
          ["eodhd", symbol, statement, "quarterly", end, f.metric].join(":") ||
        f.currency !== "USD" ||
        f.unit !== "USD" ||
        !iso(f.start) ||
        days < 65 ||
        days > 115 ||
        !iso(f.filed) ||
        f.filed < end ||
        Date.parse(f.filed) > at ||
        f.accession !== ["eodhd", symbol, "quarterly", end, f.filed].join(":")
      );
    })
  )
    return { excluded: "missingOrInvalidQuarterlyFacts" };
  const fact = (key) => {
    const list = facts.filter((f) => f.metric === key);
    return list.length === 1 && finite(list[0].value) ? list[0] : null;
  };
  const op = fact("operatingCashFlow"),
    cap = fact("capex");
  const fcf =
    op && cap && op.accession === cap.accession
      ? op.value - Math.abs(cap.value)
      : null;
  const rows = Object.fromEntries(
    metrics.map((k) => {
      const a = k === "freeCashFlow" ? fcf : fact(k)?.value,
        b = (
          k === "freeCashFlow" || k === "operatingCashFlow"
            ? q.cashFlow
            : q.income
        )?.[k];
      const outcome = !finite(a)
        ? !finite(b)
          ? "missingBoth"
          : "missingEodhd"
        : !finite(b)
          ? "missingSentiSense"
          : a === b
            ? "exact"
            : Math.abs(a - b) <= tolerance(a, b)
              ? "withinTolerance"
              : "exception";
      return [k, { eodhd: a ?? null, sentisense: b ?? null, outcome }];
    }),
  );
  return { end, other, rows };
}
function counts() {
  return {
    compared: 0,
    exact: 0,
    withinTolerance: 0,
    exception: 0,
    missingEodhd: 0,
    missingSentiSense: 0,
    missingBoth: 0,
  };
}
export function audit(directory, files, observe = () => {}) {
  const seen = new Set(),
    report = {
      unit: "USD",
      coverage:
        "Latest quarter per listing with aligned USD trailing EPS period anchors, dates within 14 days, matching issuer and available dated statements. No older-quarter substitution.",
      comparison:
        "Signed amounts. Exact and withinTolerance are disjoint. Absolute difference up to the larger of 1,000,000 USD and 1% of the larger absolute amount qualifies. FCF compares EODHD operating cash less absolute capex on the same filing with SentiSense freeCashFlow.",
      limitations:
        "Agreement between two feeds does not establish accuracy or independent provenance. Definitions can differ. Missing values are excluded from comparisons.",
      listings: 0,
      excluded: {},
      eligible: 0,
      identicalPeriodDates: 0,
      withAnyComparison: 0,
      withAllFiveComparisons: 0,
      withAnyException: 0,
      metrics: Object.fromEntries(metrics.map((k) => [k, counts()])),
      allFields: counts(),
    };
  for (const file of files) {
    const records = read(file);
    for (const [symbol, r] of Object.entries(records)) {
      if (
        !/^[A-Z][A-Z0-9]*(?:[.-][A-Z0-9]+)?$/.test(symbol) ||
        seen.has(symbol)
      )
        throw Error("Unexpected or duplicate listing key");
      seen.add(symbol);
      report.listings++;
      const path = join(directory, symbol + ".sample");
      const item = compareQuarter(
        symbol,
        r,
        existsSync(path) ? read(path) : null,
      );
      observe(symbol, item);
      if (item.excluded) {
        report.excluded[item.excluded] =
          (report.excluded[item.excluded] ?? 0) + 1;
        continue;
      }
      report.eligible++;
      if (item.end === item.other) report.identicalPeriodDates++;
      let matched = 0,
        exceptions = 0;
      for (const [key, { outcome }] of Object.entries(item.rows)) {
        const paired = !outcome.startsWith("missing");
        if (paired) matched++;
        if (outcome === "exception") exceptions++;
        for (const bucket of [report.metrics[key], report.allFields]) {
          bucket[outcome]++;
          if (paired) bucket.compared++;
        }
      }
      if (matched) report.withAnyComparison++;
      if (matched === 5) report.withAllFiveComparisons++;
      if (exceptions) report.withAnyException++;
    }
  }
  return report;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [dir, ...files] = process.argv.slice(2);
  if (!dir || !files.length)
    throw Error(
      "Supply a sample directory and at least one research JSON file",
    );
  console.log(JSON.stringify(audit(dir, files), null, 2));
}
