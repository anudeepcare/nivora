"use client";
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
import { amount, percent, dateLabel } from "@/lib/format";
import { valueDesk } from "@/lib/research-desks";
import { modelAssessment } from "@/lib/model-assessment";
import type { Research } from "@/lib/types";
import { AtlasSummary, ScenarioStrip } from "./CleanResearchOverview";
import { MiniChart } from "./Charts";
import layout from "./ValueStudio.module.css";
const FundedScenarios = dynamic(() => import("./FundedScenarios"), {
  loading: () => <p role="status">Loading funding assumptions…</p>,
});
const labels = ["Bear", "Base", "Bull"];
export default function ValueStudio({
  research: r,
}: {
  research: Research;
  preview?: boolean;
}) {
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
  return (
    <div className={layout.studio}>
      <section className={layout.panel}>
        <header>
          <div>
            <h2>Atlas valuation</h2>
            <p>
              Present-value scenarios ·{" "}
              {m.priceBasis === "quote" ? "dated quote" : "reference close"}{" "}
              {amount(m.price, currency)} ·{" "}
              {m.priceDate ? dateLabel(m.priceDate) : "No dated close"}
            </p>
          </div>
          <AtlasSummary research={r} model={m} />
        </header>
        <h3>{display.label}</h3>
        <ScenarioStrip model={m} display={display} currency={currency} />
        {display.values && display.basis !== "atlas" && (
          <p>
            {display.detail}
            {display.reference != null &&
            display.date &&
            (display.reference !== m.price || display.date !== m.priceDate)
              ? ` Comparison: ${amount(display.reference, currency)} · ${dateLabel(display.date)}.`
              : ""}
          </p>
        )}
        {m.methods.length > 1 && (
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
        <section
          className={layout.modelEvidence}
          aria-label="Model calculation and limitations"
        >
          <h3>How Atlas calculated this</h3>
          <p>
            Model values are conditional estimates, not price forecasts. Analyst
            consensus is displayed in Forecasts, independent of Atlas.
          </p>
          {m.methods.map((method) => (
            <p key={method.name}>
              <b>{method.name}: </b>
              {method.inputs}
            </p>
          ))}
          {m.reasons.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
        </section>
      </section>
      <section className={layout.panel}>
        <header>
          <div>
            <h2>Market pricing</h2>
            <p>
              Provider-reported multiples; the observation date may differ from
              the closing price.
            </p>
          </div>
        </header>
        <div className={layout.ratios}>
          {desk.metrics.map((metric) => (
            <div key={metric.key}>
              <span>{metric.label}</span>
              <b>
                {metric.value == null
                  ? "—"
                  : metric.unit === "ratio"
                    ? metric.value.toFixed(1) + "×"
                    : percent(metric.value)}
              </b>
              <small className={layout.metricNote}>{metric.note}</small>
            </div>
          ))}
        </div>
        {historic.length > 0 && (
          <>
            <h3>Historical earnings multiples</h3>
            <p>
              First available close after the selected financial period's filing
              date. Reconstructed from currently supplied statements; not
              archived point-in-time data.
            </p>
            <div className={layout.history}>
              <MiniChart
                values={historic.map((x) => x.multiple)}
                labels={historic.map((x) => x.period.slice(0, 7))}
                color="teal"
              />
              <div className={layout.scroll}>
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
              </div>
            </div>
          </>
        )}
      </section>
      <section className={layout.panel}>
        <details>
          <summary>Explore your own valuation assumptions</summary>
          <ProjectionCalculator research={r} />
        </details>
      </section>
      <section className={layout.panel}>
        <details onToggle={(e) => setFunding(e.currentTarget.open)}>
          <summary>Funding, capital expenditure and dilution scenarios</summary>
          {funding && <FundedScenarios research={r} />}
        </details>
        <details>
          <summary>Method suitability</summary>
          <dl>
            {fit.methods.map((method) => (
              <div key={method.key}>
                <dt>
                  {method.name} · {method.status}
                </dt>
                <dd>{method.reason}</dd>
              </div>
            ))}
          </dl>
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
        <div>
          <h2>Projection calculator</h2>
          <p>
            Explore your own assumptions; these results never change Atlas or
            Pace.
          </p>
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
      <p>
        Bear and bull stress annual growth by ±5 percentage points and the exit
        multiple by ±20%. All other inputs are held constant. No dividends
        included.
      </p>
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
                <tr key={i}>
                  <th scope="row">{labels[i]}</th>
                  <td>{amount(v?.exitPrice, r.quote.currency)}</td>
                  <td>{amount(v?.presentValue, r.quote.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p role="status">
          Enter a positive starting value and valid assumptions to calculate.
        </p>
      )}
    </section>
  );
}
