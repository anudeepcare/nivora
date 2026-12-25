import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as format from "../lib/format.ts";
import { quoteHealth } from "../lib/quote-health.ts";
import { watchMarketDay } from "../lib/today-market-clock.ts";
import { todayNarrative } from "../lib/today-narrative.ts";
import { dailyPerspective, homeBrief } from "../lib/home-brief.ts";
import {
  groupMarketEvents,
  marketDay,
  earningsEventState,
  homeFeedReadiness,
  relevantHoldingHeadlines,
} from "../lib/home-feed.ts";
const empty = () => null;
const Link = ({ children, ...props }) =>
  React.createElement("a", props, children);
function load(name, bindings) {
  bindings = {
    useEffect: React.useEffect,
    useState: React.useState,
    useSearchParams: () => new URLSearchParams(),
    watchMarketDay,
    Lightbulb: empty,
    useResource: () => ({ data: null, loading: false }),
    quoteHealth,
    todayNarrative,
    dailyPerspective,
    useAccess: () => ({
      access: { admitted: true, features: { news: false } },
    }),
    TodayMacroWatch: () => null,
    SectionIcon: () => null,
    ResearchInbox: () => null,
    ContributionCompare: () =>
      React.createElement(
        "section",
        { "aria-label": "Compare your next contribution" },
        "Compare companies",
      ),
    HomeMarketCards: () => null,
    EditionChart: () => null,
    HomeQuarterHighlights: () => null,
    OpportunityMap: () => null,
    HomeRadar: () => null,
    PortfolioDay: () => null,
    SearchIcon: () => null,
    ...bindings,
  };
  bindings = {
    homeStyles: { home: "home" },
    edition: new Proxy({}, { get: (_, key) => key }),
    homeQuarterHighlights: () => [],
    BookOpen: empty,
    CalendarDays: empty,
    ArrowLeft: empty,
    ArrowLeftRight: empty,
    ChartNoAxesCombined: empty,
    ChevronLeft: empty,
    ChevronRight: empty,
    LayoutGrid: empty,
    UsersRound: empty,
    SlidersHorizontal: empty,
    Radar: empty,
    Layers3: empty,
    observeResearchRail: () => {},
    cockpit: { library: "library" },
    styles: new Proxy({}, { get: (_, k) => k }),
    Link,
    ArrowUpRight: () => null,
    Search: () =>
      React.createElement("input", { "aria-label": "Company search" }),
    ResearchLens: () => React.createElement("aside", null, "Research lens"),
    ...bindings,
  };
  bindings = { PaceHelp: () => null, ...bindings };
  if (name === "HomeOverview") {
    bindings.EarningsNumbers = load("EarningsNumbers", {});
  }
  const file =
    name === "TodaySequence"
      ? "components/TodaySequence.tsx"
      : name === "ResearchHome"
        ? "components/ResearchHomePage.tsx"
        : "components/HomeWorkspace.tsx";
  const ast = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declaration = ast.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === name,
  );
  const code = ts.transpileModule(
    declaration.getText(ast).replace(/^export default /, ""),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  return new Function(
    "React",
    ...Object.keys(bindings),
    `${code};return ${name};`,
  )(React, ...Object.values(bindings));
}
test("Home company rows always show when their displayed quote was observed", () => {
  const HomeCompany = load("HomeCompany", {
    Link,
    SecurityLogo: empty,
    CompanySparkline: empty,
    researchLink: (symbol) => `/research/${symbol}`,
    ...format,
  });
  const html = renderToStaticMarkup(
    React.createElement(HomeCompany, {
      symbol: "NOW",
      prefix: "",
      row: {
        company: { name: "ServiceNow" },
        quote: {
          price: 100,
          changePct: 5,
          currency: "USD",
          asOf: "2020-01-03T21:00:00Z",
        },
      },
    }),
  );
  assert.match(html, /datetime="2020-01-03T21:00:00Z"/i);
  assert.match(html, /2020/);
});

