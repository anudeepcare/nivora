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
import {
  ArrowLeft,
  ArrowLeftRight,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  UsersRound,
} from "lucide-react";
import { researchLink } from "@/lib/approved-workspace";
import { amount, percent, visibleMove, quoteLabel } from "@/lib/format";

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
      <div className={styles.intro}>
        <header className={styles.top}>
          {view === "companies" ? (
            <h1>Research</h1>
          ) : (
            <Link
              href={prefix + "/research"}
              aria-label="Back to your companies"
            >
              <ArrowLeft size={17} aria-hidden="true" /> Saved companies
            </Link>
          )}
          <Link href={prefix + "/compare"} aria-label="Compare companies">
            <ArrowLeftRight size={17} aria-hidden="true" /> Compare
          </Link>
        </header>
        {view === "companies" && <Search large />}
        <nav
          data-research-nav="library"
          className={styles.tools}
          aria-label="Research library views"
        >
          {(
            [
              ["charts", "Chart lab", "Chart lab", ChartNoAxesCombined],
              ["heatmap", "Heatmap", "Heatmap", LayoutGrid],
              ["earnings", "Earnings", "Earnings calendar", CalendarDays],
              ["investors", "Investors", "AURYN Investors", UsersRound],
            ] as const
          ).map(([key, label, name, Icon]) => (
            <Link
              key={key}
              aria-label={name}
              aria-current={view === key ? "page" : undefined}
              scroll={false}
              href={prefix + "/research?view=" + key}
            >
              <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {view !== "companies" && !viewHasTitle && (
        <h1 className={styles.subheading}>
          {view === "charts"
            ? "Research"
            : view === "earnings"
              ? "Earnings calendar"
              : "AURYN Investors"}
        </h1>
      )}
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
          <div className={styles.toolbar}>
            <div
              className={styles.mode}
              role="group"
              aria-label="Saved companies display"
            >
              {["charts", "list"].map((item) => (
                <button
                  type="button"
                  key={item}
                  aria-label={
                    item === "charts" ? "Price charts" : "All companies list"
                  }
                  aria-pressed={format === item}
                  onClick={() => setFormat(item)}
                >
                  {item === "charts" ? "Charts" : "List"}
                </button>
              ))}
            </div>
            {symbols.length > 4 && format !== "list" && (
              <div
                className={styles.pages}
                role="group"
                aria-label="Saved chart pages"
              >
                <button
                  type="button"
                  aria-label="Previous chart page"
                  disabled={page === 0}
                  onClick={() => setChartPage(page - 1)}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <span aria-live="polite">
                  {page * 4 + 1}–{Math.min(symbols.length, page * 4 + 4)} of{" "}
                  {symbols.length}
                </span>
                <button
                  type="button"
                  aria-label="Next chart page"
                  disabled={(page + 1) * 4 >= symbols.length}
                  onClick={() => setChartPage(page + 1)}
                >
                  <ChevronRight size={18} aria-hidden="true" />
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
