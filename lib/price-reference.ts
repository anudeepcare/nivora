import type { Research } from "./types";
import { quoteHealth } from "./quote-health.ts";
import { adaptiveSettledBars } from "./accumulation-policy-v3.ts";

export type PriceReference = {
  price: number;
  asOf: string;
  basis: "quote" | "settled-close";
  currency: string;
};
const DAY = 86400000;

/** Same inclusive calendar window as the research header, even across holidays.
 * Call with ordered, settled daily bars. Short histories keep their actual span.
 */
export function closingWindow<T extends { time: string }>(bars: readonly T[]) {
  const last = bars.at(-1);
  if (!last) return [];
  const start = Date.parse(last.time.slice(0, 10)) - 364 * DAY;
  return bars.filter((bar) => Date.parse(bar.time.slice(0, 10)) >= start);
}
const usExchange =
  /^(NASDAQ|NYSE|NYSE ARCA|NYSEARCA|ARCA|AMEX|NYSE AMERICAN|NYSEAMERICAN|BATS|CBOE|OTC|OTCQX|OTCQB|PINK|US)$/i;
const newYorkClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});
function quoteAtOrAfterClose(r: Research, asOf: string, date: string) {
  if (r.company.assetType === "stock" && usExchange.test(r.company.exchange)) {
    const parts = newYorkClock.formatToParts(Date.parse(asOf));
    const part = (name: string) =>
      parts.find((p) => p.type === name)?.value ?? "";
    const quoteDate = `${part("year")}-${part("month")}-${part("day")}`;
    // Compare with the regular-session close, not midnight at the start of
    // the daily bar. Local clock conversion handles both EST and EDT, and
    // preserves a genuinely later eligible after-hours observation.
    return (
      quoteDate > date || (quoteDate === date && Number(part("hour")) >= 16)
    );
  }
  return (
    Date.parse(asOf) >=
    Date.parse(date) + (r.company.assetType === "crypto" ? DAY : 36 * 3600000)
  );
}
// Reuse validation across the quote strip, movement summary and price cards.
// Keep the policy code and fingerprint unchanged. Recheck mutable source bars,
// including amendments to any earlier session and changes of ordering.
type Bars = Research["history"];
const settled = new WeakMap<
  Bars,
  { key: string; source: Bars; values: Bars; result: Bars }
>();
function validatedHistory(history: Bars, now: number, us: boolean) {
  const date = new Date(now).toISOString();
  const key = us ? "US" + newYorkClock.format(now) : "UTC" + date.slice(0, 10);
  const old = settled.get(history);
  if (
    old &&
    old.key === key &&
    history.length === old.source.length &&
    history.every((bar, i) => {
      const v = old.values[i];
      return (
        old.source[i] === bar &&
        v.time === bar.time &&
        v.open === bar.open &&
        v.high === bar.high &&
        v.low === bar.low &&
        v.close === bar.close
      );
    })
  )
    return old.result.slice();
  const result = adaptiveSettledBars(
    history,
    date,
    us ? "us-equity" : "crypto",
  );
  settled.set(history, {
    key,
    source: history.slice(),
    values: history.map((b) => ({ ...b })),
    result,
  });
  return result.slice();
}
/** Daily bars in listing currency; the source date is retained, not a fabricated timestamp. */
export function settledPriceBars(r: Research, now: number) {
  if (
    !Number.isFinite(now) ||
    !r.company.currency ||
    r.quote.currency !== r.company.currency
  )
    return [];
  const crypto = r.company.assetType === "crypto";
  // Issuer domicile (foreignListing in existing provider metadata) does not
  // change the clock for an ADR actually listed on a US exchange.
  const us = !crypto && usExchange.test(r.company.exchange);
  // A newer quote cannot settle a partial candle captured with an older report.
  const retrieved = Date.parse(r.retrievedAt);
  if (Number.isFinite(retrieved)) now = Math.min(now, retrieved);
  const history = r.history.every((bar) => typeof bar?.time === "string")
    ? r.history
    : r.history.filter((bar) => typeof bar?.time === "string");
  const bars = validatedHistory(history, now, us);
  // Unknown stock exchange calendars do not borrow the US session clock. By
  // following UTC noon, the source calendar date has ended in every time zone.
  return crypto || us
    ? bars
    : bars.filter(
        (b) =>
          now - Date.parse(b.time) >= 36 * 3600000 &&
          ![0, 6].includes(new Date(`${b.time}T12:00:00Z`).getUTCDay()),
      );
}

