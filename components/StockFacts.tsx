"use client";
import { earningsCalendar } from "@/lib/earnings-calendar";
import { latestFinancialEvidence } from "@/lib/analysis";
import {
  headerBusinessMetrics,
  headerBusinessFamily,
} from "@/lib/company-header";
import { type CSSProperties } from "react";
import type { Candle, Research } from "@/lib/types";
import { amount, dateLabel } from "@/lib/format";
import { Help } from "./Ui";
import styles from "./StockFacts.module.css";

/** Every price/volume comparison uses the same completed daily observations. */
export function stockFactRows(r: Research, completed?: readonly Candle[]) {
  const validDate = (value: string | null | undefined): value is string =>
    !!value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  const observed = r.priceObservedAt ?? r.retrievedAt;
  const day = observed.slice(0, 10);
  if (!validDate(day)) return [];
  const bars =
    completed ??
    [
      ...new Map(
        r.history
          .filter(
            (b) =>
              validDate(b.time) &&
              b.time < day &&
              [b.open, b.high, b.low, b.close].every(Number.isFinite) &&
              b.low > 0 &&
              b.high >= Math.max(b.open, b.close, b.low) &&
              b.low <= Math.min(b.open, b.close),
          )
          .map((b) => [b.time, b]),
      ).values(),
    ].sort((a, b) => a.time.localeCompare(b.time));
  const latest = bars.at(-1);
  const rows: {
    label: string;
    value: string;
    date: string;
    help: string;
    range?: { low: number; high: number; last: number; end: string };
  }[] = [];
  const cap = r.evidence?.highlights?.MarketCapitalization;
  const capObservation = r.evidence?.listingObservations?.marketCap;
  const update = r.evidence?.updatedAt?.slice(0, 10);
  const capDate = capObservation?.asOf?.slice(0, 10) ?? update;
  const capCurrency = capObservation?.currency ?? r.company.currency;
  if (
    r.company.assetType === "stock" &&
    typeof cap === "number" &&
    Number.isFinite(cap) &&
    cap > 0 &&
    validDate(capDate) &&
    capDate <= day &&
    capCurrency === r.quote.currency
  ) {
    rows.push({
      label: "Market cap",
      value: amount(cap, capCurrency, true),
      date: `${capObservation ? "Observed" : "Dataset updated"} ${dateLabel(capDate)}`,
      help: "Reported equity market value. The dataset date may differ from the valuation date.",
    });
  }
  if (latest) {
    if (!completed) {
      const quoteDay = r.quote.asOf?.slice(0, 10);
      const prior =
        validDate(quoteDay) &&
        quoteDay <= day &&
        latest.time < quoteDay &&
        r.quote.previousClose != null &&
        Number.isFinite(r.quote.previousClose) &&
        Math.abs(latest.close - r.quote.previousClose) <=
          Math.max(0.0001, latest.close * 0.00001);
      rows.push({
        label: prior ? "Prior close" : "Latest history close",
        value: amount(latest.close, r.quote.currency),
        date: dateLabel(latest.time),
        help: "The latest completed daily close in the supplied history. It is labelled Prior close only when its date precedes the quote and its price matches the quote’s previous-close field. For example, a dated $100 close is a historical reference, not a current or premarket price.",
      });
      const boundary = new Date(Date.parse(latest.time) - 364 * 86400000)
        .toISOString()
        .slice(0, 10);
      const window = bars.filter((b) => b.time >= boundary);
      const covered =
        bars[0].time <= boundary &&
        window.length >= (r.company.assetType === "crypto" ? 360 : 240) &&
        window.every(
          (b, i) =>
            i === 0 ||
            Date.parse(b.time) - Date.parse(window[i - 1].time) <= 7 * 86400000,
        );
      const range = covered ? window : bars;
      const prices = range.map((b) => b.close);
      rows.push({
        range: {
          low: Math.min(...prices),
          high: Math.max(...prices),
          last: latest.close,
          end: latest.time,
        },
        label: covered ? "52-week closing range" : "Available closing range",
        value: `${amount(Math.min(...prices), r.quote.currency)} – ${amount(Math.max(...prices), r.quote.currency)}`,
        date: `${dateLabel(range[0].time)} – ${dateLabel(latest.time)}`,
        help: "Lowest and highest completed daily closing prices in the stated period, not intraday highs or lows. For example, $80–$120 means the supplied closes span those values. The 52-week label requires a year of coverage; shorter or sparse history uses its available dates.",
      });
    }
    const preceding = bars.slice(-21, -1);
    if (
      preceding.length === 20 &&
      [latest, ...preceding].every(
        (b) => Number.isFinite(b.volume) && b.volume > 0,
      )
    ) {
      const average = preceding.reduce((total, b) => total + b.volume, 0) / 20;
      rows.push({
        label: "Relative volume · completed",
        value: `${(latest.volume / average).toFixed(2)}×`,
        date: dateLabel(latest.time),
        help: `Volume on ${dateLabel(latest.time)} divided by the average of the preceding 20 completed daily observations (${dateLabel(preceding[0].time)}–${dateLabel(preceding.at(-1)!.time)}), excluding the latest observation.`,
      });
    }
  }
  const next = earningsCalendar(r, Date.parse(observed)).next;
  if (next && validDate(update) && update <= day)
    rows.push({
      label: "Next reported earnings date",
      value: dateLabel(next.date),
      date: `Dataset updated ${dateLabel(update)}`,
      help: "The next earnings report date supplied by the data source, as of the stated dataset update. Schedules can change.",
    });
  return rows;
}

