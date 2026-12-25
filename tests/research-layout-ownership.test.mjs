import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const source = fs.readFileSync("components/Research.tsx", "utf8");
const css = fs.readFileSync("components/ResearchDeskLayout.module.css", "utf8");
test("research disclosures retain facts without a repeated top-level metric strip", () => {
  const disclosure = source.match(
    /<Help label="Company facts and source dates">([\s\S]*?)<\/Help>/,
  );
  assert.ok(disclosure);
  assert.match(
    disclosure[1],
    /<StockFacts research=\{r\} completed=\{mastBars\} \/>/,
  );
  assert.equal((source.match(/<StockFacts/g) || []).length, 1);
});
test("Events uses the same direct child grid owner as its source and earnings layout", () => {
  const news = source.slice(
    source.indexOf('{tab === "News"'),
    source.indexOf(
      '{tab === "Advanced" && (',
      source.indexOf('{tab === "News" && ('),
    ),
  );
  assert.match(news, /<EventsLens/);
  const direct = fs.readFileSync("components/DirectResearchLenses.tsx", "utf8");
  assert.match(direct, /<CompanyUpdates/);
  assert.match(direct, /<CompanyEventCalendar/);
  assert.doesNotMatch(news, /cockpit.eventsGrid/);
  assert.match(css, /\[data-desk="News"\] > :global\(\.depth-news\)/);
});
test("ownership evidence cannot be pinned over earlier content in row one", () => {
  assert.doesNotMatch(css, /grid-row:\s*[12];/);
});
test("Pace has one reading owner, not a duplicated leading reading", () => {
  const pace = source.slice(
    source.indexOf('{tab === "Pace"'),
    source.indexOf('{tab === "Thesis"'),
  );
  assert.match(pace, /<DcaResearch/);
  assert.doesNotMatch(pace, /<PaceReadings|<header/);
});
test("Atlas keeps its observed price chart outside collapsed secondary evidence", () => {
  const atlas = source.slice(
    source.indexOf('<div id="research-overview"'),
    source.indexOf("className={`signal-research-panel"),
  );
  assert.match(atlas, /<CleanResearchOverview[\s\S]*?chart=\{chart\}/);
  const detail = atlas.slice(atlas.indexOf("<details"));
  assert.doesNotMatch(detail, /chart=\{chart\}/);
});
test("Technicals leads with price studies rather than repeating the Pace desk", () => {
  const technical = source.slice(
    source.indexOf('data-retained-panel="Technicals"'),
    source.indexOf('{tab === "Pace"'),
  );
  assert.match(technical, /<TechnicalPicture/);
  assert.doesNotMatch(technical, /<PaceReadings|<DcaResearch/);
});
test("active Technicals does not depend on retained mount state", () => {
  assert.match(
    source,
    /\(tab === "Technicals" \|\|\s*retainedCharts\.includes\("Technicals"\)\)/,
  );
  assert.match(source, /Show technical indicators/);
  assert.match(source, /signal !== "technicals"/);
  assert.match(source, /workspacePreferences.error &&/);
});
test("Technical chart precedes interpretation and supplementary facts", () => {
  const dashboard = fs.readFileSync(
    "components/TechnicalDashboard.tsx",
    "utf8",
  );
  assert.ok(
    dashboard.indexOf("{chart &&") <
      dashboard.indexOf('<header className="technical-desk-heading">'),
  );
  const technical = source.slice(
    source.indexOf('data-retained-panel="Technicals"'),
    source.indexOf('{tab === "Pace"'),
  );
  assert.doesNotMatch(technical, /<h2>Technicals<\/h2>|Chart interval/);
  assert.equal((source.match(/data-research-nav="primary"/g) || []).length, 1);
  assert.doesNotMatch(source, /<details className=\{cockpit.facts\}>/);
  const navigation = source.slice(
    source.indexOf('data-research-nav="primary"'),
    source.indexOf("</nav>", source.indexOf('data-research-nav="primary"')),
  );
  // R87.1 retains direct desktop buttons and exposes the same catalog in a
  // single labeled mobile picker rather than a clipped or duplicated rail.
  assert.doesNotMatch(navigation, /Research tools/);
  assert.match(navigation, /destinations\.map\(\(\[section, label\]\)/);
  assert.match(navigation, /aria-label="All research sections"/);
  assert.match(navigation, /destinations\.map\(\(\[value, label\]\)/);
  const catalog = source.slice(
    source.indexOf("const destinations ="),
    source.indexOf(
      "const activeSection =",
      source.indexOf("const destinations ="),
    ),
  );
  const responsive = fs.readFileSync("app/core/signature.css", "utf8");
  assert.match(
    responsive,
    /& > \[data-research-picker\] \{\s*display: none !important/,
  );
  assert.match(
    responsive,
    /@media \(max-width: 570px\)[\s\S]*?nth-child\(n \+ 4\)[\s\S]*?display: none !important/,
  );
  for (const section of [
    "Snapshot",
    "Analysts",
    "Financials",
    "Valuation",
    "Pace",
    "Thesis",
    "News",
    "Technicals",
    "Options",
  ]) {
    assert.ok(catalog.includes('["' + section + '",'), section);
  }
  // The explicit indicator view still has its original destination, but it
  // now shares the Charts & indicators primary item instead of taking a tab.
  assert.ok(catalog.includes('["Technicals", "Charts"]'));
  assert.doesNotMatch(catalog, /\["Advanced",/);
  assert.match(source, /aria-label="Chart and indicator views"/);
  assert.match(source, /onClick=\{\(\) => switchTab\("Advanced"\)\}/);
  assert.match(source, /<IndicatorsLens/);
});
