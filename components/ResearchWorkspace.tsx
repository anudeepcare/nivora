"use client";
import {
  navigateSelection,
  observeResearchRail,
} from "@/lib/selection-navigation";
import { useId, useState, type ReactNode } from "react";
/** One visible evidence workspace, with every capability reachable in a labelled control. */
export default function ResearchWorkspace({
  label,
  workspaceId,
  views,
  preserveState = false,
  initialSelection = 0,
  onSelection,
}: {
  label: string;
  workspaceId?: string;
  preserveState?: boolean;
  initialSelection?: number;
  onSelection?: (index: number) => void;
  views: { title: string; shortTitle?: string; content: ReactNode }[];
}) {
  const [choice, updateSelected] = useState(initialSelection);
  // Optional report groups can disappear as the available data changes.
  // Keep the selector and the rendered pane in sync on that same render.
  const selected =
    choice === -1 && initialSelection === -1 ? -1 : views[choice] ? choice : 0;
  function setSelected(index: number) {
    updateSelected(index);
    onSelection?.(index);
  }
  const generatedId = useId();
  const id = workspaceId ?? generatedId;
  return (
    <section aria-label={label} data-research-workspace>
      <label data-mobile-view-switch>
        <span>{label}</span>
        <select
          aria-label={label + " view"}
          aria-controls={id + "-content"}
          value={selected}
          onChange={(event) => setSelected(Number(event.target.value))}
        >
          {initialSelection < 0 && (
            <option value={-1} disabled>
              Choose a view
            </option>
          )}
          {views.map((view, index) => (
            <option key={view.title} value={index}>
              {view.title}
            </option>
          ))}
        </select>
      </label>
      <div
        className="auryn-view-tabs research-compact-tabs"
        data-selection-navigation
        data-nested-navigation
        data-research-nav="detail"
        ref={observeResearchRail}
        onKeyDown={(event) => navigateSelection(event)}
        role="group"
        aria-label={`${label} views`}
      >
        {views.map((view, index) => (
          <button
            type="button"
            key={view.title}
            aria-label={view.title}
            aria-pressed={selected === index}
            aria-controls={`${id}-content`}
            onClick={() => setSelected(index)}
          >
            <span aria-hidden="true" data-nav-icon={view.title} />
            <span>{view.shortTitle ?? view.title}</span>
          </button>
        ))}
      </div>
      <div
        data-research-view
        id={`${id}-content`}
        role="region"
        aria-label={views[selected]?.title}
      >
        {preserveState
          ? views.map((view, index) => (
              <div key={view.title} hidden={index !== selected}>
                {view.content}
              </div>
            ))
          : views[selected]?.content}
      </div>
    </section>
  );
}
