"use client";
import { useState, useMemo, useId } from "react";
import { pricePace, formingAtClose } from "@/lib/price-pace";
import { adaptiveSettledBars } from "@/lib/accumulation-policy-v7";
import type { aurynDecision } from "@/lib/auryn-decision";
import { atlasTrends } from "@/lib/atlas-trends";
import { dateLabel, amount, percent } from "@/lib/format";
import type { Research } from "@/lib/types";
import s from "./PricePace.module.css";

export function PricePace({
  r,
  weekly,
  history,
  forming,
}: {
  forming?: { date: string; multiplier: number } | null;
  r: Research;
  weekly: boolean;
  history: readonly { date: string; multiplier: number }[];
}) {
  const [months, setMonths] = useState(3);
  const [cursor, setCursor] = useState<number | null>(null);
  const id = useId().replace(/:/g, "");
  const crypto = r.company.assetType === "crypto";
  const points = useMemo(
    () =>
      pricePace(
        adaptiveSettledBars(
          r.history,
          r.retrievedAt,
          crypto ? "crypto" : "us-equity",
        ),
        history,
        months,
        weekly,
        crypto,
      ),
    [r, history, weekly, crypto, months],
  );
  // A cursor move only selects an observation. Reuse the entire chart's
  // path, zone runs and axis formatter until the observations change.
  const plot = useMemo(() => {
    if (points.length < 2) return null;
    const last = points.length - 1;
    const values = points.map((p) => p.close);
    const min = Math.min(...values),
      max = Math.max(...values);
    const pad = (max - min || max) * 0.09;
    const low = min - pad,
      high = max + pad;
    const x = (i: number) => (1000 * i) / last;
    const y = (v: number) => (200 * (high - v)) / (high - low);
    const path = points
      .map((p, i) => (i ? "L" : "M") + x(i) + "," + y(p.close))
      .join(" ");
    const runs: { start: number; level: number | null; count: number }[] = [];
    points.forEach(({ level }, i) => {
      const prev = runs.at(-1);
      if (prev && prev.level === level) prev.count++;
      else runs.push({ level, start: i, count: 1 });
    });
    const change = 100 * (values[last] / values[0] - 1);
    const axis = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: max < 1 ? 6 : 2,
      notation: max >= 100000 ? "compact" : "standard",
    });

    return { last, min, max, x, y, path, runs, change, axis };
  }, [points]);
  if (!plot)
    return (
      <div className={s.empty}>
        More settled prices are needed for this chart.
      </div>
    );
  const { last, min, max, x, y, path, runs, change, axis } = plot;
  const index = Math.max(0, Math.min(last, cursor ?? last));
  const selected = points[index];
  const money = (v: number) => amount(v, r.quote.currency);
  const inspect = ({
    currentTarget,
    clientX,
  }: React.PointerEvent<HTMLDivElement>) => {
    const rect = currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const position = Math.round((last * (clientX - rect.left)) / rect.width);
    const next = Math.max(0, Math.min(last, position));
    if (next !== cursor) setCursor(next);
  };
  const developing = formingAtClose(forming, selected.time, points[last].time);
  const zoneStatus =
    developing !== null
      ? "P" + developing + " provisional"
      : selected.level === null
        ? "No confirmed zone"
        : "P" + selected.level + " confirmed " + dateLabel(selected.asOf);
  const status = [
    dateLabel(selected.time),
    money(selected.close),
    zoneStatus,
  ].join(" · ");
  return (
    <section className={s.plot} aria-label="Price and confirmed Pace history">
      <div className={s.top}>
        <h3>
          Price &amp; Pace{" "}
          <span data-loss={change < 0}>{percent(change, true)}</span>
        </h3>
        <div role="group" aria-label="Price history length">
          {[1, 3, 6, 12].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={months === n}
              onClick={() => {
                setMonths(n);
                setCursor(null);
              }}
            >
              {n === 12 ? "1Y" : n + "M"}
            </button>
          ))}
        </div>
      </div>
      <div className={s.readout}>
        <strong>{money(selected.close)}</strong>
        <span>{dateLabel(selected.time)}</span>
        <span>{zoneStatus}</span>
      </div>
      <div
        className={s.field}
        role="slider"
        tabIndex={0}
        aria-label="Inspect settled price and Pace"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={status}
        onPointerMove={inspect}
        onPointerDown={inspect}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setCursor(null);
        }}
        onBlur={() => setCursor(null)}
        onKeyDown={(e) => {
          const next = (
            {
              ArrowLeft: index - 1,
              ArrowRight: index + 1,
              ArrowUp: index + 1,
              ArrowDown: index - 1,
              Home: 0,
              End: last,
              Escape: last,
            } as Record<string, number>
          )[e.key];
          if (typeof next === "number") {
            e.preventDefault();
            setCursor(Math.max(0, Math.min(last, next)));
          }
        }}
      >
        <svg aria-hidden viewBox="0 0 1000 200" preserveAspectRatio="none">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--price-teal)" stopOpacity=".28" />
              <stop
                offset="1"
                stopColor="var(--price-teal)"
                stopOpacity=".015"
              />
            </linearGradient>
          </defs>
          {(max === min ? [max] : [max, (min + max) / 2, min]).map((v) => (
            <path
              key={v}
              d={"M0 " + y(v) + "H1000"}
              stroke="var(--price-grid)"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={path + "L1000 200H0Z"} fill={"url(#" + id + ")"} />
          <path
            d={path}
            stroke="var(--price-teal)"
            fill="none"
            strokeWidth="2.2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {[max, (max + min) / 2, min].map((v, i) =>
          max === min && i ? null : (
            <span
              className={s.tick}
              title={money(v)}
              key={i}
              style={{ top: y(v) / 2 + "%" }}
            >
              {axis.format(v)}
            </span>
          ),
        )}
        <i className={s.cursor} style={{ left: x(index) / 10 + "%" }}>
          <b style={{ top: y(selected.close) / 2 + "%" }} />
        </i>
        <div className={s.track} aria-hidden>
          {runs.map((run) => {
            const left = Math.max(0, x(run.start - 0.5) / 10),
              right = Math.min(100, x(run.start + run.count - 0.5) / 10);
            return (
              <span
                key={run.start}
                data-zone={run.level ?? "none"}
                style={{ width: right - left + "%" }}
              >
                {right - left >= 15 && run.level !== null
                  ? "P" + run.level
                  : ""}
              </span>
            );
          })}
        </div>
      </div>
      <div className={s.dates}>
        <span>{dateLabel(points[0].time)}</span>
        <span>{dateLabel(points[last].time)}</span>
      </div>
      <p className={s.caption}>
        {weekly ? "Weekly" : "Monthly"} zones update after the period closes.
        {runs.some((run) => run.level == null)
          ? " Stripes mark missing readings."
          : ""}
      </p>
    </section>
  );
}

