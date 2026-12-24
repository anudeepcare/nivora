import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { demoData } from "./fixtures/demo.ts";
import { approvedResearch } from "../lib/approved-research.ts";
import { sameProviderSymbol } from "../lib/provider-symbol.ts";
function setup(compact = false) {
  const source = fs.readFileSync("components/IntegratedResearch.tsx", "utf8");
  const ast = ts.createSourceFile(
    "x.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const fn = ast.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.name?.text === "IntegratedResearch",
  );
  const code = ts.transpileModule(
    fn.getText(ast).replace("export default ", ""),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
      },
    },
  ).outputText;
  let cursor = 0;
  const states = [];
  const marker = (name) => () => React.createElement("p", null, name);
  const scope = {
    React,
    useState: (value) => {
      const i = cursor++;
      if (!(i in states))
        states[i] = typeof value === "function" ? value() : value;
      return [
        states[i],
        (v) => {
          states[i] = v;
        },
      ];
    },
    useEffect: () => {},
    useMemo: (f) => f(),
    useProduct: () => ({ workspace: demoData.workspace, demo: demoData }),
    approvedResearch,
    sameProviderSymbol,
    s: {},
    consensusOutlook: () => null,
    scenarioHeadline: () => null,
    StockPillars: marker("pillars"),
    OverviewBrief: marker("brief"),
    PaceInstrument: marker("pace"),
    ResearchChanges: marker("changes"),
    EvidenceCrystal: marker("crystal"),
    SelectedValuation: marker("valuation"),
    ScenarioLenses: marker("scenario lenses"),
    AnalystTargets: marker("targets"),
    DataFreshness: marker("freshness"),
    ResearchEvidenceGrid: marker("all evidence"),
    CompanyMetrics: marker("contextual company metrics"),
    PositionExplorer: marker("funding and concentration review"),
  };
  const View = new Function(
    ...Object.keys(scope),
    code + ";return IntegratedResearch;",
  )(...Object.values(scope));
  const render = () => {
    cursor = 0;
    return View({ research: demoData.research.MSFT, onTab: () => {}, compact });
  };
  return { render };
}
function find(tree, predicate) {
  if (!tree || typeof tree !== "object") return null;
  if (predicate(tree)) return tree;
  for (const child of React.Children.toArray(tree.props?.children)) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return null;
}
test("standalone legacy overview preserves contextual company metrics for existing consumers", () => {
  const { render } = setup();
  assert.match(renderToStaticMarkup(render()), /contextual company metrics/);
});
test("active overview omits the removed position size and cash tool", () => {
  const { render } = setup();
  const html = renderToStaticMarkup(render());
  assert.doesNotMatch(
    html,
    /Review position size|funding and concentration review/,
  );
  assert.match(html, /contextual company metrics/);
  assert.match(html, /all evidence/);
  assert.doesNotMatch(html, /All research metrics/);
});

test("company metrics show every selected available metric without an expand button", async () => {
  const source = fs.readFileSync("components/CompanyMetrics.tsx", "utf8");
  const ast = ts.createSourceFile(
    "x.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const fn = ast.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.name?.text === "CompanyMetrics",
  );
  const code = ts.transpileModule(
    fn.getText(ast).replace("export default ", ""),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
      },
    },
  ).outputText;
  const { overviewEvidence, companyMetricSelection } = await import(
    "../lib/overview-evidence.ts"
  );
  const { headerMarketContext } = await import("../lib/business-history.ts");
  const format = await import("../lib/format.ts");
  const r = structuredClone(demoData.research.MSFT);
  r.facts = [2024, 2025].flatMap((year) =>
    Object.entries({
      revenue: year === 2025 ? 120 : 100,
      operatingIncome: 30,
      operatingCashFlow: 36,
      capex: -12,
      weightedShares: 12,
      cash: 30,
      debt: 50,
    }).map(([metric, value]) => ({
      id: `${year}:${metric}`,
      metric,
      value,
      unit: metric === "weightedShares" ? "shares" : "USD",
      currency: metric === "weightedShares" ? null : "USD",
      start: ["cash", "debt"].includes(metric) ? null : `${year}-01-01`,
      end: `${year}-12-31`,
      filed: `${year + 1}-02-01`,
      accession: `annual-${year}`,
      form: "10-K",
      sourceUrl: `https://example.com/report-${year}`,
      basis: "GAAP",
      scope: ["cash", "debt"].includes(metric) ? "instant" : "annual",
    })),
  );
  const evidence = overviewEvidence(r, { includeTechnical: false });
  const market = headerMarketContext(r);
  const selected = companyMetricSelection(
    evidence,
    market.marketCap == null ? 8 : 7,
  );
  assert.ok(
    selected.length > 4,
    "fixture must exercise metrics beyond the previous collapsed four",
  );
  const scope = {
    React,
    useMemo: (f) => f(),
    useState: () => [false, () => {}],
    overviewEvidence,
    companyMetricSelection,
    headerMarketContext,
    ...format,
    styles: {},
    Help: () => null,
    Source: () => null,
  };
  const View = new Function(
    ...Object.keys(scope),
    code + ";return CompanyMetrics;",
  )(...Object.values(scope));
  const html = renderToStaticMarkup(React.createElement(View, { research: r }));
  assert.doesNotMatch(
    html,
    /More company metrics|Fewer metrics|aria-expanded|<button/,
  );
  for (const row of selected)
    assert.ok(
      html.includes(row.label),
      row.label + " should be visible by default",
    );
});

