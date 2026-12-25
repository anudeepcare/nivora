"use client";
import { selectPriceReference } from "@/lib/price-reference";
import { useState } from "react";
import type { Research } from "@/lib/types";
import {
  fundedScenario,
  impliedFundedMultiple,
  type FundedInputs,
} from "@/lib/funded-scenarios";
import { amount, dateLabel, percent } from "@/lib/format";
import { latestFinancialEvidence } from "@/lib/analysis";
import {
  scenarioStartingValues,
  operatingScenarioSupported,
} from "@/lib/scenario-inputs";
import styles from "./FundedScenarios.module.css";
import { Help } from "./Ui";
import { modelCoverage } from "@/lib/research-depth";
const sharedFields: [keyof FundedInputs, string][] = [
  ["startRevenue", "Starting annual revenue"],
  ["cash", "Starting cash"],
  ["debt", "Starting debt"],
  ["shares", "Current shares"],
  ["years", "Years · whole number"],
  ["discountRate", "Required annual return · %"],
];
const caseFields: [keyof FundedInputs, string][] = [
  ["terminalRevenue", "Terminal annual revenue"],
  ["ocfMargin", "Operating cash margin · %"],
  ["ebitdaMargin", "Terminal EBITDA margin · %"],
  ["totalCapex", "Total capex over horizon"],
  ["newDebt", "New debt raised at start"],
  ["debtRate", "New debt interest rate · %"],
  ["equityRaised", "Equity capital raised at start"],
  ["issuePrice", "Equity issue price per share"],
  ["annualDilution", "Additional annual dilution · %"],
  ["exitEbitdaMultiple", "Terminal EV/EBITDA · ×"],
];
type Values = Partial<Record<keyof FundedInputs, string>>;
const names = ["Bear", "Base", "Bull"] as const;
export default function FundedScenarios({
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
  const starting = scenarioStartingValues(
    financial.latest,
    r.quote.currency,
    r.evidence?.ownership?.outstanding,
  );
  const [common, setCommon] = useState<Values>(() => starting);
  const [confirmed, setConfirmed] = useState(false);
  const [cases, setCases] = useState<Values[]>([{}, {}, {}]);
  const [sources, setSources] = useState(["", "", ""]);
  const [caseIndex, setCaseIndex] = useState(1);
  const currency = r.quote.currency;
  const coverage = modelCoverage(r.company.symbol, r.company.assetType, {
    sector: r.evidence?.profile?.sector || r.company.sector,
    industry: r.evidence?.profile?.industry,
  });
  if (!operatingScenarioSupported(r.company.assetType, coverage.family))
    return (
      <section className="workbench-empty">
        <h3>A sector-specific capital model is needed.</h3>
      </section>
    );
  const inputsByCase: (FundedInputs | null)[] = [];
  const results = cases.map((v, i) => {
    const raw = { ...common, ...v };
    if (
      !confirmed ||
      !sources[i].trim() ||
      [...sharedFields, ...caseFields].some(
        ([key]) => raw[key] == null || raw[key]!.trim() === "",
      )
    ) {
      inputsByCase.push(null);
      return null;
    }
    const inputs = Object.fromEntries(
      Object.entries(raw).map(([k, value]) => [k, Number(value)]),
    ) as FundedInputs;
    inputsByCase.push(inputs);
    return fundedScenario(inputs);
  });
  const field = (key: keyof FundedInputs, label: string, shared: boolean) => {
    const values = shared ? common : cases[caseIndex];
    return (
      <label key={key}>
        {label}
        <input
          type="number"
          step={key === "years" ? "1" : "any"}
          value={values[key] ?? ""}
          placeholder="Explicit assumption"
          onChange={(e) => {
            if (shared) {
              if (["startRevenue", "shares", "cash", "debt"].includes(key))
                setConfirmed(false);
              setCommon({ ...common, [key]: e.target.value });
            } else
              setCases(
                cases.map((v, i) =>
                  i === caseIndex ? { ...v, [key]: e.target.value } : v,
                ),
              );
          }}
        />
      </label>
    );
  };
  return (
    <section
      className={`funded-workbench ${styles.workbench}`}
      aria-label="Funded operating scenarios"
    >
      <header>
        <div className={styles.heading}>
          <h3>Personal scenarios</h3>
          <Help label="Funding and dilution">
            <p>
              Scenarios are not probabilities or validated forecasts. Your
              inputs stay separate from Atlas and clear when you close this
              view.
            </p>
            <p>
              Enter zero explicitly when appropriate. A blank input is unknown.
              No assumptions are copied from the current market multiple.
            </p>
            <p>
              Revenue follows a smooth annual path. Operating cash margin
              includes working capital, taxes and existing debt interest.
              Spending is spread evenly. New financing occurs at the start with
              annual interest payments.
            </p>
            <p>
              The model assumes no debt repayments, dividends or interim
              distributions. Terminal EBITDA must be positive. Future equity
              value is discounted to today.
            </p>
            {reference ? (
              <p>
                The implied terminal multiple holds each funded path fixed and
                solves for the multiple supporting{" "}
                {amount(reference.price, currency)} on{" "}
                {dateLabel(reference.asOf)}. The scenario value stays unchanged.
              </p>
            ) : (
              <p>
                A current price is required to calculate the implied multiple.
              </p>
            )}
          </Help>
        </div>
        <small>{currency} · whole units</small>
      </header>
      {results.some((result) => result?.available) && (
        <div className="funded-results">
          {names.map((name, i) => {
            const result = results[i];
            const inputs = inputsByCase[i];
            const implied =
              inputs && reference
                ? impliedFundedMultiple(inputs, reference.price)
                : null;
            return (
              <article key={name} data-case={name}>
                <span>{name}</span>
                <strong>
                  {result?.available
                    ? amount(result.presentValue, currency)
                    : "—"}
                </strong>
                <small>Present value · personal assumptions</small>
                {result?.available ? (
                  <dl className={styles.stats}>
                    <div>
                      <dt>Terminal price</dt>
                      <dd>{amount(result.terminalPrice, currency)}</dd>
                    </div>
                    <div>
                      <dt>Share increase</dt>
                      <dd>
                        {percent(
                          (result.endingShares / Number(common.shares) - 1) *
                            100,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Implied EV/EBITDA</dt>
                      <dd>
                        {implied == null
                          ? "Unavailable"
                          : `${implied.toFixed(1)}×`}
                      </dd>
                    </div>
                    <div>
                      <dt>Ending cash</dt>
                      <dd>{amount(result.endingCash, currency, true)}</dd>
                    </div>
                    <div>
                      <dt>Ending debt</dt>
                      <dd>{amount(result.endingDebt, currency, true)}</dd>
                    </div>
                    <div>
                      <dt>Ending shares</dt>
                      <dd>
                        {result.endingShares.toLocaleString(undefined, {
                          maximumFractionDigits: 0,
                        })}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p>{result?.reason ?? "Confirm inputs and add a source."}</p>
                )}
              </article>
            );
          })}
        </div>
      )}
      <div className={styles.heading}>
        <h3>Starting values</h3>
        <Help label="Starting values">
          <p>
            Starting facts are editable. Verify the reporting currency, current
            share count and any ADR ratio against the latest filing.
          </p>
          <p>
            Filing date ·{" "}
            {financial.latest?.filed
              ? dateLabel(financial.latest.filed)
              : "Unavailable"}
          </p>
          <p>
            Shares observed ·{" "}
            {shareObservation
              ? dateLabel(shareObservation)
              : "Date unavailable"}
          </p>
          {financial.latest?.sourceUrl?.startsWith("https://") && (
            <a
              href={financial.latest.sourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              Review financial source
            </a>
          )}
        </Help>
      </div>
      {financial.latest && (
        <small>
          {financial.periodBasis} · {dateLabel(financial.latest.end)}
        </small>
      )}
      {financial.latest && financial.latest.currency !== currency && (
        <p role="status">Currency mismatch · Enter amounts in {currency}.</p>
      )}
      <div className="funded-fields">
        {sharedFields.map(([key, label]) => field(key, label, true))}
      </div>
      <label className={styles.confirm}>
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <span>
          I reconciled the reporting currency, shares and ADR ratio with this
          quote.
        </span>
      </label>
      <div className="au-segment" role="group" aria-label="Edit scenario">
        {names.map((name, i) => (
          <button
            key={name}
            aria-pressed={caseIndex === i}
            onClick={() => setCaseIndex(i)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="funded-fields">
        {caseFields.map(([key, label]) => field(key, label, false))}
      </div>
      <label>
        Source and rationale for {names[caseIndex]} assumptions
        <textarea
          value={sources[caseIndex]}
          onChange={(e) =>
            setSources(
              sources.map((s, i) => (i === caseIndex ? e.target.value : s)),
            )
          }
          placeholder="Filing date, milestones or funding terms"
        />
      </label>
      <small>Inputs clear when you close this view.</small>
    </section>
  );
}
