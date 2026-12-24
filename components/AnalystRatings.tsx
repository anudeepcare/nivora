"use client";
import { Help } from "./Ui";
import type { Research } from "@/lib/types";
import { amount, dateLabel } from "@/lib/format";
import { consensusOutlook } from "@/lib/outlook";
export default function AnalystRatings({
  research: r,
  hideConsensus = false,
}: {
  research: Research;
  hideConsensus?: boolean;
}) {
  const c = r.evidence?.consensus,
    outlook = consensusOutlook(r);
  const rows = [
    ["Strong buy", c?.strongBuy, "var(--green)"],
    ["Buy", c?.buy, "var(--blue)"],
    ["Hold", c?.hold, "var(--amber)"],
    ["Sell", c?.sell, "var(--red)"],
    ["Strong sell", c?.strongSell, "var(--red)"],
  ] as const;
  const known = rows.filter(([, n]) => n != null && n >= 0),
    total = known.reduce((sum, [, n]) => sum + (n ?? 0), 0);
  if (hideConsensus && c?.rating == null && !known.length)
    return (
      <aside
        className="analyst-workspace analyst-empty"
        aria-label="Analyst rating coverage"
      >
        <h3>Rating coverage</h3>
        <p>No reported ratings or recommendations.</p>
        <small>Dataset retrieved {dateLabel(r.retrievedAt)}.</small>
      </aside>
    );
  return (
    <section className="analyst-workspace depth-analysts">
      <div className="analyst-summary">
        {!hideConsensus && (
          <div>
            <span>Analyst consensus</span>
            <strong>
              {outlook ? amount(outlook.target, r.quote.currency) : "—"}
            </strong>
          </div>
        )}
        <div>
          <span>Published rating score</span>
          <strong>{c?.rating == null ? "—" : c.rating.toFixed(2)}</strong>
        </div>
        <div>
          <span>Reported recommendations</span>
          <strong>{known.length ? total : "—"}</strong>
        </div>
      </div>
      <div className="analyst-opinions">
        <header>
          <h3>
            Recommendation distribution{" "}
            <Help label="recommendation counts">
              <p>
                Counts reflect reported recommendations, not necessarily unique
                analysts. Publication dates may differ. Missing counts are
                excluded from the percentages.
              </p>
              <p>
                The score uses the published scale. Analyst opinions are
                separate from Atlas valuation.
              </p>
            </Help>
          </h3>
        </header>
        {known.length ? (
          <div className="rating-distribution">
            {rows.map(([label, n, color]) => (
              <div key={label}>
                <span>{label}</span>
                <div className="rating-track">
                  <i
                    style={{
                      width: `${n != null && total > 0 ? (n / total) * 100 : 0}%`,
                      background: color,
                    }}
                  />
                </div>
                <span className="analyst-count">
                  <b>{n ?? "—"}</b>
                  {n != null && total > 0 && (
                    <small>{Math.round((n / total) * 100)}%</small>
                  )}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">
            Recommendation counts are not supplied for this instrument.
          </p>
        )}
      </div>
      <p className="small muted">
        Dataset retrieved {dateLabel(r.evidence?.updatedAt || r.retrievedAt)}.
      </p>
    </section>
  );
}
