"use client";
import SectionIcon from "./SectionIcon";
import { Help } from "./Ui";
import layout from "./ResearchMetrics.module.css";
import { useMemo, useRef } from "react";
import { X } from "lucide-react";
import type { Research } from "@/lib/types";
import { perspective } from "@/lib/analysis";
import { reportTechnicalContext } from "@/lib/technical-context";
import { reportPriceStudies } from "@/lib/price-studies";
import { reportExpandedStudies } from "@/lib/technical-expanded";
import { reportAdvancedStudies } from "@/lib/advanced-research";
import { reportProfessionalStudies } from "@/lib/professional-studies";
import { amount, percent, dateLabel } from "@/lib/format";
import TechnicalLevels from "./TechnicalLevels";
import TechnicalLevelMap from "./TechnicalLevelMap";
export default function TechnicalDashboard({
  research: r,
  chart,
}: {
  research: Research;
  chart?: React.ReactNode;
}) {
  const p = useMemo(() => perspective(r), [r]),
    s = useMemo(() => reportPriceStudies(r), [r]),
    x = useMemo(() => reportExpandedStudies(r), [r]),
    a = useMemo(() => reportAdvancedStudies(r), [r]),
    pro = useMemo(() => reportProfessionalStudies(r), [r]),
    dialog = useRef<HTMLDialogElement>(null),
    currency = r.quote.currency;
  const extra = useMemo(() => reportTechnicalContext(r), [r]);
  const n = (v: number | null | undefined, suffix = "") =>
      v == null ? "Not established" : v.toFixed(2) + suffix,
    m = (v: number | null | undefined) =>
      v == null ? "Not established" : amount(v, currency),
    pct = (v: number | null | undefined) =>
      v == null ? "Not established" : percent(v),
    last = a.last;
  const distance = (ma: number | null) =>
    ma && last
      ? percent((last / ma - 1) * 100) + " from average"
      : "History needed";
  const groups = [
    {
      title: "Trend",
      tone: "blue",
      note: "Direction and strength are different. ADX measures strength; directional movement supplies direction.",
      rows: [
        [
          "50-week WMA",
          m(extra.wma50Week),
          `Linearly weighted completed weekly closes; last observed week ${dateLabel(extra.weeklyAsOf)}.`,
        ],
        [
          "200-week WMA",
          m(extra.wma200Week),
          "Requires 200 consecutive completed weeks; latest close has the largest weight.",
        ],
        ["20-session average", m(pro.ma20), distance(pro.ma20)],
        ["50-session average", m(pro.ma50), distance(pro.ma50)],
        ["100-session average", m(pro.ma100), distance(pro.ma100)],
        ["200-session average", m(pro.ma200), distance(pro.ma200)],
        [
          "20-session EMA",
          m(s.ema20),
          "Exponentially weighted completed closes.",
        ],
        [
          "ADX · 14",
          n(x.adx),
          "Wilder-smoothed directional strength, not a buy/sell probability.",
        ],
        [
          "+DI / −DI",
          x.plusDI == null || x.minusDI == null
            ? "Not established"
            : n(x.plusDI) + " / " + n(x.minusDI),
          "Positive and negative directional movement.",
        ],
      ],
    },
    {
      title: "Momentum",
      tone: "violet",
      note: "Oscillators describe position and momentum. Extremes can persist during strong trends.",
      rows: [
        [
          "CCI · 20",
          n(extra.cci),
          "Typical-price deviation from its 20-session mean, divided by 0.015 times mean absolute deviation.",
        ],
        [
          "Williams %R · 14",
          n(extra.williamsR),
          "Closing location in the 14-session high-low range, from −100 to 0. Extremes can persist.",
        ],
        [
          "Efficiency ratio · 10",
          n(extra.efficiency),
          "Absolute 10-session change divided by total absolute daily movement, from 0 to 1; not a win probability.",
        ],
        [
          "MACD line / signal",
          s.macd == null || s.signal == null
            ? "Not established"
            : n(s.macd) + " / " + n(s.signal),
          "12/26-period EMA difference and 9-period signal.",
        ],
        [
          "MACD histogram",
          n(s.histogram),
          "MACD minus its signal; in quote-price units.",
        ],
        [
          "Stochastic %K / %D",
          x.stochasticK == null || x.stochasticD == null
            ? "Not established"
            : n(x.stochasticK) + " / " + n(x.stochasticD),
          "14-session range, unsmoothed %K and three-session %D.",
        ],
        [
          "5 / 20-session momentum",
          pct(pro.roc5) + " / " + pct(a.roc20),
          "Close-to-close price returns; no dividends or fees.",
        ],
        [
          "60 / 120-session momentum",
          pct(a.roc60) + " / " + pct(pro.roc120),
          "Longer completed-history price context.",
        ],
        [
          "Positive sessions · 20",
          pct(pro.upPct20),
          "Fraction of returns strictly above zero.",
        ],
      ],
    },
    {
      title: "Volatility & range",
      tone: "amber",
      note: "Historical variability and distance are descriptive. They are not guaranteed trading ranges.",
      rows: [
        [
          "Realized volatility · 30",
          pct(pro.vol30),
          "Sample deviation of daily log returns, annualized.",
        ],
        [
          "Bollinger width / %B",
          pct(x.bandwidth) + " / " + pct(x.percentB),
          "Band width relative to mean; %B can exceed 0–100%.",
        ],
        [
          "20-session price z-score",
          n(pro.z20),
          "Distance from mean in population standard deviations.",
        ],
        [
          "Current closing drawdown",
          pct(pro.currentDrawdown),
          "Relative to highest close in supplied completed history.",
        ],
        [
          "From annual high / low",
          pct(pro.distanceHigh) + " / " + pct(pro.distanceLow),
          "252 stock or 365 crypto observations; high/low references.",
        ],
      ],
    },
    {
      title: "Participation",
      tone: "teal",
      note: "Volume measures do not identify institutions or prove buying pressure. Reported volume quality matters.",
      rows: [
        [
          "Money flow index · 14",
          n(extra.mfi),
          "Typical-price × volume, split by positive/negative typical-price movement. Requires valid positive volume; 0–100 oscillator.",
        ],
        [
          "20-session OBV change",
          pro.obv20 == null ? "Not established" : pro.obv20.toLocaleString(),
          "Volume signed by close-to-close direction, summed over 20 observations.",
        ],
        [
          "Chaikin money flow · 20",
          pct(pro.cmf),
          "Volume-weighted closing position inside each high/low range.",
        ],
        [
          "Up / down volume · 20",
          n(pro.upDownVolume, "×"),
          "Volume on up closes / down closes; flat closes excluded.",
        ],
        [
          "Average daily traded value",
          a.averageDollarVolume == null
            ? "Not established"
            : amount(a.averageDollarVolume, currency, true),
          "Previous 20 observations, close × reported volume; not order-book depth.",
        ],
      ],
    },
  ];
  const levels = [
    {
      name: "50-session average",
      price: pro.ma50,
      period: "Completed daily closes",
      asOf: a.asOf,
    },
    {
      name: "200-session average",
      price: pro.ma200,
      period: "Completed daily closes",
      asOf: a.asOf,
    },
    {
      name: "50-week WMA",
      price: extra.wma50Week,
      period: "Weighted completed weeks",
      asOf: extra.weeklyAsOf,
    },
    {
      name: "200-week WMA",
      price: extra.wma200Week,
      period: "Weighted completed weeks",
      asOf: extra.weeklyAsOf,
    },
  ];
  // Show moving averages here or in Trend when there is no valid spot comparison.
  const shown = new Set(
    levels
      .filter(
        ({ price }) =>
          price != null &&
          price > 0 &&
          Number.isFinite(price) &&
          r.quote.price != null &&
          r.quote.price > 0 &&
          Number.isFinite(r.quote.price) &&
          Number.isFinite((price / r.quote.price - 1) * 100),
      )
      .map((level) => level.name),
  );
  const priority = [
    "50-session average",
    "200-session average",
    "MACD line / signal",
    "MACD histogram",
    "20-session OBV change",
    "Current closing drawdown",
  ];
  for (const group of groups)
    group.rows = group.rows
      .filter(([label]) => !shown.has(label))
      .sort((a, b) => {
        const x = priority.indexOf(a[0]),
          y = priority.indexOf(b[0]);
        return (x < 0 ? 99 : x) - (y < 0 ? 99 : y);
      });
  return (
    <section className={`technical-dashboard depth-technicals ${layout.panel}`}>
      <div data-price-workbench="" className={layout.technicalWorkbench}>
        {chart && <div className={layout.technicalChart}>{chart}</div>}
        <div className={layout.technicalCurrent}>
          <header className="technical-desk-heading">
            <div>
              <h2>
                {p.tech.trend === "Constructive"
                  ? "Constructive price trend"
                  : p.tech.trend === "Weak"
                    ? "Weak price trend"
                    : "Mixed price signals"}
                <Help label="daily technical studies">
                  <p>
                    {a.count.toLocaleString("en-US")} completed observations.
                    These daily studies keep their own interval when the chart
                    changes.
                  </p>
                  <p>
                    RSI compares recent gains and losses over 14 sessions.
                    Relative volume uses the latest completed volume divided by
                    the preceding 20-observation mean. Wilder ATR measures the
                    average true range relative to the close.
                  </p>
                </Help>
              </h2>
              <p>Daily · {dateLabel(a.asOf)}</p>
            </div>
          </header>

          <dl
            className={layout.sessionMetrics}
            aria-label="Completed daily readings"
          >
            {[
              [
                "Trend",
                last == null || pro.ma50 == null
                  ? "—"
                  : last >= pro.ma50
                    ? "Above"
                    : "Below",
                "50-session average",
              ],
              [
                "Momentum",
                p.tech.rsi == null ? "—" : p.tech.rsi.toFixed(2),
                "14-session RSI",
              ],
              [
                "Participation",
                a.relativeVolume == null
                  ? "—"
                  : `${a.relativeVolume.toFixed(2)}×`,
                "Relative volume",
              ],
              [
                "Daily range",
                x.atrPct == null ? "—" : percent(x.atrPct),
                "14-session Wilder ATR",
              ],
            ].map(([label, value, basis]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <strong>{value}</strong>
                  <small>
                    {value === "—" ? `${basis} · insufficient data` : basis}
                  </small>
                </dd>
              </div>
            ))}
          </dl>
          <TechnicalLevelMap
            spot={r.quote.price}
            currency={currency}
            levels={levels}
          />
        </div>
      </div>
      <div className="technical-desk-groups" data-atlas="signals">
        {groups.map((g) => (
          <section key={g.title} data-tone={g.tone}>
            <header>
              <h3>
                <SectionIcon name={g.title} />
                {g.title}
                <Help label={g.title}>{g.note}</Help>
              </h3>
            </header>
            <dl>
              {g.rows.map(([label, value, definition]) => (
                <div key={label}>
                  <dt>
                    <span>{label}</span>
                    <Help label={label}>
                      <p>{definition}</p>
                    </Help>
                  </dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <section
        className={layout.priceMap}
        aria-label="Price reference map"
        data-atlas="levels"
      >
        <header className={layout.priceMapHeader}>
          <div>
            <h3>
              <SectionIcon name="Price reference" />
              Price reference map
              <Help label="price reference levels">
                {a.fib && (
                  <p>
                    The last 63 observations include a low of {m(a.fib.low)} on{" "}
                    {dateLabel(a.fib.lowDate)} and a high of {m(a.fib.high)} on{" "}
                    {dateLabel(a.fib.highDate)}. Choose custom anchors to
                    compare a different range.
                  </p>
                )}
                <p>
                  VWAP uses daily typical prices and reported volume. Classic
                  pivots use the last completed bar. Channels omit the latest
                  close.
                </p>
                <p>
                  These levels do not confirm support or a reversal.
                  Adjustments, gaps and inconsistent volume can distort them.
                </p>
              </Help>
            </h3>
          </div>
          <button
            className="button"
            onClick={() => dialog.current?.showModal()}
          >
            Custom anchors
          </button>
        </header>
        <div className={layout.referenceGroups}>
          <section data-levels="" className={layout.retracements}>
            <header className={layout.referenceHeading}>
              <h4>Fibonacci retracements</h4>
              <span>63-observation window</span>
            </header>
            {a.fib ? (
              <>
                <p className={layout.anchorSummary}>
                  {m(a.fib.low)} low <span>→</span> {m(a.fib.high)} high
                  <small>
                    {a.fib.direction === "up" ? "From high" : "From low"} · % vs
                    close
                  </small>
                </p>
                <dl className={layout.retracementList}>
                  {a.fib.levels.map((l) => (
                    <div
                      key={l.ratio}
                      data-position={last && l.price < last ? "below" : "above"}
                    >
                      <dt>
                        {(l.ratio * 100).toFixed(1)}%
                        <span aria-hidden="true">
                          <i style={{ width: l.ratio * 100 + "%" }} />
                        </span>
                      </dt>
                      <dd>{m(l.price)}</dd>
                      <dd className={layout.levelDistance}>
                        {last
                          ? percent((l.price / last - 1) * 100, true)
                          : "Unavailable"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : (
              <p className={layout.anchorSummary}>
                More valid history and distinct dated extremes are required.
              </p>
            )}
          </section>
          <section data-channels="" className={layout.observedLevels}>
            <header className={layout.referenceHeading}>
              <h4>Prior price channels</h4>
              <span>Latest close excluded</span>
            </header>
            <dl className={layout.channelGrid}>
              {[
                ["20-session high", extra.donchian20?.high],
                ["20-session low", extra.donchian20?.low],
                ["55-session high", extra.donchian55?.high],
                ["55-session low", extra.donchian55?.low],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <dt>{label}</dt>
                  <dd>
                    {typeof value === "number" && value > 0
                      ? m(value)
                      : "Not established"}
                  </dd>
                </div>
              ))}
            </dl>
            <header className={layout.referenceHeading}>
              <h4>Volume &amp; pivot references</h4>
            </header>
            <dl className={layout.pivotList}>
              {[
                ["VWAP · window-low anchor", a.vwap],
                ["Classic S1", pro.pivots?.s1],
                ["Classic pivot", pro.pivots?.p],
                ["Classic R1", pro.pivots?.r1],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <dt>{label}</dt>
                  <dd>
                    {typeof value === "number" && value > 0
                      ? m(value)
                      : "Not established"}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </section>
      <dialog
        ref={dialog}
        className="dialog anchors-dialog"
        aria-label="Custom Fibonacci anchors"
      >
        <header className="dialog-head">
          <h2>Custom Fibonacci anchors</h2>
          <button
            className="icon-button"
            aria-label="Close anchors"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
        </header>
        <div className="anchors-dialog-body">
          <TechnicalLevels research={r} />
        </div>
      </dialog>
    </section>
  );
}
