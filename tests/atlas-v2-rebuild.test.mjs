import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demoData } from "./fixtures/demo.ts";
import { atlasV2, atlasDiscountedCashValue, reconcileCapex, datedEarningsMultiples } from "../lib/atlas-value-v2.ts";
import { latestFinancialEvidence } from "../lib/analysis.ts";
const fixture=()=>{
  const r=structuredClone(demoData.research.MSFT);
  for(const f of [...r.facts].filter(f=>f.metric==="revenue"&&f.scope==="annual"))r.facts.push({...f,id:f.id+"-weighted",metric:"weightedShares",value:7.4e9,unit:"shares",currency:null});
  const p=latestFinancialEvidence(r).latest;
  r.facts.push({id:"instant-share",metric:"shares",value:7.4e9,unit:"shares",currency:null,start:null,end:p.end,filed:p.filed,accession:"test",form:"10-K",sourceUrl:"https://www.sec.gov/Archives/",basis:"GAAP",scope:"instant"});
  return r;
};
test("cash-flow value is monotone in starting cash, growth, discount and dilution",()=>{
  const base=atlasDiscountedCashValue(5,.1,.1,.025,.01);
  assert.ok(base>0);
  assert.ok(atlasDiscountedCashValue(5,.15,.1,.025,.01)>base);
  assert.ok(atlasDiscountedCashValue(5,.1,.12,.025,.01)<base);
  assert.ok(atlasDiscountedCashValue(5,.1,.1,.025,.03)<base);
  assert.ok(Math.abs(atlasDiscountedCashValue(10,.1,.1,.025,.01)/base-2)<1e-12);
  for(const params of [[-1,.1,.1,.025,0],[4,.1,.02,.025,0],[4,NaN,.1,.02,0],[4,.1,.1,.02,-.01]])assert.equal(atlasDiscountedCashValue(...params),null);
});
test("qualifying synthetic report produces finite ordered valuations independent of quote price",()=>{
  const r=fixture(), m=atlasV2(r);
  assert.equal(m.methods.length,1);
  assert.ok(m.cases[0]<m.cases[1]&&m.cases[1]<m.cases[2]);
  const changed=structuredClone(r);changed.history=changed.history.map(b=>({...b,close:b.close*2,open:b.open*2,high:b.high*2,low:b.low*2}));
  changed.quote.price*=2;
  assert.deepEqual(atlasV2(changed).cases,m.cases);
});
test("capital-intensive buildout without funded source inputs cannot display manufactured valuations",()=>{
  for(const ticker of ["NBIS","IREN","CIFR","CRWV"]){
    const r=fixture();r.company.symbol=ticker;
    assert.deepEqual(atlasV2(r).cases,atlasV2(fixture()).cases);
    const buildout=structuredClone(r);
    buildout.company.description="Operates data centers for high-performance computing.";
    assert.equal(atlasV2(buildout).cases,null);assert.match(atlasV2(buildout).reasons[0],/capex/);
  }
});
test("missing reports, cash flow, conflicting share counts and currency suppress valuation",()=>{
  const empty=fixture();empty.facts=[];assert.equal(atlasV2(empty).cases,null);
  const cash=fixture();cash.facts=cash.facts.filter(f=>f.metric!=="capex");assert.equal(atlasV2(cash).cases,null);
  const shares=fixture();shares.facts.push({...shares.facts.find(f=>f.id==="instant-share"),id:"conflicting-instant-share",value:2e10});assert.equal(atlasV2(shares).cases,null);
  const currency=fixture();currency.quote.currency="EUR";assert.equal(atlasV2(currency).cases,null);
});
test("historical P/E observation must occur after filing and exclude a suspected 10 for 1 change",()=>{
  const row={...latestFinancialEvidence(fixture()).latest,end:"2025-06-30",filed:"2025-07-30",eps:5,weightedShares:7.4e9};
  const bars=[{time:"2025-07-29",close:100},{time:"2025-07-30",close:200},{time:"2025-07-31",close:150}];
  assert.equal(datedEarningsMultiples([row],row,bars,"2026-01-01")[0].multiple,30);
  assert.equal(datedEarningsMultiples([{...row,weightedShares:row.weightedShares/10}],row,bars,"2026-01-01").length,0);
  assert.equal(datedEarningsMultiples([row],row,bars,"2025-07-30").length,0);
});
test("IREN filing-derived bridge captures separately disclosed hardware and other equipment capex",()=>{
  // FY26 plus Q1 FY27 less Q1 FY26, USD millions. Current Q1 rounded.
  // SEC FY26 10-K, Q1 FY27 report, and comparison Q1 FY26 statement.
  const operating=2100.418+529-142.353;
  const equipment=2998.006+2131-180.307;
  const hardware=1335.081+2693-100.304;
  const v=reconcileCapex(operating,[equipment,hardware]);
  assert.ok(Math.abs(v.capex-8876.476)<.001);
  assert.ok(Math.abs(v.fcf-(-6389.411))<.001);
  assert.equal(reconcileCapex(operating,[equipment,NaN]),null);
});
const live=JSON.parse(readFileSync("verification/r65-twelve-data-quotes-20261223.json","utf8"));
test("50 actual independent quote observations: unique tickers, usable dated USD prices",()=>{
  assert.equal(live.rows.length,50);
  assert.equal(new Set(live.rows.map(q=>q.ticker)).size,50);
  for(const q of live.rows){
    assert.equal(q.currency,"USD",q.ticker);
    assert.ok(q.price>0&&q.previousClose>0,q.ticker);
    assert.ok(Number.isFinite(Date.parse(q.quoteTime)),q.ticker);
    assert.ok(Math.abs(q.percentChange-(q.price/q.previousClose-1)*100)<.05,q.ticker);
  }
});
test("independent six-ticker previous closes match the benchmark site to nearest cent",()=>{
  const target={NBIS:93.03,IREN:12.34,NFLX:63.20,APP:497.60,ZETA:38.05,FPS:23.56};
  for(const [ticker,p] of Object.entries(target))assert.equal(Math.round(live.rows.find(q=>q.ticker===ticker).previousClose*100),Math.round(p*100),ticker);
});
