"use client";
import { useState } from "react";
import { amount, percent } from "@/lib/format";
const shades = [
  "var(--portfolio-basket)",
  "var(--portfolio-spy)",
  "var(--portfolio-qqq)",
  "var(--line)",
];
export default function AllocationDial({
  items,
}: {
  items: ReadonlyArray<{ symbol: string; weight: number; value: number }>;
}) {
  const [picked, choose] = useState<string | null>(null);
  const slices = items.slice(0, 3);
  if (items.length > 3)
    slices.push({
      symbol: "Other holdings",
      value: items.slice(3).reduce((sum, x) => sum + x.value, 0),
      weight: items.slice(3).reduce((sum, x) => sum + x.weight, 0),
    });
  const index = Math.max(
    0,
    slices.findIndex((x) => x.symbol === picked),
  );
  const current = slices[index];
  if (!current) return null;
  return (
    <div className="weight-dial">
      <svg
        viewBox="0 0 160 160"
        role="img"
        aria-label={slices
          .map((s) => s.symbol + " " + percent(s.weight))
          .join(", ")}
      >
        {slices.map((s, i) => {
          const before = slices.slice(0, i).reduce((n, p) => n + p.weight, 0);
          return (
            <circle
              key={s.symbol}
              cx="80"
              cy="80"
              r="64"
              fill="none"
              transform="rotate(-90 80 80)"
              pathLength={100}
              stroke={shades[i]}
              strokeWidth={i === index ? 20 : 13}
              strokeDasharray={s.weight + " 100"}
              strokeDashoffset={-before}
              pointerEvents="visibleStroke"
              onClick={() => choose(s.symbol)}
            >
              <title>{s.symbol + " " + percent(s.weight)}</title>
            </circle>
          );
        })}
        <text
          x="80"
          y="76"
          textAnchor="middle"
          fontSize={current.symbol.length > 8 ? 11 : 15}
        >
          {current.symbol}
        </text>
        <text x="80" y="99" textAnchor="middle" fontWeight="650" fontSize="17">
          {amount(current.value, "USD", true)}
        </text>
      </svg>
      <div>
        <div className="dial-keys" role="group" aria-label="Inspect allocation">
          {slices.map((x, i) => (
            <button
              key={x.symbol}
              type="button"
              aria-label={
                x.symbol +
                " " +
                percent(x.weight) +
                ", " +
                amount(x.value, "USD")
              }
              aria-pressed={index === i}
              onClick={() => choose(x.symbol)}
            >
              <i style={{ background: shades[i] }} />
              <span>{x.symbol}</span>
              <strong>{percent(x.weight)}</strong>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