export function BehindReading({
  r,
  decision,
}: {
  r: Research;
  decision: ReturnType<typeof aurynDecision>;
}) {
  const trend = useMemo(() => atlasTrends(r).Revenue, [r]);
  const b = decision.brief;
  const crypto = r.company.assetType === "crypto";
  return (
    <section className={s.behind} aria-label="Behind the reading">
      <div>
        <article>
          <span>{crypto ? "Momentum" : "Revenue growth"}</span>
          <strong>
            {crypto
              ? (b.timing.rsi?.toFixed(1) ?? "—")
              : percent(b.businessNumbers.revenueGrowth)}
          </strong>
          <small>
            {crypto
              ? "14-session RSI"
              : b.period
                ? dateLabel(b.period)
                : "No comparable period"}
          </small>
          {!crypto && trend && (
            <svg viewBox="0 0 200 50" aria-label="Revenue history">
              <title>{trend.observations}</title>
              <polyline
                points={trend.points}
                fill="none"
                stroke="currentColor"
                strokeWidth={3}
              />
            </svg>
          )}
        </article>
        <article>
          <span>Drawdown</span>
          <strong>{percent(b.accumulation.drawdown)}</strong>
          <small>
            {b.accumulation.date
              ? dateLabel(b.accumulation.date)
              : "No completed monthly reading"}
          </small>
        </article>
        <article>
          <span>Key risk</span>
          <strong>{b.risk}</strong>
        </article>
      </div>
    </section>
  );
}
