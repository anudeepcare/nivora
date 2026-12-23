"use client";
import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import Search from "./Search";
import { useProduct } from "./Session";
import { Empty, Notice, SecurityLogo } from "./Ui";
import { useWorkspaceQuotes } from "./useWorkspaceQuotes";
import { researchLink } from "@/lib/approved-workspace";
import { amount, percent, visibleMove, quoteLabel } from "@/lib/format";
import { Heading } from "./WorkspaceShared";
const StudioChartLab = dynamic(() => import("./StudioChartLab"));
const StudioHeatmap = dynamic(() => import("./StudioHeatmap"));
const GlobalEarningsCalendar = dynamic(
  () => import("./GlobalEarningsCalendar"),
);
const InstitutionalActivists = dynamic(
  () => import("./InstitutionalActivists"),
);
export function ResearchHome() {
  const { workspace, workspaceError, demo } = useProduct(),
    quotes = useWorkspaceQuotes();
  const [view, setView] = useState("companies");
  const [search, setSearch] = useState("");
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const symbols = [
    ...new Set([
      ...(workspace?.watchlist.map((w) => w.symbol) ?? []),
      ...(workspace?.positions
        .filter((p) => p.assetType !== "cash" && p.quantity > 0)
        .map((p) => p.symbol) ?? []),
    ]),
  ];
  const filtered = symbols.filter((s) =>
    [s, quotes.data[s]?.company?.name].some((x) =>
      x?.toLowerCase().includes(search.toLowerCase()),
    ),
  );
  return (
    <section className="approved-workspace studio-library">
      <Heading
        title="Research"
        subtitle="Find a business and put its price in perspective."
        actions={
          <Link className="btn" href={prefix + "/compare"}>
            Compare companies
          </Link>
        }
      />
      <div className="studio-search-lead">
        <div>
          <h2>Explore a company</h2>
          <p>Company fundamentals, forecasts, Atlas and Pace in one place.</p>
        </div>
        <Search large />
      </div>
      <nav className="studio-tabs" aria-label="Research library views">
        {[
          ["companies", "Your companies"],
          ["charts", "Chart lab"],
          ["heatmap", "Heatmap"],
          ["earnings", "Earnings calendar"],
          ["investors", "Super Investors"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={view === key}
            onClick={() => setView(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {workspaceError && <Notice error>{workspaceError}</Notice>}
      {view === "charts" ? (
        <StudioChartLab />
      ) : view === "heatmap" ? (
        <StudioHeatmap />
      ) : view === "earnings" ? (
        demo ? (
          <p>Market-wide calendar requires a connected account.</p>
        ) : (
          <GlobalEarningsCalendar />
        )
      ) : view === "investors" ? (
        demo ? (
          <p>Reported manager research requires a connected account.</p>
        ) : (
          <section className="studio-panel">
            <h2>Super Investors</h2>
            <p>Quarterly reported holdings, not live trade activity.</p>
            <InstitutionalActivists directoryOpen />
          </section>
        )
      ) : (
        <section className="studio-panel">
          <header className="studio-head">
            <div>
              <h2>Following & holdings</h2>
              <small>{symbols.length} companies</small>
            </div>
            <input
              aria-label="Filter saved companies"
              value={search}
              placeholder="Filter companies"
              onChange={(e) => setSearch(e.target.value)}
            />
          </header>
          {quotes.error && <p role="status">{quotes.error}</p>}
          {filtered.length ? (
            <div className="studio-table-wrap">
              <table className="studio-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Latest price</th>
                    <th>Day change</th>
                    <th>Quote status</th>
                    <th>Open</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((symbol) => {
                    const row = quotes.data[symbol];
                    const change = visibleMove(symbol, row?.quote);
                    return (
                      <tr key={symbol}>
                        <th scope="row">
                          <Link
                            className="studio-company-link"
                            href={researchLink(symbol, prefix)}
                          >
                            <SecurityLogo symbol={symbol} size={28} />
                            <span>
                              <b>{symbol}</b>
                              <small>{row?.company?.name}</small>
                            </span>
                          </Link>
                        </th>
                        <td>
                          {amount(row?.quote?.price, row?.quote?.currency)}
                        </td>
                        <td
                          data-move={
                            change == null || change === 0
                              ? "flat"
                              : change > 0
                                ? "up"
                                : "down"
                          }
                        >
                          {percent(change, true)}
                        </td>
                        <td>
                          {row?.quote
                            ? quoteLabel(symbol, row.quote)
                            : "Unavailable"}
                        </td>
                        <td>
                          <Link
                            href={researchLink(symbol, prefix) + "?tab=Pace"}
                          >
                            Pace
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title={
                symbols.length
                  ? "No matching companies"
                  : "Find a company to begin"
              }
            >
              Search by name or ticker above.
            </Empty>
          )}
        </section>
      )}
    </section>
  );
}
