"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import {
  selectPriceReference,
  settledEarningsRatios,
} from "@/lib/price-reference";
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
import { datedAtlas, type AtlasTarget } from "@/lib/reference-atlas";
import { Help } from "./Ui";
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
/** The same headline and comparison basis must follow the scenarios on both routes. */
export function ScenarioHeading({
  model,
  display,
  currency,
  onOpen,
  children,
}: {
  model: ReturnType<typeof atlasV2>;
  display: ScenarioDisplay;
  currency: string;
  onOpen?: () => void;
  children?: ReactNode;
}) {
  const isAtlas = display.basis === "atlas";
  const divergent =
    isAtlas &&
    model.status === "High sensitivity" &&
    model.primaryMethod === "Earnings model" &&
    model.methods.length > 1;
  const title = isAtlas
    ? divergent
      ? "Atlas · Earnings model"
      : "Atlas fair value"
    : display.values
      ? display.label
      : display.review
        ? "Atlas valuation"
        : "Scenario explorer";
  return (
    <header className={s.scenarioHead} data-scenario-basis={display.basis}>
      <div className={s.headingLine}>
        <div className={s.withHelp}>
          <h2>{title}</h2>
          <Help label={title}>
            {isAtlas ? (
              <>
                <p>
                  {display.detail} · {display.label} · Atlas R86.8
                </p>
                <p>
                  Atlas compares the base case with the dated{" "}
                  {model.priceBasis === "quote" ? "quote" : "close"}. Bear and
                  bull use less and more favorable assumptions. Percentages
                  compare each case with that price. Analyst targets appear
                  separately in Forecasts.
                </p>
                {display.rates && (
                  <p data-rate-test="">
                    <strong>What changes with the discount rate?</strong>
                    <br />
                    9% · {amount(display.rates.at9, currency)}
                    <br />
                    10% · {amount(display.rates.at10, currency)} (base)
                    <br />
                    11% · {amount(display.rates.at11, currency)}
                    <br />
                    All other assumptions stay fixed.{" "}
                    {display.rates.changesSide
                      ? "The estimates span the reference price."
                      : "All three estimates stay on the same side of the reference price."}
                  </p>
                )}
                {display.expectations && (
                  <div data-price-expectations="">
                    <strong>{display.expectations.title}</strong>
                    <p>{display.expectations.explanation}</p>
                    <table
                      style={{
                        width: "100%",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      <thead>
                        <tr>
                          <th style={{ textAlign: "left" }}>Required return</th>
                          <th style={{ textAlign: "right" }}>Implied rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            ["9%", display.expectations.at9],
                            ["10%", display.expectations.at10],
                            ["11%", display.expectations.at11],
                          ] as const
                        ).map(([r, n]) => (
                          <tr key={r}>
                            <td>{r}</td>
                            <td style={{ textAlign: "right" }}>
                              {(n * 100).toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {display.expectations.comparison && (
                      <p>{display.expectations.comparison}</p>
                    )}
                  </div>
                )}
                {display.checks && (
                  <p data-model-checks="">
                    <strong>Evidence check</strong>
                    <br />
                    {display.checks}
                  </p>
                )}
                {model.status === "Near fair value" && (
                  <p>
                    Near fair value means the Atlas base is within 10% of the
                    reference price.
                  </p>
                )}
                <p>
                  Pace also checks entry timing and business risk. A discount to
                  the base case alone cannot qualify a purchase. A recovery
                  threshold is a reason to recheck the price and valuation,
                  never an automatic buy target. A P1 trend entry can qualify
                  within the fair-value range when business and momentum checks
                  pass.
                </p>
              </>
            ) : (
              <>
                <p>{display.detail}</p>
                {!display.values && !display.review && (
                  <p>
                    Price what-if applies the selected move above and below the
                    reference price. It is an illustration only.
                  </p>
                )}
              </>
            )}
            {display.review && display.review !== display.detail && (
              <p>{display.review}</p>
            )}
            {display.review && model.cases && (
              <p>
                <strong>Excluded from fair value</strong>
                <br />
                {model.cases
                  .map(
                    (v, i) =>
                      ["Bear", "Base", "Bull"][i] + " " + amount(v, currency),
                  )
                  .join(" · ")}
                {model.priceDate && model.price && (
                  <>
                    <br />
                    Vs {amount(model.price, currency)} ·{" "}
                    {dateLabel(model.priceDate)}
                  </>
                )}
              </p>
            )}
            {model.methods.map((method) => (
              <p key={method.name}>
                <strong>{method.name}</strong>
                <br />
                {method.inputs}
              </p>
            ))}
            {model.reasons
              .filter((reason) => reason !== display.detail)
              .map((reason) => (
                <p key={reason}>{reason}</p>
              ))}
            {children}
          </Help>
        </div>
        {display.review && (
          <span
            className={s.valuationStatus}
            data-atlas-status="High sensitivity"
          >
            {display.values ? "Atlas under review" : "Under review"}
          </span>
        )}
        {isAtlas && (
          <span className={s.valuationStatus} data-atlas-status={model.status}>
            {model.status}
          </span>
        )}
      </div>
      {isAtlas &&
        (!divergent || display.methodBases) &&
        model.primaryMethod && (
          <small className={s.methodName}>
            {display.methodBases ? (
              <>
                Earnings {amount(display.methodBases.earnings, currency)} · Cash
                flow {amount(display.methodBases.cash, currency)}
              </>
            ) : (
              model.primaryMethod
            )}
          </small>
        )}
      {isAtlas && display.methodNote && (
        <small className={s.sourceDate} data-method-comparison="true">
          {display.methodNote}
        </small>
      )}
      {display.observed && (
        <small className={s.sourceDate}>
          {display.analystCount
            ? display.analystCount +
              (display.analystCount === 1 ? " analyst" : " analysts") +
              " · "
            : ""}
          Targets as of {dateLabel(display.observed)}
        </small>
      )}
      {display.fiscalEnd && (
        <small className={s.sourceDate}>
          FY ending {dateLabel(display.fiscalEnd)} · What-if
        </small>
      )}
      {(display.values || onOpen) && (
        <div className={s.headingLine}>
          {display.values && (
            <small>
              {display.reference != null && display.date
                ? "Vs " +
                  amount(display.reference, currency) +
                  (display.referenceBasis === "settled-close"
                    ? " close"
                    : display.referenceBasis === "quote"
                      ? " quote"
                      : "") +
                  " · " +
                  dateLabel(display.date)
                : "No dated comparison price"}
            </small>
          )}
          {onOpen && (
            <button className={s.action} type="button" onClick={onOpen}>
              {display.basis === "analyst-band" ? "Forecasts" : "Valuation"}{" "}
              <ArrowUpRight size={15} />
            </button>
          )}
        </div>
      )}
    </header>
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
  if (display?.review && !display.values)
    return (
      <p className={s.reviewLine}>
        The model needs a closer look. No complete analyst range is available.
      </p>
    );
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
                {analystBand
                  ? ["Low", "Mean", "High"][i]
                  : ["Bear", "Base", "Bull"][i]}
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
          Illustration only · {dateLabel(stress.asOf)}{" "}
          {stress.basis === "quote" ? "quote" : "close"}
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
      {!cases && (
        <div className={s.modelMissing}>
          <span>
            {display
              ? "No comparable range"
              : (model.reasons[0] ?? "Model inputs need review.")}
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
  move,
  onMove,
}: {
  research: Research;
  chart: ReactNode;
  asOf: number;
  fiscalEnd?: string;
  onTab: (tab: AtlasTarget) => void;
} & PriceStress) {
  // Switching tabs or inspecting a chart should not rerun the statement and
  // valuation checks. Only Pace freshness depends on the current clock.
  const quality = useMemo(() => researchAccuracy(r), [r]);
  const model = useMemo(() => atlasV2(r), [r]);
  const display = useMemo(() => equityScenarioDisplay(r, model), [r, model]);
  const a = datedAtlas(quality.atlas, asOf),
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
  const hasFinancialMetrics = history.some((row) =>
    metrics.some((m) => finite(row[m.key])),
  );
  const currentRevenue = quality.metrics.find(
    (x) => x.key === "revenue",
  )?.value;
  const fcf = quality.metrics.find((x) => x.key === "fcf")?.value;
  const growth = quality.metrics.find((x) => x.key === "growth")?.value;
  const cap =
    quality.cap ??
    (quality.listing.status !== "conflicting" ? quality.rawCap : null);
  const multiples = e?.multiples ?? {};
  const trailing = e?.trailingEps;
  const filed = e?.filedEps;
  const matchingEps =
    filed &&
    e?.earnings?.find(
      (row) =>
        row.period === filed.period &&
        row.date <= r.retrievedAt.slice(0, 10) &&
        row.actual != null,
    );
  const closeRatios = useMemo(() => settledEarningsRatios(r), [r]);
  const rows = [
    [
      quality.cap == null ? "Reported market cap" : "Market cap",
      amount(cap, currency, true),
    ],
    ["Revenue growth", percent(growth, true)],
    ...(filed
      ? [["GAAP diluted EPS · quarter", amount(filed.value, filed.currency)]]
      : []),
    [
      "Diluted EPS · TTM",
      trailing ? amount(trailing.value, trailing.currency) : "—",
    ],
    [
      closeRatios?.ttm != null ? "P/E · TTM" : "Reported P/E",
      closeRatios?.ttm != null
        ? closeRatios.ttm.toFixed(1) + "×"
        : !trailing && positive(multiples.TrailingPE)
          ? multiples.TrailingPE.toFixed(1) + "×"
          : "—",
    ],
    [
      closeRatios?.ntm != null ? "P/E · NTM" : "Reported forward P/E",
      closeRatios?.ntm != null
        ? closeRatios.ntm.toFixed(1) + "×"
        : !trailing?.ntm && positive(multiples.ForwardPE)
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
  // The P1 trend exception and the technical zone describe different things.
  // Use only published Atlas cases here. A target or a what-if is never a discount.
  const trendEntry =
    a.eligiblePace === 1 && a.actionLabels.entry === "Buy · trend";
  const noDiscount =
    display.basis === "atlas" &&
    display.values &&
    display.reference != null &&
    display.values[1] <= display.reference;
  // Format the published reason only. Keep every condition and threshold
  // from the shared decision, including any checks added in future.
  const checks = a.entryReason?.startsWith("Needs ")
    ? a.entryReason.slice(6).split(" · ")
    : [];
  const recovery = checks.map((check) =>
    check
      .replace("P3+ at month-end", "P3 or P4 at month-end")
      .replace("(200D)", "(200-day average)")
      .replace("above 200D", "above the 200-day average"),
  );
  const nextCheck =
    recovery.find((check) => check.startsWith("Close above ")) ?? recovery[0];
  const timingReason =
    a.entryReason === "P1 · Above Atlas fair value"
      ? "The price is above Atlas fair value."
      : a.entryReason;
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
          <div className={s.paceCard}>
            <button
              type="button"
              className={s.pace}
              data-pace-hero=""
              onClick={() => onTab("Pace")}
            >
              <span className={s.paceCaption}>
                <i aria-hidden="true" />
                Pace · entry timing
              </span>
              <strong>{a.actionLabels.entry}</strong>
              <small>
                {nextCheck ??
                  timingReason ??
                  (trendEntry
                    ? noDiscount
                      ? "Trend entry above the 200-day average, without a discount."
                      : "Above 200-day average · Business checks pass"
                    : (a.context?.title ?? a.brief.business.title))}
              </small>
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
                <span>
                  {a.pace == null ? (
                    "No current zone"
                  ) : (
                    <b title={PACE_LEVELS[a.pace]}>
                      P{a.pace}{" "}
                      {a.paceState === "forming" ? "forming" : "confirmed"}
                    </b>
                  )}
                </span>
                {a.eligiblePace != null && a.eligiblePace !== a.pace && (
                  <span className={s.eligible}>
                    Confirmed P{a.eligiblePace}
                  </span>
                )}
                {a.actionLabels.holding !== a.actionLabels.entry && (
                  <span className={s.holder}>
                    If owned · <b>{a.actionLabels.holding}</b>
                  </span>
                )}
              </span>
              <span className={s.paceDate}>
                {a.paceDate && dateLabel(a.paceDate)}
                <ArrowUpRight size={19} aria-hidden="true" />
              </span>
            </button>
            {recovery.length > 0 && (
              <details className={s.recovery} key={r.company.symbol}>
                <summary>
                  {display.basis === "atlas" && model.status === "Undervalued"
                    ? "Below fair value. Still needed"
                    : recovery.length === 1
                      ? "What this check means"
                      : `${recovery.length} checks before entry`}
                </summary>
                <ul>
                  {recovery.map((check) => (
                    <li key={check}>{check}</li>
                  ))}
                </ul>
                <p>
                  Recheck Pace when these conditions are met. A price threshold
                  alone does not confirm an entry.
                </p>
              </details>
            )}
          </div>
          {!crypto && (
            <>
              <section
                className={s.scenarios}
                aria-label={
                  display.basis === "analyst-band"
                    ? "Analyst target range"
                    : display.review
                      ? "Atlas review"
                      : "Bear base bull"
                }
              >
                <ScenarioHeading
                  model={model}
                  display={display}
                  currency={currency}
                  onOpen={() =>
                    onTab(
                      display.basis === "analyst-band"
                        ? "Analysts"
                        : "Valuation",
                    )
                  }
                />
                <ScenarioStrip
                  research={r}
                  model={model}
                  display={display}
                  move={move}
                  onMove={onMove}
                  currency={currency}
                />
              </section>
              {display.basis !== "analyst-band" && analyst && (
                <button
                  type="button"
                  className={s.consensusLead}
                  onClick={() => onTab("Analysts")}
                >
                  <span>
                    <span className={s.eyebrow}>Analyst consensus</span>
                    <small>
                      {dateLabel(analyst.asOf)}
                      {r.evidence?.consensus?.targetAnalysts
                        ? " · " +
                          r.evidence.consensus.targetAnalysts +
                          " analysts"
                        : ""}
                    </small>
                    {analyst.change != null &&
                      analyst.referencePrice != null && (
                        <small>
                          Vs {amount(analyst.referencePrice, currency)}{" "}
                          {analyst.referenceBasis === "settled-close"
                            ? "close"
                            : "quote"}
                          {analyst.referenceAsOf &&
                          analyst.referenceAsOf.slice(0, 10) !==
                            analyst.asOf.slice(0, 10)
                            ? " · " + dateLabel(analyst.referenceAsOf)
                            : ""}
                        </small>
                      )}
                  </span>
                  <span className={s.inlineNumber}>
                    <strong>{amount(analyst.target, currency)}</strong>
                    {analyst.change != null && (
                      <small
                        data-tone={
                          analyst.change > 0
                            ? "up"
                            : analyst.change < 0
                              ? "down"
                              : "neutral"
                        }
                      >
                        {percent(analyst.change, true)}
                      </small>
                    )}
                  </span>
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
              <div className={s.withHelp}>
                <h2>Market & value metrics</h2>
                {!crypto && (
                  <Help label="Market and value metrics">
                    <p>
                      Reported multiples may have different observation dates.
                      Revenue and margins use the indicated reporting period.
                    </p>
                    {filed && (
                      <p>
                        <strong>
                          GAAP diluted EPS {amount(filed.value, filed.currency)}
                        </strong>
                        <br />
                        Quarter ended {dateLabel(filed.period)} · {filed.source}
                        {filed.quarterCheck === "cross-checked" &&
                          " · Q4 · statement cross-check"}
                        {matchingEps && (
                          <>
                            <br />
                            Provider EPS {matchingEps.actual?.toFixed(2)} ·
                            Estimate{" "}
                            {matchingEps.estimate?.toFixed(2) ?? "unavailable"}.
                            {matchingEps.basisReview
                              ? " The accounting bases may differ."
                              : " Provider figures may include adjustments."}
                          </>
                        )}
                      </p>
                    )}
                    {trailing && (
                      <p>
                        <strong>Diluted EPS · TTM</strong>
                        <br />
                        {trailing.source} · {dateLabel(trailing.periodEnd)} ·{" "}
                        {amount(trailing.value, trailing.currency)}
                        {trailing.status === "divergent" && (
                          <>
                            <br />
                            {trailing.source === "SentiSense"
                              ? "Four consecutive diluted quarters support this value. EODHD reported " +
                                amount(trailing.eodhd, trailing.currency)
                              : "Quarterly evidence is incomplete. SentiSense reported " +
                                amount(trailing.sentisense, trailing.currency)}
                            .
                          </>
                        )}
                      </p>
                    )}
                    {closeRatios && (
                      <p>
                        <strong>Closing price</strong>{" "}
                        {amount(closeRatios.close, currency)} ·{" "}
                        {dateLabel(closeRatios.date)}.
                        {closeRatios.ttm != null &&
                          " TTM uses the selected diluted EPS."}
                        {closeRatios.ntm != null && trailing?.ntm && (
                          <>
                            {" "}
                            NTM uses SentiSense adjusted EPS of{" "}
                            {amount(trailing.ntm.value, currency)} for the next
                            12 months, updated{" "}
                            {dateLabel(trailing.ntm.refreshed)}. Atlas uses
                            fiscal-year estimates separately.
                          </>
                        )}
                      </p>
                    )}
                    {model.family === "infrastructure" && (
                      <p>Capital expenditure needs filing reconciliation.</p>
                    )}
                    {quality.listing.status === "conflicting" ? (
                      <p>Share counts disagree, so market cap is withheld.</p>
                    ) : (
                      quality.cap == null && (
                        <p>
                          Reported market cap has not been independently
                          reconciled.
                        </p>
                      )
                    )}
                  </Help>
                )}
              </div>
              {!crypto && (!reportedMetrics.length || p) && (
                <small>
                  {!reportedMetrics.length
                    ? "No dated metrics"
                    : p
                      ? `${quality.periodBasis} · ${dateLabel(p.end)}`
                      : null}
                </small>
              )}
            </div>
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
          <div className={s.metricLinks}>
            <Help label="Evidence & sources" trigger="Business & risk">
              <p>
                <strong>{a.brief.business.title}</strong>
                <br />
                {a.brief.business.reason}
              </p>
              <p>
                <strong>Primary risk</strong>
                <br />
                {a.brief.risk}
              </p>
              {quality.checks.map((c) => (
                <p key={c.label}>
                  <strong>
                    {c.label} · {c.status}
                  </strong>
                  <br />
                  {c.detail}
                </p>
              ))}
            </Help>
            {!crypto && (
              <button
                type="button"
                className={s.action}
                aria-label="Open financial statements"
                onClick={() => onTab("Financials")}
              >
                Financials <ArrowUpRight size={15} />
              </button>
            )}
          </div>
        </section>
      </div>
      {!crypto && (
        <section className={s.financialPanel} aria-label="Financial trends">
          <header>
            <div>
              <div className={s.withHelp}>
                <h2>Business performance</h2>
                <Help label="Business performance">
                  <p>
                    TTM covers the trailing twelve months. Each chart shows up
                    to eight comparable periods in the same currency.
                  </p>
                  <p>
                    A dash indicates missing or conflicting data. Open a metric
                    for the financial statements.
                  </p>
                </Help>
              </div>
              <small>
                {latest && hasFinancialMetrics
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
          {hasFinancialMetrics && (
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
                if (!affected && !vals.some(finite)) return null;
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
                    ) : (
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
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
