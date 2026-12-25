// Run from the web project with the private EODHD/SentiSense replay and extracted R84.
import fs from "node:fs";
import {resolve} from 'node:path';
import assert from "node:assert/strict";
const rows=Object.values(JSON.parse(fs.readFileSync(process.argv[2])));
const modules=await Promise.all([process.argv[3],process.cwd()].map(async root=>{
 const load=name=>import(resolve(root,'lib',name+'.ts'));
 const {atlasV2}=await load('atlas-value-v2'),{aurynDecision}=await load('auryn-decision'),{equityScenarioDisplay}=await load('equity-scenario-display'),{researchAccumulation}=await load('accumulation-policy-v7');
 return a=>{const model=atlasV2(a),decision=aurynDecision(a,{now:Date.parse(a.retrievedAt)});equityScenarioDisplay(a,model);return {pace:decision.pace,bounds:researchAccumulation(a.history,a.retrievedAt)}};
}));
const timings=[[],[]];
for(let i=-3;i<rows.length;i++){
 const row=rows[Math.max(i,0)],v=[];
 for(const j of i%2?[0,1]:[1,0]){
  const a=structuredClone(row);
  const start=performance.now();v[j]=modules[j](a);
  const elapsed=performance.now()-start;
  if(i>=0)timings[j].push(elapsed);
 }
 assert.deepEqual(v[0],v[1],row.company.symbol);
}
const [a,b]=timings.map(xs=>{xs.sort((a,b)=>a-b);return {p50Ms:xs[Math.floor(xs.length*.5)],p90Ms:xs[Math.floor(xs.length*.9)]}});
console.log(JSON.stringify({n:rows.length,description:"Node CPU path wall clock for Atlas + decision + display + monthly thresholds. Same records, fresh copies, alternating order with 3 warmups, no network or UI. Exact R84 and R85 Pace history, zones and boundaries compared.",R84:a,R85:b,medianReductionPct:100*(1-b.p50Ms/a.p50Ms)},null,2))
