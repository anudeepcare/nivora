import test from "node:test";
import assert from "node:assert/strict";
import { reviewStatements } from "../lib/statement-review.ts";
import { withSentiSenseEPS } from "../lib/eps-reconciliation.ts";
import { projectResearch } from "../lib/access-policy.ts";
import { normalizeEodFundamentals } from "../lib/eodhd-normalize.ts";

const end = "2026-09-30",
  file = "2026-10-28",
  stamp = "2026-11-05T08:00:00Z";
function sample(name = "EXAMPLE") {
  const m = 1e6;
  const row = { date: end, currency_symbol: "USD", filing_date: file };
  const statement = (x) => ({
    quarterly: [{ ...row, ...x }],
    currency_symbol: "USD",
  });
  const normalized = normalizeEodFundamentals(
    name,
    {
      General: {
        Code: name,
        CountryISO: "US",
        Exchange: "NYSE",
        Type: "Common Stock",
        CurrencyCode: "USD",
      },
      Highlights: {
        MostRecentQuarter: end,
        DilutedEpsTTM: 4,
        DividendShare: "1.77",
      },
      Financials: {
        Income_Statement: statement({
          totalRevenue: 1000 * m,
          netIncome: 100 * m,
          operatingIncome: 190 * m,
          grossProfit: 400 * m,
          costOfRevenue: 600 * m,
        }),
        Cash_Flow: statement({
          capitalExpenditures: 50 * m,
          totalCashFromOperatingActivities: 200 * m,
          totalCashflowsFromInvestingActivities: -90 * m,
        }),
      },
    },
    stamp,
  );
  const r = {
    ...normalized,
    retrievedAt: stamp,
    issues: [],
    history: [],
    filings: [],
    quote: { currency: "USD" },
  };
  const period = {
    fiscalPeriod: "Q3",
    fiscalYear: "2026",
    income: {
      revenue: 1000 * m,
      netIncome: 100 * m,
      operatingIncome: 200 * m,
      operatingMarginPercent: 20,
      grossProfit: 400 * m,
      costOfRevenue: 600 * m,
      epsDiluted: 1,
    },
    cashFlow: {
      operatingCashFlow: 200 * m,
      investingCashFlow: -90 * m,
      freeCashFlow: 110 * m,
    },
  };
  const packet = {
    tool: "get_financials",
    ticker: name,
    schemaVersion: 1,
    generatedAt: stamp,
    data: {
      statements: {
        periods: [period],
        timeframe: "quarterly",
        currency: { code: "USD", isUsd: true },
      },
      pe: {
        trailing: {
          basis: "GAAP_DILUTED",
          statementsOverdue: false,
          periodEndDate: end,
          epsTTM: 4,
        },
      },
    },
  };
  return { packet, period, r };
}
const find = (r, key) => r.facts.find((f) => f.metric === key);
test("Statement review preserves raw gaps, selects anchored operating income and identifies spending proxy", () => {
  for (const s of ["EXAMPLE", "ANOTHER"]) {
    const { packet, r } = sample(s);
    const old = structuredClone(r),
      result = withSentiSenseEPS(r, packet);
    assert.equal(r.evidence.highlights.DividendShare, 1.77);
    assert.deepEqual(r, old);
    const v = result.evidence.statementReview;
    assert.equal(v.period, end);
    assert.equal(v.compared, 5);
    assert.deepEqual(
      v.differences.map((d) => [d.original, d.alternative, d.resolution]),
      [
        [190e6, 200e6, "reported"],
        [150e6, 110e6, "cash-proxy"],
      ],
    );
    assert.equal(find(result, "capex").value, 90e6);
    assert.equal(find(result, "operatingIncome").value, 200e6);
    assert.equal(
      find(result, "operatingIncome").derivedFrom[0],
      find(old, "operatingIncome").id,
    );
    assert.equal(find(result, "operatingIncome").basis, "Provider");
    assert.match(find(result, "operatingIncome").id, /^auryn:/);
    assert.equal(reviewStatements(result, packet), result);
    const limited = projectResearch(result, {
      enabled: true,
      features: { analysts: true },
    });
    assert.equal(limited.evidence?.statementReview, undefined);
    assert.equal(limited.evidence?.statementInputs, undefined);
  }
});
test("Reject unverified quarter, stale packet, foreign, unit and duplicate evidence", () => {
  for (const change of [
    ({ packet }) => {
      packet.generatedAt = "2026-11-05T08:00:01Z";
    },
    ({ packet }) => {
      packet.generatedAt = "2026-10-30T08:00:00Z";
    },
    ({ packet }) => {
      packet.data.statements.currency.isUsd = false;
    },
    ({ packet }) => {
      packet.data.statements.periods.push(packet.data.statements.periods[0]);
    },
    ({ packet }) => {
      packet.ticker = "DIFFERENT";
    },
    ({ period }) => {
      period.income.isPreview = true;
    },
    ({ period }) => {
      period.income.unit = "millions";
    },
    ({ period }) => {
      period.sampleCompany = true;
    },
    ({ period }) => {
      period.periodMonths = 12;
    },
    ({ period }) => {
      period.cashFlow.currency = "GBP";
    },
    ({ period }) => {
      period.income.isAdjusted = true;
    },
    ({ r }) => {
      r.facts.push(r.facts[0]);
    },
    ({ r }) => {
      r.demo = true;
    },
    ({ r }) => {
      r.facts[0].accession = "unknown";
    },
    ({ r }) => {
      r.facts[0].filed = "2027-01-01";
    },
    ({ r }) => {
      r.company.foreignListing = true;
    },
    ({ r }) => {
      r.evidence.reportingCurrency = "CAD";
    },
    ({ r }) => {
      r.evidence.lastSplitDate = "2026-10-15";
    },
  ]) {
    const a = sample();
    change(a);
    const result = withSentiSenseEPS(a.r, a.packet);
    assert.equal(result.evidence.statementReview, undefined, String(change));
    assert.deepEqual(result.facts, a.r.facts);
  }
});
test("A narrower cash definition stays separate, conflicting operating margins keep the source values", () => {
  const { r, period, packet } = sample();
  period.cashFlow.freeCashFlow = 175e6;
  period.income.operatingMarginPercent = 10;
  const after = withSentiSenseEPS(r, packet);
  assert.equal(after.facts, r.facts);
  assert.deepEqual(
    after.evidence.statementReview.differences.map((d) => d.resolution),
    ["review", "separate"],
  );
  assert.equal(after.evidence.statementReview.unresolved, 1);
});
test("Flat dated REST packets and saved exports use the same accounting checks", () => {
  const { r, packet, period } = sample();
  const rpacket = (dataset, payload) => ({
    source: "SentiSense",
    status: "available",
    symbol: "EXAMPLE",
    isPreview: false,
    retrievedAt: stamp,
    dataset,
    data: { ticker: "EXAMPLE", reportedCurrency: "USD", ...payload },
  });
  const rest = rpacket("fundamentalsQuarterly", {
    timeframe: "quarterly",
    periods: [
      {
        ...period.income,
        ...period.cashFlow,
        fiscalPeriod: "Q3",
        fiscalYear: 2026,
        periodEndDate: end,
        periodMonths: 3,
        filingDate: file,
      },
    ],
  });
  const pe = rpacket("trailingPE", packet.data.pe);
  const exp = withSentiSenseEPS(r, packet),
    current = withSentiSenseEPS(r, pe, rest);
  assert.deepEqual(current.facts, exp.facts);
  assert.deepEqual(
    current.evidence.statementReview,
    exp.evidence.statementReview,
  );
  rest.data.periods[0].periodEndDate = "2026-06-30";
  assert.equal(
    withSentiSenseEPS(r, pe, rest).evidence.statementReview,
    undefined,
  );
});

