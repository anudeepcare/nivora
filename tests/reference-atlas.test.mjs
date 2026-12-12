import test from "node:test";
import assert from "node:assert/strict";
import { referenceAtlas, atlasHorizonLabel } from "../lib/reference-atlas.ts";
import { demoData } from "./fixtures/demo.ts";
import { selectedScenarioProjection } from "../lib/scenario-projection.ts";
import { scenarioResearchInput } from "../lib/scenario-reference.ts";
import { aurynDecision } from "../lib/auryn-decision.ts";
import { researchBrief } from "../lib/research-brief.ts";
const source = demoData.research.MSFT;
test("Atlas exposes six evidence orbits without synthetic scores", () => {
  const m = referenceAtlas(source);
  assert.deepEqual(
    m.signals.map((x) => x.label),
    ["Business", "Value", "Momentum", "Catalysts", "Ownership", "Risk"],
  );
  assert.ok(m.signals.every((x) => x.score === null));
  const b = researchBrief(source);
  assert.equal(m.brief.business.title, b.business.title);
  assert.equal(m.signals[0].value, b.businessNumbers.revenueGrowth);
  assert.equal(m.signals[2].value, b.timing.rsi);
});
test("missing evidence remains unavailable instead of borrowing prototype figures", () => {
  const empty = {
    ...source,
    history: [],
    facts: [],
    filings: [],
    evidence: undefined,
    snapshot: undefined,
    quote: { ...source.quote, price: null, asOf: null, stale: true },
  };
  const m = referenceAtlas(empty);
  assert.equal(m.signals[0].value, null);
  assert.equal(m.signals[2].value, null);
  assert.equal(m.signals[3].value, null);
  assert.equal(m.signals[4].value, null);
  assert.equal(m.pace, null);
  assert.deepEqual(m.cases, []);
});
test("scenario cases retain model horizon and source values, not a hardcoded five years", () => {
  for (const source of Object.values(demoData.research)) {
    const m = referenceAtlas(source);
    const d = aurynDecision(source, {
      now: Date.parse(source.priceObservedAt ?? source.retrievedAt),
    });
    const p = selectedScenarioProjection(
      scenarioResearchInput(source),
      !!d.valuation,
    );
    if (p.available && m.cases.length) {
      assert.equal(m.horizon, p.years);
      assert.deepEqual(
        m.cases.map((x) => x.value),
        p.cases.map((x) => x.target),
      );
      assert.equal(m.outcome.end, p.end);
      assert.equal(m.outcome.currency, p.currency);
    } else if (!d.valuation) assert.deepEqual(m.cases, []);
  }
});
test("Catalysts uses next scheduled event rather than count of past reports", () => {
  const r = {
    ...source,
    retrievedAt: "2026-11-17T12:00:00Z",
    evidence: {
      ...source.evidence,
      updatedAt: "2026-11-16",
      earnings: [
        { date: "2026-09-01", actual: 1 },
        { date: "2026-12-10", actual: null },
        { date: "2026-11-25", actual: null },
      ],
      holders: [{ name: "Fund", date: "2026-10-01", percent: 3 }],
    },
  };
  const m = referenceAtlas(r);
  assert.equal(m.signals[3].value, null);
  assert.equal(m.signals[3].valueLabel, "2026-11-25");
  assert.match(m.signals[3].detail, /scheduled/);
  assert.equal(m.signals[4].value, null);
  assert.equal(m.signals[4].metricLabel, "INSTITUTIONAL %");
  assert.match(m.signals[4].detail, /not supplied|unavailable/);
});

test("Atlas horizon rounds presentation without changing modeled duration", () => {
  assert.equal(atlasHorizonLabel(1.02), "1 year");
  assert.equal(atlasHorizonLabel(1.6157771480404086), "1.6 years");
  assert.equal(atlasHorizonLabel(2), "2 years");
  for (const missing of [null, undefined, NaN, Infinity, 0, -1])
    assert.equal(atlasHorizonLabel(missing), "");
});

test("ownership node is a reported dated percentage, never a trend score", () => {
  const r = {
    ...source,
    evidence: {
      ...source.evidence,
      updatedAt: source.retrievedAt,
      ownership: { ...source.evidence?.ownership, institutions: 71.25 },
    },
  };
  const signal = referenceAtlas(r).signals[4];
  assert.equal(signal.value, 71.25);
  assert.equal(signal.unit, "percent");
  assert.equal(signal.score, null);
  assert.match(signal.detail, /not ownership trend or conviction/);
  assert.equal(
    referenceAtlas({
      ...r,
      evidence: { ...r.evidence, updatedAt: "2099-01-01" },
    }).signals[4].value,
    null,
  );
});
test("risk node exposes measured drawdown with an explicit bounded observation period", () => {
  const risk = referenceAtlas(source).signals[5];
  assert.equal(risk.metricLabel, "DRAWDOWN");
  assert.equal(risk.score, null);
  assert.ok(risk.value <= 0 && risk.value > -100);
  assert.match(risk.detail, /supplied sessions/);
  assert.match(
    risk.detail,
    /Not maximum historical drawdown or a loss forecast/,
  );
  assert.equal(
    referenceAtlas({ ...source, history: [] }).signals[5].value,
    null,
  );
});

test("Atlas retains completed evidence separately when the current reading expires", () => {
  const m = referenceAtlas(source);
  assert.equal(m.paceState, "forming");
  assert.equal(m.paceDate, m.brief.accumulation.forming.date);
  const later = referenceAtlas(source, Date.parse(m.paceDate) + 5 * 86400000);
  assert.equal(later.pace, null);
  assert.equal(later.paceDate, null);
  assert.equal(later.hasCompleted, true);
  assert.equal(later.brief.accumulation.date, m.brief.accumulation.date);
});
