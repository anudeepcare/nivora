import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEodFundamentals } from "../lib/eodhd-normalize.ts";
import { projectResearch } from "../lib/access-policy.ts";
import {
  readSentiSenseEPS,
  withSentiSenseEPS,
} from "../lib/eps-reconciliation.ts";
import {
  createSentiSenseClient,
  SENTISENSE_DATASETS,
} from "../lib/sentisense-api.ts";
const observed = "2026-12-24T22:00:00Z";
const stamp = "2026-12-24T23:00:00Z";
const end = "2026-09-30";
function input(v = -0.28, period = end, currency = "USD", split = null) {
  const data = normalizeEodFundamentals(
    "TEST",
    {
      General: {
        Code: "TEST",
        Type: "Common Stock",
        CountryISO: "US",
        Exchange: "NYSE",
        CurrencyCode: "USD",
        UpdatedAt: "2026-12-24",
      },
      Financials: { Income_Statement: { currency_symbol: currency } },
      Highlights: {
        DilutedEpsTTM: v,
        MostRecentQuarter: period,
        EarningsShare: 777,
      },
      SplitsDividends: { LastSplitDate: split },
    },
    stamp,
  );
  return {
    ...data,
    quote: { currency: "USD" },
    retrievedAt: stamp,
    history: [],
  };
}
const trailing = (eps = 0.1) => ({
  ticker: "TEST",
  reportedCurrency: "USD",
  trailing: {
    basis: "GAAP_DILUTED",
    epsTTM: eps,
    periodEndDate: end,
    statementsOverdue: false,
  },
  forward: { basis: "ADJUSTED_CONSENSUS", epsNTM: 750 },
});
const history = () => ({
  ticker: "TEST",
  timeframe: "quarterly",
  periods: [
    [end, "Q3", -0.13],
    ["2026-06-30", "Q2", -0.68],
    ["2026-03-31", "Q1", 2.01],
    ["2025-12-31", "Q4", -1.07],
  ].map(([date, label, eps]) => ({
    fiscalPeriod: label,
    fiscalYear: date.slice(0, 4),
    periodEndDate: date,
    periodMonths: 3,
    reportedCurrency: "USD",
    epsDiluted: eps,
    epsBasic: 100,
  })),
});
function packet(data = trailing(), dataset = "trailingPE") {
  return {
    symbol: "TEST",
    status: "available",
    isPreview: false,
    sampleCompany: false,
    source: "SentiSense",
    dataset,
    retrievedAt: observed,
    data,
  };
}
const quarters = () => packet(history(), "fundamentalsQuarterly");
test("R85: Diluted EPS keeps raw disclosures, sign, period and source separate from forward EPS", () => {
  const r = input();
  const x = withSentiSenseEPS(r, packet(), quarters());
  assert.equal(x.evidence.highlights.DilutedEpsTTM, -0.28);
  assert.deepEqual(x.evidence.trailingEps, {
    value: 0.1,
    eodhd: -0.28,
    sentisense: 0.1,
    periodEnd: end,
    eodhdPeriodEnd: end,
    sentiPeriodEnd: end,
    currency: "USD",
    status: "divergent",
    source: "SentiSense",
    fourQuarterSum: 0.13,
  });
  assert.equal(r.evidence.trailingEps.status, "single-source");
  assert.equal(x.evidence.earnings, r.evidence.earnings);
  assert.equal(x.evidence.estimates, r.evidence.estimates);
  assert.equal(x.facts, r.facts);
});
test("R85: EODHD uses a valid trailing period and neither guesses currency nor fills missing EPS", () => {
  for (const x of [
    input(Infinity),
    input(null),
    input(1, "2026-02-30"),
    input(1, "2026-12-28"),
    input(1, "2025-12-31"),
    input(1, end, "CNY"),
    input(1, end, "USD", "2026-12-23"),
  ])
    assert.equal(x.evidence.trailingEps, undefined);
  assert.equal(input(0).evidence.trailingEps.value, 0);
});
test("R85: the REST and exported SentiSense formats use the same GAAP diluted reconciliation", () => {
  const r = input(),
    d = {
      tool: "get_financials",
      schemaVersion: 1,
      ticker: "TEST",
      generatedAt: observed,
      data: {
        statements: {
          timeframe: "quarterly",
          currency: { code: "USD" },
          periods: history().periods.map(
            ({ fiscalYear, fiscalPeriod, epsDiluted }) => ({
              fiscalPeriod,
              fiscalYear,
              income: { epsDiluted },
            }),
          ),
        },
        pe: { trailing: trailing().trailing },
      },
    };
  assert.deepEqual(
    withSentiSenseEPS(r, d).evidence.trailingEps,
    withSentiSenseEPS(r, packet(), quarters()).evidence.trailingEps,
  );
  d.data.statements.periods[1].fiscalYear = "2024";
  assert.equal(withSentiSenseEPS(r, d).evidence.trailingEps.source, "EODHD");
  d.isPreview = true;
  assert.equal(withSentiSenseEPS(r, d), r);
});
test("R85: an unavailable, late, stale, wrong-basis or mismatched TTM cannot replace EODHD", () => {
  const r = input();
  for (const patch of [
    { basis: "ADJUSTED_CONSENSUS" },
    { epsTTM: null },
    { epsTTM: "1" },
    { periodEndDate: "2026-06-30" },
    { periodEndDate: "2026-09-31" },
    { statementsOverdue: true },
    { unavailableReason: "overdue" },
  ]) {
    const p = packet();
    Object.assign(p.data.trailing, patch);
    assert.equal(withSentiSenseEPS(r, p, quarters()), r);
  }
  for (const patch of [
    { symbol: "OTHER" },
    { isPreview: true },
    { sampleCompany: true },
    { status: "restricted" },
    { retrievedAt: "2026-12-25" },
    { retrievedAt: "2026-12-11" },
    { dataset: "consensus" },
    { source: "Other" },
  ])
    assert.equal(
      withSentiSenseEPS(r, { ...packet(), ...patch }, quarters()),
      r,
    );
  for (const patch of [
    { ticker: "OTHER" },
    { reportedCurrency: "EUR" },
    { isPreview: true },
  ])
    assert.equal(
      withSentiSenseEPS(r, packet({ ...trailing(), ...patch }), quarters()),
      r,
    );
});
test("R85: an unsupported conflict keeps the primary EPS and flags disagreement", () => {
  const r = input();
  for (const patch of [
    { fiscalPeriod: "Q4" },
    { epsDiluted: null },
    { reportedCurrency: "EUR" },
    { periodMonths: 6 },
    { ticker: "OTHER" },
    { periodEndDate: "2026-04-30" },
    { epsDiluted: 20 },
    { filingDate: "2026-12-25" },
  ]) {
    const rec = quarters();
    Object.assign(rec.data.periods[1], patch);
    const eps = withSentiSenseEPS(r, packet(), rec).evidence.trailingEps;
    assert.equal(eps.status, "divergent");
    assert.equal(eps.source, "EODHD");
    assert.equal(eps.value, -0.28);
    assert.equal(eps.sentisense, 0.1);
  }
  assert.equal(
    withSentiSenseEPS(input(-0.01), packet(trailing(0.01))).evidence.trailingEps
      .status,
    "divergent",
  );
});
test("R85: provider traffic is deduplicated, cached, bounded and restricted to eligible listings", async () => {
  const calls = [];
  const read = createSentiSenseClient({
    key: "fixture",
    now: () => Date.parse(observed),
    fetcher: async (url, init) => {
      calls.push(url);
      assert.equal(init.cache, "no-store");
      assert.ok(init.signal);
      const data = url.includes("/pe?") ? trailing() : history();
      return Response.json(data);
    },
  });
  assert(!SENTISENSE_DATASETS.includes("trailingPE"));
  const r = input(),
    [a, b] = await Promise.all([
      readSentiSenseEPS(r, read, 4000, () => Date.parse(stamp)),
      readSentiSenseEPS(r, read, 4000, () => Date.parse(stamp)),
    ]);
  assert.deepEqual(a, b);
  assert.deepEqual(calls, [
    "https://app.sentisense.ai/api/v1/stocks/fundamentals/pe?ticker=TEST",
    "https://app.sentisense.ai/api/v1/stocks/fundamentals/history?ticker=TEST&timeframe=quarterly&limit=40",
  ]);
  assert.equal(
    withSentiSenseEPS(r, a.current, a.quarters).evidence.trailingEps.value,
    0.1,
  );
  await readSentiSenseEPS(r, read, 4000, () => Date.parse(stamp));
  assert.equal(calls.length, 2);
  assert.equal(await readSentiSenseEPS(input(1, end, "EUR"), read), null);
  assert.equal(
    await readSentiSenseEPS(r, () => new Promise(() => {}), 5),
    null,
  );
});
test("R85: an aligned estimate avoids a second request, a delayed history cannot override the fallback", async () => {
  let hits = 0;
  const read = async (_, dataset) => {
    hits++;
    return dataset === "trailingPE" ? packet() : new Promise(() => {});
  };
  const a = await readSentiSenseEPS(input(0.12), read, 10, () =>
    Date.parse(stamp),
  );
  assert.equal(hits, 1);
  assert.equal(
    withSentiSenseEPS(input(0.12), a.current, a.quarters).evidence.trailingEps
      .status,
    "aligned",
  );
  const b = await readSentiSenseEPS(input(), read, 10, () => Date.parse(stamp));
  assert.equal(hits, 3);
  assert.equal(b.quarters, null);
  assert.equal(
    withSentiSenseEPS(input(), b.current, b.quarters).evidence.trailingEps
      .source,
    "EODHD",
  );
});
test("R85: an analyst-only account cannot receive reconciled financials via projection", () => {
  const r = withSentiSenseEPS(input(), packet(), quarters());
  const a = { enabled: true, owner: false, features: { analysts: true } };
  const hidden = projectResearch(r, a);
  assert(!JSON.stringify(hidden).includes("trailingEps"));
  assert.deepEqual(hidden.evidence.highlights, {});
  a.features.overview = true;
  assert.equal(projectResearch(r, a).evidence.trailingEps.value, 0.1);
});

