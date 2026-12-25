import RecordTable from "./helpers/record-table.mjs";
import * as icons from "lucide-react";
import { aurynDecision } from "../lib/auryn-decision.ts";
import {
  searchHighlightIndex,
  searchListingKey,
} from "../lib/search-selection.ts";
import {
  selectedScenarioProjection,
  extremeProjection,
} from "../lib/scenario-projection.ts";
import { scenarioResearchInput } from "../lib/scenario-reference.ts";
import { earningsCalendar } from "../lib/earnings-calendar.ts";
import { modelCoverage } from "../lib/research-depth.ts";
import {
  scenarioStartingValues,
  operatingScenarioSupported,
} from "../lib/scenario-inputs.ts";
import { scenarioGeometry } from "../lib/scenario-geometry.ts";
import { selectPriceReference } from "../lib/price-reference.ts";
import { latestFinancialEvidence } from "../lib/analysis.ts";
import {
  headerBusinessMetrics,
  headerBusinessFamily,
} from "../lib/company-header.ts";
import { experience, PaceInstrument } from "./helpers/integrated-ui.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Sun,
  Moon,
  Layers3,
  Scale,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  Info,
  ChartNoAxesCombined,
  ArrowRight,
  ArrowDownRight,
  ArrowUpRight,
  Minus,
} from "lucide-react";
import {
  paceChartColours as colours,
  paceChartLevels,
  paceUnavailableColour,
  paceExtensionColour,
} from "../lib/pace-chart-levels.ts";
import {
  paceCode,
  pacePeriods,
  PACE_LEVELS,
} from "../lib/pace-presentation.ts";
import * as format from "../lib/format.ts";
import { homeComposition } from "../lib/home-presentation.ts";
import { homeDay } from "../lib/home-day.ts";
import { homeBrief, dailyPerspective } from "../lib/home-brief.ts";
import { researchPeriods } from "../lib/financial-catalog.ts";
import { demoData } from "./fixtures/demo.ts";

function loadComponent(file, name, bindings) {
  bindings = {
    RecordTable,
    businessLayout: { root: "business-root" },
    revenueSensitivity: () => ({ available: false }),
    RevenueSensitivityCases: () => null,
    QuickRead: () => null,
    aurynDecision,
    PriceSensitivity: (props) => React.createElement(PriceSensitivity, props),
    SectionIcon: () => null,
    PaceBoard: () => null,
    PaceBadge: () => null,
    useWorkspacePace: () => ({ rows: {}, loading: false, refresh: () => {} }),
    Help: ({ label, children }) =>
      React.createElement(
        "details",
        null,
        React.createElement("summary", null, label),
        children,
      ),
    dateLabel: format.dateLabel,
    latestFinancialEvidence,
    selectPriceReference,
    scenarioResearchInput,
    selectedScenarioProjection,
    extremeProjection,
    modelCoverage,
    operatingScenarioSupported,
    headerBusinessMetrics,
    headerBusinessFamily,
    APP_VERSION: "0.2.0-rc.2",
    ReleaseNotice: () => null,
    ContextLink: ({ page, children, className }) =>
      React.createElement("a", { href: "/" + page, className }, children),
    ...bindings,
  };
  bindings = {
    layout: { panel: "panel", root: "root" },
    searchStyles: { search: "search-module" },
    ...bindings,
  };
  bindings = {
    settingsStyles: { page: "settings-page-module" },
    experience,
    PaceInstrument,
    Check: () => null,
    SUPPORT_EMAIL: "support@auryninvest.com",
    PrivacyChoices: () => null,
    paceCode,
    pacePeriods,
    PACE_LEVELS,
    colours,
    paceChartLevels,
    paceUnavailableColour,
    paceExtensionColour,
    detail: { levels: "pace-levels-module" },
    PaceGuidance: ({ view }) =>
      React.createElement("div", null, view.actionLabel, view.effectiveCode),
    PaceReadings: ({ readings }) =>
      React.createElement(
        "div",
        null,
        readings.map((r) =>
          React.createElement(
            "div",
            { key: r.key },
            r.label,
            " ",
            r.code,
            " ",
            format.dateLabel(r.date),
          ),
        ),
      ),
    PaceHelp: () => null,
    PaceEvidenceJourney: () => null,
    CompanySparkline: () => null,
    ...bindings,
  };
  bindings = {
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
    FeatureGate: ({ children }) => children,
    FreeSnapshot: () => null,
    CongressDisclosures: () => null,
    PlanPanel: () => null,
    AccessNotice: () => null,
    AnalystTargets: () => null,
    PriceRiskCases: () => null,
    earningsCalendar,
    homeComposition,
    homeDay,
    homeBrief,
    dailyPerspective,
    PieChart: () => null,
    FileText: () => null,
    Clock3: () => null,
    useEffect: () => {},
    useState: React.useState,
    PaceHistoryInsights: () => null,
    PricePace: () => null,
    BehindReading: () => null,
    paceStyles: { palette: "pacePalette" },
    PaceMonthHistory: () => null,
    ComparisonCharts: () => null,
    DecisionInsights: () => null,
    ...bindings,
  };
  if (name === "AccumulationDesk")
    bindings.PaceDial = loadComponent(file, "PaceDial", { React });
  const ast = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declaration = ast.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === name,
  );
  const localConstants = ast.statements
    .filter(
      (node) =>
        ts.isVariableStatement(node) &&
        node.declarationList.declarations.some((d) =>
          ["lensColors", "dialInk"].includes(d.name.getText(ast)),
        ),
    )
    .map((node) => node.getText(ast))
    .join("\n");
  const code = ts.transpileModule(
    localConstants +
      "\n" +
      declaration
        .getText(ast)
        .replace("export default ", "")
        .replace("export ", ""),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  return new Function(...Object.keys(bindings), code + `;return ${name};`)(
    ...Object.values(bindings),
  );
}
const empty = () => null;
const PriceSensitivity = loadComponent(
  "components/PriceSensitivity.tsx",
  "PriceSensitivity",
  { React, useState: React.useState, ...format },
);

test("Financials avoids duplicate overview tiles and retains statement rows with labelled detail groups", () => {
  const FinancialPicture = loadComponent(
    "components/FinancialPicture.tsx",
    "FinancialPicture",
    {
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      FinancialDetailTable: empty,
      FinancialExplorer: empty,
      MarketCapHistory: ({ symbol }) =>
        React.createElement("span", { "data-market-cap": symbol }),
      ResearchCompare: empty,
      researchPeriods,
      ...format,
      Help: ({ trigger }) => React.createElement("button", null, trigger),
      DataStamp: empty,
      Empty: empty,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(FinancialPicture, { research: demoData.research.MSFT }),
  );
  assert.equal((html.match(/class="metric"/g) || []).length, 0);
  assert.match(html, /data-market-cap="MSFT"/);
  for (const label of [
    "Revenue",
    "Operating margin",
    "Net income",
    "SBC / revenue",
  ])
    assert(html.includes(label));
  const snapshot = html.match(
    /<dl[^>]*aria-label="Income statement snapshot"[\s\S]*?<\/dl>/,
  )?.[0];
  assert.ok(snapshot);
  assert.equal((snapshot.match(/<dt>/g) || []).length, 4);
  assert.equal((snapshot.match(/<dd class="num">/g) || []).length, 4);
  const highlights = html.match(
    /<dl[^>]*aria-label="Selected period highlights"[\s\S]*?<\/dl>/,
  )?.[0];
  assert.ok(highlights);
  assert.equal((highlights.match(/<dt>/g) || []).length, 4);
  assert.match(highlights, /Growth YoY/);
  assert.doesNotMatch(highlights, /<p>|less reported capital expenditure/);
  assert.doesNotMatch(html, /supported metrics|Expand|Forecast|Market cap/);
});

test("metric explanations do not inject dialog blocks into server-rendered paragraphs", () => {
  const Help = loadComponent("components/Ui.tsx", "Help", {
    styles: { helpIcon: "helpIcon", helpTrigger: "helpTrigger" },
    React,
    useRef: React.useRef,
    useId: React.useId,
    useState: React.useState,
    useEffect: React.useEffect,
    Info: empty,
    X: empty,
  });
  const html = renderToStaticMarkup(
    React.createElement(
      "p",
      null,
      "Market value",
      React.createElement(
        Help,
        { label: "Market value" },
        React.createElement("p", null, "Quantity multiplied by price."),
      ),
    ),
  );
  assert.match(html, /aria-label="About Market value"/);
  assert.doesNotMatch(
    html,
    /<dialog|<div|<h2/,
    "Flow elements inside a paragraph let the browser repair the DOM before React hydrates it",
  );
});

test("empty focused search does not expose a nonexistent listbox to assistive technology", () => {
  const states = ["", [], true, null, false, ""];
  const Search = loadComponent("components/Search.tsx", "Search", {
    React,
    useId: React.useId,
    useRef: React.useRef,
    useEffect: React.useEffect,
    useState: () => [states.shift(), empty],
    useProduct: () => ({}),
    useRouter: () => ({ push: empty }),
    SearchIcon: empty,
    searchHighlightIndex,
    searchListingKey,
    X: empty,
    SecurityLogo: empty,
    ArrowUpRight: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Search));
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /aria-controls=|aria-activedescendant=/);
});

test("opening mobile search offers the account's saved instruments without fabricated suggestions", () => {
  const states = ["", [], false, null, false, ""];
  const Search = loadComponent("components/Search.tsx", "Search", {
    React,
    recentCompanies: () => [],
    useId: React.useId,
    useRef: React.useRef,
    useEffect: React.useEffect,
    useState: () => [states.shift(), empty],
    useProduct: () => ({
      workspace: {
        watchlist: [{ symbol: "ETH/USD" }, { symbol: "SAP" }],
        positions: [],
      },
      cache: new Map(),
    }),
    useRouter: () => ({ push: empty }),
    SearchIcon: empty,
    searchHighlightIndex,
    searchListingKey,
    X: empty,
    SecurityLogo: empty,
    ArrowUpRight: empty,
  });
  const html = renderToStaticMarkup(
    React.createElement(Search, { autoFocus: true }),
  );
  assert.match(html, /Your saved instruments/);
  assert.match(html, /ETH\/USD/);
  assert.match(html, /SAP/);
  assert.doesNotMatch(html, /Grayscale|role="listbox"/);
});

test("Research outlook does not fill missing coverage with three empty scenario cards", async () => {
  const { researchOutlook, consensusOutlook } = await import(
    "../lib/outlook.ts"
  );
  const { valuationScale } = await import("../lib/research-summary.ts");
  const Outlook = loadComponent(
    "components/ResearchOverview.tsx",
    "ResearchOutlook",
    {
      React,
      useMemo: React.useMemo,
      researchOutlook,
      CaseRange: empty,
      consensusOutlook,
      CaseRange: empty,
      valuationScale,
      ...format,
      Help: empty,
      DataStamp: empty,
    },
  );
  const r = structuredClone(demoData.research.MSFT);
  r.evidence = undefined;
  const html = renderToStaticMarkup(
    React.createElement(Outlook, { research: r }),
  );
  assert.equal((html.match(/class="outcome"/g) || []).length, 0);
  assert.match(html, /Valuation snapshot/);
  assert(!html.includes('class="consensus-quick"'));
});

test("Product footer supplies copyright and a research disclosure without provider marketing", () => {
  const ProductFooter = loadComponent("components/Ui.tsx", "ProductFooter", {
    React,
    useId: React.useId,
    useState: React.useState,
    Link: ({ children, ...props }) => React.createElement("a", props, children),
    Help: ({ children, trigger }) =>
      React.createElement(
        "details",
        null,
        React.createElement("summary", null, trigger),
        children,
      ),
  });
  const html = renderToStaticMarkup(React.createElement(ProductFooter));
  assert.match(html, /All rights reserved/);
  assert.match(html, /Research disclosure/);
  assert.match(html, /not guarantees/);
  assert.doesNotMatch(html, /EODHD|Twelve Data/);
});

