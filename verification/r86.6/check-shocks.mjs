// Node 24, from the web project. Pass the matching trusted native bundle and
// one or more disjoint JSON maps of ticker to Research. Output is aggregate.
// node verification/r86.6/check-shocks.mjs /path/Calculations.js /path/research.json
import fs from "node:fs";
import vm from "node:vm";
import { latestFinancialEvidence } from "../../lib/analysis.ts";
import { atlasV2 } from "../../lib/atlas-value-v2.ts";
import { publishedAtlas } from "../../lib/atlas-publication.ts";
import { equityScenarioDisplay } from "../../lib/equity-scenario-display.ts";

const [bundle, ...files] = process.argv.slice(2);
if (!bundle || !files.length)
  throw new Error(
    "Supply the trusted Calculations.js bundle and one or more local Research maps.",
  );

// Expose the modules in memory. No Swift, device execution or bundle rewrite.
const js = fs.readFileSync(bundle, "utf8");
const marker = 'return load("main.ts").run;';
if (js.split(marker).length !== 2)
  throw new Error("Unknown calculator bundle format.");
const load = vm.runInNewContext(
  js.replace(marker, "return load;") + ";calculateAuryn",
);
const web = { atlasV2, publishedAtlas, equityScenarioDisplay };
const ios = {
  atlasV2: load("lib/atlas-value-v2.ts").atlasV2,
  publishedAtlas: load("lib/atlas-publication.ts").publishedAtlas,
  equityScenarioDisplay: load("lib/equity-scenario-display.ts")
    .equityScenarioDisplay,
};

function evaluate(engine, record) {
  const raw = engine.atlasV2(record);
  const published = engine.publishedAtlas(raw);
  const display = engine.equityScenarioDisplay(record, raw);
  return { raw, published, display };
}

