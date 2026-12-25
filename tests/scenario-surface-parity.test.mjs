import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as format from "../lib/format.ts";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
test("available conditional projection is not replaced by caller-only historical fallback", () => {
  const s = read("components/SelectedValuation.tsx");
  assert.match(s, /headline &&\s*\(!modelled \|\| extreme\)/);
  assert.doesNotMatch(s, /!modelled \|\| extreme \|\| \(projection.available/);
  assert.match(s, /Historical volatility range/);
  assert.match(s, /Why scenario ranges differ/);
});
test("model unavailable keeps diagnostics in accessible disclosure", () => {
  const s = read("components/ReferenceAtlas.tsx");
  assert.match(s, /<details className=\{s.evidenceCheck\}/);
  assert.match(s, /m.outcome.caveat/);
  assert.match(s, /check.detail/);
});
test("editable scenarios preserve semantic bear base bull names and source period", () => {
  const s = read("components/ValueStudio.tsx");
  assert.match(s, /data-case=\{labels\[i\].toLowerCase\(\)\}/);
  assert.match(s, /\{labels\[i\]\} scenario/);
  assert.match(s, /Use reported \{financial.periodBasis\} value/);
  assert.doesNotMatch(s, /<dd>Nearest eligible 3-year<\/dd>/);
});
test("historical risk graphic uses actual cases and reference on one scale", () => {
  const code = ts.transpileModule(read("components/PriceRiskCases.tsx"), {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function("React", "require", "exports", code)(
    React,
    (name) => {
      if (name === "./Ui") return { Help: () => null };
      if (name === "@/lib/format") return format;
      if (name.endsWith(".module.css")) return { default: {} };
      throw Error(name);
    },
    exports,
  );

  // Include a reference on either side of the three cases, an interior
  // reference, and a flat range where drawing a scale would be misleading.
  for (const [targets, expected] of [
    [
      [110, 120, 140],
      [25, 50, 100, 0],
    ],
    [
      [60, 80, 90],
      [0, 50, 75, 100],
    ],
    [
      [75, 115, 175],
      [0, 40, 100, 25],
    ],
    [[100, 100, 100], null],
  ]) {
    const scenarios = {
      currency: "USD",
      reference: 100,
      horizon: 63,
      samples: 150,
      referenceBasis: "settled-close",
      referenceDate: "2026-12-24",
      from: "2025-12-23",
      through: "2026-12-24",
      cases: targets.map((target, i) => ({
        target,
        percentile: [10, 50, 90][i],
        change: target - 100,
      })),
    };
    const html = renderToStaticMarkup(
      React.createElement(exports.default, { scenarios }),
    );
    const graphic = html.match(/<div [^>]*role="img"[^>]*>.*?<\/div>/s)?.[0];
    if (!expected) {
      assert.equal(graphic, undefined);
      continue;
    }
    assert.ok(graphic);
    assert.match(
      graphic,
      /aria-label="Historical .*one scale.*reference price/i,
    );
    const markers = [
      ...graphic.matchAll(/<(?:i|span) [^>]*style="left:([\d.]+)%"/g),
    ];
    assert.deepEqual(
      markers.map((m) => Number(m[1])),
      expected,
    );
    for (const [i, side] of ["downside", "midpoint", "upside"].entries())
      assert.ok(markers[i][0].includes('data-case="' + side + '"'));
    assert.match(markers[3][0], /^<span /);
  }
});
