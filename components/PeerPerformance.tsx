"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChartNoAxesCombined, X } from "lucide-react";
import type { Research } from "@/lib/types";
import type { PeerCandidate } from "@/lib/market-context";
import {
  peerMetrics,
  peerPerformance,
  type PeerMetric,
  type PeerWindow,
} from "@/lib/peer-performance";
import { dateLabel, percent } from "@/lib/format";
import { loadComparison } from "@/lib/comparison";
import { providerSymbol, sameProviderSymbol } from "@/lib/provider-symbol";
import { api } from "@/lib/client";
import { readResource } from "@/lib/resource-cache";
import { useAccess } from "./Access";
import { useProduct, useResource } from "./Session";
import { Help, SecurityLogo } from "./Ui";
import s from "./PeerPerformance.module.css";

type Candidates = {
  symbol: string;
  field: "industry" | "sector";
  classification: string;
  candidates: PeerCandidate[];
};
const windows = [3, 6, 12] as const;
const period = (months: PeerWindow) => (months === 12 ? "1Y" : months + "M");

export default function PeerPerformance({
  research: r,
  active,
}: {
  research: Research;
  active: boolean;
}) {
  const { demo, cache } = useProduct(),
    { access } = useAccess();
  const { symbol, name } = r.company;
  const panel = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  const [months, setMonths] = useState<PeerWindow>(12);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [custom, setCustom] = useState<string[] | null>(null);
  const [inputError, setInputError] = useState("");
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{
    key: string;
    rows: Research[];
    failed: string[];
  }>({ key: "", rows: [], failed: [] });
  const canDiscover = access.features.advanced && !demo && !access.sampleOnly;
  const metered =
    access.enabled &&
    !(access.owner && !access.preview) &&
    access.limits.research !== -1;
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  useEffect(() => {
    if (!active || near || !panel.current) return;
    if (!("IntersectionObserver" in window)) {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: "280px" },
    );
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, [active, near]);
  const discovery = useResource<Candidates>(
    canDiscover && near && active
      ? `research-context/${encodeURIComponent(symbol)}?kind=peers`
      : null,
    undefined,
    900000,
  );
  const context = discovery.data?.symbol === symbol ? discovery.data : null;
  const candidates = demo
    ? Object.keys(demo.research).filter(
        (t) => t !== symbol && demo.research[t].company.assetType === "stock",
      )
    : (context?.candidates.map((c) => c.symbol) ?? []);
  const selection = custom ?? (metered ? [] : candidates.slice(0, 2));
  const key = selection.join(",");
  const pending = !!key && loaded.key !== key;
  useEffect(() => {
    if (!key || !active || !near) return;
    let alive = true;
    const symbols = key.split(",");
    void loadComparison(symbols, (ticker) => {
      if (demo) return Promise.resolve(demo.research[ticker]);
      const path = "research/" + encodeURIComponent(ticker);
      return readResource(cache, path, 300000, () => api<Research>(path));
    }).then(({ rows }) => {
      if (!alive) return;
      const valid = rows.filter(
        (x) =>
          x.company.assetType === "stock" &&
          !sameProviderSymbol(x.company.symbol, symbol),
      );
      setLoaded({
        key,
        rows: valid,
        failed: symbols.filter(
          (t) => !valid.some((x) => sameProviderSymbol(x.company.symbol, t)),
        ),
      });
    });
    return () => {
      alive = false;
    };
  }, [key, active, near, cache, demo, revision, symbol]);
  const model = useMemo(
    () => peerPerformance(r, loaded.key === key ? loaded.rows : [], months),
    [r, key, loaded, months],
  );
  const failed = loaded.key === key ? loaded.failed : [];
  const names = model.rows.map((row) => row.company.symbol);
  const href =
    prefix + "/compare?symbols=" + encodeURIComponent(names.join(","));
  const labels = {
    growth: "Revenue growth",
    margin: "Operating margin",
    change: period(months) + " return",
  };
  const showMedian = peerMetrics.some((k) => model.medians[k] !== null);
  const loading = pending || (!custom && discovery.loading);
  function select(list: string[]) {
    try {
      if (!list.length || list.length > 3)
        throw Error("Choose one to three stock tickers.");
      const tickers: string[] = [];
      for (const item of list) {
        const ticker = providerSymbol(item);
        if (ticker.includes("/"))
          throw Error("Choose stocks for this comparison.");
        if ([symbol, ...tickers].some((t) => sameProviderSymbol(t, ticker)))
          throw Error("Choose different tickers and leave out " + symbol + ".");
        tickers.push(ticker);
      }
      setCustom(tickers);
      setEditing(false);
      setInputError("");
      setRevision((v) => v + 1);
    } catch (err) {
      setInputError(err instanceof Error ? err.message : "Check the tickers.");
    }
  }
  function metric(k: PeerMetric, v: number | null) {
    const { zero, span } = model.scales[k];
    return (
      <div key={k} className={s.metric} role="cell">
        <span className={s.mobileLabel}>{labels[k]}</span>
        <strong
          data-direction={
            k !== "change" || !v ? undefined : v > 0 ? "gain" : "loss"
          }
          aria-label={v === null ? "Unavailable" : undefined}
        >
          {percent(v, k === "change")}
        </strong>
        {k !== "change" && v !== null && (
          <span className={s.bar} aria-hidden="true">
            <i
              data-negative={v < 0}
              style={{
                left: Math.max(0, zero + (Math.min(0, v) / span) * 100) + "%",
                width: Math.min(100, (Math.abs(v) / span) * 100) + "%",
              }}
            />
            {zero > 0 && zero < 100 && <em style={{ left: zero + "%" }} />}
          </span>
        )}
      </div>
    );
  }
  return (
    <section ref={panel} aria-label="Relative performance" className={s.panel}>
      <header className={s.heading}>
        <div>
          <span className={s.kicker}>Relative performance</span>
          <h2>How {name || symbol} compares</h2>
        </div>
        {names.length > 1 && (
          <Link href={href} prefetch={false}>
            Open peer analysis <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        )}
      </header>
      <div className={s.tools}>
        <div className={s.options}>
          <button
            type="button"
            aria-expanded={editing}
            onClick={() => {
              setDraft(
                (selection.length ? selection : candidates.slice(0, 2)).join(
                  ", ",
                ),
              );
              setInputError("");
              setEditing(!editing);
            }}
          >
            {editing
              ? "Cancel"
              : selection.length
                ? "Change peers"
                : "Choose peers"}
          </button>
          {custom && candidates.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setCustom(null);
                setEditing(false);
              }}
            >
              Reset
            </button>
          )}
          <span>
            {custom
              ? "Custom selection"
              : demo
                ? "Sample companies"
                : context
                  ? context.classification
                  : canDiscover
                    ? "Suggested peers"
                    : "Stock comparison"}
          </span>
        </div>
        <div role="group" aria-label="Peer return period" className={s.period}>
          {windows.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={months === m}
              onClick={() => setMonths(m)}
            >
              {period(m)}
            </button>
          ))}
        </div>
      </div>
      {editing && (
        <form
          className={s.editor}
          onSubmit={(e) => {
            e.preventDefault();
            select(
              draft
                .trim()
                .split(/[,\s]+/)
                .filter(Boolean),
            );
          }}
        >
          <label>
            Compare with up to three stocks
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Enter tickers separated by commas"
              maxLength={64}
            />
          </label>
          <button type="submit">Apply</button>
          {candidates.length > 0 && (
            <div className={s.picks}>
              {candidates.map((t) => {
                const list = draft
                  .trim()
                  .toUpperCase()
                  .split(/[,\s]+/)
                  .filter(Boolean);
                const chosen = list.includes(t);
                return (
                  <button
                    key={t}
                    aria-pressed={chosen}
                    type="button"
                    disabled={!chosen && list.length >= 3}
                    onClick={() =>
                      setDraft(
                        (chosen
                          ? list.filter((x) => x !== t)
                          : [...list, t]
                        ).join(", "),
                      )
                    }
                  >
                    {t}
                    {chosen && <X size={13} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}
          {inputError && <span role="alert">{inputError}</span>}
        </form>
      )}
      <div
        role="table"
        aria-label="Company metrics"
        className={s.matrix}
        aria-busy={loading}
      >
        <div className={s.columns} role="row">
          <span role="columnheader">Company</span>
          <span role="columnheader">
            Revenue growth
            <Help label="Revenue growth">
              Change in revenue from the comparable year-earlier period, in the
              same reporting currency.
            </Help>
          </span>
          <span role="columnheader">
            Operating margin
            <Help label="Operating margin">
              Operating income divided by positive revenue for the most recent
              annual or trailing period.
            </Help>
          </span>
          <span role="columnheader">{labels.change}</span>
        </div>
        {model.rows.map(({ company, ...row }, i) => (
          <div
            className={s.row}
            data-primary={i === 0}
            role="row"
            key={company.symbol}
          >
            <div className={s.company} role="rowheader">
              <SecurityLogo symbol={company.symbol} size={34} />
              <div>
                <strong>{company.name || company.symbol}</strong>
                <small>{company.symbol}</small>
              </div>
            </div>
            {peerMetrics.map((k) => metric(k, row[k]))}
          </div>
        ))}
        {showMedian && (
          <div className={s.row} role="row">
            <div className={s.company} role="rowheader">
              <ChartNoAxesCombined size={22} aria-hidden="true" />
              <div>
                <strong>Peer median</strong>
                <small>Excludes {symbol}</small>
              </div>
            </div>
            {peerMetrics.map((k) => metric(k, model.medians[k]))}
          </div>
        )}
      </div>
      {loading ? (
        <p role="status">Finding comparable companies…</p>
      ) : failed.length ? (
        <p role="status">
          No verified report for {failed.join(", ")}.{" "}
          <button type="button" onClick={() => setRevision((v) => v + 1)}>
            Retry
          </button>
        </p>
      ) : !key && near ? (
        <p role="status">
          {metered
            ? "Choose peers to use your plan’s research allowance."
            : "Choose tickers to compare with " + symbol + "."}{" "}
          {canDiscover && !candidates.length && (
            <button type="button" onClick={discovery.refresh}>
              Retry suggestions
            </button>
          )}
        </p>
      ) : null}
      <details className={s.method}>
        <summary>
          {model.range
            ? `Price returns · ${dateLabel(model.range.from)} – ${dateLabel(model.range.to)}`
            : "Return history unavailable"}
          <span>How it works</span>
        </summary>
        <p>
          Revenue growth compares the latest period with a year earlier.
          Operating margin divides operating income by revenue. Returns use the
          same two completed closes and exclude dividends. A dash means the
          required data is unavailable.
        </p>
        <p>
          {!custom &&
            context &&
            `Suggestions use market size within the same ${context.field}. `}
          Each median needs two distinct peers with data. Matching issuer names
          count once across listings. Financial medians use the same period type
          as {symbol}, ending within 125 days. Bars share a scale within each
          column.
        </p>
        <p>
          {model.rows
            .map(
              (row) =>
                row.company.symbol +
                " · " +
                (row.end
                  ? row.periodBasis + " " + dateLabel(row.end)
                  : "Period unavailable"),
            )
            .join("  /  ")}
        </p>
      </details>
    </section>
  );
}
