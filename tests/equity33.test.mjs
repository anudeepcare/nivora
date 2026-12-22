import test from "node:test";
import assert from "node:assert/strict";
import { demoData } from "./fixtures/demo.ts";
import { equityBook, researchDesk } from "../lib/equity33.ts";
import { renderBook } from "../lib/pdf30.ts";
import { PDFDocument } from "pdf-lib";
const stock = { ...demoData.research.MSFT, demo: true, snapshot: undefined };
const access = {
  overview: true,
  value: true,
  technicals: true,
  financials: true,
  business: true,
  news: true,
};
test("Rebuild the case without a stored snapshot", async () => {
  const desk = researchDesk(stock, access);
  assert.equal(desk.points.length, 3);
  assert.ok(desk.cash.length && desk.timing.length);
  const book = equityBook(stock, access);
  assert.ok(
    book.sheets.some((s) => s.rows.some((row) => row.label === "Bull case")),
  );
  const bytes = await renderBook(book);
  assert.ok((await PDFDocument.load(bytes)).getPageCount() >= 5);
});
test("Respect a restricted scope", () => {
  const desk = researchDesk(stock, {});
  assert.deepEqual(desk.points, []);
  assert.deepEqual(desk.cash, []);
  assert.deepEqual(desk.timing, []);
});
test("Compact annual comparison keeps the units, dates and direction", () => {
  const book = equityBook(stock, access);
  const rows = book.sheets.flatMap((s) => s.rows);
  const sales = rows.find((r) => r.label === "Sales");
  assert.match(sales.value, /\$251.36B to \$281.7B/);
  assert.match(sales.value, /\+12.1%/);
  assert.match(sales.value, /Jun 2025 to Jun 2026/);
});
