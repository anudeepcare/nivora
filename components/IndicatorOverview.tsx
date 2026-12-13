"use client";
import { useMemo, useState, useId } from "react";
import type { Research } from "@/lib/types";
import { businessIndicatorOverview } from "@/lib/business-indicator-overview";
import { indicatorOverview } from "@/lib/indicator-overview";
import { dateLabel } from "@/lib/format";
import wall from "./DirectResearchLenses.module.css";
import styles from "./ResearchLens.module.css";
import coverage from "./IndicatorOverview.module.css";

export default function IndicatorOverview({
  research,
}: {
  research: Research;
}) {
  const [density, setDensity] = useState("Trends");
  const [family, setFamily] = useState("all");
  const prefix = useId();
  const rows = useMemo(
    () => indicatorOverview(research.history, research.retrievedAt),
    [research.history, research.retrievedAt],
  );
  const business = useMemo(
    () => businessIndicatorOverview(research),
    [research],
  );
  const groups = [
    ...(business.length
      ? [
          {
            family: "business" as const,
            label: "reported annual periods",
            metricBasis: "annual-report",
            noHistory: "No reported annual periods were supplied.",
            partialHistory:
              "Reported annual periods were supplied, but they do not support these metrics.",
            rows: business,
          },
        ]
      : []),
    {
      family: "market" as const,
      label: "completed daily prices",
      metricBasis: "daily-price",
      noHistory: "No completed daily prices were supplied.",
      partialHistory:
        "Completed daily prices were supplied, but they do not support these metrics.",
      rows,
    },
  ].map((group) => ({
    ...group,
    available: group.rows.filter((row) =>
      row.points.some((point) => point.value != null),
    ),
    unavailable: group.rows.filter((row) =>
      row.points.every((point) => point.value == null),
    ),
  }));
  const visibleGroups = groups.filter(
    (group) =>
      groups.length === 1 || family === "all" || family === group.family,
  );
  type Row = (typeof groups)[number]["rows"][number];
  const display = (value: number | null | undefined, unit: string) =>
    value == null ? "Unavailable" : `${value.toFixed(2)}${unit}`;
  const observationDate = (point: Row["points"][number] | undefined) =>
    point?.date && Number.isFinite(Date.parse(point.date)) ? (
      <>
        {"currency" in point ? "Period ended " : "Completed session "}
        <time dateTime={point.date}>{dateLabel(point.date)}</time>
      </>
    ) : (
      "Observation date unavailable"
    );
  const observations = (row: Row) => (
    <details className={styles.observations}>
      <summary>
        Dates &amp; values{" "}
        <span className={coverage.count}>({row.points.length})</span>
      </summary>
      <div tabIndex={0} role="region" aria-label={`${row.label} observations`}>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            {[...row.points].reverse().map((point) => (
              <tr key={point.date}>
                <td>{dateLabel(point.date)}</td>
                <td>
                  {display(point.value, row.unit)}
                  {"currency" in point && (
                    <small>
                      {" "}
                      · {String(point.currency)} · {String(point.basis)}
                      {point.filed
                        ? ` · filed ${dateLabel(String(point.filed))}`
                        : ""}
                      {typeof point.sourceUrl === "string" &&
                        /^https:\/\//.test(point.sourceUrl) && (
                          <>
                            {" "}
                            ·{" "}
                            <a
                              href={point.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Source
                            </a>
                          </>
                        )}
                    </small>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
  return (
    <section
      aria-label="Historical indicator overview"
      className={styles.indicators}
      data-indicator-layout={density}
      data-atlas="indicators"
    >
      <header className={styles.heading}>
        <h2>Indicators</h2>
        <div
          className="auryn-detail-tabs"
          data-nested-navigation
          role="group"
          aria-label="Indicator layout"
        >
          {["Trends", "List"].map((mode) => (
            <button
              type="button"
              key={mode}
              aria-pressed={density === mode}
              onClick={() => setDensity(mode)}
            >
              {mode}
            </button>
          ))}
        </div>
      </header>
      {groups.length > 1 && (
        <div
          data-indicator-filters=""
          role="group"
          aria-label="Filter indicators"
        >
          {["all", "business", "market"].map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={family === key}
              onClick={() => setFamily(key)}
            >
              {key === "all" ? "All" : key === "market" ? "Price" : "Business"}
              <span>
                {groups.reduce(
                  (n, group) =>
                    n +
                    (key === "all" || group.family === key
                      ? group.available.length
                      : 0),
                  0,
                )}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className={coverage.board} data-series-board="">
        {visibleGroups.flatMap((group) =>
          group.available.map((row) => {
            const values = row.points.flatMap((point) =>
              point.value == null ? [] : [point.value],
            );
            const low = Math.min(...values),
              high = Math.max(...values);
            const segments: string[][] = [];
            let segment: string[] = [];
            row.points.forEach((point, index) => {
              if (point.value == null) {
                if (segment.length) segments.push(segment);
                segment = [];
                return;
              }
              segment.push(
                `${(index / Math.max(1, row.points.length - 1)) * 300},${high === low ? 36 : 64 - ((point.value - low) / (high - low)) * 56}`,
              );
            });
            if (segment.length) segments.push(segment);
            const last = row.points.at(-1);
            const shade = prefix + row.key;
            const end = segments.at(-1)?.at(-1)?.split(",");
            const inspect = (index: number, node: HTMLInputElement) => {
              const point = row.points[index];
              const output = node.parentElement?.querySelector("output");
              const text = point
                ? dateLabel(point.date) +
                  "  ·  " +
                  display(point.value, row.unit)
                : "";
              if (output) output.textContent = text;
              node.setAttribute("aria-valuetext", text);
              const dot = node.parentElement?.querySelector("[data-cursor]");
              if (dot) {
                dot.setAttribute(
                  "cx",
                  String((300 * index) / (row.points.length - 1)),
                );
                dot.setAttribute(
                  "cy",
                  String(
                    point?.value == null || high === low
                      ? 36
                      : 64 - ((point.value - low) / (high - low)) * 56,
                  ),
                );
                dot.setAttribute(
                  "visibility",
                  point?.value == null ? "hidden" : "visible",
                );
              }
              node.parentElement?.style.setProperty(
                "--position",
                (100 * index) / (row.points.length - 1) + "%",
              );
            };
            return (
              <article
                key={row.key}
                data-evidence-family={group.family}
                className={coverage.tile}
                data-series={row.key}
              >
                <header>
                  <h3>{row.label}</h3>
                  <details className={styles.info} data-info-disclosure>
                    <summary aria-label={`About ${row.label}`}>ⓘ</summary>
                    <p>
                      {row.note} Historical observations only; not a trading
                      signal.
                      {last && "currency" in last && "basis" in last
                        ? ` Reporting currency: ${last.currency}; basis: ${last.basis}.`
                        : ""}
                    </p>
                  </details>
                </header>
                <strong>
                  {last?.value == null
                    ? "Latest value unavailable"
                    : display(last.value, row.unit)}
                </strong>
                <small className={wall.basis}>
                  <span title={group.label} className={coverage.source}>
                    {group.family === "business" ? "Annual" : "Daily"}
                  </span>{" "}
                  {observationDate(last)}
                </small>
                {values.length > 1 && (
                  <div className={coverage.plot}>
                    <svg
                      preserveAspectRatio="none"
                      viewBox="0 0 300 72"
                      role="img"
                      aria-label={`${row.label}, ${row.points.length} dated observations`}
                    >
                      <defs>
                        <linearGradient id={shade} x1="0" x2="0" y1="0" y2="1">
                          <stop stopColor="currentColor" stopOpacity=".22" />
                          <stop
                            offset="1"
                            stopColor="currentColor"
                            stopOpacity=".01"
                          />
                        </linearGradient>
                      </defs>
                      {segments.map((points, index) => (
                        <polygon
                          key={index}
                          points={
                            points[0].split(",")[0] +
                            ",72 " +
                            points.join(" ") +
                            " " +
                            points.at(-1)?.split(",")[0] +
                            ",72"
                          }
                          fill={"url(#" + shade + ")"}
                        />
                      ))}
                      {last?.value != null && end && (
                        <circle
                          cx={end[0]}
                          cy={end[1]}
                          r="3.3"
                          fill="currentColor"
                        />
                      )}
                      {segments.map((points, index) => (
                        <polyline
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          key={index}
                          points={points.join(" ")}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                      <circle
                        data-cursor=""
                        r={4.5}
                        fill="currentColor"
                        stroke="var(--card)"
                        strokeWidth="2"
                        visibility="hidden"
                      />
                    </svg>
                    <input
                      type="range"
                      key={last?.date}
                      min={0}
                      max={row.points.length - 1}
                      defaultValue={row.points.length - 1}
                      aria-label={"Inspect " + row.label}
                      aria-valuetext={
                        last
                          ? dateLabel(last.date) +
                            " · " +
                            display(last.value, row.unit)
                          : undefined
                      }
                      onPointerMove={(e) => {
                        if (e.pointerType !== "mouse") return;
                        const el = e.currentTarget;
                        const rect = el.getBoundingClientRect();
                        el.value = String(
                          Math.round(
                            ((e.clientX - rect.left) / rect.width) *
                              (row.points.length - 1),
                          ),
                        );
                        inspect(el.valueAsNumber, el);
                      }}
                      onFocus={(e) =>
                        inspect(e.currentTarget.valueAsNumber, e.currentTarget)
                      }
                      onInput={(e) =>
                        inspect(e.currentTarget.valueAsNumber, e.currentTarget)
                      }
                    />
                    <output aria-hidden="true" />
                  </div>
                )}
                {observations(row)}
              </article>
            );
          }),
        )}
        {visibleGroups.map((group) =>
          group.unavailable.length ? (
            <section
              key={group.family}
              className={coverage.missing}
              data-coverage-note=""
              aria-label={`${group.metricBasis} coverage`}
            >
              <details className={coverage.disclosure}>
                <summary>
                  {group.unavailable.length} unavailable {group.metricBasis}{" "}
                  {group.unavailable.length === 1 ? "metric" : "metrics"}
                </summary>
                <p>
                  {group.rows.some((row) => row.points.length)
                    ? group.partialHistory
                    : group.noHistory}
                </p>
                <dl className={coverage.metrics}>
                  {group.unavailable.map((row) => (
                    <div key={row.key}>
                      <dt>{row.label}</dt>
                      <dd>
                        {row.note}
                        {row.points.length > 0 && (
                          <>
                            <small>{observationDate(row.points.at(-1))}</small>
                            {observations(row)}
                          </>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            </section>
          ) : null,
        )}
      </div>
    </section>
  );
}
