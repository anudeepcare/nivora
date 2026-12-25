import {
  researchLenses,
  lensForSection,
  supportsResearchSection,
} from "../lib/reference-navigation.ts";
import { readCompatCss } from "./read-compat-css.mjs";
import { experience } from "./helpers/integrated-ui.mjs";
import { customerText } from "../lib/customer-language.ts";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import postcss from "postcss";
import * as format from "../lib/format.ts";
import { latestFinancialEvidence } from "../lib/analysis.ts";
import {
  closingWindow,
  selectPriceReference,
  settledPriceBars,
} from "../lib/price-reference.ts";
import { movementContext } from "../lib/movement-context.ts";
import { currentPace } from "../lib/current-pace.ts";
import { headerMarketContext } from "../lib/business-history.ts";
import { retainResearchQuote } from "../lib/research-quote.ts";
import { normalizeBars } from "../lib/market.ts";
import { normalizeEodBars } from "../lib/eodhd-normalize.ts";
const asOf = "2026-10-17T12:00:00Z";
test("both providers reject same-day future intraday candles at the timestamp boundary", () => {
  const rows = ["11:55:00", "12:00:00", "20:00:00"].map((time) => ({
    datetime: "2026-10-17 " + time,
    open: 10,
    high: 12,
    low: 9,
    close: 11,
    volume: 20,
  }));
  assert.equal(normalizeEodBars(rows, true, [], asOf).length, 2);
  assert.equal(normalizeBars(rows, true, Date.parse(asOf)).length, 2);
});
test("financial selected-control styles outrank global button resets", () => {
  const base = postcss.parse(
    readCompatCss("app/studio-foundation.css") +
      readCompatCss("app/globals.css"),
  );
  const module = postcss.parse(
    fs.readFileSync("components/ResearchWorkspace.module.css", "utf8"),
  );
  function specificity(s) {
    s = s.replace(/:where\([^)]*\)/g, "");
    return (
      (s.match(/#[\w-]+/g) || []).length * 100 +
      (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length * 10 +
      (s.match(/(^|\s)(button|input|select)\b/g) || []).length
    );
  }
  for (const cls of ["controls", "filters"]) {
    let selected;
    module.walkRules((r) => {
      if (r.selector === `.${cls} button[aria-pressed="true"]`) selected = r;
    });
    assert.ok(selected);
    base.walkRules((r) => {
      for (const selector of r.selector.split(",")) {
        if (
          !/^(?:#auryn-app|:where\(#auryn-app\)) button(?::hover|:active)?$/.test(
            selector.trim(),
          )
        )
          continue;
        if (r.nodes.some((n) => ["background", "color"].includes(n.prop)))
          assert.ok(
            specificity(selected.selector) > specificity(selector),
            `Selected ${cls} must outrank ${selector}`,
          );
      }
    });
  }
});
function loadActualHelp(overrides = {}) {
  const ast = ts.createSourceFile(
    "Ui.tsx",
    fs.readFileSync("components/Ui.tsx", "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const node = ast.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.name?.text === "Help",
  );
  const code = ts.transpileModule(node.getText(ast).replace("export ", ""), {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const bindings = {
    React,
    styles: {},
    useRef: React.useRef,
    useId: React.useId,
    useState: React.useState,
    useEffect: React.useEffect,
    Info: () => null,
    X: () => null,
    createPortal: (child) => child,
    document: { body: {} },
    ...overrides,
  };
  return new Function(...Object.keys(bindings), code + ";return Help;")(
    ...Object.values(bindings),
  );
}
function researchMarkup(issues = [], options = {}) {
  const source = fs.readFileSync("components/Research.tsx", "utf8");
  const ast = ts.createSourceFile(
    "Research.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declaration = ast.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.name?.text === "Research",
  );
  const code = ts.transpileModule(
    declaration.getText(ast).replace("export default ", ""),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
      },
    },
  ).outputText;
  const r = {
    company: {
      symbol: "SAP",
      name: "SAP SE",
      assetType: options.assetType ?? "stock",
      exchange: "NYSE",
      currency: "USD",
      foreignListing: true,
    },
    quote: {
      price: 200,
      currency: "USD",
      source: "EODHD · delayed / indicative · fallback",
      asOf: "2026-10-17T11:00:00Z",
      session: "Delayed quote",
      changePct: 1,
      stale: false,
      ...options.quote,
    },
    issues,
    history: [],
    facts: [],
    filings: [],
    retrievedAt: asOf,
    evidence: {
      earnings: [{ date: "2099-02-01", estimate: 3.21, actual: null }],
    },
  };
  const empty = () => null;
  const bindings = {
    cachedQuotes: () => ({}),
    publishQuotes: () => {},
    subscribeQuotes: () => () => {},
    experience,
    customerText,
    useAccess: () => ({
      access: {
        features: Object.fromEntries(
          [
            "overview",
            "business",
            "financials",
            "value",
            "technicals",
            "analysts",
            "news",
            "advanced",
            "portfolio",
            "home",
            "ai",
            "longHistory",
          ].map((k) => [k, true]),
        ),
      },
    }),
    Suspense: React.Suspense,
    FeatureGate: ({ children }) => children,
    FreeSnapshot: () => null,
    PeerPerformance: () => null,
    Link: "a",
    React,
    ...format,
    tabPresentation: Object.fromEntries(
      [
        "Snapshot",
        "Financials",
        "Valuation",
        "Technicals",
        "Thesis",
        "Analysts",
        "Options",
        "News",
        "Advanced",
      ].map((key) => [key, { label: key, icon: empty }]),
    ),
    tabs: ["Snapshot", "Financials", "Valuation", "Technicals", "Thesis"],
    ranges: ["1D", "1W", "1M", "6M", "1Y", "5Y"],
    useState: (v) => [typeof v === "function" ? v() : v, empty],
    useRouter: () => ({ push: empty }),
    useSearchParams: () =>
      new URLSearchParams(options.tab ? { tab: options.tab } : {}),
    useMemo: (f) => f(),
    useCallback: (f) => f,
    supportsResearchSection,
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    subscribePeriod: empty,
    selectedEnds: new Map(),
    useRef: (value) => ({ current: value }),
    useLayoutEffect: () => {},
    useEffect: () => {},
    useLivePrices: () => ({ ticks: {}, connected: false }),
    useWorkspacePreferences: () => ({
      preferences: {
        chartRange: "1Y",
        hiddenSignals: options.hiddenSignals ?? [],
      },
      ready: true,
    }),
    useResearchPreferences: () => ({ preferences: { detail: "essential" } }),
    ResearchModeSwitch: () => null,
    mergePriceTick: (base) => base,
    quoteHealth: (base) => base,
    useProduct: () => ({ workspace: { watchlist: [] }, mutate: empty }),
    useResource: (path) => ({
      data: path?.startsWith("research/") ? r : undefined,
    }),
    perspective: () => ({
      heading: "Review the business",
      business: "Developing",
      valuation: "Review",
      growth: null,
      last: null,
      tech: { trend: "Weak" },
      dca: {
        forming: null,
        confirmed: null,
        reason: "Insufficient monthly history",
      },
    }),
    rangeBars: () => [],
    retainResearchQuote,
    headerMarketContext,
    latestFinancialEvidence,
    closingWindow,
    selectPriceReference,
    settledPriceBars,
    movementContext,
  };
  // Render the actual shared provenance component too; details remain available
  // in its disclosure rather than cluttering the quote headline.
  const ui = ts.createSourceFile(
    "Ui.tsx",
    fs.readFileSync("components/Ui.tsx", "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const stamp = ui.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.name?.text === "DataStamp",
  );
  const stampCode = ts.transpileModule(
    stamp.getText(ui).replace("export ", ""),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
      },
    },
  ).outputText;
  bindings.DataStamp = new Function(
    "React",
    "dateLabel",
    "quoteTime",
    "Help",
    "customerText",
    "styles",
    stampCode + ";return DataStamp;",
  )(
    React,
    format.dateLabel,
    format.quoteTime,
    ({ children }) => React.createElement("dialog", {}, children),
    customerText,
    { backupBadge: "backupBadge" },
  );
  for (const name of [
    "StockFacts",
    "QuoteContext",
    "SecurityLogo",
    "Help",
    "Notice",
    "Empty",
    "PriceChart",
    "PriceStudyChart",
    "LineChart",
    "ResearchTabIcon",
    "ChartCandlestick",
    "Financials",
    "InvestmentCase",
    "EarningsScenario",
    "Valuation",
    "TechnicalLevels",
    "ProviderMetrics",
    "Forecasts",
    "ResearchThesis",
    "DcaCard",
    "DecisionBrief",
    "DecisionWorkspace",
    "DecisionOverview",
    "DecisionWatch",
    "PositionAwareResearch",
    "ValuationLab",
    "TimingContext",
    "FinancingContext",
    "EarningsPrep",
    "EarningsReview",
    "ResearchNotes",
    "LocalInsight",
    "ResearchCompare",
    "ComparisonCharts",
    "TargetsEstimates",
    "PositionFit",
    "CompanyBrief",
    "ResearchOutlook",
    "OverviewContext",
    "CompanyUpdates",
    "AnalystRatings",
    "KeyFinancialMetrics",
    "CaseHighlights",
    "EarningsWorkspace",
    "ResearchChanges",
    "ResearchCoverage",
    "CompanyMetrics",
    "DcaResearch",
    "ChevronLeft",
    "ChevronRight",
    "Bookmark",
    "RefreshCw",
    "X",
    "ArrowUpRight",
  ])
    bindings[name] = empty;
  bindings.researchLenses = researchLenses;
  bindings.lensForSection = lensForSection;
  bindings.cockpit = new Proxy({}, { get: (_, key) => String(key) });
  bindings.headerPaceStyles = new Proxy({}, { get: (_, key) => String(key) });
  bindings.workspacePaceStyles = { palette: "pace-palette" };
  bindings.currentPace = currentPace;
  bindings.clean = new Proxy({}, { get: (_, key) => String(key) });
  bindings.CleanResearchOverview = () =>
    React.createElement("section", { "data-reference-atlas": true });
  bindings.tabVisuals = { root: "research-tab-visuals" };
  bindings.plaidResearch = { root: "research-plaid" };
  bindings.deskLayout = { content: "research-desk-layout" };
  bindings.Help = (props) => {
    const Help = loadActualHelp(
      options.openHelp === true || options.openHelp === props.label
        ? {
            useState: () => [true, () => {}],
          }
        : {},
    );
    return React.createElement(Help, props);
  };
  bindings.DecisionOverview = () =>
    React.createElement("section", { "data-overview-evidence": "edge" });
  bindings.KeyFinancialMetrics = () =>
    React.createElement("section", { "data-overview-evidence": "financials" });
  bindings.DecisionWorkspace = () =>
    React.createElement("section", { "data-overview-evidence": "lenses" });
  bindings.DecisionWatch = () =>
    React.createElement("section", { "data-overview-evidence": "thresholds" });
  const component = new Function(
    ...Object.keys(bindings),
    code + ";return Research;",
  )(...Object.values(bindings));
  return renderToStaticMarkup(component({ symbol: "SAP" }));
}
test("the actual Snapshot discloses backup data without vendor names", () => {
  assert.match(researchMarkup(), /Backup feed/);
  assert.doesNotMatch(researchMarkup(), /EODHD|Twelve Data/);
});
test("source provenance is reachable only in the actual opened info dialog", () => {
  const closed = researchMarkup();
  assert.doesNotMatch(closed, /Displayed price source|EODHD/);
  assert.match(closed, /aria-haspopup="dialog"/);
  const opened = researchMarkup([], { openHelp: true });
  assert.match(
    opened,
    /<dialog[^>]*>[\s\S]*data-source-ref="EODHD · delayed \/ indicative · fallback">Displayed price source:\s*market data · delayed \/ indicative · fallback[\s\S]*<\/dialog>/,
  );
  assert.doesNotMatch(
    opened.replace(/<[^>]+>/g, ""),
    /EODHD|Twelve Data|SentiSense/i,
  );
  const outsideDialogs = opened.replace(/<dialog\b[\s\S]*?<\/dialog>/g, "");
  assert.doesNotMatch(outsideDialogs, /EODHD|Twelve Data/);
});
test("unverified upcoming EPS is never formatted in the listing currency", () => {
  const html = researchMarkup();
  assert.doesNotMatch(html, /\$3\.21/);
  assert.doesNotMatch(
    html,
    /3\.21/,
    "The approved Overview does not repeat the earnings panel",
  );
  assert.doesNotMatch(html, /Estimated EPS/);
});

test("Atlas is the sole active overview without appended legacy evidence panels", () => {
  const html = researchMarkup();
  assert.match(html, /data-reference-atlas="true"/);
  assert.doesNotMatch(html, /data-overview-evidence="edge"/);
  for (const section of ["financials", "lenses", "thresholds"])
    assert.ok(!html.includes(`data-overview-evidence="${section}"`));
});

test("coverage details preserve the failure without exposing vendor names", () => {
  const html = researchMarkup(
    [
      "EODHD did not authorize this dataset",
      "Twelve Data financial data is temporarily unavailable",
    ],
    { openHelp: "Company facts and source dates" },
  );
  assert.doesNotMatch(html, /EODHD|Twelve Data/i);
  assert.match(html, /did not authorize this dataset/);
});

test("technical visibility preference removes the actual panel and provides restore navigation", () => {
  const html = researchMarkup([], {
    tab: "Technicals",
    hiddenSignals: ["technicals"],
  });
  assert.match(html, /Technical indicators are hidden/);
  assert.match(html, /href="\/settings"/);
  assert.doesNotMatch(html, /data-retained-panel="Technicals"/);
  assert.match(html, /separate Pace calculation/);
});
test("actual source explanation requires the info button activation", () => {
  let open = false;
  const Help = loadActualHelp({
    useState: () => [
      open,
      (value) => {
        open = value;
      },
    ],
    useEffect: () => {},
    useId: () => "source-info",
    useRef: () => ({ current: null }),
  });
  const render = () =>
    Help({
      label: "Price provenance",
      children: React.createElement("p", null, "EODHD history"),
    });
  const first = render();
  assert.doesNotMatch(renderToStaticMarkup(first), /EODHD/);
  first.props.children[0].props.onClick();
  const shown = renderToStaticMarkup(render());
  assert.match(shown, /<dialog[\s\S]*EODHD history[\s\S]*<\/dialog>/);
});

test("Research starts compact and preserves price context and watch access", () => {
  const html = researchMarkup();
  assert.match(html, /data-quote-expanded="false"/);
  assert.match(html, /aria-label="Quote details" aria-expanded="false"/);
  assert.match(html, /aria-label="Save to watchlist"/);
  assert.match(html, /aria-label="Research company"/);
  assert.match(html, /Backup feed/);
});

test("changing from a stock-only tab to crypto shows an available Atlas pane", () => {
  for (const tab of ["Financials", "Valuation"]) {
    const html = researchMarkup([], { assetType: "crypto", tab });
    assert.match(html, /data-section="Snapshot" aria-current="page"/);
    assert.match(html, /data-reference-atlas="true"/);
    assert.doesNotMatch(html, /data-section="Valuation"/);
  }
});

test("compact Research distinguishes the extended quote from its regular close without a live claim", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-21T22:00:00Z"),
  });
  const quote = {
    session: "After-hours · delayed",
    asOf: "2026-12-21T21:45:00Z",
    price: 99,
    previousClose: 90,
    sessionClose: 100,
    changePct: 10,
  };
  const html = researchMarkup([], { quote });
  assert.match(html, /After-hours · delayed/);
  assert.match(html, /Regular close \$100\.00/);
  assert.match(html, /-1\.0%/);
  assert.doesNotMatch(
    html,
    /No after-hours price|Older quote|Live · after-hours/,
  );
  const missing = researchMarkup([], {
    quote: {
      ...quote,
      session: "Regular close",
      price: 100,
      asOf: "2026-12-21T21:00:00Z",
      stale: true,
    },
  });
  assert.match(missing, /At close/);
  assert.match(missing, /No after-hours price/);
  assert.doesNotMatch(missing, /Older quote/);
});
