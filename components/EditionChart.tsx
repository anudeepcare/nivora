"use client";
import { useState, type PointerEvent } from "react";
import type { Candle } from "@/lib/types";
import { amount, dateLabel, percent } from "@/lib/format";
import { useProduct, useResource } from "./Session";
import { SecurityLogo } from "./Ui";

export default function EditionChart({
  symbol,
  history,
  currency = "USD",
  showSymbol = false,
}: {
  symbol: string;
  history?: Candle[];
  currency?: string;
  showSymbol?: boolean;
}) {
  const { demo } = useProduct();
  const source = useResource<{ candles: Candle[] }>(
    !demo && !history?.length
      ? "chart/" + encodeURIComponent(symbol.replace("/", "-")) + "?range=6M"
      : null,
    undefined,
    300000,
  );
  const [candles, setCandles] = useState(false);
  const [days, setDays] = useState(92);
  const [cursor, setCursor] = useState<number | null>(null);
  const id = "edition-close-" + symbol.replace(/[^a-z0-9_-]/gi, "-");
  const [anchor, setAnchor] = useState<string | null>(null);
  const raw = history?.length ? history : (source.data?.candles ?? []);
  const points = Array.from(
    new Map(
      raw
        .filter(
          (p) =>
            Number.isFinite(p.close) &&
            p.close > 0 &&
            Number.isFinite(Date.parse(p.time)),
        )
        .map((p) => [p.time.slice(0, 10), p]),
    ).values(),
  ).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  const last = points.at(-1);
  const rows = last
    ? points.filter(
        (p) => Date.parse(last.time) - Date.parse(p.time) < days * 86400000,
      )
    : [];
  const active = rows[Math.min(cursor ?? rows.length - 1, rows.length - 1)];
  const canCandle = rows.every(
    (b) =>
      [b.open, b.high, b.low, b.close].every(
        (v) => Number.isFinite(v) && v > 0,
      ) &&
      b.low <= Math.min(b.open, b.close) &&
      b.high >= Math.max(b.open, b.close),
  );
  const showCandles = candles && canCandle;
  const lo = Math.min(...rows.map((p) => (showCandles ? p.low : p.close))),
    hi = Math.max(...rows.map((p) => (showCandles ? p.high : p.close)));
  const y = (value: number) =>
    hi === lo ? 55 : 104 - (98 * (value - lo)) / (hi - lo);
  const inset = showCandles ? Math.min(16, 220 / rows.length) : 3;
  const path = rows.map((p, i) => [
    inset + ((500 - 2 * inset) * i) / (rows.length - 1 || 1),
    y(p.close),
  ]);
  if (!active || rows.length < 2)
    return (
      <div className="edition-plot">
        {source.loading
          ? "Loading closing prices…"
          : symbol + " · Insufficient price history"}
        {points.length > 1 && (
          <button onClick={() => setDays(183)}>Show six months</button>
        )}
      </div>
    );
  const index = rows.indexOf(active);
  const pinned = rows.findIndex((p) => p.time === anchor);
  const from = pinned < 0 ? 0 : Math.min(index, pinned);
  const to = pinned < 0 ? index : Math.max(index, pinned);
  const change = 100 * (rows[to].close / rows[from].close - 1);
  function pointAt(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) * 500) / Math.max(box.width, 1);
    return Math.min(
      rows.length - 1,
      Math.max(
        0,
        Math.round(((x - inset) / (500 - 2 * inset)) * (rows.length - 1)),
      ),
    );
  }
  function reset() {
    setAnchor(null);
    setCursor(null);
  }
  function pin(i: number) {
    setAnchor(rows[i].time);
    setCursor(i);
  }
  return (
    <div
      className="edition-plot"
      onPointerLeave={(event) => {
        if (
          event.pointerType === "mouse" &&
          pinned < 0 &&
          !event.currentTarget.contains(document.activeElement)
        )
          setCursor(null);
      }}
      onBlur={(event) => {
        if (
          pinned < 0 &&
          !event.currentTarget.contains(event.relatedTarget as Node | null)
        )
          setCursor(null);
      }}
    >
      <div>
        {showSymbol && (
          <span>
            <SecurityLogo symbol={symbol} size={24} />
            {symbol}
          </span>
        )}
        <span>{dateLabel(active.time)} · Close</span>
        {(showSymbol || cursor !== null) && (
          <strong>{amount(active.close, currency)}</strong>
        )}
      </div>
      {canCandle && (
        <div
          className="compact-chart-switch"
          role="group"
          aria-label="Price display"
        >
          <button
            type="button"
            aria-pressed={!showCandles}
            onClick={() => setCandles(false)}
          >
            Area
          </button>
          <button
            type="button"
            aria-pressed={showCandles}
            onClick={() => setCandles(true)}
          >
            Candles
          </button>
          {showCandles && (
            <span>
              {active.close >= active.open ? "▲" : "▼"}{" "}
              {percent((active.close / active.open - 1) * 100, true)} from open
            </span>
          )}
        </div>
      )}
      <div className="edition-line">
        <svg
          viewBox="0 0 500 110"
          preserveAspectRatio="none"
          role="slider"
          tabIndex={0}
          aria-label={symbol + " closing history"}
          aria-valuemin={1}
          aria-valuemax={rows.length}
          aria-valuenow={index + 1}
          aria-valuetext={
            dateLabel(active.time) + " " + amount(active.close, currency)
          }
          aria-describedby={id + "-hint"}
          onPointerDown={(e) => {
            if (e.button === 0) setCursor(pointAt(e));
          }}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse" || e.buttons) setCursor(pointAt(e));
          }}
          onPointerCancel={() => setCursor(null)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              reset();
              return;
            }
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              if (pinned >= 0) reset();
              else pin(index);
              return;
            }
            if (e.key === "Home" || e.key === "End") {
              e.preventDefault();
              setCursor(e.key === "Home" ? 0 : rows.length - 1);
              return;
            }
            if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
              e.preventDefault();
              setCursor(
                Math.max(
                  0,
                  Math.min(
                    rows.length - 1,
                    index + (e.key === "ArrowLeft" ? -1 : 1),
                  ),
                ),
              );
            }
          }}
        >
          <defs>
            <linearGradient id={id} x2="0" y2="1">
              <stop
                stopColor="var(--observed-price, #6542d5)"
                stopOpacity=".31"
              />
              <stop
                offset="1"
                stopColor="var(--observed-price, #6542d5)"
                stopOpacity="0"
              />
            </linearGradient>
          </defs>
          {[6, 55, 104].map((y) => (
            <path
              key={y}
              d={"M0 " + y + "H500"}
              stroke="var(--price-grid, #ffffff40)"
              strokeDasharray="3 5"
            />
          ))}
          {pinned >= 0 && (
            <g>
              <rect
                x={path[from][0]}
                width={path[to][0] - path[from][0]}
                height="110"
                fill="var(--observed-price, #6542d5)"
                opacity=".13"
              />
              <path
                d={"M" + path[pinned][0] + " 0v110"}
                stroke="var(--price-compare, #ffcc89)"
                strokeDasharray="3 3"
              />
              <circle
                cx={path[pinned][0]}
                cy={path[pinned][1]}
                r="4"
                fill="var(--price-compare, #ffcc89)"
              />
            </g>
          )}
          {showCandles ? (
            rows.map((bar, i) => {
              const x = path[i][0],
                color =
                  bar.close >= bar.open
                    ? "var(--price-teal, #57efd0)"
                    : "var(--price-red, #ff94a4)";
              const w = Math.max(1, Math.min(22, 320 / rows.length));
              return (
                <g key={bar.time} stroke={color} fill={color}>
                  <line
                    x1={x}
                    x2={x}
                    y1={y(bar.high)}
                    y2={y(bar.low)}
                    vectorEffect="non-scaling-stroke"
                  />
                  <rect
                    x={x - w / 2}
                    width={w}
                    y={Math.min(y(bar.open), y(bar.close))}
                    height={Math.max(1, Math.abs(y(bar.open) - y(bar.close)))}
                    stroke="none"
                  />
                </g>
              );
            })
          ) : (
            <>
              <polygon
                points={"2,110 " + path.join(" ") + " 496,110"}
                fill={"url(#" + id + ")"}
              />
              <polyline
                points={path.join(" ")}
                stroke="var(--observed-price, #6542d5)"
                strokeWidth="1.8"
                vectorEffect="non-scaling-stroke"
                fill="none"
                strokeLinejoin="round"
              />
            </>
          )}
          {cursor !== null && (
            <path
              d={"M0 " + path[index][1] + "H500"}
              stroke="var(--price-rule, #ffffff88)"
              strokeDasharray="4 4"
            />
          )}
          <path
            d={"M" + path[index][0] + " 0v110"}
            stroke="var(--price-rule, #ffffff77)"
          />
          {cursor !== null && (
            <circle
              cx={path[index][0]}
              cy={path[index][1]}
              r="9"
              fill="var(--observed-price, #6542d5)"
              opacity=".2"
            />
          )}
          <circle
            cx={path[index][0]}
            cy={path[index][1]}
            r="3.5"
            fill="var(--observed-price, #6542d5)"
          />
        </svg>
        <div>
          {[hi, (hi + lo) / 2, lo].map((n, i) => (
            <span key={i}>{amount(n, currency)}</span>
          ))}
        </div>
      </div>
      {showCandles && (
        <div className="compact-ohlc">
          <span>O {amount(active.open, currency)}</span>
          <span>H {amount(active.high, currency)}</span>
          <span>L {amount(active.low, currency)}</span>
          <span>C {amount(active.close, currency)}</span>
        </div>
      )}
      <div className="edition-periods">
        {[7, 31, 92, 183].map((n, i) => (
          <button
            key={n}
            aria-pressed={days === n}
            onClick={() => {
              setDays(n);
              reset();
            }}
          >
            {["1W", "1M", "3M", "6M"][i]}
          </button>
        ))}
        <button
          type="button"
          className="measure-close"
          aria-label={
            pinned >= 0 ? "Clear comparison" : "Compare from selected close"
          }
          aria-pressed={pinned >= 0}
          onClick={(e) => {
            if (pinned >= 0) reset();
            else {
              pin(index);
              e.currentTarget
                .closest(".edition-plot")
                ?.querySelector<SVGSVGElement>("svg[role=slider]")
                ?.focus({ preventScroll: true });
            }
          }}
        >
          {pinned >= 0 ? "Clear" : "Compare"}
        </button>
      </div>
      <div className="edition-result" id={id + "-hint"}>
        {pinned === index ? (
          <span>Move to another close to compare</span>
        ) : (
          <span>
            {dateLabel(rows[from].time)} – {dateLabel(rows[to].time)}
          </span>
        )}
        <b>
          {pinned === index
            ? amount(active.close, currency)
            : percent(change, true)}
        </b>
      </div>
    </div>
  );
}
