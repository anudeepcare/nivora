"use client";
import lensStyles from "./LocalInsight.module.css";
import PortfolioLens from "./PortfolioLens";
import HoldingImpact from "./HoldingImpact";
import AllocationDial from "./AllocationDial";
import DecisionAttention from "./DecisionAttention";
import { useWorkspacePreferences } from "./WorkspacePreferences";
import dynamic from "next/dynamic";
import composition from "./PortfolioComposition.module.css";
import reference from "./PortfolioReference.module.css";
import portfolioStyles from "./PortfolioWorkspace.module.css";
import { PaceBadge } from "./WorkspacePace";
import workspaceVisuals from "./WorkspaceVisuals.module.css";

import { researchLink } from "@/lib/approved-workspace";
import { amount, percent, quoteTime, quoteLabel } from "@/lib/format";
import { earningsEventState, marketDay } from "@/lib/home-feed";
import { groupedLedgerRows, ledgerHoldingKey } from "@/lib/portfolio-ledger";
import type { Position } from "@/lib/types";
import {
  ArrowUpRight,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search as SearchIcon,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";

import { useRef, useState } from "react";
import { FeatureGate } from "./Access";
import TaxLotScenario from "./TaxLotScenario";
import AccountBalances from "./AccountBalances";
import ApprovedPortfolioChart from "./ApprovedPortfolioChart";
import { PositionEditor } from "./ApprovedWorkspaceForms";
const AccountHistory = dynamic(() => import("./AccountHistory"), {
  loading: () => null,
});
const PortfolioCharts = dynamic(() => import("./PortfolioCharts"), {
  loading: () => <p role="status">Loading analysis…</p>,
});
const PortfolioExposure = dynamic(() => import("./PortfolioExposure"), {
  loading: () => <p role="status">Loading analysis…</p>,
});
const PortfolioLedger = dynamic(() => import("./PortfolioLedger"), {
  loading: () => <p role="status">Loading analysis…</p>,
});
import PortfolioRiskSummary, {
  usePortfolioCalendar,
} from "./PortfolioRiskSummary";
const SectorBenchmarks = dynamic(() => import("./SectorBenchmarks"), {
  loading: () => <p role="status">Loading analysis…</p>,
});
import { useWorkspaceFilter } from "./Session";
const TransactionWorkspace = dynamic(() => import("./TransactionWorkspace"), {
  loading: () => <p role="status">Loading analysis…</p>,
});
import { Empty, Notice, SecurityLogo } from "./Ui";

import {
  Coverage,
  Heading,
  SectionHead,
  useWorkspaceData,
  WealthStrip,
} from "./WorkspaceShared";
export function Portfolio() {
  const [shock, setShock] = useState(-10);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [order, setOrder] = useState<HoldingOrder>("value");
  const preferences = useWorkspacePreferences();
  const state = useWorkspaceData("portfolio"),
    { workspace, quotes, model, q, prefix } = state;
  const positions = workspace?.positions ?? [];
  const [query, setQuery] = useWorkspaceFilter("portfolio"),
    [editing, setEditing] = useState<Position | "new" | null>(null),
    [cashDefault, setCashDefault] = useState(false),
    [purchaseSeed, setPurchaseSeed] = useState<{
      symbol: string;
      currency: string | null;
    } | null>(null),
    [depthOpen, setDepthOpen] = useState(false),
    [currencySaving, setCurrencySaving] = useState(false),
    [currencyError, setCurrencyError] = useState("");
  const [paceFilter, setPaceFilter] = useState("all");
  const [historyVersion, setHistoryVersion] = useState(0);
  const [transactionOpen, setTransactionOpen] = useState(false);
  const transactionDialog = useRef<HTMLDialogElement>(null);
  const openTransaction = () => {
    setTransactionOpen(true);
    transactionDialog.current?.showModal();
  };
  const balances = useRef<HTMLDialogElement>(null),
    depth = useRef<HTMLDialogElement>(null);
  const calendar = usePortfolioCalendar(positions);
  const today = marketDay();
  const earnings = new Set(
    (calendar.data?.events ?? [])
      .filter(
        (e) =>
          /earnings/i.test(e.kind) &&
          earningsEventState(e, today).status !== "reported" &&
          e.date >= today &&
          Date.parse(e.date) <= Date.parse(today) + 7 * 86400000,
      )
      .map((e) => e.symbol),
  );
  const earningsHoldingsCount = new Set(
    positions
      .filter(
        (p) =>
          p.assetType === "stock" &&
          Number.isFinite(p.quantity) &&
          p.quantity !== 0 &&
          earnings.has(p.symbol),
      )
      .map((p) => p.symbol),
  ).size;
  const searchTerm = query.trim().toLowerCase();
  const visible = positions.filter(
    (p) =>
      `${p.symbol} ${quotes.data[p.symbol]?.company?.name || ""} ${p.assetType === "cash" ? "cash" : ""}`
        .toLowerCase()
        .includes(searchTerm) &&
      (paceFilter === "all" ||
        String(state.pace(p.symbol)?.view.rawLevel) === paceFilter),
  );
  const holdingCount = new Set(visible.map(ledgerHoldingKey)).size;
  const companies = Object.fromEntries(
    Object.entries(quotes.data).map(([symbol, row]) => [symbol, row.company]),
  );
  const unlabeledCosts = positions.filter(
    (p) => p.assetType !== "cash" && !p.currency,
  );
  async function confirmUsdCosts() {
    setCurrencySaving(true);
    setCurrencyError("");
    try {
      await state.mutate({
        op: "confirm-cost-currency",
        currency: "USD",
        ids: unlabeledCosts.map((p) => p.id),
      });
    } catch (e) {
      setCurrencyError(
        e instanceof Error ? e.message : "Could not save cost labels.",
      );
    } finally {
      setCurrencySaving(false);
    }
  }
  return (
    <section
      className={`approved-workspace approved-portfolio ${portfolioStyles.portfolio} ${workspaceVisuals.workspaceVisuals} ${reference.page} ${composition.root}`}
    >
      <Heading
        title="Portfolio"
        subtitle="Holdings, performance and allocation."
        actions={
          <div
            className={reference.actionsBar}
            role="group"
            aria-label="Portfolio actions"
          >
            <button
              type="button"
              className="btn"
              aria-label="Record transaction"
              onClick={openTransaction}
            >
              <span data-full-action="">Record transaction</span>
              <span data-short-action="">Record</span>
            </button>
            <button
              type="button"
              className="btn"
              aria-label="Cash & balances"
              onClick={() => balances.current?.showModal()}
            >
              <span data-full-action="">Cash &amp; balances</span>
              <span data-short-action="">Balances</span>
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setCashDefault(false);
                setEditing("new");
              }}
            >
              <Plus size={16} aria-hidden="true" />
              Add purchase
            </button>
          </div>
        }
      />
      {state.workspaceError && <Notice error>{state.workspaceError}</Notice>}
      <div data-atlas="wealth">
        <WealthStrip state={state} portfolio className={reference.snapshot} />
      </div>
      {(quotes.ready || quotes.error) && <Coverage state={state} />}
      <div className="studio-portfolio-first">
        <section
          id="portfolio-performance"
          className="studio-portfolio-performance"
          aria-label="Current holdings price performance"
        >
          <header className="studio-head">
            <div>
              <h2>Holdings performance</h2>
              <small>Price changes at current quantities</small>
            </div>
            {!state.demo && (
              <a className="text-link" href="#portfolio-account-history">
                Actual account history <ArrowUpRight size={14} />
              </a>
            )}
          </header>
          <ApprovedPortfolioChart
            positions={positions}
            quotes={quotes.data}
            awaitingQuotes={
              !quotes.ready && !quotes.error && !!positions.length
            }
            compact
          />
        </section>
        <div
          id="portfolio-allocation"
          tabIndex={-1}
          aria-label="Investment weights"
          className={reference.capitalOverview}
        >
          <section className="portfolio-allocation-panel">
            <SectionHead
              title="Allocation"
              subtitle="Share of priced investments · excludes cash"
            />
            {!quotes.ready && !quotes.error && positions.length ? (
              <p role="status">Calculating weights…</p>
            ) : model.allocations.length ? (
              <>
                <AllocationDial items={model.allocations} />
                <a href="#portfolio-holdings" className="text-link">
                  View all {model.allocations.length} weights in holdings ↓
                </a>
                {model.allocations.length > 3 && (
                  <div className={composition.concentration}>
                    <span>Top 3 concentration</span>
                    <strong>
                      {percent(
                        model.allocations
                          .slice(0, 3)
                          .reduce((sum, a) => sum + a.weight, 0),
                      )}
                    </strong>
                  </div>
                )}
              </>
            ) : (
              <Empty title="See how your holdings fit together">
                Available USD prices will reveal your allocation.
              </Empty>
            )}
            {model.groups.length > 0 && (
              <details
                className={`${reference.exposure} ${composition.sectors}`}
              >
                <summary>View sector exposure</summary>
                <div
                  className="portfolio-exposure-rows"
                  role="region"
                  tabIndex={0}
                  aria-label="Sector and crypto exposure groups"
                >
                  {model.groups.map((group, i) => (
                    <div key={group.name}>
                      <div>
                        <strong>{group.name}</strong>
                        <b>{percent(group.weight)}</b>
                      </div>
                      <span className="portfolio-exposure-track">
                        <i
                          style={{
                            width: `${group.weight}%`,
                            background: [
                              "var(--portfolio-basket)",
                              "var(--portfolio-spy)",
                              "var(--portfolio-qqq)",
                            ][i % 3],
                          }}
                        />
                      </span>
                      <small>
                        {group.symbols.length}{" "}
                        {group.symbols.length === 1 ? "company" : "companies"}
                      </small>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </section>
        </div>
      </div>
      <div className={reference.grid} data-portfolio-layout="reference">
        <section
          id="portfolio-holdings"
          tabIndex={-1}
          className={`portfolio-holdings-panel ${reference.holdings}`}
        >
          <button
            className="holding-tools"
            type="button"
            aria-expanded={toolsOpen}
            aria-controls="holding-controls"
            onClick={() => setToolsOpen((v) => !v)}
          >
            <span>
              {holdingCount} {holdingCount === 1 ? "holding" : "holdings"}
            </span>
            <span>
              {toolsOpen
                ? "Close"
                : query || paceFilter !== "all"
                  ? "Filters active"
                  : "Sort & filter"}{" "}
              {toolsOpen ? "−" : "+"}
            </span>
          </button>
          <div
            id="holding-controls"
            data-open={toolsOpen}
            className={`${portfolioStyles.holdingsToolbar} ${composition.toolbar}`}
          >
            <h2>
              <Wallet size={20} aria-hidden="true" />
              Holdings
            </h2>
            {earningsHoldingsCount > 0 && (
              <span
                className={reference.earnings}
                title="Calendar coverage may be incomplete"
              >
                {earningsHoldingsCount} with earnings this week
              </span>
            )}
            {positions.length > 0 && (
              <label className={portfolioStyles.holdingsSearch}>
                <SearchIcon size={18} aria-hidden="true" />
                <input
                  aria-label="Filter holdings"
                  placeholder="Find a holding"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            )}
            <select
              aria-label="Filter holdings by accumulation pace"
              value={paceFilter}
              onChange={(e) => setPaceFilter(e.target.value)}
            >
              <option value="all">All pace levels</option>
              {[4, 3, 2, 1, 0].map((n) => (
                <option key={n} value={n}>
                  P{n}
                </option>
              ))}
            </select>
            {holdingCount > 1 && (
              <select
                className={composition.phoneSort}
                aria-label="Sort portfolio holdings"
                value={order}
                onChange={(e) => setOrder(e.target.value as HoldingOrder)}
              >
                <option value="value">Largest value</option>
                <option value="returnPct">Highest return %</option>
                <option value="returnPct-asc">Lowest return %</option>
                <option value="pnl">Largest gain $</option>
                <option value="pnl-asc">Largest loss $</option>
                <option value="ticker">Ticker A–Z</option>
                <option value="ticker-desc">Ticker Z–A</option>
                <option value="weight">Largest weight</option>
                <option value="weight-asc">Smallest weight</option>
                <option value="value-asc">Smallest value</option>
              </select>
            )}
            <div className={portfolioStyles.refreshControls}>
              {positions.length > 0 && (
                <select
                  aria-label="Portfolio price refresh interval"
                  value={quotes.mode}
                  onChange={(e) =>
                    quotes.changeMode(e.target.value as typeof quotes.mode)
                  }
                >
                  <option value="automatic">Automatic</option>
                  <option value="balanced">Every 5 min</option>
                  <option value="live">Every 2 min</option>
                  <option value="hourly">Hourly</option>
                  <option value="manual">Manual</option>
                </select>
              )}
              <button
                type="button"
                disabled={quotes.loading}
                onClick={quotes.refresh}
                aria-label={
                  quotes.loading
                    ? "Refreshing portfolio prices"
                    : "Refresh portfolio prices"
                }
                aria-busy={quotes.loading}
                title="Refresh prices now"
              >
                <RefreshCw size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
          {visible.length ? (
            <HoldingsTable
              order={order}
              onOrder={setOrder}
              positions={visible}
              allPositions={positions}
              state={state}
              earnings={earnings}
              onEdit={setEditing}
              onAddPurchase={(seed) => {
                setCashDefault(false);
                setPurchaseSeed(seed);
                setEditing("new");
              }}
            />
          ) : (
            <Empty
              title={
                positions.length
                  ? "No holdings match your filter"
                  : "Bring your holdings into focus"
              }
              icon={Wallet}
              action={
                <button
                  className="btn"
                  onClick={() =>
                    positions.length
                      ? (setQuery(""), setPaceFilter("all"))
                      : setEditing("new")
                  }
                >
                  {positions.length
                    ? "Clear filter"
                    : "Add your first position"}
                </button>
              }
            >
              {positions.length
                ? "Try another company name or ticker."
                : "Record shares and average costs. Adding a position does not place a trade."}
            </Empty>
          )}
          <div className="approved-holding-tools">
            <TaxLotScenario />
            {positions.length > 0 && (
              <button
                className="text-link"
                onClick={() => {
                  setDepthOpen(true);
                  depth.current?.showModal();
                }}
              >
                Transactions &amp; analysis <ArrowUpRight size={15} />
              </button>
            )}
          </div>
        </section>
      </div>
      {!state.demo && (
        <section
          id="portfolio-account-history"
          className={reference.history}
          aria-label="Actual account history"
        >
          <AccountHistory
            key={historyVersion}
            onReviewRecords={openTransaction}
          />
        </section>
      )}
      <div
        className={`${lensStyles.portfolioTools} ${reference.scenarios}`}
        aria-label="Portfolio tools"
        role="group"
      >
        {quotes.ready && model.allocations.length > 0 && (
          <HoldingImpact
            items={model.allocations}
            invested={model.invested}
            net={model.net}
            prefix={prefix}
          />
        )}

        {quotes.ready && model.invested > 0 && (
          <PortfolioLens
            items={model.allocations}
            missing={model.unpriced.length}
          />
        )}
        {quotes.ready && model.invested > 0 && (
          <details className={lensStyles.ask}>
            <summary>All holdings scenario</summary>
            <p>
              Apply one hypothetical change to all priced holdings. Cash,
              managed balances, debt and unpriced holdings are excluded.
            </p>
            <label>
              Price change · {shock}%
              <input
                type="range"
                min="-50"
                max="50"
                step="1"
                style={{
                  width: "100%",
                  minHeight: 44,
                  accentColor: "var(--portfolio-basket)",
                }}
                value={shock}
                onChange={(e) => setShock(Number(e.target.value))}
              />
            </label>
            <p aria-live="polite">
              Change{" "}
              <strong>{amount((model.invested * shock) / 100, "USD")}</strong> ·
              Resulting holdings{" "}
              <strong>
                {amount(model.invested * (1 + shock / 100), "USD")}
              </strong>
            </p>
          </details>
        )}
        <details className={lensStyles.ask}>
          <summary>About these values</summary>
          <p className="chart-note">
            Unrealized returns exclude realized trades, dividends, fees and
            taxes. Non-USD prices and costs are not converted.{" "}
            {quotes.checkedAt
              ? `Prices checked ${quoteTime(quotes.checkedAt)}.`
              : ""}
          </p>
        </details>
      </div>
      {editing && (
        <PositionEditor
          key={editing === "new" ? "new" : editing.id}
          position={editing === "new" ? null : editing}
          cashDefault={cashDefault}
          initialSymbol={purchaseSeed?.symbol}
          initialCurrency={purchaseSeed?.currency}
          onClose={() => {
            setEditing(null);
            setPurchaseSeed(null);
            setCashDefault(false);
          }}
        />
      )}
      <dialog
        ref={balances}
        className="dialog approved-workspace-dialog approved-balances-dialog"
        aria-labelledby="approved-balances-title"
        onClose={() => state.balances.refresh()}
      >
        <div className="dialog-head">
          <h2 id="approved-balances-title">Cash & balances</h2>
          <button
            className="icon-button"
            onClick={() => balances.current?.close()}
            aria-label="Close balances"
          >
            <X size={20} />
          </button>
        </div>
        <AccountBalances
          assets={model.assets}
          ready={!!workspace && quotes.ready}
          missing={model.unpriced.length}
        />
        <button
          className="btn"
          onClick={() => {
            balances.current?.close();
            setCashDefault(true);
            setEditing(
              positions.find(
                (p) => p.assetType === "cash" && p.symbol === "USD",
              ) || "new",
            );
          }}
        >
          Record or edit cash
        </button>
      </dialog>
      <dialog
        ref={transactionDialog}
        className="dialog approved-workspace-dialog"
        aria-labelledby="record-transaction-title"
        onClose={() => setTransactionOpen(false)}
      >
        <div className="dialog-head">
          <h2 id="record-transaction-title">Record transaction</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close record transaction"
            onClick={() => transactionDialog.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        {transactionOpen && (
          <TransactionWorkspace
            directRecord
            quotes={q}
            positions={positions}
            onRecorded={() => {
              transactionDialog.current?.close();
              setHistoryVersion((v) => v + 1);
            }}
          />
        )}
      </dialog>
      <dialog
        ref={depth}
        className="detail-drawer approved-depth-dialog"
        aria-labelledby="approved-depth-title"
        onClose={() => {
          setDepthOpen(false);
          setHistoryVersion((version) => version + 1);
        }}
      >
        <header>
          <div>
            <span className="eyebrow">YOUR PORTFOLIO</span>
            <h2 id="approved-depth-title">Transactions &amp; analysis</h2>
          </div>
          <button
            className="icon-button"
            onClick={() => depth.current?.close()}
            aria-label="Close portfolio analysis"
          >
            <X size={22} />
          </button>
        </header>
        <div className="detail-content">
          {depthOpen && (
            <>
              {unlabeledCosts.length > 0 && (
                <section className="card">
                  <SectionHead
                    title="Confirm your recorded cost currency"
                    subtitle={`${unlabeledCosts.length} older holdings have saved costs without a currency label. Their value remains visible; their return needs that label.`}
                  />
                  <p className="chart-note">
                    {unlabeledCosts.map((p) => p.symbol).join(", ")}. Confirm
                    only if all these average costs are in USD. Otherwise edit
                    each holding below.
                  </p>
                  <button
                    className="btn"
                    disabled={currencySaving}
                    onClick={confirmUsdCosts}
                  >
                    {currencySaving ? "Saving…" : "Confirm these costs are USD"}
                  </button>
                  {currencyError && <Notice error>{currencyError}</Notice>}
                </section>
              )}
              <TransactionWorkspace
                quotes={q}
                positions={positions}
                hideComparison
              />
              <DecisionAttention
                compact
                symbols={[
                  ...new Set(
                    positions
                      .filter((p) => p.assetType !== "cash" && p.quantity > 0)
                      .map((p) => p.symbol),
                  ),
                ]}
                held={positions
                  .filter((p) => p.assetType !== "cash" && p.quantity > 0)
                  .map((p) => p.symbol)}
                rows={state.paceScan.rows}
                allocations={model.allocations}
                concentrationLimit={preferences.preferences.concentrationLimit}
                prefix={prefix}
                loading={state.paceScan.loading}
              />
              <PortfolioLedger
                positions={positions}
                allPositions={positions}
                quotes={q}
                companies={companies}
                total={model.assets}
                earnings={earnings}
                prefix={prefix}
                onEdit={(p) => {
                  depth.current?.close();
                  setEditing(p);
                }}
              />
              <FeatureGate feature="portfolio">
                <PortfolioCharts positions={positions} quotes={q} />
                <PortfolioRiskSummary
                  positions={positions}
                  quotes={q}
                  calendar={calendar}
                />
                <PortfolioExposure positions={positions} quotes={quotes.data} />
                <SectorBenchmarks />
              </FeatureGate>
            </>
          )}
        </div>
      </dialog>
    </section>
  );
}
function HoldingsTable({
  order = "value",
  onOrder,
  positions,
  allPositions,
  state,
  earnings,
  onEdit,
  onAddPurchase,
}: {
  order?: HoldingOrder;
  onOrder?: (next: HoldingOrder) => void;
  positions: Position[];
  allPositions: Position[];
  state: ReturnType<typeof useWorkspaceData>;
  earnings: Set<string>;
  onEdit: (p: Position) => void;
  onAddPurchase: (seed: { symbol: string; currency: string | null }) => void;
}) {
  const { model, q, quotes, prefix } = state;
  const selected = new Set(positions.map((p) => p.id));
  const rows = groupedLedgerRows(allPositions, q, model.invested, earnings)
    .filter((r) => r.lots.some((p) => selected.has(p.id)))
    .sort((a, b) => compareHolding(a, b, order));
  const [sortKey, sortDirection] = sortParts(order);
  const sortButton = (
    field: HoldingKey,
    label: string,
    description?: string,
  ) => {
    const active = field === sortKey;
    return (
      <button
        type="button"
        data-sort-holding={field}
        aria-label={description}
        aria-pressed={description ? active : undefined}
        onClick={() =>
          onOrder?.(
            active && field === order
              ? field === "ticker"
                ? "ticker-desc"
                : `${field}-asc`
              : field,
          )
        }
      >
        {label}
        <span aria-hidden="true">
          {active ? (sortDirection === "ascending" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    );
  };
  const column = (field: HoldingKey, label: string) => (
    <th scope="col" aria-sort={field === sortKey ? sortDirection : undefined}>
      {sortButton(field, label)}
    </th>
  );
  const purchaseDialog = useRef<HTMLDialogElement>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const activeHolding = rows.find((row) => row.groupKey === activeKey);
  return (
    <>
      <div
        className={`table-scroll ${portfolioStyles.ledger} ${reference.holdingsScroll} ${composition.desktopHoldings}`}
        role="region"
        aria-label="Portfolio holdings, scroll for more rows and columns"
        tabIndex={0}
      >
        <table className="holdings-table approved-holdings-table">
          <caption className="sr-only">
            Your recorded investments. Weights use priced invested value; cash
            is excluded from weight. Purchases are grouped by ticker. Returns
            require a USD cost basis.
          </caption>
          <thead>
            <tr>
              {column("ticker", "Company")}
              {column("weight", "Weight")}
              <th scope="col">Price</th>
              {column("value", "Market value")}
              <th
                scope="col"
                data-sorts-return=""
                aria-sort={
                  sortKey === "pnl" || sortKey === "returnPct"
                    ? sortDirection
                    : undefined
                }
              >
                <span className="sr-only">Unrealized return</span>
                {sortButton("returnPct", "%", "Sort by return percentage")}
                {sortButton("pnl", "$", "Sort by dollar gain or loss")}
              </th>
              <th>
                <span className="sr-only">Manage purchases</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const p = row.position,
                cash = p.assetType === "cash",
                quote = quotes.data[p.symbol]?.quote,
                decision = cash ? null : state.pace(p.symbol),
                followup = [
                  holdingName(p.symbol, quotes.data[p.symbol]?.company?.name),
                  row.lots.length > 1 ? row.lots.length + " purchases" : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
                quantityDisplay =
                  row.quantity?.toLocaleString(undefined, {
                    maximumFractionDigits: 8,
                  }) ?? "—",
                costDisplay =
                  row.avgCost != null && row.costCurrency
                    ? amount(row.avgCost, row.costCurrency)
                    : row.costState === "mixed"
                      ? "Mixed currencies"
                      : "Cost unavailable";
              return (
                <tr key={row.groupKey}>
                  <td>
                    {cash ? (
                      <div className="company-row">
                        <span className="approved-cash-mark">
                          <Wallet size={23} />
                        </span>
                        <span>
                          <b>{p.symbol} cash</b>
                          <small>Recorded balance</small>
                        </span>
                      </div>
                    ) : (
                      <Link
                        className="company-row"
                        href={researchLink(p.symbol, prefix)}
                      >
                        <SecurityLogo symbol={p.symbol} />
                        <span>
                          <b>{p.symbol}</b>
                          <small>
                            {followup && (
                              <>
                                {followup}
                                <br />
                              </>
                            )}
                            {quantityDisplay}{" "}
                            {p.assetType === "crypto" ? "units" : "shares"} ·{" "}
                            {costDisplay}
                            {row.avgCost != null ? " avg cost" : ""}
                          </small>
                          {p.assetType !== "crypto" && (
                            <PaceBadge
                              signal={decision}
                              loading={state.paceScan.loading}
                            />
                          )}
                        </span>
                      </Link>
                    )}
                  </td>
                  <td data-label="Weight">
                    {cash ? "—" : percent(row.weight)}
                    {!cash &&
                      row.weight != null &&
                      row.weight >= 0 &&
                      row.weight <= 100 && (
                        <span
                          aria-hidden="true"
                          className={composition.weightTrack}
                        >
                          <i style={{ width: row.weight + "%" }} />
                        </span>
                      )}
                  </td>
                  <td data-label="Price">
                    <strong>
                      {cash ? "—" : amount(quote?.price, quote?.currency)}
                    </strong>
                    {!cash && (
                      <small
                        title={
                          quote
                            ? `Price as of ${quoteTime(quote.asOf)}`
                            : undefined
                        }
                      >
                        {quote?.asOf
                          ? quoteLabel(p.symbol, quote)
                          : "Price unavailable"}
                      </small>
                    )}
                  </td>
                  <td data-label="Market value">
                    <strong>{amount(row.value)}</strong>
                  </td>
                  <td data-label="Unrealized return">
                    <small
                      className={
                        row.pnl == null
                          ? "muted"
                          : row.pnl < 0
                            ? "negative"
                            : "green"
                      }
                    >
                      {row.pnl != null ? (
                        row.returnPct == null ? (
                          amount(row.pnl)
                        ) : (
                          <>
                            <strong className={composition.holdingReturn}>
                              {percent(row.returnPct, true)}
                            </strong>
                            <span>{amount(row.pnl)}</span>
                          </>
                        )
                      ) : !cash ? (
                        "Return unavailable"
                      ) : (
                        "Cash balance"
                      )}
                    </small>
                    {row.note &&
                      row.note !== "Price unavailable" &&
                      !(
                        row.note === "Older price" &&
                        quote?.asOf &&
                        quoteLabel(p.symbol, quote).startsWith("Older quote")
                      ) && (
                        <small className="approved-holding-note">
                          {row.note}
                        </small>
                      )}
                  </td>
                  <td>
                    <div className={reference.rowActions}>
                      {!cash && (
                        <button
                          className="icon-button"
                          type="button"
                          title="Add purchase"
                          aria-label={`Add purchase for ${p.symbol}`}
                          onClick={() =>
                            onAddPurchase({
                              symbol: p.symbol,
                              currency: row.costCurrency,
                            })
                          }
                        >
                          <Plus size={17} aria-hidden="true" />
                        </button>
                      )}
                      <button
                        className="icon-button"
                        type="button"
                        title={cash ? "Edit cash" : "Manage purchases"}
                        aria-label={
                          cash
                            ? `Edit ${p.symbol} cash`
                            : `Manage ${p.symbol} purchases`
                        }
                        onClick={() => {
                          if (cash) onEdit(p);
                          else {
                            setActiveKey(row.groupKey);
                            purchaseDialog.current?.showModal();
                          }
                        }}
                      >
                        <MoreHorizontal size={19} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul
        className={composition.phoneHoldings}
        role="list"
        aria-label="Portfolio holdings"
      >
        {rows.map((row) => {
          const p = row.position;
          const cash = p.assetType === "cash";
          const quote = quotes.data[p.symbol]?.quote;
          const companyName = holdingName(
            p.symbol,
            quotes.data[p.symbol]?.company?.name,
          );
          const quoteStamp =
            !cash && quote?.asOf
              ? quoteLabel(p.symbol, quote).replace(/ (AM|PM)\b/g, "\u00a0$1")
              : "";
          const showNote =
            row.note &&
            !(
              (row.note === "Older price" &&
                quoteStamp.startsWith("Older quote")) ||
              (row.note === "Price unavailable" && !quote?.price)
            );
          const quantity = row.quantity?.toLocaleString(undefined, {
            maximumFractionDigits: 8,
          });
          const cost =
            row.avgCost != null && row.costCurrency
              ? amount(row.avgCost, row.costCurrency)
              : row.costState === "mixed"
                ? "Mixed currencies"
                : "Cost unavailable";
          return (
            <li key={row.groupKey}>
              <div className={composition.phoneLead}>
                {cash ? (
                  <div className={composition.phoneIdentity}>
                    <strong>{p.symbol} cash</strong>
                    <small>Recorded balance</small>
                  </div>
                ) : (
                  <Link
                    className={composition.phoneIdentity}
                    href={researchLink(p.symbol, prefix)}
                  >
                    <SecurityLogo symbol={p.symbol} size={30} />
                    <span>
                      <strong>{p.symbol}</strong>
                      {companyName && <small>{companyName}</small>}
                    </span>
                  </Link>
                )}
                <div className={composition.phoneValue}>
                  <strong>
                    <span className="sr-only">
                      {cash ? "Balance: " : "Market value: "}
                    </span>
                    {row.value == null
                      ? "Value unavailable"
                      : amount(row.value)}
                  </strong>
                  {!cash && (
                    <small
                      data-direction={
                        row.pnl == null
                          ? "unknown"
                          : row.pnl < 0
                            ? "loss"
                            : row.pnl > 0
                              ? "gain"
                              : "flat"
                      }
                    >
                      <span className="sr-only">Unrealized return: </span>
                      {row.pnl == null ? (
                        "Return unavailable"
                      ) : (
                        <>
                          <span>
                            {row.pnl > 0 ? "+" : ""}
                            {amount(row.pnl)}
                          </span>
                          {row.returnPct != null && (
                            <span>{percent(row.returnPct, true)}</span>
                          )}
                        </>
                      )}
                    </small>
                  )}
                </div>
              </div>
              {showNote && <p className={composition.phoneNote}>{row.note}</p>}
              <div data-position-detail="">
                {!cash && (
                  <>
                    <dl
                      className={composition.phoneFacts}
                      data-long={
                        String(quantity ?? "").length > 7 ||
                        String(cost).length > 9
                      }
                      aria-label="Position metrics"
                    >
                      <div>
                        <dt>{p.assetType === "crypto" ? "Units" : "Shares"}</dt>
                        <dd>{quantity ?? "Unavailable"}</dd>
                      </div>
                      <div>
                        <dt>Average cost</dt>
                        <dd>{cost}</dd>
                      </div>
                      <div>
                        <dt>Weight</dt>
                        <dd>
                          {percent(row.weight)}
                          {row.weight != null &&
                            row.weight >= 0 &&
                            row.weight <= 100 && (
                              <span className="weight-line" aria-hidden="true">
                                <i style={{ width: row.weight + "%" }} />
                              </span>
                            )}
                        </dd>
                      </div>
                    </dl>
                    <dl
                      className={composition.phoneEvidence}
                      aria-label="Position evidence"
                    >
                      <div>
                        <dt>Quoted price</dt>
                        <dd>
                          {quote?.price == null
                            ? "Unavailable"
                            : amount(quote.price, quote.currency)}
                          {quoteStamp && <small>{quoteStamp}</small>}
                        </dd>
                      </div>
                      {p.assetType !== "crypto" && (
                        <div>
                          <dt aria-label="Accumulation Pace">Pace</dt>
                          <dd>
                            <PaceBadge
                              signal={state.pace(p.symbol)}
                              loading={state.paceScan.loading}
                            />
                          </dd>
                        </div>
                      )}
                    </dl>
                  </>
                )}
                <div
                  className={composition.phoneActions}
                  data-holding-actions=""
                >
                  {!cash && (
                    <button
                      type="button"
                      aria-label={`Add purchase for ${p.symbol}`}
                      onClick={() =>
                        onAddPurchase({
                          symbol: p.symbol,
                          currency: row.costCurrency,
                        })
                      }
                    >
                      <Plus size={15} aria-hidden="true" />
                      Add purchase
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={
                      cash
                        ? `Edit ${p.symbol} cash`
                        : `Manage ${p.symbol} purchases (${row.lots.length} recorded)`
                    }
                    onClick={() => {
                      if (cash) onEdit(p);
                      else {
                        setActiveKey(row.groupKey);
                        purchaseDialog.current?.showModal();
                      }
                    }}
                  >
                    {cash ? "Edit balance" : `Purchases (${row.lots.length})`}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <dialog
        ref={purchaseDialog}
        className="dialog approved-workspace-dialog"
        aria-labelledby="holding-purchases-heading"
        onClose={() => setActiveKey(null)}
      >
        <div className="dialog-head">
          <h2 id="holding-purchases-heading">
            {activeHolding
              ? `${activeHolding.position.symbol} purchases`
              : "Holding purchases"}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close purchases"
            onClick={() => purchaseDialog.current?.close()}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {activeHolding && (
          <>
            <ul
              className={reference.purchaseLots}
              aria-label="Recorded purchases"
            >
              {activeHolding.lots.map((lot, index) => (
                <li key={lot.id}>
                  <span>
                    <strong>Purchase {index + 1}</strong>
                    <small>
                      {lot.quantity.toLocaleString(undefined, {
                        maximumFractionDigits: 8,
                      })}{" "}
                      {lot.assetType === "crypto" ? "units" : "shares"} ·{" "}
                      {lot.currency
                        ? `${amount(lot.cost, lot.currency)} per unit`
                        : "Cost currency unknown"}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="btn"
                    aria-label={`Edit purchase ${index + 1}`}
                    onClick={() => {
                      purchaseDialog.current?.close();
                      onEdit(lot);
                    }}
                  >
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </dialog>
    </>
  );
}

type HoldingKey = "ticker" | "weight" | "value" | "returnPct" | "pnl";
type HoldingOrder =
  | HoldingKey
  | "ticker-desc"
  | `${Exclude<HoldingKey, "ticker">}-asc`;
type HoldingRow = ReturnType<typeof groupedLedgerRows>[number];

function sortParts(
  order: HoldingOrder,
): [HoldingKey, "ascending" | "descending"] {
  const key = order.split("-")[0] as HoldingKey;
  return [
    key,
    order === "ticker" || order.endsWith("-asc") ? "ascending" : "descending",
  ];
}

// Always leave missing values last, including losses below zero. Sorting
// changes the presentation of grouped positions only, never a purchase lot.
function compareHolding(a: HoldingRow, b: HoldingRow, order: HoldingOrder) {
  const [key, direction] = sortParts(order);
  const multiplier = direction === "ascending" ? 1 : -1;
  const byName = () => a.position.symbol.localeCompare(b.position.symbol, "en");
  if (key === "ticker") return multiplier * byName();
  const left =
    key === "weight" && a.position.assetType === "cash" ? null : a[key];
  const right =
    key === "weight" && b.position.assetType === "cash" ? null : b[key];
  if (left === right) return byName();
  if (left == null) return 1;
  if (right == null) return -1;
  return (left - right) * multiplier;
}

function holdingName(symbol: string, name?: string | null) {
  const text = name?.trim();
  return text && text.toUpperCase() !== symbol.toUpperCase() ? text : null;
}
