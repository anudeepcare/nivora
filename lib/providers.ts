import {
  preferredMarketSources,
  readPreferred,
  readFreshQuote,
  quoteRefreshMaxAge,
} from "./provider-routing";
import {
  eodEnabled,
  eodQuote,
  eodHistory,
  eodFundamentals,
  eodSearch,
  eodRequest,
} from "./eodhd";
import { normalizeGrow } from "./grow-data";
import { normalizeEodSearch } from "./eodhd-normalize";
import { closedSessionDay } from "./session-close";
import { extendedWindow } from "./eodhd-session";
import {
  fundamentalCoverage,
  preferReportedFacts,
} from "./fundamental-coverage";
import {
  normalizeTwelveDirectory,
  uniqueListings,
  searchDirectory,
  researchCoverage,
  type MarketDirectory,
} from "./market-coverage";
import { secObservations } from "./sec-observations";
import type {
  Candle,
  Company,
  Fact,
  Filing,
  Metric,
  Quote,
  Research,
} from "./types";
import { HttpError } from "./server";
import {
  providerSymbol,
  providerIdentity,
  sameProviderSymbol,
} from "./provider-symbol";
import { readExtendedQuote } from "./extended-quote";
const extendedCapability = { deniedUntil: 0 };
import {
  normalizeQuote,
  normalizeBars,
  numeric,
  supportedListing,
} from "./market";
import { createProviderCache } from "./provider-cache";
const cached = createProviderCache();
export function researchSymbol(value: unknown) {
  try {
    return providerSymbol(value);
  } catch (error) {
    throw new HttpError(
      error instanceof Error ? error.message : "Invalid instrument.",
      (error as { status?: number }).status ?? 400,
    );
  }
}
async function json(
  url: string,
  headers: Record<string, string> = {},
  ttl = 0,
) {
  const r = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(18_000),
    ...(ttl > 0
      ? { next: { revalidate: ttl } }
      : { cache: "no-store" as const }),
  });
  if (!r.ok)
    throw new HttpError(
      r.status === 429
        ? "The data provider is at its request limit. Try again shortly."
        : r.status === 404
          ? "The requested instrument or dataset was not found."
          : "The requested source is temporarily unavailable.",
      r.status === 404 ? 404 : 503,
    );
  return r.json();
}
/** Compatibility boundary: legacy callers must never contact Twelve Data. */
export async function twelve(
  _endpoint: string,
  _params: Record<string, string>,
  _cost = 1,
): Promise<any> {
  throw new HttpError(
    "This legacy data provider is disabled. EODHD is required.",
    503,
  );
}
const num = numeric;
const configuredSources = () => ({
  twelve: false,
  eodhd: eodEnabled(),
});
export async function quote(
  symbol: string,
  options?: { sessions?: boolean },
): Promise<{ company: Company; quote: Quote }> {
  symbol = researchSymbol(symbol);
  const sources = preferredMarketSources("quote", configuredSources());
  // Only client display requests opt in. Never republish extended prices
  // through the cache shared by alerts, research, and valuation callers.
  const window =
    options?.sessions && !symbol.includes("/")
      ? extendedWindow(Date.now())
      : null;
  const closed =
    options?.sessions && !symbol.includes("/")
      ? closedSessionDay(Date.now())
      : null;
  return cached(
    `selected-quote:${sources.join(",")}:${symbol}` +
      (window ? ":" + window : closed ? ":close:" + closed : ""),
    60000,
    async () => {
      const result = await readFreshQuote(
        sources,
        async (source) => {
          const value = await (source === "twelve"
            ? twelveQuote(symbol)
            : eodQuote(symbol, !!window, closed));
          if (value.quote.price == null)
            throw new HttpError("The quote source returned no price.", 503);
          if (
            value.quote.asOf &&
            Date.parse(value.quote.asOf) > Date.now() + 60000
          )
            throw new HttpError(
              "The quote source returned a future observation; it was not used.",
              503,
            );
          return value;
        },
        { now: Date.now(), maxAgeMs: quoteRefreshMaxAge(symbol) },
      );
      return result.fallback
        ? {
            ...result.value,
            quote: {
              ...result.value.quote,
              source: result.value.quote.source + " · fallback",
            },
          }
        : result.value;
    },
    {
      milliseconds: 86400000,
      restore: (value) => ({
        ...value,
        quote: {
          ...value.quote,
          stale: true,
          source:
            value.quote.source.replace(/ · cached observation$/, "") +
            " · cached observation",
        },
      }),
    },
  );
}
async function twelveQuote(
  symbol: string,
): Promise<{ company: Company; quote: Quote }> {
  return cached(`quote:${symbol}`, 60_000, async () => {
    const q = await readExtendedQuote(twelve, symbol, extendedCapability);
    if (!sameProviderSymbol(q.symbol, symbol))
      throw new HttpError(
        "The provider returned a different instrument. The quote was not used.",
        502,
      );
    if (!symbol.includes("/") && !supportedListing(q))
      throw new HttpError(
        "This listing is outside the supported US/USD equity universe.",
        422,
      );
    let normalized = normalizeQuote(q, symbol);
    if (normalized.currency !== "USD")
      throw new HttpError(
        "The quote source returned an unsupported currency.",
        422,
      );
    if (
      symbol.endsWith("/USD") ||
      normalized.stale ||
      (normalized.asOf && Date.now() - Date.parse(normalized.asOf) > 90000)
    ) {
      // The crypto quote timestamp is often the daily candle's midnight, not a
      // quote observation time. Use a completed minute bar, never fetch time.
      try {
        const series = await twelve("time_series", {
          symbol,
          interval: "1min",
          outputsize: "2",
          timezone: "UTC",
          order: "DESC",
          ...(!symbol.includes("/") &&
          extendedCapability.deniedUntil <= Date.now()
            ? { prepost: "true" }
            : {}),
        });
        if (
          sameProviderSymbol(series.meta?.symbol, symbol) &&
          (!series.meta?.currency ||
            series.meta.currency === normalized.currency)
        ) {
          const bar = normalizeBars(series.values, true)
            .filter((b) => Date.parse(b.time) + 60000 <= Date.now())
            .at(-1);
          if (
            bar &&
            (!normalized.asOf ||
              Date.parse(bar.time) > Date.parse(normalized.asOf))
          ) {
            const previous = numeric(q.previous_close);
            normalized = normalizeQuote(
              {
                ...q,
                close: bar.close,
                is_extended_hours:
                  !symbol.includes("/") &&
                  (() => {
                    const p = new Intl.DateTimeFormat("en-US", {
                      timeZone: "America/New_York",
                      hour: "2-digit",
                      minute: "2-digit",
                      hourCycle: "h23",
                    }).formatToParts(Date.parse(bar.time));
                    const m =
                      Number(p.find((x) => x.type === "hour")?.value) * 60 +
                      Number(p.find((x) => x.type === "minute")?.value);
                    return m < 570 || m >= 960;
                  })(),
                timestamp: Date.parse(bar.time) / 1000,
                last_quote_at: Date.parse(bar.time) / 1000,
                extended_price: undefined,
                extended_timestamp: undefined,
                percent_change:
                  previous != null && previous > 0
                    ? (bar.close / previous - 1) * 100
                    : null,
              },
              symbol,
            );
            normalized.source = "Twelve Data · 1-minute close";
            if (!/Premarket|After-hours/.test(normalized.session))
              normalized.session = symbol.includes("/")
                ? "Continuous market · 1-minute close"
                : "1-minute close";
          }
        }
      } catch {
        // Keep the provider's dated daily observation explicitly stale on outage.
      }
    }
    return {
      company: {
        symbol,
        name: typeof q.name === "string" ? q.name : symbol,
        exchange: q.exchange || "",
        currency: normalized.currency,
        assetType: symbol.includes("/") ? "crypto" : "stock",
      },
      quote: normalized,
    };
  });
}
export type ChartRange = "1D" | "1W" | "1M" | "6M" | "1Y" | "5Y";
export async function marketHistory(symbol: string, range: ChartRange = "5Y") {
  symbol = researchSymbol(symbol);
  const sources = preferredMarketSources(
    range === "1D" || range === "1W" ? "intraday" : "daily",
    configuredSources(),
  );
  return cached(
    `selected-history:${sources.join(",")}:${symbol}:${range}`,
    range === "1D" || range === "1W" ? 60000 : 900000,
    async () => {
      const result = await readPreferred(sources, async (source) => {
        const candles = await (source === "eodhd"
          ? eodHistory(symbol, range)
          : twelveHistory(symbol, range));
        if (!candles.length)
          throw new HttpError(
            "No price observations were returned for this period.",
            503,
          );
        return candles;
      });
      return {
        candles: result.value,
        source:
          (result.provider === "eodhd" ? "EODHD" : "Twelve Data") +
          (result.fallback ? " · fallback" : ""),
      };
    },
    {
      milliseconds: 7 * 86400000,
      restore: (value) => ({
        ...value,
        source:
          value.source.replace(/ · cached observations$/, "") +
          " · cached observations",
      }),
    },
  );
}
export async function history(
  symbol: string,
  range: ChartRange = "5Y",
): Promise<Candle[]> {
  return (await marketHistory(symbol, range)).candles;
}
async function twelveHistory(
  symbol: string,
  range: ChartRange,
): Promise<Candle[]> {
  return cached(
    `history:${symbol}:${range}`,
    range === "1D" || range === "1W" ? 60_000 : 15 * 60_000,
    async () => {
      const intraday = range === "1D" || range === "1W",
        interval = range === "1D" ? "5min" : range === "1W" ? "1h" : "1day",
        count = {
          "1D": "400",
          "1W": "168",
          "1M": "32",
          "6M": "184",
          "1Y": "367",
          "5Y": "1830",
        }[range];
      const data = await twelve("time_series", {
        symbol,
        interval,
        outputsize: count,
        timezone: "UTC",
        order: "ASC",
        adjust: "splits",
      });
      if (!sameProviderSymbol(data.meta?.symbol, symbol))
        throw new HttpError(
          "Price history belongs to a different instrument and was not used.",
          502,
        );
      if (
        (data.meta?.currency && data.meta.currency !== "USD") ||
        (!symbol.includes("/") &&
          data.meta?.exchange &&
          !supportedListing({
            ...data.meta,
            currency: data.meta.currency || "USD",
          }))
      )
        throw new HttpError(
          "Price history uses an unsupported listing or quote currency.",
          422,
        );
      const bars = normalizeBars(data.values, intraday);
      if (range === "1D" && bars.length) {
        const end = Date.parse(bars.at(-1)!.time),
          continuous = symbol.includes("/");
        return bars.filter((b) =>
          continuous
            ? Date.parse(b.time) > end - 86400_000
            : b.time.slice(0, 10) === bars.at(-1)!.time.slice(0, 10),
        );
      }
      if (range === "1W" && bars.length) {
        const end = Date.parse(bars.at(-1)!.time);
        return bars.filter((b) => Date.parse(b.time) > end - 7 * 86400_000);
      }
      return bars;
    },
  );
}
const tags: Record<Metric, string[]> = {
  depreciation: [
    "DepreciationDepletionAndAmortization",
    "DepreciationDepletionAndAmortizationPropertyPlantAndEquipment",
  ],
  receivables: ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent"],
  inventory: ["InventoryNet"],
  payables: ["AccountsPayableCurrent"],
  retainedEarnings: ["RetainedEarningsAccumulatedDeficit"],
  revenue: [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "Revenues",
    "SalesRevenueNet",
    "Revenue",
  ],
  netIncome: ["NetIncomeLoss", "ProfitLoss"],
  operatingIncome: ["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"],
  operatingCashFlow: [
    "NetCashProvidedByUsedInOperatingActivities",
    "CashFlowsFromUsedInOperatingActivities",
  ],
  capex: [
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities",
  ],
  cash: ["CashAndCashEquivalentsAtCarryingValue", "CashAndCashEquivalents"],
  debt: [
    "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities",
    "LongTermDebtCurrentAndNoncurrent",
  ],
  assets: ["Assets"],
  liabilities: ["Liabilities"],
  shares: [
    "CommonStockSharesOutstanding",
    "EntityCommonStockSharesOutstanding",
  ],
  eps: ["EarningsPerShareDiluted", "DilutedEarningsLossPerShare"],
  grossProfit: ["GrossProfit"],
  costOfRevenue: ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfSales"],
  researchExpense: ["ResearchAndDevelopmentExpense"],
  stockCompensation: ["ShareBasedCompensation", "SharebasedPaymentExpense"],
  buybacks: [
    "PaymentsForRepurchaseOfCommonStock",
    "PaymentsForRepurchaseOfEquity",
  ],
  dividends: [
    "PaymentsOfDividendsCommonStock",
    "PaymentsOfDividends",
    "DividendsPaidClassifiedAsFinancingActivities",
  ],
  weightedShares: [
    "WeightedAverageNumberOfDilutedSharesOutstanding",
    "AdjustedWeightedAverageShares",
  ],
  equity: ["StockholdersEquity", "EquityAttributableToOwnersOfParent"],
  currentAssets: ["AssetsCurrent", "CurrentAssets"],
  currentLiabilities: ["LiabilitiesCurrent", "CurrentLiabilities"],
  interestExpense: [
    "InterestExpense",
    "InterestAndDebtExpense",
    "InterestExpenseNonOperating",
  ],
};
async function sec(_path: string): Promise<any> {
  throw new HttpError(
    "Direct SEC fallback is disabled. EODHD is required.",
    503,
  );
}
export async function fundamentals(
  symbol: string,
): Promise<Awaited<ReturnType<typeof secFundamentals>>> {
  return eodFundamentals(researchSymbol(symbol));
}
async function secFundamentals(symbol: string): Promise<{
  facts: Fact[];
  filings: Filing[];
  name: string;
  issues: string[];
  evidence?: import("./eodhd-normalize").EodEvidence;
  company?: Company;
}> {
  const result = await cached(`sec:${symbol}`, 6 * 3600_000, async () => {
    const tickers = await cached<Record<string, any>>(
      "sec-tickers",
      86400_000,
      () => sec("https://www.sec.gov/files/company_tickers.json"),
    );
    const match = Object.values(tickers).find(
      (v: any) => v.ticker === symbol.replaceAll(".", "-"),
    );
    if (!match)
      throw new HttpError(
        "SEC company facts are not available for this listing.",
        404,
      );
    const cik = String(match.cik_str).padStart(10, "0");
    const sources = await Promise.allSettled([
      sec(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`),
      sec(`https://data.sec.gov/submissions/CIK${cik}.json`),
    ]);
    const company = sources[0].status === "fulfilled" ? sources[0].value : null;
    const submissions =
      sources[1].status === "fulfilled" ? sources[1].value : null;
    const issues = sources.flatMap((source, i) =>
      source.status === "rejected" ||
      !(i === 0
        ? source.value?.facts && typeof source.value.facts === "object"
        : Array.isArray(source.value?.filings?.recent?.form))
        ? [
            `${i === 0 ? "Financial facts" : "Company disclosures"}: Source temporarily unavailable. Retry to refresh this source.`,
          ]
        : [],
    );
    const facts: Fact[] = [];
    for (const [metric, names] of Object.entries(tags))
      for (const [taxonomy, basis] of [
        ["us-gaap", "GAAP"],
        ["ifrs-full", "IFRS"],
        ["dei", "GAAP"],
      ] as const) {
        for (const { tag, unit, row } of secObservations(
          company?.facts?.[taxonomy],
          names,
        )) {
          if (
            !["10-K", "10-Q", "20-F", "40-F", "10-K/A", "10-Q/A"].includes(
              row.form,
            ) ||
            num(row.val) == null ||
            !row.end ||
            !row.filed ||
            !row.accn
          )
            continue;
          const days = row.start
            ? (Date.parse(row.end) - Date.parse(row.start)) / 86400_000
            : 0;
          const scope = !row.start
            ? "instant"
            : days >= 330 && days <= 400
              ? "annual"
              : days >= 60 && days <= 110
                ? "quarterly"
                : days > 110 && days < 330
                  ? "ytd"
                  : null;
          if (!scope) continue;
          facts.push({
            id: [taxonomy, tag, unit, row.start, row.end, row.accn].join(":"),
            metric: metric as Metric,
            value: Number(row.val),
            unit,
            currency: /^[A-Z]{3}$/.test(unit)
              ? unit
              : unit.endsWith("/shares")
                ? unit.split("/")[0]
                : null,
            start: row.start ?? null,
            end: row.end,
            filed: row.filed,
            accession: row.accn,
            form: row.form,
            basis,
            scope,
            sourceUrl: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${row.accn.replaceAll("-", "")}/`,
          });
        }
      }
    const recent = submissions?.filings?.recent,
      filings: Filing[] = [];
    // Insider forms can occupy the first hundreds of rows. Filter before limiting.
    for (
      let i = 0;
      i < (recent?.form?.length ?? 0) && filings.length < 20;
      i++
    ) {
      if (
        ![
          "10-K",
          "10-Q",
          "8-K",
          "6-K",
          "20-F",
          "40-F",
          "10-K/A",
          "10-Q/A",
          "20-F/A",
          "40-F/A",
        ].includes(recent.form[i]) ||
        !/^\d{10}-\d{2}-\d{6}$/.test(recent.accessionNumber?.[i] ?? "") ||
        !recent.primaryDocument?.[i] ||
        !/^\d{4}-\d{2}-\d{2}$/.test(recent.filingDate?.[i] ?? "")
      )
        continue;
      filings.push({
        form: recent.form[i],
        date: recent.filingDate[i],
        title: recent.primaryDocDescription?.[i] || recent.form[i],
        url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${recent.accessionNumber[i].replaceAll("-", "")}/${recent.primaryDocument[i]}`,
      });
    }
    if (
      !facts.length &&
      !issues.some((issue) => issue.startsWith("Financial facts:"))
    )
      issues.push(
        "Financial statement coverage is unavailable for this instrument from SEC facts.",
      );
    return { facts, filings, name: company?.entityName || match.title, issues };
  });
  // A partial provider failure must be retryable, not cached for six hours.
  if (result.issues.length) await cached.invalidate(`sec:${symbol}`, result);
  return result;
}
export async function research(
  symbol: string,
  options: { analystFallback?: boolean } = {},
): Promise<Research> {
  symbol = researchSymbol(symbol);
  const results = await Promise.allSettled([
    quote(symbol),
    marketHistory(symbol),
    symbol.includes("/")
      ? Promise.resolve({
          facts: [],
          filings: [],
          name: symbol,
          issues: [],
          evidence: undefined,
          company: undefined,
        })
      : fundamentals(symbol),
  ]);
  const q = results[0].status === "fulfilled" ? results[0].value : null,
    h =
      results[1].status === "fulfilled"
        ? results[1].value
        : { candles: [], source: "Unavailable" },
    f = results[2].status === "fulfilled" ? results[2].value : null;
  // Conclude "not found" only when every market source says so and no
  // independently verified company evidence survived. Outages stay partial.
  if (
    !q &&
    !h.candles.length &&
    !f?.company &&
    !f?.facts.length &&
    !f?.filings.length &&
    results
      .slice(0, 2)
      .every(
        (result) =>
          result.status === "rejected" &&
          result.reason instanceof HttpError &&
          result.reason.status === 404,
      )
  )
    throw new HttpError(
      "This instrument was not found in the supported market coverage.",
      404,
    );
  const issues = results.flatMap((r, i) =>
    r.status === "rejected"
      ? [
          `${["Quote", "Price history", "Company fundamentals"][i]}: ${r.reason instanceof HttpError ? r.reason.message : "Source unavailable."}`,
        ]
      : [],
  );
  const output: Research = {
    company: f?.company ??
      (q?.company
        ? {
            ...q.company,
            name:
              q.company.name === symbol && f?.name ? f.name : q.company.name,
          }
        : null) ?? {
        symbol,
        name: f?.name || symbol,
        currency: "USD",
        exchange: "",
        assetType: symbol.includes("/") ? "crypto" : "stock",
      },
    quote: q?.quote ?? {
      price: null,
      changePct: null,
      currency: "USD",
      asOf: null,
      session: "Unavailable",
      source: eodEnabled() ? "EODHD" : false ? "Twelve Data" : "Unconfigured",
      stale: true,
    },
    history: h.candles,
    historySource: h.source,
    facts: f?.facts ?? [],
    evidence: f?.evidence,
    filings: f?.filings ?? [],
    retrievedAt: new Date().toISOString(),
    issues: [
      ...issues,
      ...(f?.issues ?? []),
      ...(q?.quote.source.includes("cached observation")
        ? ["Quote refresh unavailable; the dated cached observation is shown."]
        : []),
      ...(h.source.includes("cached observations")
        ? [
            "Price history refresh unavailable; dated cached observations are shown.",
          ]
        : []),
    ],
  };
  if (options.analystFallback) {
    const [
      { needsAnalystFallback, fallbackAnalystEvidence },
      { needsTargetBand, withTargetBand },
      { needsEpsComparison, readSentiSenseEPS, withSentiSenseEPS },
    ] = await Promise.all([
      import("./analyst-forecast-fallback"),
      import("./analyst-target-band"),
      import("./eps-reconciliation"),
    ]);
    const annual = needsAnalystFallback(output),
      band = needsTargetBand(output);
    if (annual || band || needsEpsComparison(output)) {
      const { sentisenseEnabled, sentisenseRead } = await import(
        "./sentisense-api"
      );
      if (sentisenseEnabled()) {
        // Each read is optional. A gap or failure leaves the others intact.
        const [estimates, targets, eps] = await Promise.allSettled([
          annual ? sentisenseRead(symbol, "estimates") : null,
          band ? sentisenseRead(symbol, "consensus") : null,
          readSentiSenseEPS(output, sentisenseRead),
        ]);
        const retrievedAt = new Date().toISOString();
        const snapshot = { ...output, retrievedAt };
        if (estimates.status === "fulfilled" && estimates.value)
          snapshot.evidence = fallbackAnalystEvidence(
            snapshot,
            estimates.value,
          );
        const targetData =
          targets.status === "fulfilled" && targets.value
            ? withTargetBand(snapshot, targets.value)
            : snapshot;
        const next =
          eps.status === "fulfilled" && eps.value
            ? withSentiSenseEPS(
                targetData,
                eps.value.current,
                eps.value.quarters,
              )
            : targetData;
        if (next.evidence && next.evidence !== output.evidence) {
          output.evidence = next.evidence;
          output.facts = next.facts;
          output.retrievedAt = retrievedAt;
        }
      }
    }
  }
  if (output.evidence) {
    const { withEarningsChecks } = await import("./eps-reconciliation");
    output.evidence = withEarningsChecks(output).evidence;
  }
  output.coverage = researchCoverage(
    output,
    Boolean(
      f?.company ||
        (q?.company.name && q.company.name !== symbol) ||
        (f?.name && f.name !== symbol),
    ),
  );
  return output;
}
async function remoteSearch(query: string) {
  query = query.trim().toUpperCase();
  return cached(`search:${query}`, 3600_000, () => eodSearch(query));
}

/** Enumerate every row of each enabled provider directory; no search-result cap.
 * Successful directory reads are cached for a day; failed reads stay retryable. */
let readyDirectory: { key: string; value: MarketDirectory; at: number } | null =
  null;
export async function marketDirectory(): Promise<MarketDirectory> {
  const sources = configuredSources();
  const tasks: {
    provider: "eodhd" | "twelve";
    market: string;
    read: () => Promise<unknown[]>;
    normalize: (rows: unknown[]) => Company[];
  }[] = [];
  if (sources.eodhd)
    for (const market of ["US", "CC"])
      tasks.push({
        provider: "eodhd",
        market,
        read: async () => {
          const raw = await eodRequest(
            `exchange-symbol-list/${market}`,
            {},
            86400000,
          );
          if (!Array.isArray(raw))
            throw new Error("Directory payload is invalid.");
          return raw;
        },
        normalize: normalizeEodSearch,
      });
  if (sources.twelve)
    for (const market of ["stocks", "etf", "cryptocurrencies"])
      tasks.push({
        provider: "twelve",
        market,
        read: () =>
          cached(`twelve-directory:${market}`, 86400000, async () => {
            const raw = await twelve(
              market,
              market === "cryptocurrencies"
                ? { currency_quote: "USD" }
                : { country: "United States" },
            );
            if (!Array.isArray(raw.data) || !raw.data.length)
              throw new Error("Directory payload is invalid.");
            return raw.data;
          }),
        normalize: (rows) =>
          normalizeTwelveDirectory(rows, market === "cryptocurrencies"),
      });
  const result = await cached(
    `market-directory:${JSON.stringify(sources)}`,
    60000,
    async () => {
      const results = await Promise.allSettled(
        tasks.map((task) => task.read()),
      );
      const listings: Company[] = [];
      const directories = results.map((r, i) => {
        const { provider, market } = tasks[i];
        if (r.status === "rejected")
          return {
            provider,
            market,
            status: "unavailable" as const,
            total: null,
            eligible: 0,
            reason:
              r.reason instanceof HttpError
                ? r.reason.message
                : "Directory is temporarily unavailable.",
          };
        const eligible = tasks[i].normalize(r.value);
        listings.push(...eligible);
        return {
          provider,
          market,
          status: "available" as const,
          total: r.value.length,
          eligible: eligible.length,
        };
      });
      return {
        listings: uniqueListings(listings).sort((a, b) =>
          a.symbol.localeCompare(b.symbol),
        ),
        directories,
        complete:
          !!tasks.length && directories.every((d) => d.status === "available"),
        retrievedAt: new Date().toISOString(),
      };
    },
  );
  readyDirectory = {
    key: JSON.stringify(sources),
    value: result,
    at: Date.now(),
  };
  return result;
}
export async function search(query: string) {
  query = query.trim().toUpperCase();
  if (!query) return [];
  if (/^[A-Z0-9]+\.[A-Z]+$|^[A-Z ]+:/.test(query)) researchSymbol(query);
  const snapshot =
    readyDirectory &&
    readyDirectory.key === JSON.stringify(configuredSources()) &&
    Date.now() - readyDirectory.at < 86400000
      ? readyDirectory.value
      : null;
  const cachedRows = snapshot ? searchDirectory(query, snapshot.listings) : [];
  if (cachedRows.length) return cachedRows;
  let remoteError: unknown;
  try {
    const remote = await remoteSearch(query);
    if (remote.length) return remote;
  } catch (error) {
    remoteError = error;
  }
  const directory = await marketDirectory();
  const rows = searchDirectory(query, directory.listings);
  if (rows.length || !remoteError) return rows;
  throw remoteError;
}
