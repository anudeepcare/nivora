import { usQuoteClock } from "./quote-clock.ts";

// Equivalent to QuoteSelection.interval in the native client. A scheduler
// wakes once per minute to notice session changes without making a request.
export function automaticQuoteInterval(
  symbols: readonly string[],
  now: number,
) {
  const at = usQuoteClock(now);
  return symbols.some((s) => s.endsWith("/USD")) ||
    (at.scheduled && at.minutes >= 240 && at.minutes < at.end)
    ? 120_000
    : 900_000;
}

type PollingEnvironment = {
  events: Pick<EventTarget, "addEventListener" | "removeEventListener">;
  visible: () => boolean;
  now: () => number;
  every: (
    tick: () => void,
    ms: number,
  ) => ReturnType<typeof setInterval> | number;
  cancel: (timer: ReturnType<typeof setInterval> | number) => void;
};
/** REST validation remains independent of stream health, which can stop changing
 * without a React render. No page reload, hidden polling, or event-driven burst. */
export function startQuotePolling(
  refresh: () => void,
  environment: PollingEnvironment = {
    events: window,
    visible: () => document.visibilityState === "visible",
    now: Date.now,
    every: (tick, ms) => window.setInterval(tick, ms),
    cancel: (timer) => window.clearInterval(Number(timer)),
  },
  symbols?: readonly string[],
) {
  let lastCheck = symbols ? environment.now() : -Infinity;
  const tick = () => {
    if (!environment.visible()) return;
    const now = environment.now();
    const interval = symbols ? automaticQuoteInterval(symbols, now) : 5_000;
    if (now >= lastCheck && now - lastCheck < interval) return;
    lastCheck = now;
    refresh();
  };
  const timer = environment.every(tick, 60000);
  environment.events.addEventListener("visibilitychange", tick);
  environment.events.addEventListener("pageshow", tick);
  environment.events.addEventListener("focus", tick);
  return () => {
    environment.cancel(timer);
    for (const name of ["visibilitychange", "pageshow", "focus"])
      environment.events.removeEventListener(name, tick);
  };
}
