"use client";
import RecordTable from "./RecordTable";
import { Help } from "./Ui";
import { useMemo, type ReactNode } from "react";
import type { Research } from "@/lib/types";
import { targetsEstimates } from "@/lib/targets-estimates";
import { amount, dateLabel } from "@/lib/format";
import SentiSenseConsensus from "./SentiSenseConsensus";
import AnalystTargets from "./AnalystTargets";
import AnalystPriceChart from "./AnalystPriceChart";
import { MiniChart } from "./Charts";
import { settledPriceBars } from "@/lib/price-reference";
import EstimateRevisions from "./EstimateRevisions";
import styles from "./TargetsEstimates.module.css";

/** Forecasts is a single reading surface. Atlas and technical risk each live
 * in their own destination; no second calculator or duplicate target rail. */
export default function TargetsEstimates({
  research: r,
  ratings,
  providerEvidence,
}: {
  research: Research;
  initialSelection?: number;
  onSelection?: (index: number) => void;
  ratings?: ReactNode;
  providerEvidence?: ReactNode;
}) {
  const model = useMemo(() => targetsEstimates(r), [r]);
  const closes = settledPriceBars(
    r,
    Date.parse(r.priceObservedAt ?? r.retrievedAt),
  ).slice(-252);
  const sampled = closes.filter(
    (_, i) =>
      i % Math.max(1, Math.floor(closes.length / 80)) === 0 ||
      i === closes.length - 1,
  );
  const fiscalCurrencies = new Set(model.estimates.map((row) => row.currency));
  const comparableEstimates =
    fiscalCurrencies.size === 1 ? model.estimates : [];
  const fallback =
    !model.consensus && providerEvidence ? (
      <SentiSenseConsensus
        symbol={r.company.symbol}
        preview={false}
        fallback={<AnalystTargets research={r} showUnavailable />}
      />
    ) : (
      <AnalystTargets research={r} showUnavailable />
    );
  const c = r.evidence?.consensus;
  const hasRatings =
    c?.rating != null ||
    [c?.strongBuy, c?.buy, c?.hold, c?.sell, c?.strongSell].some(
      (n) => n != null && n >= 0,
    );
  const missingPreview =
    !providerEvidence &&
    !model.consensus &&
    !model.estimates.length &&
    !hasRatings;
  return (
    <section className={styles.forecastDesk} aria-label="Targets and estimates">
      <header className={styles.deskTitle}>
        <h2>Analyst forecasts</h2>
        <span>
          {r.company.symbol} · {r.quote.currency}
        </span>
      </header>
      {missingPreview ? (
        <section className={styles.forecastPane} aria-label="Analyst coverage">
          <p>No dated targets or annual estimates in this preview.</p>
          <AnalystPriceChart
            bars={sampled}
            target={null}
            currency={r.quote.currency}
          />
        </section>
      ) : (
        <>
          <div
            className={styles.forecastGrid}
            data-ratings-available={!!ratings && hasRatings}
          >
            <section
              className={styles.forecastPane}
              aria-label="Analyst price outlook"
            >
              {fallback}
              {model.consensus && (
                <AnalystPriceChart
                  bars={sampled}
                  target={model.consensus}
                  currency={r.quote.currency}
                />
              )}
            </section>
            {ratings && hasRatings && (
              <section
                className={styles.forecastPane}
                aria-label="Recommendation distribution"
              >
                {ratings}
              </section>
            )}
          </div>
          {providerEvidence && (
            <section
              className={styles.forecastPane}
              aria-label="Analyst rating and target changes"
            >
              {providerEvidence}
            </section>
          )}
          <section
            className={styles.forecastPane}
            aria-label="Annual estimates"
          >
            <div className={styles.subhead}>
              <h3>
                Annual EPS & revenue consensus{" "}
                <Help label="estimate sources and reporting periods">
                  {model.estimates.length === 0 && (
                    <p>{model.estimatesReason}</p>
                  )}
                  <p>
                    {model.source
                      ? "Analyst estimate feed."
                      : "No estimate source supplied."}{" "}
                    Individual firm actions are not merged with the consensus
                    feed.
                  </p>
                  <p>
                    Ranges below each consensus appear only when supplied for
                    the same period and currency. Analyst counts cover EPS only.
                    EPS accounting and split basis are unverified.
                  </p>
                  <p>
                    Year labels follow the fiscal period end. Some periods may
                    still be awaiting results.
                  </p>
                </Help>
              </h3>
              {model.asOf && <span>Observed {dateLabel(model.asOf)}</span>}
            </div>
            {model.estimates.length ? (
              <div
                data-ledger="estimates"
                role="region"
                tabIndex={0}
                aria-label="Annual consensus and ranges"
              >
                <RecordTable title="annual estimates">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Period</th>
                        <th scope="col">EPS</th>
                        <th scope="col">Revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {model.estimates.map((row) => (
                        <tr key={`${row.date}-${row.currency}`}>
                          <th scope="row" data-sort-value={row.date}>
                            {row.period}
                            <small>
                              {dateLabel(row.date)} <span>{row.currency}</span>
                            </small>
                          </th>
                          <td
                            data-sort-value={
                              row.eps == null
                                ? "—"
                                : row.currency + " " + row.eps
                            }
                            data-sign={Math.min(0, Math.sign(row.eps ?? 0))}
                          >
                            {amount(row.eps, row.currency!)}
                            {row.epsRange && (
                              <small>{`${amount(row.epsRange.low, row.currency!)} – ${amount(row.epsRange.high, row.currency!)}`}</small>
                            )}
                            {row.analysts != null && (
                              <small>
                                {row.analysts}{" "}
                                {row.analysts === 1 ? "analyst" : "analysts"}
                              </small>
                            )}
                          </td>
                          <td
                            data-sort-value={
                              row.revenue == null
                                ? "—"
                                : row.currency + " " + row.revenue
                            }
                          >
                            {amount(row.revenue, row.currency!, true)}
                            {row.revenueRange && (
                              <small>{`${amount(row.revenueRange.low, row.currency!, true)} – ${amount(row.revenueRange.high, row.currency!, true)}`}</small>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </RecordTable>
              </div>
            ) : (
              <p className={styles.empty}>No comparable annual estimates.</p>
            )}
            {comparableEstimates.length >= 2 && (
              <div className={styles.estimatesGrid}>
                {(
                  [
                    ["Revenue", "revenue", "teal"],
                    ["Earnings per share", "eps", "violet"],
                  ] as const
                ).map(([title, key, color]) => {
                  const valid = comparableEstimates.filter(
                    (row) => row[key] !== null,
                  );
                  return valid.length < 2 ? null : (
                    <div className={styles.estimateChart} key={key}>
                      <h4>{title}</h4>

                      <MiniChart
                        values={valid.map((row) => row[key])}
                        labels={valid.map((row) => row.date.slice(0, 4))}
                        color={color}
                        bars
                        ariaLabel={title + " analyst estimates by fiscal year"}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {providerEvidence && <EstimateRevisions research={r} />}
          </section>
        </>
      )}
    </section>
  );
}
