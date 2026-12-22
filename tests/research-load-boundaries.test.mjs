import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
test("inactive heavy research evidence modules are dynamic import boundaries, not initial static imports", () => {
  const source = fs.readFileSync("components/Research.tsx", "utf8");
  const ast = ts.createSourceFile(
    "Research.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const staticImports = ast.statements
    .filter(ts.isImportDeclaration)
    .map((n) => n.moduleSpecifier.text);
  for (const name of [
    "SentiSensePanels",
    "DirectResearchLenses",
    "ResearchDetails",
    "DecisionWorkspace",
    "DecisionWatch",
    "TimingContext",
    "OwnershipPicture",
    "LocalInsight",
    "OptionsDesk",
  ]) {
    assert.ok(
      !staticImports.includes("./" + name),
      name + " must not load eagerly",
    );
    assert.ok(
      source.includes('import("./' + name + '")'),
      name + " remains reachable",
    );
  }
  assert.match(source, /loading: \(\) => <PanelProgress label="Opening evidence"/);
  const progress = fs.readFileSync("components/PanelProgress.tsx", "utf8");
  assert.match(progress, /role="status"/);
  assert.match(progress, /<span>\{label\}<\/span>/);
  assert.match(fs.readFileSync("components/PanelProgress.module.css","utf8"), /prefers-reduced-motion: reduce/);
  assert.match(source, /label="Options research"/);
  assert.match(source, /title: "Positioning & history"/);
  assert.match(source, /title: "Chain, gamma & practice"/);
  assert.doesNotMatch(source, /initialSelection=\{-1\}/);
});
test("supplemental quote REST and stream wait for initial research evidence", () => {
  const source = fs.readFileSync("components/Research.tsx", "utf8");
  assert.match(
    source,
    /baseResearch\s*\? `quotes\?symbols=\$\{encodeURIComponent\(symbol\)\}&sessions=1`\s*:\s*null/,
  );
  assert.match(
    source,
    /useLivePrices\(\[symbol\], !!demo \|\| !baseResearch\)/,
  );
  assert.match(source, /if \(demo \|\| !baseResearch\) return/);
  assert.match(
    source,
    /retainResearchQuote\(priorQuote, baseResearch\?\.quote\)/,
  );
});

test("market-wide overview remains exclusive to the Screener workspace", () => {
  const research = fs.readFileSync("components/Research.tsx", "utf8");
  assert.doesNotMatch(
    research,
    /OptionsMarketOverview|title: "Market overview"/,
  );
  assert.match(
    fs.readFileSync("components/OptionsMarketPage.tsx", "utf8"),
    /<OptionsMarketOverview/,
  );
  assert.match(
    fs.readFileSync("lib/reference-navigation.ts", "utf8"),
    /path: "options", label: "Screener"/,
  );
});
