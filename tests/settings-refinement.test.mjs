import {experience,PaceInstrument} from './helpers/integrated-ui.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { desktopNavigation, mobileNavigation } from "../lib/reference-navigation.ts";
import { NavigationMemory } from "../lib/navigation.ts";

const navigation = fs.existsSync("lib/settings-navigation.ts")
  ? await import("../lib/settings-navigation.ts")
  : {};
const empty = () => null;
function load(file, name, bindings) {
  bindings={APP_VERSION:"0.2.0-rc.2",ReleaseNotice:()=>null,ContextLink:({page,children,className})=>React.createElement('a',{href:'/'+page,className},children),...bindings};
  bindings = { settingsStyles: {page: "settings-page-module"}, experience, PaceInstrument, SUPPORT_EMAIL: "support@auryninvest.com", PrivacyChoices: () => null, useAccess: () => ({access:{capabilities:{paperTrading:false}}}), ...bindings };
  const ast = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const node = ast.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.name?.text === name,
  );
  const code = ts.transpileModule(
    node.getText(ast).replace("export default ", "").replace("export ", ""),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  return new Function(
    "React",
    ...Object.keys(bindings),
    code + `;return ${name};`,
  )(React, ...Object.values(bindings));
}
function nodes(node, predicate, visible = false) {
  if (!node || typeof node !== "object" || (visible && node.props?.hidden))
    return [];
  return [
    ...(predicate(node) ? [node] : []),
    ...React.Children.toArray(node.props?.children).flatMap((child) =>
      nodes(child, predicate, visible),
    ),
  ];
}
function shell(
  page,
  location = {
    pathname: "/research/MSFT",
    search: "?tab=financials&q=cloud",
    hash: "#income",
  },
) {
  const pushes = [];
  let signOutCalls = 0;
  const Shell = load("components/Shell.tsx", "Shell", {
    usePathname: () => location.pathname,
    linkedSymbol: (path) => /^\/(?:preview\/)?research\/([^/]+)\/?$/.exec(path)?.[1] ?? null,
    useSearchParams: () => new URLSearchParams(location.search),
    PanelLeftClose: empty,
    PanelLeftOpen: empty,
    useRouter: () => ({ push: (url) => pushes.push(url) }),
    useProduct: () => ({
      theme: "light",
      workspace: { email: "person@example.com", watchlist: [] },
    }),
    useState: (value) => [value, () => {}],
    signOutAndRedirect: async () => { signOutCalls++; },
    LogOut: () => null,
    useRef: (value) => ({ current: value }),
    useLayoutEffect: empty,
    useEffect: empty,
    NavigationMemory,
    ...navigation,
    primary: desktopNavigation.map(entry => ({ ...entry, icon: empty })),
    mobileNavigation, LinkProgress: empty,
    ChartSpline: empty, PanelsTopLeft: empty, CalendarDays: empty, Crown: empty,
    window: { location },
    Link: "Link",
    AccessNotice: empty,
    ProductFooter: empty,
    Settings: empty,
    Search: empty,
    SearchIcon: empty,
    Ellipsis: empty,
    Sun: empty,
    Moon: empty,
    X: empty,
    History: empty,
    LayoutGrid: empty,
    Compass: empty,
    FlaskConical: empty,
    Scale: empty,
    HelpCircle: empty,
    ArrowUpRight: empty,
    ChartColumn: empty, ChartNoAxesCombined: empty,
    SettingsSheet: "SettingsSheet",
  });
  return { tree: Shell({ page, children: "content" }), pushes, signOutCalls: () => signOutCalls };
}
test("each research tool has a direct sidebar link and a single active destination", () => {
  for (const view of ["charts", "heatmap", "earnings", "investors"]) {
    const { tree } = shell("research", {pathname:"/research", search:"?view="+view, hash:""});
    const rail = nodes(tree, n => n.type === "aside" && n.props["aria-label"] === "Workspace shortcuts")[0];
    assert.ok(rail);
    const links = nodes(rail, n => n.type === "Link");
    assert.deepEqual(links.filter(n => n.props["aria-current"] === "page").map(n => n.props.href), ["/research?view="+view]);
    for (const item of desktopNavigation)
      assert.equal(links.filter(n => n.props.href === "/"+item.path).length, 1);
    assert.equal(links.filter(n => n.props.href === "/compare").length, 1);
    assert.equal(nodes(rail, n => n.type === "button" && n.props["aria-label"] === "Collapse navigation").length, 1);
  }
});
test("account menu retains Settings return context", () => {
  const { tree, pushes } = shell("research");
  const avatar = nodes(tree, n => n.props?.["aria-label"] === "More tools and account")[0];
  assert.equal(avatar.type, "button");
  assert.equal(avatar.props["aria-haspopup"], "dialog");
  const settings = nodes(tree, n => n.type === "Link" && n.props.href === "/settings")[0];
  settings.props.onNavigate({preventDefault: empty});
  assert.deepEqual(pushes, ["/settings?from=%2Fresearch%2FMSFT%3Ftab%3Dfinancials%26q%3Dcloud%23income"]);
});
test("Explore has a distinct tools dialog and omits the destination already open", () => {
  for (const page of [
    "settings",
    "discover",
    "compare",
    "research-lab",
    "trading",
    "help",
  ]) {
    const { tree } = shell(page, {
      pathname: `/${page}`,
      search: "",
      hash: "",
    });
    const dialog = nodes(
      tree,
      (n) => n.type === "dialog" && n.props["aria-label"] === "Account & workspace",
    )[0];
    assert.ok(dialog, "Explore must clearly identify its tools surface");
    assert.equal(
      nodes(dialog, (n) => n.type === "Link" && n.props.href === `/${page}`)
        .length,
      0,
    );
    assert.ok(
      nodes(dialog, (n) => n.type === "Link" && n.props.href === "/compare")
        .length || page === "compare",
    );
  }
});
test("Settings menu omits the current destination without changing return context", () => {
 const {tree,pushes}=shell("settings",{pathname:"/settings",search:"?from=%2Fwatchlist%3Fq%3Dchip",hash:""});
 const dialog=nodes(tree,n=>n.type === "dialog" && n.props["aria-label"] === "Account & workspace")[0];
 assert.equal(nodes(dialog,n=>n.type === "Link" && n.props.href === "/settings").length,0);
 assert.deepEqual(pushes,[]);
});
function settings(demo, overrides = {}) {
  const effects = [];
  const state = [];
  const View = load("components/SupportingViews.tsx", "Settings", {
    useProduct: () => ({ workspace: { email: "person@example.com" }, demo }),
    useAccess: () => ({ access: { owner: false, plan: "free" } }),
    useState: (value) => [value, (next) => state.push(next)],
    useEffect: (fn) => effects.push(fn),
    Link: "Link",
    PageHeading: empty,
    Radio: empty, Palette: empty, BookOpen: empty, UserRound: empty,
    DisplayPreferences: empty,
    ResearchPreferenceControls: empty,
    SettingsExperience: empty,
    SettingsSignalPolicies: empty,
    ArrowUpRight: empty,
    ArrowLeft: empty,
    ChevronRight: empty,
    LogOut: empty,
    ShieldCheck: empty,
    Bell: empty,
    Layers3: empty,
    Scale: empty,
    ChartColumn: empty, ChartNoAxesCombined: empty,
    Notice: empty,
    ...navigation,
    ...overrides,
  });
  return { tree: View(), effects, state };
}
test("Sign out and Back are visible on first entering Settings without choosing Account", () => {
  const { tree } = settings({ routePrefix: "/preview" });
  const signout = nodes(
    tree,
    (n) =>
      n.type === "button" && n.props.className?.includes("settings-signout"),
    true,
  );
  assert.equal(
    signout.length,
    1,
    "Sign out must not live inside a hidden category",
  );
  assert.equal(
    signout[0].props.disabled,
    true,
    "Preview account writes stay disabled",
  );
  const back = nodes(
    tree,
    (n) =>
      n.type === "Link" && n.props["aria-label"] === "Back to previous screen",
    true,
  )[0];
  assert.ok(back, "A visible Back link is required");
  assert.equal(
    back.props.href,
    "/preview/overview",
    "Direct settings entry has an in-app fallback",
  );
});
test("settings return URL keeps ticker, query and hash but rejects external and nested settings targets", () => {
  assert.equal(typeof navigation.settingsReturnHref, "function");
  assert.equal(
    navigation.settingsReturnHref(
      "/research/MSFT?tab=financials&q=cloud#income",
      "",
    ),
    "/research/MSFT?tab=financials&q=cloud#income",
  );
  assert.equal(
    navigation.settingsReturnHref("/preview/watchlist?q=chip", "/preview"),
    "/preview/watchlist?q=chip",
  );
  for (const invalid of [
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/settings?from=/settings",
    "/login",
    "/api/account",
    "/preview/research/MSFT",
    null,
  ]) {
    assert.equal(
      navigation.settingsReturnHref(invalid, ""),
      "/overview",
      String(invalid),
    );
  }
});
test("the Settings Back link reads the preserved screen from the incoming URL", () => {
  const { effects, state } = settings(
    { routePrefix: "/preview" },
    {
      window: {
        location: {
          search:
            "?from=%2Fpreview%2Fresearch%2FMSFT%3Ftab%3Dfinancials%23income",
        },
      },
    },
  );
  effects[0]();
  assert.equal(state[0], "/preview/research/MSFT?tab=financials#income");
});
test("visible Sign out stays disabled in preview and reports real sign-out failures", async () => {
  let calls = 0;
  const signOutAndRedirect = async () => {
    calls++;
    throw new Error("Session could not be ended");
  };
  const preview = settings({ routePrefix: "/preview" }, { signOutAndRedirect });
  await nodes(
    preview.tree,
    (n) => n.type === "button" && n.props.className === "settings-signout",
  )[0].props.onClick();
  assert.equal(calls, 0);
  const live = settings(undefined, { signOutAndRedirect });
  await nodes(
    live.tree,
    (n) => n.type === "button" && n.props.className === "settings-signout",
  )[0].props.onClick();
  assert.equal(calls, 1);
  assert.deepEqual(live.state, [true, "", "Session could not be ended", false]);
});
test("Reduce motion exposes switch state with a single thumb", () => {
  let changed;
  const Display = load(
    "components/DisplayPreferences.tsx",
    "DisplayPreferences",
    {
      useProduct: () => ({
        themePreference: "light",
        textSize: "standard",
        reduceMotion: false,
        setReduceMotion: (value) => {
          changed = value;
        },
      }),
      AppearanceControls: empty,
      ResearchModeSwitch: empty,
    },
  );
  const button = nodes(
    Display(),
    (n) => n.props?.["aria-label"] === "Reduce motion",
  )[0];
  assert.equal(button.props.role, "switch");
  assert.equal(button.props["aria-checked"], false);
  assert.equal(
    nodes(button, (n) => n.type === "i").length,
    0,
    "The inherited i thumb must not combine with the approved pseudo thumb",
  );
  assert.equal(button.props.className, "motion-switch");
  button.props.onClick();
  assert.equal(changed, true);
});

