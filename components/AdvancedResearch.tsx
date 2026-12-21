"use client";
import PanelProgress from "./PanelProgress";
import { navigateSelection } from "@/lib/selection-navigation";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { Research } from "@/lib/types";
import { reportAdvancedStudies } from "@/lib/advanced-research";
import { dateLabel } from "@/lib/format";
import AdvancedDashboard from "./AdvancedDashboard";
const PositionWorkbench = dynamic(
  () => import("./ProfessionalWorkbench").then((m) => m.PositionWorkbench),
  { loading: () => <PanelProgress label="Opening position workbench" /> },
);
const ExpectationWorkbench = dynamic(
  () => import("./ProfessionalWorkbench").then((m) => m.ExpectationWorkbench),
  { loading: () => <PanelProgress label="Opening valuation workbench" /> },
);
const ContextWorkbench = dynamic(
  () => import("./ProfessionalWorkbench").then((m) => m.ContextWorkbench),
  { loading: () => <PanelProgress label="Opening market workbench" /> },
);
const HistoryWorkbench = dynamic(
  () => import("./ProfessionalWorkbench").then((m) => m.HistoryWorkbench),
  { loading: () => <PanelProgress label="Opening historical workbench" /> },
);
export default function AdvancedResearch({
  research: r,
  initialSection = "risk",
  overviewPresent = false,
}: {
  research: Research;
  initialSection?: string;
  overviewPresent?: boolean;
}) {
  const s = useMemo(() => reportAdvancedStudies(r), [r]);
  const [active, setActive] = useState(initialSection),
    [visited, setVisited] = useState(["risk", initialSection]);
  const sections = [
    ["risk", "Risk & conditions"],
    ["position", "Position design"],
    ["expectations", "Expectations"],
    ["market", "Market context"],
    ["history", "Historical lens"],
  ];
  function activate(id: string) {
    setActive(id);
    setVisited((old) => (old.includes(id) ? old : [...old, id]));
  }
  return (
    <div className="professional-studio depth-advanced">
      <header className="professional-studio-heading">
        <div>
          <span className="eyebrow">Advanced research</span>
          <h2>Risk & scenarios</h2>
          <p>
            {s.count.toLocaleString()} completed observations · through{" "}
            {dateLabel(s.asOf)}. Review historical risk measures and scenario
            assumptions.
          </p>
        </div>
        <span className="professional-mode-label">
          Research tools · no order execution
        </span>
      </header>
      <select
        aria-label="Advanced research section"
        data-study-picker=""
        value={active}
        onChange={(event) => activate(event.target.value)}
      >
        {sections.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      <nav
        className="professional-tabs auryn-view-tabs"
        data-selection-navigation
        data-nested-navigation
        onKeyDown={(event) => navigateSelection(event)}
        aria-label="Advanced sections"
      >
        {sections.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={active === id}
            aria-controls={`professional-${id}`}
            onClick={() => activate(id)}
          >
            <span aria-hidden="true" data-nav-icon={label} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <section id="professional-risk" hidden={active !== "risk"}>
        <AdvancedDashboard research={r} overviewPresent={overviewPresent} />
      </section>
      {visited.includes("position") && (
        <section id="professional-position" hidden={active !== "position"}>
          <PositionWorkbench research={r} />
        </section>
      )}
      {visited.includes("expectations") && (
        <section
          id="professional-expectations"
          hidden={active !== "expectations"}
        >
          <ExpectationWorkbench research={r} />
        </section>
      )}
      {visited.includes("market") && (
        <section id="professional-market" hidden={active !== "market"}>
          <ContextWorkbench research={r} />
        </section>
      )}
      {visited.includes("history") && (
        <section id="professional-history" hidden={active !== "history"}>
          <HistoryWorkbench research={r} />
        </section>
      )}
    </div>
  );
}
