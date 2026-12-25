import {
  isClosingTime,
  previousUsSession,
  usQuoteClock,
} from "./quote-clock.ts";
import { equityQuoteMove } from "./quote-change.ts";
import type { Candle, Quote } from "./types";

/** A dated daily bar can lead the workspace only outside all scheduled trading
 * windows. Keep live, premarket and postmarket prices while those windows run. */
export function closedSessionDay(now: number) {
  if (!Number.isFinite(now)) return null;
  const c = usQuoteClock(now);
  if (!c.known) return null;
  if (!c.scheduled || c.minutes < 240) return previousUsSession(c.day);
  return c.minutes >= c.end ? c.day : null;
}
function closeInstant(day: string) {
  // Convert the scheduled closing boundary to UTC, including DST and half days.
  const anchor = Date.parse(day + "T17:00:00Z");
  const clock = usQuoteClock(anchor);
  const end = anchor + (clock.close - clock.minutes) * 60000;
  return clock.known && clock.day === day && isClosingTime(end) ? end : null;
}
export function dailyCloseQuote(
  bars: readonly Pick<Candle, "time" | "close">[],
  now: number,
): Quote | null {
  const day = closedSessionDay(now);
  if (!day) return null;
  const stamp = closeInstant(day);
  if (stamp === null || stamp > now) return null;
  const close = (date: string | null) => {
    const values = new Set(
      bars.filter((b) => b.time === date).map((b) => b.close),
    );
    const [v] = values;
    return values.size === 1 && Number.isFinite(v) && v > 0 ? v : null;
  };
  const price = close(day);
  if (price === null) return null;
  const previousClose = close(previousUsSession(day));
  return {
    price,
    previousClose,
    sessionClose: price,
    changePct: equityQuoteMove(price, previousClose, null),
    currency: "USD",
    asOf: new Date(stamp).toISOString(),
    session: "Regular close",
    source: "EODHD · daily close",
    stale: true,
  };
}

/** An expired late trade can have a later timestamp than a confirmed close.
 * Apply the preference in both directions so cache arrival order is irrelevant. */
export function preferDailyClose(close: Quote, other: Quote, now = Date.now()) {
  if (
    !close.source?.startsWith("EODHD · daily close") ||
    close.session !== "Regular close" ||
    close.currency !== "USD" ||
    other.currency !== "USD" ||
    other.source?.startsWith("EODHD · daily close")
  )
    return false;
  const ms = Date.parse(close.asOf ?? "");
  return isClosingTime(ms) && closedSessionDay(now) === usQuoteClock(ms).day;
}
