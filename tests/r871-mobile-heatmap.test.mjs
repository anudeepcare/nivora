import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as runtime from "react/jsx-runtime";
import * as prices from "../lib/heatmap-observations.ts";
import * as format from "../lib/format.ts";
import postcss from "postcss";

const css = postcss.parse(
  fs.readFileSync("components/StudioHeatmap.module.css", "utf8"),
);
const compiled = ts.transpileModule(
  fs.readFileSync("components/StudioHeatmap.tsx", "utf8"),
  {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
function render({
  scope = "watchlist",
  weight = "equal",
  quotes = {},
  result = null,
} = {}) {
  const states = [scope, "day", weight, result];
  const modules = {
    react: {
      ...React,
      useState: (x) => React.useState(states.length ? states.shift() : x),
    },
    "react/jsx-runtime": runtime,
    "next/link": {
      default: ({ children, ...props }) =>
        React.createElement("a", props, children),
    },
    "./Ui": { Help: () => null },
    "./ListingMark": { default: () => null },
    "./Session": {
      useProduct: () => ({
        workspace: {
          watchlist: Object.keys(quotes).map((symbol) => ({ symbol })),
        },
        demo: null,
      }),
    },
    "./useWorkspaceQuotes": { useWorkspaceQuotes: () => ({ data: quotes }) },
    "@/lib/approved-workspace": {
      researchLink: (ticker) => "/research/" + ticker,
    },
    "@/lib/format": format,
    "@/lib/heatmap-observations": prices,
    "@/lib/client": {},
    "./StudioHeatmap.module.css": {
      default: new Proxy({}, { get: (_, k) => String(k) }),
    },
  };
  const exports = {};
  new Function("exports", "require", compiled)(exports, (key) => modules[key]);
  return renderToStaticMarkup(React.createElement(exports.default));
}
test("All 100 large-cap tickers have a name, value and reading even at extreme weight ratios", () => {
  const results = Array.from({ length: 100 }, (_, i) => ({
    ticker: "T" + i,
    currentPrice: 100,
    priceAsOf: Date.parse("2026-12-24T18:00:00Z"),
    marketCap: i ? 1e10 : 5e12,
    changePercent: i === 3 ? null : i === 4 ? 0 : 1,
  }));
  const html = render({
    scope: "market",
    weight: "cap",
    result: { matched: 100, results, retrievedAt: "2026-12-24" },
  });
  const map = html.slice(
    html.indexOf('aria-label="Market capitalization proportional map"'),
    html.indexOf("<details>"),
  );
  assert.equal((map.match(/<a /g) || []).length, 100);
  for (const r of results) assert.ok(map.includes("<b>" + r.ticker + "</b>"));
  assert.match(map, /<small>\$5T<\/small>/);
  assert.match(map, /<span>No return<\/span>/);
  assert.match(map, /<span>0.0%<\/span>/);
  assert.match(html, /99 of 100 tiles with price changes/);
});
test("Every sector remains accessible in both layouts, including unavailable quotes", () => {
  const quotes = Object.fromEntries(
    ["Software", "Energy", "Communication Services", "Retail"].map(
      (sector, i) => [
        "T" + i,
        { company: { currency: "USD", symbol: "T" + i, sector } },
      ],
    ),
  );
  const html = render({ quotes });
  assert.match(html, /aria-label="Filter by sector"/);
  for (const { company } of Object.values(quotes)) {
    assert.ok(html.includes(company.sector + "</option>"));
    assert.ok(html.includes(company.sector + "</button>"));
    assert.ok(html.includes("<b>" + company.symbol + "</b>"));
  }
  assert.match(html, /No quote/);
  assert.doesNotMatch(html, /NaN|undefined|0.0%/);
});
test("Narrow containers use a named grid and native sector selector, desktop retains weighted positioning", () => {
  const mobile = css.nodes.find(
    (n) =>
      n.type === "atrule" &&
      n.name === "container" &&
      n.params.includes("max-width: 620px"),
  );
  assert.ok(mobile);
  const rules = mobile.toString();
  assert.match(rules, /\.sectorRail\s*\{\s*display: none/);
  assert.match(rules, /\.sectorPicker\s*\{\s*display: flex/);
  assert.match(rules, /\.sectors,\s*\.map\s*\{\s*display: grid/);
  assert.match(rules, /\.map > \.tile,[^{]*\{\s*position: static/);
  assert.match(rules, /\.map > \.tile > b,[^{]*\{\s*display: block/);
  assert.ok(
    css.nodes.some(
      (n) =>
        n.selector === ".tile" &&
        n.nodes.some((d) => d.prop === "position" && d.value === "absolute"),
    ),
  );
});
