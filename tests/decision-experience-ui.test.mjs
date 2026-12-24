import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as icons from "lucide-react";
import { paceCode } from "../lib/pace-presentation.ts";
import * as format from "../lib/format.ts";
import { approvedResearch } from "../lib/approved-research.ts";
import { sameProviderSymbol } from "../lib/provider-symbol.ts";
import { demoData } from "./fixtures/demo.ts";
function render(r, positions = []) {
  const ast = ts.createSourceFile(
    "ApprovedResearch.tsx",
    fs.readFileSync("components/ApprovedResearch.tsx", "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const content = ast.statements
    .filter((x) => !ts.isImportDeclaration(x) && !ts.isTypeAliasDeclaration(x))
    .map((x) => x.getText(ast).replace("export default ", ""))
    .join("\n");
  const code = ts.transpileModule(content, {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const bindings = {
    React,
    ...Object.fromEntries(
      [
        "ArrowUpRight",
        "Bell",
        "ChevronDown",
        "Sparkles",
        "ShieldCheck",
        "ArrowRight",
        "Activity",
      ].map((k) => [k, icons[k]]),
    ),
    ...format,
    approvedResearch,
    paceCode,
    PaceHelp: () => null,
    AnalystTargets: () => React.createElement("section", { "aria-label": "Analyst price targets" }, "Analyst coverage"),
    PaceGuidance: ({ view }) =>
      React.createElement("div", null, view.actionLabel, view.effectiveCode),
    PaceReadings: () => null,
    PriceRiskCases: () => null,
    sameProviderSymbol,
    useMemo: React.useMemo,
    useState: React.useState,
    useEffect: React.useEffect,
    useProduct: () => ({
      workspace: { positions },
      demo: { routePrefix: "/preview" },
    }),
    Link: ({ href, children, ...props }) =>
      React.createElement("a", { href, ...props }, children),
    Help: () => null,
    MovementContext: () => null,
    ResearchChanges: () => null,
    CompanyMetrics: () => null,
  };
  const View = new Function(
    ...Object.keys(bindings),
    code + ";return ApprovedResearch;",
  )(...Object.values(bindings));
  return renderToStaticMarkup(
    React.createElement(View, { research: r, onTab: () => {} }),
  );
}
test("Research places an actual decision and Pace before expandable supporting metrics", () => {
  const r = demoData.research.MSFT,
    html = render(r);
  assert.match(html, /id="auryn-decision-title"/);
  assert.doesNotMatch(html, /<h2 id="auryn-decision-title">[^<]*P[0-4]/);
  assert.match(html, /<details class="signal-decision-evidence"/);
  assert.ok(
    html.indexOf("AURYN PACE") <
      html.indexOf("The details behind the decision"),
  );
  assert.doesNotMatch(html, /Weigh it yourself|evidence-scale|NaN|Infinity/);
  assert.match(html, /Decision rules &amp; source context/);
  assert.match(html, /class="signal-decision-evidence" data-reason="zone"/);
  assert.match(html, /P1 · Outside the accumulation zone/);
});
test("share-class ownership aliases produce Add on the same supported research case", () => {
  const r = structuredClone(demoData.research.MSFT);
  r.company.symbol = "BRK-B";
  r.evidence = undefined;
  r.history = [];
  // Use an eligible discount inside the high-sensitivity limit.
  r.quote = { ...r.quote, price: 75, asOf: r.retrievedAt, stale: false };
  const unowned = render(r),
    owned = render(r, [{ symbol: "BRK.B", quantity: 3 }]);
  assert.match(unowned, /<h2 id="auryn-decision-title">Buy gradually<\/h2>/);
  assert.match(owned, /<h2 id="auryn-decision-title">Add gradually<\/h2>/);
});

test("visible price card uses the same scenario cases as the Value assumptions view", () => {
  const r = structuredClone(demoData.research.MSFT);
  const model = approvedResearch(r);
  assert.equal(model.cases.length, 3);
  const html = render(r);
  for (const scenario of model.cases)
    assert.match(html, new RegExp(format.amount(scenario.target, r.quote.currency).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("a newer quote cannot change the displayed Atlas comparison or its label", () => {
  const r = structuredClone(demoData.research.MSFT);
  r.quote = { ...r.quote, price: 350, asOf: r.retrievedAt, stale: false };
  const m = approvedResearch(r);
  assert.equal(m.decision.reference.price, 350);
  assert.equal(m.scenarioReference, 428.6);
  assert.equal(m.scenarioReferenceBasis, "settled-close");
  const html = render(r);
  assert.equal(html.split("vs $428.60").length - 1, 3);
  assert.doesNotMatch(html, /Dated-year|12% annualized/);
  r.history = [];
  r.quote.price = 75;
  assert.equal(approvedResearch(structuredClone(r)).scenarioReferenceBasis, "quote");
});
