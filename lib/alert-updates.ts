import { createHash } from "node:crypto";
import type { AlertRule } from "./documents";
import type { Quote } from "./types";
import { quoteHealth } from "./quote-health.ts";
import { marketDay } from "./home-feed.ts";

export type UpdateEvent = {
  symbol: string;
  event_key: string;
  snapshot_id: string;
  title: string;
  detail: string;
};

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const session = (symbol: string, ms: number) =>
  symbol.includes("/")
    ? new Date(ms).toISOString().slice(0, 10)
    : marketDay(ms);

// Recheck freshness even when a cached provider response still says "current".
export function dayMove(
  symbol: string,
  q: Quote,
  now = Date.now(),
): number | null {
  const observed = Date.parse(q.asOf ?? "");
  // EODHD indicative crypto has a 20-minute window, enforced below.
  // Preserve explicit stale flags and all session, time and price checks.
  const delayedCrypto = symbol.endsWith("/USD") &&
    q.session === "Continuous market · indicative" &&
    q.source?.startsWith("EODHD · delayed / indicative");
  if (
    q.stale !== false ||
    !Number.isFinite(now) ||
    (!delayedCrypto && quoteHealth(q, now)?.stale) ||
    !Number.isFinite(observed) ||
    observed > now ||
    now - observed > (symbol.includes("/") ? 20 : 45) * 60000 ||
    session(symbol, observed) !== session(symbol, now) ||
    q.price == null ||
    !Number.isFinite(q.price) ||
    q.price <= 0
  )
    return null;
  const close = q.previousClose;
  if (close != null && Number.isFinite(close) && close > 0) {
    const move = ((q.price - close) * 100) / close;
    return Number.isFinite(move) && move > -50 && move < 100 ? move : null;
  }
  // A rolling crypto 24-hour change does not establish a daily reference.
  return !symbol.includes("/") &&
    q.changePct != null &&
    Number.isFinite(q.changePct) &&
    close == null && q.changePct > -50 && q.changePct < 100
    ? q.changePct
    : null;
}

// Notifications are generated on the server. Render each instant in the
// account's delivery zone and include the abbreviation for delayed messages.
// Legacy jobs without an account zone must never inherit the server clock.
export function alertTimestamp(instant: Date, zone = "UTC") {
  return instant.toLocaleString("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function dayEvent(
  rule: AlertRule,
  q: Quote,
  now = Date.now(),
  zone?: string,
): UpdateEvent | null {
  const { symbol, type, threshold } = rule;
  if (
    !rule.enabled ||
    (type !== "day-down" && type !== "day-up") ||
    threshold == null ||
    !Number.isFinite(threshold) ||
    threshold < 0.01 ||
    threshold > (type === "day-down" ? 100 : 1000)
  )
    return null;
  const move = dayMove(symbol, q, now);
  if (move == null) return null;
  const down = type === "day-down";
  if ((down ? -move : move) + 1e-10 < threshold) return null;
  const day = session(symbol, now);
  return {
    symbol,
    event_key: "price:" + type + ":" + day,
    snapshot_id: hash(JSON.stringify([symbol, q])),
    title:
      symbol + (down ? " down " : " up ") + Math.abs(move).toFixed(2) + "%",
    detail:
      "Daily move on " +
      alertTimestamp(new Date(q.asOf!), zone) +
      ". Observed " +
      q.price +
      " " +
      q.currency +
      ". Quotes may be delayed.",
  };
}

type Headline = { publishedAt?: string; title: string; url: string };
const insider =
  /\b(insider(?:s)?|form\s+4|executive (?:sale|purchase)|director (?:bought|sold|buys|sells))\b/i;
const analyst =
  /\b(analysts?|price targets?|downgrad(?:e|ed|es)|upgrad(?:e|ed|es)|initiates? coverage|reiterates?|rating[s]?)\b/i;
export function headlineEvent(
  rule: AlertRule,
  items: Headline[],
  since: string,
  now = Date.now(),
  zone?: string,
): UpdateEvent | null {
  const { symbol, type } = rule;
  const created = Date.parse(since);
  if (
    !rule.enabled ||
    !Number.isFinite(created) ||
    !["company-news", "analyst-news", "insider-news"].includes(type)
  )
    return null;
  const filter =
    type === "analyst-news"
      ? analyst
      : type === "insider-news"
        ? insider
        : null;
  // At most one item per check. Avoid a backlog after a provider outage.
  const matches = items
    .flatMap((item) => {
      const ts = Date.parse(item.publishedAt ?? "");
      const title = item.title
        .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069\s]+/gu, " ")
        .trim();
      if (
        !Number.isFinite(ts) ||
        ts <= created ||
        ts > now ||
        now - ts > 86400000 ||
        !title ||
        (filter && !filter.test(title))
      )
        return [];
      return [{ ts, title }];
    })
    .sort((a, b) => b.ts - a.ts || a.title.localeCompare(b.title));
  if (!matches.length) return null;
  const { title, ts } = matches[0];
  const day = new Date(ts).toISOString().slice(0, 10);
  const id = hash(JSON.stringify([symbol, day, title.toLowerCase()]));
  return {
    symbol,
    event_key: "news:" + id,
    snapshot_id: id,
    title:
      symbol +
      " · " +
      (type === "analyst-news"
        ? "Analyst headline"
        : type === "insider-news"
          ? "Insider headline"
          : "Company news"),
    detail: title.slice(0, 320) + " · " + alertTimestamp(new Date(ts), zone),
  };
}

type Observation = { value: number; at: string; basis: string };
export function compareReading(
  rule: AlertRule,
  current: Observation,
  old: Observation | null,
  snapshotId: string,
) {
  const { value, at, basis } = current;
  const { symbol, type, threshold } = rule;
  const pace = type === "pace-change";
  if (
    !rule.enabled ||
    (!pace && type !== "atlas-change") ||
    !Number.isFinite(value) ||
    value < 0 ||
    !basis ||
    (pace
      ? value > 4 ||
        !Number.isInteger(value) ||
        !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(at)
      : value > 10 ||
        !Number.isFinite(Date.parse(at)) ||
        threshold == null ||
        !Number.isFinite(threshold) ||
        threshold < 0.1 ||
        threshold > 10)
  )
    throw Error("A complete reading is required.");
  const initial = { baseline: current, event: null };
  if (
    !old ||
    old.basis !== basis ||
    !Number.isFinite(old.value) ||
    typeof old.at !== "string"
  )
    return initial;
  if (old.at >= at) return { baseline: null, event: null };
  if (pace && old.value === value) return initial;
  // Keep the anchor until the total change reaches the user's threshold.
  if (!pace && Math.abs(value - old.value) + 1e-10 < threshold!)
    return { baseline: { ...old, at }, event: null };
  const event: UpdateEvent = {
    symbol,
    snapshot_id: snapshotId,
    event_key: pace
      ? "monthly:change:" + at
      : "atlas:" +
        hash(JSON.stringify([basis, old.value, value, at.slice(0, 10)])),
    title: pace
      ? symbol + " · Pace moved to P" + value
      : symbol + " · Atlas score changed",
    detail: pace
      ? "Completed " + at + " · P" + old.value + " → P" + value
      : "Balanced score " +
        old.value.toFixed(2) +
        " → " +
        value.toFixed(2) +
        " out of 10 · " +
        at.slice(0, 10),
  };
  return { baseline: current, event };
}
