import fs from "node:fs";
import ts from "typescript";
import { earningsCalendar } from "../../lib/earnings-calendar.ts";
import { amount, dateLabel } from "../../lib/format.ts";
const source = fs.readFileSync("components/StockFacts.tsx", "utf8");
const ast = ts.createSourceFile(
  "StockFacts.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const declaration = ast.statements.find(
  (n) => ts.isFunctionDeclaration(n) && n.name.text === "stockFactRows",
);
const js = ts.transpileModule(declaration.getText(ast).replace("export ", ""), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
export const stockFactRows = new Function(
  "amount",
  "dateLabel",
  "earningsCalendar",
  js + "; return stockFactRows;",
)(amount, dateLabel, earningsCalendar);
