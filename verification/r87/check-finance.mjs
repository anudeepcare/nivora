// Offline release regression. Node 24; existing private Research maps only.
// node --experimental-strip-types verification/r87/check-finance.mjs \
//   /path/R86.9/Calculations.js ../ios/Auryn/Calculations.js /path/map1.json /path/map2.json
// Writes aggregate results only. Does not make provider calls or fit to sites.
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { atlasV2 } from "../../lib/atlas-value-v2.ts";
import { publishedAtlas } from "../../lib/atlas-publication.ts";
import { latestFinancialEvidence } from "../../lib/analysis.ts";
import { equityScenarioDisplay } from "../../lib/equity-scenario-display.ts";
const [previous, current, ...files] = process.argv.slice(2);
if (!files.length)
  throw Error("Supply the previous/current bundles and Research maps");
function loader(file) {
  const marker = 'return load("main.ts").run;';
  const js = fs.readFileSync(file, "utf8");
  assert.equal(js.split(marker).length, 2);
  return vm.runInNewContext(
    js.replace(marker, "return load;") + ";calculateAuryn",
  );
}
const old = loader(previous),
  native = loader(current);
const priorAtlas = old("lib/atlas-value-v2.ts").atlasV2,
  priorPublish = old("lib/atlas-publication.ts").publishedAtlas,
  priorFinancial = old("lib/analysis.ts").latestFinancialEvidence,
  nativeAtlas = native("lib/atlas-value-v2.ts").atlasV2,
  nativePublish = native("lib/atlas-publication.ts").publishedAtlas,
  nativeFinancial = native("lib/analysis.ts").latestFinancialEvidence,
  nativeDisplay = native(
    "lib/equity-scenario-display.ts",
  ).equityScenarioDisplay;
const seen = new Set();
const result = {
  records: 0,
  atlasRawParity: 0,
  atlasPublicationParity: 0,
  atlasDisplayParity: 0,
  financialPeriodParity: 0,
  validCashIdentities: 0,
  unavailableCashIdentities: 0,
  invalidCashIdentities: 0,
  amendedFilingDates: 0,
  latestCoreFinancialChanges: 0,
  previousPublished: 0,
  published: 0,
  valueChanges: 0,
  changedStatuses: 0,
  previousSensitive: 0,
  sensitive: 0,
  nonOperatingProfitFlags: 0,
  limitedInterestCoverageFlags: 0,
  observations: {},
};
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const file of files) {
  const map = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [symbol, r] of Object.entries(map)) {
    assert.ok(!seen.has(symbol), "Overlapping panels");
    seen.add(symbol);
    result.records++;
    const a = priorAtlas(r),
      b = atlasV2(r),
      c = nativeAtlas(r);
    const ap = priorPublish(a),
      bp = publishedAtlas(b),
      cp = nativePublish(c);
    const f0 = priorFinancial(r),
      f1 = latestFinancialEvidence(r),
      f2 = nativeFinancial(r);
    assert.ok(equal(b, c), symbol + " raw Atlas");
    assert.ok(equal(bp, cp), symbol + " published Atlas");
    assert.ok(
      equal(equityScenarioDisplay(r, b), nativeDisplay(r, c)),
      symbol + " Atlas display",
    );
    assert.ok(equal(f1, f2), symbol + " financial periods");
    result.atlasRawParity++;
    result.atlasPublicationParity++;
    result.atlasDisplayParity++;
    result.financialPeriodParity++;
    result.previousPublished += Number(!!ap.cases);
    result.published += Number(!!bp.cases);
    result.valueChanges += Number(!equal(ap.cases, bp.cases));
    result.changedStatuses += Number(a.status !== b.status);
    result.previousSensitive += Number(
      !!ap.cases && a.status === "High sensitivity",
    );
    result.sensitive += Number(!!bp.cases && b.status === "High sensitivity");
    result.nonOperatingProfitFlags += Number(
      b.reasons.some((t) => t.includes("operating income is not")),
    );
    result.limitedInterestCoverageFlags += Number(
      b.reasons.some((t) => t.includes("less than 3×")),
    );
    if (
      f0.latest?.end === f1.latest?.end &&
      f0.latest?.filed !== f1.latest?.filed
    )
      result.amendedFilingDates++;
    const metrics = [
      "revenue",
      "operatingIncome",
      "netIncome",
      "operatingCashFlow",
      "capex",
      "fcf",
      "weightedShares",
    ];
    if (metrics.some((k) => f0.latest?.[k] !== f1.latest?.[k]))
      result.latestCoreFinancialChanges++;
    const f = f1.latest;
    if (f && f.fcf != null && f.operatingCashFlow != null && f.capex != null) {
      const expected = f.operatingCashFlow - f.capex;
      if (
        f.capex < 0 ||
        Math.abs(f.fcf - expected) >
          1e-9 * Math.max(1, Math.abs(f.fcf), Math.abs(expected))
      ) {
        result.invalidCashIdentities++;
      } else result.validCashIdentities++;
    } else result.unavailableCashIdentities++;
    // The two user-reported examples, if present. These are observations,
    // never inputs to calculation or values used for tuning.
    if (symbol === "APP" || symbol === "META")
      result.observations[symbol] = {
        previousCases: ap.cases,
        cases: bp.cases,
        priorStatus: a.status,
        status: b.status,
        period: f?.end,
        methods: b.methods.map((m) => ({ name: m.name, base: m.values[1] })),
      };
  }
  console.error("Checked records:", result.records);
}
assert.equal(result.invalidCashIdentities, 0);
console.log(JSON.stringify(result, null, 2));
