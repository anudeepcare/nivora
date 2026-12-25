import { marketDay } from "./home-feed.ts";

export type HeatmapObservation = {
  symbol: string;
  move: number | null;
  date: string | null;
};
export function heatmapDate(symbol: string, date: string | null) {
  if (!date) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const stamp = Date.parse(date);
    return Number.isFinite(stamp) &&
      new Date(stamp).toISOString().slice(0, 10) === date
      ? date
      : null;
  }
  if (!/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(date)) return null;
  const stamp = Date.parse(date);
  if (!Number.isFinite(stamp)) return null;
  return symbol.includes("/")
    ? new Date(stamp).toISOString().slice(0, 10)
    : marketDay(stamp) || null;
}
const kind = (symbol: string) => (symbol.includes("/") ? "Crypto" : "Equities");

/** A heatmap's daily colors can describe separate dated groups, never one
 * mixed-session breadth statistic. Undated and superseded moves stay unknown. */
export function alignHeatmapObservations<T extends HeatmapObservation>(
  items: T[],
) {
  const latest = new Map<string, string>();
  const dates = items.map((item) => heatmapDate(item.symbol, item.date));
  items.forEach((item, i) => {
    const date = dates[i],
      key = kind(item.symbol);
    if (date && date > (latest.get(key) ?? "")) latest.set(key, date);
  });
  return items.map((item, i) => ({
    ...item,
    move:
      dates[i] &&
      dates[i] === latest.get(kind(item.symbol)) &&
      item.move != null &&
      Number.isFinite(item.move)
        ? item.move
        : null,
  }));
}
export function heatmapBreadth(items: HeatmapObservation[]) {
  const groups = new Map<
    string,
    {
      kind: string;
      date: string;
      advancing: number;
      declining: number;
      unchanged: number;
    }
  >();
  for (const item of items) {
    const date = heatmapDate(item.symbol, item.date);
    if (!date || item.move == null || !Number.isFinite(item.move)) continue;
    const label = kind(item.symbol),
      key = label + date;
    const group = groups.get(key) ?? {
      kind: label,
      date,
      advancing: 0,
      declining: 0,
      unchanged: 0,
    };
    if (item.move > 0) group.advancing++;
    else if (item.move < 0) group.declining++;
    else group.unchanged++;
    groups.set(key, group);
  }
  return [...groups.values()];
}
