// Usage from the web project: node scripts/sync-ios-r87-finance.mjs ../ios
// Rebuild the shared, changed TypeScript modules within the existing native
// calculator. Keep its entrypoint, module graph and Swift integration intact.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import vm from "node:vm";
import ts from "typescript";

const iosRoot = process.argv[2];
if (!iosRoot) throw new Error("Supply the trusted sibling native source path.");
const dest = path.resolve(iosRoot, "Auryn/Calculations.js");
const original = readFileSync(dest, "utf8");
let out = original;
const changed = [];
for (const id of [
  "lib/financial-formulas.ts",
  "lib/engine.ts",
  "lib/research-depth.ts",
  "lib/research-summary.ts",
  "lib/atlas-value-v2.ts",
]) {
  const marker = `"${id}":function(module,exports,load){\n`;
  const index = out.indexOf(marker);
  assert.ok(index >= 0, `Missing native module: ${id}`);
  const start = index + marker.length;
  let end = out.indexOf('\n},\n"', start);
  if (end < 0) end = out.lastIndexOf("\n}\n};function load(id)");
  assert.ok(end > start, `Unrecognized native module boundary: ${id}`);
  const body = ts
    .transpileModule(readFileSync(id, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
    })
    .outputText.replace(/require\("([^"]+)"\)/g, (_, dependency) => {
      const key = path.posix.normalize(
        path.posix.join(path.posix.dirname(id), dependency),
      );
      const resolved = [key, key + ".ts", key + ".json"].find((name) =>
        original.includes(`"${name}":function(module,exports,load){`),
      );
      assert.ok(resolved, `Missing bundled dependency: ${key}`);
      return "load(" + JSON.stringify(resolved) + ")";
    })
    .trim();
  if (body !== out.slice(start, end)) {
    out = out.slice(0, start) + body + out.slice(end);
    changed.push(id);
  }
}
assert.equal(
  out.match(/:function\(module,exports,load\)\{/g).length,
  original.match(/:function\(module,exports,load\)\{/g).length,
);
vm.runInNewContext(out);
if (changed.length) writeFileSync(dest, out);
console.log("Updated native finance modules:", changed);
