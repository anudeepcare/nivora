"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  Layers3,
  TrendingUp,
  Scale,
  FileSearch,
  Filter,
  Columns2,
  ChartNoAxesCombined,
} from "lucide-react";
import s from "./PublicPlaidOpening.module.css";
const groups = [
  {
    name: "Research",
    links: [
      ["Atlas", "Business results and valuation", "/overview", Layers3],
      ["Pace", "Monthly price zones", "/#pace-public", TrendingUp],
      [
        "Scenarios",
        "Bear, base and bull",
        "/research/APP?tab=Valuation",
        Scale,
      ],
      [
        "Ownership",
        "Review risk and ownership",
        "/research/APP?tab=Thesis",
        FileSearch,
      ],
      [
        "Options",
        "Contracts and exposure",
        "/research/APP?tab=Options",
        Filter,
      ],
      ["Compare", "See stocks side by side", "/compare", Columns2],
      [
        "Super Investors",
        "Reported institutional holdings",
        "/research",
        FileSearch,
      ],
      [
        "Chart lab",
        "Explore reported fundamentals",
        "/research",
        ChartNoAxesCombined,
      ],
    ],
  },
  {
    name: "Portfolio",
    links: [
      ["Your holdings", "Positions and exposure", "/portfolio", Layers3],
      [
        "Portfolio check",
        "Review diversification",
        "/portfolio-check",
        Columns2,
      ],
      ["Your watchlist", "Keep companies in view", "/watchlist", FileSearch],
    ],
  },
  {
    name: "Markets",
    links: [
      ["Screener", "Explore available filters", "/options", Filter],
      ["Market radar", "Dated market context", "/overview", TrendingUp],
      [
        "Heatmap",
        "Price moves across a defined universe",
        "/research",
        Layers3,
      ],
      [
        "Earnings calendar",
        "Upcoming company earnings",
        "/research",
        FileSearch,
      ],
      ["Events", "News and filings", "/research/APP?tab=News", FileSearch],
    ],
  },
  {
    name: "Guide",
    links: [
      ["About AURYN", "Our approach", "/about", Layers3],
      ["How it works", "Explore research views", "/#how-it-works", FileSearch],
      ["Product guide", "Try the demo", "/sample", Columns2],
      ["Track record", "Evidence and limits", "/track-record", Scale],
      ["What’s new", "Product updates", "/changelog", TrendingUp],
    ],
  },
] as const;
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
          <strong>What does the price assume?</strong>
          <div className={s.range}>
            {["Bear", "Base", "Bull"].map((label) => (
              <span key={label}>
                <i />
                {label}
              </span>
            ))}
          </div>
          <p>Growth, margins and valuation</p>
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
  const [open, setOpen] = useState(false),
    [category, setCategory] = useState(0);
  const [heroView, setHeroView] = useState("Atlas");
  const container = useRef<HTMLElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <>
      <div className={s.opening} data-entry="home">
        <header
          data-public-menu
          data-phone-header="home"
          className={s.header}
          ref={container}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              trigger.current?.focus();
            }
          }}
          onBlur={(event) => {
            if (
              event.relatedTarget &&
              !event.currentTarget.contains(event.relatedTarget as Node)
            )
              setOpen(false);
          }}
        >
          <div className={s.nav}>
            <div className={s.brand}>{brand}</div>
            <button
              ref={trigger}
              type="button"
              className={s.explore}
              aria-expanded={open}
              aria-controls="public-explore"
              onClick={() => setOpen(!open)}
            >
              Explore <ChevronDown size={17} />
            </button>
            <nav className={s.direct} aria-label="Public navigation">
              <Link href="/methodology">Methodology</Link>
              <Link href="/pricing">Pricing</Link>
              <Link href="/help">Help</Link>
            </nav>
            <div className={s.navActions}>
              <Link href="/login">Sign in</Link>
              <a className={s.demo} href="/sample#product-guide">
                Try the demo
              </a>
            </div>
          </div>
          {open && (
            <div id="public-explore" className={s.mega}>
              <div
                className={s.categories}
                role="group"
                aria-label="Explore categories"
              >
                {groups.map((g, index) => (
                  <button
                    type="button"
                    key={g.name}
                    aria-pressed={category === index}
                    onClick={() => setCategory(index)}
                  >
                    {g.name}
                    <ArrowRight size={18} />
                  </button>
                ))}
              </div>
              <nav
                key={category}
                className={s.links}
                aria-label={`${groups[category].name} destinations`}
              >
                {groups[category].links.map(([title, detail, href, Icon]) => (
                  <Link href={href} key={title} onClick={() => setOpen(false)}>
                    <span className={s.icon}>
                      <Icon size={25} />
                    </span>
                    <span>
                      <strong>{title}</strong>
                      <small>{detail}</small>
                    </span>
                  </Link>
                ))}
              </nav>
              <a
                className={s.featured}
                href="/sample#product-guide"
                onClick={() => setOpen(false)}
              >
                <strong>Explore the workspace</strong>
                <MethodPreview
                  kind={["Atlas", "Portfolio", "Radar", "Pace"][category]}
                />
                <span>
                  Open the product guide <ArrowRight size={20} />
                </span>
              </a>
              <nav
                className={s.mobileLinks}
                aria-label="More public navigation"
              >
                <Link href="/methodology" onClick={() => setOpen(false)}>
                  Methodology
                </Link>
                <Link href="/pricing" onClick={() => setOpen(false)}>
                  Pricing
                </Link>
                <Link href="/help" onClick={() => setOpen(false)}>
                  Help
                </Link>
                <Link href="/#use-cases" onClick={() => setOpen(false)}>
                  Product tour
                </Link>
              </nav>
            </div>
          )}
        </header>
        <section
          id="ap-main"
          aria-labelledby="ap-hero-heading"
          className={s.hero}
        >
          <Contours />
          <div data-studio-hero-copy="">
            <span className={s.eyebrow}>Investment research, connected.</span>
            <h1 id="ap-hero-heading">
              Invest with <em>clarity.</em>
            </h1>
            <p className={s.heroDescription}>
              Know the business, understand the price, and find your Pace.
              Research stocks, compare scenarios, and manage your portfolio in
              one workspace.
            </p>
            <dl data-research-methods="">
              <div>
                <dt>Atlas</dt>
                <dd>
                  Understand financials and valuation, with dated evidence.
                </dd>
              </div>
              <div>
                <dt>Pace</dt>
                <dd>
                  Evaluate accumulation conditions within your own limits.
                </dd>
              </div>
            </dl>
            <div data-start-actions="">
              <Link href="/login?mode=signup">
                Create an account <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <a
                href="/sample#product-guide"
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
              <small>Explore the method</small>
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
      <section
        className={`${s.productSection} public-product-width`}
        id="product"
        aria-labelledby="public-products"
      >
        <h2 id="public-products" className="sr-only">
          Explore AURYN
        </h2>
        <div data-product-links="">
          {(
            [
              ["Decision Atlas", Layers3, "/#how-it-works"],
              ["Auryn Pace", TrendingUp, "/#pace-public"],
              ["Portfolio check", Columns2, "/portfolio-check"],
              ["Market Radar", FileSearch, "/overview"],
              ["Screener", Filter, "/options"],
            ] as const
          ).map(([title, Icon, href]) => (
            <Link href={href} key={title}>
              <Icon size={19} aria-hidden="true" />
              {title}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
