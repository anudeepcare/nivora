import { parseSmart, type Smart } from "./smart-policy.ts";
export const defaults = {
  automatic: false,
  email: false,
  digest: false,
  portfolioDrop: 0,
  holdingMoves: false,
  portfolioBrief: false,
  quiet: false,
  start: "22:00",
  end: "07:00",
  zone: "America/Chicago",
  preview: false,
};
// Older clients omit this restriction. Never infer all-alert mail when
// updating a closing-only subscription from an older app.
export type Settings = typeof defaults & {
  smart?: Smart;
  dailyEmailOnly?: boolean;
  dailyMovePush?: boolean;
};
export const validId = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export function parseSettings(raw: unknown): Settings | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const proto = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) return null;
  // Older clients and stored preferences lack these two opt-ins. All original
  // fields are still mandatory. Never coerce strings or null into consent.
  const v = { holdingMoves: false, portfolioBrief: false, ...raw } as Settings;
  if (
    (Object.hasOwn(v, "dailyMovePush") &&
      typeof v.dailyMovePush !== "boolean") ||
    (Object.hasOwn(v, "dailyEmailOnly") &&
      typeof v.dailyEmailOnly !== "boolean") ||
    Object.keys(defaults).some(
      (k) =>
        !Object.hasOwn(v, k) ||
        typeof v[k as keyof Settings] !==
          typeof defaults[k as keyof typeof defaults],
    )
  )
    return null;
  const {
    automatic,
    email,
    digest,
    portfolioDrop,
    holdingMoves,
    portfolioBrief,
    quiet,
    start,
    end,
    zone,
    preview,
  } = v;
  const smart = v.smart === undefined ? undefined : parseSmart(v.smart);
  if (smart === null) return null;
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (
    ((holdingMoves || portfolioBrief) && !automatic) ||
    (portfolioBrief && !email) ||
    (v.dailyEmailOnly === true && !portfolioBrief) ||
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
    holdingMoves,
    portfolioBrief,
    quiet,
    start,
    end,
    zone,
    preview,
    ...(smart ? { smart } : {}),
    ...(v.dailyMovePush && holdingMoves ? { dailyMovePush: true } : {}),
    ...(v.dailyEmailOnly ? { dailyEmailOnly: true } : {}),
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
