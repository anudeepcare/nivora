import RecordTable from "./helpers/record-table.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const source = fs.readFileSync("components/IntelligenceTable.tsx", "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.React,
    module: ts.ModuleKind.CommonJS,
  },
});
const exported = {};
const styles = new Proxy({}, { get: (_, name) => name });
new Function("require", "exports", "React", outputText)(
  (n) => ({ default: n === "./RecordTable" ? RecordTable : styles }),
  exported,
  React,
);
function render(rows) {
  return renderToStaticMarkup(
    React.createElement(exported.default, { rows, title: "Ownership history" }),
  );
}

test("no empty date, summary or metric columns, and reported zeros remain visible", () => {
  const html = render([
    {
      label: "A",
      date: null,
      text: "Not supplied",
      cells: [
        { label: "Held", value: "—" },
        { label: "Net value", value: "$0.00" },
        { label: "Transferred", value: "–" },
      ],
    },
    {
      label: "B",
      date: " ",
      cells: [
        { label: "Held", value: "0%" },
        { label: "Net value", value: "$2.83B" },
        { label: "Transferred", value: "Not supplied" },
      ],
    },
  ]);
  assert.doesNotMatch(html, />Date<|Transferred|Provider summary/);
  assert.match(
    html,
    /data-numeric="true">Held<.*data-numeric="true">Net value</,
  );
  assert.match(html, /class="atomic">0%</);
  assert.match(html, /class="atomic">\$0.00</);
  assert.match(html, /class="atomic">\$2.83B</);
  assert.match(html, /<span class="assistive">Not supplied<\/span>/);
  assert.equal(render([]), "");
});

test("dates preserve row alignment and long evidence is accessible by disclosure", () => {
  const long = "Source filing ".repeat(20);
  const html = render([
    {
      label: "A",
      date: null,
      cells: [
        { label: "Amount", value: "—" },
        { label: "Amount", value: "-€12,301,411.39" },
      ],
    },
    { label: "B", date: "2026-12-01", text: long, cells: [] },
  ]);
  assert.match(html, />Date</);
  assert.match(html, /class="rowDate">2026-12-01<\/span>/);
  assert.match(html, /class="atomic">-€12,301,411.39</);
  assert.match(html, /<details[^>]*><summary>Read summary<\/summary>/);
  assert.ok(html.includes(long));
  assert.equal((html.match(/<td\b/g) ?? []).length, 6);
});
