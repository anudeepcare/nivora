// Published US equity schedule for display and scheduled portfolio checks.
// It cannot establish that an instrument traded or an exchange was open.
// https://www.nyse.com/trade/hours-calendars
const closed = new Set([
  "2026-01-01",
  "2026-01-19",
  "2026-02-16",
  "2026-04-03",
  "2026-05-25",
  "2026-06-19",
  "2026-07-03",
  "2026-09-07",
  "2026-11-26",
  "2026-12-25",
  "2027-01-01",
  "2027-01-18",
  "2027-02-15",
  "2027-03-26",
  "2027-05-31",
  "2027-06-18",
  "2027-07-05",
  "2027-09-06",
  "2027-11-25",
  "2027-12-24",
  "2028-01-17",
  "2028-02-21",
  "2028-04-14",
  "2028-05-29",
  "2028-06-19",
  "2028-07-04",
  "2028-09-04",
  "2028-11-23",
  "2028-12-25",
]);
const short = new Set([
  "2026-11-27",
  "2026-12-24",
  "2027-11-26",
  "2028-07-03",
  "2028-11-24",
]);
const eastern = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function tradingWeekday(day: string) {
  const weekday = new Date(day).getUTCDay();
  return weekday >= 1 && weekday <= 5 && !closed.has(day);
}
function estimate(at: number) {
  const p = Object.fromEntries(
    eastern.formatToParts(at).map(({ type, value }) => [type, value]),
  );
  const day = [p.year, p.month, p.day].join("-");
  return Object.freeze({
    day,
    minutes: +p.hour * 60 + +p.minute,
    scheduled: tradingWeekday(day),
    known: day >= "2026-01-01" && day <= "2028-12-31",
    close: short.has(day) ? 780 : 960,
    end: short.has(day) ? 1020 : 1200,
  });
}

const minutes = new Map<number, ReturnType<typeof estimate>>();
export function usQuoteClock(at: number) {
  const key = Math.floor(at / 60000);
  const previous = minutes.get(key);
  if (previous) return previous;
  const next = estimate(at);
  if (minutes.size >= 256) minutes.clear();
  minutes.set(key, next);
  return next;
}

export function previousUsSession(day: string) {
  const today = Date.parse(day);
  if (Number.isFinite(today)) {
    for (let i = 1; i <= 7; i++) {
      const prior = new Date(today - i * 86400000).toISOString().slice(0, 10);
      if (tradingWeekday(prior)) return prior;
    }
  }
  return null;
}

export function isClosingTime(ms: number) {
  if (!Number.isFinite(ms) || ms % 60000 !== 0) return false;
  const at = usQuoteClock(ms);
  return at.scheduled && at.minutes === at.close;
}

// EODHD v1 timestamps a snapshot, not the execution. A later snapshot
// cannot displace a dated extended trade from the same market window.
type Observation = Pick<
  import("./types").Quote,
  "asOf" | "session" | "source" | "currency"
>;
export function preferredSessionTrade(
  trade: Observation,
  snapshot: Observation,
) {
  if (
    trade.currency !== "USD" ||
    snapshot.currency !== "USD" ||
    snapshot.source !== "EODHD · delayed / indicative" ||
    snapshot.session !== "Last available quote"
  )
    return false;
  const pre = /premarket/i.test(trade.session);
  if (!pre && !/after-hours/i.test(trade.session)) return false;
  const stamp = Date.parse(trade.asOf ?? "");
  const timestamp = Date.parse(snapshot.asOf ?? "");
  if (
    !Number.isFinite(stamp) ||
    !Number.isFinite(timestamp) ||
    timestamp % 86400000 === 0
  )
    return false;
  const a = usQuoteClock(stamp);
  const b = usQuoteClock(timestamp);
  if (!a.scheduled || a.day !== b.day) return false;
  return pre
    ? a.minutes >= 240 && a.minutes < 570 && b.minutes >= 240 && b.minutes < 570
    : a.minutes >= a.close &&
        a.minutes < a.end &&
        b.minutes >= b.close &&
        b.minutes < b.end;
}
