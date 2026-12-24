import { experience, PaceInstrument } from "./helpers/integrated-ui.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as icons from "lucide-react";
import { authErrorMessage } from "../lib/auth-navigation.ts";
import {
  themePreference as parseThemePreference,
  resolvedTheme,
} from "../lib/theme-preference.ts";

function load(file, name, bindings) {
  bindings = {
    ContextLink: ({ page, children }) =>
      React.createElement("a", { href: "/" + page }, children),
    experience,
    landing: experience,
    PaceInstrument,
    SUPPORT_EMAIL: "support@auryninvest.com",
    PrivacyChoices: () => null,
    PaceHelp: () => null,
    ...bindings,
  };
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declarations = source.statements.filter((n) =>
    ts.isFunctionDeclaration(n),
  );
  const code = declarations
    .map((n) =>
      n.getText(source).replace("export default ", "").replace("export ", ""),
    )
    .join("\n");
  const js = ts.transpileModule(code, {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return new Function(...Object.keys(bindings), js + `;return ${name};`)(
    ...Object.values(bindings),
  );
}
const Link = ({ children, ...props }) =>
  React.createElement("a", props, children);
const Logo = () => React.createElement("span", null, "AURYN");
const common = {
  React,
  ...Object.fromEntries(
    [
      "ArrowRight",
      "Sun",
      "Moon",
      "Search",
      "FileText",
      "ChartNoAxesCombined",
      "Menu",
      "X",
      "Check",
      "ShieldCheck",
      "Layers3",
      "Scale",
      "PieChart",
    ].map((name) => [name, icons[name]]),
  ),
  Link,
  Logo,
  useEffect: () => {},
  useState: React.useState,
  useRouter: () => ({ replace() {} }),
};
function loadPlaid(hooks = React) {
  const m = { exports: {} };
  const js = ts.transpileModule(
    fs.readFileSync("components/PublicPlaidOpening.tsx", "utf8"),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  new Function("require", "module", "exports", "React", js)(
    (n) =>
      n === "react"
        ? hooks
        : n === "next/link"
          ? { default: Link }
          : n === "lucide-react"
            ? icons
            : { default: experience },
    m,
    m.exports,
    React,
  );
  return m.exports.default;
}
common.PublicPlaidOpening = loadPlaid();
const PublicSample = load(
  "components/PublicLanding.tsx",
  "PublicSample",
  common,
);
function nodes(root, predicate) {
  const found = [];
  function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    if (predicate(node)) found.push(node);
    walk(node.props?.children);
  }
  walk(root);
  return found;
}
const AuthLegalLinks = load("components/AuthLegalLinks.tsx", "AuthLegalLinks", {
  React,
  useState: React.useState,
  useRef: React.useRef,
  useId: React.useId,
});
function accountHarness({
  mode = "login",
  provider = { google: true, x: true },
  auth = {},
} = {}) {
  let index = 0;
  const values = [],
    effects = [],
    persistence = [],
    routes = [];
  const useState = (initial) => {
    const i = index++;
    if (!(i in values))
      values[i] = typeof initial === "function" ? initial() : initial;
    return [
      values[i],
      (next) => {
        values[i] = typeof next === "function" ? next(values[i]) : next;
      },
    ];
  };
  const useEffect = (fn) => effects.push(fn);
  const component = load("components/Session.tsx", "Login", {
    ...common,
    PublicSample,
    AuthLegalLinks,
    useState,
    useEffect,
    authErrorMessage,
    authClient: () => ({ auth }),
    setRememberSession: (value) => persistence.push(value),
    useRouter: () => ({ replace: (path) => routes.push(path) }),
  });
  const render = () => {
    index = 0;
    return component({ initialError: "" });
  };
  render();
  values[4] = mode;
  values[9] = provider;
  return {
    render,
    values,
    effects,
    routes,
    persistence,
    field: (name, value) =>
      nodes(
        render(),
        (n) => n.type === "input" && n.props.name === name,
      )[0].props.onChange({ target: { value } }),
    submit: () =>
      nodes(render(), (n) => n.type === "form")[0].props.onSubmit({
        preventDefault() {},
      }),
  };
}

test("public home leads with the benefit and an account action without fabricated investment claims", () => {
  const PublicLanding = load(
    "components/PublicLanding.tsx",
    "PublicLanding",
    common,
  );
  const html = renderToStaticMarkup(React.createElement(PublicLanding));
  assert.match(html, /<main[^>]*class="mp-public/);
  assert.match(html, /Know what/);
  assert.match(html, /id="how-it-works"/);
  assert.match(html, /href="\/#how-it-works"/);
  assert.doesNotMatch(html, /Our approach/);
  assert.match(html, /you own\./);
  assert.match(html, /href="\/methodology"/);
  assert.match(html, /id="product"/);
  assert.match(html, /id="pace-public"/);
  assert.match(html, /id="use-cases"/);
  assert.match(html, /id="pricing"/);
  assert.doesNotMatch(html, /Explore more research tools|public-route-map/);
  assert.match(html, /auryn-layers\.svg/);
  assert.match(html, /href="\/login\?mode=signup"/);
  const footer = html.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? "";
  assert.match(footer, /Footer navigation/);
  assert.doesNotMatch(footer, /<details|<summary/);

  assert.match(html, /href="\/sample#product-guide"[^>]*>Explore the demo/);
  assert.match(html, /AURYN Accumulation Pace/);
  assert.doesNotMatch(html, /id="investment-demo"/);
  assert.doesNotMatch(html, /class="ap-benefits/);
  assert.match(html, /href="\/portfolio-check"/);
  assert.match(html, /What expectations are in the price/);
  for (const tab of ["Snapshot", "Valuation", "News", "Thesis", "Pace"]) {
    assert.ok(html.includes('href="/research/APP?tab=' + tab + '"'), tab);
  }
  assert.match(
    html,
    /Check the business first, then read the price conditions against your cash and position limits/,
  );
  assert.doesNotMatch(
    html,
    /Three questions before every contribution|public-continuity/,
  );
  for (const title of [
    "Decision Atlas",
    "Scenario engine",
    "Catalyst calendar",
    "Ownership network",
    "Pace simulator",
  ])
    assert.match(html, new RegExp(title));
  assert.match(html, /Live coverage, dates and missing evidence/);
  assert.match(html, /href="\/pricing"/);
  assert.doesNotMatch(
    html,
    /Northstar|Microsoft|Apple Inc|Tesla|NVIDIA|NVDA|MSFT|AAPL|\+\d+(?:\.\d+)?%|\$124|data-demo-form|#\/research/,
  );
});

test("public and account previews explain Pace without fictional company results or an implied recommendation", () => {
  for (const compact of [false, true]) {
    const html = renderToStaticMarkup(
      React.createElement(PublicSample, { compact }),
    );
    assert.match(html, /Illustrative product guide/);
    assert.match(html, /AURYN Accumulation Pace/);
    assert.match(html, /not predicted returns/);
    assert.match(html, /Previous month closing zone · history/);
    assert.match(html, /Current month · forming/);
    assert.doesNotMatch(
      html,
      /Northstar|sample values|Revenue growth|FCF margin|Supportive <strong>7|\$\d|\+\d+(?:\.\d+)?%/,
    );
  }
});

test("public navigation opens accessibly, closes on Escape, and closes after a destination is chosen", () => {
  const states = [false, 0];
  let cursor = 0;
  const PublicOpening = loadPlaid({
    ...React,
    useCallback: (callback) => callback,
    useEffect: () => {},
    useRef: () => ({ current: { focus() {} } }),
    useState: () => {
      const i = cursor++;
      return [states[i], (v) => (states[i] = v)];
    },
  });
  const render = () => {
    cursor = 0;
    return PublicOpening({ brand: "AURYN" });
  };
  const toggle = () =>
    nodes(
      render(),
      (n) =>
        n.type === "button" && n.props["aria-controls"] === "public-explore",
    )[0];
  assert.equal(toggle().props["aria-expanded"], false);
  toggle().props.onClick();
  assert.equal(toggle().props["aria-expanded"], true);
  const navigation = nodes(render(), (n) => n.props.id === "public-explore")[0];
  assert(navigation);
  for (const href of [
    "/research/APP?tab=Options",
    "/#pace-public",
    "/#use-cases",
    "/pricing",
    "/methodology",
    "/overview",
  ])
    assert(
      nodes(navigation, (n) => n.type === Link && n.props.href === href).length,
      `Explore menu retains ${href}`,
    );
  for (const [group, paths] of [
    [
      "Research",
      ["/research/APP?tab=Thesis", "/research/APP?tab=Valuation", "/compare"],
    ],
    ["Portfolio", ["/portfolio", "/watchlist", "/portfolio-check"]],
    ["Markets", ["/options", "/research/APP?tab=News"]],
    ["Guide", ["/#how-it-works", "/sample", "/track-record", "/changelog"]],
  ]) {
    nodes(
      render(),
      (n) => n.type === "button" && n.props.children[0] === group,
    )[0].props.onClick();
    const updated = nodes(render(), (n) => n.props.id === "public-explore")[0];
    for (const href of paths)
      assert.ok(
        nodes(updated, (n) => n.type === Link && n.props.href === href).length,
        group + " " + href,
      );
    assert.match(
      renderToStaticMarkup(updated),
      /Method preview · not live data/,
    );
  }
  nodes(render(), (n) => n.type === "header")[0].props.onKeyDown({
    key: "Escape",
  });
  assert.equal(toggle().props["aria-expanded"], false);
  toggle().props.onClick();
  nodes(
    navigation,
    (n) => n.type === Link && n.props.href === "/pricing",
  )[0].props.onClick();
  assert.equal(toggle().props["aria-expanded"], false);
});

test("account modes keep labelled native fields, reachable submit and real legal/help routes", () => {
  for (const mode of ["login", "signup", "reset"]) {
    const harness = accountHarness({ mode });
    const html = renderToStaticMarkup(harness.render());
    assert.match(html, /<main[^>]*class="mp-auth integrated-auth/);
    assert.match(html, /<form[^>]*class="mp-auth-form"/);
    assert.match(html, /<label[^>]*for="auryn-signin-email"/);
    assert.equal(
      nodes(
        harness.render(),
        (n) => n.type === "input" && n.props.name === "email",
      )[0].props.autoComplete,
      "username",
    );
    assert.match(html, /<button[^>]*type="submit"/);
    assert.equal(
      nodes(
        harness.render(),
        (n) => n.type === "input" && n.props.name === "password",
      ).length,
      mode === "reset" ? 0 : 1,
    );
    assert.match(html, /href="\/terms"/);
    assert.match(html, /href="\/privacy"/);
    assert.match(html, /href="\/help"/);
    assert.doesNotMatch(
      html,
      /data-demo-form|No account will be created|sample password/,
    );
  }
});

test("email sign-in trims email, keeps password intact and opens the account workspace", async () => {
  const calls = [];
  const harness = accountHarness({
    auth: {
      signInWithPassword: async (value) => {
        calls.push(value);
        return { data: { session: { user: { id: "account" } } }, error: null };
      },
    },
  });
  harness.field("email", "  person@example.com  ");
  harness.field("password", " valid password ");
  const remember = nodes(
    harness.render(),
    (n) => n.type === "input" && n.props.type === "checkbox",
  )[0];
  assert.equal(remember.props.checked, true);
  remember.props.onChange({ target: { checked: false } });
  await harness.submit();
  assert.deepEqual(harness.persistence, [false]);
  assert.deepEqual(calls, [
    { email: "person@example.com", password: " valid password " },
  ]);
  assert.deepEqual(harness.routes, ["/overview"]);
});

test("signup submits name metadata to real auth and keeps confirmation feedback with resend available", async () => {
  const calls = [];
  const previous = globalThis.window;
  globalThis.window = { location: { origin: "https://auryn.example" } };
  try {
    const harness = accountHarness({
      mode: "signup",
      auth: {
        signUp: async (value) => {
          calls.push(value);
          return { data: { session: null, user: { id: "new" } }, error: null };
        },
      },
    });
    harness.field("email", "  person@example.com ");
    harness.field("password", "abcdefgh");
    const name = nodes(
      harness.render(),
      (n) => n.type === "input" && n.props.name === "name",
    );
    assert.equal(name.length, 1, "signup offers the approved name field");
    name[0].props.onChange({ target: { value: "  Ada Example  " } });
    await harness.submit();
    assert.deepEqual(calls, [
      {
        email: "person@example.com",
        password: "abcdefgh",
        options: {
          emailRedirectTo: "https://auryn.example/auth/callback",
          data: { full_name: "Ada Example" },
        },
      },
    ]);
    assert.deepEqual(harness.routes, []);
    const html = renderToStaticMarkup(harness.render());
    assert.match(html, /role="status"/);
    assert.match(html, /Resend confirmation email/);
  } finally {
    globalThis.window = previous;
  }
});

test("password reset uses the fixed recovery callback and renders confirmation without redirecting", async () => {
  const calls = [];
  const previous = globalThis.window;
  globalThis.window = { location: { origin: "https://auryn.example" } };
  try {
    const harness = accountHarness({
      mode: "reset",
      auth: {
        resetPasswordForEmail: async (...args) => {
          calls.push(args);
          return { data: {}, error: null };
        },
      },
    });
    harness.field("email", " person@example.com ");
    await harness.submit();
    assert.deepEqual(calls, [
      [
        "person@example.com",
        {
          redirectTo:
            "https://auryn.example/auth/callback?next=/reset-password",
        },
      ],
    ]);
    assert.deepEqual(harness.routes, []);
    assert.match(
      renderToStaticMarkup(harness.render()),
      /Check your email for the password reset link/,
    );
  } finally {
    globalThis.window = previous;
  }
});

test("available OAuth choices call their provider and disabled choices do not send an auth request", async () => {
  const calls = [];
  const previous = globalThis.window;
  globalThis.window = { location: { origin: "https://auryn.example" } };
  try {
    for (const provider of ["google", "x"]) {
      const harness = accountHarness({
        auth: {
          signInWithOAuth: async (value) => {
            calls.push(value);
            return {
              data: { provider, url: "https://auth.example" },
              error: null,
            };
          },
        },
      });
      const button = nodes(
        harness.render(),
        (n) =>
          n.type === "button" &&
          n.props["aria-label"] ===
            `Continue with ${provider === "google" ? "Google" : "X"}`,
      )[0];
      assert(button, "OAuth has an unambiguous accessible name");
      await button.props.onClick();
    }
    assert.deepEqual(
      calls.map((c) => c.provider),
      ["google", "x"],
    );
    assert(
      calls.every(
        (c) => c.options.redirectTo === "https://auryn.example/auth/callback",
      ),
    );
    const disabled = accountHarness({
      provider: { google: false, x: false },
      auth: {
        signInWithOAuth: async () => {
          throw Error("must not call");
        },
      },
    });
    const buttons = nodes(
      disabled.render(),
      (n) =>
        n.type === "button" &&
        n.props["aria-label"]?.startsWith("Continue with"),
    );
    assert.equal(buttons.length, 2);
    assert(buttons.every((b) => b.props.disabled));
  } finally {
    globalThis.window = previous;
  }
});

test("recovery keeps both password fields and blocks mismatched passwords before contacting auth", async () => {
  let index = 0;
  const values = ["", "", false, "", true, false, "person@example.com", false],
    calls = [];
  const useState = (initial) => {
    const i = index++;
    if (!(i in values)) values[i] = initial;
    return [
      values[i],
      (next) => {
        values[i] = next;
      },
    ];
  };
  const Recovery = load("components/PasswordRecovery.tsx", "PasswordRecovery", {
    ...common,
    PublicSample,
    useState,
    authClient: () => ({
      auth: {
        updateUser: async (data) => {
          calls.push(data);
          return { data: { user: {} }, error: null };
        },
      },
    }),
  });
  const render = () => {
    index = 0;
    return Recovery();
  };
  const inputs = nodes(render(), (n) => n.type === "input");
  assert.equal(inputs.length, 2);
  assert(
    inputs.every(
      (n) => n.props.autoComplete === "new-password" && n.props.minLength === 8,
    ),
  );
  inputs[0].props.onChange({ target: { value: "abcdefgh" } });
  inputs[1].props.onChange({ target: { value: "different" } });
  await nodes(render(), (n) => n.type === "form")[0].props.onSubmit({
    preventDefault() {},
  });
  assert.deepEqual(calls, []);
  assert.match(renderToStaticMarkup(render()), /passwords do not match/);
  assert.match(renderToStaticMarkup(render()), /class="mp-auth/);
});

test("linked reset mode selects recovery without exposing account credentials in the URL", () => {
  const previous = globalThis.window;
  globalThis.window = { location: { search: "?mode=reset" } };
  try {
    const harness = accountHarness();
    harness.effects[0]();
    assert.equal(
      nodes(
        harness.render(),
        (node) => node.type === "input" && node.props.name === "password",
      ).length,
      0,
    );
    assert.match(renderToStaticMarkup(harness.render()), /Send reset link/);
  } finally {
    globalThis.window = previous;
  }
});

test("confirmation resend preserves the callback and suppresses a second request during cooldown", async () => {
  const previous = globalThis.window;
  globalThis.window = { location: { origin: "https://auryn.example" } };
  try {
    const calls = [];
    const harness = accountHarness({
      mode: "signup",
      auth: {
        resend: async (value) => {
          calls.push(value);
          return { data: { user: {}, session: null }, error: null };
        },
      },
    });
    harness.field("email", " person@example.com ");
    harness.values[6] = "Confirm your email";
    const resend = () =>
      nodes(
        harness.render(),
        (node) =>
          node.type === "button" &&
          node.props.className?.includes("mp-resend-button"),
      )[0];
    resend().props.onClick();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(resend().props.disabled, true);
    resend().props.onClick();
    await Promise.resolve();
    assert.deepEqual(calls, [
      {
        type: "signup",
        email: "person@example.com",
        options: { emailRedirectTo: "https://auryn.example/auth/callback" },
      },
    ]);
  } finally {
    globalThis.window = previous;
  }
});

test("password recovery verifies its account, saves through the recovery endpoint and never auto-redirects", async () => {
  for (const expired of [false, true]) {
    let index = 0;
    const states = [],
      effects = [],
      calls = [];
    const Recovery = load(
      "components/PasswordRecovery.tsx",
      "PasswordRecovery",
      {
        ...common,
        PublicSample,
        useState: (initial) => {
          const i = index++;
          if (!(i in states)) states[i] = initial;
          return [
            states[i],
            (next) => {
              states[i] = next;
            },
          ];
        },
        useEffect: (fn) => {
          if (!effects.length) effects.push(fn);
        },
        fetch: async (path, options) => {
          calls.push([path, options.method || "GET"]);
          return {
            ok: !expired,
            json: async () =>
              expired
                ? { error: "Expired" }
                : options.method === "POST"
                  ? { ok: true }
                  : { email: "verified@example.com" },
          };
        },
      },
    );
    const render = () => {
      index = 0;
      return Recovery();
    };
    render();
    effects[0]();
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (expired) {
      assert.equal(nodes(render(), (n) => n.type === "form").length, 0);
      assert.match(renderToStaticMarkup(render()), /Request a new reset link/);
      assert.equal(calls.length, 1);
      continue;
    }
    assert.match(renderToStaticMarkup(render()), /verified@example.com/);
    nodes(render(), (n) => n.type === "input").forEach((n) =>
      n.props.onChange({ target: { value: "new passphrase" } }),
    );
    await nodes(render(), (n) => n.type === "form")[0].props.onSubmit({
      preventDefault() {},
    });
    assert.deepEqual(calls, [
      ["/api/auth/recovery", "GET"],
      ["/api/auth/recovery", "POST"],
    ]);
    assert.match(renderToStaticMarkup(render()), /Your password was updated/);
    assert.equal(nodes(render(), (n) => n.type === "form").length, 0);
  }
});

function preferencesHarness() {
  let index = 0;
  let effectIndex = 0;
  const states = [],
    effects = [],
    dependencies = [];
  const useState = (initial) => {
    const slot = index++;
    if (!(slot in states))
      states[slot] = typeof initial === "function" ? initial() : initial;
    return [
      states[slot],
      (next) => {
        states[slot] = typeof next === "function" ? next(states[slot]) : next;
      },
    ];
  };
  const useEffect = (effect, deps) => {
    const slot = effectIndex++;
    if (
      !dependencies[slot] ||
      deps.some((value, i) => !Object.is(value, dependencies[slot][i]))
    ) {
      dependencies[slot] = deps;
      effects.push(effect);
    }
  };
  const Provider = load("components/Session.tsx", "StoreProvider", {
    React,
    useState,
    useEffect,
    useMemo: (fn) => fn(),
    useRef: (value) => ({ current: value }),
    useCallback: (fn) => fn,
    parseThemePreference,
    resolvedTheme,
    Context: { Provider: "account-context" },
  });
  const demo = { research: {}, workspace: {} };
  const render = () => {
    index = 0;
    effectIndex = 0;
    return Provider({ children: null, owner: "preview", demo }).props.value;
  };
  const flush = () => {
    const pending = effects.splice(0);
    pending.forEach((effect) => effect());
  };
  return { render, flush };
}

test("saved appearance preferences hydrate from matching markup without overwriting the boot palette or storage", () => {
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
  };
  try {
    delete globalThis.window;
    const server = preferencesHarness().render();
    const stored = new Map([
      ["auryn-product-theme", "dark"],
      ["auryn-product-text", "large"],
      ["auryn-product-motion", "reduce"],
    ]);
    const writes = [],
      mutations = [];
    const dataset = new Proxy(
      { theme: "dark", textSize: "large", motion: "reduce" },
      {
        set(target, key, value) {
          mutations.push([key, value]);
          target[key] = value;
          return true;
        },
      },
    );
    globalThis.window = {
      matchMedia: () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
      }),
    };
    globalThis.localStorage = {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => {
        writes.push([key, value]);
        stored.set(key, value);
      },
    };
    globalThis.document = {
      documentElement: { dataset },
      querySelectorAll: () => [],
    };
    const client = preferencesHarness();
    const initial = client.render();
    const preferenceValues = (value) => [
      value.themePreference,
      value.textSize,
      value.reduceMotion,
    ];
    assert.deepEqual(
      preferenceValues(initial),
      preferenceValues(server),
      "server and first client render must select identical controls",
    );
    client.flush();
    assert.deepEqual(
      mutations,
      [],
      "mount must not temporarily apply default appearance over the boot script",
    );
    const hydrated = client.render();
    client.flush();
    assert.deepEqual(preferenceValues(hydrated), ["dark", "large", true]);
    assert.deepEqual(
      { ...dataset },
      { theme: "dark", textSize: "large", motion: "reduce" },
    );
    assert.deepEqual(
      writes,
      [],
      "hydration must never persist default preferences",
    );
    assert(
      !mutations.some(([key, value]) => key === "theme" && value === "light"),
    );
    hydrated.setTheme("system");
    client.render();
    client.flush();
    assert.equal(dataset.theme, "light");
    assert.deepEqual(writes, [["auryn-product-theme", "system"]]);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});

test("investment demo switches by click and keyboard while keeping sample context explicit", () => {
  let step = 0;
  const Demo = load("components/PublicLanding.tsx", "InvestmentDemo", {
    ...common,
    useState: () => [
      step,
      (next) => {
        step = next;
      },
    ],
  });
  const render = () => Demo();
  const tabs = () => nodes(render(), (n) => n.props?.role === "tab");
  assert.equal(tabs()[0].props["aria-selected"], true);
  tabs()[1].props.onClick();
  assert.equal(tabs()[1].props["aria-selected"], true);
  assert.match(
    renderToStaticMarkup(render()),
    /Illustrative scenarios, not price targets/,
  );
  let focused = -1;
  tabs()[1].props.onKeyDown({
    key: "ArrowRight",
    preventDefault() {},
    currentTarget: {
      parentElement: {
        querySelectorAll: () =>
          [0, 1, 2].map((i) => ({
            focus: () => {
              focused = i;
            },
          })),
      },
    },
  });
  assert.equal(step, 2);
  assert.equal(focused, 2);
  assert.equal(
    nodes(render(), (n) => n.type === PaceInstrument)[0].props.publicGuide,
    true,
  );
  tabs()[2].props.onKeyDown({
    key: "Home",
    preventDefault() {},
    currentTarget: {},
  });
  assert.equal(step, 0);
  assert.match(
    renderToStaticMarkup(render()),
    /Research framework · illustrative guide/,
  );
});

test("help and methodology show their publication date without internal release identifiers", async () => {
  const { documents, legalConfiguration } = await import(
    "../lib/legal-content.ts"
  );
  const LegalDocument = load("components/LegalDocument.tsx", "LegalDocument", {
    ...common,
    ...Object.fromEntries(
      [
        "Search",
        "Compass",
        "ChartNoAxesCombined",
        "Wallet",
        "Layers3",
        "Mail",
      ].map((name) => [name, icons[name]]),
    ),
    documents,
    legalConfiguration,
    styles: { document: "legal-document-owned" },
    PublicHomeLink: ({ children, ...props }) =>
      React.createElement("a", { ...props, href: "/" }, children),
    DocumentBack: () => null,
  });
  for (const id of ["help", "methodology", "terms", "privacy"]) {
    const html = renderToStaticMarkup(
      React.createElement(LegalDocument, { id }),
    );
    if (id === "privacy") {
      for (const detail of [
        "OpenAI",
        "SentiSense",
        "Apple Push Notification service",
        "Resend",
        "lock screen",
        "disconnect a device",
      ]) {
        assert.ok(html.includes(detail), detail);
      }
    }
    assert.match(html, /Updated December 21, 2026/);
    assert.match(html, /data-document-version="auryn-20261221"/);
    const visible = html.replace(/<[^>]*>/g, " ");
    assert.doesNotMatch(
      visible,
      /auryn-20261221|continuation-20261104|evidence-lenses-v1|lib\/decision-research/,
    );
  }
});

test("reference product tour switches all five lenses and links to their real research sections", () => {
  let active = 0;
  const Tour = load("components/PublicLanding.tsx", "ReferenceProductTour", {
    ...common,
    useState: () => [
      active,
      (next) => {
        active = next;
      },
    ],
  });
  const expected = ["Snapshot", "Valuation", "News", "Thesis", "Pace"];
  for (let index = 0; index < expected.length; index++) {
    const buttons = nodes(Tour(), (n) => n.props?.role === "tab");
    buttons[index].props.onClick();
    const panels = nodes(Tour(), (n) => n.props?.role === "tabpanel");
    assert.equal(panels.filter((n) => !n.props.hidden).length, 1);
    assert.equal(panels[index].props.hidden, false);
    assert(
      nodes(
        panels[index],
        (n) =>
          n.type === Link &&
          n.props.href === `/research/APP?tab=${expected[index]}`,
      ).length,
    );
  }
  const tablist = nodes(Tour(), (n) => n.props?.role === "tablist")[0];
  assert.equal(tablist.props["aria-orientation"], "vertical");
  function press(key, next) {
    let prevented = false;
    let focused = null;
    const buttons = nodes(Tour(), (n) => n.props?.role === "tab");
    const before = active;
    buttons[before].props.onKeyDown({
      key,
      preventDefault: () => {
        prevented = true;
      },
      currentTarget: {
        parentElement: {
          querySelectorAll: () =>
            buttons.map((_, index) => ({
              focus: () => {
                focused = index;
              },
            })),
        },
      },
    });
    assert.equal(active, next ?? before, key);
    assert.equal(prevented, next !== null, key);
    assert.equal(focused, next, key);
    assert.deepEqual(
      nodes(Tour(), (n) => n.props?.role === "tab").map(
        (tab) => tab.props.tabIndex,
      ),
      expected.map((_, index) => (index === active ? 0 : -1)),
    );
  }
  press("ArrowDown", 0);
  press("ArrowUp", 4);
  press("Home", 0);
  press("ArrowDown", 1);
  press("End", 4);
  press("ArrowRight", null);
});

test("each public research lens has a labeled explanatory diagram without invented market scores", () => {
  const Diagram = load(
    "components/PublicLanding.tsx",
    "ResearchDiagram",
    common,
  );
  for (let lens = 0; lens < 5; lens++) {
    const html = renderToStaticMarkup(React.createElement(Diagram, { lens }));
    assert.match(html, /role="img"/);
    assert.match(html, /Framework illustration/);
    assert.doesNotMatch(html, /\$\d|\d+%|APP entered|BUILD IN STAGES/);
  }
});
