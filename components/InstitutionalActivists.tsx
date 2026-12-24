"use client";
import styles from "./InstitutionFinder.module.css";
import InstitutionDetail from "./InstitutionDetail";
import InstitutionFinder from "./InstitutionFinder";
import InstitutionQuarterly, { QuarterlyData } from "./InstitutionQuarterly";
import { useState } from "react";
import { useResource } from "./Session";
import type { SentiSenseResult } from "@/lib/sentisense-api";
import IntelligenceTable from "./IntelligenceTable";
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
            <h2>Super Investors</h2>
            <p>Quarterly 13F holdings · filings can lag trades</p>
          </div>
          <div className={styles.modes} role="group" aria-label="Filing type">
            {["Managers", "Activists", "Convertible bonds", "Calls & puts"].map(
              (x) => (
                <button
                  type="button"
                  key={x}
                  aria-pressed={mode === x}
                  onClick={() => setMode(x)}
                >
                  {x}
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
            <p>
              Newly reported or increased positions in the latest completed
              filing quarter. A change alone does not establish an activist
              campaign.
            </p>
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
                <p>
                  Quarter ended {r.data?.asOf ?? "not supplied"}.{" "}
                  {r.data?.isPreview ? "Limited subscription preview. " : ""}
                  {rows.length} shown of {r.data?.totalCount ?? rows.length}{" "}
                  returned positions. This does not certify every institution
                  filed.
                </p>
                <label>
                  Inspect a reported institution{" "}
                  <select
                    value={selected}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    <option value="">Choose an institution</option>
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
                {selected && (
                  <InstitutionDetail key={selected} cik={selected} />
                )}
                {!selected && (
                  <IntelligenceTable
                    title="Activist positions"
                    rows={rows.map((x) => ({
                      label: String(x.filerName),
                      date:
                        typeof x.filedDate === "string" ? x.filedDate : null,
                      href: null,
                      cells: [
                        {
                          label: "Company",
                          value: String(x.companyName ?? x.ticker),
                        },
                        { label: "Ticker", value: String(x.ticker) },
                        {
                          label: "Change",
                          value:
                            x.changeType === "NEW"
                              ? "New position"
                              : "Increased position",
                        },
                        { label: "Shares held", value: num(x.shares) },
                        {
                          label: "Reported value (USD)",
                          value: num(x.valueUsd),
                        },
                        { label: "Shares added", value: num(x.sharesChange) },
                        {
                          label: "Change %",
                          value:
                            x.changeType === "NEW"
                              ? "New position · no prior basis"
                              : typeof x.sharesChangePct === "number"
                                ? `${num(x.sharesChangePct)}%`
                                : "Not supplied",
                        },
                      ],
                    }))}
                  />
                )}
                {!rows.length && (
                  <p>No qualifying positions returned for this quarter.</p>
                )}
                <details>
                  <summary>Source and dates</summary>
                  <p>
                    Table dates refer to 13F filings. Holdings are measured at
                    quarter end. Retrieved {r.data?.retrievedAt}. Coverage is
                    limited to the first fifty positions.
                  </p>
                </details>
              </>
            )}
          </>
        )}
      </details>
    </div>
  );
}
