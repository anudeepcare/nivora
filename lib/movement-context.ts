import { earningsCalendar } from "./earnings-calendar.ts";
import type { Research } from "./types";
import { quoteHealth } from "./quote-health.ts";
import { selectPriceReference, settledPriceBars } from "./price-reference.ts";
import { previousUsSession, usQuoteClock } from "./quote-clock.ts";
import { equityQuoteMove } from "./quote-change.ts";
type Headline = { date: string; title: string; url: string };
export function movementContext(
  r: Research,
  headlines: Headline[],
  { now = Date.now() }: { now?: number } = {},
) {
  const q = Number.isFinite(now)
    ? quoteHealth(r.quote, now)!
    : { ...r.quote, stale: true };
  const reference = selectPriceReference(r, now),
    settled = settledPriceBars(r, now);
  const fallback = reference?.basis === "settled-close";
  const asOf = reference?.asOf ?? q.asOf,
    at = Date.parse(asOf ?? "");
  const calendar = new Intl.DateTimeFormat("en-CA", {
    timeZone: r.company.assetType === "crypto" ? "UTC" : "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const day = (ms: number) =>
    Number.isFinite(ms) ? calendar.format(new Date(ms)) : "";
  const price = reference?.price ?? q.price;
  const validPrice =
    price != null &&
    Number.isFinite(price) &&
    price > 0 &&
    q.currency === r.company.currency &&
    Number.isFinite(now) &&
    Number.isFinite(at) &&
    at <= now + 60000;
  // Use the preceding actual trading session when its dated bar is present.
  // Some snapshot feeds roll previousClose ahead or provide a mismatched
  // percentage after the regular close. A same-currency validated history
  // bar is stronger evidence than an undated snapshot reference.
  const clock =
    Number.isFinite(at) && r.company.assetType === "stock"
      ? usQuoteClock(at)
      : null;
  const priorDay =
    clock?.known &&
    clock.scheduled &&
    /^(NASDAQ|NYSE|NYSE ARCA|NYSEARCA|ARCA|AMEX|NYSE AMERICAN|NYSEAMERICAN|BATS|CBOE|OTC|OTCQX|OTCQB|PINK|US)$/i.test(
      r.company.exchange,
    )
      ? previousUsSession(clock.day)
      : null;
  const previous = fallback
    ? settled.at(-2)
    : priorDay
      ? settled.findLast((bar) => bar.time === priorDay)
      : null;
  const change = fallback
    ? previous
      ? ((price! - previous.close) / previous.close) * 100
      : null
    : !validPrice
      ? null
      : r.company.assetType === "stock"
        ? equityQuoteMove(
            price,
            previous?.close ?? q.previousClose,
            q.changePct,
          )
        : Number.isFinite(q.changePct) && q.changePct != null
          ? q.changePct
          : equityQuoteMove(price, q.previousClose, null);
  const seen = new Set<string>();
  const coverage = headlines
    .filter((n) => {
      const t = Date.parse(n.date);
      if (
        !Number.isFinite(now) ||
        !Number.isFinite(t) ||
        t > now ||
        now - t > 7 * 86400000 ||
        !n.title.trim()
      )
        return false;
      try {
        const u = new URL(n.url);
        if (
          u.protocol !== "https:" ||
          u.username ||
          u.password ||
          seen.has(u.href)
        )
          return false;
        seen.add(u.href);
        return true;
      } catch {
        return false;
      }
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 2)
    .map((n) => ({
      ...n,
      publisher: new URL(n.url).hostname.replace(/^www\./, ""),
    }));
  const calendarEvidence = earningsCalendar(r, now);
  const earnings = calendarEvidence.next;
  const last = settled.at(-1),
    priorVolumes = settled.slice(-21, -1);
  const volumeRecent = !!last && now - Date.parse(last.time) <= 10 * 86400000;
  const volumeReady =
    priorVolumes.length === 20 &&
    [...priorVolumes, last!].every(
      (b) => Number.isFinite(b.volume) && b.volume > 0,
    );
  const volume =
    volumeRecent && volumeReady
      ? last!.volume / (priorVolumes.reduce((sum, b) => sum + b.volume, 0) / 20)
      : null;
  return {
    price: validPrice ? price : null,
    change,
    today: !fallback && validPrice && !q.stale && day(at) === day(now),
    asOf,
    session: fallback ? "Settled daily close" : q.session,
    // The selected close already passed its own age check; a discarded quote
    // must not describe that separate observation as stale.
    stale: reference ? false : q.stale,
    priceBasis:
      reference?.basis ?? (validPrice ? "older-quote" : "unavailable"),
    priceSource: fallback
      ? (r.historySource ?? "Daily price history")
      : q.source,
    changeFrom: previous?.time ?? null,
    headlines: coverage,
    earnings,
    earningsStatus: calendarEvidence.status,
    relativeVolume: volume,
    volumeDate: last?.time ?? null,
    volumeStatus: !last
      ? "Settled daily volume unavailable"
      : !volumeRecent
        ? "Daily volume history is older than 10 days"
        : priorVolumes.length < 20
          ? "Requires 20 prior daily volumes"
          : !volumeReady
            ? "Daily volume observations incomplete"
            : "Latest settled volume vs 20 prior sessions",
    verifiedCause: null,
  };
}
