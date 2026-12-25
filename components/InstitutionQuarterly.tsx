"use client";
import { useState } from "react";
import { useResource } from "./Session";
import type { QuarterlyResult } from "@/lib/institution-quarterly";
import IntelligenceTable from "./IntelligenceTable";
export function QuarterlyData({ view }: { view: "bonds" | "options" }) {
  const r = useResource<QuarterlyResult>(
    `institution-quarterly?view=${view}`,
    undefined,
    300000,
  );
  const d = r.data;
  if (r.loading)
    return (
      <p role="status">Checking available quarter and reported positions…</p>
    );
  if (r.error || !d)
    return (
      <p role="status">
        Quarterly positions unavailable.{" "}
        <button onClick={r.refresh}>Retry</button>
      </p>
    );
  const rows = d.rows;
  return (
    <section aria-label="Quarterly institutional positions">
      <h4>
        {view === "bonds"
          ? "Convertible bond positions"
          : "Reported call and put positions"}
      </h4>
      <p>
        Quarter ended {d.reportDate}
        {d.omitted > 0 && ` · ${d.rows.length} of ${d.returnedCount} rows`}
        {d.omitted > 0 && ` · ${d.omitted} omitted`}
        {d.isPreview && " · Limited subscription preview"}
      </p>
      <IntelligenceTable
        tickerRows
        pageSize={25}
        title={
          view === "bonds"
            ? "Convertible bonds by underlying"
            : "Options by underlying"
        }
        rows={rows.map((x) => ({
          label: x.ticker,
          date: null,
          href: null,
          cells: [
            { label: "Company", value: x.companyName || "Not supplied" },
            ...x.metrics.map((m) => ({
              label: m.label,
              value:
                m.value === null
                  ? "Not supplied"
                  : m.value.toLocaleString("en-US"),
            })),
            ...(x.notation
              ? [{ label: "Reported bond notation", value: x.notation }]
              : []),
          ],
        }))}
      />
      {!d.rows.length && (
        <p>
          No usable positions returned for this quarter. This is not proof of no
          market-wide exposure.
        </p>
      )}
      <details>
        <summary>Source and coverage</summary>
        <p>
          Quarterly 13F disclosures, not live trades or contract volume. Values
          are reported exposure, not option premiums. Short positions and hedges
          are unresolved. Invalid and duplicate rows are omitted. SEC 13F
          records. The latest non-pending quarter actually returned by the
          source is selected. The dataset does not echo its quarter; the
          displayed date is the validated request date. Source pages are not
          supported: these controls page only the returned dataset, not an
          exhaustive ownership census. Retrieved {d.retrievedAt}. Loaded results
          may be older. Reported share/unit changes are quarterly differences,
          not cash flows or contract counts; no directional interpretation is
          inferred.
        </p>
      </details>
    </section>
  );
}
export default function InstitutionQuarterly() {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"bonds" | "options">("bonds");
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Quarterly bonds and options · reported positions</summary>
      {open && (
        <>
          <div role="group" aria-label="Quarterly position type">
            <button
              className="btn"
              aria-pressed={view === "bonds"}
              onClick={() => setView("bonds")}
            >
              Convertible bonds
            </button>
            <button
              className="btn"
              aria-pressed={view === "options"}
              onClick={() => setView("options")}
            >
              Call / put positions
            </button>
          </div>
          <QuarterlyData key={view} view={view} />
        </>
      )}
    </details>
  );
}
