import type { Research, TrailingEps } from "./types.ts";
import type { SentiSenseResult } from "./sentisense-api.ts";
import { sameProviderSymbol, US_EXCHANGES } from "./provider-symbol.ts";

type Row = Record<string, unknown>;
const row = (v: unknown): v is Row =>
  !!v && typeof v === "object" && !Array.isArray(v);
const finite = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const day = 86_400_000;
const isoDate = (v: unknown): v is string =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;

// MostRecentQuarter dates the EODHD highlight. Never infer its period from
// UpdatedAt or substitute an earnings-surprise EPS for a diluted TTM figure.
export function eodTrailingEps(
  value: number | null,
  end: unknown,
  reporting: unknown,
  listing: unknown,
  asOf: string,
  split?: string | null,
): TrailingEps | undefined {
  const now = Date.parse(asOf);
  if (
    !finite(value) ||
    !isoDate(end) ||
    reporting !== "USD" ||
    listing !== "USD" ||
    !finite(now) ||
    Date.parse(end) > now ||
    now - Date.parse(end) > 180 * day ||
    (split && end < split)
  )
    return;
  return {
    value,
    currency: "USD",
    periodEnd: end,
    source: "EODHD",
    status: "single-source",
    eodhd: value,
    eodhdPeriodEnd: end,
    sentisense: null,
    sentiPeriodEnd: null,
    fourQuarterSum: null,
  };
}

export function needsEpsComparison(r: Research) {
  return (
    !!r.evidence?.trailingEps &&
    r.company.assetType === "stock" &&
    r.company.currency === "USD" &&
    r.quote.currency === "USD" &&
    r.evidence.reportingCurrency === "USD" &&
    US_EXCHANGES.some((x) => x === r.company.exchange?.trim().toUpperCase())
  );
}

function validEnvelope(
  v: unknown,
  symbol: string,
  timestamp: number,
  dataset: string,
): v is Row & { data: Row } {
  if (
    !row(v) ||
    !row(v.data) ||
    v.isPreview === true ||
    v.sampleCompany === true ||
    v.data.isPreview === true ||
    v.data.sampleCompany === true
  )
    return false;
  const isExport =
    v.tool === "get_financials" &&
    v.schemaVersion === 1 &&
    dataset === "trailingPE";
  const observed = isExport ? v.generatedAt : v.retrievedAt;
  return (
    (isExport
      ? sameProviderSymbol(v.ticker, symbol)
      : v.source === "SentiSense" &&
        v.dataset === dataset &&
        v.status === "available" &&
        v.isPreview === false &&
        sameProviderSymbol(v.symbol, symbol) &&
        sameProviderSymbol(v.data.ticker, symbol)) &&
    (v.data.symbol == null || sameProviderSymbol(v.data.symbol, symbol)) &&
    (v.data.ticker == null || sameProviderSymbol(v.data.ticker, symbol)) &&
    typeof observed === "string" &&
    finite(timestamp) &&
    Date.parse(observed) <= timestamp &&
    timestamp - Date.parse(observed) <= day
  );
}

// SentiSense /stocks/fundamentals/pe and get_financials label the same
// split-adjusted trailing figure GAAP_DILUTED. Their NTM basis is distinct.
function readTrailing(r: Research, input: unknown) {
  const now = Date.parse(r.retrievedAt);
  const prior = r.evidence?.trailingEps;
  if (
    !prior ||
    !needsEpsComparison(r) ||
    !validEnvelope(input, r.company.symbol, now, "trailingPE")
  )
    return null;
  const packet = input.data;
  const exported = input.tool === "get_financials";
  const statements =
    exported && row(packet.statements) ? packet.statements : null;
  const currency = exported
    ? statements && row(statements.currency)
      ? statements.currency.code
      : null
    : packet.reportedCurrency;
  const trailing =
    exported && row(packet.pe) ? packet.pe.trailing : packet.trailing;
  if (
    currency !== "USD" ||
    !row(trailing) ||
    trailing.basis !== "GAAP_DILUTED" ||
    trailing.statementsOverdue !== false ||
    trailing.unavailableReason != null ||
    !isoDate(trailing.periodEndDate) ||
    !finite(trailing.epsTTM) ||
    (exported && statements?.timeframe !== "quarterly")
  )
    return null;
  const end = trailing.periodEndDate;
  // A business can close books on e.g. Saturday 26th while EODHD labels the
  // quarter with month end. Do not bridge a different reporting quarter.
  if (
    Date.parse(end) > now ||
    now - Date.parse(end) > 180 * day ||
    Math.abs(Date.parse(end) - Date.parse(prior.eodhdPeriodEnd)) > 14 * day ||
    (r.evidence?.lastSplitDate && r.evidence.lastSplitDate > end)
  )
    return null;
  const value = trailing.epsTTM;
  const material =
    Math.abs(value - prior.eodhd) > Math.max(0.1, Math.abs(value) * 0.05) ||
    Math.sign(value) !== Math.sign(prior.eodhd);
  // The same validated packet can carry a separately dated NTM consensus.
  // Never use the provider P/E, whose numerator has its own timestamp.
  const forward =
    exported && row(packet.pe) ? packet.pe.forward : packet.forward;
  const observed = Date.parse(
    String(exported ? input.generatedAt : input.retrievedAt),
  );
  const ntm: TrailingEps["ntm"] =
    row(forward) &&
    forward.basis === "ADJUSTED_CONSENSUS" &&
    forward.unavailableReason == null &&
    forward.notMeaningful === false &&
    (forward.currency == null || forward.currency === currency) &&
    (forward.reportedCurrency == null ||
      forward.reportedCurrency === currency) &&
    (forward.ticker == null ||
      sameProviderSymbol(forward.ticker, r.company.symbol)) &&
    (forward.symbol == null ||
      sameProviderSymbol(forward.symbol, r.company.symbol)) &&
    finite(forward.epsNTM) &&
    forward.epsNTM > 0 &&
    isoDate(forward.estimatesRefreshedOn) &&
    Date.parse(forward.estimatesRefreshedOn) <= observed &&
    now - Date.parse(forward.estimatesRefreshedOn) <= 120 * day &&
    (!r.evidence?.lastSplitDate ||
      forward.estimatesRefreshedOn >= r.evidence.lastSplitDate)
      ? {
          value: forward.epsNTM,
          currency,
          source: "SentiSense",
          basis: "ADJUSTED_CONSENSUS",
          refreshed: forward.estimatesRefreshedOn,
        }
      : undefined;
  return { end, value, material, statements, ntm };
}

