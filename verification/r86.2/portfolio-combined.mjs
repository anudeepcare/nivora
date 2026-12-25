// Run from the AURYN web root using Node 24. Inputs stay local.
// node --experimental-transform-types verification/r86.2/portfolio-combined.mjs <holdings.json> <EODHD directory> <day> <path-to-Auryn/Calculations.js> <research-shard.json> ...
// $1 is a JSON object containing only the equity, etf and cryptocurrency symbol arrays.
// All lot quantities and acquisition costs below are test inputs. Never read account balances.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const [manifest, eod, day, nativePath, ...shards] = process.argv.slice(2);
if (
  !manifest ||
  !eod ||
  !nativePath ||
  !shards.length ||
  !/^\d{4}-\d{2}-\d{2}$/.test(day)
)
  throw Error("Missing local audit inputs");
const fromRoot = createRequire(path.resolve("package.json"));
const load = (name) =>
  import(pathToFileURL(path.resolve("lib", name + ".ts")).href);
const React = fromRoot("react"),
  ts = fromRoot("typescript");
const { renderToStaticMarkup } = fromRoot("react-dom/server");
const { portfolioDay } = await load("portfolio-day");
const { portfolioChartData, groupedLedgerRows, ledgerRows } =
  await load("portfolio-ledger");
const { workspaceOverview, researchLink, portfolioHistory } =
  await load("approved-workspace");
const { quoteCoverage } = await load("portfolio-quotes");
const { normalizeEodBars } = await load("eodhd-normalize");
const { amount, percent, quoteTime, quoteLabel } = await load("format");
const { providerSymbol } = await load("provider-symbol");
const { accountHistoryWindow } = await load("account-history-window");
const now = Date.parse(day + "T00:00:00Z") + 86400000 + 60000;
const holdings = JSON.parse(fs.readFileSync(manifest, "utf8"));
const selected = new Set(holdings.equity);
const n =
  holdings.equity.length + holdings.etf.length + holdings.cryptocurrency.length;
const records = new Map();
for (const file of shards) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const symbol of selected) {
    if (!Object.hasOwn(data, symbol)) continue;
    assert.ok(!records.has(symbol), "Repeated instrument in company input");
    const { quote, company, history } = data[symbol];
    assert.equal(company.symbol, symbol);
    assert.equal(company.assetType, "stock");
    assert.equal(company.currency, "USD");
    assert.ok(company.name);
    records.set(symbol, { quote, company, history });
  }
}
assert.equal(records.size, holdings.equity.length);
for (const kind of ["etf", "cryptocurrency"])
  for (const raw of holdings[kind]) {
    assert.match(raw, /^[A-Z0-9.-]{1,14}$/);
    const isCoin = kind === "cryptocurrency";
    const symbol = isCoin ? raw + "/USD" : raw;
    const splits = JSON.parse(
      fs.readFileSync(path.join(eod, raw + ".other.json")),
    );
    const bars = fs
      .readFileSync(path.join(eod, raw + ".other.csv"), "utf8")
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((row) => {
        const [date, open, high, low, close, adj, vol] = row.split(",");
        return {
          date,
          open: +open,
          high: +high,
          low: +low,
          close: +close,
          adjusted_close: +adj,
          volume: +vol,
        };
      });
    const history = normalizeEodBars(
      bars,
      false,
      splits,
      new Date(now).toISOString(),
    ).filter((b) => b.time <= day);
    const price = history.at(-1).close,
      previousClose = history.at(-2).close;
    const company = {
      symbol,
      name: raw,
      exchange: isCoin ? "Crypto" : "US",
      currency: "USD",
      assetType: isCoin ? "crypto" : "stock",
    };
    const quote = {
      price,
      previousClose,
      changePct: 100 * (price / previousClose - 1),
      currency: "USD",
      stale: false,
      session: isCoin
        ? "Continuous market · historical daily close"
        : "Regular close",
      source: "EODHD · daily historical close",
      asOf: day + (isCoin ? "T23:59:59.000Z" : "T18:00:00.000Z"),
    };
    records.set(symbol, { quote, company, history });
  }
assert.equal(records.size, n);
function near(x, y, name) {
  assert.ok(
    Number.isFinite(x) &&
      Number.isFinite(y) &&
      Math.abs(x - y) <= 1e-8 * Math.max(1, Math.abs(y)),
    name,
  );
}
const positions = [],
  quotes = {},
  rows = {},
  history = {},
  expected = {};
