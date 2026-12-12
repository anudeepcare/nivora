"use client";
import { useState } from "react";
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
  const id = "edition-close-" + symbol.replace(/[^a-zA-Z0-9]/g, "-");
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
  return (
    <div className="edition-plot">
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
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            setCursor(
              Math.max(
                0,
                Math.round(
                  ((e.clientX - b.left) / b.width) * (rows.length - 1),
                ),
              ),
            );
          }}
          onPointerLeave={() => setCursor(null)}
          onBlur={() => setCursor(null)}
          onKeyDown={(e) => {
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
      <div>
        {[7, 31, 92, 183].map((n, i) => (
          <button
            key={n}
            aria-pressed={days === n}
            onClick={() => {
              setDays(n);
              setCursor(null);
            }}
          >
            {["1W", "1M", "3M", "6M"][i]}
          </button>
        ))}
        <span>
          {percent(100 * (rows.at(-1)!.close / rows[0].close - 1), true)} since{" "}
          {dateLabel(rows[0].time)}
        </span>
      </div>
    </div>
  );
}
