import test from "node:test";
import assert from "node:assert/strict";
import { marketTime } from "../lib/market-time.ts";
import { readFileSync, readdirSync } from "node:fs";
import postcss from "postcss";

test("Earnings call instants follow the customer's calendar and local clock", () => {
  for (const input of [
    "2026-12-13T04:27:20.660Z",
    "2026-06-12T16:30:00-04:00",
  ]) {
    const at = new Date(input);
    assert.equal(
      marketTime(input),
      at.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      }) +
        " · " +
        at.toLocaleTimeString(undefined, {
          hour: "numeric",
          minute: "2-digit",
        }),
    );
  }
});
test("Market timestamps without an explicit offset keep their reported value", () => {
  for (const value of ["2026-12-11", "2026-12-11T14:45:00", "After close"])
    assert.equal(marketTime(value), value);
  assert.equal(marketTime(""), "Time unavailable");
});
test("Hover styles are scoped by device capability in workspace, research and public controls", () => {
  const problems = [];
  for (const dir of ["app/core", "components"])
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".css") || file === "legacy-panels.css") continue;
      const path = dir + "/" + file;
      postcss.parse(readFileSync(path, "utf8")).walkRules(/:hover/, (rule) => {
        for (let p = rule; p; p = p.parent)
          if (p.name === "media" && /\(hover:\s*(hover|none)\)/.test(p.params))
            return;
        // The indicator crosshair tracks focus as well as pointer presence.
        if (
          file === "IndicatorOverview.module.css" &&
          rule.selector.startsWith(".plot") &&
          rule.selector.includes(":focus-within")
        )
          return;
        if (
          file === "interaction.css" &&
          rule.selector.includes(".mp-button:hover") &&
          rule.nodes.every(
            (n) =>
              ["transform", "filter"].includes(n.prop) && n.value === "none",
          )
        )
          return;
        problems.push(path + " " + rule.selector);
      });
    }
  assert.deepEqual(problems, []);
});

test("Touch and reduced-motion focus changes do not leave a moving tap target", () => {
  const conditions = new Set();
  for (const path of ["app/core/foundation.css", "app/core/interaction.css"]) {
    const sheet = postcss.parse(readFileSync(path, "utf8"));
    sheet.walkDecls("scroll-behavior", (d) => {
      if (d.value !== "auto") return;
      if (d.parent.selector === "html" && d.parent.parent.name === "media")
        d.parent.parent.params
          .split(",")
          .forEach((q) => conditions.add(q.trim()));
      if (d.parent.selector === 'html[data-motion="reduce"]')
        conditions.add("manual");
    });
  }
  for (const query of [
    "(hover: none)",
    "(pointer: coarse)",
    "(prefers-reduced-motion: reduce)",
    "manual",
  ])
    assert.ok(conditions.has(query), query);
});
