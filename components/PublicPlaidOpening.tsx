"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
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
function PaceMethodDial() {
  const shades = ["#d2c7ee", "#b9c7fa", "#a5cdfa", "#9bdceb", "#8ee6db"];
  const polar = (radius: number, degrees: number) => {
    const a = (degrees * Math.PI) / 180;
    return [180 + radius * Math.cos(a), 151 + radius * Math.sin(a)];
  };
  return (
    <svg
      className={s.paceDial}
      viewBox="0 0 360 264"
      role="img"
      aria-label="Pace stages P0 through P4, no stock selected"
    >
      <circle className={s.dialFace} cx="180" cy="151" r="93" />
      {shades.map((color, index) => {
        const start = 142 + index * 54;
        const [x1, y1] = polar(117, start);
        const [x2, y2] = polar(117, start + 43);
        const [tx, ty] = polar(117, start + 21.5);
        return (
          <g key={color}>
            <path
              d={`M ${x1} ${y1} A 117 117 0 0 1 ${x2} ${y2}`}
              fill="none"
              stroke={color}
              strokeWidth="29"
              strokeLinecap="round"
            />
            <text x={tx} y={ty + 5} textAnchor="middle" className={s.dialStage}>
              P{index}
            </text>
          </g>
        );
      })}
      <text x="180" y="147" textAnchor="middle" className={s.dialWord}>
        Pace
      </text>
      <text x="180" y="173" textAnchor="middle" className={s.dialCaption}>
        FIVE PRICE ZONES
      </text>
    </svg>
  );
}
function MethodPreview({ kind }: { kind: string }) {
  return (
    <div className={s.preview}>
      <small>Method preview · not live data</small>
      {kind === "Atlas" ? (
        <>
          <strong>Understand value at a glance.</strong>
          <div className={s.heroExampleQuote}>
            <span>Illustrative reference price</span>
            <b>$100.00</b>
            <span>Atlas model relative</span>
            <b>+26%</b>
          </div>
          <div className={s.range}>
            {[
              ["Bear", "$78"],
              ["Base", "$126"],
              ["Bull", "$164"],
            ].map(([label, value]) => (
              <span key={label}>
                <i />
                {label}
                <b>{value}</b>
              </span>
            ))}
          </div>
          <p>
            Fictional values illustrate the model display; not investment data.
          </p>
        </>
      ) : kind === "Pace" ? (
        <>
          <PaceMethodDial />
          <p>Pause → watch → accumulate</p>
          <small>Price zones depend on business checks</small>
        </>
      ) : kind === "Portfolio" ? (
        <>
          <strong>Your account, in context</strong>
          <div className={s.compare}>
            {["Portfolio", "S&P 500", "Nasdaq 100"].map((v) => (
              <span key={v}>{v}</span>
            ))}
          </div>
          <p>Compare returns over the same dates.</p>
        </>
      ) : kind === "Radar" ? (
        <>
          <strong>What deserves a closer look?</strong>
          {["Price conditions", "Business evidence", "Upcoming events"].map(
            (v) => (
              <div className={s.row} key={v}>
                <span>{v}</span>
                <ArrowRight size={16} />
              </div>
            ),
          )}
        </>
      ) : (
        <>
          <strong>Start with your criteria</strong>
          <div className={s.filters}>
            {["Sector", "Market cap", "Valuation"].map((v) => (
              <span key={v}>
                {v}
                <ChevronDown size={13} />
              </span>
            ))}
          </div>
          <p>Filter available records. Inspect the evidence.</p>
        </>
      )}
    </div>
  );
}
export default function PublicPlaidOpening({ brand }: { brand: ReactNode }) {
  const [heroView, setHeroView] = useState("Atlas");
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
              Stock research, <em>without the noise.</em>
            </h1>
            <p className={s.heroDescription}>
              Check company financials, fair-value assumptions, entry timing and
              your portfolio in one clear workspace.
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
              <small className={s.showcaseTag}>Interactive product tour</small>
            </div>
            <div
              className={s.showcaseTabs}
              role="group"
              aria-label="Explore AURYN capabilities"
            >
              {["Atlas", "Pace", "Portfolio", "Radar"].map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={heroView === name}
                  onClick={() => setHeroView(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <MethodPreview kind={heroView} />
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
