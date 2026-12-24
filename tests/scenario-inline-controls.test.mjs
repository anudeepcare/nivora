import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
test("Valuation separates personal projections from the one shared scenario range",()=>{
 const s=fs.readFileSync("components/ValueStudio.tsx","utf8");
 assert.doesNotMatch(s,/Test assumptions|assumptionsOpen|ExpectationWorkbench|PriceProjection|DecisionInsights|ResearchWorkspace/);
 assert.match(s, /<ScenarioStrip/);
 assert.match(s, /Your assumptions apply here only. Atlas and Pace stay unchanged/);
 assert.equal((s.match(/<ProjectionCalculator /g)||[]).length,1);
 for(const name of ["CleanResearchOverview","TargetsEstimates"])assert.doesNotMatch(fs.readFileSync("components/"+name+".tsx","utf8"),/<ProjectionCalculator/);
 assert.doesNotMatch(s, /<AnalystTargets|<ScenarioLenses/);
});
test("source comparison does not claim a second primary forecast or mixed-horizon agreement",()=>{
 const s=fs.readFileSync("components/ScenarioLenses.tsx","utf8");
 assert.doesNotMatch(s,/data-primary=|Method agreement|Where the price sits|view\.asymmetry/);
 assert.match(s,/Source ranges by horizon/);
 assert.match(s,/Historical\s+ranges\s+describe past observations/);
});
test("large case prices wrap without concealing values",()=>{
 for(const file of ["SelectedValuation.module.css","ScenarioLenses.module.css"]) assert.match(fs.readFileSync("components/"+file,"utf8"),/overflow-wrap: anywhere/);
});
