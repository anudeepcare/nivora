import test from "node:test";
import assert from "node:assert/strict";
import * as eod from "../lib/eodhd-normalize.ts";
const now = "2026-12-23T12:00:00Z";
const row = {
  code: "FPS.US",
  date: "2027-09-30",
  period: "+1y",
  earningsEstimateAvg: "2.5",
  earningsEstimateLow: "1.9",
  earningsEstimateHigh: "3",
  revenueEstimateAvg: "2000000000",
  earningsEstimateNumberOfAnalysts: "9",
};
const payload = (...rows) => ({
  type: "Trends",
  symbols: "FPS.US",
  trends: [rows],
});
test("documented calendar/trends response preserves fiscal year, EPS, revenue and reporting currency", () => {
  const values = eod.normalizeEodCalendarTrends(
    "FPS",
    payload(row),
    "USD",
    now,
  );
  assert.equal(values.length, 1);
  assert.equal(values[0].frequency, "Annual");
  assert.equal(values[0].date, "2027-09-30");
  assert.equal(values[0].eps, 2.5);
  assert.equal(values[0].revenue, 2e9);
  assert.equal(values[0].analysts, 9);
});
test("calendar/trends refuses wrong symbols, unknown currencies, stale periods, quarterly rows and conflicting duplicates", () => {
  assert.deepEqual(
    eod.normalizeEodCalendarTrends(
      "FPS",
      payload({ ...row, code: "NBIS.US" }),
      "USD",
      now,
    ),
    [],
  );
  assert.deepEqual(
    eod.normalizeEodCalendarTrends("FPS", payload(row), null, now),
    [],
  );
  assert.deepEqual(
    eod.normalizeEodCalendarTrends(
      "FPS",
      payload(
        { ...row, date: "2024-09-30" },
        { ...row, date: "2027-03-31", period: "+1q" },
      ),
      "USD",
      now,
    ),
    [],
  );
  assert.deepEqual(
    eod.normalizeEodCalendarTrends(
      "FPS",
      payload(row, { ...row, earningsEstimateAvg: "9" }),
      "USD",
      now,
    ),
    [],
  );
  assert.equal(
    eod.normalizeEodCalendarTrends("FPS", payload(row, row), "USD", now).length,
    1,
  );
});