test("company essentials links Pro discovery directly to Plans", () => {
  const View = load("components/FreeSnapshot.tsx", "FreeSnapshot", {
    Link: "Link",
    amount: () => "—",
    dateLabel: () => "—",
  });
  const tree = View({
    research: {
      facts: [],
      company: { name: "Example" },
      quote: {},
      issues: [],
    },
  });
  const link = nodes(tree, (n) => n.type === "Link")[0];
  assert.equal(link.props.href, "/plans");
});

test("Settings presents compact groups on one page without duplicate account summaries", () => {
  const { tree } = settings({ routePrefix: "/preview" });
  const textNodes = (node) =>
    typeof node === "string"
      ? [node]
      : node && typeof node === "object"
        ? React.Children.toArray(node.props?.children).flatMap(textNodes)
        : [];
  assert.equal(
    textNodes(tree).filter((text) => text === "person@example.com").length,
    1,
  );
  assert.equal(nodes(tree, (n) => n.props?.hidden === true).length, 0);
  const disclosures = nodes(tree, (n) => n.type === "details");
  assert.equal(disclosures.length, 1, "Only the infrequent password action is collapsed");
  assert.equal(disclosures[0].props.className, "settings-password-change");
  assert.equal(nodes(disclosures[0], (n) => n.type === "form").length, 1);
  assert.equal(nodes(disclosures[0], (n) => n.type === "summary")[0].props.children, "Change password");
  assert.equal(nodes(tree, (n) => n.type === "header").length, 3);
  assert.equal(
    nodes(tree, (n) => n.type === "input" && n.props.type === "password")
      .length,
    1,
    "Password controls remain available in the security disclosure",
  );
  assert.equal(
    nodes(tree, (n) => n.type === "Link" && n.props.href === "/preview/plans")
      .length,
    1,
  );
  assert.equal(
    nodes(
      tree,
      (n) =>
        n.type === "nav" && n.props["aria-label"] === "Legal and methodology",
    ).length,
    0,
    "The shared footer already supplies legal links",
  );
  assert.doesNotMatch(textNodes(tree).join(" "), /AURYN decision system/i);
  assert.doesNotMatch(textNodes(tree).join(" "), /Business.*Value.*Risk.*Pace/);
});
test("Analytics preferences stays inside the Settings shortcut grid", () => {
  const { tree } = settings(
    { routePrefix: "/preview" },
    {
      PrivacyChoices: () =>
        React.createElement(
          "button",
          { className: "text-link settings-analytics-button" },
          "Analytics preferences",
        ),
    },
  );
  const slot = nodes(
    tree,
    (n) => n.props?.className === "settings-analytics-shortcut",
  )[0];
  assert.ok(slot, "Analytics must render as a shortcut card, not a loose link");
  assert.match(
    fs.readFileSync("components/SupportingViews.tsx", "utf8"),
    /settings-analytics-shortcut/,
  );
});


