"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Layers3, Gauge, ChartNoAxesCombined } from "lucide-react";
import s from "./PublicPlaidOpening.module.css";
function Contours() {
  return (
    <svg
      className={s.contours}
      viewBox="0 0 1200 800"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="public-contour" x2="1" y2="1">
          <stop stopColor="#9e9aff" />
          <stop offset="1" stopColor="#72dae1" />
        </linearGradient>
      </defs>
      {Array.from({ length: 28 }, (_, i) => (
        <path
          key={i}
          d={`M ${-170 + i * 28} -30 C ${280 + i * 12} 170, ${40 + i * 23} 360, ${570 + i * 15} 430 S ${700 + i * 21} 750, ${1250 + i * 12} 810`}
          fill="none"
          stroke="url(#public-contour)"
          strokeOpacity=".24"
          strokeWidth="1"
        />
      ))}
    </svg>
  );
}
function ResearchSnapshot() {
  return (
    <div className={s.snapshot}>
      <div className={s.snapshotTop}>
        <div>
          <small>Illustrative company · not market data</small>
          <strong>Research overview</strong>
        </div>
        <div>
          <small>Reference price</small>
          <b>$100.00</b>
        </div>
      </div>
      <div className={s.snapshotRead}>
        <div className={s.atlasRead}>
          <Layers3 size={18} aria-hidden="true" />
          <div>
            <small>Atlas model</small>
            <strong>Undervalued</strong>
          </div>
          <b>+26%</b>
        </div>
        <div className={s.paceRead}>
          <Gauge size={18} aria-hidden="true" />
          <div>
            <small>Pace</small>
            <strong>Start small</strong>
          </div>
          <b>P2</b>
        </div>
      </div>
      <div className={s.snapshotCases}>
        {[
          ["Bear", "$78", "−22%", "bear"],
          ["Base", "$126", "+26%", "base"],
          ["Bull", "$164", "+64%", "bull"],
        ].map(([label, value, move, tone]) => (
          <div key={label} data-tone={tone}>
            <span>{label}</span>
            <b>{value}</b>
            <small>{move}</small>
          </div>
        ))}
      </div>
      <div className={s.snapshotMetrics}>
        <div>
          <span>Revenue growth</span>
          <b>+14.8%</b>
        </div>
        <div>
          <span>Operating margin</span>
          <b>24.6%</b>
        </div>
        <div>
          <span>Free cash flow</span>
          <b>$2.1B</b>
        </div>
      </div>
      <div className={s.snapshotConsensus}>
        <ChartNoAxesCombined size={17} aria-hidden="true" />
        <span>Separate analyst target</span>
        <b>$132</b>
      </div>
      <Link className={s.snapshotLink} href="/sample#research-preview">
        Explore the full research walkthrough{" "}
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}
export default function PublicPlaidOpening({ brand }: { brand: ReactNode }) {
  return (
    <>
      <div className={s.opening} data-entry="home">
        <header className={s.header} data-phone-header="home">
          <div className={s.nav} data-public-direct-nav="">
            <div className={s.brand}>{brand}</div>
            <nav className={s.direct} aria-label="Public navigation">
              <Link href="/sample#research-preview">Research</Link>
              <Link href="/pace">Pace</Link>
              <Link href="/portfolio-check">Portfolio</Link>
              <Link href="/sample#market-preview">Markets</Link>
              <Link href="/pricing">Pricing</Link>
            </nav>
            <div className={s.navActions}>
              <Link href="/login">Sign in</Link>
              <Link className={s.demo} href="/login?mode=signup">
                Get started
              </Link>
            </div>
          </div>
        </header>
        <section
          id="ap-main"
          aria-labelledby="ap-hero-heading"
          className={s.hero}
        >
          <Contours />
          <div data-studio-hero-copy="">
            <h1 id="ap-hero-heading">
              Know the business. <em>Know the value.</em>
            </h1>
            <p className={s.heroDescription}>
              Research stocks, estimate fair value with Atlas, and evaluate
              entry timing with Pace. Connect the evidence to your portfolio in
              one workspace.
            </p>
            <div data-start-actions="">
              <Link href="/login?mode=signup">
                Create an account <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <a
                href="/sample#research-preview"
                className={s.heroCta}
                data-demo-action=""
              >
                Explore the demo <ArrowRight size={17} aria-hidden="true" />
              </a>
            </div>
            <p className={s.heroNote}>
              Research only. Your investment decisions stay yours.
            </p>
          </div>
          <div className={s.studioShowcase} data-studio-showcase="">
            <div className={s.showcaseHeader}>
              <img src="/icon.svg" width="28" height="28" alt="" />
              <b>AURYN</b>
              <small className={s.showcaseTag}>Sample workspace</small>
            </div>
            <ResearchSnapshot />
            <div className={s.showcaseFooter}>
              <img src="/auryn-prism-01.svg" width="54" height="34" alt="" />
              <span>Business · Value · Timing</span>
              <Link href="/sample#product-guide">
                Product guide <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
