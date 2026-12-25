// Run from the AURYN web root using Node 24. No market or network requests.
// node --experimental-transform-types verification/r86.2/portfolio-companions.mjs <holdings.json> <EODHD directory> [day] [path-to-Auryn/Calculations.js]
// The input object has etf and cryptocurrency arrays of unqualified symbols.
// Each symbol requires SYMBOL.other.csv (daily bars) and SYMBOL.other.json (splits).
// Only the aggregate summary is emitted. Keep the input files private.
import fs from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import vm from "node:vm";

const [manifest, dir, day = "2026-12-24", nativePath] = process.argv.slice(2);
if (!manifest || !dir)
  throw Error("Expected a private asset manifest and local EODHD directory");
const now = Date.parse(day + "T00:00:00Z") + 86400000 + 60000;
const retrievedAt = new Date(now).toISOString();
const ctx = vm.createContext({});
if (nativePath) vm.runInContext(fs.readFileSync(nativePath, "utf8"), ctx);
const nativeRun = (input) =>
  JSON.parse(ctx.calculateAuryn(JSON.stringify(input)));
const json = (x) => JSON.parse(JSON.stringify(x));
const fromRoot = (file) => import(pathToFileURL(path.resolve(file)).href);
const load = (file) => fromRoot("lib/" + file + ".ts");
const requireWeb = createRequire(path.resolve("package.json"));
const React = requireWeb("react"),
  ts = requireWeb("typescript");
const { renderToStaticMarkup } = requireWeb("react-dom/server");
const { normalizeEodSearch, normalizeEodQuote, normalizeEodBars, eodTicker } =
  await load("eodhd-normalize");
const { providerSymbol } = await load("provider-symbol");
const { preferredMarketSources } = await load("provider-routing");
const { perspective } = await load("analysis");
const { currentPace } = await load("current-pace");
const { makePacePriceEvaluator } = await load("pace-price-evaluator");
const { reportPaceHistoryInsights } = await load("pace-history-insights");
const { reportTechnicalContext } = await load("technical-context");
const { equityScenarioDisplay } = await load("equity-scenario-display");
const { canonical } = await load("canonical");
const { settledPriceBars, closingWindow } = await load("price-reference");
const { referenceAtlas } = await load("reference-atlas");
const { etfAggregateRequest } = await load("etf-aggregate-evidence");
const { portfolioDay } = await load("portfolio-day");
const { mergePortfolioQuotes, quoteCoverage } = await load("portfolio-quotes");
const { workspaceOverview, researchLink, portfolioHistory } =
  await load("approved-workspace");
const { groupedLedgerRows, portfolioChartData } =
  await load("portfolio-ledger");
const { amount } = await load("format");
const { quoteHealth } = await load("quote-health");