test("account menu signs out directly without navigating to Settings", async () => {
  const result = shell("research");
  const footer = nodes(result.tree, n => n.props?.className === "account-menu-footer")[0];
  const button = nodes(footer, n => n.type === "button")[0];
  assert.equal(button.props.disabled, false);
  await button.props.onClick();
  assert.equal(result.signOutCalls(), 1);
  assert.deepEqual(result.pushes, []);
});

 test("Figma research experience cards persist actual research preferences", () => {
 const saved=[]; const View=load("components/SettingsExperience.tsx","SettingsExperience",{useResearchPreferences:()=>({preferences:{detail:"essential",horizon:"long"},setPreferences:p=>saved.push(p),disabled:false,error:null})});
 const buttons=nodes(View(),n=>n.type==="button");
 assert.equal(buttons.length,3); assert.equal(buttons[0].props["aria-pressed"],true);
 buttons[1].props.onClick(); buttons[2].props.onClick();
 assert.deepEqual(saved,[{detail:"advanced",horizon:"long"},{detail:"essential",horizon:"swing"}]);
 });

test("Signal visibility saves account preferences but unavailable delivery stays disabled",()=>{
 const saved=[];const View=load("components/SettingsExperience.tsx","SettingsSignalPolicies",{useWorkspacePreferences:()=>({preferences:{hiddenSignals:[]},save:p=>saved.push(p),saving:false,ready:true,localOnly:false,error:null})});const tree=View();
 const controls=nodes(tree,n=>n.type==="input");assert.equal(controls.length,5);assert.ok(controls.every(n=>!n.props.disabled&&n.props.checked));controls[0].props.onChange({target:{checked:false}});assert.deepEqual(saved,[{hiddenSignals:["congressional"]}]);
 assert.ok(nodes(tree,n=>n.type==="button").every(n=>n.props.disabled));
});
test("Preview cannot claim saved signal visibility",()=>{const View=load("components/SettingsExperience.tsx","SettingsSignalPolicies",{useWorkspacePreferences:()=>({preferences:{hiddenSignals:[]},save:()=>assert.fail(),saving:false,ready:true,localOnly:true,error:null})});assert.ok(nodes(View(),n=>n.type==="input").every(n=>n.props.disabled));});
test("guardrail selections persist actual account percentages and support off",()=>{
 const saved=[];const View=load("components/SettingsExperience.tsx","SettingsSignalPolicies",{useWorkspacePreferences:()=>({preferences:{hiddenSignals:[],maxLossPercent:null,cashReservePercent:10},save:p=>saved.push(p),saving:false,ready:true,localOnly:false,error:null})});const selects=nodes(View(),n=>n.type==="select");assert.equal(selects.length,3);selects[1].props.onChange({target:{value:"1"}});selects[2].props.onChange({target:{value:""}});assert.deepEqual(saved,[{maxLossPercent:1},{cashReservePercent:null}]);
});

