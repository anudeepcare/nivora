import assert from "node:assert/strict";
import test from "node:test";
import { normalizeEodQuote } from "../lib/eodhd-normalize.ts";
import { extendedWindow, normalizeSessionQuote } from "../lib/eodhd-session.ts";
import { eodCallCost } from "../lib/market-policy.ts";
import { PriceStreamHub, priceStreamHub } from "../lib/price-stream-hub.ts";
import {
  fixtureProviders,
  marketResponse,
  sourceModule,
} from "./helpers/provider-fixture.mjs";
const fri = Date.parse("2026-12-18T21:00:00Z");
const pre = Date.parse("2026-12-21T13:55:00Z");
const close = Date.parse("2026-12-21T21:00:00Z");
const post = close + 3600000;
const sample = {
  symbol: "APP.US",
  currency: "USD",
  previousCloseDate: "2026-12-18 21:00:00",
  previousClosePrice: 100,
  lastTradeTime: fri,
  lastTradePrice: 100,
  ethTime: pre - 900000,
  ethPrice: 104,
  timestamp: pre / 1000,
  changePercent: -77,
};
const payload = (patch = {}) => ({
  data: { "APP.US": { ...sample, ...patch } },
});
const q = (patch = {}, now = pre) =>
  normalizeSessionQuote("APP", payload(patch), now);

test("V1 labels the actual quoted window, never guessing an extended trade from a snapshot", () => {
  const row = (ms, now = ms) =>
    normalizeEodQuote(
      "APP",
      { code: "APP.US", timestamp: ms / 1000, close: 100 },
      now,
    );
  assert.equal(row(fri, pre).session, "Regular close");
  assert.equal(row(fri, pre).stale, true);
  assert.equal(row(pre).session, "Last available quote");
  assert.equal(row(post).session, "Last available quote");
  assert.equal(row(close - 1000, post).session, "Delayed quote");
  assert.equal(row(close - 1000, post).stale, true);
  assert.equal(row(pre + 61000, pre).stale, true);
  assert.equal(row(0, pre).asOf, null);
});

test("V2 uses actual pre/post trade times and separates day change from the closing reference", () => {
  assert.equal(q().session, "Premarket · delayed");
  assert.equal(q().price, 104);
  assert.equal(q().previousClose, 100);
  assert.equal(q().sessionClose, null);
  assert.ok(Math.abs(q().changePct - 4) < 1e-8);
  assert.equal(q().asOf, new Date(sample.ethTime).toISOString());
  assert.equal(q().stale, false);
  const patch = {
    ethTime: post - 800000,
    ethPrice: 106,
    lastTradeTime: close,
    lastTradePrice: 105,
  };
  const session = q(patch, post);
  assert.equal(session.session, "After-hours · delayed");
  assert.equal(session.price, 106);
  assert.equal(session.sessionClose, 105);
  assert.equal(session.previousClose, 100);
  assert.ok(Math.abs(session.changePct - 6) < 1e-8);
  assert.equal(
    q({ ...patch, lastTradeTime: close - 1 }, post).sessionClose,
    null,
  );
  const rolled = q(
    {
      ...patch,
      previousClosePrice: 105,
      previousCloseDate: "2026-12-21 21:00:00",
    },
    post,
  );
  assert.equal(rolled.previousClose, null);
  assert.equal(rolled.changePct, null);
  assert.equal(rolled.sessionClose, 105);
  assert.equal(q({ ...patch, ethTime: close + 1000 }, post).stale, true);
  assert.equal(
    q({ previousCloseDate: null, previousClosePrice: null }).previousClose,
    100,
  );
  assert.equal(
    q({ previousCloseDate: null, lastTradeTime: fri - 1 }).changePct,
    null,
  );
});

test("Reject incorrect instruments, money units, stale sessions and mixed timestamp units", () => {
  for (const patch of [{ currency: "EUR" }, { symbol: "ZETA.US" }])
    assert.equal(q(patch), null);
  for (const patch of [
    { ethTime: pre / 1000 },
    { ethTime: pre + 1 },
    { ethPrice: 0 },
    { ethPrice: null },
    { ethTime: fri + 120000 },
  ]) {
    assert.equal(q(patch).session, "Regular close");
    assert.equal(q(patch).stale, true);
  }
  assert.equal(q({ ethTime: null, lastTradeTime: null }), null);
  assert.equal(
    q({ ethTime: pre, lastTradeTime: close, lastTradePrice: 120 }, post).price,
    120,
  );
  assert.equal(
    q({ ethTime: pre, lastTradeTime: close, lastTradePrice: 120 }, post)
      .session,
    "Regular close",
  );
  assert.equal(normalizeSessionQuote("BTC/USD", payload(), pre), null);
});