test("Watchlist-only Home avoids an irrelevant zero-value portfolio summary", () => {
  const symbols = Array.from({ length: 34 }, (_, index) => `STK${index}`);
  let requested, radarProps;
  const loaded = { company: { symbol: symbols[0] } };
  const Home = load("HomeOverview", {
    useState: (initial) => [initial === null ? "radar" : initial, () => {}],
    HomeRadar: (props) => {
      radarProps = props;
      return null;
    },
    useWorkspaceData: () => ({
      research: (symbol) => (symbol === symbols[0] ? loaded : undefined),
      workspace: {
        positions: [],
        watchlist: symbols.map((symbol) => ({ symbol })),
      },
      quotes: { data: {} },
      model: { allocations: [] },
      prefix: "",
      pace: () => null,
    }),
    useHomeFeed: (stocks) => {
      requested = stocks;
      return {
        data: {
          events: [],
          news: [],
          issues: [],
          followed: 34,
          newsFollowed: 34,
          retrievedAt: "",
          eventsReady: true,
          newsReady: true,
        },
        loading: false,
        error: "",
        refresh: empty,
      };
    },
    homeFeedReadiness,
    homeBrief,
    groupMarketEvents,
    marketDay,
    earningsEventState,
    relevantHoldingHeadlines,
    researchLink: (symbol) => `/research/${symbol}`,
    ...format,
    Link,
    Heading: empty,
    SectionHead: empty,
    Coverage: empty,
    Notice: empty,
    WealthStrip: () =>
      React.createElement(
        "section",
        { "aria-label": "Portfolio summary" },
        "$0",
      ),
    HomeCompany: empty,
    Empty: empty,
    ArrowUpRight: empty,
    CalendarDays: empty,
    ArrowLeft: empty,
    ArrowLeftRight: empty,
    ChartNoAxesCombined: empty,
    ChevronLeft: empty,
    ChevronRight: empty,
    LayoutGrid: empty,
    UsersRound: empty,
    FileText: empty,
    RefreshCw: empty,
    Wallet: empty,
    Bookmark: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Home));
  assert.deepEqual(requested, symbols);
  assert.match(html, /Compare your next contribution/);
  assert.deepEqual(radarProps.research, [loaded]);
  assert.equal(radarProps.asOf, marketDay(new Date()));
  assert.match(radarProps.asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.doesNotMatch(
    html,
    /aria-label="Portfolio summary"|home-next-step|Featured earnings/,
  );
});

test("New account Home has research tools without empty personal feeds", () => {
  const symbols = [];
  let requested;
  const Home = load("HomeOverview", {
    useWorkspaceData: () => ({
      research: () => undefined,
      workspace: {
        positions: [],
        watchlist: symbols.map((symbol) => ({ symbol })),
      },
      quotes: { data: {} },
      model: { allocations: [] },
      prefix: "",
      pace: () => null,
    }),
    useHomeFeed: (stocks) => {
      requested = stocks;
      return {
        data: {
          events: [],
          news: [],
          issues: [],
          followed: 34,
          newsFollowed: 34,
          retrievedAt: "",
          eventsReady: true,
          newsReady: true,
        },
        loading: false,
        error: "",
        refresh: empty,
      };
    },
    homeFeedReadiness,
    homeBrief,
    groupMarketEvents,
    marketDay,
    earningsEventState,
    relevantHoldingHeadlines,
    researchLink: (symbol) => `/research/${symbol}`,
    ...format,
    Link,
    Heading: empty,
    SectionHead: empty,
    Coverage: empty,
    Notice: empty,
    WealthStrip: () =>
      React.createElement(
        "section",
        { "aria-label": "Portfolio summary" },
        "$0",
      ),
    HomeCompany: empty,
    Empty: empty,
    ArrowUpRight: empty,
    CalendarDays: empty,
    ArrowLeft: empty,
    ArrowLeftRight: empty,
    ChartNoAxesCombined: empty,
    ChevronLeft: empty,
    ChevronRight: empty,
    LayoutGrid: empty,
    UsersRound: empty,
    FileText: empty,
    RefreshCw: empty,
    Wallet: empty,
    Bookmark: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Home));
  assert.deepEqual(requested, symbols);
  assert.doesNotMatch(
    html,
    /aria-label="Portfolio summary"|Company earnings and events|What changed/,
  );
  assert.doesNotMatch(html, /Research a company|Begin with the evidence/);
  assert.match(html, /Build this month’s research plan/);
});

test("Home does not scan or present a second Pace workspace", () => {
  let scope;
  let options;
  const Home = load("HomeOverview", {
    useWorkspaceData: (scopeArg, optionsArg) => {
      scope = scopeArg;
      options = optionsArg;
      return {
        research: () => undefined,
        workspace: { positions: [], watchlist: [{ symbol: "MSFT" }] },
        quotes: { data: {} },
        model: { allocations: [] },
        prefix: "",
      };
    },
    useHomeFeed: () => ({
      data: {
        events: [],
        news: [],
        issues: [],
        followed: 1,
        newsFollowed: 1,
        retrievedAt: "",
        eventsReady: true,
        newsReady: true,
      },
      loading: false,
      error: "",
      refresh: empty,
    }),
    homeFeedReadiness,
    homeBrief,
    groupMarketEvents,
    marketDay,
    earningsEventState,
    relevantHoldingHeadlines,
    researchLink: (symbol) => "/research/" + symbol,
    ...format,
    Link,
    Heading: empty,
    SectionHead: empty,
    Coverage: empty,
    Notice: empty,
    WealthStrip: empty,
    HomeCompany: empty,
    Empty: empty,
    ArrowUpRight: empty,
    CalendarDays: empty,
    ArrowLeft: empty,
    ArrowLeftRight: empty,
    ChartNoAxesCombined: empty,
    ChevronLeft: empty,
    ChevronRight: empty,
    LayoutGrid: empty,
    UsersRound: empty,
    FileText: empty,
    RefreshCw: empty,
    Wallet: empty,
    Bookmark: empty,
    Activity: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Home));
  assert.equal(scope, "all");
  assert.deepEqual(options, { scanPace: false });
  assert.doesNotMatch(
    html,
    /Accumulation opportunities|Refresh Pace|Research question/,
  );
  assert.match(html, /<aside[^>]*aria-label="Auryn thought"/);
  assert.match(html, /Market radar/);
  assert.doesNotMatch(html, /<details[^>]*\bopen(?:=""|>)/);
});

test("Home earnings preserves zero and negative actuals, estimates and pending releases", () => {
  const EarningsNumbers = load("EarningsNumbers", {});
  for (const actual of [0, -0.25, 2.5]) {
    const html = renderToStaticMarkup(
      React.createElement(EarningsNumbers, {
        event: {
          symbol: "TEST",
          kind: "Earnings",
          date: "2026-11-04",
          actual,
          estimate: 0.3,
        },
        today: "2026-11-05",
      }),
    );
    assert.ok(html.includes(actual.toFixed(2)));
    assert.match(html, /Estimate.*0\.30/);
  }
  const pending = renderToStaticMarkup(
    React.createElement(EarningsNumbers, {
      event: {
        symbol: "TEST",
        kind: "Earnings",
        date: "2026-11-06",
        actual: 12,
        estimate: 0,
      },
      today: "2026-11-05",
    }),
  );
  assert.doesNotMatch(pending, /EPS reported|Pending/);
  assert.match(pending, /Estimate.*0\.00/);
  assert.doesNotMatch(pending, /12\.00/);
});

test("Research chart pages keep every saved company reachable with four bounded charts and clamp after deletions", () => {
  const symbols = Array.from({ length: 9 }, (_, i) => `STK${i}`);
  for (const [page, expected, previousDisabled, nextDisabled] of [
    [0, symbols.slice(0, 4), true, false],
    [1, symbols.slice(4, 8), false, false],
    [99, symbols.slice(8), false, true],
  ]) {
    let cards;
    const View = load("ResearchHome", {
      exports: {},
      useProduct: () => ({
        workspace: {
          watchlist: symbols.map((symbol) => ({ symbol })),
          positions: [],
        },
      }),
      useWorkspaceQuotes: () => ({ data: {}, error: "" }),
      useState: () => [page, () => {}],
      HomeMarketCards: (props) => {
        cards = props;
        return React.createElement("section", null, props.symbols.join(","));
      },
      Heading: empty,
      Notice: empty,
      Empty: empty,
      homeStyles: { research: "research", researchPaging: "paging" },
    });
    const html = renderToStaticMarkup(React.createElement(View));
    assert.deepEqual(cards.symbols, expected);
    assert.equal(cards.total, 9);
    for (const view of ["charts", "heatmap", "earnings", "investors"])
      assert.ok(html.includes('href="/research?view=' + view + '"'));
    for (const name of [
      "Compare companies",
      "Previous chart page",
      "Next chart page",
      "All companies list",
      "Price charts",
    ])
      assert.ok(html.includes('aria-label="' + name + '"'));
    assert.equal(cards.context, "research");
    assert.equal(cards.prefix, "");
    assert.equal(
      /<button(?=[^>]*aria-label="Previous chart page")(?=[^>]*disabled="")/.test(
        html,
      ),
      previousDisabled,
    );
    assert.equal(
      /<button(?=[^>]*aria-label="Next chart page")(?=[^>]*disabled="")/.test(
        html,
      ),
      nextDisabled,
    );
  }
});

test("expanded Home headlines retain the same logo, timestamp and article layout", () => {
  const news = Array.from({ length: 9 }, (_, i) => ({
    symbol: "MSFT",
    date: new Date(Date.now() - 3600000).toISOString(),
    title: i === 0 ? "Microsoft files its 10-Q" : `Company update ${i}`,
    url: `https://example.com/story/${i}`,
  }));
  const Home = load("HomeOverview", {
    useWorkspaceData: () => ({
      research: () => undefined,
      workspace: { positions: [], watchlist: [{ symbol: "MSFT" }] },
      quotes: { data: {} },
      model: { allocations: [] },
      prefix: "",
      pace: () => null,
    }),
    useHomeFeed: () => ({
      data: {
        news,
        events: [],
        issues: [],
        followed: 1,
        newsFollowed: 1,
        retrievedAt: new Date().toISOString(),
        eventsReady: true,
        newsReady: true,
      },
      loading: false,
      error: "",
      refresh: empty,
    }),
    homeFeedReadiness,
    homeBrief,
    groupMarketEvents,
    marketDay,
    earningsEventState,
    relevantHoldingHeadlines: (items) => items,
    researchLink: (symbol) => `/research/${symbol}`,
    ...format,
    Link,
    SecurityLogo: ({ symbol }) =>
      React.createElement("i", { "data-logo": symbol }),
    Heading: empty,
    SectionHead: empty,
    Coverage: empty,
    Notice: empty,
    HomeCompany: empty,
    Empty: empty,
    ArrowUpRight: empty,
    CalendarDays: empty,
    ArrowLeft: empty,
    ArrowLeftRight: empty,
    ChartNoAxesCombined: empty,
    ChevronLeft: empty,
    ChevronRight: empty,
    LayoutGrid: empty,
    UsersRound: empty,
    FileText: empty,
    RefreshCw: empty,
    Bookmark: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Home));
  if (process.env.AURYN_HOME_NEWS_FIXTURE)
    fs.writeFileSync(process.env.AURYN_HOME_NEWS_FIXTURE, html);
  const expanded =
    html.match(
      /<div id="additional-news"[^>]*>[\s\S]*?<\/article><\/div>/,
    )?.[0] ?? "";
  assert.match(html, /aria-expanded="false" aria-controls="additional-news"/);
  assert.match(expanded, /hidden=""/);
  assert.doesNotMatch(html, /Show fewer updates/);
  assert.match(expanded, /class="newsList"/);
  assert.equal((expanded.match(/class="newsMeta"/g) || []).length, 5);
  assert.equal((expanded.match(/class="newsLink"/g) || []).length, 5);
  assert.equal((expanded.match(/data-logo="MSFT"/g) || []).length, 5);
  assert.equal((expanded.match(/<time /g) || []).length, 5);
  assert.equal((html.match(/class="newsLink"/g) || []).length, 8);
  assert.equal(
    (html.match(/https:\/\/example\.com\/story\/0"/g) || []).length,
    1,
  );
  assert.match(
    html,
    /aria-label="Today’s story"[\s\S]*href="https:\/\/example\.com\/story\/0"/,
  );
});

test("daily briefing reuses followed benchmarks, labels the reported session and withholds future prices", () => {
  const requests = [];
  const quote = (changePct, asOf) => ({
    price: 400,
    changePct,
    asOf,
    currency: "USD",
    session: "Closed",
    source: "Fixture",
    stale: true,
  });
  const Home = load("HomeOverview", {
    useResource(key) {
      requests.push(key);
      return { data: { QQQ: { quote: quote(-5, "2099-01-01") } } };
    },
    useWorkspaceData: () => ({
      research: empty,
      workspace: { positions: [], watchlist: [{ symbol: "SPY" }] },
      quotes: { data: { SPY: { quote: quote(1.55, "2026-11-18") } } },
      model: { allocations: [] },
      prefix: "",
      pace: empty,
    }),
    useHomeFeed: () => ({ data: null, loading: false, error: "" }),
    homeBrief,
    homeFeedReadiness,
    groupMarketEvents,
    marketDay,
    earningsEventState,
    relevantHoldingHeadlines,
    researchLink: (symbol) => `/research/${symbol}`,
    ...format,
    Heading: empty,
    SectionHead: empty,
    Coverage: empty,
    Notice: empty,
    RefreshCw: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Home));
  assert.deepEqual(requests, ["quotes?symbols=QQQ%2CSPY&sessions=1", null]);
  assert.match(html, /SPY<\/a>[\s\S]*data-direction="up">\+1.6%/);
  assert.match(
    html,
    /data-freshness="older" title="Closed">Older quote<\/span><time dateTime="2026-11-18"/,
  );
  assert.match(html, /QQQ<\/a>[\s\S]*Quote unavailable/);
  assert.doesNotMatch(html, /2099|-5\.0%/);
  assert.match(html, new RegExp(`<time dateTime="${marketDay(new Date())}"`));
  assert.doesNotMatch(
    html,
    /aria-label="Today’s story"|Start with what you can verify/,
  );
});

test("new users get scoped market context while preview or unentitled sessions never request it", () => {
  for (const [admitted, news, sampleOnly, enabled] of [
    [true, true, false, true],
    [true, false, false, false],
    [true, true, true, false],
    [false, true, false, false],
  ]) {
    const queries = [];
    const Home = load("HomeOverview", {
      useAccess: () => ({
        access: { admitted, sampleOnly, features: { news } },
      }),
      useResource: (key) => {
        queries.push(key);
        return {
          data: {
            items: [
              {
                date: new Date(Date.now() - 60_000).toISOString(),
                title:
                  "U.S. inflation data put Federal Reserve decision in focus",
                url: "https://example.com/macro",
              },
            ],
          },
        };
      },
      useWorkspaceData: () => ({
        research: empty,
        workspace: { positions: [], watchlist: [] },
        quotes: { data: {} },
        model: { allocations: [] },
        prefix: "",
      }),
      useHomeFeed: () => ({ data: null, loading: false, error: "" }),
      homeBrief,
      homeFeedReadiness,
      groupMarketEvents,
      marketDay,
      earningsEventState,
      relevantHoldingHeadlines,
      researchLink: (symbol) => `/research/${symbol}`,
      ...format,
      Heading: empty,
      SectionHead: empty,
      Coverage: empty,
      Notice: empty,
    });
    const html = renderToStaticMarkup(React.createElement(Home));
    assert.equal(
      queries.filter((key) => key === "news?symbol=SPY").length,
      enabled ? 1 : 0,
    );
    if (enabled) {
      assert.match(html, /SPY market coverage · Source headline/);
      assert.match(html, /href="https:\/\/example\.com\/macro"/);
      assert.doesNotMatch(html, /Next supplied event|Scheduled today/);
    } else {
      assert.doesNotMatch(
        html,
        /aria-label="Today’s story"|Start with what you can verify/,
      );
      assert.doesNotMatch(html, /example\.com\/macro/);
    }
  }
});

test("a followed lead renders while market coverage loads and competes once a fresher broad report is available", () => {
  let marketReady = false;
  const requests = [];
  const now = Date.now();
  const company = {
    symbol: "NBIS",
    date: new Date(now - 30 * 3_600_000).toISOString(),
    title: "Nebius cuts 2026 outlook",
    url: "https://example.com/nbis-outlook",
  };
  const market = {
    date: new Date(now - 60_000).toISOString(),
    title: "New Federal Reserve minutes as inflation data arrive",
    url: "https://example.com/market-report",
  };
  const Home = load("HomeOverview", {
    useAccess: () => ({ access: { admitted: true, features: { news: true } } }),
    useResource(key) {
      requests.push(key);
      return key === "news?symbol=SPY"
        ? {
            data: marketReady ? { items: [market] } : null,
            loading: !marketReady,
          }
        : { data: null, loading: false };
    },
    useWorkspaceData: () => ({
      research: empty,
      workspace: { positions: [], watchlist: [{ symbol: "NBIS" }] },
      quotes: { data: {} },
      model: { allocations: [] },
      prefix: "",
    }),
    useHomeFeed: () => ({
      data: {
        news: [company],
        events: [],
        followed: 1,
        newsFollowed: 1,
        issues: [],
      },
      loading: true,
      error: "",
      refresh: empty,
    }),
    relevantHoldingHeadlines: (items) => items,
    homeBrief,
    homeFeedReadiness,
    groupMarketEvents,
    marketDay,
    earningsEventState,
    researchLink: (symbol) => `/research/${symbol}`,
    ...format,
    SectionHead: empty,
    SecurityLogo: empty,
    RefreshCw: empty,
    Coverage: empty,
    Notice: empty,
  });
  const lead = (html) =>
    html.match(/aria-label="Today’s story"[\s\S]*?<\/section>/)?.[0];
  const first = renderToStaticMarkup(React.createElement(Home));
  assert.ok(requests.includes("news?symbol=SPY"));
  assert.match(lead(first), /NBIS · Source headline/);
  assert.match(lead(first), /nbis-outlook/);
  assert.doesNotMatch(lead(first), /Checking for dated/);
  marketReady = true;
  const settled = renderToStaticMarkup(React.createElement(Home));
  assert.match(lead(settled), /SPY market coverage · Source headline/);
  assert.doesNotMatch(lead(settled), /nbis-outlook/);
  assert.equal(
    (settled.match(/href="https:\/\/example\.com\/nbis-outlook"/g) ?? [])
      .length,
    1,
  );
});

test("Today puts benchmarks and a real held catalyst ahead of any story, without a fake lead or past appointment", () => {
  const now = Date.now();
  const day = (offset) => marketDay(new Date(now + offset * 86_400_000));
  const holding = { symbol: "MSFT", quantity: 1, assetType: "stock" };
  const event = (symbol, date) => ({
    symbol,
    date,
    kind: "Earnings",
    detail: "",
  });
  const events = [
    event("WATCH", day(-1)),
    event("WATCH", day(1)),
    event("MSFT", day(1)),
  ];
  let error = "";
  const Home = load("HomeOverview", {
    useWorkspaceData: () => ({
      research: empty,
      workspace: { positions: [holding], watchlist: [{ symbol: "WATCH" }] },
      quotes: { data: {} },
      model: { allocations: [] },
      prefix: "",
    }),
    useHomeFeed: () => ({
      data: {
        news: [],
        events,
        eventsReady: true,
        newsReady: true,
        issues: [],
      },
      loading: false,
      error,
      refresh: empty,
    }),
    groupMarketEvents,
    marketDay,
    earningsEventState,
    homeFeedReadiness,
    relevantHoldingHeadlines,
    homeBrief,
    researchLink: (symbol) => `/research/${symbol}`,
    ...format,
    SectionHead: ({ title, action }) =>
      React.createElement("header", null, title, action),
    RefreshCw: empty,
    Coverage: empty,
    Notice: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Home));
  assert.ok(
    html.indexOf('aria-label="ETF market proxies"') <
      html.indexOf('aria-label="Company earnings and events"'),
  );
  assert.match(html, /href="\/research\/MSFT\?tab=News"/);
  assert.doesNotMatch(
    html,
    /href="\/research\/WATCH\?tab=News"|aria-label="Today’s story"|Start with what you can verify/,
  );
  assert.match(html, /aria-label="Refresh company events"/);
  assert.match(html, /Full company calendar/);
  assert.ok(
    html.indexOf('aria-label="Auryn thought"') >
      html.indexOf('aria-label="What changed"'),
  );

  events.splice(0);
  error = "Provider timeout";
  const unavailable = renderToStaticMarkup(React.createElement(Home));
  assert.match(unavailable, /Calendar coverage is incomplete/);
  assert.doesNotMatch(
    unavailable,
    /No upcoming events returned|Full company calendar|aria-label="Today’s story"/,
  );
});

test("a dense Today feed retains every source URL and all company choices in one filter and four visible stories", () => {
  const symbols = Array.from(
    { length: 20 },
    (_, i) => "Q" + String.fromCharCode(65 + i),
  );
  const news = Array.from({ length: 41 }, (_, i) => ({
    symbol: symbols[i % 20],
    title: "Company headline " + i,
    date: new Date(Date.now() - 3600000 - i * 1000).toISOString(),
    url: "https://example.com/dense/" + i,
  }));
  const Home = load("HomeOverview", {
    todayNarrative: () => null,
    useWorkspaceData: () => ({
      research: () => undefined,
      workspace: {
        positions: [],
        watchlist: symbols.map((symbol) => ({ symbol })),
      },
      quotes: { data: {} },
      model: { allocations: [] },
      prefix: "",
      pace: () => null,
    }),
    useHomeFeed: () => ({
      data: {
        news,
        events: [],
        issues: [],
        followed: symbols.length,
        newsFollowed: symbols.length,
        retrievedAt: new Date().toISOString(),
        eventsReady: true,
        newsReady: true,
      },
      loading: false,
      error: "",
      refresh: empty,
    }),
    homeFeedReadiness,
    homeBrief,
    groupMarketEvents,
    marketDay,
    earningsEventState,
    relevantHoldingHeadlines: (items) => items,
    researchLink: (symbol) => `/research/${symbol}`,
    ...format,
    Link,
    SecurityLogo: ({ symbol }) =>
      React.createElement("i", { "data-logo": symbol }),
    Heading: empty,
    SectionHead: empty,
    Coverage: empty,
    Notice: empty,
    HomeCompany: empty,
    Empty: empty,
    ArrowUpRight: empty,
    CalendarDays: empty,
    ArrowLeft: empty,
    ArrowLeftRight: empty,
    ChartNoAxesCombined: empty,
    ChevronLeft: empty,
    ChevronRight: empty,
    LayoutGrid: empty,
    UsersRound: empty,
    FileText: empty,
    RefreshCw: empty,
    Bookmark: empty,
  });
  const html = renderToStaticMarkup(React.createElement(Home));
  assert.equal(
    (html.match(/aria-label="Filter news by company"/g) || []).length,
    1,
  );
  assert.equal((html.match(/<option value="Q[A-T]"/g) || []).length, 20);
  assert.match(html, /41 company stories/);
  assert.doesNotMatch(
    html,
    /id="edition-lead"/,
    "No automatic spotlight for ordinary news",
  );
  assert.equal(
    (
      html.split("Show 37 more updates")[0].match(/class="edition-story"/g) ||
      []
    ).length,
    4,
  );
  assert.match(html, /Show 37 more updates/);
  for (const item of news)
    assert.equal(html.split('href="' + item.url + '"').length - 1, 1, item.url);
});
