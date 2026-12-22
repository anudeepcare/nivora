import AnalyticsConsent from "@/components/AnalyticsConsent";
import { isStaging, SITE_URL } from "@/lib/site-metadata";
import { AppearanceSync } from "@/components/AppearanceControls";
import Pwa from "@/components/Pwa";
import ThemeDaylightSync from "@/components/ThemeDaylightSync";
import { DAYLIGHT_START, DAYLIGHT_END } from "@/lib/theme-preference";
import AppSession from "@/components/AppSession";
import type { Metadata, Viewport } from "next";
import "./core/foundation.css";
import "./appearance.css";
import "./core/surfaces.css";
import "./core/readability.css";
import "./core/mobile-glass.css";
import "./core/table-interaction.css";
import "./core/nested-navigation.css";
import "./core/reference-tabs.css";
import "./core/plaid-theme.css";
import "./core/plaid-secondary.css";
import "./core/auryn-controls.css";
import "./core/auryn-prism.css";
import "./core/reading-density.css";
import "./core/edition.css";
import "./core/workspace-finish.css";
import "./core/journal.css";
import "./core/reading.css";
import "./core/comparisons.css";
import "./core/atlas.css";
import "./core/focus.css";
import "./core/studio.css";
import "./core/interaction.css";
import "./core/structure.css";
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
  },
  robots: { index: false, follow: false },
  title: isStaging
    ? "AURYN Staging · Investment Intelligence"
    : "AURYN · Investment Intelligence",
  description: "Understand the business. Put the price in perspective.",
  manifest: isStaging
    ? "/staging.webmanifest"
    : "/manifest.webmanifest?v=20261213-rotate",
  appleWebApp: {
    capable: true,
    title: isStaging ? "AURYN Stage" : "AURYN",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icon.svg?v=reference-20261117",
    apple: "/apple-touch-icon-v2.png",
  },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#080d18" },
    { media: "(prefers-color-scheme: light)", color: "#f7f7f5" },
  ],
};
const boot = `try{const x=JSON.parse(localStorage.getItem('auryn-appearance-v4')||JSON.stringify({accent:'blue',density:JSON.parse(localStorage.getItem('auryn-appearance-v1')||'{}').density}));document.documentElement.dataset.accent=['blue','teal','violet','rose'].includes(x.accent)?x.accent:'blue';document.documentElement.dataset.density=x.density==='compact'?'compact':'comfortable'}catch(e){};try{document.documentElement.dataset.pwa=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true?'true':'false'}catch(e){};try{const r=document.documentElement;let s=null;try{s=localStorage.getItem('auryn-product-theme')}catch(e){};r.dataset.theme=s==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):s==='daylight'?((h=>h>=${DAYLIGHT_START}&&h<${DAYLIGHT_END})(new Date().getHours())?'light':'dark'):s==='dark'?'dark':'light';r.style.colorScheme=r.dataset.theme;document.querySelectorAll('meta[name="theme-color"]').forEach(m=>{m.content=r.dataset.theme==='dark'?'#080d18':'#f7f7f5';m.removeAttribute('media')});r.dataset.textSize=localStorage.getItem('auryn-product-text')==='large'?'large':'standard';r.dataset.motion=localStorage.getItem('auryn-product-motion')==='reduce'?'reduce':'system'}catch(e){}`;
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
      </head>
      <body id="auryn-app">
        <div className="pwa-status-surface" aria-hidden="true" />
        <Pwa />
        <ThemeDaylightSync />
        <AppearanceSync />
        {isStaging && (
          <div
            style={{
              textAlign: "center",
              background: "#30265f",
              color: "#fff",
              padding: "3px 8px",
              fontSize: 12,
              lineHeight: "16px",
              letterSpacing: 0.2,
            }}
          >
            AURYN Staging · Test accounts only
          </div>
        )}
        <AppSession>{children}</AppSession>
        {!isStaging && <AnalyticsConsent />}
      </body>
    </html>
  );
}
