"use client";
import RecordTable from "./RecordTable";
import evidenceScroll from "./EvidenceScroll.module.css";
import { customerText } from "@/lib/customer-language";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpRight, CalendarDays, Users, Building2 } from "lucide-react";
import type { Research, Filing } from "@/lib/types";
import type { EodNews } from "@/lib/eodhd";
import { amount, percent, dateLabel } from "@/lib/format";
import { useProduct, useResource } from "./Session";
import { Help, Source, DataStamp } from "./Ui";
import {
  estimateValue,
  earningsMultiple,
  upcomingEstimates,
} from "@/lib/evidence-display";
import { InvestmentCase } from "./ResearchSummary";

import { useGrow } from "./GrowCompany";
export function ProviderMetrics({
  research: r,
  compact = false,
}: {
  research: Research;
  compact?: boolean;
}) {
  const e = r.evidence;
  if (!e) return null;
  const multiple = (v: number | null | undefined) =>
    v == null ? "—" : `${v.toFixed(1)}×`;
  const rows = [
    [
      "Market cap",
      amount(e.highlights.MarketCapitalization, r.quote.currency, true),
      "Provider-reported market capitalization, as of the provider update.",
    ],
    [
      "Reported P/E",
      earningsMultiple(e.multiples.TrailingPE),
      "Provider-reported trailing price/earnings ratio. A negative earnings base may make this unavailable.",
    ],
    [
      "Reported forward P/E",
      earningsMultiple(e.multiples.ForwardPE),
      "Provider-reported ratio based on estimated future earnings, not reported results.",
    ],
    [
      "EV / revenue",
      multiple(e.multiples.EnterpriseValueRevenue),
      "Enterprise value divided by reported revenue.",
    ],
    [
      "EV / EBITDA",
      multiple(e.multiples.EnterpriseValueEbitda),
      "Enterprise value relative to EBITDA; debt, capital intensity and adjustments still matter.",
    ],
    [
      "Price / book",
      multiple(e.multiples.PriceBookMRQ),
      "Market price relative to book equity. Use cautiously for intangible-heavy businesses.",
    ],
    [
      "ROE · TTM",
      percent(
        e.highlights.ReturnOnEquityTTM == null
          ? null
          : e.highlights.ReturnOnEquityTTM * 100,
      ),
      "Provider-reported return on equity. Leverage and low equity can inflate this measure.",
    ],
    [
      "Dividend yield",
      percent(
        e.highlights.DividendYield == null
          ? null
          : e.highlights.DividendYield * 100,
      ),
      "Provider-reported dividend yield. Future dividends are not guaranteed.",
    ],
  ];
  return (
    <section>
      <header className="au-section-head">
        <h2>{compact ? "Market context" : "Valuation in context"}</h2>
        <DataStamp source="EODHD fundamentals" asOf={e.updatedAt} />
      </header>
      <div className="market-metrics">
        {rows.slice(0, compact ? 4 : 8).map(([label, value, help]) => (
          <div key={label}>
            <span>
              {label}
              <Help label={label}>{help}</Help>
            </span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      {!compact && <Consensus research={r} />}
    </section>
  );
}
export function Consensus({ research: r }: { research: Research }) {
  const e = r.evidence;
  if (!e) return null;
  const c = e.consensus;
  const votes = [
    { label: "Strong buy", n: c.strongBuy, color: "var(--teal)" },
    { label: "Buy", n: c.buy, color: "#5cb9a2" },
    { label: "Hold", n: c.hold, color: "var(--blue)" },
    { label: "Sell", n: c.sell, color: "var(--amber)" },
    { label: "Strong sell", n: c.strongSell, color: "var(--red)" },
  ];
  const total = votes.reduce((s, v) => s + Math.max(0, v.n ?? 0), 0);
  return (
    <section className="au-panel consensus">
      <div className="au-panel-head">
        <div>
          <h3>Analyst expectations</h3>
          <small>
            Consensus is an opinion, separate from AURYN’s scenarios.
          </small>
        </div>
        <Help label="Analyst consensus">
          Analyst consensus and targets may update at different times from
          prices. A target is not fair value or a guaranteed return. The
          provider update date is not necessarily the date of each analyst
          report.
        </Help>
      </div>
      <div className="au-between">
        <div>
          <small>Consensus target · quote currency</small>
          <div className="au-metric-value">
            {r.company.foreignListing
              ? "Currency review required"
              : amount(c.target, r.quote.currency)}
          </div>
        </div>
        <div>
          <small>Analysts reporting</small>
          <div className="au-metric-value">{total || "—"}</div>
        </div>
      </div>
      {total > 0 ? (
        <>
          <div className="vote-bar">
            {votes
              .filter((x) => (x.n ?? 0) > 0)
              .map((v) => (
                <span
                  key={v.label}
                  style={{
                    width: `${(v.n! / total) * 100}%`,
                    background: v.color,
                  }}
                  title={`${v.label}: ${v.n}`}
                />
              ))}
          </div>
          <div className="vote-legend">
            {votes.map((v) => (
              <span key={v.label}>
                <i style={{ background: v.color }} />
                {v.label} {v.n ?? "—"}
              </span>
            ))}
          </div>
        </>
      ) : (
        <p className="au-caption">
          No rating distribution returned for this company.
        </p>
      )}
    </section>
  );
}
export function Forecasts({ research: r }: { research: Research }) {
  const [annual, setAnnual] = useState(true),
    e = r.evidence;
  const rows = upcomingEstimates(r, annual);
  if (!e) return null;
  return (
    <section className="au-panel">
      <header className="au-panel-head">
        <div>
          <h2>What analysts expect next</h2>
          <p className="au-caption">
            Upcoming fiscal periods · consensus estimates
          </p>
        </div>
        <div className="au-segment">
          <button aria-pressed={annual} onClick={() => setAnnual(true)}>
            Annual
          </button>
          <button aria-pressed={!annual} onClick={() => setAnnual(false)}>
            Quarterly
          </button>
        </div>
      </header>
      {rows.length ? (
        <div className="table-scroll" tabIndex={0}>
          <RecordTable title="forecast estimates">
            <table>
              <thead>
                <tr>
                  <th>Period ending</th>
                  <th>Revenue estimate</th>
                  <th>EPS estimate</th>
                  <th>EPS range</th>
                  <th>Analysts</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.date + x.period}>
                    <td data-sort-value={x.date}>
                      {dateLabel(x.date)}
                      <small className="block">
                        {x.currency ?? "Provider units"}
                      </small>
                    </td>
                    <td>{estimateValue(x.revenue, x.currency, true)}</td>
                    <td>{estimateValue(x.eps, x.currency)}</td>
                    <td>
                      {x.epsLow != null && x.epsHigh != null
                        ? `${estimateValue(x.epsLow, x.currency)} – ${estimateValue(x.epsHigh, x.currency)}`
                        : "—"}
                    </td>
                    <td>{x.analysts ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </RecordTable>
        </div>
      ) : (
        <p className="au-caption">
          No {annual ? "annual" : "quarterly"} consensus estimates returned for
          this listing.
        </p>
      )}
      {rows.some((x) => !x.currency) && (
        <p className="footnote">
          Figures without a currency use the provider’s stated numeric basis.
          Currency was not supplied; these are not assumed to be USD.
        </p>
      )}
    </section>
  );
}
function Earnings({ research: r }: { research: Research }) {
  const e = r.evidence;
  if (!e) return null;
  const rows = e.earnings.slice(0, 6);
  return (
    <section className="au-panel">
      <header className="au-panel-head">
        <h2>Earnings & catalysts</h2>
        <Help label="Earnings and catalysts">
          Report dates may change. EPS actual and estimate are provider values
          and may use an adjusted basis. A future report has no actual result.
          Surprises are relative to the estimate, not predictions of price
          reaction.
        </Help>
      </header>
      {e.filedEps && (
        <p>
          <strong>
            GAAP diluted EPS {amount(e.filedEps.value, e.filedEps.currency)}
          </strong>{" "}
          · Quarter ended {dateLabel(e.filedEps.period)} · {e.filedEps.source}
          {e.filedEps.quarterCheck === "cross-checked" &&
            " · Q4 · statement cross-check"}
        </p>
      )}
      {rows.length ? (
        <div className="earnings-rows">
          {rows.map((x) => (
            <div className="earnings-row" key={x.date + x.period}>
              <div>
                <b>{dateLabel(x.date)}</b>
                <small>
                  {x.time || "Time not reported"} · Period {x.period}
                </small>
              </div>
              <div>
                <small>Actual / estimate EPS · provider basis</small>
                <b>
                  {x.actual == null ? "Not reported" : x.actual.toFixed(2)} /{" "}
                  {x.estimate == null ? "—" : x.estimate.toFixed(2)}
                </b>
              </div>
              <span
                className={
                  x.basisReview || x.surprise == null
                    ? "muted"
                    : x.surprise < 0
                      ? "au-negative"
                      : "au-positive"
                }
              >
                {x.basisReview ? "Review EPS basis" : percent(x.surprise, true)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="au-caption">No earnings schedule returned.</p>
      )}
    </section>
  );
}
function Ownership({ research: r }: { research: Research }) {
  const e = r.evidence;
  if (!e) return null;
  return (
    <section className="au-panel">
      <header className="au-panel-head">
        <h2>Who owns the company?</h2>
        <Help label="Institutional ownership">
          Positions are reported with a delay and may already have changed.
          Institutional ownership is not proof of future performance or current
          buying pressure. Percentages come from the provider.
        </Help>
      </header>
      <div className="ownership-totals">
        <div>
          <Users size={19} />
          <span>
            <small>Institutions</small>
            <b>{percent(e.ownership.institutions)}</b>
          </span>
        </div>
        <div>
          <Building2 size={19} />
          <span>
            <small>Insiders</small>
            <b>{percent(e.ownership.insiders)}</b>
          </span>
        </div>
      </div>
      {e.holders.length ? (
        <div className="ownership-list">
          {e.holders.slice(0, 6).map((x) => (
            <div key={x.name}>
              <span>
                {x.name}
                <small>Reported {dateLabel(x.date)}</small>
              </span>
              <div className="ownership-track">
                <i
                  style={{
                    width: `${Math.min(100, Math.max(0, x.percent ?? 0) * 5)}%`,
                  }}
                />
              </div>
              <b>{percent(x.percent)}</b>
            </div>
          ))}
        </div>
      ) : (
        <p className="au-caption">Holder-level positions were not returned.</p>
      )}
      {e.insiders.length > 0 && (
        <div className="table-scroll support">
          <h3>Reported insider transactions</h3>
          <RecordTable title="insider transactions">
            <table>
              <thead>
                <tr>
                  <th>Person / reported date</th>
                  <th>Code</th>
                  <th>Shares</th>
                  <th>Price</th>
                </tr>
              </thead>
              <tbody>
                {e.insiders.slice(0, 6).map((x, i) => (
                  <tr key={x.date + x.name + i}>
                    <td>
                      {x.name}
                      <small className="block">{dateLabel(x.date)}</small>
                    </td>
                    <td>{x.code}</td>
                    <td>{x.change?.toLocaleString() ?? "—"}</td>
                    <td>{amount(x.price, r.quote.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </RecordTable>
          <p className="au-caption">
            P: purchase · S: sale · A: award · M: exercise · F: withholding.
            Other codes require reviewing the filing.
          </p>
        </div>
      )}
    </section>
  );
}
// Headlines are rendered as text. Never interpret provider markup as HTML.
function newsText(text: string) {
  const codes: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    apos: "'",
    quot: '"',
    nbsp: " ",
    rsquo: "’",
    lsquo: "‘",
    ldquo: "“",
    rdquo: "”",
    ndash: "–",
    mdash: "—",
  };
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (entity, key: string) => {
      if (key[0] !== "#") return codes[key.toLowerCase()] ?? entity;
      const hex = key[1]?.toLowerCase() === "x";
      const n = Number.parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10);
      return n >= 32 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff)
        ? String.fromCodePoint(n)
        : entity;
    },
  );
}
function CoverageList({
  records,
  kind,
}: {
  records: ReactNode[];
  kind: "articles" | "filings";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open ? records : records.slice(0, 4)}
      {records.length > 4 && (
        <button
          type="button"
          data-record-toggle=""
          aria-expanded={open}
          onClick={(e) => {
            const button = e.currentTarget;
            setOpen(!open);
            requestAnimationFrame(() => {
              if (
                !button.isConnected ||
                button.getAttribute("aria-expanded") !== String(!open)
              )
                return;
              if (open)
                button.scrollIntoView({
                  block: "nearest",
                  behavior: "instant",
                });
              else if (button.matches(":focus-visible")) {
                const added = button.parentElement?.querySelectorAll("a")[4];
                added?.focus({ preventScroll: true });
                added?.scrollIntoView({
                  block: "nearest",
                  behavior: "instant",
                });
              }
            });
          }}
        >
          {open
            ? "Show fewer " + kind
            : "Show all " + records.length + " " + kind}
        </button>
      )}
    </>
  );
}

export function NewsAndFilings({
  research: r,
  additionalEvidence,
}: {
  research: Research;
  additionalEvidence?: ReactNode;
}) {
  const { demo } = useProduct();
  const preview = useMemo(
    () =>
      demo
        ? {
            items: [],
            source: "Illustrative preview",
            retrievedAt: r.retrievedAt,
          }
        : undefined,
    [demo, r.retrievedAt],
  );
  const news = useResource<EodNews>(
    `news?symbol=${encodeURIComponent(r.company.symbol)}`,
    preview,
    3600000,
  );
  const demoFilings = useMemo(
    () => (demo ? { filings: r.filings, issues: [] } : undefined),
    [demo, r.filings],
  );
  const filings = useResource<{ filings: Filing[]; issues: string[] }>(
    r.company.assetType === "stock"
      ? `filings?symbol=${encodeURIComponent(r.company.symbol)}`
      : null,
    demoFilings,
    3600000,
  );
  const newestFirst = (a: { date: string }, b: { date: string }) =>
    (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);
  const filingLabel = (filing: Filing) => {
    if (/^10-Q(?:\/A)?$/i.test(filing.form)) return "Quarterly report";
    if (/^10-K(?:\/A)?$/i.test(filing.form)) return "Annual report";
    if (/^8-K(?:\/A)?$/i.test(filing.form)) return "Current report";
    return newsText(filing.title);
  };
  // Two subgrids share as many tracks as each list actually displays.
  const tracks = (count = 0) =>
    ({
      "--short-rows": count ? 1 + Math.min(4, count) + Number(count > 4) : 2,
      "--all-rows": 2 + count,
    }) as React.CSSProperties;
  return (
    <div
      className={
        additionalEvidence
          ? "au-two coverage-grid evidence-with-activity"
          : "au-two coverage-grid"
      }
    >
      <section
        className="au-panel"
        data-sources="articles"
        style={tracks(news.data?.items.length)}
      >
        <header className="au-panel-head">
          <h2>Recent coverage</h2>
          <small>
            {news.data?.items.length
              ? news.data.items.length +
                (news.data.items.length === 1 ? " article" : " articles")
              : ""}
          </small>
        </header>
        {news.data?.items.length ? (
          <div
            className={evidenceScroll.region}
            tabIndex={0}
            role="region"
            aria-label="Recent coverage articles"
          >
            {(() => {
              const records = [...news.data.items]
                .sort(newestFirst)
                .map((n, i) => (
                  <a
                    className="source-row"
                    key={n.url + i}
                    href={n.url}
                    title={newsText(n.title)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>
                      <small>{dateLabel(n.date)}</small>
                      <strong>{newsText(n.title)}</strong>
                    </span>
                    <ArrowUpRight size={17} />
                  </a>
                ));
              return (
                <CoverageList
                  key={r.company.symbol}
                  records={records}
                  kind="articles"
                />
              );
            })()}
          </div>
        ) : (
          <p className="au-caption">
            {news.loading
              ? "Loading recent coverage…"
              : news.error || "No recent articles returned."}
          </p>
        )}
      </section>
      {r.company.assetType === "stock" && (
        <section
          className="au-panel"
          data-sources="filings"
          style={tracks(filings.data?.filings.length)}
        >
          <header className="au-panel-head">
            <h2>Source filings</h2>
            <small>
              {filings.data?.filings.length
                ? filings.data.filings.length +
                  (filings.data.filings.length === 1 ? " filing" : " filings")
                : ""}
            </small>
          </header>
          {filings.data?.filings.length ? (
            <div
              className={evidenceScroll.region}
              tabIndex={0}
              role="region"
              aria-label="Source filing records"
            >
              {(() => {
                const records = [...filings.data.filings]
                  .sort(newestFirst)
                  .map((f) => (
                    <a
                      className="source-row"
                      key={f.url}
                      href={f.url}
                      title={f.title}
                      aria-label={`${f.form} · ${dateLabel(f.date)} · ${f.title}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span>
                        <small>
                          {f.form} · {dateLabel(f.date)}
                        </small>
                        <strong>{filingLabel(f)}</strong>
                      </span>
                      <ArrowUpRight size={17} />
                    </a>
                  ));
                return (
                  <CoverageList
                    key={r.company.symbol}
                    records={records}
                    kind="filings"
                  />
                );
              })()}
            </div>
          ) : (
            <p className="au-caption">
              {filings.loading
                ? "Loading disclosures…"
                : filings.error ||
                  filings.data?.issues.join(" ") ||
                  "No source filings returned."}
            </p>
          )}
        </section>
      )}
      {additionalEvidence}
    </div>
  );
}
function CorporateActions({ symbol }: { symbol: string }) {
  const dividends = useGrow(symbol, "dividends"),
    splits = useGrow(symbol, "splits");
  return (
    <div className="au-two">
      <section className="au-panel">
        <header className="au-panel-head">
          <h2>Dividends</h2>
          <small>Ex-dividend date · cash per share</small>
        </header>
        {dividends.data?.dividends.length ? (
          dividends.data.dividends.slice(0, 5).map((x, i) => (
            <div className="source-row" key={x.date + i}>
              <span>{dateLabel(x.date)}</span>
              <b>
                {dividends.data?.currency
                  ? amount(x.amount, dividends.data.currency)
                  : (x.amount?.toFixed(4) ?? "—")}
              </b>
            </div>
          ))
        ) : (
          <p className="au-caption">
            {dividends.loading
              ? "Loading…"
              : dividends.error || "No dividend records returned."}
          </p>
        )}
        <p className="au-caption">
          {customerText(dividends.data?.source)}
          {!dividends.data?.currency
            ? " · Currency not supplied by this endpoint."
            : ""}
        </p>
      </section>
      <section className="au-panel">
        <header className="au-panel-head">
          <h2>Stock splits</h2>
          <small>Last five years</small>
        </header>
        {splits.data?.splits.length ? (
          splits.data.splits.slice(0, 5).map((x, i) => (
            <div className="source-row" key={x.date + i}>
              <span>{dateLabel(x.date)}</span>
              <b>{x.description}</b>
            </div>
          ))
        ) : (
          <p className="au-caption">
            {splits.loading
              ? "Loading…"
              : splits.error || "No splits returned in this period."}
          </p>
        )}
        <p className="au-caption">
          Saved share quantities and cost basis are not changed automatically.
        </p>
      </section>
    </div>
  );
}
export function ResearchThesis({ research: r }: { research: Research }) {
  const e = r.evidence,
    crypto = r.company.assetType === "crypto";
  return (
    <div className="au-stack">
      {!crypto && (
        <>
          <section className="au-panel">
            <header className="au-panel-head">
              <div>
                <h2>The business behind the ticker</h2>
                <p className="au-caption">
                  {e?.profile.sector || r.company.sector}{" "}
                  {e?.profile.industry ? `· ${e.profile.industry}` : ""}
                </p>
              </div>
              {e?.profile.website && (
                <Source href={e.profile.website}>Company website</Source>
              )}
            </header>
            <p className="business-intro">
              {(
                e?.profile.description ||
                r.company.description ||
                "A company description was not returned."
              ).slice(0, 600)}
              {(e?.profile.description?.length ?? 0) > 600 ? "…" : ""}
            </p>
            <p className="au-caption">
              {e?.profile.country}
              {e?.profile.employees != null
                ? ` · ${e.profile.employees.toLocaleString()} employees`
                : ""}{" "}
              <DataStamp source="EODHD company profile" asOf={e?.updatedAt} />
            </p>
          </section>
          <InvestmentCase research={r} />
          <div className="au-two">
            <Ownership research={r} />
            <Consensus research={r} />
          </div>
          <Earnings research={r} />
          <CorporateActions symbol={r.company.symbol} />
        </>
      )}
      <NewsAndFilings research={r} />
    </div>
  );
}
