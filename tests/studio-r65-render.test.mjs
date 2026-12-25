import ListingMark from "./helpers/listing-mark.mjs";
import RecordTable from "./helpers/record-table.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as jsx from "react/jsx-runtime";
import * as icons from "lucide-react";
import * as reference from "../lib/reference-atlas.ts";
import * as accuracy from "../lib/research-accuracy.ts";
import * as prices from "../lib/price-reference.ts";
import * as atlas from "../lib/atlas-value-v2.ts";
import * as scenarioDisplay from "../lib/equity-scenario-display.ts";
import * as engine from "../lib/engine.ts";
import * as depth from "../lib/research-depth.ts";
import * as pace from "../lib/pace-presentation.ts";
import * as format from "../lib/format.ts";
import * as heatmapObservations from "../lib/heatmap-observations.ts";
import { demoData } from "./fixtures/demo.ts";
import * as risk from "../lib/price-risk-scenarios.ts";
const modules = {
  "./ListingMark": { __esModule: true, default: ListingMark },
  "./RecordTable": { __esModule: true, default: RecordTable },
  "@/lib/price-risk-scenarios":risk,
  react: React,
  "react/jsx-runtime": jsx,
  "lucide-react": icons,
  "@/lib/reference-atlas": reference,
  "@/lib/research-accuracy": accuracy,
  "@/lib/atlas-value-v2": atlas,
  "@/lib/equity-scenario-display": scenarioDisplay,
  "@/lib/price-reference": prices,
  "@/lib/engine": engine,
  "@/lib/research-depth": depth,
  "@/lib/pace-presentation": pace,
  "@/lib/format": format,
  "@/lib/heatmap-observations": heatmapObservations,
  "next/link": {
    __esModule: true,
    default: ({ children, ...props }) =>
      React.createElement("a", props, children),
  },
  "./Ui": {
    Help: ({ label }) => React.createElement("button", { "aria-label": "About " + label, "aria-haspopup": "dialog" }),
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
    {
      ...demoData.research.MSFT,
      evidence: {
        ...demoData.research.MSFT.evidence,
        consensus: { target: 500, targetAsOf: demoData.research.MSFT.retrievedAt },
      },
    },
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
      "Bear base bull",
      ...(accuracy.researchAccuracy(r, Date.parse(r.retrievedAt)).analyst ? ["Analyst consensus"] : []),
      "Bear", "Base", "Bull",
      ...(scenarioDisplay.equityScenarioDisplay(r).values ? [] : ["Scenario explorer", "Illustration only"]),
      "Market &amp; value metrics",
      "Business performance",
      'aria-label="About Evidence &amp; sources"',
      'aria-label="About Market and value metrics"',
      'aria-label="About Business performance"',
    ])
      assert.ok(html.includes(key), key);
    assert.doesNotMatch(html, /NaN|Infinity|undefined|No dated target|Only available metrics are shown/);
    assert.equal(html.split("Analyst consensus").length - 1, accuracy.researchAccuracy(r, Date.parse(r.retrievedAt)).analyst ? 1 : 0);
    assert.doesNotMatch(html, /Compare peers|Peer comparison/);
    const hero = html.match(/<button[^>]*data-pace-hero=""[\s\S]*?<\/button>/)?.[0] ?? "";
    assert.deepEqual(
      [...hero.matchAll(/data-level="([0-4])"/g)].map((m) => m[1]),
      ["0", "1", "2", "3", "4"],
    );
    const selected = [...hero.matchAll(/data-active="true" data-level="([0-4])"/g)];
    if (hero.includes("Pace zone unavailable")) {
      assert.equal(selected.length, 0);
    } else {
      assert.equal(selected.length, 1);
      assert.ok(hero.includes("Current technical zone P" + selected[0][1]));
    }
    assert.equal(
      (html.match(/aria-label="Financial reporting period"/g) || []).length,
      1,
    );
  }
});
test("discounted recovery shows its real 200-day threshold and removes expired checks", () => {
  const { default: Overview } = load("CleanResearchOverview");
  const r = structuredClone(demoData.research.MSFT);
  const start = r.history.length - 240;
  for (const [i, bar] of r.history.entries()) {
    if (i < start) continue;
    for (const key of ["open", "high", "low", "close"])
      bar[key] *= 1 - ((i - start) / 240) * 0.65;
  }
  r.quote.price = r.history.at(-1).close;
  const mean = r.history.slice(-200).reduce((a, b) => a + b.close, 0) / 200;
  const render = (days) =>
    renderToStaticMarkup(
      React.createElement(Overview, {
        research: r,
        asOf: Date.parse(r.retrievedAt) + days * 86400000,
        onTab: () => {},
      }),
    );
  const fresh = render(0);
  assert.ok(fresh.includes("Below fair value. Still needed"));
  assert.ok(fresh.includes(`Close above $${mean.toFixed(2)} (200-day average)`));
  const stale = render(6);
  assert.ok(stale.includes("Current price required"));
  assert.doesNotMatch(stale, /Below fair value. Still needed|Close above/);
});

