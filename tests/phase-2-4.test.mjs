import test from "node:test";
import assert from "node:assert/strict";
import { loadHomeFeed } from "../lib/home-feed.ts";
import { quickSearch } from "../lib/quick-search.ts";
import { settledPriceBars } from "../lib/price-reference.ts";
import {
  alertDestination,
  researchInbox,
  rankedInbox,
  homeHighlights,
  holdingImpact,
} from "../lib/research-inbox.ts";
import { portfolioHistory } from "../lib/approved-workspace.ts";
import { accountWindowChange } from "../lib/account-history-window.ts";
import {
  holdingsBenchmarkOverlay,
  priceChangeGap,
} from "../lib/holdings-benchmark-overlay.ts";

const time = Date.parse("2026-12-11T21:00:10Z");
const app = { symbol: "APP", exchange: "NASDAQ", name: "AppLovin" };
const apple = { symbol: "AAPL", exchange: "NASDAQ", name: "Apple" };
const eth = { symbol: "ETH/USD", exchange: "Crypto", name: "Ethereum" };
function cache() {
  return new Map([
    [
      "search?q=APP",
      {
        at: time - 500,
        value: { results: [apple, app, { ...app, exchange: "LSE" }] },
      },
    ],
    [
      "research/APP",
      { at: time - 10, value: { company: { ...app, name: "AppLovin Corp" } } },
    ],
    ["quote:ETH/USD", { at: time, value: { company: eth } }],
  ]);
}
test("local search ranks exact tickers first and keeps separate venues, using newest labels", () => {
  const rows = quickSearch("  $app  ", cache(), time);
  assert.deepEqual(
    rows.map((x) => x.symbol),
    ["APP", "APP", "AAPL"],
  );
  assert.equal(rows.find((r) => r.exchange === "NASDAQ").name, "AppLovin Corp");
  assert.deepEqual(quickSearch("Apple", cache(), time), [apple]);
});
test("local search honors crypto aliases, active session, empty queries and five-minute expiry", () => {
  const rows = cache();
  for (const q of ["ETH", "ethereum", "ETH-USD"])
    assert.deepEqual(quickSearch(q, rows, time), [eth]);
  assert.deepEqual(quickSearch("eth", new Map(), time), []);
  assert.deepEqual(quickSearch("$", rows, time), []);
  assert.deepEqual(quickSearch("app", rows, time + 300000), []);
  assert.deepEqual(quickSearch("app", rows, time - 501), []);
});
const candle = (time, close = 100) => ({
  time,
  open: 100,
  high: 120,
  low: 80,
  close,
});
const stock = () => ({
  company: { currency: "USD", assetType: "stock", exchange: "NASDAQ" },
  quote: { currency: "USD" },
  history: [candle("2026-12-10"), candle("2026-12-11")],
});
test("reused history respects the New York settlement hour and UTC crypto rollover", () => {
  const r = stock();
  const read = (iso) => settledPriceBars(r, Date.parse(iso)).length;
  assert.equal(read("2026-12-11T21:59:59Z"), 1);
  assert.equal(read("2026-12-11T22:00:00Z"), 2);
  r.company.assetType = "crypto";
  assert.equal(read("2026-12-11T23:59:59Z"), 1);
  assert.equal(read("2026-12-12T00:00:00Z"), 2);
});
test("cached settlement rejects in-place corrections that invalidate older OHLC or introduce conflicting dates", () => {
  const r = stock(),
    read = () => settledPriceBars(r, time + 3600000);
  read().pop();
  assert.equal(read().length, 2);
  r.history[0].high = 85;
  assert.equal(read().length, 1);
  r.history[0] = candle("2026-12-11", 90);
  assert.deepEqual(read(), []);
});
const position = (symbol, quantity = 1) => ({
  assetType: "stock",
  symbol,
  quantity,
  cost: 120,
});
const quote = (extras = {}) => ({
  quote: {
    currency: "USD",
    price: 110,
    changePct: 10,
    stale: false,
    asOf: "2026-12-11T21:00:00Z",
    session: "Close",
    source: "Fixture",
    ...extras,
  },
});
const today = "2026-12-11";
const event = {
  symbol: "APP",
  id: "1",
  event_key: "monthly:zone",
  title: "Monthly zone changed",
  detail: "Inspect the change",
  created_at: "2026-12-12T00:10:00Z",
};
const inbox = (alerts, events = []) =>
  researchInbox({
    today,
    alerts,
    events,
    positions: [position("APP")],
    followed: ["APP", "Q", "A", "B"],
  });
