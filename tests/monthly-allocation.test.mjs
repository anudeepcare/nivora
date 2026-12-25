import test from "node:test";
import assert from "node:assert/strict";
import { monthlyAllocation, usdCents } from "../lib/monthly-allocation.ts";
const now = Date.parse("2026-11-06T18:00:00Z");
const quote = (price = 1) => ({
  price,
  currency: "USD",
  stale: false,
  asOf: new Date(now).toISOString(),
});
const position = (symbol, quantity) => ({
  id: symbol,
  symbol,
  quantity,
  assetType: "stock",
  cost: 1,
  currency: "USD",
});
const plan = (overrides = {}) =>
  monthlyAllocation({
    positions: [],
    quotes: { A: quote(), B: quote(), C: quote() },
    candidates: ["A", "B", "C"],
    budgetCents: 10000,
    capPercent: 100,
    now,
    ...overrides,
  });
test("parses positive exact cents without silently rounding", () => {
  assert.equal(usdCents("1.01"), 101);
  for (const v of ["0", "-1", "1.001", "1e3", "Infinity", ""])
    assert.equal(usdCents(v), null);
});
test("conserves a cent-exact budget and deduplicates selection", () => {
  const p = plan({ budgetCents: 10001, candidates: ["A", "A", "B", "C"] });
  assert.deepEqual(
    p.rows.map((r) => r.contributionCents),
    [3334, 3334, 3333],
  );
  assert.equal(p.retainedCents, 0);
});
test("contributes to smaller holdings first", () => {
  const p = plan({
    positions: [position("A", 100), position("B", 20)],
    candidates: ["A", "B"],
    budgetCents: 10000,
  });
  assert.deepEqual(
    p.rows.map((r) => r.contributionCents),
    [1000, 9000],
  );
});
test("caps contributions and retains cash without selling existing over-cap holdings", () => {
  const p = plan({
    positions: [position("A", 100)],
    capPercent: 25,
    candidates: ["A", "B", "C"],
  });
  assert.deepEqual(
    p.rows.map((r) => r.contributionCents),
    [0, 5000, 5000],
  );
  assert.match(p.rows[0].reason, /above/);
  const cash = plan({ capPercent: 20 });
  assert.equal(cash.retainedCents, 4000);
});
test("withholds all totals for missing, stale, old, future, mismatched or negative holdings", () => {
  for (const q of [
    undefined,
    { ...quote(), stale: true },
    { ...quote(), stale: undefined },
    { ...quote(), asOf: new Date(now - 4 * 86_400_000 - 1).toISOString() },
    { ...quote(), asOf: new Date(now + 60_001).toISOString() },
    { ...quote(), currency: "EUR" },
    { ...quote(), asOf: "2020-01-01" },
    { ...quote(), asOf: new Date(now + 120000).toISOString() },
  ]) {
    const p = plan({ positions: [position("A", 1)], quotes: { A: q } });
    assert.equal(p.complete, false);
    assert.equal(p.totalCents, null);
    assert.deepEqual(p.rows, []);
  }
  for (const time of [now - 4 * 86_400_000, now + 60_000]) {
    const q = { ...quote(), asOf: new Date(time).toISOString() };
    const p = plan({ positions: [position("A", 1)], quotes: { A: q } });
    assert.equal(p.totalCents, 100);
  }
  assert.equal(plan({ positions: [position("A", -1)] }).complete, false);
});
test("USD current valuations do not depend on historical cost currency", () => {
  const p = plan({ positions: [{ ...position("A", 1), currency: "EUR" }] });
  assert.equal(p.complete, true);
  assert.equal(p.totalCents, 100);
});
test("sample valuations use the sample research clock", () => {
  const sampleQuote = { ...quote(), asOf: "2026-10-16T20:00:00Z" };
  const p = plan({
    positions: [position("A", 1)],
    quotes: { A: sampleQuote },
    now: Date.parse("2026-10-17T12:00:00Z"),
  });
  assert.equal(p.complete, true);
  assert.equal(p.totalCents, 100);
  assert.equal(
    plan({ positions: [position("A", 1)], quotes: { A: sampleQuote } })
      .complete,
    false,
  );
});
test("aggregates duplicate holding lots and keeps invalid candidates unallocated", () => {
  const p = plan({
    positions: [position("A", 1), position("A", 2)],
    quotes: { A: quote() },
    candidates: ["B"],
  });
  assert.equal(p.totalCents, 300);
  assert.equal(p.retainedCents, 10000);
});
test("weights include retained contribution and exclude pre-existing cash", () => {
  const p = plan({
    positions: [{ ...position("USD", 999), assetType: "cash" }],
    candidates: ["A"],
    capPercent: 20,
  });
  assert.equal(p.totalCents, 0);
  assert.equal(p.rows[0].afterWeight, 20);
  assert.equal(p.retainedCents, 8000);
});
test("budget conservation and per-position caps across unequal holdings", () => {
  for (let budget = 1; budget < 3000; budget += 43) {
    const p = plan({
      positions: [position("A", 3), position("B", 7)],
      budgetCents: budget,
      capPercent: 40,
    });
    assert.equal(
      p.rows.reduce((s, r) => s + r.contributionCents, 0) + p.retainedCents,
      budget,
    );
    for (const row of p.rows) {
      assert.ok(
        Number.isInteger(row.contributionCents) && row.contributionCents >= 0,
      );
      if (row.contributionCents) assert.ok(row.afterWeight <= 40 + 1e-10);
    }
  }
});
test("rejects unsafe budgets and invalid caps", () => {
  for (const budgetCents of [0, -1, 1.5, Infinity, 10_000_000_001])
    assert.equal(plan({ budgetCents }).complete, false);
  for (const capPercent of [0, 101, 1.5, NaN])
    assert.equal(plan({ capPercent }).complete, false);
});
test("empty selection retains all cash without inventing recommendations", () => {
  const p = plan({ candidates: [] });
  assert.equal(p.retainedCents, 10000);
  assert.deepEqual(p.rows, []);
});
test("share-class aliases coalesce and a one-cent capped budget remains cash", () => {
  const p = plan({
    positions: [position("BRK.B", 1), position("BRK-B", 2)],
    quotes: { "BRK-B": quote() },
    candidates: ["BRK.B", "BRK-B"],
    capPercent: 100,
  });
  assert.equal(p.rows.length, 1);
  assert.equal(p.totalCents, 300);
  assert.equal(plan({ budgetCents: 1, capPercent: 20 }).retainedCents, 1);
});

