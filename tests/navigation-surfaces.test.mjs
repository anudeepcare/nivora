import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import postcss from "postcss";
const style = (p) => postcss.parse(readFileSync(p, "utf8"));
test("Today and Saved companies cannot reveal a bottom stroke on hover", () => {
  const found = new Set();
  for (const source of ["journal", "studio-v2", "signature", "interaction"]) {
    style("app/core/" + source + ".css").walkRules((r) => {
      for (const selector of [".brief-switch", ".studio-tabs"]) {
        if (!r.selector.includes(selector)) continue;
        found.add(selector);
        r.walkDecls((d) => {
          if (
            [
              "border",
              "border-bottom",
              "border-width",
              "border-bottom-width",
            ].includes(d.prop)
          )
            assert.match(d.value, /^(0|none)$/);
          if (d.prop === "box-shadow")
            assert.doesNotMatch(d.value, /inset 0 -/);
        });
      }
    });
  }
  assert.equal(found.size, 2);
});
test("A route opening status stays accessible and has a small delayed indicator", () => {
  const component = readFileSync("components/Shell.tsx", "utf8");
  assert.match(component, /useLinkStatus\(\)/);
  assert.match(component, /role="status"\s+aria-label="Opening page"/);
  const css = style("components/WorkspaceShell.module.css");
  const indicator = css.nodes.find((r) => r.selector === ".routePending");
  const values = Object.fromEntries(
    indicator.nodes.map((n) => [n.prop, n.value]),
  );
  assert.equal(values.position, "absolute");
  assert.equal(values.width, values.height);
  assert.ok(Number.parseInt(values.width) <= 8);
  assert.equal(values.opacity, "0");
  assert.match(values.animation, /\d+ms \d+ms/);
  assert.match(
    css.toString(),
    /prefers-reduced-motion:\s*reduce[^}]*\.routePending\s*\{[^}]*animation:\s*none/s,
  );
});
test("The public menu and signed-in navigation leave focus visible", () => {
  const publicCss = style("components/PublicPlaidOpening.module.css");
  publicCss.walkRules(/\.nav\b|\.direct\b|\.navActions\b/, (r) => {
    r.walkDecls("text-decoration", (d) =>
      assert.notEqual(d.value, "underline"),
    );
  });
  assert.match(
    publicCss.toString(),
    /\.nav :is\(a, button\):focus-visible\s*\{[^}]+outline: 2px/,
  );
  const shared = style("app/core/signature.css").toString();
  for (const selector of [
    "Workspace shortcuts",
    "Mobile navigation",
    "Main navigation",
    "Filing type",
    "data-research-nav",
    ".brief-switch",
    ".studio-tabs",
    ".portfolio-view-tabs",
    ".auryn-view-tabs",
  ])
    assert.ok(shared.includes(selector));
  assert.match(shared, /&:focus-visible\s*\{[^}]+outline:\s*2px/);
  assert.match(shared, /forced-colors: active/);
});
