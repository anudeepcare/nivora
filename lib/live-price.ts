import {
  usQuoteClock,
  previousUsSession,
  isClosingTime,
  preferredSessionTrade,
} from "./quote-clock.ts";
import type { Quote } from "./types";
export type PriceTick = {
  symbol: string;
  price: number;
  asOf: string;
  session: string;
  changePct: number | null;
};
export function streamTicker(symbol: string) {
  return symbol.includes("/")
    ? symbol.replace("/", "-")
    : symbol.replaceAll(".", "-");
}
export function normalizePriceTick(
  raw: unknown,
  market: "us" | "crypto",
  allowed: ReadonlySet<string>,
  now = Date.now(),
): PriceTick | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>,
    wire = String(r.s ?? ""),
    symbol = market === "crypto" ? wire.replace("-", "/") : wire;
  // Match subscribed spelling, including US class-share dots versus feed dashes.
  const canonical = [...allowed].find(
    (s) => s === symbol || streamTicker(s) === wire,
  );
  const price = typeof r.p === "string" && r.p.trim() ? Number(r.p) : r.p,
    stamp = Number(r.t);
  if (
    !canonical ||
    typeof price !== "number" ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isFinite(stamp) ||
    stamp > now + 10000 ||
    now - stamp > 120000
  )
    return null;
  let session = "Live · continuous";
  if (market === "us") {
    if (!["open", "extended-hours"].includes(String(r.ms))) return null;
    if (r.ms === "open") session = "Live · regular session";
    else {
      const at = usQuoteClock(stamp);
      if (
        !at.scheduled ||
        at.minutes < 240 ||
        at.minutes >= at.end ||
        (at.minutes >= 570 && at.minutes < at.close)
      )
        return null;
      session = at.minutes < 570 ? "Live · premarket" : "Live · after-hours";
    }
  }
  const change =
    market === "crypto" && r.dc !== undefined ? Number(r.dc) : null;
  return {
    symbol: canonical,
    price,
    asOf: new Date(stamp).toISOString(),
    session,
    changePct: change != null && Number.isFinite(change) ? change : null,
  };
}
export function disconnectedSession(session: string) {
  const phase = session.match(/premarket|after-hours/i)?.[0];
  return phase
    ? `Last ${phase} trade · reconnecting`
    : "Last streamed trade · reconnecting";
}

function validPrice(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

export function mergePriceTick(
  base: Quote | undefined,
  tick: PriceTick,
  now = Date.now(),
): Quote | undefined {
  const stamp = Date.parse(tick.asOf);
  const prior = Date.parse(base?.asOf ?? "");
  if (
    !base ||
    base.currency !== "USD" ||
    !validPrice(tick.price) ||
    !Number.isFinite(stamp) ||
    !Number.isFinite(now) ||
    stamp > now + 10000 ||
    (stamp < prior &&
      !preferredSessionTrade(
        { ...tick, source: "stream", currency: "USD" },
        base,
      )) ||
    now - stamp > 120000
  )
    return base;
  const crypto = tick.symbol.includes("/");
  let previous = crypto ? base.previousClose : null;
  let sessionClose: number | null = null;
  if (!crypto && Number.isFinite(prior)) {
    const day = usQuoteClock(stamp);
    const old = usQuoteClock(prior);
    const extended = /pre.?market|after.?hours|post.?market/i.test(
      base.session,
    );
    const priorPrice =
      isClosingTime(prior) && !extended ? base.price : base.sessionClose;
    // Day moves always compare to the preceding regular close. A venue
    // trade after 4 pm must never replace that day's closing reference.
    if (old.day === day.day && (prior % 86400000 !== 0 || extended)) {
      if (validPrice(base.previousClose)) previous = base.previousClose;
      if (validPrice(priorPrice)) sessionClose = priorPrice;
    } else if (
      day.known &&
      old.known &&
      day.scheduled &&
      old.scheduled &&
      previousUsSession(day.day) === old.day &&
      validPrice(priorPrice)
    ) {
      previous = priorPrice;
    }
  }
  return {
    ...base,
    previousClose: previous,
    ...(crypto ? {} : { sessionClose }),
    price: tick.price,
    asOf: tick.asOf,
    stale: false,
    session: tick.session,
    source: "EODHD · streaming venue trades",
    changePct: crypto
      ? tick.changePct
      : validPrice(previous) &&
          tick.price > previous / 2 &&
          tick.price < previous * 2
        ? (tick.price / previous - 1) * 100
        : null,
  };
}
