"use client";
import { openResearch } from "./ResearchOpening";
import searchStyles from "./Search.module.css";
import { trackAnalytics } from "@/lib/analytics-policy";
import { useId, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search as SearchIcon, ArrowUpRight, X } from "lucide-react";
import { api } from "@/lib/client";
import { quickSearch, recentCompanies } from "@/lib/quick-search";
import { readResource } from "@/lib/resource-cache";
import type { Company } from "@/lib/types";
import {
  searchSelection,
  searchRequestKey,
  searchListScrollTop,
  searchListingKey,
  searchHighlightIndex,
} from "@/lib/search-selection";
import { useProduct } from "./Session";
import { SecurityLogo } from "./Ui";
export default function Search({
  large = false,
  autoFocus = false,
  onNavigate,
  onSelect,
}: {
  large?: boolean;
  autoFocus?: boolean;
  onNavigate?: () => void;
  onSelect?: (symbol: string) => void;
}) {
  const listId = useId();
  const { demo, workspace, cache } = useProduct(),
    router = useRouter(),
    box = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    lastEdit = useRef(-Infinity),
    [query, setQuery] = useState(""),
    [results, setResults] = useState<Company[]>([]),
    [open, setOpen] = useState(false),
    [selectedKey, setSelectedKey] = useState<string | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const showResults = open && query.trim().length > 0;
  const typed = query.trim().toUpperCase();
  const near =
    !loading && !error && !results.length && /^[A-Z]{3,6}$/.test(typed)
      ? [
          ...new Set([
            ...(workspace?.watchlist ?? []).map((item) => item.symbol),
            ...(workspace?.positions ?? []).map((item) => item.symbol),
            ...Object.keys(demo?.research ?? {}),
          ]),
        ]
          .filter(
            (symbol) =>
              symbol.length === typed.length &&
              [...symbol].filter((letter, i) => letter !== typed[i]).length ===
                1,
          )
          .slice(0, 3)
      : [];
  const selected = searchHighlightIndex(results, selectedKey);
  const viewed = autoFocus ? recentCompanies(cache) : [];
  const saved = [
    ...new Set([
      ...(workspace?.watchlist.map((x) => x.symbol) ?? []),
      ...(workspace?.positions
        .filter((x) => x.assetType !== "cash")
        .map((x) => x.symbol) ?? []),
    ]),
  ]
    .filter((ticker) => !viewed.some((c) => c.symbol === ticker))
    .slice(0, 6 - viewed.length);
  useEffect(() => {
    if (!showResults || selected < 0) return;
    const item = document.getElementById(`${listId}-${selected}`);
    const list = document.getElementById(listId);
    if (!item || !list) return;
    const container = list.getBoundingClientRect(),
      target = item.getBoundingClientRect();
    list.scrollTop = searchListScrollTop(
      list.scrollTop,
      container.top,
      container.bottom,
      target.top,
      target.bottom,
    );
  }, [showResults, selected, listId]);
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (dialog && !dialog.open) return;
      const target = e.target as Node;
      if (
        !box.current?.contains(target) &&
        !box.current?.closest("dialog")?.contains(target)
      )
        setOpen(false);
    };
    const dialog = box.current?.closest("dialog");
    const reset = () => {
      setOpen(false);
      setQuery("");
      setSelectedKey(null);
    };
    dialog?.addEventListener("close", reset);
    document.addEventListener("pointerdown", close);
    return () => {
      dialog?.removeEventListener("close", reset);
      document.removeEventListener("pointerdown", close);
    };
  }, []);
  useEffect(() => {
    setSelectedKey(null);
    setError("");
    if (!showResults) {
      setResults([]);
      setLoading(false);
      return;
    }
    let active = true;
    const started = performance.now();
    // Coalesce active typing, while responding promptly to a pasted name or ticker.
    const delay =
      query.trim().length < 3
        ? 170
        : started - lastEdit.current < 110
          ? 110
          : 35;
    lastEdit.current = started;
    const requestKey = searchRequestKey(query);
    const cached = !demo ? cache.get(requestKey) : null;
    const fresh = cached && Date.now() - cached.at < 300000;
    const local = demo || fresh ? [] : quickSearch(query, cache);
    setResults(
      fresh ? (cached.value as { results: Company[] }).results : local,
    );
    setLoading(!fresh && !demo);
    const load = async () => {
      try {
        const rows = demo
          ? Object.values(demo.research)
              .map((r) => r.company)
              .filter((c) =>
                (c.symbol + " " + c.name)
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
          : (
              await readResource<{ results: Company[] }>(
                cache,
                requestKey,
                300000,
                () => api<{ results: Company[] }>(requestKey),
              )
            ).results;
        if (active) {
          if (!demo)
            trackAnalytics("search_result", {
              outcome: rows.length ? "success" : "empty",
              duration: performance.now() - started,
            });
          setResults(rows);
          setError("");
        }
      } catch (e) {
        if (active) {
          if (!demo)
            trackAnalytics("search_result", {
              outcome: "error",
              duration: performance.now() - started,
            });
          setResults(local);
          setError(e instanceof Error ? e.message : "Search unavailable");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    const timer = fresh || demo ? null : setTimeout(load, delay);
    if (timer == null) void load();
    return () => {
      active = false;
      if (timer != null) clearTimeout(timer);
    };
  }, [query, demo, cache, showResults]);
  const go = (symbol: string) => {
    if (!demo) trackAnalytics("search_select");
    setOpen(false);
    setQuery("");
    onNavigate?.();
    if (onSelect) {
      onSelect(symbol);
      return;
    }
    if (!demo) openResearch(cache, symbol);
    router.push(
      `${prefix}/research/${encodeURIComponent(symbol.replace("/", "-"))}`,
    );
  };
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedKey !== null && selected < 0) {
      setError(
        "That result changed. Choose a company from the refreshed list.",
      );
      setOpen(true);
      return;
    }
    try {
      go(searchSelection(query, results, selected));
    } catch {
      setError("Choose a company below or enter its ticker.");
      setOpen(true);
    }
  }
  return (
    <div
      ref={box}
      className={`search ${searchStyles.search} ${large ? "large" : ""}`}
      onBlur={(e) => {
        if (
          !e.currentTarget.contains(e.relatedTarget) &&
          !e.currentTarget.closest("dialog")?.contains(e.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <form
        className="search-box"
        onSubmit={submit}
        onClick={(event) => {
          if (!(event.target as Element).closest("button, input")) {
            input.current?.focus({ preventScroll: true });
          }
        }}
      >
        <SearchIcon size={19} aria-hidden="true" />
        <input
          ref={input}
          autoFocus={autoFocus}
          type="search"
          aria-label="Search companies or tickers"
          role="combobox"
          aria-expanded={showResults}
          aria-controls={showResults ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            showResults && selected >= 0 ? `${listId}-${selected}` : undefined
          }
          placeholder="Company, ticker or crypto"
          autoComplete="off"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setSelectedKey(null);
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              box.current?.closest("dialog")?.close();
              setOpen(false);
              setSelectedKey(null);
              return;
            }
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSelectedKey((key) => {
                const index = Math.min(
                  results.length - 1,
                  searchHighlightIndex(results, key) + 1,
                );
                return results[index] ? searchListingKey(results[index]) : null;
              });
              setOpen(true);
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setSelectedKey((key) => {
                const index = searchHighlightIndex(results, key) - 1;
                return results[index] ? searchListingKey(results[index]) : null;
              });
            }
          }}
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setSelectedKey(null);
              setQuery("");
              setOpen(false);
              input.current?.focus({ preventScroll: true });
            }}
          >
            <X size={17} />
          </button>
        ) : (
          <kbd aria-hidden="true">{autoFocus ? "Esc" : "⌘ K"}</kbd>
        )}
      </form>
      {autoFocus &&
        !query.trim() &&
        (saved.length > 0 || viewed.length > 0) && (
          <section
            className="search-suggestions"
            aria-label="Saved instruments"
          >
            {viewed.length > 0 && <h3>Recently viewed</h3>}
            {viewed.map((c) => (
              <button key={c.symbol} type="button" onClick={() => go(c.symbol)}>
                <SecurityLogo symbol={c.symbol} size={38} />
                <span>
                  <b>{c.name || c.symbol}</b>
                  <small>{c.symbol}</small>
                </span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </button>
            ))}
            {saved.length > 0 && <h3>Your saved instruments</h3>}
            {saved.map((symbol) => {
              const quote = cache?.get("quote:" + symbol)?.value as
                | { company?: Company }
                | undefined;
              return (
                <button key={symbol} type="button" onClick={() => go(symbol)}>
                  <SecurityLogo symbol={symbol} size={38} />
                  <span>
                    <b>{quote?.company?.name || symbol}</b>
                    <small>
                      {quote?.company?.name && quote.company.name !== symbol
                        ? symbol + " · "
                        : ""}
                      {symbol.includes("/") ? "Crypto pair" : "Saved company"}
                    </small>
                  </span>
                  <ArrowUpRight size={17} />
                </button>
              );
            })}
          </section>
        )}
      {showResults && (
        <div
          className="search-results"
          id={listId}
          role="listbox"
          aria-label="Companies"
        >
          {loading && !results.length && <p role="status">Searching…</p>}
          {results.map((c, i) => (
            <button
              type="button"
              role="option"
              tabIndex={-1}
              id={`${listId}-${i}`}
              aria-selected={selected === i}
              className={selected === i ? "selected" : ""}
              key={`${c.symbol}:${c.exchange}`}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => go(c.symbol)}
            >
              <SecurityLogo symbol={c.symbol} size={34} />
              <span>
                <b>{c.name}</b>
                <small>
                  {c.symbol} · {c.exchange}
                </small>
              </span>
              <ArrowUpRight size={16} />
            </button>
          ))}
          {error && <p>{error}</p>}
          {near.map((symbol) => (
            <button
              type="button"
              key={symbol}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => go(symbol)}
            >
              <SecurityLogo symbol={symbol} size={34} />
              <span>
                Did you mean <b>{symbol}</b>?
              </span>
            </button>
          ))}
          {!loading && !results.length && !near.length && (
            <p>
              {error
                ? "Search is temporarily unavailable. You can still open an exact ticker below."
                : "No matching US listing or USD crypto pair returned."}
            </p>
          )}
          {/^[A-Za-z0-9][A-Za-z0-9.-]{0,14}(\/[A-Za-z]{3,5})?$/.test(
            query.trim(),
          ) &&
            !results.some(
              (c) => c.symbol.toUpperCase() === query.trim().toUpperCase(),
            ) && (
              <button
                type="button"
                tabIndex={-1}
                className="search-direct"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => go(searchSelection(query, []))}
              >
                <SearchIcon size={17} />
                <span>
                  <b>Open {query.trim().toUpperCase()}</b>
                  <small>Look up this exact ticker</small>
                </span>
                <ArrowUpRight size={16} />
              </button>
            )}
        </div>
      )}
    </div>
  );
}