test("Today shows dated alert content for the exchange day and filters read, expired and unrelated events", () => {
  const rows = inbox([
    event,
    { ...event, id: "2", read_at: today },
    { ...event, id: "3", created_at: "2026-11-29" },
    { ...event, id: "4", symbol: "ABC" },
    { ...event, id: "5", created_at: "2026-12-15" },
    { ...event, id: "6", created_at: "" },
  ]);
  assert.deepEqual(rows, [
    {
      id: "alert:1",
      date: today,
      title: event.title,
      detail: event.detail,
      symbol: "APP",
      href: "/research/APP?tab=Pace",
    },
  ]);
});
test("alert destinations include filing, options, and safe defaults for missing event keys", () => {
  for (const [key, tab] of [
    ["filing:10Q", "News"],
    ["earnings:due", "News"],
    ["financial:rev", "Financials"],
    ["exposure:a", "Options"],
    [null, "Snapshot"],
    ["price:down", "Snapshot"],
  ])
    assert.equal(
      alertDestination("ETH/USD", key),
      "/research/ETH-USD?tab=" + tab,
    );
});
test("the shortlist puts today's earnings first and keeps all duplicate-symbol alerts accessible in the full list", () => {
  const rows = inbox(
    ["A", "APP", "APP", "B"].map((symbol, i) => ({
      ...event,
      symbol,
      id: String(i),
    })),
    [
      { date: today, symbol: "Q", detail: "Earnings", kind: "earnings" },
      { date: today, symbol: "REMOVED", detail: "Earnings", kind: "earnings" },
    ],
  );
  const held = new Set(["APP"]);
  assert.deepEqual(
    homeHighlights(rows, today, held).map((x) => x.symbol),
    ["Q", "APP", "A"],
  );
  assert.equal(rankedInbox(rows, today, held).length, 5);
});
test("dollar impact combines lots and compares losses by magnitude with gains", () => {
  const p = [
    position("A", 3),
    position("A", 2),
    position("B", 2),
    position("C"),
    { ...position("D"), assetType: "cash" },
  ];
  const out = holdingImpact(
    p,
    {
      A: quote(),
      B: quote({ price: 70, changePct: -30 }),
      C: quote({ currency: "EUR" }),
    },
    time,
  );
  assert.equal(out.leader.symbol, "B");
  assert.equal(out.leader.move, -60);
  assert.equal(out.covered, 2);
  assert.equal(out.total, 3);
  assert.ok(
    Math.abs(holdingImpact(p, { A: quote() }, time).leader.move - 50) < 1e-8,
  );
});
test("impact omits stale, future, missing and unusable changes, including prior-session leaders", () => {
  for (const o of [
    { stale: true },
    { asOf: "2026-12-11T21:00:11Z" },
    { price: null },
    { changePct: null },
    { changePct: -100 },
    { currency: "CAD" },
  ])
    assert.equal(holdingImpact([position("A")], { A: quote(o) }, time), null);
  const move = holdingImpact(
    [position("A", 1), position("B", 1000)],
    { A: quote(), B: quote({ asOf: "2026-12-10T21:00:00Z" }) },
    Date.parse("2026-12-12T17:00:00Z"),
  );
  assert.equal(move.leader.symbol, "A");
  assert.equal(move.covered, 1);
});
const start = "2026-12-09",
  mid = "2026-12-10",
  end = today;
