"use client";
import { Help } from "./Ui";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { PriceRiskScenarios } from "@/lib/price-risk-scenarios";
import { amount, percent, dateLabel } from "@/lib/format";
import styles from "./PriceRiskCases.module.css";
export default function PriceRiskCases({
  scenarios: s,
  compact = false,
}: {
  scenarios: Extract<PriceRiskScenarios, { available: true }>;
  compact?: boolean;
}) {
  const cases = s.cases;
  const extent = [...cases.map((c) => c.target), s.reference].filter(
    Number.isFinite,
  );
  const lo = Math.min(...extent),
    hi = Math.max(...extent);
  const position = (value: number) => 5 + (90 * (value - lo)) / (hi - lo || 1);
  return (
    <div className={`price-risk-cases ${styles.root}`} data-compact={compact}>
      <div className="price-risk-label">
        <b>
          Historical price-risk cases{" "}
          <Help label="historical price risk">
            <p>
              Historical returns, not forecasts or fair value. The midpoint is
              the median. Prices can move beyond either bound.
            </p>
            <p>
              {s.samples.toLocaleString("en-US")} historical windows ·{" "}
              {dateLabel(s.from)} – {dateLabel(s.through)}
            </p>
            <p>{s.caveat}</p>
            <p>
              These percentiles apply past returns to the reference price. They
              are independent of analyst targets and can all fall on the same
              side of the reference.
            </p>
          </Help>
        </b>
        <span>{s.horizon} sessions · not fair value</span>
      </div>
      <div
        className={styles.cases}
        aria-label="Historical return percentile cases"
      >
        {cases.map((c) => {
          const side =
            c.percentile < 50
              ? "downside"
              : c.percentile > 50
                ? "upside"
                : "midpoint";
          const Icon =
            side === "downside"
              ? ArrowDownRight
              : side === "upside"
                ? ArrowUpRight
                : Minus;
          return (
            <article
              key={c.percentile}
              data-case={side}
              aria-label={`Historical ${side}`}
            >
              <div className={styles.caseHeading}>
                <span className={styles.caseIcon}>
                  <Icon size={17} aria-hidden="true" />
                </span>
                <span>
                  {side === "midpoint"
                    ? "Midpoint"
                    : side === "downside"
                      ? "Downside"
                      : "Upside"}
                </span>
              </div>
              <span className={styles.percentile}>
                {c.percentile}th percentile
              </span>
              <strong>{amount(c.target, s.currency)}</strong>
              <small>{percent(c.change, true)}</small>
            </article>
          );
        })}
      </div>
      <svg
        className={styles.rangeGraphic}
        viewBox="0 0 100 12"
        role="img"
        aria-label="Historical downside, midpoint and upside on a common price scale; vertical tick marks the reference price"
      >
        <line
          x1="5"
          x2="95"
          y1="5"
          y2="5"
          stroke="currentColor"
          strokeOpacity=".2"
          strokeWidth=".6"
        />
        {cases.map((c) => (
          <circle
            key={c.percentile}
            cx={position(c.target)}
            cy="5"
            r="1"
            fill={
              c.percentile < 50
                ? "#c65050"
                : c.percentile > 50
                  ? "#00866b"
                  : "#a38232"
            }
          />
        ))}
        <line
          x1={position(s.reference)}
          x2={position(s.reference)}
          y1="2.5"
          y2="7.5"
          stroke="currentColor"
          strokeWidth=".4"
        />
      </svg>
      <p className="price-risk-selected">
        Reference {amount(s.reference, s.currency)} ·{" "}
        {dateLabel(s.referenceDate)}
        {s.referenceBasis === "settled-close" ? " · settled close" : ""}
      </p>
    </div>
  );
}
