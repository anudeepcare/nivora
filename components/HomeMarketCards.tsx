"use client";

import Link from "next/link";
import { companyAccent, seriesDirection } from "@/lib/visual-signals";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useId, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  Compass,
} from "lucide-react";
import type { Candle, Research } from "@/lib/types";
import type { QuoteRows } from "@/lib/portfolio-quotes";
import { readResource } from "@/lib/resource-cache";
import { api } from "@/lib/client";
import { amount, dateLabel, percent, visibleMove } from "@/lib/format";
import { useProduct } from "./Session";
import { SecurityLogo } from "./Ui";
import styles from "./HomeMarketCards.module.css";

type HistoryReply = { candles: Candle[]; source?: string };
type HistoryState = {
  scope: string;
  rows: Record<string, Candle[]>;
  pending: string[];
};
const DAY = 86400000;
const closingWindow = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});
function quoteDirection(value: number | null | undefined) {
  return value == null || !Number.isFinite(value) || value === 0
    ? "flat"
    : value < 0
      ? "down"
      : "up";
}

/** Never fill missing observations or render a stale/malformed series as a current trend. */
function usableHistory(history: Candle[] | undefined, now: number): Candle[] {
  if (!history?.length || !Number.isFinite(now)) return [];
  const valid = history.every((p) => {
    if (!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(p.time)) return false;
    const time = Date.parse(p.time);
    return (
      Number.isFinite(time) &&
      new Date(time).toISOString().slice(0, 10) === p.time.slice(0, 10) &&
      time <= now &&
      Number.isFinite(p.close) &&
      p.close > 0
    );
  });
  if (!valid) return [];
  const points = [
    ...new Map(history.map((p) => [p.time.slice(0, 10), p])).values(),
  ].sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  if (points.length < 2 || now - Date.parse(points.at(-1)!.time) > 10 * DAY)
    return [];
  const settled = points.filter(
    (p) => p.time.slice(0, 10) < new Date(now).toISOString().slice(0, 10),
  );
  if (settled.length < 2) return [];
  const from = Date.parse(settled.at(-1)!.time) - 31 * DAY;
  return settled.filter((p) => Date.parse(p.time) >= from);
}

function PriceArea({
  symbol,
  points,
  currency,
}: {
  symbol: string;
  points: Candle[];
  currency: string;
}) {
  const id = useId().replaceAll(":", "");
  const [selected, setSelected] = useState<number | null>(null);
  const point =
    selected == null ? null : points[Math.min(selected, points.length - 1)];
  const low = Math.min(...points.map((p) => p.close));
  const high = Math.max(...points.map((p) => p.close));
  const first = Date.parse(points[0].time),
    last = Date.parse(points.at(-1)!.time);
  const x = (time: string) =>
    6 + ((Date.parse(time) - first) / (last - first)) * 288;
  const y = (price: number) =>
    high === low ? 51 : 10 + ((high - price) / (high - low)) * 78;
  const path = points
    .map(
      (p, i) =>
        `${i ? "L" : "M"}${x(p.time).toFixed(2)} ${y(p.close).toFixed(2)}`,
    )
    .join(" ");
  return (
    <div
      className={styles.history}
      data-direction={seriesDirection(points.map((p) => p.close))}
    >
      <svg
        viewBox="0 0 300 106"
        preserveAspectRatio="none"
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={selected ?? points.length - 1}
        aria-valuetext={`${dateLabel((point ?? points.at(-1)!).time)}: ${amount((point ?? points.at(-1)!).close, currency)}`}
        style={{ touchAction: "pan-y" }}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const time =
            first +
            Math.max(
              0,
              Math.min(
                1,
                (((event.clientX - rect.left) / rect.width) * 300 - 6) / 288,
              ),
            ) *
              (last - first);
          setSelected(
            points.reduce(
              (best, p, i) =>
                Math.abs(Date.parse(p.time) - time) <
                Math.abs(Date.parse(points[best].time) - time)
                  ? i
                  : best,
              0,
            ),
          );
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setSelected(null);
        }}
        onFocus={() => setSelected(points.length - 1)}
        onKeyDown={(event) => {
          if (
            !["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(
              event.key,
            )
          )
            return;
          event.preventDefault();
          setSelected((i) =>
            event.key === "Escape"
              ? null
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? points.length - 1
                  : Math.max(
                      0,
                      Math.min(
                        points.length - 1,
                        (i ?? points.length - 1) +
                          (event.key === "ArrowLeft" ? -1 : 1),
                      ),
                    ),
          );
        }}
        aria-label={`${symbol} closing prices, ${dateLabel(points[0].time)} to ${dateLabel(points.at(-1)!.time)}. ${amount(points[0].close, currency)} to ${amount(points.at(-1)!.close, currency)}.`}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity=".28" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {[22, 52, 82].map((y) => (
          <line
            key={y}
            x1="0"
            x2="300"
            y1={y}
            y2={y}
            stroke="currentColor"
            strokeOpacity=".12"
            strokeWidth=".75"
          />
        ))}
        <path d={`${path} L294 104 L6 104 Z`} fill={`url(#${id})`} />
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {point && (
          <g pointerEvents="none">
            <line
              x1={x(point.time)}
              x2={x(point.time)}
              y1="5"
              y2="104"
              stroke="currentColor"
              strokeDasharray="3 3"
            />
            <circle
              cx={x(point.time)}
              cy={y(point.close)}
              r="4"
              fill="currentColor"
            />
          </g>
        )}
        <circle
          cx="294"
          cy={y(points.at(-1)!.close)}
          r="3.5"
          fill="currentColor"
        />
      </svg>
      <span
        className={styles.historyLabel}
        data-active={!!point}
        title={`Daily closes · ${dateLabel(points[0].time)}–${dateLabel(points.at(-1)!.time)}`}
        aria-live="polite"
      >
        {point ? (
          <>
            <span>{dateLabel(point.time)}</span>{" "}
            <b>Close {amount(point.close, currency)}</b>
          </>
        ) : (
          <>
            <span>Daily closes</span>{" "}
            <span>{closingWindow.formatRange(first, last)}</span>
          </>
        )}
      </span>
    </div>
  );
}

