import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const jsx = readFileSync("components/HomeWorkspace.tsx", "utf8");
const css = readFileSync("components/HomeWorkspace.module.css", "utf8");

test("Today uses an inline calendar state and a genuine research link beside source updates", () => {
  assert.match(jsx, /className=\{homeStyles\.calendarState\}/);
  assert.match(jsx, /Calendar coverage is incomplete/);
  assert.match(
    jsx,
    /className=\{edition\.shortcuts\}[\s\S]+href=\{\`\$\{prefix\}\/research\`\}/,
  );
  assert.match(
    css,
    /\.updateFeed > :global\(\.home-news-panel\)[^{]*\{[^}]*background: transparent/s,
  );
});

test("compare and radar are direct destinations in the desktop toolbar and the phone picker", () => {
  assert.match(jsx, /id="today-review-compare"/);
  assert.match(jsx, /id="today-review-radar"/);
  assert.match(jsx, /<option value="">More in Today<\/option>/);
  assert.match(jsx, /reviewItems.map\(\(\{ key, label, detail/);
  assert.match(jsx, /expanded=\{openReview === "compare"\}/);
  assert.doesNotMatch(jsx, /id="today-review-tools"/);
});

test("cached empty earnings cannot be reported as current after a failed refresh", () => {
  assert.match(
    jsx,
    /const calendarReady = readiness\.eventsReady && !feed\.error;/,
  );
  assert.match(jsx, /: !calendarReady\s*\? "Calendar coverage is incomplete/);
  assert.match(
    jsx,
    /onClick=\{feed\.refresh\}\s+disabled=\{feed.loading\}\s+aria-label="Refresh company events"/,
  );
});
