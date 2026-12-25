"use client";
import ListingMark from "./ListingMark";
import { useState } from "react";
import Link from "next/link";
import { useResource } from "./Session";
import type { SentiSenseResult } from "@/lib/sentisense-api";

import s from "./SentiSensePanels.module.css";
import picker from "./OptionsMarketOverview.module.css";
const finite = (v: unknown, percent = false) =>
  typeof v === "number" && Number.isFinite(v)
    ? `${(v * (percent ? 100 : 1)).toFixed(2)}${percent ? "%" : "×"}`
    : "Not supplied";

const columns = [
  ["ticker", "Instrument"],
  ["asOf", "Observed date"],
  ["atmIv", "ATM implied volatility"],
  ["pcVol", "Put/call volume"],
] as const;
const shortLabels = {
  ticker: "Ticker",
  asOf: "Date",
  atmIv: "ATM IV",
  pcVol: "Put/call",
};
const natural = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
type Observation = Record<string, unknown>;
type Order = { key: string; descending: boolean };

// Sort raw observations first. Ordering a rounded value or a page of 25 can
// hide the highest readings in the returned set.
function orderObservations(
  records: Observation[],
  order: Order,
  asOf?: string,
) {
  if (!order.key) return records;
  const get = (row: Observation) => {
    const raw = row[order.key];
    if (order.key === "asOf") return typeof raw === "string" ? raw : asOf;
    if (order.key === "ticker") return String(raw);
    return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
  };
  return records.slice().sort((a, b) => {
    const x = get(a),
      y = get(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    const difference =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : natural.compare(String(x), String(y));
    return order.descending ? -difference : difference;
  });
}

export default function OptionsMarketOverview({
  preview = false,
  standalone = false,
}: {
  preview?: boolean;
  standalone?: boolean;
}) {
  const [board, setBoard] = useState("stocks");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [order, setOrder] = useState<Order>({ key: "", descending: false });
  const resource = useResource<SentiSenseResult>(
    !preview ? "options-overview" : null,
    undefined,
    300000,
  );
  if (preview) return null;
  const data = resource.data?.data as {
    asOf?: string;
    coverageCount?: number;
    rows?: Observation[];
    etfRows?: Observation[];
  } | null;
  const records = (board === "stocks" ? data?.rows : data?.etfRows) ?? [];
  const needle = query.trim().toLowerCase();
  const visible = records.filter(
    (record) =>
      typeof record.ticker === "string" &&
      (!needle || record.ticker.toLowerCase().includes(needle)),
  );
  const observationDate = (row: Observation) =>
    typeof row.asOf === "string" ? row.asOf : data?.asOf;
  const firstDate = records.length ? observationDate(records[0]) : undefined;
  const sharedDate =
    firstDate && records.every((row) => observationDate(row) === firstDate)
      ? firstDate
      : undefined;
  const pageSize = 25;
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const pageRows = orderObservations(visible, order, data?.asOf).slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const available =
    resource.data?.status === "available" ||
    resource.data?.status === "preview";
  return (
    <section className={`${s.optionsPanel} ${picker.overview}`}>
      {!standalone && (
        <header className={s.header}>
          <h3>Options across the market</h3>
          <Link href="/options">Open market workspace ↗</Link>
        </header>
      )}
      <div className={picker.marketBar}>
        <nav className="auryn-view-tabs" aria-label="Options universe">
          {["stocks", "funds"].map((id) => (
            <button
              key={id}
              aria-pressed={board === id}
              onClick={() => {
                setBoard(id);
                setPage(0);
              }}
            >
              {id === "stocks" ? "Stocks" : "ETFs"}
            </button>
          ))}
        </nav>
        {available && (
          <span className={picker.resultCount} role="status">
            {visible.length.toLocaleString("en-US")}
            {needle ? ` of ${records.length.toLocaleString("en-US")}` : ""}{" "}
            {board === "stocks" ? "stocks" : "ETFs"} ·{" "}
            {sharedDate ?? "End of day"}
            {resource.data?.isPreview && " · Limited preview"}
          </span>
        )}
        <details className={picker.coverage}>
          <summary aria-label="About market options">ⓘ</summary>
          <p>
            Stocks and ETFs are separate. Sorting applies to all matching
            observations returned for this group. Implied volatility and volume
            ratios do not indicate trade direction.
            {board === "stocks" && data?.coverageCount != null
              ? ` Provider coverage includes ${data.coverageCount.toLocaleString("en-US")} stocks.`
              : ""}
            {resource.data?.isPreview
              ? " Other symbols may be outside this preview."
              : ""}
          </p>
        </details>
      </div>
      {resource.loading ? (
        <p role="status">Loading market observations…</p>
      ) : resource.error ? (
        <p role="status">
          Market observations could not be loaded.{" "}
          <button onClick={resource.refresh}>Retry market overview</button>
        </p>
      ) : !available ? (
        <p role="status">Market options coverage is unavailable.</p>
      ) : (
        <>
          <div className={picker.marketBar}>
            <label className={picker.search}>
              <span className="sr-only">Search covered instruments</span>
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
                placeholder="Search by ticker"
              />
            </label>
            {pages > 1 && (
              <nav
                className={picker.pagination}
                aria-label="Market observations pages"
              >
                <button
                  disabled={currentPage === 0}
                  onClick={() => setPage(currentPage - 1)}
                  aria-label="Previous page"
                >
                  ‹
                </button>
                <span role="status">
                  Page {currentPage + 1} of {pages}
                </span>
                <button
                  disabled={currentPage + 1 >= pages}
                  onClick={() => setPage(currentPage + 1)}
                  aria-label="Next page"
                >
                  ›
                </button>
              </nav>
            )}
          </div>
          {visible.length === 0 ? (
            <p>
              {needle
                ? `No instruments match “${query}”. Try another ticker.`
                : "No observations for this group."}
            </p>
          ) : (
            <div
              className={picker.tableScroll}
              role="region"
              aria-label="Market options observations"
              tabIndex={0}
            >
              <table className={picker.table}>
                <caption className="sr-only">
                  End-of-day options observations. Select a ticker to open its
                  options research.
                </caption>
                <thead>
                  <tr>
                    {columns.map(([key, label]) => {
                      if (key === "asOf" && sharedDate) return null;
                      const active = order.key === key;
                      return (
                        <th
                          key={key}
                          scope="col"
                          aria-sort={
                            !active
                              ? undefined
                              : order.descending
                                ? "descending"
                                : "ascending"
                          }
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setOrder({
                                key: active && order.descending ? "" : key,
                                descending: active && !order.descending,
                              });
                              setPage(0);
                            }}
                            aria-label={
                              active && order.descending
                                ? `Restore original order after sorting by ${label}`
                                : `Sort by ${label} ${active ? "descending" : "ascending"}`
                            }
                          >
                            <span className={picker.longLabel}>{label}</span>
                            <span className={picker.shortLabel}>
                              {shortLabels[key]}
                            </span>
                            <span aria-hidden="true">
                              {active ? (order.descending ? "↓" : "↑") : "↕"}
                            </span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((record, index) => (
                    <tr key={`${record.ticker}:${index}`}>
                      <th scope="row">
                        <Link
                          href={`/research/${encodeURIComponent(String(record.ticker))}?tab=Options`}
                        >
                          <ListingMark symbol={String(record.ticker)} />
                          {String(record.ticker)}{" "}
                          <span aria-hidden="true">
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.7"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M4 12L12 4M4 4H12V12" />
                            </svg>
                          </span>
                        </Link>
                      </th>
                      {!sharedDate && (
                        <td data-field="asOf">
                          {observationDate(record) ?? "Not supplied"}
                        </td>
                      )}
                      <td data-field="atmIv">{finite(record.atmIv, true)}</td>
                      <td>{finite(record.pcVol)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
