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
  updatedAt: string | null;
  estimateObservation?: { source: "EODHD calendar/trends"; observedAt: string };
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
  // Do not convert it into an instantaneous ordinary share count.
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
  const evidence: EodEvidence = {
    updatedAt: date(g.UpdatedAt),
    lastSplitDate: date(raw.SplitsDividends?.LastSplitDate),
    source: "EODHD",
    reportingCurrency:
      text(raw.Financials?.Income_Statement?.currency_symbol) || null,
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
    estimates: Object.entries(raw.Earnings?.Trend ?? {})
      .flatMap(([frequency, data]) =>
        (date((data as any)?.date) ? [data] : entries(data))
          .filter((x: any) => date(x.date))
          .map((x: any) => ({
            date: x.date,
            period: text(x.period),
            frequency: /annual|year/i.test(frequency)
              ? "Annual"
              : date(frequency)
                ? /^(?:[+-]?\d+y|FY\d{4})$/i.test(text(x.period))
                  ? "Annual"
                  : /^[+-]?\d+q$/i.test(text(x.period))
                    ? "Quarterly"
                    : "Unknown"
                : frequency,
            currency:
              text(x.currency) ||
              text(raw.Financials?.Income_Statement?.currency_symbol) ||
              null,
            revenue: numeric(x.revenueEstimateAvg),
            revenueLow: numeric(x.revenueEstimateLow),
            revenueHigh: numeric(x.revenueEstimateHigh),
            eps: numeric(x.earningsEstimateAvg),
            epsLow: numeric(x.earningsEstimateLow),
            epsHigh: numeric(x.earningsEstimateHigh),
            analysts: numeric(x.earningsEstimateNumberOfAnalysts),
          })),
      )
      .sort((a, b) => a.date.localeCompare(b.date)),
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
      logo:
        typeof g.LogoURL === "string" &&
        /^(?:https:\/\/eodhd\.com)?\/img\/logos\/[A-Za-z0-9/_.-]+$/.test(
          g.LogoURL,
        )
          ? g.LogoURL.startsWith("/")
            ? "https://eodhd.com" + g.LogoURL
            : g.LogoURL
          : null,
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
