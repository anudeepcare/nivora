import test from "node:test";
import assert from "node:assert/strict";
import {
  atlasDiscountedCashValue as dcf,
  economicCashFlow,
  matureStockPayMargin,
  netIssuancePath,
  requiredCashGrowth,
  atlasV2,
} from "../lib/atlas-value-v2.ts";
import { latestFinancialEvidence } from "../lib/analysis.ts";
import { demoData } from "./fixtures/demo.ts";

const near = (a, b, tolerance = 1e-9) =>
  assert.ok(
    Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b)),
    `${a} != ${b}`,
  );

test("transitory net issuance preserves year one and converges to the stable terminal rate", () => {
  for (const start of [0, 0.005, 0.01, 0.04, 0.12]) {
    const stable = Math.min(start, 0.01);
    const path = Array.from({ length: 12 }, (_, i) =>
      netIssuancePath(start, stable, i + 1),
    );
    near(path[0], start);
    near(path[9], stable);
    near(path[11], stable);
    for (let i = 1; i < path.length; i++) assert(path[i] <= path[i - 1]);
    const constant = dcf(4, 0.09, 0.1, 0.025, start);
    const fading = dcf(4, 0.09, 0.1, 0.025, start, 0.09, 1, 0, stable);
    assert(fading >= constant);
    if (start === stable) near(fading, constant);
    else assert(fading > constant);
  }
  assert(Number.isNaN(netIssuancePath(0.01, 0.02, 2)));
  assert.equal(dcf(1, 0.02, 0.1, 0.025, 0.01, 0.02, 1, 0, 0.02), null);
  assert.equal(dcf(1, 0.02, 0.1, 0.025, 0.01, 0.02, 1, 0, NaN), null);
});

test("discounting and reverse-growth diagnostic use the same net issuance path", () => {
  for (const dilution of [0.02, 0.05, 0.12])
    for (const rate of [0.09, 0.1, 0.11])
      for (const advance of [0, 0.5]) {
        const pv = dcf(
          8,
          0.13,
          rate,
          0.025,
          dilution,
          0.13,
          1.2,
          advance,
          0.01,
        );
        near(
          requiredCashGrowth(pv, 8, rate, dilution, 1.2, advance, 0.01),
          0.13,
          1e-7,
        );
        assert(
          dcf(8, 0.13, rate + 0.01, 0.025, dilution, 0.13, 1.2, advance, 0.01) <
            pv,
        );
      }
});

test("economic stock pay is deducted separately from capital-spending normalization", () => {
  for (const ratio of [0.05, 0.2, 0.7, 0.94])
    for (const transition of [1, 1.3, 2])
      for (const advance of [0, 0.5]) {
        const adjusted = economicCashFlow(10, ratio, transition);
        const direct = dcf(
          adjusted.cashPerShare,
          0.1,
          0.1,
          0.025,
          0,
          0.1,
          adjusted.marginRatio,
          advance,
        );
        // Alternative explicit linear identity: gross cash flow follows the
        // capital-spending fade but compensation alone follows sales.
        near(
          direct,
          dcf(10, 0.1, 0.1, 0.025, 0, 0.1, transition, advance) -
            dcf(10 * ratio, 0.1, 0.1, 0.025, 0, 0.1, 1, advance),
        );
        assert(direct < dcf(10, 0.1, 0.1, 0.025, 0, 0.1, transition, advance));
      }
  assert.equal(economicCashFlow(10, 1, 2), null);
  assert.equal(economicCashFlow(10, 0.95, 0.9), null);
  assert.equal(economicCashFlow(10, -1, 1), null);
  assert.equal(economicCashFlow(10, 0.2, Infinity), null);
  assert.equal(economicCashFlow(10, 0.2, 1).marginRatio, 1);
});

