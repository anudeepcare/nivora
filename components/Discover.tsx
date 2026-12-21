"use client";
import plaidDiscovery from "./PlaidDiscovery.module.css";
import EvidenceDetails from "./EvidenceDetails";
import DiscoveryPlot from "./DiscoveryPlot";
import SentiSenseCoverage from "./SentiSenseCoverage";
import discoverStyles from "./DiscoverWorkspace.module.css";
import EodEventCalendar from "./EodEventCalendar";
import OpportunityMap from "./OpportunityMap";
import { MarketRadar } from "./MarketRadar";
import mapStyles from "./OpportunityMap.module.css";
import {
  emptyOpportunityFilters,
  matchesOpportunity,
  opportunityRow,
  type OpportunityFilters,
} from "@/lib/opportunity-map";
import { researchEdge } from "@/lib/edge-research";
import { verifiedResearch } from "@/lib/comparison";
import {
  sameProviderSymbol,
  providerSymbol,
  providerIdentity,
} from "@/lib/provider-symbol";
import type { pacePeriods } from "@/lib/pace-presentation";
import PaceHelp from "./PaceHelp";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search as SearchIcon, Save } from "lucide-react";
import { useProduct, useResource } from "./Session";
import { readResource } from "@/lib/resource-cache";
import { api } from "@/lib/client";
import { perspective } from "@/lib/analysis";
import { amount, dateLabel, percent } from "@/lib/format";
import type { Research } from "@/lib/types";
import { Empty, SecurityLogo, Notice, Help } from "./Ui";
function ScreenPace({
  readings,
}: {
  readings: ReturnType<typeof pacePeriods>;
}) {
  const current = readings.find((r) => r.key === "forming" && r.level != null);
  const last = readings.find((r) => r.key === "confirmed" && r.level != null);
  const reading = current ?? last;
  if (!reading) return <span>Insufficient price history</span>;
  return (
    <div className={discoverStyles.zone}>
      <b>
        {reading.code} · {reading.name}
      </b>
      <small className="block">
        {current ? "Forming" : "Last completed"}
        {reading.date && ` · ${dateLabel(reading.date)}`}
      </small>
    </div>
  );
}
export default function Discover({ embedded = false }: { embedded?: boolean }) {
  const { workspace, demo, cache } = useProduct(),
    prefix = demo && demo.routePrefix !== "" ? "/preview" : "",
    [draft, setDraft] = useState(""),
    [mapOpen, setMapOpen] = useState(false),
    [radarOpen, setRadarOpen] = useState(false),
    [rows, setRows] = useState<Research[]>([]),
    [filter, setFilter] = useState("all"),
    [criteria, setCriteria] = useState<OpportunityFilters>(
      emptyOpportunityFilters,
    ),
    [requested, setRequested] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [coverage, setCoverage] = useState({ requested: 0, returned: 0 });
  const preview = useMemo(() => (demo ? { documents: [] } : undefined), [demo]),
    saved = useResource<{
      documents: {
        key: string;
        body: {
          name: string;
          symbols: string[];
          filter: string;
          criteria?: OpportunityFilters;
        };
      }[];
    }>("documents?kind=view", preview);
  const universe = [
    ...new Set([
      ...(workspace?.watchlist.map((w) => w.symbol) || []),
      ...(workspace?.positions
        .filter((p) => p.assetType !== "cash")
        .map((p) => p.symbol) || []),
    ]),
  ].slice(0, 12);
  const typed = draft.split(/[ ,]+/).filter(Boolean);
  function changeDraft(next: string) {
    setDraft(next);
    setMessage("");
    if (requested.length) {
      setRows([]);
      setCoverage({ requested: 0, returned: 0 });
      setRequested([]);
    }
  }
  async function scan(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const symbols = draft.trim()
        ? [
            ...new Map(
              typed.map((s) => [
                providerIdentity(providerSymbol(s)),
                providerSymbol(s),
              ]),
            ).values(),
          ]
        : universe;
      if (!symbols.length || symbols.length > 12)
        throw Error("Choose between one and twelve companies.");
      const result: Research[] = [],
        failed: string[] = [];
      for (let i = 0; i < symbols.length; i += 3) {
        const batch = await Promise.allSettled(
          symbols
            .slice(i, i + 3)
            .map((s) =>
              demo
                ? Promise.resolve(demo.research[s])
                : readResource<Research>(
                    cache,
                    `research/${encodeURIComponent(s.replace("/", "-"))}`,
                    300000,
                    () =>
                      api<Research>(
                        `research/${encodeURIComponent(s.replace("/", "-"))}`,
                      ),
                  ),
            ),
        );
        batch.forEach((v, j) => {
          if (
            v.status === "fulfilled" &&
            verifiedResearch(v.value, symbols[i + j])
          )
            result.push(v.value);
          else failed.push(symbols[i + j]);
        });
      }
      setRows(result);
      setRequested(symbols);
      setCoverage({ requested: symbols.length, returned: result.length });
      if (failed.length)
        setMessage(
          `Could not verify ${failed.join(", ")}. Other results are ready; check the ticker or try again.`,
        );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Scan failed.");
    } finally {
      setBusy(false);
    }
  }
  const analyses = useMemo(
    () =>
      rows.map((r) => ({
        r,
        opportunity: opportunityRow(
          r,
          demo ? Date.parse(r.retrievedAt) : Date.now(),
        ),
        p: perspective(r),
        edge: researchEdge(
          r,
          !!workspace?.positions.some(
            (p) =>
              sameProviderSymbol(p.symbol, r.company.symbol) && p.quantity > 0,
          ),
          demo ? Date.parse(r.retrievedAt) : Date.now(),
        ),
      })),
    [rows, workspace?.positions, demo],
  );
  const values = useMemo(
    () =>
      analyses.filter(
        ({ p, opportunity }) =>
          matchesOpportunity(opportunity, criteria) &&
          (filter === "all" ||
            (filter === "cash" && p.last?.fcf != null && p.last.fcf > 0) ||
            (filter === "trend" && p.tech.trend === "Constructive") ||
            (filter === "zone" &&
              p.dca.confirmed &&
              p.dca.confirmed.multiplier >= 2)),
      ),
    [analyses, filter, criteria],
  );
  async function save() {
    try {
      if (demo) throw Error("Saving a screen requires your signed-in account.");
      await api("documents", {
        kind: "view",
        key: "discovery",
        body: {
          name: "My research screen",
          symbols: rows.map((r) => r.company.symbol),
          filter,
          criteria,
        },
      });
      saved.refresh();
      setMessage("Screen saved.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Save failed.");
    }
  }
  return (
    <section
      className={`discover-workspace ${!embedded ? plaidDiscovery.discovery : ""} ${embedded ? discoverStyles.embedded : discoverStyles.workspace}`}
    >
      {!embedded && (
        <header
          className={discoverStyles.hero}
          data-reading-heading=""
          data-plaid-tone="blue"
        >
          <h1>Screener</h1>
          <p>Compare growth, cash flow and Pace.</p>
        </header>
      )}
      <div
        className={embedded ? discoverStyles.embedded : discoverStyles.layout}
        data-plaid-layout="discovery"
      >
        <div
          className={discoverStyles.desk}
          data-plaid-block="results"
          data-atlas="screen"
        >
          <header data-screen-heading="">
            <h2>Choose companies</h2>
            <span>Up to 12 symbols</span>
          </header>
          {saved.data?.documents.length ? (
            <div className="source-line">
              Saved screens:{" "}
              {saved.data.documents.map((v) => (
                <button
                  className="text-button"
                  disabled={busy}
                  key={v.key}
                  onClick={() => {
                    setDraft(v.body.symbols.join(", "));
                    setFilter(v.body.filter || "all");
                    setRows([]);
                    setRequested([]);
                    setCoverage({ requested: 0, returned: 0 });
                    setCriteria(v.body.criteria ?? emptyOpportunityFilters);
                    setMessage(
                      "Saved criteria loaded. Screen companies to refresh the evidence.",
                    );
                  }}
                >
                  {v.body.name}
                </button>
              ))}
            </div>
          ) : null}
          <form className="compare-search" onSubmit={scan}>
            <input
              value={draft}
              disabled={busy}
              onChange={(e) => changeDraft(e.target.value.toUpperCase())}
              aria-label="Screen symbols"
              placeholder={
                universe.length
                  ? `Use your ${universe.length} saved companies, or enter tickers`
                  : "Enter up to 12 tickers, separated by commas"
              }
            />
            <button className="button primary" disabled={busy}>
              <SearchIcon size={16} />
              {busy ? "Reviewing sources…" : "Screen companies"}
            </button>
          </form>
          {universe.length > 0 && (
            <div
              data-saved-picks=""
              role="group"
              aria-label="Choose from saved companies"
            >
              <span>Saved</span>
              {universe.map((symbol) => {
                const picked = typed.some((ticker) =>
                  sameProviderSymbol(ticker, symbol),
                );
                return (
                  <button
                    key={symbol}
                    type="button"
                    aria-pressed={picked}
                    disabled={busy || (!picked && typed.length >= 12)}
                    onClick={() =>
                      changeDraft(
                        (picked
                          ? typed.filter(
                              (ticker) => !sameProviderSymbol(ticker, symbol),
                            )
                          : [...typed, symbol]
                        ).join(", "),
                      )
                    }
                  >
                    {symbol}
                  </button>
                );
              })}
              {!typed.length && (
                <small>Leave blank to screen all {universe.length}.</small>
              )}
            </div>
          )}
          <details className={discoverStyles.filterPanel}>
            <summary>Filters &amp; saved screen</summary>
            <div className="analyst-controls discover-controls">
              <div className={mapStyles.filters}>
                <label>
                  Sector
                  <select
                    value={criteria.sector}
                    onChange={(e) => {
                      setFilter("all");
                      setCriteria({ ...criteria, sector: e.target.value });
                    }}
                  >
                    <option value="all">All sectors</option>
                    {[
                      ...new Set(
                        analyses.map(({ opportunity }) => opportunity.sector),
                      ),
                    ]
                      .sort()
                      .map((sector) => (
                        <option key={sector}>{sector}</option>
                      ))}
                  </select>
                </label>
                <label>
                  Pace level
                  <select
                    value={criteria.pace}
                    onChange={(e) => {
                      setFilter("all");
                      setCriteria({ ...criteria, pace: e.target.value });
                    }}
                  >
                    <option value="all">All Pace readings</option>
                    {["P0", "P1", "P2", "P3", "P4"].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                    <option value="unavailable">Reading unavailable</option>
                  </select>
                </label>
                <label>
                  Business evidence
                  <select
                    value={criteria.quality}
                    onChange={(e) => {
                      setFilter("all");
                      setCriteria({ ...criteria, quality: e.target.value });
                    }}
                  >
                    <option value="all">All business evidence</option>
                    <option value="cash">Positive free cash flow</option>
                    <option value="growth">Positive revenue growth</option>
                    <option value="profit">Positive operating income</option>
                  </select>
                </label>
                <button
                  className="button"
                  type="button"
                  onClick={() => {
                    setCriteria(emptyOpportunityFilters);
                    setFilter("all");
                  }}
                >
                  Reset filters
                </button>
                <button
                  className="button"
                  disabled={busy || !rows.length}
                  onClick={save}
                >
                  <Save size={16} />
                  Save screen
                </button>
              </div>
            </div>
          </details>
          {!!coverage.requested && (
            <div className={discoverStyles.summary}>
              <span role="status">
                {coverage.returned} of {coverage.requested} verified
                {values.length !== coverage.returned &&
                  ` · ${values.length} matching filters`}
              </span>
              <PaceHelp />
            </div>
          )}
          {message && <Notice>{message}</Notice>}
          {values.length ? (
            <div
              className={`table-scroll ${discoverStyles.results}`}
              role="region"
              aria-label="Discovery results, scroll for more rows and columns"
              tabIndex={0}
            >
              <table role="table" aria-label="Company comparisons">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">
                      Company
                    </th>
                    <th scope="col" role="columnheader">
                      AURYN View
                    </th>
                    <th scope="col" role="columnheader">
                      Cash after capex
                    </th>
                    <th scope="col" role="columnheader">
                      Revenue growth
                    </th>
                    <th scope="col" role="columnheader">
                      Trend
                    </th>
                    <th scope="col" role="columnheader">
                      AURYN Pace
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {values.map(({ r, p, edge }) => (
                    <tr role="row" key={r.company.symbol}>
                      <td role="cell">
                        <Link
                          className="investment-identity"
                          prefetch={false}
                          href={`${prefix}/research/${encodeURIComponent(r.company.symbol.replace("/", "-"))}`}
                        >
                          <SecurityLogo symbol={r.company.symbol} />
                          <span>
                            <b>{r.company.symbol}</b>
                            <small>{r.company.name}</small>
                          </span>
                        </Link>
                      </td>
                      <td role="cell">
                        <strong
                          className={
                            edge.tone === "risk"
                              ? "red"
                              : edge.tone === "positive"
                                ? "green"
                                : ""
                          }
                        >
                          {edge.decision.context?.title ??
                            edge.pacePresentation.actionLabel}
                        </strong>
                        <small className="block">
                          {edge.decision.contextLabel}
                        </small>
                        <EvidenceDetails
                          summary="See evidence"
                          reason={edge.reason}
                          entry={edge.decision.actionLabels.entry}
                          holding={edge.decision.actionLabels.holding}
                        />
                      </td>
                      <td role="cell" data-label="Cash after capex">
                        {amount(p.last?.fcf, p.last?.currency, true)}
                        <small className="block">
                          {p.periodBasis} ·{" "}
                          {p.last?.end ?? "Period unavailable"}
                        </small>
                      </td>
                      <td role="cell" data-label="Revenue growth">
                        {percent(p.growth)}
                      </td>
                      <td role="cell" data-label="Trend">
                        {p.tech.trend}
                      </td>
                      <td role="cell" data-label="Pace">
                        <ScreenPace readings={edge.pacePeriods} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : requested.length > 0 ? (
            <Empty
              title={
                rows.length
                  ? "No companies match this filter"
                  : "Choose companies to screen"
              }
            >
              {rows.length
                ? "Try a different sector, Pace zone or business measure. Missing evidence never counts as a match."
                : "Scan up to twelve companies from your watchlist, holdings or tickers."}
              {rows.length > 0 && (
                <button
                  className="text-button"
                  onClick={() => {
                    setCriteria(emptyOpportunityFilters);
                    setFilter("all");
                  }}
                >
                  Reset filters
                </button>
              )}{" "}
              A filter match is a research lead, not a recommendation.
            </Empty>
          ) : null}
          {(values.length > 0 || !requested.length) && (
            <DiscoveryPlot
              prefix={prefix}
              rows={values.map(({ r, p, opportunity }) => ({
                symbol: r.company.symbol,
                growth: p.growth,
                cash: p.last?.fcf ?? null,
                revenue: p.last?.revenue ?? null,
                pace: opportunity.pace,
              }))}
            />
          )}
          {!!requested.length && (
            <details
              className={discoverStyles.optionalContext}
              onToggle={(e) => setMapOpen(e.currentTarget.open)}
            >
              <summary>Sector map &amp; relative opportunities</summary>
              {mapOpen && (
                <OpportunityMap
                  research={rows}
                  requested={requested}
                  prefix={prefix}
                  demo={!!demo}
                  onSector={(sector) => {
                    setFilter("all");
                    setCriteria({ ...criteria, sector });
                  }}
                />
              )}
            </details>
          )}
          {rows.length > 0 && (
            <details
              className={discoverStyles.optionalContext}
              onToggle={(e) => setRadarOpen(e.currentTarget.open)}
            >
              <summary>Breadth & rotation · loaded companies</summary>
              {radarOpen && <MarketRadar research={rows} />}
            </details>
          )}
        </div>
        {!embedded && (
          <aside
            className={discoverStyles.context}
            aria-label="Discovery sources"
          >
            <SentiSenseCoverage preview={!!demo} />
            <EodEventCalendar preview={!!demo} />
            <div className={discoverStyles.note}>
              <span>RESEARCH, NOT RANKINGS</span>
              <p>
                Compare business evidence and price context. A filter match is a
                lead to investigate, not a buy recommendation.
              </p>
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}
