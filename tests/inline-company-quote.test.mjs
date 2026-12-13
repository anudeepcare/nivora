import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("loaded company mast aligns identity and quote without breaking desktop prices", () => {
  const css = readFileSync("components/ResearchHeaderPace.module.css", "utf8");
  assert.match(
    css,
    /\.header\[data-company-mast\]\s*\{[^}]*"identity metrics metrics"\s*"stamp pace watch"/,
  );
  assert.match(
    css,
    /\.header\[data-company-mast\] \.quote\.quote\s*\{[^}]*display: contents/,
  );
  assert.match(
    css,
    /\.header\[data-company-mast\] \.quote\.quote\s*\{[^}]*max-width: none;[^}]*grid-template-columns: max-content max-content/,
  );
});