for (const [index, [symbol, { company, quote, history: bars }]] of Array.from(
  records,
).entries()) {
  assert.equal(bars.at(-1).time, day);
  assert.equal(quote.asOf.slice(0, 10), day);
  assert.equal(quote.currency, "USD");
  const close = bars.at(-1).close,
    prior = bars.at(-2).close;
  near(quote.price, close, "Quote against archived close");
  near(quote.previousClose, prior, "Previous session price");
  near(quote.changePct, 100 * (close / prior - 1), "Daily return vs bars");
  const link = researchLink(symbol);
  assert.equal(
    providerSymbol(decodeURIComponent(link.split("/").at(-1))),
    symbol,
  );
  // Two distinct lots each, including both fractional units and profitable/loss-making positions.
  const quantity =
    (index + 5) * (company.assetType === "crypto" ? 0.000625 : 0.1875);
  const cost1 = prior * (index % 2 ? 1.08 : 0.915),
    cost2 = prior * (index % 2 ? 1.04 : 0.95);
  const basis = (quantity * (cost1 + 3 * cost2)) / 4;
  positions.push(
    ...[cost1, cost2].map((cost, k) => ({
      id: "fixture-" + index + "-" + k,
      assetType: company.assetType,
      symbol,
      currency: "USD",
      quantity: quantity * (k ? 0.75 : 0.25),
      cost,
    })),
  );
  rows[symbol] = { company, quote };
  quotes[symbol] = quote;
  history[symbol] = { candles: bars, source: "EODHD" };
  expected[symbol] = {
    quantity,
    basis,
    value: quantity * close,
    move: quantity * (close - prior),
    byDay: new Map(
      bars.filter((b) => b.time <= day).map((b) => [b.time, b.close]),
    ),
  };
}
const symbols = Object.keys(rows),
  sum = (k) => Object.values(expected).reduce((s, x) => s + x[k], 0);
const total = sum("value"),
  cost = sum("basis"),
  move = sum("move");
const book = workspaceOverview(positions, rows),
  daily = portfolioDay(positions, rows, now, n);
assert.equal(quoteCoverage(symbols, rows).unpriced, 0);
assert.equal(book.investmentCount, 2 * n);
assert.equal(book.returnCovered, 2 * n);
assert.equal(book.allocations.length, n);
assert.equal(book.unpriced.length, 0);
near(book.invested, total, "Combined market value");
near(book.pnl, total - cost, "Combined unrealized P/L");
near(book.returnPct, 100 * (total / cost - 1), "Combined return");
near(
  book.allocations.reduce((s, r) => s + r.weight, 0),
  100,
  "Weight sum",
);
assert.equal(daily.holdings, n);
assert.equal(daily.priced, n);
assert.equal(daily.covered, n);
near(daily.value, total, "Daily totals vs overview");
near(daily.move, move, "Daily change");
near(daily.movePct, (100 * move) / (total - move), "Daily percentage");
for (const contributor of [...daily.gainers, ...daily.decliners]) {
  near(
    contributor.move,
    expected[contributor.symbol].move,
    "Daily contribution by instrument",
  );
}
const grouped = groupedLedgerRows(positions, quotes, total);
assert.equal(grouped.length, n);
for (const g of grouped) {
  const t = expected[g.position.symbol];
  assert.equal(g.lots.length, 2);
  near(g.quantity, t.quantity, "Fractional quantity");
  near(g.avgCost, t.basis / t.quantity, "Weighted cost basis");
  near(g.value, t.value, "Position value");
  near(g.pnl, t.value - t.basis, "Position profit");
  near(g.weight, (t.value * 100) / total, "Position weight");
  near(g.returnPct, 100 * (t.value / t.basis - 1), "Position return");
}
const lots = ledgerRows(positions, quotes, total);
assert.equal(lots.length, 2 * n);
for (const lot of lots) {
  const p = lot.position;
  near(
    lot.pnl,
    (quotes[p.symbol].price - p.cost) * p.quantity,
    "Individual purchase P/L",
  );
  near(
    lot.weight,
    (100 * expected[p.symbol].value) / total,
    "Lot inherits ticker weight",
  );
}
const graph = portfolioChartData(positions, quotes);
near(graph.total, total, "Portfolio chart total");
assert.equal(graph.returns.length, n);
assert.equal(graph.allocations.length, n);
assert.equal(graph.excluded.length, 0);
const series = portfolioHistory(positions, rows, history, day, 760);
assert.equal(series.complete, true);
assert.equal(series.included.length, n);
const expectedDates = [...expected[symbols[0]].byDay.keys()]
  .filter((d) => symbols.every((t) => expected[t].byDay.has(d)))
  .sort()
  .slice(-760);