export default function HomeMarketCards({
  symbols,
  quotes,
  research,
  prefix,
  context = "home",
  density = "regular",
  total,
  quoteContext,
  destination,
}: {
  destination?: "Snapshot" | "Pace" | "Technicals";
  symbols: string[];
  quotes: QuoteRows;
  research: Research[];
  prefix: string;
  context?: "home" | "research";
  density?: "regular" | "rail";
  total?: number;
  quoteContext?: ReactNode;
}) {
  const { cache, demo, owner } = useProduct();
  const [logoAccents, setLogoAccents] = useState<Record<string, string>>({});
  const allSymbols = [...new Set(symbols)];
  const selected = allSymbols.slice(0, 4);
  const selectedKey = selected.join(",");
  const scope = `${owner}:${demo ? "demo" : "live"}:${selectedKey}`;
  // Track the four series by identity, without copying years of OHLC data on every tick.
  const [first, second, third, fourth] = selected.map((symbol) => {
    const supplied =
      research.find((r) => r.company.symbol === symbol) ??
      demo?.research[symbol];
    const cached = cache.get(
      `research/${encodeURIComponent(symbol.replace("/", "-"))}`,
    )?.value as Research | undefined;
    return (supplied ?? cached)?.history;
  });
  const demoDate = demo
    ? Object.values(demo.research)[0]?.retrievedAt
    : undefined;
  const [state, setState] = useState<HistoryState>({
    scope: "",
    rows: {},
    pending: [],
  });
  useEffect(() => {
    let active = true;

    const reference = demoDate ? Date.parse(demoDate) : Date.now();
    const supplied = [first, second, third, fourth];
    const rows: Record<string, Candle[]> = {};
    const missing: string[] = [];
    for (const [i, symbol] of (selectedKey
      ? selectedKey.split(",")
      : []
    ).entries()) {
      const path = `chart/${encodeURIComponent(symbol.replace("/", "-"))}?range=1M`;
      const cached = cache.get(path);
      const candles = usableHistory(supplied[i], reference);
      const chart =
        cached && Date.now() - cached.at < 900000
          ? (cached.value as HistoryReply)
          : undefined;
      const points =
        candles.length > 1 ? candles : usableHistory(chart?.candles, reference);
      if (points.length > 1) rows[symbol] = points;
      else missing.push(symbol);
    }
    setState({ scope, rows, pending: demo ? [] : missing });
    if (!demo)
      void (async () => {
        for (const symbol of missing) {
          if (!active) break;
          const path = `chart/${encodeURIComponent(symbol.replace("/", "-"))}?range=1M`;
          let points: Candle[] = [];
          try {
            const result = await readResource(cache, path, 900000, () =>
              api<HistoryReply>(path),
            );
            points = usableHistory(result.candles, Date.now());
          } catch {
            /* An honest unavailable state preserves the rest of the cards. */
          }
          if (active)
            setState((prior) =>
              prior.scope === scope
                ? {
                    ...prior,
                    rows: { ...prior.rows, [symbol]: points },
                    pending: prior.pending.filter((s) => s !== symbol),
                  }
                : prior,
            );
        }
      })();
    return () => {
      active = false;
    };
  }, [
    cache,
    demo,
    demoDate,
    owner,
    scope,
    selectedKey,
    first,
    second,
    third,
    fourth,
  ]);

  const ready = selected.filter((symbol) => {
    const quote =
      quotes[symbol]?.quote ??
      research.find((r) => r.company.symbol === symbol)?.quote ??
      demo?.research[symbol]?.quote;
    return (
      quote?.price != null &&
      Number.isFinite(quote.price) &&
      quote.price > 0 &&
      quote.asOf &&
      Number.isFinite(Date.parse(quote.asOf)) &&
      Date.parse(quote.asOf) <= Date.now()
    );
  }).length;
  return (
    <section
      className={`${styles.section} ${context === "research" ? styles.research : ""}`}
      data-trend-layout={density}
      aria-labelledby="home-market-pulse"
    >
      <div className={styles.heading}>
        <div>
          <h2
            id="home-market-pulse"
            aria-label={
              context === "research"
                ? undefined
                : "Following · Followed company trends"
            }
          >
            {context === "research" ? "Saved companies" : "Following"}
          </h2>
          {context === "research" ? (
            ready !== selected.length && (
              <p role="status">
                {ready} of {selected.length} quotes available on this page
              </p>
            )
          ) : (
            <p>
              {selected.length
                ? `${selected.length} of ${total ?? allSymbols.length} followed companies · ${ready} quotes available`
                : "Follow a company to see its reported price history here."}
            </p>
          )}
          {quoteContext && (
            <div className={styles.quoteContext}>{quoteContext}</div>
          )}
        </div>
        <Link href={`${prefix}/watchlist`} className={styles.explore}>
          {density === "rail" || context === "research"
            ? "Open watchlist"
            : "View all followed companies"}{" "}
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
      {!selected.length ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>
            <Compass size={30} aria-hidden="true" />
          </span>
          <div>
            <h3>Find your next company to follow</h3>
            <p>
              Keep the businesses you care about close. Their prices and market
              history will come together here.
            </p>
            <Link href={`${prefix}/discover`}>
              Discover companies <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : (
        <div className={styles.grid} data-saved-companies="">
          {selected.map((symbol) => {
            const supplied =
              research.find((r) => r.company.symbol === symbol) ??
              demo?.research[symbol];
            const company = quotes[symbol]?.company ?? supplied?.company;
            const quote = quotes[symbol]?.quote ?? supplied?.quote;
            const change = visibleMove(symbol, quote);
            const points =
              state.scope === scope ? (state.rows[symbol] ?? []) : [];
            const pending =
              state.scope !== scope ? !demo : state.pending.includes(symbol);
            const current =
              quote?.price != null &&
              Number.isFinite(quote.price) &&
              quote.price > 0 &&
              quote.asOf &&
              Number.isFinite(Date.parse(quote.asOf)) &&
              Date.parse(quote.asOf) <= Date.now();
            const priceLabel = current
              ? amount(quote?.price, quote?.currency)
              : "—";
            const href =
              `${prefix}/research/${encodeURIComponent(symbol.replace("/", "-"))}` +
              (destination ? "?tab=" + destination : "");
            return (
              <article
                data-trend-symbol={symbol}
                key={symbol}
                className={styles.card}
                style={
                  {
                    "--company-accent":
                      logoAccents[symbol] ?? companyAccent(symbol),
                  } as CSSProperties
                }
              >
                <div className={styles.company}>
                  <SecurityLogo
                    symbol={symbol}
                    size={44}
                    onAccent={(color) =>
                      setLogoAccents((prior) =>
                        prior[symbol] === color
                          ? prior
                          : { ...prior, [symbol]: color },
                      )
                    }
                  />
                  <div>
                    <span className={styles.symbol}>{symbol}</span>
                    {company?.name && company.name !== symbol && (
                      <h3 title={company.name}>{company.name}</h3>
                    )}
                  </div>
                  <Link
                    href={href}
                    className={styles.open}
                    aria-label={`Research ${company?.name || symbol}${destination ? " · " + (destination === "Snapshot" ? "Atlas" : destination) : ""}`}
                  >
                    <ArrowUpRight size={20} aria-hidden="true" />
                  </Link>
                </div>
                <div className={styles.quote}>
                  <strong data-wide={priceLabel.length > 8}>
                    {priceLabel}
                  </strong>
                  <span className={styles.currency}>
                    {current ? quote?.currency : "Price unavailable"}
                  </span>
                </div>
                <div className={styles.change}>
                  {current && change != null && Number.isFinite(change) ? (
                    <>
                      <span
                        className={styles.changeValue}
                        data-direction={quoteDirection(change)}
                      >
                        {change < 0 ? (
                          <ArrowDownRight size={15} aria-hidden="true" />
                        ) : change > 0 ? (
                          <ArrowUpRight size={15} aria-hidden="true" />
                        ) : null}
                        {percent(change, true)}
                        {context === "research" && (
                          <span className={styles.period} aria-hidden="true">
                            1D
                          </span>
                        )}
                      </span>
                      <span className={styles.day}>daily change</span>
                    </>
                  ) : (
                    <span className={styles.unknown}>
                      Daily change unavailable
                    </span>
                  )}
                </div>
                <p className={styles.asOf}>
                  {current
                    ? `${quote?.stale ? "Last available · " : "As of "}${dateLabel(quote?.asOf)}`
                    : "Quote date unavailable"}
                </p>
                {points.length > 1 ? (
                  <PriceArea
                    symbol={symbol}
                    points={points}
                    currency={quote?.currency || company?.currency || "USD"}
                  />
                ) : (
                  <div className={styles.unavailable}>
                    <ChartNoAxesCombined size={24} aria-hidden="true" />
                    <span>
                      {pending
                        ? "Loading price history…"
                        : "Price history unavailable"}
                    </span>
                    <Link href={href}>
                      Explore company research{" "}
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
