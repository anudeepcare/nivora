import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import postcss from "postcss";
const parse = (name) => postcss.parse(fs.readFileSync(name, "utf8"));
function media(rule) {
  const queries = [];
  for (let el = rule.parent; el; el = el.parent)
    if (el.name === "media") queries.push(el.params);
  return queries.join(" ");
}
test("Pointer highlights preserve control dimensions and text metrics", () => {
  let count = 0;
  parse("app/core/interaction.css").walkRules(/:hover/, (rule) => {
    if (!media(rule).includes("hover: hover")) return;
    count++;
    assert.match(media(rule), /pointer: fine/);
    rule.walkDecls((d) =>
      assert.doesNotMatch(
        d.prop,
        /^(font|transform|translate|scale|padding|width|height|gap|margin|border-width|letter-spacing)/,
        rule.selector,
      ),
    );
  });
  assert.ok(count > 0);
});
test("Chart, table, and preset hover styles require a fine pointer", () => {
  for (const file of [
    "app/core/table-interaction.css",
    "components/StockScreener.module.css",
    "components/PricePace.module.css",
    "app/core/comparisons.css",
  ]) {
    const styles = parse(file);
    let pointer = false,
      keyboardOrSelected = false;
    styles.walkRules((rule) => {
      if (rule.selector.includes(":hover")) {
        assert.match(
          media(rule),
          /\(hover: hover\) and \(pointer: fine\)/,
          file,
        );
        pointer = true;
      }
      if (
        /:focus|aria-pressed|aria-selected/.test(rule.selector) &&
        !media(rule).includes("hover: hover")
      )
        keyboardOrSelected = true;
    });
    assert.ok(pointer && keyboardOrSelected, file);
  }
});
test("Alert and strategy forms keep their own phone spacing outside the generic panel reset", () => {
  for (const view of ["AlertCenter", "ResearchLab"]) {
    const source = fs.readFileSync("components/" + view + ".tsx", "utf8");
    assert.match(source, /<form\s+[^>]*className="alert-builder"/);
  }
  const sheet = parse("app/core/interaction.css");
  let inset;
  sheet.walkRules(/form\.alert-builder$/, (r) =>
    r.each((d) => {
      if (d.prop === "padding") inset = d.value;
    }),
  );
  assert.match(inset, /^clamp\(14px,/);
});
