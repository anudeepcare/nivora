import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { amount, dateLabel } from "../lib/format.ts";

const file = "components/FinancialPicture.tsx";
const code = fs.readFileSync(file, "utf8");
const tree = ts.createSourceFile(
  file,
  code,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const fn = tree.statements.find(
  (n) =>
    ts.isFunctionDeclaration(n) && n.name?.text === "QuarterlySourceReview",
);
const compiled = ts.transpileModule(fn.getText(tree), {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;
const dialog = (open, review) => {
  const Help = ({ label, children }) =>
    React.createElement(
      open ? "section" : "button",
      null,
      open ? children : label,
    );
  const View = new Function(
    "React",
    "Help",
    "amount",
    "dateLabel",
    compiled + ";return QuarterlySourceReview",
  )(React, Help, amount, dateLabel);
  return renderToStaticMarkup(React.createElement(View, { review }));
};
test("Financials keeps quarterly amounts, basis and decisions behind its info icon", () => {
  const review = {
    period: "2026-09-30",
    reportedPeriod: "2026-10-03",
    differences: [
      {
        metric: "operatingIncome",
        resolution: "reported",
        original: 200e6,
        alternative: 170e6,
        reason: "Operating margin matched.",
      },
      {
        metric: "freeCashFlow",
        resolution: "cash-proxy",
        original: 100e6,
        alternative: -500000,
        reason: "Spending inferred.",
      },
    ],
  };
  assert.match(
    code,
    /<QuarterlySourceReview[\s\S]*review=\{r.evidence.statementReview\}/,
  );
  assert.equal(
    dialog(false, review),
    "<button>Quarterly source differences</button>",
  );
  assert.equal(dialog(false, { differences: [] }), "");
  const html = dialog(true, review);
  for (const text of [
    "EODHD · Sep 30, 2026",
    "SentiSense · Oct 3, 2026",
    "$200,000,000.00",
    "$170,000,000.00",
    "-$500,000.00",
    "Operating cash less capital spending",
    "Uses the SentiSense cash estimate",
    "Spending inferred.",
  ])
    assert.ok(html.includes(text), text);
});
test("Financials labels incompatible bank bases and unresolved reviews explicitly", () => {
  const review = {
    period: "2026-09-30",
    reportedPeriod: "2026-09-30",
    differences: [
      {
        metric: "revenue",
        resolution: "separate",
        original: 280e6,
        alternative: 470e6,
      },
      {
        metric: "operatingIncome",
        resolution: "review",
        original: 180e6,
        alternative: 170e6,
      },
    ],
  };
  const html = dialog(true, review);
  for (const text of [
    "Revenue after costs",
    "Gross revenue",
    "Keeps the EODHD basis",
    "Keeps EODHD pending review",
  ])
    assert.ok(html.includes(text), text);
});
