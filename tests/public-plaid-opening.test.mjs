import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
function load(hooks = React) {
  const source = fs.readFileSync("components/PublicPlaidOpening.tsx", "utf8");
  const m = { exports: {} };
  new Function(
    "require",
    "module",
    "exports",
    "React",
    ts.transpileModule(source, {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
      },
    }).outputText,
  )(
    (n) =>
      n === "react"
        ? hooks
        : n === "next/link"
          ? {
              default: ({ children, ...p }) =>
                React.createElement("a", p, children),
            }
          : n === "lucide-react"
            ? new Proxy({}, { get: () => () => null })
            : { default: new Proxy({}, { get: (_, k) => k }) },
    m,
    m.exports,
    React,
  );
  return m.exports.default;
}
function render() {
  return renderToStaticMarkup(
    React.createElement(load(), {
      brand: React.createElement("span", null, "AURYN"),
    }),
  );
}
test("public opening links real routes and illustrates the product without fabricated prices", () => {
  const html = render();
  for (const value of [
    "Know what",
    "you own.",
    "/sample",
    "/methodology",
    "/login",
    "/portfolio",
    "/options",
    "auryn-layers.svg",
    "/login?mode=signup",
    "Decision Atlas",
    "AURYN Pace",
    "Market Radar",
    "Screener",
  ])
    assert.ok(html.includes(value), value);
  assert.doesNotMatch(html, /\$112\.40|\$158|\$86|BABA|\+30%/);
});
test("accessible Explore menu and responsive artwork have scoped classes", () => {
  const s = fs.readFileSync("components/PublicPlaidOpening.tsx", "utf8");
  assert.match(s, /aria-expanded=\{open\}/);
  assert.match(s, /Escape/);
  assert.match(s, /pointerdown/);
  assert.match(s, /\.focus\(\)/);
  assert.match(s, /aria-pressed=\{category === index\}/);
  assert.match(s, /aria-hidden="true"/);
  const css = fs.readFileSync(
    "components/PublicPlaidOpening.module.css",
    "utf8",
  );
  assert.match(css, /@media \(max-width: 767px\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /data-theme="light"/);
});

test("Explore opens, switches real destinations and closes on Escape/outside pointer", () => {
  const state = [false, 0];
  let index = 0,
    focused = 0;
  const listeners = {};
  const refs = [
    { current: { contains: (t) => t === "inside" } },
    { current: { focus: () => focused++ } },
    { current: { opened: false } },
  ];
  let refIndex = 0;
  const effects = [];
  const hooks = {
    ...React,
    useCallback: (callback) => callback,
    useState: (initial) => {
      const i = index++;
      return [state[i], (v) => (state[i] = v)];
    },
    useRef: () => refs[refIndex++],
    useEffect: (f) => effects.push(f),
  };
  const Component = load(hooks);
  const render = () => {
    index = 0;
    refIndex = 0;
    return Component({ brand: "AURYN" });
  };
  const nodes = (n) =>
    !n || typeof n !== "object"
      ? []
      : [n, ...React.Children.toArray(n.props?.children).flatMap(nodes)];
  let tree = render();
  let all = nodes(tree);
  const trigger = all.find(
    (n) => n.props?.["aria-controls"] === "public-explore",
  );
  assert.equal(trigger.props["aria-expanded"], false);
  trigger.props.onClick();
  tree = render();
  all = nodes(tree);
  assert.ok(all.some((n) => n.props?.id === "public-explore"));
  const category = all.find(
    (n) =>
      n.type === "button" &&
      React.Children.toArray(n.props.children)[0] === "Portfolio",
  );
  category.props.onClick();
  all = nodes(render());
  assert.ok(
    all.some((n) => n.props?.["aria-label"] === "Portfolio destinations"),
  );
  const header = all.find((n) => n.type === "header" && n.props.onKeyDown);
  header.props.onKeyDown({ key: "Escape" });
  assert.equal(state[0], false);
  assert.equal(focused, 1);
  state[0] = true;
  effects.length = 0;
  render();
  const previous = globalThis.document;
  globalThis.document = {
    addEventListener: (k, f) => (listeners[k] = f),
    removeEventListener: (k) => delete listeners[k],
  };
  try {
    const cleanup = effects.at(-1)();
    listeners.pointerdown({ target: "inside" });
    assert.equal(state[0], true);
    listeners.pointerdown({ target: "outside" });
    assert.equal(state[0], false);
    cleanup();
    assert.equal(listeners.pointerdown, undefined);
  } finally {
    globalThis.document = previous;
  }
});

test("Pace method card shows the five-stage dial without a fake selected signal", () => {
  const s = fs.readFileSync("components/PublicPlaidOpening.tsx", "utf8");
  assert.match(s, /function PaceMethodDial/);
  assert.match(s, /aria-label="Pace stages P0 through P4, no stock selected"/);
  assert.match(s, /<PaceMethodDial\s*\/>/);
});

test("desktop Explore remains available across the trigger gap, closes after leaving and supports tap independently", async () => {
  const state = [false, 0],
    refs = [
      { current: null },
      { current: null },
      { current: { opened: false } },
    ];
  let hook = 0,
    ref = 0;
  const Opening = load({
    ...React,
    useState: () => {
      const i = hook++;
      return [state[i], (value) => (state[i] = value)];
    },
    useEffect: () => {},
    useCallback: (callback) => callback,
    useRef: () => refs[ref++],
  });
  const find = (element, predicate) => {
    if (!element || typeof element !== "object") return;
    if (predicate(element)) return element;
    for (const child of React.Children.toArray(element.props?.children)) {
      const match = find(child, predicate);
      if (match) return match;
    }
  };
  const read = (predicate) => {
    hook = ref = 0;
    return find(Opening({ brand: "AURYN" }), predicate)?.props;
  };
  const trigger = () =>
    read((n) => n.props?.["aria-controls"] === "public-explore");
  const leave = (focus = false) =>
    read((n) => n.props?.onPointerLeave).onPointerLeave({
      pointerType: "mouse",
      currentTarget: { querySelector: () => focus },
    });
  const prev = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  try {
    trigger().onPointerEnter({ pointerType: "touch" });
    assert.equal(trigger()["aria-expanded"], false);
    trigger().onClick();
    assert.equal(trigger()["aria-expanded"], true);
    trigger().onClick();
    assert.equal(trigger()["aria-expanded"], false);
    trigger().onPointerEnter({ pointerType: "mouse" });
    assert.equal(trigger()["aria-expanded"], true);
    trigger().onClick();
    assert.equal(
      trigger()["aria-expanded"],
      true,
      "first click should not instantly close the hovered menu",
    );
    leave();
    read((n) => n.props?.id === "public-explore").onPointerEnter();
    await new Promise((resolve) => setTimeout(resolve, 190));
    assert.equal(trigger()["aria-expanded"], true);
    leave(true);
    await new Promise((resolve) => setTimeout(resolve, 190));
    assert.equal(
      trigger()["aria-expanded"],
      true,
      "keyboard focus retains the menu",
    );
    leave();
    await new Promise((resolve) => setTimeout(resolve, 190));
    assert.equal(trigger()["aria-expanded"], false);
  } finally {
    globalThis.window = prev;
  }
});
test("the Pace guide teaches all five stages without a fictional price or recommendation", () => {
  let choice;
  const Public = load({
    ...React,
    useEffect: () => {},
    useCallback: (callback) => callback,
    useRef: (value) => ({ current: value }),
    useState: (initial) => [
      initial === 2 ? (choice ?? initial) : initial,
      (value) => (choice = value),
    ],
  });
  const view = () => {
    const resolve = (n) => {
      if (!n || typeof n !== "object") return [];
      if (
        typeof n.type === "function" &&
        ["ResearchSnapshot", "PaceMethodDial"].includes(n.type.name)
      )
        return resolve(n.type(n.props));
      return [n, ...React.Children.toArray(n.props?.children).flatMap(resolve)];
    };
    return resolve(Public({ brand: "AURYN" }));
  };
  const labels = ["Pause", "Watch", "Start small", "Build", "Deep zone"];
  for (const [i, label] of labels.entries()) {
    const button = view().find(
      (n) => n.props?.["aria-label"] === "P" + i + " · " + label,
    );
    button.props.onClick();
    const result = view();
    assert.equal(
      result.filter((n) => n.props?.["aria-pressed"] === true).length,
      1,
    );
    const message = result.find((n) => n.props?.["aria-live"] === "polite");
    const html = renderToStaticMarkup(message);
    assert.ok(html.includes(label));
    assert.doesNotMatch(html, /\$\d|\d+%/);
  }
});
