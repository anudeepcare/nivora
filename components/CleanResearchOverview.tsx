"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight, Info } from "lucide-react";
import { selectPriceReference } from "@/lib/price-reference";
import { researchAccuracy } from "@/lib/research-accuracy";
import { atlasV2 } from "@/lib/atlas-value-v2";
import {
  equityScenarioDisplay,
  businessRange,
  type ScenarioDisplay,
} from "@/lib/equity-scenario-display";
import { financialPeriods } from "@/lib/engine";
import { quarterFacts, ttmPeriods } from "@/lib/research-depth";
import { PACE_LEVELS } from "@/lib/pace-presentation";
import { amount, percent, dateLabel } from "@/lib/format";
import type { Research, FinancialPeriod } from "@/lib/types";
import type { AtlasTarget } from "@/lib/reference-atlas";
import { MiniChart } from "./Charts";
import s from "./CleanResearchOverview.module.css";

export const modelMoney = (
  value: number | null | undefined,
  currency: string,
) => amount(value, currency);
export function AtlasSummary({
  research,
  model,
  onOpen,
  compact = false,
}: {
  research: Research;
  model: ReturnType<typeof atlasV2>;
  onOpen?: () => void;
  compact?: boolean;
}) {
  const tone =
    model.upside == null || model.status === "High sensitivity"
      ? "neutral"
      : model.upside > 10
        ? "up"
        : model.upside < -10
          ? "down"
          : "neutral";
  return (
    <div className={s.atlasValue} data-compact-atlas={compact}>
      <span className={s.eyebrow}>ATLAS · MODEL VALUE</span>
      <div className={s.atlasStatus} data-tone={tone}>
        <strong>
          {compact
            ? model.status
            : model.cases
              ? amount(model.cases[1], research.quote.currency)
              : "Not established"}
        </strong>
        {model.upside !== null && (
          <b>
            {percent(model.upside, true)}{" "}
            <small>{compact ? "vs reference" : model.status}</small>
          </b>
        )}
      </div>
      {model.priceDate && model.price != null && (
        <small>
          Vs {amount(model.price, research.quote.currency)}{" "}
          {model.priceBasis === "quote" ? "quote" : "close"} ·{" "}
          {dateLabel(model.priceDate)}
        </small>
      )}
      {onOpen && (
        <button
          type="button"
          className={s.iconLink}
          aria-label="Open Atlas valuation"
          onClick={onOpen}
        >
          <ArrowUpRight size={16} />
        </button>
      )}
    </div>
  );
}
export type PriceStress = { move?: number; onMove?: (move: number) => void };

/** A price experiment stays local to the open company. It never feeds back
 * into Atlas, Pace, historical return percentiles or published forecasts. */
