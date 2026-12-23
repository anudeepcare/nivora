import assert from "node:assert/strict";
import test from "node:test";
import { demoData } from "./fixtures/demo.ts";
import { researchAccuracy } from "../lib/research-accuracy.ts";
import { latestFinancialEvidence } from "../lib/analysis.ts";

// Fifty controlled regression cases: ticker labels represent the requested
// coverage universe, NOT actual observations for those securities.
const tickers = [
  "NBIS",
  "IREN",
  "NFLX",
  "APP",
  "ZETA",
  "FPS",
  "CIFR",
  "HIMS",
  "ASTS",
  "NOW",
  "MSFT",
  "META",
  "NVDA",
  "AAPL",
  "AMZN",
  "GOOGL",
  "TSLA",
  "PLTR",
  "VST",
  "CEG",
  "VRT",
  "CRWV",
  "KTOS",
  "MP",
  "OKLO",
  "USAR",
  "SE",
  "BABA",
  "SAP",
  "UNH",
  "SOFI",
  "PGY",
  "COIN",
  "HOOD",
  "PANW",
  "CRWD",
  "SNOW",
  "AMD",
  "AVGO",
  "ORCL",
  "CVNA",
  "MELI",
  "UBER",
  "SHOP",
  "RBLX",
  "DIS",
  "JPM",
  "XOM",
  "QQQ",
  "SPY",
];
const baseline = demoData.research.MSFT;
const now = Date.parse(baseline.retrievedAt);
const metric = (result, key) =>
  result.metrics.find((m) => m.key === key)?.value;
const close = (actual, expected) =>
  assert.ok(
    typeof actual === "number" &&
      Math.abs(actual - expected) < Math.max(1e-6, Math.abs(expected) * 1e-10),
    `Expected ${expected}, received ${actual}`,
  );
const cases = [
  [
    "same-period financial reconciliation",
    (r) => {},
    (a, r) => {
      const p = latestFinancialEvidence(r).latest;
      close(metric(a, "revenue"), p.revenue);
      close(
        metric(a, "operatingMargin"),
        (p.operatingIncome / p.revenue) * 100,
      );
      close(metric(a, "fcf"), p.operatingCashFlow - Math.abs(p.capex));
    },
  ],
  [
    "cash burn is negative, not zero",
    (r) => {
      for (const f of r.facts)
        if (f.metric === "operatingCashFlow") f.value = -Math.abs(f.value);
    },
    (a) => {
      assert.ok(metric(a, "fcf") < 0);
      assert.ok(metric(a, "fcfMargin") < 0);
    },
  ],
  [
    "missing capex suppresses FCF",
    (r) => {
      r.facts = r.facts.filter((f) => f.metric !== "capex");
    },
    (a) => {
      assert.equal(metric(a, "fcf"), null);
      assert.equal(metric(a, "fcfMargin"), null);
    },
  ],
  [
    "missing revenue suppresses growth and margins",
    (r) => {
      r.facts = r.facts.filter((f) => f.metric !== "revenue");
    },
    (a) => {
      for (const k of ["revenue", "growth", "operatingMargin", "fcfMargin"])
        assert.equal(metric(a, k), null);
    },
  ],
  [
    "conflicting latest net income is withheld",
    (r) => {
      for (const f of r.facts.filter((x) => x.metric === "netIncome"))
        r.facts.push({ ...f, id: f.id + "-conflict", value: f.value * 2 });
    },
    (a) => {
      assert.equal(metric(a, "netIncome"), null);
      assert.ok(a.conflicts.includes("netIncome"));
      assert.equal(a.cases.length, 0);
    },
  ],
  [
    "conflicting cash flow is withheld",
    (r) => {
      for (const f of r.facts.filter((x) => x.metric === "operatingCashFlow"))
        r.facts.push({ ...f, id: f.id + "-conflict", value: f.value * 2 });
    },
    (a) => {
      assert.equal(metric(a, "fcf"), null);
      assert.equal(metric(a, "fcfMargin"), null);
      assert.ok(a.conflicts.includes("operatingCashFlow"));
    },
  ],
  [
    "wrong reporting currency excluded",
    (r) => {
      r.quote.currency = "EUR";
      r.company.currency = "EUR";
    },
    (a) => {
      assert.equal(a.period, undefined);
      assert.ok(a.metrics.every((m) => m.value === null));
    },
  ],
  [
    "no financial facts does not create model targets",
    (r) => {
      r.facts = [];
      r.evidence = undefined;
    },
    (a) => {
      assert.equal(a.cases.length, 0);
      assert.equal(a.classification, "unavailable");
      assert.ok(a.metrics.every((m) => m.value === null));
      if (a.priceRisk) assert.equal(a.priceRisk.source, "history");
    },
  ],
  [
    "negative capex sign normalizes to outflow",
    (r) => {
      for (const f of r.facts)
        if (f.metric === "capex") f.value = -Math.abs(f.value);
    },
    (a, r) => {
      const p = latestFinancialEvidence(r).latest;
      close(metric(a, "fcf"), p.operatingCashFlow - Math.abs(p.capex));
    },
  ],
  [
    "no prior periods means no growth estimate",
    (r) => {
      r.facts = r.facts.filter((f) => f.end >= "2025-10-01");
    },
    (a) => {
      assert.equal(metric(a, "growth"), null);
    },
  ],
];
for (const [index, symbol] of tickers.entries()) {
  const [name, mutate, verify] = cases[index % cases.length];
  test(`${symbol}: controlled fixture · ${name}`, () => {
    const r = structuredClone(baseline);
    r.company.symbol = symbol;
    mutate(r);
    const a = researchAccuracy(r, now);
    verify(a, r);
    assert.ok(
      a.metrics.every((m) => m.value === null || Number.isFinite(m.value)),
    );
    if (a.cases.length) {
      assert.equal(a.cases.length, 3);
      assert.ok(a.cases.every((c) => c.value > 0 && Number.isFinite(c.value)));
      assert.ok(
        a.cases[0].value <= a.cases[1].value &&
          a.cases[1].value <= a.cases[2].value,
      );
    }
  });
}
