import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import assert from 'node:assert/strict';
const dest=path.resolve(process.argv[2], 'Auryn/Calculations.js');
const original=fs.readFileSync(dest,'utf8');
const endMarker='\n};function load(id)';
const end=original.lastIndexOf(endMarker);
assert(end>0);
const re=/^"([^"]+)":function\(module,exports,load\)\{\n/gm;
const starts=[...original.matchAll(re)];
const modules=new Map(starts.map((m,i)=>[m[1],original.slice(m.index+m[0].length,i+1<starts.length?starts[i+1].index-3:end-2).trim()]));
const seen=new Set();
function compile(id){
 if(seen.has(id))return; seen.add(id);
 assert(fs.existsSync(id),id);
 if(id.endsWith('.json')){modules.set(id,'module.exports = '+fs.readFileSync(id,'utf8')+';');return;}
 let input=fs.readFileSync(id,'utf8');
 // Native calculates on its serialized background actor and returns JSON synchronously.
 // Remove only the browser scheduler yield; keep identical scan, cache and math.
 if(id==='lib/pace-price-zones.ts')input=input.replace('export async function pacePriceZones','export function pacePriceZones').replace('): Promise<PacePriceZones | null> {', '): PacePriceZones | null {').replace(/    if \(i % 12 === 0\)\n      await new Promise<void>\(\(resolve\) => setTimeout\(resolve, 0\)\);\n/, '');
 const output=ts.transpileModule(input,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 const body=output.replace(/require\("([^"]+)"\)/g,(_,name)=>{
   const resolved=name.startsWith('.')?path.posix.normalize(path.posix.join(path.posix.dirname(id),name)):name.startsWith('@/')?name.slice(2):null;
   assert(resolved,'Nonportable module '+id+' '+name);
   const dep=[resolved,resolved+'.ts',resolved+'.json',resolved+'/index.ts'].find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());
   assert(dep,id+' '+name); compile(dep); return 'load('+JSON.stringify(dep)+')';
 });
 modules.set(id,body.trim());
}
for(const id of [...modules.keys()]) if(id.startsWith('lib/')&&fs.existsSync(id))compile(id);
compile('lib/equity-scenario-display.ts');
let main=modules.get('main.ts');
if(!main.includes('valuationDisplay:')){
 main=main.replace('const reference_atlas_1 =','const equityDisplay = load("lib/equity-scenario-display.ts");\nconst atlasValue = load("lib/atlas-value-v2.ts");\nconst reference_atlas_1 =');
 main=main.replace('decision: () =>','valuationDisplay: () => { const m=atlasValue.atlasV2(r); const d=equityDisplay.equityScenarioDisplay(r,m); return {...d,status:d.basis==="atlas"?m.status:null,reasons:m.reasons,assumptions:m.methods.map(method=>method.inputs)}; },\n        decision: () =>');
 modules.set('main.ts',main);
}
if(!main.includes('primaryMethod:m.primaryMethod')){main=main.replace('reasons:m.reasons,assumptions:', 'primaryMethod:m.primaryMethod,reasons:m.reasons,assumptions:');modules.set('main.ts',main);}
if(!main.includes('closeMultiples:')){
 main=main.replace('valuationDisplay: () =>', 'closeMultiples: () => load("lib/price-reference.ts").settledEarningsRatios(r),\n        valuationDisplay: () =>');
 assert(main.includes('closeMultiples:'));
 modules.set('main.ts',main);
}
const next=original.slice(0,starts[0].index)+[...modules].map(([id,body])=>JSON.stringify(id)+':function(module,exports,load){\n'+body+'\n}').join(',\n')+original.slice(end);
vm.runInNewContext(next);
if(process.argv.includes('--write'))fs.writeFileSync(dest,next);else assert.equal(next,original,'Native bundle not synchronized');
console.log('Synchronized',seen.size,'shared modules');
