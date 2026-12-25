import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEodFundamentals } from "../lib/eodhd-normalize.ts";
import { latestFinancialEvidence } from "../lib/analysis.ts";

const end = "2026-09-30";
const day = "2026-12-01T12:00:00Z";
const read = (raw, asOf = day) => normalizeEodFundamentals("TEST", raw, asOf);
function fixture() {
  const dates = ["2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", end];
  const statement = (fields, stock = false) => {
    const row = (date, annual = false) => ({
      date,
      currency_symbol: date === end ? null : "USD",
      filing_date: date === end ? "2026-11-12" : date,
      ...Object.fromEntries(
        Object.entries(fields).map(([k, n]) => [
          k,
          annual && !stock ? 4 * n : n,
        ]),
      ),
    });
    return {
      currency_symbol: null,
      quarterly: dates.map((d) => row(d)),
      yearly: [row(dates[0], true), row(end, true)],
    };
  };
  const inc = statement({ totalRevenue: 100, netIncome: -5 });
  inc.yearly[1].filing_date = "2026-11-07";
  return {
    General: {
      Code: "TEST",
      CurrencyCode: "USD",
      Type: "Common Stock",
      Exchange: "NYSE",
      CountryISO: "US",
    },
    Highlights: { MostRecentQuarter: end, DilutedEpsTTM: -0.5 },
    Financials: {
      Income_Statement: inc,
      Cash_Flow: statement({
        totalCashFromOperatingActivities: 20,
        capitalExpenditures: -4,
      }),
      Balance_Sheet: statement(
        {
          totalAssets: 200,
          totalLiab: 140,
          totalStockholderEquity: 60,
          commonStockSharesOutstanding: 40,
        },
        true,
      ),
    },
  };
}

test("A missing Q4 and fiscal-year currency requires a full cross-statement tie, with no backdating", () => {
  const raw = fixture();
  const result = read(raw),
    rows = result.facts.filter((f) => f.end === end);
  assert.equal(result.evidence.reportingCurrency, "USD");
  assert.equal(result.evidence.trailingEps.value, -0.5);
  assert.ok(rows.length > 0);
  assert.ok(
    rows.every(
      (f) => f.filed === "2026-11-12" && f.form.includes("USD reconciled"),
    ),
  );
  assert.equal(rows.find((f) => f.metric === "shares").currency, null);
  assert.deepEqual(
    rows
      .filter((f) => f.metric === "revenue")
      .map((f) => [f.start, f.scope, f.currency, f.value]),
    [
      ["2025-10-01", "annual", "USD", 400],
      ["2026-07-01", "quarterly", "USD", 100],
    ],
  );
  const { latest } = latestFinancialEvidence({
    ...result,
    retrievedAt: day,
    quote: { currency: "USD" },
  });
  assert.equal(latest.end, end);
  assert.equal(latest.fcf, 64);
  assert.equal(latest.netIncome, -20);
  assert.equal(
    raw.Financials.Income_Statement.quarterly[4].currency_symbol,
    null,
  );
  const early = read(raw, "2026-11-11T23:59:00Z");
  assert.equal(
    early.facts.some((f) => f.end === end),
    false,
  );
  assert.equal(early.evidence.reportingCurrency, null);
});

test("A USD quote, incomplete statements, conflicting currencies or mismatched fiscal totals cannot fill a gap", () => {
  for (const change of [
    (x) => delete x.Cash_Flow,
    (x) => (x.Income_Statement.quarterly[1].currency_symbol = null),
    (x) => (x.Income_Statement.yearly[0].currency_symbol = "CAD"),
    (x) => (x.Balance_Sheet.quarterly[3].currency_symbol = "CAD"),
    (x) => (x.Cash_Flow.yearly[0].currency_symbol = null),
    (x) => x.Income_Statement.yearly[1].netIncome++,
    (x) => x.Income_Statement.quarterly[3].totalRevenue++,
    (x) => x.Cash_Flow.yearly[1].capitalExpenditures++,
    (x) => x.Cash_Flow.quarterly[1].totalCashFromOperatingActivities++,
    (x) => x.Balance_Sheet.quarterly[4].totalLiab++,
    (x) => (x.Cash_Flow.quarterly[2].filing_date = "2026-03-29"),
    (x) => (x.Income_Statement.quarterly[1].date = "2026-02-20"),
    (x) => (x.Income_Statement.quarterly[1].date = "2026-02-31"),
    (x) =>
      x.Income_Statement.quarterly.push({ ...x.Income_Statement.quarterly[4] }),
    (x) => (x.Cash_Flow.quarterly[3].date = "2026-06-28"),
    (x) => (x.Balance_Sheet.yearly[0].date = "2025-07-31"),
  ]) {
    const raw = fixture();
    change(raw.Financials);
    const result = read(raw);
    assert.equal(result.evidence.reportingCurrency, null, change.toString());
    assert.equal(
      result.facts.some((f) => f.end === end),
      false,
      change.toString(),
    );
  }
  const raw = fixture();
  raw.Financials.Cash_Flow.quarterly[4].currency_symbol = "EUR";
  const result = read(raw);
  assert.equal(result.evidence.reportingCurrency, null);
  assert.equal(
    result.facts.find((f) => f.end === end && f.metric === "capex").currency,
    "EUR",
  );
});

