import test from "node:test";
import assert from "node:assert/strict";
import { earningsRegimeMultiples } from "../lib/atlas-value-v2.ts";
import { currentPace } from "../lib/current-pace.ts";
test("cyclical earnings transition gives comparable earnings regimes greater weight", () => {
  const rows = [
    { eps: 1, multiple: 90 }, { eps: 2, multiple: 45 },
    { eps: 3, multiple: 30 }, { eps: 4, multiple: 25 },
    { eps: 20, multiple: 12 }, { eps: 30, multiple: 9 },
    { eps: 40, multiple: 8 },
  ];
  const r = earningsRegimeMultiples(rows, 45, 40);
  assert.equal(r.weighted, true);
  assert.equal(r.pe[1], 8);
  assert.ok(r.pe[0] <= r.pe[1] && r.pe[1] <= r.pe[2]);
  assert.ok(r.effectiveSampleSize < rows.length);
  assert.deepEqual(earningsRegimeMultiples([...rows].reverse(), 45, 40), r);
  assert.deepEqual(earningsRegimeMultiples(rows.map(x=>({...x,eps:x.eps*10})),450,400).pe,r.pe);
  assert.equal(earningsRegimeMultiples(rows, 100, 40).weighted, false);
  assert.equal(earningsRegimeMultiples(rows,45,3).weighted,false);
  assert.equal(earningsRegimeMultiples(rows.slice(0,4),45,4).weighted,false);
});
test("stable earnings uses the historical quantiles without a new price anchor", () => {
  const rows=[10,12,14,16,18,20].map(multiple=>({multiple,eps:5}));
  const r=earningsRegimeMultiples(rows,6,5);
  assert.deepEqual(r.pe,[12.5,15,17.5]);
  assert.equal(r.weighted,false);
});
test("forming P4 and confirmed P2 are not equivalent for entry", () => {
  const result=currentPace({multiplier:2,date:"2026-11-30",forming:{multiplier:4,date:"2026-12-24"}},Date.parse("2026-12-24T23:00:00Z"));
  assert.equal(result.level,4);
  assert.equal(result.eligibleLevel,2);
  assert.equal(result.awaitingClose,true);
});
