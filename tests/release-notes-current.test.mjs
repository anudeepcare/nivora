import test from "node:test";
import assert from "node:assert/strict";
import { releases, latestPublished, APP_VERSION } from "../lib/releases.ts";
import fs from "node:fs";
test("Current concise notes remain a review candidate, not a live announcement", () => {
  const r = releases[0];
  assert.equal(r.version, APP_VERSION);
  const layout = JSON.parse(
    fs.readFileSync("public/auryn-release.json", "utf8"),
  ).layoutRelease;
  const stamp = layout.match(/^auryn-studio-(\d{4})(\d{2})(\d{2})-/);
  assert.ok(stamp);
  assert.equal(r.date, stamp.slice(1).join("-"));
  assert.equal(new Date(r.date).toISOString().slice(0, 10), r.date);
  assert.equal(r.status, "candidate");
  assert.equal(latestPublished(), null);
  assert.ok(r.groups["Still being verified"]);
  assert.ok(Object.values(r.groups).flat().length <= 12);
  assert.match(
    r.groups["Settings & guardrails"].join(" "),
    /do not execute or block trades/,
  );
  assert.match(r.groups["Still being verified"].join(" "), /not a deployment/);
});
test("Prior draft notes are retained without restoring obsolete styling claims to the current page", () => {
  assert.ok(fs.existsSync("docs/release-draft-nov07-archive.ts.txt"));
  assert.doesNotMatch(
    JSON.stringify(releases),
    /citron|mint|All features work|fully verified/,
  );
});

test("The release preview matches the build, preserves earlier notes and covers the three workspace changes", () => {
  const [current, previous] = releases;
  assert.equal(
    JSON.parse(fs.readFileSync("package.json", "utf8")).version,
    current.version,
  );
  assert.equal(previous.date, "2026-11-17");
  assert.ok(current.date > previous.date);
  assert.match(current.groups.Portfolio.join(" "), /SPY and QQQ/);
  assert.match(
    current.groups["Today & alerts"].join(" "),
    /mark an alert as read/,
  );
  assert.match(
    current.groups["Search & research"].join(" "),
    /52-week closing range/,
  );
  assert.equal(
    latestPublished([...releases, { ...previous, status: "published" }])
      .version,
    previous.version,
  );
});
