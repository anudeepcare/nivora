import type { Fact, Research } from "./types.ts";
import { sameProviderSymbol, US_EXCHANGES } from "./provider-symbol.ts";

/** A single completed quarter. Never a consensus, surprise, TTM or inferred EPS.
 * Never infer an SEC filing date from an announcement or another provider. */
export type FiledEps = {
  period: string;
  filed?: string;
  value: number;
  currency: "USD";
  basis: "GAAP_DILUTED";
  source: "SentiSense" | "SEC";
  accession?: string;
  quarterCheck?: "cross-checked";
};
type Row = Record<string, unknown>;
const row = (v: unknown): v is Row =>
  !!v && typeof v === "object" && !Array.isArray(v);
const number = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const day = 86400000;
const date = (v: unknown): v is string =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const stamp = (v: unknown) =>
  typeof v === "string" &&
  date(v.slice(0, 10)) &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v)
    ? Date.parse(v)
    : NaN;
const validAccession = (v: unknown, filed: string): v is string =>
  typeof v === "string" &&
  /^\d{10}-\d{2}-\d{6}$/.test(v) &&
  v.slice(11, 13) === filed.slice(2, 4);
const matches = (v: unknown, symbol: string) =>
  typeof v === "string" && sameProviderSymbol(v, symbol);
const identity = (x: Row, symbol: string) =>
  (x.ticker == null || matches(x.ticker, symbol)) &&
  (x.symbol == null || matches(x.symbol, symbol)) &&
  x.isPreview !== true &&
  x.sampleCompany !== true &&
  x.available !== false &&
  [x.currency, x.reportedCurrency].every((c) => c == null || c === "USD") &&
  [x.basis, x.epsBasis].every((b) => b == null || b === "GAAP_DILUTED") &&
  (x.epsUnit == null ||
    x.epsUnit === "USD/shares" ||
    x.epsUnit === "USD/share") &&
  (x.sharesUnit == null || x.sharesUnit === "shares") &&
  (x.shareUnit == null || x.shareUnit === "shares");

function filedDate(
  value: unknown,
  end: string,
  observed: number,
): value is string {
  return date(value) && value >= end && Date.parse(value) <= observed;
}
function quarter(start: string | null, end: string) {
  if (!date(start)) return false;
  const length = (Date.parse(end) - Date.parse(start)) / day + 1;
  return length >= 65 && length <= 115;
}

// Only the explicit US-GAAP diluted XBRL concept and its own accession qualify.
// A normalized provider column, even if named EPS, is not SEC provenance.
function secFact(f: Fact, now: number): FiledEps | undefined {
  if (
    !date(f.end) ||
    !quarter(f.start, f.end) ||
    !filedDate(f.filed, f.end, now) ||
    !validAccession(f.accession, f.filed) ||
    !/^10-[QK](?:\/A)?$/.test(f.form) ||
    f.basis !== "GAAP" ||
    typeof f.sourceUrl !== "string" ||
    f.unit !== "USD/shares" ||
    f.currency !== "USD" ||
    !number(f.value) ||
    f.id !==
      [
        "us-gaap",
        "EarningsPerShareDiluted",
        f.unit,
        f.start,
        f.end,
        f.accession,
      ].join(":") ||
    !/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/[1-9]\d*\/\d{18}\/$/.test(
      f.sourceUrl,
    ) ||
    !f.sourceUrl.endsWith("/" + f.accession.replaceAll("-", "") + "/") ||
    f.derivedFrom?.length
  )
    return;
  return {
    period: f.end,
    filed: f.filed,
    value: f.value,
    currency: "USD",
    basis: "GAAP_DILUTED",
    source: "SEC",
    accession: f.accession,
  };
}

