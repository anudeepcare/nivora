import test from "node:test";
import assert from "node:assert/strict";
import { demoData } from "./fixtures/demo.ts";
import { settledPriceBars } from "../lib/price-reference.ts";

for (const [ticker, report] of Object.entries(demoData.research)) {
  test(ticker + " preview daily movement reconciles with completed history", () => {
    const bars = settledPriceBars(report, Date.parse(report.retrievedAt));
    const close = bars.at(-1), prior = bars.at(-2);
    assert.equal(close.close, report.quote.price);
    assert.equal(close.open, prior.close);
    assert.ok(Math.abs((close.close / prior.close - 1) * 100 - report.quote.changePct) < 1e-8);
  });
}
