"use client";
import "./ResearchEvidenceDisclosures.css";
import detail from "./PaceDeskDetails.module.css";
import paceStyles from "./WorkspacePace.module.css";
import PaceEvidenceJourney from "./PaceEvidenceJourney";
import PaceMonthHistory from "./PaceMonthHistory";
import PaceReadings from "./PaceReadings";
import styles from "./ResearchLens.module.css";
import PaceHistoryInsights from "./PaceHistoryInsights";
import { pacePeriods } from "@/lib/pace-presentation";
import { useMemo, useState } from "react";
import type { Research, Candle } from "@/lib/types";
import {
  researchAccumulation,
  adaptiveSettledBars,
} from "@/lib/accumulation-policy-v7";
import { weeklyAccumulation } from "@/lib/accumulation-weekly";
import { evaluateAccumulation } from "@/lib/accumulation-evaluation";
import { amount, percent, dateLabel } from "@/lib/format";
import { aurynDecision } from "@/lib/auryn-decision";
import { PricePace, BehindReading } from "./PricePace";
import PaceHelp from "./PaceHelp";
import { paceCode } from "@/lib/pace-presentation";
import { PriceChart } from "./Charts";
import {
  paceChartColours as colours,
  paceChartLevels,
  paceExtensionColour,
  paceUnavailableColour,
} from "@/lib/pace-chart-levels";
export default function AccumulationDesk({
  research: r,
}: {
  research: Research;
}) {
  const insightsKey = `insights-${r.company.symbol}`;
  const [cadence, setCadence] = useState<"monthly" | "weekly">("monthly");
  const decision = useMemo(
    () =>
      aurynDecision(r, { now: Date.parse(r.priceObservedAt ?? r.retrievedAt) }),
    [r],
  );
  const stance = decision.actionLabels;
  const [chartMode, setChartMode] = useState<"area" | "candles" | null>(null);
  const weekly = cadence === "weekly";
  const [showEvaluation, setShowEvaluation] = useState(false),
    [cost, setCost] = useState(10);
  const market = r.company.assetType === "crypto" ? "crypto" : "us-equity";
  const describe = (label: string) =>
    market === "crypto" && label === "Review business"
      ? "Review network risk"
      : label;
  const chosen = useMemo(
      () =>
        weekly
          ? weeklyAccumulation(r.history, r.retrievedAt, market)
          : researchAccumulation(r.history, r.retrievedAt, market),
      [r.history, r.retrievedAt, market, weekly],
    ),
    confirmed = chosen.confirmed,
    signal = confirmed ?? chosen.forming;
  const periods = pacePeriods(
    { ...confirmed, forming: chosen.forming },
    weekly,
  );
  const nowLevel = periods.find((row) => row.key === "forming")?.level;
  const closedLevel = periods.find((row) => row.key === "confirmed")?.level;
  const activeLevel = nowLevel ?? closedLevel;
  const area = chartMode ? chartMode === "area" : activeLevel == null;
  const trimTier = signal && "trimTier" in signal ? signal.trimTier : null;
  const monthly = useMemo(() => {
    if (weekly)
      return weeklyAccumulation(r.history, r.retrievedAt, market).bars.slice(
        -104,
      );
    const m = new Map<string, Candle>();
    for (const b of adaptiveSettledBars(r.history, r.retrievedAt, market)) {
      const key = b.time.slice(0, 7),
        prev = m.get(key);
      m.set(
        key,
        prev
          ? {
              ...prev,
              time: b.time,
              high: Math.max(prev.high, b.high),
              low: Math.min(prev.low, b.low),
              close: b.close,
              volume: prev.volume + b.volume,
            }
          : { ...b },
      );
    }
    return [...m.values()].slice(-60);
  }, [r.history, r.retrievedAt, market, weekly]);
  const candleColors = useMemo(
    () =>
      Object.fromEntries(
        monthly.map((b) => {
          const s =
            chosen.history.find((s) =>
              weekly ? s.date === b.time : s.month === b.time.slice(0, 7),
            ) ??
            ((
              weekly
                ? chosen.forming?.date === b.time
                : chosen.forming?.month === b.time.slice(0, 7)
            )
              ? chosen.forming
              : null);
          return [
            b.time,
            s && "trimTier" in s && s.trimTier === "strong"
              ? paceExtensionColour
              : s
                ? colours[s.multiplier]
                : paceUnavailableColour,
          ];
        }),
      ),
    [monthly, chosen, weekly],
  );
  const levels = useMemo(
    () => paceChartLevels(chosen.forming, confirmed),
    [chosen.forming, confirmed],
  );
  const evaluation = useMemo(
    () =>
      showEvaluation && !weekly
        ? evaluateAccumulation(r.history, r.retrievedAt, cost, market)
        : null,
    [showEvaluation, r.history, r.retrievedAt, cost, market, weekly],
  );
  const [evidenceOpened, setEvidenceOpened] = useState(false);
  return (
    <section
      className={`accumulation-desk ${styles.paceChartFirst} ${detail.desk}`}
    >
      <div data-atlas="pace">
        <header className="accumulation-desk-head">
          <div className="zone-panel">
            <h2
              className={detail.brand}
              title={
                weekly
                  ? "Weekly conditions"
                  : "Cycle-relative monthly conditions"
              }
            >
              <img src="/pace-diamond.svg" width="24" height="24" alt="" />{" "}
              AURYN Pace
            </h2>
            {activeLevel == null && (
              <p className={detail.noHistory}>
                {chosen.reason ||
                  "There is not enough settled price history to assign a zone."}
              </p>
            )}

            <div
              className="auryn-detail-tabs auryn-tab-inline"
              aria-label="Accumulation time horizon"
            >
              {(["monthly", "weekly"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={cadence === v}
                  onClick={() => {
                    setCadence(v);
                    setChartMode(null);
                  }}
                >
                  {v === "monthly" ? "Monthly" : "Weekly"}
                </button>
              ))}
            </div>
            {activeLevel != null && (
              <div
                className="zone-reading"
                aria-label="Pace level"
                aria-live="polite"
              >
                <PaceDial level={activeLevel} />
                <div className="zone-dates">
                  {nowLevel != null && (
                    <span>
                      Current <b>{paceCode(nowLevel)}</b> ·{" "}
                      {dateLabel(chosen.forming?.date)} · Provisional
                    </span>
                  )}
                  {closedLevel != null && (
                    <span>
                      Last completed <b>{paceCode(closedLevel)}</b> ·{" "}
                      {dateLabel(confirmed?.date)}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
          <PricePace
            key={r.company.symbol + cadence}
            r={r}
            weekly={weekly}
            history={chosen.history}
            forming={chosen.forming}
          />
        </header>
        {nowLevel != null && closedLevel != null && (
          <section className="pace-change">
            <h3>
              {nowLevel === closedLevel
                ? `${paceCode(nowLevel)} unchanged`
                : `${paceCode(closedLevel)} → ${paceCode(nowLevel)}`}
            </h3>
            <p>
              Compared with last {weekly ? "week" : "month"}’s close.{" "}
              {chosen.forming ? "The current reading is provisional." : ""}
            </p>
          </section>
        )}
        <BehindReading r={r} />
      </div>
      <div className={detail.interpretation} data-pace-context="">
        <>
          {weekly && <small>Company stance uses the monthly model</small>}
          {activeLevel != null && decision.context && (
            <div className={detail.reason}>
              <strong>{decision.context.title}</strong>
            </div>
          )}
          <details className={detail.model} data-fold="">
            <summary>
              {activeLevel == null
                ? "Separate company assessment"
                : "Monthly model actions"}
            </summary>
            <dl className="stance-line" aria-label="Company model stance">
              {stance.entry === stance.holding ? (
                <div>
                  <dt>New purchase &amp; existing holding</dt>
                  <dd>{describe(stance.entry)}</dd>
                </div>
              ) : (
                <>
                  <div>
                    <dt>New purchase</dt>
                    <dd>{describe(stance.entry)}</dd>
                  </div>
                  <div>
                    <dt>Existing holding</dt>
                    <dd>{describe(stance.holding)}</dd>
                  </div>
                </>
              )}
            </dl>
            {decision.context && (
              <>
                <p>{decision.context.why}</p>
                <p>{decision.context.next}</p>
              </>
            )}
          </details>
        </>
        <div className={styles.paceMeta}>
          <small>Settled prices</small>
          <PaceHelp trigger="What does P mean?" />
        </div>
      </div>
      <details className={detail.advanced} data-fold="">
        <summary>Advanced chart</summary>

        <div data-reading-list="" className={detail.study}>
          <div data-reading-list="" className={detail.observations}>
            <h3>Price basis</h3>
            <details className={detail.readingDates}>
              <summary>Reading dates &amp; status</summary>
              <div className={styles.paceReadings}>
                <PaceReadings compact readings={periods} />
              </div>
            </details>
            <div className={detail.priceBasis}>
              <dl aria-label="Price observation basis">
                <div>
                  <dt>Settled chart close</dt>
                  <dd>
                    <strong>
                      {amount(monthly.at(-1)?.close, r.quote.currency)}
                    </strong>
                    <small>{dateLabel(monthly.at(-1)?.time)}</small>
                  </dd>
                </div>
                <div>
                  <dt>Latest quoted price</dt>
                  <dd>
                    <strong>{amount(r.quote.price, r.quote.currency)}</strong>
                    <small>
                      {r.quote.asOf &&
                      !/^\d{4}-\d{2}-\d{2}$/.test(r.quote.asOf) &&
                      Number.isFinite(Date.parse(r.quote.asOf))
                        ? new Date(r.quote.asOf)
                            .toISOString()
                            .replace("T", " ")
                            .slice(0, 16) + " UTC"
                        : r.quote.asOf &&
                            /^\d{4}-\d{2}-\d{2}$/.test(r.quote.asOf)
                          ? `${dateLabel(r.quote.asOf)} · time not supplied`
                          : "Observation time not supplied"}
                      {r.quote.stale ? " · stale" : ""}
                    </small>
                  </dd>
                </div>
              </dl>
              <small>
                The quote is not used to overwrite settled chart history.
              </small>
            </div>
          </div>
          <figure className="accumulation-chart">
            <figcaption className={detail.chartHeading}>
              <span>{weekly ? "Weekly" : "Monthly"} price history</span>
              <small>
                {monthly.length} displayed {weekly ? "weeks" : "months"} ·{" "}
                {area
                  ? "Closing prices"
                  : activeLevel == null
                    ? "Gray indicates unavailable zones"
                    : "Pace colors, not price direction"}
              </small>
              <div
                role="group"
                className={detail.modes}
                aria-label="Pace chart style"
              >
                <button
                  type="button"
                  aria-pressed={!area}
                  onClick={() => setChartMode("candles")}
                >
                  Candles
                </button>
                <button
                  type="button"
                  aria-pressed={area}
                  onClick={() => setChartMode("area")}
                >
                  Area
                </button>
              </div>
            </figcaption>
            <PriceChart
              currency={r.quote.currency}
              bars={monthly}
              range={weekly ? "weekly-policy-v1" : chosen.version}
              style={area ? "line" : "candles"}
              candleColors={candleColors}
              levels={levels}
              referenceValuesInLegend
            />
            <details className={detail.legendDisclosure}>
              <summary>Chart colors &amp; Pace definitions</summary>
              <div
                className="accumulation-legend"
                aria-label="Chart zone legend"
              >
                <p className={detail.zoneKeyLabel}>
                  Pace zones · Price conditions, not recommendations
                </p>
                <div className={detail.stageScale}>
                  {[0, 1, 2, 3, 4].map((n) => (
                    <span
                      key={n}
                      className={paceStyles.palette}
                      data-pace-level={n}
                      style={
                        {
                          "--chart-zone": colours[n],
                        } as import("react").CSSProperties
                      }
                    >
                      <strong>
                        <i
                          style={{ background: colours[n] }}
                          aria-hidden="true"
                        />
                        {paceCode(n)}
                      </strong>
                      <small>
                        {
                          [
                            "Pause",
                            "Watch",
                            "Start small",
                            "Build",
                            "Deep zone",
                          ][n]
                        }
                      </small>
                    </span>
                  ))}
                </div>
                <span>
                  <i
                    style={{ background: paceExtensionColour }}
                    aria-hidden="true"
                  />
                  Price-extension review
                </span>
                <span>
                  <i
                    style={{ background: paceUnavailableColour }}
                    aria-hidden="true"
                  />
                  No eligible signal
                </span>
              </div>
            </details>
          </figure>
        </div>
      </details>{" "}
      {!!levels.length && (
        <details open className={detail.levels}>
          <summary>Conditional zone prices</summary>
          <dl>
            {levels.map((l) => (
              <div key={l.label}>
                <dt>
                  <i
                    className={detail.zoneSwatch}
                    style={{ background: l.color }}
                    aria-hidden="true"
                  />
                  {l.label}
                </dt>
                <dd>{amount(l.price, r.quote.currency)}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {signal && (
        <details className="pace-rationale" data-fold="">
          <summary>Reading details &amp; trend risk</summary>
          <div className="accumulation-summary">
            {chosen.forming && confirmed && (
              <div className={detail.formingContext}>
                <small>
                  Current forming context · {dateLabel(chosen.forming.date)}
                </small>
                <p>
                  {chosen.forming.reason &&
                  chosen.forming.reason === confirmed.reason
                    ? "Same rationale as the last confirmed reading."
                    : chosen.forming.reason}
                </p>
                <small>
                  Provisional until the interval closes. Not a buy or sell
                  instruction.
                </small>
              </div>
            )}
            <div>
              <small>
                {confirmed
                  ? "Last confirmed reading · rationale"
                  : signal
                    ? "Current forming reading · rationale"
                    : "History coverage"}
              </small>
              <p>{signal?.reason ?? chosen.reason}</p>
              {!signal && (
                <small>
                  {weekly
                    ? "52 consecutive completed prior weeks required"
                    : "12 consecutive completed prior months required"}
                </small>
              )}
            </div>
            <dl>
              <div>
                <dt>Same confirmed zone</dt>
                <dd>
                  {confirmed
                    ? `${chosen.history.filter((s) => s.multiplier === confirmed.multiplier).length} of ${chosen.history.length} eligible ${weekly ? "weeks" : "months"}`
                    : "Not established"}
                </dd>
              </div>
              <div>
                <dt>Trend risk</dt>
                <dd>{signal?.risk ?? "Not assessed"}</dd>
              </div>
            </dl>
          </div>
        </details>
      )}
      {signal?.trimReview && (
        <div className="accumulation-extension" role="note">
          <strong>
            {trimTier === "strong"
              ? "Price extension review"
              : "Review price extension"}
          </strong>
          <span>
            Extreme distance above trend. Review exposure and the business case;
            this is separate from the accumulation zone and specifies no sale
            amount.
          </span>
        </div>
      )}
      {!weekly && <PaceMonthHistory key={r.company.symbol} research={r} />}
      {r.company.assetType === "stock" && (
        <details
          className={detail.businessEvidence}
          data-research-disclosure
          onToggle={(event) => {
            if (event.currentTarget.open) setEvidenceOpened(true);
          }}
        >
          <summary>Business evidence</summary>
          {evidenceOpened && <PaceEvidenceJourney research={r} />}
        </details>
      )}
      {!weekly && <PaceHistoryInsights research={r} key={insightsKey} />}
      <details className="policy-rules" data-research-disclosure>
        <summary>See the rules and price assumptions</summary>
        <p className="small muted">
          P means Pace. Levels describe accumulation zones, not purchase
          multiples, leverage or expected returns.{" "}
          {signal &&
            "historyBasis" in signal &&
            signal.historyBasis === "limited" &&
            "priorMonths" in signal && (
              <strong className="dca-limited-history">
                Limited listing history · {String(signal.priorMonths)} prior
                completed months.{" "}
              </strong>
            )}
          Completed periods stay fixed for unchanged input history; the forming
          reading can change. A deeper price pullback does not establish a
          better business or confirmed support.
        </p>
        <p>
          <strong>Model {chosen.version}.</strong>{" "}
          {weekly
            ? "Weekly v1 uses 52 completed weeks and a robust fitted log-price trend. Its 2×/3×/4× gates use 12%/25%/40% drawdown and 0.7/1.35/2 robust spread units."
            : "The current monthly model uses a fixed technical classifier across monthly price position, daily trend, volatility and momentum. Existing extension rules remain in place. Earlier observations and insufficient-history cases retain their original policy version. Conditional price levels are local transitions, not guarantees for all prices beyond a threshold."}{" "}
          Weekly and monthly calculations differ. The historical simulation
          remains monthly only. Historical readings do not establish future
          outperformance.
        </p>
        <p>
          US observations settle after 5 PM New York; crypto uses completed UTC
          days. A completed month needs its final market session. Missing or
          conflicting history is unscored, never a 0× instruction. Displayed
          bands use the forming reading's window when available, otherwise the
          last confirmed window; they do not predict future prices. Weekly
          confirmation requires the final expected session (US Friday, adjusted
          for standard Friday holidays; crypto Sunday UTC). Missing closes
          withhold the reading. Weekly and monthly policies can disagree and
          must not be combined as two contributions. Older v1/v2 evaluators
          remain in the source for reproducibility.
        </p>
      </details>
      {!weekly && (
        <button
          type="button"
          className="text-button"
          onClick={() => setShowEvaluation(!showEvaluation)}
          aria-expanded={showEvaluation}
        >
          {showEvaluation
            ? "Hide historical comparison"
            : "View legacy-policy backtest"}
        </button>
      )}
      {showEvaluation && !weekly && (
        <section className={`policy-evaluation ${styles.paceEvaluation}`}>
          <header>
            <div>
              <span className="eyebrow">
                Hypothetical historical comparison
              </span>
              <h3>Same deposits. Same execution dates.</h3>
            </div>
            <label>
              Fees + slippage · bps
              <input
                type="number"
                min="0"
                max="200"
                value={cost}
                onChange={(e) =>
                  setCost(
                    Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                  )
                }
              />
            </label>
          </header>
          {evaluation?.available ? (
            <>
              <p>
                100 model units per month · {evaluation.months} completed
                execution months. This legacy price-only comparison spends 1–4
                times a model deposit, using carried cash above the regular
                deposit. It does not implement today’s P1 Watch/Hold rule or
                historical business checks, and is not validation of AURYN’s
                decisions.
              </p>
              <div className="policy-results">
                {[
                  ["Fixed contributions", evaluation.fixed],
                  ["Legacy price-only policy", evaluation.adaptive],
                ].map(([name, result]) => {
                  const x = result as typeof evaluation.fixed;
                  return (
                    <article key={String(name)}>
                      <h4>{String(name)}</h4>
                      <strong>{amount(x.value, "USD", true)}</strong>
                      <span>Model units at end</span>
                      <dl>
                        <div>
                          <dt>Deposited</dt>
                          <dd>{amount(x.contributed, "USD", true)}</dd>
                        </div>
                        <div>
                          <dt>Unspent cash</dt>
                          <dd>{amount(x.cash, "USD", true)}</dd>
                        </div>
                        <div>
                          <dt>Monthly drawdown</dt>
                          <dd>{percent(x.drawdown)}</dd>
                        </div>
                        <div>
                          <dt>Costs</dt>
                          <dd>{amount(x.costs, "USD", true)}</dd>
                        </div>
                      </dl>
                    </article>
                  );
                })}
              </div>
              <p>
                Later {evaluation.holdout.months}-month slice, restarted at
                zero: fixed contributions{" "}
                {amount(evaluation.holdout.fixed.value, "USD", true)} ·
                trend-adjusted{" "}
                {amount(evaluation.holdout.adaptive.value, "USD", true)} model
                units.
              </p>
              <details>
                <summary>Execution details and limitations</summary>
                {evaluation.limitations.map((x) => (
                  <p key={x}>{x}</p>
                ))}
              </details>
            </>
          ) : (
            <p>
              {evaluation && !evaluation.available
                ? evaluation.reason
                : "Evaluation unavailable."}
            </p>
          )}
        </section>
      )}
    </section>
  );
}

// Five equal sectors encode categories, not a continuous investment score.
const dialZones = [
  "Pause",
  "Watch",
  "Start small",
  "Build gradually",
  "Deep zone",
];
const dialInk = ["#da922a", "#8192ad", "#269d88", "#427ad6", "#7355cf"];
export function PaceDial({ level }: { level: number }) {
  return (
    <svg
      className="zone-dial"
      role="img"
      aria-label={paceCode(level) + " · " + dialZones[level]}
      viewBox="-6 -20 352 194"
    >
      {dialZones.map((label, i) => (
        <g key={label} data-active={i === level}>
          <path
            d={Array.from({ length: 21 }, (_, tick) => {
              const angle = ((tick + 0.5) * Math.PI) / 105;
              const point = (radius: number) =>
                [
                  (170 - radius * Math.cos(angle)).toFixed(2),
                  (161 - radius * Math.sin(angle)).toFixed(2),
                ].join(",");
              return "M" + point(120) + "L" + point(156);
            }).join(" ")}
            stroke={dialInk[i]}
            strokeWidth="2.45"
            strokeLinecap="butt"
            fill="none"
            strokeOpacity={i === level ? 1 : 0.46}
            transform={"rotate(" + i * 36 + " 170 161)"}
          />
        </g>
      ))}
      <g transform={"rotate(" + (level * 36 + 18) + " 170 161)"}>
        <rect
          x="23"
          y="152"
          width="18"
          height="18"
          rx="4"
          fill={dialInk[level]}
          stroke="var(--card)"
          strokeWidth="3"
          transform="rotate(45 32 161)"
        />
      </g>
      {dialZones.map((label, i) => (
        <text
          key={label}
          x={(170 - 169 * Math.cos(((i + 0.5) * Math.PI) / 5)).toFixed(2)}
          y={(166 - 170 * Math.sin(((i + 0.5) * Math.PI) / 5)).toFixed(2)}
          fill="var(--ink)"
          textAnchor="middle"
          fontSize="13"
          fontWeight="650"
        >{`P${i}`}</text>
      ))}
      <text
        x="170"
        y="130"
        textAnchor="middle"
        fontSize="51"
        fontWeight="700"
        fill="var(--journal-accent)"
      >
        {paceCode(level)}
      </text>
      <text
        x="170"
        y="158"
        textAnchor="middle"
        fontWeight="620"
        fontSize="19"
        fill="var(--ink)"
      >
        {dialZones[level]}
      </text>
    </svg>
  );
}
