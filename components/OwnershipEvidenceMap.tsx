"use client";
import { useState } from "react";
import type { ReactNode } from "react";
import { ownershipLinks } from "@/lib/research-visual-evidence";
import s from "./OwnershipEvidenceMap.module.css";
export default function OwnershipEvidenceMap({
  symbol,
  data,
  children,
}: {
  symbol: string;
  data: unknown;
  children?: ReactNode;
}) {
  const model = ownershipLinks(data, symbol),
    [expanded, setExpanded] = useState(false);
  const visible = model.rows.slice(0, expanded ? 12 : 6);
  // Keep raw rows accessible when a comparison cannot be drawn.
  if (!visible.length)
    return children ? (
      <>
        <p className={s.coverage}>Holder subset · No comparable percentages</p>
        {children}
      </>
    ) : null;
  // One scale across all returned holders; expanding rows cannot resize the bars.
  const maximum = Math.max(1, ...model.rows.map((row) => row.ownership ?? 0));
  const format = (v: number) =>
    v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return (
    <section className={s.root} aria-label="Reported ownership comparison">
      <header className={s.header}>
        <span>Reported {model.asOf}</span>
        <span>
          Subset · {visible.length} of {model.rows.length} shown
        </span>
      </header>
      <div className={s.axis} aria-hidden="true">
        <div>
          <span>0%</span>
          <span>{format(maximum)}% of share class</span>
        </div>
      </div>
      <div className={s.rows}>
        {visible.map((row) => (
          <article className={s.row} key={row.name}>
            <div className={s.identity}>
              <strong>{row.name}</strong>
              {row.category && <small>{row.category.toLowerCase()}</small>}
            </div>
            <div className={s.plot}>
              {row.ownership === null ? (
                <span className={s.missing}>Not supplied</span>
              ) : (
                <div
                  className={s.track}
                  role="meter"
                  aria-label={`${row.name}: reported ownership`}
                  aria-valuemin={0}
                  aria-valuemax={maximum}
                  aria-valuenow={row.ownership}
                  aria-valuetext={`${format(row.ownership)}% of share class; comparison axis 0 to ${format(maximum)}%`}
                >
                  <span
                    style={{ width: `${(row.ownership / maximum) * 100}%` }}
                  />
                </div>
              )}
            </div>
            <strong className={s.value}>
              {row.ownership === null ? "—" : `${format(row.ownership)}%`}
            </strong>
          </article>
        ))}
      </div>
      {model.rows.length > 6 && (
        <button
          className={s.expand}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? "Show six holders"
            : `Show ${Math.min(12, model.rows.length)} holders`}
        </button>
      )}
      {children && (
        <details data-research-disclosure className={s.breakdown}>
          <summary>Shares & quarterly changes</summary>
          {children}
        </details>
      )}
    </section>
  );
}