test("Bank gross and after-cost revenue remain on distinct bases", () => {
  const { r, packet, period } = sample();
  r.evidence.profile = { industry: "Banks - Diversified" };
  find(r, "revenue").value = 400e6;
  period.income.operatingIncome = find(r, "operatingIncome").value;
  period.cashFlow.freeCashFlow = 150e6;
  const result = withSentiSenseEPS(r, packet);
  assert.equal(result.facts, r.facts);
  const [rev] = result.evidence.statementReview.differences;
  assert.equal(rev.resolution, "separate");
  assert.equal(rev.original, 400e6);
  assert.equal(rev.alternative, 1000e6);
  assert.match(rev.reason, /credit provisions/);
  const original = find(r, "costOfRevenue");
  const interest = {
    ...original,
    metric: "interestExpense",
    id: original.id.replace("costOfRevenue", "interestExpense"),
    value: 500e6,
  };
  r.facts.push(interest);
  r.evidence.statementInputs.interestBridge = 500e6;
  const bridge = withSentiSenseEPS(r, packet).evidence.statementReview;
  assert.match(bridge.summary, /\$500 million net of interest/);
  assert.match(bridge.summary, /remaining \$100 million/);
  assert.equal(bridge.differences[0].resolution, "separate");
  delete r.evidence.statementInputs.interestBridge;
  assert.doesNotMatch(
    withSentiSenseEPS(r, packet).evidence.statementReview.summary,
    /net of interest/,
  );
  find(r, "costOfRevenue").value = 500e6;
  assert.equal(
    withSentiSenseEPS(r, packet).evidence.statementReview.unresolved,
    1,
  );
});

