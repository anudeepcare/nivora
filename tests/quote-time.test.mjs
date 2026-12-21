import test from "node:test";
import assert from "node:assert/strict";
import { quoteTime } from "../lib/format.ts";
test("compact quote timestamps distinguish today, older dates and unknown time", () => {
  const now = new Date("2026-10-19T16:53:00Z");
  assert.doesNotMatch(quoteTime("2026-10-19T16:52:00Z", true, now), /Oct/);
  const localDay = new Date("2026-10-16T20:00:00Z").toLocaleDateString(
    "en-US",
    { month: "short", day: "numeric" },
  );
  assert.ok(
    quoteTime("2026-10-16T20:00:00Z", true, now).startsWith(`${localDay} ·`),
  );
  assert.match(quoteTime("2025-10-16T20:00:00Z", true, now), /2025/);
  assert.equal(quoteTime("invalid", true, now), "Timestamp unavailable");
});

import { execFileSync } from "node:child_process";

// Each process gets a fresh ICU default locale and device zone, independent of
// the CI host's clock. These are local render checks, not exchange mutations.
function pricesIn(TZ, LANG = "en_US.UTF-8") {
  const script = `
 import {quoteTime, quoteLabel, quoteTradingDay} from "./lib/format.ts";
 import {marketTime} from "./lib/market-time.ts";
 import {optionsObservationTime} from "./lib/options-presentation.ts";
 const now = new Date("2026-12-21T15:18:00Z");
 const q={asOf:"2026-12-21T15:17:00Z",price:123,session:"Regular",currency:"USD"};
 const after={...q,asOf:"2026-12-22T00:17:00Z",session:"After-hours"};
 console.log(JSON.stringify({
   winter:quoteLabel("APP",q,now),
   summer:quoteTime("2026-07-10T14:17:00Z",true,new Date("2026-07-10T14:20:00Z")),
   late:quoteLabel("APP",after,now),
   session:quoteTradingDay("APP",after),
   close:quoteTime("2026-12-21",true,now),
   unknown:quoteTime("2026-12-21T15:17:00",true,now),
   options:optionsObservationTime("2026-12-21T10:17:42-05:00"),
   snap:marketTime(q.asOf)
 }));
 `;
  return JSON.parse(
    execFileSync(
      process.execPath,
      ["--experimental-strip-types", "--input-type=module", "-e", script],
      { env: { ...process.env, TZ, LANG, LC_ALL: LANG }, encoding: "utf8" },
    ),
  );
}

test("A 10:17 New York trade follows device time and daylight savings across research, options and market lists", () => {
  for (const [zone, expected] of [
    ["America/Chicago", "9:17 AM"],
    ["America/Los_Angeles", "7:17 AM"],
    ["America/New_York", "10:17 AM"],
  ]) {
    const data = pricesIn(zone);
    assert.equal(data.winter, expected);
    assert.equal(data.summer, expected);
    assert.ok(data.snap.endsWith(expected));
    assert.ok(data.options.endsWith(expected.replace("17", "17:42")));
    assert.equal(data.unknown, "Timestamp unavailable");
    assert.doesNotMatch(data.late, /\b(ET|EST|EDT|UTC)\b/);
    assert.equal(data.session, "2026-12-21");
  }
});
test("Midnight rolls over locally while the US trading day and date-only keys remain fixed", () => {
  const data = pricesIn("Asia/Tokyo");
  assert.equal(data.winter, "12:17 AM");
  assert.equal(data.close, "Dec 21, 2026");
  assert.ok(data.snap.includes("Dec 22, 2026"));
  assert.equal(data.session, "2026-12-21");
  const pacific = pricesIn("America/Los_Angeles");
  assert.equal(pacific.late, "After-hours · 4:17 PM");
  assert.equal(pacific.close, "Dec 21, 2026");
});
test("The browser locale controls 24-hour clocks and local date boundaries", () => {
  const data = pricesIn("Europe/London", "en_GB.UTF-8");
  assert.equal(data.winter, "15:17");
  assert.equal(data.summer, "15:17");
  assert.match(data.late, /22 Dec.*00:17/);
});
