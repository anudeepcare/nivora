"use client";
import styles from "./InstitutionFinder.module.css";
import InstitutionDetail from "./InstitutionDetail";
import InstitutionFinder from "./InstitutionFinder";
import InstitutionQuarterly, { QuarterlyData } from "./InstitutionQuarterly";
import { Help } from "./Ui";
import {
  navigateSelection,
  observeResearchRail,
} from "@/lib/selection-navigation";
import { useState } from "react";
import { useResource } from "./Session";
import type { SentiSenseResult } from "@/lib/sentisense-api";
import RecordTable from "./RecordTable";
import ListingMark from "./ListingMark";
import Link from "next/link";
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v)
    ? v.toLocaleString("en-US")
    : "Not supplied";
export default function InstitutionalActivists({
  directoryOpen = false,
}: { directoryOpen?: boolean } = {}) {
  const [mode, setMode] = useState("Managers");
  const [expanded, setOpen] = useState(false),
    [selected, setSelected] = useState("");
  const open = directoryOpen ? mode === "Activists" : expanded;
  const r = useResource<SentiSenseResult>(
    open ? "institutional-activists" : null,
    undefined,
    900000,
  );
  const rows = Array.isArray(r.data?.data)
    ? (r.data.data as Record<string, unknown>[])
    : [];
  return (
    <div className={directoryOpen ? styles.directory : undefined}>
      {directoryOpen && (
        <header className={styles.heading}>
          <div>
            <h1>
              <img src="/icon.svg" alt="" width="30" height="32" />
              AURYN Investors
            </h1>
            <p>Quarterly 13F holdings · filings can lag trades</p>
          </div>
          <div
            className={styles.modes}
            ref={observeResearchRail}
            onKeyDown={navigateSelection}
            role="group"
            aria-label="Filing type"
          >
            {["Managers", "Activists", "Convertible bonds", "Calls & puts"].map(
              (x) => (
                <button
                  aria-label={x}
                  type="button"
                  key={x}
                  aria-pressed={mode === x}
                  onClick={() => setMode(x)}
                >
                  <span className={styles.longLabel}>{x}</span>
                  <span className={styles.shortLabel}>
                    {x === "Convertible bonds"
                      ? "Bonds"
                      : x === "Calls & puts"
                        ? "Options"
                        : x}
                  </span>
                </button>
              ),
            )}
          </div>
        </header>
      )}
      {(!directoryOpen || mode === "Managers") && (
        <InstitutionFinder defaultOpen={directoryOpen} />
      )}
      {!directoryOpen ? (
        <InstitutionQuarterly />
      ) : mode === "Convertible bonds" || mode === "Calls & puts" ? (
        <QuarterlyData
          key={mode}
          view={mode === "Convertible bonds" ? "bonds" : "options"}
        />
      ) : null}
      <details
        hidden={directoryOpen && !open}
        open={open}
        onToggle={(e) => {
          if (!directoryOpen) setOpen(e.currentTarget.open);
        }}
      >
        <summary hidden={directoryOpen}>
          Activist positions · latest completed filing quarter
        </summary>
        {open && (
          <>
            {r.loading ? (
              <p role="status">Checking filing quarter and positions…</p>
            ) : r.error ||
              !["available", "preview"].includes(r.data?.status ?? "") ? (
              <p role="status">
                Completed-quarter coverage unavailable.{" "}
                <button onClick={r.refresh}>Retry activist positions</button>
              </p>
            ) : (
              <>
                <div className={styles.subhead}>
                  <div className="number-first-title">
                    <strong>Quarter ended {r.data?.asOf ?? "—"}</strong>
                    <Help label="Activist positions">
                      <p>
                        New or increased holdings in the latest completed filing
                        quarter. A change alone does not establish an activist
                        campaign.
                      </p>
                      <p>
                        Dates show 13F filings. Holdings are measured at quarter
                        end. Coverage is limited to the first fifty positions.
                      </p>
                      <p>Retrieved {r.data?.retrievedAt}.</p>
                    </Help>
                  </div>
                  {r.data?.totalCount != null &&
                    r.data.totalCount > rows.length && (
                      <span>
                        First {rows.length} of {r.data.totalCount} positions
                      </span>
                    )}
                  {r.data?.isPreview && (
                    <span>Limited subscription preview</span>
                  )}
                  {!!rows.length && (
                    <label className={styles.inspect}>
                      <span className="sr-only">
                        Inspect a reported institution
                      </span>
                      <select
                        value={selected}
                        onChange={(e) => setSelected(e.target.value)}
                      >
                        <option value="">View an institution…</option>
                        {[
                          ...new Map(
                            rows
                              .filter(
                                (x) =>
                                  typeof x.filerCik === "string" &&
                                  /^\d{1,10}$/.test(x.filerCik),
                              )
                              .map((x) => [String(x.filerCik), x]),
                          ).values(),
                        ].map((x) => (
                          <option
                            key={String(x.filerCik)}
                            value={String(x.filerCik)}
                          >
                            {String(x.filerName)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                {selected && (
                  <InstitutionDetail key={selected} cik={selected} />
                )}
                {!selected && rows.length > 0 && (
                  <div
                    className={styles.filings}
                    role="region"
                    aria-label="Activist positions"
                    tabIndex={0}
                  >
                    <RecordTable
                      title="activist positions"
                      pageSize={10}
                      headerSort
                    >
                      <table>
                        <caption className="sr-only">
                          Quarterly positions in US dollars. New positions have
                          no prior percentage basis.
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">Ticker</th>
                            <th scope="col">Change</th>
                            <th scope="col">Change %</th>
                            <th scope="col">Institution</th>
                            <th scope="col">Value (USD)</th>
                            <th scope="col">Shares held</th>
                            <th scope="col">Shares added</th>
                            <th scope="col">Filed</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((x, index) => {
                            const symbol = String(x.ticker);
                            const fresh = x.changeType === "NEW";
                            const cik = String(x.filerCik ?? "");
                            return (
                              <tr key={`${cik}-${symbol}-${index}`}>
                                <th scope="row" data-sort-value={symbol}>
                                  <Link
                                    href={`/research/${encodeURIComponent(symbol)}`}
                                  >
                                    <ListingMark symbol={symbol} size={28} />
                                    <span>
                                      {symbol}
                                      {x.companyName &&
                                      x.companyName !== symbol ? (
                                        <small>{String(x.companyName)}</small>
                                      ) : null}
                                    </span>
                                  </Link>
                                </th>
                                <td>
                                  <span
                                    className={styles.position}
                                    data-new={fresh}
                                  >
                                    {fresh ? "New" : "Increased"}
                                  </span>
                                </td>
                                <td
                                  data-magnitude="off"
                                  data-sort-value={
                                    fresh
                                      ? "—"
                                      : typeof x.sharesChangePct === "number"
                                        ? x.sharesChangePct
                                        : "—"
                                  }
                                >
                                  {fresh ? (
                                    <span
                                      aria-label="New position · no prior basis"
                                      title="New position · no prior basis"
                                    >
                                      —
                                    </span>
                                  ) : typeof x.sharesChangePct === "number" ? (
                                    <strong
                                      data-cell-tone={
                                        x.sharesChangePct > 0
                                          ? "increase"
                                          : x.sharesChangePct < 0
                                            ? "decrease"
                                            : undefined
                                      }
                                    >
                                      {x.sharesChangePct > 0 ? "+" : ""}
                                      {num(x.sharesChangePct)}%
                                    </strong>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td>
                                  {/^\d{1,10}$/.test(cik) ? (
                                    <button
                                      type="button"
                                      className={styles.inspectName}
                                      onClick={() => setSelected(cik)}
                                    >
                                      {String(x.filerName)}
                                    </button>
                                  ) : (
                                    String(x.filerName)
                                  )}
                                </td>
                                <td
                                  data-cell-tone={
                                    typeof x.valueUsd === "number"
                                      ? "value"
                                      : undefined
                                  }
                                >
                                  {typeof x.valueUsd === "number"
                                    ? `$${num(x.valueUsd)}`
                                    : "—"}
                                </td>
                                <td data-magnitude="off">{num(x.shares)}</td>
                                <td data-magnitude="off">
                                  {num(x.sharesChange)}
                                </td>
                                <td>
                                  {typeof x.filedDate === "string"
                                    ? x.filedDate
                                    : "—"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </RecordTable>
                  </div>
                )}
                {!rows.length && (
                  <p>No qualifying positions returned for this quarter.</p>
                )}
              </>
            )}
          </>
        )}
      </details>
    </div>
  );
}
