import test from "node:test";
import assert from "node:assert/strict";
import { financialPeriods } from "../lib/engine.ts";
import { quarterFacts, ttmPeriods } from "../lib/research-depth.ts";
import { ratio } from "../lib/financial-formulas.ts";

const fact = (metric, value, start, end, extra = {}) => ({
  id: `${metric}:${end}`,
  metric,
  value,
  start,
  end,
  unit: "USD",
  currency: "USD",
  basis: "GAAP",
  filed: "2026-02-01",
  accession: "original",
  form: "10-Q",
  scope: "quarterly",
  sourceUrl: "https://example.org/original",
  ...extra,
});
const spans = [
  ["2025-01-01", "2025-03-31"],
  ["2025-04-01", "2025-06-30"],
  ["2025-07-01", "2025-09-30"],
  ["2025-10-01", "2025-12-31"],
];

test("TTM availability reflects a later amended earlier quarter, not merely the final quarter's filing date", () => {
  const facts = spans.map(([s, e]) => fact("revenue", 100, s, e));
  facts.push({
    ...facts[0],
    id: "amended-q1",
    value: 80,
    filed: "2026-03-05",
    accession: "amended",
  });
  const [before] = ttmPeriods(facts, "2026-03-04");
  assert.equal(before.revenue, 400);
  assert.equal(before.filed, "2026-02-01");
  const [after] = ttmPeriods(facts, "2026-03-06");
  assert.equal(after.revenue, 380);
  assert.equal(after.filed, "2026-03-05");
});

test("period filing date includes newly reported balances; mismatched currency cannot supply weighted shares", () => {
  const [s, e] = ["2025-01-01", "2025-12-31"];
  const facts = [
    fact("revenue", 100, s, e, { scope: "annual" }),
    fact("cash", 20, null, e, { scope: "instant", filed: "2026-03-05" }),
    fact("weightedShares", 9, s, e, {
      scope: "annual",
      unit: "shares",
      currency: "EUR",
    }),
  ];
  const before = financialPeriods(facts, "annual", "2026-03-04").find(
    (p) => p.currency === "USD",
  );
  assert.equal(before.cash, null);
  assert.equal(before.weightedShares, null);
  const after = financialPeriods(facts, "annual", "2026-03-06").find(
    (p) => p.currency === "USD",
  );
  assert.equal(after.cash, 20);
  assert.equal(after.filed, "2026-03-05");
  assert.equal(after.weightedShares, null);
});

test("positive and negative capex conventions both preserve the TTM cash flow identity", () => {
  const facts = spans.flatMap(([s, e], i) => [
    fact("operatingCashFlow", 30, s, e),
    fact("capex", i % 2 ? -10 : 10, s, e),
    fact("revenue", 100, s, e),
  ]);
  const [ttm] = ttmPeriods(facts, "2026-03-06");
  assert.equal(ttm.capex, 40);
  assert.equal(ttm.fcf, ttm.operatingCashFlow - ttm.capex);
  assert.equal(ttm.capexRevenue, 10);
});

test("no cumulative-quarter repair from invalid dates or conflicting same-vintage cumulative facts", () => {
  const q1 = fact("revenue", 100, spans[0][0], spans[0][1], {
    filed: "2025-05-01",
  });
  const q2 = fact("revenue", 225, spans[0][0], spans[1][1], {
    filed: "2025-08-01",
    scope: "ytd",
  });
  assert.equal(
    quarterFacts([q1, q2], "2025-09-01").find((f) => f.end === q2.end).value,
    125,
  );
  for (const bad of [
    [{ ...q1, id: "conflict", value: 101 }],
    [{ ...q2, id: "conflict", value: 226 }],
  ]) {
    assert.equal(
      quarterFacts([q1, q2, ...bad], "2025-09-01").some(
        (f) => f.end === q2.end,
      ),
      false,
    );
  }
  const malformed = { ...q1, end: "2025-02-31" };
  assert.deepEqual(quarterFacts([malformed, q2], "2025-09-01"), []);
});

test("cumulative derivation preserves original predecessor only if a subsequent amendment has same value", () => {
  const q1 = fact("revenue", 100, spans[0][0], spans[0][1], {
    filed: "2025-05-01",
  });
  const q2 = fact("revenue", 225, spans[0][0], spans[1][1], {
    filed: "2025-08-01",
    scope: "ytd",
  });
  const revision = { ...q1, id: "q1-amended", filed: "2025-08-20" };
  const derived = quarterFacts([q1, q2, revision], "2025-09-01").find(
    (f) => f.end === q2.end,
  );
  assert.equal(derived.value, 125);
  assert.deepEqual(derived.derivedFrom, [q2.id, q1.id]);
  assert.equal(
    quarterFacts([q1, q2, { ...revision, value: 90 }], "2025-09-01").some(
      (f) => f.end === q2.end,
    ),
    false,
  );
});

