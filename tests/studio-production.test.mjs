import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('desktop sidebar replaces header navigation at wide widths and keeps secondary destinations reachable',()=>{
 const source=readFileSync(new URL('../components/Shell.tsx',import.meta.url),'utf8');
 assert.match(source,/aria-label="Main navigation"/);
 assert.match(source,/aria-label="More tools and account"/);
 assert.doesNotMatch(source,/aria-label="More research and workspace tools"/);
 assert.match(source,/aria-label="Account & workspace"/);
 assert.equal((source.match(/<aside\b/g) ?? []).length,1);
 assert.match(source,/aria-label="Workspace shortcuts"/);
 const css=readFileSync(new URL('../components/WorkspaceShell.module.css',import.meta.url),'utf8');
 assert.match(css,/\.rail\s*\{\s*display:\s*none/);
 const wide=css.split(/@media\s*\(min-width:\s*1160px\)/)[1];
 assert.match(wide,/\.header \.nav\s*\{\s*display:\s*none/);
 assert.match(wide,/\.shell\[data-rail\] \.rail\s*\{\s*display:\s*flex/);
 assert.match(wide,/\[data-rail="compact"\]\s*\{\s*--rail-width:\s*76px/);
 for(const route of ['compare','research-lab','settings','plans','trading','help']) assert.ok(source.includes('path: "'+route+'"'));
});
test('crypto overview cannot open company-only financial or valuation tabs',()=>{
 const source=readFileSync(new URL('../components/ResearchEvidenceGrid.tsx',import.meta.url),'utf8');
 assert.match(source,/!evidence\.crypto\s*\|\|\s*\(tab !== "Financials" && tab !== "Valuation"\)/);
});
