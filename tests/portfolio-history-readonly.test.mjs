import RecordTable from "./helpers/record-table.mjs";
import {
  accountHistoryWindow,
  accountWindowChange,
} from "../lib/account-history-window.ts";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const source = fs.readFileSync("components/AccountHistory.tsx", "utf8");
const ast = ts.createSourceFile(
  "x.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const fn = ast.statements.find(
  (n) => ts.isFunctionDeclaration(n) && n.name?.text === "AccountHistory",
);
const code = ts.transpileModule(
  fn.getText(ast).replace("export default ", ""),
  {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  },
).outputText;
function render(result, period = "ALL", restoring = false) {
  let i = 0;
  const bindings = {
    Help: ({ label, children }) =>
      React.createElement("dialog", { "aria-label": label }, children),
    accountHistoryWindow,
    accountWindowChange,
    React,
    RecordTable,
    useRef: (v) => ({ current: v }),
    useState: (v) => {
      const index = i++;
      return [
        index === 6
          ? result
          : index === 8
            ? restoring
            : index === 10
              ? period
              : v,
        () => {},
      ];
    },
    useEffect: () => {},
    styles: new Proxy({}, { get: (_, k) => k }),
    amount: String,
  };
  const View = new Function(
    ...Object.keys(bindings),
    code + ";return AccountHistory",
  )(...Object.values(bindings));
  return renderToStaticMarkup(
    View({ readOnly: true, onReviewRecords: () => {} }),
  );
}
test("portfolio exposes a single account history with the ledger review workflow", () => {
  assert.match(render(null, "ALL", true), /Loading saved market comparison/);
  assert.doesNotMatch(render({ status: "unavailable", points: [] }), /<svg/);
  const page = fs.readFileSync("components/PortfolioPage.tsx", "utf8");
  assert.equal((page.match(/<AccountHistory\b/g) ?? []).length, 1);
  assert.match(
    page,
    /<AccountHistory[\s\S]*?onReviewRecords=\{openTransaction\}/,
  );
  assert.doesNotMatch(page, /<AccountHistory\b[^>]*\breadOnly\b/);
  assert.doesNotMatch(
    page,
    /Portfolio over time|Your portfolio in 30 seconds|reference.summaryDetails|Review recorded transactions/,
  );
  assert.match(page, /<PortfolioLedger/);
  assert.match(page, /<TransactionWorkspace/);
});
test("valid saved chart remains with benchmark meaning and without rebuild actions", () => {
  const html = render({
    status: "available",
    points: [
      { date: "2026-11-17", equity: 100, netContributions: 90, gain: 10 },
    ],
    benchmarks: [],
    revision: 1,
  });
  assert.match(html, /Portfolio history/);
  assert.match(
    html,
    /Benchmarks are hypothetical balances, not percentage returns/,
  );
  assert.match(html, /Account equity and net contributions/);
  assert.doesNotMatch(
    html,
    /Review ledger|Build account history|Review saved revision|type="checkbox"/,
  );
});

test("date ranges clip actual saved observations without fabricating returns", () => {
  const result = {
    status: "available",
    points: [
      { date: "2026-01-02", equity: 90, netContributions: 90, gain: 0 },
      { date: "2026-11-17", equity: 100, netContributions: 90, gain: 10 },
    ],
    benchmarks: [],
  };
  const all = render(result, "ALL"),
    month = render(result, "1M");
  assert.match(all, /from 2026-01-02 to 2026-11-17/);
  assert.match(month, /from 2026-11-17 to 2026-11-17/);
  assert.match(month, /Inspect account history date/);
  assert.match(all, /Window gain or loss <b>10<\/b>/);
  assert.doesNotMatch(month, /Window gain or loss/);
  assert.doesNotMatch(month, /14.8%|9.2%/);
});

test("missing history explains absence without a fabricated graph or verbose panel", () => {
  for (const result of [
    null,
    { status: "unavailable", points: [], reason: "Incomplete ledger" },
    { status: "available", points: [] },
  ]) {
    assert.match(render(result), /Market comparison/);
    assert.doesNotMatch(
      render(result),
      /<svg|No validated account history|Current holdings alone/,
    );
  }
});
test("holdings pair shares with cost and keep value and return in distinct columns without a toggle", () => {
  const source = fs.readFileSync("components/PortfolioPage.tsx", "utf8");
  assert.doesNotMatch(source, /expandedMetrics|Columns & metrics/);
  assert.match(
    source,
    /\{column\("value", "Market value"\)\}\s*<th\s+scope="col"\s+data-sorts-return=[\s\S]*?Unrealized return<\/span>/,
  );
  assert.match(source, /sortButton\("returnPct",/);
  assert.match(source, /sortButton\("pnl",/);
  assert.match(source, /quantityDisplay/);
  assert.match(source, /avg cost/);
});

test("closing the history workspace reloads the saved portfolio comparison", () => {
  const page = fs.readFileSync("components/PortfolioPage.tsx", "utf8");
  assert.match(page, /key=\{historyVersion\}/);
  assert.match(
    page,
    /onClose=\{\(\) => \{\s*setDepthOpen\(false\);\s*setHistoryVersion\(\(version\) => version \+ 1\)/,
  );
});
