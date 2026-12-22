import test from "node:test";
import assert from "node:assert/strict";
import { answer, evidence, noteHints } from "../lib/local-insight.ts";
const rows = evidence({
  company: { symbol: "ABC" },
  quote: { price: 101, currency: "USD", session: "Closed", stale: true },
  filings: [
    {
      form: "10-K",
      date: "2026-01-01",
      title: "Annual",
      url: "javascript:test",
    },
  ],
  issues: ["Missing quarter"],
});
test("quote freshness", () =>
  assert.match(answer(rows, "price")[0].text, /Older quote/));
test("filing matches form and rejects unsafe links", () => {
  assert.equal(answer(rows, "10-k")[0].url, undefined);
  assert.deepEqual(answer(rows, "10-Q"), []);
});
test("no invented data or predictions", () => {
  for (const q of ["revenue", "should I buy", "predict price", "weather"])
    assert.deepEqual(answer(rows, q), []);
});
test("risk only", () =>
  assert.equal(answer(rows, "stock risks")[0].text, "Missing quarter"));
test("organize without changing decimals", () =>
  assert.deepEqual(
    noteHints("Risk is dilution. Next quarter. Reconsider below 1.25."),
    {
      counterargument: "Risk is dilution",
      milestone: "Next quarter",
      condition: "Reconsider below 1.25",
    },
  ));
