"use client";
import { useState } from "react";
import type { Research } from "@/lib/types";
import { conditionStudy } from "@/lib/condition-study";
import { percent, dateLabel } from "@/lib/format";
export default function HistoricalConditions({
  research: r,
}: {
  research: Research;
}) {
  const [lookback, setLookback] = useState("60"),
    [threshold, setThreshold] = useState("-20"),
    [cost, setCost] = useState("10"),
    [result, setResult] = useState<ReturnType<typeof conditionStudy> | null>(
      null,
    ),
    [error, setError] = useState("");
  return (
    <section className="historical-conditions">
      <header>
        <span className="eyebrow">
          HISTORICAL CONDITION STUDY · SINGLE INSTRUMENT
        </span>
        <h3>What followed this price condition?</h3>
        <p>
          Explore supplied history using an explicit rule. This is a descriptive
          study, not a validated strategy, analog engine or estimate of future
          success.
        </p>
      </header>
      <form
        className="condition-form"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            setResult(
              conditionStudy(r.history, r.retrievedAt, {
                lookback: Number(lookback),
                rocBelow: Number(threshold),
                costBps: Number(cost),
                spacing: 60,
              }),
            );
            setError("");
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Could not calculate study.",
            );
          }
        }}
      >
        <label>
          Lookback · observations
          <input
            type="number"
            min="20"
            max="252"
            step="1"
            value={lookback}
            onChange={(e) => {
              setLookback(e.target.value);
              setResult(null);
            }}
            required
          />
        </label>
        <label>
          Price return at or below · %
          <input
            type="number"
            min="-99"
            max="100"
            step="1"
            value={threshold}
            onChange={(e) => {
              setThreshold(e.target.value);
              setResult(null);
            }}
            required
          />
        </label>
        <label>
          Assumed costs each side · bps
          <input
            type="number"
            min="0"
            max="200"
            step="1"
            value={cost}
            onChange={(e) => {
              setCost(e.target.value);
              setResult(null);
            }}
            required
          />
        </label>
        <button className="button" type="submit">
          Run historical study
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <p className="small muted">
            {result.signals.length} spaced signals · {result.observations}{" "}
            observations through {dateLabel(result.asOf)}. Signals are at least
            60 observations apart. Each horizon has its own completed sample.
          </p>
          <div className="table-scroll" tabIndex={0}>
            <table>
              <caption>
                Next-open entries; exit at the close of the 5th, 20th or 60th
                holding observation
              </caption>
              <thead>
                <tr>
                  <th>Hold</th>
                  <th>Completed / pending</th>
                  <th>Median</th>
                  <th>10th–90th sample range</th>
                  <th>Mean</th>
                  <th>Finished positive</th>
                </tr>
              </thead>
              <tbody>
                {result.horizons.map((h) => (
                  <tr key={h.sessions}>
                    <td>{h.sessions}</td>
                    <td>
                      {h.count} / {h.pending}
                    </td>
                    <td>{percent(h.median)}</td>
                    <td>
                      {percent(h.p10)} to {percent(h.p90)}
                    </td>
                    <td>{percent(h.mean)}</td>
                    <td>{percent(h.positivePct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.horizons.some((h) => h.count < 10) && (
            <p className="context-note">
              At least one horizon has fewer than ten completed outcomes. Treat
              small samples as examples, not a reliable edge.
            </p>
          )}
          <details>
            <summary>Inspect signal dates and outcomes</summary>
            <div className="table-scroll" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Signal close</th>
                    <th>Next open</th>
                    <th>Condition return</th>
                  </tr>
                </thead>
                <tbody>
                  {result.signals.map((s) => (
                    <tr key={s.signalTime}>
                      <td>{dateLabel(s.signalTime)}</td>
                      <td>{dateLabel(s.entryTime)}</td>
                      <td>{percent(s.roc)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
      <p className="small muted">
        The rule uses only closes available on each signal date; entries occur
        at the next supplied open. Costs are charged on entry and exit.
        Dividends, taxes, market impact, delistings and portfolio constraints
        are excluded. This selected ticker/history can introduce survivorship
        and selection bias; repeated threshold tuning risks overfitting.
        Corporate-action normalization is not independently audited. No
        historical fundamentals are used.
      </p>
    </section>
  );
}
