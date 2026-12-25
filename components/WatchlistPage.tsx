"use client";
import { publishedAtlas } from "@/lib/atlas-publication";
import { atlasV2 } from "@/lib/atlas-value-v2";
import plaidDiscovery from "./PlaidDiscovery.module.css";
import DecisionAttention from "./DecisionAttention";
import { customerText } from "@/lib/customer-language";
import { useHomeFeed } from "./useHomeFeed";
import { PaceBadge } from "./WorkspacePace";
import { useWorkspacePreferences } from "./WorkspacePreferences";
import workspaceVisuals from "./WorkspaceVisuals.module.css";

import { researchLink } from "@/lib/approved-workspace";
import {
  amount,
  dateLabel,
  percent,
  quoteTime,
  quoteLabel,
  visibleMove,
} from "@/lib/format";
import { earningsEventState, marketDay } from "@/lib/home-feed";
import {
  ArrowUpRight,
  Bookmark,
  Plus,
  RefreshCw,
  Search as SearchIcon,
  Trash2,
  ChevronDown,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import decisionStyles from "./DecisionLists.module.css";
import Search from "./Search";
import { useProduct, useResource, useWorkspaceFilter } from "./Session";
import { Empty, Notice, SecurityLogo } from "./Ui";

import { Heading, useWorkspaceData } from "./WorkspaceShared";
export function Watchlist() {
  const accountPrefs = useWorkspacePreferences();
  const { demo: watchDemo, cache: watchCache } = useProduct();
  const noteDates = useResource<{
    documents: {
      key: string;
      body: { reviewDate?: string; condition?: string; thesis?: string };
    }[];
  }>("documents?kind=note", watchDemo ? { documents: [] } : undefined);
  const notesBySymbol = new Map(
    noteDates.data?.documents.map((x) => [x.key, x.body]) ?? [],
  );
  const state = useWorkspaceData("watchlist"),
    { workspace, prefix, quotes, mutate, pace } = state;
  const [query, setQuery] = useWorkspaceFilter("watchlist"),
    [type, updateType] = useState(() =>
      String(watchCache?.get("view:watchlist:type")?.value ?? "All"),
    ),
    [error, setError] = useState(""),
    [removing, setRemoving] = useState<string | null>(null),
    [removed, setRemoved] = useState<string | null>(null),
    [expanded, setExpanded] = useState<string | null>(null);
  const setType = (value: string) => {
    updateType(value);
    watchCache.set("view:watchlist:type", { at: Date.now(), value });
  };
  const dialog = useRef<HTMLDialogElement>(null),
    all = workspace?.watchlist.map((w) => w.symbol) ?? [];
  const calendar = useHomeFeed(all);
  const today = marketDay();
  const nextDates = new Map<string, string>();
  for (const event of calendar.data?.events ?? [])
    if (
      /earn/i.test(event.kind) &&
      event.date >= today &&
      earningsEventState(event, today).status !== "reported" &&
      (!nextDates.has(event.symbol) ||
        event.date < nextDates.get(event.symbol)!)
    )
      nextDates.set(event.symbol, event.date);
  const [sortOverride, setSortOverride] = useState("");
  const sortOrder = sortOverride || accountPrefs.preferences.watchSort;
  const [move, setMove] = useState("all");
  function direction(symbol: string) {
    const change = visibleMove(symbol, quotes.data[symbol]?.quote);
    if (typeof change !== "number" || !Number.isFinite(change))
      return "missing";
    return change > 0 ? "up" : change < 0 ? "down" : "flat";
  }
  // Sort signed changes by magnitude and place unavailable quotes last.
  function moveSize(symbol: string) {
    const value = visibleMove(symbol, quotes.data[symbol]?.quote);
    return typeof value === "number" && Number.isFinite(value)
      ? Math.abs(value)
      : -1;
  }
  const searchTerm = query.trim().toLowerCase();
  const symbols = all
    .filter(
      (s) =>
        (move === "all" || direction(s) === move) &&
        (type === "All" ||
          (type === "Crypto" ? s.includes("/") : !s.includes("/"))) &&
        `${s} ${quotes.data[s]?.company?.name || ""}`
          .toLowerCase()
          .includes(searchTerm),
    )
    .sort((a, b) => {
      const exactMatch =
        Number(b.toLowerCase() === searchTerm) -
        Number(a.toLowerCase() === searchTerm);
      if (exactMatch) return exactMatch;
      if (sortOrder === "magnitude")
        return moveSize(b) - moveSize(a) || a.localeCompare(b);
      return sortOrder === "change"
        ? (visibleMove(b, quotes.data[b]?.quote) ?? -Infinity) -
            (visibleMove(a, quotes.data[a]?.quote) ?? -Infinity) ||
            a.localeCompare(b)
        : sortOrder === "event"
          ? (nextDates.get(a) || "9999").localeCompare(
              nextDates.get(b) || "9999",
            ) || a.localeCompare(b)
          : sortOrder === "review"
            ? (notesBySymbol.get(a)?.reviewDate || "9999").localeCompare(
                notesBySymbol.get(b)?.reviewDate || "9999",
              ) || a.localeCompare(b)
            : a.localeCompare(b);
    });
  const showTypes =
    type !== "All" ||
    (all.some((s) => s.includes("/")) && all.some((s) => !s.includes("/")));
  const moves = all.reduce(
    (out, symbol) => {
      out[direction(symbol)]++;
      return out;
    },
    { up: 0, down: 0, flat: 0, missing: 0 },
  );
  const hasMoves = moves.missing < all.length;
  const priced = all.filter((symbol) => {
    const price = quotes.data[symbol]?.quote?.price;
    return typeof price === "number" && Number.isFinite(price) && price > 0;
  }).length;
  const maxMove = all.reduce(
    (max, symbol) => Math.max(max, moveSize(symbol)),
    0,
  );
  const hasFilters = Boolean(searchTerm) || type !== "All" || move !== "all";
  function clearFilters() {
    setQuery("");
    setMove("all");
    setType("All");
  }
  async function remove(symbol: string) {
    setRemoving(symbol);
    setError("");
    try {
      await mutate({ op: "unwatch", symbol });
      setRemoved(symbol);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update watchlist.");
    } finally {
      setRemoving(null);
    }
  }
  return (
    <section
      className={`approved-workspace approved-watchlist ${plaidDiscovery.watchlist} ${workspaceVisuals.workspaceVisuals} ${decisionStyles.watchlist}`}
    >
      <Heading
        title="Watchlist"
        subtitle={`${all.length} followed`}
        actions={
          <div
            className={decisionStyles.watchActions}
            aria-label="Watchlist actions"
            role="group"
          >
            <button
              className="btn primary"
              onClick={() => dialog.current?.showModal()}
            >
              <Plus size={16} aria-hidden="true" /> Follow company
            </button>
            <Link
              aria-label="Create a price alert"
              className="btn"
              href={`${prefix}/alerts`}
            >
              Create alert <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
        }
      />
      {(state.workspaceError || error) && (
        <Notice error>{state.workspaceError || error}</Notice>
      )}
      {removed && (
        <div className="notice" role="status">
          {removed} removed from your watchlist.
          <button
            type="button"
            className="text-link"
            disabled={!!removing}
            onClick={async () => {
              const symbol = removed;
              setRemoving(symbol);
              try {
                await mutate({ op: "watch", symbol });
                setRemoved(null);
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Unable to restore company.",
                );
              } finally {
                setRemoving(null);
              }
            }}
          >
            Undo removal
          </button>
        </div>
      )}
      <section
        className="card"
        data-plaid-block="watch-queue"
        data-atlas="watchlist"
      >
        {all.length > 0 && !hasMoves && move === "all" && (
          <p role="status" className={decisionStyles.moveNote}>
            {quotes.loading
              ? "Checking daily moves…"
              : priced
                ? `${priced} of ${all.length} priced · Daily changes need a comparable prior price.`
                : "No quotes yet. Refresh to try again."}
          </p>
        )}
        {all.length > 0 && (hasMoves || move !== "all") && (
          <div
            className={decisionStyles.moveSummary}
            aria-label="Latest quoted moves across all followed companies"
          >
            <strong>Latest moves</strong>
            {hasMoves && (
              <div aria-hidden="true" className={decisionStyles.breadth}>
                {(["up", "flat", "down", "missing"] as const).map((k) => (
                  <i
                    key={k}
                    data-direction={k}
                    style={{ width: (100 * moves[k]) / all.length + "%" }}
                  />
                ))}
              </div>
            )}
            <div
              role="group"
              aria-label="Filter by price movement"
              className={decisionStyles.movers}
            >
              <button
                type="button"
                aria-pressed={move === "all"}
                onClick={() => setMove("all")}
              >
                All <span data-move-label="">moves</span>
              </button>
              {(["up", "down", "flat", "missing"] as const).map(
                (key) =>
                  (moves[key] > 0 || move === key) && (
                    <button
                      type="button"
                      key={key}
                      data-move={key}
                      aria-pressed={move === key}
                      onClick={() => setMove(key)}
                    >
                      {moves[key]}{" "}
                      {
                        {
                          up: "up",
                          down: "down",
                          flat: "flat",
                          missing: "no daily %",
                        }[key]
                      }
                    </button>
                  ),
              )}
            </div>
            {hasFilters && symbols.length > 0 && (
              <div className={decisionStyles.filterStatus}>
                <small role="status">{symbols.length} shown</small>
                <button
                  type="button"
                  className="auryn-inline-link"
                  onClick={clearFilters}
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>
        )}
        {all.length > 0 && (
          <div
            className="approved-table-toolbar"
            data-watch-tools=""
            data-mixed={showTypes}
          >
            {showTypes && (
              <div
                className="auryn-detail-tabs auryn-tab-inline"
                aria-label="Watchlist asset type"
              >
                {["All", "Stocks", "Crypto"].map((t) => (
                  <button
                    type="button"
                    key={t}
                    aria-pressed={type === t}
                    onClick={() => setType(t)}
                  >
                    {t === "All" ? "All assets" : t}
                  </button>
                ))}
              </div>
            )}
            <select
              id="watch-order"
              className={decisionStyles.sortOrder}
              aria-label="Sort watchlist"
              value={sortOrder}
              onChange={(event) => setSortOverride(event.target.value)}
            >
              <option value="name" title="Alphabetical order">
                A–Z
              </option>
              <option value="magnitude" title="Biggest moves by magnitude">
                Movers
              </option>
              <option value="change" title="Latest quoted change · dates shown">
                Day %
              </option>
              <option value="event" title="Next earnings">
                Earnings
              </option>
              <option value="review" title="Next review">
                Review
              </option>
            </select>
            <label id="watch-query">
              <SearchIcon size={16} />
              <input
                aria-label="Filter watchlist"
                placeholder="Search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <button
              className="icon-button"
              disabled={quotes.loading}
              onClick={quotes.refresh}
              aria-label="Refresh watchlist prices"
            >
              <RefreshCw size={17} />
            </button>
          </div>
        )}
        {quotes.error && (
          <p className="approved-data-note" role="status">
            {quotes.error} Available observations remain visible.
          </p>
        )}
        {symbols.length ? (
          <div data-reading-list="" className={decisionStyles.queue}>
            <div className={decisionStyles.queueHead} aria-hidden="true">
              <span>COMPANY</span>
              <span>DECISION / ATLAS</span>
              <span>PACE</span>
              <span>NEXT REVIEW</span>
              <span>LATEST</span>
              <span />
            </div>
            <ul
              tabIndex={0}
              aria-label="Followed companies, scroll for more rows"
            >
              {symbols.map((symbol) => {
                const row = quotes.data[symbol],
                  change = visibleMove(symbol, row?.quote),
                  signal = pace(symbol);
                const cached = state.research(symbol);
                const value = cached ? publishedAtlas(atlasV2(cached)) : null;
                const condition = notesBySymbol.get(symbol)?.condition;
                const evidence =
                  condition ||
                  signal?.changeCondition ||
                  signal?.reason ||
                  "Evidence unavailable. Open research to check coverage.";
                const review = notesBySymbol.get(symbol)?.reviewDate;
                return (
                  <li key={symbol}>
                    <Link
                      data-watch-company=""
                      prefetch={false}
                      className={decisionStyles.company}
                      href={researchLink(symbol, prefix)}
                    >
                      <SecurityLogo symbol={symbol} />
                      <span>
                        <b>{symbol}</b>
                        {row?.company?.name &&
                          row.company.name.trim().toUpperCase() !== symbol && (
                            <small>{row.company.name}</small>
                          )}
                      </span>
                    </Link>
                    <strong
                      data-watch-context=""
                      className={decisionStyles.posture}
                    >
                      {signal?.contextLabel ||
                        (state.paceScan.loading
                          ? "Checking evidence"
                          : "Reading unavailable")}
                      <Link
                        className="studio-atlas-link"
                        href={researchLink(symbol, prefix) + "?tab=Valuation"}
                        title={
                          value?.priceDate
                            ? "Model reference " +
                              (value.priceBasis === "settled-close"
                                ? "close "
                                : "quote ") +
                              value.priceDate
                            : "Open Atlas to establish dated model evidence"
                        }
                      >
                        Atlas{" "}
                        {value?.cases
                          ? amount(value.cases[1], value.currency)
                          : "—"}
                      </Link>
                    </strong>
                    <Link
                      data-watch-zone=""
                      prefetch={false}
                      className={decisionStyles.pace}
                      aria-label={`Open ${symbol} Pace`}
                      href={researchLink(symbol, prefix) + "?tab=Pace"}
                      title={signal?.reason}
                    >
                      <PaceBadge
                        signal={signal}
                        loading={state.paceScan.loading}
                      />
                    </Link>
                    <div
                      className={decisionStyles.evidence}
                      data-watch-evidence=""
                    >
                      {!symbol.includes("/") && (
                        <small
                          data-next-event={
                            nextDates.has(symbol) || !!calendar.error
                          }
                        >
                          {nextDates.has(symbol)
                            ? `Earnings · ${dateLabel(nextDates.get(symbol))}`
                            : calendar.loading
                              ? "Checking earnings…"
                              : calendar.error
                                ? "Earnings unavailable"
                                : "Next earnings unconfirmed"}
                        </small>
                      )}
                      {review && (
                        <small>
                          Review ·{" "}
                          <time dateTime={review}>{dateLabel(review)}</time>
                        </small>
                      )}
                      <button
                        className="auryn-inline-link"
                        type="button"
                        aria-expanded={expanded === symbol}
                        aria-controls={`watch-evidence-${symbol}`}
                        onClick={() =>
                          setExpanded(expanded === symbol ? null : symbol)
                        }
                      >
                        {expanded === symbol
                          ? "Hide condition"
                          : "View condition"}
                        <ChevronDown size={15} aria-hidden="true" />
                      </button>{" "}
                    </div>
                    <div
                      data-watch-price=""
                      data-magnitude={moveSize(symbol)}
                      className={decisionStyles.today}
                    >
                      <strong>
                        {amount(row?.quote?.price, row?.quote?.currency)}
                      </strong>
                      {change != null && (
                        <span
                          className={
                            change === 0
                              ? "muted"
                              : change < 0
                                ? "negative"
                                : "green"
                          }
                        >
                          {percent(change, true)}
                        </span>
                      )}
                      {change != null &&
                        Number.isFinite(change) &&
                        maxMove > 0 && (
                          <div
                            aria-hidden="true"
                            className={decisionStyles.changeScale}
                            title="Move relative to the largest absolute move on your list"
                          >
                            <i
                              style={{
                                width: (Math.abs(change) * 50) / maxMove + "%",
                                left: change < 0 ? undefined : "50%",
                                right: change < 0 ? "50%" : undefined,
                                background:
                                  change < 0 ? "var(--red)" : "var(--green)",
                              }}
                            />
                          </div>
                        )}
                      <small
                        title={[
                          customerText(row?.quote?.source),
                          row?.quote?.asOf ? quoteTime(row.quote.asOf) : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      >
                        {row?.quote?.asOf
                          ? quoteLabel(symbol, row.quote)
                          : quotes.loading
                            ? "Checking price…"
                            : "Price unavailable"}
                      </small>
                    </div>
                    <button
                      className="icon-button"
                      disabled={!!removing}
                      aria-label={`Remove ${symbol} from watchlist`}
                      onClick={() => remove(symbol)}
                    >
                      <Trash2 size={16} />
                    </button>
                    <div
                      className={decisionStyles.conditionRow}
                      hidden={expanded !== symbol}
                      id={`watch-evidence-${symbol}`}
                    >
                      <strong>
                        {symbol} ·{" "}
                        {condition ? "Your condition" : "Next condition"}
                      </strong>
                      {expanded === symbol && <p>{evidence}</p>}
                      <Link
                        className="auryn-inline-link"
                        href={researchLink(symbol, prefix) + "?tab=Pace"}
                      >
                        Review {symbol} Pace{" "}
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </Link>
                    </div>{" "}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <Empty
            title={
              all.length
                ? "No companies match your filter"
                : "Your next idea starts here"
            }
            icon={Bookmark}
            action={
              <button
                className="btn"
                onClick={() => {
                  if (all.length) {
                    clearFilters();
                  } else dialog.current?.showModal();
                }}
              >
                {all.length ? "Clear filters" : "Find a company"}
              </button>
            }
          >
            {all.length
              ? "Try another name or asset type."
              : "Follow a symbol to track prices and Pace."}
          </Empty>
        )}
        <details className={decisionStyles.reviewDetails}>
          <summary>Review priorities and risk context</summary>
          <DecisionAttention
            symbols={symbols}
            held={(workspace?.positions ?? [])
              .filter((p) => p.assetType !== "cash" && p.quantity > 0)
              .map((p) => p.symbol)}
            rows={state.paceScan.rows}
            allocations={state.model.allocations}
            concentrationLimit={accountPrefs.preferences.concentrationLimit}
            prefix={prefix}
            loading={state.paceScan.loading}
          />
        </details>
      </section>
      <SearchDialog dialog={dialog} />
    </section>
  );
}
function SearchDialog({
  dialog,
}: {
  dialog: React.RefObject<HTMLDialogElement | null>;
}) {
  return (
    <dialog
      className="search-dialog approved-workspace-dialog"
      ref={dialog}
      aria-labelledby="approved-search-title"
    >
      <div className="dialog-head">
        <h2 id="approved-search-title">Find a company to follow</h2>
        <button
          className="icon-button"
          aria-label="Close search"
          onClick={() => dialog.current?.close()}
        >
          <X size={20} />
        </button>
      </div>
      <p>Open its research, then choose Save to watchlist.</p>
      <Search autoFocus onNavigate={() => dialog.current?.close()} />
    </dialog>
  );
}
