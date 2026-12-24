"use client";
import "./ResearchEvidenceDisclosures.css";
import PublicOfficialsEvidence from "./PublicOfficialsEvidence";
import OwnershipPicture from "./OwnershipPicture";
import type { Research } from "@/lib/types";
import CompanyKpiChart from "./CompanyKpiChart";
import AnalystMarketActivity from "./AnalystMarketActivity";
import PoliticianActivity from "./PoliticianActivity";
import PoliticianMembers from "./PoliticianMembers";
import ProviderRating from "./ProviderRating";
import StockInsights from "./StockInsights";
import NamedAnalystProfiles from "./NamedAnalystProfiles";
import PublicationFeeds from "./PublicationFeeds";
import InsiderAnalystEvidence from "./InsiderAnalystEvidence";
import { navigateSelection } from "@/lib/selection-navigation";
import IntelligenceTable from "./IntelligenceTable";
import OwnershipEvidenceMap from "./OwnershipEvidenceMap";
import OptionsPositioningOverview from "./OptionsPositioningOverview";
import OptionsObservationChart from "./OptionsObservationChart";
import Link from "next/link";
import { useWorkspacePreferences } from "./WorkspacePreferences";
import { useState } from "react";
import type { SentiSenseDataset, SentiSenseResult } from "@/lib/sentisense-api";
import { intelligenceView } from "@/lib/sentisense-view";
import { reportIssue } from "@/lib/report-availability";
import { useResource } from "./Session";
import SentiSenseStories from "./SentiSenseStories";
import SentiSenseReport from "./SentiSenseReport";
import SentiSenseConsensus from "./SentiSenseConsensus";
import s from "./SentiSensePanels.module.css";
const groups = {
  analysts: [
    ["consensus", "Consensus"],
    ["estimates", "Estimates"],
    ["consensusHistory", "Revisions"],
    ["analystActions", "Analyst actions"],
    ["analystCoverage", "Coverage"],
  ],
  ownership: [
    ["holders", "Institutions"],
    ["ownershipHistory", "Ownership history"],
    ["insiders", "Insiders"],
    ["politicians", "Public officials"],
    ["stockEtfs", "Fund exposure"],
    ["float", "Free float"],
  ],
  events: [
    ["tickerStories", "Stories & sources"],
    ["earnings", "Earnings reports"],
    ["earningsReactions", "Market reactions"],
    ["filingChanges", "Filing changes"],
    ["documents", "Publications"],
    ["stockInsights", "Insights"],
  ],
  options: [
    ["options", "Positioning"],
    ["optionsHistory", "Daily history"],
    ["optionsIntraday", "Intraday snapshots"],
  ],
  indicators: [
    ["kpis", "Company KPIs"],
    ["kpiTypes", "Metric catalog"],
    ["profile", "Company profile"],
    ["providerRating", "Composite rating"],
    ["aiReport", "Research report"],
    ["fundamentalsCurrent", "Trailing profile"],
    ["fundamentalsQuarterly", "Quarterly statements"],
    ["fundamentalsAnnual", "Annual statements"],
    ["shortInterest", "Short interest"],
    ["shortVolume", "Short-sale volume"],
  ],
} as const;
export type SentiSenseGroupName = keyof typeof groups;
export default function SentiSensePanels({
  symbol,
  group,
  preview = false,
  supplementalOwnership,
  compactPresentation = false,
  excludeDatasets = [],
}: {
  symbol: string;
  group: SentiSenseGroupName;
  preview?: boolean;
  supplementalOwnership?: Research;
  compactPresentation?: boolean;
  excludeDatasets?: readonly string[];
}) {
  const compact =
    compactPresentation || group === "options" || group === "ownership";
  const { preferences } = useWorkspacePreferences();
  const hidden = preferences.hiddenSignals ?? [];
  const categories: Partial<Record<SentiSenseDataset, string>> = {
    holders: "institutions",
    ownershipHistory: "institutions",
    insiders: "insiders",
    politicians: "congressional",
    options: "options",
    optionsHistory: "options",
    optionsIntraday: "options",
  };
  const choices = groups[group].filter(
    ([id]) =>
      !excludeDatasets.includes(id) &&
      !hidden.includes(categories[id as SentiSenseDataset] ?? ""),
  );
  const [selection, setSelection] = useState<string>(groups[group][0][0]);
  const dataset = (
    choices.some(([id]) => id === selection) ? selection : choices[0]?.[0]
  ) as SentiSenseDataset;
  if (preview) return null;
  if (!choices.length)
    return (
      <section className={s.panel}>
        <h2>Research panels hidden</h2>
        <p>
          Your display preferences hide these evidence panels. Coverage and
          access are unchanged.
        </p>
        <Link href="/settings">Change research preferences</Link>
      </section>
    );
  // Forecasts already owns the consensus and fiscal estimates. Show dated
  // firm actions, revisions and coverage directly instead of a second tab system.
  if (group === "analysts" && compactPresentation) {
    return (
      <div className={s.directAnalysts} aria-label="Analyst evidence">
        {(["analystActions", "consensusHistory", "analystCoverage"] as const)
          .filter((id) => choices.some(([choice]) => choice === id))
          .map((id) => (
            <section key={id} className={s.directAnalystSection}>
              <Dataset symbol={symbol} dataset={id} />
              {id === "analystCoverage" && (
                <InsiderAnalystEvidence symbol={symbol} kind="calls" />
              )}
            </section>
          ))}
      </div>
    );
  }
  return (
    <section
      className={compact ? s.optionsPanel : s.panel}
      aria-label="Research intelligence"
      data-atlas="provider"
      data-provider={group}
    >
      {!compact && (
        <header className={s.header}>
          <div>
            <h2>
              {
                {
                  analysts: "Analyst evidence",
                  ownership: "Ownership evidence",
                  events: "Stories, filings & earnings",
                  options: "Options evidence",
                  indicators: "Company data library",
                }[group]
              }
            </h2>
          </div>
          <details className={s.provider} data-info-disclosure>
            <summary aria-label="Data source details">ⓘ Source</summary>
            <p>
              Source:{" "}
              {dataset === "politicians"
                ? "SentiSense and EODHD"
                : "SentiSense"}
              . Dataset dates and coverage are shown with each result.
            </p>
          </details>
        </header>
      )}
      <div
        className={compact ? s.datasetToolbar : undefined}
        data-dataset-tools=""
      >
        {(compact && choices.length > 3) || choices.length > 5 ? (
          <label className={s.datasetSelect}>
            <span>Dataset</span>
            <select
              value={dataset}
              onChange={(event) => setSelection(event.target.value)}
            >
              {choices.map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <nav
            className={`${s.tabs} auryn-detail-tabs`}
            data-selection-navigation
            data-nested-navigation
            data-research-nav="detail"
            onKeyDown={(event) => navigateSelection(event)}
            aria-label={`${group} intelligence datasets`}
          >
            {choices.map(([id, label]) => (
              <button
                type="button"
                key={id}
                aria-pressed={dataset === id}
                onClick={() => setSelection(id)}
              >
                <span aria-hidden="true" data-nav-icon={label} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        )}
        {compact && choices.length > 1 && choices.length <= 3 && (
          <select
            data-phone-dataset=""
            aria-label="Dataset"
            value={dataset}
            onChange={(event) => setSelection(event.target.value)}
          >
            {choices.map(([id, label]) => (
              <option value={id} key={id}>
                {label}
              </option>
            ))}
          </select>
        )}
        {compact && (
          <details className={s.provider} data-info-disclosure>
            <summary aria-label="Data source details">ⓘ Source</summary>
            <p>
              Source:{" "}
              {dataset === "politicians"
                ? "SentiSense and EODHD"
                : "SentiSense"}
              . Dataset dates and coverage are shown with each result.
            </p>
          </details>
        )}
      </div>
      {(dataset as string) === "providerRating" ? (
        <ProviderRating key={symbol} symbol={symbol} />
      ) : (dataset as string) === "stockInsights" ? (
        <StockInsights key={symbol} symbol={symbol} />
      ) : dataset === "politicians" ? (
        <PublicOfficialsEvidence key={symbol} symbol={symbol} />
      ) : dataset === "documents" ? (
        <PublicationFeeds key={symbol} symbol={symbol} />
      ) : dataset === "aiReport" ? (
        <SentiSenseReport key={symbol} symbol={symbol} />
      ) : dataset === "tickerStories" ? (
        <SentiSenseStories key={symbol} symbol={symbol} />
      ) : dataset === "consensus" ? (
        <SentiSenseConsensus key={symbol} symbol={symbol} preview={false} />
      ) : (
        <Dataset
          key={`${symbol}:${dataset}`}
          symbol={symbol}
          dataset={dataset}
        />
      )}
      {dataset === "holders" && supplementalOwnership && (
        <OwnershipPicture research={supplementalOwnership} sourceRecords />
      )}
      {dataset === "analystActions" && <AnalystMarketActivity />}
      {dataset === "politicians" && (
        <>
          <PoliticianMembers />
          <PoliticianActivity />
        </>
      )}
      {dataset === "insiders" && (
        <InsiderAnalystEvidence
          key={`${symbol}-clusters`}
          symbol={symbol}
          kind="clusters"
        />
      )}
      {dataset === "analystCoverage" && (
        <InsiderAnalystEvidence
          key={`${symbol}-calls`}
          symbol={symbol}
          kind="calls"
        />
      )}
    </section>
  );
}
function Dataset({
  symbol,
  dataset,
}: {
  symbol: string;
  dataset: SentiSenseDataset;
}) {
  // Documented company-level estimate storage uses Alphabet's primary class.
  // Fetch and display that security explicitly; never remap data into GOOG models.
  const primaryClass = symbol === "GOOG" && dataset === "estimates";
  const evidenceSymbol = primaryClass ? "GOOGL" : symbol;
  const resource = useResource<SentiSenseResult>(
    `intelligence/${encodeURIComponent(evidenceSymbol)}?dataset=${dataset}`,
    undefined,
    60_000,
  );
  const result = resource.data;
  const verifiedPrimary =
    !primaryClass ||
    (result?.symbol === "GOOGL" &&
      result.data != null &&
      typeof result.data === "object" &&
      !Array.isArray(result.data) &&
      (result.data as { ticker?: unknown }).ticker === "GOOGL");
  const issue =
    !verifiedPrimary && result?.data != null
      ? {
          message: "Estimates are unverified for the primary share class.",
          retry: true,
        }
      : reportIssue(result, evidenceSymbol, dataset);
  const available = !issue && !resource.loading && !resource.error;
  const view = intelligenceView(dataset, available ? result?.data : undefined);
  const statement =
    dataset === "fundamentalsQuarterly" || dataset === "fundamentalsAnnual";
  const measuresAsRows =
    statement ||
    dataset === "fundamentalsCurrent" ||
    dataset === "float" ||
    dataset === "profile";
  const dateHeading = (title: string) => {
    if (dataset === "estimates" && title === "Consensus by period")
      return "Fiscal period ending";
    if (dataset === "estimates" || dataset === "earnings") return "Report date";
    if (statement) return "Period end";
    if (dataset === "insiders") return "Filed";
    return "Date";
  };
  const count = view.groups.reduce((n, g) => n + g.rows.length, 0);
  const tables = view.groups.map(
    (group, index) =>
      group.rows.length > 0 && (
        <section className={s.group} key={`${group.title}:${index}`}>
          {!measuresAsRows && (
            <div className={s.groupHeading}>
              <h4>{group.title}</h4>
              <span>{group.rows.length} displayed</span>
            </div>
          )}
          {statement && group.rows.length > 1 && (
            <p className={s.periodCount}>
              Compare {group.rows.length} periods{" "}
              <span aria-hidden="true">↔</span>
            </p>
          )}
          <IntelligenceTable
            rows={group.rows}
            title={group.title}
            dateHeading={dateHeading(group.title)}
            measuresAsRows={measuresAsRows}
          />
        </section>
      ),
  );
  return (
    <div className={s.content}>
      {primaryClass && (
        <p className={s.notice} role="note">
          <strong>GOOGL · Alphabet Class A estimates</strong>. The provider
          stores company estimates under its primary share class. These are
          GOOGL records, not GOOG Class C per-share estimates. No share-class
          conversion is assumed; this display does not replace GOOG prices or
          valuation inputs.
        </p>
      )}
      {dataset !== "options" && (
        <div className={s.intro}>
          {!measuresAsRows && <h3>{view.title}</h3>}
          {available && count > 0 && <p>{view.note}</p>}
          {available && dataset === "estimates" && (
            <details data-info-disclosure>
              <summary>Estimate sources and dates</summary>
              <p>
                Source: SentiSense analyst estimates. Fiscal period endings are
                not earnings announcement dates. Events uses a separate feed;
                dates and EPS may differ by reporting basis or update time.
                Values are not reconciled across feeds.
              </p>
            </details>
          )}
        </div>
      )}
      {resource.loading ? (
        <p className={s.state} role="status">
          Loading {view.title.toLowerCase()}…
        </p>
      ) : resource.error ? (
        <div className={s.state}>
          <p role="status">{resource.error}</p>
          <button
            type="button"
            className="button"
            onClick={resource.refresh}
            aria-label={`Retry ${view.title}`}
          >
            Retry {view.title}
          </button>
        </div>
      ) : issue ? (
        <div className={s.state}>
          <p role="status">{issue.message}</p>
          {issue.retry && (
            <button type="button" className="button" onClick={resource.refresh}>
              Retry {view.title}
            </button>
          )}
        </div>
      ) : (
        <>
          {result?.isPreview && (
            <p className={s.notice}>
              Limited provider preview. Coverage and fields may be reduced.
            </p>
          )}
          {dataset === "options" && (
            <OptionsPositioningOverview data={result?.data} />
          )}
          {dataset === "analystCoverage" && (
            <NamedAnalystProfiles key={symbol} data={result?.data} />
          )}
          {dataset === "holders" && (
            <OwnershipEvidenceMap symbol={symbol} data={result?.data} />
          )}
          {(dataset === "optionsHistory" || dataset === "optionsIntraday") && (
            <OptionsObservationChart
              data={result?.data}
              intraday={dataset === "optionsIntraday"}
            />
          )}
          {dataset === "kpis" && <CompanyKpiChart data={result?.data} />}
          {!count ? (
            <p className={s.state} role="status">
              {dataset === "fundamentalsCurrent" || statement
                ? `No reported figures available for ${evidenceSymbol}.`
                : `No records returned for ${evidenceSymbol}.`}
            </p>
          ) : dataset === "kpis" ? (
            <details>
              <summary>All source metric records</summary>
              {tables}
            </details>
          ) : dataset === "options" ? (
            <details data-research-disclosure>
              <summary>Detailed positioning observations</summary>
              {tables}
            </details>
          ) : (
            tables
          )}
          <details
            className={s.provenance}
            data-research-disclosure={dataset === "options" ? "" : undefined}
          >
            <summary>Evidence dates & coverage</summary>
            <dl className={s.provenanceFields}>
              <div>
                <dt>Source</dt>
                <dd>{result?.source ?? "SentiSense"}</dd>
              </div>
              <div>
                <dt>Evidence date</dt>
                <dd>{result?.asOf?.slice(0, 10) ?? "Not supplied"}</dd>
              </div>
              <div>
                <dt>Retrieved</dt>
                <dd>
                  {result?.retrievedAt ? (
                    <time dateTime={result.retrievedAt}>
                      {result.retrievedAt.slice(0, 19).replace("T", " ")} UTC
                    </time>
                  ) : (
                    "Not supplied"
                  )}
                </dd>
              </div>
              {result?.totalCount != null && (
                <div>
                  <dt>Coverage</dt>
                  <dd>
                    {result.totalCount.toLocaleString()} provider records in
                    scope; this view may be a subset.
                  </dd>
                </div>
              )}
            </dl>
          </details>
        </>
      )}
    </div>
  );
}