test("outlook displays the selected forecast end and horizon beside its cases", async () => {
  const { researchOutlook, consensusOutlook } = await import(
    "../lib/outlook.ts"
  );
  const Outlook = loadComponent(
    "components/ResearchOverview.tsx",
    "ResearchOutlook",
    {
      React,
      useMemo: React.useMemo,
      researchOutlook,
      CaseRange: empty,
      consensusOutlook,
      CaseRange: empty,
      ...format,
      Help: empty,
      DataStamp: empty,
    },
  );
  const r = structuredClone(demoData.research.MSFT);
  r.retrievedAt = "2026-10-17T00:00:00Z";
  r.quote = { ...r.quote, price: 100, currency: "USD", stale: false };
  r.evidence = {
    updatedAt: "2026-10-17",
    profile: { sector: "Technology", industry: "Software" },
    multiples: { ForwardPE: 20 },
    estimates: [
      {
        date: "2029-10-17",
        period: "FY2029",
        frequency: "Annual",
        currency: "USD",
        eps: 8,
        epsLow: 6,
        epsHigh: 10,
        analysts: 10,
      },
      {
        date: "2027-03-31",
        period: "FY2027",
        frequency: "annual",
        currency: "USD",
        eps: 5,
        epsLow: 4,
        epsHigh: 6,
        analysts: 10,
      },
    ],
  };
  const html = renderToStaticMarkup(
    React.createElement(Outlook, { research: r }),
  );
  assert.match(html, /Forecast ends/);
  assert.match(html, /Oct 17, 2029/);
  assert.match(html, /36 months ahead/);
});

test("data details retain observation time without displaying infrastructure vendor names", () => {
  const Stamp = loadComponent("components/Ui.tsx", "DataStamp", {
    styles: { stampDate: "stampDate" },
    React,
    ...format,
    Help: ({ children }) => React.createElement("section", null, children),
  });
  for (const source of ["EODHD", "Twelve Data"]) {
    const html = renderToStaticMarkup(
      React.createElement(Stamp, { source, asOf: "2026-10-16T20:00:00Z" }),
    );
    assert.doesNotMatch(html, /EODHD|Twelve Data|Data attribution/);
    assert.ok(html.includes(format.quoteTime("2026-10-16T20:00:00Z")));
    assert.doesNotMatch(html, /Data details|data-help/);
  }
});

