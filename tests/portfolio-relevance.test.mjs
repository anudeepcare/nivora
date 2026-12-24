import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (n) => readFileSync(new URL("../" + n, import.meta.url), "utf8");
test("compact review surfaces evidence, date and trigger before disclosure, not a truncated slogan", () => {
  const s = read("components/DecisionAttention.tsx");
  assert.doesNotMatch(s, /item.reason.split/);
  const leading = s.slice(s.indexOf("<article"), s.indexOf("<details>"));
  for (const term of [
    "item.evidence",
    "item.businessPeriod",
    "item.changeCondition",
    "item.weight",
  ])
    assert.ok(leading.includes(term), term);
  assert.match(s, /Dated business metrics not supplied/);
  assert.match(s, /Price reference date not supplied/);
});
test("workspace signal reuses existing decision evidence without a second policy", () => {
  assert.match(read("lib/edge-research.ts"), /evidence: edge.decision.reasons/);
});
test("allocation dial groups the priced remainder and exposes interactive weights", () => {
 const s = read("components/AllocationDial.tsx");
 assert.match(s, /items\.slice\(0, 3\)/);
 assert.match(s, /\.slice\(3\)/);
 assert.match(s, /aria-pressed=/);
 assert.match(s, /<circle/);
 assert.equal((s.match(/Other holdings/g)||[]).length,1);
 const page = read("components/PortfolioPage.tsx");
 assert.match(page, /href="#portfolio-holdings"/);
 assert.match(page, /id="portfolio-holdings"/);
 assert.doesNotMatch(page, /composition\.allocationList/);
});
