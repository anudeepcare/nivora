import test from "node:test";
import assert from "node:assert/strict";
import { modelAssessment } from "../lib/model-assessment.ts";
import { demoData } from "./fixtures/demo.ts";
const r = demoData.research.MSFT;
test("assessment distinguishes conditional cash sensitivities from published analyst evidence", () => {
  const m = modelAssessment(r);
  assert.equal(m.family, "operating-company");
  assert.ok(m.methods.find((x) => x.key === "cash"));
  assert.ok(
    m.methods.every((x) => typeof x.reason === "string" && x.reason.length > 0),
  );
  assert.equal(
    m.methods.some((x) => "target" in x),
    false,
  );
});
test("specialist businesses and crypto never inherit generic cash or earnings model availability", () => {
  for (const [symbol, asset, sector] of [
    ["IREN", "stock", "Technology"],
    ["ASTS", "stock", "Communication Services"],
    ["NU", "stock", "Financial Services"],
    ["ETH/USD", "crypto", ""],
  ]) {
    const x = {
      ...r,
      company: {
        ...r.company,
        symbol,
        assetType: asset,
        sector,
        description: demoData.research[symbol]?.company.description,
      },
      evidence: {
        ...r.evidence,
        profile: {
          ...r.evidence?.profile,
          sector,
          industry: sector === "Financial Services" ? "Banks" : "",
        },
      },
    };
    const m = modelAssessment(x);
    assert.equal(m.methods.find((x) => x.key === "cash").status, "unsuitable");
    assert.ok(m.next.length > 0);
  }
});
test("missing financial inputs never manufacture a model or fair-value target", () => {
  const m = modelAssessment({ ...r, facts: [], evidence: undefined });
  assert.notEqual(m.methods.find((x) => x.key === "cash").status, "available");
  assert.equal(
    m.methods.some((x) => "target" in x),
    false,
  );
});
