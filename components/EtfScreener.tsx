"use client";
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
import {
  etfFields,
  etfScreenInput,
  type EtfInput,
  type EtfRow,
} from "@/lib/etf-screener";
import s from "./GlobalEarningsCalendar.module.css";
type Result = {
  matched: number;
  results: EtfRow[];
  retrievedAt: string;
  screen: EtfInput;
  limit: number;
};
const number = (n: number | null, suffix = "") =>
  n === null
    ? "Not supplied"
    : n.toLocaleString(undefined, {
        maximumFractionDigits: suffix === "%" ? 5 : 3,
      }) + suffix;
function compactFund(row: EtfRow, screen: EtfInput): CompactRow {
  const metric = (field: EtfInput["field"]) => {
    switch (field) {
      case "EXPENSE_RATIO":
        return {
          label: "Annual fee",
          value: row.expenseRatio == null ? "—" : number(row.expenseRatio, "%"),
        };
      case "MARKET_CAP":
        return {
          label: "Assets",
          detailLabel: "Assets · USD",
          value: compactAmount(row.marketCap, "$"),
        };
      case "HOLDINGS_COUNT":
        return { label: "Holdings", value: compactAmount(row.holdingsCount) };
      case "WEIGHT_COVERED_PCT":
        return {
          label: "Coverage",
          detailLabel: "Weight covered",
          value:
            row.weightCoveredPct == null
              ? "—"
              : number(row.weightCoveredPct, "%"),
        };
    }
  };
  const second = screen.second?.field;
  const fallback =
    screen.field === "MARKET_CAP" ? "EXPENSE_RATIO" : "MARKET_CAP";
  return {
    ticker: row.ticker,
    subtitle: [
      row.name,
      row.partial === true
        ? "Partial holdings"
        : row.partial === null
          ? "Completeness unknown"
          : null,
    ]
      .filter(Boolean)
      .join(" · "),
    primary: metric(screen.field),
    secondary: metric(second && second !== screen.field ? second : fallback),
    details: [
      ["Issuer", row.issuer],
      ["Asset class", row.assetClass],
      ["Assets · USD", exactAmount(row.marketCap, "$")],
      ["Annual fee", number(row.expenseRatio, "%")],
      ["Holdings", exactAmount(row.holdingsCount)],
      ["Weight covered", number(row.weightCoveredPct, "%")],
      [
        "Snapshot built (UTC)",
        row.lastUpdated
          ? new Date(row.lastUpdated * 1000)
              .toISOString()
              .replace("T", " ")
              .replace(".000Z", "")
          : null,
      ],
    ],
  };
}
export default function EtfScreener() {
  const [field, setField] = useState<EtfInput["field"]>("EXPENSE_RATIO"),
    [op, setOp] = useState<EtfInput["op"]>("LTE"),
    [threshold, setThreshold] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<Result | null>(null),
    [page, setPage] = useState(0);
  const [secondEnabled, setSecondEnabled] = useState(false),
    [secondField, setSecondField] =
      useState<EtfInput["field"]>("WEIGHT_COVERED_PCT"),
    [secondOp, setSecondOp] = useState<"GTE" | "LTE">("GTE"),
    [secondThreshold, setSecondThreshold] = useState("");
  const [order, setOrder] = useState("");
  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const input =
      threshold.trim() && (!secondEnabled || secondThreshold.trim())
        ? etfScreenInput({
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
      setResult(await api<Result>("etf-screener", input));
    } catch (e) {
      setError(e instanceof Error ? e.message : "ETF screen unavailable.");
    } finally {
      setBusy(false);
    }
  };
  const edited =
    result &&
    (field !== result.screen.field ||
      op !== result.screen.op ||
      !threshold.trim() ||
      Number(threshold) !== result.screen.value ||
      secondEnabled !== Boolean(result.screen.second) ||
      (secondEnabled &&
        (secondField !== result.screen.second?.field ||
          secondOp !== result.screen.second?.op ||
          !secondThreshold.trim() ||
          Number(secondThreshold) !== result.screen.second?.value)));
  const options = {
    Ticker: (r: EtfRow) => r.ticker,
    Assets: (r: EtfRow) => r.marketCap,
    "Annual fee": (r: EtfRow) => r.expenseRatio,
    Holdings: (r: EtfRow) => r.holdingsCount,
    Coverage: (r: EtfRow) => r.weightCoveredPct,
  };
  const sortedRows = orderResults(result?.results ?? [], order, options);
  const rows = sortedRows.slice(page * 25, (page + 1) * 25);
  return (
    <section className={s.root} aria-label="ETF screener">
      <header>
        <h2>ETF screener</h2>
      </header>
      <ScreenerCatalog universe="ETF" />
      <form onSubmit={run}>
        <div className={s.filters}>
          <label>
            Fund metric
            <select
              disabled={busy}
              value={field}
              onChange={(e) => {
                setField(e.target.value as EtfInput["field"]);
                setThreshold("");
              }}
            >
              {Object.entries(etfFields).map(([key, v]) => (
                <option key={key} value={key}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Comparison
            <select
              disabled={busy}
              value={op}
              onChange={(e) => setOp(e.target.value as EtfInput["op"])}
            >
              <option value="LTE">At most</option>
              <option value="GTE">At least</option>
            </select>
          </label>
          <label>
            Threshold
            <input
              type="number"
              required
              min={etfFields[field].min}
              max={etfFields[field].max}
              step={field === "HOLDINGS_COUNT" ? "1" : "any"}
              disabled={busy}
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
            />
          </label>
        </div>
        <div
          role="group"
          aria-label="Additional condition"
          className={s.filters}
        >
          {!secondEnabled ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setSecondEnabled(true)}
            >
              Add another condition
            </button>
          ) : (
            <>
              <label>
                And measurement
                <select
                  value={secondField}
                  disabled={busy}
                  onChange={(e) => {
                    setSecondField(e.target.value as EtfInput["field"]);
                    setSecondThreshold("");
                  }}
                >
                  {Object.entries(etfFields).map(([key, v]) => (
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
                And value
                <input
                  type="number"
                  required
                  disabled={busy}
                  min={etfFields[secondField].min}
                  max={etfFields[secondField].max}
                  step={secondField === "HOLDINGS_COUNT" ? "1" : "any"}
                  value={secondThreshold}
                  onChange={(e) => setSecondThreshold(e.target.value)}
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => setSecondEnabled(false)}
              >
                Remove additional condition
              </button>
            </>
          )}
        </div>
        <div className={s.controls}>
          <button disabled={busy}>
            {busy ? "Running…" : "Run ETF screen"}
          </button>
        </div>
      </form>
      <p className={s.note}>
        For expense ratios, 0.09 means 0.09%. All filters apply.
      </p>
      {edited && (
        <p role="status">
          Filters changed. Run the screen again to update these results.
        </p>
      )}
      {error && <p role="status">{error}</p>}
      {result && (
        <>
          <p>
            {result.results.length} returned of {result.matched} matching funds
            · Maximum {result.limit}. Screen:{" "}
            {etfFields[result.screen.field].label}{" "}
            {result.screen.op === "LTE" ? "≤" : "≥"} {result.screen.value}
            {result.screen.second && (
              <>
                {" "}
                AND {etfFields[result.screen.second.field].label}{" "}
                {result.screen.second.op === "GTE" ? "≥" : "≤"}{" "}
                {result.screen.second.value}
              </>
            )}
            .
          </p>
          <p className={s.note}>ETF snapshot prices · Delayed</p>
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
          {result.results.length === 0 ? (
            <p>
              No matching funds in this response. Missing fields may exclude
              otherwise relevant funds.
            </p>
          ) : (
            <>
              <ScreenerRows
                label="ETF screen results"
                first="Fund"
                rows={rows.map((r) => compactFund(r, result.screen))}
              >
                <div
                  className={s.scroll}
                  role="region"
                  aria-label="ETF screen results"
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Fund</th>
                        <th>AUM (USD)</th>
                        <th>Annual fee</th>
                        <th>Holdings</th>
                        <th>Weight covered</th>
                        <th>Snapshot built</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.ticker}>
                          <td>
                            <Link
                              href={`/research/${encodeURIComponent(r.ticker)}`}
                            >
                              <ListingMark symbol={r.ticker} />
                              {r.ticker}
                            </Link>
                            <br />
                            {r.name}
                            <br />
                            {[r.issuer, r.assetClass]
                              .filter(Boolean)
                              .join(" · ")}
                          </td>
                          <td>
                            <ScreenAmount amount={r.marketCap} prefix="$" />
                          </td>
                          <td>{number(r.expenseRatio, "%")}</td>
                          <td>
                            {number(r.holdingsCount)}
                            {r.partial === true
                              ? " · Partial holdings"
                              : r.partial === null
                                ? " · Completeness unknown"
                                : ""}
                          </td>
                          <td>{number(r.weightCoveredPct, "%")}</td>
                          <td>
                            {r.lastUpdated
                              ? new Date(r.lastUpdated * 1000).toISOString()
                              : "Not supplied"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </ScreenerRows>
              {result.results.length > 25 && (
                <div className={s.controls}>
                  <button
                    disabled={page === 0}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {page + 1} of {Math.ceil(result.results.length / 25)}
                  </span>
                  <button
                    disabled={(page + 1) * 25 >= result.results.length}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
      <details>
        <summary>Source and limitations</summary>
        <p className={s.note}>
          Only funds with data for every filter qualify. Limited results show
          the total match count. Snapshots refresh roughly every 20 minutes
          during the session. Exact quote times are unavailable.
          {result && <span> Received {result.retrievedAt}.</span>}
        </p>
      </details>
    </section>
  );
}