test("New York windows respect daylight time, early closes, weekends, and holidays", () => {
  for (const [day, session] of [
    ["2026-12-21T08:59:59Z", null],
    ["2026-12-21T09:00:00Z", "Premarket"],
    ["2026-12-21T14:29:59Z", "Premarket"],
    ["2026-12-21T14:30:00Z", null],
    ["2026-12-21T21:00:00Z", null],
    ["2026-12-21T21:00:01Z", "After-hours"],
    ["2026-12-22T01:00:00Z", null],
    ["2026-12-24T18:01:00Z", "After-hours"],
    ["2026-12-24T22:00:00Z", null],
    ["2026-12-25T12:00:00Z", null],
    ["2026-07-13T08:00:00Z", "Premarket"],
    ["2026-07-13T20:15:00Z", "After-hours"],
    ["2026-12-19T10:00:00Z", null],
  ])
    assert.equal(extendedWindow(Date.parse(day)), session, day);
  assert.equal(
    eodCallCost("us-quote-delayed", { s: "APP.US,ZETA.US,IREN.US" }),
    3,
  );
});

const originalFetch = globalThis.fetch;
test.afterEach(() => {
  globalThis.fetch = originalFetch;
});
test("Real provider routing isolates session requests and reuses guarded V2 snapshots", async (t) => {
  let now = pre;
  t.mock.method(Date, "now", () => now);
  const requests = [];
  const provider = fixtureProviders((url, opts) => {
    if (url.pathname === "/api/us-quote-delayed") {
      requests.push({ url, opts });
      return Response.json(payload());
    }
    return marketResponse(url);
  });
  const extended = () => provider.quote("APP", { sessions: true });
  assert.equal((await extended()).quote.price, 104);
  assert.equal((await extended()).quote.price, 104);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url.searchParams.get("s"), "APP.US");
  assert.match(requests[0].url.searchParams.get("fields"), /ethTime/);
  assert.equal(
    provider.calls.filter((u) => u.pathname.startsWith("/api/real-time/"))
      .length,
    0,
  );
  assert.equal((await provider.quote("APP")).quote.price, 102);
  await provider.quote("BTC/USD", { sessions: true });
  now = close - 3600000;
  assert.equal((await extended()).quote.price, 102);
  assert.equal(requests.length, 1);
});

test("V2 unavailability falls back to V1 with cooldown, while quota and auth errors never trigger extra calls", async (t) => {
  let now = pre;
  t.mock.method(Date, "now", () => now);
  for (const status of [200, 403, 404, 503, 401, 402, 429]) {
    now = pre;
    const p = fixtureProviders((url) =>
      url.pathname === "/api/us-quote-delayed"
        ? status === 200
          ? Response.json({ data: {} })
          : new Response("", { status })
        : marketResponse(url),
    );
    const read = (symbol = "APP") => p.quote(symbol, { sessions: true });
    if ([401, 402, 429].includes(status)) {
      await assert.rejects(read());
      assert.equal(
        p.calls.filter((u) => u.pathname.startsWith("/api/real-time/")).length,
        0,
      );
    } else {
      assert.equal((await read()).quote.price, 102);
      now += 120000;
      assert.equal(
        (await read([403, 503].includes(status) ? "IREN" : "APP")).quote.price,
        102,
      );
      assert.equal(
        p.calls.filter((u) => u.pathname === "/api/us-quote-delayed").length,
        1,
      );
    }
  }
});

