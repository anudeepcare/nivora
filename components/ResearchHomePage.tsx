"use client";
import RecordTable from "./RecordTable";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import HomeMarketCards from "./HomeMarketCards";
import styles from "./ResearchHomePage.module.css";
import Search from "./Search";
import { useProduct } from "./Session";
import { Empty, Notice, SecurityLogo } from "./Ui";
import { useWorkspaceQuotes } from "./useWorkspaceQuotes";
import { observeResearchRail } from "@/lib/selection-navigation";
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
  const params = useSearchParams();
  const requestedView = params.get("view");
  const view = ["charts", "heatmap", "earnings", "investors"].includes(
    requestedView ?? "",
  )
    ? requestedView!
    : "companies";
  const [chartPage, setChartPage] = useState(0);
  const [format, setFormat] = useState("charts");
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const viewHasTitle =
    view === "heatmap" ||
    (!demo && (view === "earnings" || view === "investors"));
  const symbols = [
    ...new Set([
      ...(workspace?.watchlist.map((w) => w.symbol) ?? []),
      ...(workspace?.positions
        .filter((p) => p.assetType !== "cash" && p.quantity > 0)
        .map((p) => p.symbol) ?? []),
    ]),
  ];
  const page = Math.min(
    chartPage,
    Math.max(0, Math.ceil(symbols.length / 4) - 1),
  );
  return (
    <section
      className="approved-workspace studio-library"
      data-library-view={view}
    >
      {!viewHasTitle && (
        <Heading
          title="Research"
          subtitle=""
          actions={
            <Link className="btn" href={prefix + "/compare"}>
              Compare companies
            </Link>
          }
        />
      )}
      {view === "companies" ? (
        <div className="studio-search-lead">
          <Search large />
        </div>
      ) : null}
      <nav
        ref={observeResearchRail}
        data-research-nav="library"
        data-selection-navigation=""
        className="studio-tabs"
        aria-label="Research library views"
      >
        {[
          ["companies", "Your companies"],
          ["charts", "Chart lab"],
          ["heatmap", "Heatmap"],
          ["earnings", "Earnings calendar"],
          ["investors", "AURYN Investors"],
        ].map(([key, label]) => (
          <Link
            key={key}
            aria-current={view === key ? "page" : undefined}
            scroll={false}
            href={
              prefix + "/research" + (key === "companies" ? "" : "?view=" + key)
            }
          >
            {label}
          </Link>
        ))}
        {viewHasTitle && (
          <Link href={prefix + "/compare"}>Compare companies</Link>
        )}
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
          <GlobalEarningsCalendar pageTitle />
        )
      ) : view === "investors" ? (
        demo ? (
          <p>Reported manager research requires a connected account.</p>
        ) : (
          <InstitutionalActivists directoryOpen />
        )
      ) : (
        <>
          <div className={`studio-head ${styles.toolbar}`}>
            <div
              className="studio-tabs"
              role="group"
              aria-label="Saved companies display"
            >
              {["charts", "list"].map((item) => (
                <button
                  type="button"
                  key={item}
                  aria-pressed={format === item}
                  onClick={() => setFormat(item)}
                >
                  {item === "charts" ? "Price charts" : "All companies"}
                </button>
              ))}
            </div>
            {symbols.length > 4 && format !== "list" && (
              <div className="inline-actions" aria-label="Company chart pages">
                <button
                  className="btn"
                  disabled={page === 0}
                  onClick={() => setChartPage(page - 1)}
                >
                  Previous
                </button>
                <span aria-live="polite">
                  {page * 4 + 1}–{Math.min(symbols.length, page * 4 + 4)} of{" "}
                  {symbols.length}
                </span>
                <button
                  className="btn"
                  disabled={(page + 1) * 4 >= symbols.length}
                  onClick={() => setChartPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
          {format === "list" || !symbols.length ? (
            <SavedCompanyList
              symbols={symbols}
              quotes={quotes}
              prefix={prefix}
            />
          ) : (
            <HomeMarketCards
              symbols={symbols.slice(page * 4, page * 4 + 4)}
              total={symbols.length}
              research={Object.values(demo?.research ?? {})}
              prefix={prefix}
              quotes={quotes.data}
              context="research"
            />
          )}
        </>
      )}
    </section>
  );
}

function SavedCompanyList({
  symbols,
  quotes,
  prefix,
}: {
  symbols: string[];
  quotes: ReturnType<typeof useWorkspaceQuotes>;
  prefix: string;
}) {
  const [search, setSearch] = useState("");
  const filtered = symbols.filter((s) =>
    [s, quotes.data[s]?.company?.name].some((x) =>
      x?.toLowerCase().includes(search.toLowerCase()),
    ),
  );
  return (
    <section className={`studio-panel ${styles.list}`}>
      <header className="studio-head">
        <div>
          <h2>Saved companies</h2>
          <small role="status">
            {search && `${filtered.length} of `}
            {symbols.length} {symbols.length === 1 ? "company" : "companies"}
          </small>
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
          <RecordTable title="saved companies" sortOnly>
            <table className="studio-table" aria-label="Saved companies">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Latest price</th>
                  <th>Day change</th>
                  <th>Quote status</th>
                  <th>Timing</th>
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
                      <td className={styles.price}>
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
                      <td className={styles.status}>
                        {row?.quote
                          ? quoteLabel(symbol, row.quote)
                          : "Unavailable"}
                      </td>
                      <td>
                        <Link
                          className={styles.pace}
                          aria-label={`Pace for ${symbol}`}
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
          </RecordTable>
        </div>
      ) : (
        <Empty
          title={
            symbols.length ? "No matching companies" : "Find a company to begin"
          }
        >
          Search by name or ticker above.
        </Empty>
      )}
    </section>
  );
}
