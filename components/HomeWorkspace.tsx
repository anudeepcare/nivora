"use client";
import { pricePath } from "@/lib/position-explorer";
import EditionChart from "./EditionChart";
import { useEffect, useState } from "react";
import edition from "./TodayEdition.module.css";
import {
  BookOpen,
  CalendarDays,
  Layers3,
  SlidersHorizontal,
  Radar,
} from "lucide-react";
import { homeQuarterHighlights } from "@/lib/home-quarter-highlights";
import { useSearchParams } from "next/navigation";
import { useResource } from "./Session";
import { quoteHealth } from "@/lib/quote-health";
import ContributionCompare from "./ContributionCompare";
import HomeQuarterHighlights from "./HomeQuarterHighlights";
import HomeMarketCards from "./HomeMarketCards";
import HomeRadar from "./HomeRadar";
import TodayMacroWatch from "./TodayMacroWatch";
import ResearchInbox from "./ResearchInbox";
import { useHomeFeed } from "./useHomeFeed";

import { researchLink } from "@/lib/approved-workspace";
import {
  amount,
  dateLabel,
  percent,
  quoteTime,
  quoteStatus,
  quoteLabel,
  quoteTradingDay,
  visibleMove,
  extendedSession,
} from "@/lib/format";
import { watchMarketDay } from "@/lib/today-market-clock";
import { todayNarrative } from "@/lib/today-narrative";
import type { EodNews } from "@/lib/eodhd";
import { dailyPerspective, homeBrief } from "@/lib/home-brief";
import type { MarketEvent } from "@/lib/home-feed";
import {
  earningsEventState,
  groupMarketEvents,
  homeFeedReadiness,
  marketDay,
  relevantHoldingHeadlines,
} from "@/lib/home-feed";
import type { QuoteRows } from "@/lib/portfolio-quotes";
import { ArrowUpRight, Lightbulb, RefreshCw } from "lucide-react";
import Link from "next/link";
import { FeatureGate, useAccess } from "./Access";
import CompanySparkline from "./CompanySparkline";
import homeStyles from "./HomeWorkspace.module.css";
import { Empty, Notice, SecurityLogo } from "./Ui";

import {
  Coverage,
  Heading,
  SectionHead,
  useWorkspaceData,
} from "./WorkspaceShared";
export function Overview() {
  return (
    <FeatureGate
      feature="home"
      fallback={
        <section className="approved-workspace">
          <Heading
            title="A clear place to begin."
            subtitle="Search a company, save your favorites and review your holdings."
          />
          <div className="inline-actions">
            <Link className="btn primary" href="/research">
              Find a company
            </Link>
            <Link className="btn" href="/portfolio">
              View holdings
            </Link>
          </div>
        </section>
      }
    >
      <HomeOverview />
    </FeatureGate>
  );
}
function EarningsNumbers({
  event,
  today,
}: {
  event: MarketEvent;
  today: string;
}) {
  const actual =
    event.date <= today &&
    typeof event.actual === "number" &&
    Number.isFinite(event.actual)
      ? event.actual
      : null;
  const estimate =
    typeof event.estimate === "number" && Number.isFinite(event.estimate)
      ? event.estimate
      : null;
  return (
    <small className={homeStyles.earningsNumbers}>
      <span>
        {actual === null ? "" : "Feed EPS "}
        <strong>{actual === null ? "" : actual.toFixed(2)}</strong>
      </span>
      <span>
        Estimate{" "}
        <strong>
          {estimate === null ? "Not supplied" : estimate.toFixed(2)}
        </strong>
      </span>
    </small>
  );
}

type BriefingView = "week" | "quarter" | "compare" | "radar" | "note";

