import RecordTable from "./helpers/record-table.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as format from "../lib/format.ts";
import {
  applicableMetrics,
  researchPeriods,
} from "../lib/financial-catalog.ts";
import { demoData } from "./fixtures/demo.ts";

const source = fs
  .readFileSync("components/FinancialDetailTable.tsx", "utf8")
  .replace(/^import [^;]*;/gm, "")
  .replace("export default ", "");
const code = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;
const render = (scope, periods = researchPeriods) => {
  const bindings = {
    RecordTable,
    React,
    useMemo: React.useMemo,
    useState: React.useState,
    ...format,
    applicableMetrics,
    researchPeriods: periods,
    Help: ({ trigger }) => trigger ?? null,
  };
  const Matrix = new Function(
    ...Object.keys(bindings),
    code + "\nreturn FinancialDetailTable;",
  )(...Object.values(bindings));
  return renderToStaticMarkup(
    React.createElement(Matrix, {
      scope,
      research: demoData.research.MSFT,
      onScopeChange() {},
    }),
  );
};

test("financial matrix uses the selected reporting scope with newest first", () => {
  const rows = researchPeriods(demoData.research.MSFT, "annual")
    .slice(-4)
    .reverse();
  const html = render("annual");
  assert.match(html, /aria-pressed="true">Annual/);
  assert.ok(rows.length >= 3);
  assert.deepEqual(
    [...html.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map((m) => m[1]),
    ["Metric", ...rows.map((x) => format.dateLabel(x.end))],
  );
  assert.match(html, /scope="row">Revenue/);
});

test("financial matrix falls back to available groups and distinguishes gaps from zero", () => {
  const html = render("quarterly", () =>
    [null, -30, 0, 90].map((receivables, i) => ({
      currency: "USD",
      basis: "GAAP",
      end: 2022 + i + "-12-31",
      receivables,
    })),
  );
  assert.match(html, /aria-pressed="true">Balance sheet/);
  assert.match(html, /data-missing="true">—/);
  assert.match(html, /data-magnitude="negative"/);
  assert.match(html, /width:0%/);
  assert.doesNotMatch(html, /NaN|Infinity/);
});
