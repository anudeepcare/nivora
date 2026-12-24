"use client";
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
          <h3>Analyst coverage</h3>
          <p>
            This preview has no dated analyst targets or annual estimates for{" "}
            {r.company.symbol}.
            {sampled.length > 1 && " The chart shows settled closes only."}
          </p>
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
              <h3>Annual EPS & revenue consensus</h3>
              {model.asOf && <span>Observed {dateLabel(model.asOf)}</span>}
            </div>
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
                      <strong>
                        {amount(
                          valid.at(-1)![key],
                          valid.at(-1)!.currency!,
                          key === "revenue",
                        )}
                      </strong>
                      <small>{valid.at(-1)!.period} consensus</small>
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
            {model.estimates.length ? (
              <div className={styles.tableWrap}>
                <table>
                  <thead>
                    <tr>
                      <th>Fiscal period / end</th>
                      <th>EPS consensus</th>
                      <th>Revenue consensus</th>
                      <th>EPS analysts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.estimates.map((row) => (
                      <tr key={`${row.date}-${row.currency}`}>
                        <th scope="row">
                          {row.period}
                          <small>
                            {dateLabel(row.date)} · {row.currency}
                          </small>
                        </th>
                        <td>
                          {amount(row.eps, row.currency!)}
                          <small>
                            {row.epsRange
                              ? `${amount(row.epsRange.low, row.currency!)} – ${amount(row.epsRange.high, row.currency!)}`
                              : "Low/high unavailable"}
                          </small>
                        </td>
                        <td>
                          {amount(row.revenue, row.currency!, true)}
                          <small>
                            {row.revenueRange
                              ? `${amount(row.revenueRange.low, row.currency!, true)} – ${amount(row.revenueRange.high, row.currency!, true)}`
                              : "Low/high unavailable"}
                          </small>
                        </td>
                        <td>{row.analysts ?? "Not supplied"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.empty}>{model.estimatesReason}</p>
            )}
            <details className={styles.assumptions}>
              <summary>Sources &amp; reporting periods</summary>
              <p>
                Individual firm actions are not merged with the consensus feed.
                Ranges use the same fiscal period and currency.
              </p>
              <p>
                {model.source
                  ? "Data from the analyst estimate feed."
                  : "No estimate source supplied."}
              </p>
              <p className={styles.note}>
                Ranges are provider-reported estimates. Analyst counts refer to
                EPS coverage; revenue contributor counts are not supplied.
                Fiscal periods may be awaiting results. Relative provider labels
                use the year of the period end. EPS accounting and split basis
                are not independently verified.
              </p>
            </details>
            {providerEvidence && <EstimateRevisions research={r} />}
          </section>
        </>
      )}
    </section>
  );
}
