import test from "node:test";
import assert from "node:assert/strict";
import {
  questionScope,
  compareQuarter,
  askEvidencePlan,
} from "../lib/ask-evidence.ts";
const groups = {
  timing: [
    "Buy now or wait",
    "Should I buy APP today?",
    "Is this a good time?",
    "Explain the Pace reading",
    "When could it reach P2?",
    "Can I average down?",
    "Should I add more?",
    "What is a reasonable entry?",
    "Time to sell?",
    "Hold or wait?",
    "Too late to enter?",
    "Is APP worth it?",
  ],
  value: [
    "Is it expensive?",
    "How cheap is it?",
    "Atlas for APP",
    "What is fair value?",
    "Bear case?",
    "What is the upside?",
    "Is APP overvalued?",
    "Show valuation",
    "How much downside?",
    "Base and bull scenarios",
  ],
  chart: [
    "How is momentum?",
    "Explain RSI",
    "What does the chart say?",
    "Moving average?",
    "What is the trend?",
    "Show technicals",
  ],
  news: [
    "Why is APP falling?",
    "What happened today?",
    "Why is it down?",
    "What caused the drop?",
    "Any catalysts?",
    "Why did it jump?",
  ],
  simple: [
    "Explain like I am five",
    "Plain English please",
    "Keep it simple",
    "ELI5",
    "Simplify that",
    "For a beginner",
  ],
};
for (const [k, qs] of Object.entries(groups))
  for (const q of qs)
    test(q, () => assert.equal(questionScope(q, "APP")[k], true));
for (const [q, p] of Object.entries({
  "APP vs META": "META",
  "META vs APP": "META",
  "compare APP with NVDA": "NVDA",
  "Compare APP and PLTR": "PLTR",
  "APP versus $MSFT": "MSFT",
  "APP vs meta?": "META",
  "Compare APP to SOFI": "SOFI",
  "APP vs BRK.B": "BRK.B",
}))
  test(q, () => assert.equal(questionScope(q, "APP").peer, p));
for (const [q, n] of Object.entries({
  "What if APP drops 20%?": -20,
  "If it falls by 5%": -5,
  "Down 100%": -100,
  "If APP jumps 12.5%": 12.5,
  "What if it rises by 8%?": 8,
  "Moves -4%": -4,
  "APP up 15%": 15,
}))
  test(q, () => assert.equal(questionScope(q, "APP").shock, n));
for (const q of [
  "Revenue drops 25%",
  "Price drops 101%",
  "If earnings grow 20%",
  "It moves 20%",
  "How do earnings compare with operating cash flow?",
  "Revenue vs last year",
  "Net income vs cash flow",
  "Price vs its sector",
  "Compare cash and debt",
])
  test(q, () => {
    let x = questionScope(q, "APP");
    assert.equal(x.peer, undefined);
    assert.equal(x.shock, undefined);
  });
test("carry subject across follow-up", () => {
  let s = questionScope("What about next year?", "APP", [
    "APP vs META",
    "Explain the valuation",
  ]);
  assert.equal(s.peer, "META");
  assert.equal(s.value, true);
});
test("news exclusion", () =>
  assert.equal(questionScope("Why down today? Skip news", "APP").news, false));
test("no private account question", () =>
  assert.ok(askEvidencePlan("How is my portfolio doing?", "APP").error));
test("same-quarter comparisons only", () => {
  const a = {
    label: "revenue · 2026-06-30 · quarterly",
    period: "2026-06-30",
    unit: "USD",
    value: 123,
  };
  for (const b of [
    { ...a, unit: "EUR" },
    { ...a, period: "2026-03-31" },
    { ...a, value: null },
  ])
    assert.deepEqual(compareQuarter([a], [b], "APP", "META"), []);
  assert.equal(compareQuarter([a], [a], "APP", "META").length, 1);
  assert.equal(compareQuarter([a, a], [a], "APP", "META").length, 0);
});
for (const q of [
  "Is net profit backed by operating cash flow?",
  "Does OCF cover earnings?",
  "Net income vs cash flow from operations",
])
  test(q, () => assert.equal(questionScope(q, "APP").cashPair, true));
for (const q of [
  "Compare annual net income and operating cash flow",
  "OCF vs earnings growth",
  "Compare OCF and earnings YoY",
  "Operating cash flow and net income quarter-over-quarter",
  "OCF vs earnings for two years",
  "Earnings and operating cash flow over three quarters",
])
  test(q, () => assert.equal(questionScope(q, "APP").cashPair, false));

test("APP earnings vs OCF stays with APP instead of routing to a second ticker", () => {
  const scope = questionScope("APP earnings vs OCF?", "APP");
  assert.equal(scope.peer, undefined);
  assert.equal(scope.cashPair, true);
});
