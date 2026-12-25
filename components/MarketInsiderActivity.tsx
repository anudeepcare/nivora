"use client";
import RecordTable from "./RecordTable";
import {
  ListingMark,
  ScreenAmount,
  ScreenerRows,
  compactAmount,
  exactAmount,
  issuerName,
} from "./ScreenerRows";
import { useState } from "react";
import Link from "next/link";
import { useResource } from "./Session";
import type { MarketInsider } from "@/lib/market-insider";
import { dateLabel } from "@/lib/format";
import { marketTime } from "@/lib/market-time";
import s from "./GlobalEarningsCalendar.module.css";
export default function MarketInsiderActivity() {
  const [days, setDays] = useState(90);
  return (
    <section
      className={s.root}
      aria-label="Market insider activity"
      data-market-report="insider"
    >
      <header>
        <h2>Insider activity</h2>
        <p>Form 4 totals by company, ranked by reported value.</p>
      </header>
      <div
        className="auryn-detail-tabs"
        role="group"
        aria-label="Insider lookback"
      >
        {[30, 90].map((n) => (
          <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>
            Past {n} days
          </button>
        ))}
      </div>
      <Activity key={days} days={days} />
    </section>
  );
}
function Activity({ days }: { days: number }) {
  const resource = useResource<MarketInsider>(
    `market-insider?days=${days}`,
    undefined,
    300000,
  );
  const [direction, setDirection] = useState<"buys" | "sells">("buys"),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const data = resource.data;
  const query = search.trim().toLowerCase();
  const source = data?.[direction] ?? [];
  const rows = query
    ? source.filter((r) =>
        `${r.ticker} ${r.companyName}`.toLowerCase().includes(query),
      )
    : source;
  const visible = rows.slice(page * 25, (page + 1) * 25);
  if (resource.loading) return <p role="status">Loading insider activity…</p>;
  if (resource.error)
    return (
      <div role="status">
        <p>{resource.error}</p>
        <div className={s.controls}>
          <button type="button" onClick={resource.refresh}>
            Retry insider activity
          </button>
        </div>
      </div>
    );
  if (!data) return <p role="status">Insider activity unavailable.</p>;
  return (
    <>
      {data.isPreview && (
        <p className={s.notice}>
          Limited provider preview · up to five companies per direction.
        </p>
      )}
      <div className={s.insiderFilters}>
        <div
          className="auryn-detail-tabs"
          role="group"
          aria-label="Activity direction"
        >
          {(["buys", "sells"] as const).map((d) => (
            <button
              key={d}
              aria-pressed={direction === d}
              onClick={() => {
                setDirection(d);
                setPage(0);
              }}
            >
              {d === "buys" ? "Reported buying" : "Reported selling"}
            </button>
          ))}
        </div>
        <div className={s.filters}>
          <label>
            Company or ticker
            <input
              type="search"
              placeholder="Filter companies"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
            />
          </label>
        </div>
      </div>
      {direction === "sells" && (
        <p className={s.note}>
          Reported sales can include transfers back to the issuer. They may
          overstate open-market selling.
        </p>
      )}
      <details className={s.disclosure}>
        <summary>Source and coverage</summary>
        <p className={s.note}>
          SentiSense ranks companies from a subset of SEC filings. Selling
          totals exclude tax withholding (code F) and include dispositions to
          the issuer (code D). These lists cannot establish market-wide net
          flows.
        </p>
        <p className={s.note}>
          Received{" "}
          <time dateTime={data.receivedAt} title={data.receivedAt}>
            {marketTime(data.receivedAt, false, true)}
          </time>
          . The server caches results for 15 minutes. This page may be older.
          The provider supplies no update time.
        </p>
      </details>
      {data.omitted > 0 && (
        <p className={s.note} role="status">
          {data.omitted}{" "}
          {data.omitted === 1 ? "record excluded" : "records excluded"} for
          incomplete data or dates outside this period.
        </p>
      )}
      {rows.length === 0 ? (
        <p>
          No matching companies in this response. This does not prove no insider
          transactions occurred.
        </p>
      ) : (
        <>
          <ScreenerRows
            first="Company"
            label="Insider activity"
            rows={visible.map((r) => ({
              ticker: r.ticker,
              subtitle: issuerName(r.companyName),
              path: `/research/${encodeURIComponent(r.ticker)}?tab=Ownership`,
              primary: { label: "Shares", value: compactAmount(r.totalShares) },
              secondary: {
                label: "Value",
                value: compactAmount(r.totalValue, "$"),
              },
              details: [
                [
                  "Filed name",
                  issuerName(r.companyName) === r.companyName
                    ? null
                    : r.companyName,
                ],
                ["Shares", exactAmount(r.totalShares)],
                ["Value · USD", exactAmount(r.totalValue, "$")],
                ["Insiders", String(r.insiderCount)],
                ["Trades", String(r.tradeCount)],
                ["Latest transaction", dateLabel(r.latestDate)],
                ["Latest insider", r.latestInsider],
                ["Role", r.latestTitle],
              ],
            }))}
          >
            <div
              className={s.scroll}
              tabIndex={0}
              role="region"
              aria-label="Insider activity table"
            >
              <RecordTable page title="insider activity on this page" sortOnly>
                <table>
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>Reported value (USD)</th>
                      <th>Shares</th>
                      <th>Insiders / trades</th>
                      <th>Latest transaction</th>
                      <th>Latest insider / role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => (
                      <tr key={r.ticker}>
                        <td data-field="Company">
                          <Link
                            href={`/research/${encodeURIComponent(r.ticker)}?tab=Ownership`}
                          >
                            <ListingMark symbol={r.ticker} />
                            {r.ticker}
                          </Link>
                          <small title={r.companyName}>
                            {issuerName(r.companyName)}
                          </small>
                        </td>
                        <td
                          data-field="Value (USD)"
                          data-sort-value={r.totalValue ?? undefined}
                        >
                          <ScreenAmount amount={r.totalValue} prefix="$" />
                        </td>
                        <td
                          data-field="Shares"
                          data-sort-value={r.totalShares ?? undefined}
                        >
                          <ScreenAmount amount={r.totalShares} />
                        </td>
                        <td data-field="Insiders / trades">
                          {r.insiderCount} / {r.tradeCount}
                        </td>
                        <td data-field="Latest transaction">
                          <time dateTime={r.latestDate}>
                            {dateLabel(r.latestDate)}
                          </time>
                        </td>
                        <td data-field="Insider / role">
                          {r.latestInsider || "Not supplied"}
                          <small>{r.latestTitle}</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </RecordTable>
            </div>
          </ScreenerRows>
          {rows.length > 25 && (
            <div className={s.controls}>
              <button
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <span>
                {page * 25 + 1}–{Math.min(rows.length, (page + 1) * 25)} of{" "}
                {rows.length} returned companies
              </span>
              <button
                disabled={(page + 1) * 25 >= rows.length}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
