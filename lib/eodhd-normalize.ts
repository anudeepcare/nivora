import { eodTrailingEps } from "./eps-reconciliation.ts";
import { eodLogoUrl } from "./logo-policy.ts";
import type { Candle, Company, Fact, Metric, Quote } from "./types";
import { numeric, normalizeBars } from "./market.ts";
import { equityQuoteMove } from "./quote-change.ts";
import { isClosingTime, usQuoteClock } from "./quote-clock.ts";
import {
  providerSymbol,
  providerIdentity,
  US_EXCHANGES,
} from "./provider-symbol.ts";
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 10000) : "");
const date = (v: unknown) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v.slice(0, 10)) &&
  Number.isFinite(Date.parse(v))
    ? v.slice(0, 10)
    : null;
const entries = (v: any): any[] =>
  v && typeof v === "object" ? Object.values(v) : [];
export const eodSource =
  "https://eodhd.com/financial-apis/stock-etfs-fundamental-data-feeds";
export function eodTicker(input: string) {
  const symbol = providerSymbol(input);
  return symbol.includes("/")
    ? symbol.replace("/", "-") + ".CC"
    : symbol.replaceAll(".", "-") + ".US";
}
/** Directory payloads use actual US venues while search uses composite US. */
export function normalizeEodSearch(raw: unknown): Company[] {
  if (!Array.isArray(raw)) return [];
  const rows: Company[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const exchange = String(x.Exchange ?? "").toUpperCase();
    if (exchange === "CC" && /^[A-Z0-9]{2,12}-USD$/.test(x.Code))
      rows.push({
        symbol: x.Code.replace("-", "/"),
        name: text(x.Name) || x.Code,
        exchange: "Crypto",
        currency: "USD",
        assetType: "crypto",
      });
    else if (
      (US_EXCHANGES as readonly string[]).includes(exchange) &&
      x.Currency === "USD" &&
      [
        "Common Stock",
        "Preferred Stock",
        "ETF",
        "American Depositary Receipt",
        "Depositary Receipt",
        "REIT",
      ].includes(x.Type)
    ) {
      try {
        const symbol = providerSymbol(`US:${x.Code}`);
        rows.push({
          symbol,
          name: text(x.Name) || symbol,
          exchange,
          currency: "USD",
          assetType: "stock",
        });
      } catch {
        /* Unrouteable identities are not advertised. */
      }
    }
  }
  return [
    ...new Map(rows.map((x) => [providerIdentity(x.symbol), x])).values(),
  ];
}
// Live v1 is a snapshot. Its timestamp alone cannot establish an extended
// trade. Those require a separately timed Live v2 or streaming observation.
function delayedWindow(ms: number, now: number) {
  if (ms > 0 && ms <= now) {
    const at = usQuoteClock(ms);
    if (isClosingTime(ms)) return "Regular close";
    if (at.scheduled && at.minutes >= 570 && at.minutes < at.close)
      return "Delayed quote";
  }
  return "Last available quote";
}
export function normalizeEodQuote(
  symbol: string,
  raw: any,
  now = Date.now(),
): Quote {
  if (String(raw?.code ?? "").toUpperCase() !== eodTicker(symbol))
    throw Error("Quote belongs to a different instrument");
  const suppliedCurrency =
    raw?.currency ?? raw?.currency_code ?? raw?.CurrencyCode;
  if (
    suppliedCurrency != null &&
    String(suppliedCurrency).toUpperCase() !== "USD"
  )
    throw Error("Quote currency does not match the requested USD listing");
  const stamp = numeric(raw.timestamp),
    ms = stamp == null ? NaN : stamp * 1000;
  const asOf =
    Number.isFinite(ms) && ms > 0 && ms < 8.64e15
      ? new Date(ms).toISOString()
      : null;
  // Keep the strict weekday safety window even on scheduled holidays.
  // The display label for a previous close is independent of this limit.
  const current = usQuoteClock(now),
    weekday = new Date(current.day).getUTCDay();
  const extendedWindow =
    weekday >= 1 &&
    weekday <= 5 &&
    current.minutes >= 240 &&
    current.minutes < 1200;
  const crypto = symbol.includes("/"),
    price = numeric(raw.close);
  return {
    price: price != null && price > 0 ? price : null,
    previousClose: numeric(raw.previousClose),
    changePct: crypto
      ? (numeric(raw.change_p) ??
        equityQuoteMove(price, numeric(raw.previousClose), null))
      : equityQuoteMove(
          price,
          numeric(raw.previousClose),
          numeric(raw.change_p),
        ),
    currency: "USD",
    asOf,
    source: "EODHD · delayed / indicative",
    session: crypto
      ? "Continuous market · indicative"
      : delayedWindow(asOf && price != null && price > 0 ? ms : NaN, now),
    stale:
      price == null ||
      price <= 0 ||
      !asOf ||
      ms > now + 60000 ||
      now - ms >
        (crypto ? 20 * 60000 : extendedWindow ? 45 * 60000 : 4 * 86400000),
  };
}
export function normalizeEodBars(
  raw: unknown,
  intraday = false,
  splits: unknown = [],
  asOf = new Date().toISOString(),
): Candle[] {
  if (!Array.isArray(raw)) return [];
  const day = asOf.slice(0, 10);
  // Applying a repeated corporate action twice would reprice the entire past.
  // Withhold the series when we cannot establish one valid ratio per day.
  const ratios = new Map<string, number>();
  if (!intraday) {
    if (!Array.isArray(splits)) return [];
    for (const x of splits) {
      const d = date(x?.date);
      if (!d || new Date(d).toISOString().slice(0, 10) !== d) return [];
      if (d > day) continue;
      const match = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(
        String(x.split).trim(),
      );
      if (!match) return [];
      const ratio = Number(match[1]) / Number(match[2]);
      if (!Number.isFinite(ratio) || ratio <= 0) return [];
      if (ratios.has(d) && ratios.get(d) !== ratio) return [];
      ratios.set(d, ratio);
    }
  }
  const actions = Array.from(ratios, ([date, ratio]) => ({ date, ratio }));
  return normalizeBars(
    raw.map((x) => {
      if (!x || typeof x !== "object") return null;
      const d = String(x.date ?? x.datetime ?? "").slice(0, 10);
      const factor = intraday
        ? 1
        : actions.filter((s) => s.date > d).reduce((v, s) => v / s.ratio, 1);
      return {
        datetime: intraday ? x.datetime : x.date,
        open: numeric(x.open) == null ? null : Number(x.open) * factor,
        high: numeric(x.high) == null ? null : Number(x.high) * factor,
        low: numeric(x.low) == null ? null : Number(x.low) * factor,
        close: numeric(x.close) == null ? null : Number(x.close) * factor,
        volume: x.volume,
      };
    }),
    intraday,
    Date.parse(asOf),
  ).filter((x) => x.time.slice(0, 10) <= day);
}
export type EodEvidence = {
  trailingEps?: import("./types").TrailingEps;
  updatedAt: string | null;
  estimateObservation?: {
    source: "EODHD calendar/trends" | "SentiSense analyst estimates";
    observedAt: string;
  };
  /** Latest provider-reported split date; historical EPS basis must be checked. */
  lastSplitDate?: string | null;
  /** Optional field observations supplied explicitly by a source. A dataset
   * update timestamp alone does not establish these economic observation dates. */
  listingObservations?: {
    marketCap: { asOf: string; currency: string; shareBasis: string };
    shares: { asOf: string; unit: "shares"; shareBasis: string };
    price?: {
      value: number;
      asOf: string;
      currency: string;
      shareBasis: string;
    };
  };
  reportedShareObservation?: {
    value: number;
    asOf: string;
    observedAt: string;
    unit: "shares";
    shareBasis: string;
    sourceUrl: string;
    securityType: "ordinary-common";
    sourceField: string;
  };
  source: string;
  reportingCurrency: string | null;
  highlights: Record<string, number | null>;
  multiples: Record<string, number | null>;
  consensus: {
    rating: number | null;
    target: number | null;
    targetAsOf?: string;
    targetSource?: "SentiSense analyst consensus";
    targetAnalysts?: number | null;
    low?: number | null;
    high?: number | null;
    strongBuy: number | null;
    buy: number | null;
    hold: number | null;
    sell: number | null;
    strongSell: number | null;
  };
  ownership: {
    outstanding?: number | null;
    institutions: number | null;
    insiders: number | null;
    float: number | null;
  };
  holders: {
    name: string;
    date: string;
    shares: number | null;
    percent: number | null;
    change: number | null;
  }[];
  earnings: {
    date: string;
    period: string;
    time: string;
    currency?: string | null;
    actual: number | null;
    estimate: number | null;
    surprise: number | null;
  }[];
  estimates: {
    date: string;
    period: string;
    frequency: string;
    currency: string | null;
    revenue: number | null;
    revenueLow: number | null;
    revenueHigh: number | null;
    eps: number | null;
    epsLow: number | null;
    epsHigh: number | null;
    analysts: number | null;
    revenueAnalysts?: number | null;
  }[];
  insiders: {
    name: string;
    date: string;
    filed: string;
    code: string;
    change: number | null;
    price: number | null;
  }[];
  profile: {
    description: string;
    sector: string;
    industry: string;
    country: string;
    employees: number | null;
    website: string | null;
    logo: string | null;
  };
};
// Fundamentals may key rows by date or by index, or group them by
// frequency. A numeric key cannot identify a fiscal period. Use the reported
// period label or the explicit group and discard contradictory observations.
function normalizeFundamentalTrends(
  trends: unknown,
  reportingCurrency: string,
  symbol: string,
): EodEvidence["estimates"] {
  const rows: EodEvidence["estimates"] = [];
  if (!trends || typeof trends !== "object") return rows;
  const add = (raw: unknown, key: string, group: string) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const x = raw as Record<string, unknown>;
    const keyEnd = /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
    const end = date(x.date ?? keyEnd);
    if (
      !end ||
      (keyEnd && keyEnd !== end) ||
      (x.date != null && x.date !== end) ||
      new Date(end).toISOString().slice(0, 10) !== end ||
      (x.code != null && x.code !== symbol && x.code !== eodTicker(symbol))
    )
      return;
    const period = text(x.period).trim();
    const annual = /^(annual|year|yearly)$/i.test(group);
    const quarter = /^quarter(ly)?$/i.test(group);
    const yearLabel = /^(?:[+-]?\d+y|FY\s*\d{4})$/i.test(period);
    const quarterLabel = /^(?:[+-]?\d+q|Q[1-4](?:\s*\d{4})?)$/i.test(period);
    if ((annual && quarterLabel) || (quarter && yearLabel)) return;
    const eps = numeric(x.earningsEstimateAvg);
    const revenue = numeric(x.revenueEstimateAvg);
    if (eps === null && revenue === null) return;
    const analysts = numeric(x.earningsEstimateNumberOfAnalysts);
    const revenueAnalysts = numeric(x.revenueEstimateNumberOfAnalysts);
    rows.push({
      date: end,
      period: period.replace(/^FY\s+(\d{4})$/i, "FY$1"),
      frequency:
        annual || yearLabel
          ? "Annual"
          : quarter || quarterLabel
            ? "Quarterly"
            : "Unknown",
      currency: text(x.currency).trim() || reportingCurrency || null,
      revenue,
      revenueLow: numeric(x.revenueEstimateLow),
      revenueHigh: numeric(x.revenueEstimateHigh),
      eps,
      epsLow: numeric(x.earningsEstimateLow),
      epsHigh: numeric(x.earningsEstimateHigh),
      revenueAnalysts:
        revenueAnalysts != null &&
        Number.isInteger(revenueAnalysts) &&
        revenueAnalysts > 0
          ? revenueAnalysts
          : null,
      analysts:
        analysts != null && Number.isInteger(analysts) && analysts > 0
          ? analysts
          : null,
    });
  };
  for (const [key, value] of Object.entries(trends)) {
    if (!value || typeof value !== "object") continue;
    if ("date" in value || /^\d{4}-\d{2}-\d{2}$/.test(key))
      add(value, key, key);
    else
      for (const [subkey, row] of Object.entries(value)) add(row, subkey, key);
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** Calendar/trends is a separate dataset, not a newer company fundamental
 * revision. Use the documented period label and exact requested listing.
 * Ambiguous duplicates are excluded rather than selecting arbitrary values. */
export function normalizeEodCalendarTrends(
  symbol: string,
  raw: unknown,
  currency: string | null,
  observedAt: string,
): EodEvidence["estimates"] {
  const now = Date.parse(observedAt),
    ticker = eodTicker(symbol);
  if (
    !currency ||
    !/^[A-Z]{3}$/.test(currency) ||
    !Number.isFinite(now) ||
    !raw ||
    typeof raw !== "object"
  )
    return [];
  const data = raw as { symbols?: unknown; trends?: unknown };
  if (
    data.symbols !== ticker ||
    !Array.isArray(data.trends) ||
    data.trends.length !== 1 ||
    !Array.isArray(data.trends[0])
  )
    return [];
  const rows = new Map<string, EodEvidence["estimates"][number]>();
  const conflicts = new Set<string>();
  for (const row of data.trends[0]) {
    if (!row || row.code !== ticker || !/^[+-]?\d+y$/i.test(text(row.period)))
      continue;
    const end = date(row.date),
      stamp = Date.parse(end ?? "");
    if (
      !end ||
      row.date !== end ||
      new Date(stamp).toISOString().slice(0, 10) !== end ||
      stamp < now - 120 * 86400000 ||
      stamp > now + 1461 * 86400000 ||
      (row.currency && row.currency !== currency)
    )
      continue;
    const eps = numeric(row.earningsEstimateAvg),
      revenue = numeric(row.revenueEstimateAvg);
    if (eps === null && (revenue === null || revenue < 0)) continue;
    const revenueCount = numeric(row.revenueEstimateNumberOfAnalysts);
    const value = {
      date: end,
      period: row.period,
      frequency: "Annual",
      currency,
      revenue: revenue != null && revenue >= 0 ? revenue : null,
      revenueLow: numeric(row.revenueEstimateLow),
      revenueHigh: numeric(row.revenueEstimateHigh),
      eps,
      epsLow: numeric(row.earningsEstimateLow),
      epsHigh: numeric(row.earningsEstimateHigh),
      analysts: numeric(row.earningsEstimateNumberOfAnalysts),
      revenueAnalysts:
        revenueCount != null &&
        Number.isInteger(revenueCount) &&
        revenueCount > 0
          ? revenueCount
          : null,
    };
    const prev = rows.get(end);
    if (prev && JSON.stringify(prev) !== JSON.stringify(value))
      conflicts.add(end);
    else rows.set(end, value);
  }
  return [...rows.values()]
    .filter((row) => !conflicts.has(row.date))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Documented EOD balance-sheet identities, confined to one row/currency.
 * https://eodhd.com/financial-academy/financial-faq/fundamentals-glossary-common-stock
 * Never add shortLongTermDebt separately: its inclusion varies by issuer.
 * Missing components stay missing, and conflicting complete identities withhold debt. */
function recoverEodDebt(row: Record<string, unknown>) {
  const candidates: { value: number; fields: string[] }[] = [];
  const short = numeric(row.shortTermDebt),
    long = numeric(row.longTermDebtTotal),
    net = numeric(row.netDebt),
    cash = numeric(row.cash);
  if (short != null && short >= 0 && long != null && long >= 0)
    candidates.push({
      value: short + long,
      fields: ["shortTermDebt", "longTermDebtTotal"],
    });
  // The provider defines this identity using its cash field. Do not substitute
  // investments, restricted cash or another field with an unknown denominator.
  if (net != null && cash != null && cash >= 0)
    candidates.push({ value: net + cash, fields: ["netDebt", "cash"] });
  if (
    !candidates.length ||
    candidates.some((x) => !Number.isFinite(x.value) || x.value < 0)
  )
    return null;
  const first = candidates[0];
  if (
    candidates.some(
      (x) =>
        Math.abs(x.value - first.value) >
        Math.max(1, Math.abs(first.value) * 1e-8),
    )
  )
    return null;
  return first;
}
// Some annual exports omit the aggregate income currency. Recover it only
// for a verified fiscal year, never from the listing or an analyst estimate.
// Each quarter must explicitly report in USD. Both annual totals must tie.
function confirmedUsdYear(income: any, end: unknown, day: string) {
  if (income?.currency_symbol != null || typeof end !== "string" || !date(end))
    return false;
  const ordered = (rows: unknown) =>
    entries(rows)
      .filter((r) => date(r?.date) && r.date <= end)
      .sort((a, b) => b.date.localeCompare(a.date));
  const quarters = ordered(income?.quarterly).slice(0, 4);
  const [annual, prior] = ordered(income?.yearly);
  if (
    quarters.length !== 4 ||
    annual?.date !== end ||
    quarters[0].date !== end ||
    (annual.currency_symbol != null && annual.currency_symbol !== "USD") ||
    prior?.currency_symbol !== "USD"
  )
    return false;
  const validPeriod = (r: any) => {
    const filed = date(r.filing_date);
    return (
      new Date(r.date).toISOString().slice(0, 10) === r.date &&
      filed &&
      new Date(filed).toISOString().slice(0, 10) === filed &&
      filed >= r.date &&
      filed <= day
    );
  };
  if (![...quarters, annual, prior].every(validPeriod)) return false;
  if (
    !quarters.every((q, i) => {
      const gap =
        (Date.parse(q.date) - Date.parse(quarters[i + 1]?.date ?? prior.date)) /
        86400000;
      return q.currency_symbol === "USD" && gap >= 65 && gap <= 115;
    })
  )
    return false;
  return ["totalRevenue", "netIncome"].every((key) => {
    const target = numeric(annual[key]);
    const xs = quarters.map((q) => numeric(q[key]));
    if (target == null || !target || !xs.every((x): x is number => x != null))
      return false;
    return Math.abs(target - xs.reduce((a, b) => a + b, 0)) <= 0.01;
  });
}

export function normalizeEodFundamentals(
  symbol: string,
  raw: any,
  asOf: string,
) {
  const g = raw?.General;
  if (
    !g ||
    String(g.Code).toUpperCase() !== eodTicker(symbol).slice(0, -3) ||
    (!symbol.includes("/") && g.CurrencyCode !== "USD")
  )
    throw Error(
      "Fundamentals belong to a different instrument or quote currency",
    );
  const day = asOf.slice(0, 10),
    facts: Fact[] = [];
  const maps: Record<string, Partial<Record<Metric, string[]>>> = {
    Income_Statement: {
      revenue: ["totalRevenue"],
      netIncome: ["netIncome"],
      operatingIncome: ["operatingIncome"],
      grossProfit: ["grossProfit"],
      costOfRevenue: ["costOfRevenue"],
      researchExpense: ["researchDevelopment"],
      interestExpense: ["interestExpense"],
    },
    Cash_Flow: {
      operatingCashFlow: ["totalCashFromOperatingActivities"],
      capex: ["capitalExpenditures"],
      stockCompensation: ["stockBasedCompensation"],
      depreciation: ["depreciation"],
      dividends: ["dividendsPaid"],
    },
    Balance_Sheet: {
      shares: ["commonStockSharesOutstanding"],
      assets: ["totalAssets"],
      liabilities: ["totalLiab"],
      cash: ["cashAndEquivalents", "cash"],
      debt: ["shortLongTermDebtTotal"],
      equity: ["totalStockholderEquity"],
      currentAssets: ["totalCurrentAssets"],
      currentLiabilities: ["totalCurrentLiabilities"],
      receivables: ["netReceivables"],
      inventory: ["inventory"],
      payables: ["accountsPayable"],
      retainedEarnings: ["retainedEarnings"],
    },
  };
  for (const [statement, mapping] of Object.entries(maps))
    for (const [frequency, scope] of [
      ["yearly", "annual"],
      ["quarterly", "quarterly"],
    ] as const) {
      const block = raw.Financials?.[statement];
      const rows = entries(block?.[frequency])
        .filter((x) => date(x.date))
        .sort((a, b) => a.date.localeCompare(b.date));
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i],
          end = date(row.date)!;
        // Missing filing dates use observation date, never invent historical availability.
        const filed = date(row.filing_date) ?? day;
        const currency = text(row.currency_symbol || block.currency_symbol);
        if (end > day || filed > day || !/^[A-Z]{3}$/.test(currency)) continue;
        const months = scope === "annual" ? 12 : 3;
        const next = new Date(Date.parse(end) + 86400000);
        next.setUTCMonth(next.getUTCMonth() - months);
        let start = next.toISOString().slice(0, 10);
        const previous = rows[i - 1]?.date,
          gap = previous
            ? (Date.parse(end) - Date.parse(previous)) / 86400000
            : 0;
        if (
          gap >= (scope === "annual" ? 330 : 60) &&
          gap <= (scope === "annual" ? 400 : 110)
        )
          start = new Date(Date.parse(previous) + 86400000)
            .toISOString()
            .slice(0, 10);
        for (const [metric, fields] of Object.entries(mapping)) {
          const key = fields!.find((k) => numeric(row[k]) != null);
          const recovered =
            !key && metric === "debt" && statement === "Balance_Sheet"
              ? recoverEodDebt(row)
              : null;
          if (!key && !recovered) continue;
          let value = key ? numeric(row[key])! : recovered!.value;
          if (
            metric === "shares" &&
            (!Number.isSafeInteger(value) ||
              value <= 0 ||
              !date(row.filing_date) ||
              filed < end ||
              currency !== g.CurrencyCode ||
              new Date(end).toISOString().slice(0, 10) !== end)
          )
            continue;
          if (["capex", "dividends"].includes(metric)) value = Math.abs(value);
          facts.push({
            id: `eodhd:${symbol}:${statement}:${frequency}:${end}:${metric}`,
            metric: metric as Metric,
            value,
            unit: metric === "shares" ? "shares" : currency,
            currency: metric === "shares" ? null : currency,
            start: statement === "Balance_Sheet" ? null : start,
            end,
            filed,
            accession: `eodhd:${symbol}:${frequency}:${end}:${filed}`,
            form: recovered ? "EODHD calculated debt" : "EODHD normalized",
            ...(recovered
              ? {
                  derivedFrom: recovered.fields.map(
                    (field) =>
                      `eodhd:${symbol}:${statement}:${frequency}:${end}:${filed}:${field}`,
                  ),
                }
              : {}),
            basis: "Provider",
            scope: statement === "Balance_Sheet" ? "instant" : scope,
            sourceUrl: eodSource,
          });
        }
      }
    }
  // EODHD documents outstandingShares as split-adjusted weighted-average diluted
  // shares; the calendar dateFormatted can differ from the company's fiscal end.
  // Keep these separate from actual share facts. A recent, corroborated quarter
  // is usable only as a disclosed denominator proxy for revenue stress tests.
  let quarterlyProxy: { end: string; value: number } | undefined;
  for (const [frequency, scope] of [
    ["annual", "annual"],
    ["quarterly", "quarterly"],
  ] as const) {
    const candidates = entries(raw.outstandingShares?.[frequency]).flatMap(
      (row) => {
        const end = date(row.dateFormatted);
        const whole = numeric(row.shares),
          millions = numeric(row.sharesMln);
        const value = whole ?? (millions == null ? null : millions * 1e6);
        return end &&
          end <= day &&
          new Date(end).toISOString().slice(0, 10) === end &&
          value != null &&
          value > 0 &&
          (whole == null ||
            millions == null ||
            Math.abs(whole - millions * 1e6) <= Math.max(1, whole * 1e-6))
          ? [{ end, value }]
          : [];
      },
    );
    if (frequency === "quarterly") {
      // A damaged latest row must not silently select a different quarter.
      const rows = entries(raw.outstandingShares?.quarterly);
      const newest = candidates
        .slice()
        .sort((a, b) => b.end.localeCompare(a.end))[0];
      if (
        newest &&
        candidates.length === rows.length &&
        Number.isSafeInteger(newest.value) &&
        candidates.every(
          (x) => x.end !== newest.end || x.value === newest.value,
        )
      )
        quarterlyProxy = newest;
    }
    for (const anchor of facts.filter(
      (f) => f.metric === "revenue" && f.scope === scope,
    )) {
      const matches = candidates.filter((x) => x.end === anchor.end);
      if (!matches.length) continue;
      const chosen = matches[0];
      if (matches.some((x) => Math.abs(x.value / chosen.value - 1) > 1e-6))
        continue;
      facts.push({
        ...anchor,
        id: anchor.id + ":weightedShares",
        metric: "weightedShares",
        value: chosen.value,
        unit: "shares",
        currency: null,
        form: "EODHD split-adjusted weighted-average diluted shares",
        sourceUrl: eodSource,
      });
    }
  }
  const values = (obj: any, keys: string[]) =>
    Object.fromEntries(keys.map((k) => [k, numeric(obj?.[k])]));
  const safeUrl = (v: any) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && !u.username && !u.password
        ? u.href
        : null;
    } catch {
      return null;
    }
  };
  const a = raw.AnalystRatings ?? {};
  // Issued common shares have a point-in-time basis. Never substitute weighted EPS denominators.
  const common = facts
    .filter((f) => f.metric === "shares")
    .sort((a, b) => b.end.localeCompare(a.end));
  const current = common[0];
  const split = date(raw.SplitsDividends?.LastSplitDate);
  const currentCount = numeric(raw.SharesStats?.SharesOutstanding);
  const reportedShareObservation: EodEvidence["reportedShareObservation"] =
    current &&
    g.CountryISO === "US" &&
    g.Type === "Common Stock" &&
    !symbol.includes("/") &&
    (!raw.SplitsDividends?.LastSplitDate || (split && split <= current.end)) &&
    common.every((f) => f.end !== current.end || f.value === current.value) &&
    (currentCount == null || Math.abs(currentCount / current.value - 1) <= 0.1)
      ? {
          value: current.value,
          asOf: current.end,
          observedAt: asOf,
          unit: "shares",
          shareBasis: symbol,
          sourceUrl: eodSource,
          securityType: "ordinary-common",
          sourceField: "Balance_Sheet.commonStockSharesOutstanding",
        }
      : undefined;
  // Never allow a rejected balance-sheet count to be bypassed by a proxy.
  const hasBalanceCount = ["yearly", "quarterly"].some((frequency) =>
    entries(raw.Financials?.Balance_Sheet?.[frequency]).some(
      (row) => row.commonStockSharesOutstanding != null,
    ),
  );
  const proxyObservation: EodEvidence["reportedShareObservation"] =
    quarterlyProxy &&
    !hasBalanceCount &&
    g.CountryISO === "US" &&
    g.Type === "Common Stock" &&
    !symbol.includes("/") &&
    currentCount != null &&
    Math.abs(currentCount / quarterlyProxy.value - 1) <= 0.1 &&
    Date.parse(asOf) - Date.parse(quarterlyProxy.end) <= 120 * 86400000 &&
    (!raw.SplitsDividends?.LastSplitDate ||
      (split && split <= quarterlyProxy.end))
      ? {
          value: quarterlyProxy.value,
          asOf: quarterlyProxy.end,
          observedAt: asOf,
          unit: "shares",
          shareBasis: symbol,
          sourceUrl: eodSource,
          securityType: "ordinary-common",
          sourceField: "outstandingShares.quarterly.weightedDilutedProxy",
        }
      : undefined;
  const observation = reportedShareObservation ?? proxyObservation;
  const incomeStatement = raw.Financials?.Income_Statement;
  const reportedIn =
    text(incomeStatement?.currency_symbol) ||
    (confirmedUsdYear(incomeStatement, raw.Highlights?.MostRecentQuarter, day)
      ? "USD"
      : null);
  const trailingEps = eodTrailingEps(
    numeric(raw.Highlights?.DilutedEpsTTM),
    raw.Highlights?.MostRecentQuarter,
    reportedIn,
    g.CurrencyCode,
    asOf,
    split,
  );
  const evidence: EodEvidence = {
    ...(trailingEps ? { trailingEps } : {}),
    ...(observation ? { reportedShareObservation: observation } : {}),
    updatedAt: date(g.UpdatedAt),
    lastSplitDate: date(raw.SplitsDividends?.LastSplitDate),
    source: "EODHD",
    reportingCurrency: reportedIn,
    highlights: values(raw.Highlights, [
      "MarketCapitalization",
      "EBITDA",
      "RevenueTTM",
      "GrossProfitTTM",
      "DilutedEpsTTM",
      "QuarterlyRevenueGrowthYOY",
      "QuarterlyEarningsGrowthYOY",
      "ProfitMargin",
      "OperatingMarginTTM",
      "ReturnOnAssetsTTM",
      "ReturnOnEquityTTM",
      "DividendYield",
      "BookValue",
    ]),
    multiples: values(raw.Valuation, [
      "TrailingPE",
      "ForwardPE",
      "PriceSalesTTM",
      "PriceBookMRQ",
      "EnterpriseValue",
      "EnterpriseValueRevenue",
      "EnterpriseValueEbitda",
    ]),
    consensus: {
      rating: numeric(a.Rating),
      target: numeric(a.TargetPrice),
      low: numeric(a.TargetPriceLow),
      high: numeric(a.TargetPriceHigh),
      strongBuy: numeric(a.StrongBuy),
      buy: numeric(a.Buy),
      hold: numeric(a.Hold),
      sell: numeric(a.Sell),
      strongSell: numeric(a.StrongSell),
    },
    ownership: {
      outstanding: numeric(raw.SharesStats?.SharesOutstanding),
      institutions: numeric(raw.SharesStats?.PercentInstitutions),
      insiders: numeric(raw.SharesStats?.PercentInsiders),
      float: numeric(raw.SharesStats?.SharesFloat),
    },
    holders: entries(raw.Holders?.Institutions)
      .filter((x) => date(x.date) && x.date <= day)
      .slice(0, 12)
      .map((x) => ({
        name: text(x.name),
        date: x.date,
        shares: numeric(x.currentShares),
        percent: numeric(x.totalShares),
        change: numeric(x.change_p),
      })),
    earnings: entries(raw.Earnings?.History)
      .filter((x) => date(x.reportDate))
      .map((x) => {
        const actual = x.reportDate <= day ? numeric(x.epsActual) : null,
          estimate = numeric(x.epsEstimate);
        return {
          date: x.reportDate,
          period: date(x.date) ?? "",
          time: text(x.beforeAfterMarket),
          currency: text(x.currency) || null,
          actual,
          estimate,
          surprise:
            actual != null && estimate != null && estimate !== 0
              ? ((actual - estimate) / Math.abs(estimate)) * 100
              : null,
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 20),
    estimates: normalizeFundamentalTrends(
      raw.Earnings?.Trend,
      text(raw.Financials?.Income_Statement?.currency_symbol),
      symbol,
    ),
    insiders: entries(raw.InsiderTransactions)
      .filter(
        (x) =>
          date(x.transactionDate) &&
          x.transactionDate <= day &&
          date(x.date) &&
          x.date <= day,
      )
      .slice(0, 30)
      .map((x) => ({
        name: text(x.ownerName),
        date: x.transactionDate,
        filed: x.date,
        code: text(x.transactionCode),
        change: numeric(x.transactionAmount),
        price: numeric(x.transactionPrice),
      })),
    profile: {
      description: text(g.Description),
      sector: text(g.Sector),
      industry: text(g.Industry),
      country: text(g.CountryName),
      employees: numeric(g.FullTimeEmployees),
      website: safeUrl(g.WebURL),
      logo: eodLogoUrl(g.LogoURL),
    },
  };
  // No instantaneous dated ordinary shares are documented in this payload.
  // Keep the provider's capitalization snapshot and diluted count distinct.
  const company: Company = {
    symbol,
    name: text(g.Name) || symbol,
    currency: g.CurrencyCode,
    exchange: text(g.Exchange),
    assetType: symbol.includes("/") ? "crypto" : "stock",
    description: evidence.profile.description,
    sector: evidence.profile.sector,
    website: evidence.profile.website ?? undefined,
    logoUrl: evidence.profile.logo ?? undefined,
    foreignListing: g.CountryISO !== "US",
  };
  return {
    facts,
    evidence,
    company,
    name: company.name,
    filings: [],
    issues: facts.length
      ? []
      : ["Financial statement coverage is unavailable for this instrument."],
  };
}
