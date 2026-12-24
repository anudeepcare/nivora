"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import type { FinancialPeriod, Research } from "@/lib/types";
import { readResource } from "@/lib/resource-cache";
import { verifiedResearch } from "@/lib/comparison";
import { financialPeriods } from "@/lib/engine";
import { ttmPeriods, quarterFacts } from "@/lib/research-depth";
import { amount, percent } from "@/lib/format";
import { researchLink } from "@/lib/approved-workspace";
import { useProduct } from "./Session";
import { MiniChart } from "./Charts";
import Search from "./Search";
import { Help } from "./Ui";
import style from "./CleanResearchOverview.module.css";
const fields: {
  key: keyof FinancialPeriod;
  label: string;
  percent?: boolean;
  color: string;
}[] = [
  { key: "revenue", label: "Revenue", color: "blue" },
  { key: "netIncome", label: "Net income", color: "violet" },
  { key: "margin", label: "Operating margin", percent: true, color: "teal" },
  { key: "fcf", label: "Free cash flow", color: "teal" },
  { key: "debt", label: "Debt", color: "amber" },
  { key: "grossMargin", label: "Gross margin", percent: true, color: "violet" },
  { key: "cash", label: "Cash", color: "blue" },
];
export default function StudioChartLab() {
  const { cache, demo } = useProduct();
  const [symbols, setSymbols] = useState<string[]>([]);
  const [rows, setRows] = useState<Research[]>([]);
  const [metric, setMetric] = useState("revenue");
  const [period, setPeriod] = useState("annual");
  const [active, setActive] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const m = fields.find((f) => f.key === metric)!;
  async function run() {
    if (!symbols.length || busy) return;
    setBusy(true);
    setError("");
    setRows([]);
    setActive([...symbols]);
    const results = await Promise.allSettled(
      symbols.map((symbol) =>
        demo
          ? Promise.resolve(demo.research[symbol])
          : readResource<Research>(
              cache,
              "research/" + encodeURIComponent(symbol.replace("/", "-")),
              300000,
              () =>
                api<Research>(
                  "research/" + encodeURIComponent(symbol.replace("/", "-")),
                ),
            ),
      ),
    );
    const ok: Research[] = [];
    const unavailable: string[] = [];
    results.forEach((r, i) => {
      if (r.status === "fulfilled" && verifiedResearch(r.value, symbols[i]))
        ok.push(r.value);
      else unavailable.push(symbols[i]);
    });
    setRows(ok);
    if (unavailable.length)
      setError("Research unavailable for " + unavailable.join(", "));
    setBusy(false);
  }
  return (
    <section className="studio-panel">
      <header className="studio-head">
        <div className="number-first-title">
          <h2>Chart lab</h2>
          <small>{symbols.length}/4</small>
          <Help label="Chart comparisons">
            <p>
              Compare up to four companies. Each chart uses its own scale and
              reporting currency. Fiscal periods can end on different dates.
            </p>
          </Help>
        </div>
        <Link href={prefix + "/compare"}>Full comparison</Link>
      </header>
      <Search
        large
        onSelect={(symbol) => {
          if (!symbols.includes(symbol) && symbols.length < 4)
            setSymbols((prev) => [...prev, symbol]);
        }}
      />
      <div className="studio-tabs" aria-label="Selected companies">
        {symbols.map((symbol) => (
          <button
            key={symbol}
            disabled={busy}
            onClick={() =>
              setSymbols((list) => list.filter((x) => x !== symbol))
            }
          >
            {symbol} ×
          </button>
        ))}
        <button disabled={busy || !symbols.length} onClick={() => void run()}>
          {busy ? "Loading…" : "Load charts"}
        </button>
      </div>
      <div className="studio-head">
        <label>
          Measure{" "}
          <select value={metric} onChange={(e) => setMetric(e.target.value)}>
            {fields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Period{" "}
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="annual">Annual</option>
            <option value="quarterly">Quarterly</option>
            <option value="ttm">TTM</option>
          </select>
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {active.join() !== symbols.join() && rows.length > 0 && (
        <p role="status">
          Selection changed. Load charts to refresh the comparison.
        </p>
      )}
      <div className={style.bottomGrid}>
        {rows.map((r) => {
          const source =
            period === "ttm"
              ? ttmPeriods(r.facts, r.retrievedAt)
              : financialPeriods(
                  period === "quarterly"
                    ? [
                        ...quarterFacts(r.facts, r.retrievedAt),
                        ...r.facts.filter((f) => f.scope === "instant"),
                      ]
                    : r.facts,
                  period === "quarterly" ? "quarterly" : "annual",
                  r.retrievedAt,
                );
          const latest = source.at(-1);
          const data = source
            .filter(
              (row) =>
                row.currency === latest?.currency && row.basis === latest.basis,
            )
            .slice(-8);
          const values = data.map((row) =>
            typeof row[m.key] === "number" && Number.isFinite(row[m.key])
              ? (row[m.key] as number)
              : null,
          );
          return (
            <article className={style.factsPanel} key={r.company.symbol}>
              <header>
                <h2>
                  <Link href={researchLink(r.company.symbol, prefix)}>
                    {r.company.symbol}
                  </Link>{" "}
                  · {m.label}
                </h2>
                <small>
                  {latest?.currency} · {latest?.basis}
                </small>
              </header>
              <strong>
                {m.percent
                  ? percent(values.at(-1))
                  : amount(values.at(-1), latest?.currency, true)}
              </strong>
              <MiniChart
                values={values}
                labels={data.map((p) =>
                  period === "annual" ? p.end.slice(0, 4) : p.end.slice(2, 7),
                )}
                bars={!m.percent}
                color={m.color}
              />
              <details>
                <summary>Exact reported values</summary>
                <dl className={style.metricTable}>
                  {data.map((row, i) => (
                    <div key={row.end + i}>
                      <dt>{row.end}</dt>
                      <dd>
                        {m.percent
                          ? percent(values[i])
                          : amount(values[i], row.currency, true)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            </article>
          );
        })}
      </div>
    </section>
  );
}
