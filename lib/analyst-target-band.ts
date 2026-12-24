import type { Research } from "./types.ts";
import type { SentiSenseResult } from "./sentisense-api.ts";
import { sameProviderSymbol, US_EXCHANGES } from "./provider-symbol.ts";

const DAY = 86400000;
function positive(value: unknown): number | null {
  const v =
    typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())
      ? Number(value)
      : value;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}
function ordered(
  low: number | null | undefined,
  mean: number | null,
  high: number | null | undefined,
) {
  return (
    low != null &&
    mean != null &&
    high != null &&
    [low, mean, high].every((v) => positive(v) !== null) &&
    low < mean &&
    mean < high
  );
}
export function needsTargetBand(r: Research) {
  const c = r.evidence?.consensus;
  if (
    !r.evidence ||
    !r.company.symbol ||
    r.company.assetType !== "stock" ||
    r.company.currency !== "USD" ||
    r.quote.currency !== "USD" ||
    !US_EXCHANGES.some((x) => x === r.company.exchange?.trim().toUpperCase())
  )
    return false;
  if (!c) return true;
  const time = Date.parse(r.priceObservedAt ?? r.retrievedAt),
    stamp = Date.parse(c.targetAsOf ?? r.evidence?.updatedAt ?? "");
  return !(
    ordered(c.low, c.target, c.high) &&
    stamp <= time &&
    !(stamp < Date.parse(r.evidence?.lastSplitDate ?? "")) &&
    time - stamp <= 120 * DAY
  );
}
// The US listing endpoint supplies one target cohort. Its low and high must
// never wrap a different vendor's mean or inherit a fundamentals timestamp.
export function withTargetBand(
  r: Research,
  result: SentiSenseResult,
): Research {
  if (
    !needsTargetBand(r) ||
    result.dataset !== "consensus" ||
    result.status !== "available" ||
    result.isPreview !== false ||
    !sameProviderSymbol(result.symbol, r.company.symbol) ||
    !result.data ||
    typeof result.data !== "object" ||
    Array.isArray(result.data)
  )
    return r;
  const d = result.data as Record<string, unknown>;
  if (
    typeof d.ticker !== "string" ||
    !sameProviderSymbol(d.ticker, r.company.symbol) ||
    (d.symbol != null && !sameProviderSymbol(d.symbol, r.company.symbol)) ||
    [d.currency, d.targetCurrency, d.priceCurrency].some(
      (v) => v != null && v !== "USD",
    )
  )
    return r;
  const low = positive(d.targetLow),
    target = positive(d.targetMean),
    high = positive(d.targetHigh);
  const count = positive(d.numberOfAnalysts);
  if (
    !ordered(low, target, high) ||
    (d.numberOfAnalysts != null &&
      (!count || !Number.isSafeInteger(count) || count < 2))
  )
    return r;
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt);
  const epoch = positive(d.updatedAtEpoch);
  if (d.updatedAtEpoch != null && (!epoch || !Number.isSafeInteger(epoch)))
    return r;
  const iso = typeof d.updatedAt === "string" ? d.updatedAt : result.asOf;
  const textTime =
    iso && /^\d{4}-\d{2}-\d{2}(?:T.*(?:Z|[+-]\d\d:\d\d))?$/.test(iso)
      ? Date.parse(iso)
      : NaN;
  const at = epoch ? epoch * 1000 : textTime;
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(at) ||
    at > now ||
    now - at > 120 * DAY ||
    at < Date.parse(r.evidence!.lastSplitDate ?? "") ||
    (epoch && Number.isFinite(textTime) && Math.abs(textTime - at) >= 1000)
  )
    return r;
  if (
    !epoch &&
    iso &&
    new Date(at).toISOString().slice(0, 10) !== iso.slice(0, 10)
  )
    return r;
  const observed = Date.parse(result.retrievedAt);
  if (!Number.isFinite(observed) || observed > now || observed < at) return r;
  return {
    ...r,
    evidence: {
      ...r.evidence!,
      consensus: {
        ...r.evidence!.consensus,
        target,
        low,
        high,
        targetAsOf: new Date(at).toISOString(),
        targetAnalysts: count,
        targetSource: "SentiSense analyst consensus",
      },
    },
  };
}