// Some financial exports carry a dated TTM and newest-first fiscal labels,
// but no date or accession on the quarterly rows. Bind that newest row to a
// matching income statement using both reported amounts. Never extrapolate
// dates for the older quarters or assign an EODHD identifier as an accession.
function matchedStatement(
  r: Research,
  end: string,
  first: Row,
  observed: number,
) {
  if (
    r.evidence?.source !== "EODHD" ||
    !number(first.revenue) ||
    !number(first.netIncome)
  )
    return;
  const statement = r.facts.filter(
    (f) =>
      f.scope === "quarterly" &&
      f.end === end &&
      (f.metric === "revenue" || f.metric === "netIncome") &&
      f.basis === "Provider",
  );
  const base = statement[0];
  if (
    !base ||
    !statement.some((f) => f.metric === "netIncome") ||
    !statement.some((f) => f.metric === "revenue")
  )
    return;
  if (
    !filedDate(base.filed, end, observed) ||
    !quarter(base.start, end) ||
    statement.some(
      (f) =>
        f.start !== base.start ||
        f.filed !== base.filed ||
        f.currency !== "USD" ||
        f.unit !== "USD" ||
        f.value !== first[f.metric] ||
        f.derivedFrom?.length ||
        f.id !==
          [
            "eodhd",
            r.company.symbol,
            "Income_Statement",
            "quarterly",
            end,
            f.metric,
          ].join(":") ||
        f.accession !==
          ["eodhd", r.company.symbol, "quarterly", end, f.filed].join(":"),
    )
  )
    return;
  return base.filed;
}

