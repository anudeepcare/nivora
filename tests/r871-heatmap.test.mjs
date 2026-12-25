import test from "node:test";
import assert from "node:assert/strict";
import {
  heatmapPrice,
  heatmapDate,
  cachedHeatmapHistory,
  heatmapChartKey,
  recoverHeatmapCloses,
  alignHeatmapObservations,
  heatmapBreadth,
} from "../lib/heatmap-observations.ts";
import { navigateSelection } from "../lib/selection-navigation.ts";

const holiday = Date.parse("2026-12-25T14:30:00Z");
const close = {
  price: 105,
  previousClose: 100,
  changePct: 7,
  currency: "USD",
  asOf: "2026-12-24T18:00:00Z",
  session: "Regular close",
  source: "EODHD · daily close",
  stale: true,
};
const after = {
  ...close,
  price: 106,
  previousClose: null,
  changePct: null,
  session: "After-hours",
  asOf: "2026-12-24T19:30:00Z",
};
const bar = (time, price) => ({
  time,
  open: price,
  high: price,
  low: price,
  close: price,
  volume: 1000,
});
const bars = [bar("2026-12-23", 100), bar("2026-12-24", 105)];
const history = { candles: bars, capturedAt: holiday - 1 };
const price = (quote, histories = [], now = holiday) =>
  heatmapPrice("TEST", { quote }, now, histories);

test("Calendar midnight labels align with actual early closes, while midnight after-hours trades keep the exchange day", () => {
  assert.equal(heatmapDate("TEST", "2026-12-24T00:00:00Z"), "2026-12-24");
  assert.equal(heatmapDate("TEST", "2026-02-30T14:00:00Z"), null);
  const q = {
    ...close,
    asOf: "2026-12-24T00:00:00Z",
    session: "Last available quote",
  };
  assert.equal(price(q).move, 5);
  assert.equal(
    price({ ...after, asOf: "2026-12-25T00:00:00Z" }).date,
    "2026-12-24",
  );
  assert.equal(
    price({ ...q, asOf: "2026-12-24" }, [], Date.parse("2026-12-24T16:00:00Z"))
      .move,
    null,
  );
});
test("Closes are paired by exact trading day. Older and expired extended trades never become current moves", () => {
  assert.equal(price(after).move, null);
  assert.deepEqual(price(after, [history]), {
    price: 105,
    move: 5,
    date: "2026-12-24",
    basis: "Daily closes",
  });
  assert.equal(
    price({ ...after, sessionClose: 105, previousClose: 100 }).move,
    5,
  );
  assert.equal(price({ ...close, asOf: "2026-12-23T21:00:00Z" }).move, null);
  assert.equal(price({ ...close, asOf: "2026-12-28T21:00:00Z" }).move, null);
  assert.equal(price({ ...close, currency: "EUR" }, [history]).move, null);
  assert.equal(price({ ...close, price: 100 }).move, 0);
  const aligned = alignHeatmapObservations([
    { symbol: "A", ...price(close) },
    { symbol: "B", ...price({ ...close, asOf: "2026-12-25" }) },
  ]);
  assert.deepEqual(
    aligned.map((row) => row.move),
    [5, null],
  );
  for (const source of [
    { ...history, capturedAt: holiday + 1 },
    { ...history, capturedAt: Date.parse("2026-12-24T17:59:00Z") },
    { ...history, candles: bars.slice(1) },
    { ...history, candles: [bars[1], bar("2026-12-22", 100)] },
    { ...history, candles: [...bars, bar("2026-12-24", 120)] },
    { ...history, candles: [bars[0], { ...bars[1], high: 90 }] },
    { ...history, candles: [bars[0], bar("2026-12-24", 205)] },
  ])
    assert.equal(price(after, [source]).move, null);
});
test("A mixed six-row watchlist recovers only demonstrable comparisons, retaining unavailable rows", () => {
  const quotes = [close, close, close, after, after, after];
  const changes = quotes.map((quote, i) => ({
    symbol: "T" + i,
    ...price(quote, i === 3 || i === 4 ? [history] : []),
  }));
  const result = alignHeatmapObservations(changes);
  assert.deepEqual(
    result.map((r) => r.move),
    [5, 5, 5, 5, 5, null],
  );
  assert.deepEqual(heatmapBreadth(result), [
    {
      kind: "Equities",
      date: "2026-12-24",
      advancing: 5,
      declining: 0,
      unchanged: 0,
    },
  ]);
  assert.equal(result.at(-1).basis, "Close needed");
  const crypto = heatmapPrice(
    "TEST/USD",
    {
      quote: {
        ...close,
        stale: false,
        session: "Continuous",
        asOf: new Date(holiday - 50000).toISOString(),
      },
    },
    holiday,
    [history],
  );
  assert.equal(crypto.move, 7);
  assert.equal(crypto.date, "2026-12-25");
  assert.equal(
    heatmapPrice("TEST/USD", { quote: after }, holiday, [history]).move,
    null,
  );
});
test("Only matching cached research and same-basis daily charts can repair a quote", () => {
  const cache = new Map(),
    symbol = "TEST";
  const research = {
    company: { symbol, currency: "USD", assetType: "stock" },
    quote: close,
    retrievedAt: new Date(holiday - 1000).toISOString(),
    history: bars,
  };
  const read = () => price(after, cachedHeatmapHistory(symbol, cache)).move;
  cache.set("research/TEST", {
    value: {
      ...research,
      company: { ...research.company, symbol: "DIFFERENT" },
    },
  });
  assert.equal(read(), null);
  cache.set("research/TEST", { value: research });
  assert.equal(read(), 5);
  cache.clear();
  const chart = { range: "1M", source: "EODHD", candles: bars };
  for (const patch of [
    { range: "1D" },
    { source: "EODHD · cached observations" },
    { source: "unknown" },
  ]) {
    cache.set(heatmapChartKey(symbol), {
      at: holiday - 2000,
      value: { ...chart, ...patch },
    });
    assert.equal(read(), null);
  }
  cache.set(heatmapChartKey(symbol), { at: holiday - 2000, value: chart });
  assert.equal(read(), 5);
});
test("Close recovery is capped, reuses account cache and stops on failures or unmount", async () => {
  const cache = new Map(),
    seen = [];
  const list = ["BAD/XYZ", "AA", "AA", "BB", "CC", "DD", "EE", "FF", "GG"];
  const load = (active = () => true) =>
    recoverHeatmapCloses(
      list,
      cache,
      async (path) => {
        seen.push(path);
        return {};
      },
      active,
    );
  await load();
  await load();
  assert.deepEqual(
    seen,
    ["AA", "BB", "CC", "DD", "EE", "FF"].map(heatmapChartKey),
  );
  cache.clear();
  await load(() => false);
  assert.equal(seen.length, 6);
  await recoverHeatmapCloses(
    list,
    cache,
    async (path) => {
      seen.push(path);
      throw Error("Offline");
    },
    () => true,
  );
  assert.equal(seen.length, 7);
});
test("Mobile keyboard navigation skips concealed desktop buttons and leaves the native picker alone", () => {
  let hit = -1;
  const buttons = Array.from({ length: 9 }, (_, i) => ({
    getClientRects: () => (i < 3 ? [{}] : []),
    focus: () => {
      hit = i;
    },
  }));
  const dispatch = (target) =>
    navigateSelection({
      target,
      key: "ArrowRight",
      currentTarget: { querySelectorAll: () => buttons },
      preventDefault: () => {},
    });
  dispatch(buttons[2]);
  assert.equal(hit, 0);
  hit = -1;
  dispatch({});
  assert.equal(hit, -1);
});
