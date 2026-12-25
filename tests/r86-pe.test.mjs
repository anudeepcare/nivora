import test from "node:test";
import assert from "node:assert/strict";
import {
  eodTrailingEps,
  withSentiSenseEPS,
} from "../lib/eps-reconciliation.ts";
import { settledEarningsRatios } from "../lib/price-reference.ts";
import { projectResearch } from "../lib/access-policy.ts";
import { valueDesk } from "../lib/research-desks.ts";

const period = "2026-09-30";
const date = "2026-12-24";
const now = "2026-12-25T01:15:00.000Z";
function report() {
  return {
    retrievedAt: now,
    company: {
      symbol: "TEST",
      assetType: "stock",
      exchange: "NASDAQ",
      currency: "USD",
    },
    quote: { currency: "USD", price: 543.21, asOf: now },
    history: [
      {
        time: date,
        open: 502,
        high: 510,
        low: 492,
        close: 505.65,
        volume: 100,
      },
    ],
    facts: [],
    evidence: {
      trailingEps: eodTrailingEps(14.85, period, "USD", "USD", now),
      reportingCurrency: "USD",
      multiples: { TrailingPE: 33.43, ForwardPE: 16.58 },
      estimates: [{ date: "2027-12-31", eps: 20.8355 }],
      earnings: [],
      highlights: {},
    },
  };
}
function packet(patch = {}, exported = false) {
  const pe = {
    trailing: {
      basis: "GAAP_DILUTED",
      epsTTM: 14.86,
      periodEndDate: period,
      statementsOverdue: false,
    },
    forward: {
      basis: "ADJUSTED_CONSENSUS",
      epsNTM: 20.8867,
      notMeaningful: false,
      estimatesRefreshedOn: date,
      ...patch,
    },
  };
  const stamp = "2026-12-24T23:00:00Z";
  return exported
    ? {
        ticker: "TEST",
        tool: "get_financials",
        schemaVersion: 1,
        generatedAt: stamp,
        data: {
          pe,
          statements: { currency: { code: "USD" }, timeframe: "quarterly" },
        },
      }
    : {
        symbol: "TEST",
        status: "available",
        isPreview: false,
        source: "SentiSense",
        dataset: "trailingPE",
        retrievedAt: stamp,
        data: { ticker: "TEST", reportedCurrency: "USD", ...pe },
      };
}

test("TTM and NTM P/E divide the same settled close by their own earnings series", () => {
  const source = report();
  for (const isExport of [true, false]) {
    const r = withSentiSenseEPS(source, packet({}, isExport));
    const pe = settledEarningsRatios(r);
    assert.deepEqual(pe, {
      date,
      close: 505.65,
      ttm: 505.65 / 14.86,
      ntm: 505.65 / 20.8867,
    });
    assert.deepEqual(
      valueDesk(r)
        .metrics.slice(0, 2)
        .map((m) => m.value),
      [pe.ttm, pe.ntm],
    );
    assert.equal(r.evidence.trailingEps.ntm.refreshed, date);
    assert.equal(r.evidence.estimates, source.evidence.estimates);
    assert.equal(r.evidence.multiples, source.evidence.multiples);
    assert.equal(
      projectResearch(r, { enabled: true, features: { analysts: true } })
        .evidence.trailingEps,
      undefined,
    );
  }
});
test("NTM requires explicit positive adjusted consensus on a dated matching share basis", () => {
  for (const patch of [
    { currency: "CAD" },
    { reportedCurrency: "EUR" },
    { symbol: "OTHER" },
    { ticker: "OTHER" },
    { epsNTM: "21" },
    { epsNTM: 0 },
    { epsNTM: -1 },
    { epsNTM: Infinity },
    { basis: "GAAP_DILUTED" },
    { notMeaningful: true },
    { unavailableReason: "no coverage" },
    { estimatesRefreshedOn: null },
    { estimatesRefreshedOn: "2026-09-31" },
    { estimatesRefreshedOn: "2026-12-25" },
    { estimatesRefreshedOn: "2026-08-01" },
  ]) {
    const r = withSentiSenseEPS(report(), packet(patch));
    assert.equal(r.evidence.trailingEps.ntm, undefined);
    assert.equal(settledEarningsRatios(r).ntm, null);
  }
  const split = report();
  split.evidence.lastSplitDate = "2026-09-28";
  assert.equal(
    withSentiSenseEPS(split, packet({ estimatesRefreshedOn: "2026-09-27" }))
      .evidence.trailingEps.ntm,
    undefined,
  );
});
test("No stale or pre-split comparison, fabricated close or positive trailing ratio on a loss", () => {
  const r = withSentiSenseEPS(report(), packet());
  assert.equal(settledEarningsRatios({ ...r, history: [] }), null);
  assert.equal(
    settledEarningsRatios({ ...r, priceObservedAt: "2027-01-02" }),
    null,
  );
  assert.equal(
    settledEarningsRatios({ ...r, quote: { currency: "EUR" } }),
    null,
  );
  assert.equal(
    settledEarningsRatios({
      ...r,
      evidence: { ...r.evidence, lastSplitDate: "2026-12-25" },
    }),
    null,
  );
  r.evidence.trailingEps.value = -1;
  assert.equal(settledEarningsRatios(r).ttm, null);
  assert.equal(valueDesk(r).metrics[0].value, null);
});
