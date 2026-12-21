// Standalone browser fixture. No session, network, real settings or provider actions.
import fs from "node:fs";
import ts from "typescript";
const load = path => fs.readFileSync(path,"utf8");
const preset=ts.transpileModule(load("lib/portfolio-preset.ts"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText;
const css=load("components/AlertDelivery.module.css");
const component=ts.transpileModule(load("components/AlertDelivery.tsx"),{
  compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText;
const deps=["scheduler","react","react-dom","react-dom-client"].map(name=>{
  const pkg = name==="react-dom-client"?"react-dom":name;
  return "lib["+JSON.stringify(name)+"] = {}; ((exports,require)=>{"+load("node_modules/"+pkg+"/cjs/"+name+".production.js")+"\n})(lib["+JSON.stringify(name)+"], use);";
});
const html=`<!doctype html><html lang="en"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Local alert delivery check</title>
<style>:root{--accent-solid:#5d35c5;--card:#fff;--muted:#4d546e;--line:#dedde9;--ink:#171d30;--blue:#5736bd}:root[data-theme=dark]{color-scheme:dark;--card:#171931;--muted:#b8bfd5;--line:#373a50;--ink:#eff1ff;--blue:#bfa9ff}html[data-theme=dark] body{background:#101324}*{box-sizing:border-box}body{background:#f4f2fc;font:16px system-ui;padding:6px}button{font:inherit;border:none;border-radius:12px;padding:9px 14px}.primary{color:white;background:var(--accent-solid)}${css}</style>
<div id="test"></div><script>
const lib={},use=name=>lib[name];${deps.join("\n")}
const React=lib.react;
lib["@/lib/portfolio-preset"]={};
((exports,require)=>{${preset}})(lib["@/lib/portfolio-preset"],use);
lib["lucide-react"]=new Proxy({},{get:()=>()=>null});
lib["./AlertDelivery.module.css"]={default:new Proxy({},{get:(_,n)=>n})};
const settings={automatic:false,email:false,digest:false,portfolioDrop:0,holdingMoves:false,portfolioBrief:false,quiet:false,start:'22:00',end:'07:00',zone:'America/Chicago',preview:false};
const mock={settings,capabilities:{automatic:true,portfolio:true,email:true,ios:true,web:true,vapid:"test"},devices:[]};
const variant=location.hash.slice(1);
if (variant==='preset'||variant==='denied') mock.capabilities.portfolioPreset=true;
if (variant==='legacy') {
  delete mock.capabilities.portfolio;
  delete settings.holdingMoves;
  delete settings.portfolioBrief;
}
if (variant==='no-access') {
  mock.capabilities.portfolio=false;
  Object.assign(settings,{automatic:true,email:true,holdingMoves:true,portfolioBrief:true,portfolioDrop:7});
}
if (variant==='partial') delete settings.portfolioBrief;
if (variant==='email-down') mock.capabilities.email=false;
if (variant==='automatic-down') mock.capabilities.automatic=false;
const requests=[]; window.inspectTests=()=>requests;
lib["@/lib/alert-browser"]={installation:()=>null,localDevice:async()=>null,pushIssue:()=>'',subscribeBrowser:async()=>{if(variant==='denied')throw Error('denied');return {op:'register',id:'browser',platform:'web'}}};
lib["@/lib/client"]={api:async (path,body)=>{
 if (path!=='notifications') throw Error('Unexpected endpoint');
 if(body) requests.push(body);
 if(body?.op==='settings')mock.settings=body.settings;
 if(body?.op==='register')mock.devices=[{id:'browser',platform:'web'}];
 if(body?.op==='test')return {queued:true};
 return structuredClone(mock);
}};
const exp={}; ((exports,require)=>{${component}})(exp,use);
lib["react-dom-client"].createRoot(document.querySelector('#test')).render(React.createElement(exp.default,{owner:'offline'}));
</script></html>`;
if (!process.argv[2]) throw Error("Pass a local output path ending in .html");
fs.writeFileSync(process.argv[2],html,{flag:"wx"});