test("valuation snapshot separates analyst targets from opt-in exploratory sensitivities", async () => {
  const { researchOutlook, consensusOutlook } = await import(
    "../lib/outlook.ts"
  );
  const Outlook = loadComponent(
    "components/ResearchOverview.tsx",
    "ResearchOutlook",
    {
      React,
      useMemo: React.useMemo,
      researchOutlook,
      CaseRange: empty,
      consensusOutlook,
      CaseRange: empty,
      ...format,
      Help: empty,
      DataStamp: empty,
    },
  );
  const r = structuredClone(demoData.research.MSFT);
  r.retrievedAt = "2026-10-18T00:00:00Z";
  r.quote = { ...r.quote, price: 100, currency: "USD", stale: false };
  r.evidence = {
    updatedAt: "2026-10-17",
    consensus: { target: 150 },
    profile: { sector: "Technology", industry: "Software" },
    multiples: { ForwardPE: 20 },
    estimates: [
      {
        date: "2029-10-17",
        period: "FY2029",
        frequency: "annual",
        currency: "USD",
        eps: 8,
        epsLow: 6,
        epsHigh: 10,
        analysts: 10,
      },
      {
        date: "2027-03-31",
        period: "FY2027",
        frequency: "annual",
        currency: "USD",
        eps: 5,
        epsLow: 4,
        epsHigh: 6,
        analysts: 10,
      },
    ],
  };
  const html = renderToStaticMarkup(
    React.createElement(Outlook, { research: r }),
  );
  assert.match(html, /Analyst consensus/);
  assert.match(html, /Gap to consensus/);
  assert.match(html, /not intrinsic fair value/i);
  assert.match(html, /<details class="forecast-sensitivity" open="">/);
  assert.match(html, /<details class="forecast-sensitivity" open/);
  assert.match(
    html,
    /Bear, base &amp; bull|Exploratory forecast-multiple sensitivity/,
  );
  const primary = html.split(
    '<details class="forecast-sensitivity" open="">',
  )[0];
  assert.doesNotMatch(primary, /\$160\.00|\$240\.00/);
  assert.match(primary, /\$150\.00/);
  assert.doesNotMatch(html, /margin of safety/i);
});
test("financial trend scope controls remain available for a missing selected period", () => {
  const Component = loadComponent(
    "components/ResearchWorkbench.tsx",
    "ResearchWorkbench",
    {
      React,
      useMemo: React.useMemo,
      useState: () => ["quarterly", () => {}],
      financialTrend: () => [],
      ...format,
      Download: empty,
      downloadCsv: () => {},
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(Component, { research: demoData.research.MSFT }),
  );
  assert.match(html, /Annual/);
  assert.match(html, /Quarterly/);
  assert.match(html, /No comparable quarterly/);
});
test("Home portfolio summary retains key figures without the full allocation panel", async () => {
  const { holdingsContext } = await import("../lib/holdings-brief.ts");
  const Component = loadComponent(
    "components/PortfolioContext.tsx",
    "PortfolioContext",
    {
      React,
      useProduct: () => ({
        workspace: {
          positions: [
            {
              id: "1",
              symbol: "APP",
              quantity: 2,
              cost: 10,
              assetType: "stock",
              currency: "USD",
            },
          ],
        },
        cache: new Map(),
      }),
      holdingsContext,
      ...format,
    },
  );
  const quotes = {
    APP: { price: 100, currency: "USD", stale: false, changePct: 1 },
  };
  const compact = renderToStaticMarkup(
    React.createElement(Component, { quotes, compact: true }),
  );
  const detailed = renderToStaticMarkup(
    React.createElement(Component, { quotes }),
  );
  assert.match(compact, /\$200\.00/);
  assert.doesNotMatch(compact, /class="exposure-list"/);
  assert.match(detailed, /class="exposure-list"/);
});

test("Analyst ratings preserve missing counts separately from reported zero", () => {
  const Component = loadComponent(
    "components/AnalystRatings.tsx",
    "AnalystRatings",
    {
      React,
      consensusOutlook: () => null,
      amount: format.amount,
      dateLabel: format.dateLabel,
    },
  );
  const research = {
    company: { symbol: "HIMS" },
    quote: { currency: "USD" },
    retrievedAt: "2026-10-18",
    evidence: {
      consensus: {
        rating: null,
        strongBuy: 0,
        buy: 2,
        hold: null,
        sell: 0,
        strongSell: null,
      },
    },
  };
  const html = renderToStaticMarkup(
    React.createElement(Component, { research }),
  );
  assert.match(html, /Recommendation distribution/);
  assert.match(html, /Reported recommendations/);
  assert.match(html, /<b>0<\/b>/);
  assert.match(html, /<b>—<\/b>/);
  assert.match(html, /not necessarily unique analysts/i);
});
test("Analyst ratings do not invent a distribution when counts are absent", () => {
  const Component = loadComponent(
    "components/AnalystRatings.tsx",
    "AnalystRatings",
    {
      React,
      consensusOutlook: () => null,
      amount: format.amount,
      dateLabel: format.dateLabel,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(Component, {
      research: {
        company: { symbol: "SAP" },
        quote: { currency: "USD" },
        retrievedAt: "2026-10-18",
      },
    }),
  );
  assert.match(html, /counts are not supplied/);
  assert.doesNotMatch(html, /class="rating-track"/);
});

test("Overview context stays concise and does not assign quote currency to upcoming EPS", () => {
  const Component = loadComponent(
    "components/OverviewContext.tsx",
    "OverviewContext",
    {
      React,
      consensusOutlook: () => null,
      researchOutlook: () => ({ available: false }),
      amount: format.amount,
      percent: format.percent,
      dateLabel: format.dateLabel,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(Component, {
      research: {
        company: { symbol: "SAP" },
        quote: { currency: "USD" },
        retrievedAt: "2026-10-18",
        evidence: { earnings: [{ date: "2026-10-25", estimate: 99.99 }] },
      },
    }),
  );
  assert.match(html, /Next earnings report/);
  assert.doesNotMatch(html, /99\.99|Actual EPS|Earnings checkpoints/);
  assert.match(html, /Fair value is not established/);
});

test("News earnings do not infer estimate currency from a stock listing or company accounts", () => {
  const Component = loadComponent(
    "components/CompanyUpdates.tsx",
    "CompanyUpdates",
    {
      React,
      amount: format.amount,
      dateLabel: format.dateLabel,
      NewsAndFilings: ({ additionalEvidence }) => additionalEvidence,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(Component, {
      research: {
        quote: { currency: "USD" },
        retrievedAt: "2026-10-18",
        evidence: {
          reportingCurrency: "EUR",
          earnings: [{ date: "2026-10-25", estimate: 1.25 }],
        },
      },
    }),
  );
  assert.match(html, /1\.25/);
  assert.doesNotMatch(html, /\$1\.25|€1\.25/);
  assert.match(html, /currency.*not supplied/i);
});

test("public legal and help documents render all cross-links and readable sections", async () => {
  const { documents, legalConfiguration } = await import(
    "../lib/legal-content.ts"
  );
  const LegalDocument = loadComponent(
    "components/LegalDocument.tsx",
    "LegalDocument",
    {
      React,
      ...Object.fromEntries(
        [
          "Search",
          "Compass",
          "ChartNoAxesCombined",
          "Wallet",
          "Layers3",
          "Mail",
        ].map((name) => [name, icons[name]]),
      ),
      styles: { document: "document-owned" },
      PublicHomeLink: ({ children, ...props }) =>
        React.createElement("a", { ...props, href: "/" }, children),
      useState: React.useState,
      ContextLink: loadComponent("components/ContextLink.tsx", "ContextLink", {
        React,
        useState: React.useState,
        useEffect: React.useEffect,
        usePathname: () => "/help",
        useRouter: () => ({}),
        useSearchParams: () => new URLSearchParams(),
        Link: ({ children, ...props }) =>
          React.createElement("a", props, children),
      }),
      DocumentBack: loadComponent(
        "components/ContextLink.tsx",
        "DocumentBack",
        {
          React,
          useState: React.useState,
          useEffect: React.useEffect,
          usePathname: () => "/help",
          useSearchParams: () => new URLSearchParams(),

          Link: ({ children, ...props }) =>
            React.createElement("a", props, children),
        },
      ),
      documents,
      legalConfiguration,
      Link: ({ children, ...props }) =>
        React.createElement("a", props, children),
    },
  );
  for (const id of ["terms", "privacy", "risk", "methodology", "help"]) {
    const html = renderToStaticMarkup(
      React.createElement(LegalDocument, { id }),
    );
    for (const path of ["terms", "privacy", "risk", "methodology", "help"])
      assert.ok(html.includes(`href="/${path}"`));
    assert.ok(html.includes("<h1>"));
    assert.ok(html.includes("document-sections"));
    assert.doesNotMatch(html, /mobile-dock|desktop-nav/);
  }
});

test("decision overview renders real evidence, eight lenses and direct research paths", async () => {
  const { researchDecision, styles } = await import(
    "../lib/decision-research.ts"
  );
  const { openingAssessment } = await import("../lib/connected-product.ts");
  const bindings = {
    React,
    useMemo: React.useMemo,
    useState: React.useState,
    researchDecision,
    styles,
    openingAssessment,
    ...format,
    useResearchPreferences: () => ({
      preferences: { style: "Balanced", detail: "essential", horizon: "long" },
      setPreferences: () => {},
    }),
    Link: ({ children, ...props }) => React.createElement("a", props, children),
    ShieldCheck: empty,
    CalendarDays: empty,
    ArrowUpRight: empty,
  };
  const evidenceValue = loadComponent(
    "components/DecisionWorkspace.tsx",
    "evidenceValue",
    bindings,
  );
  const DecisionWorkspace = loadComponent(
    "components/DecisionWorkspace.tsx",
    "DecisionWorkspace",
    { ...bindings, evidenceValue },
  );
  const html = renderToStaticMarkup(
    React.createElement(DecisionWorkspace, {
      research: demoData.research.MSFT,
      onTab: () => {},
    }),
  );
  assert.match(html, /Investment evidence overview/);
  assert.match(html, /Evidence lenses/);
  assert.match(html, /Valuation/);
  assert.match(html, /Challenge the case/);
  assert.match(html, /href="\/methodology"/);
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
  const summary = renderToStaticMarkup(
    React.createElement(DecisionWorkspace, {
      research: demoData.research.MSFT,
      onTab: () => {},
      part: "summary",
    }),
  );
  const detail = renderToStaticMarkup(
    React.createElement(DecisionWorkspace, {
      research: demoData.research.MSFT,
      onTab: () => {},
      part: "detail",
    }),
  );
  assert.doesNotMatch(summary, /<svg|Evidence lenses|Supports the case/);
  assert.match(summary, /Valuation/);
  assert.match(detail, /Evidence lenses/);
  assert.doesNotMatch(detail, /decision-answer-grid/);
});

test("valuation tool withholds unsupported models rather than fabricating sensitivities", async () => {
  const engine = await import("../lib/decision-research.ts");
  const outlook = await import("../lib/outlook.ts");
  const ValuationMethods = loadComponent(
    "components/ValuationMethods.tsx",
    "ValuationMethods",
    { React, ...outlook, ...format },
  );
  const ValuationLab = loadComponent(
    "components/ValuationLab.tsx",
    "ValuationLab",
    {
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      ValuationMethods,
      SelectedValuation: empty,
      ...engine,
      ...format,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(ValuationLab, {
      research: { ...demoData.research.MSFT, facts: [], evidence: undefined },
    }),
  );
  assert.doesNotMatch(html, /Use the right model|model-notice/);
  assert.doesNotMatch(html, /type="range"|NaN|Infinity/);
});

test("authentication exposes the required sign-in, signup and recovery controls without fabricating investment results", () => {
  const PublicSample = loadComponent(
    "components/PublicLanding.tsx",
    "PublicSample",
    { React, Layers3, Scale, ShieldCheck, ChartNoAxesCombined },
  );
  const AuthLegalLinks = loadComponent(
    "components/AuthLegalLinks.tsx",
    "AuthLegalLinks",
    {
      React,
      useState: React.useState,
      useRef: React.useRef,
      useId: React.useId,
    },
  );
  for (const mode of ["login", "signup", "reset"]) {
    let i = 0;
    const values = [
      "",
      "",
      "",
      false,
      mode,
      true, // Remember-session checkbox precedes notice state.
      mode === "signup" ? "Confirm your email" : "",
      false,
      0,
      { google: false, x: false },
      "dark",
      "",
      false,
    ];
    const Login = loadComponent("components/Session.tsx", "Login", {
      React,
      Layers3,
      Sun,
      Moon,
      Scale,
      ChartNoAxesCombined,
      ArrowRight,
      useRouter: () => ({ replace: () => {} }),
      useEffect: () => {},
      useState: React.useState,
      useState: () => [values[i++], () => {}],
      Logo: () => React.createElement("span", null, "AURYN"),
      PublicSample,
      AuthLegalLinks,
    });
    const html = renderToStaticMarkup(
      React.createElement(Login, { initialError: "" }),
    );
    if (mode !== "reset") {
      assert.match(html, /Google sign-in is not enabled yet/);
      assert.match(html, /disabled=""/);
    }
    if (mode === "signup") assert.match(html, /Resend confirmation email/);
    assert.match(html, /name="email"/);
    if (mode !== "reset") assert.match(html, /name="password"/);
    assert.match(html, /href="\/"[^>]*aria-label="AURYN home"/);
    assert.doesNotMatch(html, /Close sign in and return to Auryn/);
    for (const href of ["/terms", "/privacy", "/risk", "/help"])
      assert.ok(html.includes(`href="${href}"`));
    if (mode === "login") {
      assert.match(html, /Remember me on this browser/);
      assert.match(html, /Forgot password/);
      assert.match(html, /Create an account/);
      assert.match(html, /Sign in<\/button>|Sign in<span/);
    } else {
      assert.match(html, /Back to sign in/);
      assert.doesNotMatch(html, /Remember me on this browser/);
    }
    if (mode === "reset") {
      assert.doesNotMatch(html, /name="password"|Continue with Google/);
      assert.match(html, /Send reset link/);
    }
    assert.doesNotMatch(html, /desktop-nav|mobile-dock|guaranteed returns/);
  }
});
test("the single settings page preserves account, membership and help", () => {
  const Settings = loadComponent("components/SupportingViews.tsx", "Settings", {
    React,
    useState: React.useState,
    useEffect: () => {},
    Radio: empty,
    Palette: empty,
    BookOpen: empty,
    UserRound: empty,
    useProduct: () => ({
      demo: false,
      workspace: { email: "reader@example.com" },
    }),
    Link: ({ children, scroll, ...props }) =>
      React.createElement("a", props, children),
    ArrowUpRight: empty,
    ArrowLeft: empty,
    ChevronRight: empty,
    Layers3: empty,
    Scale: empty,
    ShieldCheck: empty,
    ChartNoAxesCombined: empty,
    Bell: empty,
    LogOut: empty,
    PageHeading: empty,
    ResearchPreferenceControls: empty,
    DisplayPreferences: empty,
    SettingsExperience: loadComponent(
      "components/SettingsExperience.tsx",
      "SettingsExperience",
      {
        React,
        useResearchPreferences: () => ({
          preferences: { detail: "essential", horizon: "long" },
          setPreferences: () => {},
          disabled: false,
          error: null,
        }),
      },
    ),
    SettingsSignalPolicies: loadComponent(
      "components/SettingsExperience.tsx",
      "SettingsSignalPolicies",
      {
        React,
        useWorkspacePreferences: () => ({
          preferences: {
            hiddenSignals: [],
            maxLossPercent: null,
            cashReservePercent: null,
          },
          save: () => {},
          saving: false,
          ready: true,
          localOnly: false,
          error: null,
        }),
      },
    ),
  });
  const html = renderToStaticMarkup(React.createElement(Settings));
  assert.doesNotMatch(html, /href="\/(discover|research-lab|trading)"/);
  assert.match(html, /Sign-in &amp; security/);
  assert.match(html, /href="\/help"/);
  const password = html.match(
    /<details class="settings-password-change"><summary>Change password<\/summary>([\s\S]*?)<\/details>/,
  );
  assert.ok(password, "password change stays inside a closed disclosure");
  assert.match(password[1], /autocomplete="new-password"/i);
  assert.doesNotMatch(
    html.replace(password[0], ""),
    /autocomplete="new-password"/i,
  );
  assert.equal(
    (
      html.match(
        /<strong title="reader@example\.com">reader@example\.com<\/strong>/g,
      ) || []
    ).length,
    1,
  );
  assert.doesNotMatch(html, /hidden=""/);
  assert.match(html, /href="\/plans"/);
  assert.doesNotMatch(html, /<dialog/);
});

test("scenario presentation uses one shared scale and keeps current price outside the range when appropriate", async () => {
  const { valuationScale } = await import("../lib/research-summary.ts");
  const CaseRange = loadComponent("components/CaseRange.tsx", "CaseRange", {
    React,
    valuationScale,
    ...format,
  });
  const html = renderToStaticMarkup(
    React.createElement(CaseRange, {
      cases: [
        { name: "Bear", target: 10, change: -80 },
        { name: "Base", target: 20, change: -60 },
        { name: "Bull", target: 30, change: -40 },
      ],
      price: 50,
      currency: "USD",
    }),
  );
  assert.match(html, /Shared linear price scale/);
  assert.match(html, /Current/);
  assert.match(html, /\$50\.00/);
  assert.doesNotMatch(html, /scenario-bar|NaN|Infinity/);
});

test("change tracking stays invisible until there are actual observed changes", () => {
  const ResearchChanges = loadComponent(
    "components/ResearchChanges.tsx",
    "ResearchChanges",
    {
      React,
      useState: React.useState,
      useRef: React.useRef,
      useEffect: () => {},
      useState: React.useState,
      useProduct: () => ({ cache: new Map(), owner: "test", demo: undefined }),
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(ResearchChanges, { research: demoData.research.MSFT }),
  );
  assert.equal(html, "");
});

test("technical desk separates four evidence groups and formats missing data safely", async () => {
  const { reportAdvancedStudies } = await import("../lib/advanced-research.ts"),
    { reportProfessionalStudies } = await import(
      "../lib/professional-studies.ts"
    ),
    { reportExpandedStudies } = await import("../lib/technical-expanded.ts"),
    { reportPriceStudies } = await import("../lib/price-studies.ts"),
    { perspective } = await import("../lib/analysis.ts");
  const { reportTechnicalContext } = await import(
    "../lib/technical-context.ts"
  );
  const TechnicalDashboard = loadComponent(
    "components/TechnicalDashboard.tsx",
    "TechnicalDashboard",
    {
      React,
      useMemo: React.useMemo,
      useRef: React.useRef,
      reportTechnicalContext,
      reportAdvancedStudies,
      reportProfessionalStudies,
      reportExpandedStudies,
      reportPriceStudies,
      perspective,
      ...format,
      TechnicalLevels: () => null,
      TechnicalLevelMap: () => null,
      X: () => null,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(TechnicalDashboard, {
      research: demoData.research.MSFT,
    }),
  );
  for (const title of [
    "Trend",
    "Momentum",
    "Volatility &amp; range",
    "Participation",
    "Price reference map",
    "Custom anchors",
  ])
    assert.ok(html.includes(title), title);
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
});

test("shared settings exposes theme and accessibility without repeating accent headings", () => {
  const DisplayPreferences = loadComponent(
    "components/DisplayPreferences.tsx",
    "DisplayPreferences",
    {
      React,
      useProduct: () => ({
        themePreference: "dark",
        textSize: "large",
        reduceMotion: true,
      }),
      AppearanceControls: empty,
      ResearchModeSwitch: empty,
    },
  );
  const html = renderToStaticMarkup(React.createElement(DisplayPreferences));
  assert.match(html, /Make it yours/);
  assert.match(html, /aria-label="Appearance"/);
  assert.match(html, /aria-label="Text size"/);
  assert.match(
    html,
    /role="switch" aria-label="Reduce motion" aria-checked="true"/,
  );
  assert.match(html, /aria-pressed="true" class="active">Dark/);
});

test("portfolio ledger renders identity, value, return and edit as separate named cells", async () => {
  const { ledgerRows } = await import("../lib/portfolio-ledger.ts");
  const PortfolioLedger = loadComponent(
    "components/PortfolioLedger.tsx",
    "PortfolioLedger",
    {
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      ledgerRows,
      ...format,
      Link: ({ children, ...props }) =>
        React.createElement("a", props, children),
      SecurityLogo: empty,
      Wallet: empty,
      MoreHorizontal: empty,
    },
  );
  const p = {
    id: "1",
    symbol: "HIMS",
    quantity: 3700,
    cost: 34.4,
    currency: "USD",
    assetType: "stock",
  };
  const html = renderToStaticMarkup(
    React.createElement(PortfolioLedger, {
      positions: [p],
      allPositions: [p],
      quotes: {
        HIMS: {
          price: 28.39,
          stale: false,
          currency: "USD",
          asOf: "2026-10-19T15:00:00Z",
        },
      },
      companies: { HIMS: { name: "Hims & Hers Health" } },
      total: 1000000,
      earnings: new Set(),
      prefix: "",
      onEdit: () => {},
    }),
  );
  assert.match(html, /href="\/research\/HIMS"/);
  assert.match(html, /\$105,043.00/);
  assert.match(html, /Edit HIMS/);
  assert.match(html, /Concentration ≥10%/);
  assert.doesNotMatch(html, /Price current|NaN|Infinity|undefined/);
});
test("portfolio allocation chart combines duplicate holdings and discloses excluded pricing", async () => {
  const { portfolioChartData } = await import("../lib/portfolio-ledger.ts");
  const PortfolioCharts = loadComponent(
    "components/PortfolioCharts.tsx",
    "PortfolioCharts",
    {
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      portfolioChartData,
      ...format,
    },
  );
  const p = {
    id: "1",
    symbol: "A",
    quantity: 2,
    cost: 50,
    currency: "USD",
    assetType: "stock",
  };
  const html = renderToStaticMarkup(
    React.createElement(PortfolioCharts, {
      positions: [p, { ...p, id: "2", symbol: "B" }],
      quotes: { A: { price: 100, currency: "USD", stale: false } },
    }),
  );
  assert.match(html, /Allocation/);
  assert.match(html, /Gain \/ loss/);
  assert.match(html, /100.0%/);
  assert.match(html, /1 unpriced instruments excluded/);
  assert.doesNotMatch(html, /NaN|Infinity/);
});
test("portfolio gain-loss chart keeps losses signed and never presents a return history", async () => {
  const { portfolioChartData } = await import("../lib/portfolio-ledger.ts");
  const PortfolioCharts = loadComponent(
    "components/PortfolioCharts.tsx",
    "PortfolioCharts",
    {
      React,
      useMemo: React.useMemo,
      useState: () => ["returns", () => {}],
      portfolioChartData,
      ...format,
    },
  );
  const p = {
    id: "1",
    symbol: "A",
    quantity: 2,
    cost: 100,
    currency: "USD",
    assetType: "stock",
  };
  const html = renderToStaticMarkup(
    React.createElement(PortfolioCharts, {
      positions: [p],
      quotes: { A: { price: 50, currency: "USD", stale: false } },
    }),
  );
  assert.match(html, /\-\$100.00 unrealized/);
  assert.match(html, /class="loss"/);
  assert.match(html, /not daily performance or total returns/);
});

test("account equity displays debt separately without representing it as a losing holding", async () => {
  const { accountEquity } = await import("../lib/account-balances.ts");
  const AccountBalances = loadComponent(
    "components/AccountBalances.tsx",
    "AccountBalances",
    {
      React,
      styles: { root: "balance-root" },
      useState: React.useState,
      useEffect: React.useEffect,
      useProduct: () => ({ demo: false }),
      useResource: () => ({
        data: {
          balances: {
            margin_debt: 116312,
            managed_value: null,
            updated_at: "2026-10-19T16:00:00Z",
          },
        },
        error: "",
        refresh: () => {},
      }),
      accountEquity,
      ...format,
      preview: { balances: null },
      api: () => {
        throw Error("SSR must not save");
      },
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(AccountBalances, {
      assets: 800000,
      ready: true,
      missing: 1,
    }),
  );
  assert.match(html, /Net equity/);
  assert.match(html, /683,688/);
  assert.match(html, /116,312/);
  assert.match(html, /Managed portfolio not included/);
  assert.match(html, /Partial equity/);
});

test("public sample explains actual contribution levels without fictional observations or account requests", () => {
  const forbiddenRequest = () => {
    throw Error("A public guide must not load account or market data");
  };
  const PublicSample = loadComponent(
    "components/PublicLanding.tsx",
    "PublicSample",
    {
      React,
      Layers3,
      Scale,
      ShieldCheck,
      ChartNoAxesCombined,
      api: forbiddenRequest,
      authClient: forbiddenRequest,
    },
  );
  for (const compact of [false, true]) {
    const html = renderToStaticMarkup(
      React.createElement(PublicSample, { compact }),
    );
    assert.match(
      html,
      /aria-label="Illustrative product guide, not a live investment recommendation"/,
    );
    assert.match(html, /Business/);
    assert.match(html, /Value/);
    assert.match(html, /Risk/);
    assert.match(html, /Previous month closing zone/);
    assert.match(html, /Current month · forming/);
    for (const level of ["P0", "P1", "P2", "P3", "P4"])
      assert.ok(html.includes(level));
    assert.match(html, /Evidence first. Your judgment always/);
    assert.doesNotMatch(
      html,
      /Northstar|Revenue growth|FCF margin|\$\d|\+\d+(?:\.\d+)?%|guaranteed|buy now|api_key/i,
    );
  }
});

test("public product guide offers native expandable details and the real methodology route", () => {
  const ProductWalkthrough = loadComponent(
    "components/PublicLanding.tsx",
    "ProductWalkthrough",
    {
      React,
      ArrowRight,
      Link: ({ children, ...props }) =>
        React.createElement("a", props, children),
    },
  );
  const html = renderToStaticMarkup(React.createElement(ProductWalkthrough));
  assert.equal((html.match(/<details(?: |>|\n)/g) || []).length, 3);
  assert.equal((html.match(/<summary>/g) || []).length, 3);
  assert.equal((html.match(/<details open=""/g) || []).length, 1);
  assert.match(html, /href="\/methodology"/);
  assert.match(html, /id="product-guide"/);
  assert.doesNotMatch(html, /aria-pressed|role="tab"/);
});

test("monthly chart distinguishes unavailable warm-up data from ordinary 1x conditions", async () => {
  const { researchAccumulation, adaptiveSettledBars } = await import(
      "../lib/accumulation-policy-v4.ts"
    ),
    { evaluateAccumulation } = await import(
      "../lib/accumulation-evaluation.ts"
    );
  const colours = {
    0: "#d89a20",
    1: "#7d9db0",
    2: "#12a28b",
    3: "#71b337",
    4: "#ac68e5",
  };
  const Desk = loadComponent(
    "components/AccumulationDesk.tsx",
    "AccumulationDesk",
    {
      styles: {
        paceChartFirst: "paceChartFirst",
        paceReadings: "paceReadings",
      },
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      researchAccumulation,
      adaptiveSettledBars,
      evaluateAccumulation,
      ...format,
      colours,
      PriceChart: ({ candleColors }) =>
        React.createElement("span", {
          "data-zone-colours": JSON.stringify(candleColors),
        }),
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(Desk, { research: demoData.research.MSFT }),
  );
  assert.match(html, /No eligible signal/);
  assert.ok(html.includes(paceUnavailableColour));
  assert.notEqual(paceUnavailableColour, colours[1]);
  assert.match(html, /Cycle-relative/);
  assert.match(html, /confirmed/);
  assert.match(html, /forming/);
});

test("metric provenance links filings but never sends users to infrastructure API pages", () => {
  const Source = loadComponent("components/Ui.tsx", "Source", {
    React,
    ArrowUpRight: empty,
  });
  for (const href of [
    "https://eodhd.com/api/fundamentals/IREN.US",
    "https://eodhd.com/financial-apis",
    "https://twelvedata.com/docs",
  ])
    assert.equal(
      renderToStaticMarkup(React.createElement(Source, { href }, "Source 1")),
      "",
    );
  const html = renderToStaticMarkup(
    React.createElement(
      Source,
      { href: "https://www.sec.gov/Archives/edgar/data/1/" },
      "Filing",
    ),
  );
  assert.match(html, /sec.gov/);
  assert.match(html, /Filing/);
});

test("visual overview keeps the chart, scenarios, catalyst and risk visible without diagnostic expansion", async () => {
  const { researchBrief } = await import("../lib/research-brief.ts");
  const b = researchBrief(demoData.research.MSFT);
  const View = loadComponent(
    "components/DecisionOverview.tsx",
    "DecisionOverview",
    {
      React,
      useMemo: React.useMemo,
      researchBrief: () => b,
      ...format,
      PositionAwareResearch: empty,
      CaseRange: () =>
        React.createElement("div", { "data-scenarios": "visible" }),
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, {
      research: demoData.research.MSFT,
      onTab: () => {},
      chart: React.createElement("div", { "data-chart": "visible" }),
    }),
  );
  assert.doesNotMatch(html, /Completed-price studies/);
  const pro = renderToStaticMarkup(
    React.createElement(View, {
      research: demoData.research.MSFT,
      onTab: () => {},
      pro: true,
    }),
  );
  assert.match(pro, /Completed-price studies/);
  if (b.scenarioEligible) assert.match(html, /data-scenarios="visible"/);
  else assert.doesNotMatch(html, /data-scenarios="visible"/);
  assert.match(
    html,
    /AURYN scenarios|Analyst expectations|Fair value not established/,
  );
  assert.match(html, /data-chart="visible"/);
  assert.match(html, /Accumulation/);
  assert.match(html, /Next report/);
  assert.match(html, /Main risk/);
  assert.match(html, /Confirmed and forming monthly conditions/);
  assert.match(html, /Business in motion/);
  assert.match(html, /Reported annual periods/);
  assert.doesNotMatch(
    html,
    /Why this assessment|available metrics|decision-evidence-grid|research-brief-v2|T\d{2}:\d{2}:\d{2}/,
  );
});

test("analyst fallback presents actual consensus without invented low/high targets", async () => {
  const { consensusOutlook } = await import("../lib/outlook.ts");
  const r = JSON.parse(
    fs.readFileSync("tests/fixtures/iren-observed-20261019.json", "utf8"),
  );
  const View = loadComponent(
    "components/AnalystTargets.tsx",
    "AnalystTargets",
    { React, consensusOutlook, ...format, styles: { root: "targets" } },
  );
  const html = renderToStaticMarkup(React.createElement(View, { research: r }));
  r.quote.stale = true;
  const older = renderToStaticMarkup(
    React.createElement(View, { research: r }),
  );
  assert.match(older, /\$77\.81/);
  assert.match(older, /Versus older quote/);
  r.quote.price = null;
  const missing = renderToStaticMarkup(
    React.createElement(View, { research: r }),
  );
  assert.match(missing, /\$77\.81/);
  assert.match(missing, /Price comparison unavailable/);
  assert.match(html, /\$77\.81/);
  assert.match(html, /Wall Street consensus/);
  assert.doesNotMatch(html, /data-target=/);
  assert.doesNotMatch(html, /\$37\.00|\$139\.00|Bear|Bull/);
});

test("Advanced opens with a readable risk brief and keeps planning tools off the initial screen", async () => {
  const { reportAdvancedStudies, tradePlan } = await import(
      "../lib/advanced-research.ts"
    ),
    { planStress } = await import("../lib/professional-studies.ts");
  const Advanced = loadComponent(
    "components/AdvancedResearch.tsx",
    "AdvancedResearch",
    {
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      reportAdvancedStudies,
      tradePlan,
      planStress,
      ...format,
      AdvancedDashboard: () =>
        React.createElement(
          "section",
          { "data-risk-brief": "visible" },
          "Typical daily movement",
        ),
      ProfessionalContext: empty,
      MarketContext: () => {
        throw Error("Market must not load before selected");
      },
      HistoricalConditions: () => {
        throw Error("Study must not load before selected");
      },
      TradeReference: empty,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(Advanced, { research: demoData.research.MSFT }),
  );
  assert.match(html, /data-risk-brief="visible"/);
  assert.match(html, /Risk &amp; conditions/);
  assert.doesNotMatch(
    html,
    /href="#advanced|Assumed win probability|type="number"|DISCONNECT/,
  );
});
test("risk brief exposes dated actual measurements with explanations and no assumed success rate", async () => {
  const { riskBrief } = await import("../lib/risk-brief.ts");
  const Brief = loadComponent(
    "components/AdvancedRiskBrief.tsx",
    "AdvancedRiskBrief",
    { React, useMemo: React.useMemo, riskBrief, ...format },
  );
  const html = renderToStaticMarkup(
    React.createElement(Brief, { research: demoData.research.MSFT }),
  );
  assert.match(html, /Typical daily movement/);
  assert.match(html, /worst 5%/);
  assert.match(html, /Largest observed opening gap/);
  assert.doesNotMatch(html, /NaN|Infinity|50% win|probability forecast/);
});
test("overview does not ask users to resolve infrastructure inputs or replace business risk with data diagnostics", async () => {
  const { researchBrief } = await import("../lib/research-brief.ts"),
    b = researchBrief({
      ...demoData.research.MSFT,
      evidence: {
        ...demoData.research.MSFT.evidence,
        reportingCurrency: "USD",
        ownership: { outstanding: 100 },
        highlights: { MarketCapitalization: 1e12 },
      },
    });
  const View = loadComponent(
    "components/DecisionOverview.tsx",
    "DecisionOverview",
    {
      React,
      useMemo: React.useMemo,
      researchBrief: () => b,
      ...format,
      PositionAwareResearch: empty,
      CaseRange: empty,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, {
      research: demoData.research.MSFT,
      onTab: () => {},
    }),
  );
  assert.doesNotMatch(html, /Resolve conflicting inputs|Input conflict/);
  assert.match(html, /metric-sparkline/);
  assert.match(html, /What changes the case/);
  assert.match(html, /Calculation basis/);
});

test("weekly accumulation has its own history, date labels and no misleading monthly simulation", async () => {
  const { weeklyAccumulation } = await import("../lib/accumulation-weekly.ts");
  const { researchAccumulation, adaptiveSettledBars } = await import(
    "../lib/accumulation-policy-v4.ts"
  );
  const { evaluateAccumulation } = await import(
    "../lib/accumulation-evaluation.ts"
  );
  const colours = {
    0: "#d89a20",
    1: "#7d9db0",
    2: "#12a28b",
    3: "#71b337",
    4: "#ac68e5",
  };
  let state = 0;
  const View = loadComponent(
    "components/AccumulationDesk.tsx",
    "AccumulationDesk",
    {
      styles: {
        paceChartFirst: "paceChartFirst",
        paceReadings: "paceReadings",
      },
      React,
      useMemo: React.useMemo,
      useState: (initial) => React.useState(++state === 1 ? "weekly" : initial),
      weeklyAccumulation,
      researchAccumulation,
      adaptiveSettledBars,
      evaluateAccumulation,
      ...format,
      colours,
      PriceChart: empty,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, { research: demoData.research.MSFT }),
  );
  assert.match(html, /Weekly conditions/);
  assert.match(html, /Monthly model actions[\s\S]+data-model-actions/);
  assert.equal((html.match(/data-model-actions/g) ?? []).length, 1);
  assert.match(html, /Accumulation time horizon/);
  assert.match(html, /Previous week closing zone/);
  assert.match(html, /52 completed weeks/);
  assert.match(html, /historical simulation remains monthly only/);
  assert.doesNotMatch(
    html,
    /Test this policy on available history|Same deposits/,
  );
});

test("Business starts with reported durability charts and keeps missing annual values unplotted", async () => {
  const { businessHistory } = await import("../lib/business-history.ts");
  const View = loadComponent(
    "components/BusinessHistory.tsx",
    "BusinessHistory",
    { React, useMemo: React.useMemo, businessHistory, ...format },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, { research: demoData.research.MSFT }),
  );
  assert.match(html, /aria-label="Revenue history"/);
  assert.match(html, /aria-label="Cash after capex history"/);
  assert.match(html, /Annual reported evidence/);
  const foreign = structuredClone(demoData.research.MSFT);
  foreign.company.currency = "CNY";
  for (const fact of foreign.facts) {
    if (fact.unit === "USD") {
      fact.unit = "CNY";
      fact.currency = "CNY";
      if (fact.metric === "operatingCashFlow") fact.value = -30000000000;
    }
  }
  const annual = renderToStaticMarkup(
    React.createElement(View, { research: foreign }),
  );
  assert.match(annual, /<small>CNY<\/small>/);
  assert.match(annual, /data-negative="true"/);
  const texts = Array.from(
    annual.matchAll(/<text [^>]*?y="(\d+)"[^>]*>([^<]*)<\/text>/g),
  );
  assert.ok(texts.length >= 4);
  const bands = new Set(texts.map(([, y]) => y));
  assert.equal(
    bands.size,
    2,
    "Separate value and year rows for positive and negative bars",
  );
  for (const [, , text] of texts) assert.doesNotMatch(text, /CN¥|CNY/);
  const empty = renderToStaticMarkup(
    React.createElement(View, {
      research: { ...demoData.research.MSFT, facts: [] },
    }),
  );
  assert.equal(empty, "");
});

test("financial explorer presents selectable metrics and honest chart dates without adding paid data requests", async () => {
  const { financialMetricSeries } = await import(
      "../lib/financial-explorer.ts"
    ),
    { applicableMetrics } = await import("../lib/financial-catalog.ts");
  const View = loadComponent(
    "components/FinancialExplorer.tsx",
    "FinancialExplorer",
    {
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      useRef: React.useRef,
      financialMetricSeries,
      applicableMetrics,
      ...format,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, { research: demoData.research.MSFT }),
  );
  for (const label of [
    "Financial chart metric",
    "Financial metrics",
    "Financial chart style",
    "Reported observations",
    "SBC / revenue",
    "Revenue by reported period",
  ])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /NaN|Infinity|api_key|Download/);
});

test("overview leads with the forming DCA period and keeps the confirmed result separately labelled", async () => {
  const { researchBrief } = await import("../lib/research-brief.ts");
  const b = researchBrief(demoData.research.MSFT);
  b.accumulation = {
    ...b.accumulation,
    multiplier: 1,
    month: "2026-09",
    reason: "Confirmed baseline reason",
    forming: {
      month: "2026-10",
      date: "2026-10-22",
      close: 25.51,
      multiplier: 2,
      reason: "Current pullback reason",
    },
  };
  const View = loadComponent(
    "components/DecisionOverview.tsx",
    "DecisionOverview",
    {
      React,
      useMemo: React.useMemo,
      researchBrief: () => b,
      ...format,
      PositionAwareResearch: empty,
      CaseRange: empty,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, {
      research: demoData.research.MSFT,
      onTab: () => {},
    }),
  );
  const hero = html.match(
    /class="overview-multiplier"[\s\S]*?class="overview-zone-scale"/,
  )?.[0];
  assert.match(hero, /<strong>2×<\/strong>/);
  assert.match(hero, /2026-10 · forming/);
  assert.match(html, /Forming 2 times condition/);
  assert.match(html, /Current pullback reason/);
  assert.doesNotMatch(html, /Confirmed baseline reason/);
  assert.match(html, /Confirmed · 2026-09/);
  assert.match(html, /<b>1×<\/b>/);
  b.accumulation.forming = null;
  const closed = renderToStaticMarkup(
    React.createElement(View, {
      research: demoData.research.MSFT,
      onTab: () => {},
    }),
  );
  assert.match(closed, /2026-09 · confirmed/);
  assert.match(closed, /Confirmed baseline reason/);
});

test("technical accumulation keeps confirmed rationale while price bands use the forming window", () => {
  const confirmed = {
    multiplier: 1,
    month: "2026-09",
    date: "2026-09-30",
    close: 40.88,
    reason: "Confirmed baseline",
    risk: "Confirmed risk",
    buy2: 30,
    buy3: 20,
    buy4: 10,
  };
  const forming = {
    ...confirmed,
    multiplier: 2,
    month: "2026-10",
    date: "2026-10-22",
    reason: "Forming pullback",
    risk: "Current trend risk",
    buy2: 31,
  };
  const chosen = {
    confirmed,
    forming,
    history: [confirmed],
    reason: "Enough history",
  };
  const View = loadComponent(
    "components/AccumulationDesk.tsx",
    "AccumulationDesk",
    {
      styles: {
        paceChartFirst: "paceChartFirst",
        paceReadings: "paceReadings",
      },
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      researchAccumulation: () => chosen,
      adaptiveSettledBars: () => [],
      evaluateAccumulation: () => null,
      ...format,
      colours: {
        0: "#d89a20",
        1: "#7d9db0",
        2: "#12a28b",
        3: "#71b337",
        4: "#ac68e5",
      },
      PriceChart: ({ levels }) =>
        React.createElement("span", { "data-first-level": levels[0]?.price }),
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, { research: demoData.research.MSFT }),
  );
  assert.match(html, /Previous month closing zone P1 Sep 30, 2026/);
  assert.match(html, /Current month · forming/);
  assert.match(html, /forming P2 Oct 22, 2026/);
  assert.match(html, /Confirmed baseline/);

  assert.match(html, /1 of 1 eligible months/);
  // Current conditional levels use the forming window, not older confirmed thresholds.
  assert.match(html, /data-first-level="31"/);
});

test("News leads with company coverage before earnings and transaction records", () => {
  const View = loadComponent(
    "components/CompanyUpdates.tsx",
    "CompanyUpdates",
    {
      React,
      dateLabel: format.dateLabel,
      NewsAndFilings: ({ additionalEvidence }) =>
        React.createElement(
          "section",
          { "data-news": "first" },
          "Company headlines and filings",
          additionalEvidence,
        ),
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, {
      research: { retrievedAt: "2026-10-22", evidence: { earnings: [] } },
    }),
  );
  assert.match(html, /Reported activity/);
  assert.ok(
    html.indexOf('data-news="first"') < html.indexOf("Reported activity"),
  );
});

test("new Advanced dashboard exposes actual distributions and risk charts with no input forms or invented success rate", async () => {
  const { advancedDesk } = await import("../lib/research-desks.ts");
  const View = loadComponent(
    "components/AdvancedDashboard.tsx",
    "AdvancedDashboard",
    { React, useMemo: React.useMemo, advancedDesk, ...format },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, { research: demoData.research.MSFT }),
  );
  assert.match(html, /Historical drawdown from the running closing peak/);
  assert.match(html, /Daily return distribution/);
  assert.match(html, /Typical daily traded value/);
  assert.match(html, /Short- and long-term volatility/);
  assert.doesNotMatch(html, /NaN|Infinity|type="number"|win probability/);
});

test("stock context uses completed history and omits corporate facts for crypto", () => {
  const stockFactRows = loadComponent(
    "components/StockFacts.tsx",
    "stockFactRows",
    format,
  );
  const View = loadComponent("components/StockFacts.tsx", "StockFacts", {
    React,
    stockFactRows,
    styles: { region: "stock-facts", strip: "stock-facts-strip" },
    Help: ({ label, children }) =>
      React.createElement(
        "details",
        { "aria-label": `About ${label}` },
        React.createElement("summary", null, label),
        children,
      ),
  });
  const r = {
    ...demoData.research.MSFT,
    company: { ...demoData.research.MSFT.company, assetType: "crypto" },
    evidence: {
      updatedAt: "2026-01-01",
      highlights: { MarketCapitalization: 1000000 },
      multiples: { ForwardPE: 20 },
    },
  };
  const html = renderToStaticMarkup(
    React.createElement(View, { research: r, priceContext: true }),
  );
  assert.doesNotMatch(html, /Latest history close|Prior close/);
  assert.match(html, /closing range/);
  assert.match(html, /aria-label="About/);
  assert.doesNotMatch(
    html,
    /Market cap|Forward P\/E|Next reported earnings date|NaN|Infinity/,
  );
});

test("new operating expectations begins with explicit future inputs and never guesses a valuation", async () => {
  const { latestFinancialEvidence } = await import("../lib/analysis.ts");
  const { enterpriseExpectations, impliedOperatingMargin } = await import(
    "../lib/expectation-engine.ts"
  );
  const View = loadComponent(
    "components/ExpectationMap.tsx",
    "ExpectationMap",
    {
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      latestFinancialEvidence,
      enterpriseExpectations,
      impliedOperatingMargin,
      scenarioStartingValues,
      ...format,
      futureFields: [["growth", "Annual growth"]],
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, { research: demoData.research.MSFT }),
  );
  assert.match(html, /What must the business deliver/);
  assert.match(html, /Complete and reconcile the inputs/);
  assert.match(html, /These future assumptions are mine/);
  assert.doesNotMatch(html, /NaN|Infinity|Central assumption sensitivity/);
  const crypto = structuredClone(demoData.research.MSFT);
  crypto.company.assetType = "crypto";
  assert.match(
    renderToStaticMarkup(React.createElement(View, { research: crypto })),
    /does not fit crypto/,
  );
});

test("approved Home keeps account companies, real quotes and missing history separate from illustrative marketing", async () => {
  const { companyFeedPage, holdingAttention } = await import(
    "../lib/product-attention.ts"
  );
  const { relevantHoldingHeadlines } = await import("../lib/home-feed.ts");
  const quote = {
    price: 14.77,
    currency: "USD",
    changePct: -0.87,
    asOf: "2026-10-22T20:00:00Z",
    stale: true,
  };
  const workspace = {
    positions: [
      {
        id: "a",
        symbol: "SOFI",
        assetType: "stock",
        currency: "USD",
        quantity: 10,
        cost: 20,
      },
    ],
    watchlist: [],
  };
  const Home = loadComponent("components/HomeBriefing.tsx", "HomeBriefing", {
    DeviceBrief: () => null,
    DailyDesk: () => null,
    React,
    useMemo: React.useMemo,
    useState: React.useState,
    useProduct: () => ({
      workspace,
      displayName: "Anudeep",
      workspaceError: "",
    }),
    useResource: () => ({
      data: null,
      error: "History unavailable",
      loading: false,
    }),
    companyFeedPage,
    holdingAttention,
    relevantHoldingHeadlines,
    ...format,
    Link: ({ children, ...p }) => React.createElement("a", p, children),
    SecurityLogo: empty,
    Notice: ({ children }) => React.createElement("p", null, children),
    ArrowUpRight: empty,
    CalendarDays: empty,
    ArrowRight: empty,
    Search: empty,
  });
  const html = renderToStaticMarkup(
    React.createElement(Home, {
      quotes: { SOFI: { quote, company: { name: "SoFi Technologies" } } },
    }),
  );
  assert.match(html, /Anudeep/);
  assert.match(html, /\$14\.77/);
  assert.match(html, /Exposure to revisit/);
  assert.match(html, /Next on your calendar/);
  assert.match(html, /Latest company news/);
  assert.match(html, /could not be checked/);
  assert.match(html, /Last available/);
  assert.doesNotMatch(
    html,
    /S&amp;P|Example Company|NaN|Infinity|portfolio total/i,
  );
});

test("approved Home renders an honest empty account without fabricated companies or event dates", async () => {
  const { companyFeedPage, holdingAttention } = await import(
    "../lib/product-attention.ts"
  );
  const { relevantHoldingHeadlines } = await import("../lib/home-feed.ts");
  const Home = loadComponent("components/HomeBriefing.tsx", "HomeBriefing", {
    DeviceBrief: () => null,
    DailyDesk: () => null,
    React,
    useMemo: React.useMemo,
    useState: React.useState,
    useProduct: () => ({ workspace: { positions: [], watchlist: [] } }),
    useResource: () => ({ data: null, error: "", loading: false }),
    companyFeedPage,
    holdingAttention,
    relevantHoldingHeadlines,
    ...format,
    Link: ({ children, ...p }) => React.createElement("a", p, children),
    SecurityLogo: empty,
    Notice: empty,
    ArrowUpRight: empty,
    CalendarDays: empty,
    ArrowRight: empty,
    Search: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Home, { quotes: {} }));
  assert.match(html, /Find your first company/);
  assert.doesNotMatch(html, /NOW|HIMS|SOFI|Anudeep|NaN|Infinity/);
});

test("analyst range requires both ordered reported bounds and never manufactures bear/bull valuations", async () => {
  const { consensusOutlook } = await import("../lib/outlook.ts");
  const r = JSON.parse(
    fs.readFileSync("tests/fixtures/iren-observed-20261019.json", "utf8"),
  );
  r.evidence.consensus = {
    ...r.evidence.consensus,
    target: 100,
    low: 50,
    high: 150,
  };
  r.evidence.updatedAt = r.retrievedAt;
  const c = consensusOutlook(r);
  assert.equal(c.low, 50);
  assert.equal(c.high, 150);
  const View = loadComponent(
    "components/AnalystTargets.tsx",
    "AnalystTargets",
    { React, consensusOutlook, ...format, styles: { root: "targets" } },
  );
  const html = renderToStaticMarkup(React.createElement(View, { research: r }));
  assert.match(html, /\$50\.00/);
  assert.match(html, /\$150\.00/);
  assert.match(
    html,
    /data-target="Low"[\s\S]*data-target="Consensus"[\s\S]*data-target="High"/,
  );
  assert.doesNotMatch(html, /Analyst low · consensus · high/);
  assert.match(html, /Wall Street consensus/);
  assert.doesNotMatch(html, /Bear scenario|Base scenario|Bull scenario/);
  r.evidence.consensus.low = 110;
  const invalid = consensusOutlook(r);
  assert.equal(invalid.low, undefined);
  assert.equal(invalid.high, undefined);
  assert.equal(invalid.target, 100);
  delete r.evidence.consensus.low;
  assert.equal(consensusOutlook(r).low, undefined);
});

test("price-risk cases render historical percentiles separately from earnings and analyst targets", async () => {
  const { priceRiskScenarios } = await import("../lib/price-risk-scenarios.ts");
  const research = demoData.research.MSFT,
    s = priceRiskScenarios(research);
  assert.equal(s.available, true);
  const CaseRange = loadComponent("components/CaseRange.tsx", "CaseRange", {
    React,
    ...format,
    valuationScale: (await import("../lib/research-summary.ts")).valuationScale,
  });
  const PriceRiskCases = loadComponent(
    "components/PriceRiskCases.tsx",
    "PriceRiskCases",
    {
      ScenarioSensitivity: loadComponent(
        "components/ScenarioSensitivity.tsx",
        "ScenarioSensitivity",
        { React, useId: React.useId, scenarioGeometry },
      ),
      React,
      useState: React.useState,
      ArrowDownRight,
      ArrowUpRight,
      Minus,
      ...format,
      valuationScale: (await import("../lib/research-summary.ts"))
        .valuationScale,
      styles: { cases: "historical-cases" },
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(PriceRiskCases, { scenarios: s, compact: true }),
  );
  for (const term of [
    "10th percentile",
    "Historical midpoint",
    "90th percentile",
    "Historical price-risk cases",
    "not fair value",
    "historical windows",
  ])
    assert.ok(html.includes(term), term);
  assert.doesNotMatch(
    html,
    /Wall Street consensus|Analyst expectations|NaN|Infinity/,
  );
  const full = renderToStaticMarkup(
    React.createElement(PriceRiskCases, { scenarios: s, compact: false }),
  );
  assert.match(full, /Historical price-risk cases/);
  assert.doesNotMatch(full, /Bear|Bull|aria-pressed/);
  assert.doesNotMatch(full, /Shared vertical price scale/);
  assert.equal((full.match(/<article /g) ?? []).length, 3);
  assert.match(full, /Reference/);
  assert.match(full, /not forecasts or fair value/);
  for (const targets of [
    [110, 120, 140],
    [60, 80, 90],
    [100, 100, 100],
  ]) {
    const sample = {
      ...s,
      reference: 100,
      cases: s.cases.map((c, i) => ({
        ...c,
        target: targets[i],
        change: targets[i] - 100,
      })),
    };
    const output = renderToStaticMarkup(
      React.createElement(PriceRiskCases, { scenarios: sample }),
    );
    for (const target of targets)
      assert.ok(output.includes(format.amount(target, s.currency)));
    assert.ok(output.includes(format.amount(100, s.currency)));
    assert.equal((output.match(/<article /g) ?? []).length, 3);
    assert.doesNotMatch(output, /NaN|Infinity/);
  }

  const { researchBrief } = await import("../lib/research-brief.ts");
  const brief = researchBrief(research);
  brief.scenarioEligible = false;
  brief.scenario = null;
  const View = loadComponent(
    "components/DecisionOverview.tsx",
    "DecisionOverview",
    {
      React,
      useMemo: React.useMemo,
      researchBrief: () => brief,
      ...format,
      PositionAwareResearch: empty,
      CaseRange,
      PriceRiskCases,
    },
  );
  const whole = renderToStaticMarkup(
    React.createElement(View, { research, onTab: () => {} }),
  );
  assert.match(whole, /Historical price-risk cases/);
  assert.doesNotMatch(whole, /Wall Street consensus|Analyst expectations/);
});

test("shared scenario surface keeps conditional horizons visible and all views use it", () => {
  const d = {
    valuation: {
      label: "Cash-flow valuation",
      basis: "cash-flow",
      bear: 80,
      base: 105,
      bull: 140,
      end: null,
      assumptions: "Model assumptions",
    },
    reference: { price: 100, currency: "USD", asOf: "2026-10-19" },
    period: "2026-06-30",
  };
  const Selected = loadComponent(
    "components/SelectedValuation.tsx",
    "SelectedValuation",
    {
      React,
      useMemo: React.useMemo,
      useSyncExternalStore: React.useSyncExternalStore,
      subscribe: () => () => {},
      selectedEnds: new Map(),
      listeners: new Set(),
      aurynDecision: () => ({ ...d, publishedValuation: d.valuation }),
      researchOutlook: () => ({
        available: false,
        reason: "Matching dated cash/debt evidence is required.",
      }),
      ShieldAlert,
      Scale,
      Sparkles,
      Info,
      ...format,
      s: experience,
    },
  );
  const render = () =>
    renderToStaticMarkup(
      React.createElement(Selected, { research: demoData.research.MSFT }),
    );
  let html = render();
  assert.match(html, /Bear model value/);
  assert.match(html, /Base model value/);
  assert.match(html, /Bull model value/);
  assert.match(html, /ten-year cash-flow/);
  assert.equal((html.match(/data-case=/g) || []).length, 3);
  d.valuation = { ...d.valuation, basis: "earnings", end: "2029-12-31" };
  html = render();
  assert.match(html, /Bear scenario/);
  assert.match(html, /2029/);
  assert.match(html, /not independent fair value/);
  d.valuation = null;
  html = render();
  assert.match(html, /Inputs needed/);
  assert.match(html, /Matching dated cash\/debt evidence is required/);
  assert.equal((html.match(/data-case=/g) || []).length, 3);
  assert.equal((html.match(/target not calculated/g) || []).length, 3);
  assert.doesNotMatch(html, /\$0\.00/);
  for (const file of ["ValueStudio", "CleanResearchOverview"]) {
    const actual = fs.readFileSync(`components/${file}.tsx`, "utf8");
    assert.equal(
      (actual.match(/<ScenarioStrip\s+research=\{r\}/g) || []).length,
      1,
    );
    assert.match(actual, /equityScenarioDisplay\(r,/);
  }
  assert.doesNotMatch(
    fs.readFileSync("components/TargetsEstimates.tsx", "utf8"),
    /<ScenarioStrip|<SelectedValuation/,
  );
  // Owner request, 10 Nov 2026: Overview shows bear/base/bull once, beside the
  // call in the plain-words panel, which reads the same shared cases.
  const overview = fs.readFileSync("components/IntegratedResearch.tsx", "utf8");
  assert.match(overview, /<StockPillars research=\{r\} decision=\{d\} \/>/);
  assert.doesNotMatch(overview, /<SelectedValuation/);
});

test("Home exposes complete matching-news count and expands past three companies without additional feed requests", async () => {
  const { companyFeedPage, holdingAttention } = await import(
    "../lib/product-attention.ts"
  );
  const { relevantHoldingHeadlines } = await import("../lib/home-feed.ts");
  const symbols = ["SOFI", "HIMS", "IREN", "NOW"];
  const workspace = {
    positions: symbols.map((symbol, i) => ({
      id: symbol,
      symbol,
      quantity: 10 + i,
      cost: 10,
      currency: "USD",
      assetType: "stock",
    })),
    watchlist: [],
  };
  const quotes = Object.fromEntries(
    symbols.map((symbol) => [
      symbol,
      {
        company: { name: symbol },
        quote: {
          price: 20,
          currency: "USD",
          changePct: 1,
          asOf: "2026-10-22T20:00:00Z",
          stale: true,
        },
      },
    ]),
  );
  const items = symbols.map((symbol) => ({
    symbol,
    date: new Date().toISOString().slice(0, 10),
    title: `$${symbol} announced a company update`,
    url: `https://example.com/${symbol}`,
  }));
  for (const expanded of [false, true]) {
    let state = 0;
    const keys = [];
    const Home = loadComponent("components/HomeBriefing.tsx", "HomeBriefing", {
      DeviceBrief: () => null,
      DailyDesk: () => null,
      React,
      useMemo: React.useMemo,
      useState: (v) => [state++ === 1 ? expanded : v, () => {}],
      useProduct: () => ({ workspace }),
      useResource: (key) => {
        keys.push(key);
        return {
          data: key?.includes("kind=news") ? { news: items, issues: [] } : null,
          loading: false,
          error: "",
        };
      },
      companyFeedPage,
      holdingAttention,
      relevantHoldingHeadlines,
      ...format,
      Link: ({ children, ...p }) => React.createElement("a", p, children),
      SecurityLogo: empty,
      Notice: empty,
      ArrowUpRight: empty,
      CalendarDays: empty,
      ArrowRight: empty,
      Search: empty,
    });
    const html = renderToStaticMarkup(React.createElement(Home, { quotes }));
    assert.match(html, /4 matching headlines/);
    assert.match(html, /4 companies/);
    assert.equal(
      (html.match(/class="briefing-news-story"/g) || []).length,
      expanded ? 4 : 3,
    );
    assert.match(html, expanded ? /Show highlights/ : /View all 4 updates/);
    assert.equal(keys.filter((k) => k?.includes("kind=news")).length, 1);
  }
});

test("adaptive Home keeps missing moves neutral, shares current contributor data and makes no chart requests", async () => {
  const { companyFeedPage, holdingAttention } = await import(
    "../lib/product-attention.ts"
  );
  const { relevantHoldingHeadlines } = await import("../lib/home-feed.ts");
  const workspace = {
    positions: [
      {
        id: "one",
        symbol: "ONE",
        assetType: "stock",
        currency: "USD",
        quantity: 10,
        cost: 10,
      },
    ],
    watchlist: [],
  };
  const keys = [];
  const Home = loadComponent("components/HomeBriefing.tsx", "HomeBriefing", {
    DeviceBrief: () => null,
    DailyDesk: () => null,
    React,
    useMemo: React.useMemo,
    useState: React.useState,
    useProduct: () => ({ workspace, displayName: "Anudeep" }),
    useResource: (key) => {
      keys.push(key);
      return { data: null, error: "", loading: false };
    },
    companyFeedPage,
    holdingAttention,
    relevantHoldingHeadlines,
    ...format,
    Link: ({ children, ...p }) => React.createElement("a", p, children),
    SecurityLogo: empty,
    Notice: empty,
    ArrowUpRight: empty,
    CalendarDays: empty,
    ArrowRight: empty,
  });
  const quotes = {
    ONE: {
      company: { name: "One company" },
      quote: {
        price: 20,
        currency: "USD",
        changePct: null,
        asOf: new Date().toISOString(),
        stale: false,
      },
    },
  };
  let html = renderToStaticMarkup(React.createElement(Home, { quotes }));
  assert.match(html, /Good (morning|afternoon|evening), Anudeep/);
  assert.match(html, /Your companies. Your exposure/);
  assert.match(html, /Quotes updating/);
  assert.match(
    html,
    /data-direction="neutral" class="neutral">Change unavailable/,
  );
  assert.doesNotMatch(html, /0 up · 0 down|Largest estimated session impact/);
  assert.equal(keys.filter((k) => k?.includes("chart/")).length, 0);
  quotes.ONE.quote.changePct = 25;
  html = renderToStaticMarkup(React.createElement(Home, { quotes }));
  assert.match(html, /\$40(?:\.00)?/);
  assert.match(html, /Session contributors/);
  assert.doesNotMatch(html, /Change unavailable/);
  quotes.ONE.quote.changePct = 100;
  html = renderToStaticMarkup(React.createElement(Home, { quotes }));
  assert.match(html, /Change unavailable/);
  assert.doesNotMatch(html, /Largest estimated session impact/);
});

test("Overview renders the actual analyst range beside separately labelled AURYN scenarios", async () => {
  const { consensusOutlook } = await import("../lib/outlook.ts");
  const { researchBrief } = await import("../lib/research-brief.ts");
  const r = {
    ...demoData.research.MSFT,
    evidence: {
      ...demoData.research.MSFT.evidence,
      updatedAt: demoData.research.MSFT.retrievedAt,
      consensus: { target: 100, low: 80, high: 120 },
    },
  };
  const AnalystTargets = loadComponent(
    "components/AnalystTargets.tsx",
    "AnalystTargets",
    { React, consensusOutlook, ...format, styles: { root: "targets" } },
  );
  const View = loadComponent(
    "components/DecisionOverview.tsx",
    "DecisionOverview",
    {
      React,
      useMemo: React.useMemo,
      researchBrief,
      ...format,
      AnalystTargets,
      PositionAwareResearch: empty,
      CaseRange: empty,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, { research: r, onTab: () => {} }),
  );
  assert.match(html, /Wall Street consensus/);
  assert.match(html, /\$80\.00/);
  assert.match(html, /\$100\.00/);
  assert.match(html, /\$120\.00/);
  assert.match(html, /AURYN scenarios/);
  assert.match(
    html,
    /data-target="Low"[\s\S]*data-target="Consensus"[\s\S]*data-target="High"/,
  );
  assert.doesNotMatch(html, /Analyst low · consensus · high/);
});

test("Home has a compact evidence pulse without a large decorative hero", async () => {
  const { companyFeedPage, holdingAttention } = await import(
    "../lib/product-attention.ts"
  );
  const { relevantHoldingHeadlines } = await import("../lib/home-feed.ts");
  const Home = loadComponent("components/HomeBriefing.tsx", "HomeBriefing", {
    DeviceBrief: () => null,
    DailyDesk: () => null,
    React,
    useMemo: React.useMemo,
    useState: React.useState,
    useProduct: () => ({ workspace: { positions: [], watchlist: [] } }),
    useResource: () => ({ data: null, error: "", loading: false }),
    companyFeedPage,
    holdingAttention,
    relevantHoldingHeadlines,
    ...format,
    Link: ({ children, ...p }) => React.createElement("a", p, children),
    SecurityLogo: empty,
    Notice: empty,
    ArrowUpRight: empty,
    CalendarDays: empty,
    ArrowRight: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Home, { quotes: {} }));
  assert.match(html, /Find your first company/);
  assert.doesNotMatch(html, /class="briefing-hero"/);
  assert.match(html, /Your next idea starts with understanding/);
  assert.match(html, /Business.*Value.*Risk.*Pace/);
  assert.match(html, /YOUR AURYN BRIEF/);
});
test("stock header dates market facts and withholds mismatched currency or undated values", () => {
  const stockFactRows = loadComponent(
    "components/StockFacts.tsx",
    "stockFactRows",
    format,
  );
  const View = loadComponent("components/StockFacts.tsx", "StockFacts", {
    React,
    stockFactRows,
    styles: { region: "stock-facts", strip: "stock-facts-strip" },
    Help: ({ label, children }) =>
      React.createElement(
        "details",
        { "aria-label": `About ${label}` },
        React.createElement("summary", null, label),
        children,
      ),
  });
  const r = {
    ...demoData.research.MSFT,
    priceObservedAt: "2026-11-05T12:00:00Z",
    company: { ...demoData.research.MSFT.company, currency: "USD" },
    quote: { ...demoData.research.MSFT.quote, currency: "USD" },
    evidence: {
      updatedAt: "2026-11-04",
      highlights: { MarketCapitalization: 1000000 },
    },
  };
  const render = () =>
    renderToStaticMarkup(React.createElement(View, { research: r }));
  assert.match(render(), /Market cap/);
  assert.match(render(), /Dataset updated/);
  assert.match(render(), new RegExp(format.dateLabel("2026-11-04")));
  r.company.currency = "EUR";
  assert.doesNotMatch(render(), /Market cap/);
  r.company.currency = "USD";
  r.evidence.updatedAt = null;
  assert.doesNotMatch(render(), /Market cap|NaN|Infinity/);
  r.history = [];
  r.facts = [];
  assert.equal(render(), "");
});

test("scenario change without a reference quote is neutral rather than a zero percent gain", async () => {
  const { valuationScale } = await import("../lib/research-summary.ts");
  const Range = loadComponent("components/CaseRange.tsx", "CaseRange", {
    React,
    valuationScale,
    ...format,
  });
  const html = renderToStaticMarkup(
    React.createElement(Range, {
      cases: [{ name: "Base", target: 120, change: null }],
      price: null,
      currency: "USD",
    }),
  );
  assert.doesNotMatch(html, /class="[^"]*positive|0\.0%/);
  assert.match(html, /Reference price needed/);
});

test("Pace help opens a labelled portal dialog and clears state when native close fires", () => {
  let open = false,
    modalCalls = 0,
    closeCalls = 0,
    focusCalls = 0,
    refIndex = 0;
  let effect;
  const nativeDialog = {
    showModal: () => modalCalls++,
    close: () => closeCalls++,
  };
  const opener = {
    focus: (options) => {
      assert.deepEqual(options, { preventScroll: true });
      focusCalls++;
    },
  };
  const body = {};
  const Help = loadComponent("components/Ui.tsx", "Help", {
    React,
    styles: {},
    Info: empty,
    X: empty,
    useRef: () => ({ current: refIndex++ % 2 === 0 ? nativeDialog : opener }),
    useId: () => "pace-explanation",
    useState: () => [
      open,
      (value) => {
        open = value;
      },
    ],
    useEffect: (callback) => {
      effect = callback;
    },
    createPortal: (child, target) => {
      assert.equal(target, body);
      return child;
    },
    document: { body },
  });
  const render = () =>
    Help({
      label: "How AURYN Accumulation Pace works",
      children: React.createElement(
        "p",
        null,
        "Completed readings guide the action.",
      ),
    });
  let tree = render();
  const trigger = tree.props.children[0];
  assert.equal(trigger.props["aria-haspopup"], "dialog");
  assert.equal(
    trigger.props["aria-label"],
    "About How AURYN Accumulation Pace works",
  );
  assert.equal(tree.props.children[1], false);
  trigger.props.onClick();
  tree = render();
  effect();
  const dialog = tree.props.children[1];
  assert.equal(modalCalls, 1);
  assert.equal(dialog.type, "dialog");
  assert.equal(dialog.props["aria-labelledby"], "pace-explanation");
  assert.equal(tree.props.children[0].props["aria-expanded"], true);
  const close = dialog.props.children[0].props.children.find(
    (child) => child.props["aria-label"] === "Close explanation",
  );
  close.props.onClick();
  assert.equal(closeCalls, 1);
  // Native Escape also dispatches close; the component must then unmount the portal.
  dialog.props.onClose();
  assert.equal(focusCalls, 1);
  assert.equal(render().props.children[1], false);
});

test("Pace instrument renders the shared dialog trigger without an inline help paragraph", () => {
  const html = renderToStaticMarkup(
    React.createElement(PaceInstrument, { publicGuide: true }),
  );
  assert.match(html, /aria-label="About How AURYN Accumulation Pace works"/);
  assert.match(html, /aria-haspopup="dialog"/);
  assert.doesNotMatch(html, /<dialog/);
});

test("price expectations can open directly with all three controls for advanced users", async () => {
  const tools = await import("../lib/decision-tools.ts");
  const listing = await import("../lib/listing-reconciliation.ts");
  const targets = await import("../lib/targets-estimates.ts");
  const scope = {
    React,
    useMemo: React.useMemo,
    useState: React.useState,
    ...tools,
    ...listing,
    ...targets,
    ...format,
    Help: empty,
    Link: empty,
    s: experience,
  };
  const Insights = loadComponent(
    "components/DecisionInsights.tsx",
    "Insights",
    scope,
  );
  const View = loadComponent(
    "components/DecisionInsights.tsx",
    "DecisionInsights",
    { React, Insights },
  );
  const r = structuredClone(demoData.research.MSFT);
  r.quote = { ...r.quote, price: 100, asOf: r.retrievedAt, stale: false };
  const html = renderToStaticMarkup(
    React.createElement(View, {
      research: r,
      now: Date.parse(r.retrievedAt),
      initialTab: 1,
    }),
  );
  assert.match(html, /Future P\/E assumption/);
  assert.match(html, /Desired annual price return/);
  assert.match(html, /Required EPS at this horizon/);
});

test("missing analyst ratings collapse to one coverage message without empty metric cards", () => {
  const View = loadComponent(
    "components/AnalystRatings.tsx",
    "AnalystRatings",
    {
      React,
      ...format,
      consensusOutlook: () => null,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, {
      research: {
        retrievedAt: "2026-11-08T12:00:00Z",
        evidence: {},
        quote: { currency: "USD" },
      },
      hideConsensus: true,
    }),
  );
  assert.match(html, /Rating coverage/);
  assert.doesNotMatch(
    html,
    /Published rating score|Reported recommendations|Recommendation distribution/,
  );
});

test("a measured zero analyst rating is retained rather than treated as missing coverage", () => {
  const View = loadComponent(
    "components/AnalystRatings.tsx",
    "AnalystRatings",
    {
      React,
      ...format,
      consensusOutlook: () => null,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, {
      research: {
        retrievedAt: "2026-11-08T12:00:00Z",
        evidence: {
          consensus: {
            rating: 0,
            strongBuy: 0,
            buy: 0,
            hold: 0,
            sell: 0,
            strongSell: 0,
          },
        },
        quote: { currency: "USD" },
      },
      hideConsensus: true,
    }),
  );
  assert.match(html, /Published rating score/);
  assert.match(html, /0\.00/);
  assert.doesNotMatch(html, /Rating coverage/);
});

test("embedded price question uses native labelled controls and compares only positive same-period EPS", async () => {
  const tools = await import("../lib/decision-tools.ts");
  const listing = await import("../lib/listing-reconciliation.ts");
  const targets = await import("../lib/targets-estimates.ts");
  const scope = {
    React,
    useMemo: React.useMemo,
    useState: React.useState,
    ...tools,
    ...listing,
    ...targets,
    ...format,
    Help: empty,
    Link: empty,
    s: experience,
  };
  const Insights = loadComponent(
    "components/DecisionInsights.tsx",
    "Insights",
    scope,
  );
  const View = loadComponent(
    "components/DecisionInsights.tsx",
    "DecisionInsights",
    { React, Insights },
  );
  const r = structuredClone(demoData.research.MSFT);
  r.evidence = {
    ...r.evidence,
    updatedAt: r.retrievedAt,
    reportingCurrency: "USD",
    estimates: [
      {
        date: "2027-12-31",
        period: "FY2027",
        frequency: "annual",
        currency: "USD",
        eps: 20,
        epsLow: 18,
        epsHigh: 22,
        revenue: null,
        analysts: 12,
      },
    ],
  };
  const render = () =>
    renderToStaticMarkup(
      React.createElement(View, {
        research: r,
        now: Date.parse(r.retrievedAt),
        initialTab: 1,
        embedded: true,
      }),
    );
  let html = render();
  assert.match(html, /What the price needs/);
  assert.match(html, /aria-label="Future P\/E assumption"/);
  assert.match(html, /aria-label="Desired annual price return \(%\)"/);
  assert.match(html, /aria-label="Horizon"/);
  assert.match(html, /Analysts expect/);
  r.evidence.estimates[0].eps = -1;
  html = render();
  assert.doesNotMatch(html, /Analysts expect/);
  assert.match(html, /Price needs/);
});

test("funded scenario workbench preserves case inputs without repeating uncalculated results", async () => {
  const { modelCoverage } = await import("../lib/research-depth.ts");
  const { fundedScenario, impliedFundedMultiple } = await import(
    "../lib/funded-scenarios.ts"
  );
  const View = loadComponent(
    "components/FundedScenarios.tsx",
    "FundedScenarios",
    {
      React,
      useState: React.useState,
      scenarioStartingValues,
      modelCoverage,
      fundedScenario,
      impliedFundedMultiple,
      styles: { workbench: "funded", confirm: "confirm" },
      sharedFields: [
        ["startRevenue", "Annual revenue"],
        ["shares", "Current shares"],
      ],
      caseFields: [["terminalRevenue", "Terminal revenue"]],
      names: ["Bear", "Base", "Bull"],
      ...format,
    },
  );
  const html = renderToStaticMarkup(
    React.createElement(View, { research: demoData.research.MSFT }),
  );
  for (const name of ["Bear", "Base", "Bull"])
    assert.match(html, new RegExp(name));
  assert.match(html, /not probabilities or validated forecasts/);
  assert.match(html, /I reconciled the reporting currency/);
  assert.doesNotMatch(html, /data-case="(?:Bear|Base|Bull)"/);
  assert.doesNotMatch(html, /NaN|Infinity|Terminal equity \/ share/);
});

test("both scenario modes withhold generic valuations for every specialized financial family", async () => {
  const { modelCoverage } = await import("../lib/research-depth.ts");
  const { fundedScenario, impliedFundedMultiple } = await import(
    "../lib/funded-scenarios.ts"
  );
  const { enterpriseExpectations, impliedOperatingMargin } = await import(
    "../lib/expectation-engine.ts"
  );
  const bindings = {
    React,
    useState: React.useState,
    scenarioStartingValues,
    modelCoverage,
    fundedScenario,
    impliedFundedMultiple,
    enterpriseExpectations,
    impliedOperatingMargin,
    styles: { workbench: "funded", confirm: "confirm" },
    sharedFields: [],
    caseFields: [],
    futureFields: [],
    names: ["Bear", "Base", "Bull"],
    ...format,
  };
  const Funded = loadComponent(
    "components/FundedScenarios.tsx",
    "FundedScenarios",
    bindings,
  );
  const Operating = loadComponent(
    "components/ExpectationMap.tsx",
    "ExpectationMap",
    bindings,
  );
  for (const [sector, industry, family] of [
    ["Financial Services", "Insurance - Property & Casualty", "insurance"],
    ["Financial Services", "Asset Management", "specialized-financial"],
    ["Real Estate", "Real Estate Services", "real-estate"],
    ["Financial Services", "Banks - Regional", "financial"],
  ]) {
    const r = structuredClone(demoData.research.MSFT);
    r.company.symbol = "EXAMPLE";
    r.company.sector = sector;
    r.evidence = {
      ...r.evidence,
      profile: { ...r.evidence?.profile, sector, industry },
    };
    assert.equal(
      modelCoverage(r.company.symbol, "stock", { sector, industry }).family,
      family,
    );
    for (const View of [Funded, Operating]) {
      const html = renderToStaticMarkup(
        React.createElement(View, { research: r }),
      );
      assert.match(html, /capital model/, family);
      assert.doesNotMatch(
        html,
        /data-case=|Specify the economics|Build and inspect/,
      );
    }
  }
});

test("unsupported frontier scenarios offer an entitlement-gated funding workbench rather than invented targets", () => {
  let opened = false,
    allowed = false;
  const recovery = {
    kind: "funded-assumptions",
    title: "Model deployment and financing",
    detail: "Enter sourced capacity, capex and financing assumptions.",
  };
  const Selected = loadComponent(
    "components/SelectedValuation.tsx",
    "SelectedValuation",
    {
      React,
      useMemo: React.useMemo,
      useState: () => [opened, () => {}],
      useSyncExternalStore: React.useSyncExternalStore,
      subscribe: () => () => {},
      selectedEnds: new Map(),
      listeners: new Set(),
      aurynDecision: () => ({ valuation: null, reference: null }),
      researchOutlook: () => ({
        available: false,
        reason: "Milestones need explicit assumptions.",
        recovery,
      }),
      useAccess: () => ({ access: { features: { advanced: allowed } } }),
      FeatureGate: ({ feature, children }) => {
        assert.equal(feature, "advanced");
        return allowed
          ? children
          : React.createElement("p", null, "Advanced access required");
      },
      FundedScenarios: () =>
        React.createElement("div", null, "Explicit funding cases"),
      ShieldAlert,
      Scale,
      Sparkles,
      Info,
      ...format,
      s: experience,
    },
  );
  const r = structuredClone(demoData.research.MSFT);
  r.company.symbol = "ASTS";
  const render = () =>
    renderToStaticMarkup(React.createElement(Selected, { research: r }));
  let html = render();
  assert.match(html, /Build funding assumptions/);
  assert.equal((html.match(/target not calculated/g) || []).length, 3);
  opened = true;
  html = render();
  assert.match(html, /Advanced access required/);
  assert.doesNotMatch(html, /Explicit funding cases/);
  assert.equal((html.match(/target not calculated/g) || []).length, 3);
  allowed = true;
  html = render();
  assert.match(html, /Explicit funding cases/);
  assert.match(html, /not automatic AURYN targets/);
});

test("selected valuation reference does not inherit the discarded quote stale flag", () => {
  let reference = { price: 100, asOf: "2026-10-19T20:00:00Z", currency: "USD" };
  const seen = [];
  const Selected = loadComponent(
    "components/SelectedValuation.tsx",
    "SelectedValuation",
    {
      React,
      useMemo: React.useMemo,
      useSyncExternalStore: React.useSyncExternalStore,
      subscribe: () => () => {},
      selectedEnds: new Map(),
      listeners: new Set(),
      aurynDecision: () => ({ valuation: null, reference }),
      scenarioResearchInput: (r) =>
        reference
          ? { ...r, quote: { ...r.quote, ...reference, stale: false } }
          : r,
      researchOutlook: (r) => {
        seen.push(r.quote);
        return { available: false, reason: "Unavailable" };
      },
      ShieldAlert,
      Scale,
      Sparkles,
      Info,
      ...format,
      s: experience,
    },
  );
  const r = structuredClone(demoData.research.MSFT);
  r.quote.stale = true;
  renderToStaticMarkup(React.createElement(Selected, { research: r }));
  assert.ok(seen.length > 0);
  for (const quote of seen) {
    assert.equal(quote.stale, false);
    assert.equal(quote.price, 100);
    assert.equal(quote.asOf, reference.asOf);
  }
  assert.equal(r.quote.stale, true);
  reference = null;
  seen.length = 0;
  renderToStaticMarkup(React.createElement(Selected, { research: r }));
  assert.ok(seen.length > 0);
  for (const quote of seen) assert.equal(quote.stale, true);
});

test("main valuation never substitutes price-anchored revenue for missing fundamentals", () => {
  let fallbackCalls = 0;
  let valid = false;
  const automatic = {
    available: true,
    basis: "earnings",
    end: "2027-12-31",
    currency: "USD",
    cases: [
      { name: "Bear", target: 80, eps: 4, multiple: 20 },
      { name: "Base", target: 100, eps: 5, multiple: 20 },
      { name: "Bull", target: 120, eps: 6, multiple: 20 },
    ],
  };
  const Selected = loadComponent(
    "components/SelectedValuation.tsx",
    "SelectedValuation",
    {
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      useSyncExternalStore: React.useSyncExternalStore,
      useAccess: () => ({ access: { features: { advanced: false } } }),
      subscribe: () => () => {},
      selectedEnds: new Map(),
      listeners: new Set(),
      aurynDecision: () => ({
        valuation: null,
        reference: { price: 100, currency: "USD", asOf: "2026-11-06" },
      }),
      researchOutlook: () =>
        valid
          ? automatic
          : { available: false, reason: "Share evidence missing" },
      revenueSensitivity: () => {
        fallbackCalls++;
        return { available: true };
      },
      RevenueSensitivityCases: () =>
        React.createElement("p", null, "Price-anchored revenue sensitivity"),
      ShieldAlert,
      Scale,
      Sparkles,
      Info,
      ...format,
      s: experience,
    },
  );
  const r = structuredClone(demoData.research.MSFT);
  r.company.symbol = "HIMS";
  assert.doesNotMatch(
    renderToStaticMarkup(React.createElement(Selected, { research: r })),
    /Price-anchored revenue sensitivity/,
  );
  assert.equal(fallbackCalls, 0);
  assert.equal(
    renderToStaticMarkup(
      React.createElement(Selected, { research: r, hideUnavailable: true }),
    ),
    "",
    "overview can lead with supplied analyst targets when valuation is unavailable",
  );
  const called = fallbackCalls;
  valid = true;
  for (const symbol of ["APP", "MSFT"]) {
    r.company.symbol = symbol;
    const html = renderToStaticMarkup(
      React.createElement(Selected, { research: r }),
    );
    assert.match(html, /\$100\.00/);
    assert.doesNotMatch(html, /Price-anchored revenue sensitivity/);
  }
  assert.equal(
    fallbackCalls,
    called,
    "working models must not invoke the fallback",
  );
});

test("overview restores production historical fallback without replacing qualified valuations", async () => {
  const { priceRiskScenarios } = await import("../lib/price-risk-scenarios.ts");
  const { valuationScale } = await import("../lib/research-summary.ts");
  const Risk = loadComponent(
    "components/PriceRiskCases.tsx",
    "PriceRiskCases",
    {
      React,
      ...format,
      valuationScale,
      ArrowDownRight,
      ArrowUpRight,
      Minus,
      ScenarioSensitivity: () => null,
      styles: experience,
    },
  );
  let valuation = null;
  const Selected = loadComponent(
    "components/SelectedValuation.tsx",
    "SelectedValuation",
    {
      React,
      useMemo: React.useMemo,
      useState: React.useState,
      useSyncExternalStore: React.useSyncExternalStore,
      useAccess: () => ({ access: { features: { advanced: false } } }),
      subscribe: () => () => {},
      selectedEnds: new Map(),
      listeners: new Set(),
      aurynDecision: () => ({
        valuation,
        publishedValuation: valuation,
        reference: {
          price: 120,
          currency: "USD",
          asOf: "2026-11-06T21:00:00Z",
        },
      }),
      researchOutlook: () => ({
        available: false,
        reason: "No fundamental model qualifies",
      }),
      priceRiskScenarios,
      PriceRiskCases: Risk,
      ShieldAlert,
      Scale,
      Sparkles,
      Info,
      ...format,
      s: experience,
    },
  );
  const r = structuredClone(demoData.research.MSFT);
  r.retrievedAt = "2026-11-09T00:00:00Z";
  delete r.priceObservedAt;
  r.quote = {
    ...r.quote,
    price: 120,
    currency: "USD",
    asOf: "2026-11-06T21:00:00Z",
  };
  r.history = [];
  for (let i = 0; i < 180; i++) {
    const date = new Date(Date.UTC(2026, 4, 11 + i));
    if ([0, 6].includes(date.getUTCDay())) continue;
    const close = 100 * 1.01 ** r.history.length;
    r.history.push({
      time: date.toISOString().slice(0, 10),
      open: close,
      high: close,
      low: close,
      close,
      volume: 100,
    });
  }
  const render = () =>
    renderToStaticMarkup(
      React.createElement(Selected, {
        research: r,
        historicalFallback: true,
        hideUnavailable: true,
      }),
    );
  for (const symbol of ["IREN", "HIMS", "CIFR", "NBIS", "ASTS"]) {
    r.company.symbol = symbol;
    const html = render();
    assert.match(html, /Historical price-risk cases/);
    assert.equal((html.match(/\$146\.42/g) || []).length, 3);
    assert.doesNotMatch(html, /Not calculated|AURYN fair value/);
  }
  valuation = {
    basis: "cash-flow",
    bear: 80,
    base: 100,
    bull: 140,
    assumptions: "Qualified model",
    end: null,
  };
  for (const symbol of ["APP", "MSFT"]) {
    r.company.symbol = symbol;
    const html = render();
    assert.match(html, /\$100\.00/);
    assert.match(html, /aria-label="Selected AURYN valuation model"/);
    assert.doesNotMatch(
      html,
      /aria-label="Historical return percentile cases"/,
    );
  }
  valuation = null;
  r.history = [];
  assert.equal(render(), "");
});

test("Pace dial marks one categorical zone and names each reading", () => {
  const Dial = loadComponent("components/AccumulationDesk.tsx", "PaceDial", {
    React,
  });
  for (let level = 0; level <= 4; level++) {
    const html = renderToStaticMarkup(React.createElement(Dial, { level }));
    assert.ok(html.includes('aria-label="P' + level + " · "));
    assert.ok(html.includes(PACE_LEVELS[level]));
    assert.equal((html.match(/data-active="true"/g) ?? []).length, 1);
    assert.ok(html.includes("rotate(" + (level * 36 + 18) + " 170 161)"));
    assert.doesNotMatch(html, /NaN|undefined/);
  }
});