const history = (a, b, c) => ({
  source: "Fixture",
  candles: [candle(start, a), candle(mid, b), candle(end, c)],
});
test("dollar drivers reconcile to the displayed holdings change with partial coverage and multiple lots", () => {
  const basket = portfolioHistory(
    [
      position("A", 2),
      position("A"),
      position("B"),
      position("C"),
      position("D"),
    ],
    { A: quote(), B: quote(), C: quote({ currency: "GBP" }), D: quote() },
    {
      A: history(100, 101, 95),
      B: history(90, 109, 100),
      C: history(90, 95, 110),
    },
    today,
  );
  assert.deepEqual(basket.drivers(start, end), [
    { symbol: "A", change: -15 },
    { symbol: "B", change: 10 },
  ]);
  assert.deepEqual(basket.excluded, ["C", "D"]);
  assert.equal(basket.complete, false);
  assert.equal(
    basket.drivers(start, end).reduce((v, d) => v + d.change, 0),
    basket.points.at(-1).value - basket.points[0].value,
  );
  assert.deepEqual(basket.drivers(start, mid)[0], { symbol: "B", change: 19 });
});
test("bad or conflicting closes cannot become comparison endpoints", () => {
  const h = history(100, 102, 103);
  h.candles.push(
    candle(mid, 105),
    candle(mid, 102),
    candle("2026-02-30"),
    candle("2026-12-12"),
  );
  const basket = portfolioHistory(
    [position("A")],
    { A: quote() },
    { A: h },
    today,
  );
  assert.deepEqual(
    basket.points.map((p) => p.time),
    [start, end],
  );
  for (const pair of [
    [start, mid],
    [start, start],
    [end, start],
  ])
    assert.deepEqual(basket.drivers(...pair), []);
});
test("SPY and QQQ use the inspected end date with gaps in points and no interpolation", () => {
  const pts = [
    { time: start, value: 100 },
    { time: mid, value: 105 },
    { time: end, value: 101 },
  ];
  const one = holdingsBenchmarkOverlay(pts, history(100, 101, 109).candles);
  const two = holdingsBenchmarkOverlay(pts, history(100, 107, 102).candles);
  for (const [line, diff] of [
    [one, 4],
    [two, -2],
  ])
    assert.ok(
      Math.abs(priceChangeGap(pts.slice(0, 2), line.slice(0, 2)) - diff) < 1e-8,
    );
  assert.equal(priceChangeGap(pts, one.slice(0, 2)), null);
  assert.deepEqual(
    holdingsBenchmarkOverlay(pts, [candle(start), candle(end)]),
    [],
  );
});
const account = [
  { date: start, equity: 1000, netContributions: 900 },
  { date: mid, equity: 1050, netContributions: 900 },
  { date: end, equity: 1700, netContributions: 1400 },
];
const bench = (symbol, values) => ({
  symbol,
  points: values.map((value, i) => ({ date: account[i].date, value })),
});
test("cash flows are removed from balance changes; comparisons use each benchmark's own opening balance", () => {
  assert.deepEqual(
    accountWindowChange(account, [
      bench("SPY", [900, 920, 1500]),
      bench("QQQ", [950, 1030, 1700]),
    ]),
    {
      change: 700,
      flows: 500,
      gain: 200,
      differences: [
        { symbol: "SPY", difference: 100 },
        { symbol: "QQQ", difference: -50 },
      ],
    },
  );
});
test("withdrawal is not a loss and subperiods exclude deposits through the first date", () => {
  const rows = [account[1], { date: end, equity: 600, netContributions: 400 }];
  assert.deepEqual(accountWindowChange(rows, []), {
    change: -450,
    flows: -500,
    gain: 50,
    differences: [],
  });
});
test("incomplete, invalid or nonchronological balances and mismatched benchmarks cannot produce a comparison", () => {
  for (const rows of [
    account.slice(0, 1),
    account.toReversed(),
    [account[0], account[0]],
    [account[0], { ...account[2], netContributions: NaN }],
    [{ ...account[0], date: "2026-02-31" }, account[2]],
  ])
    assert.equal(accountWindowChange(rows, []), null);
  const other = bench("QQQ", [200, 210, 205]);
  other.points[1].date = "2026-12-07";
  assert.deepEqual(
    accountWindowChange(account, [other, bench("SPY", [200, 201])]).differences,
    [],
  );
});

test("monitor events identify a saved thesis by its rule key, independently of its hashed event key", () => {
  assert.equal(
    inbox([
      { ...event, event_key: "3e857f:2026Q3:4", rule_key: "thesis:APP" },
    ])[0].href,
    "/research/APP?tab=Thesis&view=notes",
  );
});

test("an incomplete news batch cannot replace a valid coverage count with NaN", async () => {
  const list = Array.from({ length: 31 }, (_, i) => "X" + i);
  const feed = await loadHomeFeed(list, async (batch) => ({
    issues: [],
    events: [],
    news: [],
    followed: batch.length,
    newsFollowed: batch.length === 30 ? 30 : undefined,
  }));
  assert.equal(feed.newsFollowed, 30);
  assert.equal(feed.followed, 31);
  assert.equal(feed.newsReady, false);
  assert.equal(feed.eventsReady, true);
});
