"use client";
import PanelProgress from "./PanelProgress";
import {
  ChevronLeft,
  ChevronRight,
  PanelsTopLeft,
  Gauge,
  Telescope,
  ChartColumn,
  Scale,
  Users,
  Newspaper,
  Layers,
} from "lucide-react";
import ResearchOpening, { openResearch } from "./ResearchOpening";
import headerPaceStyles from "./ResearchHeaderPace.module.css";
import workspacePaceStyles from "./WorkspacePace.module.css";
import {
  navigateSelection,
  observeResearchRail,
} from "@/lib/selection-navigation";
import { currentPace } from "@/lib/current-pace";
import {
  lensForSection,
  supportsResearchSection,
} from "@/lib/reference-navigation";
import cockpit from "./ReferenceCockpit.module.css";
import CleanResearchOverview from "./CleanResearchOverview";
import clean from "./CleanResearchOverview.module.css";
import ResearchWorkspace from "./ResearchWorkspace";
import { useWorkspacePreferences } from "./WorkspacePreferences";
import { customerText } from "@/lib/customer-language";
import { pacePeriods, PACE_LEVELS } from "@/lib/pace-presentation";
import PaceReadings from "./PaceReadings";
import { startQuotePolling } from "@/lib/quote-refresh";
import { FeatureGate, useAccess } from "./Access";
import FreeSnapshot from "./FreeSnapshot";
import type { Feature } from "@/lib/access-policy";
import StockFacts, { QuoteContext } from "./StockFacts";
import { useResearchPreferences } from "./ResearchPreferences";
import { researchTabTarget } from "@/lib/research-interaction";
import dynamic from "next/dynamic";
import Link from "next/link";
import { rememberCompany } from "@/lib/quick-search";
import useLivePrices from "./useLivePrices";
import { quoteHealth } from "@/lib/quote-health";
import { disconnectedSession, mergePriceTick } from "@/lib/live-price";
import {
  cachedQuotes,
  publishQuotes,
  subscribeQuotes,
} from "@/lib/shared-quotes";
import { retainResearchQuote } from "@/lib/research-quote";
// Only the active lens downloads its evidence UI; no speculative provider requests.
const SentiSensePanels = dynamic(() => import("./SentiSensePanels"), {
  loading: () => <PanelProgress label="Opening evidence" />,
});
const EventsLens = dynamic(
  () => import("./DirectResearchLenses").then((module) => module.EventsLens),
  {
    loading: () => <PanelProgress label="Opening events" />,
  },
);
const IndicatorsLens = dynamic(
  () =>
    import("./DirectResearchLenses").then((module) => module.IndicatorsLens),
  {
    loading: () => <PanelProgress label="Opening indicators" />,
  },
);
const HistoricalRisk = dynamic(() => import("./HistoricalRisk"));
const ValueStudio = dynamic(() => import("./ValueStudio"), {
  loading: () => <PanelProgress label="Opening valuation" />,
});
const OptionsDesk = dynamic(() => import("./OptionsDesk"), {
  loading: () => <PanelProgress label="Opening options" />,
});

const FinancingContext = dynamic(() => import("./FinancingContext"), {
  loading: () => <PanelProgress label="Loading financing" />,
});
const BusinessHistory = dynamic(() => import("./BusinessHistory"), {
  loading: () => <PanelProgress label="Loading business history" />,
});
import { headerMarketContext } from "@/lib/business-history";
const BusinessMap = dynamic(() => import("./BusinessMap"), {
  loading: () => <PanelProgress label="Loading company details" />,
});
const PeerPerformance = dynamic(() => import("./PeerPerformance"));
const TimingContext = dynamic(() => import("./TimingContext"));
const DecisionWorkspace = dynamic(() => import("./DecisionWorkspace"));
const DecisionWatch = dynamic(() => import("./DecisionWatch"));
const ResearchNotes = dynamic(() => import("./ResearchNotes"), {
  loading: () => <PanelProgress label="Opening saved research" />,
});
const CompanyBrief = dynamic(() => import("./CompanyBrief"), {
  loading: () => <PanelProgress label="Opening export tools" />,
});
import {
  selectedEnds,
  subscribe as subscribePeriod,
} from "@/lib/scenario-period";
import {
  Suspense,
  useMemo,
  useState,
  useRef,
  useCallback,
  useEffect,
  useSyncExternalStore,
} from "react";
import { researchLink } from "@/lib/approved-workspace";
import { useRouter, useSearchParams } from "next/navigation";
import { Bookmark, RefreshCw, ChartCandlestick, LineChart } from "lucide-react";
import type {
  Research as ResearchData,
  Candle,
  Company,
  Quote,
} from "@/lib/types";
import { perspective } from "@/lib/analysis";
import { restoreWhenReady, browserScrollEnvironment } from "@/lib/navigation";
import { KeyFinancialMetrics, CaseHighlights } from "./ResearchOverview";
import {
  amount,
  percent,
  dateLabel,
  quoteStatus,
  stockHeaderSession,
  sessionMove,
  extendedWindow,
} from "@/lib/format";
import { useProduct, useResource } from "./Session";
import { SecurityLogo, Help, Notice, Empty, DataStamp } from "./Ui";
import PriceStudyChart from "./PriceStudyChart";
const Financials = dynamic(() => import("./FinancialPicture"), {
  loading: () => <PanelProgress label="Loading financials" />,
});
const TechnicalPicture = dynamic(() =>
  import("./ResearchDetails").then((module) => module.TechnicalPicture),
);
const OwnershipPicture = dynamic(() => import("./OwnershipPicture"));
function ResearchTabIcon({ section }: { section: string }) {
  const Icon = (
    {
      Snapshot: PanelsTopLeft,
      Pace: Gauge,
      Analysts: Telescope,
      Financials: ChartColumn,
      Valuation: Scale,
      Thesis: Users,
      News: Newspaper,
      Technicals: ChartCandlestick,
      Options: Layers,
    } as Record<string, typeof Gauge>
  )[section];
  return Icon ? <Icon size={16} strokeWidth={1.8} aria-hidden="true" /> : null;
}
const LocalInsight = dynamic(() => import("./LocalInsight"));
import { groupHistory } from "@/lib/chart-period";
const DcaResearch = dynamic(() => import("./DcaResearch"), {
  loading: () => <PanelProgress label="Loading Pace" />,
});
import experience from "./IntegratedExperience.module.css";
import tabVisuals from "./ResearchTabVisuals.module.css";
import plaidResearch from "./ResearchPlaid.module.css";
import deskLayout from "./ResearchDeskLayout.module.css";
import { selectPriceReference, settledPriceBars } from "@/lib/price-reference";
import { movementContext } from "@/lib/movement-context";
import PaceHelp from "./PaceHelp";
import { paceCode } from "@/lib/pace-presentation";

