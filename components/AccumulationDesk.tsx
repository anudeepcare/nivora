"use client";
import "./ResearchEvidenceDisclosures.css";
import detail from "./PaceDeskDetails.module.css";
import paceStyles from "./WorkspacePace.module.css";
import PaceEvidenceJourney from "./PaceEvidenceJourney";
import PaceMonthHistory from "./PaceMonthHistory";
import PaceReadings from "./PaceReadings";
import styles from "./ResearchLens.module.css";
import PaceHistoryInsights from "./PaceHistoryInsights";
import { paceCode, pacePeriods, PACE_LEVELS } from "@/lib/pace-presentation";
import { useMemo, useState } from "react";
import type { Research, Candle } from "@/lib/types";
import {
  researchAccumulation,
  adaptiveSettledBars,
} from "@/lib/accumulation-policy-v7";
import { weeklyAccumulation } from "@/lib/accumulation-weekly";
import { evaluateAccumulation } from "@/lib/accumulation-evaluation";
import {
  amount,
  percent,
  dateLabel,
  referenceCaption,
  quoteTime,
} from "@/lib/format";
import { aurynDecision } from "@/lib/auryn-decision";
import { PricePace, BehindReading } from "./PricePace";
import PaceHelp from "./PaceHelp";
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
    if (weekly && "bars" in chosen) return chosen.bars.slice(-104);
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
  }, [r.history, r.retrievedAt, market, weekly, chosen]);
  const candleColors = useMemo(() => {
    const observed = new Map<string, (typeof chosen.history)[number]>();
    for (const point of chosen.history) {
      const key = weekly ? point.date : point.month;
      if (key && !observed.has(key)) observed.set(key, point);
    }
    return Object.fromEntries(
      monthly.map((b) => {
        const s =
          observed.get(weekly ? b.time : b.time.slice(0, 7)) ??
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
    );
  }, [monthly, chosen, weekly]);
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
      <div className={detail.compass}>
        <div className={detail.signal}>
          <div className={detail.mast}>
            <h2
              title={
                weekly
                  ? "Weekly conditions"
                  : "Cycle-relative monthly conditions"
              }
            >
              <img src="/pace-diamond.svg" width="24" height="24" alt="" />{" "}
              AURYN Pace
              <span className={styles.paceMeta}>
                <PaceHelp
                  research={weekly || levels.length > 0 ? undefined : r}
                >
                  <p>
                    {market === "crypto"
                      ? decision.headline
                      : (decision.context?.why ??
                        decision.explanation.detail ??
                        decision.headline)}
                  </p>
                  <p>
                    <strong>What to watch</strong>{" "}
                    {decision.context?.next ?? decision.changeConditions[0]}
                  </p>
                </PaceHelp>
              </span>
            </h2>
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
          </div>
          {weekly && (
            <small data-monthly-guidance="">Monthly model actions</small>
          )}
          <dl data-model-actions="" aria-label="Company model stance">
            {stance.entry === stance.holding ? (
              <div data-same="">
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

          {!weekly && (decision.entryReason || decision.context?.title) && (
            <p className={detail.reason}>
              {decision.entryReason ?? decision.context?.title}
            </p>
          )}
          <div className={detail.instrument} aria-live="polite">
            <PaceDial level={activeLevel} />
            <div className={detail.readings}>
              {nowLevel != null && (
                <div>
                  <span>Provisional</span>
                  <b>{paceCode(nowLevel)}</b>
                  <time>{dateLabel(chosen.forming?.date)}</time>
                </div>
              )}
              {closedLevel != null && (
                <div>
                  <span>Last completed</span>
                  <b>{paceCode(closedLevel)}</b>
                  <time>{dateLabel(confirmed?.date)}</time>
                </div>
              )}
              {activeLevel == null && (
                <p>
                  {chosen.reason ||
                    "More settled prices are needed to assign a zone."}
                </p>
              )}
            </div>
          </div>
          <div className={detail.constraint}>
            <strong>
              Monthly input · {paceCode(decision.pace.eligibleLevel)}
            </strong>
            {(weekly ||
              decision.pace.awaitingClose ||
              decision.pace.eligibleLevel == null ||
              decision.pace.changed) && (
              <span>
                {weekly
                  ? "Weekly context only"
                  : decision.pace.awaitingClose
                    ? "The deeper zone needs a monthly close."
                    : decision.pace.eligibleLevel == null
                      ? "A recent reading is required."
                      : "Shallower zone applies now."}
              </span>
            )}
          </div>
        </div>
        <PricePace
          key={r.company.symbol + cadence}
          r={r}
          weekly={weekly}
          history={chosen.history}
          forming={chosen.forming}
        />
      </div>
      <BehindReading r={r} decision={decision} />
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
                        ? quoteTime(r.quote.asOf)
                        : r.quote.asOf &&
                            /^\d{4}-\d{2}-\d{2}$/.test(r.quote.asOf)
                          ? `${dateLabel(r.quote.asOf)} · time not supplied`
                          : "Observation time not supplied"}
                      {r.quote.stale
                        ? " · " +
                          referenceCaption(
                            r.company.symbol,
                            r.quote,
                          ).toLowerCase()
                        : ""}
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
                      <small>{PACE_LEVELS[n]}</small>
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
      {!weekly && chosen.history.length > 0 && (
        <PaceMonthHistory key={r.company.symbol} research={r} />
      )}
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
      {!weekly && chosen.history.length > 0 && (
        <PaceHistoryInsights research={r} key={insightsKey} />
      )}
      <details data-quiet="" className="policy-rules" data-research-disclosure>
        <summary>Pace assumptions</summary>
        <div data-policy-notes="">
          <p className="small muted">
            <strong>Reading a zone</strong>P means Pace. Each level describes an
            accumulation zone. It sets no purchase amount, leverage or expected
            return.{" "}
            {signal &&
              "historyBasis" in signal &&
              signal.historyBasis === "limited" &&
              "priorMonths" in signal && (
                <strong className="dca-limited-history">
                  Limited listing history · {String(signal.priorMonths)} prior
                  completed months.{" "}
                </strong>
              )}
            With the same data, closed readings stay fixed. The current reading
            can change. A larger pullback alone says little about business
            quality or support.
          </p>
          <p>
            <strong>Model {chosen.version}</strong>
            {weekly
              ? "Weekly v1 fits a log-price trend to 52 completed weeks. Its 2×/3×/4× thresholds use drawdowns of 12%/25%/40% and 0.7/1.35/2 robust spread units."
              : "Monthly readings use price position, daily trend, volatility and momentum. Earlier observations and short histories retain their original model versions. A conditional price marks a local transition. The same zone may not hold beyond a threshold."}{" "}
            The historical simulation remains monthly only. Past readings cannot
            establish future performance.
          </p>
          <p>
            <strong>When readings close</strong>
            US prices settle after 5 PM New York time. Crypto uses completed UTC
            days. Each month needs its final session. Weeks close on the last
            expected session, normally Friday for US markets and Sunday UTC for
            crypto. Missing or conflicting closes leave the period unscored.
          </p>
          <p>
            <strong>Using the bands</strong>
            Bands use the current window when available, then the last confirmed
            window. They describe observed prices. Weekly and monthly readings
            can differ and should never be added together as two contributions.
          </p>
        </div>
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
        <section
          data-atlas="policy"
          className={`policy-evaluation ${styles.paceEvaluation}`}
        >
          <header>
            <div>
              <span className="eyebrow">
                Hypothetical historical comparison
              </span>
              <h3>Fixed vs. legacy deposits</h3>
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
                100 model units per month · {evaluation.months} months. This
                price-only test excludes current Pace rules and business checks.
              </p>
              <table data-policy-grid="">
                <thead>
                  <tr>
                    <th scope="col">Model units</th>
                    <th scope="col">Fixed</th>
                    <th scope="col">Legacy</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["End value", "value"],
                      ["Deposited", "contributed"],
                      ["Cash left", "cash"],
                      ["Drawdown · monthly", "drawdown"],
                      ["Costs", "costs"],
                    ] as const
                  ).map(([label, key]) => (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      {[evaluation.fixed, evaluation.adaptive].map(
                        (x, index) => (
                          <td key={index}>
                            {key === "drawdown"
                              ? percent(x[key])
                              : amount(x[key], "USD", true)}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <details data-quiet="">
                <summary>Execution details and limitations</summary>
                <p>
                  Both policies use the same dates and deposits. The legacy
                  policy spends 1–4 deposits using carried cash. This comparison
                  does not validate current AURYN decisions.
                </p>
                <p>
                  Restarting from zero for the last {evaluation.holdout.months}{" "}
                  months gave{" "}
                  {amount(evaluation.holdout.fixed.value, "USD", true)} for
                  fixed deposits and{" "}
                  {amount(evaluation.holdout.adaptive.value, "USD", true)} for
                  the legacy policy.
                </p>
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
const dialInk = ["#c5b7f1", "#b59bf1", "#a180f3", "#a471f7", "#bb81ff"];
export function PaceDial({ level }: { level: number | null | undefined }) {
  return (
    <svg
      role="img"
      aria-label={
        level == null
          ? "Price zone pending"
          : paceCode(level) + " · " + PACE_LEVELS[level]
      }
      viewBox="-22 -34 384 205"
    >
      {PACE_LEVELS.map((label, i) => (
        <g key={label} data-active={i === level}>
          <g transform={"rotate(" + i * 36 + " 170 161)"}>
            <path
              d="M33 157.4 A137 137 0 0 1 57.1 83.4"
              stroke={i === level ? "#ffda91" : dialInk[i]}
              strokeWidth="36"
              fill="none"
              strokeOpacity={i === level ? 1 : 0.55}
            />
            {Array.from({ length: 7 }, (_, j) => (
              <path
                key={j}
                d={j === 3 ? "M58 161H69" : "M58 161H64"}
                transform={"rotate(" + (j * 5 + 3) + " 170 161)"}
                stroke={i === level ? "#26154c" : "#f0eaff"}
                strokeOpacity={i === level ? 1 : 0.48}
                strokeWidth="1.8"
              />
            ))}
          </g>
          <text
            x={170 - 174 * Math.cos(((i + 0.5) * Math.PI) / 5)}
            y={169 - 175 * Math.sin(((i + 0.5) * Math.PI) / 5)}
            fontWeight={i === level ? 760 : 550}
            fontSize="23"
            textAnchor="middle"
            fill={i === level ? "#ffda91" : "#e9dcff"}
          >
            {paceCode(i)}
          </text>
        </g>
      ))}
      {level != null && (
        <g transform={"rotate(" + (level * 36 + 18) + " 170 161)"}>
          <rect
            x="20"
            y="148"
            width="26"
            height="26"
            rx="4"
            transform="rotate(45 33 161)"
            fill="#26154c"
            stroke="#ffda91"
            strokeWidth="3.5"
          />
          <path d="M26 161L33 154L40 161L33 168Z" fill="#ffda91" />
        </g>
      )}
      <text
        x="170"
        y="123"
        fontSize="21"
        fontWeight="500"
        textAnchor="middle"
        fill="#e1d0fa"
      >
        Price zone
      </text>
      <text
        x="170"
        y="159"
        fontSize="27"
        fontWeight="680"
        textAnchor="middle"
        fill="#fff"
      >
        {level == null ? "Pending" : PACE_LEVELS[level]}
      </text>
    </svg>
  );
}