test("restored lower grid renders real metric rows and category navigation without a disclosure", async () => {
  const source = fs.readFileSync("components/ResearchEvidenceGrid.tsx", "utf8");
  const ast = ts.createSourceFile(
    "grid.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const fn = ast.statements.find(
    (n) =>
      ts.isFunctionDeclaration(n) && n.name?.text === "ResearchEvidenceGrid",
  );
  const code = ts.transpileModule(
    fn.getText(ast).replace("export default ", ""),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
      },
    },
  ).outputText;
  const { overviewEvidence, companyMetricSelection } = await import(
    "../lib/overview-evidence.ts"
  );
  const { headerMarketContext } = await import("../lib/business-history.ts");
  const format = await import("../lib/format.ts");
  const r = JSON.parse(
    fs.readFileSync("tests/fixtures/iren-observed-20261019.json", "utf8"),
  );
  const scope = {
    React,
    useMemo: (f) => f(),
    useWorkspacePreferences: () => ({
      preferences: {
        visibleMetrics: ["business", "valuation", "price", "ownership"],
      },
    }),
    overviewEvidence,
    companyMetricSelection,
    headerMarketContext,
    ...format,
    s: {},
    Help: ({ trigger }) => React.createElement("span", null, trigger),
    Building2: () => null,
    Scale: () => null,
    Activity: () => null,
    Users: () => null,
    ArrowUpRight: () => null,
  };
  const Grid = new Function(
    ...Object.keys(scope),
    code + ";return ResearchEvidenceGrid;",
  )(...Object.values(scope));
  const html = renderToStaticMarkup(
    React.createElement(Grid, { research: r, onTab: () => {} }),
  );
  const e = overviewEvidence(r);
  assert.ok(e.valuation.length > 0);
  for (const row of e.valuation.slice(0, 3))
    assert.ok(html.includes(row.label), row.label);
  assert.match(html, /Open Valuation/);
  const combined = renderToStaticMarkup(
    React.createElement(Grid, {
      research: r,
      onTab: () => {},
      excludeCompanyMetrics: true,
    }),
  );
  const visible = companyMetricSelection(
    e,
    headerMarketContext(r).marketCap == null ? 8 : 7,
  );
  const shown = new Set(visible.map((row) => row.key));
  for (const row of visible)
    assert.ok(!combined.includes(">" + row.label + "<"), row.label);
  const remaining = e.valuation.filter((row) => !shown.has(row.key));
  for (const row of remaining.slice(0, 3))
    assert.ok(combined.includes(row.label), row.label);
  assert.ok(
    visible.some((row) => html.includes(">" + row.label + "<")),
    "the sample covers overlapping metrics",
  );
  assert.match(combined, /Open Ownership/);
  assert.doesNotMatch(combined, /Price history Date unavailable/);
  assert.doesNotMatch(html, /<details|<summary/);
});

test("compact active evidence retains unique context and changes without duplicate company metrics", () => {
  const { render } = setup(true);
  const html = renderToStaticMarkup(render());
  assert.match(html, /Decision context/);
  assert.doesNotMatch(html, /contextual company metrics/);
  assert.match(html, /changes/);
  assert.match(html, /freshness/);
  assert.doesNotMatch(
    html,
    />pace<|>crystal<|scenario lenses|>pillars<|>all evidence</,
  );
});

test("active Atlas has one leading navigation and no appended legacy decision feed", () => {
  const s = fs.readFileSync("components/Research.tsx", "utf8");
  assert.doesNotMatch(
    s,
    /<DecisionOverview|Decision context & supporting inputs/,
  );
  assert.equal((s.match(/data-research-nav="primary"/g) || []).length, 1);
  assert.ok(
    s.indexOf('data-research-nav="primary"') <
      s.indexOf('id="research-overview"'),
  );
  const companyFactsHelp = s.match(
    /<Help label="Company facts and source dates">([\s\S]*?)<\/Help>/,
  );
  assert.ok(companyFactsHelp, "Company facts retain their named disclosure");
  assert.match(
    companyFactsHelp[1],
    /<StockFacts research=\{r\} completed=\{mastBars\} \/>/,
  );
  assert.match(companyFactsHelp[1], /r\.company\.name/);
  assert.match(s, /<CleanResearchOverview\s+research=\{r\}/);
  assert.match(s, /<DecisionWorkspace/);
  assert.match(s, /<DecisionWatch/);
});