function senti(r: Research, input: unknown, now: number): FiledEps | undefined {
  const symbol = r.company.symbol,
    anchor = r.evidence?.trailingEps;
  if (
    !anchor ||
    anchor.source !== "SentiSense" ||
    anchor.status !== "aligned" ||
    anchor.currency !== "USD" ||
    !date(anchor.periodEnd) ||
    anchor.periodEnd !== anchor.sentiPeriodEnd ||
    !date(anchor.eodhdPeriodEnd) ||
    Math.abs(Date.parse(anchor.eodhdPeriodEnd) - Date.parse(anchor.periodEnd)) >
      14 * day ||
    !number(anchor.value) ||
    anchor.value !== anchor.sentisense ||
    !number(anchor.eodhd) ||
    Math.sign(anchor.eodhd) !== Math.sign(anchor.value) ||
    Math.abs(anchor.value - anchor.eodhd) >
      Math.max(0.1, 0.05 * Math.abs(anchor.value)) + 1e-8 ||
    !row(input) ||
    !identity(input, symbol) ||
    !row(input.data) ||
    !identity(input.data, symbol)
  )
    return;
  const packet = input.data,
    exp = input.tool === "get_financials" && input.schemaVersion === 1;
  const observed = stamp(exp ? input.generatedAt : input.retrievedAt);
  if (
    !number(observed) ||
    observed > now ||
    now - observed > day ||
    Date.parse(anchor.periodEnd) > observed
  )
    return;
  if (exp) {
    if (
      (input.source != null && input.source !== "SentiSense") ||
      (input.status != null && input.status !== "available")
    )
      return;
    const t = row(packet.pe) ? packet.pe.trailing : null;
    if (
      !matches(input.ticker, symbol) ||
      !row(t) ||
      t.basis !== "GAAP_DILUTED" ||
      t.unavailableReason != null ||
      t.statementsOverdue !== false ||
      t.periodEndDate !== anchor.periodEnd ||
      t.epsTTM !== anchor.value ||
      !identity(t, symbol)
    )
      return;
  } else if (
    input.source !== "SentiSense" ||
    input.dataset !== "fundamentalsQuarterly" ||
    input.status !== "available" ||
    input.isPreview !== false ||
    !matches(input.symbol, symbol) ||
    !matches(packet.ticker, symbol)
  )
    return;
  const data = exp ? packet.statements : packet;
  if (
    !row(data) ||
    data.sampleCompany === true ||
    data.isPreview === true ||
    (data.ticker != null && !matches(data.ticker, symbol)) ||
    (data.symbol != null && !matches(data.symbol, symbol)) ||
    (data.reportedCurrency != null && data.reportedCurrency !== "USD") ||
    (data.basis != null && data.basis !== "GAAP_DILUTED") ||
    (data.epsBasis != null && data.epsBasis !== "GAAP_DILUTED") ||
    data.timeframe !== "quarterly" ||
    !Array.isArray(data.periods) ||
    data.periods.length < 4 ||
    (exp
      ? !row(data.currency) ||
        data.currency.code !== "USD" ||
        data.currency.isUsd !== true
      : data.reportedCurrency !== "USD")
  )
    return;
  const end = anchor.periodEnd;
  let previous = Infinity,
    later = Infinity,
    sum = 0;
  const used = new Set<number>();
  for (const [i, item] of data.periods.entries()) {
    if (
      !row(item) ||
      !identity(item, symbol) ||
      typeof item.fiscalPeriod !== "string" ||
      !/^Q[1-4]$/.test(item.fiscalPeriod) ||
      (typeof item.fiscalYear !== "string" && !number(item.fiscalYear)) ||
      !/^\d{4}$/.test(String(item.fiscalYear))
    )
      return;
    const fiscal =
      Number(item.fiscalYear) * 4 + Number(String(item.fiscalPeriod).slice(1));
    if (used.has(fiscal) || fiscal >= previous) return;
    used.add(fiscal);
    if (i >= 4) {
      if (
        item.periodEndDate != null &&
        (!date(item.periodEndDate) || Date.parse(item.periodEndDate) >= later)
      )
        return;
      previous = fiscal;
      continue;
    }
    if (
      (i > 0 && previous - fiscal !== 1) ||
      (i === 0 &&
        Math.abs(Number(item.fiscalYear) - Number(end.slice(0, 4))) > 1)
    )
      return;
    previous = fiscal;
    const income = exp ? item.income : item;
    if (
      !row(income) ||
      !identity(income, symbol) ||
      !number(income.epsDiluted) ||
      (exp &&
        item.epsDiluted != null &&
        item.epsDiluted !== income.epsDiluted) ||
      (item.periodMonths != null && item.periodMonths !== 3)
    )
      return;
    if (!exp || item.periodEndDate != null) {
      if (!date(item.periodEndDate)) return;
      const t = Date.parse(item.periodEndDate);
      if (
        i === 0
          ? item.periodEndDate !== end
          : later - t < 65 * day || later - t > 115 * day
      )
        return;
      if (
        item.filingDate != null &&
        !filedDate(item.filingDate, item.periodEndDate, observed)
      )
        return;
      later = t;
    }
    sum += income.epsDiluted;
  }
  if (
    !number(sum) ||
    Math.abs(sum - anchor.value) >
      Math.max(0.05, 0.01 * Math.abs(anchor.value)) + 1e-8 ||
    Math.sign(sum) !== Math.sign(anchor.value) ||
    (anchor.fourQuarterSum != null &&
      (!number(anchor.fourQuarterSum) ||
        Math.abs(sum - anchor.fourQuarterSum) > 1e-7))
  )
    return;
  const first = data.periods[0],
    income = exp ? first.income : first;
  // The last quarter can be a residual. Never infer its EPS by subtracting
  // quarters. Require a supplied diluted observation plus an independent
  // check on statement amounts and the denominator, even with an accession.
  const residualRisk = first.fiscalPeriod === "Q4";
  const shares = income.weightedAverageSharesDiluted;
  if ((exp || shares != null) && (!Number.isSafeInteger(shares) || shares <= 0))
    return;
  if (
    shares != null &&
    r.facts.some(
      (f) =>
        f.scope === "quarterly" &&
        f.metric === "weightedShares" &&
        (f.end === anchor.eodhdPeriodEnd || f.end === end) &&
        (f.unit !== "shares" ||
          f.currency != null ||
          !number(f.value) ||
          Math.abs(f.value / shares - 1) > 0.01),
    )
  )
    return;
  const sec = first.secFiling;
  if (sec != null && !row(sec)) return;
  const accession = sec?.accession ?? first.accessionNumber ?? first.accession;
  const explicit = sec?.filed ?? first.filingDate;
  const matched = matchedStatement(r, anchor.eodhdPeriodEnd, income, observed);
  if (
    (sec && first.filingDate != null && sec.filed !== first.filingDate) ||
    [first.accessionNumber, first.accession].some(
      (v) => v != null && v !== accession,
    )
  )
    return;
  if (residualRisk) {
    const period = anchor.eodhdPeriodEnd;
    const weighted = r.facts.filter(
      (f) =>
        f.metric === "weightedShares" &&
        f.scope === "quarterly" &&
        f.end === period,
    );
    const revenue = r.facts.find(
      (f) =>
        f.scope === "quarterly" &&
        f.end === period &&
        f.metric === "revenue" &&
        f.basis === "Provider",
    );
    const w = weighted[0];
    if (
      !matched ||
      !revenue ||
      weighted.length !== 1 ||
      !number(shares) ||
      shares <= 0 ||
      w.basis !== "Provider" ||
      w.filed !== matched ||
      w.start !== revenue.start ||
      w.accession !== revenue.accession ||
      w.id !== revenue.id + ":weightedShares" ||
      w.form !== "EODHD split-adjusted weighted-average diluted shares" ||
      w.value !== shares ||
      w.derivedFrom?.length ||
      !number(income.netIncome) ||
      Math.abs(income.netIncome / shares - income.epsDiluted) > 0.00500001
    )
      return;
  }
  const filed = explicit ?? matched;
  if (
    !filedDate(filed, end, observed) ||
    (matched && matched !== filed) ||
    (sec != null && (!sec.accession || !sec.filed)) ||
    (accession != null && !validAccession(accession, filed)) ||
    (exp && sec == null && !matched) ||
    (!exp && (!explicit || first.periodMonths !== 3))
  )
    return;
  return {
    period: end,
    ...(explicit ? { filed } : {}),
    value: income.epsDiluted,
    ...(residualRisk ? { quarterCheck: "cross-checked" as const } : {}),
    currency: "USD",
    basis: "GAAP_DILUTED",
    source: "SentiSense",
    ...(accession ? { accession } : {}),
  };
}

