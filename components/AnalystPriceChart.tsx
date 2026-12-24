"use client";
import { useId } from "react";
import type { Candle } from "@/lib/types";
import { amount, dateLabel } from "@/lib/format";
import type { consensusOutlook } from "@/lib/outlook";
import styles from "./TargetsEstimates.module.css";

export default function AnalystPriceChart({
  bars,
  target,
  currency,
}: {
  bars: Candle[];
  target: ReturnType<typeof consensusOutlook>;
  currency: string;
}) {
  const gradientId = useId();
  if (bars.length < 2) return null;
  const span = bars.at(-1)!.close,
    historical = bars.map((b) => b.close);
  const levels = target
    ? [
        ...(target.low != null
          ? [{ name: "Low", value: target.low, color: "#b74b63" }]
          : []),
        {
          name: "Consensus",
          value: target.target,
          color: "var(--analyst-mean, #3465b0)",
        },
        ...(target.high != null
          ? [{ name: "High", value: target.high, color: "#118474" }]
          : []),
      ]
    : [];
  const high = Math.max(...historical, ...levels.map((v) => v.value));
  const low = Math.min(...historical, ...levels.map((v) => v.value));
  const pad = Math.max((high - low) * 0.09, high * 0.02, 0.001);
  const min = Math.max(0, low - pad),
    max = high + pad;
  const y = (price: number) => 12 + (160 * (max - price)) / (max - min);
  const historyEnd = levels.length ? 407 : 582;
  const x = (i: number) =>
    42 + (i / (historical.length - 1)) * (historyEnd - 42);
  const path = historical
    .map(
      (price, i) =>
        (i === 0 ? "M" : "L") + x(i).toFixed(2) + "," + y(price).toFixed(2),
    )
    .join(" ");
  const ticks = Array.from(
    { length: 5 },
    (_, i) => max - ((max - min) * i) / 4,
  );
  return (
    <div className={styles.historyPlot}>
      <div className={styles.subhead}>
        <h3>Price in context</h3>
        <span>
          {dateLabel(bars[0].time)} – {dateLabel(bars.at(-1)!.time)}
        </span>
      </div>
      <svg
        className={styles.targetChart}
        viewBox="0 0 590 205"
        role="img"
        aria-label={
          target
            ? "Historical settled prices and observed analyst price levels. Targets have no implied date."
            : "Historical settled prices"
        }
      >
        <defs>
          <linearGradient id={gradientId} x2="0" y2="1">
            <stop
              stopColor="var(--observed-price, #6542d5)"
              stopOpacity=".24"
            />
            <stop
              offset="1"
              stopColor="var(--observed-price, #6542d5)"
              stopOpacity="0"
            />
          </linearGradient>
        </defs>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1="42" x2="582" y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text
              x="36"
              y={y(v) + 4}
              textAnchor="end"
              fill="currentColor"
              fontSize="11"
            >
              {new Intl.NumberFormat("en-US", {
                notation: "compact",
                maximumFractionDigits: 1,
              }).format(v)}
            </text>
          </g>
        ))}
        {levels.length > 0 && (
          <rect
            x="414"
            y="12"
            width="168"
            height="160"
            rx="3"
            fill="var(--blue-soft)"
            opacity=".5"
          />
        )}
        <path
          d={path + ` L${historyEnd},172 L42,172 Z`}
          fill={`url(#${gradientId})`}
        />
        <path
          d={path}
          fill="none"
          stroke="var(--observed-price, #6542d5)"
          strokeWidth="2.3"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle
          cx={historyEnd}
          cy={y(span)}
          r="4.2"
          stroke="var(--card)"
          strokeWidth="1.6"
          fill="var(--observed-price, #6542d5)"
        />
        {levels.length > 0 && (
          <line
            x1="414"
            x2="414"
            y1="12"
            y2="172"
            stroke="var(--muted)"
            strokeDasharray="3 4"
            opacity=".6"
          />
        )}
        {levels.map((level) => (
          <g key={level.name}>
            <line
              x1="421"
              x2="582"
              y1={y(level.value)}
              y2={y(level.value)}
              stroke={level.color}
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
            <circle cx="570" cy={y(level.value)} r="4" fill={level.color}>
              <title>{level.name + ": " + amount(level.value, currency)}</title>
            </circle>
          </g>
        ))}
        <text x="42" y="194" fill="currentColor" fontSize="11">
          Settled price history
        </text>
        {levels.length > 0 && (
          <text
            x="498"
            y="194"
            textAnchor="middle"
            fontSize="11"
            fill="currentColor"
          >
            Analyst levels
          </text>
        )}
      </svg>
      <div className={styles.plotEndpoints}>
        <span>First close {amount(historical[0], currency)}</span>
        <strong>Last close {amount(span, currency)}</strong>
      </div>
      {levels.length > 0 && (
        <div className={styles.chartLegend}>
          {levels.map((level) => (
            <span key={level.name}>
              <i style={{ background: level.color }} />
              {level.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
