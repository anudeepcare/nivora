"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Layers3,
  ChevronDown,
  ChevronRight,
  Gauge,
  ChartNoAxesCombined,
} from "lucide-react";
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
  return (
    <div
      className={s.dial}
      role="img"
      aria-label="Pace stages P0 through P4, no stock selected"
    >
      {["Pause", "Watch", "Start small", "Build", "Deep zone"].map(
        (name, index) => (
          <div key={name}>
            <b>P{index}</b>
            <i />
            <small>{name}</small>
          </div>
        ),
      )}
    </div>
  );
}
function ResearchSnapshot() {
  return (
    <div className={s.method} id="product">
      <div className={s.methodTop}>
        <div>
          <small>Research overview</small>
          <h2>Inside AURYN</h2>
        </div>
        <img alt="" src="/auryn-layers.svg" width="120" height="95" />
      </div>
      <Link href="/pace" className={s.methodRow}>
        <div className={s.methodTitle}>
          <Gauge size={20} aria-hidden="true" />
          Auryn Pace
          <ArrowRight size={18} aria-hidden="true" />
        </div>
        <p>Check business strength before reading the price zone.</p>
        <PaceMethodDial />
      </Link>
      <Link href="/sample#research-preview" className={s.methodRow}>
        <div className={s.methodTitle}>
          <Layers3 size={20} aria-hidden="true" />
          Decision Atlas
          <ArrowRight size={18} aria-hidden="true" />
        </div>
        <p>See how growth and margins change the valuation.</p>
        <div className={s.three}>
          {["Bear", "Base", "Bull"].map((label, i) => (
            <div key={label}>
              <b>{label}</b>
              <small>{["Lower growth", "Core view", "Faster growth"][i]}</small>
            </div>
          ))}
        </div>
      </Link>
      <Link href="/methodology" className={s.methodFoot}>
        <ChartNoAxesCombined size={17} aria-hidden="true" />
        How our models work
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}
const sections = [
  {
    name: "Research",
    links: [
      ["Stock overview", "/overview"],
      ["Compare companies", "/compare"],
      ["Valuation", "/research/APP?tab=Valuation"],
      ["Ownership", "/research/APP?tab=Thesis"],
      ["Options", "/research/APP?tab=Options"],
    ],
  },
  {
    name: "Portfolio",
    links: [
      ["Portfolio", "/portfolio"],
      ["Watchlist", "/watchlist"],
      ["Portfolio check", "/portfolio-check"],
    ],
  },
  {
    name: "Markets",
    links: [
      ["Heatmap", "/research?view=heatmap"],
      ["Earnings calendar", "/research?view=earnings"],
      ["Options", "/research/APP?tab=Options"],
      ["News and events", "/research/APP?tab=News"],
      ["Screener", "/options"],
    ],
  },
  {
    name: "Guide",
    links: [
      ["Product tour", "/#how-it-works"],
      ["Sample workspace", "/sample"],
      ["Model track record", "/track-record"],
      ["Release notes", "/changelog"],
    ],
  },
];
export default function PublicPlaidOpening({ brand }: { brand: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState(0);
  const header = useRef<HTMLElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(e: Event) {
      if (!header.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);
  const close = () => setOpen(false);
  return (
    <div className={s.opening} data-entry="home">
      <header
        data-public-menu=""
        data-phone-header="home"
        className={s.header}
        ref={header}
        onKeyDown={(e) => {
          if (open && e.key === "Escape") {
            close();
            trigger.current?.focus();
          }
        }}
      >
        <div className={`${s.nav} public-product-width`}>
          <div className={s.brand}>{brand}</div>
          <nav className={s.direct} aria-label="Public navigation">
            <Link href="/#how-it-works" onClick={close}>
              Research
            </Link>
            <Link href="/pace" onClick={close}>
              Pace
            </Link>
            <Link href="/portfolio-check" onClick={close}>
              Portfolio
            </Link>
            <Link href="/pricing" onClick={close}>
              Pricing
            </Link>
          </nav>
          <button
            type="button"
            className={s.explore}
            aria-expanded={open}
            aria-controls="public-explore"
            onClick={() => setOpen(!open)}
            ref={trigger}
          >
            Explore
            <ChevronDown size={15} aria-hidden="true" />
          </button>
          <div className={s.navActions}>
            <Link href="/login" onClick={close}>
              Sign in
            </Link>
            <a className={s.demo} href="/sample#product-guide">
              Try the demo
            </a>
          </div>
        </div>
        {open && (
          <div className={s.mega} id="public-explore">
            <div
              className={s.categories}
              role="group"
              aria-label="Explore by topic"
            >
              {sections.map(({ name }, index) => (
                <button
                  type="button"
                  key={name}
                  aria-pressed={category === index}
                  onClick={() => setCategory(index)}
                >
                  {name}
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ))}
            </div>
            <nav
              className={s.links}
              aria-label={sections[category].name + " destinations"}
            >
              {sections[category].links.map(([name, href]) => (
                <Link href={href} key={href} onClick={close}>
                  {name}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              ))}
            </nav>
            <div className={s.featured}>
              <small>Method preview · not live data</small>
              <Link href="/#pace-public" onClick={close}>
                Pace stages
              </Link>
              <Link href="/#use-cases" onClick={close}>
                Research guide
              </Link>
              <Link href="/methodology" onClick={close}>
                Methodology
              </Link>
              <Link href="/pricing" onClick={close}>
                Pricing
              </Link>
            </div>
          </div>
        )}
      </header>
      <section
        id="ap-main"
        aria-labelledby="ap-hero-heading"
        className={s.hero}
      >
        <Contours />
        <div className={s.intro}>
          <span>Stock research &amp; portfolio tracking</span>
          <h1 id="ap-hero-heading">
            Know what <br />
            you own. <em>Find your pace.</em>
          </h1>
          <p>
            Compare bear, base and bull valuations with Atlas. See how the
            current price fits your plan with Pace, then track your holdings in
            one place.
          </p>
          <div className={s.actions} data-start-actions="">
            <Link href="/login?mode=signup">
              Create an account
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <a
              href="/sample#product-guide"
              className={s.heroCta}
              data-demo-action=""
            >
              Explore the demo
              <ArrowRight size={17} aria-hidden="true" />
            </a>
          </div>
          <small>Research only. Your investment decisions stay yours.</small>
        </div>
        <ResearchSnapshot />
      </section>
      <nav className={s.market} aria-label="Market Radar">
        <b>Market Radar</b>
        <Link href="/research?view=heatmap">Heatmap</Link>
        <Link href="/research?view=earnings">Earnings calendar</Link>
        <Link href="/research?view=investors">Super Investors</Link>
        <Link href="/options">Screener</Link>
        <Link href="/research/APP?tab=Options">Options</Link>
      </nav>
    </div>
  );
}