test("real public opening displays original brand and actionable sign-in/signup/product preview links", () => {
  const { default: Public } = load("PublicPlaidOpening");
  const html = renderToStaticMarkup(
    React.createElement(Public, {
      brand: React.createElement("a", { href: "/" }, "AURYN"),
    }),
  );
  assert.match(html, /Know what <br\s*\/>you own\. <em>Find your pace\./);
  assert.match(html, /\/login\?mode=signup/);
  assert.match(html, /href="\/login"/);
  assert.match(html, /Pace stages P0 through P4, no stock selected/);
  const stages = [...html.matchAll(/<button[^>]*aria-label="P[0-4] · [^"]*"[^>]*>/g)];
  assert.equal(stages.length, 5);
  assert.equal(stages.filter(([tag]) => tag.includes('aria-pressed="true"')).length, 1);
  assert.doesNotMatch(html,/\$\d|\+\d+%/);
  assert.match(html, /href="\/sample#research-preview"/);
  for (const label of [
    "Decision Atlas",
    "Pace",
    "Bear",
    "Base",
    "Bull",
    "How our models work",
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

test("Overview explains missing evidence once without blank prices", () => {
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
  assert.match(html,/Review assumptions/);
  assert.ok(html.includes(m.reasons[0]));
  assert.equal((html.match(/Not established/g)||[]).length,0);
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

test("short histories allow a dated what-if without manufacturing an Atlas value or historical percentile", () => {
  const { ScenarioStrip } = load("CleanResearchOverview");
  const research = {...demoData.research.MSFT,history:[], facts:[], evidence:undefined};
  const render = (r, move) => renderToStaticMarkup(React.createElement(ScenarioStrip,{
    model:atlas.atlasV2(r), research:r, display:scenarioDisplay.equityScenarioDisplay(r),
    move, onMove:()=>{}, currency:"USD",
  }));
  assert.equal(risk.priceRiskScenarios(research).available,false);
  assert.equal(scenarioDisplay.equityScenarioDisplay(research).basis,"unavailable");
  for(const move of [5,10,20,30]){
    const html=render(research,move);
    assert.match(html,/Illustrative price sensitivity/);
    assert.match(html,/Illustration only/);
    assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1);
    assert.ok(html.includes('aria-pressed="true">±'+move+'%'));
    for(const multiplier of [-1,0,1])assert.ok(html.includes(format.amount(research.quote.price*(1+multiplier*move/100),"USD")));
    assert.doesNotMatch(html,/Historical return percentiles|Atlas fair value|NaN|Infinity/);
  }
  for(const quote of [{price:null},{asOf:"2020-01-01"},{currency:"EUR"},{price:-1}]){
    const html=render({...research,quote:{...research.quote,...quote}},10);
    assert.doesNotMatch(html,/Price what-if|Illustration only|data-tone=|NaN|Infinity/);
  }
  assert.doesNotMatch(render(demoData.research.MSFT,30),/Price what-if|Illustration only/);
});

test("analyst-only scenarios retain their attribution without a duplicate target row", () => {
  const { default: Overview } = load("CleanResearchOverview", {
    "@/lib/equity-scenario-display": {
      ...scenarioDisplay,
      equityScenarioDisplay: () => ({
        basis: "analyst-band", values: [80, 110, 145], reference:100,
        date: "2026-10-16", label:"Analyst price targets",
        detail:"Low, mean and high analyst targets",
      }),
    },
  });
  const research = {...demoData.research.MSFT, facts:[], evidence:undefined};
  const html = renderToStaticMarkup(React.createElement(Overview, {
    research, chart:null, asOf:Date.parse(research.retrievedAt), onTab:()=>{},
  }));
  for (const label of ["Low","Mean","High","Analyst target range","Analyst price targets","Forecasts"]) assert.ok(html.includes(label),label);
  for (const value of ["$80.00","$110.00","$145.00"]) assert.equal(html.split(value).length,2);
  assert.doesNotMatch(html,/Atlas fair value|Analyst consensus|Price what-if|Historical return percentiles|>Bear<|>Base<|>Bull</);
});

test("analyst prices with no comparison do not inherit an unrelated Atlas price",()=>{
  const { ScenarioStrip }=load("CleanResearchOverview");
  const research=demoData.research.MSFT;
  const model=atlas.atlasV2(research);
  assert.ok(model.price>0);
  const html=renderToStaticMarkup(React.createElement(ScenarioStrip,{
    model, research, currency:"USD",
    display:{basis:"analyst-band",values:[80,90,100],reference:null,date:null,label:"Analyst price targets",detail:"Analyst opinion"},
  }));
  assert.match(html,/\$90\.00/);
  assert.doesNotMatch(html,/%|Price what-if|NaN|Infinity/);
});
test("native forecasts remain visible next to the short-history price experiment",()=>{
  const { ScenarioStrip }=load("CleanResearchOverview");
  const research=JSON.parse(fs.readFileSync("tests/fixtures/iren-observed-20261019.json","utf8"));
  const model=atlas.atlasV2(research);
  const display={basis:"unavailable",values:null,reference:null,date:null,label:"Scenarios unavailable",detail:"Unavailable"};
  const html=renderToStaticMarkup(React.createElement(ScenarioStrip,{model, research, currency:"USD",display}));
  assert.match(html,/Price what-if/);
  assert.match(html,/Revenue estimates/);
  assert.ok(html.includes(format.amount(2807607140,"USD",true)));
  assert.doesNotMatch(html,/NaN|Infinity/);
});

test("Overview and Valuation share exactly one real Atlas badge and hide methodology on first paint", async () => {
  const overview = load("CleanResearchOverview");
  const { default: Valuation } = load("ValueStudio", {
    "next/dynamic": { __esModule: true, default: () => () => null },
    "./CleanResearchOverview": overview,
    "@/lib/analysis": await import("../lib/analysis.ts"),
    "@/lib/research-summary": await import("../lib/research-summary.ts"),
    "@/lib/research-desks": await import("../lib/research-desks.ts"),
    "@/lib/model-assessment": await import("../lib/model-assessment.ts"),
  });
  for (const research of Object.values(demoData.research)) {
    const model = atlas.atlasV2(research);
    const display = scenarioDisplay.equityScenarioDisplay(research, model);
    for (const View of [overview.default, Valuation]) {
      const html = renderToStaticMarkup(React.createElement(View, {
        research, chart: null, asOf: Date.parse(research.retrievedAt), onTab: () => {},
      }));
      assert.equal((html.match(/data-scenario-basis=/g) ?? []).length, 1);
      assert.ok(html.includes('data-scenario-basis="' + display.basis + '"'));
      const statuses = [...html.matchAll(/data-atlas-status="([^"]+)">([^<]+)<\/span>/g)];
      assert.deepEqual(statuses.map(m => [m[1], m[2]]), display.basis === "atlas" ? [[model.status, model.status]] : []);
      for (const method of model.methods) assert.ok(!html.includes(method.inputs));
      assert.doesNotMatch(html, /Your assumptions apply here only|No dated target|NaN|Infinity|undefined/);
      if (View === Valuation) {
        assert.match(html, /aria-label="About Market pricing"/);
        assert.match(html, /aria-label="About Projection calculator"/);
      }
    }
  }
});

test("scenario badge uses the exact model verdict and never leaks into a sensitivity or an analyst band", () => {
  const { ScenarioHeading } = load("CleanResearchOverview");
  const model = atlas.atlasV2(demoData.research.MSFT);
  const display = scenarioDisplay.equityScenarioDisplay(demoData.research.MSFT, model);
  assert.equal(display.basis, "atlas");
  for (const status of ["Undervalued", "Near fair value", "Overvalued", "High sensitivity"]) {
    for (const basis of ["atlas", "earnings-sensitivity", "revenue-sensitivity", "analyst-band", "unavailable"]) {
      const html = renderToStaticMarkup(React.createElement(ScenarioHeading, {
        model: { ...model, status }, display: { ...display, basis }, currency: "USD",
      }));
      assert.equal(html.includes(">" + status + "</span>"), basis === "atlas");
      assert.equal(html.includes("data-atlas-status"), basis === "atlas");
    }
  }
});

test("the shared valuation info dialog retains real assumptions and missing-input explanations", () => {
  const { ScenarioHeading } = load("CleanResearchOverview", {
    "./Ui": { Help: ({ children }) => React.createElement("dialog", { open: true }, children) },
  });
  for (const r of [demoData.research.MSFT, demoData.research.IREN]) {
    const model = atlas.atlasV2(r);
    const display = scenarioDisplay.equityScenarioDisplay(r, model);
    const html = renderToStaticMarkup(React.createElement(ScenarioHeading, {
      model, display, currency: r.quote.currency,
    }));
    const dialog = html.match(/<dialog[^>]*>(.*?)<\/dialog>/s)?.[1] ?? "";
    const escaped = text => renderToStaticMarkup(React.createElement(React.Fragment, null, text));
    for (const method of model.methods) assert.ok(dialog.includes(escaped(method.inputs)));
    for (const reason of model.reasons) assert.ok(dialog.includes(escaped(reason)));
    assert.ok(dialog.includes(escaped(display.detail)));
    if (display.basis === "unavailable") assert.match(dialog, /illustration only/i);
  }
});

test("high sensitivity does not incorrectly relabel a combined valuation as earnings only", () => {
  const { ScenarioHeading } = load("CleanResearchOverview");
  const r = demoData.research.MSFT;
  const model = atlas.atlasV2(r);
  const display = scenarioDisplay.equityScenarioDisplay(r, model);
  const methods = [{name:"Earnings model",inputs:"EPS"},{name:"Cash-flow proxy",inputs:"FCF"}];
  for (const primaryMethod of ["Earnings model","Combined present value"]) {
    const html=renderToStaticMarkup(React.createElement(ScenarioHeading, {
      model:{...model,status:"High sensitivity",primaryMethod,methods},
      display:{...display,basis:"atlas"},currency:"USD",
    }));
    assert.equal(html.includes("Atlas · Earnings model"),primaryMethod==="Earnings model");
    assert.match(html, /High sensitivity/);
  }
});
