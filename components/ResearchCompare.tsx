"use client";
import RecordTable from "./RecordTable";
import ui from "./CompareReference.module.css";
import ReportButton from "./ReportButton";
import { DeviceBrief } from "./LocalInsight";
import { useState, useEffect } from "react";
import type { PeerCandidate } from "@/lib/market-context";
import type { Research } from "@/lib/types";
import { peerContext } from "@/lib/research-integrity";
import { comparisonRows } from "@/lib/research-workbench";
import { readResource } from "@/lib/resource-cache";
import { api } from "@/lib/client";
import { symbolInput, amount, percent, dateLabel } from "@/lib/format";
import { useProduct } from "./Session";
import { Help, Notice, SecurityLogo } from "./Ui";
import { downloadCsv } from "./ResearchWorkbench";
export default function ResearchCompare({
  research: r,
  suggestions = [],
}: {
  research: Research;
  suggestions?: PeerCandidate[];
}) {
  const { cache, demo } = useProduct();
  const [symbol, setSymbol] = useState(""),
    [reports, setReports] = useState<Research[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    setReports([]);
    setMessage("");
  }, [r.company.symbol]);
  const items = [
      r,
      ...reports.filter((x) => x.company.symbol !== r.company.symbol),
    ].slice(0, 6),
    rows = comparisonRows(items),
    peers = peerContext(items);
  async function addSymbol(input: string) {
    if (busy) return;
    setMessage("");
    try {
      const s = symbolInput(input);
      if (items.some((x) => x.company.symbol === s))
        throw Error("This company is already shown.");
      if (items.length >= 6) throw Error("Compare up to six companies.");
      setBusy(true);
      const key = `research/${encodeURIComponent(s.replace("/", "-"))}`;
      const value = demo
        ? demo.research[s]
        : await readResource<Research>(cache, key, 300000, () =>
            api<Research>(key),
          );
      if (!value) throw Error("No report available for this symbol.");
      setReports((old) => [...old, value]);
      setSymbol("");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Comparison unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="compare-workspace">
      {items.length > 1 && (
        <ReportButton
          label="Comparison PDF"
          make={() => ({
            name: "Comparison",
            date: new Date().toISOString(),
            sheets: [
              {
                title: "Company comparison",
                sub: "Quote currencies and times may differ · report observations",
                rows: items.map((i) => ({
                  label: i.company.symbol,
                  value: [
                    i.company.name,
                    i.quote.price ?? "Unavailable",
                    i.quote.currency,
                    i.quote.asOf,
                    i.quote.stale ? "Older quote" : "",
                    i.snapshot?.valuation,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                })),
              },
            ],
          })}
        />
      )}
      <DeviceBrief
        key={
          items.length > 1
            ? items
                .map((i) =>
                  [
                    i.company.symbol,
                    i.retrievedAt,
                    i.snapshot?.valuation,
                    ...(i.snapshot?.risks || []),
                  ].join(" "),
                )
                .join("\n")
            : ""
        }
        text={
          items.length > 1
            ? items
                .map((i) =>
                  [
                    i.company.symbol,
                    i.retrievedAt,
                    i.snapshot?.valuation,
                    ...(i.snapshot?.risks || []),
                  ].join(" "),
                )
                .join("\n")
            : ""
        }
      />
      <header className="section-head">
        <div>
          <div className="number-first-title">
            <h3>Peer comparison</h3>
            <Help label="Peer comparison methods">
              <p>
                Medians require at least three selected peers in one sector with
                aligned currencies and dates. They cover your selection only.
              </p>
              <p>
                TTM periods take priority. Check scope, basis, currency and
                dates before comparing annual figures.
              </p>
            </Help>
          </div>
        </div>
      </header>
      <div className="peer-candidates">
        {suggestions
          .filter((p) => !items.some((x) => x.company.symbol === p.symbol))
          .map((p) => (
            <button
              className="button"
              key={p.symbol}
              disabled={busy || items.length >= 6}
              onClick={() => addSymbol(p.symbol)}
            >
              <SecurityLogo symbol={p.symbol} size={22} /> + {p.symbol}
              <small>{p.name}</small>
            </button>
          ))}
      </div>
      <form
        className="compare-form"
        onSubmit={(e) => {
          e.preventDefault();
          void addSymbol(symbol);
        }}
      >
        <label htmlFor="compare-symbol">
          Company ticker
          <input
            id="compare-symbol"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="Add a peer ticker"
            maxLength={18}
            autoCapitalize="characters"
            autoComplete="off"
          />
        </label>
        <button
          className="button"
          disabled={busy || items.length >= 6 || !symbol.trim()}
        >
          {busy ? "Loading…" : "Add comparison"}
        </button>
      </form>
      {message && <Notice>{message}</Notice>}
      {peers.eligible && (
        <dl className={ui.peerStats}>
          <div>
            <dt>Selected · {peers.sector}</dt>
            <dd>{peers.count}</dd>
          </div>
          <div>
            <dt>Median operating margin</dt>
            <dd>{percent(peers.marginMedian)}</dd>
          </div>
          <div>
            <dt>Median FCF yield</dt>
            <dd>{percent(peers.fcfYieldMedian)}</dd>
          </div>
        </dl>
      )}
      <div
        className={`table-scroll ${ui.peers}`}
        role="region"
        aria-label="Peer comparison"
        tabIndex={0}
      >
        <RecordTable title="company comparison" matrix>
          <table>
            <thead>
              <tr>
                <th>Measure</th>
                {rows.map((row) => (
                  <th key={row.symbol}>
                    <div className="comparison-identity">
                      <SecurityLogo symbol={row.symbol} size={28} />
                      {row.symbol}
                    </div>
                    {row.symbol !== r.company.symbol && (
                      <button
                        className="text-button small"
                        aria-label={`Remove ${row.symbol}`}
                        onClick={() =>
                          setReports((old) =>
                            old.filter((x) => x.company.symbol !== row.symbol),
                          )
                        }
                      >
                        Remove
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  "revenue",
                  "margin",
                  "fcfMargin",
                  "netDebt",
                  "forwardPE",
                  "atlasBear",
                  "atlasBase",
                  "atlasBull",
                  "atlasGap",
                  "atlasStatus",
                  "atlasDate",
                  "scope",
                  "basis",
                  "start",
                  "sector",
                  "end",
                  "currency",
                ] as const
              )
                .filter(
                  (key) =>
                    key.startsWith("atlas") ||
                    rows.some((row) => row[key] != null),
                )
                .map((key) => (
                  <tr key={key}>
                    <th>
                      {
                        {
                          scope: "Period scope",
                          basis: "Accounting basis",
                          start: "Period start",
                          sector: "Sector",
                          end: "Period end",
                          currency: "Reporting currency",
                          revenue: "Revenue",
                          margin: "Operating margin",
                          fcfMargin: "FCF margin",
                          netDebt: "Net debt",
                          forwardPE: "Forward P/E",
                          atlasBear: "Atlas bear",
                          atlasBase: "Atlas base",
                          atlasBull: "Atlas bull",
                          atlasGap: "Atlas value vs close",
                          atlasStatus: "Atlas valuation",
                          atlasDate: "Atlas reference date",
                        }[key]
                      }
                    </th>
                    {rows.map((row) => (
                      <td key={row.symbol}>
                        {key === "end" || key === "start" || key === "atlasDate"
                          ? row[key]
                            ? dateLabel(row[key])
                            : "—"
                          : key === "atlasBear" ||
                              key === "atlasBase" ||
                              key === "atlasBull"
                            ? amount(row[key], row.atlasCurrency)
                            : key === "atlasGap"
                              ? percent(row[key], true)
                              : key === "revenue" || key === "netDebt"
                                ? amount(
                                    row[key],
                                    row.currency ?? undefined,
                                    true,
                                  )
                                : key === "margin" || key === "fcfMargin"
                                  ? percent(row[key])
                                  : key === "forwardPE"
                                    ? row[key] == null
                                      ? "—"
                                      : row[key]! > 0
                                        ? `${row[key]!.toFixed(1)}×`
                                        : "N/M"
                                    : (row[key] ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              <tr>
                <th>Comparability</th>
                {rows.map((row) => (
                  <td key={row.symbol}>
                    {row.comparable ? "Aligned" : "Mixed or incomplete"}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </RecordTable>
      </div>
      <button
        className="text-button"
        onClick={() =>
          downloadCsv("auryn-comparison.csv", [
            [
              "symbol",
              "sector",
              "period",
              "start",
              "scope",
              "basis",
              "currency",
              "revenue",
              "operating_margin_pct",
              "fcf_margin_pct",
              "net_debt",
              "forward_pe",
              "retrieved_at",
            ],
            ...rows.map((row) => [
              row.symbol,
              row.sector,
              row.end,
              row.start,
              row.scope,
              row.basis,
              row.currency,
              row.revenue,
              row.margin,
              row.fcfMargin,
              row.netDebt,
              row.forwardPE,
              row.asOf,
            ]),
          ])
        }
      >
        Download comparison
      </button>
    </section>
  );
}