import DecisionBrief from "./DecisionBrief";
const TargetsEstimates = dynamic(() => import("./TargetsEstimates"), {
  loading: () => <PanelProgress label="Loading estimates" />,
});
const AnalystRatings = dynamic(() => import("./AnalystRatings"), {
  loading: () => <PanelProgress label="Loading ratings" />,
});

const OptionsPositioningOverview = dynamic(
  () => import("./OptionsPositioningOverview"),
);
const tabs = [
  "Snapshot",
  "Thesis",
  "Financials",
  "Valuation",
  "Technicals",
  "Analysts",
  "News",
  "Advanced",
  "Options",
  "Pace",
] as const;
const ranges = [
  "1D",
  "1W",
  "1M",
  "3M",
  "6M",
  "YTD",
  "1Y",
  "5Y",
  "ALL",
] as const;
export default function Research({ symbol }: { symbol: string }) {
  const { access } = useAccess();
  const workspacePreferences = useWorkspacePreferences();
  const technicalsHidden =
    workspacePreferences.preferences.hiddenSignals?.includes("technicals") ??
    false;
  const rangeTouched = useRef(false);
  const { preferences } = useResearchPreferences();
  const companyRouter = useRouter();
  const params = useSearchParams();
  const requestedTab = params.get("tab");
  const reviewingNote =
    requestedTab === "Thesis" && params.get("view") === "notes";
  const noteTarget = useRef<HTMLDetailsElement>(null);
  const { demo, workspace, mutate, cache } = useProduct();
  const [, sharedRevision] = useState(0);
  useEffect(
    () =>
      subscribeQuotes(cache, (symbols) => {
        if (symbols.includes(symbol)) sharedRevision((n) => n + 1);
      }),
    [cache, symbol],
  );
  const resource = useResource<ResearchData>(
      `research/${encodeURIComponent(symbol.replace("/", "-"))}`,
      demo?.research[symbol],
      300000,
    ),
    baseResearch = resource.data;
  // A just-retrieved, usable quote already accompanies a full company report.
  const hasCurrentPrice = useMemo(() => {
    const received = Date.parse(baseResearch?.retrievedAt ?? "");
    const supplied = quoteHealth(baseResearch?.quote);
    const age = Date.now() - received;
    if (baseResearch?.company.assetType === "stock" && extendedWindow())
      return false;
    return !!supplied?.price && !supplied.stale && age >= 0 && age < 60000;
  }, [baseResearch]);
  const latestQuote = useResource<
    Record<string, { company: Company; quote: Quote }>
  >(
    baseResearch
      ? `quotes?symbols=${encodeURIComponent(symbol)}&sessions=1`
      : null,
    demo
      ? ({
          [symbol]: {
            company: demo.research[symbol]?.company,
            quote: demo.research[symbol]?.quote,
          },
        } as Record<string, { company: Company; quote: Quote }>)
      : undefined,
    60000,
    hasCurrentPrice,
  );
  useEffect(() => {
    if (baseResearch?.company && baseResearch.company.symbol === symbol)
      rememberCompany(cache, baseResearch.company);
  }, [cache, baseResearch?.company, symbol]);
  const refreshQuote = useRef(latestQuote.refresh);
  refreshQuote.current = latestQuote.refresh;
  useEffect(() => {
    if (demo || !baseResearch) return;
    return startQuotePolling(() => refreshQuote.current(), undefined, [symbol]);
  }, [symbol, demo, baseResearch]);
  const live = useLivePrices([symbol], !!demo || !baseResearch);
  const retainedQuote = useRef<{ symbol: string; quote: Quote | undefined }>({
    symbol,
    quote: undefined,
  });
  const priorQuote =
    retainedQuote.current.symbol === symbol
      ? retainedQuote.current.quote
      : undefined;
  const observedRest = retainResearchQuote(
    retainResearchQuote(priorQuote, baseResearch?.quote),
    retainResearchQuote(
      latestQuote.data?.[symbol]?.quote,
      cachedQuotes(cache, [symbol])[symbol]?.quote,
    ),
  );
  const restQuote = quoteHealth(
    latestQuote.error && observedRest
      ? { ...observedRest, stale: true }
      : observedRest,
  );
  const streamedQuote = live.ticks[symbol]
    ? mergePriceTick(restQuote, {
        ...live.ticks[symbol],
        session: live.connected
          ? live.ticks[symbol].session
          : disconnectedSession(live.ticks[symbol].session),
      })
    : !live.connected && restQuote && /^Live/.test(restQuote.session)
      ? { ...restQuote, session: disconnectedSession(restQuote.session) }
      : restQuote;
  const nextQuote = quoteHealth(
    retainResearchQuote(observedRest, streamedQuote),
  );
  // A clock tick can produce a fresh object for the same stale observation.
  // Keep evidence stable unless a field (including freshness) really changed.
  const currentQuote =
    priorQuote &&
    nextQuote &&
    Object.keys(priorQuote).length === Object.keys(nextQuote).length &&
    (Object.keys(nextQuote) as (keyof Quote)[]).every(
      (key) =>
        Object.hasOwn(priorQuote, key) &&
        Object.is(priorQuote[key], nextQuote[key]),
    )
      ? priorQuote
      : nextQuote;
  retainedQuote.current = { symbol, quote: currentQuote };
  useEffect(() => {
    if (!demo && currentQuote && baseResearch?.company)
      publishQuotes(cache, {
        [symbol]: { company: baseResearch.company, quote: currentQuote },
      });
  }, [cache, demo, symbol, currentQuote, baseResearch?.company]);
  const r = useMemo(
    () =>
      baseResearch &&
      currentQuote &&
      retainResearchQuote(baseResearch.quote, currentQuote) === currentQuote
        ? {
            ...baseResearch,
            quote: currentQuote,
            priceObservedAt: demo
              ? baseResearch.retrievedAt
              : new Date().toISOString(),
          }
        : baseResearch,
    [baseResearch, currentQuote, demo],
  );
  const [move, setMove] = useState(10);
  const [expandedCompany, setExpandedCompany] = useState<string | null>(null);
  const [selectedTab, setTab] = useState<(typeof tabs)[number]>(
      () =>
        tabs.find(
          (t) =>
            t ===
            (requestedTab ?? cache?.get(`view:research:${symbol}:tab`)?.value),
        ) ?? "Snapshot",
    ),
    [range, setRange] = useState<(typeof ranges)[number]>("1Y"),
    [style, setStyle] = useState<"line" | "candles">("line"),
    [notice, setNotice] = useState(""),
    [saving, setSaving] = useState(false),
    [frequency, setFrequency] = useState<"Daily" | "Weekly" | "Monthly">(
      "Daily",
    );
  useEffect(() => {
    if (
      workspacePreferences.ready &&
      !rangeTouched.current &&
      ranges.includes(
        workspacePreferences.preferences.chartRange as (typeof ranges)[number],
      )
    )
      setRange(
        workspacePreferences.preferences.chartRange as (typeof ranges)[number],
      );
  }, [workspacePreferences.ready, workspacePreferences.preferences.chartRange]);
  // A ticker change can carry a stock-only lens into a crypto report.
  // Resolve the pane and its controls together as soon as the asset is known.
  const visible = tabs.filter((section) =>
    supportsResearchSection(section, r?.company.assetType),
  );
  const tab = visible.includes(selectedTab) ? selectedTab : "Snapshot";
  const fiscalEnd = useSyncExternalStore(
    subscribePeriod,
    () => selectedEnds.get(symbol) ?? "",
    () => "",
  );
  const [retainedCharts, setRetainedCharts] = useState<string[]>(() =>
    tab === "Snapshot" || tab === "Technicals" ? [tab] : [],
  );
  // Same-company links update the route without remounting this component.
  useEffect(() => {
    const next = tabs.find((value) => value === requestedTab);
    if (!next) return;
    setExpandedCompany(null);
    setTab(next);
    if (next === "Snapshot" || next === "Technicals")
      setRetainedCharts((old) => (old.includes(next) ? old : [...old, next]));
  }, [requestedTab]);
  // Keep navigation choices local to this mounted company workspace.
  type Section = (typeof tabs)[number];
  const [choices, setChoices] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!reviewingNote || tab !== "Thesis" || !r?.company.symbol) return;
    const target = noteTarget.current;
    if (!target) return;
    target.open = true;
    target.scrollIntoView({ block: "start" });
  }, [reviewingNote, tab, r?.company.symbol]);
  function detailChoice(key: string) {
    const id = symbol + ":" + key;
    return {
      initialSelection: choices[id] ?? 0,
      onSelection: (index: number) =>
        setChoices((previous) => ({ ...previous, [id]: index })),
    };
  }
  const primaryRail = useRef<HTMLElement | null>(null);
  const railStep = (side: "before" | "after") => {
    const forward = side === "after";
    const Arrow = forward ? ChevronRight : ChevronLeft;
    return (
      <span data-rail-edge={side}>
        <button
          type="button"
          tabIndex={-1}
          aria-label={
            forward
              ? "Show later research sections"
              : "Show earlier research sections"
          }
          onClick={() => {
            const rail = primaryRail.current;
            if (!rail) return;
            // Overlap by a full label. Panning back from the first page
            // must return to zero even when the labels differ in width.
            const step = Math.max(44, rail.clientWidth - 144);
            rail.scrollLeft += forward ? step : -step;
          }}
        >
          <Arrow aria-hidden="true" size={17} />
        </button>
      </span>
    );
  };
  const researchNavigation = useCallback((rail: HTMLElement | null) => {
    primaryRail.current = rail;
    const release = observeResearchRail(rail);
    return () => {
      primaryRail.current = null;
      release?.();
    };
  }, []);
  // Keep chart instances and their zoom intact. Only the latest selection can
  // reposition the desk, even on rapid taps.
  const scrollFrame = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      if (scrollFrame.current !== undefined)
        cancelAnimationFrame(scrollFrame.current);
    },
    [],
  );
  const switchTab = (
    next: (typeof tabs)[number],
    anchor?: "peer-comparison",
  ) => {
    if (next !== tab) {
      setExpandedCompany(null);
    }
    if (next === "Technicals" || next === "Snapshot")
      setRetainedCharts((old) => (old.includes(next) ? old : [...old, next]));
    setTab(next);
    cache.set(`view:research:${symbol}:tab`, { at: Date.now(), value: next });
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    if (next !== "Thesis" && url.searchParams.get("view") === "notes")
      url.searchParams.delete("view");
    window.history.replaceState(null, "", url);
    if (scrollFrame.current !== undefined)
      cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = undefined;
      if (anchor === "peer-comparison") {
        const target = document.getElementById(anchor);
        if (target instanceof HTMLDetailsElement) target.open = true;
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({
          block: "start",
          // Finish this jump before a subsequent tap can replace the pane.
          behavior: "instant",
        });
        return;
      }
      const navigation = primaryRail.current;
      const content = document.getElementById("content");
      if (!navigation || !content) return;
      // A pinned rail's rendered top stays constant as the pane scrolls.
      // Its flow marker still points to the start of the selected section.
      const top = (
        navigation.previousElementSibling ?? navigation
      ).getBoundingClientRect().top;
      const bounds = content.getBoundingClientRect();
      if (content.dataset.workspaceScroll === "true") {
        const current = content.scrollTop;
        const target = researchTabTarget(
          undefined,
          current,
          current + top,
          bounds.top,
        );
        if (target !== current || top > bounds.bottom - 100)
          content.scrollTo({
            top:
              top > bounds.bottom - 100 ? current + top - bounds.top : target,
            behavior: "instant",
          });
      } else if (top < 72 || top > window.innerHeight - 100) {
        window.scrollTo({
          top: window.scrollY + top - 80,
          behavior: "instant",
        });
      }
    });
  };
  const intraday = range === "1D" || range === "1W";
  const history = r?.history;
  const demoShort = useMemo(
    () =>
      demo && history ? { candles: rangeBars(history, range) } : undefined,
    [demo, history, range],
  );
  const short = useResource<{ candles: Candle[]; source?: string }>(
    intraday
      ? `chart/${encodeURIComponent(symbol.replace("/", "-"))}?range=${range}`
      : null,
    demoShort,
    60000,
  );
  const bars = useMemo(
    () =>
      intraday
        ? (short.data?.candles ?? [])
        : history
          ? rangeBars(history, range)
          : [],
    [intraday, short.data, history, range],
  );
  const chartBars = useMemo(
    () => (frequency === "Daily" ? bars : groupHistory(bars, frequency)),
    [bars, frequency],
  );
  const p = useMemo(() => (r ? perspective(r) : null), [r]);
  async function save() {
    setSaving(true);
    setNotice("");
    try {
      await mutate({
        op: workspace?.watchlist.some((x) => x.symbol === symbol)
          ? "unwatch"
          : "watch",
        symbol,
      });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not update watchlist.");
    } finally {
      setSaving(false);
    }
  }
  if (!r || !p) {
    return resource.loading ? (
      <ResearchOpening symbol={symbol} />
    ) : (
      <Empty
        title={`Open ${symbol} research`}
        action={
          <button className="button" onClick={resource.refresh}>
            Try again
          </button>
        }
      >
        {resource.error ||
          "Refresh the sources or confirm the exchange listing in search."}
      </Empty>
    );
  }
  const crypto = r.company.assetType === "crypto",
    saved = workspace?.watchlist.some((x) => x.symbol === symbol);
  const activeLens = lensForSection(tab)!;
  const intervalControls =
    tab === "Technicals" ? (
      <div className="segments" aria-label="Chart interval">
        {(["Daily", "Weekly", "Monthly"] as const).map((v) => (
          <button
            key={v}
            className={frequency === v ? "active" : ""}
            aria-pressed={frequency === v}
            onClick={() => {
              setFrequency(v);
              rangeTouched.current = true;
              setRange(v === "Monthly" ? "5Y" : "1Y");
            }}
          >
            {v}
          </button>
        ))}
      </div>
    ) : undefined;
  function changePeriod(x: (typeof ranges)[number]) {
    rangeTouched.current = true;
    setRange(x);
    if (x === "1D" || x === "1W") setFrequency("Daily");
  }
  const chart = (
    <section className="plot-section">
      <header className="row between chart-head">
        <h3>
          <LineChart size={18} aria-hidden="true" /> Price history
        </h3>
        <select
          aria-label="Price history period"
          className="mobile-period"
          value={range}
          onChange={(e) => changePeriod(ranges[e.target.selectedIndex])}
        >
          {ranges.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
        <div className="ranges" aria-label="Chart period">
          {ranges.map((x) => (
            <button
              key={x}
              aria-pressed={range === x}
              onClick={() => changePeriod(x)}
            >
              {x}
            </button>
          ))}
        </div>
      </header>
      {bars.length ? (
        <PriceStudyChart
          research={r}
          controls={intervalControls}
          onOptions={undefined}
          bars={chartBars}
          range={frequency === "Daily" ? range : `${range} ${frequency}`}
          style={style}
          contrast={tab === "Snapshot"}
          compact={tab === "Snapshot"}
        />
      ) : (
        <>
          {intervalControls}
          <div className="chart-empty" role="status">
            {short.loading
              ? "Loading this period…"
              : short.error || "No observations in this period."}
          </div>
        </>
      )}
      <div className="chart-note" data-compact-chart={tab === "Snapshot"}>
        <DataStamp
          source={
            intraday
              ? (short.data?.source ?? "Price history")
              : (r.historySource ?? "Price history")
          }
          asOf={bars.at(-1)?.time}
          status={intraday ? "Intraday history" : undefined}
        />
        <div className="segments">
          <button
            aria-pressed={style === "line"}
            onClick={() => setStyle("line")}
          >
            <LineChart size={15} aria-hidden="true" /> Line
          </button>
          <button
            aria-pressed={style === "candles"}
            onClick={() => setStyle("candles")}
          >
            <ChartCandlestick size={15} aria-hidden="true" /> Candles
          </button>
        </div>
      </div>
    </section>
  );
  const headerNow = demo ? Date.parse(r.retrievedAt) : Date.now();
  const headerReference = selectPriceReference(r, headerNow);
  const mastBars = settledPriceBars(r, headerNow);
  const mastLatest = mastBars.at(-1);
  const mastBoundary = mastLatest
    ? new Date(Date.parse(mastLatest.time) - 364 * 86400000)
        .toISOString()
        .slice(0, 10)
    : null;
  const mastYear = mastBoundary
    ? mastBars.filter((b) => b.time >= mastBoundary)
    : [];
  const fullMastYear = Boolean(
    mastBoundary &&
      mastBars[0]?.time <= mastBoundary &&
      mastYear.length >= (r.company.assetType === "crypto" ? 360 : 240) &&
      mastYear.every(
        (b, i) =>
          !i ||
          Date.parse(b.time) - Date.parse(mastYear[i - 1].time) <= 7 * 86400000,
      ),
  );
  const mastRange =
    mastLatest && mastYear.length >= 2
      ? {
          low: Math.min(...mastYear.map((b) => b.close)),
          high: Math.max(...mastYear.map((b) => b.close)),
          last: mastLatest.close,
        }
      : null;
  const headerMovement = movementContext(r, [], { now: headerNow });
  const session = stockHeaderSession(
    symbol,
    r.quote,
    headerReference?.basis,
    mastLatest,
    new Date(headerNow),
  );
  const { phase } = session;
  const headerChange = !headerReference
    ? null
    : phase
      ? session.change
      : !headerMovement.changeFrom && headerMovement.change === 0
        ? sessionMove(symbol, r.quote)
        : headerMovement.change;
  const sessionDetail = demo ? null : session.note;
  const rangeNote = mastRange ? session.rangeNote : null;
  const headerContext = headerMarketContext(r);
  const headerPaceNow = demo ? Date.parse(r.retrievedAt) : Date.now();
  const headerPaceState = currentPace(
    { ...p?.dca.confirmed, forming: p?.dca.forming },
    headerPaceNow,
  );
  const headerPaceProvisional = headerPaceState.provisional;
  const headerPace = headerPaceProvisional
    ? (p?.dca.forming ?? null)
    : headerPaceState.historicalLevel !== null &&
        Date.parse(headerPaceState.historicalDate ?? "") <= headerPaceNow
      ? (p?.dca.confirmed ?? null)
      : null;
  const headerPaceCarry = headerPace !== null && headerPaceState.level === null;
  const paceReading = (
    <div
      className={`${headerPaceStyles.pace} ${workspacePaceStyles.palette}`}
      data-pace-level={headerPace?.multiplier ?? "unavailable"}
    >
      <span className={headerPaceStyles.paceDot} aria-hidden="true" />
      {headerPace ? (
        <span className={headerPaceStyles.paceText}>
          <span>{headerPaceCarry ? "Last completed" : "Pace"}</span>
          <span className={headerPaceStyles.paceStatus}>
            {headerPace.multiplier === 1
              ? "Watch"
              : PACE_LEVELS[headerPace.multiplier]}
          </span>
          <span className={headerPaceStyles.paceLevel}>
            · {paceCode(headerPace.multiplier)}
            {headerPaceProvisional ? "*" : ""}
            {headerPaceCarry ? "†" : ""}
          </span>
        </span>
      ) : (
        <span className={headerPaceStyles.paceUnavailable}>
          Pace unavailable
        </span>
      )}
      <span className={headerPaceStyles.mobileCode}>
        {headerPace ? paceCode(headerPace.multiplier) : "—"}
        {(headerPaceProvisional || headerPaceCarry) && (
          <sup aria-hidden="true">{headerPaceProvisional ? "*" : "†"}</sup>
        )}
      </span>
      {headerPaceProvisional && (
        <span className="sr-only">Provisional current-month reading</span>
      )}
      {headerPaceCarry && (
        <span className="sr-only">
          Last completed month; current reading unavailable
        </span>
      )}
      <Help label="this Pace reading">
        {headerPace && (
          <p>
            {paceCode(headerPace.multiplier)} ·{" "}
            {PACE_LEVELS[headerPace.multiplier]}
          </p>
        )}
        {headerPace ? (
          <>
            <p>
              {headerPaceProvisional
                ? "* Current month · provisional"
                : headerPaceCarry
                  ? "† Last completed month; current reading unavailable"
                  : "Completed month"}{" "}
              · {headerPace.month}
            </p>
            <p>{headerPace.reason}</p>
          </>
        ) : (
          <p>
            {p?.dca.reason || "A reliable monthly reading is not available."}
          </p>
        )}
        <p>
          Price conditions only, not business quality or a trade instruction. A
          provisional reading can change before month-end.
        </p>
      </Help>
    </div>
  );
  return (
    <article
      className={`research-page approved-research-page ${cockpit.root} ${plaidResearch.root}`}
      data-auryn-studio="research"
      data-research-mode={preferences.detail}
      data-active-lens={activeLens.sections[0]}
      data-reading-layout={tab === "Technicals" ? "technical" : undefined}
    >
      <div className={headerPaceStyles.summary} data-stock-summary="">
        <header
          data-company-mast=""
          className={`${experience.stockHeader} ${headerPaceStyles.header}`}
          data-auryn-banner="stock"
          data-quote-expanded={expandedCompany === symbol}
        >
          <div
            className={`${experience.stockIdentity} ${headerPaceStyles.identity}`}
          >
            <SecurityLogo symbol={symbol} size={40} />
            <div>
              <h1 title={r.company.name}>
                <span className={headerPaceStyles.desktopName}>
                  {r.company.name}
                </span>
                <span className={headerPaceStyles.mobileName}>
                  {r.company.name}
                </span>
              </h1>
              <div className={cockpit.identityMeta}>
                <span>
                  <span className="desktop-symbol">{symbol}</span>{" "}
                  <label
                    className="ticker-switch"
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <span aria-hidden="true">
                      {symbol}
                      <ChevronRight size={14} />
                    </span>
                    <span className="sr-only">Company</span>
                    <select
                      aria-label="Research company"
                      value={symbol}
                      onChange={(event) => {
                        if (!demo) openResearch(cache, event.target.value);
                        companyRouter.push(
                          researchLink(
                            event.target.value,
                            demo && demo.routePrefix !== "" ? "/preview" : "",
                          ) +
                            "?tab=" +
                            encodeURIComponent(tab),
                        );
                      }}
                    >
                      {Array.from(
                        new Set([
                          symbol,
                          ...(workspace?.positions
                            ?.filter(
                              (p) => p.assetType !== "cash" && p.quantity > 0,
                            )
                            .map((p) => p.symbol) ?? []),
                          ...(workspace?.watchlist?.map(
                            (item) => item.symbol,
                          ) ?? []),
                        ]),
                      ).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>{" "}
                  · {r.company.exchange || "Listing"}
                  <span className={headerPaceStyles.currency}>
                    {" "}
                    · {r.quote.currency}
                  </span>
                </span>
                {headerContext.sector && (
                  <span className={headerPaceStyles.sector}>
                    {headerContext.sector}
                  </span>
                )}
                <Help label="Company facts and source dates">
                  <p>
                    {r.company.name}
                    {headerContext.sector ? ` · ${headerContext.sector}` : ""}
                  </p>
                  <StockFacts research={r} completed={mastBars} />
                  {r.issues.map((issue) => (
                    <p key={issue}>{customerText(issue)}</p>
                  ))}
                  <button
                    className="button"
                    disabled={resource.loading}
                    onClick={resource.refresh}
                  >
                    <RefreshCw size={17} aria-hidden="true" />
                    Refresh research data
                  </button>
                </Help>
              </div>
              {tab !== "Snapshot" && tab !== "Pace" && (
                <div className={headerPaceStyles.paceDesktop}>
                  {paceReading}
                </div>
              )}
            </div>
          </div>
          <div className={`${experience.stockPrice} ${headerPaceStyles.price}`}>
            <div className={`quote ${headerPaceStyles.quote}`}>
              <div className={headerPaceStyles.priceMetrics}>
                <strong className="num">
                  {amount(
                    headerReference?.price ?? r.quote.price,
                    r.quote.currency,
                  )}
                </strong>
                <span
                  className={
                    headerChange == null || headerChange === 0
                      ? ""
                      : headerChange < 0
                        ? "au-negative"
                        : "au-positive"
                  }
                >
                  {headerChange != null && (
                    <>
                      <span className="sr-only">Session change </span>
                      {percent(headerChange, true)}
                    </>
                  )}
                  <Help label="How this price change is calculated">
                    <p>
                      {headerChange == null
                        ? phase === "After-hours"
                          ? "The same day’s regular close is missing or needs verification. The chart uses the last completed close."
                          : "No verified comparison is available for this observation."
                        : headerMovement.priceBasis === "settled-close"
                          ? `This change compares completed daily closes${headerMovement.changeFrom ? ` against ${dateLabel(headerMovement.changeFrom)}` : ""}. It does not describe a live trading-session move.`
                          : phase === "After-hours"
                            ? "After-hours change is measured from the same day’s regular close. The daily move in your lists uses the previous trading day’s close."
                            : phase === "Premarket"
                              ? "Premarket change is measured from the previous trading day’s regular close."
                              : "This change follows the quote source’s session comparison. The quote’s session and timestamp appear below the price; extended-hours and regular-session comparisons can differ."}
                    </p>
                    <p
                      data-source-ref={
                        (headerReference?.basis === "settled-close"
                          ? r.historySource
                          : r.quote.source) || undefined
                      }
                    >
                      Displayed price source:{" "}
                      {customerText(
                        headerReference?.basis === "settled-close"
                          ? r.historySource
                          : r.quote.source,
                      ) || "not supplied"}
                      .
                      {headerReference?.basis === "settled-close" &&
                        " This is a completed daily close; its date is not an intraday timestamp."}
                    </p>
                  </Help>
                </span>
              </div>
              {tab !== "Snapshot" && tab !== "Pace" && (
                <div className={headerPaceStyles.paceMobile}>{paceReading}</div>
              )}
              <DataStamp
                source={
                  headerReference?.basis === "settled-close"
                    ? r.historySource
                    : r.quote.source
                }
                asOf={headerReference?.asOf ?? r.quote.asOf}
                status={
                  headerReference?.basis === "settled-close"
                    ? "Latest close"
                    : r.quote.stale
                      ? quoteStatus(symbol, r.quote)
                      : r.quote.session === "Last available quote"
                        ? "Quote"
                        : r.quote.session
                }
              />
            </div>
          </div>
          <button
            className={`icon-button ${headerPaceStyles.watch}`}
            aria-label={saved ? "Remove from watchlist" : "Save to watchlist"}
            aria-pressed={saved}
            disabled={saving}
            onClick={save}
          >
            <Bookmark size={20} fill={saved ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            className={headerPaceStyles.expandQuote}
            aria-label="Quote details"
            aria-expanded={expandedCompany === symbol}
            aria-controls={
              expandedCompany === symbol ? "quote-facts" : undefined
            }
            onClick={() =>
              setExpandedCompany((current) =>
                current === symbol ? null : symbol,
              )
            }
          >
            <span>{expandedCompany === symbol ? "Less" : "Details"}</span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </header>

        {mastRange && (
          <div
            className={headerPaceStyles.mastRange}
            data-closing-range=""
            aria-label={
              fullMastYear
                ? "52-week closing price range"
                : "Available closing price range"
            }
          >
            <span>
              {fullMastYear
                ? "52-week closing range"
                : "Available closing range"}
              <Help label="Closing range">
                <p>
                  <strong>{amount(mastRange.last, r.quote.currency)}</strong> ·
                  Close on {dateLabel(mastLatest!.time)}
                </p>
                <p>
                  {mastYear.length} daily closes · {dateLabel(mastYear[0].time)}{" "}
                  – {dateLabel(mastLatest!.time)}
                </p>
                <p>
                  The marker and distance from the high use the last completed
                  close in this history. Live trades and intraday extremes are
                  excluded.
                </p>
              </Help>
            </span>
            <div>
              <span className="sr-only">
                Last close {amount(mastRange.last, r.quote.currency)} on{" "}
                {dateLabel(mastLatest!.time)}.{" "}
              </span>
              <strong>{amount(mastRange.low, r.quote.currency)}</strong>
              <i aria-hidden="true">
                <b
                  style={{
                    left: `${mastRange.high > mastRange.low ? (100 * (mastRange.last - mastRange.low)) / (mastRange.high - mastRange.low) : 50}%`,
                  }}
                />
              </i>
              {mastRange.high > mastRange.low && (
                <strong>{amount(mastRange.high, r.quote.currency)}</strong>
              )}
            </div>
            <span className={clean.fromHigh}>
              {mastRange.high === mastRange.low
                ? "Flat range"
                : mastRange.last === mastRange.high
                  ? "At closing high"
                  : `${((1 - mastRange.last / mastRange.high) * 100).toFixed(1)}% below high`}
            </span>
          </div>
        )}
        {(sessionDetail || rangeNote) && (
          <p className={headerPaceStyles.sessionNote}>
            {rangeNote && <span>{rangeNote}</span>}
            {sessionDetail && <span>{sessionDetail}</span>}
          </p>
        )}

        {expandedCompany === symbol && (
          <QuoteContext research={r} completed={mastBars} />
        )}
      </div>
      {notice && <Notice error>{notice}</Notice>}
      {resource.error && <Notice error>{resource.error}</Notice>}
      <span aria-hidden="true" className={cockpit.railStart} />
      <nav
        className={clean.nav}
        aria-label="Research sections"
        ref={researchNavigation}
        data-research-nav="primary"
        data-selection-navigation=""
        onKeyDown={(event) => navigateSelection(event)}
      >
        {railStep("before")}
        {(
          [
            ["Snapshot", "Overview"],
            ["Pace", "Pace"],
            ["Analysts", "Forecasts"],
            ["Financials", "Financials"],
            ["Valuation", "Valuation"],
            ["Thesis", "Ownership"],
            ["News", "Activity"],
            ["Technicals", "Charts"],
            ["Options", "Options"],
          ] as const
        )
          .filter(
            ([section]) =>
              visible.includes(section) ||
              (section === "Technicals" && visible.includes("Advanced")),
          )
          .map(([section, label]) => (
            <button
              key={section}
              type="button"
              data-section={section}
              aria-current={
                tab === section ||
                (section === "Technicals" && tab === "Advanced")
                  ? "page"
                  : undefined
              }
              aria-controls={
                section === "Snapshot"
                  ? "research-overview"
                  : "research-content"
              }
              onClick={() =>
                switchTab(
                  section === "Technicals" && !visible.includes("Technicals")
                    ? "Advanced"
                    : section,
                )
              }
            >
              <ResearchTabIcon section={section} />
              {label}
            </button>
          ))}
        {railStep("after")}
      </nav>
      {(tab === "Technicals" || tab === "Advanced") &&
        visible.includes("Technicals") &&
        visible.includes("Advanced") && (
          <div
            className={`${clean.sectionSwitch} auryn-view-tabs research-compact-tabs`}
            data-research-nav="secondary"
            ref={observeResearchRail}
            data-selection-navigation=""
            onKeyDown={(event) => navigateSelection(event)}
            role="group"
            aria-label="Chart and indicator views"
          >
            <button
              type="button"
              aria-label="Price chart & trend"
              aria-pressed={tab === "Technicals"}
              onClick={() => switchTab("Technicals")}
            >
              <span>
                Price <span className="chart-tab-context">chart </span>&amp;
                trend
              </span>
            </button>
            <button
              type="button"
              aria-label="Indicators & studies"
              aria-pressed={tab === "Advanced"}
              onClick={() => switchTab("Advanced")}
            >
              <span>
                Indicators
                <span className="chart-tab-context"> &amp; studies</span>
              </span>
            </button>
          </div>
        )}
      <div id="research-overview" hidden={tab !== "Snapshot"}>
        {(tab === "Snapshot" || retainedCharts.includes("Snapshot")) && (
          <FeatureGate
            feature="overview"
            fallback={<FreeSnapshot research={r} />}
          >
            <CleanResearchOverview
              research={r}
              chart={chart}
              move={move}
              onMove={setMove}
              fiscalEnd={fiscalEnd}
              onTab={switchTab}
              asOf={headerPaceNow}
            />
            {r.company.assetType === "stock" && (
              <details
                id="peer-comparison"
                tabIndex={-1}
                className={cockpit.peerTarget}
              >
                <summary>Peer comparison</summary>
                <PeerPerformance
                  key={r.company.symbol}
                  research={r}
                  active={tab === "Snapshot"}
                />
              </details>
            )}
          </FeatureGate>
        )}
      </div>
      <section
        className={`signal-research-panel ${tabVisuals.root}`}
        data-research-section={tab}
        hidden={tab === "Snapshot"}
        aria-label={tab}
      >
        <div
          id="research-content"
          className={`approved-evidence-body au-stack ${deskLayout.content}`}
          data-desk={tab}
        >
          {/* A first visit can suspend while a lens downloads. Keep the
              company header and section controls available during that load. */}
          <Suspense
            fallback={
              <p role="status" data-desk-loading="">
                Opening research…
              </p>
            }
          >
            <FeatureGate
              feature={
                (
                  {
                    Snapshot: "overview",
                    Thesis: "business",
                    Financials: "financials",
                    Valuation: "value",
                    Technicals: "technicals",
                    Analysts: "analysts",
                    News: "news",
                    Advanced: "advanced",
                    Options: "options",
                    Pace: "technicals",
                  } as const
                )[tab]
              }
              fallback={
                tab === "Snapshot" ? <FreeSnapshot research={r} /> : undefined
              }
            >
              {tab === "News" && (
                <EventsLens
                  key={r.company.symbol}
                  research={r}
                  preview={!!demo}
                />
              )}
              {tab === "Advanced" && (
                <IndicatorsLens
                  key={r.company.symbol}
                  research={r}
                  preview={!!demo}
                />
              )}
              {tab === "Options" && (
                <section aria-label="Company positioning">
                  <ResearchWorkspace
                    key={`${r.company.symbol}-options-tools`}
                    {...detailChoice("options-tools")}
                    label="Options research"
                    workspaceId="company-options-research"
                    views={[
                      {
                        title: "Positioning & history",
                        content: demo?.optionsPositioning?.[
                          r.company.symbol
                        ] ? (
                          <OptionsPositioningOverview
                            data={demo.optionsPositioning[r.company.symbol]}
                          />
                        ) : demo ? (
                          <section className="card" role="status">
                            <h2>Options positioning</h2>
                            <p>
                              No positioning history for {r.company.symbol} in
                              this preview. Select Chain, gamma &amp; practice
                              to explore the other tools.
                            </p>
                          </section>
                        ) : (
                          <SentiSensePanels
                            symbol={r.company.symbol}
                            preview={!!demo}
                            group="options"
                          />
                        ),
                      },
                      {
                        title: "Chain, gamma & practice",
                        content: (
                          <OptionsDesk
                            key={r.company.symbol}
                            research={r}
                            preview={!!demo}
                          />
                        ),
                      },
                    ]}
                  />
                </section>
              )}
              {tab === "Analysts" && (
                <TargetsEstimates
                  {...detailChoice("targets")}
                  key={r.company.symbol}
                  research={r}
                  providerEvidence={
                    !demo ? (
                      <SentiSensePanels
                        group="analysts"
                        symbol={r.company.symbol}
                        excludeDatasets={["consensus"]}
                        compactPresentation
                      />
                    ) : undefined
                  }
                  ratings={<AnalystRatings research={r} hideConsensus />}
                />
              )}
              {tab === "Financials" && (
                <section
                  aria-label="Business evidence"
                  className={clean.financeStack}
                >
                  <Financials research={r} />
                  <section aria-label="Operating history">
                    <BusinessHistory research={r} />
                  </section>
                  <FinancingContext research={r} />
                </section>
              )}
              {tab === "Valuation" && (
                <ValueStudio
                  research={r}
                  preview={!!demo}
                  move={move}
                  onMove={setMove}
                />
              )}
              {tab === "Technicals" && technicalsHidden && (
                <section className={cockpit.preferenceNotice} role="status">
                  <h2>Technical indicators are hidden</h2>
                  <p>
                    Your research preference hides this evidence. It does not
                    change your access or the separate Pace calculation.
                  </p>
                  <button
                    className="button"
                    disabled={
                      workspacePreferences.saving || !workspacePreferences.ready
                    }
                    onClick={() =>
                      void workspacePreferences.save({
                        hiddenSignals:
                          workspacePreferences.preferences.hiddenSignals.filter(
                            (signal) => signal !== "technicals",
                          ),
                      })
                    }
                  >
                    Show technical indicators
                  </button>
                  {workspacePreferences.error && (
                    <p role="alert">{workspacePreferences.error}</p>
                  )}
                  <Link href="/settings">
                    Restore technical indicators in Settings →
                  </Link>
                </section>
              )}
              {access.features.technicals &&
                !technicalsHidden &&
                (tab === "Technicals" ||
                  retainedCharts.includes("Technicals")) && (
                  <section
                    data-retained-panel="Technicals"
                    hidden={tab !== "Technicals"}
                    className="au-stack"
                  >
                    <Suspense
                      fallback={
                        <p role="status" data-desk-loading="">
                          Opening technicals…
                        </p>
                      }
                    >
                      <TechnicalPicture
                        research={r}
                        dca={null}
                        chart={
                          <>
                            {chart}
                            <TimingContext research={r} />
                          </>
                        }
                      />
                      <HistoricalRisk research={r} />
                    </Suspense>
                  </section>
                )}
              {tab === "Pace" && (
                <section
                  className="au-stack"
                  aria-label="Pace monthly price zones and historical evidence"
                >
                  <DcaResearch research={r} />
                </section>
              )}
              {tab === "Thesis" && (
                <>
                  <section aria-label="Institutional and insider evidence">
                    <SentiSensePanels
                      symbol={r.company.symbol}
                      preview={!!demo}
                      group="ownership"
                      supplementalOwnership={r}
                    />
                    {demo && <OwnershipPicture research={r} showEmpty />}
                  </section>
                  <details
                    ref={noteTarget}
                    open={reviewingNote}
                    style={{ scrollMarginTop: 80 }}
                    className="ownership-workspace-tools"
                  >
                    <summary>Company context, alerts &amp; notes</summary>
                    <ResearchWorkspace
                      key={`${r.company.symbol}-ownership-context-${reviewingNote}`}
                      {...detailChoice("ownership-context")}
                      {...(reviewingNote ? { initialSelection: 2 } : {})}
                      label="Additional ownership evidence"
                      views={[
                        {
                          title: "Business context",
                          shortTitle: "Business",
                          content: (
                            <>
                              <BusinessMap
                                key={r.company.symbol}
                                research={r}
                                preview={!!demo}
                              />
                            </>
                          ),
                        },
                        {
                          title: "Evidence & alerts",
                          content: (
                            <>
                              <DecisionWorkspace
                                research={r}
                                onTab={switchTab}
                                part="detail"
                              />
                              <DecisionWatch
                                key={r.company.symbol}
                                research={r}
                              />
                            </>
                          ),
                        },
                        {
                          title: "Notes & export",
                          content: (
                            <>
                              <FeatureGate feature="advanced">
                                <ResearchNotes
                                  key={r.company.symbol}
                                  research={r}
                                />
                              </FeatureGate>
                              <CompanyBrief research={r} />
                            </>
                          ),
                        },
                      ]}
                    />
                  </details>
                </>
              )}
            </FeatureGate>
          </Suspense>
        </div>
      </section>
      <LocalInsight
        screen={activeLens.label}
        key={r.company.symbol}
        research={r}
        features={access.features}
      />
    </article>
  );
}
function rangeBars(history: Candle[], range: string) {
  const days: Record<string, number> = {
      "1D": 1,
      "1W": 7,
      "1M": 31,
      "3M": 92,
      "6M": 183,
      "1Y": 366,
      "5Y": 1830,
    },
    end = Date.parse(history.at(-1)?.time ?? "");
  const start =
    range === "ALL"
      ? -Infinity
      : range === "YTD"
        ? Date.UTC(new Date(end).getUTCFullYear(), 0, 1)
        : end - (days[range] ?? 366) * 86400000;
  return history.filter((b) => Date.parse(b.time) >= start);
}
export function DcaCard({
  research: r,
  compact = false,
}: {
  research: ResearchData;
  compact?: boolean;
}) {
  const p = useMemo(() => perspective(r), [r]),
    signal = p.dca.confirmed ?? p.dca.forming,
    confirmed = p.dca.confirmed != null;
  const tone = !signal
    ? "neutral"
    : signal.multiplier === 0
      ? "caution"
      : signal.multiplier === 1
        ? "neutral"
        : "positive";
  const month = (value: string) =>
    new Date(value + "-01T12:00:00Z").toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  if (compact)
    return (
      <section
        className="pace"
        aria-label="Monthly accumulation signal"
        data-tone={tone}
      >
        <div className="pace-title">
          <div>
            <h3>Monthly accumulation</h3>
            <p className="muted small">
              {signal
                ? `${month(signal.month)} · ${confirmed ? "confirmed" : "forming"}`
                : "24 complete months required"}
            </p>
          </div>
          <div className="pace-value num">
            {signal ? paceCode(signal.multiplier) : "—"}
          </div>
        </div>
        <p className="small muted pace-summary">
          {signal
            ? signal.multiplier === 0
              ? "P0 price-extension pause: pause new contributions; this is not a sell signal."
              : signal.multiplier === 1
                ? "P1 watch zone: no contribution amount is assigned until an accumulation zone is established."
                : `P${signal.multiplier} ${PACE_LEVELS[signal.multiplier].toLowerCase()}: ${signal.multiplier === 2 ? "1×" : signal.multiplier === 3 ? "2×" : "up to 4×"} your planned contribution only when the business qualifies.`
            : "A confirmed contribution zone needs more completed monthly history."}{" "}
          {!confirmed && signal
            ? "This current reading is provisional until month-end."
            : ""}{" "}
          This measures price conditions, not buying activity or business
          quality.
        </p>
        <div className="pace-line" aria-label="AURYN Pace level scale">
          {[0, 1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className={`pace-zone ${signal?.multiplier === n ? "selected" : ""}`}
              aria-current={signal?.multiplier === n ? "step" : undefined}
            >
              P{n}
            </div>
          ))}
        </div>
        <div className="pace-history">
          {p.dca.history.slice(-6).map((x) => (
            <div key={x.month}>
              {new Date(x.month + "-01T12:00:00Z").toLocaleDateString("en-US", {
                month: "short",
                timeZone: "UTC",
              })}
              <b>{paceCode(x.multiplier)}</b>
            </div>
          ))}
          <div>
            Now · forming
            <b>{p.dca.forming ? paceCode(p.dca.forming.multiplier) : "—"}</b>
          </div>
        </div>
        <Help
          label="Monthly accumulation"
          trigger="What P means and how Pace works"
        >
          <p>
            A multiple of your usual contribution, not leverage or a return
            forecast. The confirmed zone uses completed monthly observations.
            The forming month can change until it closes.
          </p>
          <p>
            {signal?.reason ?? p.dca.reason} This original price-only experiment
            does not determine business quality, fair value or position size. 0×
            pauses contributions; it is not a sell order.
          </p>
        </Help>
        <span className="forming-label">
          {p.dca.forming
            ? `P${p.dca.forming.multiplier} forming this month`
            : "Current month awaits settled closes"}
        </span>
      </section>
    );
  return (
    <aside
      className="au-panel au-dca"
      data-tone={tone}
      aria-label="Monthly accumulation signal"
    >
      <div className="au-between au-dca-top">
        <span className="au-eyebrow">Monthly Pace · price only</span>
        <Help label="AURYN Pace zones">
          P1 is the watch zone. P2 starts small, P3 builds gradually and P4
          marks a deep price zone. Business checks must qualify before buying.
          These are accumulation zones, not purchase multiples or a return
          forecast. Monthly readings compare price with preceding completed
          history; the current month can change until it closes. P0 pauses new
          buying and is not a sell order.
        </Help>
      </div>
      <div className="au-dca-reading">
        <div className="au-dca-number">
          {signal ? signal.multiplier : "—"}
          {signal && <span>×</span>}
        </div>
        <div>
          <h3>
            {!signal
              ? "History needed"
              : signal.multiplier === 0
                ? "Pause contributions"
                : signal.multiplier === 1
                  ? "Watch zone"
                  : PACE_LEVELS[signal.multiplier]}
          </h3>
          <small>
            {signal
              ? `${confirmed ? "Confirmed" : "Forming"} · ${month(signal.month)}`
              : "24 complete months required"}
          </small>
        </div>
      </div>
      <div className="au-dca-scale" aria-label="AURYN Pace level scale">
        {[0, 1, 2, 3, 4].map((n) => (
          <span
            key={n}
            aria-current={signal?.multiplier === n ? "step" : undefined}
            className={signal?.multiplier === n ? "active" : ""}
          >
            P{n}
          </span>
        ))}
      </div>
      <div
        className="au-dca-history"
        aria-label="Last six confirmed monthly signals"
      >
        {p.dca.history.slice(-6).map((x) => (
          <div key={x.month}>
            <span
              style={{ height: `${12 + x.multiplier * 7}px` }}
              data-zone={x.multiplier}
              title={`${month(x.month)} · ${paceCode(x.multiplier)}`}
            />
            <b>{paceCode(x.multiplier)}</b>
            <small>
              {new Date(x.month + "-01T12:00:00Z").toLocaleDateString("en-US", {
                month: "short",
                timeZone: "UTC",
              })}
            </small>
          </div>
        ))}
      </div>
      <p className="au-caption">{signal?.reason ?? p.dca.reason}</p>
      <div className="au-dca-forming">
        <span>Current month</span>
        <b>
          {p.dca.forming
            ? `P${p.dca.forming.multiplier} forming`
            : "Awaiting closes"}
        </b>
      </div>
      <p className="au-caption au-dca-business">
        {r.company.assetType === "crypto"
          ? "Corporate fundamentals do not apply."
          : `Business evidence: ${p.business.toLowerCase()}.`}{" "}
        A price zone does not establish value.
      </p>
    </aside>
  );
}
