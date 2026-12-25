"use client";
import { Help } from "./Ui";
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
  const cases = s.cases.map((c) => ({
    ...c,
    side:
      c.percentile < 50
        ? "downside"
        : c.percentile > 50
          ? "upside"
          : "midpoint",
    label:
      c.percentile < 50
        ? c.change < 0
          ? "Downside"
          : "Lower"
        : c.percentile > 50
          ? c.change > 0
            ? "Upside"
            : "Upper"
          : "Midpoint",
    formatted: amount(c.target, s.currency),
  }));
  const extent = [...cases.map((c) => c.target), s.reference].filter(
    Number.isFinite,
  );
  const lo = Math.min(...extent),
    hi = Math.max(...extent);
  const position = (value: number) =>
    hi === lo ? 50 : (100 * (value - lo)) / (hi - lo);
  const reference = amount(s.reference, s.currency);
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
        {cases.map((c) => (
          <article
            key={c.percentile}
            data-case={c.side}
            aria-label={`Historical ${c.side}`}
          >
            <div className={styles.caseHeading}>{c.label}</div>
            <span className={styles.percentile}>
              {c.percentile}th percentile
            </span>
            <strong>{c.formatted}</strong>
            <small
              data-move={c.change < 0 ? "down" : c.change > 0 ? "up" : "flat"}
            >
              {percent(c.change, true)}
            </small>
          </article>
        ))}
      </div>
      {hi > lo && (
        <div
          className={styles.rangeGraphic}
          role="img"
          aria-label="Historical percentile prices on one scale. The vertical line marks the reference price."
        >
          {cases.map((c) => (
            <i
              key={c.percentile}
              data-case={c.side}
              style={{ left: position(c.target) + "%" }}
            />
          ))}
          <span style={{ left: position(s.reference) + "%" }} />
        </div>
      )}
      <p className="price-risk-selected">
        <span>
          Reference <strong>{reference}</strong>
        </span>
        <span>
          {s.referenceBasis === "settled-close" ? "Settled close" : "Quote"} ·{" "}
          {dateLabel(s.referenceDate)}
        </span>
      </p>
    </div>
  );
}