test("Interrupted streams replay only recent subscribed trades, never a late, unauthorized or expired frame", (t) => {
  let now = pre;
  t.mock.method(Date, "now", () => now);
  const sockets = [];
  class Fake extends EventTarget {
    readyState = 0;
    send() {}
    open() {
      this.readyState = 1;
      this.dispatchEvent(new Event("open"));
    }
    close() {
      this.readyState = 3;
      this.dispatchEvent(new Event("close"));
    }
    emit(data) {
      this.dispatchEvent(
        new MessageEvent("message", { data: JSON.stringify(data) }),
      );
    }
  }
  const hub = new PriceStreamHub("fixture", () => {
    const socket = new Fake();
    sockets.push(socket);
    return socket;
  });
  const trades = [];
  const subscribe = (id, symbols) =>
    hub.add(id, symbols, (e) => {
      if (e.type === "price") trades.push(e.tick);
    });
  const stop = subscribe("a", ["APP"]);
  sockets[0].open();
  const tick = { s: "APP", t: pre, p: 104, ms: "extended-hours" };
  sockets[0].emit(tick);
  sockets[0].emit({ ...tick, t: pre - 3000, p: 97 });
  assert.deepEqual(
    trades.map((t) => t.price),
    [104],
  );
  stop();
  now += 55000;
  subscribe("b", ["ZETA"])();
  assert.equal(trades.length, 1);
  subscribe("c", ["APP"])();
  assert.deepEqual(trades[1], trades[0]);
  now += 66000;
  const end = subscribe("d", ["APP"]);
  assert.equal(trades.length, 2);
  sockets.at(-1).open();
  sockets.at(-1).emit({ ...tick, t: now });
  sockets.at(-1).emit({ status_code: 403 });
  end();
  subscribe("e", ["APP"])();
  assert.equal(trades.length, 3);
  assert.notEqual(priceStreamHub("old"), priceStreamHub("new"));
});

test("Private API serves premarket quotes only after access and budget checks, with isolated V1 fallback", async (t) => {
  const { setupFixtureAccess, fixtureAccessResponse } = await import(
    "../scripts/fixture-access.mjs"
  );
  t.mock.method(Date, "now", () => pre);
  const reads = [];
  const costs = [];
  let access = true,
    budget = true;
  setupFixtureAccess();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture-public";
  process.env.EODHD_API_KEY = "fixture-eod";
  process.env.AURYN_SHARED_MARKET_GUARD = "true";
  globalThis.fetch = async (input, opts) => {
    const accessFixture = fixtureAccessResponse(input);
    if (accessFixture) return accessFixture;
    const url = new URL(String(input));
    const path = url.pathname;
    if (path === "/auth/v1/user")
      return Response.json({
        id: "00000000-0000-4000-8000-000000000001",
        email_confirmed_at: "2026-01-01",
      });
    if (path.endsWith("/auryn_market_user_allow")) return Response.json(access);
    if (path.endsWith("/auryn_market_acquire")) {
      costs.push(JSON.parse(opts.body).p_cost);
      return Response.json(
        budget
          ? {
              status: "reserved",
              lease: "00000000-0000-4000-8000-000000000011",
            }
          : { status: "limited" },
      );
    }
    if (path.endsWith("/auryn_market_publish")) return Response.json(true);
    if (path === "/api/user")
      return Response.json({
        dailyRateLimit: 10000,
        apiRequests: 100,
        apiRequestsDate: new Date(pre).toISOString().slice(0, 10),
      });
    if (path === "/api/us-quote-delayed" || path.startsWith("/api/real-time/"))
      reads.push([path, opts.cache]);
    if (path === "/api/us-quote-delayed") return Response.json(payload());
    return marketResponse(url);
  };
  const route = sourceModule("app/api/quotes/route.ts");
  const get = (params = "symbols=APP&sessions=1", auth = true) =>
    route.GET(
      new Request("http://localhost/api/quotes?" + params, {
        headers: auth ? { Authorization: "Bearer fixture" } : {},
      }),
    );
  assert.equal((await get(undefined, false)).status, 401);
  access = false;
  assert.equal((await get()).status, 429);
  assert.equal(reads.length, 0);
  access = true;
  const response = await get();
  assert.match(response.headers.get("Cache-Control"), /private, no-store/);
  assert.equal(
    (await response.json()).APP.quote.session,
    "Premarket · delayed",
  );
  assert.equal((await (await get("symbols=APP")).json()).APP.quote.price, 102);
  assert.deepEqual(reads, [
    ["/api/us-quote-delayed", "no-store"],
    ["/api/real-time/APP.US", "no-store"],
  ]);
  assert.deepEqual(
    costs.sort((a, b) => a - b),
    [1, 1, 10],
  );
  budget = false;
  const denied = await (await get("symbols=IREN&sessions=1")).json();
  assert.match(denied.IREN.error, /limit/);
  assert.equal(reads.length, 2);
});