const modules = {
  react: React,
  "react/jsx-runtime": requireWeb("react/jsx-runtime"),
  "lucide-react": requireWeb("lucide-react"),
  "next/link": {
    __esModule: true,
    default: ({ children, ...props }) =>
      React.createElement("a", props, children),
  },
  "./Ui": {
    SecurityLogo: () => null,
    Help: ({ label }) => React.createElement("button", { "aria-label": label }),
  },
  "./Charts": { MiniChart: () => null },
};
for (const file of [
  "reference-atlas",
  "research-accuracy",
  "price-reference",
  "atlas-value-v2",
  "equity-scenario-display",
  "engine",
  "research-depth",
  "pace-presentation",
  "format",
  "price-risk-scenarios",
  "approved-workspace",
  "portfolio-ledger",
  "portfolio-day",
]) {
  modules["@/lib/" + file] = await load(file);
}
function component(name) {
  const file = "components/" + name + ".tsx";
  const output = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const mod = { exports: {} };
  const get = (id) => {
    if (id.endsWith(".module.css"))
      return {
        __esModule: true,
        default: new Proxy({}, { get: (o, key) => String(key) }),
      };
    if (!(id in modules)) throw Error("Unbound dependency " + id);
    return modules[id];
  };
  new Function("require", "module", "exports", output.outputText)(
    get,
    mod,
    mod.exports,
  );
  return mod.exports.default;
}
const Overview = component("CleanResearchOverview");
const Ledger = component("PortfolioLedger");
const DayView = component("PortfolioDay");
function render(View, props) {
  const html = renderToStaticMarkup(React.createElement(View, props));
  assert.doesNotMatch(html, /NaN|[+-]?Infinity|undefined|Invalid Date/);
  return html;
}
function near(actual, expected, check) {
  assert.ok(
    Number.isFinite(actual) &&
      Number.isFinite(expected) &&
      Math.abs(actual - expected) < 1e-8 * Math.max(1, Math.abs(expected)),
    check,
  );
}
function rsi(rows) {
  const deltas = rows.slice(1).map((v, i) => v.close - rows[i].close);
  const average = (sign) => {
    const sides = deltas.map((n) => Math.max(0, n * sign));
    let result = sides.slice(0, 14).reduce((a, b) => a + b) / 14;
    for (const n of sides.slice(14)) result += (n - result) / 14;
    return result;
  };
  const gain = average(1),
    loss = average(-1);
  return gain + loss > 0 ? (100 * gain) / (gain + loss) : 50;
}
function readBars(symbol) {
  const csv = fs
    .readFileSync(path.join(dir, symbol + ".other.csv"), "utf8")
    .trim()
    .split(/\r?\n/);
  assert.equal(csv.shift(), "Date,Open,High,Low,Close,Adjusted_close,Volume");
  const splits = JSON.parse(
    fs.readFileSync(path.join(dir, symbol + ".other.json"), "utf8"),
  );
  const bars = csv
    .map((line) => {
      const [date, open, high, low, close, adjusted_close, volume] =
        line.split(",");
      return {
        date,
        open: +open,
        high: +high,
        low: +low,
        close: +close,
        adjusted_close: +adjusted_close,
        volume: +volume,
      };
    })
    .filter((x) => x.date <= day);
  const adjusted = bars.map((row) => {
    const factor = splits
      .filter((s) => row.date < s.date && s.date <= day)
      .reduce((f, s) => {
        const [newUnits, oldUnits] = s.split.split("/").map(Number);
        return (f * oldUnits) / newUnits;
      }, 1);
    return {
      date: row.date,
      open: row.open * factor,
      high: row.high * factor,
      low: row.low * factor,
      close: row.close * factor,
    };
  });
  const history = normalizeEodBars(bars, false, splits, retrievedAt);
  assert.equal(history.length, adjusted.length, "Missing or duplicate history");
  for (const [i, b] of history.entries()) {
    assert.equal(b.time, adjusted[i].date);
    for (const k of ["open", "high", "low", "close"])
      near(b[k], adjusted[i][k], "OHLC split adjustment");
  }
  assert.equal(history.at(-1).time, day);
  return {
    history,
    adjusted,
    splits: splits.filter((x) => x.date <= day).length,
  };
}
const holdings = JSON.parse(fs.readFileSync(manifest, "utf8"));
const assets = [
  ...holdings.etf.map((raw) => ({ raw, crypto: false })),
  ...holdings.cryptocurrency.map((raw) => ({ raw, crypto: true })),
];
assert.ok(assets.length > 0);
const symbols = [],
  positions = [],
  quotes = {},
  companies = {},
  rows = {},
  histories = {},
  manual = {};
let barsChecked = 0,
  splitEvents = 0,
  paceReadings = 0,
  overviews = 0,
  availableETF = 0,
  availableCrypto = 0;
for (const dataSet of ["quote", "daily"])
  assert.deepEqual(
    preferredMarketSources(dataSet, { eodhd: true, twelve: true }),
    ["eodhd"],
  );