export function reconcileFiledEps(
  r: Research,
  quarters?: unknown,
): FiledEps | undefined {
  const now = stamp(r.retrievedAt),
    c = r.company,
    split = r.evidence?.lastSplitDate;
  if (
    !number(now) ||
    r.demo ||
    c.assetType !== "stock" ||
    c.foreignListing ||
    c.currency !== "USD" ||
    !c.symbol ||
    !US_EXCHANGES.some((x) => x === c.exchange?.trim().toUpperCase()) ||
    r.quote.currency !== "USD" ||
    (r.evidence && r.evidence.reportingCurrency !== "USD") ||
    (split != null && !date(split))
  )
    return;
  const observed = quarters == null ? undefined : senti(r, quarters, now);
  if (quarters != null && !observed) return;
  const facts = r.facts.filter(
    (f) => f.metric === "eps" && f.scope === "quarterly" && f.basis === "GAAP",
  );
  const end =
    observed?.period ??
    facts
      .map((f) => f.end)
      .sort()
      .at(-1);
  if (
    !date(end) ||
    Date.parse(end) > now ||
    now - Date.parse(end) > 180 * day ||
    (r.evidence?.trailingEps && r.evidence.trailingEps.periodEnd !== end) ||
    (split && Date.parse(split) <= now && end < split)
  )
    return;
  let selected = observed;
  for (const fact of facts) {
    if (!date(fact.end) || fact.end > end) return;
    if (fact.end !== end) continue;
    const direct = secFact(fact, now);
    if (
      !direct ||
      (selected && selected.value !== direct.value) ||
      (selected?.accession === direct.accession &&
        selected?.filed &&
        selected.filed !== direct.filed)
    )
      return;
    if (selected?.source !== "SEC" || direct.filed! > selected.filed!)
      selected = direct;
  }
  return selected;
}
