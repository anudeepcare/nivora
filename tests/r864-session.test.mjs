import test from "node:test";
import assert from "node:assert/strict";
import { closedSessionDay, dailyCloseQuote } from "../lib/session-close.ts";
import { mergePortfolioQuotes } from "../lib/portfolio-quotes.ts";
import { retainResearchQuote } from "../lib/research-quote.ts";
import {
  fixtureProviders,
  marketResponse,
} from "./helpers/provider-fixture.mjs";
import { quoteLabel } from "../lib/format.ts";
const holiday = Date.parse("2026-12-25T05:12:00Z");
const rows = [
  { time: "2026-12-23", close: 100 },
  { time: "2026-12-24", close: 103 },
];
test("US stock fallback respects shortened trading, closed days, premarket and summer time", () => {
  for (const t of [
    "2026-12-24T17:00:00Z",
    "2026-12-24T21:59:59Z",
    "2026-12-28T09:00:00Z",
    "2026-12-28T20:00:00Z",
  ])
    assert.equal(closedSessionDay(Date.parse(t)), null);
  for (const t of [
    "2026-12-24T22:00:00Z",
    "2026-12-25T05:12:00Z",
    "2026-12-28T08:59:59Z",
  ]) {
    const now = Date.parse(t);
    const q = dailyCloseQuote(rows, now);
    assert.equal(q.asOf, "2026-12-24T18:00:00.000Z");
    assert.equal(q.changePct, 3);
    assert.match(
      quoteLabel("TEST", q, new Date(now)),
      /At close · Dec 24, 2026/,
    );
  }
  assert.equal(
    dailyCloseQuote(
      [{ time: "2026-08-04", close: 1 }],
      Date.parse("2026-08-05T01:00:00Z"),
    ).asOf,
    "2026-08-04T20:00:00.000Z",
  );
  assert.equal(closedSessionDay(NaN), null);
});
test("never bridge missing or conflicting sessions to make a daily change", () => {
  assert.equal(dailyCloseQuote(rows.slice(1), holiday).changePct, null);
  assert.equal(dailyCloseQuote(rows.slice(0, 1), holiday), null);
  assert.equal(
    dailyCloseQuote([...rows, { ...rows[1], close: 101 }], holiday),
    null,
  );
  assert.equal(
    dailyCloseQuote([...rows, { ...rows[0], close: 101 }], holiday).changePct,
    null,
  );
});
test("confirmed close beats expired late trade in both arrival orders, then yields to a new trading window", (t) => {
  let now = holiday;
  t.mock.method(Date, "now", () => now);
  const q = dailyCloseQuote(rows, now),
    late = {
      ...q,
      source: "EODHD · stream",
      price: 104,
      session: "After-hours",
      asOf: "2026-12-24T20:12:00Z",
    };
  for (const [a, b] of [
    [q, late],
    [late, q],
  ]) {
    assert.equal(retainResearchQuote(a, b), q);
    assert.equal(
      mergePortfolioQuotes({ T: { quote: a } }, { T: { quote: b } }, ["T"]).T
        .quote,
      q,
    );
  }
  now = Date.parse("2026-12-28T13:00:00Z");
  const fresh = {
    ...late,
    session: "Premarket",
    asOf: new Date(now).toISOString(),
  };
  assert.equal(retainResearchQuote(q, fresh), fresh);
});
test("only workspace quotes request consecutive split-adjusted daily closes while the market is closed", async (t) => {
  t.mock.method(Date, "now", () => holiday);
  const p = fixtureProviders(
    (url) => {
      if (url.pathname === "/api/eod/XYZ.US") {
        assert.equal(url.searchParams.get("from"), "2026-12-23");
        assert.equal(url.searchParams.get("to"), "2026-12-24");
        return Response.json(
          rows.map(({ time, close }, i) => {
            const c = close * (i ? 1 : 2);
            return {
              date: time,
              open: c,
              high: c,
              low: c,
              close: c,
              volume: 1000,
            };
          }),
        );
      }
      if (url.pathname === "/api/splits/XYZ.US")
        return Response.json([{ date: "2026-12-24", split: "2/1" }]);
      return marketResponse(url);
    },
    { twelve: false },
  );
  const { quote } = await p.quote("XYZ", { sessions: true });
  assert.equal(quote.price, 103);
  assert.equal(quote.previousClose, 100);
  assert.equal(quote.changePct, 3);
  assert.equal((await p.quote("XYZ")).quote.price, 102);
  await p.quote("BTC/USD", { sessions: true });
  assert.equal(p.calls.filter((u) => u.pathname.includes("/eod/")).length, 1);
});
test("market and device dates turn over independently on the same timer", async () => {
  const { watchMarketDay } = await import("../lib/today-market-clock.ts");
  const tz = process.env.TZ;
  try {
    process.env.TZ = "America/Chicago";
    const market = [],
      local = [];
    let tick,
      at = Date.parse("2026-12-25T04:55:00Z");
    const stop = watchMarketDay((day) => market.push(day), {
      onLocalDay: (day) => local.push(day),
      now: () => at,
      resume: new EventTarget(),
      timer: {
        setInterval(fn) {
          tick = fn;
          return 1;
        },
        clearInterval() {},
      },
    });
    at += 15 * 60000;
    tick();
    tick();
    assert.deepEqual(market, ["2026-12-24", "2026-12-25"]);
    assert.deepEqual(local, ["2026-12-24"]);
    at += 3600000;
    tick();
    assert.deepEqual(local, ["2026-12-24", "2026-12-25"]);
    stop();
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});
