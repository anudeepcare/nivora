// Reconcile and render the evidence actually saved in the release archive.
// Archive values do not re-estimate the models or substitute for a fresh feed.
import fs from "node:fs";
import assert from "node:assert/strict";
import React from "react";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";
import { amount, percent, dateLabel } from "../lib/format.ts";
import { equityQuoteMove } from "../lib/quote-change.ts";

const source = "verification/r67-live-provider-final-retest.json";
const archived = JSON.parse(fs.readFileSync(source, "utf8"));
const view = fs.readFileSync("components/CleanResearchOverview.tsx", "utf8");
const strip = view
  .slice(
    view.indexOf("export function ScenarioHeading"),
    view.indexOf("const metrics:"),
  )
  .replaceAll("export ", "");
const code = ts.transpileModule(strip, {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { ScenarioStrip, ScenarioHeading } = new Function(
  "React",
  "useMemo",
  "Help",
  "s",
  "amount",
  "percent",
  "dateLabel",
  code + ";return {ScenarioStrip,ScenarioHeading}",
)(React, React.useMemo, () => null, {}, amount, percent, dateLabel);
const approx = (x, y, tol = 1e-6) =>
  Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= tol;
const pct = (n, d) => (n / d - 1) * 100;
const symbols = Object.keys(archived);
assert.equal(symbols.length, 50);
const rows = symbols.map((symbol) => {
  const {
    quote: q,
    history: h,
    provider,
    analyst: c,
    period: p,
    atlas: m,
    pace,
    paceComparison: k,
    asOf,
    cases,
    symbol: listed,
  } = archived[symbol];
  const level = pace?.level ?? null;
  const values = m.cases;
  const display = {
    values,
    basis: values ? "atlas" : "unavailable",
    reference: m.price,
    date: m.priceDate,
    label: values ? "Present-value scenarios" : "Range unavailable",
    detail: m.primaryMethod,
  };
  const props = { currency: m.currency, display, model: m };
  const heading = renderToStaticMarkup(
    React.createElement(ScenarioHeading, props),
  );
  const rendered = renderToStaticMarkup(
    React.createElement(ScenarioStrip, props),
  );
  const labels = ["Bear", "Base", "Bull"];
  const checks = {
    identity: symbol === listed,
    quoteCurrency: q.currency === m.currency,
    sameReportingCurrency: p.currency === m.currency ? true : null,
    currencyGuard:
      p.currency !== m.currency
        ? !m.cases && !cases.length && m.upside == null
        : null,
    dates:
      Date.parse(p.end) <= Date.parse(asOf) &&
      Date.parse(h.last) <= Date.parse(asOf) &&
      Date.parse(q.asOf) <= Date.parse(asOf),
    daily: approx(
      equityQuoteMove(q.price, q.previousClose, q.changePct),
      q.changePct,
      0.0051,
    ),
    analystReturn: approx(pct(c.target, c.referencePrice), c.change),
    analystReference:
      approx(c.referencePrice, h.close) && c.referenceAsOf === h.last,
    fcf: approx(p.ocf - Math.abs(p.capex), p.fcf, 1),
    atlasReference: approx(m.price, h.close) && m.priceDate === h.last,
    atlasOrder: values
      ? values.length === 3 &&
        values.every(
          (v, i) =>
            v > 0 &&
            approx(v, cases[i]?.value) &&
            labels[i] === cases[i]?.label &&
            (!i || v >= values[i - 1]),
        )
      : null,
    atlasReturn: values ? approx(pct(values[1], m.price), m.upside) : null,
    status: values
      ? heading.includes('data-atlas-status="' + m.status + '"')
      : !heading.includes("data-atlas-status"),
    display: values
      ? values.every(
          (v, i) =>
            rendered.includes(labels[i]) &&
            rendered.includes(amount(v, m.currency)) &&
            rendered.includes(percent(pct(v, m.price), true)),
        )
      : !rendered.includes("data-tone") &&
        !cases.length &&
        rendered.includes("No comparable range"),
    paceLevel:
      level != null
        ? Number.isInteger(level) && level >= 0 && level <= 4
        : null,
    paceComparison:
      k?.ordinary > 0 ? approx(pct(k.pace, k.ordinary), k.differencePct) : null,
  };
  const review = [];
  if (!approx(q.previousClose, h.close))
    review.push("Quote prior " + q.previousClose + " vs settled " + h.close);
  if (!approx(provider.target, c.target))
    review.push(
      "Snapshot target " + provider.target + " vs consensus " + c.target,
    );
  return {
    symbol,
    asOf,
    quote: q.price,
    quoteCurrency: q.currency,
    reportCurrency: p.currency,
    previousClose: q.previousClose,
    settled: h.close,
    analyst: c.target,
    pace: level,
    atlas: values,
    status: m.status,
    checks,
    review,
  };
});
const totals = Object.fromEntries(
  Object.keys(rows[0].checks).map((key) => [
    key,
    {
      applicable: rows.filter((r) => r.checks[key] !== null).length,
      passed: rows.filter((r) => r.checks[key]).length,
      failures: rows
        .filter((r) => r.checks[key] === false)
        .map((r) => r.symbol),
    },
  ]),
);
const report = {
  source,
  scope:
    "Saved observations only. The two React components render stored Atlas cases or the empty-range state in isolation. No consensus range, sensitivity, fresh algorithm inputs, exchange calendar reconciliation or independent market truth is inferred.",
  totals,
  rows,
};
fs.mkdirSync("verification/r81", { recursive: true });
fs.writeFileSync(
  "verification/r81/stocks.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  "Saved observations",
  rows.length,
  "Disagreements for review",
  rows.filter((r) => r.review.length).map((r) => [r.symbol, ...r.review]),
);
for (const [key, t] of Object.entries(totals))
  console.log(key, t.passed + "/" + t.applicable, t.failures.join(","));
assert(Object.values(totals).every((t) => !t.failures.length));