test("Rejected and foreign-currency rows cannot shift the start date of a later USD quarter", () => {
  for (const invalid of [
    { currency_symbol: null },
    { currency_symbol: "EUR" },
    { filing_date: "2027-01-02" },
    { filing_date: "2026-04-15" },
  ]) {
    const raw = fixture();
    for (const block of Object.values(raw.Financials)) {
      block.quarterly[4].currency_symbol = "USD";
      block.quarterly.push({
        ...block.quarterly[2],
        date: "2026-04-30",
        filing_date: "2026-05-07",
        ...invalid,
      });
    }
    const result = read(raw);
    const rows = result.facts.filter(
      (f) => f.end === "2026-06-30" && f.scope === "quarterly",
    );
    assert.ok(rows.length && rows.every((f) => f.start === "2026-04-01"));
    const { latest } = latestFinancialEvidence({
      ...result,
      retrievedAt: day,
      quote: { currency: "USD" },
    });
    assert.equal(latest.end, end);
    assert.equal(latest.fcf, 64);
  }
});

function reversals() {
  const a = fixture(),
    income = a.Financials.Income_Statement,
    cash = a.Financials.Cash_Flow;
  income.yearly.pop();
  income.yearly[0].filing_date = "2025-11-30";
  for (const [i, n] of [1, 2, 3, 4, -9].entries()) {
    for (const block of [income, cash])
      Object.assign(block.quarterly[i], {
        netIncome: n,
        currency_symbol: "USD",
      });
  }
  Object.assign(income.quarterly.at(-1), { netIncomeFromContinuingOps: 6 });
  cash.quarterly.at(-1).netIncome = 6;
  return a;
}
function latestProfit(a) {
  return read(a).facts.find(
    (f) => f.scope === "quarterly" && f.end === end && f.metric === "netIncome",
  );
}
test("an exact reversal of two or more prior fiscal quarters requires two agreeing current filing lines", () => {
  const a = reversals(),
    orig = structuredClone(a);
  const f = latestProfit(a);
  assert.equal(f.value, 6);
  assert.match(f.form, /reconciled net income/);
  assert.equal(f.derivedFrom.length, 3);
  assert.deepEqual(a, orig);
  a.Financials.Income_Statement.quarterly.reverse();
  assert.equal(latestProfit(a).value, 6);
});
test("similar losses, broken periods, discontinued results and unconfirmed conflicts keep the reported amount", () => {
  for (const mutate of [
    (i, c, x) => {
      x.netIncome = -9.01;
    },
    (i, c, x) => {
      x.discontinuedOperations = -15;
    },
    (i, c, x) => {
      x.netIncomeApplicableToCommonShares = -9;
    },
    (i, c, x) => {
      x.netIncomeFromContinuingOps = 7;
    },
    (i, c) => {
      c.quarterly.at(-1).currency_symbol = "EUR";
    },
    (i, c) => {
      c.quarterly.at(-1).filing_date = "2026-11-13";
    },
    (i, c) => {
      c.quarterly.push({ ...c.quarterly.at(-1) });
    },
    (i, c) => {
      c.quarterly[1].netIncome = 5;
    },
    (i) => {
      i.quarterly.splice(2, 1);
    },
    (i) => {
      i.yearly = [];
    },
    (i) => {
      i.yearly[0].filing_date = "2027-02-01";
    },
  ]) {
    const a = reversals(),
      i = a.Financials.Income_Statement,
      x = i.quarterly.at(-1);
    mutate(i, a.Financials.Cash_Flow, x);
    assert.equal(latestProfit(a).value, x.netIncome);
  }
});

test("an accepted correction remains dated to the same filing when a later quarter arrives", () => {
  const raw = reversals();
  const before = latestProfit(raw);
  raw.Highlights.MostRecentQuarter = "2026-12-31";
  const next = {
    date: "2026-12-31",
    filing_date: "2027-02-01",
    currency_symbol: "USD",
    netIncome: 11,
  };
  for (const key of ["Income_Statement", "Cash_Flow"])
    raw.Financials[key].quarterly.push({ ...next });
  const after = read(raw, "2027-02-03T00:00:00Z").facts.find(
    (f) => f.end === end && f.scope === "quarterly" && f.metric === "netIncome",
  );
  assert.equal(after.value, 6);
  assert.deepEqual(before, after);
});
