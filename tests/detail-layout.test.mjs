import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = (p) => readFileSync(p, "utf8");
test("the first paint uses daylight on the public landing, without overwriting a saved theme", () => {
  const code = read("app/layout.tsx")
    .match(/const boot = `([\s\S]*?)`;/)[1]
    .replaceAll("${DAYLIGHT_START}", "7")
    .replaceAll("${DAYLIGHT_END}", "19");
  for (const [path, preference, dark, expected] of [
    ["/", null, true, "light"],
    ["/sample", null, true, "light"],
    ["/login", null, true, "light"],
    ["/login", "dark", false, "dark"],
    ["/reset-password", null, true, "light"],
    ["/pricing", null, true, "light"],
    ["/", "storage-blocked", true, "light"],
    ["/", "dark", false, "dark"],
    ["/", "light", true, "light"],
    ["/", "system", true, "dark"],
    ["/", "system", false, "light"],
    ["/overview", null, false, "light"],
  ]) {
    const root = { dataset: {}, style: {} };
    const mq = (q) => ({ matches: q.includes("prefers-color-scheme") && dark });
    vm.runInNewContext(code, {
      document: { documentElement: root, querySelectorAll: () => [] },
      location: { pathname: path },
      localStorage: {
        getItem: (k) => {
          if (preference === "storage-blocked")
            throw new Error("Storage is blocked");
          return k === "auryn-product-theme" ? preference : null;
        },
      },
      window: { matchMedia: mq, navigator: {} },
      matchMedia: mq,
    });
    assert.equal(root.dataset.theme, expected, path + " " + preference);
  }
});
test("interior headers and public navigation do not reuse the decorative edition graphic", () => {
  const today = read("components/HomeWorkspace.tsx");
  assert.match(today, /auryn-prism-01\.svg/);
  for (const p of [
    "components/PublicPlaidOpening.tsx",
    "components/Session.tsx",
    "app/core/auryn-prism.css",
  ])
    assert.doesNotMatch(read(p), /auryn-prism-01\.svg/);
  assert.match(today, /data-today-closing/);
  const links = [...today.matchAll(/<nav[\s\S]*?<\/nav>/g)]
    .map((m) => m[0])
    .join("");
  assert.equal((links.match(/\$\{prefix\}\/portfolio/g) || []).length, 1);
});
