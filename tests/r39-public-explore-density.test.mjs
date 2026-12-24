import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import postcss from "postcss";

const source = fs.readFileSync(
  "components/PublicPlaidOpening.module.css",
  "utf8",
);
const css = postcss.parse(source);
function props(selector, media) {
  const result = {};
  css.walkRules(selector, (r) => {
    if (
      r.selector === selector &&
      (media ? r.parent.params === media : r.parent.type === "root")
    )
      r.walkDecls((d) => (result[d.prop] = d.value));
  });
  return result;
}
test("Explore destinations keep intrinsic row height independently of the side preview", () => {
  assert.equal(props(".links")["align-content"], "start");
  assert.equal(props(".links")["grid-auto-rows"], "max-content");
  assert.equal(props(".links a")["min-height"], "56px");
  assert.equal(props(".featured")["padding"], "9px");
  assert.equal(props(".featured small")["padding"], "6px 10px");
  // The supplementary guide is now a set of direct links, without another preview.
  const menu = fs.readFileSync("components/PublicPlaidOpening.tsx", "utf8");
  const sidebar = menu.match(/className=\{s.featured\}>([\s\S]*?)<\/div>/);
  assert.ok(sidebar);
  assert.equal((sidebar[1].match(/<Link /g) || []).length, 4);
  assert.doesNotMatch(sidebar[1], /ResearchSnapshot|PaceMethodDial/);
});
test("phone menu remains scrollable with touch-sized links", () => {
  const media = "(max-width: 767px)";
  assert.equal(props(".mega", media)["overflow-y"], "auto");
  assert.equal(props(".categories button", media)["min-height"], "44px");
  assert.ok(parseInt(props(".links a", media)["min-height"], 10) >= 44);
});
