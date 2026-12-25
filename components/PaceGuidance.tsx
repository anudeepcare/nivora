import type { pacePeriods, pacePresentation } from "@/lib/pace-presentation";
import PaceReadings from "./PaceReadings";
import { contributionGuide } from "@/lib/pace-presentation";

/** Pace stays visible; the overall assessment explains whether additions are supported. */
export default function PaceGuidance({
  view,
  readings,
  compact = false,
}: {
  view: ReturnType<typeof pacePresentation>;
  readings: ReturnType<typeof pacePeriods>;
  compact?: boolean;
}) {
  const forming = readings.find((r) => r.key === "forming");
  const available = readings.some((r) => r.level != null);
  const guide = contributionGuide(view.action, view.eligibleLevel);
  return (
    <div className={`pace-guidance${compact ? " pace-guidance-compact" : ""}`}>
      <div className="pace-action">
        <span className="pace-assessment-label">Your next step</span>
        <strong>{view.actionLabel.replace(/ · P[0-4]$/, "")}</strong>
      </div>
      {!compact && forming?.level != null && (
        <div
          className="signal-pace-scale"
          aria-label={`Current provisional Pace P${forming.level}; P means Pace`}
        >
          {[0, 1, 2, 3, 4].map((level) => (
            <span
              key={level}
              data-active={forming.level === level ? "true" : undefined}
              title={
                [
                  "Pause additions",
                  "Watch or hold",
                  "Start small",
                  "Build gradually",
                  "Deep accumulation zone",
                ][level]
              }
            >
              P{level}
            </span>
          ))}
        </div>
      )}
      {!compact && (
        <div className="pace-contribution-guide">
          <span>Contribution guide</span>
          <strong>
            {view.permitted
              ? guide.label
              : view.action === "Review"
                ? view.actionLabel === "Review valuation"
                  ? "Check Atlas assumptions"
                  : "Check business evidence"
                : ["Reduce", "Sell", "Avoid"].includes(view.action)
                  ? "New contributions paused"
                  : "Wait before adding"}
          </strong>
          <small>
            {guide.multiple === 0
              ? view.permitted
                ? guide.meaning
                : "See the assessment for the reason."
              : `${guide.multiple === 4 ? "Up to " : ""}$${100 * guide.multiple} for a usual $100 contribution, within your available cash and position limit.`}
          </small>
        </div>
      )}
      {forming?.level != null && (
        <small className="pace-reading-note">
          Current{forming.date ? ` · ${forming.date}` : ""} · provisional
          {view.eligibleLevel != null && view.eligibleLevel !== forming.level
            ? ` · Eligible P${view.eligibleLevel}`
            : ""}
        </small>
      )}
      {!compact && available && (
        <details className="pace-explanation">
          <summary>Why this Pace?</summary>
          <p className="pace-context">{view.detail}</p>
          {forming?.reason && (
            <p className="pace-reading-reason">{forming.reason}</p>
          )}
          <PaceReadings readings={readings} compact={compact} />
          <small className="pace-reading-note">
            The current zone may change. Historical zones remain evidence; they
            cannot authorize additions after the current zone weakens.
          </small>
        </details>
      )}
      {!available && (
        <small className="pace-history-note">
          The accumulation zone needs more completed price history. Business and
          valuation remain available.
        </small>
      )}
    </div>
  );
}
