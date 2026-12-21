export const defaults = {
  automatic: false,
  email: false,
  digest: false,
  portfolioDrop: 0,
  quiet: false,
  start: "22:00",
  end: "07:00",
  zone: "America/Chicago",
  preview: false,
};
export type Settings = typeof defaults;
export const validId = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export function parseSettings(raw: unknown): Settings | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const v = raw as Settings;
  if (
    Object.keys(defaults).some(
      (k) =>
        typeof v[k as keyof Settings] !== typeof defaults[k as keyof Settings],
    )
  )
    return null;
  const {
    automatic,
    email,
    digest,
    portfolioDrop,
    quiet,
    start,
    end,
    zone,
    preview,
  } = v;
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (
    !time.test(start) ||
    !time.test(end) ||
    (quiet && start === end) ||
    zone.length > 80 ||
    !zone ||
    !Number.isFinite(portfolioDrop) ||
    (portfolioDrop !== 0 && (portfolioDrop < 0.01 || portfolioDrop > 100))
  )
    return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    return null;
  }
  return {
    automatic,
    email,
    digest,
    portfolioDrop,
    quiet,
    start,
    end,
    zone,
    preview,
  };
}
export function inQuietHours(s: Settings, at: Date) {
  if (!s.quiet) return false;
  const t = new Intl.DateTimeFormat("en-GB", {
    timeZone: s.zone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);
  return s.start < s.end
    ? t >= s.start && t < s.end
    : t >= s.start || t < s.end;
}
