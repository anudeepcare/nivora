"use client";
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  Layers3,
  ChevronDown,
  ChevronRight,
  Gauge,
  ChartNoAxesCombined,
  CalendarDays,
  Crown,
  PanelsTopLeft,
  SlidersHorizontal,
  Radar,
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
          <stop stopColor="#8074e8" />
          <stop offset=".72" stopColor="#58aaa2" />
          <stop offset="1" stopColor="#efb35e" />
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
  const stages = [
    [
      "Pause",
      "The price is extended. A pause in additions says nothing about selling an existing holding.",
    ],
    ["Watch", "Follow the business while the price is outside an entry zone."],
    [
      "Start small",
      "The price is in the first qualifying zone. Check cash and position limits before adding.",
    ],
    [
      "Build",
      "A deeper price zone calls for another look at earnings and cash flow.",
    ],
    [
      "Deep zone",
      "The deepest zone still needs a sound business and room in your allocation.",
    ],
  ];
  const [stage, setStage] = useState(2);
  return (
    <div
      className={s.dial}
      role="group"
      aria-label="Pace stages P0 through P4, no stock selected"
    >
      <div className={s.steps}>
        {stages.map(([name], index) => (
          <button
            type="button"
            key={name}
            aria-pressed={index === stage}
            aria-label={`P${index} · ${name}`}
            onClick={() => setStage(index)}
          >
            <b>P{index}</b>
            <small>{name}</small>
          </button>
        ))}
      </div>
      <div className={s.explain} aria-live="polite" aria-atomic="true">
        <strong>{stages[stage][0]}</strong>
        <p>{stages[stage][1]}</p>
      </div>
    </div>
  );
}
function ResearchSnapshot() {
  return (
    <div className={s.method} id="product">
      <div className={s.methodTop}>
        <div>
          <small>Interactive guide</small>
          <h2>
            <Link href="/pace" aria-label="AURYN Pace guide">
              AURYN Pace <ArrowRight size={21} aria-hidden="true" />
            </Link>
          </h2>
        </div>
        <img alt="" src="/auryn-layers.svg" width="120" height="95" />
      </div>
      <div className={s.methodRow}>
        <div className={s.methodTitle}>
          <Gauge size={20} aria-hidden="true" />
          Explore the five price zones
        </div>
        <PaceMethodDial />
      </div>
      <Link href="/sample#research-preview" className={s.methodRow}>
        <div className={s.methodTitle}>
          <Layers3 size={20} aria-hidden="true" />
          Decision Atlas
          <ArrowRight size={18} aria-hidden="true" />
        </div>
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
  const disclosure = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const hover = useRef<{
    opened: boolean;
    timer?: ReturnType<typeof setTimeout>;
  }>({ opened: false });
  const cancelClose = useCallback(() => clearTimeout(hover.current.timer), []);
  const close = useCallback(() => {
    cancelClose();
    hover.current.opened = false;
    setOpen(false);
  }, [cancelClose]);
  useEffect(() => {
    if (!open) return;
    function dismiss(e: Event) {
      if (!disclosure.current?.contains(e.target as Node)) close();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !disclosure.current?.contains(e.target as Node))
        close();
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      cancelClose();
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open, close, cancelClose]);
  return (
    <div className={s.opening} data-entry="home">
      <header
        data-public-menu=""
        data-phone-header="home"
        className={s.header}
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
          <div
            className={s.disclosure}
            ref={disclosure}
            onPointerEnter={cancelClose}
            onBlur={(event) => {
              if (
                event.relatedTarget &&
                !event.currentTarget.contains(event.relatedTarget as Node)
              )
                close();
            }}
            onPointerLeave={(event) => {
              if (event.pointerType !== "mouse" || !open) return;
              const group = event.currentTarget;
              cancelClose();
              hover.current.timer = setTimeout(() => {
                if (!group.querySelector(":focus-visible")) close();
              }, 160);
            }}
          >
            <button
              type="button"
              className={s.explore}
              aria-expanded={open}
              aria-controls="public-explore"
              onPointerEnter={(event) => {
                if (
                  event.pointerType !== "mouse" ||
                  event.buttons ||
                  !window.matchMedia("(hover: hover)").matches
                )
                  return;
                cancelClose();
                if (!open) {
                  hover.current.opened = true;
                  setOpen(true);
                }
              }}
              onClick={() => {
                cancelClose();
                if (hover.current.opened) {
                  hover.current.opened = false;
                  return;
                }
                if (open) close();
                else setOpen(true);
              }}
              ref={trigger}
            >
              Explore
              <ChevronDown size={15} aria-hidden="true" />
            </button>
            {open && (
              <div
                className={s.mega}
                id="public-explore"
                onPointerEnter={cancelClose}
              >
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
          </div>
          <div className={s.navActions}>
            <Link href="/login" onClick={close}>
              Sign in
            </Link>
            <a className={s.demo} href="/sample#product-guide">
              Try the demo
            </a>
          </div>
        </div>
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
            See what drives a business, compare three valuations with Atlas, and
            use Pace to put the share price in context.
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
        <b>
          <Radar size={17} aria-hidden="true" />
          Market Radar
        </b>
        <Link href="/research?view=heatmap">
          <PanelsTopLeft size={17} aria-hidden="true" />
          Heatmap
        </Link>
        <Link href="/research?view=earnings">
          <CalendarDays size={17} aria-hidden="true" />
          Earnings calendar
        </Link>
        <Link href="/research?view=investors">
          <Crown size={17} aria-hidden="true" />
          AURYN Investors
        </Link>
        <Link href="/options">
          <SlidersHorizontal size={17} aria-hidden="true" />
          Screener
        </Link>
        <Link href="/research/APP?tab=Options">
          <Layers3 size={17} aria-hidden="true" />
          Options
        </Link>
      </nav>
    </div>
  );
}
