import test from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { screenerRows } from "./helpers/screener-rows.mjs";

const { compactAmount, exactAmount, issuerName, ScreenerRows, ScreenAmount } =
  screenerRows;

test("insider rows preserve exact shares and USD, including zero and unavailable values", () => {
  assert.equal(compactAmount(624999971, "$"), "$625M");
  assert.equal(exactAmount(624999971, "$"), "$624,999,971");
  assert.equal(compactAmount(4156414), "4.16M");
  assert.equal(exactAmount(4156414), "4,156,414");
  assert.equal(compactAmount(0, "$"), "$0");
  assert.equal(compactAmount(null, "$"), "—");
  assert.equal(compactAmount(0.00078), "0.00078");
  assert.equal(exactAmount(1e-13), "1e-13");
  const html = renderToStaticMarkup(
    React.createElement(ScreenAmount, { amount: 624999971, prefix: "$" }),
  );
  assert.match(html, /title="\$624,999,971"/);
  assert.match(html, /aria-label="\$624,999,971. Show full amount"/);
});

test("normalize filing suffixes without changing mixed case business names or short initials", () => {
  assert.equal(issuerName("LENNAR CORP /NEW/"), "Lennar Corp");
  assert.equal(issuerName("First /NEW/ Corp."), "First /NEW/ Corp.");
  assert.equal(issuerName("ABC INDUSTRIES LLC"), "ABC Industries LLC");
  assert.equal(
    issuerName("Kymera Therapeutics, Inc."),
    "Kymera Therapeutics, Inc.",
  );
});

test("narrow insider reports offer separate research and metric actions, with details initially collapsed", () => {
  const row = {
    ticker: "KYMR",
    subtitle: "Kymera Therapeutics, Inc.",
    path: "/research/KYMR?tab=Ownership",
    primary: { label: "Shares", value: "4.16M" },
    secondary: { label: "Value", value: "$625M" },
    details: [
      ["Trades", "4"],
      ["Latest insider", "Sensitive test string"],
    ],
  };
  const html = renderToStaticMarkup(
    React.createElement(
      ScreenerRows,
      { label: "Insider activity", first: "Company", rows: [row] },
      React.createElement("div", null, "Wide table"),
    ),
  );
  assert.match(html, /href="\/research\/KYMR\?tab=Ownership"/);
  assert.match(
    html,
    /aria-label="KYMR, Shares 4.16M, Value \$625M. Show details"/,
  );
  assert.match(html, /aria-expanded="false"/);
  assert.ok(!html.includes("Sensitive test string"));
  assert.match(html, /Wide table/);
});
