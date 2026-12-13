import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
test("news and filings show four rows and place accessible collapse buttons after the last record", () => {
  const ast = ts.createSourceFile(
    "research.tsx",
    fs.readFileSync("components/ResearchEvidence.tsx", "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const source = ast.statements.filter(
    (n) => ts.isFunctionDeclaration(n) && ["newsText", "CoverageList", "NewsAndFilings"].includes(n.name?.text),
  ).map(n=>n.getText(ast).replace(/^export /,"")).join("\n");
  let expanded = false;
  const code = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const bindings = {
    React,
    useMemo: React.useMemo,
    useState: () => [expanded, () => {}],
    useProduct: () => ({}),
    useResource: (key) => ({
      data: key.startsWith("news?")
        ? {
            items: Array.from({ length: 23 }, (_, i) => ({
              url: `https://example.com/news/${i}`,
              title: i===0 ? "S&amp;P &lt;b&gt; &#x2014;" : `Article ${i}`,
              date: "2026-11-17",
            })),
          }
        : {
            filings: Array.from({ length: 17 }, (_, i) => ({
              url: `https://example.com/filing/${i}`,
              form: "10-Q",
              title: `Filing ${i}`,
              date: "2026-11-17",
            })),
          },
    }),
    evidenceScroll: { region: "evidence-scroll" },
    dateLabel: (v) => v,
    ArrowUpRight: () => null,
    FileText: () => null,
  };
  const View = new Function(
    ...Object.keys(bindings),
    code + ";return NewsAndFilings;",
  )(...Object.values(bindings));
  const render = () => renderToStaticMarkup(
    React.createElement(View, {
      research: {
        company: { symbol: "AAPL", assetType: "stock" },
        retrievedAt: "2026-11-17",
        filings: [],
      },
    }),
  );
  const collapsed = render();
  assert.equal((collapsed.match(/class="source-row"/g) || []).length, 8);
  assert.match(collapsed, /Show all 23 articles/);
  assert.match(collapsed, /Show all 17 filings/);
  assert.match(collapsed, /S&amp;P &lt;b&gt; —/);
  assert.doesNotMatch(collapsed, /S&amp;amp;P|<b>/);
  expanded = true;
  const html = render();
  assert.match(html, /Article 22<\/strong>.*?<\/a><button[^>]*aria-expanded="true"[^>]*>Show fewer articles<\/button><\/div>/);
  assert.match(html, /Filing 16[^>]*>.*?<\/a><button[^>]*aria-expanded="true"[^>]*>Show fewer filings<\/button><\/div>/);
  assert.equal((html.match(/class="source-row"/g) || []).length, 40);
  assert.match(html, /23 articles/);
  assert.match(html, /Article 22/);
  assert.match(html, /Filing 16/);
  assert.equal((html.match(/tabindex="0" role="region"/g) || []).length, 2);
  const css = fs.readFileSync("components/EvidenceScroll.module.css", "utf8");
  assert.match(css, /max-height:/);
  assert.match(css, /overflow: auto/);
  assert.doesNotMatch(css, /position: fixed|overflow: hidden/);
});