test("fractional lots are valued once per issuer and rounded only after aggregation", () => {
  const quotes = { "BRK-B": quote(1), A: quote(1) };
  const run = (lots) =>
    plan({
      positions: [...lots, position("A", 1)],
      candidates: ["BRK-B", "A"],
      quotes,
      budgetCents: 101,
      capPercent: 50,
    });
  const combined = run([position("BRK-B", 1.005)]);
  // The half cent in 1.005 USD is exact in decimal, but not in binary.
  assert.equal(combined.totalCents, 201);
  for (const pieces of [
    [position("BRK-B", 0.004), position("BRK.B", 1.001)],
    [position("BRK.B", 1), position("BRK-B", 0.005)],
    [position("BRK.B", 0.1), position("BRK-B", 0.905)],
  ]) {
    assert.deepEqual(run(pieces), combined);
    assert.deepEqual(run(pieces.toReversed()), combined);
  }
  const lots = Array.from({ length: 100 }, () => position("BRK.B", 0.006));
  assert.deepEqual(run(lots), run([position("BRK-B", 0.6)]));
  assert.equal(run([...lots, position("BRK-B", -0.005)]).complete, false);
});

test("decimal prices and very small crypto units obey the same cent budget and caps", () => {
  const quotes = { "BTC/USD": quote(100000), A: quote(10.075) };
  const positions = [
    position("A", 1),
    ...Array.from({ length: 10 }, () => ({
      ...position("BTC/USD", 1e-8),
      assetType: "crypto",
    })),
  ];
  for (const budgetCents of [1, 101, 10_000_000_000]) {
    const result = plan({
      positions,
      quotes,
      candidates: ["A", "BTC/USD"],
      capPercent: 40,
      budgetCents,
    });
    assert.equal(result.complete, true);
    assert.equal(result.totalCents, 1009);
    assert.equal(
      result.rows.reduce(
        (sum, r) => sum + r.contributionCents,
        result.retainedCents,
      ),
      budgetCents,
    );
    for (const r of result.rows) {
      if (r.contributionCents)
        assert.ok(
          (r.currentCents + r.contributionCents) * 100 <=
            (result.totalCents + budgetCents) * 40,
        );
    }
  }
  assert.equal(
    plan({ positions, quotes: { A: quote() }, candidates: ["A"] }).complete,
    false,
  );
  assert.equal(
    plan({ positions: [position("A", 1e250)], quotes: { A: quote(1e200) } })
      .complete,
    false,
  );
});

test("share-class aliases use the latest usable observation regardless of key order", () => {
  const holding = [position("BRK.B", 2)];
  const current = quote(100);
  for (const other of [
    { ...quote(80), asOf: new Date(now - 60000).toISOString() },
    { ...quote(80), stale: true },
    { ...quote(80), currency: "EUR" },
    { ...quote(80), asOf: new Date(now + 120000).toISOString() },
  ]) {
    for (const quotes of [
      { "BRK.B": other, "BRK-B": current },
      { "BRK-B": current, "BRK.B": other },
    ]) {
      const p = plan({ positions: holding, quotes, candidates: ["BRK-B"] });
      assert.equal(p.totalCents, 20000);
      assert.equal(p.rows[0].contributionCents, 10000);
    }
  }
});

test("same-time price conflicts block held assets and skip only an unheld candidate", () => {
  for (const quotes of [
    { "BRK-B": quote(100), "BRK.B": quote(80) },
    { "BRK.B": quote(80), "BRK-B": quote(100) },
  ]) {
    const held = plan({
      positions: [position("BRK.B", 1)],
      quotes,
      candidates: ["BRK-B"],
    });
    assert.equal(held.complete, false);
    assert.equal(held.totalCents, null);
    assert.match(held.issues.join(" "), /conflict/i);
    const watch = plan({ quotes, candidates: ["BRK-B"] });
    assert.equal(watch.complete, true);
    assert.equal(watch.retainedCents, 10000);
    assert.match(watch.rows[0].reason, /conflict/i);
  }
});
