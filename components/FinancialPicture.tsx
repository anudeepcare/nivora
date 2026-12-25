"use client";
import businessLayout from "./FinancialPicture.module.css";
import MarketCapHistory from "./MarketCapHistory";
import layout from "./ResearchMetrics.module.css";
import { useMemo, useState } from "react";
import type { StatementReview } from "@/lib/statement-review";
import type { Research } from "@/lib/types";
import { researchPeriods, type FinancialScope } from "@/lib/financial-catalog";
import { amount, percent, dateLabel } from "@/lib/format";
import FinancialDetailTable from "./FinancialDetailTable";
import FinancialExplorer from "./FinancialExplorer";
import { Help, DataStamp, Empty } from "./Ui";

function QuarterlySourceReview({ review }: { review: StatementReview }) {
  if (!review.differences.length) return null;
  const names = {
    revenue: "Revenue",
    operatingIncome: "Operating income",
    netIncome: "Net income",
    operatingCashFlow: "Operating cash flow",
    freeCashFlow: "Free cash flow",
  };
  const decisions = {
    reported: "Uses SentiSense",
    "cash-proxy": "Uses the SentiSense cash estimate",
    separate: "Keeps the EODHD basis",
    review: "Keeps EODHD pending review",
  };
  return (
    <Help label="Quarterly source differences">
      <p>
        Latest comparable quarter · USD. These amounts are for one quarter, even
        when viewing annual or trailing results.
      </p>
      {review.differences.map((d) => {
        const cash = d.metric === "freeCashFlow";
        const bank = d.metric === "revenue" && d.resolution === "separate";
        return (
          <section key={d.metric} aria-label={names[d.metric]}>
            <h3>{names[d.metric]}</h3>
            <p>
              EODHD · {dateLabel(review.period)}
              <br />
              <strong>{amount(d.original)}</strong> ·{" "}
              {cash
                ? "Operating cash less capital spending"
                : bank
                  ? "Revenue after costs"
                  : "Normalized statement"}
            </p>
            <p>
              SentiSense · {dateLabel(review.reportedPeriod)}
              <br />
              <strong>{amount(d.alternative)}</strong> ·{" "}
              {cash
                ? "Provider free cash flow"
                : bank
                  ? "Gross revenue"
                  : "Quarterly statement"}
            </p>
            <p>
              <strong>{decisions[d.resolution]}</strong>
              <br />
              {d.reason}
            </p>
          </section>
        );
      })}
    </Help>
  );
}

