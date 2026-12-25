import fs from "node:fs";
import ts from "typescript";
import React from "react";
const mod = {};
const output = ts.transpileModule(
  fs.readFileSync("components/ListingMark.tsx", "utf8"),
  {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
new Function("require", "exports", "React", output)(
  (name) =>
    name === "react"
      ? React
      : name === "./Ui"
        ? { SecurityLogo: () => null }
        : { default: { mark: "mark" } },
  mod,
  React,
);
export default mod.default;
