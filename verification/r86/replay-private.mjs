// Run from the AURYN project root against privately exported provider records. Outputs contain provider data; never deploy or commit them.
import fs from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=pathToFileURL(process.cwd()+'/');
registerHooks({resolve(s,c,n){if(s==='next/server')return n('next/server.js',c);if(s.startsWith('@/')||s.startsWith('.')){const p=s.startsWith('@/')?new URL(s.slice(2),root):new URL(s,c.parentURL);if(p.href.startsWith(new URL('lib/',root).href)&&fs.existsSync(fileURLToPath(p)+'.ts'))return {shortCircuit:true,url:p.href+'.ts'}}return n(s,c)}});
const load=n=>import(new URL(n,root).href);
const {withSentiSenseEPS}=await load('lib/eps-reconciliation.ts');
const {normalizeEodFundamentals,normalizeEodBars}=await load('lib/eodhd-normalize.ts');
const {sameProviderSymbol}=await load('lib/provider-symbol.ts');
const {withTargetBand}=await load('lib/analyst-target-band.ts');
const {aurynDecision}=await load('lib/auryn-decision.ts');
const {equityScenarioDisplay}=await load('lib/equity-scenario-display.ts');
const {atlasV2,historicalProviderEarningsMultiples}=await load('lib/atlas-value-v2.ts');
const {consensusOutlook}=await load('lib/outlook.ts');
const {settledResearch,settledEarningsRatios}=await load('lib/price-reference.ts');
const {perspective}=await load('lib/analysis.ts');
const {reportTechnicalContext}=await load('lib/technical-context.ts');
const source=process.env.EODHD_EXPORT_DIR ?? '../eod250';
const senti=process.env.SENTISENSE_EXPORT_DIR ?? '../senti250';
const output=process.env.AURYN_AUDIT_DIR ?? '../audit-output';
fs.mkdirSync(output,{recursive:true,mode:0o700}); const records={};const audit=[];const errors=[];
const now=process.env.AURYN_AUDIT_AS_OF ?? '2026-12-25T01:15:00.000Z';
const closeTime=process.env.AURYN_AUDIT_CLOSE_TIME_UTC ?? '18:00:00.000Z';
for (const path of fs.readdirSync(source).filter(x=>x.endsWith('.fund.json'))){
 const t=path.split('.')[0];
 try{
 const fund=JSON.parse(fs.readFileSync(source+'/'+path));
 if(!sameProviderSymbol(fund.General?.Code,t)) throw Error('Fundamental record does not match listing');
 const splits=JSON.parse(fs.readFileSync(source+'/'+t+'.splits.json'));
 const bars=fs.readFileSync(source+'/'+t+'.daily.csv','utf8').trim().split(/\r?\n/).slice(1).map(s=>{const [date,open,high,low,close,adjusted_close,volume]=s.split(',');return {date,open:+open,high:+high,low:+low,close:+close,adjusted_close:+adjusted_close,volume:+volume}});
 const x=normalizeEodFundamentals(t,fund,now);
 const history=normalizeEodBars(bars,false,splits,now);
 const close=history.at(-1),prev=history.at(-2);
 if(!close)throw Error('no normalized bars');
 const q={price:close.close,previousClose:prev?.close??null,changePct:prev?100*(close.close/prev.close-1):null,currency:'USD',asOf:close.time+'T'+closeTime,source:'EODHD · daily historical close',session:'Regular close',stale:false};
 let r={...x,quote:q,history,historySource:'EODHD',issues:[],retrievedAt:now};
 const s=JSON.parse(fs.readFileSync(senti+'/'+t+'.json'));
 // Validate the returned identity before adapting vendor fields. Never manufacture a matching class.
 const excluded=[];
 for(const key of ['quarter','annual','snapshot','analyst']){
   const rec=s[key];
   if(!rec)continue;
   const wrong=!sameProviderSymbol(rec.ticker,t)||[rec.symbol,rec.data?.ticker,rec.data?.symbol].some(id=>id!=null&&!sameProviderSymbol(id,t));
   if(wrong){excluded.push(key+' listing mismatch');delete s[key];continue;}
   if(rec.generatedAt&&!(Date.parse(rec.generatedAt)<=Date.parse(now))) throw Error('Set replay time after the archived provider observation');
 }
 r=withSentiSenseEPS(r,s.quarter);
 const a=s.analyst?.data; if(a?.target)r=withTargetBand(r,{symbol:s.analyst.ticker,dataset:'consensus',source:'SentiSense',status:'available',isPreview:false,asOf:s.analyst.generatedAt.slice(0,10),retrievedAt:s.analyst.generatedAt,data:{ticker:s.analyst.ticker,targetLow:a.target.low,targetMean:a.target.mean,targetHigh:a.target.high,numberOfAnalysts:a.analystCount,targetCurrency:'USD'}});
 const model=atlasV2(r),d=aurynDecision(r,{now:Date.parse(now)}),display=equityScenarioDisplay(r),analyst=consensusOutlook(r),settled=settledResearch(r);
 const multiples=historicalProviderEarningsMultiples(r,close.time);
 records[t]=r;
 audit.push({symbol:t,...(excluded.length?{excluded}:{}),closeMultiples:settledEarningsRatios(r),trailingEps:r.evidence?.trailingEps,history:history.length,first:history[0].time,last:close.time,close:close.close,rawLast:bars.at(-1).close,sentiPrice:s.snapshot?.data?.price?.value,splitCount:splits.length,sourceEPS:fund.Highlights?.DilutedEpsTTM,sentiEPS:s.quarter?.data?.pe?.trailing?.epsTTM,sentiForward:s.quarter?.data?.pe?.forward?.epsNTM,sourceTarget:fund.AnalystRatings?.TargetPrice,sentiTarget:a?.target?.mean,analyst,atlas:model,pace:d.pace,entry:d.actions.entry,holder:d.actions.holding,reason:d.entryReason??d.explanation.label,code:d.explanation.code,actionLabels:d.actionLabels,recoveryChecks:d.recoveryChecks,business:d.business,value:d.value,financialPeriod:d.period,display,multiples,estimateCount:r.evidence?.estimates?.length,logo:r.company.logo,settledClose:settled.quote.price,tech:perspective(settled).tech,technicalContext:reportTechnicalContext(r)});
 }catch(e){errors.push({t,error:e.message});}
}
fs.writeFileSync(output+'/research-live250.json',JSON.stringify(records));fs.writeFileSync(output+'/audit-live250.json',JSON.stringify({now,audit,errors},null,2));console.log('replayed',audit.length,'errors',errors);
