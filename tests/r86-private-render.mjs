import ListingMark from "./helpers/listing-mark.mjs";
import RecordTable from "./helpers/record-table.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as jsx from "react/jsx-runtime";
import * as icons from "lucide-react";
import * as reference from "../lib/reference-atlas.ts";
import * as accuracy from "../lib/research-accuracy.ts";
import * as prices from "../lib/price-reference.ts";
import * as atlas from "../lib/atlas-value-v2.ts";
import * as scenarioDisplay from "../lib/equity-scenario-display.ts";
import * as engine from "../lib/engine.ts";
import * as depth from "../lib/research-depth.ts";
import * as pace from "../lib/pace-presentation.ts";
import * as format from "../lib/format.ts";
import * as risk from "../lib/price-risk-scenarios.ts";
const modules = {
  "./ListingMark": { __esModule: true, default: ListingMark },
  "./RecordTable": { __esModule: true, default: RecordTable },
  "@/lib/price-risk-scenarios":risk,
  react: React,
  "react/jsx-runtime": jsx,
  "lucide-react": icons,
  "@/lib/reference-atlas": reference,
  "@/lib/research-accuracy": accuracy,
  "@/lib/atlas-value-v2": atlas,
  "@/lib/equity-scenario-display": scenarioDisplay,
  "@/lib/price-reference": prices,
  "@/lib/engine": engine,
  "@/lib/research-depth": depth,
  "@/lib/pace-presentation": pace,
  "@/lib/format": format,
  "next/link": {
    __esModule: true,
    default: ({ children, ...props }) =>
      React.createElement("a", props, children),
  },
  "./Ui": {
    Help: ({ label }) => React.createElement("button", { "aria-label": "About " + label, "aria-haspopup": "dialog" }),
  },
  "./Charts": {
    MiniChart: () => React.createElement("div", { "aria-label": "Trend" }),
  },
  "@/lib/client": {},
  "@/lib/approved-workspace": {},
  "./Session": {},
  "./useWorkspaceQuotes": {},
};
function load(name, extra = {}) {
  const code = ts.transpileModule(
    fs.readFileSync("components/" + name + ".tsx", "utf8"),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
      },
    },
  ).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)(
    (path) => {
      if (path in extra) return extra[path];
      if (path in modules) return modules[path];
      if (path.endsWith(".module.css"))
        return {
          __esModule: true,
          default: new Proxy({}, { get: (_, key) => String(key) }),
        };
      throw new Error(path);
    },
    mod,
    mod.exports,
  );
  return mod.exports;
}

const overview = load("CleanResearchOverview");
const {default: Valuation}=load("ValueStudio",{
 "next/dynamic":{__esModule:true,default:()=>()=>null},
 "./CleanResearchOverview":overview,
 "@/lib/analysis":await import("../lib/analysis.ts"),
 "@/lib/research-summary":await import("../lib/research-summary.ts"),
 "@/lib/research-desks":await import("../lib/research-desks.ts"),
 "@/lib/model-assessment":await import("../lib/model-assessment.ts"),
});
const records=JSON.parse(fs.readFileSync(process.env.AURYN_RESEARCH_EXPORT??"../research-live53.json","utf8"));
const results=[];
for(const [symbol,research] of Object.entries(records)){
 const model=atlas.atlasV2(research),display=scenarioDisplay.equityScenarioDisplay(research,model);
 for(const [view,View] of [["Overview",overview.default],["Valuation",Valuation]]){
   try{
    const html=renderToStaticMarkup(React.createElement(View,{research,chart:null,asOf:Date.parse(research.retrievedAt),onTab:()=>{}}));
    assert.equal((html.match(/data-scenario-basis=/g)??[]).length,1);
    assert.ok(html.includes('data-scenario-basis="'+display.basis+'"'));
    const statuses=[...html.matchAll(/data-atlas-status="([^"]+)">([^<]+)<\/span>/g)];
    assert.deepEqual(statuses.map(m=>[m[1],m[2]]),display.basis==="atlas"?[[model.status,model.status]]:display.review? [["High sensitivity",display.values?"Atlas under review":"Under review"]]:[]);
    assert.doesNotMatch(html,/NaN|Infinity|undefined/);
    for(const method of model.methods)assert.ok(!html.includes(method.inputs));
    results.push({symbol,view,basis:display.basis,pass:true});
   }catch(error){results.push({symbol,view,basis:display.basis,pass:false,error:error.message.slice(0,160)});}
 }
}
fs.writeFileSync(process.env.AURYN_RENDER_OUT??"verification/r86/populated-render.json",JSON.stringify(results,null,2));
console.log("Populated model renders",results.filter(x=>x.pass).length,"/",results.length);
for(const r of results.filter(x=>!x.pass)) console.log(r.symbol,r.view,r.error);
assert.equal(results.filter(x=>!x.pass).length,0);
