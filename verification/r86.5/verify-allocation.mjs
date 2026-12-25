import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const original = fs.readFileSync(process.argv[2], "utf8");
const requireNative = vm.runInNewContext(
  original.replace('return load("main.ts").run;', "return load;") +
    ";calculateAuryn",
);
import { monthlyAllocation } from "../../lib/monthly-allocation.ts";
const nativePlan = requireNative("lib/monthly-allocation.ts").monthlyAllocation;
let state = 8086;
const rand = (n) =>
  (state = (Math.imul(1664525, state) + 1013904223) >>> 0) % n;
const stamp = "2026-12-24T18:01:00Z";
for (let t = 0; t < 2000; t++) {
  const n = rand(12) + 1,
    candidates = [],
    positions = [],
    quotes = {},
    unsplit = [];
  const budgetCents = rand(800) + 1,
    capPercent = rand(100) + 1,
    now = Date.parse(stamp);
  for (let i = 0; i < n; i++) {
    let s = "CX" + "ABCDEFGHIJKL"[i];
    const p = 1 + rand(50000),
      q = rand(5000) + 2000;
    quotes[s] = { price: p / 1000, currency: "USD", asOf: stamp, stale: false };
    if (rand(5)) candidates.push(s);
    if (rand(4)) {
      const qty = 1 + rand(q - 1);
      const pos = (x) => ({ symbol: s, assetType: "stock", quantity: x / 100 });
      positions.push(pos(qty), pos(q - qty));
      unsplit.push(pos(q));
    }
  }
  const plan = { positions, quotes, budgetCents, capPercent, candidates, now };
  const a = monthlyAllocation(plan);
  assert.ok(a.complete);
  const b = monthlyAllocation({
    ...plan,
    positions: unsplit.reverse(),
    candidates: [...candidates].reverse(),
  });
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(nativePlan(plan)), JSON.stringify(a));
  const target = Math.floor(((budgetCents + a.totalCents) * capPercent) / 100);
  let balance = budgetCents;
  const v = a.rows.map((r) => r.currentCents);
  while (balance) {
    let j = -1;
    for (let i = 0; i < v.length; i++)
      if (a.rows[i].selected && v[i] < target && (j < 0 || v[i] < v[j])) j = i;
    if (j < 0) break;
    v[j]++;
    balance--;
  }
  assert.deepEqual(
    a.rows.map((r) => r.currentCents + r.contributionCents),
    v,
  );
  assert.equal(balance, a.retainedCents);
}
console.log(
  "2000 generated cent-by-cent allocations, fractional-lot splits, reorderings and iOS JS agreement passed.",
);