test("R85: a missing aggregate currency needs four explicit USD quarters tied to two fiscal totals", () => {
  const reported = (date, currency_symbol, n) => ({
    date,
    currency_symbol,
    filing_date: date,
    totalRevenue: n,
    netIncome: -n * 0.2,
  });
  const income = {
    currency_symbol: null,
    quarterly: ["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"].map(
      (d) => reported(d, "USD", 50),
    ),
    yearly: [reported(end, null, 200), reported("2025-09-30", "USD", 150)],
  };
  const read = (x) =>
    normalizeEodFundamentals(
      "TEST",
      {
        General: {
          Code: "TEST",
          CurrencyCode: "USD",
          Type: "Common Stock",
          Exchange: "NYSE",
        },
        Highlights: { MostRecentQuarter: end, DilutedEpsTTM: 1 },
        Financials: { Income_Statement: x },
      },
      stamp,
    ).evidence;
  assert.equal(read(income).trailingEps.value, 1);
  for (const mutate of [
    (x) => (x.quarterly[1].currency_symbol = null),
    (x) => (x.quarterly[1].currency_symbol = "EUR"),
    (x) => (x.quarterly[2].date = "2026-06-30"),
    (x) => (x.quarterly[3].filing_date = "2028-01-15"),
    (x) => (x.yearly[1].currency_symbol = null),
    (x) => (x.yearly[0].netIncome = -10),
    (x) => (x.yearly[0].totalRevenue = 15),
    (x) => (x.currency_symbol = "EUR"),
  ]) {
    const copy = structuredClone(income);
    mutate(copy);
    assert.equal(read(copy).trailingEps, undefined);
  }
});
