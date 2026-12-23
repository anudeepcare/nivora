"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChartNoAxesCombined,
  Layers3,
  Gauge,
  Wallet,
} from "lucide-react";
import s from "./PublicResearchPreview.module.css";
const tabs = ["Overview", "Financials", "Valuation", "Pace"] as const;
type Tab = (typeof tabs)[number];
const statements = [
  { name: "Revenue", value: "$12.4B", note: "+14.8% year over year" },
  { name: "Operating margin", value: "24.6%", note: "Prior year 22.1%" },
  { name: "Free cash flow", value: "$2.1B", note: "After capital expenditure" },
  { name: "Net debt", value: "$1.3B", note: "Debt less cash" },
];
const cases = [
  { label: "Bear", value: "$78", gap: "−22%", tone: "bear" },
  { label: "Base", value: "$126", gap: "+26%", tone: "base" },
  { label: "Bull", value: "$164", gap: "+64%", tone: "bull" },
];
export default function PublicResearchPreview() {
  const [tab, setTab] = useState<Tab>("Overview");
  return (
    <section
      className={s.section}
      id="research-preview"
      aria-labelledby="public-research-heading"
    >
      <div className={s.intro}>
        <div>
          <h2 id="public-research-heading">Research at a glance.</h2>
          <p>
            See how AURYN connects the business, valuation and price conditions
            before you sign in.
          </p>
        </div>
        <Link href="/login?mode=signup">
          Explore your stocks <ArrowRight size={15} />
        </Link>
      </div>
      <div className={s.workspace}>
        <header className={s.header}>
          <div className={s.symbol}>
            <div className={s.logo}>
              <Layers3 size={22} />
            </div>
            <div>
              <h3>Illustrative Company</h3>
              <small>Fictional example · USD · not market data</small>
            </div>
          </div>
          <div className={s.quote}>
            <b>$100.00</b>
            <small>Example reference price</small>
          </div>
        </header>
        <nav className={s.tabs} aria-label="Sample research views">
          {tabs.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={tab === x}
              onClick={() => setTab(x)}
            >
              {x}
            </button>
          ))}
        </nav>
        {tab === "Overview" && (
          <>
            <div className={s.summary}>
              <div>
                <Gauge size={18} />
                <span>Entry timing</span>
                <strong>P2 · Start small</strong>
                <small>Illustrative condition only</small>
              </div>
              <div>
                <Layers3 size={18} />
                <span>Atlas model</span>
                <strong>Undervalued</strong>
                <small>+26% model-relative</small>
              </div>
              <div>
                <ChartNoAxesCombined size={18} />
                <span>Analyst consensus</span>
                <strong>$132.00</strong>
                <small>Separate example estimate</small>
              </div>
            </div>
            <Cases />
            <div className={s.facts}>
              {statements.map((x) => (
                <div key={x.name}>
                  <span>{x.name}</span>
                  <strong>{x.value}</strong>
                  <small>{x.note}</small>
                </div>
              ))}
            </div>
          </>
        )}
        {tab === "Financials" && (
          <div className={s.facts}>
            {statements.map((x) => (
              <div key={x.name}>
                <span>{x.name}</span>
                <strong>{x.value}</strong>
                <small>{x.note}</small>
              </div>
            ))}
          </div>
        )}
        {tab === "Valuation" && (
          <>
            <Cases />
            <div className={s.explanation}>
              <b>Example assumptions</b>
              <p>
                Bear: slower growth and lower margins. Base: sustained operating
                performance. Bull: stronger growth and improved cash generation.
                Model values are not analyst price targets.
              </p>
            </div>
          </>
        )}
        {tab === "Pace" && (
          <>
            <div className={s.pace}>
              {["Pause", "Watch", "Start small", "Build", "Deep zone"].map(
                (x, i) => (
                  <div key={x} data-active={i === 2}>
                    <b>P{i}</b>
                    <span>{x}</span>
                  </div>
                ),
              )}
            </div>
            <div className={s.explanation}>
              <Wallet size={18} />
              <p>
                Price conditions determine timing; valuation and business checks
                determine whether a contribution is eligible. This example does
                not recommend an investment.
              </p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
function Cases() {
  return (
    <div className={s.cases} aria-label="Illustrative bear base bull model">
      {cases.map((x) => (
        <div key={x.label} data-tone={x.tone}>
          <span>{x.label}</span>
          <strong>{x.value}</strong>
          <small>{x.gap}</small>
        </div>
      ))}
    </div>
  );
}
