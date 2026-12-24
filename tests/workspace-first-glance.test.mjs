import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import postcss from "postcss";
const read = (f) => fs.readFileSync(f, "utf8");
const props = (file, selector) => {
  const p = {};
  postcss.parse(read(file)).walkRules((r) => {
    if (r.selector === selector) r.walkDecls((d) => (p[d.prop] = d.value));
  });
  return p;
};
test("Today priorities share a single desktop row and retain natural height and mobile stacking", () => {
  const css = read("components/TodaySequence.module.css");
  assert.match(css, /grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 240px\), 1fr\)\)/);
  assert.doesNotMatch(css, /grid-row: 1\/3/);
  assert.match(css, /flex-direction: column/);
  assert.equal(
    props("components/TodaySequence.module.css", ".sequence a")["min-height"],
    "44px",
  );
  assert.doesNotMatch(css, /line-clamp|max-height:/);
});
test("Discover secondary filters use a reversible disclosure before results, without hiding the scan action", () => {
  const s = read("components/Discover.tsx");
  assert.match(s, /<details className=\{discoverStyles.filterPanel\}>/);
  assert.match(s, /<summary>Filters &amp; saved screen<\/summary>/);
  assert.ok(
    s.indexOf("onSubmit={scan}") < s.indexOf("discoverStyles.filterPanel"),
  );
  assert.ok(
    s.indexOf("discoverStyles.filterPanel") < s.indexOf("<DiscoveryPlot"),
  );
  assert.match(s, /Reset filters/);
  assert.match(s, /Save screen/);
});

test("Compare keeps the ticker form visible and secondary company lookup collapsible", () => {
  const s = read("components/SupportingViews.tsx");
  assert.match(s, /<details className=\{decisionStyles.lookup\}>/);
  assert.match(s, /<summary>Find companies by name<\/summary>/);
  assert.match(s, /aria-label="Companies to compare"/);
});
test("Portfolio starts with compact metrics and keeps coverage warnings visible", () => {
  const s = read("components/PortfolioPage.tsx");
  assert.match(s, /<Coverage state=\{state\} \/>/);
  assert.match(s, /aria-label="Actual account history"/);
  assert.doesNotMatch(
    s,
    /reference.summaryDetails|Your portfolio in 30 seconds/,
  );
  assert.match(
    read("components/PortfolioReference.module.css"),
    /clamp\(30px, 3vw, 42px\)/,
  );
});

test('Today removes nav duplication and generic decision promotion while preserving dated company trends',()=>{
 const home=read('components/HomeWorkspace.tsx');
 assert.doesNotMatch(home,/className=\{homeStyles.quickLinks\}/);
 assert.equal((home.match(/<HomeMarketCards\b/g)||[]).length,1);
 assert.doesNotMatch(home,/<summary>Followed company prices<\/summary>/);
 const cards=read('components/HomeMarketCards.tsx');
 assert.match(cards,/Followed company trends/);assert.doesNotMatch(cards,/"Market pulse"|"THE BIG PICTURE"/);
 assert.match(cards,/daily change/);assert.match(cards,/Daily closes/);
 const sequence=read('components/TodaySequence.tsx');assert.doesNotMatch(sequence,/Begin with the evidence|Find a company/);assert.match(sequence,/\{decision &&/);
});
