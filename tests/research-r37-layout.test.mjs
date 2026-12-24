import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (file) =>
  fs.readFileSync(new URL("../components/" + file, import.meta.url), "utf8");
test("stock header occupies its own surface while the existing Research tab bar stays open", () => {
  const css = read("ReferenceCockpit.module.css");
  const header =
    css.match(/\.root\[data-active-lens\] > header\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(header, /background: var\(--plaid-ice, var\(--surface-2\)\);/);
  assert.match(header, /margin-block: 8px 14px;/);
  assert.match(
    header,
    /padding-inline: calc\(var\(--research-gutter\) - var\(--research-stock-inset\)\);/,
  );
  assert.match(header, /width: auto;/);
  assert.match(header, /border: 0;/);
  assert.doesNotMatch(header, /overflow: hidden|z-index|position:/);
  assert.match(
    css,
    /\.root\[data-active-lens\] > \.lenses\s*\{[^}]*flex-wrap:\s*wrap/,
  );
  assert.match(
    css,
    /\.root\[data-active-lens\] > \.lenses button\[aria-current="page"\]::after\s*\{\s*content:\s*none/,
  );
});
test("event panels align on one grid and indicator risk is allocated a full rail", () => {
  const page = read("DirectResearchLenses.tsx");
  assert.match(page, /className=\{s\.eventsSupporting\}/);
  assert.match(page, /className=\{s\.indicatorSupporting\}/);
  const css = read("DirectResearchLenses.module.css");
  assert.match(
    css,
    /\.eventsSupporting > :global\(\.earnings-workspace\)\s*\{[^}]*margin:\s*0/,
  );
  assert.match(
    css,
    /\.indicatorSupporting\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/,
  );
  assert.match(
    css,
    /\.indicatorSupporting[^{}]*professional-tabs[^{}]*\{[^}]*flex-wrap:\s*wrap/,
  );
});
test("source metadata has semantically distinct date and count fields", () => {
  const panel = read("SentiSensePanels.tsx");
  assert.match(panel, /<dl className=\{s.provenanceFields\}>/);
  for (const label of ["Source", "Retrieved", "Coverage"])
    assert.ok(panel.includes("<dt>" + label + "</dt>"), label);
  assert.ok(
    panel.includes(
      '<dt>{reportedPeriod ? "Report date" : "Evidence date"}</dt>',
    ),
  );
  assert.match(panel, /reportedPeriod \?\? result\?\.asOf/);
  assert.match(panel, /<time dateTime=/);
  assert.match(
    read("SentiSensePanels.module.css"),
    /\.provenanceFields\s*\{[^}]*display:\s*grid/,
  );
});
