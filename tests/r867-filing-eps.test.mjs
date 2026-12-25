import test from "node:test";
import assert from "node:assert/strict";
import { reconcileFiledEps as resolve } from "../lib/filing-eps.ts";
const period = "2026-09-26",
  filed = "2026-10-22",
  observed = "2026-12-24T17:00:00Z",
  accession = "0000123456-26-000001";
function sample() {
  const dates = [period, "2026-06-27", "2026-03-28", "2025-12-27"];
  const periods = dates.map((end, i) => ({
    fiscalPeriod: ["Q3", "Q2", "Q1", "Q4"][i],
    fiscalYear: end.slice(0, 4),
    income: {
      revenue: 1000,
      netIncome: -12,
      weightedAverageSharesDiluted: 100,
      epsBasic: 99,
      epsDiluted: [-0.12, 0.04, 0.03, 0.1][i],
    },
    ...(i === 0 ? { secFiling: { accession, filed } } : {}),
  }));
  const quarterly = {
    ticker: "TEST",
    tool: "get_financials",
    schemaVersion: 1,
    generatedAt: observed,
    data: {
      statements: {
        timeframe: "quarterly",
        currency: { code: "USD", isUsd: true },
        periods,
      },
      pe: {
        trailing: {
          epsTTM: 0.05,
          basis: "GAAP_DILUTED",
          periodEndDate: period,
          statementsOverdue: false,
        },
      },
    },
  };
  const r = {
    company: {
      symbol: "TEST",
      currency: "USD",
      assetType: "stock",
      exchange: "NASDAQ",
    },
    quote: { currency: "USD" },
    retrievedAt: observed,
    evidence: {
      source: "EODHD",
      reportingCurrency: "USD",
      trailingEps: {
        periodEnd: period,
        sentiPeriodEnd: period,
        value: 0.05,
        sentisense: 0.05,
        source: "SentiSense",
        status: "aligned",
        currency: "USD",
        eodhd: 0.05,
        eodhdPeriodEnd: "2026-09-30",
        fourQuarterSum: 0.05,
      },
      earnings: [{ actual: 42, estimate: 6 }],
    },
    facts: [],
  };
  const rest = {
    source: "SentiSense",
    symbol: "TEST",
    isPreview: false,
    status: "available",
    dataset: "fundamentalsQuarterly",
    retrievedAt: observed,
    data: {
      ticker: "TEST",
      reportedCurrency: "USD",
      timeframe: "quarterly",
      periods: periods.map((x, i) => ({
        fiscalPeriod: x.fiscalPeriod,
        fiscalYear: +x.fiscalYear,
        ...x.income,
        periodMonths: 3,
        periodEndDate: dates[i],
        ...(i === 0 ? { filingDate: filed } : {}),
      })),
    },
  };
  return { r, quarterly, rest };
}
test("Export and REST agree on the fiscal quarter, not the normalized month end or trailing amount", () => {
  const { r, quarterly, rest } = sample(),
    snapshot = structuredClone(r);
  const item = {
    period,
    filed,
    value: -0.12,
    basis: "GAAP_DILUTED",
    currency: "USD",
    source: "SentiSense",
  };
  assert.deepEqual(resolve(r, quarterly), { ...item, accession });
  assert.deepEqual(resolve(r, rest), item);
  assert.equal(resolve(r), undefined);
  assert.deepEqual(r, snapshot);
});
test("An export without a filing date needs matching statement amounts and never invents a filing date", () => {
  const { r, quarterly } = sample();
  delete quarterly.data.statements.periods[0].secFiling;
  assert.equal(resolve(r, quarterly), undefined);
  r.facts = ["netIncome", "revenue"].map((metric) => ({
    metric,
    scope: "quarterly",
    start: "2026-07-01",
    end: "2026-09-30",
    filed,
    basis: "Provider",
    unit: "USD",
    currency: "USD",
    value: metric === "netIncome" ? -12 : 1000,
    accession: "eodhd:TEST:quarterly:2026-09-30:" + filed,
    id: "eodhd:TEST:Income_Statement:quarterly:2026-09-30:" + metric,
  }));
  assert.deepEqual(resolve(r, quarterly), {
    value: -0.12,
    source: "SentiSense",
    basis: "GAAP_DILUTED",
    currency: "USD",
    period,
  });
  r.facts[0].value = -13;
  assert.equal(resolve(r, quarterly), undefined);
});
test("Reject wrong listing, currencies, units, scope, timestamp, split, or conflicting evidence", () => {
  for (const change of [
    ({ r }) => (r.company.foreignListing = true),
    ({ r }) => (r.quote.currency = "EUR"),
    ({ r }) => (r.evidence.lastSplitDate = "2026-09-29"),
    ({ r }) => (r.evidence.trailingEps.status = "divergent"),
    ({ r }) => (r.evidence.trailingEps.eodhdPeriodEnd = "2026-06-30"),
    ({ r }) => (r.evidence.trailingEps.sentisense = 0.06),
    ({ r }) => (r.demo = true),
    ({ r }) => (r.retrievedAt = "2026-02-30T00:00:00Z"),
    ({ r }) =>
      r.facts.push({
        scope: "quarterly",
        metric: "weightedShares",
        end: "2026-09-30",
        value: 100000000,
        unit: "shares",
      }),
  ]) {
    const x = sample();
    change(x);
    for (const v of [x.quarterly, x.rest])
      assert.equal(resolve(x.r, v), undefined, String(change));
  }
});
test("Reject malformed source envelopes and noncomparable quarterly series", () => {
  for (const kind of ["rest", "quarterly"])
    for (const change of [
      (v) => (v.isPreview = true),
      (v) => (v.source = "Other"),
      (v) => (v.ticker = "OTHER"),
      (v) => (v.data.symbol = "OTHER"),
      (v, p) => (p[0].epsBasis = "ADJUSTED"),
      (v, p) => (p[1].reportedCurrency = "EUR"),
      (v, p) => (p[0].periodMonths = 12),
      (v, p) => (p[1].fiscalPeriod = "Q4"),
      (v, p) => p.push({ ...p[0] }),
      (v, p, x) => delete x.epsDiluted,
      (v, p, x) => (x.epsDiluted = Infinity),
      (v, p, x) => (x.epsDiluted = 99),
      (v, p, x) => (x.sharesUnit = "millions"),
      (v, p, x) => (x.epsUnit = "EUR/share"),
      (v, p) => (p[0].filingDate = "2027-01-07"),
      (v, p) => (p[0].periodEndDate = "2026-09-30"),
    ]) {
      const x = sample(),
        v = x[kind],
        p = (v.data.statements || v.data).periods;
      change(v, p, p[0].income || p[0]);
      assert.equal(resolve(x.r, v), undefined, kind + String(change));
    }
});
test("Only discrete, identifiable SEC diluted facts qualify, conflicts with provider or same-quarter SEC records withhold", () => {
  const { r, quarterly } = sample();
  const f = {
    metric: "eps",
    start: "2026-06-28",
    end: period,
    filed,
    form: "10-Q",
    unit: "USD/shares",
    basis: "GAAP",
    scope: "quarterly",
    currency: "USD",
    value: -0.12,
    accession,
    id: [
      "us-gaap",
      "EarningsPerShareDiluted",
      "USD/shares",
      "2026-06-28",
      period,
      accession,
    ].join(":"),
    sourceUrl:
      "https://www.sec.gov/Archives/edgar/data/123456/" +
      accession.replaceAll("-", "") +
      "/",
  };
  r.facts = [f];
  assert.equal(resolve(r)?.source, "SEC");
  assert.equal(resolve(r, quarterly)?.value, -0.12);
  for (const diff of [
    { unit: "shares" },
    { sourceUrl: "https://example.org" },
    { derivedFrom: ["ytd"] },
    { form: "8-K" },
    { accession: "bad" },
    { id: "EarningsPerShareBasic" },
    { value: 0.01 },
  ]) {
    r.facts = [f, { ...f, ...diff }];
    assert.equal(resolve(r), undefined);
  }
  r.facts = [{ ...f, value: 0.01 }];
  assert.equal(resolve(r, quarterly), undefined);
});
test("Do not present a possible annual residual as a directly filed standalone Q4", () => {
  const { r, quarterly } = sample();
  quarterly.data.statements.periods.forEach((p, i) => {
    p.fiscalYear = 2026;
    p.fiscalPeriod = "Q" + (4 - i);
  });
  assert.equal(resolve(r, quarterly), undefined);
});
test("Stale, postdated and contradictory filing metadata cannot establish a period", () => {
  for (const mutate of [
    (q) => (q.generatedAt = "2026-12-23T16:59:59Z"),
    (q) => (q.generatedAt = "2026-12-24T17:00:01Z"),
    (q) => (q.data.statements.ticker = "OTHER"),
    (q) => (q.data.pe.trailing.basis = "ADJUSTED_CONSENSUS"),
    (q) => (q.data.pe.trailing.statementsOverdue = true),
    (q, p) => (p.secFiling.filed = "2026-09-23"),
    (q, p) => (p.secFiling.accession = "0000123456-25-000001"),
    (q, p) => (p.secFiling.filed = "2026-11-31"),
    (q, p) => (p.income.weightedAverageSharesDiluted = 1.25),
  ]) {
    const { r, quarterly } = sample();
    mutate(quarterly, quarterly.data.statements.periods[0]);
    assert.equal(resolve(r, quarterly), undefined, String(mutate));
  }
});
test("A standalone Q4 requires agreement on quarterly earnings, revenue, diluted shares and the per-share result", () => {
  const { r, quarterly } = sample();
  quarterly.data.statements.periods.forEach((p, i) => {
    p.fiscalYear = 2026;
    p.fiscalPeriod = "Q" + (4 - i);
  });
  const common = {
    scope: "quarterly",
    start: "2026-07-01",
    end: "2026-09-30",
    filed,
    basis: "Provider",
    unit: "USD",
    currency: "USD",
    accession: "eodhd:TEST:quarterly:2026-09-30:" + filed,
  };
  r.facts = ["netIncome", "revenue"].map((metric) => ({
    ...common,
    metric,
    value: metric === "netIncome" ? -12 : 1000,
    id: "eodhd:TEST:Income_Statement:quarterly:2026-09-30:" + metric,
  }));
  assert.equal(resolve(r, quarterly), undefined);
  r.facts.push({
    ...common,
    metric: "weightedShares",
    unit: "shares",
    currency: null,
    form: "EODHD split-adjusted weighted-average diluted shares",
    id: r.facts[1].id + ":weightedShares",
    value: 100,
  });
  assert.equal(resolve(r, quarterly).quarterCheck, "cross-checked");
  r.facts[2].value = 101;
  assert.equal(resolve(r, quarterly), undefined);
  r.facts[2].value = 100;
  r.facts[0].value = -18;
  quarterly.data.statements.periods[0].income.netIncome = -18;
  assert.equal(resolve(r, quarterly), undefined);
});
