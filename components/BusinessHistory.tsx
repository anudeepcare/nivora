"use client";
import RecordTable from "./RecordTable";
import { Help } from "./Ui";
import { useMemo } from "react";
import type { Research } from "@/lib/types";
import { businessHistory } from "@/lib/business-history";
import { amount, percent, dateLabel } from "@/lib/format";
export default function BusinessHistory({
  research: r,
}: {
  research: Research;
}) {
  const h = useMemo(() => businessHistory(r), [r]);
  if (!h || !h.periods) return null;
  return (
    <section className="business-history depth-business-history">
      <header className="section-head">
        <div>
          <h2>
            Annual results{" "}
            <Help label="annual results">
              <p>
                Revenue growth is annualized. A profitable year has positive net
                income. A cash-generating year has positive cash flow after
                capital spending.
              </p>
              <p>
                Share change tracks diluted weighted shares over these periods.
                Counts include only years with reported values.
              </p>
            </Help>
          </h2>
          <p>
            {dateLabel(h.start)} – {dateLabel(h.end)} · {h.periods} years ·{" "}
            {h.currency}
          </p>
        </div>
      </header>
      <div className="durability-grid">
        <article data-tone="blue">
          <span>Revenue CAGR</span>
          <strong>{percent(h.revenueCagr)}</strong>
        </article>
        <article
          data-tone={
            !h.profitObservations
              ? "neutral"
              : h.profitYears === h.profitObservations
                ? "green"
                : h.profitYears === 0
                  ? "red"
                  : "amber"
          }
        >
          <span>Profitable years</span>
          <strong>
            {h.profitObservations
              ? `${h.profitYears} / ${h.profitObservations}`
              : "—"}
          </strong>
        </article>
        <article
          data-tone={
            !h.cashObservations
              ? "neutral"
              : h.cashYears === h.cashObservations
                ? "green"
                : h.cashYears === 0
                  ? "red"
                  : "amber"
          }
        >
          <span>Cash-generating years</span>
          <strong>
            {h.cashObservations
              ? `${h.cashYears} / ${h.cashObservations}`
              : "—"}
          </strong>
        </article>
        <article
          data-tone={
            h.shareChange != null && h.shareChange > 0 ? "red" : "blue"
          }
        >
          <span>Weighted share change</span>
          <strong>{percent(h.shareChange, true)}</strong>
        </article>
      </div>
      <div className="business-trend-charts">
        {(
          [
            ["revenue", "Revenue", "blue"],
            ["fcf", "Cash after capex", "green"],
            ["margin", "Operating margin", "violet"],
          ] as const
        ).map(([key, label, tone]) => {
          const values = h.rows
            .map((x) => x[key])
            .filter((v): v is number => v != null && Number.isFinite(v));
          if (!values.length) return null;
          // Reserve separate rows for values, bars and years. Currency belongs in the caption.
          const compact = new Intl.NumberFormat("en-US", {
            notation: "compact",
            maximumFractionDigits: 1,
          });
          const low = Math.min(0, ...values),
            high = Math.max(0, ...values),
            span = high - low || 1,
            y = (v: number) => 118 - ((v - low) / span) * 86,
            zero = y(0),
            step = 336 / h.rows.length;
          return (
            <figure key={key} data-tone={tone}>
              <figcaption>
                {label}
                <small>{key === "margin" ? "% of revenue" : h.currency}</small>
              </figcaption>
              <svg
                viewBox="0 0 360 156"
                role="img"
                aria-label={`${label} history`}
              >
                <line
                  x1="12"
                  x2="348"
                  y1={zero}
                  y2={zero}
                  stroke="currentColor"
                  opacity=".15"
                />
                {h.rows.map((row, i) => {
                  const value = row[key],
                    x = 12 + step * (i + 0.5);
                  const valid = value != null && Number.isFinite(value);
                  const display = !valid
                    ? "—"
                    : key === "margin"
                      ? percent(value)
                      : compact.format(value);
                  return (
                    <g key={row.end}>
                      <title>{`${dateLabel(row.end)} · ${!valid ? "Unavailable" : key === "margin" ? percent(value) : amount(value, h.currency ?? undefined)}`}</title>
                      {valid && value !== 0 && (
                        <rect
                          x={x - 13}
                          width="26"
                          y={Math.min(y(value), zero)}
                          height={Math.max(1, Math.abs(y(value) - zero))}
                          rx="3"
                          data-negative={value < 0}
                        />
                      )}
                      <text
                        x={x}
                        y="17"
                        textAnchor="middle"
                        textLength={
                          display.length * 8 > step - 6 ? step - 6 : undefined
                        }
                        lengthAdjust="spacingAndGlyphs"
                      >
                        {display}
                      </text>
                      <text x={x} y="145" textAnchor="middle">
                        {row.end.slice(0, 4)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </figure>
          );
        })}
      </div>
      <details data-financial-fold>
        <summary>Annual figures</summary>
        <div
          data-ledger="annual"
          tabIndex={0}
          role="region"
          aria-label="Annual figures"
        >
          <RecordTable title="business history">
            <table>
              <caption>Annual reported evidence · {h.currency}</caption>
              <thead>
                <tr>
                  <th scope="col">Period</th>
                  <th scope="col">Revenue</th>
                  <th scope="col">Operating margin</th>
                  <th scope="col">Cash after capex</th>
                  <th scope="col">Weighted shares</th>
                </tr>
              </thead>
              <tbody>
                {h.rows.map((x) => (
                  <tr key={x.end}>
                    <th scope="row">{dateLabel(x.end)}</th>
                    <td>{amount(x.revenue, h.currency ?? "USD", true)}</td>
                    <td
                      className={
                        x.margin != null && x.margin < 0 ? "negative" : ""
                      }
                    >
                      {percent(x.margin)}
                    </td>
                    <td
                      className={x.fcf != null && x.fcf < 0 ? "negative" : ""}
                    >
                      {amount(x.fcf, h.currency ?? "USD", true)}
                    </td>
                    <td>
                      {x.shares == null
                        ? "—"
                        : new Intl.NumberFormat(undefined, {
                            notation: "compact",
                            maximumFractionDigits: 1,
                          }).format(x.shares)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </RecordTable>
        </div>
      </details>
    </section>
  );
}
