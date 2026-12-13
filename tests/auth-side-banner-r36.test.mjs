import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
test("the legal and account flow keep a single centered sign-in form across widths", () => {
  const view = fs.readFileSync("components/Session.tsx", "utf8");
  assert.doesNotMatch(view, /<aside data-auth-side/);
  assert.match(view, /<AuthLegalLinks\s*\/>/);
  assert.doesNotMatch(view, /data-auth-banner|Close sign in|rememberHelp/);
  const css = fs.readFileSync("app/core/studio.css", "utf8");
  assert.match(
    css,
    /section\[aria-label\]\s*\{[^}]*width: min\(100%, 450px\);[^}]*margin: clamp\([^)]+\) auto/,
  );
  assert.match(css, /\.mp-social-options\s*\{[^}]*grid-template-columns:/);
});
