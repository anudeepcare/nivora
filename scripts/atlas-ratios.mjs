// Test-only server render. Exercise the real pricing JSX with all six ratios
// populated, independently of the preview's intentionally missing multiples.
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { valueDesk } from "../lib/research-desks.ts";

const source = fs
  .readFileSync("components/ValueStudio.tsx", "utf8")
  .replace(/^(?:"use client";|import[^;]+;)\s*/gm, "")
  .replace("export default function", "function");
const { outputText } = ts.transpileModule(source + "\nreturn ValueStudio;", {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
});
const empty = () => null;
const Studio = new Function(
  "React",
  "layout",
  "useMemo",
  "valueDesk",
  "modelAssessment",
  "scenarioHeadline",
  "SelectedValuation",
  "ScenarioLenses",
  "SectionIcon",
  outputText,
)(
  React,
  { market: "fixture" },
  React.useMemo,
  valueDesk,
  () => ({ methods: [] }),
  empty,
  empty,
  empty,
  empty,
);
const research = {
  company: { symbol: "TEST", assetType: "stock" },
  evidence: {
    multiples: {
      TrailingPE: 30.2,
      ForwardPE: 16.6,
      EnterpriseValueRevenue: 15.2,
      EnterpriseValueEbitda: 18.5,
      PriceSalesTTM: 19.5,
      PriceBookMRQ: 35,
    },
  },
};
const html = renderToStaticMarkup(
  React.createElement(Studio, { research, preview: true }),
);
const section = html.match(
  /<section [^>]*data-atlas="pricing"[\s\S]*?<\/section>/,
)?.[0];
if (!section) throw new Error("Missing pricing section");
process.stdout.write(section);
