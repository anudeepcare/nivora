"use client";
import { useMemo, useState, type ReactNode } from "react";
import type { Research } from "@/lib/types";
import { researchOutlook } from "@/lib/outlook";
import { scenarioResearchInput } from "@/lib/scenario-reference";
import { targetsEstimates } from "@/lib/targets-estimates";
import { amount, dateLabel, percent } from "@/lib/format";
import AnalystTargets from "./AnalystTargets";
import EstimateRevisions from "./EstimateRevisions";
import PriceRiskCases from "./PriceRiskCases";
import SelectedValuation from "./SelectedValuation";
import styles from "./TargetsEstimates.module.css";

const tabs = [
  "Analyst targets",
  "Annual estimates",
  "Conditional valuation",
  "Historical price risk",
] as const;
export default function TargetsEstimates({
  research: r,
  initialSelection = 0,
  onSelection,
  ratings,
  providerEvidence,
}: {
  research: Research;
  initialSelection?: number;
  onSelection?: (index: number) => void;
  ratings?: ReactNode;
  providerEvidence?: ReactNode;
}) {
  const hasProvider = providerEvidence != null;
  const views = hasProvider ? ["Provider evidence", ...tabs] : tabs;
  const [active, updateActive] = useState(
    initialSelection < views.length ? initialSelection : 0,
  );
  function setActive(index: number) {
    updateActive(index);
    onSelection?.(index);
  }
  const modelView = active - (hasProvider ? 1 : 0);
  const showModel = modelView >= 0;
  const model = useMemo(
    () => (showModel ? targetsEstimates(r) : null),
    [r, showModel],
  );
  const id = `auryn-targets-${encodeURIComponent(r.company.symbol)}`;
  const [multipleInput, setMultipleInput] = useState({
    symbol: r.company.symbol,
    value: "",
  });
  const multipleValue =
    multipleInput.symbol === r.company.symbol ? multipleInput.value : "";
  const forecast = useMemo(
    () =>
      model && multipleValue.trim()
        ? researchOutlook(scenarioResearchInput(r), {
            earningsMultiple: Number(multipleValue),
          })
        : model?.forecast,
    [r, model, multipleValue],
  );
  return (
    <section
      className={styles.root}
      aria-label="Targets and estimates"
      data-flat-analysts={hasProvider || undefined}
    >
      <header className={styles.header}>
        <div>
          <h2>Targets & estimates</h2>
          {modelView >= 0 && (
            <details className={styles.sourceNote}>
              <summary>Sources &amp; reporting periods</summary>
              <p>
                These separately sourced figures are not merged with the
                consensus feed.
              </p>
            </details>
          )}
        </div>
      </header>
      <label className={styles.mobileView}>
        <span>Estimate view</span>
        <select
          value={active}
          onChange={(event) => setActive(Number(event.target.value))}
        >
          {views.map((label, index) => (
            <option key={label} value={index}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div
        className={`${styles.tabs} auryn-view-tabs`}
        data-selection-navigation
        data-nested-navigation
        data-research-nav="detail"
        role="tablist"
        aria-label="Target and estimate views"
      >
        {views.map((label, index) => (
          <button
            key={label}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={active === index}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => {
              const next =
                event.key === "ArrowRight"
                  ? (index + 1) % views.length
                  : event.key === "ArrowLeft"
                    ? (index + views.length - 1) % views.length
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? views.length - 1
                        : null;
              if (next != null) {
                event.preventDefault();
                setActive(next);
                document.getElementById(`${id}-tab-${next}`)?.focus();
              }
            }}
          >
            <span aria-hidden="true" data-nav-icon={label} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div
        className={`${styles.panel} ${modelView === 0 && ratings ? styles.consensusGrid : ""}`}
        data-atlas="estimates"
        role="tabpanel"
        id={`${id}-panel-${active}`}
        aria-labelledby={`${id}-tab-${active}`}
        tabIndex={0}
      >
        {modelView < 0 && providerEvidence}
        {modelView === 0 && (
          <>
            <AnalystTargets research={r} showUnavailable />
            {ratings}
          </>
        )}
        {modelView === 1 && model && (
          <>
            <div className={styles.subhead}>
              <h3>Annual EPS & revenue consensus</h3>
              <span>
                {r.evidence?.source ?? "Estimate provider"} · updated{" "}
                {dateLabel(model.asOf)}
              </span>
            </div>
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
              <summary>Estimate coverage</summary>
              <p className={styles.note}>
                Ranges are provider-reported estimates. Analyst counts refer to
                EPS coverage; revenue contributor counts are not supplied.
                Fiscal periods may be awaiting results. Relative provider labels
                use the year of the period end. EPS accounting and split basis
                are not independently verified.
              </p>
            </details>
            <EstimateRevisions research={r} />
          </>
        )}
        {modelView === 2 && model && forecast && (
          <>
            <section
              className={styles.assumptionBar}
              aria-label="Scenario P/E assumption"
            >
              <label className={styles.control}>
                Exit P/E assumption
                <input
                  type="number"
                  min="0.1"
                  max="500"
                  step="0.1"
                  placeholder="Use reported P/E"
                  value={multipleValue}
                  onChange={(event) =>
                    setMultipleInput({
                      symbol: r.company.symbol,
                      value: event.target.value,
                    })
                  }
                />
              </label>
              <dl className={styles.assumptionFacts}>
                <div>
                  <dt>Reported forward P/E</dt>
                  <dd>
                    {r.evidence?.multiples?.ForwardPE != null
                      ? `${r.evidence.multiples.ForwardPE.toFixed(1)}×`
                      : "Not supplied"}
                  </dd>
                </div>
                <div>
                  <dt>Estimate horizon</dt>
                  <dd>
                    {forecast.available
                      ? `${forecast.period} · ${dateLabel(forecast.end)}`
                      : "See selected scenario period"}
                  </dd>
                </div>
                <div>
                  <dt>Dataset updated</dt>
                  <dd>{dateLabel(model.asOf)}</dd>
                </div>
              </dl>
              {multipleValue && (
                <button
                  type="button"
                  className={styles.resetAssumption}
                  onClick={() =>
                    setMultipleInput({ symbol: r.company.symbol, value: "" })
                  }
                >
                  Reset P/E
                </button>
              )}
              <details className={styles.assumptionHelp}>
                <summary>Assumptions & limits</summary>
                <p className={styles.note}>
                  The earnings cases use 0.8× / 1.0× / 1.2× the selected
                  multiple. Changing this input does not change analyst
                  consensus. The nearest eligible three-year estimate supplies
                  the horizon; EPS period, accounting and split basis need
                  verification.
                </p>
              </details>
            </section>
            {!multipleValue ? (
              <SelectedValuation research={r} />
            ) : forecast.available ? (
              <>
                <p>
                  {forecast.multipleSource === "user-assumption"
                    ? "Your P/E assumption · "
                    : ""}
                  {forecast.period} · ends {dateLabel(forecast.end)} · estimates
                  updated {dateLabel(forecast.asOf)} · {forecast.currency} ·{" "}
                  {forecast.analysts ?? "Unknown"} EPS analysts
                </p>
                {forecast.basis === "earnings" && (
                  <p className={styles.note}>
                    Exit P/E: {forecast.forwardPE.toFixed(1)}× ·{" "}
                    {forecast.multipleSource === "user-assumption"
                      ? "your assumption"
                      : `provider multiple checked against ${forecast.multipleReferencePeriod ?? "nearest annual EPS"}`}
                    . Quote reference {dateLabel(r.quote.asOf)} ·{" "}
                    {r.evidence?.source ?? "Estimate provider"} forecast data.
                  </p>
                )}
                <div className={styles.cases} data-trio="">
                  {forecast.cases.map((c) => (
                    <article
                      key={c.name}
                      data-case={c.name.toLowerCase()}
                      data-outcome={c.name.toLowerCase()}
                    >
                      <span>
                        <span className="sr-only">{c.name} scenario</span>
                        <span aria-hidden="true">{c.name}</span>
                      </span>
                      <strong>{amount(c.target, forecast.currency)}</strong>
                      <b data-gap="">{percent(c.change, true)} vs reference</b>
                      <small>
                        {c.eps != null
                          ? `EPS ${amount(c.eps, forecast.currency)} × ${c.multiple.toFixed(1)}× P/E`
                          : `Revenue ${amount(c.revenue, forecast.currency, true)} × ${c.multiple.toFixed(1)}× EV/revenue`}
                      </small>
                      {c.dilution != null && (
                        <small>
                          {percent(c.dilution * 100)} assumed share dilution
                        </small>
                      )}
                      <small>
                        {percent(c.annual, true)} annualized over{" "}
                        {forecast.years.toFixed(1)} years
                      </small>
                    </article>
                  ))}
                </div>
                <p className={styles.note}>
                  Reported low/average/high forecasts use 0.8× / 1.0× / 1.2× the
                  reference multiple. Outcomes depend on these assumptions and
                  are not intrinsic fair values.
                  {forecast.basis === "revenue" &&
                    ` Revenue scenarios subtract net debt of ${amount(forecast.netDebt, forecast.currency, true)} (balance date ${dateLabel(forecast.balanceDate)}) and divide by diluted shares.`}{" "}
                  {forecast.caveat}
                </p>
              </>
            ) : (
              <p className={styles.empty}>{forecast.reason}</p>
            )}
          </>
        )}
        {modelView === 3 && model && (
          <>
            <div className={styles.subhead}>
              <h3>Historical price risk</h3>
              <span>Empirical price outcomes · not valuation</span>
            </div>
            <p className={styles.note}>
              These cases reuse past price movements. They do not substitute for
              missing analyst targets or AURYN earnings forecasts.
            </p>
            {model.risk.available ? (
              <PriceRiskCases scenarios={model.risk} />
            ) : (
              <p className={styles.empty}>{model.risk.reason}</p>
            )}
          </>
        )}
      </div>
      {views.map((label, index) =>
        active === index ? null : (
          <div
            key={label}
            role="tabpanel"
            id={`${id}-panel-${index}`}
            aria-labelledby={`${id}-tab-${index}`}
            hidden
          />
        ),
      )}
    </section>
  );
}
