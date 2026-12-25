import assert from 'node:assert/strict';
import test from 'node:test';
import {cycleAdjustedMultiples,salesScenario} from '../lib/atlas-value-v2.ts';
import {currentPace} from '../lib/current-pace.ts';
test('paired multiples are unit invariant and resist pairing peak forecasts with trough PE',()=>{
 const sample=[1,1,2,3,7,8,10,12].map(eps=>({multiple:120/eps,eps}));
 const x=cycleAdjustedMultiples(sample,14);
 assert.equal(x.normalization,.5);
 assert.ok(x.pe[2]<60 && x.pe[1]>x.pe[0] && x.pe[1]<x.pe[2]);
 assert.deepEqual(cycleAdjustedMultiples(sample.map(q=>({...q,eps:q.eps*10})),140).pe,x.pe);
 assert.equal(cycleAdjustedMultiples(sample,0),null);
 assert.equal(cycleAdjustedMultiples(sample.slice(-3),14),null);
 assert.equal(cycleAdjustedMultiples([...sample,{multiple:1,eps:NaN}],14),null);
});
test('missing monthly confirmation cannot authorize a provisional addition',()=>{
 const r=currentPace({date:'2026-09-30',multiplier:4,forming:{date:'2026-12-24',multiplier:4}},Date.parse('2026-12-24T22:00Z'));
 assert.equal(r.eligibleLevel,null);assert.equal(r.awaitingClose,true);
});
test('relative sales sensitivity requires comparable filed quarters, dated shares and estimates',()=>{
 const facts=[],history=[];
 for(let i=0;i<10;i++){
  const date=days=>new Date(Date.UTC(2023,3+3*i,days)).toISOString().slice(0,10);
  const end=date(0),filed=date(30);
  facts.push({metric:'shares',id:'eodhd:T:Balance_Sheet:quarterly:'+end,scope:'instant',unit:'shares',end,filed,value:100},
  {metric:'revenue',scope:'quarterly',currency:'USD',unit:'USD',end,filed,value:250});
  history.push({time:filed,close:10000},{time:date(31),close:20});
 }
 const r={company:{},quote:{currency:'USD'},evidence:{source:'EODHD'},facts};
 const forecast={date:'2026-06-30',currency:'USD',revenueAnalysts:4,revenueLow:800,revenue:1000,revenueHigh:1200};
 const day='2025-09-24',now=Date.parse(day);
 const run=(f={},h=history,split=null)=>salesScenario(r,{...forecast,...f},h,day,split,now);
 const result=run();assert.equal(result.name,'Sales model');
 assert.ok(Math.abs(result.values[1]-20/1.1**((Date.parse(forecast.date)-now)/(365.25*86400000)))<1e-7);
 for(const f of [{currency:'EUR'},{revenueLow:1050},{revenueAnalysts:2},{date:'2025-10-15'}])assert.equal(run(f),null);
 assert.equal(run({},history,'2025-05-10'),null);
 assert.equal(run({},history.slice(0,12)),null);
 facts.push({...facts.at(-2),value:50});assert.equal(run(),null);
});
