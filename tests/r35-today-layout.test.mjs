import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = (name) => readFileSync(`components/${name}`, "utf8");

test("single reported quarter uses the available column and retains both sources", () => {
  assert.match(
    source("HomeQuarterHighlights.module.css"),
    /\.grid > article:only-child \{\s*grid-column: 1 \/ -1/,
  );
  assert.match(
    source("HomeQuarterHighlights.module.css"),
    /\.grid:has\(> article:only-child\) \{\s*grid-template-columns: minmax\(0, 1fr\)/,
  );
  assert.match(
    source("HomeQuarterHighlights.tsx"),
    /Latest source.*\n[\s\S]+Prior source/,
  );
});

test("Today places selected lower actions in the same full-width panel slot", () => {
  const home = source("HomeWorkspace.tsx");
  assert.match(home, /id="today-review-compare"[\s\S]+?<ContributionCompare/);
  assert.match(home, /id="today-review-radar"[\s\S]+?<HomeRadar/);
  assert.match(home, /hidden=\{openReview !== "compare"\}/);
  assert.match(home, /hidden=\{openReview !== "radar"\}/);
});
