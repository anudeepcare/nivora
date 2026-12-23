"use client";
import { marketTime } from "@/lib/market-time";
import dynamic from "next/dynamic";
const MarketInsights = dynamic(() => import("./MarketInsights"));
import { useResource } from "./Session";
import type { MarketSummary as Summary } from "@/lib/market-summary";
import MarketSummaryMarkdown from "./MarketSummaryMarkdown";
import s from "./GlobalEarningsCalendar.module.css";
export default function MarketSummary() {
  const resource = useResource<Summary>("market-summary", undefined, 300000),
    data = resource.data;
  return (
    <section className={s.root} aria-label="Market summary">
      <header>
        <h2>Market summary</h2>
        <p>
          AI-generated commentary. Verify the sources and dates before using it.
          This is not investment advice.
        </p>
      </header>
      <div className={s.controls}>
        <button disabled={resource.loading} onClick={resource.refresh}>
          {resource.loading ? "Loading…" : "Check for updates"}
        </button>
      </div>
      {resource.error ? <p role="status">{resource.error}</p> : null}
      {data ? (
        <>
          <p className={s.note}>
            {data.generatedAt ? (
              <>
                Generated{" "}
                <time dateTime={data.generatedAt}>
                  {marketTime(data.generatedAt, false, true)}
                </time>
              </>
            ) : (
              "Generation time unavailable"
            )}
          </p>
          {data.headline ? (
            <p>{data.headline}</p>
          ) : (
            <p>No headline has been generated in this response.</p>
          )}
          {data.expandedContent ? (
            <details>
              <summary>Read the session analysis</summary>
              <MarketSummaryMarkdown text={data.expandedContent} />
            </details>
          ) : (
            <p>Expanded analysis is not available.</p>
          )}
          <details>
            <summary>Source and coverage</summary>
            <p className={s.note}>
              SentiSense served this session summary at{" "}
              {marketTime(data.servedAt, false, true)}. Received{" "}
              {marketTime(data.receivedAt, false, true)}. The server caches responses for 15
              minutes. The loaded view may be older. Checking for updates can
              return the same report. Coverage varies and third-party citations
              are unverified.
            </p>
          </details>
        </>
      ) : !resource.loading && !resource.error ? (
        <p role="status">Market summary unavailable.</p>
      ) : null}
      <MarketInsights />
    </section>
  );
}
