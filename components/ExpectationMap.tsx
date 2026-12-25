"use client";
import { selectPriceReference } from "@/lib/price-reference";
import { useState } from "react";
import type { Research } from "@/lib/types";
import { latestFinancialEvidence } from "@/lib/analysis";
import {
  enterpriseExpectations,
  impliedOperatingMargin,
  type EnterpriseInputs,
} from "@/lib/expectation-engine";
import { modelCoverage } from "@/lib/research-depth";
import {
  scenarioStartingValues,
  operatingScenarioSupported,
} from "@/lib/scenario-inputs";
import { amount, percent, dateLabel } from "@/lib/format";
const futureFields: [keyof EnterpriseInputs, string][] = [
  ["growth", "Annual revenue growth · %"],
  ["margin", "Operating margin · %"],
  ["tax", "Cash tax on operating profit · %"],
  ["returnOnCapital", "Incremental return on capital · %"],
  ["discount", "Required return on the business · %"],
  ["terminalGrowth", "Long-run growth · %"],
  ["years", "Explicit forecast years · 1–10"],
];
export default function ExpectationMap({
  research: r,
}: {
  research: Research;
}) {
  const reference = selectPriceReference(
    r,
    Date.parse(r.priceObservedAt ?? r.retrievedAt),
  );
  const [financial] = useState(() => latestFinancialEvidence(r));
  const [shareObservation] = useState(
    () => r.evidence?.listingObservations?.shares.asOf,
  );
  const facts = financial.latest;
  const starting = scenarioStartingValues(
    facts,
    r.quote.currency,
    r.evidence?.ownership?.outstanding,
  );
  const [confirmed, setConfirmed] = useState(false);
  const [draft, setDraft] = useState<Record<keyof EnterpriseInputs, string>>({
    revenue: starting.startRevenue ?? "",
    shares: starting.shares ?? "",
    cash: starting.cash ?? "",
    debt: starting.debt ?? "",
    growth: "",
    margin: "",
    tax: "",
    returnOnCapital: "",
    discount: "",
    terminalGrowth: "",
    years: "5",
  });
  const inputs = Object.fromEntries(
    Object.entries(draft).map(([k, v]) => [k, Number(v)]),
  ) as EnterpriseInputs;
  const complete = Object.values(draft).every((v) => v.trim() !== "");
  const result = complete && confirmed ? enterpriseExpectations(inputs) : null;
  const implied =
    result?.available && reference
      ? impliedOperatingMargin(inputs, reference.price)
      : null;
  const coverage = modelCoverage(r.company.symbol, r.company.assetType, {
    sector: r.evidence?.profile?.sector || r.company.sector,
    industry: r.evidence?.profile?.industry,
  });
  const edit = (key: keyof EnterpriseInputs, value: string) => {
    if (["revenue", "shares", "cash", "debt"].includes(key))
      setConfirmed(false);
    setDraft((old) => ({ ...old, [key]: value }));
  };
  if (!operatingScenarioSupported(r.company.assetType, coverage.family))
    return (
      <section className="workbench-empty">
        <h3>This business needs its own capital model.</h3>
        <p>
          Operating-company enterprise cash flow does not fit crypto, banks,
          insurers, specialized financial or real estate companies. This
          workbench does not assign them a generic fair value.
        </p>
      </section>
    );
  return (
    <div className="expectation-workbench">
      <header className="desk-heading">
        <div>
          <span className="eyebrow">Operating expectations · new model v1</span>
          <h3>What must the business deliver?</h3>
          <p>
            Connect revenue growth to the profit and reinvestment needed to
            support it. Every future assumption is explicit.
          </p>
        </div>
      </header>
      <div className="funding-sections expectation-assumptions">
        <fieldset>
          <legend>1 · Reconcile the starting point</legend>
          <div>
            {(
              [
                ["revenue", "Annual revenue"],
                ["shares", "Current listed shares / units"],
                ["cash", "Opening cash"],
                ["debt", "Existing debt"],
              ] as [keyof EnterpriseInputs, string][]
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={draft[key]}
                  onChange={(e) => edit(key, e.target.value)}
                />
              </label>
            ))}
          </div>
          <p className="desk-footnote">
            {facts
              ? `Reported ${financial.periodBasis} ends ${dateLabel(facts.end)}; filed ${dateLabel(facts.filed)}.`
              : "Reported starting facts were not supplied."}{" "}
            Monetary inputs must all be in {r.quote.currency || "one currency"}.
            Cash and debt are required; enter zero explicitly when appropriate.{" "}
            Outstanding shares observation:{" "}
            {shareObservation
              ? dateLabel(shareObservation)
              : "date unavailable; reconcile with a filing"}
            .
            {facts?.sourceUrl?.startsWith("https://") && (
              <>
                {" "}
                <a href={facts.sourceUrl} target="_blank" rel="noreferrer">
                  Review financial source
                </a>
              </>
            )}
          </p>
        </fieldset>
        <fieldset>
          <legend>2 · Specify the economics</legend>
          <div>
            {futureFields.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  inputMode="decimal"
                  step={key === "years" ? "1" : "any"}
                  value={draft[key]}
                  onChange={(e) => edit(key, e.target.value)}
                />
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <label className="expectation-confirm">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <span>
          I have reconciled the reporting currency, current share count and any
          ADR ratio to the quoted security. These future assumptions are mine.
        </span>
      </label>
      <section className="expectation-result" aria-live="polite">
        {result?.available ? (
          <>
            <div>
              <span>Equity sensitivity per listed unit</span>
              <strong>{amount(result.price, r.quote.currency)}</strong>
            </div>
            <div>
              <span>
                Operating margin implied by the reference price
                {reference
                  ? ` · ${amount(reference.price, reference.currency)} · ${dateLabel(reference.asOf)}`
                  : ""}
              </span>
              <strong>
                {!reference
                  ? "Needs a current price"
                  : implied == null
                    ? "Outside supported bounds"
                    : percent(implied)}
              </strong>
            </div>
            <div>
              <span>Enterprise value · before net debt</span>
              <strong>
                {amount(result.enterpriseValue, r.quote.currency, true)}
              </strong>
            </div>
            <div>
              <span>Value dependent on terminal assumptions</span>
              <strong>{percent(result.terminalShare)}</strong>
            </div>
          </>
        ) : (
          <p>
            {result && !result.available
              ? result.reason
              : "Complete and reconcile the inputs to calculate. Future growth, margin, tax, reinvestment economics and required return are intentionally not guessed."}
          </p>
        )}
      </section>
      {result?.available && (
        <>
          <details className="sensitivity-table">
            <summary>How do company cash taxes affect value?</summary>
            <p className="desk-footnote">
              Only the tax on operating profit changes. Personal income and
              capital gains taxes are excluded.
            </p>
            <div className="table-scroll" tabIndex={0}>
              <table>
                <caption>
                  Company cash tax sensitivity · five percentage points either
                  way
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Cash tax rate</th>
                    <th scope="col">Year one after tax</th>
                    <th scope="col">Equity / listed unit</th>
                  </tr>
                </thead>
                <tbody>
                  {[-5, 0, 5].map((delta) => {
                    const tax = inputs.tax + delta;
                    if (tax < 0 || tax > 60) return null;
                    const calc = enterpriseExpectations({ ...inputs, tax });
                    return (
                      <tr key={delta}>
                        <th scope="row">
                          {percent(tax)}
                          {delta === 0 ? " · Base" : ""}
                        </th>
                        <td>
                          {calc.available
                            ? amount(calc.rows[0].nopat, r.quote.currency, true)
                            : "—"}
                        </td>
                        <td>
                          {calc.available
                            ? amount(calc.price, r.quote.currency)
                            : "Not supported"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
          <section className="sensitivity-table">
            <h4>How much does the conclusion depend on the margin?</h4>
            <div className="table-scroll" tabIndex={0}>
              <table>
                <caption>
                  Operating-margin sensitivity · same funding and capital
                  assumptions
                </caption>
                <thead>
                  <tr>
                    <th>Margin</th>
                    <th>Equity / listed unit</th>
                    <th>Against reference price</th>
                  </tr>
                </thead>
                <tbody>
                  {[-5, 0, 5].map((delta) => {
                    const x = enterpriseExpectations({
                      ...inputs,
                      margin: inputs.margin + delta,
                    });
                    return (
                      <tr key={delta}>
                        <th>{percent(inputs.margin + delta)}</th>
                        <td>
                          {x.available
                            ? amount(x.price, r.quote.currency)
                            : "Not supported"}
                        </td>
                        <td>
                          {x.available && reference
                            ? percent(
                                (x.price / reference.price - 1) * 100,
                                true,
                              )
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          <section className="sensitivity-table">
            <h4>Follow the operating cash.</h4>
            <div className="table-scroll" tabIndex={0}>
              <table>
                <caption>
                  Assumed operating path · amounts in {r.quote.currency}
                </caption>
                <thead>
                  <tr>
                    <th>Year</th>
                    <th>Revenue</th>
                    <th>After-tax profit</th>
                    <th>Reinvestment</th>
                    <th>FCFF</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row) => (
                    <tr key={row.year}>
                      <th>{row.year}</th>
                      <td>{amount(row.revenue, r.quote.currency, true)}</td>
                      <td>{amount(row.nopat, r.quote.currency, true)}</td>
                      <td>
                        {amount(row.reinvestment, r.quote.currency, true)}
                      </td>
                      <td>{amount(row.fcff, r.quote.currency, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      <p className="desk-footnote">
        FCFF is after-tax operating profit minus growth reinvestment. Revenue
        grows at a constant rate and the operating margin stays constant during
        the explicit period. Incremental return on capital determines
        reinvestment; no disposal proceeds are credited in a contraction.
        Opening cash covers modeled cash deficits; a shortfall withholds
        valuation. Terminal growth changes immediately at the forecast boundary.
        Net debt is subtracted once. No new financing, dilution, debt
        amortization, nonoperating assets or liquidity reserve is assumed. This
        simplified, unvalidated sensitivity assigns no probability and is not a
        price prediction or an investment recommendation.
      </p>
    </div>
  );
}
