import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import assert from "node:assert/strict";
import { aurynDecision, assessDecision } from "../lib/auryn-decision.ts";
import { pacePresentation } from "../lib/pace-presentation.ts";

// Run from the web root. Pass the path to the unpacked iOS project.
// Default mode is read-only. --write refreshes the bundled decision modules.
const dest = path.resolve(process.argv[2], "Auryn/Calculations.js");
const original = fs.readFileSync(dest, "utf8");
let source = original;
for (const id of [
  "lib/current-pace.ts",
  "lib/evidence-odds.ts",
  "lib/pace-presentation.ts",
  "lib/auryn-decision.ts",
]) {
  const marker = JSON.stringify(id) + ":function(module,exports,load){\n";
  const i = source.indexOf(marker);
  assert(i >= 0, id);
  const end = source.indexOf('\n},\n"', i + marker.length);
  assert(end > i);
  const js = ts
    .transpileModule(fs.readFileSync(id, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.CommonJS,
      },
    })
    .outputText.replace(/require\("\.\/([^"]+)"\)/g, (_, name) => {
      assert(source.includes('"lib/' + name + '":function('), name);
      return 'load("lib/' + name + '")';
    });
  assert(!js.includes("require("));
  source = source.slice(0, i + marker.length) + js + source.slice(end);
}
if (!process.argv.includes("--write") && original !== source)
  throw Error("iOS calculator is out of date");
const load = vm.runInNewContext(
  source.replace('return load("main.ts").run;', "return load;") +
    ";calculateAuryn",
);
const ios = load("lib/auryn-decision.ts"),
  ui = load("lib/pace-presentation.ts");
let cases = 0;
for (const confirmedPace of [0, 1, 2, 3, 4])
  for (const ownsPosition of [true, false])
    for (const value of ["attractive", "fair", "expensive", "unassessed"])
      for (const uptrend of [true, false])
        for (const deepFall of [true, false])
          for (const extended of [true, false])
            for (const variant of [
              {},
              { distress: true },
              { insolvency: true },
              { deterioration: true },
              { financialsUsable: false },
              { priceUsable: false },
              ...[true, false, undefined].map((operatingBurn) => ({
                operatingBurn,
                business: "weak",
                record: { business: "fail", uptrend, deepFall },
              })),
            ]) {
              const x = {
                business: "strong",
                record: { business: "pass", uptrend, deepFall },
                ownsPosition,
                confirmedPace,
                value,
                extended,
                priceUsable: true,
                financialsUsable: true,
                distress: false,
                deterioration: false,
                insolvency: false,
                ...variant,
              };
              const a = assessDecision(x),
                b = ios.assessDecision(x);
              assert.deepEqual(JSON.parse(JSON.stringify(b)), a);
              assert.deepEqual(
                JSON.parse(
                  JSON.stringify(ui.pacePresentation(b.action, confirmedPace)),
                ),
                pacePresentation(a.action, confirmedPace),
              );
              cases++;
            }
const calculate = vm.runInNewContext(source + ";calculateAuryn");
const reports = Object.values(
  JSON.parse(
    fs.readFileSync(
      path.resolve(process.argv[2], "Auryn/Examples.json"),
      "utf8",
    ),
  ),
);
reports.push(
  JSON.parse(
    fs.readFileSync("tests/fixtures/iren-observed-20261019.json", "utf8"),
  ),
);
for (const r of reports)
  for (const owns of [true, false]) {
    const native = JSON.parse(calculate(JSON.stringify({ r, owns }))).atlas
      .decision;
    const web = aurynDecision(r, {
      ownsPosition: owns,
      now: Date.parse(r.priceObservedAt ?? r.retrievedAt),
    });
    for (const field of [
      "action",
      "actionLabels",
      "headline",
      "actions",
      "version",
    ])
      assert.deepEqual(
        native[field],
        web[field],
        r.company.symbol + " " + field,
      );
    assert.equal(native.explanation.code, web.explanation.code);
  }
console.log(reports.length * 2 + " matching report assessments");
if (process.argv.includes("--write")) fs.writeFileSync(dest, source);
console.log(cases + " matching decisions and Pace presentations");