function HomeOverview() {
  const [view, setView] = useState("News");
  const [heldOnly, setHeldOnly] = useState(true);
  const [expandedMoves, setExpandedMoves] = useState(false);
  const [localDay, setLocalDay] = useState("");
  const [picked, setPicked] = useState("");
  const [returnTop, setReturnTop] = useState(0);
  const [order, setOrder] = useState("Saved order");
  const chosenCompany = useSearchParams().get("ticker") ?? "";
  function setChosenCompany(symbol: string) {
    setPicked("");
    const url = new URL(window.location.href);
    if (symbol) url.searchParams.set("ticker", symbol);
    else url.searchParams.delete("ticker");
    window.history.replaceState(null, "", url);
  }
  const [, setMarketDay] = useState("");
  const [openReview, setOpenReview] = useState<BriefingView | null>(null);
  const { access } = useAccess();
  const state = useWorkspaceData("all", { scanPace: false }),
    { workspace, quotes, model, prefix, demo } = state;
  const preview = !!demo;
  useEffect(() => {
    const options = { onLocalDay: setLocalDay };
    return preview ? undefined : watchMarketDay(setMarketDay, options);
  }, [preview]);
  const today = new Date(
    demo
      ? Object.values(demo.research)[0]?.retrievedAt || Date.now()
      : Date.now(),
  );
  const day = marketDay(today);
  const symbols = [
    ...new Set([
      ...model.allocations.map((a) => a.symbol),
      ...(workspace?.positions
        .filter((p) => p.assetType !== "cash")
        .map((p) => p.symbol) ?? []),
      ...(workspace?.watchlist.map((w) => w.symbol) ?? []),
    ]),
  ];
  const benchmarks = ["SPY", "QQQ"] as const;
  const marketQuotes = useResource<QuoteRows>(
    demo ? null : "quotes?symbols=QQQ%2CSPY&sessions=1",
    undefined,
    120_000,
  );
  const refreshMarket = marketQuotes.refresh;
  useEffect(() => {
    if (preview) return;
    let checkedAt = Date.now();
    const refreshIfVisible = () => {
      if (
        document.visibilityState !== "visible" ||
        Date.now() - checkedAt < 120_000
      )
        return;
      checkedAt = Date.now();
      refreshMarket();
    };
    const timer = window.setInterval(refreshIfVisible, 30_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [preview, refreshMarket]);
  const feedSymbols = symbols.filter((symbol) =>
    /^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol),
  );
  const feed = useHomeFeed(feedSymbols);
  const readiness = feed.data
    ? homeFeedReadiness(feed.data)
    : { eventsReady: false, newsReady: false };
  const calendarReady = readiness.eventsReady && !feed.error;
  const exposure = new Map(model.allocations.map((a) => [a.symbol, a.value]));
  const names = Object.fromEntries(
    Object.entries(quotes.data).flatMap(([s, r]) =>
      r.company?.name ? [[s, r.company.name]] : [],
    ),
  );
  const headlines = relevantHoldingHeadlines(
    feed.data?.news ?? [],
    names,
    exposure,
  ).filter(
    (n) =>
      /^https?:\/\//.test(n.url) &&
      Date.parse(n.date) <= today.getTime() + 60000 &&
      Date.parse(n.date) >= today.getTime() - 7 * 86400000,
  );
  const brief = homeBrief({
    today: day,
    symbols,
    names,
    events: feed.data?.events ?? [],
    headlines,
    exposure,
    eventsReady: calendarReady,
    newsReady: readiness.newsReady && !feed.error,
    hasHoldings: !!workspace?.positions.length,
  });
  const narrativeInput = {
    day,
    now: today.toISOString(),
    reports: brief.reported,
    headlines,
    checkpoints: brief.checkpoints,
  };
  const marketNewsKey =
    access.admitted && !access.sampleOnly && !!access.features.news && !demo
      ? "news?symbol=SPY"
      : null;
  const marketCoverage = useResource<EodNews>(
    marketNewsKey,
    undefined,
    3_600_000,
  );
  const story = todayNarrative({
    ...narrativeInput,
    marketHeadlines: marketNewsKey
      ? (marketCoverage.data?.items ?? []).map((item) => ({
          symbol: "SPY",
          date: item.date,
          title: item.title,
          url: item.url,
        }))
      : [],
  });
  const spotlight = story?.kind === "headline" ? story.headline.url : null;
  const secondaryHeadlines = headlines
    .filter((item) => item.url !== spotlight)
    .sort((first, second) => Date.parse(second.date) - Date.parse(first.date));

  const pastPending = (feed.data?.events ?? []).filter(
    (event) =>
      symbols.includes(event.symbol) &&
      /earnings/i.test(event.kind) &&
      event.date < day &&
      Date.parse(event.date) >= Date.parse(day) - 3 * 86400000 &&
      earningsEventState(event, day).status !== "reported" &&
      !brief.reported.some(
        (reported) =>
          reported.symbol === event.symbol && reported.date === event.date,
      ),
  );
  const calendarEvents = [
    ...new Map(
      [...pastPending, ...brief.checkpoints].map((event) => [
        `${event.symbol}:${event.date}:${event.kind}`,
        event,
      ]),
    ).values(),
  ];
  // Keep earnings represented by their detailed calendar row, not a duplicate priority card.
  const calendarKeys = new Set(
    [...calendarEvents, ...brief.reported].map(
      (event) => `${event.symbol}:${event.date}`,
    ),
  );
  const heldSymbols = new Set(
    (workspace?.positions ?? [])
      .filter(
        (position) =>
          position.assetType !== "cash" &&
          Number.isFinite(position.quantity) &&
          position.quantity !== 0,
      )
      .map((position) => position.symbol),
  );
  const eventGroups = groupMarketEvents(calendarEvents).map((group) => ({
    ...group,
    events: [...group.events].sort(
      (a, b) =>
        Number(heldSymbols.has(b.symbol)) - Number(heldSymbols.has(a.symbol)),
    ),
  }));
  const nextGroup = eventGroups.find(
    (group) => group.date >= day && marketDay(group.date) === group.date,
  );
  const nextEvent = nextGroup?.events[0];
  const loadedResearch = symbols.flatMap((symbol) => {
    const research = state.research(symbol);
    return research ? [research] : [];
  });
  const newsCompanies = [
    ...new Set(headlines.map((item) => item.symbol)),
  ].sort();
  const activeCompany = newsCompanies.includes(chosenCompany)
    ? chosenCompany
    : "";
  const editionHeadlines = activeCompany
    ? headlines
        .filter((item) => item.symbol === activeCompany)
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    : secondaryHeadlines;
  const hasFeed =
    symbols.length > 0 &&
    (headlines.length > 0 || feed.loading || feed.error || readiness.newsReady);
  const companyCounts = new Map<string, number>();
  for (const item of headlines)
    companyCounts.set(item.symbol, (companyCounts.get(item.symbol) ?? 0) + 1);
  const storyCount = activeCompany
    ? (companyCounts.get(activeCompany) ?? 0)
    : headlines.length;
  const currentView =
    !story && !hasFeed && view === "News" ? "Following" : view;
  const frontStory = editionHeadlines.find((item) => item.url === picked);
  const [expandedFeed, setExpandedFeed] = useState<string | null>(null);
  const feedKey = JSON.stringify([currentView, activeCompany, heldOnly, order]);
  const expanded = expandedFeed === feedKey;
  const visibleCount =
    spotlight && !activeCompany && headlines.some((h) => h.url === spotlight)
      ? 3
      : 4;
  const feedStories = editionHeadlines.filter(
    (item) => item.url !== frontStory?.url,
  );
  const featured = frontStory?.symbol;
  const featuredData = featured ? state.research(featured) : undefined;
  const sorted = [...symbols].sort((a, b) => {
    if (order === "Symbol") return a.localeCompare(b);
    if (order === "Saved order") return 0;
    const av = visibleMove(a, quotes.data[a]?.quote),
      bv = visibleMove(b, quotes.data[b]?.quote);
    return av == null
      ? bv == null
        ? 0
        : 1
      : bv == null
        ? -1
        : order === "Top gainers"
          ? bv - av
          : av - bv;
  });
  const moves =
    currentView === "Markets" || currentView === "News"
      ? symbols.flatMap((symbol) => {
          const q = quotes.data[symbol]?.quote;
          const change = visibleMove(symbol, q);
          const sessionDate = q && quoteTradingDay(symbol, q);
          if (
            !q?.asOf ||
            typeof q.price !== "number" ||
            !(Date.parse(q.asOf) <= today.getTime()) ||
            !Number.isFinite(q.price) ||
            q.price <= 0 ||
            change == null ||
            !sessionDate
          )
            return [];
          return [
            {
              symbol,
              price: q.price,
              currency: q.currency,
              sessionDate,
              change,
              phase: extendedSession(q),
            },
          ];
        })
      : [];
  // A rolling crypto move and a stock's session move have different clocks.
  // A new crypto timestamp must never erase the last completed equity session.
  const equities = moves.filter((m) => !m.symbol.includes("/"));
  const coins = moves
    .filter((m) => m.symbol.includes("/"))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const universe = equities.length ? equities : coins;
  const latestDate = universe
    .map((m) => m.sessionDate)
    .sort()
    .at(-1);
  const breadth = universe
    .filter((m) => m.sessionDate === latestDate)
    .sort(
      (a, b) =>
        Math.abs(b.change) - Math.abs(a.change) ||
        a.symbol.localeCompare(b.symbol),
    );
  const candidates = symbols.filter(
    (s) => s.includes("/") === !equities.length,
  );
  const heldMoves = breadth.filter((m) => heldSymbols.has(m.symbol));
  const canFilter =
    heldMoves.length > 0 && candidates.some((s) => !heldSymbols.has(s));
  const filterActive = heldOnly && heldMoves.length > 0;
  const sessionTotal = filterActive
    ? candidates.filter((s) => heldSymbols.has(s)).length
    : candidates.length;
  const sessionMoves = filterActive ? heldMoves : breadth;
  const stockCount = symbols.filter((s) => !s.includes("/")).length;
  const activeCoins = coins.filter(
    (c) => !filterActive || heldSymbols.has(c.symbol),
  );
  const settled = sessionMoves.every(
    (m) => quotes.data[m.symbol]?.quote?.session === "Regular close",
  );
  const sessionLabel = equities.length
    ? settled
      ? "Stock close"
      : "Stocks"
    : "Crypto";
  const compactDay = latestDate
    ? new Date(latestDate + "T12:00:00Z").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "";
  const largestMove = Math.max(
    0,
    ...sessionMoves.slice(0, 3).map((m) => Math.abs(m.change)),
  );
  const advancing = sessionMoves.filter((m) => m.change > 0).length;
  const declining = sessionMoves.filter((m) => m.change < 0).length;
  const featuredHolding = model.allocations.find((a) => a.symbol === featured);
  const extent = Math.max(0.01, ...breadth.map((m) => Math.abs(m.change)));
  const breadthCounts = [
    {
      label: "Up",
      tone: "up",
      count: breadth.filter((move) => move.change > 0).length,
    },
    {
      label: "Flat",
      tone: "flat",
      count: breadth.filter((move) => move.change === 0).length,
    },
    {
      label: "Down",
      tone: "down",
      count: breadth.filter((move) => move.change < 0).length,
    },
  ];
  const quarterRows = homeQuarterHighlights(
    loadedResearch,
    today.toISOString(),
  );
  const hasQuarter = quarterRows.length > 0;
  const reviewItems = [
    ...(symbols.length ||
    demo ||
    (access.admitted && !access.sampleOnly && access.features.news)
      ? [
          {
            key: "week" as const,
            label: "Week ahead",
            detail: nextEvent
              ? nextEvent.symbol + " · " + dateLabel(nextEvent.date)
              : "Events & releases",
            Icon: CalendarDays,
          },
        ]
      : []),
    ...(hasQuarter
      ? [
          {
            key: "quarter" as const,
            label: "Quarterly results",
            detail:
              quarterRows.length +
              (quarterRows.length === 1 ? " company" : " companies"),
            Icon: Layers3,
          },
        ]
      : []),
    {
      key: "compare" as const,
      label: "Compare contributions",
      detail: "",
      Icon: SlidersHorizontal,
    },
    ...(symbols.length
      ? [
          {
            key: "radar" as const,
            label: "Market radar",
            detail: "",
            Icon: Radar,
          },
        ]
      : []),
    {
      key: "note" as const,
      label: "Auryn thought",
      detail: "",
      Icon: Lightbulb,
    },
  ];
  const renderHeadline = (news: (typeof headlines)[number], lead = false) => (
    <article
      className={edition.newsItem}
      hidden={frontStory?.url === news.url}
      data-lead={lead}
      key={`${news.symbol}:${news.url}`}
    >
      <div className={edition.newsMeta}>
        <SecurityLogo symbol={news.symbol} size={24} />
        <Link href={researchLink(news.symbol, prefix)}>{news.symbol}</Link>
        <span aria-hidden="true">·</span>
        <time dateTime={news.date}>{dateLabel(news.date)}</time>
      </div>
      <button
        type="button"
        className="edition-story"
        data-story-url={news.url}
        aria-pressed={picked === news.url}
        onClick={(event) => {
          setReturnTop(event.currentTarget.getBoundingClientRect().top);
          setPicked(news.url);
          requestAnimationFrame(() => {
            const lead = document.getElementById("edition-lead");
            lead?.focus({ preventScroll: true });
            lead?.scrollIntoView({ block: "start" });
          });
        }}
      >
        {news.title}
      </button>
      <a
        aria-label={"Open source for " + news.title}
        className={edition.newsLink}
        href={news.url}
        title={news.title}
        target="_blank"
        rel="noopener noreferrer"
      >
        <ArrowUpRight size={17} aria-hidden="true" />
      </a>
    </article>
  );
  return (
    <section
      data-briefing={currentView}
      className={`approved-workspace approved-home home-decision-view ${homeStyles.home} ${edition.page}`}
    >
      <header className="brief-title">
        <img
          className={edition.prism}
          src="/auryn-prism-01.svg"
          alt=""
          width="120"
          height="72"
        />
        <h1>Today</h1>
        <span>{dateLabel(localDay || day)}</span>
      </header>
      <div className="brief-controls">
        <div
          role="group"
          aria-label="Briefing view"
          className="brief-switch"
          data-view={currentView}
        >
          {["News", "Following", "Markets", "More"].map((label, i) => {
            const Icon = [BookOpen, Radar, Layers3, SlidersHorizontal][i];
            if (!story && !hasFeed && i === 0) return null;
            return (
              <button
                type="button"
                key={label}
                data-review-menu={label === "More" || undefined}
                aria-pressed={currentView === label}
                data-market-tools={
                  (label === "Markets" &&
                    currentView === "More" &&
                    openReview !== "week") ||
                  undefined
                }
                onClick={() => {
                  setPicked("");
                  if (label === "More" && !openReview)
                    setOpenReview(
                      !nextEvent && hasQuarter ? "quarter" : reviewItems[0].key,
                    );
                  setView(label);
                }}
              >
                <Icon size={16} aria-hidden="true" />
                {label === "More" ? "Review" : label}
              </button>
            );
          })}
          {reviewItems
            .filter((item) => item.key === "week")
            .map(({ key }) => (
              <button
                key={key}
                type="button"
                data-brief-link={key}
                aria-controls={`today-review-${key}`}
                aria-pressed={currentView === "More" && openReview === key}
                onClick={() => {
                  setPicked("");
                  setOpenReview(key);
                  setView("More");
                }}
              >
                Calendar
              </button>
            ))}
        </div>
      </div>
      {currentView === "News" &&
        !frontStory &&
        !activeCompany &&
        latestDate &&
        breadth.length > 0 && (
          <section
            className={edition.pulse}
            data-atlas="moves"
            aria-label="Largest moves across your list"
          >
            <div className={edition.session} data-session-brief="">
              <span>
                {sessionLabel} · {compactDay}
              </span>
              <strong>
                {advancing} up <em>/</em> {declining} down
              </strong>
              <div className="session-balance" aria-hidden="true">
                {[
                  advancing,
                  sessionMoves.length - advancing - declining,
                  declining,
                ].map(
                  (count, index) =>
                    count > 0 && (
                      <i
                        key={index}
                        data-segment={index}
                        style={{ flex: count }}
                      />
                    ),
                )}
              </div>
              {
                <small data-move-coverage="">
                  {sessionMoves.length} of {sessionTotal}{" "}
                  {filterActive ? "held" : "tracked"}{" "}
                  {equities.length ? "stocks" : "assets"}
                  {sessionMoves.length > advancing + declining &&
                    ` · ${sessionMoves.length - advancing - declining} unchanged`}
                </small>
              }
              {!equities.length && stockCount > 0 && (
                <small data-move-coverage="">
                  Stock changes pending · {stockCount} tracked
                </small>
              )}
            </div>
            <div className={edition.moverGroup} data-leaders="">
              <header>
                <div>
                  <h2>Biggest moves</h2>
                </div>
                {canFilter && (
                  <button
                    type="button"
                    className={edition.held}
                    aria-label={
                      filterActive
                        ? "Show all tracked companies"
                        : "Show my holdings"
                    }
                    onClick={() => {
                      setHeldOnly(!heldOnly);
                      setExpandedMoves(false);
                    }}
                  >
                    {filterActive ? "All tracked" : "Holdings"}
                  </button>
                )}
                {(sessionMoves.length > 3 ||
                  (equities.length > 0 && activeCoins.length > 2)) && (
                  <button
                    type="button"
                    aria-expanded={expandedMoves}
                    onClick={() => setExpandedMoves(!expandedMoves)}
                  >
                    {expandedMoves ? "Show less" : "See all"}
                  </button>
                )}
              </header>
              <div data-reading-list="" className={edition.leaders}>
                {sessionMoves
                  .slice(0, expandedMoves ? undefined : 3)
                  .map(({ symbol, change, price, currency, phase }) => {
                    const history = state.research(symbol)?.history ?? [];
                    const trend = pricePath(
                      history.filter(
                        (bar) =>
                          typeof bar.time === "string" &&
                          bar.time.slice(0, 10) <= latestDate,
                      ),
                    );
                    return (
                      <Link
                        key={symbol}
                        prefetch={false}
                        data-move={
                          change < 0 ? "down" : change > 0 ? "up" : "flat"
                        }
                        href={researchLink(symbol, prefix)}
                      >
                        <span>
                          <SecurityLogo symbol={symbol} size={24} />
                          {symbol}
                        </span>
                        <b>
                          {amount(price, currency)}
                          {phase && (
                            <small className={homeStyles.tradePhase}>
                              {phase}
                            </small>
                          )}
                        </b>
                        <strong
                          className={
                            change < 0 ? "negative" : change > 0 ? "green" : ""
                          }
                        >
                          {percent(change, true)}
                          {largestMove > 0 && (
                            <span data-session-change="" aria-hidden="true">
                              <i
                                style={{
                                  width:
                                    (Math.abs(change) / largestMove) * 50 + "%",
                                  left:
                                    (change < 0
                                      ? 50 -
                                        (Math.abs(change) / largestMove) * 50
                                      : 50) + "%",
                                }}
                              />
                            </span>
                          )}
                        </strong>
                        {trend && (
                          <svg
                            role="img"
                            viewBox="0 0 112 38"
                            aria-label={`${symbol} closes from ${trend.from} to ${trend.through}`}
                          >
                            <title>
                              {`${dateLabel(trend.from)} – ${dateLabel(trend.through)}`}
                            </title>
                            <path
                              d={trend.path}
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinejoin="round"
                              strokeLinecap="round"
                            />
                          </svg>
                        )}
                      </Link>
                    );
                  })}
              </div>
              {equities.length > 0 && activeCoins.length > 0 && (
                <div
                  className={edition.coinLine}
                  aria-label="Crypto moves, separate from stocks"
                >
                  <span>Crypto</span>
                  {activeCoins
                    .slice(0, expandedMoves ? undefined : 2)
                    .map((c) => (
                      <Link
                        key={c.symbol}
                        prefetch={false}
                        href={researchLink(c.symbol, prefix)}
                        title={quoteLabel(
                          c.symbol,
                          quotes.data[c.symbol]!.quote!,
                        )}
                      >
                        {c.symbol.split("/")[0]}{" "}
                        <b
                          className={
                            c.change > 0
                              ? "green"
                              : c.change < 0
                                ? "negative"
                                : ""
                          }
                        >
                          {percent(c.change, true)}
                        </b>
                      </Link>
                    ))}
                </div>
              )}
            </div>
          </section>
        )}
      <div className={edition.opening}>
        {currentView === "News" &&
          (frontStory || (story && !activeCompany)) && (
            <header
              className="edition-lead"
              id="edition-lead"
              data-reading={!!frontStory}
              tabIndex={-1}
            >
              <div>
                {frontStory && (
                  <button
                    type="button"
                    className="edition-reset"
                    onClick={() => {
                      setPicked("");
                      requestAnimationFrame(() => {
                        const trigger = Array.from(
                          document.querySelectorAll<HTMLButtonElement>(
                            ".edition-story",
                          ),
                        ).find((button) => button.dataset.storyUrl === picked);
                        if (!trigger?.isConnected) return;
                        trigger.focus({ preventScroll: true });
                        const content = trigger.closest("main");
                        const scroller =
                          content &&
                          /auto|scroll/.test(
                            getComputedStyle(content).overflowY,
                          )
                            ? content
                            : window;
                        scroller.scrollBy({
                          top: trigger.getBoundingClientRect().top - returnTop,
                          behavior: "instant",
                        });
                      });
                    }}
                  >
                    ← Back to briefing
                  </button>
                )}
                {frontStory && (
                  <div className={edition.frontStory}>
                    <div className={edition.frontMeta}>
                      <span>Selected story</span>
                      <Link href={researchLink(frontStory.symbol, prefix)}>
                        {frontStory.symbol}
                      </Link>
                      <time dateTime={frontStory.date}>
                        {dateLabel(frontStory.date)}
                      </time>
                    </div>
                    <a
                      className="edition-title"
                      href={frontStory.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {frontStory.title}
                      <ArrowUpRight aria-hidden="true" size={18} />
                    </a>
                  </div>
                )}
                {!frontStory && story && (
                  <section
                    className={`${homeStyles.narrative} ${edition.rankedStory}`}
                    id="auryn-featured-news"
                    aria-label="Today’s story"
                  >
                    <div
                      className={homeStyles.narrativeMain}
                      data-story-layout={story.kind}
                    >
                      <p className={homeStyles.storyLabel}>
                        {story.kind === "report" ? (
                          <>
                            Reported earnings ·{" "}
                            <time dateTime={story.report.date}>
                              {dateLabel(story.report.date)}
                            </time>
                          </>
                        ) : (
                          <>
                            {story.scope === "market"
                              ? "SPY market coverage · Source headline"
                              : `${story.headline.symbol} · Source headline`}{" "}
                            · {story.source} ·{" "}
                            <time dateTime={story.headline.date}>
                              {dateLabel(story.headline.date)}
                            </time>
                          </>
                        )}
                      </p>
                      <h2>
                        {story.kind === "report"
                          ? `${story.report.symbol} reported earnings`
                          : story.headline.title}
                      </h2>
                      {story.kind === "report" && (
                        <>
                          <dl className={homeStyles.storyFacts}>
                            <div>
                              <dt>Provider EPS</dt>
                              <dd>{story.report.actual?.toFixed(2)}</dd>
                            </div>
                            {typeof story.report.estimate === "number" &&
                              Number.isFinite(story.report.estimate) && (
                                <div>
                                  <dt>Feed estimate</dt>
                                  <dd>{story.report.estimate.toFixed(2)}</dd>
                                </div>
                              )}
                          </dl>
                          <p className={homeStyles.storyNote}>
                            From the earnings feed. Currency and EPS basis not
                            supplied; verify the filing before comparing.
                          </p>
                        </>
                      )}
                      <p
                        className={homeStyles.storyReason}
                        data-story-context=""
                      >
                        <strong>Why it matters</strong> {story.why}
                      </p>
                      {story.kind === "headline" ? (
                        <a
                          className={homeStyles.storyAction}
                          href={story.headline.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Read the source{" "}
                          <ArrowUpRight size={16} aria-hidden="true" />
                        </a>
                      ) : (
                        <Link
                          className={homeStyles.storyAction}
                          href={`${researchLink(story.report.symbol, prefix)}?tab=News`}
                        >
                          Open earnings evidence
                          <ArrowUpRight size={16} aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                    {story.next && (
                      <p className={homeStyles.storyCatalyst}>
                        <strong>
                          {story.next.date === day
                            ? "Scheduled today"
                            : "Next supplied event"}
                        </strong>{" "}
                        {story.next.kind} ·{" "}
                        <time dateTime={story.next.date}>
                          {dateLabel(story.next.date)}
                        </time>
                        {story.next.detail ? ` · ${story.next.detail}` : ""}
                      </p>
                    )}
                  </section>
                )}
                {featuredHolding && (
                  <Link
                    className={edition.exposure}
                    href={
                      prefix +
                      "/portfolio?impact=" +
                      encodeURIComponent(featuredHolding.symbol)
                    }
                  >
                    <span>
                      {percent(featuredHolding.weight)} of priced investments
                    </span>
                    <strong>
                      Model {featuredHolding.symbol} impact{" "}
                      <ArrowUpRight size={16} aria-hidden />
                    </strong>
                  </Link>
                )}
                {featured && (
                  <Link
                    className="edition-action"
                    href={researchLink(featured, prefix)}
                  >
                    Research {featured} →
                  </Link>
                )}
              </div>
              {featured && (
                <EditionChart
                  key={featured}
                  symbol={featured}
                  showSymbol
                  history={featuredData?.history}
                  currency={
                    quotes.data[featured]?.quote?.currency ??
                    featuredData?.quote?.currency
                  }
                />
              )}
            </header>
          )}
        <section
          data-today-summary
          hidden={currentView !== "Markets"}
          className={edition.markets}
          aria-labelledby="today-market-snapshot"
        >
          <div className={edition.marketsHead}>
            <h2 id="today-market-snapshot">Market snapshot</h2>
            <span>U.S. ETFs</span>
            {!demo && (
              <button
                type="button"
                className="auryn-inline-link"
                onClick={refreshMarket}
                disabled={marketQuotes.loading}
              >
                {marketQuotes.loading ? "Checking quotes…" : "Refresh quotes"}
              </button>
            )}
          </div>
          <dl className={edition.marketRows} aria-label="ETF market proxies">
            {benchmarks.map((symbol) => {
              const now = today.getTime();
              const candidate = [
                marketQuotes.data?.[symbol]?.quote,
                quotes.data[symbol]?.quote,
                demo?.benchmarkQuotes?.[symbol],
              ]
                .filter((quote) => {
                  const stamp = Date.parse(quote?.asOf ?? "");
                  return (
                    quote?.currency === "USD" &&
                    typeof quote.price === "number" &&
                    Number.isFinite(quote.price) &&
                    quote.price > 0 &&
                    Number.isFinite(stamp) &&
                    stamp <= now
                  );
                })
                .sort(
                  (a, b) =>
                    Date.parse(b?.asOf ?? "") - Date.parse(a?.asOf ?? ""),
                )[0];
              const quote = quoteHealth(candidate, now);
              const price = quote?.price;
              const available = quote != null && typeof price === "number";
              const move = available ? visibleMove(symbol, quote) : null;
              return (
                <div key={symbol}>
                  <dt>
                    <Link href={researchLink(symbol, prefix)}>{symbol}</Link>
                    <span>
                      {symbol === "SPY" ? "S&P 500 ETF" : "Nasdaq-100 ETF"}
                    </span>
                  </dt>
                  <dd>
                    {available ? (
                      <>
                        <b className={edition.price}>
                          {amount(price, quote.currency)}
                        </b>
                        <strong
                          data-direction={
                            move == null || move === 0
                              ? "flat"
                              : move > 0
                                ? "up"
                                : "down"
                          }
                        >
                          {move === null
                            ? "Change unavailable"
                            : percent(move, true)}
                        </strong>

                        <small className={edition.quoteMeta}>
                          {quote.stale && (
                            <span
                              data-freshness="older"
                              title={quote.session || undefined}
                            >
                              {quoteStatus(symbol, quote, today)}
                            </span>
                          )}
                          {!quote.stale && quote.session && (
                            <span>{quote.session}</span>
                          )}
                          <time dateTime={quote.asOf ?? undefined}>
                            {/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(
                              quote.asOf ?? "",
                            )
                              ? dateLabel(quote.asOf)
                              : quoteTime(quote.asOf, !quote.stale, today)}
                          </time>
                        </small>
                      </>
                    ) : (
                      <span>
                        {demo
                          ? "Not in this preview"
                          : marketQuotes.loading ||
                              (symbols.includes(symbol) && quotes.loading)
                            ? "Checking quote…"
                            : "Quote unavailable"}
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          {marketQuotes.error && (
            <p className={homeStyles.marketError} role="status">
              Market quotes could not be refreshed. Available prices retain
              their timestamps.
            </p>
          )}
        </section>
      </div>
      {currentView === "Markets" && !!breadth.length && latestDate && (
        <section className="market-breadth">
          <h2>{equities.length ? "Stock moves" : "Crypto moves"}</h2>
          <p>
            {dateLabel(latestDate)} · {breadth.length} of {candidates.length}{" "}
            followed
          </p>
          <div className="breadth-distribution" aria-hidden="true">
            {breadthCounts
              .filter(({ count }) => count > 0)
              .map(({ tone, count }) => (
                <i key={tone} data-tone={tone} style={{ flexGrow: count }} />
              ))}
          </div>
          <dl className="breadth-counts">
            {breadthCounts.map(({ label, tone, count }) => (
              <div key={tone} data-tone={tone}>
                <dt>{label}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          {breadth.slice(0, 6).map(({ symbol, change }) => (
            <Link key={symbol} href={researchLink(symbol, prefix)}>
              <strong>{symbol}</strong>
              <span aria-hidden="true">
                <i
                  style={{
                    width: (Math.abs(change) / extent) * 50 + "%",
                    [change < 0 ? "right" : "left"]: "50%",
                    background: change < 0 ? "var(--red)" : "var(--green)",
                  }}
                />
              </span>
              <b
                style={{
                  color:
                    change < 0
                      ? "var(--red)"
                      : change > 0
                        ? "var(--green)"
                        : "inherit",
                }}
              >
                {percent(change, true)}
              </b>
            </Link>
          ))}
          {breadth.length > 6 && (
            <button type="button" onClick={() => setView("Following")}>
              View following →
            </button>
          )}
        </section>
      )}
      {state.workspaceError && <Notice error>{state.workspaceError}</Notice>}
      <div
        hidden={currentView !== "News" && currentView !== "Following"}
        className={homeStyles.leadGrid}
      >
        <div className={homeStyles.dayOverview}>
          <div className={homeStyles.attentionColumn}>
            <ResearchInbox
              quotes={quotes.data}
              now={today.getTime()}
              visible={currentView === "News" || currentView === "Following"}
              today={day}
              events={(feed.data?.events ?? []).filter(
                (event) =>
                  event.date <= day &&
                  !calendarKeys.has(`${event.symbol}:${event.date}`),
              )}
            />
          </div>
        </div>
      </div>
      <div
        className={edition.editorial}
        data-atlas={currentView === "News" ? "briefing" : undefined}
        data-empty-feed={(!feed.loading && !feedStories.length) || undefined}
        hidden={currentView === "Markets" || currentView === "More"}
        data-section={currentView === "Following" ? "following" : "news"}
      >
        {hasFeed && (
          <div
            data-reading-list=""
            className={edition.feed}
            hidden={currentView !== "News"}
          >
            <section aria-label="What changed">
              <div className="feed-heading">
                <h2>Latest updates</h2>{" "}
                {currentView === "News" && newsCompanies.length > 0 && (
                  <select
                    aria-label="Filter news by company"
                    value={activeCompany}
                    onChange={(event) => {
                      setPicked("");
                      setChosenCompany(event.target.value);
                    }}
                  >
                    <option value="">All tickers · {headlines.length}</option>
                    {newsCompanies.map((sym) => (
                      <option key={sym} value={sym}>
                        {sym} · {companyCounts.get(sym)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <span className="sr-only">
                {storyCount} company {storyCount === 1 ? "story" : "stories"}
              </span>
              {activeCompany && (
                <Link
                  className={edition.openTicker}
                  href={researchLink(activeCompany, prefix)}
                >
                  <SecurityLogo symbol={activeCompany} size={26} />
                  <span>Research {activeCompany}</span>
                  <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
              )}
              {feedStories.length ? (
                <div className={edition.newsList}>
                  {feedStories
                    .slice(0, visibleCount)
                    .map((item, index) => renderHeadline(item, index === 0))}
                </div>
              ) : (
                <p className={homeStyles.feedState} role="status">
                  {feed.loading
                    ? "Checking followed companies for updates…"
                    : feed.error || !readiness.newsReady
                      ? "News coverage is incomplete. Retry to check missing sources."
                      : frontStory
                        ? "The latest company story appears in the briefing above."
                        : spotlight
                          ? "The selected update is in today’s story."
                          : "No new headlines for the companies you follow."}
                </p>
              )}
              {feedStories.length > visibleCount && (
                <div className={edition.more}>
                  {!expanded && (
                    <button
                      type="button"
                      aria-expanded={false}
                      aria-controls="additional-news"
                      onClick={() => {
                        setExpandedFeed(feedKey);
                        requestAnimationFrame(() =>
                          document
                            .querySelector<HTMLButtonElement>(
                              "#additional-news .edition-story",
                            )
                            ?.focus({ preventScroll: true }),
                        );
                      }}
                    >
                      Show {feedStories.length - visibleCount} more updates
                    </button>
                  )}
                  <div
                    id="additional-news"
                    hidden={!expanded}
                    className={edition.newsList}
                  >
                    {feedStories
                      .slice(visibleCount)
                      .map((item) => renderHeadline(item))}
                  </div>
                  {expanded && (
                    <button
                      type="button"
                      aria-expanded={true}
                      aria-controls="additional-news"
                      onClick={() => {
                        setExpandedFeed(null);
                        requestAnimationFrame(() =>
                          document
                            .querySelector<HTMLButtonElement>(
                              '[aria-controls="additional-news"]',
                            )
                            ?.focus(),
                        );
                      }}
                    >
                      Show fewer updates
                    </button>
                  )}
                </div>
              )}
              {!feed.loading && symbols.length > 0 && (
                <p className="home-source-note">
                  {demo
                    ? "Illustrative headlines for this preview."
                    : `${feed.data?.newsFollowed ?? 0} of ${feedSymbols.length} followed stocks checked.${readiness.newsReady ? "" : " Some news coverage is unavailable."}`}
                  {symbols.length > feedSymbols.length
                    ? " Crypto news is available in individual research."
                    : ""}
                </p>
              )}
              {(feed.error || (!feed.loading && !readiness.newsReady)) && (
                <button className="text-link" onClick={feed.refresh}>
                  Retry updates <RefreshCw size={14} />
                </button>
              )}
            </section>
          </div>
        )}
        {currentView === "News" && hasFeed && model.allocations.length > 0 && (
          <aside
            className={edition.portfolioRail}
            aria-label="Portfolio weights"
          >
            <header>
              <h2>Top holdings</h2>
              <Link href={prefix + "/portfolio"}>
                Portfolio <ArrowUpRight size={15} aria-hidden />
              </Link>
            </header>
            <p>Share of priced investments</p>
            <div data-weights="">
              {model.allocations.slice(0, 5).map((item, i) => (
                <Link
                  className={edition.weight}
                  key={item.symbol}
                  href={researchLink(item.symbol, prefix)}
                >
                  <SecurityLogo symbol={item.symbol} size={26} />
                  <b>{item.symbol}</b>
                  <strong>{percent(item.weight)}</strong>
                  <span aria-hidden>
                    <i
                      style={{
                        width: item.weight + "%",
                        background: [
                          "#7255d0",
                          "#108875",
                          "#4284c6",
                          "#b57728",
                          "#917abf",
                        ][i],
                      }}
                    />
                  </span>
                </Link>
              ))}
            </div>
            <Link
              className={edition.modelLink}
              href={
                prefix +
                "/portfolio?impact=" +
                encodeURIComponent(model.allocations[0].symbol)
              }
            >
              Model a price change <ArrowUpRight size={16} aria-hidden />
            </Link>
          </aside>
        )}
        {currentView === "News" &&
          hasFeed &&
          !model.allocations.length &&
          companyCounts.size > 1 && (
            <aside
              className={edition.portfolioRail}
              aria-label="News by company"
            >
              <header>
                <h2>In the news</h2>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setChosenCompany("")}
                >
                  All tickers
                </button>
              </header>
              <p>Headlines by company</p>
              {[...companyCounts]
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                .slice(0, 5)
                .map(([symbol, count]) => (
                  <button
                    type="button"
                    className={edition.weight}
                    aria-pressed={activeCompany === symbol}
                    key={symbol}
                    onClick={() =>
                      setChosenCompany(activeCompany === symbol ? "" : symbol)
                    }
                  >
                    <SecurityLogo symbol={symbol} size={26} />
                    <b>{symbol}</b>
                    <strong>{count}</strong>
                    <span aria-hidden>
                      <i
                        style={{
                          width: (count * 100) / headlines.length + "%",
                          background: "var(--plaid-focus)",
                        }}
                      />
                    </span>
                  </button>
                ))}
            </aside>
          )}
        <aside className={edition.rail} hidden={currentView !== "Following"}>
          <select
            className="edition-sort"
            aria-label="Sort followed companies"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          >
            {["Saved order", "Top gainers", "Top losers", "Symbol"].map(
              (label) => (
                <option key={label}>{label}</option>
              ),
            )}
          </select>
          <HomeMarketCards
            density="rail"
            symbols={sorted}
            quotes={quotes.data}
            research={loadedResearch}
            prefix={prefix}
            quoteContext={symbols.length ? <Coverage state={state} /> : null}
          />
          <nav className={edition.shortcuts} aria-label="Workspace shortcuts">
            <Link href={`${prefix}/portfolio`}>
              Portfolio <ArrowUpRight size={15} />
            </Link>
            <Link
              href={`${prefix}/monthly-plan`}
              aria-label="Build this month’s research plan"
            >
              Monthly plan <ArrowUpRight size={15} />
            </Link>
            <Link href={`${prefix}/watchlist`}>
              Watchlist <ArrowUpRight size={15} />
            </Link>
            <Link href={`${prefix}/research`}>
              Research <ArrowUpRight size={15} />
            </Link>
          </nav>
        </aside>
      </div>
      {currentView === "Markets" && (
        <nav className={edition.marketTools} aria-label="Market tools">
          {reviewItems
            .filter((item) => item.key !== "week")
            .map(({ key, label, Icon }) => (
              <button
                type="button"
                key={key}
                aria-controls={`today-review-${key}`}
                onClick={() => {
                  setPicked("");
                  setOpenReview(key);
                  setView("More");
                  requestAnimationFrame(() =>
                    document
                      .querySelector(".brief-switch")
                      ?.scrollIntoView({ block: "nearest" }),
                  );
                }}
              >
                <Icon size={17} aria-hidden="true" />
                {label}
              </button>
            ))}
        </nav>
      )}
      <section
        className={edition.closing}
        hidden={currentView !== "More"}
        data-today-closing=""
        aria-label="More in Today"
      >
        <div className={edition.reviewBar} data-review-picker="">
          <label className={edition.mobileReview}>
            <span className="sr-only">More in Today</span>
            <select
              aria-label="More in Today"
              value={openReview ?? ""}
              onChange={(event) =>
                setOpenReview(
                  reviewItems.find((item) => item.key === event.target.value)
                    ?.key ?? null,
                )
              }
            >
              <option value="">More in Today</option>
              {reviewItems.map(({ key, label, detail }) => (
                <option key={key} value={key}>
                  {label}
                  {detail ? " · " + detail : ""}
                </option>
              ))}
            </select>
          </label>
          {reviewItems.map(({ key, label, detail, Icon }) => (
            <button
              key={key}
              type="button"
              id={`today-trigger-${key}`}
              aria-controls={`today-review-${key}`}
              aria-expanded={openReview === key}
              className={edition.reviewControl}
              onClick={() =>
                setOpenReview((current) => (current === key ? null : key))
              }
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
              {detail && <small>{detail}</small>}
              <span className={edition.reviewChevron} aria-hidden="true"></span>
            </button>
          ))}
        </div>
        {hasQuarter && (
          <div
            id="today-review-quarter"
            role="region"
            aria-label="Quarterly results"
            hidden={openReview !== "quarter"}
            className={edition.reviewPanel}
          >
            <HomeQuarterHighlights rows={quarterRows} prefix={prefix} />
          </div>
        )}
        <div
          id="today-review-week"
          role="region"
          aria-label="Week ahead"
          hidden={openReview !== "week"}
          className={edition.reviewPanel}
          data-week-ahead=""
        >
          <section
            className={homeStyles.dailyBrief}
            aria-label="Daily market briefing"
          >
            <TodayMacroWatch today={day} preview={!!demo} />
            {demo && (
              <section aria-label="U.S. market watch" data-preview-calendar="">
                <h3>Market watch</h3>
                <p>The U.S. release calendar is unavailable in this preview.</p>
              </section>
            )}
            {symbols.length > 0 && (
              <div
                className="home-evidence-layout"
                data-calendar-empty={
                  !eventGroups.length && !brief.reported.length
                }
              >
                <section
                  className="home-evidence-panel home-events-panel"
                  id="home-earnings"
                  aria-label="Company earnings and events"
                >
                  <SectionHead
                    title="Earnings & events"
                    className={homeStyles.calendarHeader}
                    action={
                      <button
                        className={homeStyles.calendarRefresh}
                        onClick={feed.refresh}
                        disabled={feed.loading}
                        aria-label="Refresh company events"
                        title={
                          feed.data?.retrievedAt
                            ? `Updated ${quoteTime(feed.data.retrievedAt)}`
                            : "Refresh events"
                        }
                      >
                        <RefreshCw size={18} />
                      </button>
                    }
                  />
                  {nextEvent ? (
                    <Link
                      className={homeStyles.nextEvent}
                      href={`${researchLink(nextEvent.symbol, prefix)}?tab=News`}
                    >
                      <span>
                        <strong>{nextEvent.symbol}</strong>
                        <ArrowUpRight size={14} aria-hidden="true" />
                      </span>
                      <span>
                        {nextEvent.kind}
                        {heldSymbols.has(nextEvent.symbol) ? " · Held" : ""}
                      </span>
                      <time dateTime={nextEvent.date}>
                        {nextEvent.date === day
                          ? "Scheduled today"
                          : dateLabel(nextEvent.date)}
                      </time>
                    </Link>
                  ) : (
                    <p className={homeStyles.calendarState} role="status">
                      <span>
                        {feed.loading
                          ? "Checking upcoming events…"
                          : !calendarReady
                            ? "Calendar coverage is incomplete."
                            : "No upcoming events returned for the next 7 days."}
                      </span>
                    </p>
                  )}
                  {(eventGroups.length > 0 || brief.reported.length > 0) && (
                    <details className={homeStyles.calendarDetails}>
                      <summary>Full company calendar</summary>
                      <p className="home-source-note">
                        Next 7 days · held companies first on each date. Recent
                        earnings are listed separately.
                      </p>
                      {eventGroups.length ? (
                        <div className="home-event-groups">
                          {eventGroups.map((group) => (
                            <div className="home-event-day" key={group.date}>
                              <time dateTime={group.date}>
                                {new Intl.DateTimeFormat("en-US", {
                                  weekday: "short",
                                  month: "short",
                                  day: "numeric",
                                  timeZone: "UTC",
                                }).format(Date.parse(group.date))}
                              </time>
                              <div>
                                {group.events.map((event) => (
                                  <Link
                                    className="home-event-row"
                                    key={`${event.symbol}:${event.kind}`}
                                    href={researchLink(event.symbol, prefix)}
                                  >
                                    <span>
                                      <strong>{event.symbol}</strong>
                                      <span>
                                        {event.kind}
                                        {heldSymbols.has(event.symbol)
                                          ? " · Held"
                                          : ""}
                                      </span>
                                      {/earnings/i.test(event.kind) && (
                                        <b
                                          className={`earnings-status earnings-${earningsEventState(event, day).status}`}
                                        >
                                          {earningsEventState(event, day).label}
                                        </b>
                                      )}
                                      <small>
                                        {event.detail || "Time not confirmed"}
                                      </small>
                                      {/earnings/i.test(event.kind) && (
                                        <EarningsNumbers
                                          event={event}
                                          today={day}
                                        />
                                      )}
                                    </span>
                                    <ArrowUpRight size={16} />
                                  </Link>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {brief.reported.length > 0 && (
                        <div
                          className="home-reported-results"
                          aria-label="Recently reported earnings"
                        >
                          <h3>
                            Recently reported{" "}
                            <span>{brief.reported.length}</span>
                          </h3>
                          {brief.reported.map((event) => (
                            <Link
                              className="home-event-row"
                              key={`${event.symbol}:${event.date}`}
                              href={researchLink(event.symbol, prefix)}
                            >
                              <span>
                                <strong>{event.symbol}</strong>
                                <b className="earnings-status earnings-reported">
                                  Results reported
                                </b>
                                <small>{dateLabel(event.date)}</small>
                                <EarningsNumbers event={event} today={day} />
                              </span>
                              <ArrowUpRight size={16} />
                            </Link>
                          ))}
                        </div>
                      )}
                    </details>
                  )}
                  {!feed.loading &&
                    eventGroups.length > 0 &&
                    !readiness.eventsReady && (
                      <p className="home-source-note">
                        These dates are available. Some company events could not
                        be checked.
                      </p>
                    )}
                  {eventGroups.length > 0 && (feed.loading || feed.error) && (
                    <p className="home-source-note" role="status">
                      {feed.loading
                        ? "Checking events…"
                        : "Some events could not be checked."}
                    </p>
                  )}
                </section>
              </div>
            )}
          </section>
        </div>
        <div
          className={edition.reviewPanel}
          role="region"
          aria-label="Compare contributions"
          id="today-review-compare"
          hidden={openReview !== "compare"}
        >
          <ContributionCompare
            symbols={symbols}
            prefix={prefix}
            expanded={openReview === "compare"}
          />
        </div>
        {symbols.length > 0 && (
          <div
            className={edition.reviewPanel}
            role="region"
            aria-label="Market radar"
            id="today-review-radar"
            hidden={openReview !== "radar"}
          >
            {openReview === "radar" && (
              <HomeRadar
                research={loadedResearch}
                requested={symbols}
                prefix={prefix}
                demo={!!demo}
                asOf={day}
              />
            )}
          </div>
        )}
        <div
          className={edition.reviewPanel}
          role="region"
          aria-label="Daily note"
          id="today-review-note"
          hidden={openReview !== "note"}
        >
          <aside
            className={homeStyles.dailyThought}
            data-edition-note=""
            aria-label="Auryn thought"
          >
            <Lightbulb size={18} aria-hidden="true" />
            <div>
              <span>
                <strong>Auryn thought</strong>{" "}
                <time dateTime={day}>{dateLabel(day)}</time>
              </span>
              <p>{dailyPerspective(day)}</p>
            </div>
          </aside>
        </div>
      </section>
    </section>
  );
}

function HomeCompany({
  symbol,
  row,
  prefix,
}: {
  symbol: string;
  row?: QuoteRows[string];
  prefix: string;
}) {
  const change = visibleMove(symbol, row?.quote);
  return (
    <Link
      className="home-company"
      prefetch={false}
      href={researchLink(symbol, prefix)}
    >
      <SecurityLogo symbol={symbol} />
      <span>
        <strong>{row?.company?.name || symbol}</strong>
        <small>{symbol}</small>
      </span>
      <CompanySparkline symbol={symbol} withinLink />
      <span className="row-quote">
        <strong>{amount(row?.quote?.price, row?.quote?.currency)}</strong>
        <small
          className={
            change == null || change === 0
              ? "muted"
              : change < 0
                ? "negative"
                : "green"
          }
        >
          {percent(change, true)}
        </small>
        {row?.quote?.asOf && (
          <time className="home-quote-asof" dateTime={row.quote.asOf}>
            {quoteLabel(symbol, row.quote)}
          </time>
        )}
      </span>
    </Link>
  );
}
