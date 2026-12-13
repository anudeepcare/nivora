import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(
  new URL("../components/AccumulationDesk.tsx", import.meta.url),
  "utf8",
);
const css = readFileSync(
  new URL("../app/core/focus.css", import.meta.url),
  "utf8",
);
test("conditional Pace policy ends with a visible word separator", () => {
  assert.match(source, /beyond a threshold\."\}\{" "\}/);
});
test("legacy comparison remains explicit and scoped to a compact two-column layout", () => {
  assert.match(source, /styles\.paceEvaluation/);
  assert.match(source, /excludes current Pace rules and business checks/);
  assert.match(source, /does not validate current AURYN decisions/);
  assert.match(source, /evaluation\.limitations\.map/);
  assert.match(source, /Fees \+ slippage · bps/);
  assert.match(source, /evaluation\.holdout\.months/);
  assert.match(source, /<table data-policy-grid=/);
  assert.match(source, /\[evaluation.fixed, evaluation.adaptive\]\.map/);
  assert.match(source, /<th scope="col">Legacy<\/th>/);
  assert.match(css, /table\[data-policy-grid\]\s*\{[^}]*table-layout: fixed/);
  assert.match(css, /table\[data-policy-grid\][\s\S]*?overflow-wrap: anywhere/);
});
