import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import postcss from "postcss";

const read = (file) =>
  readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const root = postcss.parse(read("components/ReferenceCockpit.module.css"));
const shared = postcss.parse(read("app/core/reference-tabs.css"));

function rules(sheet, predicate) {
  const matches = [];
  sheet.walkRules((rule) => {
    if (predicate(rule)) matches.push(rule);
  });
  return matches;
}

function props(rule) {
  assert.ok(rule, "the visible navigation tier has dedicated styles");
  return Object.fromEntries(
    rule.nodes
      .filter(({ type }) => type === "decl")
      .map(({ prop, value }) => [prop, value]),
  );
}

test("Research separates major destinations from evidence rails without changing names or entry points", () => {
  const page = read("components/Research.tsx");
  assert.match(
    page,
    /className=\{clean\.nav\}[\s\S]{0,180}data-research-nav="primary"/,
  );
  assert.match(
    page,
    /clean\.sectionSwitch[^\n]+\n\s*data-research-nav="secondary"/,
  );
  assert.match(page, /aria-label="Research sections"/);
  assert.match(page, /aria-label="Chart and indicator views"/);
  assert.match(
    page,
    /import\s*\{[^}]*\bobserveResearchRail\b[^}]*\}\s*from "@\/lib\/selection-navigation"/,
  );
  assert.match(
    page,
    /data-research-nav="secondary"\s*ref=\{observeResearchRail\}/,
  );
  assert.match(page, /onClick=\{\(\) => switchTab\("Advanced"\)\}/);
  const primary = props(
    rules(
      root,
      (r) =>
        r.parent.type === "root" &&
        r.selector === ".root[data-active-lens] > .lenses",
    )[0],
  );
  const secondary = props(
    rules(
      shared,
      (r) =>
        r.selector.includes('[data-research-nav="secondary"]') &&
        !r.selector.includes("button"),
    )[0],
  );
  assert.equal(primary.border, "0");
  assert.ok(Number.parseInt(primary["padding-block"].split(" ").at(-1)) >= 8);
  assert.ok(Number.parseInt(secondary["margin-block"].split(" ")[0]) >= 12);
  assert.equal(secondary.background, "transparent");
  assert.equal(secondary.border, "0");
});

test("company sections wrap on desktop and provide a one-row mobile picker with keyboard access", () => {
  const signature = postcss.parse(read("app/core/signature.css"));
  const chooser = rules(
    signature,
    (rule) =>
      rule.selector.includes(
        'nav[data-research-nav="primary"][data-selection-navigation]',
      ) && rule.nodes.some((n) => n.prop === "flex-wrap"),
  ).at(-1);
  const layout = props(chooser);
  assert.equal(layout["flex-wrap"], "wrap");
  assert.equal(layout.overflow, "visible");
  const button = props(
    rules(chooser, (r) => r.selector === "& > button[data-section]")[0],
  );
  assert.equal(button["min-height"], "44px");
  assert.equal(button["white-space"], "normal");
  assert.ok(
    rules(chooser, (r) => r.selector.includes(":focus-visible")).length,
  );
  const narrow = chooser.nodes.find(
    (n) => n.type === "atrule" && n.params.includes("570px"),
  );
  assert.equal(props(narrow).display, "flex");
  assert.equal(props(narrow)["flex-wrap"], "nowrap");
  assert.equal(
    props(rules(narrow, (r) => r.selector.includes("nth-child(n + 4)"))[0])
      .display,
    "none",
  );
  const picker = rules(
    narrow,
    (r) => r.selector === "& > [data-research-picker]",
  )[0];
  assert.equal(props(picker).display, "inline-flex");
  assert.equal(props(picker)["min-height"], "44px");
  assert.ok(rules(picker, (r) => r.selector.includes(":focus-within")).length);
  assert.equal(
    props(
      chooser.nodes.find((r) => r.selector === "& > [data-research-picker]"),
    ).display,
    "none",
  );
  const page = read("components/Research.tsx");
  assert.match(
    page,
    /ref=\{primaryRail\}[\s\S]{0,180}navigateSelection\(event\)/,
  );
  assert.doesNotMatch(
    page,
    /data-rail-edge|railStep|Show later research sections/,
  );
});

test("company Ask uses the header without adding a sixth mobile destination", () => {
  const shell = read("components/Shell.tsx");
  const insight = read("components/LocalInsight.tsx");
  assert.match(shell, /id="auryn-ask-header-slot"/);
  assert.match(insight, /getElementById\("auryn-ask-header-slot"\)/);
  assert.doesNotMatch(shell + insight, /auryn-ask-mobile-slot/);
  const dock = shell
    .slice(shell.indexOf('aria-label="Mobile navigation"'))
    .split("</nav>")[0];
  assert.match(dock, /mobileNavigation/);
  assert.doesNotMatch(dock, /<button|[aA]sk/);
});

test("nested Research selectors stay labelled and visually quieter than the parent rail", () => {
  const page = read("components/ResearchWorkspace.tsx");
  assert.match(page, /data-research-nav="detail"/);
  assert.match(page, /aria-label=\{`\$\{label\} views`\}/);
  const primary = props(
    rules(
      root,
      (r) =>
        r.parent.type === "root" &&
        r.selector === ".root[data-active-lens] > .lenses button",
    ).at(-1),
  );
  const lower = props(
    rules(
      shared,
      (r) =>
        r.parent.type === "root" &&
        r.selector.includes('[data-research-nav="detail"]') &&
        r.selector.includes("> button"),
    )[0],
  );
  assert.ok(
    Number.parseFloat(primary["font-size"]) >
      Number.parseFloat(lower["font-size"]),
  );
  const state = props(
    rules(
      shared,
      (r) =>
        r.parent.type === "root" &&
        r.selector.includes('[data-research-nav="detail"]') &&
        r.selector.includes('[aria-pressed="true"]'),
    )[0],
  );
  assert.equal(state["box-shadow"], "none");
  assert.match(state.background, /--plaid-card-purple/);
});
