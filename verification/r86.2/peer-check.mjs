// Check shared valuation rows without passing private market observations to remote services.
// Node 24. Supply Calculations.js followed by the two private research snapshot paths.
import {readFileSync} from "node:fs";
import {comparisonRows} from "../../lib/research-workbench.ts";
import {strict as assert} from "node:assert";
import vm from "node:vm";
const [bundle,...inputs]=process.argv.slice(2);
const engine=vm.runInNewContext(readFileSync(bundle,'utf8').replace('return load("main.ts").run;','return load;')+';calculateAuryn');
const native=engine("native-evidence").compare;
const clean=v=>JSON.parse(JSON.stringify(v));
const keys=new Set();
for(const path of inputs){
 const fields=Object.values(JSON.parse(readFileSync(path)));
 for(let i=0;i<fields.length;i+=5){
  const group=fields.slice(i,i+5);
  const a=clean(native(group).rows), b=clean(comparisonRows(group));
  assert.deepEqual(a,b);
  for(const row of a){
   assert.ok("atlasBase" in row && "atlasStatus" in row);
   assert.ok(!keys.has(row.symbol));keys.add(row.symbol);
  }
 }
}
assert.equal(keys.size,664);
console.log(keys.size,'company peer rows matched for published ranges, date, currency, upside, status and financials');
