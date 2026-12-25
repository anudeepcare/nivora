import ListingMark from "./listing-mark.mjs";
import fs from "node:fs";
import ts from "typescript";
import * as React from "react";

const code = ts.transpileModule(
  fs.readFileSync("components/ScreenerRows.tsx", "utf8"),
  {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
export const screenerRows = {};
new Function("require", "exports", "React", code)(
  (name) => {
    if (name === "./ListingMark") return { default: ListingMark };
    if (name === "react") return React;
    if (name === "next/link")
      return {
        default: ({ children, ...props }) =>
          React.createElement("a", props, children),
      };
    if (name.endsWith(".css"))
      return { default: new Proxy({}, { get: (_, key) => key }) };
    throw new Error("Unexpected screener import " + name);
  },
  screenerRows,
  React,
);
