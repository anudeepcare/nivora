"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import ui from "./ScreenerRows.module.css";

const shortNumber = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const exactNumber = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 12,
});

export function compactAmount(amount: number | null, prefix = "") {
  if (amount == null || !Number.isFinite(amount)) return "—";
  const absolute = Math.abs(amount);
  if (absolute > 0 && absolute < 0.000001)
    return prefix + amount.toExponential(2);
  if (absolute < 0.01) return prefix + exactNumber.format(amount);
  return prefix + shortNumber.format(amount);
}

export function exactAmount(amount: number | null, prefix = "") {
  return amount == null || !Number.isFinite(amount)
    ? "—"
    : prefix +
        (Math.abs(amount) < 1e-12 && amount !== 0
          ? amount.toString()
          : exactNumber.format(amount));
}

export function ScreenAmount({
  amount,
  prefix = "",
}: {
  amount: number | null;
  prefix?: string;
}) {
  const [open, setOpen] = useState(false);
  const compact = compactAmount(amount, prefix);
  const exact = exactAmount(amount, prefix);
  if (compact === exact) return <>{exact}</>;
  return (
    <button
      type="button"
      className={ui.amount}
      title={exact}
      aria-label={`${exact}. ${open ? "Use compact amount" : "Show full amount"}`}
      onClick={() => setOpen(!open)}
    >
      {open ? exact : compact}
    </button>
  );
}

export function issuerName(raw: string) {
  const name = raw.trim().replace(/\s+\/NEW\/$/i, "");
  if (name.toUpperCase() !== name) return name;
  return name.replace(
    /\b[A-Z]{4,}\b/g,
    (word) => word[0] + word.slice(1).toLowerCase(),
  );
}

type Cell = {
  label: string;
  value: string;
  direction?: "down" | "up" | "flat";
};
export type CompactRow = {
  ticker: string;
  subtitle?: string;
  path?: string;
  primary: Cell;
  secondary: Cell;
  details: [string, string | null | undefined][];
};

function CompactResult({ row }: { row: CompactRow }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <li>
      <div className={ui.line}>
        <Link
          href={row.path ?? `/research/${encodeURIComponent(row.ticker)}`}
          aria-label={`Open ${row.ticker} research`}
        >
          {row.ticker}
        </Link>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          aria-label={`${row.ticker}, ${row.primary.label} ${row.primary.value}, ${row.secondary.label} ${row.secondary.value}. ${expanded ? "Hide" : "Show"} details`}
        >
          <span data-direction={row.primary.direction}>
            {row.primary.value}
          </span>
          <span data-direction={row.secondary.direction}>
            {row.secondary.value}
          </span>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M3 6l5 5 5-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      {row.subtitle && <div className={ui.subtitle}>{row.subtitle}</div>}
      {expanded && (
        <dl>
          {row.details.map(([label, value]) =>
            value != null &&
            value !== "" &&
            value !== "—" &&
            value !== "Not supplied" ? (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
      )}
    </li>
  );
}

// Use the available panel width, including tablet split views and desktop sidebars.
export function ScreenerRows({
  label,
  first,
  rows,
  children,
}: {
  label: string;
  first: string;
  rows: CompactRow[];
  children: ReactNode;
}) {
  return (
    <div className={ui.container}>
      {rows.length > 0 && (
        <div className={ui.mobile} role="region" aria-label={label}>
          <div className={ui.heading} aria-hidden="true">
            <span>{first}</span>
            <span>{rows[0].primary.label}</span>
            <span>{rows[0].secondary.label}</span>
          </div>
          <ul role="list">
            {rows.map((row) => (
              <CompactResult row={row} key={row.ticker} />
            ))}
          </ul>
        </div>
      )}
      <div className={ui.wide}>{children}</div>
    </div>
  );
}
