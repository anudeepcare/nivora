"use client";
import { accountHistoryWindow } from "@/lib/account-history-window";
import {
  holdingsBenchmarkOverlay,
  priceChangeGap,
} from "@/lib/holdings-benchmark-overlay";
import { historyBatch } from "@/lib/history-batch";
import { seriesDirection } from "@/lib/visual-signals";
import styles from "./PortfolioChart.module.css";
import { customerText } from "@/lib/customer-language";

import { useEffect, useId, useMemo, useState, useRef } from "react";
import type { Candle, Position, Research } from "@/lib/types";
import type { QuoteRows } from "@/lib/portfolio-quotes";
import {
  portfolioHistory,
  type WorkspaceHistory,
} from "@/lib/approved-workspace";
import { api, ApiError } from "@/lib/client";
import { readResource } from "@/lib/resource-cache";
import { amount, dateLabel, percent } from "@/lib/format";
import { useProduct } from "./Session";
import { portfolioPercentScale } from "@/lib/portfolio-plot";
import { portfolioRange } from "@/lib/portfolio-range";
import PortfolioRange from "./PortfolioRange";

function priceMove(points: { value: number }[]) {
  const first = points[0]?.value;
  const last = points.at(-1)?.value;
  return first > 0 && Number.isFinite(last)
    ? percent(((last! - first) / first) * 100, true)
    : "—";
}

