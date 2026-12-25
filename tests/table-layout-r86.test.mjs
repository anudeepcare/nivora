import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import React, { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import RecordTable from "./helpers/record-table.mjs";

function load(name, deps = {}) {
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
  return component.default;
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
  assert.match(result, /data-logo="T0"/);
  assert.match(result, /\+15\.32%/);
  assert.doesNotMatch(result, /\+0%|Sort page|type="checkbox"|data-logo="T11"/);
  assert.match(result, /1–10 of 12/);
  assert.match(result, /Filter activist positions/);
  assert.match(result, /Next activist positions rows/);
  assert.match(result, /Sort by Value \(USD\) ascending/);
  assert.equal((result.match(/href="\/research\//g) ?? []).length, 10);
});
