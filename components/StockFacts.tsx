"use client";
import { earningsCalendar } from "@/lib/earnings-calendar";
import { latestFinancialEvidence } from "@/lib/analysis";
import {
  headerBusinessMetrics,
  headerBusinessFamily,
} from "@/lib/company-header";
import { useMemo, type CSSProperties } from "react";
import type { Research } from "@/lib/types";
import { amount, dateLabel, priceAmount } from "@/lib/format";
import { Help } from "./Ui";
import styles from "./StockFacts.module.css";

/** Every price/volume comparison uses the same completed daily observations. */
export function stockFactRows(r: Research) {
  const validDate = (value: string | null | undefined): value is string =>
    !!value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  const observed = r.priceObservedAt ?? r.retrievedAt;
  const day = observed.slice(0, 10);
  if (!validDate(day)) return [];
  const bars = [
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
      help: "Reported equity market value. For example, 10 million shares at $20 would equal $200 million. A dataset update date is not necessarily the market-value observation date; this is not recalculated from the latest quote.",
    });
  }
  if (latest) {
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
        help: `Volume on ${dateLabel(latest.time)} divided by the average of the preceding 20 completed daily observations (${dateLabel(preceding[0].time)}–${dateLabel(preceding.at(-1)!.time)}), excluding the latest observation. For example, 1.50× means 50% above that average. It does not compare a partial trading session with full days or indicate a price direction.`,
      });
    }
  }
  const next = earningsCalendar(r, Date.parse(observed)).next;
  if (next && validDate(update) && update <= day)
    rows.push({
      label: "Next reported earnings date",
      value: dateLabel(next.date),
      date: `Dataset updated ${dateLabel(update)}`,
      help: "The next earnings report date supplied by the data source, as of the stated dataset update. For example, a November 12 date is a scheduled report date, not the fiscal quarter end. Schedules can change; no trading-session time is inferred.",
    });
  return rows;
}

/** Keep the history marker anchored to a completed close even during trading. */
export function QuoteContext({ research }: { research: Research }) {
  const facts = useMemo(() => stockFactRows(research), [research]);
  const history = facts.find((row) => row.range);
  if (!history?.range) return null;
  const { low, high, last, end } = history.range;
  const display = (n: number) => priceAmount(n, research.quote.currency);
  const volume = facts.find((row) => row.label.startsWith("Relative volume"));
  const cap = facts.find((row) => row.label === "Market cap");
  const earnings = facts.find(
    (row) => row.label === "Next reported earnings date",
  );
  const fromHigh =
    high > 0 && high !== low
      ? ((last / high - 1) * 100).toFixed(1) + "%"
      : null;
  const position = high === low ? null : (last - low) / (high - low);
  return (
    <details data-quote-context="">
      <summary>
        <span data-history-band="">
          <span>{history.label}</span>
          <strong>
            {display(low)}
            {position !== null && (
              <>
                <span aria-hidden="true" data-close-track="">
                  <i style={{ left: position * 100 + "%" }} />
                </span>
                {display(high)}
              </>
            )}
          </strong>
        </span>
        {fromHigh && (
          <span
            data-off-high=""
            title={"Last close vs. highest close · " + dateLabel(end)}
          >
            <span>From high</span>
            <strong>{fromHigh === "-0.0%" ? "0.0%" : fromHigh}</strong>
          </span>
        )}
        {volume && (
          <span>
            <span>Rel. volume</span>
            <strong>{volume.value}</strong>
          </span>
        )}
        {cap && (
          <span data-cap="">
            <span>{cap.label}</span>
            <strong>{cap.value}</strong>
          </span>
        )}
        <span aria-hidden="true" data-reveal="" />
      </summary>
      <div>
        <p>
          <strong>
            Close {display(last)} · {dateLabel(end)}
          </strong>
          <br />
          {position === null
            ? "All available closes were equal."
            : "The diamond marks the last completed close."}{" "}
          Range from {history.date}.
        </p>
        {fromHigh && (
          <p>
            From high compares the last completed close with the highest close
            in this range.
          </p>
        )}
        {earnings && (
          <p>
            Next earnings {earnings.value} · {earnings.date}. Dates can change.
          </p>
        )}
        {volume && (
          <p>
            Volume on {volume.date} was {volume.value} the average of the
            previous 20 sessions.
          </p>
        )}
        {cap && (
          <p>
            Market cap {cap.value} · {cap.date}
          </p>
        )}
      </div>
    </details>
  );
}

export default function StockFacts({
  research,
  priceContext = false,
}: {
  research: Research;
  priceContext?: boolean;
}) {
  const all = stockFactRows(research);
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
        ...all.filter((x) => x.label === "Market cap"),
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
