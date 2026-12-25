import fs from "node:fs";
import ts from "typescript";
import React from "react";

const mod = {};
const source = fs.readFileSync("components/RecordTable.tsx", "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.React,
    module: ts.ModuleKind.CommonJS,
  },
});
new Function("require", "exports", "React", output.outputText)(
  (name) =>
    name === "react"
      ? React
      : { default: new Proxy({}, { get: (_, name) => name }) },
  mod,
  React,
);
export const { sortValue, compareValues, searchText } = mod;
export default mod.default;