/** Expansion contains complementary metrics only. The mast owns the range. */
export function QuoteContext({
  research,
  completed,
}: {
  research: Research;
  completed: readonly Candle[];
}) {
  const facts = stockFactRows(research, completed);
  return (
    <div id="quote-facts" className={styles.quoteExtras}>
      <dl>
        {facts.map((row) => (
          <div key={row.label}>
            <dt>
              {row.label.startsWith("Relative")
                ? "Rel. volume"
                : row.label.startsWith("Next")
                  ? "Earnings"
                  : row.label}
            </dt>
            <dd>{row.value}</dd>
          </div>
        ))}
        {!facts.length && (
          <div>
            <dt>Daily closes</dt>
            <dd>{completed.length.toLocaleString("en-US")}</dd>
          </div>
        )}
      </dl>
      <Help label="Quote details">
        {facts.map((row) => (
          <p key={row.label}>
            <strong>{row.label}</strong> · {row.date}
            <br />
            {row.help}
          </p>
        ))}
        {!facts.length && (
          <p>Completed daily prices available in this history.</p>
        )}
      </Help>
    </div>
  );
}

export default function StockFacts({
  research,
  priceContext = false,
  completed,
}: {
  research: Research;
  priceContext?: boolean;
  completed?: readonly Candle[];
}) {
  const all = stockFactRows(research, completed);
  const financial = latestFinancialEvidence(research);
  const family = headerBusinessFamily(research);
  const financialBusiness = [
    "financial",
    "insurance",
    "real-estate",
    "specialized-financial",
  ].includes(family);
  const metrics =
    research.company.assetType === "stock"
      ? headerBusinessMetrics(
          financial.latest ?? null,
          financial.prior ?? null,
          financialBusiness,
          (research.priceObservedAt ?? research.retrievedAt).slice(0, 10),
        )
      : [];
  const trailing = research.evidence?.multiples?.TrailingPE;
  const rows = priceContext
    ? all.filter((x) => /closing range|Relative volume/.test(x.label))
    : [
        ...all.filter(
          (x) =>
            x.label === "Market cap" ||
            (completed && x.label.startsWith("Relative volume")),
        ),
        ...metrics
          .filter(
            (x) =>
              !["real-estate", "specialized-financial"].includes(family) ||
              x.label === "Revenue growth",
          )
          .map((x) => ({
            ...x,
            value: `${x.value.toFixed(1)}%`,
            date: `${financial.periodBasis} · ${dateLabel(x.date)}`,
          })),
        ...all
          .filter((x) => x.label === "Next reported earnings date")
          .map((x) => ({ ...x, label: "Next earnings" })),
        ...(trailing != null &&
        Number.isFinite(trailing) &&
        trailing > 0 &&
        !financialBusiness
          ? [
              {
                label: "Trailing P/E",
                value: `${trailing.toFixed(1)}×`,
                date: `Dataset updated ${dateLabel(research.evidence?.updatedAt)}`,
                help: "Reported share price divided by trailing earnings per share. Review accounting, share and period bases before comparing companies.",
              },
            ]
          : []),
      ].slice(0, 6);
  if (!rows.length) return null;
  return (
    <section
      className={styles.region}
      data-price-context={priceContext || undefined}
      aria-label="Dated stock and market facts"
    >
      <dl
        className={styles.strip}
        style={{ "--fact-columns": rows.length } as CSSProperties}
      >
        {rows.map((row) => (
          <div key={row.label}>
            <dt>
              <Help label={row.label} trigger={row.label}>
                <p>{row.date}</p>
                <p>{row.help}</p>
              </Help>
            </dt>
            <dd
              data-value-type={
                row.label === "Next earnings" ? "date" : "number"
              }
            >
              {row.value}
            </dd>
            <small>{row.date}</small>
          </div>
        ))}
      </dl>
    </section>
  );
}
