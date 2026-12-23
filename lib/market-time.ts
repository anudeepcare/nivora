// Device time is a presentation choice. Never shift an exchange date, a
// calculation input or an epoch used for plotting, ordering or deduplication.
const formats = {
  clock: { timeStyle: "short" },
  date: { month: "short", day: "numeric" },
  dated: { month: "short", day: "numeric", year: "numeric" },
  zoned: { hour: "numeric", minute: "2-digit", timeZoneName: "short" },
  exact: { timeStyle: "medium" },
} as const;
const clocks = new Map<string, Intl.DateTimeFormat>();
export function localTime(date: Date, style: keyof typeof formats) {
  // A shared formatter matters for a watchlist receiving multiple ticks.
  // Recreate it if the device's local offset for this instant changes.
  const key =
    style +
    ":" +
    date.getTimezoneOffset() +
    ":" +
    (typeof navigator === "undefined" ? "" : navigator.language);
  let formatter = clocks.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(undefined, formats[style]);
    if (clocks.size >= 24) clocks.clear();
    clocks.set(key, formatter);
  }
  return formatter.format(date);
}

export function marketTime(value: string, seconds = false, showZone = false) {
  if (!value) return "Time unavailable";
  if (!/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Time unavailable";
  return (
    localTime(date, "dated") +
    " · " +
    localTime(date, seconds ? "exact" : showZone ? "zoned" : "clock")
  );
}
