import test from "node:test";
import assert from "node:assert/strict";
import { assessDecision } from "../lib/auryn-decision.ts";

for (const ownsPosition of [true, false]) {
  test("Growth review preserves the funding and solvency gates for " + (ownsPosition ? "holdings" : "entries"), () => {
    const input = {
      ownsPosition, growthEligible: false, growthCandidate: true, confirmedPace: 4,
      priceUsable: true, financialsUsable: true, business: "weak", value: "unassessed",
      extended: false, distress: false, deterioration: false, insolvency: false,
      record: {business:"fail", uptrend:false, deepFall:true}
    };
    assert.deepEqual(assessDecision(input),{action:"Review",code:"growthReview"});
    for (const [flag, code] of [["distress","funding"],["deterioration","deterioration"],["insolvency","insolvency"]]) {
      assert.deepEqual(assessDecision({...input,[flag]:true}), {
        action: ownsPosition ? (flag === "insolvency" ? "Sell" : "Reduce") : "Avoid",
        code
      });
    }
    assert.equal(assessDecision({...input,growthCandidate:false}).code,"record");
    assert.equal(assessDecision({...input,financialsUsable:false}).code,"financials");
    assert.equal(assessDecision({...input,priceUsable:false}).code,"price");
  });
}

test("operating loss and investment spending require separate cash evidence", () => {
  const x = {ownsPosition:true, financialsUsable:true, priceUsable:true, business:"weak",
    confirmedPace:4, record:{business:"fail", uptrend:false, deepFall:true}};
  for (const operatingBurn of [false, undefined]) {
    assert.equal(assessDecision({...x,operatingBurn}).action,"Review");
    assert.equal(assessDecision({...x,operatingBurn,distress:true}).action,"Reduce");
  }
  assert.equal(assessDecision({...x,operatingBurn:true}).action,"Reduce");
  assert.equal(assessDecision({...x,operatingBurn:true,ownsPosition:false}).action,"Avoid");
});
