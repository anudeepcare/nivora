/** Local, opt-in model coverage check. No browser session, writes or raw data dumps.
 * The live mode consumes provider credits and obeys configured market controls.
 * node --experimental-transform-types --env-file=.env.local scripts/check-r74-coverage.mjs --live
 */
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
const root=new URL('../',import.meta.url);
registerHooks({resolve(specifier,context,next){
 if(specifier==='next/server') return next('next/server.js',context);
 if (specifier.startsWith('@/') || specifier.startsWith('.')){
   const candidate=specifier.startsWith('@/')?new URL(specifier.slice(2),root):new URL(specifier,context.parentURL);
   if(candidate.href.startsWith(new URL('lib/',root).href) && fs.existsSync(fileURLToPath(candidate)+'.ts'))
     return {shortCircuit:true,url:candidate.href+'.ts'};
 }
 return next(specifier,context);
}});
const {research, researchSymbol}=await import('../lib/providers.ts');
const {equityScenarioDisplay}=await import('../lib/equity-scenario-display.ts');
const {aurynDecision}=await import('../lib/auryn-decision.ts');
const {consensusOutlook}=await import('../lib/outlook.ts');
const {sameProviderSymbol}=await import('../lib/provider-symbol.ts');
const symbols=Object.keys(JSON.parse(fs.readFileSync(new URL('verification/r67-live-provider-final-retest.json',root))));
const live=process.argv.includes('--live');
const subset=process.argv.slice(2).filter(v=>v!=='--live').map(researchSymbol);
if(live&&(!(process.env.EODHD_API_KEY||process.env.EODHD_API_TOKEN)||!(process.env.SENTISENSE_API_KEY||process.env.SENTISENSE_API_TOKEN))){
  console.error("Both server data integrations are required for a live coverage run.");process.exit(2);
}
const demo=live?null:(await import('../tests/fixtures/demo.ts')).demoData.research;
const ids=subset.length?subset:live?symbols:Object.keys(demo).filter(k=>demo[k].company.assetType==="stock");
const rows=[];
for(const symbol of ids){
 try{
  const r=live?await research(symbol,{analystFallback:true}):demo[symbol];
  if(!r||!sameProviderSymbol(r.company.symbol,symbol))throw Error('No matching research');
  const d=aurynDecision(r,{now:Date.parse(r.retrievedAt)}),display=equityScenarioDisplay(r),c=consensusOutlook(r);
  const values=display.values;
  const order=values?values.length===3&&values.every(Number.isFinite)&&values[0]<=values[1]&&values[1]<=values[2]:null;
  const matching=display.basis==="analyst-band"?!!c && [c.low,c.target,c.high].every((x,i)=>x===values?.[i]):null;
  const quote=r.quote.price;
  const observed=Number.isFinite(quote)&&quote>0;
  const ok=order!==false&&matching!==false&&observed;
  rows.push({symbol,observedAt:r.retrievedAt,quote,quoteAsOf:r.quote.asOf,pace:d.pace.eligibleLevel,entry:d.actions.entry,method:display.basis,values,order,matching,ok,notes:display.detail});
 }catch{rows.push({symbol,ok:false,method:"read-error"});}
 if(live)await wait(1250);
}
const counts=Object.fromEntries([...new Set(rows.map(x=>x.method))].map(k=>[k,rows.filter(r=>r.method===k).length]));
console.log(JSON.stringify({mode:live?"server provider read":"local sample only",total:rows.length,counts,rows},null,2));
if(!rows.length||rows.some(x=>!x.ok || (live && x.method==="unavailable")))process.exitCode=1;
