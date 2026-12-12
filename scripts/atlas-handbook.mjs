// Only render the local controls, without a privileged session or owner data.
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const file = fs.readFileSync("components/OwnerHandbook.tsx", "utf8");
const start = file.indexOf("<div className={styles.tools}");
const end = file.indexOf("<div className={styles.layout}", start);
if (start < 0 || end < 0) throw new Error("Owner handbook controls missing");
const { outputText } = ts.transpileModule(
  "return function Controls() { return (" + file.slice(start, end) + "); }",
  { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } },
);
const chapter = { id: 1, title: "Start here" };
const Controls = new Function(
  "React", "styles", "query", "references", "matches", "active", "chapterTitle", outputText,
)(React, new Proxy({}, { get: (_, name) => name }), "", false, [chapter], chapter, (c) => c.title);
process.stdout.write(renderToStaticMarkup(React.createElement(Controls)));
