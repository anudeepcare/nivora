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
  const lo = Math.min(...rows.map((p) => p.close)),
    hi = Math.max(...rows.map((p) => p.close));
  const path = rows.map((p, i) => [
    2 + (494 * i) / (rows.length - 1 || 1),
    hi === lo ? 55 : 104 - (98 * (p.close - lo)) / (hi - lo),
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
      Math.max(0, Math.round(((x - 2) / 494) * (rows.length - 1))),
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
              <stop stopColor="#74f1d6" stopOpacity=".31" />
              <stop offset="1" stopColor="#74f1d6" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[6, 55, 104].map((y) => (
            <path
              key={y}
              d={"M0 " + y + "H500"}
              stroke="#ffffff40"
              strokeDasharray="3 5"
            />
          ))}
          {pinned >= 0 && (
            <g>
              <rect
                x={path[from][0]}
                width={path[to][0] - path[from][0]}
                height="110"
                fill="#cedaff"
                opacity=".13"
              />
              <path
                d={"M" + path[pinned][0] + " 0v110"}
                stroke="#ffcc89"
                strokeDasharray="3 3"
              />
              <circle
                cx={path[pinned][0]}
                cy={path[pinned][1]}
                r="4"
                fill="#ffcc89"
              />
            </g>
          )}
          <polygon
            points={"2,110 " + path.join(" ") + " 496,110"}
            fill={"url(#" + id + ")"}
          />
          <polyline
            points={path.join(" ")}
            stroke="#83f1d6"
            strokeWidth="1.8"
            vectorEffect="non-scaling-stroke"
            fill="none"
            strokeLinejoin="round"
          />
          <path d={"M" + path[index][0] + " 0v110"} stroke="#ffffff77" />
          {cursor !== null && (
            <circle
              cx={path[index][0]}
              cy={path[index][1]}
              r="9"
              fill="#a4ffe6"
              opacity=".2"
            />
          )}
          <circle
            cx={path[index][0]}
            cy={path[index][1]}
            r="3.5"
            fill="#a4ffe6"
          />
        </svg>
        <div>
          {[hi, (hi + lo) / 2, lo].map((n, i) => (
            <span key={i}>{amount(n, currency)}</span>
          ))}
        </div>
      </div>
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
