import assert from "node:assert/strict";
import test from "node:test";
import { salesScenario } from "../lib/atlas-value-v2.ts";

const year = 365.25 * 86400000;
const end = "2025-12-31";
const target = "2026-12-31";
const run = (
  day,
  mid = 1280,
  amounts = [100, 100, 100, 100, 105, 110, 115, 120],
) => {
  const facts = [],
    history = [];
  for (const [i, value] of amounts.entries()) {
    const date = (day) =>
      new Date(Date.UTC(2024, 3 + 3 * i, day)).toISOString().slice(0, 10);
    const end = date(0),
      filed = date(30);
    facts.push(
      {
        metric: "shares",
        id: "eodhd:TEST:Balance_Sheet:quarterly:" + end,
        scope: "instant",
        unit: "shares",
        end,
        filed,
        value,
      },
      {
        metric: "revenue",
        scope: "quarterly",
        currency: "USD",
        unit: "USD",
        end,
        filed,
        value: 250,
      },
    );
    history.push({ time: date(31), close: 19 + i });
  }
  return salesScenario(
    {
      company: {},
      quote: { currency: "USD" },
      evidence: { source: "EODHD" },
      facts,
    },
    {
      date: target,
      currency: "USD",
      revenueAnalysts: 4,
      revenueLow: mid * 0.8,
      revenue: mid,
      revenueHigh: mid * 1.2,
    },
    history,
    day,
    null,
    Date.parse(day),
  );
};

test("sales per share compounds from the last balance sheet to the forecast year end", () => {
  const count = 120 * 1.2 ** ((Date.parse(target) - Date.parse(end)) / year);
  const projected = [1024, 1280, 1536]
    .map((v) => (v / count).toFixed(2))
    .join(" / $");
  for (const day of ["2026-03-16", "2026-05-29"]) {
    const row = run(day);
    assert.ok(row.inputs.includes("$" + projected));
    assert.equal(row.values[1], row.discountTest[1]);
  }
});

test("with the same reports and sales forecast only the discount horizon changes", () => {
  const first = "2026-03-16",
    later = "2026-05-29";
  const a = run(first),
    b = run(later);
  const elapsed = (Date.parse(later) - Date.parse(first)) / year;
  for (const [key, rates] of [
    ["values", [1.13, 1.1, 1.09]],
    ["discountTest", [1.09, 1.1, 1.11]],
  ]) {
    rates.forEach((rate, i) =>
      assert.ok(Math.abs(b[key][i] / a[key][i] - rate ** elapsed) < 1e-12),
    );
  }
});

test("forecast sales per share stay below the existing eligibility floor as time passes", () => {
  // $590 / ~144 forecast shares is below half the reported $1000 / 120.
  for (const day of ["2026-03-16", "2026-05-29"])
    assert.equal(run(day, 590), null);
});

test("flat shares and buybacks do not create assumed future issuance or buybacks", () => {
  const day = "2026-03-16";
  for (const amounts of [
    Array(8).fill(100),
    [120, 120, 120, 120, 115, 110, 105, 100],
  ]) {
    const row = run(day, 1000, amounts);
    assert.ok(row.inputs.includes("$8.00 / $10.00 / $12.00"));
  }
});

test("four observations label the missing year-over-year share comparison", () => {
  const row = run("2026-03-16", 1000, Array(7).fill(100));
  assert.match(row.inputs, /flat assumption without a prior-year comparison/);
  assert.match(row.inputs, /2025-09-30 to 2026-12-31/);
});
