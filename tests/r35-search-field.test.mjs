import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import postcss from "postcss";

const css = readFileSync("components/Search.module.css", "utf8");
const rules = postcss.parse(css);
function styles(selector, media = "") {
  const result = {};
  rules.walkRules((rule) => {
    if (!selector.test(rule.selector) || (rule.parent.params ?? "") !== media)
      return;
    rule.walkDecls(({ prop, value }) => {
      result[prop] = value;
    });
  });
  assert.ok(
    Object.keys(result).length,
    "Missing control styles for " + selector,
  );
  return result;
}

test("search focus fills one reserved border without clipping under the dialog header", () => {
  const frame = styles(/form\.search-box\)$/);
  assert.match(frame.border, /^2px solid /);
  assert.equal(frame.outline, "none");
  assert.equal(frame["box-shadow"], "none");
  const focused = styles(/form\.search-box\):focus-within$/);
  assert.equal(focused["border-color"], "transparent");
  assert.match(
    focused.background,
    /padding-box,\s*linear-gradient\([\s\S]+border-box$/,
  );
  assert.equal(focused.outline, undefined);
  assert.equal(focused["box-shadow"], undefined);
  assert.equal(focused.border, undefined);
  const input = styles(/input:is\(:focus, :focus-visible\)$/);
  assert.equal(input.appearance, "none");
  assert.equal(input.border, "0");
  assert.equal(input.outline, "none");
  assert.equal(input["box-shadow"], "none");
  const contrast = styles(
    /form\.search-box\):focus-within$/,
    "(forced-colors: active)",
  );
  assert.equal(contrast["border-color"], "Highlight");
});

test("clear receives keyboard focus in place of the field highlight", () => {
  const clear = styles(/:has\(> button:focus-visible\)$/);
  assert.equal(clear["border-color"], "var(--line)");
  assert.equal(clear.background, "var(--card)");
  assert.match(
    styles(/form\.search-box\) > button:focus-visible$/).outline,
    /^2px solid /,
  );
});

test("clear action and shortcut share a stable trailing slot", () => {
  assert.match(css, /grid-template-columns: 19px minmax\(0, 1fr\) 44px/);
  assert.match(css, /form.search-box\) > kbd\s*\{[^}]+justify-self: center/s);
});
