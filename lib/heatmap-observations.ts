import { marketDay } from "./home-feed.ts";
import { extendedSession, quoteTradingDay, visibleMove } from "./format.ts";
import {
  isClosingTime,
  previousUsSession,
  usQuoteClock,
} from "./quote-clock.ts";
import { closedSessionDay, dailyCloseQuote } from "./session-close.ts";
import { equityQuoteMove } from "./quote-change.ts";
import type { Candle, Company, Quote, Research } from "./types";
import { readResource, type ResourceCache } from "./resource-cache.ts";

export type HeatmapObservation = {
  symbol: string;
  move: number | null;
  date: string | null;
};
export function heatmapDate(
  symbol: string,
  date: string | null,
): string | null {
  if (!date) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const stamp = Date.parse(date);
    return Number.isFinite(stamp) &&
      new Date(stamp).toISOString().slice(0, 10) === date
      ? date
      : null;
  }
  if (
    !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(date) ||
    !heatmapDate(symbol, date.slice(0, 10))
  )
    return null;
  const stamp = Date.parse(date);
  if (!Number.isFinite(stamp)) return null;
  // Daily equity feeds sometimes serialize an exchange day as midnight
  // UTC. A real extended trade is resolved by quoteTradingDay below.
  return symbol.includes("/") || stamp % 86400000 === 0
    ? new Date(stamp).toISOString().slice(0, 10)
    : marketDay(stamp) || null;
}
const kind = (symbol: string) => (symbol.includes("/") ? "Crypto" : "Equities");

/** A heatmap's daily colors can describe separate dated groups, never one
 * mixed-session breadth statistic. Undated and superseded moves stay unknown. */
export function alignHeatmapObservations<T extends HeatmapObservation>(
  items: T[],
) {
  const latest = new Map<string, string>();
  const dates = items.map((item) => heatmapDate(item.symbol, item.date));
  items.forEach((item, i) => {
    const date = dates[i],
      key = kind(item.symbol);
    if (date && date > (latest.get(key) ?? "")) latest.set(key, date);
  });
  return items.map((item, i) => ({
    ...item,
    move:
      dates[i] &&
      dates[i] === latest.get(kind(item.symbol)) &&
      item.move != null &&
      Number.isFinite(item.move)
        ? item.move
        : null,
  }));
}
export function heatmapBreadth(items: HeatmapObservation[]) {
  const groups = new Map<
    string,
    {
      kind: string;
      date: string;
      advancing: number;
      declining: number;
      unchanged: number;
    }
  >();
  for (const item of items) {
    const date = heatmapDate(item.symbol, item.date);
    if (!date || item.move == null || !Number.isFinite(item.move)) continue;
    const label = kind(item.symbol),
      key = label + date;
    const group = groups.get(key) ?? {
      kind: label,
      date,
      advancing: 0,
      declining: 0,
      unchanged: 0,
    };
    if (item.move > 0) group.advancing++;
    else if (item.move < 0) group.declining++;
    else group.unchanged++;
    groups.set(key, group);
  }
  return [...groups.values()];
}

type PriceRow = { company?: Company; quote?: Quote };
type DailyHistory = { candles: Candle[]; capturedAt: number };
const positive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

export function heatmapChartKey(symbol: string) {
  return "chart/" + encodeURIComponent(symbol.replace("/", "-")) + "?range=1M";
}

// The workspace cache is account-scoped. A daily chart must have been read
// after the relevant close. A later render never turns a partial bar into a close.
export function cachedHeatmapHistory(
  symbol: string,
  cache?: ResourceCache,
  report?: Research,
): DailyHistory[] {
  if (symbol.includes("/")) return [];
  const research =
    report ??
    (cache?.get("research/" + encodeURIComponent(symbol))?.value as
      | Research
      | undefined);
  const raw = cache?.get(heatmapChartKey(symbol));
  const chart = raw?.value as
    | { candles?: Candle[]; range?: string; source?: string }
    | undefined;
  const histories: DailyHistory[] = [];
  if (
    research?.company?.symbol === symbol &&
    research.company.assetType === "stock" &&
    research.company.currency === "USD" &&
    research.quote?.currency === "USD" &&
    Array.isArray(research.history)
  ) {
    histories.push({
      candles: research.history,
      capturedAt: Date.parse(research.retrievedAt),
    });
  }
  if (
    raw &&
    chart?.range === "1M" &&
    chart.source === "EODHD" &&
    Array.isArray(chart.candles)
  )
    histories.push({ candles: chart.candles, capturedAt: raw.at });
  return histories.sort((a, b) => b.capturedAt - a.capturedAt);
}
function closingPair(history: DailyHistory, day: string, now: number) {
  if (!Number.isFinite(history.capturedAt) || history.capturedAt > now) return;
  const prior = previousUsSession(day);
  const bars = history.candles.filter(
    (b) => b && (b.time === day || b.time === prior),
  );
  if (
    !prior ||
    bars.length !== 2 ||
    bars.some(
      (b) =>
        ![b.open, b.high, b.low, b.close].every(positive) ||
        b.high < Math.max(b.open, b.close, b.low) ||
        b.low > Math.min(b.open, b.close, b.high),
    )
  )
    return;
  const close = dailyCloseQuote(bars, now);
  if (
    !close?.asOf ||
    close.changePct == null ||
    Date.parse(close.asOf) > history.capturedAt
  )
    return;
  return close;
}

