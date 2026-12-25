import RecordTable from "./helpers/record-table.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
function render(durationRange = null, empty = false) {
  const source = fs.readFileSync("components/PaceHistoryInsights.tsx", "utf8");
  const ast = ts.createSourceFile("x.tsx", source, 99, true, 4);
  const js = ts.transpileModule(
    ast.statements
      .filter((n) => !ts.isImportDeclaration(n))
      .map((n) => n.getText(ast).replace(/^export default /, ""))
      .join("\n"),
    { compilerOptions: { jsx: 2, target: 9 } },
  ).outputText;
  const data = {
    available: true,
    zones: [
      {
        zone: 2,
        visits: 1,
        months: 1,
        completedVisits: 0,
        medianDuration: null,
        durationRange,
        outcomes: [
          { months: 6, medianReturn: -20, worstDownside: -25, count: 1 },
          { months: 12, medianReturn: 10, worstDownside: -30, count: 1 },
          { months: 24, medianReturn: null, worstDownside: null, count: 0 },
        ],
      },
    ],
    rows: [],
    version: "test",
  };
  if (empty)
    data.zones[0].outcomes = data.zones[0].outcomes.map(({ months }) => ({
      months,
      medianReturn: null,
      worstDownside: null,
      count: 0,
    }));
  const research = {
    history: [],
    retrievedAt: "2026-11-18T22:00:00Z",
    company: { assetType: "stock", currency: "USD", exchange: "NASDAQ" },
    quote: { currency: "USD" },
    facts: [],
  };
  const Component = new Function(
    "React",
    "RecordTable",
    "useMemo",
    "useState",
    "reportPaceHistoryInsights",
    "styles",
    js + ";return PaceHistoryInsights;",
  )(
    React,
    RecordTable,
    (fn) => fn(),
    () => [2, () => {}],
    (input) => {
      assert.strictEqual(input, research, "Pace must evaluate the complete dated report");
      return data;
    },
    new Proxy({}, { get: (_, k) => k }),
  );
  return renderToStaticMarkup(React.createElement(Component, { research }));
}
test("Pace visual renders signed measured outcomes with explicit small samples, no bar for missing horizon", () => {
  const html = render();
  assert.match(html, /-20.0%/);
  assert.match(html, /\+10.0%/);
  assert.match(html, /1 sample · limited/);
  assert.match(html, /0 samples · limited/);
  assert.equal((html.match(/class="outcomeBar"/g) || []).length, 2);
  assert.match(html, /left:2%;width:48%/);
  assert.match(html, /left:50%;width:24%/);
  assert.match(html, /not a forecast/);
  assert.doesNotMatch(html, /NaN|Infinity/);
});

test("Pace duration range formats matching endpoints once with the right unit", () => {
  for (const [duration, label] of [
    [[1, 1], "1 month"],
    [[3, 3], "3 months"],
    [[1, 4], "1–4 months"],
    [null, "Not available"],
  ]) {
    const html = render(duration);
    assert.ok(
      html.includes(`<dt>Duration range</dt><dd><strong>${label}</strong>`),
      JSON.stringify(duration) + " should display as " + label,
    );
  }
});

test("Pace explains missing samples once and keeps the method accessible", () => {
  const html = render(null, true);
  assert.match(html, /No complete 6-, 12- or 24-month/);
  assert.doesNotMatch(html, /Price change after entering the selected zone/);
  assert.match(html, /Method and limitations/);
});
