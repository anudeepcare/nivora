"use client";
import { useMemo, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { researchAccuracy } from "@/lib/research-accuracy";
import { amount, percent, dateLabel } from "@/lib/format";
import { PACE_LEVELS } from "@/lib/pace-presentation";
import type { Research } from "@/lib/types";
import type { AtlasTarget } from "@/lib/reference-atlas";
import styles from "./CleanResearchOverview.module.css";

export default function CleanResearchOverview({
  research,
  chart,
  asOf,
  fiscalEnd,
  onTab,
  onPeers,
}: {
  research: Research;
  chart: ReactNode;
  asOf: number;
  fiscalEnd?: string;
  onTab: (tab: AtlasTarget) => void;
  onPeers?: () => void;
}) {
  const v = useMemo(
    () => researchAccuracy(research, asOf, fiscalEnd),
    [research, asOf, fiscalEnd],
  );
  const a = v.atlas,
    crypto = research.company.assetType === "crypto",
    currency = research.quote.currency;
  const reference = a.reference?.price;
  const price = (n: number | null | undefined) => amount(n, currency);
  const gap = (n: number) =>
    reference != null && reference > 0
      ? percent((n / reference - 1) * 100, true)
      : "—";
  const number = (m: (typeof v.metrics)[number]) =>
    m.unit === "money"
      ? amount(m.value, v.period?.currency ?? currency, true)
      : percent(m.value);
  return (
    <div className={styles.root} aria-label="Company research overview">
      <div className={styles.lead}>
        <section className={styles.chart} aria-label="Share price history">
          {chart}
        </section>
        <section className={styles.decision} aria-label="Investment decision">
          <div className={styles.kicker}>
            <img src="/pace-diamond.svg" width="20" height="20" alt="" /> AURYN
            decision
          </div>
          <h2>{a.actionLabels.entry}</h2>
          {a.actionLabels.entry !== a.actionLabels.holding && (
            <p className={styles.holding}>
              Existing holder: <b>{a.actionLabels.holding}</b>
            </p>
          )}
          <p className={styles.reason}>
            {a.context?.title ?? a.brief.business.title}
          </p>
          <button
            className={styles.pace}
            type="button"
            onClick={() => onTab("Pace")}
          >
            <span>
              <b>
                {a.pace == null
                  ? "Pace unavailable"
                  : `P${a.pace} · ${PACE_LEVELS[a.pace]}`}
              </b>
              <small>
                {a.paceDate ? dateLabel(a.paceDate) : "No qualifying reading"}
                {a.paceState === "forming" ? " · Provisional" : ""}
              </small>
            </span>
            <ChevronRight size={17} />
          </button>
          <div className={styles.risk}>
            <span>Key risk</span>
            <strong>{a.brief.risk}</strong>
          </div>
          {!crypto && v.analyst && (
            <button
              className={styles.analyst}
              type="button"
              onClick={() => onTab("Analysts")}
            >
              <span>
                Analyst consensus
                <small>Provider estimate · {dateLabel(v.analyst.asOf)}</small>
              </span>
              <span>
                <b>{price(v.analyst.target)}</b>
                <small>
                  {percent(v.analyst.change, true)} vs{" "}
                  {price(v.analyst.referencePrice)}
                </small>
              </span>
              <ArrowUpRight size={15} />
            </button>
          )}
          <details>
            <summary>Why this decision?</summary>
            <p>{a.context?.why ?? a.brief.business.reason}</p>
            <p>{a.context?.next ?? a.paceReason}</p>
            <small>Research conditions, not a personal recommendation.</small>
          </details>
        </section>
      </div>
      {!crypto && (
        <section className={styles.scenario} aria-label="Valuation scenarios">
          <header>
            <div>
              <h2>Valuation scenarios</h2>
              <p>
                {v.classification === "price-sensitivity"
                  ? "Price-anchored sensitivity · not independent fair value"
                  : v.classification === "conditional-model"
                    ? a.outcome.method
                    : "Fundamental price targets are not established"}
                {a.outcome.end ? ` · ${dateLabel(a.outcome.end)}` : ""}
              </p>
            </div>
            <button className={styles.link} onClick={() => onTab("Valuation")}>
              Explore valuation <ArrowUpRight size={15} />
            </button>
          </header>
          <div className={styles.cases}>
            {["Bear", "Base", "Bull"].map((label, i) => {
              const c = v.cases[i];
              return (
                <button
                  type="button"
                  key={label}
                  onClick={() => onTab("Valuation")}
                  data-tone={i === 0 ? "risk" : i === 2 ? "positive" : "base"}
                >
                  <span>{label}</span>
                  <strong>{c ? price(c.value) : "—"}</strong>
                  <small>{c ? gap(c.value) : "Inputs needed"}</small>
                </button>
              );
            })}
          </div>
          {v.cases.length > 0 && (
            <small className={styles.stamp}>
              Reference {price(reference)} · {dateLabel(a.reference?.asOf)} ·
              Conditional estimates, not forecasts.
            </small>
          )}
          {v.priceRisk && (
            <details>
              <summary>Historical price risk (not valuation)</summary>
              <div className={styles.riskRange}>
                {["Lower bound", "Reference price", "Upper bound"].map(
                  (label, i) => (
                    <div key={label}>
                      <span>{label}</span>
                      <b>{price(v.priceRisk!.values[i])}</b>
                    </div>
                  ),
                )}
              </div>
              <small>{v.priceRisk.note}</small>
            </details>
          )}
          <details>
            <summary>Model inputs and limits</summary>
            <p>{a.outcome.caveat}</p>
          </details>
        </section>
      )}
      {!crypto && (
        <section className={styles.financial} aria-label="Company financials">
          <header>
            <div>
              <h2>Business performance</h2>
              <p>
                {v.period
                  ? `${v.periodBasis} · ${dateLabel(v.period.end)} · ${v.period.currency}`
                  : "No comparable statement period available"}
              </p>
            </div>
            <button className={styles.link} onClick={() => onTab("Financials")}>
              Financial statements <ArrowUpRight size={15} />
            </button>
          </header>
          <div className={styles.metrics}>
            {v.metrics.map((m) => (
              <button
                key={m.key}
                onClick={() => onTab("Financials")}
                title={m.detail}
              >
                <span>{m.label}</span>
                <strong
                  data-negative={(m.value != null && m.value < 0) || undefined}
                >
                  {number(m)}
                </strong>
                <small>
                  {m.value == null
                    ? "Not available"
                    : m.key === "fcf"
                      ? "OCF less capex"
                      : v.periodBasis}
                </small>
              </button>
            ))}
          </div>
          <p className={styles.reason}>{a.brief.business.reason}</p>
        </section>
      )}
      <section className={styles.evidence} aria-label="Supporting research">
        <header>
          <h2>Data quality &amp; peer comparison</h2>
        </header>
        <div className={styles.links}>
          {onPeers && !crypto && (
            <button onClick={onPeers}>
              Compare peers
              <ChevronRight size={16} />
            </button>
          )}
        </div>
        <details>
          <summary>
            Data quality ·{" "}
            {v.checks.filter((c) => c.status === "conflicting").length
              ? "Review discrepancies"
              : `${v.checks.filter((c) => c.status === "available").length} of ${v.checks.length} checks available`}
          </summary>
          <dl>
            {v.checks.map((c) => (
              <div key={c.label}>
                <dt>
                  {c.label} <b data-state={c.status}>{c.status}</b>
                </dt>
                <dd>{c.detail}</dd>
              </div>
            ))}
            {!crypto && (
              <div>
                <dt>Market capitalization</dt>
                <dd>
                  {v.cap != null
                    ? `${amount(v.cap, currency, true)} · Reconciled`
                    : v.rawCap != null && v.listing.status !== "conflicting"
                      ? `${amount(v.rawCap, currency, true)} · Provider snapshot, not independently reconciled`
                      : v.listing.status === "conflicting"
                        ? "Conflicting share-count evidence; withheld"
                        : "Not available"}
                </dd>
              </div>
            )}
          </dl>
        </details>
      </section>
    </div>
  );
}