// Compare the complete scenarios, assumptions, rates, flags and reasons at
// serialization precision. A null result is checked separately from a value.
function equal(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function counters() {
  return {
    checks: 0,
    rawAvailable: 0,
    publishedAvailable: 0,
    rawDifferences: 0,
    rawCaseDifferences: 0,
    methodDifferences: 0,
    statusDifferences: 0,
    publishedDifferences: 0,
    publishedCaseDifferences: 0,
    displayDifferences: 0,
    publicationInconsistencies: 0,
  };
}
function compare(stats, a, b) {
  stats.checks++;
  stats.rawAvailable += Number(!!a.raw.cases);
  stats.publishedAvailable += Number(!!a.published.cases);
  stats.rawDifferences += Number(!equal(a.raw, b.raw));
  stats.rawCaseDifferences += Number(!equal(a.raw.cases, b.raw.cases));
  stats.methodDifferences += Number(
    !equal(a.raw.methods, b.raw.methods) ||
      a.raw.primaryMethod !== b.raw.primaryMethod,
  );
  stats.statusDifferences += Number(a.raw.status !== b.raw.status);
  stats.publishedDifferences += Number(!equal(a.published, b.published));
  stats.publishedCaseDifferences += Number(
    !equal(a.published.cases, b.published.cases),
  );
  stats.displayDifferences += Number(!equal(a.display, b.display));
  stats.publicationInconsistencies += Number(
    [a, b].some(
      (x) =>
        !equal(
          x.display.basis === "atlas" ? x.display.values : null,
          x.published.cases,
        ),
    ),
  );
}

function substitute(r) {
  // An issuer-matched filing may validate the release date of a placeholder
  // EPS report. Rename that issuer in its keys too, never an unrelated one.
  const symbol = r.company.symbol === "QZZQX" ? "QZZQY" : "QZZQX";
  const prefix = "eodhd:" + r.company.symbol + ":";
  const rename = (id) =>
    typeof id === "string" && id.startsWith(prefix)
      ? "eodhd:" + symbol + ":" + id.slice(prefix.length)
      : id;
  return {
    ...r,
    company: { ...r.company, symbol },
    facts: r.facts.map((f) => ({
      ...f,
      id: rename(f.id),
      accession: rename(f.accession),
      ...(Array.isArray(f.derivedFrom)
        ? { derivedFrom: f.derivedFrom.map(rename) }
        : {}),
    })),
  };
}
function shock(r, p, pct) {
  // Shock the final quarter's OCF and its matching full-year total together.
  // The latest evidence may use either the annual report or four quarters.
  // Capex, prior periods, earnings, forecasts, share counts and prices stay fixed.
  const delta = (p.fcf * pct) / 100;
  const changed = {
    ...r,
    facts: r.facts.map((f) =>
      f.metric === "operatingCashFlow" &&
      (f.scope === "quarterly" ||
        (f.scope === "annual" && f.start === p.start)) &&
      f.end === p.end &&
      f.currency === p.currency &&
      f.basis === p.basis &&
      Number.isFinite(f.value)
        ? { ...f, value: f.value + delta }
        : f,
    ),
  };
  const q = latestFinancialEvidence(changed).latest;
  if (
    !q ||
    q.end !== p.end ||
    !Number.isFinite(q.fcf) ||
    Math.abs(q.fcf - (p.fcf + delta)) > 1e-8 * Math.abs(p.fcf)
  )
    return null;
  return changed;
}
const method = (m, name) =>
  m.methods.find((x) => x.name === name)?.values?.[1] ?? null;
function bases(x) {
  return {
    cash: method(x.raw, "Cash-flow proxy"),
    earnings: method(x.raw, "Earnings model"),
    raw: x.raw.cases?.[1] ?? null,
    published: x.published.cases?.[1] ?? null,
  };
}
const levels = [-10, -5, -2, 2, 5, 10];
function events() {
  return {
    attempts: 0,
    unapplied: 0,
    methodLost: 0,
    earningsChanged: 0,
    cashUnchanged: 0,
    statusChanges: 0,
    primaryMethodChanges: 0,
    publicationChanges: 0,
    rawComparable: 0,
    rawReversals: 0,
    publishedComparable: 0,
    publishedReversals: 0,
  };
}
// A flat result at a bound is allowed. A missing case is never counted as a pass.
function reversed(a, b, kind) {
  return (b.cash - a.cash) * (b[kind] - a[kind]) < 0;
}
function run(records, seen) {
  const parity = {
    original: counters(),
    renamed: counters(),
    shocked: counters(),
  };
  const substitution = { web: counters(), ios: counters() };
  const byPercent = Object.fromEntries(levels.map((x) => [x, events()]));
  const issuers = {
    dual: 0,
    rawReversals: 0,
    publishedReversals: 0,
    statusChanges: 0,
    publicationChanges: 0,
  };
  for (const r of Object.values(records)) {
    const sym = r?.company?.symbol;
    if (!sym || seen.has(sym) || !Array.isArray(r.facts))
      throw new Error("Expected unique issuer records with facts.");
    seen.add(sym);
    const orig = evaluate(web, r),
      native = evaluate(ios, r);
    compare(parity.original, orig, native);
    const other = substitute(r),
      otherWeb = evaluate(web, other),
      otherNative = evaluate(ios, other);
    compare(substitution.web, orig, otherWeb);
    compare(substitution.ios, native, otherNative);
    compare(parity.renamed, otherWeb, otherNative);
    const a = bases(orig);
    if (a.cash == null || a.earnings == null) continue;
    issuers.dual++;
    const p = latestFinancialEvidence(r).latest;
    const affected = new Set();
    for (const pct of levels) {
      const e = byPercent[pct];
      e.attempts++;
      const mark = (key) => {
        e[key]++;
        affected.add(key);
      };
      const changed = shock(r, p, pct);
      if (!changed) {
        e.unapplied++;
        continue;
      }
      const w = evaluate(web, changed),
        i = evaluate(ios, changed);
      compare(parity.shocked, w, i);
      const b = bases(w);
      if (orig.raw.status !== w.raw.status) mark("statusChanges");
      if (orig.raw.primaryMethod !== w.raw.primaryMethod)
        e.primaryMethodChanges++;
      if ((a.published == null) !== (b.published == null))
        mark("publicationChanges");
      if (b.cash == null || b.earnings == null) {
        e.methodLost++;
        continue;
      }
      if (a.earnings !== b.earnings) {
        e.earningsChanged++;
        continue;
      }
      if (a.cash === b.cash) {
        e.cashUnchanged++;
        continue;
      }
      for (const kind of ["raw", "published"]) {
        if (a[kind] == null || b[kind] == null) continue;
        e[kind + "Comparable"]++;
        if (reversed(a, b, kind)) mark(kind + "Reversals");
      }
    }
    for (const key of affected) issuers[key]++;
  }
  const totals = events();
  for (const counts of Object.values(byPercent))
    for (const k of Object.keys(totals)) totals[k] += counts[k];
  return { parity, substitution, issuers, totals, byPercent };
}

const seen = new Set();
const datasets = files.map((file) =>
  run(JSON.parse(fs.readFileSync(file, "utf8")), seen),
);
if (!seen.size) throw new Error("No research records found.");
const pass = datasets.every(
  ({ parity, substitution, totals: t }) =>
    [...Object.values(parity), ...Object.values(substitution)].every(
      (stats) =>
        !stats.rawDifferences &&
        !stats.publishedDifferences &&
        !stats.displayDifferences &&
        !stats.publicationInconsistencies,
    ) &&
    !t.unapplied &&
    !t.methodLost &&
    !t.earningsChanged &&
    !t.rawReversals &&
    !t.publishedReversals,
);
console.log(JSON.stringify({ issuers: seen.size, pass, datasets }, null, 2));
if (!pass) process.exitCode = 1;