for (const [index, { raw, crypto }] of assets.entries()) {
  assert.match(raw, /^[A-Z0-9.-]{1,14}$/);
  const code = crypto ? raw + "-USD" : raw;
  const symbol = crypto ? raw + "/USD" : raw;
  const providerCode = code + (crypto ? ".CC" : ".US");
  const assetType = crypto ? "crypto" : "stock";
  const route = researchLink(symbol);
  assert.equal(route, "/research/" + code);
  assert.equal(
    providerSymbol(decodeURIComponent(route.split("/").at(-1))),
    symbol,
  );
  assert.equal(eodTicker(symbol), providerCode);
  const [company] = normalizeEodSearch([
    {
      Exchange: crypto ? "CC" : "US",
      Code: code,
      Currency: "USD",
      Name: raw,
      Type: crypto ? "Crypto" : "ETF",
    },
  ]);
  assert.equal(company.symbol, symbol);
  assert.equal(company.assetType, assetType);
  const request = etfAggregateRequest(symbol, "sentiment");
  if (crypto) assert.equal(request, null);
  else assert.equal(request.path, "/" + symbol + "/aggregates/sentiment");
  const { history, adjusted, splits } = readBars(raw);
  barsChecked += history.length;
  splitEvents += splits;
  const price = adjusted.at(-1).close,
    previous = adjusted.at(-2).close;
  // EODHD daily bars have dates only. Apply a synthetic quote clock to test
  // both adapters. The USD close and prior close are actual archived prices.
  const stamp = Date.parse(day + (crypto ? "T23:59:59Z" : "T18:00:00Z"));
  const payload = {
    code: providerCode,
    close: price,
    previousClose: previous,
    timestamp: stamp / 1000,
    currency: "USD",
  };
  const adapter = normalizeEodQuote(symbol, payload, now);
  assert.throws(() =>
    normalizeEodQuote(symbol, { ...payload, code: "MISMATCH.US" }, now),
  );
  assert.throws(() =>
    normalizeEodQuote(symbol, { ...payload, currency: "CAD" }, now),
  );
  assert.equal(adapter.price, price);
  near(
    adapter.changePct,
    100 * (price / previous - 1),
    "Change vs previous close",
  );
  if (crypto) assert.match(adapter.session, /Continuous/);
  assert.ok(quoteHealth(adapter, now + 5 * 86400000).stale);
  const quote = {
    ...adapter,
    source: "EODHD · historical daily bars",
    session: crypto ? "Continuous market · daily close" : "Regular close",
  };
  const r = {
    company,
    quote,
    history,
    retrievedAt,
    facts: [],
    filings: [],
    issues: [],
    historySource: "EODHD",
  };
  const settled = settledPriceBars(r, now);
  assert.equal(settled.at(-1).time, day);
  if (crypto)
    assert.ok(settled.some((b) => new Date(b.time).getUTCDay() === 0));
  else
    assert.ok(
      settled.every((b) => ![0, 6].includes(new Date(b.time).getUTCDay())),
    );
  const closeYear = adjusted.filter(
    (b) => Date.parse(day) - Date.parse(b.date) <= 364 * 86400000,
  );
  assert.equal(closingWindow(settled).length, closeYear.length);
  const p = perspective(r),
    a = referenceAtlas(r, now),
    snapshot = canonical(r);
  near(p.tech.close, price, "Technical close");
  for (const n of [50, 200])
    near(
      p.tech["ma" + n],
      adjusted.slice(-n).reduce((s, b) => s + b.close / n, 0),
      "Moving average",
    );
  near(p.tech.rsi, rsi(adjusted), "Wilder RSI");
  const peak = Math.max(...closeYear.map((b) => b.close));
  near(
    a.signals.find((s) => s.metricLabel === "DRAWDOWN").value,
    100 * (price / peak - 1),
    "Closing-high drawdown",
  );
  const hi = Math.max(...adjusted.slice(-126).map((b) => b.high)),
    lo = Math.min(...adjusted.slice(-126).map((b) => b.low));
  near(p.tech.high, hi, "126-session high");
  near(p.tech.low, lo, "126-session low");
  assert.deepEqual(
    p.tech.fib.map((f) => f.ratio),
    [0.236, 0.382, 0.5, 0.618, 0.686, 0.786],
  );
  for (const f of p.tech.fib)
    near(f.price, hi * (1 - f.ratio) + lo * f.ratio, "Retracement");
  assert.equal(p.valuationInputs.eligible, false);
  assert.equal(a.model.cases, null);
  assert.equal(a.cases.length, 0);
  assert.equal(snapshot.symbol, symbol);
  if (crypto) {
    assert.match(snapshot.valuation, /does not apply/i);
    for (const sessions of [7, 30, 90, 180])
      near(
        a.signals.find((s) => s.metricLabel === sessions + " SESSIONS").value,
        100 * (price / adjusted.at(-sessions - 1).close - 1),
        "Crypto session return",
      );
  }
  const reading = { ...p.dca.confirmed, forming: p.dca.forming };
  const pace = currentPace(reading, now);
  assert.equal(a.pace, pace.level);
  assert.equal(a.eligiblePace, pace.eligibleLevel);
  if (a.pace != null) {
    assert.ok(Number.isInteger(a.pace) && a.pace >= 0 && a.pace <= 4);
    assert.equal(a.paceDate, day);
    if (a.eligiblePace != null) assert.ok(a.eligiblePace <= a.pace);
    paceReadings++;
    if (crypto) availableCrypto++;
    else availableETF++;
  }
  assert.equal(currentPace(reading, now + 6 * 86400000).level, null);
  const version =
    p.dca.forming?.policyVersion ??
    p.dca.confirmed?.policyVersion ??
    p.dca.version;
  if (crypto) assert.equal(version, "monthly-v5");
  const atPrice = makePacePriceEvaluator(
    settled,
    version === "monthly-v7" ? "monthly-v7" : version === "monthly-v6",
  );
  assert.equal(atPrice(price), a.pace);
  if (nativePath) {
    const out = nativeRun({ r, owns: true });
    assert.deepEqual(out.problems, []);
    assert.deepEqual(
      out.technical,
      json(reportTechnicalContext(r)),
      "iOS technical context",
    );
    assert.deepEqual(
      out.pace,
      json(reportPaceHistoryInsights(r)),
      "iOS Pace history",
    );
    assert.equal(out.reference.pace, a.pace);
    assert.equal(out.reference.eligiblePace, a.eligiblePace);
    assert.deepEqual(out.reference.actionLabels, json(a.actionLabels));
    assert.deepEqual(out.reference.signals, json(a.signals));
    assert.equal(out.valuationDisplay.basis, equityScenarioDisplay(r).basis);
    assert.equal(out.closing.to, day);
    near(out.closing.last, price, "iOS settled price");
    near(
      out.closing.low,
      Math.min(...closeYear.map((b) => b.close)),
      "iOS year low",
    );
    near(out.closing.high, peak, "iOS year high");
  }
  const html = render(Overview, {
    research: r,
    chart: null,
    asOf: now,
    onTab: () => {},
  });
  assert.ok(html.includes("data-pace-hero"));
  assert.ok(
    html.includes(
      a.pace == null
        ? "Pace zone unavailable"
        : "Current technical zone P" + a.pace,
    ),
  );
  assert.doesNotMatch(html, /data-atlas-status="(?:Undervalued|Overvalued)"/);
  if (crypto) {
    assert.doesNotMatch(html, /Open financial statements|data-scenario-basis=/);
    assert.ok(
      html.includes("Latest close") && html.includes(amount(price, "USD")),
    );
  }
  overviews++;
  const quantity = crypto ? 0.005 * (index + 1) : 1.25 + index / 16;
  const exampleCost = previous * 0.97;
  symbols.push(symbol);
  companies[symbol] = company;
  quotes[symbol] = quote;
  rows[symbol] = { company, quote };
  histories[symbol] = { candles: history, source: "EODHD" };
  manual[symbol] = {
    value: price * quantity,
    move: (price - previous) * quantity,
    cost: exampleCost * quantity,
    quantity,
    adjusted: new Map(adjusted.map((x) => [x.date, x.close])),
  };
  const pos = {
    symbol,
    assetType,
    currency: "USD",
    cost: exampleCost,
    id: "sample-" + index,
    quantity,
  };
  positions.push(pos);
  const daily = portfolioDay([pos], { [symbol]: rows[symbol] }, now);
  assert.equal(daily.covered, 1);
  near(daily.move, manual[symbol].move, "Individual quoted move");
  const old = {
    ...quote,
    asOf: new Date(stamp - 86400000).toISOString(),
    price: previous,
  };
  for (const older of [
    old,
    { ...old, price: 0 },
    { ...old, currency: "CAD" },
  ]) {
    const merged = mergePortfolioQuotes(
      { [symbol]: { quote } },
      { [symbol]: { quote: older } },
      [symbol],
    );
    assert.equal(merged[symbol].quote.price, price);
  }
  assert.equal(
    quoteCoverage([symbol], { [symbol]: { quote: { ...quote, price: null } } })
      .unpriced,
    1,
  );
  assert.equal(
    portfolioDay(
      [pos],
      { [symbol]: { quote: { ...quote, currency: "EUR" } } },
      now,
    ).covered,
    0,
  );
}
assert.equal(new Set(symbols).size, assets.length);
const sum = (key) => Object.values(manual).reduce((s, r) => s + r[key], 0);
const total = sum("value"),
  cost = sum("cost");
