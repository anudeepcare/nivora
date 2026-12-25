import test from "node:test";
import assert from "node:assert/strict";
import {
  atlasDiscountedCashValue as dcf,
  matureCashMargin as transition,
  guardedPayoutMultiple as payout,
} from "../lib/atlas-value-v2.ts";
import {
  withEarningsChecks,
  readSentiSenseEPS,
  withSentiSenseEPS,
} from "../lib/eps-reconciliation.ts";

test("Payout guard stays continuous through the EPS stress threshold and decreases with discount rate", () => {
  for (const [loss, positive] of [
    [false, true],
    [true, false],
    [false, false],
  ]) {
    let last = 0;
    for (let step = 1; step <= 3000; step++) {
      const forecast = step / 200;
      const values = [0.09, 0.1, 0.11].map(
        (rate) =>
          forecast *
          payout(50, 0.15, 1, forecast, loss, positive, rate).multiple,
      );
      assert.ok(values[0] >= values[1] && values[1] >= values[2]);
      assert.ok(
        values[1] >= last - 1e-8 && values[1] - last <= 50 / 200 + 1e-7,
      );
      assert.ok(values[1] <= 50 * forecast + 1e-8);
      last = values[1];
    }
  }
  assert.equal(payout(50, 0.15, 1, 1.5, false, true).multiple, 50);
  assert.ok(payout(50, 0.15, 1, 2, false, true).multiple < 50);
  assert.equal(payout(50, 0.15, 1, 2, false, false).multiple, 50);
  assert.equal(payout(50, -2, 1, 2, false, true), null);
});
const periods = [5, 6, 7, 6, 6].map((capex, k) => ({
  start: 2020 + k + "-01-01",
  end: 2020 + k + "-12-31",
  filed: 2021 + k + "-02-01",
  basis: "GAAP",
  revenue: 100,
  fcf: 20 + k,
  currency: "USD",
  capex,
}));
const current = {
  start: "2025-01-01",
  end: "2025-12-31",
  filed: "2026-02-01",
  revenue: 100,
  fcf: 10,
  capex: 18,
  basis: "GAAP",
  currency: "USD",
};
const fade = (x, history = periods) => transition(history, x, "2026-05-01");
test("Cash projection preserves actual year one, normalizes only unusual reinvestment and discounts mature cash once", () => {
  const factor = fade(current).ratio;
  assert.ok(factor > 1 && factor <= 2.1);
  assert.equal(fade({ ...current, capex: 6 }), null);
  assert.equal(fade({ ...current, fcf: 25 }), null);
  assert.equal(
    fade(
      current,
      periods.map((p, i) => (i === 0 ? { ...p, fcf: -1 } : p)),
    ),
    null,
  );
  assert.equal(
    fade(
      current,
      periods.map((p, i) => (i === 0 ? { ...p, filed: "2028-12-31" } : p)),
    ),
    null,
  );
  assert.equal(dcf(10, 0, 0.1, 0, 0, 0, NaN), null);
  let pv = 0;
  for (let year = 1; year <= 10; year++)
    pv += (10 * (1 + ((year - 1) / 9) * (factor - 1))) / 1.1 ** year;
  pv += (10 * factor) / 0.1 / 1.1 ** 10;
  assert.ok(Math.abs(dcf(10, 0, 0.1, 0, 0, 0, factor) - pv) < 1e-9);
  let prior = Infinity;
  for (let i = 0; i < 3000; i++) {
    const x = { ...current, capex: i / 100, fcf: 30 - i / 100 };
    const v = dcf(x.fcf, 0.1, 0.1, 0.025, 0.01, 0.1, fade(x)?.ratio ?? 1);
    assert.ok(v <= prior + 1e-7);
    prior = v;
  }
});
const period = "2026-09-30",
  now = "2026-11-26T13:00:00Z";
const report = () => ({
  company: {
    assetType: "stock",
    currency: "USD",
    exchange: "NYSE",
    symbol: "SAMPLE",
  },
  quote: { currency: "USD" },
  facts: [],
  retrievedAt: now,
  evidence: {
    source: "EODHD",
    reportingCurrency: "USD",
    trailingEps: {
      periodEnd: period,
      value: 4,
      eodhd: 4,
      eodhdPeriodEnd: period,
      currency: "USD",
      source: "EODHD",
      status: "single-source",
    },
    earnings: [
      {
        period,
        date: "2026-11-12",
        actual: 1.3,
        estimate: 1.2,
        surprise: 8.3,
        currency: "USD",
      },
    ],
    estimates: [
      {
        eps: 1.2,
        epsLow: 1.1,
        epsHigh: 1.3,
        date: period,
        frequency: "Quarterly",
        currency: "USD",
      },
    ],
  },
});
const response = (dataset) => ({
  dataset,
  symbol: "SAMPLE",
  source: "SentiSense",
  retrievedAt: now,
  status: "available",
  isPreview: false,
  data: {
    ticker: "SAMPLE",
    reportedCurrency: "USD",
    ...(dataset === "trailingPE"
      ? {
          trailing: {
            basis: "GAAP_DILUTED",
            statementsOverdue: false,
            periodEndDate: period,
            epsTTM: 4,
          },
        }
      : {
          timeframe: "quarterly",
          periods: [period, "2026-06-30", "2026-03-31", "2025-12-31"].map(
            (end, i) => ({
              periodEndDate: end,
              filingDate: new Date(Date.parse(end) + 30 * 86400000)
                .toISOString()
                .slice(0, 10),
              fiscalYear: end.slice(0, 4),
              fiscalPeriod: ["Q3", "Q2", "Q1", "Q4"][i],
              epsDiluted: 1,
              periodMonths: 3,
              reportedCurrency: "USD",
            }),
          ),
        }),
  },
});
test("Aligned TTM readings can still mask a quarterly GAAP difference. Reconcile within the request budget.", async () => {
  const r = report(),
    calls = [];
  const res = await readSentiSenseEPS(
    r,
    async (s, d) => {
      calls.push(d);
      return response(d);
    },
    500,
    () => Date.parse(now),
  );
  assert.deepEqual(calls, ["trailingPE", "fundamentalsQuarterly"]);
  const checked = withSentiSenseEPS(r, res.current, res.quarters);
  assert.equal(checked.evidence.filedEps.value, 1);
  assert.equal(checked.evidence.trailingEps.value, 4);
  const row = checked.evidence.earnings[0];
  assert.equal(row.gaapDiluted, 1);
  assert.equal(row.basisReview, true);
  assert.equal(row.actual, 1.3);
  assert.equal(row.estimate, 1.2);
  assert.equal(row.surprise, null);
  assert.deepEqual(withEarningsChecks(checked), checked);
  assert.equal(
    withSentiSenseEPS(checked, res.current, null).evidence.filedEps,
    undefined,
  );
  assert.deepEqual(r, report());
});
test("Historical estimate conflict and ambiguous duplicates pause the comparison even without a second provider", () => {
  for (const mutate of [
    (e) => (e.earnings[0].estimate = 1.09),
    (e) => e.earnings.push({ ...e.earnings[0], actual: 4 }),
    (e) => (e.earnings[0].currency = "EUR"),
    (e) => (e.lastSplitDate = "2026-10-01"),
  ]) {
    const x = report();
    mutate(x.evidence);
    for (const row of withEarningsChecks(x).evidence.earnings) {
      assert.equal(row.basisReview, true);
      assert.equal(row.surprise, null);
    }
  }
  const x = report();
  x.evidence.earnings[0].actual = 0;
  assert.equal(withEarningsChecks(x).evidence.earnings[0].surprise, -100);
});
