"use client";
import { useState } from "react";
import { amount, percent } from "@/lib/format";
export default function PriceSensitivity({
  reference,
  cases,
  currency,
}: {
  reference: number;
  cases: { bear: number; base: number; bull: number };
  currency: string;
}) {
  const [offset, setOffset] = useState(0);
  const names = ["bear", "base", "bull"] as const;
  if (!(reference > 0) || names.some((n) => !Number.isFinite(cases[n])))
    return null;
  const delta = (n: (typeof names)[number], step: number) =>
    100 * (cases[n] / (reference * (1 + step / 100)) - 1);
  const bounds = names.flatMap((n) => [delta(n, -40), delta(n, 40)]);
  const min = Math.min(0, ...bounds),
    max = Math.max(0, ...bounds);
  const y = (v: number) => 12 + (130 * (max - v)) / (max - min || 1);
  const colors = ["var(--red)", "var(--auryn-ochre)", "var(--green)"];
  return (
    <details className="sensitivity">
      <summary>Compare at another price</summary>
      <div className="sensitivity-head">
        <label>
          Comparison price{" "}
          <strong>{amount(reference * (1 + offset / 100), currency)}</strong>
        </label>
        <button type="button" disabled={!offset} onClick={() => setOffset(0)}>
          Reset
        </button>
      </div>
      <div className="sensitivity-values">
        {names.map((n, i) => (
          <span key={n} style={{ color: colors[i] }}>
            {n} <b>{percent(delta(n, offset), true)}</b>
          </span>
        ))}
      </div>
      <div className="sensitivity-plot">
        <svg
          aria-hidden="true"
          viewBox="0 0 640 154"
          preserveAspectRatio="none"
        >
          <path
            d={"M0 " + y(0) + "H640"}
            stroke="currentColor"
            opacity=".35"
            strokeDasharray="4 5"
          />
          <path
            d={"M" + (offset + 40) * 8 + " 0V154"}
            stroke="currentColor"
            opacity=".6"
          />
          {names.map((n, i) => (
            <g key={n}>
              <polyline
                fill="none"
                vectorEffect="non-scaling-stroke"
                stroke={colors[i]}
                strokeWidth="2.3"
                points={Array.from(
                  { length: 81 },
                  (_, k) => k * 8 + "," + y(delta(n, k - 40)),
                ).join(" ")}
              />
              <circle
                cx={(offset + 40) * 8}
                cy={y(delta(n, offset))}
                r={5}
                stroke="var(--card)"
                strokeWidth={2}
                fill={colors[i]}
              />
            </g>
          ))}
        </svg>
        <input
          type="range"
          aria-label="Hypothetical comparison price"
          aria-valuetext={amount(reference * (1 + offset / 100), currency)}
          min={-40}
          max={40}
          step={1}
          value={offset}
          onChange={(e) => setOffset(e.currentTarget.valueAsNumber)}
        />
      </div>
      <div className="sensitivity-head">
        <span>−40%</span>
        <span>Reference</span>
        <span>+40%</span>
      </div>
      <p>
        Move the slider to compare the three fixed cases with a hypothetical
        price. The dashed line marks a 0% difference.
      </p>
    </details>
  );
}
