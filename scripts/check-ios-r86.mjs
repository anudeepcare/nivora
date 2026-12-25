import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {equityScenarioDisplay} from '../lib/equity-scenario-display.ts';
import {settledEarningsRatios} from '../lib/price-reference.ts';
import {atlasV2} from '../lib/atlas-value-v2.ts';
import {aurynDecision} from '../lib/auryn-decision.ts';
import {reportTechnicalContext} from '../lib/technical-context.ts';
const source=fs.readFileSync(process.argv[2]+'/Auryn/Calculations.js','utf8');
const load=vm.runInNewContext(source.replace('return load("main.ts").run;', "return load;")+";calculateAuryn");
const fixture=JSON.parse(fs.readFileSync(process.argv[3]));
const equal=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));
let count=0;
for(const [symbol,r] of Object.entries(fixture)){
 const webAtlas=atlasV2(r), nativeAtlas=load('lib/atlas-value-v2.ts').atlasV2(r);
 equal(webAtlas,nativeAtlas);
 equal(settledEarningsRatios(r),load('lib/price-reference.ts').settledEarningsRatios(r));
 const webDisplay=equityScenarioDisplay(r), nativeDisplay=load('lib/equity-scenario-display.ts').equityScenarioDisplay(r);
 equal(webDisplay,nativeDisplay);
 for(const ownsPosition of [true,false]){
  const args={now:Date.parse(r.retrievedAt),ownsPosition};
  equal(aurynDecision(r,args),load('lib/auryn-decision.ts').aurynDecision(r,args));
 }
 equal(reportTechnicalContext(r),load('lib/technical-context.ts').reportTechnicalContext(r));
 count++; console.log(symbol,'Atlas, display, Pace, owner/new entry, technical parity passed');
}
const expected=Number(process.env.AURYN_EXPECTED_COUNT || 250);
assert.equal(count,expected);
console.log(count+' of '+expected+' stocks passed');
