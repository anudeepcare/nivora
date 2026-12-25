import assert from "node:assert/strict";
import test from "node:test";
import { atlasV2 } from "../lib/atlas-value-v2.ts";
import { demoData } from "./fixtures/demo.ts";

function sample(previous = 7e9, current = 7.35e9) {
  const r = structuredClone(demoData.research.MSFT);
  r.company.symbol = "EXAMPLE";
  r.evidence = {
    source: "EODHD",
    reportingCurrency: "USD",
    updatedAt: "2026-10-16",
    profile: { industry: "Software", sector: "Technology" },
  };
  r.facts = r.facts.filter((f) => f.metric !== "shares");
  for (const f of r.facts) f.basis = "Provider";
  for (const [year, value] of [
    [2025, previous],
    [2026, current],
  ]) {
    const end = year + "-06-30";
    r.facts.push({
      id: "eodhd:EXAMPLE:Balance_Sheet:quarterly:" + end + ":shares",
      metric: "shares",
      scope: "instant",
      unit: "shares",
      start: null,
      end,
      basis: "Provider",
      currency: null,
      value,
      filed: year + "-07-31",
      accession: "test:" + year,
      form: "EODHD normalized",
      sourceUrl: "",
    });
  }
  return r;
}
const cash = (r) =>
  atlasV2(r).methods.find((x) => x.name === "Cash-flow proxy");

test("matched fiscal counts set cash dilution without changing the cash denominator", () => {
  const baseline = sample();
  baseline.facts.splice(-2, 1);
  const assumed = cash(baseline);
  const observed = cash(sample());
  assert.match(assumed.inputs, /assumed base dilution 1.0%/);
  assert.match(
    observed.inputs,
    /fiscal-end share proxy for base dilution 5.0%/,
  );
  assert.equal(observed.inputs.split(";")[0], assumed.inputs.split(";")[0]);
  assert.ok(observed.values[1] < assumed.values[1]);
  assert.match(cash(sample(8e9)).inputs, /base dilution 0.0%/);
  assert.equal(cash(sample(6e9)), undefined);
});

test("invalid fiscal evidence retains the existing dilution assumption", () => {
  for (const change of [
    (f) => {
      f.filed = "2026-12-01";
    },
    (f) => {
      f.filed = "2025-05-01";
    },
    (f) => {
      f.end = "2025-05-31";
    },
    (f) => {
      f.value = 0;
    },
    (f) => {
      f.value += 0.5;
    },
    (f) => {
      f.basis = "IFRS";
    },
    (f) => {
      f.unit = "thousands";
    },
    (f) => {
      f.id = f.id.replace("quarterly", "yearly");
    },
    (f, r) => {
      r.evidence.lastSplitDate = "2025-09-30";
    },
    (f, r) => {
      r.facts.push({ ...f, id: f.id + "-other", value: f.value + 1 });
    },
  ]) {
    const r = sample();
    change(r.facts.at(-2), r);
    assert.match(
      cash(r).inputs,
      /assumed base dilution 1.0%/,
      change.toString(),
    );
  }
});

test("a complete weighted-share pair takes precedence over fiscal counts", () => {
  const r = sample();
  for (const f of [...r.facts]) {
    if (f.metric === "revenue")
      r.facts.push({
        ...f,
        metric: "weightedShares",
        id: f.id + ":weighted",
        value: f.end > "2025-06-30" ? 7.14e9 : 7e9,
        unit: "shares",
        currency: null,
      });
  }
  assert.match(cash(r).inputs, /observed base dilution 2.0%/);
});
