"use client";
import RecordTable from "./RecordTable";
import { ArrowUpRight } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { useResource } from "./Session";
import InstitutionDetail from "./InstitutionDetail";
import type { InstitutionPage } from "@/lib/institution-directory";
import { amount, dateLabel } from "@/lib/format";
import styles from "./InstitutionFinder.module.css";
export default function InstitutionFinder({
  defaultOpen = false,
}: { defaultOpen?: boolean } = {}) {
  const [open, setOpen] = useState(defaultOpen),
    [draft, setDraft] = useState(""),
    [query, setQuery] = useState({ q: "", offset: 0, quarter: "" }),
    [selected, setSelected] = useState("");
  const p = new URLSearchParams({ q: query.q, offset: String(query.offset) });
  if (query.quarter) p.set("quarter", query.quarter);
  const r = useResource<InstitutionPage>(
    open ? `institution-directory?${p}` : null,
    undefined,
    300000,
  );
  const unique =
    !r.loading &&
    !r.error &&
    r.data?.offset === 0 &&
    r.data?.institutions.length === 1 &&
    (r.data.totalCount === 1 || r.data.totalCount === null)
      ? r.data.institutions[0]
      : null;
  // Auto-open only a single exact legal name (including conventional corporate suffixes).
  const key = (name: string) =>
    name
      .toLowerCase()
      .replace(/[.,]/g, "")
      .replace(
        /(?: (?:inc|llc|lp|ltd|corp|corporation|holdings|management|capital management|family office))+$/g,
        "",
      )
      .trim();
  const active =
    selected ||
    (query.q &&
    unique &&
    key(query.q) &&
    key(unique.displayName) === key(query.q)
      ? unique.cik
      : "");
  const maxEquity = Math.max(
    0,
    ...(r.data?.institutions.map((i) => i.totalValueUsd ?? 0) ?? []),
  );
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (active) panel.current?.focus();
  }, [active]);
  function search(name: string) {
    setDraft(name);
    setQuery({ q: name, offset: 0, quarter: "" });
    setSelected("");
  }
  return (
    <details
      className={styles.finder}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary hidden={defaultOpen}>
        Find an institution · reported equity holdings
      </summary>
      {open && (
        <>
          {!active && (
            <>
              <div className={styles.kicker}>
                <h3>Featured managers</h3>
                {(query.q || selected) && (
                  <button type="button" onClick={() => search("")}>
                    View all institutions
                  </button>
                )}
              </div>
              <div
                className={styles.featured}
                aria-label="Featured manager searches"
              >
                {[
                  ["Berkshire Hathaway", "Berkshire Hathaway"],
                  ["Bill Ackman", "Pershing Square"],
                  ["Stanley Druckenmiller", "Duquesne"],
                  ["David Tepper", "Appaloosa"],
                  ["Li Lu", "Himalaya Capital"],
                  ["Philippe Laffont", "Coatue"],
                ].map(([manager, firm], i) => (
                  <button
                    key={firm}
                    type="button"
                    onClick={() => search(firm)}
                    aria-pressed={query.q === firm}
                  >
                    <span
                      className={styles.initials}
                      data-color={i}
                      aria-hidden="true"
                    >
                      {manager
                        .split(" ")
                        .slice(0, 2)
                        .map((x) => x[0])
                        .join("")}
                    </span>
                    <span>
                      <strong>{manager}</strong>
                      <small>
                        {firm === manager ? "Holding company" : firm}
                      </small>
                    </span>
                    <ArrowUpRight size={18} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </>
          )}
          <div className={styles.directoryBar}>
            <div>
              <h3>{active ? "Selected filings" : "Institution directory"}</h3>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                search(draft.trim());
              }}
            >
              <label>
                <span className="sr-only">Institution name</span>
                <input
                  type="search"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={100}
                  placeholder="Search institutions"
                />
              </label>
              <button className="btn" type="submit">
                Search
              </button>
            </form>
          </div>
          {active && (
            <section
              className={styles.detail}
              aria-label="Selected institution"
              key={active}
              tabIndex={-1}
              ref={panel}
            >
              <div className={styles.detailHead}>
                <button
                  className="btn"
                  onClick={() => {
                    if (selected) setSelected("");
                    else search("");
                  }}
                >
                  {selected ? "Back to results" : "Close"}
                </button>
              </div>
              <InstitutionDetail key={active} cik={active} />
            </section>
          )}
          {r.loading ? (
            <p role="status">Loading institutions…</p>
          ) : r.error ? (
            <p role="alert">
              {r.error} <button onClick={r.refresh}>Retry</button>
            </p>
          ) : (
            r.data &&
            !active && (
              <>
                {r.data.returnedCount > 0 && (
                  <p className={styles.metadata}>
                    <strong>{r.data.quarter}</strong>
                    <span>
                      {r.data.offset + 1}–{r.data.offset + r.data.returnedCount}{" "}
                      of {r.data.totalCount?.toLocaleString() ?? "unknown"}
                    </span>
                    <span>Updated {dateLabel(r.data.retrievedAt)}</span>
                  </p>
                )}
                {r.data.institutions.length === 0 ? (
                  <p role="status">
                    No match for this institution. Try part of the firm name.
                  </p>
                ) : (
                  <div
                    className={styles.results}
                    tabIndex={0}
                    role="region"
                    aria-label="Institution search results"
                  >
                    <RecordTable
                      page
                      headerSort
                      title="institutions on this page"
                      sortOnly
                    >
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Institution</th>
                            <th scope="col">Reported equity</th>
                            <th scope="col">Holdings</th>
                            <th>
                              <span className="sr-only">Open</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.data.institutions.map((i, index) => (
                            <tr key={i.cik} data-selected={selected === i.cik}>
                              <th scope="row">
                                <button
                                  className={styles.name}
                                  onClick={() => setSelected(i.cik)}
                                  aria-pressed={selected === i.cik}
                                >
                                  <span
                                    className={styles.ordinal}
                                    aria-hidden="true"
                                  >
                                    {query.offset + index + 1}
                                  </span>
                                  <span>{i.displayName}</span>
                                </button>
                              </th>
                              <td
                                data-sort-value={i.totalValueUsd ?? "—"}
                                data-magnitude="custom"
                              >
                                {i.totalValueUsd === null ? (
                                  "—"
                                ) : (
                                  <>
                                    {amount(i.totalValueUsd, "USD", true)}
                                    {maxEquity > 0 &&
                                      r.data!.institutions.length > 1 && (
                                        <span
                                          aria-hidden="true"
                                          className={styles.equityTrack}
                                        >
                                          <i
                                            style={{
                                              width:
                                                Math.min(
                                                  100,
                                                  Math.max(
                                                    0,
                                                    (i.totalValueUsd /
                                                      maxEquity) *
                                                      100,
                                                  ),
                                                ) + "%",
                                            }}
                                          />
                                        </span>
                                      )}
                                  </>
                                )}
                              </td>
                              <td>
                                {i.holdingsCount?.toLocaleString() ?? "—"}
                              </td>
                              <td>
                                <button
                                  className={styles.open}
                                  aria-label={"View holdings: " + i.displayName}
                                  onClick={() => setSelected(i.cik)}
                                >
                                  <ArrowUpRight size={16} aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </RecordTable>
                  </div>
                )}
                {maxEquity > 0 && r.data.institutions.length > 1 && (
                  <small className={styles.basis}>
                    Sorting and equity bars compare the current page.
                  </small>
                )}
                {(r.data.canNext || query.offset > 0) && (
                  <nav aria-label="Institution finder pages">
                    <button
                      className="btn"
                      disabled={query.offset === 0}
                      onClick={() =>
                        setQuery({
                          ...query,
                          offset: Math.max(0, query.offset - 50),
                          quarter: r.data!.quarter,
                        })
                      }
                    >
                      Previous institutions
                    </button>
                    <button
                      className="btn"
                      disabled={!r.data.canNext}
                      onClick={() =>
                        setQuery({
                          ...query,
                          offset: query.offset + 50,
                          quarter: r.data!.quarter,
                        })
                      }
                    >
                      Next institutions
                    </button>
                  </nav>
                )}
                {query.offset === 1000 && (
                  <p>
                    Interactive limit reached. Narrow the institution name
                    search.
                  </p>
                )}
              </>
            )
          )}
        </>
      )}
    </details>
  );
}