export function ScenarioStrip({
  model,
  display,
  currency,
  onOpen,
  research,
  move = 10,
  onMove,
}: {
  model: ReturnType<typeof atlasV2>;
  display?: ScenarioDisplay;
  currency: string;
  onOpen?: () => void;
  research?: Research;
} & PriceStress) {
  const analystBand = display?.basis === "analyst-band";
  const modelValues = display ? display.values : model.cases;
  const selected = useMemo(
    () =>
      research && !modelValues && research.company.assetType === "stock"
        ? selectPriceReference(
            research,
            Date.parse(research.priceObservedAt ?? research.retrievedAt),
          )
        : null,
    [research, modelValues],
  );
  const stress =
    selected &&
    selected.currency === currency &&
    selected.price > 0 &&
    Number.isFinite(selected.price * 1.3)
      ? selected
      : null;
  const nativeRange = useMemo(
    () => (research && !modelValues ? businessRange(research) : null),
    [research, modelValues],
  );
  const operating = stress ? null : nativeRange;
  const values =
    modelValues ??
    (stress
      ? [-move, 0, move].map((delta) => stress.price * (1 + delta / 100))
      : operating?.values);
  const reference =
    stress?.price ?? (display ? display.reference : model.price);
  const cases = values?.map((v) => ({
    value: v,
    formatted: amount(
      v,
      operating?.currency ?? currency,
      operating?.metric === "Revenue",
    ),
    change:
      !operating && reference && reference > 0
        ? percent((v / reference - 1) * 100, true)
        : null,
  }));
  return (
    <>
      {stress && (
        <div className={s.stressControl}>
          <strong>Price what-if</strong>
          {onMove ? (
            <div role="group" aria-label="Illustrative price move">
              {[5, 10, 20, 30].map((step) => (
                <button
                  key={step}
                  type="button"
                  aria-pressed={step === move}
                  onClick={() => onMove(step)}
                >
                  ±{step}%
                </button>
              ))}
            </div>
          ) : (
            <span>±{move}%</span>
          )}
        </div>
      )}
      {operating && (
        <p className={s.riskTitle}>
          {operating.metric} scenarios · {dateLabel(operating.end)} ·{" "}
          {operating.currency}
        </p>
      )}
      {cases && (
        <div
          className={s.caseStrip}
          data-wide-values={cases.some(
            ({ formatted, change }) =>
              formatted.length > 9 || (change?.length ?? 0) > 9,
          )}
          aria-label={
            stress
              ? "Illustrative price sensitivity"
              : operating
                ? operating.metric + " estimates"
                : (display?.label ?? "Atlas valuation scenarios")
          }
        >
          {cases.map(({ value: v, formatted, change }, i) => (
            <div key={i} data-tone={["down", "neutral", "up"][i]}>
              <span>
                {["Bear", "Base", "Bull"][i]}
                {analystBand && <small> · {["Low", "Mean", "High"][i]}</small>}
              </span>
              <strong>{formatted}</strong>
              {operating ? (
                <small>{["Analyst low", "Consensus", "Analyst high"][i]}</small>
              ) : reference && reference > 0 ? (
                <small
                  data-tone={
                    v < reference ? "down" : v > reference ? "up" : "neutral"
                  }
                >
                  {change}
                </small>
              ) : null}
            </div>
          ))}
        </div>
      )}
      {stress && (
        <p className={s.note}>
          Illustration only. Base is the {dateLabel(stress.asOf)}{" "}
          {stress.basis === "quote" ? "quote" : "close"}. Bear and bull apply
          the selected move. No price forecast or fair value is implied.
        </p>
      )}
      {stress && nativeRange && (
        <div className={s.nativeRange}>
          <b>
            {nativeRange.metric} estimates · {dateLabel(nativeRange.end)} ·{" "}
            {nativeRange.currency}
          </b>
          <dl>
            {nativeRange.values.map((value, i) => (
              <div key={i}>
                <dt>{["Low", "Mean", "High"][i]}</dt>
                <dd>
                  {amount(
                    value,
                    nativeRange.currency,
                    nativeRange.metric === "Revenue",
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {!modelValues && (
        <div className={s.modelMissing}>
          <span>
            {display?.detail ?? model.reasons[0] ?? "Model inputs need review."}
          </span>
          {onOpen && !stress && (
            <button type="button" onClick={onOpen}>
              Review assumptions <ChevronRight size={14} />
            </button>
          )}
        </div>
      )}
    </>
  );
}
const metrics: {
  key: keyof FinancialPeriod;
  label: string;
  unit: "money" | "pct" | "shares";
  tone: string;
}[] = [
  { key: "revenue", label: "Revenue", unit: "money", tone: "blue" },
  { key: "grossMargin", label: "Gross margin", unit: "pct", tone: "teal" },
  { key: "netIncome", label: "Net income", unit: "money", tone: "violet" },
  { key: "margin", label: "Operating margin", unit: "pct", tone: "blue" },
  { key: "fcf", label: "Free cash flow", unit: "money", tone: "teal" },
  {
    key: "weightedShares",
    label: "Diluted shares",
    unit: "shares",
    tone: "violet",
  },
  { key: "cash", label: "Cash & equivalents", unit: "money", tone: "blue" },
  { key: "debt", label: "Debt", unit: "money", tone: "amber" },
];
const finite = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);
const positive = (n: unknown): n is number => finite(n) && n > 0;
function num(n: unknown) {
  return finite(n) ? n : null;
}
function ratio(a: unknown, b: unknown) {
  return finite(a) && positive(b) ? a / b : null;
}
export default function CleanResearchOverview({
  research: r,
  chart,
  asOf,
  onTab,
  onPeers,
  move,
  onMove,
}: {
  research: Research;
  chart: ReactNode;
  asOf: number;
  fiscalEnd?: string;
  onTab: (tab: AtlasTarget) => void;
  onPeers?: () => void;
} & PriceStress) {
  const quality = useMemo(() => researchAccuracy(r, asOf), [r, asOf]);
  const model = useMemo(() => atlasV2(r), [r]);
  const display = useMemo(() => equityScenarioDisplay(r, model), [r, model]);
  const a = quality.atlas,
    p = quality.period,
    e = r.evidence;
  const crypto = r.company.assetType === "crypto";
  const currency = r.quote.currency;
  const price = model.price ?? a.reference?.price ?? null;
  const [period, setPeriod] = useState<"TTM" | "Quarterly" | "Annual">(
    quality.periodBasis === "Annual" ? "Annual" : "TTM",
  );
  const history = useMemo(() => {
    const rows =
      period === "TTM"
        ? ttmPeriods(r.facts, r.retrievedAt)
        : financialPeriods(
            period === "Quarterly"
              ? [
                  ...quarterFacts(r.facts, r.retrievedAt),
                  ...r.facts.filter((f) => f.scope === "instant"),
                ]
              : r.facts,
            period === "Quarterly" ? "quarterly" : "annual",
            r.retrievedAt,
          );
    return rows
      .filter(
        (x) =>
          x.currency === (p?.currency ?? currency) &&
          (!p || x.basis === p.basis),
      )
      .slice(-8);
  }, [r.facts, r.retrievedAt, period, p, currency]);
  const latest = history.at(-1);
  const currentRevenue = quality.metrics.find(
    (x) => x.key === "revenue",
  )?.value;
  const fcf = quality.metrics.find((x) => x.key === "fcf")?.value;
  const growth = quality.metrics.find((x) => x.key === "growth")?.value;
  const cap =
    quality.cap ??
    (quality.listing.status !== "conflicting" ? quality.rawCap : null);
  const multiples = e?.multiples ?? {};
  const rows = [
    [
      quality.cap == null ? "Reported market cap" : "Market cap",
      amount(cap, currency, true),
    ],
    ["Revenue growth", percent(growth, true)],
    [
      "P/E",
      positive(multiples.TrailingPE)
        ? multiples.TrailingPE.toFixed(1) + "×"
        : "—",
    ],
    [
      "Forward P/E",
      positive(multiples.ForwardPE)
        ? multiples.ForwardPE.toFixed(1) + "×"
        : "—",
    ],
    [
      positive(quality.cap) && positive(currentRevenue)
        ? "P/S"
        : "Reported P/S",
      positive(quality.cap) && positive(currentRevenue)
        ? (quality.cap / currentRevenue).toFixed(1) + "×"
        : positive(multiples.PriceSalesTTM)
          ? multiples.PriceSalesTTM.toFixed(1) + "×"
          : "—",
    ],
    [
      "FCF yield",
      percent(
        ratio(fcf, quality.cap) == null ? null : ratio(fcf, quality.cap)! * 100,
        true,
      ),
    ],
    [
      "EV / EBITDA",
      positive(multiples.EnterpriseValueEbitda)
        ? multiples.EnterpriseValueEbitda.toFixed(1) + "×"
        : "—",
    ],
  ];
  const netMargin = ratio(
    quality.metrics.find((x) => x.key === "netIncome")?.value,
    currentRevenue,
  );
  rows.push(
    ["Net margin", percent(netMargin == null ? null : netMargin * 100)],
    [
      "FCF margin",
      percent(quality.metrics.find((x) => x.key === "fcfMargin")?.value),
    ],
  );
  const reportedMetrics = rows.filter(([, value]) => value && value !== "—");
  const analyst = quality.analyst;
  const fmt = (v: unknown, m: (typeof metrics)[number]) =>
    !finite(v)
      ? "—"
      : m.unit === "pct"
        ? percent(v)
        : m.unit === "shares"
          ? Intl.NumberFormat("en-US", {
              notation: "compact",
              maximumFractionDigits: 2,
            }).format(v)
          : amount(v, p?.currency ?? currency, true);
  return (
    <div className={s.root}>
      <div className={s.mainGrid} data-decision-layout="">
        <section className={s.chartPanel} aria-label="Price history">
          {chart}
        </section>
        <aside className={s.insightPanel} aria-label="AURYN decision summary">
          <button
            type="button"
            className={s.pace}
            data-pace-hero=""
            onClick={() => onTab("Pace")}
          >
            <span className={s.eyebrow}>
              <i aria-hidden="true" />
              Pace · entry timing
            </span>
            <strong>{a.actionLabels.entry}</strong>
            <small>{a.brief.business.title}</small>
            <span
              className={s.paceTrack}
              aria-label={
                a.pace == null
                  ? "Pace zone unavailable"
                  : `Current technical zone P${a.pace}`
              }
            >
              {[0, 1, 2, 3, 4].map((level) => (
                <span
                  key={level}
                  data-active={a.pace === level}
                  data-level={level}
                >
                  <i aria-hidden="true" /> P{level}
                </span>
              ))}
            </span>
            <span className={s.paceMeta}>
              <b>
                {a.pace == null
                  ? "No zone"
                  : `Technical zone P${a.pace} · ${PACE_LEVELS[a.pace]}`}
              </b>
              {a.paceState === "forming" && <span>Provisional</span>}
              {a.actionLabels.holding !== a.actionLabels.entry && (
                <span>Holder · {a.actionLabels.holding}</span>
              )}
            </span>
            <span className={s.paceDate}>
              {a.paceDate && dateLabel(a.paceDate)}
              <ArrowUpRight size={19} aria-hidden="true" />
            </span>
          </button>
          {!crypto && (
            <>
              <section className={s.scenarios} aria-label="Bear base bull">
                <header>
                  <h2>
                    {display.basis === "atlas"
                      ? "Atlas fair value"
                      : display.values
                        ? display.label
                        : "Scenario explorer"}
                  </h2>
                  <button
                    className={s.action}
                    type="button"
                    onClick={() =>
                      onTab(
                        display.basis === "analyst-band"
                          ? "Analysts"
                          : "Valuation",
                      )
                    }
                  >
                    {display.basis === "analyst-band"
                      ? "Forecasts"
                      : "Valuation"}{" "}
                    <ArrowUpRight size={15} />
                  </button>
                </header>
                {display.basis === "atlas" && (
                  <p className={s.modelLine}>
                    {model.status} · {model.primaryMethod} ·{" "}
                    {dateLabel(model.priceDate)}
                  </p>
                )}
                <ScenarioStrip
                  research={r}
                  model={model}
                  display={display}
                  move={move}
                  onMove={onMove}
                  currency={currency}
                  onOpen={() => onTab("Valuation")}
                />
                {display.values && display.basis !== "atlas" && (
                  <small className={s.note}>
                    {display.detail}
                    {display.reference != null &&
                    display.date &&
                    (display.reference !== model.price ||
                      display.date !== model.priceDate)
                      ? ` Comparison: ${amount(display.reference, currency)} · ${dateLabel(display.date)}.`
                      : ""}
                  </small>
                )}
              </section>
              {display.basis !== "analyst-band" && (
                <button
                  type="button"
                  className={s.consensusLead}
                  onClick={() => onTab("Analysts")}
                >
                  <span>
                    <span className={s.eyebrow}>Analyst consensus</span>
                    <small>
                      {analyst?.asOf
                        ? dateLabel(analyst.asOf) +
                          (r.evidence?.consensus?.targetAnalysts
                            ? " · " +
                              r.evidence.consensus.targetAnalysts +
                              " analysts"
                            : "")
                        : "No dated target"}{" "}
                    </small>
                  </span>
                  {analyst ? (
                    <span className={s.inlineNumber}>
                      <strong>{amount(analyst?.target, currency)}</strong>
                      <small
                        data-tone={
                          analyst?.change != null && analyst.change > 0
                            ? "up"
                            : "neutral"
                        }
                      >
                        {analyst?.change != null
                          ? percent(analyst.change, true)
                          : "—"}
                      </small>
                    </span>
                  ) : (
                    <span className={s.inlineNumber}>Forecasts</span>
                  )}
                  <ChevronRight size={15} />
                </button>
              )}
            </>
          )}
        </aside>
      </div>
      <div className={s.metricArea}>
        <section className={s.factsPanel} aria-label="Key metrics">
          <header>
            <div>
              <h2>Market & value metrics</h2>
              <small>
                {p
                  ? `${quality.periodBasis} · ${dateLabel(p.end)}`
                  : "Statements unavailable"}
              </small>
            </div>
            <button
              type="button"
              className={s.iconLink}
              aria-label="Open financial statements"
              onClick={() => onTab("Financials")}
            >
              <ArrowUpRight size={16} />
            </button>
          </header>
          {!crypto ? (
            <dl className={s.metricTable}>
              {reportedMetrics.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <dl className={s.metricTable}>
              <div>
                <dt>Latest close</dt>
                <dd>{amount(price, currency)}</dd>
              </div>
              <div>
                <dt>Price drawdown</dt>
                <dd>
                  {percent(
                    a.signals.find((x) => x.metricLabel === "DRAWDOWN")?.value,
                  )}
                </dd>
              </div>
            </dl>
          )}
          {!crypto && (
            <small className={s.note}>
              {model.family === "infrastructure"
                ? "Capital expenditure coverage needs filing reconciliation. "
                : ""}
              {reportedMetrics.length
                ? "Only available metrics are shown. Multiples may have different reporting dates. "
                : "No dated metrics available. "}
              {quality.listing.status === "conflicting"
                ? "Share counts disagree, so market cap is withheld."
                : quality.cap == null
                  ? "Market cap is not independently reconciled."
                  : ""}
            </small>
          )}
        </section>
      </div>
      {!crypto && (
        <section className={s.financialPanel} aria-label="Financial trends">
          <header>
            <div>
              <h2>Business performance</h2>
              <small>
                {latest
                  ? dateLabel(latest.end) + " · " + latest.currency
                  : "No comparable periods"}
              </small>
            </div>
            <div
              className={s.periods}
              role="group"
              aria-label="Financial reporting period"
            >
              {(["TTM", "Quarterly", "Annual"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={period === k}
                  onClick={() => setPeriod(k)}
                >
                  {k}
                </button>
              ))}
            </div>
          </header>
          {history.length ? (
            <div className={s.trendGrid}>
              {metrics.map((m) => {
                const affected =
                  (m.key === "revenue" &&
                    quality.conflicts.includes("revenue")) ||
                  (m.key === "netIncome" &&
                    quality.conflicts.includes("netIncome")) ||
                  (m.key === "fcf" &&
                    quality.conflicts.some(
                      (x) => x === "capex" || x === "operatingCashFlow",
                    )) ||
                  (m.key === "margin" &&
                    quality.conflicts.some(
                      (x) => x === "operatingIncome" || x === "revenue",
                    ));
                const vals = history.map((row) => num(row[m.key]));
                const last = affected ? null : vals.at(-1);
                return (
                  <button
                    type="button"
                    key={m.key}
                    className={s.trend}
                    onClick={() => onTab("Financials")}
                  >
                    <span>{m.label}</span>
                    <b>{fmt(last, m)}</b>
                    {affected ? (
                      <small>Conflicting statements</small>
                    ) : vals.some(finite) ? (
                      <>
                        <MiniChart
                          values={vals}
                          color={m.tone}
                          bars={m.unit !== "pct"}
                          labels={history.map((x) =>
                            period === "Annual"
                              ? x.end.slice(0, 4)
                              : x.end.slice(2, 7),
                          )}
                        />
                        {last == null && (
                          <small>Latest period unavailable</small>
                        )}
                      </>
                    ) : (
                      <small>Not reported for this period</small>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className={s.note}>
              No comparable{" "}
              {period === "TTM"
                ? "trailing twelve-month"
                : period.toLowerCase()}{" "}
              statements are available.
            </p>
          )}
        </section>
      )}
      <section className={s.contextPanel}>
        <header>
          <h2>Business & risk</h2>
          {onPeers && !crypto && (
            <button type="button" className={s.action} onClick={onPeers}>
              Compare peers <ArrowUpRight size={14} />
            </button>
          )}
        </header>
        <dl className={s.context}>
          <div>
            <dt>Business</dt>
            <dd>{a.brief.business.title}</dd>
          </div>
          <div>
            <dt>Primary risk</dt>
            <dd>{a.brief.risk}</dd>
          </div>
          <div>
            <dt>Funding & quality</dt>
            <dd>{a.brief.business.reason}</dd>
          </div>
        </dl>
        <details className={s.sourceDetails}>
          <summary>
            <Info size={15} /> Evidence & sources
          </summary>
          <dl className={s.context}>
            {quality.checks.map((c) => (
              <div key={c.label}>
                <dt>
                  {c.label} · {c.status}
                </dt>
                <dd>{c.detail}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
    </div>
  );
}