test("unavailable notification delivery is one clear notice, not five dead controls", () => {
 const View=load("components/SettingsExperience.tsx","SettingsSignalPolicies",{useWorkspacePreferences:()=>({preferences:{hiddenSignals:[]},save:()=>{},saving:false,ready:true,localOnly:false,error:null})});
 const tree=View();
 assert.equal(nodes(tree,n=>n.type==="button" && n.props.disabled).length,0);
});


test("Settings avoids duplicated preset controls and links directly to important groups", () => {
 const {tree}=settings({routePrefix:"/preview"});
 const source=fs.readFileSync("components/SupportingViews.tsx","utf8").split("export function Compare")[0];
 assert.doesNotMatch(source, /<SettingsExperience/);
 assert.match(source, /showConcentration=\{false\}/);
 assert.equal((source.match(/section="policy"/g)||[]).length,1);
 assert.ok(nodes(tree,n=>n.type==="a" && n.props.href==="#settings-signals").length);
 assert.ok(nodes(tree,n=>n.type==="a" && n.props.href==="#settings-policy").length);
});
test("Settings concentration control persists in the single guardrail section",()=>{
 const saved=[];const View=load("components/SettingsExperience.tsx","SettingsSignalPolicies",{useWorkspacePreferences:()=>({preferences:{hiddenSignals:[],concentrationLimit:20},save:p=>saved.push(p),saving:false,ready:true,localOnly:false,error:null})});
 const tree=View({section:"policy"});
 assert.equal(nodes(tree,n=>n.type==="input").length,0);
 nodes(tree,n=>n.type==="select" && n.props["aria-label"]==="Single-position attention threshold")[0].props.onChange({target:{value:"25"}});
 assert.deepEqual(saved,[{concentrationLimit:25}]);
});

test("Settings offers only supported in-app alert setup without subscribing", () => {
 const writes=[];
 const View=load("components/SettingsExperience.tsx","SettingsSignalPolicies",{useWorkspacePreferences:()=>({preferences:{hiddenSignals:[]},save:p=>writes.push(p),saving:false,ready:true,localOnly:false,error:null})});
 const tree=View({section:"notifications"});
 const links=nodes(tree,n=>n.type==="a");
 assert.deepEqual(links.map(n=>n.props.href),['alerts?type=monthly-zone','alerts?type=earnings-soon','alerts?type=new-filing']);
 for (const base of ['https://example.test/settings','https://example.test/preview/settings']) {
   for (const link of links) assert.equal(new URL(link.props.href,base).pathname,base.includes('/preview/')?'/preview/alerts':'/alerts');
 }
 assert.equal(nodes(tree,n=>n.type==="select" || n.type==="input").length,0);
 assert.deepEqual(writes,[]);
});
