"use client";
import plaidDiscovery from "./PlaidDiscovery.module.css";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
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
      <header className={layout.explorer}>
        <h1 id="market-options-title">
          {demo ? "Stock screener" : "Screener"}
        </h1>
        {!demo && (
          <label className={layout.mobileViewChoice}>
            <select
              aria-label="Market research view"
              value={view}
              onChange={(event) => setView(event.target.value)}
            >
              <option value="options">Market options</option>
              <option value="stocks">Stock screener</option>
              <option value="trackers">Market trackers</option>
              <option value="mood">Mood &amp; breadth</option>
              <option value="indexes">Alternative indexes</option>
              <option value="earnings">Earnings calendar</option>
              <option value="insiders">Insider activity</option>
              <option value="summary">Market summary</option>
              <option value="etfs">ETF screener</option>
            </select>
          </label>
        )}
        <Link href={`${prefix}/research`} aria-label="Research a ticker">
          Research <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </header>
      {demo ? (
        <StockScreener preview />
      ) : (
        <>
          <div className={layout.viewSwitch}>
            <div
              className="auryn-view-tabs"
              role="group"
              aria-label="Market research views"
            >
              <button
                aria-label="Market options"
                aria-pressed={view === "options"}
                onClick={() => setView("options")}
              >
                Options
              </button>
              <button
                aria-label="Stock screener"
                aria-pressed={view === "stocks"}
                onClick={() => setView("stocks")}
              >
                Stocks
              </button>
              <button
                aria-label="Market trackers"
                aria-pressed={view === "trackers"}
                onClick={() => setView("trackers")}
              >
                Trackers
              </button>
              <button
                aria-label="Mood &amp; breadth"
                aria-pressed={view === "mood"}
                onClick={() => setView("mood")}
              >
                Mood & breadth
              </button>
              <button
                aria-label="Alternative indexes"
                aria-pressed={view === "indexes"}
                onClick={() => setView("indexes")}
              >
                Indexes
              </button>
              <button
                aria-label="Earnings calendar"
                aria-pressed={view === "earnings"}
                onClick={() => setView("earnings")}
              >
                Earnings
              </button>
              <button
                aria-label="Insider activity"
                aria-pressed={view === "insiders"}
                onClick={() => setView("insiders")}
              >
                Insiders
              </button>
              <button
                aria-label="Market summary"
                aria-pressed={view === "summary"}
                onClick={() => setView("summary")}
              >
                Summary
              </button>
              <button
                aria-label="ETF screener"
                aria-pressed={view === "etfs"}
                onClick={() => setView("etfs")}
              >
                ETFs
              </button>
            </div>
          </div>
          {view === "etfs" ? (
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