const book = workspaceOverview(positions, rows);
assert.equal(book.returnCovered, assets.length);
assert.equal(book.unpriced.length, 0);
near(book.invested, total, "Market value");
near(book.pnl, total - cost, "Profit or loss");
near(book.returnPct, 100 * (total / cost - 1), "Aggregate return");
near(
  book.allocations.reduce((s, r) => s + r.weight, 0),
  100,
  "Weight sum",
);
const grouped = groupedLedgerRows(
  positions.flatMap((p) =>
    [0.25, 0.75].map((x, i) => ({
      ...p,
      id: p.id + "-" + i,
      quantity: x * p.quantity,
    })),
  ),
  quotes,
  total,
);
assert.equal(grouped.length, assets.length);
for (const row of grouped) {
  const target = manual[row.position.symbol];
  near(row.value, target.value, "Combined lot market value");
  near(row.pnl, target.value - target.cost, "Combined lot profit or loss");
  near(row.weight, (100 * target.value) / total, "Combined position weight");
}
const chart = portfolioChartData(positions, quotes);
near(chart.total, total, "Chart value");
assert.equal(chart.excluded.length, 0);
const daily = portfolioDay(positions, rows, now);
assert.equal(daily.covered, assets.length);
near(daily.move, sum("move"), "Total move");
near(
  daily.movePct,
  (100 * sum("move")) / (total - sum("move")),
  "Total move (%)",
);
const series = portfolioHistory(positions, rows, histories, day);
assert.ok(series.complete);
assert.equal(series.points.length, 60);
for (const point of series.points) {
  const manualTotal = Object.values(manual).reduce(
    (s, r) => s + r.adjusted.get(point.time) * r.quantity,
    0,
  );
  near(point.value, manualTotal, "Portfolio plot");
}
if (nativePath) {
  const basket = nativeRun({
    mode: "basket",
    input: {
      positions,
      quotes: rows,
      history: histories,
      asOf: day,
      period: "6M",
    },
  });
  assert.equal(basket.complete, true);
  assert.deepEqual(
    basket.points.slice(-60),
    series.points,
    "iOS portfolio plot",
  );
}
const ledger = render(Ledger, {
  positions,
  allPositions: positions,
  quotes,
  companies,
  total,
  earnings: new Set(),
  prefix: "",
  onEdit: () => {},
});
for (const symbol of symbols) {
  assert.ok(ledger.includes('href="' + researchLink(symbol) + '"'));
  assert.ok(ledger.includes(amount(quotes[symbol].price, "USD")));
  assert.ok(ledger.includes(amount(manual[symbol].value, "USD")));
}
const dailyView = render(DayView, { positions, quotes: rows, prefix: "", now });
assert.ok(
  dailyView.includes(
    assets.length + " of " + assets.length + " holdings priced",
  ),
);
console.log(
  JSON.stringify(
    {
      day,
      provider: "Archived EODHD daily OHLC and split records",
      instruments: assets.length,
      etfs: holdings.etf.length,
      cryptoPairs: holdings.cryptocurrency.length,
      priceHistories: assets.length,
      barsChecked,
      splitEvents,
      paceReadings,
      availableETF,
      availableCrypto,
      researchOverviews: overviews,
      portfolioLedgerLinks: symbols.length,
      commonPortfolioChartPoints: series.points.length,
      iosEmbeddedCalculations: nativePath ? assets.length : 0,
      iosPortfolioChartPoints: nativePath ? series.points.length : 0,
      passed: true,
      scope:
        "Price normalization, split adjustment, route round trip, 50/200-session averages, Wilder RSI, Fibonacci levels, closing drawdown, Pace policy and freshness, USD quote handling, portfolio calculations, server-rendered Research overview, portfolio ledger and day summary.",
      limits:
        "Actual archived daily prices. Simulated quote clocks, company metadata, lot quantities and costs. iOS uses the bundled JavaScript engine under Node. No account totals, live feed, ETF constituent look-through, corporate valuation, device or trade performance checks.",
    },
    null,
    2,
  ),
);
