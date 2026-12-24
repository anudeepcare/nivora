import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(path, "utf8");
const css = read("app/core/signature.css");
const dark = css.indexOf('html[data-theme="dark"]');
function value(name, mode = "light") {
  const source = mode === "light" ? css.slice(0, dark) : css.slice(dark);
  const match = source.match(
    new RegExp("--" + name + ":\\s*(#[0-9a-f]{6})\\s*;", "i"),
  );
  assert.ok(match, name + " in " + mode);
  return match[1];
}
function luminance(hex) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)
    .map((h) => {
      const c = parseInt(h, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function checkText(fg, bg) {
  const [lo, hi] = [luminance(fg), luminance(bg)].sort((a, b) => a - b);
  assert.ok((hi + 0.05) / (lo + 0.05) >= 4.5, fg + " on " + bg);
}
test("the three source swatches match both AURYN launcher marks", () => {
  const colors = ["violet", "teal", "gold"].map((n) => value("auryn-" + n));
  assert.equal(new Set(colors).size, 3);
  for (const icon of ["public/icon.svg", "public/app-icon-padded-v2.svg"]) {
    for (const c of colors) assert.ok(read(icon).includes('fill="' + c + '"'));
  }
});
test("workspace text and selection colors meet contrast targets on light and dark surfaces", () => {
  for (const mode of ["light", "dark"]) {
    for (const name of [
      "ink",
      "muted",
      "signature",
      "signature-context",
      "signature-deep",
    ]) {
      checkText(value(name, mode), value("paper", mode));
      checkText(
        value(name, mode),
        mode === "light" ? "#ffffff" : value("card", mode),
      );
    }
    checkText(value("signature", mode), value("signature-soft", mode));
    checkText("#ffffff", value("signature-cta", mode));
  }
});
test("Pace, Today and Portfolio keep their distinct graphics in the local release", () => {
  for (const [sheet, art] of [
    [css, "auryn-holdings.svg"],
    [css, "auryn-daybreak.svg"],
    [read("components/CleanResearchOverview.module.css"), "pace-contours.svg"],
    [read("components/CleanResearchOverview.module.css"), "pace-diamond.svg"],
  ]) {
    assert.ok(sheet.includes("/" + art));
    assert.match(read("public/" + art), /^<svg/);
    assert.doesNotMatch(read("public/" + art), /<script|href="https?:/i);
  }
});

test("iris highlights preserve readable white type and separate comparison series", () => {
  for (const name of ["iris-start", "iris-end"]) {
    checkText("#ffffff", value(name));
  }
  for (const mode of ["light", "dark"]) {
    for (const name of ["iris-hero", "iris-sky"]) {
      checkText("#ffffff", value(name, mode));
      checkText("#f2edff", value(name, mode));
    }
    const price = value("observed-price", mode);
    const mean = value("analyst-mean", mode);
    assert.notEqual(price, mean);
    assert.equal(price, mode === "light" ? "#6542d5" : "#c0a5ff");
    for (const series of [price, mean]) checkText(series, value("card", mode));
  }
});
