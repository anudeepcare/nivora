import {
  usQuoteClock,
  previousUsSession,
  isClosingTime,
} from "./quote-clock.ts";
import type { Quote } from "./types";

export const amount = (
  n: number | null | undefined,
  currency = "USD",
  compact = false,
) => {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  if (!/^[A-Z]{3}$/.test(currency))
    return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} · ${currency || "currency unknown"}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: compact ? "compact" : "standard",
    minimumFractionDigits: compact ? 0 : 2,
    maximumFractionDigits: compact ? 1 : 2,
  }).format(n);
};
export const percent = (n: number | null | undefined, signed = false) =>
  typeof n !== "number" || !Number.isFinite(n)
    ? "—"
    : `${signed && n > 0 ? "+" : ""}${n.toFixed(1)}%`;
export const dateLabel = (s: string | null | undefined) =>
  s && Number.isFinite(Date.parse(s))
    ? new Date(s).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "Date unavailable";
export const words = (s: string) =>
  s
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
export function symbolInput(value: unknown) {
  let s = String(value ?? "")
    .trim()
    .toUpperCase();
  if (/^[A-Z0-9]{2,10}-USD$/.test(s)) s = s.replace(/-USD$/, "/USD");
  s =
    (
      {
        BTCUSD: "BTC/USD",
        "BTC-USD": "BTC/USD",
        BITCOIN: "BTC/USD",
        ETHUSD: "ETH/USD",
        "ETH-USD": "ETH/USD",
        ETHEREUM: "ETH/USD",
      } as Record<string, string>
    )[s] ?? s;
  if (!/^[A-Z0-9][A-Z0-9.-]{0,14}(\/[A-Z]{3,5})?$/.test(s))
    throw Error("Enter a valid stock symbol or crypto pair.");
  return s;
}
export const quoteTime = (
  s: string | null | undefined,
  compact = false,
  now = new Date(),
) => {
  if (!s || !Number.isFinite(Date.parse(s))) return "Timestamp unavailable";
  // Trading-day keys are calendar labels, never midnight instants.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return dateLabel(s);
  const date = new Date(s);
  const today =
    date.toLocaleDateString("en-US") === now.toLocaleDateString("en-US");
  const time = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  if (compact)
    return today
      ? time
      : `${date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) })} · ${time}`;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
};
/** Per-share or per-unit prices: keeps enough decimals for sub-dollar instruments
 * so adjacent levels stay distinguishable, and compacts only very large values. */
export const priceAmount = (n: number | null | undefined, currency = "USD") => {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  const size = Math.abs(n);
  if (size >= 100000) return amount(n, currency, true);
  if (size >= 1 || size === 0 || !/^[A-Z]{3}$/.test(currency))
    return amount(n, currency);
  const digits = Math.min(10, Math.max(2, Math.ceil(-Math.log10(size)) + 3));
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  }).format(n);
};

/** A single linear scale for all cases. The tick is the dated reference.
 * Keep negative and zero values distinct from missing observations. */
export function comparisonScale(
  values: readonly number[],
  reference?: number | null,
) {
  const ref =
    reference != null && Number.isFinite(reference) && reference > 0
      ? reference
      : null;
  const finite = values.filter(Number.isFinite);
  const low = Math.min(0, ...finite);
  const high = Math.max(0, ref ?? 0, ...finite);
  const span = high - low;
  const position = (n: number) => (span ? ((n - low) / span) * 100 : 0);
  const zero = position(0);
  const size = Math.max(...finite.map((n) => Math.abs(n)), 0);
  return {
    size: size >= 100000 ? "long" : size >= 1000 ? "medium" : "short",
    bar: (n: number) => ({
      left: Math.min(zero, position(n)) + "%",
      width: Math.abs(position(n) - zero) + "%",
    }),
    comparison:
      ref === null || finite.length !== 3
        ? null
        : finite.every((n) => n < ref)
          ? "All three values are below the reference."
          : finite.every((n) => n > ref)
            ? "All three values are above the reference."
            : "The reference falls within this range.",
    marker: ref === null ? null : { left: position(ref) + "%" },
    gap: (n: number) =>
      ref !== null && Number.isFinite(n)
        ? percent((n / ref - 1) * 100, true)
        : null,
  };
}