export default function FinancialPicture({
  research: r,
}: {
  research: Research;
}) {
  const snapshotHelp: Record<string, string> = {
    Revenue:
      "Sales earned during the selected reporting period, before expenses. Compare the same period and currency.",
    "Operating margin":
      "Operating profit as a percentage of revenue, before interest and tax. Compare with similar businesses.",
    "Net income":
      "Profit after reported expenses, interest and tax. One-off items can affect comparability.",
    "SBC / revenue":
      "Stock-based employee compensation as a percentage of revenue. It is non-cash but may dilute shareholders.",
    "Cash after capex":
      "Operating cash flow less capital spending. When spending is inferred, the source comparison explains the estimate.",
    "Cash after capex / revenue":
      "Cash after capital expenditure divided by revenue for the same period.",
    "Operating cash flow":
      "Cash generated or used by operating activities, including working-capital changes.",
    "Capital expenditure":
      "Spending on capital assets. The quarterly source comparison identifies inferred amounts when available.",
    "Net debt":
      "Reported debt less cash. A negative value indicates more cash than debt under this definition.",
    "Current ratio":
      "Current assets divided by current liabilities. Asset quality and payment timing still matter.",
    "Cash balance":
      "Reported cash and cash equivalents at the period end. It may include restricted balances depending on the source.",
    "Total debt":
      "Reported debt at the period end. Inspect the filing for maturity, interest and lease treatment.",
  };
  const [scope, setScope] = useState<FinancialScope>(() =>
    researchPeriods(r, "ttm").length ? "ttm" : "annual",
  );
  const [statement, setStatement] = useState("Income");
  const periods = useMemo(() => researchPeriods(r, scope), [r, scope]);
  const p = periods.at(-1);
  const prior = p
    ? periods
        .filter((x) => {
          const days = (Date.parse(p.end) - Date.parse(x.end)) / 86400000;
          return days >= 330 && days <= 400 && x.currency === p.currency;
        })
        .at(-1)
    : undefined;
  const growth =
    p?.revenue != null && prior?.revenue != null && prior.revenue > 0
      ? (p.revenue / prior.revenue - 1) * 100
      : null;
  const rows =
    statement === "Income"
      ? [
          ["Revenue", amount(p?.revenue, p?.currency, true)],
          ["Operating margin", percent(p?.margin)],
          ["Net income", amount(p?.netIncome, p?.currency, true)],
          ["SBC / revenue", percent(p?.sbcRevenue)],
        ]
      : statement === "Cash flow"
        ? [
            ["Cash after capex", amount(p?.fcf, p?.currency, true)],
            ["Cash after capex / revenue", percent(p?.fcfMargin)],
            [
              "Operating cash flow",
              amount(p?.operatingCashFlow, p?.currency, true),
            ],
            ["Capital expenditure", amount(p?.capex, p?.currency, true)],
          ]
        : [
            ["Net debt", amount(p?.netDebt, p?.currency, true)],
            [
              "Current ratio",
              p?.currentRatio == null ? "—" : `${p.currentRatio.toFixed(1)}×`,
            ],
            ["Cash balance", amount(p?.cash, p?.currency, true)],
            ["Total debt", amount(p?.debt, p?.currency, true)],
          ];
  const detailGroups = [
    {
      title: "Profitability",
      rows: [
        ["Gross margin", p?.grossMargin, "percent", "Gross profit ÷ revenue."],
        ["Net margin", p?.netMargin, "percent", "Net income ÷ revenue."],
        [
          "Cash-flow margin",
          p?.fcfMargin,
          "percent",
          "Operating cash flow less capex, divided by revenue.",
        ],
      ],
    },
    {
      title: "Reinvestment",
      rows: [
        [
          "Capex / revenue",
          p?.capexRevenue,
          "percent",
          "Absolute capital expenditure ÷ revenue.",
        ],
        [
          "Stock compensation / revenue",
          p?.sbcRevenue,
          "percent",
          "Reported stock compensation ÷ revenue; not actual share dilution.",
        ],
        [
          "Cash flow / diluted share",
          p?.fcfPerShare,
          "money",
          "Operating cash flow less capex, divided by weighted shares.",
        ],
      ],
    },
    {
      title: "Balance sheet",
      rows: [
        [
          "Current ratio",
          p?.currentRatio,
          "ratio",
          "Current assets ÷ current liabilities.",
        ],
        [
          "Debt / equity",
          p?.debtEquity,
          "ratio",
          "Reported debt ÷ positive book equity.",
        ],
        [
          "Interest coverage",
          p?.interestCoverage,
          "ratio",
          "Operating income ÷ interest expense.",
        ],
      ],
    },
  ];
  const interpretation = (label: string, value: number) => {
    if (label === "Gross margin")
      return "Revenue retained after direct costs; compare with similar businesses.";
    if (label === "Net margin")
      return value < 0
        ? "The period ended in an accounting loss."
        : "Profit remaining after expenses, interest and tax.";
    if (label === "Cash-flow margin")
      return value < 0
        ? "Investment and operating cash needs exceeded operating cash generation."
        : "Cash remaining after capital expenditure, before financing.";
    if (label === "Current ratio")
      return value >= 1
        ? "Current assets exceed current liabilities; timing and asset quality still matter."
        : "Current liabilities exceed current assets; inspect liquidity and funding.";
    if (label === "Interest coverage")
      return value >= 2
        ? "Operating earnings cover reported interest more than twice."
        : "A thin earnings buffer for reported interest costs.";
    if (label === "Stock compensation / revenue")
      return "Non-cash employee compensation; inspect share-count change separately.";
    if (label === "Capex / revenue")
      return "Share of sales reinvested in reported capital assets.";
    if (label === "Debt / equity")
      return "Debt relative to book equity; industry and lease treatment affect comparison.";
    return "Cash generated per diluted weighted share in this reporting period.";
  };
  const bridge =
    p?.operatingCashFlow != null &&
    p.capex != null &&
    p.fcf != null &&
    Math.abs(p.operatingCashFlow - Math.abs(p.capex) - p.fcf) <=
      Math.max(1, Math.abs(p.operatingCashFlow)) * 0.001
      ? [
          {
            label: "Operating cash",
            value: p.operatingCashFlow,
            from: 0,
            to: p.operatingCashFlow,
            tone: "blue",
          },
          {
            label: "Capital spending",
            value: -Math.abs(p.capex),
            from: p.operatingCashFlow,
            to: p.fcf,
            tone: "red",
          },
          {
            label: "Cash after capex",
            value: p.fcf,
            from: 0,
            to: p.fcf,
            tone: p.fcf! < 0 ? "red" : p.fcf! > 0 ? "green" : "neutral",
          },
        ]
      : [];
  const bridgeLow = Math.min(0, ...bridge.flatMap((x) => [x.from, x.to])),
    bridgeHigh = Math.max(0, ...bridge.flatMap((x) => [x.from, x.to]));
  const bridgeY = (value: number) =>
    115 - ((value - bridgeLow) / Math.max(1e-9, bridgeHigh - bridgeLow)) * 80;
  return (
    <section
      className={`financial-picture depth-financial ${layout.panel} ${businessLayout.root}`}
    >
      <div data-atlas="business">
        <header className="section-head">
          <div>
            <h2>
              Business performance
              {r.evidence?.statementReview && (
                <>
                  {" "}
                  <QuarterlySourceReview review={r.evidence.statementReview} />
                </>
              )}
            </h2>
            <p>
              {p
                ? `${dateLabel(p.end)} · ${p.currency}`
                : "Select a reporting period"}
            </p>
          </div>
          <div className="segments" aria-label="Financial period">
            {(["ttm", "annual", "quarterly"] as const).map((v) => (
              <button
                key={v}
                className={scope === v ? "active" : ""}
                aria-pressed={scope === v}
                onClick={() => setScope(v)}
              >
                {v === "ttm" ? "TTM" : v === "annual" ? "Annual" : "Quarterly"}
              </button>
            ))}
          </div>
        </header>
        {p && (
          <dl
            className={businessLayout.summary}
            aria-label="Selected period highlights"
          >
            {[
              {
                label: "Revenue",
                display: amount(p.revenue, p.currency, true),
                value: p.revenue,
              },
              {
                label: "Growth YoY",
                display: percent(growth, true),
                value: growth,
                help: "Change in revenue from the comparable period a year earlier.",
              },
              {
                label: "Operating margin",
                display: percent(p.margin),
                value: p.margin,
              },
              {
                label: "Cash after capex",
                display: amount(p.fcf, p.currency, true),
                value: p.fcf,
              },
            ]
              .filter(({ value }) => value != null && Number.isFinite(value))
              .map(({ label, display, value, help }) => (
                <div key={label}>
                  <dt>
                    {label}{" "}
                    <Help label={label}>
                      <p>{help ?? snapshotHelp[label]}</p>
                    </Help>
                  </dt>
                  <dd
                    className={
                      Number(value) < 0
                        ? "negative"
                        : label === "Growth YoY" && Number(value) > 0
                          ? "positive"
                          : undefined
                    }
                  >
                    {display}
                  </dd>
                </div>
              ))}
          </dl>
        )}
      </div>
      {r.company.assetType === "stock" && (
        <MarketCapHistory key={r.company.symbol} symbol={r.company.symbol} />
      )}
      {p ? (
        <>
          <div className={layout.financialWorkbench} data-atlas="financials">
            <FinancialExplorer research={r} scope={scope} />
            <aside
              className={layout.financialCurrent}
              aria-label="Current financial period"
            >
              <div className="financial-answer" hidden={!bridge.length}>
                {bridge.length > 0 && (
                  <figure className="financial-cash-bridge">
                    <figcaption>
                      Cash generation · {p.currency}
                      <Help label="cash generation">
                        <p>
                          Cash after capex deducts capital spending from
                          operating cash. The bars use one scale.
                        </p>
                      </Help>
                    </figcaption>
                    <svg
                      viewBox="0 0 480 155"
                      preserveAspectRatio="xMidYMid meet"
                      role="img"
                      aria-label="Operating cash flow less capital spending equals cash after capex"
                    >
                      <line
                        x1="15"
                        x2="465"
                        y1={bridgeY(0)}
                        y2={bridgeY(0)}
                        stroke="var(--line)"
                      />
                      {bridge.map((item, i) => (
                        <g key={item.label} data-tone={item.tone}>
                          <title>{`${item.label}: ${amount(item.value, p.currency, true)}`}</title>
                          <rect
                            x={35 + i * 155}
                            y={Math.min(bridgeY(item.from), bridgeY(item.to))}
                            width="90"
                            height={Math.max(
                              3,
                              Math.abs(bridgeY(item.from) - bridgeY(item.to)),
                            )}
                            rx="4"
                          />
                          <text
                            x={80 + i * 155}
                            y={Math.max(
                              19,
                              Math.min(bridgeY(item.from), bridgeY(item.to)) -
                                8,
                            )}
                            textAnchor="middle"
                          >
                            {amount(item.value, p.currency, true)}
                          </text>
                          <text x={80 + i * 155} y="145" textAnchor="middle">
                            {item.label}
                          </text>
                        </g>
                      ))}
                    </svg>
                  </figure>
                )}
              </div>
              <details className={layout.statementCard} data-financial-fold>
                <summary>Statement snapshot</summary>
                <header className="section-head">
                  <div>
                    <p>
                      {dateLabel(p.end)} · {p.currency}
                    </p>
                  </div>
                  <div className="segments" aria-label="Statement">
                    {["Income", "Cash flow", "Balance sheet"].map((v) => (
                      <button
                        key={v}
                        className={statement === v ? "active" : ""}
                        aria-pressed={statement === v}
                        onClick={() => setStatement(v)}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </header>
                <dl
                  className="statement-snapshot"
                  aria-label={`${statement} statement snapshot`}
                >
                  {rows.map(([label, value]) => (
                    <div key={label}>
                      <dt>
                        <Help label={label} trigger={label}>
                          <p>{snapshotHelp[label]}</p>
                          <p>
                            Reporting period: {dateLabel(p?.end)} ·{" "}
                            {p?.currency ?? "Currency unavailable"}. Missing
                            values are not zero.
                          </p>
                        </Help>
                      </dt>
                      <dd className="num">{value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </aside>
          </div>
          <div className="financial-detail-groups">
            {detailGroups.map((group) => {
              const available = group.rows.filter(
                ([, value]) =>
                  typeof value === "number" && Number.isFinite(value),
              );
              return available.length ? (
                <section
                  key={group.title}
                  data-atlas="ratios"
                  data-group={group.title}
                >
                  <h3>{group.title}</h3>
                  <div className="detail-metric-grid">
                    {available.map(([label, value, unit, help]) => (
                      <div className="detail-metric" key={String(label)}>
                        <Help label={String(label)} trigger={String(label)}>
                          <p>{interpretation(String(label), Number(value))}</p>
                          <p>{String(help)}</p>
                          <p>
                            Uses the selected financial period. Definitions and
                            sector relevance matter; a ratio alone does not
                            determine a buy or sell.
                          </p>
                        </Help>
                        <strong
                          className={`num ${Number(value) < 0 ? "negative" : ""}`}
                        >
                          {unit === "percent"
                            ? percent(Number(value))
                            : unit === "money"
                              ? amount(Number(value), p.currency)
                              : `${Number(value).toFixed(1)}×`}
                        </strong>
                        {unit === "percent" &&
                          Number(value) >= 0 &&
                          Number(value) <= 100 && (
                            <span
                              className={layout.ratioTrack}
                              aria-hidden="true"
                            >
                              <span style={{ width: `${Number(value)}%` }} />
                            </span>
                          )}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null;
            })}
          </div>
          <div className="shared-stamp">
            <DataStamp
              source={p.sourceUrl || p.basis}
              asOf={p.end}
              status={
                scope === "ttm"
                  ? "TTM financials"
                  : scope === "quarterly"
                    ? "Quarterly financials"
                    : "Annual financials"
              }
            />
          </div>
        </>
      ) : (
        <Empty title="No comparable financial periods returned">
          Choose another period.
        </Empty>
      )}
      <FinancialDetailTable
        research={r}
        scope={scope}
        onScopeChange={setScope}
      />
    </section>
  );
}
