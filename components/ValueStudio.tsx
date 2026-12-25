"use client";
import RecordTable from "./RecordTable";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  atlasV2,
  datedEarningsMultiples,
  historicalProviderEarningsMultiples,
} from "@/lib/atlas-value-v2";
import { latestFinancialEvidence } from "@/lib/analysis";
import { settledPriceBars } from "@/lib/price-reference";
import { earningsScenario, reportedCashPerShare } from "@/lib/research-summary";
import { equityScenarioDisplay } from "@/lib/equity-scenario-display";
import { amount, dateLabel } from "@/lib/format";
import { valueDesk } from "@/lib/research-desks";
import { modelAssessment } from "@/lib/model-assessment";
import type { Research } from "@/lib/types";
import { Help } from "./Ui";
import {
  ScenarioHeading,
  ScenarioStrip,
  type PriceStress,
} from "./CleanResearchOverview";
import { MiniChart } from "./Charts";
import layout from "./ValueStudio.module.css";
const FundedScenarios = dynamic(() => import("./FundedScenarios"), {
  loading: () => <p role="status">Loading funding assumptions…</p>,
});
const labels = ["Bear", "Base", "Bull"];
export default function ValueStudio({
  research: r,
  move,
  onMove,
}: {
  research: Research;
  preview?: boolean;
} & PriceStress) {
  const m = useMemo(() => atlasV2(r), [r]);
  const display = useMemo(() => equityScenarioDisplay(r, m), [r, m]);
  const desk = useMemo(() => valueDesk(r), [r]);
  const financial = useMemo(() => latestFinancialEvidence(r), [r]);
  const fit = useMemo(() => modelAssessment(r), [r]);
  const historic = useMemo(
    () =>
      r.evidence?.source === "EODHD"
        ? historicalProviderEarningsMultiples(r, r.retrievedAt.slice(0, 10))
        : financial.latest
          ? datedEarningsMultiples(
              financial.rows,
              financial.latest,
              settledPriceBars(
                r,
                Date.parse(r.priceObservedAt ?? r.retrievedAt),
              ),
              r.retrievedAt.slice(0, 10),
            )
          : [],
    [r, financial],
  );
  const [funding, setFunding] = useState(false);
  const currency = r.quote.currency;
  if (r.company.assetType === "crypto")
    return <p role="status">Equity multiples do not apply to crypto assets.</p>;
  const observed = desk.metrics.filter((metric) => metric.value !== null);
  return (
    <div className={layout.studio}>
      <section className={`${layout.panel} ${layout.valuationLead}`}>
        <ScenarioHeading model={m} display={display} currency={currency}>
          {fit.methods.map((method) => (
            <p key={method.key}>
              <strong>
                {method.name} · {method.status}
              </strong>
              <br />
              {method.reason}
            </p>
          ))}
        </ScenarioHeading>
        <ScenarioStrip
          research={r}
          model={m}
          display={display}
          move={move}
          onMove={onMove}
          currency={currency}
        />
        {display.basis === "atlas" &&
          m.status !== "High sensitivity" &&
          m.methods.length > 1 && (
            <div className={layout.scroll}>
              <table>
                <thead>
                  <tr>
                    <th>Method</th>
                    {labels.map((l) => (
                      <th key={l}>{l}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {m.methods.map((method) => (
                    <tr key={method.name}>
                      <th scope="row">{method.name}</th>
                      {method.values.map((v, i) => (
                        <td key={i}>{amount(v, currency)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>
      <section className={layout.panel} data-pricing="market">
        <header>
          <div className={layout.withHelp}>
            <h2>Market pricing</h2>
            <Help label="Market pricing">
              <p>
                Reported multiples can have different observation dates from the
                closing price. A missing value is unknown.
              </p>
              {desk.asOf && <p>Snapshot · {dateLabel(desk.asOf)}</p>}
              {observed.map(
                (metric) =>
                  metric.note && (
                    <p key={metric.key}>
                      <strong>{metric.label}</strong>
                      <br />
                      {metric.note}
                    </p>
                  ),
              )}
            </Help>
          </div>
          {!observed.length && (
            <small aria-label="Market multiples not supplied">
              No multiples
            </small>
          )}
        </header>
        {!!observed.length && (
          <div className={layout.ratios}>
            {observed.map((metric) => (
              <div key={metric.key} data-tone="neutral">
                <span>{metric.label}</span>
                <b>
                  {metric.value == null
                    ? "—"
                    : metric.unit === "ratio"
                      ? metric.value.toFixed(1) + "×"
                      : metric.value.toFixed(2) + "%"}
                </b>
              </div>
            ))}
          </div>
        )}
        {historic.length > 0 && (
          <>
            <div className={layout.withHelp}>
              <h3>Historical P/E · reconstructed</h3>
              <Help label="Historical earnings multiples">
                <p>
                  Each multiple uses the first available close after filing and
                  earnings from the currently supplied statements. Restatements
                  can change the series.
                </p>
              </Help>
            </div>
            <div className={layout.history}>
              <MiniChart
                ariaLabel="Historical price to earnings multiple by reporting period"
                values={historic.map((x) => x.multiple)}
                labels={historic.map((x) => x.period.slice(0, 7))}
                color="teal"
              />
              <div className={layout.scroll}>
                <RecordTable title="historical multiples">
                  <table>
                    <thead>
                      <tr>
                        <th>Period</th>
                        <th>Close date</th>
                        <th>P/E</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historic
                        .slice(-8)
                        .reverse()
                        .map((x, i) => (
                          <tr key={x.period + i}>
                            <td>{x.period}</td>
                            <td>{x.priceDate}</td>
                            <td>{x.multiple.toFixed(1)}×</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </RecordTable>
              </div>
            </div>
          </>
        )}
      </section>
      <ProjectionCalculator key={r.company.symbol} research={r} />
      <section className={layout.panel}>
        <details onToggle={(e) => setFunding(e.currentTarget.open)}>
          <summary>Funding & dilution</summary>
          {funding && <FundedScenarios research={r} />}
        </details>
      </section>
    </div>
  );
}
function ProjectionCalculator({ research: r }: { research: Research }) {
  const [kind, setKind] = useState("earnings");
  const [start, setStart] = useState("");
  const [years, setYears] = useState("5");
  const [growth, setGrowth] = useState("10");
  const [multiple, setMultiple] = useState("20");
  const [discount, setDiscount] = useState("10");
  const [dilution, setDilution] = useState("0");
  const financial = latestFinancialEvidence(r);
  const p = financial.latest;
  const reported =
    kind === "earnings" ? p?.eps : reportedCashPerShare(r, p).cash;
  const valid =
    +start > 0 &&
    [start, years, growth, multiple, discount, dilution].every(
      (x) => x.trim() && Number.isFinite(Number(x)),
    ) &&
    Number.isInteger(+years) &&
    +years >= 1 &&
    +years <= 10 &&
    +growth > -90 &&
    +growth <= 100 &&
    +multiple > 0 &&
    +multiple <= 100 &&
    +discount > 0 &&
    +discount <= 50 &&
    +dilution >= 0 &&
    +dilution <= 50;
  const values = valid
    ? [-1, 0, 1].map((i) =>
        earningsScenario(
          +start,
          +growth + 5 * i,
          +multiple * (1 + 0.2 * i),
          +discount,
          +dilution,
          +years,
        ),
      )
    : null;
  return (
    <section className={layout.panel}>
      <header>
        <div className={layout.withHelp}>
          <h2>Projection calculator</h2>
          <Help label="Projection calculator">
            <p>
              Your assumptions apply here only. Atlas and Pace stay unchanged.
            </p>
            <p>
              Bear and bull vary annual growth by ±5 percentage points and the
              exit multiple by ±20%. All other inputs stay constant. Dividends
              are excluded.
            </p>
          </Help>
        </div>
      </header>
      <div className={layout.controls}>
        <label>
          Starting measure
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setStart("");
            }}
          >
            <option value="earnings">Earnings per share</option>
            <option value="cash">Free cash flow per share</option>
          </select>
        </label>
        {(
          [
            ["Starting value / share", start, setStart],
            ["Years", years, setYears],
            ["Annual growth %", growth, setGrowth],
            ["Exit multiple ×", multiple, setMultiple],
            ["Discount rate %", discount, setDiscount],
            ["Annual dilution %", dilution, setDilution],
          ] as const
        ).map(([label, value, set]) => (
          <label key={label}>
            {label}
            <input
              type="number"
              step="any"
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          </label>
        ))}
      </div>
      <button
        type="button"
        className="btn"
        disabled={reported == null || reported <= 0}
        onClick={() => setStart(String(reported))}
      >
        Use reported {financial.periodBasis} value{" "}
        {reported != null ? amount(reported, r.quote.currency) : "—"}
      </button>
      {values?.every(Boolean) ? (
        <div className={layout.scroll}>
          <table>
            <thead>
              <tr>
                <th>Scenario</th>
                <th>Terminal value</th>
                <th>Present value</th>
              </tr>
            </thead>
            <tbody>
              {values.map((v, i) => (
                <tr key={i} data-case={labels[i].toLowerCase()}>
                  <th scope="row">{labels[i]} scenario</th>
                  <td>{amount(v?.exitPrice, r.quote.currency)}</td>
                  <td>{amount(v?.presentValue, r.quote.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p role="status">
          {start.trim()
            ? "Check your starting value and assumptions."
            : "Enter a starting value per share."}
        </p>
      )}
    </section>
  );
}
