import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { demoData } from "./fixtures/demo.ts";
import {
  companyBook,
  concentration,
  series,
  changes,
} from "../lib/report30.ts";
import { renderBook } from "../lib/pdf30.ts";
const r = demoData.research.MSFT;
const g = {
  overview: true,
  technicals: true,
  financials: true,
  news: true,
  analysts: true,
  business: true,
  value: true,
};
test("direct PDF is valid and quick mode is one page", async () => {
  for (const full of [false, true]) {
    const b = companyBook({ ...r, demo: true }, g, full);
    const data = await renderBook(b);
    const doc = await PDFDocument.load(data);
    if (full) assert.ok(doc.getPageCount() > 3);
    else assert.equal(doc.getPageCount(), 1);
  }
});
test("access filters report contents", () => {
  const b = companyBook({ ...r, issues: [] }, {}, true);
  assert.equal(b.sheets[0].chart, undefined);
  assert.equal(b.sheets[0].rows.length, 1);
  assert.equal(b.sheets.length, 2);
});
test("weights include lots once", () => {
  const x = concentration([
    { symbol: "A", value: 2 },
    { symbol: "B", value: 3 },
    { symbol: "A", value: 1 },
  ]);
  assert.equal(x.effective, 2);
  assert.equal(x.total, 6);
});
test("incompatible statement currency never forms a trend", () => {
  const a = {
    scope: "annual",
    metric: "revenue",
    currency: "USD",
    start: "2024-01-01",
    end: "2024-12-31",
    value: 1,
  };
  const b = {
    ...a,
    currency: "EUR",
    start: "2025-01-01",
    end: "2025-12-31",
    value: 2,
  };
  assert.equal(series([a, b], "revenue").length, 1);
  assert.deepEqual(changes([a, b]), []);
});
import { replay } from "../lib/report30.ts";
test("replay rejects uncovered dates and calculates running peak losses", () => {
  const data = {
    history: [100, 125, 100, 110].map((close, i) => ({
      close,
      time: "2026-01-0" + (i + 1),
    })),
    quote: { currency: "USD" },
    retrievedAt: "2026-01-05",
  };
  assert.equal(replay(data, "2025-01-01", false).length, 0);
  assert.match(replay(data, "2026-01-01", false)[1].value, /-20.00%/);
});
