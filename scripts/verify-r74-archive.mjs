// Replay only arithmetic that can be reconstructed from this project's saved summary.
// No extrapolation to new model coverage. Intentionally never fills missing cases.
import fs from "node:fs";
import {equityQuoteMove} from "../lib/quote-change.ts";
const path="verification/r67-live-provider-final-retest.json";
const archive=JSON.parse(fs.readFileSync(path,"utf8"));
const close=(a,b,error=1e-6)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=error;
const checks=Object.entries(archive).map(([symbol,s])=>{
 const q=s.quote,c=s.analyst,a=s.atlas,p=s.period,
  pace=s.paceComparison,
  calculatedMove=equityQuoteMove(q.price,q.previousClose,q.changePct);
 const has=(...vals)=>vals.every(Number.isFinite);
 const fields={
   identity:symbol===s.symbol,
   dailyChange:has(q.price,q.previousClose,q.changePct)?close(calculatedMove,q.changePct,0.0051):null,
   timeSequence:Date.parse(q.asOf)<=Date.parse(s.asOf),
   analystChange:has(c?.target,c?.referencePrice,c?.change)&&c.referencePrice>0?close((c.target/c.referencePrice-1)*100,c.change):null,
   referenceClose:c?.referenceBasis==="settled-close"?close(c.referencePrice,s.history.close)&&c.referenceAsOf.slice(0,10)===s.history.last:null,
   cashFlow:has(p?.fcf,p?.capex,p?.ocf)?close(p.ocf-Math.abs(p.capex),p.fcf,1):null,
   atlasOrder:a?.cases? a.cases.length===3 && a.cases.every(v=>Number.isFinite(v)&&v>0) && a.cases[0]<=a.cases[1] && a.cases[1]<=a.cases[2]:null,
   sameDisplayedCases:a?.cases?a.cases.every((v,i)=>close(v,s.cases[i]?.value)):null,
   paceComparison:has(pace?.differencePct,pace?.pace,pace?.ordinary)&&pace.ordinary>0?close((pace.pace/pace.ordinary-1)*100,pace.differencePct):null
 };
 return {symbol,observed:s.asOf,fields,archivedModel:a?.primaryMethod??null,archivedCases:a?.cases??null,annualPeriods:s.inputSummary?.estimatedYears?.length??0,
 archivedTargetCount:c?.low!=null&&c?.high!=null?3:c?.target!=null?1:0};
});
const totals=Object.fromEntries(Object.keys(checks[0].fields).map(field=>[field,{
 checked:checks.filter(x=>x.fields[field]!==null).length,
 passed:checks.filter(x=>x.fields[field]===true).length,
 exceptions:checks.filter(x=>x.fields[field]===false).map(x=>x.symbol)
}]));
const report={scope:"Arithmetic replay of archived Dec 23 R67 summaries. Missing rows stay untested. This archive lacks the original annual forecast responses, daily histories and filing series needed for a fresh R74 run.",path,symbols:checks.length,totals,checks};
fs.writeFileSync("verification/r74/archive-50.json",JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(totals,null,2));
if(checks.length!==50 || Object.values(totals).some(t=>t.exceptions.length))process.exitCode=1;
