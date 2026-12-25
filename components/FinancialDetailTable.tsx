"use client";
import RecordTable from "./RecordTable";
import { useMemo, useState } from "react";
import type { Research } from "@/lib/types";
import {
  applicableMetrics,
  researchPeriods,
  type FinancialGroup,
  type FinancialScope,
} from "@/lib/financial-catalog";
import { amount, dateLabel, percent } from "@/lib/format";
import { Help } from "./Ui";

const groups = [
  "Essentials",
  "Profitability",
  "Cash flow",
  "Balance sheet",
] as const;

export default function FinancialDetailTable({
  research: r,
  scope,
  onScopeChange,
}: {
  research: Research;
  scope: FinancialScope;
  onScopeChange: (value: FinancialScope) => void;
}) {
  const [group, setGroup] = useState<FinancialGroup>("Essentials");
  const periods = useMemo(
    () => researchPeriods(r, scope).slice(-4).reverse(),
    [r, scope],
  );
  const metrics = applicableMetrics(r).filter((m) =>
    periods.some((p) => Number.isFinite(p[m.key])),
  );
  const available = groups.filter((g) => metrics.some((m) => m.group === g));
  const active = available.includes(group) ? group : available[0];
  const latest = periods[0];
  // researchPeriods already limits rows to one reporting currency and basis.
  return (
    <details className="financial-detail-table" data-financial-fold>
      <summary>Financial statements & ratios</summary>
      <header className="section-head">
        <div>
          {latest && (
            <strong>
              {[latest.currency, latest.basis].filter(Boolean).join(" · ")}{" "}
            </strong>
          )}
          <Help label="Reported metrics and formulas">
            <p>
              Up to four periods, newest first. Select a metric name for its
              definition. Only metrics with reported or derivable values for
              this sector appear.
            </p>
            <p>
              A dash marks a missing value. Bars compare magnitudes across one
              row. The sign is shown in the amount.
            </p>
          </Help>
        </div>
        <div
          className="segments"
          role="group"
          aria-label="Financial detail period"
        >
          {(["ttm", "annual", "quarterly"] as const).map((s) => (
            <button
              type="button"
              key={s}
              className={scope === s ? "active" : ""}
              aria-pressed={scope === s}
              onClick={() => onScopeChange(s)}
            >
              {s === "ttm" ? "TTM" : s === "annual" ? "Annual" : "Quarterly"}
            </button>
          ))}
        </div>
      </header>
      {active ? (
        <>
          <div
            data-financial-groups
            role="group"
            aria-label="Financial metric group"
          >
            {available.map((g) => (
              <button
                type="button"
                key={g}
                aria-pressed={active === g}
                onClick={() => setGroup(g)}
              >
                {g}
              </button>
            ))}
          </div>
          <div
            data-ledger="statements"
            tabIndex={0}
            role="region"
            aria-label={active + " by period"}
          >
            <RecordTable key={active + scope} title={active} matrix>
              <table aria-label={active + " · " + scope.toUpperCase()}>
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    {periods.map((p) => (
                      <th scope="col" key={p.end}>
                        {dateLabel(p.end)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {metrics
                    .filter((m) => m.group === active)
                    .map((m) => {
                      const max = Math.max(
                        ...periods.map((p) => Math.abs(p[m.key] ?? 0)),
                      );
                      return (
                        <tr key={m.key}>
                          <th scope="row">
                            <Help label={m.label} trigger={m.label}>
                              <p>{m.help}</p>
                            </Help>
                          </th>
                          {periods.map((p) => {
                            const value = p[m.key];
                            if (value == null || !Number.isFinite(value))
                              return (
                                <td key={p.end} data-missing>
                                  —
                                </td>
                              );
                            return (
                              <td key={p.end}>
                                {m.unit === "percent"
                                  ? percent(value)
                                  : m.unit === "ratio"
                                    ? `${value.toFixed(2)}×`
                                    : m.unit === "shares"
                                      ? value.toLocaleString("en-US")
                                      : amount(
                                          value,
                                          p.currency,
                                          m.unit === "money",
                                        )}
                                {max > 0 && (
                                  <span
                                    aria-hidden="true"
                                    data-magnitude={
                                      value < 0 ? "negative" : "positive"
                                    }
                                    style={{
                                      width:
                                        (Math.abs(value) / max) * 100 + "%",
                                    }}
                                  />
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </RecordTable>
          </div>
        </>
      ) : (
        <p className="muted">
          No reported metrics for {scope === "ttm" ? "TTM" : "this period"}.
        </p>
      )}
    </details>
  );
}