// Only a dated trade at the scheduled close earns this label. This does
// not clear stale flags, affect alerts or change a valuation reference.
export function previousSessionLabel(
  symbol: string,
  stamp: string | null | undefined,
  now = new Date(),
) {
  const ms = Date.parse(stamp || "");
  if (
    !symbol ||
    symbol.includes("/") ||
    !isClosingTime(ms) ||
    !Number.isFinite(now.getTime()) ||
    ms > now.getTime()
  )
    return null;
  const observed = usQuoteClock(ms);
  const current = usQuoteClock(now.getTime());
  if (
    observed.day === current.day ||
    ((!current.scheduled || current.minutes < 570) &&
      previousUsSession(current.day) === observed.day)
  )
    return "At close · " + dateLabel(observed.day);
  return null;
}

// Only a provider or stream session can identify an extended trade. A
// snapshot timestamp by itself says nothing about when the stock traded.
export function extendedSession(q: Quote | undefined) {
  if (!q || q.currency !== "USD") return null;
  if (/pre[- ]?market/i.test(q.session)) return "Premarket";
  if (/after[- ]?hours|post[- ]?market/i.test(q.session)) return "After-hours";
  return null;
}

export function quoteTradingDay(symbol: string, q: Quote) {
  const ms = Date.parse(q.asOf ?? "");
  if (!q.asOf || !Number.isFinite(ms)) return null;
  if (
    q.asOf.length === 10 ||
    (!symbol.includes("/") && ms % 86400000 === 0 && !extendedSession(q))
  )
    return new Date(ms).toISOString().slice(0, 10);
  return usQuoteClock(ms).day;
}

export function quoteStatus(symbol: string, q: Quote, now = new Date()) {
  if (q.stale) {
    const phase = !symbol.includes("/") && extendedSession(q);
    if (phase) {
      const today =
        Number.isFinite(now.getTime()) && usQuoteClock(now.getTime()).day;
      return (
        (quoteTradingDay(symbol, q) === today ? "Earlier " : "Older quote · ") +
        phase.toLowerCase()
      );
    }
    if (q.currency === "USD" && previousSessionLabel(symbol, q.asOf, now))
      return "At close";
    const stamp = Date.parse(q.asOf ?? "");
    if (
      q.currency === "USD" &&
      !!symbol &&
      !symbol.includes("/") &&
      Number.isFinite(stamp) &&
      stamp <= now.getTime()
    ) {
      const clock = usQuoteClock(now.getTime());
      const observation = usQuoteClock(stamp);
      const prior = previousUsSession(clock.day);
      if (stamp % 86400000 === 0) {
        const marker = quoteTradingDay(symbol, q);
        if (
          (marker === clock.day && clock.scheduled) ||
          (marker === prior && (!clock.scheduled || clock.minutes < 570))
        )
          return "As of";
      } else if (
        isClosingTime(stamp) &&
        observation.day === prior &&
        clock.scheduled &&
        clock.minutes < clock.close
      ) {
        return "Prior close";
      } else if (
        observation.scheduled &&
        observation.minutes >= observation.close - 15 &&
        observation.minutes < observation.close &&
        ((observation.day === clock.day && clock.minutes >= clock.close) ||
          (observation.day === prior &&
            (!clock.scheduled || clock.minutes < 570)))
      ) {
        return "Last price";
      }
    }
    return "Older quote";
  }
  return q.session === "Last available quote" ? "Quote" : q.session;
}

