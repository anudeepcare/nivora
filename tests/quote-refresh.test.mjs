import test from "node:test";
import assert from "node:assert/strict";
import { startQuotePolling } from "../lib/quote-refresh.ts";

test("visible research continues polling when a formerly healthy stream stops producing renders", () => {
  const events = new EventTarget();
  let callback,
    cleared = false,
    now = 0,
    calls = 0;
  const env = {
    events,
    visible: () => true,
    now: () => now,
    every: (fn) => ((callback = fn), 1),
    cancel: () => {
      cleared = true;
    },
  };
  const stop = startQuotePolling(() => calls++, env);
  for (let i = 0; i < 4; i++) {
    now += 60000;
    callback();
  }
  assert.equal(calls, 4);
  stop();
  now += 60000;
  events.dispatchEvent(new Event("visibilitychange"));
  assert.equal(calls, 4);
  assert.equal(cleared, true);
});
test("hidden pages pause; resume checks immediately; repeated resume events do not burst requests", () => {
  const events = new EventTarget();
  let callback,
    visible = false,
    now = 60000,
    calls = 0;
  const stop = startQuotePolling(() => calls++, {
    events,
    visible: () => visible,
    now: () => now,
    every: (fn) => ((callback = fn), 1),
    cancel: () => {},
  });
  callback();
  assert.equal(calls, 0);
  visible = true;
  events.dispatchEvent(new Event("visibilitychange"));
  events.dispatchEvent(new Event("pageshow"));
  assert.equal(calls, 1);
  now += 60000;
  callback();
  assert.equal(calls, 2);
  stop();
});

import { automaticQuoteInterval } from "../lib/quote-refresh.ts";
test("automatic timing matches native QuoteSelection across holidays, early closes, weekends and DST", () => {
  for (const [stamp, seconds] of [
    ["2026-12-21T08:59:59Z", 900], ["2026-12-21T09:00:00Z", 120],
    ["2026-12-22T00:59:59Z", 120], ["2026-12-22T01:00:00Z", 900],
    ["2026-12-24T21:59:59Z", 120], ["2026-12-24T22:00:00Z", 900],
    ["2026-12-25T16:00:00Z", 900], ["2026-07-01T08:00:00Z", 120],
    ["2026-12-26T16:00:00Z", 900],
  ]) {
    const at = Date.parse(stamp);
    assert.equal(automaticQuoteInterval(["APP"], at), seconds * 1000, stamp);
    assert.equal(automaticQuoteInterval(["APP", "BTC/USD"], at), 120000, stamp);
  }
});

test("automatic polling skips hidden pages and rechecks when due after the open", () => {
  const events = new EventTarget();
  let now = Date.parse("2026-12-21T08:56:00Z"), calls = 0, callback, visible = true;
  const stop = startQuotePolling(() => calls++, {
    events, visible: () => visible, now: () => now,
    every: (fn) => ((callback = fn), 1), cancel: () => {},
  }, ["APP"]);
  now += 180000;
  callback();
  assert.equal(calls, 0);
  now += 60000;
  callback();
  assert.equal(calls, 1);
  visible = false;
  now += 120000;
  callback();
  assert.equal(calls, 1);
  visible = true;
  events.dispatchEvent(new Event("visibilitychange"));
  events.dispatchEvent(new Event("pageshow"));
  assert.equal(calls, 2);
  stop();
});