/** Bound all research to the original retrieval time, even on a later refresh. */
export function settledResearch(r: Research): Research {
  const history = settledPriceBars(r, Date.parse(r.retrievedAt));
  const facts = r.facts.every((f) => f && f.filed >= f.end)
    ? r.facts
    : r.facts.filter((f) => f && f.filed >= f.end);
  if (
    facts === r.facts &&
    history.length === r.history.length &&
    history.every((bar, i) => bar === r.history[i])
  )
    return r;
  return { ...r, facts, history };
}

/** A split changes the share basis from its effective trading date.
 * Older per-share observations cannot support a current comparison. */
export function predatesSplit(r: Research, observed: number, now: number) {
  const split = Date.parse(r.evidence?.lastSplitDate ?? "");
  return split <= now && observed < split;
}

/** Display-only. A live/extended quote never replaces the completed session.
 * Annual forecasts and vendor multiples retain their original bases elsewhere. */
export function settledEarningsRatios(r: Research) {
  const eps = r.evidence?.trailingEps;
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt);
  if (
    !eps ||
    !Number.isFinite(now) ||
    !r.history?.length ||
    r.company.assetType !== "stock" ||
    r.company.currency !== "USD" ||
    r.quote.currency !== "USD" ||
    r.evidence?.reportingCurrency !== "USD" ||
    eps.currency !== "USD"
  )
    return null;
  const last = settledPriceBars(r, now).at(-1);
  if (!last || !(last.close > 0) || !Number.isFinite(last.close)) return null;
  const current = (stamp: string, days: number) => {
    const time = Date.parse(stamp);
    return (
      Number.isFinite(time) &&
      new Date(time).toISOString().slice(0, 10) === stamp &&
      stamp <= last.time &&
      time <= now &&
      now - time <= days * DAY &&
      !predatesSplit(r, time, now)
    );
  };
  if (!current(last.time, 4)) return null;
  const ratio = (denominator: number) => {
    if (!Number.isFinite(denominator) || denominator <= 0) return null;
    const n = last.close / denominator;
    return n > 0 && Number.isFinite(n) ? n : null;
  };
  const ttm = current(eps.periodEnd, 180) ? ratio(eps.value) : null;
  const forward = eps.ntm;
  const ntm =
    forward?.currency === "USD" &&
    forward.source === "SentiSense" &&
    forward.basis === "ADJUSTED_CONSENSUS" &&
    current(forward.refreshed, 120)
      ? ratio(forward.value)
      : null;
  return ttm == null && ntm == null
    ? null
    : { ttm, ntm, close: last.close, date: last.time };
}

export function selectPriceReference(
  r: Research,
  now: number,
): PriceReference | null {
  if (
    !Number.isFinite(now) ||
    !r.company.currency ||
    r.quote.currency !== r.company.currency
  )
    return null;
  const q = quoteHealth(r.quote, now)!;
  const last = settledPriceBars(r, now).at(-1);
  if (
    !q.stale &&
    q.price != null &&
    Number.isFinite(q.price) &&
    q.price > 0 &&
    q.asOf &&
    !predatesSplit(r, Date.parse(q.asOf), now) &&
    (!last || quoteAtOrAfterClose(r, q.asOf, last.time))
  ) {
    return {
      price: q.price,
      asOf: q.asOf,
      basis: "quote",
      currency: q.currency,
    };
  }
  if (
    !last ||
    now - Date.parse(last.time) > 4 * DAY ||
    predatesSplit(r, Date.parse(last.time), now)
  )
    return null;
  return {
    price: last.close,
    asOf: last.time,
    basis: "settled-close",
    currency: r.company.currency,
  };
}
