import { ArrowUpRight } from "lucide-react";
import { screenerRows } from "./helpers/screener-rows.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
test("stock screener separates condition editor from applied results and exposes explicit units", () => {
  const s = fs.readFileSync("components/StockScreener.tsx", "utf8");
  assert.match(s, /Filters changed/);
  assert.match(s, /Condition 1/);
  assert.match(s, /Value ·/);
  assert.match(s, /ui\.form/);
  assert.match(s, /ui\.results/);
});
test("stock screening preserves signed price observations without coloring analyst forecast as fact", () => {
  const s = fs.readFileSync("components/StockScreener.tsx", "utf8");
  assert.match(s, /data-direction=\{direction\(r.changePercent\)\}/);
  assert.match(s, /data-direction=\{direction\(r.return1Y\)\}/);
  assert.doesNotMatch(
    s,
    /data-direction=\{direction\(r.analystTargetUpsidePct\)\}/,
  );
});

test("rendered edited filter keeps original applied results and factual signed colors", async () => {
  const React = await import("react"),
    { renderToStaticMarkup } = await import("react-dom/server");
  const result = {
    withheld: [],
    matched: 1,
    limit: 100,
    source: "fixture",
    retrievedAt: "2026-11-18",
    screen: { field: "MARKET_CAP", op: "GTE", value: 1 },
    results: [
      {
        ticker: "TEST",
        currentPrice: 20,
        priceAsOf: null,
        changePercent: -2,
        marketCap: 100,
        analystCount: null,
        analystTargetUpsidePct: 5,
        return1Y: 10,
        volatility30D: null,
      },
    ],
  };
  const states = [
    "MARKET_CAP",
    "GTE",
    "2",
    result,
    false,
    "",
    0,
    false,
    "ANALYST_COUNT",
    "GTE",
    "",
    "",
  ];
  const View = await loadScreener(states);
  const html = renderToStaticMarkup(React.createElement(View));
  assert.match(
    html,
    /0 positive, 1 negative, 0 unchanged, 0 not supplied among returned stocks/,
  );
  assert.match(html, /Observed day change comparisons/);
  assert.match(html, /aria-label="Screen coverage and sorting"/);
  assert.doesNotMatch(html, /Each tracked stock must/);
  assert.match(html, /not market-wide breadth/);
  assert.match(html, /left:0%;width:50%/);
  assert.match(html, /Filters changed/);
  assert.match(html, /Applied: Market capitalization \(USD\).*1/);
  assert.match(html, /data-direction="down">-2%/);
  assert.match(html, /data-direction="up">10%/);
  assert.match(html, /Condition 1/);
  assert.match(html, /Time not supplied/);
  assert.match(html, /href="\/research\/TEST"/);
});

async function loadScreener(states, api) {
  const React = await import("react"),
    ts = await import("typescript"),
    fields = await import("../lib/stock-screener.ts"),
    time = await import("../lib/market-time.ts");
  let i = 0;
  const js = ts.default.transpileModule(
    fs.readFileSync("components/StockScreener.tsx", "utf8"),
    {
      compilerOptions: {
        jsx: ts.default.JsxEmit.React,
        module: ts.default.ModuleKind.CommonJS,
        target: ts.default.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const out = {};
  new Function("require", "exports", "React", js)(
    (name) =>
      name === "@/lib/client"
        ? { api }
        : name === "lucide-react"
          ? { ArrowUpRight }
          : name === "./Ui"
            ? {
                Help: ({ label }) =>
                  React.createElement("button", { "aria-label": label }),
              }
            : name === "@/lib/market-time"
              ? time
              : name === "./ScreenerRows"
                ? screenerRows
                : name === "react"
                  ? {
                      useState: (initial) => [
                        i < states.length ? states[i++] : initial,
                        () => {},
                      ],
                    }
                  : name === "next/link"
                    ? {
                        default: ({ children, ...props }) =>
                          React.createElement("a", props, children),
                      }
                    : name === "next/dynamic"
                      ? { default: () => () => null }
                      : name.endsWith(".css")
                        ? { default: new Proxy({}, { get: (_, key) => key }) }
                        : name.includes("stock-screener")
                          ? fields
                          : {},
    out,
    React,
  );

  return out.default;
}

test("quick screens submit only the chosen condition once, and preview stays offline", async () => {
  const requests = [];
  const View = await loadScreener([], async (path, body) =>
    requests.push({ path, body }),
  );
  function buttons(element) {
    if (!element || typeof element !== "object") return [];
    if (Array.isArray(element)) return element.flatMap(buttons);
    if (
      element.type === "button" &&
      element.props["aria-pressed"] !== undefined
    )
      return [element];
    return buttons(element.props?.children);
  }
  const quick = buttons(View({}));
  assert.equal(quick.length, 4);
  assert.equal(requests.length, 0);
  for (const button of buttons(View({ preview: true }))) button.props.onClick();
  assert.equal(requests.length, 0);
  for (const button of quick) button.props.onClick();
  assert.deepEqual(
    requests,
    [
      { field: "MARKET_CAP", op: "GTE", value: 10000000000 },
      { field: "ANALYST_COUNT", op: "GTE", value: 10 },
      { field: "VOLATILITY_30D", op: "LTE", value: 25 },
      { field: "RETURN_1Y", op: "GTE", value: 10 },
    ].map((body) => ({ path: "stock-screener", body })),
  );
});
