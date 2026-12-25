import { marketDay } from "./home-feed.ts";

/** Refresh date-bound editorial content once per market day without fetching. */
export function watchMarketDay(
  onDay: (day: string) => void,
  {
    now = Date.now,
    onLocalDay = undefined as ((day: string) => void) | undefined,
    timer = window as Pick<Window, "setInterval" | "clearInterval">,
    resume = document as EventTarget,
  } = {},
) {
  let previous: string | undefined;
  let priorDeviceDay = "";
  const update = () => {
    const at = now();
    const next = marketDay(at);
    if (onLocalDay && Number.isFinite(at)) {
      const d = new Date(at);
      const key = [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0"),
      ].join("-");
      if (key !== priorDeviceDay) {
        priorDeviceDay = key;
        onLocalDay(key);
      }
    }
    if (next === previous) return;
    previous = next;
    onDay(next);
  };
  update();
  const interval = timer.setInterval(update, 60_000);
  resume.addEventListener("visibilitychange", update);
  return () => {
    timer.clearInterval(interval);
    resume.removeEventListener("visibilitychange", update);
  };
}