assert.deepEqual(
  series.points.map((p) => p.time),
  expectedDates,
);
assert.ok(series.points.length >= 60);
for (const p of series.points) {
  near(
    p.value,
    symbols.reduce(
      (s, sym) => s + expected[sym].byDay.get(p.time) * expected[sym].quantity,
      0,
    ),
    "Common-day aggregate repricing",
  );
}
near(series.points.at(-1).value, total, "Latest portfolio point");
const native = vm.createContext({});
vm.runInContext(fs.readFileSync(nativePath, "utf8"), native);
const period = "6M";
const payload = {
  mode: "basket",
  input: { positions, quotes: rows, history, asOf: day, period },
};
const ios = JSON.parse(native.calculateAuryn(JSON.stringify(payload)));
assert.equal(ios.complete, true);
const span = accountHistoryWindow(expectedDates, period);
const points = series.points.filter((p) => Date.parse(p.time) >= span.cutoff);
assert.deepEqual(
  ios.points,
  points,
  "Native bundle and web series must agree for the six-month window",
);
assert.deepEqual(
  ios.drivers,
  series.drivers(points[0].time, day),
  "Native bundle and web holding contributions",
);
assert.equal(ios.drivers.length, n);
// Exercise the actual grouped holdings table and the phone layout with server-rendered markup.
const source = fs.readFileSync("components/PortfolioPage.tsx", "utf8");
assert.ok(source.includes("function HoldingsTable("));
const js = ts.transpileModule(
  source.slice(source.indexOf("function HoldingsTable(")),
  {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
const empty = () => null;
const deps = {
  exports: {},
  require(id) {
    assert.equal(id, "react/jsx-runtime");
    return fromRoot(id);
  },
  groupedLedgerRows,
  amount,
  percent,
  quoteTime,
  quoteLabel,
  researchLink,
  useRef: React.useRef,
  useState: React.useState,
  Link: ({ children, ...p }) => React.createElement("a", p, children),
  Wallet: empty,
  SecurityLogo: empty,
  PaceBadge: empty,
  MoreHorizontal: empty,
  X: empty,
  Plus: empty,
  portfolioStyles: { ledger: "ledger" },
  composition: {
    desktopHoldings: "desktopHoldings",
    phoneHoldings: "phoneHoldings",
    phoneLead: "phoneLead",
  },
  reference: { holdingsScroll: "scroll", purchaseLots: "purchaseLots" },
};
const Holdings = new Function(
  ...Object.keys(deps),
  js + "\nreturn HoldingsTable;",
)(...Object.values(deps));
const render = (selection) =>
  renderToStaticMarkup(
    React.createElement(Holdings, {
      positions: selection,
      allPositions: positions,
      state: {
        model: book,
        q: quotes,
        quotes: { data: rows },
        prefix: "",
        pace: () => null,
        paceScan: { loading: false },
      },
      earnings: new Set(),
      onEdit: () => {},
      onAddPurchase: () => {},
    }),
  );
const html = render(positions);
assert.doesNotMatch(html, /NaN|[+-]?Infinity|undefined|Invalid Date/);
const desktop = html.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
const phone = html.slice(html.indexOf("</table>"));
for (const area of [desktop, phone]) {
  for (const s of symbols) {
    const link = 'href="' + researchLink(s) + '"';
    assert.equal(
      area.split(link).length,
      2,
      "Exactly one grouped research link",
    );
    assert.ok(
      area.includes(amount(expected[s].value)),
      "Position market value rendered",
    );
    assert.ok(
      area.includes(amount(quotes[s].price, "USD")),
      "Position price rendered",
    );
  }
}
// Selecting just one lot in every group must still show total position value and cost.
assert.equal(
  render(positions.filter((_, i) => i % 2 === 0)),
  html,
  "Lot filter must retain group totals",
);
// Remove one quote of each kind. Remaining holdings still contribute at the right weights.
const missing = [
  ...["equity", "etf", "cryptocurrency"].map(
    (kind) => holdings[kind][0] + (kind === "cryptocurrency" ? "/USD" : ""),
  ),
];
const partialRows = { ...rows };
for (const key of missing) delete partialRows[key];
const partial = workspaceOverview(positions, partialRows);
assert.deepEqual([...partial.unpriced].sort(), [...missing].sort());
near(
  partial.invested,
  total - missing.reduce((s, k) => s + expected[k].value, 0),
  "Missing quote handling",
);
assert.equal(
  portfolioDay(positions, partialRows, now).covered,
  n - missing.length,
);
console.log(
  JSON.stringify(
    {
      day,
      passed: true,
      companies: selected.size,
      etfs: holdings.etf.length,
      cryptoPairs: holdings.cryptocurrency.length,
      distinctInstruments: n,
      simulatedLots: positions.length,
      pricedHoldings: daily.priced,
      dailyChangesChecked: daily.covered,
      groupedHoldings: grouped.length,
      desktopResearchLinks: n,
      phoneResearchLinks: n,
      missingQuoteCases: missing.length,
      repricedCommonDates: series.points.length,
      iosAndWebMatchedDates: points.length,
      iosAndWebMatchedContributions: ios.drivers.length,
      scope:
        "All portfolio instruments in one mixed-asset basket. Market value, daily move, allocation weights, combined and individual P/L, grouped weighted costs, date alignment, missing-quote handling, rendered desktop and phone holdings markup, six-month charts and holding contributions.",
      limits:
        "Archived EODHD prices and company metadata. Simulated lot quantities and costs, ETF and crypto labels and quote clocks. The iOS calculation bundle ran under Node. No live account balances or device interaction.",
    },
    null,
    2,
  ),
);
