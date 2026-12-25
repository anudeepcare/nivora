// Compare the complete decision path after settled-close selection.
// Pass a trusted bundled JS file and one or more private research maps.
// Optional final --only=... restricts the run to a comma-separated symbol list.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { aurynDecision } from "../../lib/auryn-decision.ts";
import { atlasNeedsReview } from "../../lib/atlas-publication.ts";
const [bundle, ...data] = process.argv.slice(2);
const only = data.at(-1)?.startsWith("--only=")
  ? new Set(data.pop().slice(7).split(","))
  : null;
const src = fs.readFileSync(bundle, "utf8"),
  marker = 'return load("main.ts").run;';
assert.equal(src.split(marker).length, 2);
const load = vm.runInNewContext(
  src.replace(marker, "return load;") + ";calculateAuryn",
);
const native = load("lib/auryn-decision.ts").aurynDecision;
const seen = new Set();
let sensitive = 0,
  blocked = 0,
  holdings = 0,
  entries = 0,
  independentActions = {};
function canonical(d) {
  return JSON.stringify([
    d.atlas.status,
    d.atlas.cases,
    d.publishedValuation?.base,
    d.value,
    d.action,
    d.actions,
    d.actionLabel,
    d.pace.eligibleLevel,
  ]);
}
for (const file of data) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [s, r] of Object.entries(raw)) {
    if (only && !only.has(s)) continue;
    assert.ok(!seen.has(s));
    seen.add(s);
    for (const ownsPosition of [true, false]) {
      const options = {
        ownsPosition,
        now: Date.parse(r.priceObservedAt ?? r.retrievedAt),
      };
      const web = aurynDecision(r, options),
        ios = native(r, options);
      assert.equal(canonical(ios), canonical(web), s);
      if (ownsPosition) holdings++;
      else entries++;
      if (atlasNeedsReview(web.atlas)) {
        assert.equal(web.publishedValuation, null);
        blocked++;
      }
      if (web.atlas.status === "High sensitivity") {
        assert.equal(web.value, "unassessed", s);
        sensitive++;
        independentActions[web.action] =
          (independentActions[web.action] || 0) + 1;
      }
    }
  }
}
assert.ok(seen.size > 0);
if (only) assert.equal(seen.size, only.size);
console.log(
  JSON.stringify({
    stocks: seen.size,
    holdings,
    entries,
    sensitive,
    blocked,
    independentActions,
  }),
);
