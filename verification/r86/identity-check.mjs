// Node 24. Input is private. The report contains aggregate counts only.
// node verification/r86/identity-check.mjs /private/research-live250.json /tmp/identity.json
import fs from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { isDeepStrictEqual as equal } from "node:util";

const [, , input, output] = process.argv;
if (!input || !output || resolve(input) === resolve(output))
  throw Error("Supply separate input and report paths.");
const records = Object.entries(JSON.parse(fs.readFileSync(input, "utf8")));
if (!records.length || records.some(([s, r]) => !s || s !== r?.company?.symbol))
  throw Error("Expected a nonempty research replay indexed by company symbol.");

// Interpose only on modelCoverage in this process. The real classifier still
// runs on each request. Capture its family per asset type and profile so sites
// with different profile fallbacks never borrow each other's classification.
const depth = new URL("../../lib/research-depth.ts", import.meta.url).href;
const original = JSON.stringify(depth + "?original");
const hook = registerHooks({
  load(url, context, next) {
    if (url !== depth) return next(url, context);
    return {
      shortCircuit: true,
      format: "module",
      source: `
        export * from ${original};
        import { modelCoverage as classify } from ${original};
        let mode, families, calls;
        export function begin(phase) {
          mode = phase;
          calls = 0;
          if (phase === "record") families = new Map();
        }
        export function checked() { return calls > 0; }
        export function modelCoverage(symbol, assetType, profile) {
          const result = classify(symbol, assetType, profile);
          const key = JSON.stringify([assetType, profile]);
          calls++;
          if (mode === "record") families.set(key, result.family);
          if (mode !== "fixed") return result;
          if (!families.has(key)) throw Error("Unexpected classifier inputs.");
          return { ...result, family: families.get(key) };
        }
      `,
    };
  },
});
const { begin, checked } = await import(depth);
const { aurynDecision } = await import("../../lib/auryn-decision.ts");
hook.deregister();

const used = new Set(records.map(([symbol]) => symbol));
let sequence = 0;
function renamed(r) {
  const copy = structuredClone(r);
  const old = copy.company.symbol;
  let alias;
  do {
    alias = "QZ" + (++sequence).toString(36).toUpperCase().padStart(4, "0");
  } while (used.has(alias));
  used.add(alias);
  // Keep same-listing checks and fact lineage intact. Leave prices, forecasts,
  // sector, industry, company names, descriptions and all other inputs alone.
  for (const row of [copy, copy.company, copy.quote, copy.evidence]) {
    if (row?.symbol === old) row.symbol = alias;
    if (row?.ticker === old) row.ticker = alias;
  }
  for (const row of [
    copy.evidence?.reportedShareObservation,
    ...Object.values(copy.evidence?.listingObservations ?? {}),
  ]) {
    if (row?.shareBasis === old) row.shareBasis = alias;
  }
  const renameId = (id) =>
    id.replaceAll("eodhd:" + old + ":", "eodhd:" + alias + ":");
  for (const fact of copy.facts) {
    if (fact.id) fact.id = renameId(fact.id);
    if (fact.accession) fact.accession = renameId(fact.accession);
    if (fact.derivedFrom) fact.derivedFrom = fact.derivedFrom.map(renameId);
  }
  return copy;
}

function replay(r, phase) {
  begin(phase);
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt);
  if (!Number.isFinite(now)) throw Error("Missing replay time.");
  const d = aurynDecision(r, { now });
  if (!checked()) throw Error("Classifier was bypassed.");
  return {
    family: [d.brief.coverage.family, d.atlas.family],
    source: d.brief.coverage.classificationSource,
    values: {
      pace: d.pace,
      business: d.business,
      funding: d.fundingAssessment,
      growth: d.growthAssessment,
      value: d.value,
      atlasStatus: d.atlas.status,
      atlasCases: d.atlas.cases,
      atlasMethods: [d.atlas.primaryMethod, d.atlas.methods],
      entryPrice: d.valuation?.entryPrice,
      entry: d.actions.entry,
      holding: d.actions.holding,
      labels: d.actionLabels,
      reason: [d.explanation.code, d.entryReason],
    },
  };
}

const counts = () => ({ familyChanged: 0, anyOutputChanged: 0, changed: {} });
const report = {
  symbols: records.length,
  method:
    "Each symbol is replaced with a unique alias. The second alias pass restores only the original model family. Both actions use the snapshot clock.",
  knownSymbolClassifications: 0,
  classificationSourceChanged: 0,
  familyTransitions: {},
  alias: counts(),
  aliasWithOriginalFamily: counts(),
};
function compare(baseline, probe, totals) {
  if (!equal(baseline.family, probe.family)) totals.familyChanged++;
  let changed = false;
  for (const [key, value] of Object.entries(baseline.values)) {
    const diff = !equal(value, probe.values[key]);
    totals.changed[key] = (totals.changed[key] ?? 0) + Number(diff);
    changed ||= diff;
  }
  if (changed) totals.anyOutputChanged++;
}

for (const [, r] of records) {
  const masked = renamed(r);
  const base = replay(r, "record");
  const alias = replay(structuredClone(masked), "alias");
  const fixed = replay(masked, "fixed");
  if (base.source === "known-symbol") report.knownSymbolClassifications++;
  if (base.source !== alias.source) report.classificationSourceChanged++;
  if (!equal(base.family, alias.family)) {
    const name = (probe) => [...new Set(probe.family)].join("/");
    const transition = name(base) + " → " + name(alias);
    report.familyTransitions[transition] =
      (report.familyTransitions[transition] ?? 0) + 1;
  }
  compare(base, alias, report.alias);
  compare(base, fixed, report.aliasWithOriginalFamily);
}
const fixed = report.aliasWithOriginalFamily;
report.pass =
  fixed.familyChanged === 0 &&
  fixed.anyOutputChanged === 0 &&
  report.alias.changed.pace === 0;
const result = JSON.stringify(report, null, 2) + "\n";
fs.writeFileSync(output, result);
process.stdout.write(result);
if (!report.pass) process.exitCode = 1;
