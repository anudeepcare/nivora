import { weekKey } from "./accumulation-weekly.ts";
import type { Candle } from "./types";

type Reading = { date: string; multiplier: number };
// A close can only color its own session and subsequent sessions, never earlier ones.
export function pricePace(
  bars: Candle[],
  history: readonly Reading[],
  months: number,
  weekly: boolean,
  crypto: boolean,
) {
  const last = bars.at(-1);
  if (!last) return [];
  const cutoff = new Date(last.time + "T00:00:00Z");
  const day = cutoff.getUTCDate();
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  const end = new Date(cutoff);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  cutoff.setUTCDate(Math.min(day, end.getUTCDate()));
  const start = cutoff.toISOString().slice(0, 10);
  const known = new Map(history.map((h) => [h.date, h]));
  let previous: Reading | undefined;
  const items = [];
  for (const bar of bars) {
    const reading = known.get(bar.time);
    if (reading) previous = reading;
    if (bar.time < start) continue;
    if (previous) {
      const market = crypto ? "crypto" : "us-equity";
      const index = (s: string) =>
        weekly
          ? Date.parse(weekKey(s, market)) / 604800000
          : Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7));
      if (index(bar.time) - index(previous.date) > 1) previous = undefined;
    }
    items.push({
      time: bar.time,
      close: bar.close,
      level: previous?.multiplier ?? null,
      asOf: previous?.date,
    });
  }
  return items;
}

// A developing zone can annotate the latest matching close only. Historical
// points and the confirmed color band never inherit that provisional level.
export function formingAtClose(
  forming: Reading | null | undefined,
  selected: string,
  latest: string,
) {
  return forming &&
    selected === latest &&
    forming.date === selected &&
    Number.isInteger(forming.multiplier) &&
    forming.multiplier >= 0 &&
    forming.multiplier <= 4
    ? forming.multiplier
    : null;
}
