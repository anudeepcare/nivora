"use client";
import ListingMark from "./ListingMark";
import { Help } from "./Ui";
import Link from "next/link";
import { useState, useMemo, useEffect, useRef } from "react";
import { api } from "@/lib/client";
import { amount, percent, dateLabel } from "@/lib/format";
import {
  alignHeatmapObservations,
  heatmapBreadth,
  heatmapDate,
  heatmapPrice,
  cachedHeatmapHistory,
  recoverHeatmapCloses,
  closedSessionDay,
} from "@/lib/heatmap-observations";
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
  basis?: string;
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
    .filter((x) => x.size != null && Number.isFinite(x.size) && x.size > 0)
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
  if (move == null || !Number.isFinite(move)) return "#686e7c";
  if (move === 0) return "#3e5068";
  const strength = Math.min(1, Math.abs(move) / 4);
  return move > 0
    ? `hsl(163 70% ${33 - strength * 12}%)`
    : `hsl(348 60% ${47 - strength * 15}%)`;
}
export default function StudioHeatmap() {
  const { workspace, demo, cache, owner } = useProduct();
  const quotes = useWorkspaceQuotes();
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const [scope, setScope] = useState("watchlist");
  const [period, setPeriod] = useState("day");
  const [size, setSize] = useState("equal");
  const [result, setResult] = useState<Result | null>(null);
  const [sector, setSector] = useState("");
  const [order, setOrder] = useState<"none" | "ascending" | "descending">(
    "none",
  );
  const [inspected, setInspected] = useState("");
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
  const [recovery, setRecovery] = useState(0);
  const checked = useRef("");
  const reference = demo
    ? Date.parse(Object.values(demo.research)[0]?.retrievedAt ?? "")
    : Date.now();
  const closed = closedSessionDay(reference);
  const rawUniverse: Tile[] = useMemo(() => {
    // Re-evaluate cached daily histories once an eligible batch arrives.
    void recovery;
    if (scope === "market")
      return (result?.results ?? []).map((r) => ({
        symbol: r.ticker,
        move:
          r.currentPrice == null
            ? null
            : period === "year"
              ? r.return1Y
              : r.changePercent,
        basis: !r.priceAsOf
          ? "No date"
          : r.currentPrice != null &&
              Number.isFinite(period === "year" ? r.return1Y : r.changePercent)
            ? "Older session"
            : "No return",
        size: size === "cap" ? r.marketCap : 1,
        sector: "Returned market screen",
        date:
          r.priceAsOf &&
          Number.isFinite(r.priceAsOf) &&
          Number.isFinite(new Date(r.priceAsOf).getTime())
            ? new Date(r.priceAsOf).toISOString()
            : null,
      }));
    const quantities = new Map<string, number>();
    if (scope === "portfolio") {
      for (const p of workspace?.positions ?? [])
        if (p.assetType !== "cash" && p.quantity > 0)
          quantities.set(
            p.symbol,
            (quantities.get(p.symbol) ?? 0) + p.quantity,
          );
    }
    const source =
      scope === "portfolio"
        ? Array.from(quantities.keys())
        : workspace?.watchlist.map((w) => w.symbol);
    return Array.from(new Set(source ?? [])).map((symbol) => {
      const row = quotes.data[symbol];
      const observation = heatmapPrice(
        symbol,
        row,
        reference,
        closed
          ? cachedHeatmapHistory(symbol, cache, demo?.research[symbol])
          : [],
      );
      return {
        symbol,
        ...observation,
        size:
          size === "position" && scope === "portfolio"
            ? observation.price != null
              ? (quantities.get(symbol) ?? 0) * observation.price
              : null
            : 1,
        sector: row?.company?.sector?.trim() || "Unclassified",
      };
    });
  }, [
    scope,
    period,
    size,
    result,
    workspace,
    quotes.data,
    reference,
    closed,
    cache,
    demo,
    recovery,
  ]);
  const missing =
    !demo && !quotes.loading && closed && scope !== "market"
      ? rawUniverse
          .filter(
            (t) =>
              t.move == null &&
              !t.symbol.includes("/") &&
              t.basis !== "Check listing",
          )
          .map((t) => t.symbol)
          .sort()
          .slice(0, 6)
          .join(",")
      : "";
  useEffect(() => {
    if (!missing || !cache || !owner) return;
    const key = [owner, closed, scope].join("|");
    if (checked.current === key) return;
    let active = true;
    void recoverHeatmapCloses(
      missing.split(","),
      cache,
      (path) => api(path, undefined, undefined, owner),
      () => active,
    ).then(() => {
      if (active) {
        checked.current = key;
        setRecovery((rev) => rev + 1);
      }
    });
    return () => {
      active = false;
    };
  }, [cache, closed, missing, owner, scope]);
  const universe = useMemo(
    () => alignHeatmapObservations(rawUniverse),
    [rawUniverse],
  );
  const sectors = [...new Set(universe.map((t) => t.sector))].sort();
  const chosen = sectors.includes(sector) ? sector : "";
  const tiles = chosen ? universe.filter((t) => t.sector === chosen) : universe;
  const valid = tiles.filter(
    (t) => t.size != null && Number.isFinite(t.size) && t.size > 0,
  );
  const inspectedTile = valid.find((t) => t.symbol === inspected);
  const groups = Array.from(new Set(valid.map((t) => t.sector))).sort();
  const ordered =
    order === "none"
      ? tiles
      : [...tiles].sort((a, b) => {
          const x = a.move,
            y = b.move;
          if (x == null) return y == null ? 0 : 1;
          if (y == null) return -1;
          return order === "descending" ? y - x : x - y;
        });
  const observed = valid.filter(
    (t) => t.move != null && Number.isFinite(t.move),
  );
  const datedBreadth = heatmapBreadth(observed);
  const moveText = (t: Tile) =>
    t.move != null
      ? percent(t.move, true)
      : t.date &&
          t.basis &&
          [
            "Regular close",
            "Daily closes",
            "Daily quote",
            "Rolling",
            "Day change",
          ].includes(t.basis)
        ? "Older session"
        : (t.basis ?? "Unavailable");
  const weightLabel =
    size === "position" ? "Holding value" : size === "cap" ? "Market cap" : "";
  const weighted = weightLabel !== "";
  return (
    <section className={styles.panel} aria-label="Market heatmap">
      <header>
        <div>
          <div className="number-first-title">
            <h1>Heatmap</h1>
            <Help label="Heatmap tiles">
              <p>
                Color shows the direction and size of the price change. Select a
                company to open research.
              </p>
              <p>
                Counts cover the visible tiles with measured changes. The table
                includes missing prices and positions without a usable size.
                Gray indicates missing or older-session changes. Equity and
                crypto breadth use separate dated observations. Crypto changes
                may use a rolling period.
              </p>
              <p>
                Position size uses priced USD holdings and excludes cash. The
                large-cap screen covers companies worth at least $10B. At the
                end of trading, comparable equity returns use the last two
                completed sessions where available. Small screens show holdings
                and market caps in descending order with their values.
              </p>
            </Help>
          </div>
        </div>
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
                setInspected("");
                setScope(value);
                setSector("");
                setOrder("none");
                if (value === "market" && !result && !demo) void load();
                setPeriod("day");
                setSize(value === "market" ? "cap" : "equal");
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      {(scope !== "watchlist" || sectors.length > 1) && (
        <div className={styles.toolbar}>
          {scope !== "market" && sectors.length > 1 && (
            <>
              <label className={styles.sectorPicker}>
                <span>Sector</span>
                <select
                  value={chosen}
                  aria-label="Filter by sector"
                  onChange={(event) => {
                    setSector(event.currentTarget.value);
                    setInspected("");
                  }}
                >
                  <option value="">All sectors</option>
                  {sectors.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <div
                className={styles.sectorRail}
                role="group"
                aria-label="Filter by sector"
              >
                {["", ...sectors].map((item) => (
                  <button
                    type="button"
                    key={item}
                    aria-pressed={chosen === item}
                    onClick={(e) => {
                      setSector(item);
                      setInspected("");
                      const target = e.currentTarget,
                        rail = target.parentElement;
                      if (rail && rail.scrollWidth > rail.clientWidth)
                        rail.scrollLeft +=
                          target.getBoundingClientRect().left -
                          rail.getBoundingClientRect().left -
                          (rail.clientWidth - target.offsetWidth) / 2;
                    }}
                  >
                    {item || "All sectors"}
                  </button>
                ))}
              </div>
            </>
          )}
          {scope === "portfolio" && (
            <div
              className={styles.controlGroup}
              role="group"
              aria-label="Portfolio tile size"
            >
              <button
                type="button"
                aria-pressed={size === "equal"}
                onClick={() => setSize("equal")}
              >
                Equal size
              </button>
              <button
                type="button"
                aria-pressed={size === "position"}
                onClick={() => setSize("position")}
              >
                Holding value
              </button>
            </div>
          )}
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
      )}
      {scope === "market" && !demo && (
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
              ? `${result.results.length} of ${result.matched} returned matches · ${dateLabel(result.retrievedAt)} · delayed prices`
              : "Market cap ≥ $10B"}
          </span>
        </div>
      )}
      {scope === "market" && error && <p role="alert">{error}</p>}
      {size === "position" && (
        <small>
          Latest available USD prices · Excludes cash · Price dates may differ
        </small>
      )}
      {datedBreadth.map(({ kind, date, advancing, declining, unchanged }) => (
        <div
          key={kind + date}
          className={styles.breadth}
          aria-label={kind + " breadth"}
        >
          <small>
            {kind} · {dateLabel(date)}
            {kind === "Crypto" ? " · rolling change" : ""}
          </small>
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
                      width:
                        (Number(count) / (advancing + declining + unchanged)) *
                          100 +
                        "%",
                      background: String(fill),
                    }}
                  />
                ),
            )}
          </div>
        </div>
      ))}
      {tiles.length > 0 && (
        <div className={styles.meta}>
          <span>
            {observed.length} of {valid.length} tiles with price changes
            {valid.length < tiles.length
              ? ` · ${tiles.length - valid.length} missing tile sizes`
              : ""}
          </span>
          {observed.length < valid.length && (
            <span>
              <i style={{ background: color(null) }} /> No comparable change
            </span>
          )}
        </div>
      )}
      {weighted && valid.length > 0 && (
        <small className={styles.mobileOrder}>
          Largest first · {weightLabel}
        </small>
      )}
      {valid.length > 0 && (
        <div className={styles.readout}>
          {inspectedTile ? (
            <>
              <strong>
                <ListingMark symbol={inspectedTile.symbol} size={20} />
                {inspectedTile.symbol} · {percent(inspectedTile.move, true)}
              </strong>
              <span>
                {size === "position"
                  ? amount(inspectedTile.size, "USD", true) + " holding value"
                  : scope === "market" && size === "cap"
                    ? amount(inspectedTile.size, "USD", true) + " market cap"
                    : scope === "market"
                      ? "Equal tiles"
                      : inspectedTile.sector}
              </span>
              {inspectedTile.date && (
                <span>
                  {dateLabel(
                    heatmapDate(inspectedTile.symbol, inspectedTile.date),
                  )}
                </span>
              )}
            </>
          ) : (
            <span>
              {size === "position"
                ? "Holding value"
                : size === "cap"
                  ? "Market cap"
                  : "Equal size"}{" "}
              · {period === "year" ? "1-year change" : "Daily change"}
            </span>
          )}
        </div>
      )}
      {(size === "position" || (scope === "market" && size === "cap")) &&
      valid.length > 0 ? (
        <div
          className={styles.map}
          aria-label={
            size === "position"
              ? "Map by holding value"
              : "Market capitalization proportional map"
          }
        >
          {tileLayout(valid, 100, 100).map((t) => (
            <Link
              key={t.symbol}
              href={researchLink(t.symbol, prefix)}
              className={styles.tile}
              onFocus={() => setInspected(t.symbol)}
              onMouseEnter={() => setInspected(t.symbol)}
              style={{
                left: t.x + "%",
                top: t.y + "%",
                width: t.w + "%",
                height: t.h + "%",
                background: color(t.move),
              }}
              aria-label={`${t.symbol} ${moveText(t)}, ${size === "position" ? "holding value" : "market cap"} ${amount(t.size, "USD", true)}`}
              title={`${t.symbol} · ${percent(t.move, true)} · ${amount(t.size, "USD", true)} · ${t.date ?? "Date unavailable"}`}
            >
              <b>{t.symbol}</b>
              <span>{moveText(t)}</span>
              <small>{amount(t.size, "USD", true)}</small>
            </Link>
          ))}
        </div>
      ) : (
        <div className={styles.sectors}>
          {groups.map((group) => (
            <div key={group}>
              {!chosen && (
                <h3>
                  {group === "Unclassified" && groups.length === 1
                    ? scope === "portfolio"
                      ? "Holdings"
                      : "Saved companies"
                    : group}
                </h3>
              )}
              <div className={styles.equal}>
                {valid
                  .filter((t) => t.sector === group)
                  .map((t) => (
                    <Link
                      key={t.symbol}
                      href={researchLink(t.symbol, prefix)}
                      style={{ background: color(t.move) }}
                      onFocus={() => setInspected(t.symbol)}
                      onMouseEnter={() => setInspected(t.symbol)}
                      title={t.date ?? "Date unavailable"}
                    >
                      <b>{t.symbol}</b>
                      <span>{moveText(t)}</span>
                      {!chosen && groups.length > 1 && <small>{group}</small>}
                    </Link>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {weighted && valid.length < tiles.length && (
        <div className={styles.unweighted}>
          <h3>{weightLabel} unavailable</h3>
          {tiles
            .filter((t) => !valid.includes(t))
            .map((t) => (
              <Link key={t.symbol} href={researchLink(t.symbol, prefix)}>
                <strong>{t.symbol}</strong>
                <span>{moveText(t)}</span>
              </Link>
            ))}
        </div>
      )}
      {!valid.length && !(scope === "market" && error) && (
        <p role="status">
          {scope === "market"
            ? demo
              ? "The large-cap screen requires a connected account."
              : busy
                ? "Loading market data…"
                : result
                  ? "No matches with a usable size. Try equal tiles."
                  : "Load a market screen to view returned companies."
            : size === "position"
              ? "No eligible USD prices. Select equal size to see all holdings."
              : "No saved companies in this universe."}
        </p>
      )}
      {tiles.length > 0 && (
        <details>
          <summary>Underlying observations</summary>
          <div
            className={styles.table}
            role="region"
            aria-label="Price observations"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  <th scope="col" aria-sort={order}>
                    <button
                      type="button"
                      onClick={() =>
                        setOrder(
                          order === "none"
                            ? "descending"
                            : order === "descending"
                              ? "ascending"
                              : "none",
                        )
                      }
                    >
                      {period === "year" ? "1 year" : "Day"}{" "}
                      <span aria-hidden="true">
                        {order === "none"
                          ? "↕"
                          : order === "descending"
                            ? "↓"
                            : "↑"}
                      </span>
                    </button>
                  </th>
                  {scope === "market" && <th scope="col">Market cap</th>}
                  {size === "position" && <th scope="col">Value</th>}
                  <th scope="col">As of</th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((t) => (
                  <tr key={t.symbol}>
                    <td>
                      <Link href={researchLink(t.symbol, prefix)}>
                        <ListingMark symbol={t.symbol} />
                        {t.symbol}
                      </Link>
                    </td>
                    <td>
                      <span
                        data-move={
                          t.move == null || !t.move
                            ? "flat"
                            : t.move > 0
                              ? "up"
                              : "down"
                        }
                      >
                        {moveText(t)}
                      </span>
                    </td>
                    {size === "position" && (
                      <td>
                        {t.size != null && t.size > 0
                          ? amount(t.size, "USD", true)
                          : "—"}
                      </td>
                    )}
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
                    <td>
                      {t.date ? dateLabel(heatmapDate(t.symbol, t.date)) : "—"}
                      {scope !== "market" && t.move != null && t.basis && (
                        <small className={styles.basis}>{t.basis}</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