export function quoteLabel(symbol: string, q: Quote, now = new Date()) {
  const status = quoteStatus(symbol, q, now);
  const at = Date.parse(q.asOf ?? "");
  if (status === "At close" || status === "Prior close")
    return status + " · " + dateLabel(q.asOf);
  if (status === "As of") return "As of " + dateLabel(q.asOf);
  const calendar =
    !symbol.includes("/") && !extendedSession(q) && at % 86400000 === 0;
  const stamp = calendar ? dateLabel(q.asOf) : quoteTime(q.asOf, true, now);
  return status &&
    (q.stale ||
      extendedSession(q) ||
      /reconnecting|delayed|regular close/i.test(status))
    ? status + " · " + stamp
    : stamp;
}

export function extendedWindow(now = new Date()) {
  if (!Number.isFinite(now.getTime())) return null;
  const clock = usQuoteClock(now.getTime());
  if (!clock.known || !clock.scheduled) return null;
  return clock.minutes >= 240 && clock.minutes < 570
    ? "Premarket"
    : clock.minutes >= clock.close && clock.minutes < clock.end
      ? "After-hours"
      : null;
}

// Include the regular-session basis or explain its absence once in the
// stock header. This never treats an extended-market window as a trade.
export function sessionNote(
  symbol: string,
  q: Quote,
  basis: "settled-close" | "quote" | undefined,
  now = new Date(),
) {
  if (
    !symbol ||
    symbol.includes("/") ||
    q.currency !== "USD" ||
    !Number.isFinite(now.getTime())
  )
    return null;
  const window = extendedWindow(now);
  if (!window) return null;
  const clock = usQuoteClock(now.getTime());
  const at = Date.parse(q.asOf ?? "");
  const phase = extendedSession(q);
  const matching =
    phase === window &&
    q.price != null &&
    q.price > 0 &&
    Number.isFinite(q.price) &&
    at <= now.getTime() &&
    usQuoteClock(at).day === clock.day;
  if (!matching)
    return window === "Premarket"
      ? "No premarket price"
      : "No after-hours price";
  if (basis === "settled-close")
    return (
      quoteLabel(symbol, q, now) + " · " + priceAmount(q.price, q.currency)
    );
  const pre = phase === "Premarket";
  const close = pre ? q.previousClose : q.sessionClose;
  if (close == null || !Number.isFinite(close) || close <= 0) return null;
  return (
    (pre ? "Previous close " : "Regular close ") +
    priceAmount(close, q.currency)
  );
}

// Never count a provider's unverified zero as an unchanged stock. Use a
// supplied previous close if available and retain legitimate flat moves.
export function visibleMove(symbol: string, q: Quote | undefined) {
  if (!q || q.price == null || !Number.isFinite(q.price) || q.price <= 0)
    return null;
  const explicit =
    q.changePct != null && Number.isFinite(q.changePct) ? q.changePct : null;
  if (symbol.includes("/") || (explicit !== null && explicit !== 0))
    return explicit;
  if (
    q.previousClose != null &&
    Number.isFinite(q.previousClose) &&
    q.previousClose > 0
  ) {
    const calculated = (q.price / q.previousClose - 1) * 100;
    return Number.isFinite(calculated) ? calculated : null;
  }
  return q.stale || extendedSession(q) ? null : explicit;
}

// The stock header can compare a specific session. Aggregates and daily
// movers always use the day move, never this after-hours-only comparison.
export function sessionMove(symbol: string, q: Quote) {
  if (extendedSession(q) !== "After-hours") return visibleMove(symbol, q);
  if (
    q.sessionClose == null ||
    !Number.isFinite(q.sessionClose) ||
    q.sessionClose <= 0 ||
    q.price == null ||
    !Number.isFinite(q.price) ||
    q.price <= 0
  )
    return null;
  const change = (q.price / q.sessionClose - 1) * 100;
  return Number.isFinite(change) ? change : null;
}

// A compact caption for price comparisons. Keep the dated reference and
// any independent eligibility or risk warnings in the owning calculation.
export function referenceCaption(
  symbol: string,
  q: Quote,
  fallback = "Current",
  now = new Date(),
) {
  if (q.stale) return quoteStatus(symbol, q, now);
  if (q.session === "Regular close") return "At close";
  return extendedSession(q) ?? fallback;
}
