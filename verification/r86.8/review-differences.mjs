// Offline triage. Include --private only when the output is kept local.
// The second feed is tested on a copy. It never overwrites a preference,
// provider packet, research record, or live decision.
import fs from "node:fs";
import { audit } from "./cross-feed.mjs";
import { aurynDecision } from "../../lib/auryn-decision.ts";
import { atlasV2 } from "../../lib/atlas-value-v2.ts";
import { publishedAtlas } from "../../lib/atlas-publication.ts";

const args = process.argv.slice(2);
const detail = args[0] === "--private";
if (detail) args.shift();
const [directory, ...files] = args;
if (!directory || !files.length)
  throw Error("Expected a sample directory and one or more Research JSON maps");
const review = new Map();
const summary = audit(directory, files, (symbol, r) => {
  if (!r.rows) return;
  const keys = Object.keys(r.rows).filter(
    (k) => r.rows[k].outcome === "exception",
  );
  if (keys.length) review.set(symbol, { ...r, keys });
});
const counts = {
  listings: summary.listings,
  comparable: summary.eligible,
  flagged: review.size,
  fields: summary.allFields.exception,
  unusable: 0,
  baseMoved: 0,
  publicationChanged: 0,
  statusChanged: 0,
  actionChanged: 0,
};
const rows = [];
function result(r) {
  const m = publishedAtlas(atlasV2(r));
  const observe = (ownsPosition) =>
    aurynDecision(r, {
      ownsPosition,
      now: Date.parse(r.priceObservedAt ?? r.retrievedAt),
    }).actionLabel;
  return {
    base: m.cases?.[1] ?? null,
    status: m.status,
    owner: observe(true),
    entry: observe(false),
  };
}
function contrast(r, d) {
  const other = structuredClone(r);
  const pick = (k) => {
    const facts = other.facts.filter(
      (f) =>
        f.end === d.end &&
        f.scope === "quarterly" &&
        f.basis === "Provider" &&
        f.metric === k,
    );
    if (facts.length !== 1 || !Number.isFinite(facts[0].value))
      throw Error("Missing or ambiguous statement line");
    return facts[0];
  };
  for (const k of d.keys) {
    if (k === "freeCashFlow") continue;
    const f = pick(k);
    if (f.value !== d.rows[k].eodhd)
      throw Error("Statement changed during review");
    f.value = d.rows[k].sentisense;
  }
  if (d.keys.includes("freeCashFlow")) {
    const cap = pick("capex");
    const cash = pick("operatingCashFlow");
    if (
      d.rows.operatingCashFlow.eodhd - Math.abs(cap.value) !==
      d.rows.freeCashFlow.eodhd
    )
      throw Error("Cash evidence changed during review");
    const inferred = cash.value - d.rows.freeCashFlow.sentisense;
    if (inferred < 0 || !Number.isFinite(inferred)) return null;
    cap.value = cap.value < 0 ? -inferred : inferred;
  }
  return result(other);
}
for (const file of files) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [symbol, r] of Object.entries(data)) {
    const d = review.get(symbol);
    if (!d) continue;
    const baseline = result(r),
      alternative = contrast(r, d);
    if (!alternative) counts.unusable++;
    else {
      if ((baseline.base == null) !== (alternative.base == null))
        counts.publicationChanged++;
      else if (
        baseline.base != null &&
        Math.round(100 * alternative.base) !== Math.round(100 * baseline.base)
      )
        counts.baseMoved++;
      if (baseline.status !== alternative.status) counts.statusChanged++;
      if (
        baseline.owner !== alternative.owner ||
        baseline.entry !== alternative.entry
      )
        counts.actionChanged++;
    }
    if (detail)
      rows.push({
        symbol,
        period: d.end,
        otherPeriod: d.other,
        fields: Object.fromEntries(d.keys.map((k) => [k, d.rows[k]])),
        baseline,
        alternative,
      });
    review.delete(symbol);
  }
}
if (review.size) throw Error("Input universe changed during review");
console.log(JSON.stringify({ counts, ...(detail ? { rows } : {}) }, null, 2));
if (!summary.eligible || counts.flagged || summary.eligible < summary.listings)
  process.exitCode = 2;
