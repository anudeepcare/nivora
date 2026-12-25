import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as jsx from "react/jsx-runtime";
import * as icons from "lucide-react";
import { demoData } from "./fixtures/demo.ts";
import RecordTable from "./helpers/record-table.mjs";
import { earningsReview } from "../lib/earnings-review.ts";

const dependencies = {
  react: React,
  "react/jsx-runtime": jsx,
  "lucide-react": icons,
  "./Ui": { Help: ({ children }) => children, Source: () => null },
  "./Charts": { MiniChart: () => null },
  "./RecordTable": { default: RecordTable },
  "./ResearchEvidenceDisclosures.css": {},
};
for (const name of [
  "reference-atlas",
  "research-accuracy",
  "atlas-value-v2",
  "equity-scenario-display",
  "price-reference",
  "engine",
  "research-depth",
  "pace-presentation",
  "format",
  "earnings-calendar",
  "financial-catalog",
  "earnings-review",
  "research-workbench",
]) {
  dependencies["@/lib/" + name] = await import("../lib/" + name + ".ts");
}
function component(name) {
  const source = readFileSync(
    new URL("../components/" + name + ".tsx", import.meta.url),
    "utf8",
  );
  const code = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "exports", code)((path) => {
    if (path.endsWith(".module.css"))
      return { default: new Proxy({}, { get: (_, key) => String(key) }) };
    assert.ok(path in dependencies, path);
    return dependencies[path];
  }, mod.exports);
  return mod.exports.default;
}
const Overview = component("CleanResearchOverview");
const Workspace = component("EarningsWorkspace");
const Review = component("EarningsReview");
const row = {
  date: "2026-10-08",
  period: "2026-09-30",
  actual: 2.25,
  estimate: 1.5,
  gaapDiluted: -0.32,
  basisReview: true,
  surprise: 50,
};
function fixture() {
  const r = structuredClone(demoData.research.MSFT);
  r.evidence = {
    ...r.evidence,
    earnings: [{ ...row }],
    estimates: [],
    filedEps: {
      period: row.period,
      source: "SentiSense",
      basis: "GAAP_DILUTED",
      currency: "USD",
      value: -0.32,
      quarterCheck: "cross-checked",
    },
    trailingEps: {
      periodEnd: row.period,
      source: "SentiSense",
      currency: "USD",
      value: 6.47,
      status: "aligned",
    },
  };
  return r;
}
function render(View, r = fixture()) {
  const now = Date.parse(r.retrievedAt);
  return renderToStaticMarkup(
    React.createElement(View, { research: r, asOf: now, now, onTab: () => {} }),
  );
}

test("uncertain provider bases suppress a stored surprise and its direction without losing the pair", () => {
  for (const actual of [0, 1.5, 2.25, -4]) {
    const x = earningsReview([{ ...row, actual }], row.date);
    assert.equal(x.actual, actual);
    assert.equal(x.estimate, row.estimate);
    assert.equal(x.gaapDiluted, -0.32);
    assert.equal(x.reported, true);
    assert.equal(x.surprise, null);
    assert.match(x.label, /review/i);
    assert.doesNotMatch(x.label, /above|below|match|beat|miss/i);
  }
  assert.equal(
    earningsReview([{ ...row, basisReview: false }], row.date).surprise,
    50,
  );
});
test("the latest GAAP quarter, provider pair and diluted trailing year stay distinct", () => {
  const html = render(Overview);
  assert.match(html, /GAAP diluted EPS · quarter<\/dt><dd>-\$0\.32/);
  assert.match(html, /Diluted EPS · TTM<\/dt><dd>\$6\.47/);
  assert.match(html, /Provider EPS 2\.25 · Estimate 1\.50/);
  assert.match(html, /Q4 · statement cross-check/);
  const r = fixture();
  r.evidence.earnings[0].period = "2026-06-30";
  assert.doesNotMatch(render(Overview, r), /Provider EPS 2\.25/);
});
test("the earnings table and snapshot preserve GAAP loss and separate provider figures without a false beat", () => {
  for (const View of [Workspace, Review]) {
    const html = render(View);
    assert.match(html, /GAAP diluted EPS -\$0\.32/);
    assert.match(
      html,
      /Quarter ended Sep 30, 2026 · SentiSense · Q4 · statement cross-check/,
    );
    assert.match(html, /Provider EPS/);
    assert.match(html, /2\.25/);
    assert.match(html, /1\.50/);
    assert.doesNotMatch(html, /50\.0%|EPS (?:above|below|matched)/);
  }
  const r = fixture();
  r.evidence.earnings[0].basisReview = false;
  assert.match(render(Workspace, r), /\+50\.0%/);
});
test("a standalone SEC quarter preserves zero and never invents a provider result", () => {
  const r = fixture();
  r.evidence.earnings = [];
  r.evidence.filedEps = {
    ...r.evidence.filedEps,
    value: 0,
    source: "SEC",
    quarterCheck: undefined,
  };
  const html = render(Workspace, r);
  assert.match(html, /GAAP diluted EPS \$0\.00/);
  assert.match(html, /Quarter ended Sep 30, 2026 · SEC/);
  assert.doesNotMatch(html, /Q4|Surprise|Provider EPS/);
});
