"use client";
import { useMemo, useState } from "react";
import { atlasTrends } from "@/lib/atlas-trends";
import type { Research } from "@/lib/types";
import {
  atlasEvidence,
  datedAtlas,
  atlasHorizonLabel,
  type AtlasSignal,
  type AtlasTarget,
} from "@/lib/reference-atlas";
import { amount, percent, dateLabel, comparisonScale } from "@/lib/format";
import s from "./ReferenceAtlas.module.css";
import PaceMonthHistory from "./PaceMonthHistory";

const coordinates = [
  [150, 34],
  [255, 89],
  [261, 194],
  [150, 254],
  [39, 194],
  [38, 86],
];
function reading(signal: AtlasSignal, currency: string) {
  if (signal.valueLabel) return signal.valueLabel;
  if (signal.value === null)
    return signal.label === "Value" ? "Unverified" : "—";
  if (signal.unit === "percent") return percent(signal.value);
  if (signal.unit === "money") return amount(signal.value, currency, true);
  return signal.unit === "count"
    ? String(signal.value)
    : signal.value.toFixed(1);
}
export default function ReferenceAtlas({
  research,
  asOf,
  fiscalEnd,
  onTab,
}: {
  research: Research;
  asOf?: number;
  fiscalEnd?: string;
  onTab: (tab: AtlasTarget) => void;
}) {
  const evidence = useMemo(
    () => atlasEvidence(research, fiscalEnd),
    [research, fiscalEnd],
  );
  const m = datedAtlas(evidence, asOf ?? Date.parse(research.retrievedAt));
  const crypto = research.company.assetType === "crypto";
  const combined = m.actionLabels.entry === m.actionLabels.holding;
  const actionText = (label: string) =>
    crypto && label === "Review business" ? "Review network risk" : label;
  const { referenceRange } = m;
  const modeled = m.cases.length === 3;
  const prices = modeled
    ? m.cases.map((c) => c.value)
    : (referenceRange?.values ?? []);
  const currency = referenceRange?.currency ?? m.outcome.currency;
  const reference = m.reference?.currency === currency ? m.reference : null;
  const scale = comparisonScale(prices, reference?.price);
  const rangeCards = modeled
    ? m.cases.map((item) => ({
        label: item.label,
        tone: item.tone,
        value: amount(item.value, m.outcome.currency),
        caption:
          item.annual == null ? null : `${percent(item.annual)} annualized`,
      }))
    : referenceRange
      ? referenceRange.values.map((value, index) => ({
          label: referenceRange.labels[index],
          tone: ["orange", "cyan", "violet"][index],
          value: amount(value, referenceRange.currency),
          caption:
            referenceRange.source === "history"
              ? ["Lower bound", "Historical base", "Upper bound"][index]
              : "Published target",
        }))
      : ["Bear", "Base", "Bull"].map((label) => ({
          label,
          tone: undefined,
          value: "—",
          caption: "Not available",
        }));
  const trends = useMemo(() => atlasTrends(research), [research]);
  const [selected, setSelected] = useState(0);
  const signal = m.signals[selected],
    b = m.brief,
    glow =
      "atlas-glow-" + research.company.symbol.replace(/[^a-zA-Z0-9]/g, "-");
  const centerLabel =
    signal.metricLabel ??
    (
      {
        Business: "REV GROWTH",
        Value: "BASE CASE",
        Momentum: "RSI · 14",
        Catalysts: "NEXT EARNINGS",
        Ownership: "OWNER TREND",
        Risk: "RISK",
      } as Record<string, string>
    )[signal.label];
  const centerValue = reading(signal, b.businessNumbers.currency);
  const values = [
    {
      label: "Revenue",
      value: amount(
        b.businessNumbers.revenue,
        b.businessNumbers.currency,
        true,
      ),
      detail: b.period
        ? `Reported ${dateLabel(b.period)}`
        : "Reporting period unavailable",
      target: "Financials" as const,
      tone: "cyan",
    },
    {
      label: "Revenue growth",
      value: percent(b.businessNumbers.revenueGrowth),
      detail: "Comparable reported periods",
      target: "Financials" as const,
      tone: "cyan",
    },
    {
      label: "Free cash flow",
      value: amount(b.businessNumbers.fcf, b.businessNumbers.currency, true),
      detail: "Reported cash after capital spending",
      target: "Financials" as const,
      tone: "violet",
    },
    {
      label: "Operating margin",
      value: percent(b.businessNumbers.operatingMargin),
      detail: "Operating income / revenue",
      target: "Financials" as const,
      tone: "violet",
    },
    {
      label: "Weighted-share change",
      value: percent(b.businessNumbers.dilution),
      detail: "Comparable reported periods; not a price return",
      target: "Financials" as const,
      tone: "violet",
    },
    {
      label: "RSI · 14",
      value: b.timing.rsi == null ? "—" : b.timing.rsi.toFixed(1),
      detail: "Completed daily prices",
      target: "Technicals" as const,
      tone: "orange",
    },
  ];
  return (
    <section className={s.atlas} aria-label="Decision Atlas">
      <div className={s.stage} data-stock-overview={crypto ? undefined : ""}>
        <aside className={s.action} aria-label="Pace and decision conditions">
          <header className={s.signature} data-pace-summary="">
            <span className={s.actionReading}>
              <img src="/pace-diamond.svg" width="21" height="21" alt="" />{" "}
              Current Pace
            </span>
            <strong>
              {m.pace === null
                ? "Pace unavailable"
                : "P" +
                  m.pace +
                  " · " +
                  [
                    "Pause",
                    "Watch",
                    "Start small",
                    "Build gradually",
                    "Deep zone",
                  ][m.pace]}
            </strong>
            {m.pace !== null && (
              <svg
                className="atlas-dial"
                viewBox="0 0 156 92"
                aria-hidden="true"
              >
                {["#ca852c", "#667e9b", "#168678", "#347aca", "#7253c7"].map(
                  (ink, i) => (
                    <g key={ink} transform={`rotate(${i * 36} 78 78)`}>
                      {Array.from({ length: 12 }, (_, tick) => (
                        <path
                          key={tick}
                          d="M6 78H24"
                          stroke={ink}
                          opacity={m.pace === i ? 1 : 0.35}
                          strokeWidth="2.4"
                          transform={`rotate(${tick * 3 + 1.5} 78 78)`}
                        />
                      ))}
                      {m.pace === i && (
                        <rect
                          x="8"
                          y="71"
                          width="14"
                          height="14"
                          rx="3"
                          transform="rotate(18 78 78) rotate(45 15 78)"
                          fill={ink}
                          stroke="var(--card)"
                          strokeWidth="2"
                        />
                      )}
                    </g>
                  ),
                )}
                <text
                  x="78"
                  y="76"
                  textAnchor="middle"
                  fontSize="32"
                  fontWeight="650"
                  fill="var(--journal-accent)"
                >
                  P{m.pace}
                </text>
              </svg>
            )}
            <small
              title={
                m.paceState === "forming"
                  ? "Current forming Pace · Provisional · can change"
                  : m.pace == null
                    ? "No current reading"
                    : "Completed month"
              }
            >
              {m.pace == null
                ? m.hasCompleted
                  ? "No recent price reading"
                  : "No eligible reading"
                : m.paceState === "forming"
                  ? "Provisional"
                  : "Completed month"}
              {m.paceDate ? " · " + dateLabel(m.paceDate) : ""}
            </small>
            <button
              className="auryn-inline-link"
              type="button"
              onClick={() => onTab("Pace")}
            >
              Open Pace evidence{" "}
              <svg
                width="15"
                height="15"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <path
                  d="M3 13 13 3M4 3h9v9"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  fill="none"
                />
              </svg>
            </button>
          </header>
          {m.context && !crypto && (
            <div className={s.rationale} data-decision-rows="">
              <strong>{m.context.title}</strong>
              {m.targetComparison && (
                <button type="button" onClick={() => onTab("Analysts")}>
                  <span>Analyst target</span>
                  <b>
                    {amount(m.targetComparison.target, research.quote.currency)}
                  </b>
                  {m.targetComparison.change != null &&
                    m.targetComparison.referenceStatus === "current" && (
                      <span
                        title={`Compared with ${amount(m.targetComparison.referencePrice, research.quote.currency)}`}
                      >
                        {percent(m.targetComparison.change, true)}
                        <span className="sr-only">
                          {" "}
                          vs{" "}
                          {amount(
                            m.targetComparison.referencePrice,
                            research.quote.currency,
                          )}
                        </span>
                      </span>
                    )}
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                  >
                    <path
                      d="M3 13 13 3M4 3h9v9"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      fill="none"
                    />
                  </svg>
                </button>
              )}
            </div>
          )}
          <dl data-atlas-facts="">
            {m.hasCompleted && m.paceState !== "confirmed" && (
              <div>
                <dt aria-label="Last completed Pace">Prior Pace</dt>
                <dd>
                  P{b.accumulation.multiplier} ·{" "}
                  {dateLabel(b.accumulation.date!)}
                </dd>
              </div>
            )}
            <div>
              <dt>Key risk</dt>
              <dd>{b.risk}</dd>
            </div>
          </dl>
          <details className={s.stanceDetails}>
            <summary>
              {m.pace == null
                ? "Separate company assessment"
                : "Why this reading?"}
            </summary>
            {m.pace == null && (
              <p>
                The company model can assess the business independently. No
                current price zone is available.
              </p>
            )}
            <dl className={s.holding} aria-label="Model stance">
              {combined ? (
                <div className={s.combined}>
                  <dt>New purchase &amp; existing holding</dt>
                  <dd>{actionText(m.actionLabels.entry)}</dd>
                </div>
              ) : (
                <>
                  <div>
                    <dt>New purchase</dt>
                    <dd>{actionText(m.actionLabels.entry)}</dd>
                  </div>
                  <div>
                    <dt>Existing holding</dt>
                    <dd>{actionText(m.actionLabels.holding)}</dd>
                  </div>
                </>
              )}
            </dl>
            {m.pace != null && <p>{m.paceReason}</p>}
            {m.context && !crypto && (
              <div className={s.notes}>
                {" "}
                <p>{m.context.why}</p>
                <p>
                  <b>What to watch</b> · {m.context.next}
                </p>
                {m.targetComparison?.change != null &&
                  m.targetComparison.change > 0 &&
                  ["Avoid", "Wait"].some((word) =>
                    m.actionLabels.entry.startsWith(word),
                  ) && (
                    <p>
                      Analysts see upside if their assumptions hold. The target
                      gap measures potential return, not the likelihood of
                      reaching it.
                    </p>
                  )}
                {m.targetComparison && (
                  <small>
                    Updated {dateLabel(m.targetComparison.asOf)}
                    {m.targetComparison.referenceAsOf
                      ? " · Reference " +
                        dateLabel(m.targetComparison.referenceAsOf)
                      : ""}
                  </small>
                )}
              </div>
            )}
            <small>
              Independent model condition, not an order or personal
              recommendation.{" "}
            </small>
          </details>
          {m.pace == null && <p>{m.paceReason}</p>}
        </aside>
        {!crypto && (
          <div className={s.lower} data-outcomes="">
            <section className={s.scenarios}>
              <header>
                <span className={s.eyebrow}>
                  {referenceRange?.title ??
                    (modeled ? "Modeled range" : "Outcome range")}{" "}
                  {atlasHorizonLabel(m.horizon)
                    ? `· ${atlasHorizonLabel(m.horizon)}`
                    : ""}
                </span>
                <button
                  className="auryn-inline-link"
                  type="button"
                  onClick={() => onTab("Valuation")}
                >
                  {modeled ? "Open model" : "Open Scenarios"}{" "}
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                  >
                    <path
                      d="M3 13 13 3M4 3h9v9"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      fill="none"
                    />
                  </svg>
                </button>
              </header>
              {prices.length === 3 && reference && scale.marker && (
                <div data-price-key="">
                  Reference <b>{amount(reference.price, currency)}</b> ·{" "}
                  {dateLabel(reference.asOf)}
                </div>
              )}
              <div className={s.caseGrid} data-trio="">
                {rangeCards.map((card, index) => (
                  <button
                    key={card.label}
                    data-tone={card.tone}
                    data-outcome={["bear", "base", "bull"][index]}
                    onClick={() => onTab("Valuation")}
                  >
                    <span>{card.label}</span>
                    <strong data-length={scale.size}>{card.value}</strong>
                    {prices.length === 3 && (
                      <span data-value-bar="" aria-hidden="true">
                        <i style={scale.bar(prices[index])} />
                        {scale.marker && <b style={scale.marker} />}
                      </span>
                    )}
                    {scale.gap(prices[index]) && (
                      <small data-gap="">{scale.gap(prices[index])}</small>
                    )}
                    {card.caption && <small>{card.caption}</small>}
                  </button>
                ))}
              </div>
              {scale.comparison && <p data-case-note="">{scale.comparison}</p>}
              {modeled ? (
                <>
                  <p className={s.outcomeBasis}>
                    {m.outcome.method}
                    {m.outcome.asOf && (
                      <> · Model dated {dateLabel(m.outcome.asOf)}</>
                    )}
                    {m.outcome.end && <> · Ends {dateLabel(m.outcome.end)}</>}
                  </p>
                  <details className={s.modelNotes}>
                    <summary>Model assumptions and limits</summary>
                    <p>{m.outcome.caveat}</p>
                  </details>
                </>
              ) : referenceRange ? (
                <p>
                  {referenceRange.note}
                  {referenceRange.asOf && (
                    <>
                      {" "}
                      {referenceRange.source === "history"
                        ? "Reference price dated"
                        : "Observed"}{" "}
                      {dateLabel(referenceRange.asOf)}.
                    </>
                  )}
                </p>
              ) : (
                <p>{m.outcome.caveat}</p>
              )}
            </section>
          </div>
        )}
        <section className={s.copy} data-business-read="">
          <span className={s.eyebrow}>
            {crypto ? "Network" : "Business"} overview
          </span>
          <h2>{b.business.title}</h2>
          <div className={s.active} aria-live="polite">
            <small>{centerLabel || signal.label}</small>
            <strong>{reading(signal, b.businessNumbers.currency)}</strong>
            {signal.label === "Value" && signal.value === null ? (
              <p>
                A verified valuation range is not available from the supplied
                inputs. See the evidence checks below; conditional scenarios
                remain separate.
              </p>
            ) : (
              <p>{signal.detail}</p>
            )}
            <button
              className="auryn-inline-link"
              type="button"
              onClick={() => onTab(signal.target)}
            >
              Explore {crypto ? "technicals" : signal.label.toLowerCase()}{" "}
              <span aria-hidden="true">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                >
                  <path
                    d="M3 13 13 3M4 3h9v9"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    fill="none"
                  />
                </svg>
              </span>
            </button>
          </div>
        </section>
        <section
          className={s.graphic}
          aria-label="Interactive evidence orbit, not a composite score"
        >
          <div className={s.diagram}>
            <svg
              viewBox="0 0 300 300"
              role="img"
              aria-label="Six company evidence areas. Use the labeled buttons to inspect each area."
            >
              <defs>
                <radialGradient id={glow}>
                  <stop offset="0" stopColor="currentColor" stopOpacity=".18" />
                  <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="150" cy="145" r="122" fill={`url(#${glow})`} />
              {[35, 68, 102].map((radius) => (
                <circle
                  key={radius}
                  cx="150"
                  cy="145"
                  r={radius}
                  className={s.ring}
                />
              ))}
              {coordinates.map(([x, y], i) => (
                <line
                  key={i}
                  x1="150"
                  y1="145"
                  x2={x}
                  y2={y}
                  className={s.axis}
                />
              ))}
              {coordinates.map(([x, y], i) => (
                <circle
                  key={i}
                  cx={x}
                  cy={y}
                  r="22"
                  className={selected === i ? s.selectedNode : s.node}
                />
              ))}
              <circle cx="150" cy="145" r="38" className={s.core} />
              <text x="150" y="137" textAnchor="middle" className={s.coreLabel}>
                {centerLabel}
              </text>
              <text
                x="150"
                y="157"
                textAnchor="middle"
                className={s.coreValue}
                style={centerValue.length > 8 ? { fontSize: 10 } : undefined}
              >
                {centerValue}
              </text>
            </svg>
            <div
              className={s.orbitButtons}
              role="group"
              aria-label="Select evidence orbit"
              onKeyDown={(event) => {
                const next = (
                  {
                    ArrowRight: 1,
                    ArrowDown: 1,
                    ArrowLeft: -1,
                    ArrowUp: -1,
                  } as Record<string, number>
                )[event.key];
                if (!next) return;
                event.preventDefault();
                const buttons = event.currentTarget.querySelectorAll("button");
                const index =
                  (Array.from(buttons).indexOf(
                    event.target as HTMLButtonElement,
                  ) +
                    next +
                    buttons.length) %
                  buttons.length;
                buttons[index]?.focus({ preventScroll: true });
                setSelected(index);
              }}
            >
              {m.signals.map((item, i) => (
                <button
                  key={item.label}
                  className={s[`orbit${i}`]}
                  aria-pressed={selected === i}
                  aria-label={`${item.label}: ${item.value === null && !item.valueLabel ? "review evidence" : reading(item, b.businessNumbers.currency)}`}
                  onClick={() => setSelected(i)}
                >
                  <span>
                    {item.value === null && !item.valueLabel
                      ? "—"
                      : reading(item, b.businessNumbers.currency)}
                  </span>
                  <small>{item.metricLabel ?? item.label}</small>
                </button>
              ))}
            </div>
          </div>
          <p className={s.graphicNote}>Evidence map · not a synthetic score</p>
        </section>
        {!crypto && (
          <section className={s.evidence} data-checks="">
            <header>
              <span className={s.eyebrow}>Evidence checks</span>
              <span>Input availability · not confidence</span>
            </header>
            {b.checks.map((check) => (
              <details className={s.evidenceCheck} key={check.label}>
                <summary>
                  <span>{check.label}</span>
                  <strong data-state={check.status}>{check.status}</strong>
                </summary>
                <p>{check.detail}</p>
              </details>
            ))}
          </section>
        )}
      </div>
      <section data-metrics-sheet="" aria-label="Metrics and history">
        {!crypto && (
          <>
            <h3 className={s.metricsHeading}>Business & timing metrics</h3>
            <section className={s.tape} aria-label="Company metric tape">
              {values.map((item) => (
                <button
                  key={item.label}
                  data-tone={item.tone}
                  onClick={() => onTab(item.target)}
                >
                  <span>{item.label}</span>
                  <strong data-missing={item.value === "—" || undefined}>
                    {item.value === "—" ? "Unavailable" : item.value}
                  </strong>

                  {trends[item.label] && (
                    <>
                      <svg
                        className={s.metricTrend}
                        viewBox="0 0 200 48"
                        role="img"
                        aria-label={`${item.label}: ${trends[item.label]!.observations}`}
                      >
                        <title>{trends[item.label]!.observations}</title>
                        <polyline
                          points={trends[item.label]!.points}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                    </>
                  )}
                </button>
              ))}
            </section>
            <details data-metric-notes="">
              <summary>Definitions & reporting periods</summary>
              <dl>
                {values.map(({ label, detail }) => {
                  const trend = trends[label];
                  return (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>
                        {detail}
                        {trend && (
                          <div>
                            {trend.basis} · {dateLabel(trend.from)} –{" "}
                            {dateLabel(trend.to)}
                          </div>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </details>
          </>
        )}
        <details className={s.pastReadings}>
          <summary>Monthly readings · Last 12 months</summary>
          <PaceMonthHistory key={research.company.symbol} research={research} />
        </details>
      </section>
    </section>
  );
}
