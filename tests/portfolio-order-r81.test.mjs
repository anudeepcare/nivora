import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import ts from "typescript";
const page = fs.readFileSync("components/PortfolioPage.tsx", "utf8");
const { compareHolding, holdingName } = new Function(
  ts.transpileModule(page.slice(page.indexOf("type HoldingKey =")), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText + ";return {compareHolding,holdingName}",
)();
const row = (symbol, value, assetType = "stock") => ({
  position: { symbol, assetType },
  value,
  pnl: value,
  returnPct: value,
  weight: value,
});
const data = [
  row("Z", -94),
  row("B", 0),
  row("A", 0),
  row("C", null),
  row("D", null),
];
const sorted = (key, arr = data) =>
  arr
    .toSorted((a, b) => compareHolding(a, b, key))
    .map((x) => x.position.symbol)
    .join("");
test("Both sort directions leave unpriced positions last and break ties by ticker", () => {
  for (const key of ["value", "pnl", "returnPct", "weight"]) {
    assert.equal(sorted(key), "ABZCD");
    assert.equal(sorted(key + "-asc"), "ZABCD");
  }
  assert.equal(sorted("ticker"), "ABCDZ");
  assert.equal(sorted("ticker-desc"), "ZDCBA");
});
test("Cash has no security weight, even with a known value", () => {
  const arr = [row("USD", 400, "cash"), row("MSFT", 100)];
  assert.equal(sorted("weight", arr), "MSFTUSD");
  assert.equal(sorted("value", arr), "USDMSFT");
});
test("Avoid displaying the same symbol twice in holdings", () => {
  assert.equal(holdingName("IREN", " iren "), null);
  assert.equal(holdingName("APP", " AppLovin "), "AppLovin");
  assert.equal(holdingName("CASH", null), null);
});