function fourQuarters(
  rows: unknown,
  symbol: string,
  end: string,
  now: number,
  exported: boolean,
  currency: unknown,
) {
  if (!Array.isArray(rows) || rows.length < 4) return null;
  let sum = 0,
    next = 0,
    later = 0;
  for (const [index, item] of rows.slice(0, 4).entries()) {
    if (
      !row(item) ||
      (item.ticker != null && !sameProviderSymbol(item.ticker, symbol)) ||
      (item.symbol != null && !sameProviderSymbol(item.symbol, symbol)) ||
      !/^Q[1-4]$/.test(String(item.fiscalPeriod)) ||
      !/^\d{4}$/.test(String(item.fiscalYear)) ||
      (item.reportedCurrency ?? currency) !== "USD" ||
      (item.periodMonths != null && item.periodMonths !== 3)
    )
      return null;
    const key =
      Number(item.fiscalYear) * 4 + Number(String(item.fiscalPeriod).slice(1));
    if (index && key !== next) return null;
    next = key - 1;
    if (!exported) {
      if (!isoDate(item.periodEndDate)) return null;
      const time = Date.parse(item.periodEndDate);
      if (
        index === 0
          ? item.periodEndDate !== end
          : later - time < 65 * day || later - time > 115 * day
      )
        return null;
      if (
        item.filingDate != null &&
        (!isoDate(item.filingDate) ||
          Date.parse(item.filingDate) < time ||
          Date.parse(item.filingDate) > now)
      )
        return null;
      later = time;
    }
    const eps =
      exported && row(item.income) ? item.income.epsDiluted : item.epsDiluted;
    if (!finite(eps)) return null;
    sum += eps;
  }
  return finite(sum) ? Number(sum.toFixed(8)) : null;
}

export function withSentiSenseEPS(
  r: Research,
  input: unknown,
  quarters?: unknown,
): Research {
  const value = readTrailing(r, input),
    prior = r.evidence?.trailingEps;
  if (!value || !prior || !r.evidence) return r;
  const { end, value: eps, material, statements } = value;
  const now = Date.parse(r.retrievedAt);
  const detail =
    validEnvelope(quarters, r.company.symbol, now, "fundamentalsQuarterly") &&
    quarters.data.timeframe === "quarterly"
      ? quarters.data
      : null;
  const sum = fourQuarters(
    statements?.periods ?? detail?.periods,
    r.company.symbol,
    end,
    now,
    !!statements,
    statements ? "USD" : detail?.reportedCurrency,
  );
  // A fiscal Q4 can come from annual EPS less Q1–Q3. This is a consistency
  // screen, not a re-computation of the provider's exact full-precision EPS.
  const supported =
    sum != null &&
    Math.sign(sum) === Math.sign(eps) &&
    Math.abs(sum - eps) <= Math.max(0.05, Math.abs(eps) * 0.01) + 1e-8;
  const useSenti = !material || supported;
  const trailingEps: TrailingEps = {
    ...prior,
    value: useSenti ? eps : prior.eodhd,
    source: useSenti ? "SentiSense" : "EODHD",
    periodEnd: useSenti ? end : prior.eodhdPeriodEnd,
    sentisense: eps,
    sentiPeriodEnd: end,
    fourQuarterSum: sum,
    status: material ? "divergent" : "aligned",
  };
  if (value.ntm) trailingEps.ntm = value.ntm;
  else delete trailingEps.ntm;
  return { ...r, evidence: { ...r.evidence, trailingEps } };
}

// Preserve the shared rate limiter, retry/cooldown and in-flight cache. Only
// materially different readings spend an extra request for quarterly rows.
export async function readSentiSenseEPS(
  r: Research,
  read: (
    symbol: string,
    dataset: "trailingPE" | "fundamentalsQuarterly",
  ) => Promise<SentiSenseResult>,
  budgetMs = 4000,
  clock = Date.now,
) {
  if (!needsEpsComparison(r)) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), budgetMs);
  });
  try {
    const current = await Promise.race([
      read(r.company.symbol, "trailingPE"),
      timeout,
    ]);
    if (!current) return null;
    const value = readTrailing(
      { ...r, retrievedAt: new Date(clock()).toISOString() },
      current,
    );
    if (!value) return null;
    const quarters = value.material
      ? await Promise.race([
          read(r.company.symbol, "fundamentalsQuarterly").catch(() => null),
          timeout,
        ])
      : null;
    return { current, quarters };
  } finally {
    clearTimeout(timer);
  }
}
