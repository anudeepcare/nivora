"use client";
import plaidDiscovery from "./PlaidDiscovery.module.css";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
const StudioHeatmap = dynamic(() => import("./StudioHeatmap"));
const InstitutionalActivists = dynamic(
  () => import("./InstitutionalActivists"),
);
import dynamic from "next/dynamic";
const EtfScreener = dynamic(() => import("./EtfScreener"));
const MarketSummary = dynamic(() => import("./MarketSummary"));
const MarketInsiderActivity = dynamic(() => import("./MarketInsiderActivity"));
const MarketTrackers = dynamic(() => import("./MarketTrackers"));
const MarketMood = dynamic(() => import("./MarketMood"));
const GlobalEarningsCalendar = dynamic(
  () => import("./GlobalEarningsCalendar"),
);
const AlternativeIndexes = dynamic(() => import("./AlternativeIndexes"));
import StockScreener from "./StockScreener";
import layout from "./OptionsMarketOverview.module.css";
import { useProduct } from "./Session";
import OptionsMarketOverview from "./OptionsMarketOverview";

/** Market observations are independent of the currently researched ticker. */
export default function OptionsMarketPage() {
  const { demo } = useProduct();
  const [view, setView] = useState("stocks");
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  return (
    <section
      className={`${layout.page} ${plaidDiscovery.market}`}
      aria-labelledby="market-options-title"
      data-market-workspace=""
    >
      <header
        className={layout.pageHeader}
        data-workspace-heading
        data-plaid-tone="teal"
      >
        <h1 id="market-options-title">Explore the market</h1>
        <p>
          Screen stocks and ETFs, or explore market-wide options and events.
        </p>
        <p>
          <Link href={`${prefix}/research`}>
            Research a ticker <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </p>
      </header>
      {demo ? (
        <StockScreener preview />
      ) : (
        <>
          <label className={layout.mobileViewChoice}>
            Market view
            <select
              aria-label="Market research view"
              value={view}
              onChange={(event) => setView(event.target.value)}
            >
              <option value="options">Market options</option>
              <option value="stocks">Stock screener</option>
              <option value="heatmap">Heatmap</option>
              <option value="investors">Super Investors</option>
              <option value="trackers">Market trackers</option>
              <option value="mood">Mood &amp; breadth</option>
              <option value="indexes">Alternative indexes</option>
              <option value="earnings">Earnings calendar</option>
              <option value="insiders">Insider activity</option>
              <option value="summary">Market summary</option>
              <option value="etfs">ETF screener</option>
            </select>
          </label>
          <div className={layout.viewSwitch}>
            <div
              className="auryn-view-tabs"
              role="group"
              aria-label="Market research views"
            >
              <button
                aria-pressed={view === "heatmap"}
                onClick={() => setView("heatmap")}
              >
                Heatmap
              </button>
              <button
                aria-pressed={view === "investors"}
                onClick={() => setView("investors")}
              >
                Super Investors
              </button>
              <button
                aria-pressed={view === "options"}
                onClick={() => setView("options")}
              >
                Market options
              </button>
              <button
                aria-pressed={view === "stocks"}
                onClick={() => setView("stocks")}
              >
                Stock screener
              </button>
              <button
                aria-pressed={view === "trackers"}
                onClick={() => setView("trackers")}
              >
                Market trackers
              </button>
              <button
                aria-pressed={view === "mood"}
                onClick={() => setView("mood")}
              >
                Mood & breadth
              </button>
              <button
                aria-pressed={view === "indexes"}
                onClick={() => setView("indexes")}
              >
                Alternative indexes
              </button>
              <button
                aria-pressed={view === "earnings"}
                onClick={() => setView("earnings")}
              >
                Earnings calendar
              </button>
              <button
                aria-pressed={view === "insiders"}
                onClick={() => setView("insiders")}
              >
                Insider activity
              </button>
              <button
                aria-pressed={view === "summary"}
                onClick={() => setView("summary")}
              >
                Market summary
              </button>
              <button
                aria-pressed={view === "etfs"}
                onClick={() => setView("etfs")}
              >
                ETF screener
              </button>
            </div>
          </div>
          {view === "heatmap" ? (
            <StudioHeatmap />
          ) : view === "investors" ? (
            <section className="studio-panel">
              <h2>Super Investors</h2>
              <p>
                Reported manager holdings and filing changes, not real-time
                trades.
              </p>
              <InstitutionalActivists directoryOpen />
            </section>
          ) : view === "etfs" ? (
            <EtfScreener />
          ) : view === "summary" ? (
            <MarketSummary />
          ) : view === "insiders" ? (
            <MarketInsiderActivity />
          ) : view === "earnings" ? (
            <GlobalEarningsCalendar />
          ) : view === "mood" ? (
            <MarketMood />
          ) : view === "indexes" ? (
            <AlternativeIndexes />
          ) : view === "trackers" ? (
            <MarketTrackers />
          ) : view === "options" ? (
            <OptionsMarketOverview standalone />
          ) : (
            <StockScreener />
          )}
        </>
      )}
    </section>
  );
}
