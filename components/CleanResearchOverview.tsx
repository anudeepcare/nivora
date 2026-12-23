"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight, Info } from "lucide-react";
import { researchAccuracy } from "@/lib/research-accuracy";
import { atlasV2 } from "@/lib/atlas-value-v2";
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
}: {
  research: Research;
  model: ReturnType<typeof atlasV2>;
  onOpen?: () => void;
}) {
  return (
    <div className={s.atlasValue}>
      <div>
        <span className={s.eyebrow}>ATLAS · MODEL VALUE</span>
        <strong className={s.heroNumber}>
          {model.cases
            ? amount(model.cases[1], research.quote.currency)
            : "Not established"}
        </strong>
        {model.priceDate && model.price != null && (
          <small>
            Vs {amount(model.price, research.quote.currency)} close ·{" "}
            {dateLabel(model.priceDate)}
          </small>
        )}
      </div>
      <div className={s.atlasStatus}>
        <span
          data-tone={
            model.upside == null
              ? "neutral"
              : model.upside > 10
                ? "up"
                : model.upside < -10
                  ? "down"
                  : "neutral"
          }
        >
          {model.status}
        </span>
        {model.upside !== null && <b>{percent(model.upside, true)}</b>}
        {model.upside !== null && <small>Model-relative</small>}
      </div>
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
  currency,
  onOpen,
}: {
  model: ReturnType<typeof atlasV2>;
  currency: string;
  onOpen?: () => void;
}) {
  if (!model.cases)
    return (
      <div className={s.modelMissing}>
        <span>{model.reasons[0] ?? "Model inputs need review."}</span>
        {onOpen && (
          <button onClick={onOpen} type="button">
            Explore assumptions <ChevronRight size={14} />
          </button>
        )}
      </div>
    );
  return (
    <div className={s.caseStrip}>
      {model.cases.map((value, i) => (
        <div key={i} data-tone={i === 0 ? "down" : i === 2 ? "up" : "neutral"}>
          <span>{["Bear", "Base", "Bull"][i]}</span>
          <strong>{amount(value, currency)}</strong>
          <small>
            {model.price ? percent((value / model.price - 1) * 100, true) : "—"}
          </small>
        </div>
      ))}
    </div>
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
    ["Market cap", amount(cap, currency, true)],
    [
      "52-week closing range",
      closingRange
        ? closingRange.map((n) => amount(n, currency)).join(" – ")
        : "—",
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
    [
      "Operating margin",
      percent(quality.metrics.find((x) => x.key === "operatingMargin")?.value),
    ],
    [
      "Net income",
      amount(
        quality.metrics.find((x) => x.key === "netIncome")?.value,
        p?.currency ?? currency,
        true,
      ),
    ],
    [
      model.family === "infrastructure" ? "Reported FCF*" : "Free cash flow",
      amount(fcf, p?.currency ?? currency, true),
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
      <section className={s.decisionBar} aria-label="AURYN decision summary">
        <button type="button" className={s.pace} onClick={() => onTab("Pace")}>
          <span className={s.eyebrow}>
            <img src="/pace-diamond.svg" width="17" height="17" alt="" /> PACE ·
            ENTRY TIMING
          </span>
          <strong>{a.actionLabels.entry}</strong>
          {a.actionLabels.holding !== a.actionLabels.entry && (
            <small>Existing holder: {a.actionLabels.holding}</small>
          )}
          <small>
            {a.paceState === "forming" ? "Provisional · " : ""}
            {a.pace == null ? "No zone" : `P${a.pace} · ${PACE_LEVELS[a.pace]}`}
            {a.paceDate ? " · " + dateLabel(a.paceDate) : ""}
          </small>
          {model.upside !== null &&
            model.upside > 10 &&
            !/^(Buy|Add|Start)\b/i.test(a.actionLabels.entry) && (
              <small title={a.brief.business.reason}>
                Value and timing differ · Pace checks business and entry
                conditions.
              </small>
            )}
          <ChevronRight size={16} className={s.chevron} />
        </button>
        {!crypto && (
          <AtlasSummary
            research={r}
            model={model}
            onOpen={() => onTab("Valuation")}
          />
        )}
        {!crypto && (
          <button
            type="button"
            className={s.consensusLead}
            onClick={() => onTab("Analysts")}
          >
            <span className={s.eyebrow}>ANALYST CONSENSUS</span>
            <strong>{amount(analyst?.target, currency)}</strong>
            <small>
              {analyst?.change != null
                ? percent(analyst.change, true) + " vs close"
                : "No qualified target"}
              {analyst?.asOf ? " · " + dateLabel(analyst.asOf) : ""}
            </small>
            <ChevronRight size={16} className={s.chevron} />
          </button>
        )}
      </section>
      <div className={s.mainGrid}>
        <section className={s.chartPanel} aria-label="Price history">
          {chart}
        </section>
        <section className={s.factsPanel} aria-label="Key metrics">
          <header>
            <div>
              <h2>Key metrics</h2>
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
                    a.signals.find((x) => x.label === "Drawdown")?.value,
                  )}
                </dd>
              </div>
            </dl>
          )}
          {!crypto && (
            <small className={s.note}>
              {model.family === "infrastructure"
                ? "* Capital expenditure component coverage needs filing reconciliation. "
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
        <section
          className={s.valuationPanel}
          aria-label="Model assumptions and analyst confidence"
        >
          <header>
            <div>
              <h2>Valuation range</h2>
              <small>
                {model.methods.length
                  ? model.methods.map((m) => m.name).join(" + ")
                  : "Separate company value from analyst expectations"}{" "}
                ·{" "}
                {model.priceDate
                  ? dateLabel(model.priceDate)
                  : "No reference close"}
              </small>
            </div>
            <button
              type="button"
              className={s.action}
              onClick={() => onTab("Valuation")}
            >
              Valuation <ArrowUpRight size={15} />
            </button>
          </header>
          <ScenarioStrip
            model={model}
            currency={currency}
            onOpen={() => onTab("Valuation")}
          />
          {analyst?.low != null && analyst.high != null && (
            <div className={s.targets}>
              <span>12-month analyst range</span>
              <strong>
                {amount(analyst.low, currency)}
                <i /> {amount(analyst.target, currency)}
                <i /> {amount(analyst.high, currency)}
              </strong>
            </div>
          )}
        </section>
      )}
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
                  <small>
                    {affected
                      ? "Conflicting statements"
                      : latest
                        ? dateLabel(latest.end)
                        : "No data"}
                  </small>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <div className={s.bottomGrid}>
        <section className={s.factsPanel}>
          <header>
            <h2>Investment context</h2>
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
          <button
            type="button"
            className={s.action}
            onClick={() => onTab("Pace")}
          >
            Review accumulation conditions <ChevronRight size={15} />
          </button>
        </section>
        <section className={s.factsPanel}>
          <header>
            <h2>Evidence & sources</h2>
            {onPeers && !crypto && (
              <button type="button" className={s.action} onClick={onPeers}>
                Compare peers <ArrowUpRight size={15} />
              </button>
            )}
          </header>
          <p className={s.note}>
            {quality.checks.filter((x) => x.status === "conflicting").length
              ? "Discrepancies detected."
              : "Available evidence is dated, not independently audited."}
          </p>
          <details>
            <summary>
              <Info size={14} /> Data and methodology
            </summary>
            <dl className={s.context}>
              {quality.checks.map((c, i) => (
                <div key={i}>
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
    </div>
  );
}
