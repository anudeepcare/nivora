"use client";
import styles from "./Ui.module.css";
import { customerText } from "@/lib/customer-language";
import Link from "next/link";
import { useId, useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Info, X, ArrowUpRight, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ContextLink } from "./ContextLink";
import { dominantLogoColor } from "@/lib/visual-signals";
import { requestLogo } from "@/lib/logo-client";
import { providerSymbol } from "@/lib/provider-symbol";
import { dateLabel, quoteTime } from "@/lib/format";
export function DataStamp({
  source,
  asOf,
  status,
}: {
  source?: string | null;
  asOf?: string | null;
  status?: string;
}) {
  return (
    <span className="data-stamp">
      <span>
        {status ? `${customerText(status)} · ` : ""}
        <span className={styles.stampDate}>
          {asOf?.includes("T") ? quoteTime(asOf) : dateLabel(asOf)}
        </span>
        {source && /fallback/i.test(source) && (
          <small
            className={styles.backupBadge}
            title="The primary feed was unavailable; this quote comes from the backup feed."
          >
            ● Backup feed
          </small>
        )}
      </span>
    </span>
  );
}
export function Logo() {
  return (
    <span className="brand">
      <img src="/icon.svg" width="31" height="34" alt="" aria-hidden="true" />
      <span>
        <strong>AURYN</strong>
        <small>Investment Intelligence</small>
      </span>
    </span>
  );
}
const logos: Record<string, string> = {
  YUM: "YUM.png",
  WMT: "WMT.png",
  WMB: "WMB.png",
  WM: "WM.png",
  WELL: "WELL.png",
  VZ: "VZ.png",
  VLO: "VLO.png",
  UPS: "UPS.png",
  UNP: "UNP.png",
  UAL: "UAL.png",
  TMUS: "TMUS.png",
  TMO: "TMO.png",
  TJX: "TJX.png",
  TGT: "TGT.png",
  TEM: "TEM.png",
  TDOC: "TDOC.png",
  T: "T.png",
  SYK: "SYK.png",
  STLD: "STLD.png",
  SRE: "SRE.png",
  SPG: "SPG.png",
  SO: "SO.png",
  SLB: "SLB.png",
  SBUX: "SBUX.png",
  RXRX: "RXRX.png",
  RTX: "RTX.png",
  ROST: "ROST.png",
  RCL: "RCL.png",
  PWR: "PWR.png",
  PSX: "PSX.png",
  PSA: "PSA.png",
  PLD: "PLD.png",
  OXY: "OXY.png",
  O: "O.png",
  NVO: "NVO.png",
  NUE: "NUE.png",
  NOC: "NOC.png",
  NKE: "NKE.png",
  NEM: "NEM.png",
  NEE: "NEE.png",
  NCLH: "NCLH.png",
  MRNA: "MRNA.png",
  MPC: "MPC.png",
  MCD: "MCD.png",
  MAR: "MAR.png",
  LUV: "LUV.png",
  LULU: "LULU.png",
  LOW: "LOW.png",
  LMT: "LMT.png",
  LIN: "LIN.png",
  KMI: "KMI.png",
  HUM: "HUM.png",
  HON: "HON.png",
  HLT: "HLT.png",
  HD: "HD.png",
  HCA: "HCA.png",
  HAL: "HAL.png",
  GM: "GM.png",
  GEV: "GEV.png",
  GE: "GE.png",
  FDX: "FDX.png",
  FCX: "FCX.png",
  F: "F.png",
  EXPE: "EXPE.png",
  EXC: "EXC.png",
  ETN: "ETN.png",
  EQIX: "EQIX.png",
  EOG: "EOG.png",
  EMR: "EMR.png",
  ELV: "ELV.png",
  DUK: "DUK.png",
  DOW: "DOW.png",
  DLR: "DLR.png",
  DHR: "DHR.png",
  DG: "DG.png",
  DECK: "DECK.png",
  DE: "DE.png",
  DASH: "DASH.png",
  DAL: "DAL.png",
  CVS: "CVS.png",
  CRSP: "CRSP.png",
  COP: "COP.png",
  CMG: "CMG.png",
  CMCSA: "CMCSA.png",
  CI: "CI.png",
  CHTR: "CHTR.png",
  CCL: "CCL.png",
  CAT: "CAT.png",
  BNY: "BNY.png",
  BKNG: "BKNG.png",
  BA: "BA.png",
  AZN: "AZN.png",
  APD: "APD.png",
  AMT: "AMT.png",
  ALNY: "ALNY.png",
  AEP: "AEP.png",
  ABNB: "ABNB.png",
  AAL: "AAL.png",
  ZS: "ZS.png",
  XYZ: "XYZ.png",
  WYFI: "WYFI.png",
  WDAY: "WDAY.png",
  VRTX: "VRTX.png",
  V: "V.png",
  UPST: "UPST.png",
  TXN: "TXN.png",
  TWLO: "TWLO.png",
  TTD: "TTD.png",
  TSM: "TSM.png",
  TRV: "TRV.png",
  TER: "TER.png",
  TEAM: "TEAM.png",
  SPGI: "SPGI.png",
  SCHW: "SCHW.png",
  REGN: "REGN.png",
  QCOM: "QCOM.png",
  PYPL: "PYPL.png",
  PNC: "PNC.png",
  PGR: "PGR.png",
  PFE: "PFE.png",
  MRVL: "MRVL.png",
  MRK: "MRK.png",
  MET: "MET.png",
  MDT: "MDT.png",
  MDB: "MDB.png",
  MCHP: "MCHP.png",
  MA: "MA.png",
  LRCX: "LRCX.png",
  LLY: "LLY.png",
  KLAC: "KLAC.png",
  KKR: "KKR.png",
  ISRG: "ISRG.png",
  INTC: "INTC.png",
  HPQ: "HPQ.png",
  GILD: "GILD.png",
  FTNT: "FTNT.png",
  DOCU: "DOCU.png",
  DELL: "DELL.png",
  COF: "COF.png",
  CME: "CME.png",
  CDNS: "CDNS.png",
  CBOE: "CBOE.png",
  CB: "CB.png",
  C: "C.png",
  BX: "BX.png",
  BSX: "BSX.png",
  BMY: "BMY.png",
  BMNR: "BMNR.png",
  BK: "BK.png",
  BIIB: "BIIB.png",
  AXP: "AXP.png",
  ASML: "ASML.png",
  ARM: "ARM.png",
  ANET: "ANET.png",
  AMGN: "AMGN.png",
  AMAT: "AMAT.png",
  ALL: "ALL.png",
  AIG: "AIG.png",
  AFRM: "AFRM.png",
  ABT: "ABT.png",
  ABBV: "ABBV.png",
  WFC: "WFC.png",
  WDC: "WDC.png",
  USB: "USB.png",
  U: "U.png",
  TTWO: "TTWO.png",
  STX: "STX.png",
  SNPS: "SNPS.png",
  SNAP: "SNAP.png",
  SMCI: "SMCI.png",
  SBET: "SBET.png",
  RKLB: "RKLB.png",
  RDDT: "RDDT.png",
  PINS: "PINS.png",
  OSCR: "OSCR.png",
  ON: "ON.png",
  OKTA: "OKTA.png",
  NXPI: "NXPI.png",
  NU: "NU.png",
  NET: "NET.png",
  MSTR: "MSTR.png",
  MS: "MS.png",
  MCO: "MCO.png",
  JNJ: "JNJ.png",
  INTU: "INTU.png",
  ICE: "ICE.png",
  IBM: "IBM.png",
  IBKR: "IBKR.png",
  HUBS: "HUBS.png",
  GS: "GS.png",
  DDOG: "DDOG.png",
  CSCO: "CSCO.png",
  BLK: "BLK.png",
  ADSK: "ADSK.png",
  ADI: "ADI.png",
  ACN: "ACN.png",
  ZETA: "ZETA.png",
  XOM: "XOM.png",
  VST: "VST.png",
  VRT: "VRT.png",
  USAR: "USAR.png",
  UNH: "UNH.png",
  UBER: "UBER.png",
  SNOW: "SNOW.png",
  SE: "SE.png",
  RBLX: "RBLX.png",
  PGY: "PGY.png",
  PANW: "PANW.png",
  ORCL: "ORCL.png",
  OKLO: "OKLO.png",
  MELI: "MELI.png",
  JPM: "JPM.png",
  HOOD: "HOOD.png",
  DIS: "DIS.png",
  CVNA: "CVNA.png",
  CRWD: "CRWD.png",
  COST: "COST.png",
  COIN: "COIN.png",
  CEG: "CEG.png",
  BAC: "BAC.png",
  BABA: "BABA.png",
  AVGO: "AVGO.png",
  AAPL: "AAPL.svg",
  NOW: "NOW.png",
  SAP: "SAP.png",
  MSFT: "",
  IREN: "IREN.svg",
  APP: "APP.svg",
  ASTS: "ASTS.png",
  NVDA: "NVDA.svg",
  AMZN: "AMZN.png",
  GOOGL: "GOOGL.svg",
  META: "META.svg",
  HIMS: "HIMS.png",
  CIFR: "CIFR.png",
  CRWV: "CRWV.png",
  CBRS: "CBRS.png",
  MP: "MP.png",
  KTOS: "KTOS.png",
  CRDO: "CRDO.png",
  FPS: "FPS.png",
  TSLA: "TSLA.svg",
  SOFI: "SOFI.png",
  SHOP: "SHOP.svg",
  AMD: "AMD.svg",
  ADBE: "ADBE.png",
  PLTR: "PLTR.png",
  CRM: "CRM.png",
  NBIS: "NBIS.svg",
  MU: "MU.png",
  SPOT: "SPOT.svg",
  NFLX: "NFLX.svg",
  "DOGE/USD": "DOGE.svg",
  "SOL/USD": "SOL.svg",
  "XRP/USD": "XRP.svg",
  GOOG: "GOOGL.svg",
};
export function SecurityLogo({
  symbol: rawSymbol,
  size = 42,
  onAccent,
}: {
  symbol: string;
  size?: number;
  onAccent?: (color: string) => void;
}) {
  let listing: string | null = null;
  try {
    listing = providerSymbol(rawSymbol);
  } catch {
    // Unsupported listings keep their own ticker without a US logo lookup.
  }
  const symbol =
    listing ??
    String(rawSymbol ?? "")
      .trim()
      .toUpperCase();
  const local = listing && logos[listing] ? "/logos/" + logos[listing] : null;
  const [failedLocal, setFailedLocal] = useState<string | null>(null);
  const [failedRemote, setFailedRemote] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [remote, setRemote] = useState<{
    symbol: string;
    url: string | null;
  } | null>(null);
  const showLocal = !!local && failedLocal !== local;
  useEffect(() => {
    if (!listing || showLocal || listing === "MSFT" || listing.includes("/"))
      return;
    let active = true;
    const refresh = () => {
      void requestLogo(listing).then((url) => {
        if (active) setRemote({ symbol: listing, url });
      });
    };
    refresh();
    window.addEventListener("online", refresh);
    return () => {
      active = false;
      window.removeEventListener("online", refresh);
    };
  }, [listing, showLocal]);
  const ticker = symbol.split("/")[0];
  const fallback = (
    <b
      className="ticker-monogram"
      title={symbol}
      style={{
        fontSize: `min(15px, ${106 / Math.max(2, ticker.length)}cqi)`,
      }}
    >
      {ticker}
    </b>
  );
  const imageSrc = showLocal
    ? local
    : remote?.symbol === symbol
      ? remote.url
      : null;
  return (
    <span
      className={`security-logo ${["HIMS", "NOW"].includes(symbol) ? "logo-dark" : ""}`}
      style={{ width: size, height: size, minWidth: size }}
      aria-hidden="true"
    >
      {symbol === "MSFT" ? (
        <svg viewBox="0 0 24 24" width="27">
          <path fill="#f25022" d="M1 1h10v10H1z" />
          <path fill="#7fba00" d="M13 1h10v10H13z" />
          <path fill="#00a4ef" d="M1 13h10v10H1z" />
          <path fill="#ffb900" d="M13 13h10v10H13z" />
        </svg>
      ) : symbol === "BTC/USD" ? (
        <span className="bitcoin">₿</span>
      ) : symbol === "ETH/USD" ? (
        <svg viewBox="0 0 32 48" width="22" aria-hidden="true">
          <path fill="#627eea" d="M16 0 1 25l15 9 15-9z" />
          <path fill="#3c3c3d" d="m16 0 15 25-15-7z" />
          <path fill="#8c8c8c" d="m1 28 15 20 15-20-15 9z" />
        </svg>
      ) : imageSrc && imageSrc !== failedRemote ? (
        <>
          {!showLocal && loaded !== imageSrc && fallback}
          <img
            key={imageSrc}
            ref={(el) => {
              if (
                el?.complete &&
                el.naturalWidth &&
                !showLocal &&
                loaded !== imageSrc
              )
                setLoaded(imageSrc);
            }}
            alt=""
            style={
              !showLocal && loaded !== imageSrc
                ? { position: "absolute", opacity: 0 }
                : undefined
            }
            src={imageSrc}
            width={size}
            height={size}
            loading={showLocal ? "eager" : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={(event) => {
              setLoaded(imageSrc);
              if (!onAccent) return;
              try {
                const canvas = document.createElement("canvas");
                canvas.width = canvas.height = 24;
                const context = canvas.getContext("2d", {
                  willReadFrequently: true,
                });
                if (!context) return;
                context.drawImage(event.currentTarget, 0, 0, 24, 24);
                const accent = dominantLogoColor(
                  context.getImageData(0, 0, 24, 24).data,
                );
                if (accent) onAccent(accent);
              } catch {
                /* Cross-origin or undecodable logos retain the stable fallback. */
              }
            }}
            onError={() =>
              showLocal ? setFailedLocal(imageSrc) : setFailedRemote(imageSrc)
            }
          />
        </>
      ) : (
        fallback
      )}
    </span>
  );
}
export function Help({
  label,
  children,
  trigger,
}: {
  label: string;
  children: React.ReactNode;
  trigger?: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<HTMLButtonElement>(null),
    id = useId(),
    [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  return (
    <>
      <button
        className={
          trigger
            ? `text-button help-trigger ${styles.helpTrigger}`
            : `help ${styles.helpIcon}`
        }
        type="button"
        aria-label={`About ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        ref={opener}
        onClick={() => setOpen(true)}
      >
        {typeof trigger === "string" ? (
          <>
            <span>{trigger}</span>
            <Info size={14} aria-hidden="true" />
          </>
        ) : (
          (trigger ?? <Info size={14} />)
        )}
      </button>
      {open &&
        createPortal(
          <dialog
            data-auryn-dialog="explanation"
            className="dialog help-dialog"
            ref={dialog}
            aria-labelledby={id}
            onClose={() => {
              setOpen(false);
              opener.current?.focus({ preventScroll: true });
            }}
            onClick={(e) => {
              if (e.target !== e.currentTarget) return;
              const bounds = e.currentTarget.getBoundingClientRect();
              if (
                e.clientX < bounds.left ||
                e.clientX > bounds.right ||
                e.clientY < bounds.top ||
                e.clientY > bounds.bottom
              )
                e.currentTarget.close();
            }}
          >
            <header className="auryn-dialog-heading">
              <div>
                <span className="auryn-help-kicker">
                  <Info size={14} aria-hidden="true" /> About this metric
                </span>
                <h2 id={id}>{label}</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Close explanation"
                onClick={() => dialog.current?.close()}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div className="auryn-dialog-content help-copy">{children}</div>
            <footer className="auryn-dialog-actions">
              <button
                type="button"
                className="button primary"
                onClick={() => dialog.current?.close()}
              >
                Got it
              </button>
            </footer>
          </dialog>,
          document.body,
        )}
    </>
  );
}
export function Empty({
  title,
  children,
  icon: Icon = Search,
  action,
}: {
  title: string;
  children: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
}) {
  return (
    <div className={`empty ${styles.empty}`}>
      <span className="empty-icon">
        <Icon size={26} />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function PageHeading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
export function Source({
  href,
  children,
}: {
  href?: string | null;
  children: React.ReactNode;
}) {
  if (
    href &&
    /^https:\/\/(?:[^/]*\.)?(?:eodhd\.com|twelvedata\.com)(?:[/:]|$)/i.test(
      href,
    )
  )
    return null;
  return href && /^https:\/\//.test(href) ? (
    <a className="source" href={href} target="_blank" rel="noreferrer">
      {/eodhd\.com\/financial-apis|twelvedata\.com\/docs/.test(href)
        ? "Data methodology"
        : children}
      <ArrowUpRight size={13} />
    </a>
  ) : (
    <span className="muted small">{children}</span>
  );
}
export function Notice({
  children,
  error = false,
}: {
  children: React.ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={`notice ${error ? "error" : ""}`}
      role={error ? "alert" : "status"}
    >
      {typeof children === "string" ? customerText(children) : children}
    </div>
  );
}

export function ProductFooter() {
  const [guidesOpen, setGuidesOpen] = useState(false);
  const guidesId = useId();
  useEffect(() => {
    if (!guidesOpen) return;
    const menu = document.getElementById(guidesId);
    const toggle = menu?.parentElement?.querySelector<HTMLButtonElement>(
      ".auryn-footer-guides",
    );
    function dismiss(e: Event) {
      const target = e.target as Node;
      if (!menu?.contains(target) && !toggle?.contains(target))
        setGuidesOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setGuidesOpen(false);
        toggle?.focus({ preventScroll: true });
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [guidesId, guidesOpen]);
  const links = Object.entries({
    changelog: "What’s new",
    methodology: "Methodology",
    terms: "Terms",
    privacy: "Privacy",
    risk: "Risk disclosure",
    reliability: "Data reliability",
  }).map(([page, label]) => (
    <ContextLink key={page} page={page}>
      {label}
    </ContextLink>
  ));
  return (
    <footer className="product-footer" data-auryn-footer>
      <span className="auryn-footer-copy">
        <img src="/icon.svg" alt="" width="22" height="22" /> AURYN{" "}
        <span>© {new Date().getFullYear()}</span>
      </span>
      <nav className="auryn-footer-support" aria-label="Support">
        <ContextLink page="help">Help</ContextLink>
        <ContextLink page="contact">Contact</ContextLink>
      </nav>
      <button
        type="button"
        className="auryn-footer-guides"
        aria-expanded={guidesOpen}
        aria-controls={guidesId}
        onClick={() => setGuidesOpen((open) => !open)}
      >
        Guides &amp; legal
      </button>
      <nav id={guidesId} aria-label="Guides and legal" hidden={!guidesOpen}>
        {links}
        <small className="auryn-menu-credit">
          © {new Date().getFullYear()} AURYN. All rights reserved.
        </small>
      </nav>
      <Help label="Research disclosure" trigger="Research disclosure">
        <p>
          AURYN provides investment research and decision support. It does not
          provide personalised financial advice.
        </p>
        <p>
          Scenarios, signals and hypothetical results are not guarantees of
          future returns. Investing involves risk, including loss of principal.
        </p>
        <p>
          Check observation dates and underlying assumptions before acting.
          Market prices may be delayed; incomplete evidence is shown as
          unavailable.
        </p>
      </Help>
    </footer>
  );
}