test("A discrepant income block requires an independent parent bridge, margin checks and diluted shares", () => {
  const { r, packet, period } = sample();
  find(r, "revenue").value = 970e6;
  find(r, "netIncome").value = 97e6;
  find(r, "grossProfit").value = 370e6;
  Object.assign(period.income, {
    bottomLineNetIncome: 100e6,
    weightedAverageSharesDiluted: 100e6,
    netMarginPercent: 10,
  });
  period.cashFlow.freeCashFlow = 150e6;
  const run = () => withSentiSenseEPS(r, packet);
  assert.equal(run().facts, r.facts);
  r.evidence.statementInputs.parentBridge = 100e6;
  const result = run();
  assert.deepEqual(
    result.evidence.statementReview.differences.map((d) => d.resolution),
    ["reported", "reported", "reported"],
  );
  assert.equal(find(result, "revenue").value, 1000e6);
  assert.equal(find(result, "grossProfit").value, 400e6);
  assert.equal(find(result, "netIncome").value, 100e6);
  period.income.weightedAverageSharesDiluted = 1e6;
  assert.equal(run().facts, r.facts);
  period.income.weightedAverageSharesDiluted = 100e6;
  period.income.netMarginPercent = 11;
  assert.equal(run().facts, r.facts);
});

test("Prior year-to-date spending must reproduce exactly before using an inferred quarter", () => {
  const { r, packet, period } = sample();
  period.income.operatingIncome = find(r, "operatingIncome").value;
  period.cashFlow.freeCashFlow = 110.5e6;
  const cap = find(r, "capex");
  const row = (start, end, filed, scope, value) => ({
    ...cap,
    start,
    end,
    filed,
    scope,
    value,
    id: ["eodhd", "EXAMPLE", "Cash_Flow", scope, end, "capex"].join(":"),
    accession: ["eodhd", "EXAMPLE", scope, end, filed].join(":"),
  });
  r.facts.push(
    row("2025-01-01", "2025-12-31", "2026-02-06", "annual", 200e6),
    row("2026-01-01", "2026-03-31", "2026-04-28", "quarterly", 23e6),
    row("2026-04-01", "2026-06-30", "2026-07-28", "quarterly", 27e6),
  );
  const run = () => withSentiSenseEPS(r, packet);
  assert.equal(find(run(), "capex").value, 89.5e6);
  cap.value++;
  assert.equal(run().facts, r.facts);
  cap.value--;
  period.cashFlow.investingCashFlow = -75e6;
  assert.equal(run().facts, r.facts);
});
