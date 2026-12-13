// Only convert instants with an explicit offset. Calendar dates and undated
// provider strings must never inherit the browser's local time zone.
const eastern = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York",
  timeZoneName: "short",
});
export function marketTime(value: string) {
  if (!value) return "Time unavailable";
  if (!/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return value;
  const at = Date.parse(value);
  return Number.isFinite(at) ? eastern.format(at) : "Time unavailable";
}
