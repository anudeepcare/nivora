import { equityScenarioDisplay } from "../../lib/equity-scenario-display.ts";
import { atlasV2 } from "../../lib/atlas-value-v2.ts";
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const original = fs.readFileSync(process.argv[2], "utf8");
const requireNative = vm.runInNewContext(
  original.replace('return load("main.ts").run;', "return load;") +
    ";calculateAuryn",
);
const native = requireNative("lib/equity-scenario-display.ts"),
  engine = requireNative("lib/atlas-value-v2.ts");
const read = (f) => JSON.parse(fs.readFileSync(f));

const out = {};
const k = "dataset";
let raw = read(process.argv[3]);
for (const [symbol, r] of Object.entries(raw)) {
  const m = atlasV2(r),
    d = equityScenarioDisplay(r, m),
    n = engine.atlasV2(r),
    nd = native.equityScenarioDisplay(r, n);
  assert.equal(JSON.stringify(d.rates), JSON.stringify(nd.rates), symbol);
  assert.equal(JSON.stringify(m.cases), JSON.stringify(n.cases), symbol);
  assert.equal(m.status, n.status, symbol);
  if (d.basis === "atlas") {
    assert.ok(d.rates, symbol);
    assert.equal(d.rates.at10, m.cases[1], symbol);
    assert.ok(
      d.rates.at9 >= d.rates.at10 && d.rates.at10 >= d.rates.at11,
      symbol,
    );
    if (d.rates.fragile) assert.equal(m.status, "High sensitivity");
  } else assert.equal(d.rates, undefined);
  assert.equal(JSON.stringify(m.methods), JSON.stringify(n.methods), symbol);
  assert.equal(JSON.stringify(m.reasons), JSON.stringify(n.reasons), symbol);
  if (m.cases)
    assert.ok(
      m.cases.every(
        (v, i) => v > 0 && Number.isFinite(v) && (!i || v >= m.cases[i - 1]),
      ),
      symbol,
    );
  out[symbol] = {
    val: m.cases?.[1] ?? null,
    cases: m.cases,
    cash: m.methods.find((x) => x.name == "Cash-flow proxy")?.values?.[1],
    reasons: m.reasons,
    inputs: m.methods.find((x) => x.name == "Cash-flow proxy")?.inputs,
    rates: d.rates,
    method: m.primaryMethod,
    status: m.status,
    covered: d.basis === "atlas",
  };
}

console.log(
  k,
  Object.keys(out).length,
  Object.values(out).filter((o) => o.covered).length,
  Object.values(out).filter((o) => o.rates?.fragile).length,
);
