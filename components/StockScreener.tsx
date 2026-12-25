"use client";
import { ArrowUpRight } from "lucide-react";
import { Help } from "./Ui";
import {
  ListingMark,
  ScreenAmount,
  ResultOrder,
  orderResults,
  ScreenerRows,
  compactAmount,
  exactAmount,
  type CompactRow,
} from "./ScreenerRows";
import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
const ScreenerCatalog = dynamic(() => import("./ScreenerCatalog"));
import { api } from "@/lib/client";
import { marketTime } from "@/lib/market-time";
import {
  screenerFields,
  screenInput,
  type ScreenField,
  type ScreenRow,
  type ScreenInput,
} from "@/lib/stock-screener";
import s from "./OptionsMarketOverview.module.css";
import ui from "./StockScreener.module.css";
type Result = {
  withheld: string[];
  matched: number;
  results: ScreenRow[];
  limit: number;
  source: string;
  retrievedAt: string;
  screen: ScreenInput;
};
const value = (n: number | null, suffix = "") =>
  n === null
    ? "Not supplied"
    : n.toLocaleString("en-US", {
        maximumFractionDigits: Math.abs(n) < 0.01 ? 6 : 2,
      }) + suffix;
const direction = (n: number | null): "flat" | "up" | "down" =>
  n == null || !Number.isFinite(n) || n === 0 ? "flat" : n > 0 ? "up" : "down";
const units = (field: ScreenField) =>
  field === "MARKET_CAP"
    ? "USD"
    : field === "PRICE"
      ? "quote units"
      : field === "ANALYST_COUNT"
        ? "whole analysts"
        : "%";
function compactStock(row: ScreenRow, screen: ScreenInput): CompactRow {
  const percent = (n: number | null) => (n == null ? "—" : value(n, "%"));
  const metric = (field: ScreenField) => {
    switch (field) {
      case "PRICE":
        return {
          label: "Price",
          detailLabel: "Price · quote units",
          value: compactAmount(row.currentPrice),
        };
      case "MARKET_CAP":
        return {
          label: "Market cap",
          detailLabel: "Market cap · USD",
          value: compactAmount(row.marketCap, "$"),
        };
      case "ANALYST_COUNT":
        return {
          label: "Analysts",
          detailLabel: "Rating analysts",
          value: compactAmount(row.analystCount),
        };
      case "ANALYST_TARGET_UPSIDE_PCT":
        return {
          label: "Est. upside",
          detailLabel: "Est. target upside",
          value: percent(row.analystTargetUpsidePct),
        };
      case "RETURN_1Y":
        return {
          label: "1Y return",
          value: percent(row.return1Y),
          direction: direction(row.return1Y),
        };
      case "VOLATILITY_30D":
        return {
          label: "30D vol.",
          detailLabel: "30D volatility",
          value: percent(row.volatility30D),
        };
    }
  };
  const second = screen.second?.field;
  return {
    ticker: row.ticker,
    primary: metric(screen.field),
    secondary:
      second && second !== screen.field
        ? metric(second)
        : {
            label: "Day",
            detailLabel: "Day change",
            value: percent(row.changePercent),
            direction: direction(row.changePercent),
          },
    details: [
      ["Price · quote units", exactAmount(row.currentPrice)],
      [
        "Price time (local)",
        row.priceAsOf == null
          ? row.currentPrice == null
            ? null
            : "Time not supplied"
          : marketTime(new Date(row.priceAsOf).toISOString(), true),
      ],
      ["Day change", percent(row.changePercent)],
      ["Market cap · USD", exactAmount(row.marketCap, "$")],
      ["Rating analysts", exactAmount(row.analystCount)],
      ["Est. target upside", percent(row.analystTargetUpsidePct)],
      ["1Y return", percent(row.return1Y)],
      ["30D volatility", percent(row.volatility30D)],
    ],
  };
}

