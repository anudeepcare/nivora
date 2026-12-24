import test from "node:test";
import assert from "node:assert/strict";
import { fallbackAnalystEvidence } from "../lib/analyst-forecast-fallback.ts";
import { demoData } from "./fixtures/demo.ts";
const r = { ...demoData.research.MSFT, retrievedAt: "2026-12-23T22:00:00Z" };
const empty = {
  ...r,
  evidence: { ...r.evidence, reportingCurrency: "USD", estimates: [] },
};
const actual = {
  symbol: "MSFT",
  dataset: "estimates",
  status: "available",
  isPreview: false,
  asOf: "2026-12-22",
  retrievedAt: "2026-12-23T21:00:00Z",
  data: {
    ticker: "MSFT",
    reportedCurrency: "USD",
    estimates: [
      {
        periodType: "CURRENT_YEAR",
        fiscalPeriodEnd: "2027-06-30",
        periodLabel: "FY2027",
        estimateLow: 12,
        estimateMean: 14,
        estimateHigh: 16,
        revenueMean: 300e9,
        numberOfAnalysts: 8,
      },
      {
        periodType: "CURRENT_QUARTER",
        fiscalPeriodEnd: "2027-03-31",
        estimateMean: 3,
      },
    ],
  },
};
test("qualifies a dated annual alternative cohort without manufacturing ranges or altering company facts", () => {
  const next = fallbackAnalystEvidence(empty, actual);
  assert.notEqual(next, empty.evidence);
  assert.equal(next.estimates.length, 1);
  assert.equal(next.estimates[0].eps, 14);
  assert.equal(next.estimates[0].revenueLow, null);
  assert.equal(next.estimateObservation.source, "SentiSense analyst estimates");
  assert.equal(next.consensus, empty.evidence.consensus);
});
test("withholds preview, wrong symbols, unknown currency, and contradictory rows", () => {
  for (const result of [
    { ...actual, status: "preview" },
    { ...actual, symbol: "IREN" },
    { ...actual, data: { ...actual.data, reportedCurrency: null } },
    {
      ...actual,
      data: {
        ...actual.data,
        estimates: [
          ...actual.data.estimates,
          { ...actual.data.estimates[0], estimateMean: 15 },
        ],
      },
    },
    { ...actual, asOf: "2025-01-01" },
  ])
    assert.equal(fallbackAnalystEvidence(empty, result), empty.evidence);
});
test("does not replace a complete primary cohort with a second cohort", () => {
  const primary = {
    ...empty,
    evidence: {
      ...empty.evidence,
      updatedAt: "2026-12-22",
      estimates: [
        {
          date: "2027-06-30",
          frequency: "annual",
          period: "FY2027",
          currency: "USD",
          eps: 13,
          epsLow: 12,
          epsHigh: 15,
          revenue: null,
          revenueLow: null,
          revenueHigh: null,
          analysts: 6,
        },
      ],
    },
  };
  assert.equal(fallbackAnalystEvidence(primary, actual), primary.evidence);
});
test("an incomplete alternative cannot replace existing annual estimates", () => {
  const prior = {
    ...empty,
    evidence: {
      ...empty.evidence,
      estimates: [
        {
          date: "2027-06-30",
          frequency: "annual",
          period: "FY2027",
          currency: "USD",
          eps: 13,
          analysts: 6,
        },
      ],
    },
  };
  for (const fields of [
    { estimateHigh: null },
    { estimateLow: 14, estimateHigh: 14 },
    { fiscalPeriodEnd: "2026-12-31" },
  ]) {
    const result = {
      ...actual,
      data: {
        ...actual.data,
        estimates: [{ ...actual.data.estimates[0], ...fields }],
      },
    };
    assert.equal(fallbackAnalystEvidence(prior, result), prior.evidence);
  }
});