export type HeatmapPrice = {
  date: string | null;
  move: number | null;
  price: number | null;
  basis: string;
};

// Comparable daily color and the price used for sizing must share an
// observation. Crypto stays on its rolling basis, away from US closes.
export function heatmapPrice(
  symbol: string,
  row: PriceRow | undefined,
  now: number,
  histories: DailyHistory[] = [],
): HeatmapPrice {
  const q = row?.quote,
    issuer = row?.company;
  const missing = (
    basis: string,
    date: string | null = null,
    price: number | null = null,
  ) => ({ basis, date, price, move: null });
  if (
    !Number.isFinite(now) ||
    (issuer && (issuer.symbol !== symbol || issuer.currency !== "USD")) ||
    (q && q.currency !== "USD")
  )
    return missing("Check listing");
  const stamp = Date.parse(q?.asOf ?? "");
  const validDate = q && stamp <= now && heatmapDate(symbol, q.asOf);
  const crypto = symbol.includes("/");
  const date =
    validDate && q ? (crypto ? validDate : quoteTradingDay(symbol, q)) : null;
  const price = q && date && positive(q.price) ? q.price : null;
  if (crypto) {
    if (!q || !date || !price) return missing("No quote");
    if (q.stale || now - stamp > 20 * 60000)
      return missing("Older quote", date, price);
    const move = visibleMove(symbol, q);
    return {
      date,
      price,
      move,
      basis: move == null ? "No change data" : "Rolling",
    };
  }
  const closed = closedSessionDay(now);
  const clock = usQuoteClock(now);
  if (closed) {
    // Prefer a dated close pair over a last trade with a rolled denominator.
    if (
      q &&
      date === closed &&
      price &&
      !extendedSession(q) &&
      (isClosingTime(stamp) || q.session === "Regular close") &&
      positive(q.previousClose)
    ) {
      const move = equityQuoteMove(price, q.previousClose, null);
      if (move != null) return { date, price, move, basis: "Regular close" };
    }
    for (const history of histories) {
      const close = closingPair(history, closed, now);
      if (close)
        return {
          date: closed,
          price: close.price,
          move: close.changePct,
          basis: "Daily closes",
        };
    }
    if (
      q &&
      date === closed &&
      positive(q.sessionClose) &&
      positive(q.previousClose)
    ) {
      const move = equityQuoteMove(q.sessionClose, q.previousClose, null);
      if (move != null)
        return { date, price: q.sessionClose, move, basis: "Regular close" };
    }
  }
  if (!q || !price || !date) return missing("No quote");
  // A holiday label must not advance the group beyond its last valid close.
  if (clock.known && date > (closed ?? clock.day))
    return missing("Outside session");
  if (clock.known && date !== (closed ?? clock.day))
    return missing("Older session", date, price);
  if (extendedSession(q) && (closed || q.stale))
    return missing("Close needed", date, price);
  const datedClose =
    !extendedSession(q) &&
    (stamp % 86400000 === 0 ||
      isClosingTime(stamp) ||
      q.session === "Regular close");
  if (!datedClose && (closed || q.stale))
    return missing("Older quote", date, price);
  if (datedClose && !closed && clock.known && clock.minutes < clock.close)
    return missing("Not closed", date, price);
  const move = visibleMove(symbol, q);
  return {
    date,
    price,
    move,
    basis:
      move == null
        ? "Prior close needed"
        : datedClose
          ? "Daily quote"
          : "Day change",
  };
}

// Reuse the same account-scoped chart requests and TTL as Research. Restrict
// automatic recovery to a small batch of missing US closes, never a whole screen.
export async function recoverHeatmapCloses(
  symbols: string[],
  cache: ResourceCache,
  read: (path: string) => Promise<unknown>,
  active: () => boolean,
) {
  for (const symbol of [...new Set(symbols)]
    .filter((s) => /^[A-Z][A-Z0-9.-]{0,14}$/.test(s))
    .slice(0, 6)) {
    if (!active()) break;
    const key = heatmapChartKey(symbol);
    try {
      await readResource(cache, key, 900000, () => read(key));
    } catch {
      // Stop on the first transport failure. Don't retry rate-limited feeds.
      break;
    }
  }
}
export { closedSessionDay };
