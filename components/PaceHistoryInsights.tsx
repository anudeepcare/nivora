"use client";
import RecordTable from "./RecordTable";
import { useMemo, useState } from "react";
import type { Research } from "@/lib/types";
import { reportPaceHistoryInsights } from "@/lib/pace-history-insights";
import styles from "./PaceHistoryInsights.module.css";
const zoneLabel = (zone: number) => (zone === 0 ? "P0 · Pause" : `P${zone}`);
const durationLabel = (range: readonly number[] | null) => {
  if (!range) return "Not available";
  const [shortest, longest] = range;
  if (shortest !== longest) return `${shortest}–${longest} months`;
  return `${shortest} ${shortest === 1 ? "month" : "months"}`;
};
const pct = (value: number | null) =>
  value === null ? (
    <span aria-label="Not available">—</span>
  ) : (
    `${value > 0 ? "+" : ""}${value.toFixed(1)}%`
  );
export default function PaceHistoryInsights({
  research,
}: {
  research: Research;
}) {
  const data = useMemo(() => reportPaceHistoryInsights(research), [research]);
  const latest = data.rows.at(-1);
  const [choice, setSelected] = useState<number | null>(null);
  const selected =
    choice ??
    latest?.forming ??
    latest?.confirmed ??
    data.zones.find((row) => row.months > 0)?.zone ??
    0;
  const zone = data.zones.find((row) => row.zone === selected)!;
  const hasOutcomes = zone.outcomes.some((o) => o.count > 0);
  const hasDuration =
    zone.medianDuration !== null || zone.durationRange !== null;
  const returnScale = Math.max(
    1,
    ...zone.outcomes.map((o) => Math.abs(o.medianReturn ?? 0)),
  );
  if (!data.available)
    return (
      <section
        className={styles.unavailable}
        aria-label="Pace historical evidence"
      >
        <strong>Historical outcomes not available</strong>
        <span>
          The supplied price history has no eligible monthly readings.
        </span>
        <details>
          <summary>History requirements</summary>
          <p>{data.reason}</p>
          <p>
            This does not mean a P0 reading or a zero return. Current price
            evidence remains separate.
          </p>
        </details>
      </section>
    );
  return (
    <section className={styles.history} aria-label="Pace historical evidence">
      <header className={styles.heading}>
        <div>
          <h3>How this zone behaved before</h3>
        </div>
        <div className={styles.controls}>
          <label htmlFor="pace-history-zone">Zone</label>
          <select
            id="pace-history-zone"
            value={selected}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {data.zones.map((z) => (
              <option key={z.zone} value={z.zone}>
                {zoneLabel(z.zone)}
              </option>
            ))}
          </select>
        </div>
      </header>
      <p className={styles.note}>
        {choice != null &&
          choice !== (latest?.forming ?? latest?.confirmed) && (
            <span>Selected zone, not the current reading. </span>
          )}
        Historical observations, not a forecast.
      </p>
      <dl className={styles.stats}>
        <div>
          <dt>Observed visits</dt>
          <dd>
            <strong>{zone.visits}</strong>
            <small>
              {zone.months} confirmed {zone.months === 1 ? "month" : "months"}
            </small>
          </dd>
        </div>
        {hasDuration ? (
          <>
            <div>
              <dt>Median completed stay</dt>
              <dd>
                <strong>
                  {zone.medianDuration === null
                    ? "Not available"
                    : `${zone.medianDuration} ${zone.medianDuration === 1 ? "month" : "months"}`}
                </strong>
                <small>
                  {zone.completedVisits} fully observed{" "}
                  {zone.completedVisits === 1 ? "stay" : "stays"}
                </small>
              </dd>
            </div>
            <div>
              <dt>Duration range</dt>
              <dd>
                <strong>{durationLabel(zone.durationRange)}</strong>
              </dd>
            </div>
          </>
        ) : (
          <div>
            <dt>Duration range</dt>
            <dd>
              <strong>{durationLabel(zone.durationRange)}</strong>
              <small>
                {zone.completedVisits} visits with a known start and end
              </small>
            </dd>
          </div>
        )}
      </dl>
      {hasOutcomes ? (
        <>
          <h4>After entering {zoneLabel(zone.zone)}</h4>
          <div
            className={styles.scroll}
            tabIndex={0}
            role="region"
            aria-label="Price change after entering the selected zone"
          >
            <table>
              <caption className={styles.outcomeCaption}>
                Price changes after a newly confirmed visit
              </caption>
              <thead>
                <tr>
                  <th scope="col" aria-label="Horizon in months">
                    Months
                  </th>
                  <th scope="col" aria-label="Median change">
                    Median
                  </th>
                  <th scope="col" aria-label="Worst observed downside">
                    Worst drop
                  </th>
                  <th scope="col">Samples</th>
                </tr>
              </thead>
              <tbody>
                {zone.outcomes.map((outcome) => (
                  <tr key={outcome.months}>
                    <th scope="row">{outcome.months}</th>
                    <td>
                      <span
                        className={styles.returnValue}
                        data-direction={
                          outcome.medianReturn === null
                            ? "missing"
                            : outcome.medianReturn > 0
                              ? "positive"
                              : outcome.medianReturn < 0
                                ? "negative"
                                : "flat"
                        }
                      >
                        {pct(outcome.medianReturn)}
                      </span>
                      {outcome.count > 0 && outcome.medianReturn !== null && (
                        <span className={styles.outcomeBar} aria-hidden="true">
                          <i
                            style={{
                              left: `${outcome.medianReturn < 0 ? 50 - (Math.abs(outcome.medianReturn) / returnScale) * 48 : 50}%`,
                              width: `${(Math.abs(outcome.medianReturn) / returnScale) * 48}%`,
                            }}
                            data-direction={
                              outcome.medianReturn < 0 ? "negative" : "positive"
                            }
                          />
                        </span>
                      )}
                    </td>
                    <td>
                      <span
                        className={
                          outcome.worstDownside == null
                            ? undefined
                            : styles.downside
                        }
                      >
                        {pct(outcome.worstDownside)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={
                          outcome.count < 5 ? styles.limited : undefined
                        }
                      >
                        <span aria-hidden="true">
                          {outcome.count}
                          {outcome.count < 5 ? " · low" : ""}
                        </span>
                        <span className="sr-only">
                          {outcome.count}{" "}
                          {outcome.count === 1 ? "sample" : "samples"}
                          {outcome.count < 5 ? " · limited" : ""}
                        </span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className={styles.note} role="status">
          No complete 6-, 12- or 24-month return samples for{" "}
          {zoneLabel(zone.zone)}. Choose another zone to compare available
          history.
        </p>
      )}
      <details
        className={styles.methods}
        data-research-disclosure
        data-quiet=""
      >
        <summary>Method and limitations</summary>
        <p className={styles.note}>
          A visit is a consecutive run of confirmed monthly closes in the same
          zone. Ongoing stays and stays cut off by the start of history or a gap
          are excluded from duration statistics.
        </p>
        <p className={styles.note}>
          Measured from the first confirmed month-end close to the close 6, 12
          or 24 calendar months later. Only fully elapsed windows with every
          month-end present qualify. Overlapping visits are skipped within each
          zone and horizon; horizons and zones can still share market periods.
          Downside is the largest decline from the entry close to an available
          later daily low, not peak-to-trough drawdown. Sparse observations can
          miss lows. These small, related samples are descriptive, not
          independent evidence or a forecast. Dividends, fees and business
          fundamentals are excluded.
        </p>
        <h4>Confirmed vs temporary readings · latest 12 observed months</h4>
        <div
          className={styles.scroll}
          tabIndex={0}
          role="region"
          aria-label="Settled and temporary monthly readings"
        >
          <RecordTable title="monthly Pace">
            <table>
              <caption>
                {data.version} · available settled observations; earlier
                readings retain their original policy
              </caption>
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col">Confirmed</th>
                  <th scope="col">Deepest daily-close reading</th>
                  <th scope="col">Deepest band touched</th>
                </tr>
              </thead>
              <tbody>
                {data.rows
                  .slice(-12)
                  .reverse()
                  .map((row) => (
                    <tr key={row.month}>
                      <th scope="row">{row.month}</th>
                      <td>
                        {row.confirmed === null
                          ? `Forming P${row.forming}`
                          : zoneLabel(row.confirmed)}
                      </td>
                      <td
                        data-sort-value={
                          row.strongest == null ? "—" : "P" + row.strongest
                        }
                      >
                        {zoneLabel(row.strongest)}
                        <small>{row.observations} observations</small>
                      </td>
                      <td>
                        {row.touched === null
                          ? "None observed"
                          : `P${row.touched} band`}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </RecordTable>
        </div>
        <p className={styles.note}>
          Daily-close readings reconstruct the monthly policy using only prior
          completed months. A band touch uses an observed daily low against that
          month’s fixed thresholds; it is not a confirmed signal or proof of
          support. The deepest daily-close reading may reverse before month-end.
          Missing daily observations cannot establish that no touch occurred. P0
          is a separate extension/pause condition.
        </p>
      </details>
    </section>
  );
}
