"use client";
import { useEffect, useRef, useState, useMemo } from "react";
import {
  createChart,
  AreaSeries,
  CandlestickSeries,
  ColorType,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from "lightweight-charts";
import type { Candle } from "@/lib/types";
import { dateLabel, quoteTime } from "@/lib/format";
import { localTime } from "@/lib/market-time";
import readings from "./PriceReadout.module.css";
import { useProduct } from "./Session";
type Reading = Pick<Candle, "time" | "open" | "high" | "low" | "close">;
function chartTime(time: string): Time {
  return time.length === 10
    ? time
    : (Math.floor(Date.parse(time) / 1000) as Time);
}
const EMPTY_COLORS: Record<string, string> = {};
const EMPTY_LEVELS: { label: string; price: number }[] = [];
export function PriceChart({
  bars,
  range,
  style = "line",
  levels = EMPTY_LEVELS,
  contrast = false,
  candleColors = EMPTY_COLORS,
  referenceValuesInLegend = false,
  compact = false,
  currency,
}: {
  bars: Candle[];
  range: string;
  style?: "line" | "candles";
  levels?: { label: string; price: number; color?: string }[];
  contrast?: boolean;
  candleColors?: Record<string, string>;
  referenceValuesInLegend?: boolean;
  compact?: boolean;
  currency?: string;
}) {
  const [hover, setHover] = useState<{
    point: Reading;
    source: Candle[];
  } | null>(null);
  const [selected, setSelected] = useState<typeof hover>(null);
  const inspection = useRef<{ source: Candle[]; points: Map<string, Candle> }>({
    source: [],
    points: new Map(),
  });
  const element = useRef<HTMLDivElement>(null),
    chart = useRef<IChartApi | null>(null),
    series = useRef<ISeriesApi<"Area"> | ISeriesApi<"Candlestick"> | null>(
      null,
    ),
    lastRange = useRef(""),
    { theme } = useProduct();
  useEffect(() => {
    if (!element.current) return;
    const palette = getComputedStyle(element.current);
    const ink =
      palette.getPropertyValue("--muted").trim() ||
      (theme === "dark" ? "#a8b9c5" : "#5e6e79");
    // Violet tracks observed prices regardless of movement.
    const accent =
      palette.getPropertyValue("--observed-price").trim() ||
      (theme === "dark" ? "#c0a5ff" : "#6542d5");
    const grid =
      palette.getPropertyValue("--line").trim() ||
      (theme === "dark" ? "#2a3b47" : "#e2e7ec");
    const rgba = (hex: string, alpha: number) =>
      /^#[0-9a-f]{6}$/i.test(hex)
        ? `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${alpha})`
        : `rgba(101,66,213,${alpha})`;
    const api = createChart(element.current, {
      autoSize: true,
      localization: {
        locale: "en-US",
        // Keep daily bars keyed to the exchange day. Intraday time and ticks
        // are localized at render only, leaving the series strictly ordered.
        timeFormatter: (time: Time) => {
          if (typeof time === "number")
            return quoteTime(new Date(time * 1000).toISOString());
          const day =
            typeof time === "string"
              ? time
              : [
                  time.year,
                  String(time.month).padStart(2, "0"),
                  String(time.day).padStart(2, "0"),
                ].join("-");
          return dateLabel(day);
        },
      },
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: ink,
        fontSize: 13,
      },
      crosshair: {
        vertLine: { color: ink, labelBackgroundColor: "#402675", width: 1 },
        horzLine: { color: ink, labelBackgroundColor: "#402675", width: 1 },
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: grid },
      },
      rightPriceScale: {
        borderVisible: false,
        visible: !contrast,
        autoScale: true,
        scaleMargins: { top: 0.07, bottom: 0.08 },
      },
      leftPriceScale: {
        borderVisible: false,
        visible: contrast,
        autoScale: true,
        scaleMargins: { top: 0.07, bottom: 0.08 },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        ticksVisible: true,
        tickMarkMaxCharacterLength: 10,
        tickMarkFormatter: (time: Time, kind: number) =>
          typeof time === "number"
            ? localTime(new Date(time * 1000), kind < 3 ? "date" : "clock")
            : null,
      },
      handleScroll: {
        mouseWheel: false,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        mouseWheel: false,
        pinch: false,
        axisPressedMouseMove: false,
      },
    });
    chart.current = api;
    series.current =
      style === "candles"
        ? api.addSeries(CandlestickSeries, {
            priceScaleId: contrast ? "left" : "right",
            upColor: "#28b894",
            downColor: "#e26c7a",
            borderVisible: false,
            wickUpColor: "#28b894",
            wickDownColor: "#e26c7a",
          })
        : api.addSeries(AreaSeries, {
            priceScaleId: contrast ? "left" : "right",
            lastValueVisible: !contrast,
            lineColor: accent,
            topColor: rgba(accent, theme === "dark" ? 0.22 : 0.26),
            bottomColor: rgba(accent, 0),
            crosshairMarkerBackgroundColor: accent,
            crosshairMarkerBorderColor:
              palette.getPropertyValue("--card").trim() || "#ffffff",
            crosshairMarkerRadius: 5,
            lineWidth: 2,
            priceLineVisible: false,
          });
    const read = (
      event: import("lightweight-charts").MouseEventParams<Time>,
    ) => {
      if (!event.point || event.time === undefined) return null;
      const time =
        typeof event.time === "object"
          ? `${event.time.year}-${String(event.time.month).padStart(2, "0")}-${String(event.time.day).padStart(2, "0")}`
          : String(event.time);
      const { source, points } = inspection.current;
      const point = points.get(time);
      return point ? { point, source } : null;
    };
    const readCrosshair = (
      event: import("lightweight-charts").MouseEventParams<Time>,
    ) => {
      const next = read(event);
      setHover((old) =>
        old?.point === next?.point && old?.source === next?.source ? old : next,
      );
    };
    const pinReading = (
      event: import("lightweight-charts").MouseEventParams<Time>,
    ) => setSelected(read(event));
    api.subscribeCrosshairMove(readCrosshair);
    api.subscribeClick(pinReading);
    lastRange.current = "";
    // A retained dialog starts at width zero. Fit again when it gains layout width.
    let previousWidth = 0;
    let fitFrame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? 0;
      if (width > 0 && width !== previousWidth) {
        cancelAnimationFrame(fitFrame);
        fitFrame = requestAnimationFrame(() => api.timeScale().fitContent());
      }
      previousWidth = width;
    });
    observer.observe(element.current);
    return () => {
      api.unsubscribeCrosshairMove(readCrosshair);
      api.unsubscribeClick(pinReading);
      observer.disconnect();
      cancelAnimationFrame(fitFrame);
      api.remove();
      chart.current = null;
      series.current = null;
    };
  }, [theme, style, contrast]);
  useEffect(() => {
    if (!series.current || !chart.current) return;
    const unique = new Map<string, any>();
    const points = new Map<string, Candle>();
    for (const b of bars) {
      const time = chartTime(b.time);
      if (typeof time === "number" && !Number.isFinite(time)) continue;
      points.set(String(time), b);
      unique.set(
        String(time),
        style === "candles"
          ? {
              time,
              open: b.open,
              high: b.high,
              low: b.low,
              close: b.close,
              ...(candleColors[b.time]
                ? {
                    color: candleColors[b.time],
                    wickColor: candleColors[b.time],
                    borderColor: candleColors[b.time],
                  }
                : {}),
            }
          : { time, value: b.close },
      );
    }
    inspection.current = { source: bars, points };
    series.current.setData([...unique.values()]);
    chart.current.applyOptions({
      timeScale: { timeVisible: range === "1D" || range === "1W" },
    });
    if (lastRange.current !== range && bars.length) {
      chart.current.timeScale().fitContent();
      lastRange.current = range;
    }
    const lines = levels
      .filter((l) => Number.isFinite(l.price) && l.price > 0)
      .map((l, index) =>
        series.current!.createPriceLine({
          price: l.price,
          title: referenceValuesInLegend ? "" : l.label,
          color:
            l.color ?? ["#68ae94", "#916bb8", "#809a39", "#b46f5a"][index % 4],
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: !referenceValuesInLegend,
        }),
      );
    return () => {
      for (const l of lines)
        try {
          series.current?.removePriceLine(l);
        } catch {}
    };
  }, [
    bars,
    range,
    theme,
    style,
    levels,
    contrast,
    candleColors,
    referenceValuesInLegend,
  ]);
  function zoom(factor: number) {
    const scale = chart.current?.timeScale();
    const visible = scale?.getVisibleLogicalRange();
    if (!scale || !visible || bars.length < 2) return;
    const length = inspection.current.points.size;
    const width = Math.min(
      length,
      Math.max(4, (visible.to - visible.from) * factor),
    );
    if (factor === 0 || width >= length - 0.5) {
      scale.fitContent();
      setHover(null);
      setSelected(null);
      return;
    }
    const focus =
      selected?.source === bars
        ? bars.findIndex((b) => b.time === selected.point.time)
        : -1;
    const right = focus < 0 ? visible.to : focus + width / 2;
    const to = Math.min(length - 0.5, Math.max(width - 0.5, right));
    scale.setVisibleLogicalRange({ from: to - width, to });
  }
  const active =
    hover?.source === bars
      ? hover
      : selected?.source === bars
        ? selected
        : null;
  const point = active?.point ?? bars.at(-1);
  // The crosshair emits on every pointer movement. Index bars once per series.
  const byTime = useMemo(
    () => new Map(bars.map((bar, i) => [bar.time, i])),
    [bars],
  );
  const index = point && active ? byTime.get(point.time) : bars.length - 1;
  const prior = index != null && index > 0 ? bars[index - 1] : undefined;
  const delta =
    prior && point && prior.close > 0
      ? (point.close / prior.close - 1) * 100
      : null;
  const periodMove =
    compact &&
    !active &&
    style === "line" &&
    bars.length > 1 &&
    bars[0].close > 0 &&
    point
      ? (point.close / bars[0].close - 1) * 100
      : null;
  const fields =
    style === "candles"
      ? (["open", "high", "low", "close"] as const)
      : (["close"] as const);
  const digits = point && Math.abs(point.close) < 1 ? 6 : 2;
  const price = useMemo(
    () =>
      new Intl.NumberFormat("en-US", {
        ...(/^[A-Z]{3}$/.test(currency ?? "") && {
          style: "currency",
          currency,
        }),
        minimumFractionDigits: 2,
        maximumFractionDigits: digits,
      }),
    [currency, digits],
  );
  return (
    <div
      className="chart-wrap"
      data-compact={compact}
      onPointerLeave={() => setHover(null)}
    >
      <div className={readings.panel} aria-label="Chart inspection">
        {periodMove !== null && Number.isFinite(periodMove) ? (
          <dl className={readings.values}>
            <div className="candle-delta">
              <dt>
                Since{" "}
                {bars[0].time.length === 10
                  ? dateLabel(bars[0].time)
                  : quoteTime(bars[0].time)}
              </dt>
              <dd
                data-rise={
                  periodMove > 0 ? "up" : periodMove < 0 ? "down" : "flat"
                }
              >
                {periodMove > 0 ? "+" : ""}
                {periodMove.toFixed(2)}%
              </dd>
            </div>
          </dl>
        ) : (
          <>
            <div className={readings.context}>
              <strong>{active ? "Inspected bar" : "Latest plotted bar"}</strong>
              {point && (
                <time dateTime={point.time}>
                  {point.time.length === 10
                    ? dateLabel(point.time)
                    : quoteTime(point.time)}
                </time>
              )}
              {selected?.source === bars && (
                <button type="button" onClick={() => setSelected(null)}>
                  Show latest
                </button>
              )}
            </div>
            {point ? (
              <dl className={readings.values}>
                {fields.map((field) => (
                  <div key={field}>
                    <dt>{field}</dt>
                    <dd>
                      {Number.isFinite(point[field])
                        ? price.format(point[field])
                        : "—"}
                    </dd>
                  </div>
                ))}
                {delta != null && Number.isFinite(delta) && (
                  <div className="candle-delta">
                    <dt>vs prior bar</dt>
                    <dd
                      data-rise={delta > 0 ? "up" : delta < 0 ? "down" : "flat"}
                    >
                      {delta > 0 ? "+" : ""}
                      {delta.toFixed(2)}%
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p>No price observations</p>
            )}
          </>
        )}
      </div>
      <div
        className="price-chart"
        role="img"
        aria-label={`Price history for ${range}; ${bars.length} observations. Scroll continues through the page.`}
        ref={element}
      />
      {!compact && bars.length > 4 && (
        <div className={readings.tools} role="group" aria-label="Chart zoom">
          <span>Drag to pan · Select a bar to pin</span>
          <button type="button" aria-label="Zoom out" onClick={() => zoom(1.6)}>
            −
          </button>
          <button type="button" onClick={() => zoom(0)}>
            Fit
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => zoom(0.625)}
          >
            +
          </button>
        </div>
      )}
    </div>
  );
}
export function MiniChart({
  values,
  color = "blue",
  bars = false,
  labels = [],
  ariaLabel = "Reported financial trend; exact values in the statements view",
}: {
  values: (number | null)[];
  color?: string;
  bars?: boolean;
  labels?: string[];
  ariaLabel?: string;
}) {
  const valid = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  if (valid.length < 2)
    return <div className="mini-empty">More reported periods needed</div>;
  const min = bars ? Math.min(0, ...valid) : Math.min(...valid),
    max = bars ? Math.max(0, ...valid) : Math.max(...valid),
    span = max - min || 1,
    y = (v: number) => 68 - ((v - min) / span) * 57,
    zero = y(0),
    step = 260 / Math.max(1, values.length - 1),
    barWidth = Math.min(32, 190 / values.length),
    barCenter = (index: number) => 6 + ((index + 0.5) * 268) / values.length;
  // A compact SVG cannot fit eight full dates. Keep exact periods on
  // point tooltips and reserve space for three short axis labels.
  const ticks = [
    ...new Set([0, Math.floor((labels.length - 1) / 2), labels.length - 1]),
  ].filter((i) => i >= 0 && i < labels.length);
  const shortLabel = (label: string) => {
    const match = /^(\d{4}|\d{2})-(\d{2})(?:-\d{2})?$/.exec(label);
    if (!match) return label;
    const month = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ][Number(match[2]) - 1];
    return month ? month + " ’" + match[1].slice(-2) : label;
  };
  return (
    <div className={`mini-chart ${color}`}>
      <svg viewBox="0 0 280 96" role="img" aria-label={ariaLabel}>
        {bars
          ? values.map((v, i) =>
              v == null || !Number.isFinite(v) ? null : (
                <rect
                  key={i}
                  x={barCenter(i) - barWidth / 2}
                  y={Math.min(zero, y(v))}
                  width={barWidth}
                  height={Math.max(1, Math.abs(y(v) - zero))}
                  rx="2"
                  fill="currentColor"
                >
                  <title>
                    {(labels[i] ? labels[i] + ": " : "") + v.toLocaleString()}
                  </title>
                </rect>
              ),
            )
          : values
              .reduce<string[][]>(
                (segments, v, i) => {
                  if (v == null || !Number.isFinite(v)) segments.push([]);
                  else segments.at(-1)!.push(`${10 + i * step},${y(v)}`);
                  return segments;
                },
                [[]],
              )
              .map((points, i) => (
                <polyline
                  key={i}
                  points={points.join(" ")}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
        {!bars &&
          values.map((v, i) =>
            v == null || !Number.isFinite(v) ? null : (
              <circle
                key={i}
                cx={10 + i * step}
                cy={y(v)}
                r="5"
                fill="transparent"
              >
                <title>
                  {(labels[i] ? labels[i] + ": " : "") + v.toLocaleString()}
                </title>
              </circle>
            ),
          )}
        {ticks.map((i) => (
          <text
            key={i}
            x={
              i === 0
                ? 6
                : i === labels.length - 1
                  ? 274
                  : bars
                    ? barCenter(i)
                    : 10 + i * step
            }
            y="88"
            textAnchor={
              i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"
            }
            className="chart-label"
            style={{ fontSize: "13px", fontWeight: 550 }}
          >
            {shortLabel(labels[i])}
          </text>
        ))}
      </svg>
    </div>
  );
}
