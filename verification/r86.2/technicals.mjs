// Run under Node 24 from the project root. Pass the bundled Calculations.js, output path and two private replay files.
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import {reportExpandedStudies} from "../../lib/technical-expanded.ts";
import {reportPriceStudies} from "../../lib/price-studies.ts";
import {reportAdvancedStudies} from "../../lib/advanced-research.ts";
const [ios,out,...inputs]=process.argv.slice(2);
const load=vm.runInNewContext(fs.readFileSync(ios,'utf8').replace('return load("main.ts").run;', 'return load;')+';calculateAuryn');
const methods=[reportExpandedStudies,reportPriceStudies,reportAdvancedStudies];
const native=['technical-expanded','price-studies','advanced-research'].map((key,i)=>load('lib/'+key+'.ts')[methods[i].name]);
const rows={};
for(const file of inputs){
 const batch=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const [s,r] of Object.entries(batch)){
  assert.ok(!rows[s]);assert.equal(s,r.company.symbol);
  const [x,p,a]=methods.map((method,i)=>{
   const web=method(r);
   assert.deepEqual(JSON.parse(JSON.stringify(native[i](r))),JSON.parse(JSON.stringify(web)),s+' '+method.name);
   return web;
  });
  rows[s]={ema20:p.ema20,macd:p.macd,signal:p.signal,macdHistogram:p.histogram,lower:p.bands?.low??null,upper:p.bands?.high??null,
   atr:x.atr,atrPct:x.atrPct,adx:x.adx,plusDI:x.plusDI,minusDI:x.minusDI,k:x.stochasticK,d:x.stochasticD,
   roc:x.roc20,drawdown:x.drawdown,relativeVolume:a.relativeVolume};
 }
}
assert.equal(Object.keys(rows).length,664);fs.writeFileSync(out,JSON.stringify(rows));console.log('Matched expanded, price and advanced studies',Object.keys(rows).length);