function fixture(sbcRatio = 0, dilution = 0) {
  const r = structuredClone(demoData.research.MSFT);
  r.company = { ...r.company, symbol: "EXAMPLE" };
  const source = latestFinancialEvidence(r).latest;
  const templates = r.facts.filter(
    (f) => f.metric === "revenue" && f.scope === "annual",
  );
  for (const fact of templates) {
    r.facts.push({
      ...fact,
      id: fact.id + ":weighted",
      metric: "weightedShares",
      unit: "shares",
      currency: null,
      value: fact.end === "2026-06-30" ? 7e9 * (1 + dilution) : 7e9,
    });
    if (sbcRatio && fact.end === source.end)
      r.facts.push({
        ...fact,
        id: fact.id + ":sbc",
        metric: "stockCompensation",
        value: source.fcf * sbcRatio,
      });
  }
  return r;
}
function cash(r) {
  return atlasV2(r).methods.find((x) => x.name === "Cash-flow proxy");
}

test("actual Atlas owner-cash cases charge reported SBC once when observed shares are flat", () => {
  const clean = fixture(),
    compensated = fixture(0.2);
  const first = cash(clean),
    second = cash(compensated);
  assert(first && second, "eligible fixture must retain cash models");
  assert.match(
    second.inputs,
    /Stock-based compensation is treated as an economic cash cost/,
  );
  assert.equal(
    latestFinancialEvidence(clean).latest.fcf,
    latestFinancialEvidence(compensated).latest.fcf,
  );
  near(second.values[1], first.values[1] * 0.8);
  assert(
    second.discountTest[0] >= second.values[1] &&
      second.discountTest[2] <= second.values[1],
  );
  const renamed = structuredClone(compensated);
  renamed.company.symbol = "UNRELATED";
  assert.deepEqual(cash(renamed).values, second.values);
  assert(!cash(fixture(1.1)));
});

test("stock pay is not double-counted along a positive projected net share issuance path", () => {
  const first = cash(fixture(0, 0.05)),
    second = cash(fixture(0.2, 0.05));
  assert(first && second);
  assert.match(first.inputs, /Net share issuance starts at 5.0%,/);
  assert.match(
    second.inputs,
    /Stock pay is not deducted in addition to net share issuance/,
  );
  assert.deepEqual(first.values, second.values);
});

test("a distinct mature stock-pay ratio preserves gross cash less the independently fading expense", () => {
  const starting = 0.4,
    ending = 0.25,
    gross = 1.6;
  const adjusted = economicCashFlow(10, starting, gross, ending);
  near(
    dcf(adjusted.cashPerShare, 0.1, 0.1, 0.025, 0, 0.1, adjusted.marginRatio),
    dcf(10, 0.1, 0.1, 0.025, 0, 0.1, gross) -
      dcf(10 * starting, 0.1, 0.1, 0.025, 0, 0.1, ending / starting),
  );
  assert.equal(economicCashFlow(10, 0.2, 1, 1.1), null);
});
test("mature stock pay only adjusts dated comparable historical outliers, not missing or zero observations", () => {
  const current = {
    start: "2025-01-01",
    end: "2025-12-31",
    filed: "2026-03-15",
    currency: "USD",
    basis: "GAAP",
    revenue: 100,
    stockCompensation: 20,
  };
  const history = [2022, 2023, 2024].map((y, i) => ({
    ...current,
    start: y + "-01-01",
    end: y + "-12-31",
    filed: y + 1 + "-03-15",
    stockCompensation: [4, 5, 6][i],
  }));
  const result = matureStockPayMargin(history, current, "2026-04-01");
  assert(result);
  assert.equal(result.years, 3);
  assert(result.target < 0.2 && result.target >= 0.06);
  assert.equal(
    matureStockPayMargin(
      history,
      { ...current, stockCompensation: 5 },
      "2026-04-01",
    ),
    null,
  );
  for (const patch of [
    { stockCompensation: null },
    { stockCompensation: 0 },
    { currency: "EUR" },
    { filed: "2027-01-01" },
    { end: "2023-10-31" },
  ]) {
    const copy = structuredClone(history);
    Object.assign(copy[1], patch);
    assert.equal(matureStockPayMargin(copy, current, "2026-04-01"), null);
  }
});
