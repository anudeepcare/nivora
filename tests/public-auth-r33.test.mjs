import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (p) =>
  fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
test("public lower page uses a reading layout and one public menu, retaining all destinations", () => {
  const s = read("components/PublicLanding.tsx");
  assert.match(s, /public-reading-layout/);
  assert.doesNotMatch(s, /public-route-map|Explore more research tools/);
  const opening = read("components/PublicPlaidOpening.tsx");
  assert.match(opening, /<Link href=\{href\}/);
  for (const route of [
    "/compare",
    "/pace",
    "/pricing",
    "/research/APP?tab=Options",
  ])
    assert.ok((s + opening).includes(route), route);
  assert.match(s, /role="tablist"/);
  assert.match(s, /ArrowLeft/);
});
test("login brand is its home link and the password visibility icon has intrinsic bounds", () => {
  const s = read("components/Session.tsx");
  assert.match(
    s,
    /href="\/" className=\{experience.accessBrand\} aria-label="AURYN home"/,
  );
  assert.match(s, /width="20"\s+height="20"\s+className="mp-icon"/);
  assert.doesNotMatch(s, /Close sign in and return to Auryn/);
});
test("scoped lower layout and auth sizing cover narrow screens without global overrides", () => {
  const s = read("components/PublicLandingRefresh.css");
  assert.match(s, /@media\s*\(max-width:\s*760px\)/);
  assert.match(s, /public-reading-layout/);
  const a = read("components/SessionAccess.css");
  assert.match(a, /\.mp-auth-disclaimer\s*>\s*svg/);
  assert.match(a, /flex:\s*0 0 18px/);
});
