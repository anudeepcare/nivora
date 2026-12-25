import RecordTable from "./helpers/record-table.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
const read = (name) => fs.readFileSync(`components/${name}.tsx`, "utf8");
test("Analysts route mounts flattened targets pane and retains analyst access and provider evidence", () => {
  const view = read("Research");
  const analysts = view.slice(
    view.indexOf('{tab === "Analysts" &&'),
    view.indexOf('{tab === "Financials" &&'),
  );
  assert.ok(analysts.includes("<TargetsEstimates"));
  assert.ok(analysts.includes("providerEvidence="));
  assert.ok(analysts.includes('group="analysts"'));
  assert.doesNotMatch(
    analysts,
    /ResearchWorkspace|Estimates & model evidence|Consensus & revisions/,
  );
  assert.match(view, /Analysts: "analysts"/);
});
test("forecast grid renders targets, ratings, firm actions and annual estimates together with one source", () => {
  const body = read("TargetsEstimates")
    .replace(/^(?:"use client";|import[^;]+;)\s*/gm, "")
    .replace("export default function", "function");
  const js = ts.transpileModule(body + "\nreturn TargetsEstimates;", {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const present of [true, false]) {
    let modelReads = 0;
    const fake = (name) => () => React.createElement("span", null, name);
    const bindings = {
      React,
      RecordTable,
      styles: {},
      Help: ({ label }) =>
        React.createElement("button", { "aria-label": label }),
      useMemo: (fn) => fn(),
      targetsEstimates: () => {
        modelReads++;
        return {
          consensus: present ? {} : null,
          estimates: [],
          estimatesReason: "Missing estimates",
        };
      },
      AnalystTargets: fake("Primary targets"),
      SentiSenseConsensus: fake("Secondary targets"),
      AnalystPriceChart: fake("Trend"),
      EstimateRevisions: fake("Revisions"),
      settledPriceBars: () => [],
      dateLabel: () => "2026",
    };
    const component = new Function(...Object.keys(bindings), js)(
      ...Object.values(bindings),
    );
    const html = renderToStaticMarkup(
      React.createElement(component, {
        research: {
          company: { symbol: "APP" },
          quote: { currency: "USD" },
          evidence: { consensus: { buy: 12 } },
        },
        ratings: "Ratings",
        providerEvidence: "Firm changes",
      }),
    );
    assert.equal(modelReads, 1);
    assert.doesNotMatch(
      html,
      /tablist|aria-selected|<select|Missing estimates/,
    );
    assert.equal(html.match(/<button/g)?.length, 1);
    assert.match(html, /aria-label="estimate sources and reporting periods"/);
    for (const text of [
      "Ratings",
      "Firm changes",
      "No comparable annual estimates.",
      "Revisions",
      present ? "Primary targets" : "Secondary targets",
    ])
      assert.equal(html.split(text).length, 2, text);
    assert.ok(html.includes("Trend") === present);
    assert.ok(
      !html.includes(present ? "Secondary targets" : "Primary targets"),
    );
    assert.ok(html.indexOf("Firm changes") < html.indexOf("Annual estimates"));
  }
});
