"use client";
import cockpit from "./ReferenceCockpit.module.css";
import HomeMarketCards from "./HomeMarketCards";

import { useState } from "react";
import homeStyles from "./HomeWorkspace.module.css";
import Search from "./Search";
import { useProduct } from "./Session";
import { Empty, Notice } from "./Ui";
import { useWorkspaceQuotes } from "./useWorkspaceQuotes";

import { Heading } from "./WorkspaceShared";
export function ResearchHome() {
  const { workspace, workspaceError, demo } = useProduct(),
    quotes = useWorkspaceQuotes();
  const [destination, setDestination] = useState<
    "Snapshot" | "Pace" | "Technicals"
  >("Snapshot");
  const [page, setPage] = useState(0);
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const symbols = [
    ...new Set([
      ...(workspace?.watchlist.map((w) => w.symbol) ?? []),
      ...(workspace?.positions
        .filter((p) => p.assetType !== "cash")
        .map((p) => p.symbol) ?? []),
    ]),
  ];
  const pageCount = Math.max(1, Math.ceil(symbols.length / 4));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleSymbols = symbols.slice(currentPage * 4, currentPage * 4 + 4);
  return (
    <section
      className={`approved-workspace approved-research-home ${homeStyles.research} ${cockpit.library}`}
    >
      <div className="research-discovery-heading">
        <Heading
          title="Research"
          subtitle="Find a company or return to one you follow."
        />
        <section className="card approved-research-search">
          <h2>Find a company</h2>
          <Search large />
        </section>
      </div>
      {workspaceError && <Notice error>{workspaceError}</Notice>}
      {quotes.error && <p className="approved-data-note">{quotes.error}</p>}
      {symbols.length ? (
        <>
          <div data-atlas="library">
            <div className="open-company-in">
              <span>Open saved companies in</span>
              <div role="group" aria-label="Research destination">
                {(["Snapshot", "Pace", "Technicals"] as const).map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={destination === name}
                    onClick={() => setDestination(name)}
                  >
                    {name === "Snapshot" ? "Atlas" : name}
                  </button>
                ))}
              </div>
            </div>
            <HomeMarketCards
              destination={destination}
              symbols={visibleSymbols}
              quotes={quotes.data}
              research={[]}
              prefix={prefix}
              context="research"
              total={symbols.length}
            />
          </div>
          {pageCount > 1 && (
            <>
              <section
                className={cockpit.symbolIndex}
                aria-label="Jump to saved company"
              >
                <h3>Jump to a chart</h3>
                <div>
                  {symbols.map((symbol, index) => {
                    const quote = quotes.data?.[symbol]?.quote;
                    const move = quote?.changePct;
                    return (
                      <button
                        type="button"
                        key={symbol}
                        aria-pressed={visibleSymbols.includes(symbol)}
                        onClick={() => {
                          setPage(Math.floor(index / 4));
                          requestAnimationFrame(() => {
                            const card = document.querySelector<HTMLElement>(
                              '[data-trend-layout="regular"] [data-trend-symbol="' +
                                CSS.escape(symbol) +
                                '"]',
                            );
                            card?.scrollIntoView({ block: "center" });
                            card
                              ?.querySelector<HTMLElement>("a")
                              ?.focus({ preventScroll: true });
                          });
                        }}
                      >
                        <b>{symbol}</b>
                        {move != null &&
                          Number.isFinite(move) &&
                          !quote?.stale && (
                            <span>
                              {move > 0 ? "+" : ""}
                              {move.toFixed(1)}%
                            </span>
                          )}
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}
          {pageCount > 1 && (
            <nav
              className={homeStyles.researchPaging}
              aria-label="Saved company pages"
            >
              <button
                type="button"
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage === 0}
              >
                Previous
              </button>
              <span aria-live="polite">
                {currentPage * 4 + 1}–
                {Math.min((currentPage + 1) * 4, symbols.length)} of{" "}
                {symbols.length}
              </span>
              <button
                type="button"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage + 1 >= pageCount}
              >
                Next
              </button>
            </nav>
          )}
        </>
      ) : (
        <section className="card">
          <Empty title="Start with a company you care about">
            Search above. Save a company to keep its business, price and
            evidence within reach.
          </Empty>
        </section>
      )}
    </section>
  );
}