test("alternative preserves explicit numeric EPS and revenue bounds, never ambiguous numbers or mixed rows", () => {
  const fallback = (changes) =>
    fallbackAnalystEvidence(empty, {
      ...actual,
      data: {
        ...actual.data,
        estimates: [{ ...actual.data.estimates[0], ...changes }],
      },
    });
  const converted = fallback({
    estimateLow: "12.5",
    estimateMean: "14",
    estimateHigh: "16.0",
    numberOfAnalysts: "8",
    revenueLow: "250000000000",
    revenueHigh: "3.3e11",
  }).estimates[0];
  assert.equal(converted.epsLow, 12.5);
  assert.equal(converted.eps, 14);
  assert.equal(converted.epsHigh, 16);
  assert.equal(converted.analysts, 8);
  assert.equal(converted.revenueLow, 250e9);
  assert.equal(converted.revenueHigh, 330e9);
  for (const fields of [
    { currency: "EUR" },
    { ticker: "OTHER" },
    { periodLabel: "Q3 2027" },
    { estimateMean: "0xF" },
    { estimateLow: "" },
    { estimateLow: "12 USD" },
    { estimateHigh: true },
  ])
    assert.equal(fallback(fields), empty.evidence);
  assert.equal(
    fallbackAnalystEvidence(empty, { ...actual, asOf: "2026-12-24" }),
    empty.evidence,
  );
});

test("a past annual row or an incomplete annual range cannot suppress a qualified whole-cohort replacement", () => {
  const primary = {
    ...empty,
    evidence: {
      ...empty.evidence,
      updatedAt: "2026-12-22",
      estimates: [
        {
          frequency: "yearly",
          period: "FY2026",
          currency: "USD",
          date: "2026-06-30",
          epsLow: 11,
          eps: 12,
          epsHigh: 13,
        },
        {
          frequency: "annual",
          period: "FY2027",
          currency: "USD",
          date: "2027-06-30",
          eps: 13,
        },
        {
          frequency: "Quarterly",
          period: "+1q",
          currency: "USD",
          date: "2027-03-31",
          eps: 3,
        },
      ],
    },
  };
  const next = fallbackAnalystEvidence(primary, actual);
  assert.deepEqual(
    next.estimates.map((x) => x.eps),
    [3, 14],
  );
  assert.equal(primary.evidence.estimates.length, 3);
});

test("documented USD estimates without a currency field recover EPS or whole-dollar revenue from a matching US listing", async () => {
  const { conditionalProjection } = await import(
    "../lib/scenario-projection.ts"
  );
  const base = {
    ...empty,
    history: [],
    facts: [],
    quote: {
      ...empty.quote,
      asOf: empty.retrievedAt,
      stale: false,
      price: 100,
    },
  };
  const annual = {
    periodType: "NEXT_YEAR",
    periodLabel: "+1y",
    fiscalPeriodEnd: "2027-12-31",
    estimateLow: 8,
    estimateMean: 10,
    estimateHigh: 11,
    numberOfAnalysts: 12,
    revenueLow: 100e9,
    revenueMean: 105e9,
    revenueHigh: 110e9,
    numberOfAnalystsRevenue: 15,
  };
  const result = {
    ...actual,
    data: { ticker: "MSFT", surprises: [], estimates: [annual] },
  };
  const next = fallbackAnalystEvidence(base, result);
  assert.equal(next.estimates[0].currency, "USD");
  assert.equal(next.estimates[0].analysts, 12);
  assert.equal(next.estimates[0].revenueAnalysts, 15);
  assert.equal(next.estimates[0].revenueLow, 100e9);
  assert.equal(
    conditionalProjection({ ...base, evidence: next }).cases.length,
    3,
  );
  const revenueOnly = fallbackAnalystEvidence(base, {
    ...result,
    data: {
      ...result.data,
      estimates: [
        {
          ...annual,
          estimateLow: null,
          estimateMean: null,
          estimateHigh: null,
          numberOfAnalysts: null,
        },
      ],
    },
  });
  assert.equal(revenueOnly.estimates[0].eps, null);
  assert.equal(revenueOnly.estimates[0].revenueHigh, 110e9);
  for (const patch of [
    { ticker: "MSFT-B" },
    { ticker: undefined },
    { reportedCurrency: null },
    { currency: "EUR" },
    { surprises: null },
    { estimates: [{ ...annual, periodLabel: "+1q" }] },
    { estimates: [{ ...annual, fiscalPeriodEnd: null }] },
  ])
    assert.equal(
      fallbackAnalystEvidence(base, {
        ...result,
        data: { ...result.data, ...patch },
      }),
      base.evidence,
    );
  for (const research of [
    { ...base, company: { ...base.company, exchange: "XETRA" } },
    { ...base, quote: { ...base.quote, currency: "GBP" } },
    { ...base, evidence: { ...base.evidence, reportingCurrency: "EUR" } },
    { ...base, evidence: { ...base.evidence, reportingCurrency: null } },
  ])
    assert.equal(fallbackAnalystEvidence(research, result), research.evidence);
});
