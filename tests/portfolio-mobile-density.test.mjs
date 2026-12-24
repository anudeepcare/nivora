import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import postcss from "postcss";
const css = postcss.parse(
  fs.readFileSync("components/PortfolioComposition.module.css", "utf8"),
);
const get = (tail, prop) => {
  let v;
  css.walkRules((r) => {
    if (
      r.parent.type === "atrule" &&
      r.parent.params === "(max-width: 860px)" &&
      r.selector.endsWith(tail)
    )
      r.walkDecls(prop, (d) => (v = d.value));
  });
  return v;
};
test("phone holdings replace the wide table with readable rows, direct facts and touch targets", () => {
  assert.equal(get(".desktopHoldings", "display"), "none");
  assert.equal(get(".phoneHoldings", "display"), "grid");
  assert.equal(get(".phoneLead", "flex-wrap"), "wrap");
  assert.equal(get("[data-position-detail]", "display"), "grid");
  assert.equal(
    get("[data-position-detail]", "grid-template-columns"),
    "minmax(0, 1fr)",
  );
  assert.equal(
    get(".phoneFacts", "grid-template-columns").match(/minmax/g)?.length,
    3,
  );
  assert.equal(
    get('.phoneFacts[data-long="true"]', "grid-template-columns"),
    "minmax(0, 1fr)",
  );
  assert.equal(
    get(".phoneEvidence", "grid-template-columns").match(/minmax/g)?.length,
    2,
  );
  assert.equal(get(".phoneEvidence b", "white-space"), "nowrap");
  assert.equal(get(".phoneActions", "grid-row"), "3");
  assert.match(
    get(".phoneActions", "grid-template-columns"),
    /auto-fit.*8.75rem/,
  );
  assert.equal(get(".phoneActions button", "min-height"), "44px");
  assert.equal(
    get(".phoneHoldings :focus-visible", "outline"),
    "2px solid var(--plaid-focus, var(--blue))",
  );
});
