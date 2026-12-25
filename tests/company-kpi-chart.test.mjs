import RecordTable from "./helpers/record-table.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
async function parser() {
  return import("../lib/company-kpi-chart.ts");
}
const data = {
  kpis: [
    {
      id: "users",
      name: "Active users",
      unit: "million",
      chartType: "bar",
      sourceRef: "Annual report",
      discontinued: true,
      discontinuedNote: "Definition changed",
      values: [
        { date: "2025-03-31", value: 12, period: "Q1", isEstimate: true },
        { date: "2024-12-31", value: 0, period: "Q4" },
        { date: "2025-02-30", value: 42 },
        { date: "2025-06-30", value: null },
        { date: "2025-09-30", value: Infinity },
      ],
    },
  ],
};
test("KPI chart retains real dates, units, estimate and discontinued metadata without turning missing values into zero", async () => {
  const { companyKpiSeries } = await parser();
  const [s] = companyKpiSeries(data);
  assert.deepEqual(
    s.points.map((p) => [p.date, p.value, p.estimate]),
    [
      ["2024-12-31", 0, false],
      ["2025-03-31", 12, true],
    ],
  );
  assert.equal(s.unit, "million");
  assert.equal(s.kind, "bar");
  assert.equal(s.omitted, 3);
  assert.equal(s.discontinued, true);
  assert.equal(s.source, "Annual report");
});
test("conflicting dates are withheld; unknown chart styles are points, not invented trend lines", async () => {
  const { companyKpiSeries } = await parser();
  const [s] = companyKpiSeries({
    kpis: [
      {
        name: "Metric",
        chartType: "pie",
        values: [
          { date: "2025-01-01", value: 1 },
          { date: "2025-01-01", value: 2 },
          { date: "2025-02-01", value: -3 },
        ],
      },
    ],
  });
  assert.equal(s.points.length, 1);
  assert.equal(s.points[0].value, -3);
  assert.equal(s.kind, "points");
  assert.equal(s.omitted, 2);
});
test("KPI chart renders truthful selected-series value, unit, actual dates and accessible observations", async () => {
  const { companyKpiSeries } = await parser();
  const source = fs.readFileSync("components/CompanyKpiChart.tsx", "utf8");
  const ast = ts.createSourceFile(
    "x.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const js = ts.transpileModule(
    ast.statements
      .filter((n) => !ts.isImportDeclaration(n))
      .map((n) =>
        n
          .getText(ast)
          .replace(/^export default /, "")
          .replace(/^export /, ""),
      )
      .join("\n"),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const Component = new Function(
    "React",
    "useState",
    "useId",
    "companyKpiSeries",
    "s",
    "RecordTable",
    js + ";return CompanyKpiChart;",
  )(
    React,
    (v) => [v, () => {}],
    () => "kpi-test",
    companyKpiSeries,
    new Proxy({}, { get: (_, k) => k }),
    RecordTable,
  );
  const html = renderToStaticMarkup(React.createElement(Component, { data }));
  assert.match(html, /Active users/);
  assert.match(html, /million/);
  assert.match(html, /Estimate/);
  assert.match(html, /Discontinued/);
  assert.match(html, /2025-03-31/);
  assert.match(html, /role="img"/);
  assert.match(html, /Annual report/);
  assert.doesNotMatch(html, /Infinity|NaN/);
});
test("future non-estimated observations are withheld while explicit estimates remain labeled", async () => {
  const { companyKpiSeries } = await parser();
  const [s] = companyKpiSeries({
    kpis: [
      {
        values: [
          { date: "2099-12-31", value: 100 },
          { date: "2099-09-30", value: 90, isEstimate: true },
        ],
      },
    ],
  });
  assert.equal(s.points.length, 1);
  assert.equal(s.points[0].estimate, true);
  assert.equal(s.omitted, 1);
});
