"use client";
import PriceSensitivity from "./PriceSensitivity";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ShieldAlert, Scale, Sparkles, Info } from "lucide-react";
import type { Research } from "@/lib/types";
import { aurynDecision } from "@/lib/auryn-decision";
import { amount, dateLabel, percent, comparisonScale } from "@/lib/format";
import { researchOutlook } from "@/lib/outlook";
import { selectedScenarioProjection } from "@/lib/scenario-projection";
import { scenarioResearchInput } from "@/lib/scenario-reference";
import { priceRiskScenarios } from "@/lib/price-risk-scenarios";
import PriceRiskCases from "./PriceRiskCases";
import s from "./SelectedValuation.module.css";
import dynamic from "next/dynamic";
import { FeatureGate, useAccess } from "./Access";
const FundedScenarios = dynamic(() => import("./FundedScenarios"), {
  loading: () => <p role="status">Opening funding assumptions…</p>,
});
import { subscribe, selectedEnds, listeners } from "@/lib/scenario-period";
/** Shared scenario presentation. Price-anchored cases never alter the decision engine. */
export default function SelectedValuation({
  research: r,
  actions,
  hideUnavailable = false,
  historicalFallback = false,
  headline,
}: {
  research: Research;
  actions?: ReactNode;
  hideUnavailable?: boolean;
  historicalFallback?: boolean;
  /** Named non-model cases used when no earnings or cash-flow model qualifies. */
  headline?: import("@/lib/scenario-headline").ScenarioHeadline | null;
}) {
  const d = useMemo(
    () =>
      aurynDecision(r, { now: Date.parse(r.priceObservedAt ?? r.retrievedAt) }),
    [r],
  );
  const input = useMemo(() => scenarioResearchInput(r), [r]);
  const { access } = useAccess();
  const key = r.company.symbol;
  const [fundingOpen, setFundingOpen] = useState(false);
  const selected = useSyncExternalStore(
    subscribe,
    () => selectedEnds.get(key) ?? "",
    () => "",
  );
  const projection = useMemo(
    () =>
      selectedScenarioProjection(
        input,
        !!d.valuation,
        selected,
        researchOutlook,
      ),
    [input, selected, d.valuation],
  );
  const ends = useMemo(
    () =>
      [...new Set((r.evidence?.estimates ?? []).map((x) => x.date))]
        .sort()
        .filter(
          (end) =>
            researchOutlook(input, { fiscalEnd: end, priceAnchored: true })
              .available,
        ),
    [input, r.evidence?.estimates],
  );
  const modelled = projection.available
    ? {
        label: "Bear, base & bull",
        basis: projection.basis,
        end: projection.end,
        bear: projection.cases[0].target,
        base: projection.cases[1].target,
        bull: projection.cases[2].target,
        assumptions:
          projection.caveat ?? "Conditional market-multiple sensitivity.",
      }
    : d.valuation;
  // Available conditional cases lead consistently on every research surface.
  // Historical context is a fallback, never a replacement merely because a caller supplies it.
  // A revenue model that carries a multiple above 20x forward, or lands above
  // three times the price, is applying a trailing multiple to a much larger
  // forecast. It is withheld (same rule as lib/scenario-cases.ts).
  const extreme =
    projection.available &&
    projection.basis === "revenue" &&
    (projection.cases[1].multiple > 20 ||
      (!!d.reference && projection.cases[1].target > 3 * d.reference.price));
  const lead = headline && (!modelled || extreme) ? headline : null;
  const v = lead
    ? {
        label: lead.eyebrow,
        basis: "reference" as const,
        end: null,
        bear: lead.bear,
        base: lead.base,
        bull: lead.bull,
        assumptions: lead.note,
      }
    : extreme
      ? null
      : modelled;
  const recovery = projection.available ? undefined : projection.recovery;
  if (r.company.assetType !== "stock") return null;
  // Preserve production’s observed-return fallback without calling it valuation.
  // Use the original price/history input so the established calculation is unchanged.
  if (!v && historicalFallback) {
    const risk = priceRiskScenarios(r);
    if (risk.available) return <PriceRiskCases scenarios={risk} />;
  }
  if (!v && hideUnavailable) return null;
  if (!v)
    return (
      <section
        className={s.root}
        aria-label="Selected AURYN valuation model"
        data-state="needs-inputs"
      >
        <header className={s.heading}>
          <div>
            <span className={s.eyebrow}>AURYN valuation</span>
            <h2>Bear, base &amp; bull</h2>
          </div>
          <span className={s.status}>Inputs needed</span>
          {actions}
        </header>
        {!(fundingOpen && recovery && access.features.advanced) && (
          <div className={s.reasons} data-trio="">
            {(["bear", "base", "bull"] as const).map((name, index) => {
              const Icon = [ShieldAlert, Scale, Sparkles][index];
              return (
                <div
                  className={s.case}
                  key={name}
                  data-case={name}
                  data-outcome={name}
                >
                  <span className={s.caseLabel}>
                    <Icon size={17} />
                    {lead
                      ? { bear: "Lower", base: "Reference", bull: "Upper" }[
                          name
                        ]
                      : name[0].toUpperCase() + name.slice(1)}
                  </span>
                  <strong aria-label={`${name} target not calculated`}>
                    —
                  </strong>
                  <small>Not calculated</small>
                </div>
              );
            })}
          </div>
        )}
        <div className={s.missing} role="status">
          <Info size={17} />
          <div>
            <strong>{recovery?.title ?? "Scenario inputs need review"}</strong>
            <p>
              {projection.available
                ? "No supported valuation model is available."
                : projection.reason}
            </p>
            <small>
              Wall Street consensus remains separate. Missing inputs are not
              treated as zero.
            </small>
          </div>
        </div>
        {recovery && (
          <div className={s.recovery}>
            <p>{recovery.detail}</p>
            <button
              type="button"
              className="button"
              aria-expanded={fundingOpen}
              onClick={() => setFundingOpen(!fundingOpen)}
            >
              {fundingOpen
                ? "Close funding assumptions"
                : "Build funding assumptions"}
            </button>
            {fundingOpen && (
              <FeatureGate feature="advanced">
                <p>
                  Personal, conditional scenarios — not automatic AURYN targets.
                  Reconcile company facts and supply your own funding
                  assumptions before calculating.
                </p>
                <FundedScenarios
                  key={`${r.company.symbol}:${r.quote.currency}`}
                  research={r}
                />
              </FeatureGate>
            )}
          </div>
        )}
      </section>
    );
  const reference = d.reference?.price;
  const scale = comparisonScale([v.bear, v.base, v.bull], reference);
  return (
    <section className={s.root} aria-label="Selected AURYN valuation model">
      <header className={s.heading}>
        <div>
          <span className={s.eyebrow}>
            {lead ? lead.eyebrow : "AURYN valuation"}
          </span>
          <h2>{lead ? "Historical volatility range" : "Bear, base & bull"}</h2>
          {!lead && projection.available && ends.length > 1 && (
            <div
              className={s.years}
              role="group"
              aria-label="Forecast fiscal year"
            >
              {ends.map((end) => (
                <button
                  key={end}
                  aria-pressed={end === projection.end}
                  onClick={() => {
                    selectedEnds.set(key, end);
                    listeners.forEach((fn) => fn());
                  }}
                >
                  FY {end.slice(0, 4)}
                </button>
              ))}
            </div>
          )}
          <p>
            {lead
              ? "One-year price variability · not an earnings valuation."
              : v
                ? v.basis === "cash-flow"
                  ? "Present model values from a ten-year cash-flow projection."
                  : `${projection.available && projection.basis === "revenue" ? "Conditional revenue sensitivity" : projection.available && projection.multipleSource === "price-implied" ? "Price-anchored earnings" : "Conditional earnings"} · ${dateLabel(v.end)}.`
                : "No suitable model has qualified. Analyst consensus and historical price risk remain separate."}
          </p>
        </div>
        {actions}
      </header>
      {v && (
        <>
          <p className={s.referenceBasis}>
            {reference && reference > 0 ? (
              <span data-price-key="">
                Reference{" "}
                <b>
                  {amount(reference, d.reference?.currency ?? r.quote.currency)}
                </b>{" "}
                · {dateLabel(d.reference?.asOf)}
              </span>
            ) : (
              "Reference unavailable"
            )}
          </p>
          <div className={s.reasons} data-trio="">
            {(["bear", "base", "bull"] as const).map((name) => (
              <div
                className={s.case}
                key={name}
                data-case={name}
                data-outcome={name}
              >
                <span className={s.caseLabel}>
                  {name === "bear" ? (
                    <ShieldAlert size={17} />
                  ) : name === "base" ? (
                    <Scale size={17} />
                  ) : (
                    <Sparkles size={17} />
                  )}
                  <span className="sr-only">
                    {lead
                      ? {
                          bear: "Lower historical range",
                          base: "Reference price",
                          bull: "Upper historical range",
                        }[name]
                      : name[0].toUpperCase() +
                        name.slice(1) +
                        (v.basis === "cash-flow"
                          ? " model value"
                          : " scenario")}
                  </span>
                  <span aria-hidden="true">
                    {lead
                      ? { bear: "Lower", base: "Reference", bull: "Upper" }[
                          name
                        ]
                      : name[0].toUpperCase() + name.slice(1)}
                  </span>
                </span>
                <strong data-length={scale.size}>
                  {amount(v[name], d.reference?.currency ?? r.quote.currency)}
                </strong>
                <span data-value-bar="" aria-hidden="true">
                  <i style={scale.bar(v[name])} />
                  {scale.marker && <b style={scale.marker} />}
                </span>
                <small
                  data-gap=""
                  className={
                    d.reference && v[name] < d.reference.price
                      ? "negative"
                      : undefined
                  }
                >
                  {scale.gap(v[name]) ?? "—"}
                </small>
                {!lead &&
                  projection.available &&
                  (() => {
                    const input = projection.cases.find(
                      (x) => x.name.toLowerCase() === name,
                    );
                    return input ? (
                      <p className={s.caseInput}>
                        {input.eps != null ? (
                          <>
                            EPS {amount(input.eps, projection.currency)}{" "}
                            <span>×</span> {input.multiple.toFixed(1)}× P/E
                          </>
                        ) : input.revenue != null ? (
                          <>
                            Revenue{" "}
                            {amount(input.revenue, projection.currency, true)} ·{" "}
                            {input.multiple.toFixed(1)}× EV/revenue
                          </>
                        ) : null}
                      </p>
                    ) : null;
                  })()}
              </div>
            ))}
          </div>
          <p data-case-note="">
            {scale.comparison && <strong>{scale.comparison} </strong>}
            {lead
              ? "Historical price range. These are not forecasts."
              : "Conditional model, not independent fair value."}
          </p>
          {!lead && reference != null && reference > 0 && (
            <PriceSensitivity
              key={r.company.symbol}
              reference={reference}
              currency={d.reference?.currency ?? r.quote.currency}
              cases={v}
            />
          )}
          <details className={s.assumptions}>
            <summary>
              {lead
                ? "Historical range method & limits"
                : "Model inputs, assumptions & limits"}
            </summary>
            <p>
              <strong>Why scenario ranges differ</strong>
            </p>
            <p>
              {lead
                ? lead.detail
                : "These are conditional business scenarios. Analyst targets are published opinions. Historical price-risk cases describe past returns over their stated horizon."}
            </p>
            <p>{v.assumptions}</p>
            <p>
              Price reference: {amount(d.reference?.price, r.quote.currency)} ·{" "}
              {dateLabel(d.reference?.asOf)}. Financial period:{" "}
              {dateLabel(d.period)}.
            </p>
            <p>
              These are conditional outcomes, not probabilities. Base does not
              mean statistically most likely. Bear can remain above the market
              price.
            </p>
            <p>
              {lead
                ? "These cases come from the source named above, not from an AURYN valuation model."
                : v.basis === "cash-flow"
                  ? "Quote changes affect the percentage gap, not the cash-flow model values when financial inputs and assumptions are unchanged."
                  : "The reference multiple comes from market evidence. A refreshed multiple or earnings dataset can change these scenarios even without a new company report."}
            </p>
          </details>
        </>
      )}
    </section>
  );
}
