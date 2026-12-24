"use client";
import { Help } from "./Ui";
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
      </section>
    ) : null;
  const count = r.evidence?.consensus?.targetAnalysts;
  const reference =
    c.low != null && c.high != null && c.referenceStatus !== "current"
      ? null
      : c.referencePrice;
  const targets =
    c.low != null && c.high != null
      ? [c.low, c.target, c.high].map((price, i) => ({
          label: ["Low", "Consensus", "High"][i],
          price,
          formatted: amount(price, r.quote.currency),
          change:
            reference == null
              ? null
              : percent((price / reference - 1) * 100, true),
        }))
      : null;
  const minimum = Math.min(c.low ?? c.target, reference ?? c.target) * 0.95;
  const maximum = Math.max(c.high ?? c.target, reference ?? c.target) * 1.05;
  const position = (n: number) =>
    10 + ((n - minimum) / (maximum - minimum || 1)) * 280;

  return (
    <section
      className={`analyst-target-fallback ${styles.root}`}
      aria-label="Analyst price targets"
    >
      <span className="analyst-target-kicker">
        Wall Street consensus
        <Help label="analyst price targets">
          <p>
            Analyst opinion. Atlas fair value is calculated separately. The
            target horizon is unspecified.
          </p>
          {targets && (
            <p>
              The dots show the low, consensus and high targets. The vertical
              mark shows the comparison price when available.
            </p>
          )}
        </Help>
      </span>
      {targets ? (
        <div className="analyst-target-range">
          <div
            data-wide-values={targets.some(
              ({ formatted, change }) =>
                formatted.length > 9 || (change?.length ?? 0) > 9,
            )}
          >
            {targets.map(({ label, price, formatted, change }) => (
              <section key={label} data-target={label}>
                <span>{label}</span>
                <strong>{formatted}</strong>
                {reference != null && (
                  <small
                    className={
                      price < reference
                        ? "negative"
                        : price > reference
                          ? "positive"
                          : "muted"
                    }
                  >
                    {change}
                  </small>
                )}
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
              [targets[0].price, "#b74b63"],
              [c.target, "var(--analyst-mean, #3465b0)"],
              [targets[2].price, "#118474"],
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
          {reference == null && <small>Comparison unavailable</small>}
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
        · {dateLabel(c.asOf)}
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