export default function ApprovedPortfolioChart({
  positions,
  quotes,
  compact = false,
  awaitingQuotes = false,
  showBenchmarks = compact,
}: {
  positions: Position[];
  quotes: QuoteRows;
  compact?: boolean;
  awaitingQuotes?: boolean;
  showBenchmarks?: boolean;
}) {
  const { cache, demo, owner } = useProduct();
  const [history, setHistory] = useState<WorkspaceHistory>({}),
    [fetching, setLoading] = useState(false),
    [loadedBasket, setLoadedBasket] = useState(""),
    [revision, setRevision] = useState(0);
  const [progress, setProgress] = useState<{
    scope: string;
    checked: number;
    total: number;
  } | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const attempted = useRef<{ scope: string; symbols: Set<string> }>({
    scope: "",
    symbols: new Set(),
  });
  const [width, setWidth] = useState(640);
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);
  const [period, setPeriod] = useState("6M");
  const [historyRange, setHistoryRange] = useState("6M");
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(280, entry.contentRect.width)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const gradient = useId().replaceAll(":", "");
  const symbols = [
    ...new Set(
      positions
        .filter(
          (p) =>
            p.assetType !== "cash" &&
            quotes[p.symbol]?.quote?.currency === "USD",
        )
        .map((p) => p.symbol),
    ),
  ].sort();
  const key = [
    ...new Set([
      ...symbols,
      ...(showBenchmarks && symbols.length ? ["SPY", "QQQ"] : []),
    ]),
  ]
    .sort()
    .join(",");
  const basket = owner + ":" + key;
  // A new set of holdings is pending even before its first fetch effect runs.
  const loading =
    awaitingQuotes || fetching || (!!key && loadedBasket !== basket);
  useEffect(() => {
    let active = true;

    const saved: WorkspaceHistory = {};
    const selected = key ? key.split(",") : [];
    for (const symbol of selected) {
      const fresh = (path: string) => {
        const entry = cache.get(path);
        return entry && Date.now() - entry.at < 900000
          ? entry.value
          : undefined;
      };
      const encoded = encodeURIComponent(symbol.replace("/", "-"));
      const research =
        demo?.research[symbol] ??
        (fresh(`research/${encoded}`) as Research | undefined);
      const chart = fresh(`chart/${encoded}?range=${historyRange}`) as
        | { candles: Candle[]; source: string }
        | undefined;
      if (chart?.candles?.length) saved[symbol] = chart;
      else if (historyRange === "6M" && research?.history?.length)
        saved[symbol] = {
          candles: research.history,
          source: research.historySource || "Supplied research history",
        };
    }
    // Keep the last complete window while its replacement is loading.
    const sameBasket = attempted.current.scope.startsWith(`${owner}:${key}:`);
    if (!sameBasket) setHistory({});
    const scope = `${owner}:${key}:${historyRange}`;
    if (attempted.current.scope !== scope)
      attempted.current = { scope, symbols: new Set() };
    const missing = historyBatch(
      selected,
      new Set(Object.keys(saved)),
      attempted.current.symbols,
      selected.length,
    );
    if (demo || !missing.length) {
      setHistory(saved);
      setLoadedBasket(basket);
      setLoading(false);
      return () => {
        active = false;
      };
    }
    setLoading(true);
    let checked = selected.length - missing.length;
    setProgress({ scope, checked, total: selected.length });
    void (async () => {
      // Two concurrent reads at most. Stop dispatching as soon as the account
      // is limited. Do not display a one-stock return while the others load.
      let next = 0,
        stop = false;
      const worker = async () => {
        while (active && !stop && next < missing.length) {
          const symbol = missing[next++];
          attempted.current.symbols.add(symbol);
          const path = `chart/${encodeURIComponent(symbol.replace("/", "-"))}?range=${historyRange}`;
          try {
            const result = await readResource(cache, path, 900000, () =>
              api<{ candles: Candle[]; source: string }>(path),
            );
            if (active) saved[symbol] = result;
          } catch (error) {
            if (
              error instanceof ApiError &&
              [401, 403, 429].includes(error.status)
            )
              stop = true;
            /* Coverage below names exclusions. Count finished checks, including misses. */
          } finally {
            if (active)
              setProgress({
                scope,
                checked: ++checked,
                total: selected.length,
              });
          }
        }
      };
      await Promise.all([worker(), worker()]);
      if (active) {
        setHistory(saved);
        setLoadedBasket(basket);
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [key, cache, demo, owner, revision, historyRange, basket]);
  const currentProgress =
    !awaitingQuotes &&
    fetching &&
    progress?.scope === `${owner}:${key}:${historyRange}`
      ? progress
      : null;
  const fullHistory = useMemo(
    () =>
      portfolioHistory(
        positions,
        quotes,
        loadedBasket === basket ? history : {},
        demo
          ? Object.values(demo.research)[0]?.retrievedAt.slice(0, 10)
          : undefined,
        compact ? 760 : 60,
      ),
    [positions, quotes, history, demo, compact, loadedBasket, basket],
  );
  const chart = useMemo(() => {
    if (!compact) return { ...fullHistory, availableFrom: null };
    const { cutoff, actualStart, requestedStart } = accountHistoryWindow(
      fullHistory.points.map((p) => p.time),
      period,
    );
    return {
      ...fullHistory,
      availableFrom:
        actualStart &&
        requestedStart &&
        Date.parse(actualStart) - Date.parse(requestedStart) > 5 * 86400000
          ? actualStart
          : null,
      points: fullHistory.points.filter((p) => Date.parse(p.time) >= cutoff),
    };
  }, [fullHistory, compact, period]);
  const range = useMemo(
    () =>
      compact
        ? null
        : portfolioRange(
            positions,
            quotes,
            loadedBasket === basket ? history : {},
            demo
              ? Object.values(demo.research)[0]?.retrievedAt.slice(0, 10)
              : undefined,
          ),
    [positions, quotes, history, demo, compact, loadedBasket, basket],
  );
  // A price refresh can replace the chart object without changing any of
  // its dates. Keep the user's selected session even if earlier bars arrive.
  useEffect(() => setInspectedDate(null), [key]);
  const selectedIndex = inspectedDate
    ? chart.points.findIndex((p) => p.time === inspectedDate)
    : -1;
  const inspection = selectedIndex >= 0 ? selectedIndex : null;
  function setInspection(index: number | null) {
    setInspectedDate(
      index == null ? null : (chart.points[index]?.time ?? null),
    );
  }
  const selectedPoint =
    inspection == null
      ? null
      : chart.points[Math.min(inspection, chart.points.length - 1)];
  const overlays = useMemo(
    () =>
      showBenchmarks
        ? (["SPY", "QQQ"] as const)
            .map((symbol) => ({
              symbol,
              points: holdingsBenchmarkOverlay(
                chart.points,
                history[symbol]?.candles ?? [],
              ),
            }))
            .filter((b) => b.points.length > 1)
        : [],
    [showBenchmarks, chart.points, history],
  );
  const focus = selectedPoint ?? chart.points.at(-1);
  const gaps =
    !loading && focus
      ? overlays.flatMap((benchmark) => {
          const value =
            inspection === null
              ? priceChangeGap(chart.points, benchmark.points)
              : priceChangeGap(
                  [chart.points[0], focus],
                  [
                    benchmark.points[0],
                    benchmark.points[
                      Math.min(inspection, benchmark.points.length - 1)
                    ],
                  ],
                );
          if (value === null) return [];
          return [
            Math.abs(value) < 0.05
              ? `Even with ${benchmark.symbol}`
              : `${Math.abs(value).toFixed(1)} pts ${value < 0 ? "behind" : "ahead of"} ${benchmark.symbol}`,
          ];
        })
      : [];
  const drivers = useMemo(
    () =>
      compact && !loading && focus && chart.points.length > 1
        ? chart.drivers(chart.points[0].time, focus.time)
        : [],
    [chart, compact, loading, focus],
  );
  const [showDrivers, setShowDrivers] = useState(false);
  const plotted = (value: number) =>
    compact && chart.points[0]?.value > 0
      ? (value / chart.points[0].value - 1) * 100
      : value;
  const values = chart.points.map((p) => plotted(p.value)),
    domain = [
      ...values,
      ...overlays.flatMap((b) => b.points.map((p) => plotted(p.value))),
      ...(compact ? [0] : []),
    ],
    low = Math.min(...domain),
    high = Math.max(...domain),
    spread = Math.max(high - low, high * 0.03, 1),
    scale = compact ? portfolioPercentScale(low, high) : null,
    bottom = scale?.min ?? low - spread * 0.12,
    top = scale?.max ?? high + spread * 0.12;
  const ticks = scale
    ? scale.ticks.filter((n) => n !== 0)
    : [0, 1, 2, 3].map((i) => bottom + ((top - bottom) * i) / 3);
  const plotHeight = compact ? (width < 480 ? 200 : 250) : 320;
  const plotFloor = plotHeight - 50;
  const right = width - (compact && width >= 480 ? 64 : 12);
  const x = (i: number) =>
    58 + (i / Math.max(1, values.length - 1)) * (right - 58);
  const y = (v: number) =>
    plotFloor - ((v - bottom) / (top - bottom)) * (plotFloor - 30);
  const endLabels = [chart.points, ...overlays.map((b) => b.points)]
    .filter((series) => series.length > 0)
    .map((series) => y(plotted(series.at(-1)!.value)))
    .sort((a, b) => a - b);
  const labelsFit = endLabels.every((v, i) => !i || v - endLabels[i - 1] >= 15);
  const total = chart.included.length + chart.excluded.length;
  const retryable = chart.excluded.filter((symbol) => symbols.includes(symbol));
  const path = values
    .map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`)
    .join(" ");
  return (
    <div
      ref={container}
      className={styles.chart}
      data-compact={compact || undefined}
    >
      {compact && (
        <div className={styles.chartToolbar}>
          <div>
            <strong className={styles.axisLabel}>
              {showBenchmarks ? "Holdings vs. SPY & QQQ" : "Price change"}
            </strong>
            <span>
              {chart.points.length > 1
                ? `${dateLabel(chart.points[0].time)} – ${dateLabel(chart.points.at(-1)!.time)}`
                : ""}
            </span>
          </div>
          <div
            className={styles.periods}
            role="group"
            aria-label="Holdings history period"
          >
            {["1M", "3M", "6M", "1Y", "2Y"].map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={period === value}
                onClick={() => {
                  setInspection(null);
                  setPeriod(value);
                  if (value === "2Y") setHistoryRange("5Y");
                  else if (value === "1Y")
                    setHistoryRange((range) => (range === "5Y" ? range : "1Y"));
                }}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      )}
      {!compact && !loading && chart.points.length > 1 && (
        <p className="chart-note" role="status">
          <strong>
            {chart.excluded.length
              ? "Partial holdings history"
              : "Holdings price history"}
          </strong>{" "}
          · {chart.included.length} of {total} holdings
          {!compact && ". Cash, managed balances and margin are excluded."}
          {!loading && chart.availableFrom && (
            <> · Available history starts {dateLabel(chart.availableFrom)}</>
          )}
        </p>
      )}
      {compact && chart.points.length > 1 && (
        <div
          className={styles.seriesReadout}
          data-series-readout=""
          aria-live="polite"
          aria-atomic="true"
        >
          {[{ symbol: "HOLDINGS", points: chart.points }, ...overlays].map(
            (b) => {
              const point =
                b.points[
                  Math.min(
                    inspection ?? b.points.length - 1,
                    b.points.length - 1,
                  )
                ];
              const change = plotted(point.value);
              return (
                <div key={b.symbol} data-benchmark={b.symbol}>
                  <span>
                    {b.symbol === "HOLDINGS"
                      ? "Current holdings at past prices"
                      : b.symbol === "SPY"
                        ? "S&P 500 · SPY"
                        : "Nasdaq-100 · QQQ"}
                  </span>
                  <strong>
                    {change > 0 ? "+" : ""}
                    {change.toFixed(1)}%
                  </strong>
                  <small>
                    {amount(point.value, "USD")}
                    {b.symbol !== "HOLDINGS" ? " rebased" : " basket"}
                  </small>
                </div>
              );
            },
          )}
          {gaps.length > 0 && (
            <aside className={styles.windowGap}>
              {gaps.map((label) => (
                <div key={label}>{label}</div>
              ))}
            </aside>
          )}
          <p>
            {dateLabel((selectedPoint ?? chart.points.at(-1)!).time)} ·{" "}
            {selectedPoint ? "Selected observation" : "Latest observation"}
          </p>
        </div>
      )}
      {!compact && showBenchmarks && chart.points.length > 1 && (
        <div className={styles.benchmarkLegend}>
          <header>
            <strong>
              {compact ? "Price change from shared start" : "Price changes"}
            </strong>
            <span>
              {dateLabel(chart.points[0].time)} –{" "}
              {dateLabel(chart.points.at(-1)!.time)}
            </span>
          </header>
          <span data-benchmark="HOLDINGS">
            Holdings <strong>{priceMove(chart.points)}</strong>
          </span>
          {overlays.map((b) => (
            <span key={b.symbol} data-benchmark={b.symbol}>
              {b.symbol === "SPY" ? "S&P 500 (SPY)" : "Nasdaq-100 (QQQ)"}{" "}
              <strong>{priceMove(b.points)}</strong>
            </span>
          ))}
          {!loading && overlays.length < 2 && (
            <small>
              {["SPY", "QQQ"]
                .filter((symbol) => !overlays.some((b) => b.symbol === symbol))
                .join(" / ")}
              : matching dated closes unavailable.
            </small>
          )}
        </div>
      )}
      {!compact && chart.points.length > 1 && (
        <>
          <dl className={styles.totals}>
            <div>
              <dt>Historical value · {dateLabel(chart.points.at(-1)!.time)}</dt>
              <dd>{amount(chart.points.at(-1)!.value, "USD")}</dd>
            </div>
            <div>
              <dt>Same holdings · latest quotes</dt>
              <dd>
                {amount(
                  positions.reduce(
                    (total, p) =>
                      total +
                      (p.assetType !== "cash" &&
                      chart.included.includes(p.symbol)
                        ? Number(p.quantity || 0) *
                          (quotes[p.symbol]?.quote?.price || 0)
                        : 0),
                    0,
                  ),
                  "USD",
                )}
              </dd>
            </div>
          </dl>
          {!compact && (
            <p className="chart-note">
              Values cover the included holdings, not your full account balance.
            </p>
          )}
        </>
      )}
      {!compact && chart.points.length > 1 && (
        <div
          className={styles.inspection}
          aria-live="polite"
          aria-atomic="true"
        >
          {(selectedPoint ?? chart.points.at(-1)) ? (
            <>
              <span>
                {dateLabel((selectedPoint ?? chart.points.at(-1)!).time)} ·
                Value of included holdings
              </span>
              <strong>
                {amount((selectedPoint ?? chart.points.at(-1)!).value, "USD")}
              </strong>
              {overlays.map((b) => (
                <span key={b.symbol}>
                  {b.symbol} rebased:{" "}
                  {amount(
                    b.points[
                      Math.min(
                        inspection ?? b.points.length - 1,
                        b.points.length - 1,
                      )
                    ].value,
                    "USD",
                  )}
                </span>
              ))}
            </>
          ) : (
            <span>
              Hover or touch the chart to inspect a date. Use arrow keys when
              focused.
            </span>
          )}
        </div>
      )}
      {chart.points.length > 1 ? (
        <svg
          viewBox={`0 0 ${width} ${plotHeight}`}
          className="data-chart approved-portfolio-chart"
          data-direction={compact ? undefined : seriesDirection(values)}
          role="slider"
          tabIndex={0}
          aria-valuemin={0}
          aria-valuemax={chart.points.length - 1}
          aria-valuenow={inspection ?? chart.points.length - 1}
          aria-valuetext={`${dateLabel((selectedPoint ?? chart.points.at(-1)!).time)}: ${amount((selectedPoint ?? chart.points.at(-1)!).value, "USD")}, value of included holdings`}
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const px = ((event.clientX - rect.left) / rect.width) * width;
            setInspection(
              Math.max(
                0,
                Math.min(
                  values.length - 1,
                  Math.round(((px - 58) / (right - 58)) * (values.length - 1)),
                ),
              ),
            );
          }}
          onPointerDown={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setInspection(
              Math.max(
                0,
                Math.min(
                  values.length - 1,
                  Math.round(
                    ((((event.clientX - rect.left) / rect.width) * width - 58) /
                      (right - 58)) *
                      (values.length - 1),
                  ),
                ),
              ),
            );
          }}
          onPointerLeave={(event) => {
            if (
              event.pointerType === "mouse" &&
              !event.currentTarget.matches(":focus-visible")
            )
              setInspection(null);
          }}
          onFocus={() =>
            setInspectedDate(
              (value) => value ?? chart.points.at(-1)?.time ?? null,
            )
          }
          onKeyDown={(event) => {
            if (
              !["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(
                event.key,
              )
            )
              return;
            event.preventDefault();
            setInspection(
              event.key === "Escape"
                ? null
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? values.length - 1
                    : Math.max(
                        0,
                        Math.min(
                          values.length - 1,
                          (inspection ?? values.length - 1) +
                            (event.key === "ArrowLeft" ? -1 : 1),
                        ),
                      ),
            );
          }}
          aria-label={`Current quantities of ${chart.included.join(", ")} at supplied historical USD prices, ${chart.points[0].time} to ${chart.points.at(-1)!.time}. Not account performance.`}
        >
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor="var(--holdings-series)"
                stopOpacity=".24"
              />
              <stop
                offset="50%"
                stopColor="var(--holdings-series)"
                stopOpacity=".12"
              />
              <stop
                offset="100%"
                stopColor="var(--holdings-series)"
                stopOpacity="0"
              />
            </linearGradient>
          </defs>
          {ticks.map((value) => {
            return (
              <g key={value}>
                <line
                  x1="58"
                  x2={right}
                  y1={y(value)}
                  y2={y(value)}
                  className="chart-grid"
                />
                <text
                  x="50"
                  y={y(value) + 4}
                  textAnchor="end"
                  className="chart-axis"
                >
                  {compact
                    ? `${value > 0 ? "+" : ""}${Number(value.toFixed(1))}%`
                    : amount(value, "USD", true)}
                </text>
              </g>
            );
          })}
          {(compact || overlays.length > 0) && (
            <g aria-hidden="true">
              {compact && (
                <text
                  x="50"
                  y={y(0) + 4}
                  textAnchor="end"
                  className="chart-axis"
                >
                  0%
                </text>
              )}
              <line
                x1="58"
                x2={right}
                y1={y(compact ? 0 : values[0])}
                y2={y(compact ? 0 : values[0])}
                stroke="var(--holdings-series)"
                strokeDasharray="3 5"
                opacity=".32"
              />
            </g>
          )}
          <path
            d={`${path} L${right} ${plotFloor + 10} L58 ${plotFloor + 10} Z`}
            fill={`url(#${gradient})`}
          />
          <path
            d={path}
            fill="none"
            stroke="var(--holdings-series)"
            style={{ stroke: "var(--holdings-series)" }}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          {overlays.map((b) => (
            <path
              key={b.symbol}
              data-benchmark={b.symbol}
              className={styles.benchmarkLine}
              style={{
                stroke:
                  b.symbol === "SPY"
                    ? "var(--spy-series)"
                    : "var(--qqq-series)",
              }}
              d={b.points
                .map(
                  (p, i) =>
                    `${i ? "L" : "M"}${x(i).toFixed(2)} ${y(plotted(p.value)).toFixed(2)}`,
                )
                .join(" ")}
              fill="none"
              strokeWidth="2"
              strokeDasharray={b.symbol === "SPY" ? "8 4" : "2 4"}
            />
          ))}
          <circle
            cx={right}
            cy={y(values.at(-1)!)}
            r="4"
            fill="var(--holdings-series)"
          />
          {overlays.map((b) => (
            <circle
              key={b.symbol}
              data-benchmark={b.symbol}
              className={styles.benchmarkMarker}
              cx={right}
              cy={y(plotted(b.points.at(-1)!.value))}
              r="3"
            />
          ))}
          {selectedPoint && inspection != null && (
            <g pointerEvents="none">
              <line
                x1={x(inspection)}
                x2={x(inspection)}
                y1="30"
                y2={plotFloor + 10}
                stroke="var(--holdings-series)"
                strokeDasharray="4 4"
                opacity=".5"
              />
              {overlays.map((b) => (
                <circle
                  key={b.symbol}
                  data-benchmark={b.symbol}
                  className={styles.benchmarkMarker}
                  cx={x(inspection)}
                  cy={y(
                    plotted(
                      b.points[Math.min(inspection, b.points.length - 1)].value,
                    ),
                  )}
                  r="4"
                  stroke="var(--card)"
                  strokeWidth="2"
                />
              ))}
              <circle
                cx={x(inspection)}
                cy={y(plotted(selectedPoint.value))}
                r="5"
                fill="var(--holdings-series)"
                stroke="var(--card)"
                strokeWidth="2"
              />
            </g>
          )}
          {compact &&
            width >= 480 &&
            labelsFit &&
            [{ symbol: "HOLDINGS", points: chart.points }, ...overlays].map(
              (b) => {
                const value = plotted(b.points.at(-1)!.value);
                return (
                  <text
                    key={b.symbol}
                    x={right + 9}
                    y={y(value) + 4}
                    className={styles.endpointValue}
                    data-benchmark={b.symbol}
                  >
                    {value > 0 ? "+" : ""}
                    {value.toFixed(1)}%
                  </text>
                );
              },
            )}
          <text x="58" y={plotHeight - 16} className="chart-axis">
            {dateLabel(chart.points[0].time)}
          </text>
          {compact &&
            width >= 640 &&
            chart.points.length > 12 &&
            [1, 2].map((part) => {
              const i = Math.round((part / 3) * (chart.points.length - 1));
              return (
                <text
                  key={part}
                  x={x(i)}
                  y={plotHeight - 16}
                  textAnchor="middle"
                  className="chart-axis"
                >
                  {dateLabel(chart.points[i].time)}
                </text>
              );
            })}
          <text
            x={right}
            y={plotHeight - 16}
            textAnchor="end"
            className="chart-axis"
          >
            {dateLabel(chart.points.at(-1)!.time)}
          </text>
        </svg>
      ) : (
        <div
          className={`approved-chart-empty ${styles.empty}`}
          role="status"
          data-loading={loading || undefined}
        >
          {loading && (
            <progress
              aria-label="Retrieving price history"
              max={currentProgress?.total}
              value={currentProgress?.checked}
            />
          )}
          <strong>
            {loading
              ? awaitingQuotes
                ? "Checking quotes…"
                : "Loading price history…"
              : positions.some((p) => p.assetType !== "cash")
                ? "Price history is not available yet."
                : "Your portfolio takes shape here."}
          </strong>
          {currentProgress && (
            <small>
              {currentProgress.checked} of {currentProgress.total} price series
              checked
            </small>
          )}
          {!loading && (
            <p>
              {positions.some((p) => p.assetType !== "cash")
                ? "To compare with SPY and QQQ, your USD holdings need at least two shared closing dates."
                : "Add a USD holding to compare past prices with SPY and QQQ."}
            </p>
          )}
        </div>
      )}
      {loading && chart.points.length > 1 && (
        <p className="chart-note" role="status">
          Updating the date range…
        </p>
      )}
      {!loading && chart.points.length > 1 && (
        <div className={styles.chartFooter}>
          {compact && (
            <p className={styles.chartCaption} role="status">
              {chart.included.length} of {total} holdings covered.
              {!loading && chart.availableFrom && (
                <> Available from {dateLabel(chart.availableFrom)}.</>
              )}
              {gaps.length > 0 && (
                <span className={styles.mobileGap}>{gaps.join(" · ")}</span>
              )}
              {!loading && overlays.length < 2 && (
                <>
                  {" "}
                  {["SPY", "QQQ"]
                    .filter(
                      (symbol) => !overlays.some((b) => b.symbol === symbol),
                    )
                    .join(" / ")}
                  : matching closes unavailable.
                </>
              )}{" "}
            </p>
          )}
          {range && !loading && <PortfolioRange range={range} />}
          {chart.points.length > 1 && (
            <details className={styles.values}>
              <summary>Data &amp; method</summary>
              <p>Tap the chart or use arrow keys to inspect a date.</p>
              <p>
                Price-only snapshot, not account return. Benchmarks use the same
                starting value. Gaps are percentage points through the selected
                date. Each stock or crypto contribution uses current units times
                the change in closing price. Cash, managed balances, margin,
                dividends and trades are excluded.
              </p>
              <div>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Modeled value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...chart.points].reverse().map((point) => (
                      <tr key={point.time}>
                        <td>{dateLabel(point.time)}</td>
                        <td>{amount(point.value, "USD")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}
      {drivers.length > 0 && focus && (
        <section className={styles.drivers} aria-label="Holdings price drivers">
          <header>
            <strong>What moved the basket</strong>
            <span>
              {dateLabel(chart.points[0].time)} – {dateLabel(focus.time)}
            </span>
          </header>
          <p>
            Price impact at current quantities
            {chart.complete ? "" : " · partial coverage"}
          </p>
          <ul>
            {(showDrivers ? drivers : drivers.slice(0, 3)).map((row) => (
              <li key={row.symbol}>
                <b>{row.symbol}</b>
                <span aria-hidden="true">
                  <i
                    data-negative={row.change < 0}
                    style={{
                      width: `${drivers[0].change ? Math.abs(row.change / drivers[0].change) * 50 : 0}%`,
                    }}
                  />
                </span>
                <strong>
                  {row.change >= 0.005 ? "+" : ""}
                  {amount(Math.abs(row.change) < 0.005 ? 0 : row.change)}
                </strong>
              </li>
            ))}
          </ul>
          {drivers.length > 3 && (
            <button
              type="button"
              aria-expanded={showDrivers}
              onClick={() => setShowDrivers((open) => !open)}
            >
              {showDrivers
                ? "Show top three"
                : `Show all ${drivers.length} holdings`}
            </button>
          )}
        </section>
      )}
      {!compact && !loading && chart.points.length > 1 && (
        <p className="chart-note">
          {chart.included.length
            ? `${chart.included.length} of ${total} instruments · ${[...new Set(chart.sources.map(customerText))].join("; ")}. `
            : ""}
          Current holdings at past prices—not account performance.
        </p>
      )}
      {!loading && chart.excluded.length > 0 && (
        <div className={styles.excluded}>
          <details>
            <summary>
              {chart.excluded.length}{" "}
              {chart.excluded.length === 1 ? "holding" : "holdings"} excluded
              from history
            </summary>
            <p>{chart.excluded.join(", ")}</p>
            <p>
              The chart uses shared closing dates for USD holdings with positive
              units and valid price history. Missing prices stay blank.
            </p>
          </details>
          {!demo && retryable.length > 0 && (
            <button
              type="button"
              className="text-link approved-chart-retry"
              onClick={() => setRevision((r) => r + 1)}
            >
              Retry history ({retryable.length})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
