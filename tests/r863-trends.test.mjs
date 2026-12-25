import { test } from "node:test";
import assert from "node:assert/strict";
import {
  reportedEpsTrend,
  fundamentalTrends,
} from "../lib/equity-scenario-display.ts";
import { demoData } from "./fixtures/demo.ts";
test("forecast requires eight finite observations, preserves losses, and limits single-quarter effects", () => {
  assert.equal(reportedEpsTrend([1, 2, 3, 4]), null);
  assert.equal(reportedEpsTrend([1, 2, 3, 4, NaN, 2, 3, 4]), null);
  assert.deepEqual(reportedEpsTrend([1, 1, 1, 1, 2, 2, 2, 2]), {
    current: 8,
    next: 10,
  });
  assert.deepEqual(reportedEpsTrend([1, 1, 1, 1, 1, 1, 1, 5]), {
    current: 8,
    next: 8,
  });
  assert.equal(reportedEpsTrend([1, 1, 1, 1, -1, -1, -1, -1]).next, -8);
  assert.equal(reportedEpsTrend([2, 2, 2, 2, 1, 1, 1, 9]).next, 12);
  assert.equal(reportedEpsTrend([2, 1, 3, 2, 5, 3, 5, 4]).next, 21);
});
function fixture() {
  const r = structuredClone(demoData.research.MSFT);
  const end = r.facts
    .filter((f) => f.metric === "revenue" && f.scope === "annual")
    .sort((a, b) => b.end.localeCompare(a.end))[0].end;
  r.retrievedAt = new Date(Date.parse(end) + 86400000 * 89).toISOString();
  const earnings = Array.from({ length: 8 }, (_, i) => {
    const period = new Date(
      Date.parse(end) - Math.round((7 - i) * 91.25) * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    return {
      period,
      date: new Date(Date.parse(period) + 86400000 * 30)
        .toISOString()
        .slice(0, 10),
      currency: "USD",
      actual: 1,
    };
  });
  r.evidence = { source: "EODHD", reportingCurrency: "USD", earnings };
  return r;
}
test("cash and sales need operating evidence and EPS rejects stale, split, foreign, future or contradictory reports", () => {
  const make = (r) => fundamentalTrends(r, "financial");
  const sample = fixture();
  assert.deepEqual(
    make(sample)?.rows.map((x) => x.label),
    ["EPS · report series"],
  );
  for (const mutate of [
    (r) => {
      r.evidence.earnings[5].date = "2099-01-01";
    },
    (r) => {
      r.evidence.earnings.push({ ...r.evidence.earnings[0], actual: 2 });
    },
    (r) => {
      r.evidence.lastSplitDate = r.evidence.earnings[3].period;
    },
    (r) => {
      r.company.foreignListing = true;
    },
    (r) => {
      r.quote.currency = "EUR";
    },
    (r) => {
      r.retrievedAt = "2099-01-01";
    },
  ]) {
    const r = structuredClone(sample);
    mutate(r);
    assert.equal(make(r), undefined);
  }
});