export default function StockScreener({
  preview = false,
}: {
  preview?: boolean;
}) {
  const [field, setField] = useState<ScreenField>("MARKET_CAP"),
    [op, setOp] = useState<"GTE" | "LTE">("GTE"),
    [threshold, setThreshold] = useState("10000000000");
  const [result, setResult] = useState<Result | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [page, setPage] = useState(0);
  const [secondEnabled, setSecondEnabled] = useState(false),
    [secondField, setSecondField] = useState<ScreenField>("ANALYST_COUNT"),
    [secondOp, setSecondOp] = useState<"GTE" | "LTE">("GTE"),
    [secondThreshold, setSecondThreshold] = useState("");
  const examples: {
    label: string;
    short: string;
    field: ScreenField;
    threshold: string;
    op: "GTE" | "LTE";
  }[] = [
    {
      label: "Market cap ≥ $10B",
      short: "Market cap ≥ $10B",
      field: "MARKET_CAP",
      threshold: "10000000000",
      op: "GTE",
    },
    {
      label: "10+ analysts",
      short: "10+ analysts",
      field: "ANALYST_COUNT",
      threshold: "10",
      op: "GTE",
    },
    {
      label: "30-day volatility ≤ 25%",
      short: "30D volatility ≤ 25%",
      field: "VOLATILITY_30D",
      threshold: "25",
      op: "LTE",
    },
    {
      label: "1-year return ≥ 10%",
      short: "1Y return ≥ 10%",
      field: "RETURN_1Y",
      threshold: "10",
      op: "GTE",
    },
  ];
  const [order, setOrder] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || preview) return;
    const input =
      threshold.trim() && (!secondEnabled || secondThreshold.trim())
        ? screenInput({
            field,
            op,
            value: Number(threshold),
            ...(secondEnabled
              ? {
                  second: {
                    field: secondField,
                    op: secondOp,
                    value: Number(secondThreshold),
                  },
                }
              : {}),
          })
        : null;
    void run(input);
  };
  const run = async (input: ScreenInput | null) => {
    if (busy || preview) return;
    if (!input) {
      setError(
        "Check the values. For a range, set one minimum and one maximum. The minimum cannot exceed the maximum.",
      );
      return;
    }

    setBusy(true);
    setError("");
    setResult(null);
    setPage(0);
    setOrder("");
    try {
      setResult(await api<Result>("stock-screener", input));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Screen unavailable.");
    } finally {
      setBusy(false);
    }
  };
  const edited =
    !!result &&
    (field !== result.screen.field ||
      op !== result.screen.op ||
      threshold.trim() === "" ||
      Number(threshold) !== result.screen.value ||
      secondEnabled !== !!result.screen.second ||
      (secondEnabled &&
        (secondField !== result.screen.second?.field ||
          secondOp !== result.screen.second?.op ||
          secondThreshold.trim() === "" ||
          Number(secondThreshold) !== result.screen.second?.value)));
  const options = {
    Ticker: (r: ScreenRow) => r.ticker,
    Price: (r: ScreenRow) => r.currentPrice,
    "Day change": (r: ScreenRow) => r.changePercent,
    "Market cap": (r: ScreenRow) => r.marketCap,
    Analysts: (r: ScreenRow) => r.analystCount,
    "Est. upside": (r: ScreenRow) => r.analystTargetUpsidePct,
    "1Y return": (r: ScreenRow) => r.return1Y,
    "30D volatility": (r: ScreenRow) => r.volatility30D,
  };
  const sortedRows = orderResults(result?.results ?? [], order, options);
  const rows = sortedRows.slice(page * 25, (page + 1) * 25),
    pages = Math.max(1, Math.ceil((result?.results.length ?? 0) / 25));
  const breadth = result?.results.reduce(
    (a, r) => {
      if (r.changePercent === null) a.missing++;
      else if (r.changePercent > 0) a.positive++;
      else if (r.changePercent < 0) a.negative++;
      else a.unchanged++;
      return a;
    },
    { positive: 0, negative: 0, unchanged: 0, missing: 0 },
  );
  const comparison = rows.slice(0, 8);
  const maxChange = Math.max(
    0,
    ...comparison.map((r) =>
      r.changePercent === null ? 0 : Math.abs(r.changePercent),
    ),
  );
  return (
    <section
      className={`${s.screener} ${ui.root}`}
      aria-labelledby="stock-screener-title"
      data-atlas="stocks"
    >
      <div className={ui.quickTitle}>
        <h2 id="stock-screener-title">
          {preview ? "Sample filters" : "Run a screen"}
        </h2>
        <Help label="Screen coverage and sorting">
          <p>
            A quick screen runs one filter immediately. Use Custom screen to
            combine two filters. Each tracked stock must meet every condition.
            Missing measurements exclude a stock. The first measurement sets the
            initial order.
          </p>
          {result && (
            <p>
              Retrieved {marketTime(result.retrievedAt)}. If a quote has no
              timestamp, its price may reflect a previous close. Other
              measurements can have different observation dates.
            </p>
          )}
          <p>
            Analysts reporting ratings and price targets can differ. Screen
            matches are for research only.
          </p>
        </Help>
      </div>

      {preview && (
        <p role="status">
          Try a filter below. Live results require a connected account.
        </p>
      )}
      <div
        className={ui.examples}
        role="group"
        aria-label={preview ? "Preview a filter" : "Run a stock screen"}
      >
        {examples.map((example) => (
          <button
            key={example.field}
            aria-label={
              (preview ? "Preview " : "Run screen for ") + example.label
            }
            type="button"
            disabled={busy}
            aria-pressed={
              !!result &&
              !result.screen.second &&
              result.screen.field === example.field &&
              result.screen.value === Number(example.threshold) &&
              result.screen.op === example.op
            }
            onClick={() => {
              setField(example.field);
              setThreshold(example.threshold);
              setOp(example.op);
              setSecondEnabled(false);
              setCustomOpen(preview);
              setError("");
              if (!preview)
                void run(
                  screenInput({
                    field: example.field,
                    op: example.op,
                    value: Number(example.threshold),
                  }),
                );
            }}
          >
            {example.short}
          </button>
        ))}
      </div>
      <details
        className={ui.custom}
        open={customOpen}
        onToggle={(event) => setCustomOpen(event.currentTarget.open)}
      >
        <summary>Custom screen</summary>
        <form onSubmit={submit} className={ui.form}>
          <fieldset disabled={busy} className={ui.condition}>
            <legend>Condition 1</legend>
            <label className={s.search}>
              Measurement
              <select
                value={field}
                onChange={(e) => {
                  setField(e.target.value as ScreenField);
                  setThreshold("");
                }}
              >
                {Object.entries(screenerFields).map(([key, v]) => (
                  <option key={key} value={key}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.search}>
              Comparison
              <select
                value={op}
                onChange={(e) => setOp(e.target.value as "GTE" | "LTE")}
              >
                <option value="GTE">At least</option>
                <option value="LTE">At most</option>
              </select>
            </label>
            <label className={s.search}>
              Value · {units(field)}
              <input
                type="number"
                required
                min={screenerFields[field].min}
                step={field === "ANALYST_COUNT" ? "1" : "any"}
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
            </label>
          </fieldset>
          {secondEnabled && (
            <div
              role="group"
              aria-label="Additional condition"
              className={ui.additional}
            >
              <span className={ui.conditionLabel}>Condition 2 · AND</span>
              <label>
                And measurement
                <select
                  value={secondField}
                  disabled={busy}
                  onChange={(e) => {
                    setSecondField(e.target.value as ScreenField);
                    setSecondThreshold("");
                  }}
                >
                  {Object.entries(screenerFields).map(([key, v]) => (
                    <option key={key} value={key}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                And comparison
                <select
                  value={secondOp}
                  disabled={busy}
                  onChange={(e) => setSecondOp(e.target.value as "GTE" | "LTE")}
                >
                  <option value="GTE">At least</option>
                  <option value="LTE">At most</option>
                </select>
              </label>
              <label>
                Value · {units(secondField)}
                <input
                  type="number"
                  required
                  disabled={busy}
                  min={screenerFields[secondField].min}
                  step={secondField === "ANALYST_COUNT" ? "1" : "any"}
                  value={secondThreshold}
                  onChange={(e) => setSecondThreshold(e.target.value)}
                />
              </label>
            </div>
          )}
          <div className={ui.formActions} data-screen-actions="">
            <button
              type="button"
              disabled={busy}
              aria-label={
                secondEnabled
                  ? "Remove additional condition"
                  : "Add another condition"
              }
              onClick={() => setSecondEnabled(!secondEnabled)}
            >
              {secondEnabled ? "Remove condition" : "Add condition"}
            </button>
            <button
              className={ui.run}
              type="submit"
              disabled={
                preview ||
                busy ||
                threshold.trim() === "" ||
                (secondEnabled && secondThreshold.trim() === "")
              }
            >
              {busy ? "Running screen…" : "Run screen"}
            </button>
          </div>
        </form>
      </details>
      <ScreenerCatalog universe="STOCK" />
      {busy && !customOpen && <p role="status">Running screen…</p>}
      {edited && (
        <p className={ui.changed} role="status">
          Filters changed. Run the screen again to update these results.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className={ui.results}>
          {result.withheld.length > 0 && (
            <p>
              {result.withheld.join(" and ")} is withheld under your current app
              access. Its columns show Not supplied.
            </p>
          )}
          <p role="status">
            <strong>
              {result.matched > result.results.length
                ? `${result.results.length} of ${result.matched} matches`
                : `${result.matched} matches`}
            </strong>
            {" · "}Applied: {screenerFields[result.screen.field].label}{" "}
            {result.screen.op === "GTE" ? "≥" : "≤"}{" "}
            {result.screen.value.toLocaleString("en-US", {
              maximumSignificantDigits: 21,
            })}
            {result.screen.second && (
              <>
                {" "}
                AND {screenerFields[result.screen.second.field].label}{" "}
                {result.screen.second.op === "GTE" ? "≥" : "≤"}{" "}
                {result.screen.second.value.toLocaleString("en-US", {
                  maximumSignificantDigits: 21,
                })}
              </>
            )}
            {!order &&
              (result.screen.op === "GTE"
                ? " · High to low"
                : " · Low to high")}
          </p>
          <p className="small muted">
            Delayed prices · Analyst upside is an estimate.
          </p>
          {breadth && result.results.length > 0 && (
            <details className={ui.scope}>
              <summary>Day changes across these results</summary>
              <section
                className={ui.visualSummary}
                aria-label="Returned-set day changes"
              >
                <div>
                  <div
                    className={ui.breadthBar}
                    role="img"
                    aria-label={`${breadth.positive} positive, ${breadth.negative} negative, ${breadth.unchanged} unchanged, ${breadth.missing} not supplied among returned stocks`}
                  >
                    {(
                      ["positive", "negative", "unchanged", "missing"] as const
                    ).map((kind) => (
                      <span
                        key={kind}
                        data-kind={kind}
                        style={{
                          width: `${(breadth[kind] / result.results.length) * 100}%`,
                        }}
                      />
                    ))}
                  </div>
                  <dl className={ui.breadthLegend}>
                    {(
                      ["positive", "negative", "unchanged", "missing"] as const
                    ).map((kind) => (
                      <div key={kind} data-kind={kind}>
                        <dt>{kind === "missing" ? "Not supplied" : kind}</dt>
                        <dd>{breadth[kind]}</dd>
                      </div>
                    ))}
                  </dl>
                  <p>
                    Only the {result.results.length} returned stocks, not
                    market-wide breadth. Delayed observations may have different
                    timestamps; see the table.
                  </p>
                </div>
                <div>
                  <h3>Observed day change comparisons</h3>
                  <p>
                    First {comparison.length} rows on this page, in the applied
                    sort order. Not a performance ranking.
                  </p>
                  {comparison.map((r) => (
                    <div
                      className={ui.comparisonRow}
                      key={r.ticker}
                      data-direction={direction(r.changePercent)}
                    >
                      <span>{r.ticker}</span>
                      <div className={ui.comparisonTrack} aria-hidden="true">
                        <i className={ui.zeroGuide} />
                        {r.changePercent === null ? null : (
                          <span
                            className={ui.comparisonBar}
                            style={{
                              left:
                                r.changePercent < 0
                                  ? `${50 - (maxChange ? (Math.abs(r.changePercent) / maxChange) * 50 : 0)}%`
                                  : "50%",
                              width: `${maxChange ? (Math.abs(r.changePercent) / maxChange) * 50 : 0}%`,
                            }}
                          />
                        )}
                      </div>
                      <strong>{value(r.changePercent, "%")}</strong>
                    </div>
                  ))}
                  <div className={ui.comparisonAxis}>
                    <span>−{value(maxChange)}%</span>
                    <span>0</span>
                    <span>+{value(maxChange)}%</span>
                  </div>
                </div>
              </section>
            </details>
          )}
          {result.results.length > 1 && (
            <ResultOrder
              options={Object.keys(options)}
              order={order}
              onChange={(value) => {
                setOrder(value);
                setPage(0);
              }}
            />
          )}
          {pages > 1 && (
            <nav className={s.pagination} aria-label="Screen result pages">
              <button disabled={page === 0} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span>
                Page {page + 1} of {pages}
              </span>
              <button
                disabled={page + 1 >= pages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </nav>
          )}
          {result.results.length === 0 ? (
            <p>No stocks matched this filter.</p>
          ) : (
            <ScreenerRows
              label="Stock screener results"
              first="Stock"
              rows={rows.map((r) => compactStock(r, result.screen))}
            >
              <div
                className={s.tableScroll}
                tabIndex={0}
                role="region"
                aria-label="Stock screener results"
              >
                <table className={`${s.table} ${ui.table}`}>
                  <caption>Stock observations</caption>
                  <thead>
                    <tr>
                      <th>Stock</th>
                      <th>Price · quote units</th>
                      <th>Price observation (local)</th>
                      <th>Day change</th>
                      <th>Market cap · USD</th>
                      <th>Rating analysts</th>
                      <th>Target upside</th>
                      <th>1Y return</th>
                      <th>30D volatility</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.ticker}>
                        <th>
                          <Link
                            href={`/research/${encodeURIComponent(r.ticker)}`}
                          >
                            <ListingMark symbol={r.ticker} />
                            {r.ticker}{" "}
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </Link>
                        </th>
                        <td>{value(r.currentPrice)}</td>
                        <td>
                          {r.priceAsOf === null
                            ? "Time not supplied"
                            : marketTime(
                                new Date(r.priceAsOf).toISOString(),
                                true,
                              )}
                        </td>
                        <td data-direction={direction(r.changePercent)}>
                          {value(r.changePercent, "%")}
                        </td>
                        <td>
                          <ScreenAmount amount={r.marketCap} prefix="$" />
                        </td>
                        <td>{value(r.analystCount)}</td>
                        <td>{value(r.analystTargetUpsidePct, "%")}</td>
                        <td data-direction={direction(r.return1Y)}>
                          {value(r.return1Y, "%")}
                        </td>
                        <td>{value(r.volatility30D, "%")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ScreenerRows>
          )}
        </div>
      )}
    </section>
  );
}
