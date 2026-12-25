import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import React, { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import RecordTable from "./helpers/record-table.mjs";

import { institutionRows } from "../lib/institution-view.ts";

function load(name, deps = {}, named = "default") {
  const file = fs.readFileSync(`components/${name}.tsx`, "utf8");
  const { outputText } = ts.transpileModule(file, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
    },
  });
  const component = {};
  new Function("require", "exports", "React", outputText)(
    (key) =>
      deps[key] ??
      {
        "./RecordTable": { default: RecordTable },
        "./ListingMark": {
          default: ({ symbol }) => h("span", { "data-logo": symbol }),
        },
        "next/link": { default: "a" },
        "./Ui": { Help: () => null },
        "@/lib/selection-navigation": {},
      }[key] ?? { default: {} },
    component,
    React,
  );
  return component[named];
}

test("Option sorting spans the entire loaded universe before paging and keeps missing readings last", () => {
  const rows = Array.from({ length: 52 }, (_, i) => ({
    ticker: "T" + i,
    pcVol: i === 0 ? null : i / 100000,
    atmIv: 0.2,
  }));
  function view(descending, page = 0) {
    const state = ["stocks", "", page, { key: "pcVol", descending }];
    const C = load("OptionsMarketOverview", {
      react: { useState: () => [state.shift(), () => {}] },
      "./Session": {
        useResource: () => ({ data: { status: "available", data: { rows } } }),
      },
    });
    return renderToStaticMarkup(h(C, { standalone: true }));
  }
  const result = view(true);
  assert.match(result, /aria-sort="descending"/);
  assert.match(result, /Page 1 of 3/);
  assert.match(result, /data-logo="T51"/);
  assert.ok(result.indexOf("T51") < result.indexOf("T50"));
  assert.doesNotMatch(result, /data-logo="T0"|Sort page/);
  assert.match(view(true, 2), /data-logo="T0"/);
  assert.match(view(false, 2), /data-logo="T0"/);
  assert.equal(rows[0].ticker, "T0");
});

test("Investor rows have one ticker link, an accessible missing basis, and page controls that do not clip data", () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    ticker: "T" + i,
    companyName: "Company " + i,
    filerName: "Investor " + i,
    filerCik: String(i + 1),
    shares: 100 + i,
    sharesChange: 25,
    valueUsd: 1000 + i,
    sharesChangePct: i === 0 ? 0 : 15.32,
    changeType: i === 0 ? "NEW" : "INCREASED",
    filedDate: "2026-11-16",
  }));
  const C = load("InstitutionalActivists", {
    react: { useState: (x) => [x === "Managers" ? "Activists" : x, () => {}] },
    "./Session": {
      useResource: () => ({
        data: {
          status: "available",
          totalCount: 12,
          asOf: "2026-09-30",
          data: rows,
        },
      }),
    },
  });
  const result = renderToStaticMarkup(h(C, { directoryOpen: true }));
  assert.match(result, /New position · no prior basis/);
  assert.match(result, /data-cell-tone="increase"[^>]*>\+15\.32%/);
  assert.ok(result.indexOf(">Change %") < result.indexOf(">Institution"));
  assert.match(result, /data-logo="T0"/);
  assert.match(result, /\+15\.32%/);
  assert.doesNotMatch(result, /\+0%|Sort page|type="checkbox"|data-logo="T11"/);
  assert.match(result, /1–10 of 12/);
  assert.match(result, /Filter activist positions/);
  assert.match(result, /Next activist positions rows/);
  assert.match(result, /Sort by Value \(USD\) ascending/);
  assert.equal((result.match(/href="\/research\//g) ?? []).length, 10);
});

test("Investor holdings and history pair color with the sign, leaving missing and flat figures neutral", () => {
  function render(history, comparisonStatus) {
    const state = [history, { offset: 0, reportDate: "" }];
    const data = {
      comparisonStatus,
      latestReportDate: "2026-09-30",
      holdingsCount: 4,
      holdings: ["INCREASED", "DECREASED", "NEW", "UNCHANGED"].map(
        (changeType, i) => ({
          ticker: "A" + i,
          changeType,
          sharesChangePct: [2.5, -3, 0, 0][i],
          valueUsd: 450 - i,
          portfolioWeight: 2,
        }),
      ),
      quarters: [45, -22, 0].map((netFlowUsd, i) => ({
        label: "Q" + i,
        netFlowUsd,
        comparisonStatus,
      })),
    };
    const C = load("InstitutionDetail", {
      "./IntelligenceTable": { default: load("IntelligenceTable") },
      "@/lib/institution-view": { institutionRows },
      react: { useState: () => [state.shift(), () => {}] },
      "./Session": {
        useResource: () => ({ data: { status: "available", data } }),
      },
    });
    return renderToStaticMarkup(h(C, { cik: "1" }));
  }
  const rows = render(false, "AVAILABLE");
  assert.match(rows, /data-cell-tone="increase"[^>]*>\+2\.5</);
  assert.match(rows, /data-cell-tone="decrease"[^>]*>-3</);
  assert.match(rows, /data-cell-tone="new"[^>]*>NEW</);
  assert.match(rows, /New position · no prior basis/);
  assert.doesNotMatch(rows, /data-cell-tone="(?:increase|decrease)"[^>]*>0</);
  const history = render(true, "AVAILABLE");
  assert.match(history, /data-cell-tone="increase"[^>]*>\+45</);
  assert.match(history, /data-cell-tone="decrease"[^>]*>-22</);
  for (const mode of [true, false]) {
    const missing = render(mode, "UNAVAILABLE");
    assert.match(missing, /Not comparable/);
    assert.doesNotMatch(missing, /data-cell-tone="(?:increase|decrease|new)"/);
  }
});

test("Investor exposure colors distinguish instruments from signed unit changes", () => {
  const fields = [
    ["Reported call exposure (USD)", 10],
    ["Reported put exposure (USD)", 20],
    ["Change in call underlying shares", -5],
    ["Change in put underlying shares", 4],
    ["Change in reported shares/units", 0],
  ];
  const row = {
    ticker: "AAPL",
    metrics: fields.map(([label, value]) => ({ label, value })),
  };
  const C = load(
    "InstitutionQuarterly",
    {
      "./IntelligenceTable": { default: load("IntelligenceTable") },
      "./Session": {
        useResource: () => ({
          data: { rows: [row], reportDate: "2026-09-30" },
        }),
      },
    },
    "QuarterlyData",
  );
  const html = renderToStaticMarkup(h(C, { view: "options" }));
  assert.match(html, /data-cell-tone="call"[^>]*>10</);
  assert.match(html, /data-cell-tone="put"[^>]*>20</);
  assert.match(html, /data-cell-tone="decrease"[^>]*>-5</);
  assert.match(html, /data-cell-tone="increase"[^>]*>\+4</);
  assert.doesNotMatch(html, /data-cell-tone="(?:increase|decrease)"[^>]*>0</);
});
