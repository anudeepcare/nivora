import { eodTicker } from "./eodhd-normalize.ts";
import { numeric } from "./market.ts";
import { equityQuoteMove } from "./quote-change.ts";
import {
  isClosingTime,
  previousUsSession,
  usQuoteClock,
} from "./quote-clock.ts";
import type { Quote } from "./types";

export function extendedWindow(ms: number) {
  const at = usQuoteClock(ms);
  if (!at.known || !at.scheduled || at.minutes < 240 || at.minutes >= at.end)
    return null;
  if (at.minutes < 570) return "Premarket";
  if (at.minutes >= at.close && !isClosingTime(ms)) return "After-hours";
  return null;
}

function positive(value: unknown) {
  const number = numeric(value);
  return number != null && number > 0 ? number : null;
}
function trade(time: unknown, value: unknown, now: number) {
  const ms = positive(time),
    price = positive(value);
  if (!ms || !price || !Number.isSafeInteger(ms) || ms > now) return null;
  const at = usQuoteClock(ms);
  if (!at.scheduled || !at.known) return null;
  return {
    ms,
    price,
    day: at.day,
    regular: (at.minutes >= 570 && at.minutes < at.close) || isClosingTime(ms),
  };
}

// Live v2 has distinct event times in milliseconds. Its snapshot timestamp
// (seconds) and bid/ask timestamps are never evidence of a trade.
// https://eodhd.com/financial-apis/live-v2-for-us-stocks-extended-quotes-2025
export function normalizeSessionQuote(
  symbol: string,
  raw: { data?: Record<string, Record<string, unknown>> } | null,
  now = Date.now(),
): Quote | null {
  if (symbol.includes("/")) return null;
  const ticker = eodTicker(symbol);
  const row = raw?.data?.[ticker];
  if (!row || row.symbol !== ticker || row.currency !== "USD") return null;
  const at = usQuoteClock(now);
  const regular = trade(row.lastTradeTime, row.lastTradePrice, now);
  const extended = trade(row.ethTime, row.ethPrice, now);
  const window = extendedWindow(now);
  const useExtended =
    extended &&
    window &&
    extended.day === at.day &&
    extendedWindow(extended.ms) === window &&
    (!regular || extended.ms >= regular.ms);
  const latest = useExtended ? extended : regular?.regular ? regular : null;
  if (!latest) return null;

  // The feed can roll its previous close forward after 16:00. Keep the
  // preceding trading day and the current session close separate. A final
  // intraday trade near 16:00 is not, by itself, a closing price.
  const closeDate = String(row.previousCloseDate ?? "").slice(0, 10);
  const supplied = positive(row.previousClosePrice);
  const closeOn = (day: string | null) => {
    if (day && closeDate === day && supplied) return supplied;
    return regular?.day === day && isClosingTime(regular.ms)
      ? regular.price
      : null;
  };
  const previousClose = closeOn(previousUsSession(latest.day));
  return {
    price: latest.price,
    previousClose,
    sessionClose: closeOn(latest.day),
    changePct: equityQuoteMove(
      latest.price,
      previousClose,
      null, // Snapshot percentage has no proven prior-session denominator.
    ),
    currency: "USD",
    asOf: new Date(latest.ms).toISOString(),
    source: "EODHD · delayed / indicative",
    session: useExtended
      ? `${window} · delayed`
      : isClosingTime(latest.ms)
        ? "Regular close"
        : "Delayed quote",
    stale: now - latest.ms > 45 * 60000,
  };
}
