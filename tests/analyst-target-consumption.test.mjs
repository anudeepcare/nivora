import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEodFundamentals } from "../lib/eodhd-normalize.ts";
import { createSentiSenseClient } from "../lib/sentisense-api.ts";
import { withTargetBand, needsTargetBand } from "../lib/analyst-target-band.ts";
import { consensusOutlook } from "../lib/outlook.ts";
import { targetsEstimates } from "../lib/targets-estimates.ts";
import { equityScenarioDisplay } from "../lib/equity-scenario-display.ts";
import { aurynDecision } from "../lib/auryn-decision.ts";

// Synthetic data exercises normalization, the provider adapter and the same
// default models and presentation functions used for real research.
const retrievedAt = "2026-12-23T22:00:00Z";
const updatedAt = "2026-12-21T21:04:59Z";
function research(symbol) {
  return {
    ...normalizeEodFundamentals(
      symbol,
      {
        General: {
          Code: symbol,
          Type: "Common Stock",
          Exchange: symbol === "FPS" ? "NYSE" : "NASDAQ",
          CountryISO: ["IREN", "NBIS"].includes(symbol) ? "AU" : "US",
          CurrencyCode: "USD",
          UpdatedAt: "2026-12-22",
        },
        AnalystRatings: { TargetPrice: 65, Hold: 4 },
        Financials: { Income_Statement: { currency_symbol: "USD" } },
      },
      retrievedAt,
    ),
    quote: {
      price: 50,
      currency: "USD",
      asOf: "2026-12-23T21:00:00Z",
      stale: false,
    },
    retrievedAt,
    history: [],
    filings: [],
    issues: [],
  };
}
function adapter(ticker) {
  return createSentiSenseClient({
    key: "fixture",
    now: () => Date.parse(retrievedAt),
    fetcher: async () =>
      Response.json({
        isPreview: false,
        data: {
          ticker,
          targetLow: 35,
          targetMean: 55,
          targetHigh: 70,
          numberOfAnalysts: 9,
          updatedAt,
          updatedAtEpoch: Date.parse(updatedAt) / 1000,
        },
      }),
  });
}
test("synthetic US listings consume one target cohort across Forecasts and Overview without supplying Atlas or Pace", async () => {
  for (const symbol of ["SOFI", "IREN", "NBIS", "FPS", "FOS"]) {
    const r = research(symbol);
    assert.equal(needsTargetBand(r), true, symbol);
    const result = await adapter(symbol)(symbol, "consensus");
    assert.equal(result.status, "available", symbol);
    const next = withTargetBand(r, result);
    const panel = equityScenarioDisplay(next);
    assert.equal(panel.basis, "analyst-band", symbol);
    assert.deepEqual(panel.values, [35, 55, 70]);
    const forecasts = targetsEstimates(next);
    assert.equal(forecasts.targetAnalysts, 9);
    assert.deepEqual(forecasts.consensus, consensusOutlook(next));
    assert.equal(forecasts.consensus.target, panel.values[1]);
    assert.equal(Date.parse(forecasts.consensus.asOf), Date.parse(updatedAt));
    assert.equal(next.evidence.consensus.hold, 4);
    assert.equal(r.evidence.consensus.target, 65);
    const decide = (input) =>
      aurynDecision(input, { now: Date.parse(retrievedAt) });
    const decision = decide(next);
    assert.equal(decision.atlas.cases, null);
    assert.deepEqual(decision.actions, decide(r).actions);
    assert.equal(decision.pace.eligibleLevel, decide(r).pace.eligibleLevel);
  }
});
test("FOS and FPS are distinct instrument identities through both transport and merge", async () => {
  const r = research("FOS");
  const other = await adapter("FPS")("FOS", "consensus");
  assert.equal(other.status, "subject-mismatch");
  assert.equal(withTargetBand(r, other), r);
  const exact = await adapter("FPS")("FPS", "consensus");
  assert.equal(withTargetBand(r, exact), r);
  assert.equal(equityScenarioDisplay(r).values, null);
});
