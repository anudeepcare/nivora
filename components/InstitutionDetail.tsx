"use client";
import { Help } from "./Ui";
import { useState } from "react";
import { useResource } from "./Session";

import { institutionRows } from "@/lib/institution-view";
import IntelligenceTable from "./IntelligenceTable";
export default function InstitutionDetail({ cik }: { cik: string }) {
  const [history, setHistory] = useState(false);
  const [page, setPage] = useState({ offset: 0, reportDate: "" });
  const r = useResource<{
    data: unknown;
    status: string;
    isPreview: boolean;
    retrievedAt: string;
    canNext?: boolean;
    totalCount?: number | null;
    returnedCount?: number;
  }>(
    history
      ? `institution/${encodeURIComponent(cik)}?view=history`
      : `institution-directory?cik=${encodeURIComponent(cik)}&offset=${page.offset}${page.reportDate ? `&reportDate=${page.reportDate}` : ""}`,
    undefined,
    900000,
  );
  const d = r.data?.data as Record<string, unknown> | null;
  const rows = institutionRows(d, history);
  return (
    <div>
      <div role="group" aria-label="Institution evidence">
        <button
          className="btn"
          aria-pressed={!history}
          onClick={() => setHistory(false)}
        >
          Dated holdings
        </button>
        <button
          className="btn"
          aria-pressed={history}
          onClick={() => setHistory(true)}
        >
          Eight-quarter history
        </button>
      </div>
      {r.loading ? (
        <p role="status">Loading institution filings…</p>
      ) : r.error ||
        !["available", "preview"].includes(r.data?.status ?? "") ? (
        <p role="status">
          Institution evidence unavailable.{" "}
          <button
            onClick={() => {
              setPage({ offset: 0, reportDate: "" });
              r.refresh();
            }}
          >
            Reload first page
          </button>
        </p>
      ) : (
        <>
          <div className="number-first-title">
            <h4>{String(d?.displayName ?? "Reported institution")}</h4>
            <Help label="Institution filings">
              <p>
                Long US-listed equity filings, not total firm assets or
                investment returns. Shorts, futures, non-US holdings and option
                notional are excluded.
              </p>
              {!history && (
                <p>
                  Latest available filing: quarter ended{" "}
                  {String(d?.latestReportDate ?? "not supplied")}. This may
                  differ from the selected activist quarter and may still be
                  filing. The total includes exited positions.
                </p>
              )}
              <p>
                Quarterly changes require comparable filings. Estimated flow
                uses quarter-end snapshots. Price moves also affect equity
                value.
              </p>
              <p>Retrieved {r.data?.retrievedAt}.</p>
            </Help>
          </div>
          {r.data?.isPreview && <p>Limited subscription preview.</p>}
          {!history && (
            <p>
              Quarter ended {String(d?.latestReportDate ?? "not supplied")} ·{" "}
              {(r.data?.returnedCount ?? 0) > 0
                ? `${page.offset + 1}–${page.offset + (r.data?.returnedCount ?? 0)}`
                : "0"}{" "}
              of {String(d?.holdingsCount ?? "unknown")} rows
            </p>
          )}
          <IntelligenceTable
            headerSort
            recordHeading={history ? "Quarter" : "Company"}
            cellTone={(label, value) => {
              if (label === "Change") {
                switch (value.toUpperCase()) {
                  case "NEW":
                    return "new";
                  case "INCREASED":
                    return "increase";
                  case "DECREASED":
                  case "REDUCED":
                  case "EXITED":
                    return "decrease";
                }
              }
              if (
                label === "Share change %" ||
                label === "Estimated net flow (USD)"
              ) {
                if (value.startsWith("+")) return "increase";
                if (value.startsWith("-")) return "decrease";
              }
              if (
                label === "Reported value (USD)" ||
                label === "Reported equity (USD)"
              )
                return "value";
              if (
                label === "Portfolio weight %" ||
                label === "Top10 concentration %"
              )
                return "weight";
            }}
            title={
              history ? "Institution filing history" : "Institution holdings"
            }
            rows={rows.map((row) => (history ? row : { ...row, date: null }))}
          />
          {!rows.length && <p role="status">No filing rows returned.</p>}
          {!history &&
            !r.data?.isPreview &&
            (page.offset > 0 || r.data?.canNext) && (
              <nav aria-label="Institution holdings pages">
                <button
                  className="btn"
                  disabled={page.offset === 0}
                  onClick={() =>
                    setPage({
                      offset: Math.max(0, page.offset - 50),
                      reportDate: String(d?.latestReportDate ?? ""),
                    })
                  }
                >
                  Previous holdings
                </button>
                <button
                  className="btn"
                  disabled={!r.data?.canNext}
                  onClick={() =>
                    setPage({
                      offset: page.offset + 50,
                      reportDate: String(d?.latestReportDate ?? ""),
                    })
                  }
                >
                  Next holdings
                </button>
                {page.offset === 1000 && (
                  <p>
                    Interactive limit reached; this view does not include all
                    holdings.
                  </p>
                )}
              </nav>
            )}
        </>
      )}
    </div>
  );
}
