import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as jsx from "react/jsx-runtime";
import * as icons from "lucide-react";
import * as accuracy from "../lib/research-accuracy.ts";
import * as prices from "../lib/price-reference.ts";
import * as atlas from "../lib/atlas-value-v2.ts";
import * as scenarioDisplay from "../lib/equity-scenario-display.ts";
import * as engine from "../lib/engine.ts";
import * as depth from "../lib/research-depth.ts";
import * as pace from "../lib/pace-presentation.ts";
import * as format from "../lib/format.ts";
import { demoData } from "./fixtures/demo.ts";
const modules = {
  react: React,
  "react/jsx-runtime": jsx,
  "lucide-react": icons,
  "@/lib/research-accuracy": accuracy,
  "@/lib/atlas-value-v2": atlas,
  "@/lib/equity-scenario-display": scenarioDisplay,
  "@/lib/price-reference": prices,
  "@/lib/engine": engine,
  "@/lib/research-depth": depth,
  "@/lib/pace-presentation": pace,
  "@/lib/format": format,
  "next/link": {
    __esModule: true,
    default: ({ children, ...props }) =>
      React.createElement("a", props, children),
  },
  "./Charts": {
    MiniChart: () => React.createElement("div", { "aria-label": "Trend" }),
  },
  "@/lib/client": {},
  "@/lib/approved-workspace": {},
  "./Session": {},
  "./useWorkspaceQuotes": {},
};
function load(name, extra = {}) {
  const code = ts.transpileModule(
    fs.readFileSync("components/" + name + ".tsx", "utf8"),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
      },
    },
  ).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)(
    (path) => {
      if (path in extra) return extra[path];
      if (path in modules) return modules[path];
      if (path.endsWith(".module.css"))
        return {
          __esModule: true,
          default: new Proxy({}, { get: (_, key) => String(key) }),
        };
      throw new Error(path);
    },
    mod,
    mod.exports,
  );
  return mod.exports;
}
test("real R65 Overview renders decision, model eligibility, analyst target and financial evidence for qualified and missing data", () => {
  const { default: Overview } = load("CleanResearchOverview");
  for (const r of [
    demoData.research.MSFT,
    demoData.research.IREN,
    { ...demoData.research.MSFT, facts: [], evidence: undefined },
  ]) {
    const html = renderToStaticMarkup(
      React.createElement(Overview, {
        research: r,
        chart: React.createElement("div", null, "Price chart"),
        asOf: Date.parse(r.retrievedAt),
        onTab: () => {},
      }),
    );
    for (const key of [
      "Pace · entry timing",
      "Atlas valuation",
      "Analyst consensus",
      "Bear",
      "Base",
      "Bull",
      "Market &amp; value metrics",
      "Business performance",
      "Evidence &amp; sources",
    ])
      assert.ok(html.includes(key), key);
    assert.doesNotMatch(html, /NaN|Infinity|undefined/);
    assert.equal(
      (html.match(/aria-label="Financial reporting period"/g) || []).length,
      1,
    );
  }
});
test("real public opening displays original brand and actionable sign-in/signup/product preview links", () => {
  const { default: Public } = load("PublicPlaidOpening");
  const html = renderToStaticMarkup(
    React.createElement(Public, {
      brand: React.createElement("a", { href: "/" }, "AURYN"),
    }),
  );
  assert.match(html, /Know the business\. <em>Find your pace\./);
  assert.match(html, /\/login\?mode=signup/);
  assert.match(html, /href="\/login"/);
  assert.match(html, /Illustrative company · not market data/);
  assert.match(html, /href="\/sample#research-preview"/);
  for (const label of [
    "Atlas model",
    "Pace",
    "Bear",
    "Base",
    "Bull",
    "Separate analyst target",
  ])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /aria-label="Explore AURYN capabilities"/);
});
test("market-cap layout covers the complete area proportionally and never overlaps", () => {
  const { tileLayout } = load("StudioHeatmap");
  const tiles = [100, 50, 25, 20, 8, 3, 1].map((size, i) => ({
    symbol: "T" + i,
    move: i - 3,
    size,
    sector: "Test",
    date: null,
  }));
  const result = tileLayout(tiles);
  assert.equal(result.length, tiles.length);
  const sum = tiles.reduce((s, t) => s + t.size, 0);
  let area = 0;
  for (let i = 0; i < result.length; i++) {
    const t = result[i],
      a = t.w * t.h;
    area += a;
    assert.ok(
      t.x >= 0 &&
        t.y >= 0 &&
        t.x + t.w <= 100 + 1e-8 &&
        t.y + t.h <= 100 + 1e-8,
    );
    assert.ok(Math.abs(a - (10000 * t.size) / sum) < 1e-7);
    for (const q of result.slice(i + 1)) {
      const overlap =
        Math.max(0, Math.min(t.x + t.w, q.x + q.w) - Math.max(t.x, q.x)) *
        Math.max(0, Math.min(t.y + t.h, q.y + q.h) - Math.max(t.y, q.y));
      assert.ok(overlap < 1e-7);
    }
  }
  assert.ok(Math.abs(area - 10000) < 1e-7);
});

test("Overview makes each scenario visible even if the inputs do not qualify", () => {
  const { ScenarioStrip } = load("CleanResearchOverview");
  const r = { ...demoData.research.MSFT, facts: [], evidence: undefined };
  const m = atlas.atlasV2(r);
  assert.equal(m.cases, null);
  const html = renderToStaticMarkup(
    React.createElement(ScenarioStrip, {
      model: m,
      currency: "USD",
      onOpen: () => {},
    }),
  );
  for (const label of ["Bear", "Base", "Bull"])
    assert.match(html, new RegExp(">" + label + "<"));
  assert.equal((html.match(/Not established/g) || []).length, 3);
  assert.doesNotMatch(html, /NaN|Infinity|\$0/);
});

test("heatmap renders direct universe controls and breadth only from known observations", () => {
  const { default: Heatmap } = load("StudioHeatmap", {
    "./Session": {
      useProduct: () => ({
        workspace: {
          watchlist: [{ symbol: "MSFT" }, { symbol: "IREN" }],
          positions: [],
        },
        demo: null,
      }),
    },
    "./useWorkspaceQuotes": {
      useWorkspaceQuotes: () => ({
        data: { MSFT: { quote: demoData.research.MSFT.quote } },
      }),
    },
    "@/lib/approved-workspace": { researchLink: (s) => "/research/" + s },
  });
  const html = renderToStaticMarkup(React.createElement(Heatmap));
  for (const label of [
    "Watchlist",
    "Portfolio",
    "Large-cap market",
    "MSFT",
    "IREN",
    "price changes",
  ])
    assert.ok(html.includes(label), label);
  assert.match(html, /role="group" aria-label="Universe"/);
  assert.doesNotMatch(html, /<select|NaN|Infinity|undefined/);
  assert.match(html, /href="\/research\/MSFT"/);
});
