import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observeResearchRail } from "../lib/selection-navigation.ts";

test("Research sections share the one-row mobile layout and no duplicate view picker", () => {
  const sheet = readFileSync("app/core/signature.css", "utf8");
  const mobile = sheet.slice(
    sheet.indexOf("/* Research destinations and dataset"),
  );
  assert.match(
    mobile,
    /\[data-research-nav\]\[data-selection-navigation\]\s*\{[^}]*flex-wrap:\s*nowrap[^}]*overflow:\s*auto hidden/,
  );
  assert.match(mobile, /min-height:\s*44px[^}]*white-space:\s*nowrap/);
  assert.match(
    mobile,
    /\[data-mobile-view-switch\][^{]*\{[^}]*display:\s*none/,
  );
  for (const view of ["Research", "ResearchWorkspace", "SentiSensePanels"]) {
    assert.match(
      readFileSync("components/" + view + ".tsx", "utf8"),
      /ref=\{observeResearchRail\}/,
    );
  }
});

test("Selection reveal is horizontal, follows focus and route changes, and permits swiping", (t) => {
  let changed,
    resized,
    focused,
    scrolled,
    disconnected = 0;
  const testObjects = {
    ResizeObserver: class {
      constructor(handler) {
        resized = handler;
      }
      observe() {}
      disconnect() {
        disconnected++;
      }
    },
    MutationObserver: class {
      constructor(handler) {
        changed = handler;
      }
      observe(_root, options) {
        assert.deepEqual(options.attributeFilter, [
          "aria-current",
          "aria-pressed",
        ]);
      }
      disconnect() {
        disconnected++;
      }
    },
    Element: class {
      matches(selector) {
        return selector === ":is(button, a):focus-visible";
      }
    },
  };
  for (const [key, value] of Object.entries(testObjects)) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() =>
      prior
        ? Object.defineProperty(globalThis, key, prior)
        : Reflect.deleteProperty(globalThis, key),
    );
  }
  const cues = new Set();
  let position = 0,
    selected = 8;
  const rail = {
    clientWidth: 320,
    scrollWidth: 900,
    scrollTop: 117,
    get scrollLeft() {
      return position;
    },
    set scrollLeft(value) {
      position = Math.min(
        this.scrollWidth - this.clientWidth,
        Math.max(0, value),
      );
    },
    children: Array.from({ length: 9 }, (_, index) =>
      Object.assign(new Element(), {
        getBoundingClientRect: () => ({
          left: index * 100 - position,
          right: index * 100 + 100 - position,
          width: 100,
        }),
      }),
    ),
    querySelector(selector) {
      assert.match(selector, /aria-current.*aria-pressed/);
      return rail.children[selected];
    },
    getBoundingClientRect: () => ({
      left: 0,
      width: rail.clientWidth,
      right: rail.clientWidth,
    }),
    toggleAttribute(key, on) {
      if (on) cues.add(key);
      else cues.delete(key);
    },
    addEventListener(type, handler) {
      if (type === "scroll") scrolled = handler;
      if (type === "focusin") focused = handler;
    },
    removeEventListener(type, handler) {
      assert.equal(handler, type === "scroll" ? scrolled : focused);
    },
  };
  const release = observeResearchRail(rail);
  assert.equal(position, 580);
  assert.deepEqual([...cues], ["data-more-before"]);
  rail.scrollLeft = 100;
  scrolled();
  assert.equal(position, 100);
  assert.equal(cues.size, 2);
  selected = 0;
  changed([{ type: "attributes" }]);
  assert.equal(position, 0);
  assert.deepEqual([...cues], ["data-more-after"]);
  focused({ target: rail.children[5] });
  assert.equal(position, 390);
  selected = 5;
  rail.clientWidth = 200;
  resized();
  assert.equal(position, 450);
  assert.equal(rail.scrollTop, 117);
  rail.clientWidth = 900;
  rail.scrollLeft = 0;
  resized();
  assert.equal(cues.size, 0);
  const prior = disconnected;
  release();
  assert.equal(disconnected - prior, 2);
});
