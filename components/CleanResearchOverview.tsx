"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight, Info } from "lucide-react";
import { researchAccuracy } from "@/lib/research-accuracy";
import { atlasV2 } from "@/lib/atlas-value-v2";
import {
  equityScenarioDisplay,
  type ScenarioDisplay,
} from "@/lib/equity-scenario-display";
import { settledPriceBars } from "@/lib/price-reference";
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
    model.upside == null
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
export function ScenarioStrip({
  model,
  display,
  currency,
  onOpen,
}: {
  model: ReturnType<typeof atlasV2>;
  display?: ScenarioDisplay;
  currency: string;
  onOpen?: () => void;
}) {
  const values = display ? display.values : model.cases;
  const reference = display ? display.reference : model.price;
  const historical = display?.basis === "historical-risk";
  return (
    <>
      <div
        className={s.caseStrip}
        aria-label={display?.label ?? "Atlas valuation scenarios"}
      >
        {["Bear", "Base", "Bull"].map((label, i) => {
          const value = values?.[i];
          const move =
            value != null && reference && reference > 0
              ? (value / reference - 1) * 100
              : null;
          return (
            <div
              key={label}
              data-tone={i === 0 ? "down" : i === 2 ? "up" : "neutral"}
            >
              <span>{label}</span>
              <strong>{amount(value, currency)}</strong>
              <small
                data-tone={
                  move == null || move === 0
                    ? "neutral"
                    : move > 0
                      ? "up"
                      : "down"
                }
              >
                {move != null ? percent(move, true) : "Not established"}
              </small>
              {historical && (
                <span className={s.percentile}>{[10, 50, 90][i]}th pct.</span>
              )}
            </div>
          );
        })}
      </div>
      {!values && (
        <div className={s.modelMissing}>
          <span>
            {display?.detail ?? model.reasons[0] ?? "Model inputs need review."}
          </span>
          {onOpen && (
            <button onClick={onOpen} type="button">
              Explore assumptions <ChevronRight size={14} />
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
}: {
  research: Research;
  chart: ReactNode;
  asOf: number;
  fiscalEnd?: string;
  onTab: (tab: AtlasTarget) => void;
  onPeers?: () => void;
}) {
  const quality = useMemo(() => researchAccuracy(r, asOf), [r, asOf]);
  const model = useMemo(() => atlasV2(r), [r]);
  const display = useMemo(() => equityScenarioDisplay(r, model), [r, model]);
  const a = quality.atlas,
    p = quality.period,
    e = r.evidence;
  const crypto = r.company.assetType === "crypto";
  const currency = r.quote.currency;
  const price = model.price ?? a.reference?.price ?? null;
  const [period, setPeriod] = useState<"TTM" | "Quarterly" | "Annual">("TTM");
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
  const settled = settledPriceBars(r, asOf).slice(-252);
  const closingRange =
    settled.length >= 240
      ? [
          Math.min(...settled.map((b) => b.close)),
          Math.max(...settled.map((b) => b.close)),
        ]
      : null;
  const rows = [
    [
      quality.cap == null ? "Market cap · provider" : "Market cap",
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
        : "P/S · provider",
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
      <div className={s.mainGrid}>
        <section className={s.chartPanel} aria-label="Price history">
          {chart}
          <div className={s.underChart}>
            <span>52-week closing range</span>
            <strong>
              {closingRange
                ? closingRange.map((n) => amount(n, currency)).join(" – ")
                : "—"}
            </strong>
            {closingRange && price != null && (
              <div
                className={s.rangeTrack}
                title="Reference price inside closing range"
              >
                <i
                  style={{
                    left:
                      Math.max(
                        0,
                        Math.min(
                          100,
                          ((price - closingRange[0]) /
                            (closingRange[1] - closingRange[0] || 1)) *
                            100,
                        ),
                      ) + "%",
                  }}
                />
              </div>
            )}
          </div>
        </section>
        <aside className={s.insightPanel} aria-label="AURYN decision summary">
          {!crypto && (
            <>
              <section
                className={s.valueLead}
                aria-label="Atlas model valuation"
              >
                <header>
                  <span className={s.eyebrow}>
                    <img
                      src="/pace-diamond.svg"
                      width="16"
                      height="16"
                      alt=""
                    />{" "}
                    Atlas valuation
                  </span>
                  <button
                    type="button"
                    className={s.action}
                    onClick={() => onTab("Valuation")}
                  >
                    Model <ArrowUpRight size={14} />
                  </button>
                </header>
                <div
                  className={s.verdict}
                  data-tone={
                    model.cases && model.upside != null && model.upside > 10
                      ? "up"
                      : model.cases &&
                          model.upside != null &&
                          model.upside < -10
                        ? "down"
                        : "neutral"
                  }
                >
                  <strong>
                    {model.cases ? model.status : "Fair value unavailable"}
                  </strong>
                  {model.upside != null && (
                    <b>
                      {percent(model.upside, true)} <small>to fair value</small>
                    </b>
                  )}
                </div>
                <small className={s.note}>
                  {model.priceBasis === "quote" ? "Quote" : "Close"}{" "}
                  {amount(price, currency)} ·{" "}
                  {model.priceDate
                    ? dateLabel(model.priceDate)
                    : "No dated reference"}{" "}
                  · {model.primaryMethod ?? "Inputs need review"}
                </small>
              </section>
              <section className={s.scenarios} aria-label="Bear base bull">
                <header>
                  <h2>
                    {display.basis === "atlas"
                      ? "Atlas fair-value range"
                      : display.label}
                  </h2>
                </header>
                <ScenarioStrip
                  model={model}
                  display={display}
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
              <button
                type="button"
                className={s.consensusLead}
                onClick={() => onTab("Analysts")}
              >
                <span>
                  <span className={s.eyebrow}>Analyst consensus</span>
                  <small>
                    {analyst?.asOf
                      ? dateLabel(analyst.asOf)
                      : "No dated target"}{" "}
                    · {r.evidence?.source ?? "Provider"}
                  </small>
                </span>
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
                <ChevronRight size={15} />
              </button>
            </>
          )}
          <button
            type="button"
            className={s.pace}
            onClick={() => onTab("Pace")}
          >
            <span className={s.eyebrow}>
              <img src="/pace-diamond.svg" width="17" height="17" alt="" /> Pace
              · entry timing
            </span>
            <strong>{a.actionLabels.entry}</strong>
            <span className={s.paceMeta}>
              {a.paceState === "forming" ? "Provisional · " : ""}
              {a.pace == null
                ? "No zone"
                : `P${a.pace} · ${PACE_LEVELS[a.pace]}`}
              {a.actionLabels.holding !== a.actionLabels.entry &&
                " · Holder: " + a.actionLabels.holding}
            </span>
            <small>
              {a.brief.business.title}
              {a.paceDate ? " · " + dateLabel(a.paceDate) : ""}
            </small>
            <ChevronRight size={15} className={s.chevron} />
          </button>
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
              {rows.map(([label, value]) => (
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
              Multiples may be separately dated provider figures.{" "}
              {quality.listing.status === "conflicting"
                ? "Share count discrepancy; market cap withheld."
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
                  <MiniChart
                    values={affected ? [] : vals}
                    color={m.tone}
                    bars={m.unit !== "pct"}
                    labels={history.map((x) =>
                      period === "Annual"
                        ? x.end.slice(0, 4)
                        : x.end.slice(2, 7),
                    )}
                  />
                  {affected ? (
                    <small>Conflicting statements</small>
                  ) : last == null ? (
                    <small>No data</small>
                  ) : null}
                </button>
              );
            })}
          </div>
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
