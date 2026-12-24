"use client";
import styles from "./AnalystTargets.module.css";
import type { Research } from "@/lib/types";
import { consensusOutlook } from "@/lib/outlook";
import { amount, percent, dateLabel, referenceCaption } from "@/lib/format";
export default function AnalystTargets({
  research: r,
  showUnavailable = false,
}: {
  research: Research;
  showUnavailable?: boolean;
}) {
  const c = consensusOutlook(r);
  if (!c)
    return showUnavailable ? (
      <section
        className={`analyst-target-fallback ${styles.root}`}
        aria-label="Analyst price targets"
      >
        <span className="analyst-target-kicker">Wall Street consensus</span>
        <p>No dated target for {r.company.symbol}.</p>
        <small>
          Atlas estimates are available separately in Valuation when supported.
        </small>
      </section>
    ) : null;
  const count = r.evidence?.consensus?.targetAnalysts;
  const reference =
    c.low != null && c.high != null && c.referenceStatus !== "current"
      ? null
      : c.referencePrice;
  const minimum = Math.min(c.low ?? c.target, reference ?? c.target) * 0.95;
  const maximum = Math.max(c.high ?? c.target, reference ?? c.target) * 1.05;
  const position = (n: number) =>
    10 + ((n - minimum) / (maximum - minimum || 1)) * 280;

  return (
    <section
      className={`analyst-target-fallback ${styles.root}`}
      aria-label="Analyst price targets"
    >
      <span className="analyst-target-kicker">Wall Street consensus</span>
      {c.low != null && c.high != null ? (
        <div className="analyst-target-range">
          <div>
            {[
              ["Low", c.low],
              ["Consensus", c.target],
              ["High", c.high],
            ].map(([label, value]) => (
              <section key={label} data-target={label}>
                <span>{label}</span>
                <strong>{amount(Number(value), r.quote.currency)}</strong>
                <small
                  className={
                    reference == null
                      ? "muted"
                      : Number(value) < reference
                        ? "negative"
                        : "positive"
                  }
                >
                  {reference != null
                    ? percent((Number(value) / reference - 1) * 100, true)
                    : "Comparison unavailable"}
                </small>
              </section>
            ))}
          </div>
          <svg
            viewBox="0 0 300 40"
            role="img"
            aria-label="Reported analyst low, consensus and high targets on one price scale"
          >
            <line
              x1="10"
              x2="290"
              y1="20"
              y2="20"
              stroke="var(--line)"
              strokeWidth="2"
            />
            {[
              [c.low, "#b74b63"],
              [c.target, "var(--analyst-mean, #3465b0)"],
              [c.high, "#118474"],
            ].map(([value, color]) => (
              <circle
                key={String(color)}
                cx={position(Number(value))}
                cy="20"
                r="4"
                fill={String(color)}
              />
            ))}
            {reference != null && (
              <line
                x1={position(reference)}
                x2={position(reference)}
                y1="9"
                y2="31"
                stroke="currentColor"
              />
            )}
          </svg>
          <small>Analyst low · consensus · high</small>
        </div>
      ) : (
        <div className="analyst-target-main">
          <div>
            <span>Consensus</span>
            <strong>{amount(c.target, r.quote.currency)}</strong>
          </div>
          <div>
            <span>
              {reference == null
                ? "Price comparison unavailable"
                : c.referenceBasis === "settled-close"
                  ? c.referenceStatus === "older"
                    ? "Versus older settled close"
                    : "Versus settled close"
                  : c.referenceStatus === "older"
                    ? referenceCaption(r.company.symbol, {
                        ...r.quote,
                        stale: true,
                      }) === "At close"
                      ? "Versus regular close"
                      : "Versus older quote"
                    : "Versus current quote"}
            </span>
            <strong
              className={
                reference == null || c.change == null
                  ? "muted"
                  : c.change < 0
                    ? "negative"
                    : "positive"
              }
            >
              {percent(reference == null ? null : c.change, true)}
            </strong>
          </div>
        </div>
      )}
      <p>
        {count && count > 0
          ? count + (count === 1 ? " analyst" : " analysts")
          : "Analyst opinion"}{" "}
        · {dateLabel(c.asOf)} · Horizon unspecified. Atlas fair value is
        calculated separately.
      </p>
      {reference != null && c.referenceAsOf && (
        <small>
          Compared with {amount(c.referencePrice, r.quote.currency)} ·{" "}
          {c.referenceBasis === "settled-close" ? "settled close" : "quote"} ·{" "}
          {dateLabel(c.referenceAsOf)}
        </small>
      )}
    </section>
  );
}