test("ratios never return infinity or nonfinite derived values", () => {
  assert.equal(ratio(Number.MAX_VALUE, Number.MIN_VALUE), null);
  assert.equal(ratio(10, 0), null);
  assert.equal(ratio(1, 1, Infinity), null);
  assert.equal(ratio(20, 100, 100), 20);
});

test("outstanding shares used for Atlas cannot be reported after the valuation date or before an effective split", async () => {
  const { reportedCashPerShare } = await import("../lib/research-summary.ts");
  const p = {
    end: "2025-12-31",
    filed: "2026-01-15",
    basis: "GAAP",
    currency: "USD",
    fcf: 200,
  };
  const original = fact("shares", 10, null, "2026-01-01", {
    scope: "instant",
    filed: "2026-01-15",
    unit: "shares",
    currency: null,
  });
  const amendment = {
    ...original,
    end: "2026-02-01",
    filed: "2026-03-01",
    value: 20,
  };
  const r = {
    company: { assetType: "stock", currency: "USD" },
    quote: { currency: "USD" },
    facts: [original, amendment],
    retrievedAt: "2026-03-02",
  };
  assert.equal(reportedCashPerShare(r, p, Date.parse("2026-02-15")).cash, 20);
  assert.equal(reportedCashPerShare(r, p).cash, 10);
  assert.equal(
    reportedCashPerShare(
      r,
      { ...p, filed: "2026-03-01" },
      Date.parse("2026-02-15"),
    ).cash,
    null,
  );
  assert.equal(
    reportedCashPerShare(
      { ...r, evidence: { lastSplitDate: "2026-01-20" } },
      p,
      Date.parse("2026-02-15"),
    ).cash,
    null,
  );
  assert.equal(
    reportedCashPerShare(
      { ...r, facts: [{ ...original, filed: "2025-12-20" }] },
      p,
    ).cash,
    null,
  );
});

test("earnings calculator refuses partial horizons and nonfinite scenarios", async () => {
  const { earningsScenario } = await import("../lib/research-summary.ts");
  assert.equal(earningsScenario(2, 10, 20, 10, 0, 1.5), null);
  assert.equal(earningsScenario(Number.MAX_VALUE, 10, 20, 10, 0, 5), null);
  assert.ok(earningsScenario(2, 10, 20, 10, 0, 5).presentValue > 0);
});

test("cash model discloses debt financing assumption and flags thin interest coverage/operating losses without rewriting scenarios", async () => {
  const { demoData } = await import("./fixtures/demo.ts");
  const { atlasV2 } = await import("../lib/atlas-value-v2.ts");
  const { latestFinancialEvidence } = await import("../lib/analysis.ts");
  function fixture() {
    const r = structuredClone(demoData.research.MSFT);
    for (const f of [...r.facts].filter(
      (f) => f.metric === "revenue" && f.scope === "annual",
    ))
      r.facts.push({
        ...f,
        id: f.id + "-weighted",
        metric: "weightedShares",
        value: 7.4e9,
        unit: "shares",
        currency: null,
      });
    const p = latestFinancialEvidence(r).latest;
    r.facts.push({
      ...r.facts.find(
        (f) =>
          f.metric === "revenue" && f.end === p.end && f.scope === "annual",
      ),
      id: "instant-share",
      metric: "shares",
      scope: "instant",
      start: null,
      unit: "shares",
      currency: null,
      value: 7.4e9,
    });
    return { r, p };
  }
  const normal = fixture(),
    base = atlasV2(normal.r);
  assert.ok(base.cases);
  const cash = base.methods.find((m) => m.name === "Cash-flow proxy");
  assert.match(cash.inputs, /assuming zero net borrowing/);
  const pressure = fixture();
  const anchor = pressure.r.facts.find(
    (f) =>
      f.metric === "revenue" &&
      f.end === pressure.p.end &&
      f.scope === "annual",
  );
  pressure.r.facts = pressure.r.facts.filter(
    (f) => f.metric !== "interestExpense",
  );
  pressure.r.facts.push({
    ...anchor,
    id: "coverage-test",
    metric: "interestExpense",
    value: pressure.p.operatingIncome,
  });
  const financing = atlasV2(pressure.r);
  assert.deepEqual(financing.cases, base.cases);
  assert.equal(financing.status, "High sensitivity");
  assert.ok(financing.reasons.some((x) => x.includes("less than 3×")));
  const loss = fixture();
  loss.r.facts = loss.r.facts.map((f) =>
    f.metric === "operatingIncome" && f.end === loss.p.end
      ? { ...f, value: -100 }
      : f,
  );
  const nonoperating = atlasV2(loss.r);
  assert.deepEqual(nonoperating.cases, base.cases);
  assert.equal(nonoperating.status, "High sensitivity");
  assert.ok(
    nonoperating.reasons.some((x) => x.includes("operating income is not")),
  );
});
