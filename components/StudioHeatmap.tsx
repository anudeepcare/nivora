"use client";
import Link from "next/link";
import { useState, useMemo } from "react";
import { api } from "@/lib/client";
import { amount, percent, visibleMove, dateLabel } from "@/lib/format";
import type { ScreenRow } from "@/lib/stock-screener";
import { researchLink } from "@/lib/approved-workspace";
import { useProduct } from "./Session";
import { useWorkspaceQuotes } from "./useWorkspaceQuotes";
import styles from "./StudioHeatmap.module.css";
type Tile = {
  symbol: string;
  move: number | null;
  size: number | null;
  sector: string;
  date: string | null;
};
type Result = {
  matched: number;
  results: ScreenRow[];
  source: string;
  retrievedAt: string;
};
type Rect = Tile & { x: number; y: number; w: number; h: number };
export function tileLayout(items: Tile[], width = 100, height = 100): Rect[] {
  const nodes = items
    .filter((x) => x.size != null && x.size > 0)
    .sort((a, b) => b.size! - a.size!);
  function split(
    rows: Tile[],
    x: number,
    y: number,
    w: number,
    h: number,
  ): Rect[] {
    if (!rows.length) return [];
    if (rows.length === 1) return [{ ...rows[0], x, y, w, h }];
    const total = rows.reduce((s, r) => s + r.size!, 0);
    let cut = 1,
      sum = rows[0].size!;
    while (
      cut < rows.length - 1 &&
      Math.abs(sum + rows[cut].size! - total / 2) < Math.abs(sum - total / 2)
    ) {
      sum += rows[cut].size!;
      cut++;
    }
    const f = sum / total;
    return w >= h
      ? [
          ...split(rows.slice(0, cut), x, y, w * f, h),
          ...split(rows.slice(cut), x + w * f, y, w * (1 - f), h),
        ]
      : [
          ...split(rows.slice(0, cut), x, y, w, h * f),
          ...split(rows.slice(cut), x, y + h * f, w, h * (1 - f)),
        ];
  }
  return split(nodes, 0, 0, width, height);
}
function color(move: number | null) {
  if (move == null || !Number.isFinite(move)) return "#66717c";
  if (move === 0) return "#526978";
  const strength = Math.min(1, Math.abs(move) / 4);
  return move > 0
    ? `hsl(162 57% ${37 - strength * 9}%)`
    : `hsl(349 57% ${40 - strength * 9}%)`;
}
export default function StudioHeatmap() {
  const { workspace, demo } = useProduct();
  const quotes = useWorkspaceQuotes();
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const [scope, setScope] = useState("watchlist");
  const [period, setPeriod] = useState("day");
  const [size, setSize] = useState("equal");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    if (busy || demo) return;
    setBusy(true);
    setError("");
    try {
      setResult(
        await api<Result>("stock-screener", {
          field: "MARKET_CAP",
          op: "GTE",
          value: 10000000000,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Market data unavailable");
    } finally {
      setBusy(false);
    }
  }
  const tiles: Tile[] = useMemo(() => {
    if (scope === "market")
      return (result?.results ?? []).map((r) => ({
        symbol: r.ticker,
        move: period === "year" ? r.return1Y : r.changePercent,
        size: size === "cap" ? r.marketCap : 1,
        sector: "Returned market screen",
        date: r.priceAsOf ? new Date(r.priceAsOf).toISOString() : null,
      }));
    const source =
      scope === "portfolio"
        ? workspace?.positions
            .filter((p) => p.assetType !== "cash" && p.quantity > 0)
            .map((p) => p.symbol)
        : workspace?.watchlist.map((w) => w.symbol);
    return Array.from(new Set(source ?? [])).map((symbol) => ({
      symbol,
      move: visibleMove(symbol, quotes.data[symbol]?.quote) ?? null,
      size: 1,
      sector: quotes.data[symbol]?.company?.sector ?? "Unclassified",
      date: quotes.data[symbol]?.quote?.asOf ?? null,
    }));
  }, [scope, period, size, result, workspace, quotes.data]);
  const valid = tiles.filter((t) => t.size != null && t.size > 0);
  const groups = Array.from(new Set(valid.map((t) => t.sector))).sort();
  const observed = tiles.filter(
    (t) => t.move != null && Number.isFinite(t.move),
  );
  const advancing = observed.filter((t) => t.move! > 0).length;
  const declining = observed.filter((t) => t.move! < 0).length;
  const unchanged = observed.length - advancing - declining;
  return (
    <section className={styles.panel} aria-label="Market heatmap">
      <header>
        <div>
          <h2>Heatmap</h2>
          <p>Compare observed price changes across a defined universe.</p>
        </div>
      </header>
      <div className={styles.toolbar}>
        <div className={styles.controlGroup} role="group" aria-label="Universe">
          {[
            ["watchlist", "Watchlist"],
            ["portfolio", "Portfolio"],
            ["market", "Large-cap market"],
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={scope === value}
              onClick={() => {
                setScope(value);
                setPeriod("day");
                setSize(value === "market" ? "cap" : "equal");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {scope === "market" && (
          <div className={styles.controls}>
            <div
              className={styles.controlGroup}
              role="group"
              aria-label="Period"
            >
              {[
                ["day", "Day"],
                ["year", "1 year"],
              ].map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={period === value}
                  onClick={() => setPeriod(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div
              className={styles.controlGroup}
              role="group"
              aria-label="Tile size"
            >
              {[
                ["cap", "Market cap"],
                ["equal", "Equal size"],
              ].map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={size === value}
                  onClick={() => setSize(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {scope === "market" && (
        <div className={styles.meta}>
          <button
            className="btn"
            disabled={busy || !!demo}
            onClick={() => void load()}
          >
            {busy
              ? "Loading market screen…"
              : result
                ? "Refresh market screen"
                : "Load large caps"}
          </button>
          <span>
            {result
              ? `${result.results.length} of ${result.matched} returned matches · ${dateLabel(result.retrievedAt)} · delayed source ${result.source}`
              : "Screen companies ≥ $10B market cap; not an index membership list."}
          </span>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {observed.length > 0 && (
        <div
          className={styles.breadth}
          aria-label="Breadth of returned observations"
        >
          <div className={styles.breadthNumbers}>
            <span>
              <strong>{advancing}</strong> advancing
            </span>
            <span>
              <strong>{unchanged}</strong> unchanged
            </span>
            <span>
              <strong>{declining}</strong> declining
            </span>
          </div>
          <div className={styles.breadthBar} aria-hidden="true">
            {[
              [advancing, "#18846b"],
              [unchanged, "#526978"],
              [declining, "#b74458"],
            ].map(
              ([count, fill]) =>
                Number(count) > 0 && (
                  <i
                    key={String(fill)}
                    style={{
                      width: (Number(count) / observed.length) * 100 + "%",
                      background: String(fill),
                    }}
                  />
                ),
            )}
          </div>
        </div>
      )}
      <div className={styles.meta}>
        <span>
          {tiles.filter((t) => t.move != null).length} of {tiles.length} with
          price changes
          {valid.length < tiles.length
            ? ` · ${tiles.length - valid.length} missing tile sizes`
            : ""}
        </span>
        <span>
          <i style={{ background: color(-4) }} /> Loss{" "}
          <i style={{ background: color(0) }} /> Flat{" "}
          <i style={{ background: color(4) }} /> Gain · gray = unavailable
        </span>
      </div>
      {scope === "market" && size === "cap" && valid.length > 0 ? (
        <div
          className={styles.map}
          aria-label="Market capitalization proportional map"
        >
          {tileLayout(valid, 100, 100).map((t) => (
            <Link
              key={t.symbol}
              href={researchLink(t.symbol, prefix)}
              className={styles.tile}
              style={{
                left: t.x + "%",
                top: t.y + "%",
                width: t.w + "%",
                height: t.h + "%",
                background: color(t.move),
              }}
              aria-label={`${t.symbol} ${percent(t.move, true)}, market cap ${amount(t.size, "USD", true)}`}
              title={`${t.symbol} · ${percent(t.move, true)} · ${amount(t.size, "USD", true)} · ${t.date ?? "Date unavailable"}`}
            >
              {t.w * t.h > 40 && (
                <>
                  <b>{t.symbol}</b>
                  {t.w * t.h > 100 && <span>{percent(t.move, true)}</span>}
                </>
              )}
            </Link>
          ))}
        </div>
      ) : (
        groups.map((group) => (
          <div key={group}>
            <h3>{group}</h3>
            <div className={styles.equal}>
              {valid
                .filter((t) => t.sector === group)
                .map((t) => (
                  <Link
                    key={t.symbol}
                    href={researchLink(t.symbol, prefix)}
                    style={{ background: color(t.move) }}
                    title={t.date ?? "Date unavailable"}
                  >
                    <b>{t.symbol}</b>
                    <span>{percent(t.move, true)}</span>
                  </Link>
                ))}
            </div>
          </div>
        ))
      )}
      {!valid.length && (
        <p role="status">
          {scope === "market"
            ? "Load a market screen to view returned companies."
            : "No saved companies in this universe."}
        </p>
      )}
      <details>
        <summary>Underlying observations</summary>
        <div className={styles.table}>
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th>Change</th>
                {scope === "market" && <th>Market cap</th>}
                <th>Observation</th>
              </tr>
            </thead>
            <tbody>
              {tiles.map((t) => (
                <tr key={t.symbol}>
                  <td>
                    <Link href={researchLink(t.symbol, prefix)}>
                      {t.symbol}
                    </Link>
                  </td>
                  <td>{percent(t.move, true)}</td>
                  {scope === "market" && (
                    <td>
                      {size === "cap"
                        ? amount(t.size, "USD", true)
                        : amount(
                            result?.results.find((r) => r.ticker === t.symbol)
                              ?.marketCap,
                            "USD",
                            true,
                          )}
                    </td>
                  )}
                  <td>{t.date ? dateLabel(t.date) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
