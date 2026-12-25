"use client";
import { installInfoDisclosures } from "@/lib/info-disclosure";
import {
  desktopNavigation,
  mobileNavigation,
} from "@/lib/reference-navigation";
import { ReleaseNotice } from "./ReleaseNotes";
import experience from "./WorkspaceShell.module.css";
import { AccessNotice, useAccess } from "./Access";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  LogOut,
  Home,
  ChartColumn,
  CalendarDays,
  Crown,
  PanelsTopLeft,
  ChartSpline,
  PanelLeftClose,
  PanelLeftOpen,
  Bookmark,
  BriefcaseBusiness,
  Search as SearchIcon,
  History,
  X,
  Settings,
  Sun,
  Moon,
  Compass,
  SlidersHorizontal,
  FlaskConical,
  Scale,
  HelpCircle,
  ArrowUpRight,
} from "lucide-react";

import { ProductFooter } from "./Ui";
import { linkedSymbol, openResearch } from "./ResearchOpening";
import Search from "./Search";
import { signOutAndRedirect } from "@/lib/client";
import { settingsHref, documentHref } from "@/lib/settings-navigation";
import { useProduct } from "./Session";
import {
  NavigationMemory,
  restoreWhenReady,
  browserScrollEnvironment,
} from "@/lib/navigation";
function LinkProgress() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span
      className={experience.routePending}
      role="status"
      aria-label="Opening page"
    />
  ) : null;
}
const navigationIcons = {
  overview: Home,
  research: ChartColumn,
  options: SlidersHorizontal,
  discover: Compass,
  compare: Scale,
  watchlist: Bookmark,
  portfolio: BriefcaseBusiness,
};
const primary = desktopNavigation.map((item) => ({
  ...item,
  icon: navigationIcons[item.path],
}));

export default function Shell({
  page,
  children,
}: {
  page: string;
  children: React.ReactNode;
}) {
  useEffect(() => installInfoDisclosures(document.body), []);
  const { demo, workspace, theme, setTheme, cache } = useProduct();
  const { access } = useAccess();
  const pathname = usePathname();
  const router = useRouter();
  const view = useSearchParams().get("view");
  const [compact, setCompact] = useState(false);
  const libraryLinks = [
    ["charts", "Chart lab", ChartSpline],
    ["heatmap", "Heatmap", PanelsTopLeft],
    ["earnings", "Earnings calendar", CalendarDays],
    ["investors", "AURYN Investors", Crown],
  ] as const;
  const libraryActive =
    pathname ===
      (demo && demo.routePrefix !== "" ? "/preview" : "") + "/research" &&
    libraryLinks.some(([key]) => view === key);
  // The library shares a pathname with Research. Preserve each view's
  // scroll position while allowing the Research link to clear its query.
  const scrollKey = libraryActive ? pathname + "?view=" + view : pathname;
  const memory = useRef(new NavigationMemory());
  const pending = useRef<{ path: string; top: number } | null>(null);
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const search = useRef<HTMLDialogElement>(null);
  const tools = useRef<HTMLDialogElement>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const signOut = async () => {
    if ((demo && demo.routePrefix !== "") || signingOut) return;
    setSigningOut(true);
    setSignOutError("");
    try {
      await signOutAndRedirect();
    } catch (error) {
      setSignOutError(
        error instanceof Error
          ? error.message
          : "Could not sign out. Please try again.",
      );
      setSigningOut(false);
    }
  };
  const openSettings = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    tools.current?.close();
    if (page === "settings") return;
    router.push(
      settingsHref(
        `${window.location.pathname}${window.location.search}${window.location.hash}`,
        prefix,
      ),
    );
  };
  useLayoutEffect(() => {
    const env = browserScrollEnvironment();
    let top =
      pending.current?.path === scrollKey
        ? pending.current.top
        : memory.current.position(scrollKey);
    try {
      const saved = JSON.parse(
        sessionStorage.getItem("auryn-document-scroll") || "null",
      );
      if (
        saved?.href ===
          window.location.pathname +
            window.location.search +
            window.location.hash &&
        Number.isFinite(saved.top)
      ) {
        top = saved.top;
        sessionStorage.removeItem("auryn-document-scroll");
      }
    } catch {}
    const cancel = restoreWhenReady(top, env);
    pending.current = null;
    const remember = () =>
      memory.current.remember(scrollKey, env.readTop?.() ?? window.scrollY);
    let stop: () => void;
    if (env.onScroll) stop = env.onScroll(remember);
    else {
      window.addEventListener("scroll", remember, { passive: true });
      stop = () => window.removeEventListener("scroll", remember);
    }
    return () => {
      cancel();
      stop();
    };
  }, [scrollKey]);
  useEffect(() => {
    search.current?.close();
    tools.current?.close();
  }, [scrollKey]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (document.querySelector("dialog[open]") && !search.current?.open)
          return;
        search.current?.showModal();
        search.current?.querySelector("input")?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  function closeOnBackdrop(event: React.MouseEvent<HTMLDialogElement>) {
    const dialog = event.currentTarget;
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    )
      dialog.close();
  }
  const nav = (r: (typeof primary)[number], rail = false) => {
    const selected = page === r.path && (!rail || !libraryActive);
    const Icon = r.icon;
    return (
      <Link
        key={r.path}
        href={`${prefix}/${r.path}`}
        scroll={false}
        onNavigate={(event) => {
          const destination = `${prefix}/${r.path}`;
          const top = memory.current.navigate(
            scrollKey,
            destination,
            browserScrollEnvironment().readTop?.() ?? window.scrollY,
          );
          if (top == null) {
            event.preventDefault();
            return;
          }
          pending.current = { path: destination, top };
        }}
        className={selected ? "active" : ""}
        title={rail ? r.label : undefined}
        data-destination={r.path}
        aria-label={r.label}
        aria-current={selected ? "page" : undefined}
      >
        <Icon size={22} />
        <span>{r.label}</span>
        <LinkProgress />
      </Link>
    );
  };
  return (
    <div
      className={`product approved-product ${experience.shell}`}
      data-auryn-studio="v2"
      data-page={page}
      data-rail={compact ? "compact" : "expanded"}
      data-shell="mobile-first"
      data-edition="reading"
      data-appearance="plaid"
    >
      <a className={experience.skip} href="#content">
        Skip to content
      </a>
      <header className={experience.header}>
        <Link
          href={`${prefix}/overview`}
          className={experience.brand}
          aria-label="AURYN workspace home"
        >
          <img src="/icon.svg" width="32" height="32" alt="" />
          <span>AURYN</span>
        </Link>
        <nav className={experience.nav} aria-label="Main navigation">
          {primary.map((r) => nav(r))}
        </nav>
        <button
          className={experience.searchTrigger}
          aria-label="Search companies and crypto"
          aria-haspopup="dialog"
          onClick={() => {
            search.current?.showModal();
            search.current
              ?.querySelector("input")
              ?.focus({ preventScroll: true });
          }}
        >
          <SearchIcon size={19} />
          <span>Search tickers</span>
          <kbd>⌘ K</kbd>
        </button>
        <span className={experience.askSlot} id="auryn-ask-header-slot" />
        <div className={experience.actions}>
          <button
            aria-label="Switch color theme"
            title={
              theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
            }
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
          </button>
          <button
            aria-label="More tools and account"
            aria-haspopup="dialog"
            onClick={() => tools.current?.showModal()}
          >
            {(workspace?.email?.[0] || "A").toUpperCase()}
          </button>
        </div>
      </header>
      <aside className={experience.rail} aria-label="Workspace shortcuts">
        <nav aria-label="Workspace">
          <small>Workspace</small>
          {primary.map((r) => nav(r, true))}
          <small>Explore</small>
          {libraryLinks.map(([key, label, Icon]) => (
            <Link
              key={key}
              href={prefix + "/research?view=" + key}
              title={label}
              aria-label={label}
              aria-current={libraryActive && view === key ? "page" : undefined}
            >
              <Icon />
              <span>{label}</span>
              <LinkProgress />
            </Link>
          ))}
          <Link
            href={prefix + "/compare"}
            title="Compare"
            aria-label="Compare"
            aria-current={page === "compare" ? "page" : undefined}
          >
            <Scale />
            <span>Compare</span>
            <LinkProgress />
          </Link>
        </nav>
        <button
          type="button"
          title={compact ? "Expand navigation" : "Collapse navigation"}
          aria-label={compact ? "Expand navigation" : "Collapse navigation"}
          onClick={() => setCompact(!compact)}
        >
          {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
          <span>Collapse</span>
        </button>
      </aside>
      <div className={experience.workspace}>
        <main
          id="content"
          onClickCapture={(event) => {
            if (
              demo ||
              event.defaultPrevented ||
              event.button !== 0 ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey ||
              !(event.target instanceof Element)
            )
              return;
            const link = event.target.closest<HTMLAnchorElement>("a[href]");
            if (
              !link ||
              link.hasAttribute("download") ||
              (link.target && link.target !== "_self") ||
              link.origin !== window.location.origin ||
              link.pathname === pathname
            )
              return;
            const symbol = linkedSymbol(link.pathname);
            if (symbol) openResearch(cache, symbol);
          }}
          data-workspace-scroll={page === "research" ? "true" : undefined}
          className={experience.content}
          tabIndex={-1}
        >
          <AccessNotice />
          <ReleaseNotice />
          {demo && demo.routePrefix !== "" && (
            <div className="preview-label">
              Design preview · Illustrative data · Account actions disabled
            </div>
          )}
          {children}
          <ProductFooter />
        </main>
      </div>
      <nav className={experience.dock} aria-label="Mobile navigation">
        {primary
          .filter((item) =>
            mobileNavigation.some((entry) => entry.path === item.path),
          )
          .map((r) => nav(r))}
        {page === "research" && linkedSymbol(pathname) && (
          <span id="auryn-ask-mobile-slot" />
        )}
      </nav>
      <dialog
        ref={tools}
        onClick={closeOnBackdrop}
        data-auryn-dialog="workspace"
        className={`search-dialog approved-tools-dialog ${experience.toolsDialog}`}
        aria-label="Account & workspace"
      >
        <header className="dialog-head">
          <div>
            <h2>Account &amp; workspace</h2>
          </div>
          <button
            className="icon-button"
            aria-label="Close tools"
            onClick={() => tools.current?.close()}
          >
            <X size={21} />
          </button>
        </header>
        <div className="dialog-tools">
          {[
            {
              path: "discover",
              label: "Discover",
              detail: "Find your next research idea",
              icon: Compass,
            },
            {
              path: "compare",
              label: "Compare",
              detail: "See companies side by side",
              icon: Scale,
            },
            {
              path: "research-lab",
              label: "Strategy lab",
              detail: "Test a contribution strategy",
              icon: FlaskConical,
            },
            {
              path: "trading",
              label: "Paper trading",
              detail: "Practice with a paper portfolio",
              icon: ChartColumn,
            },
            {
              path: "help",
              label: "Help & support",
              detail: "Understand the tools",
              icon: HelpCircle,
            },
            {
              path: "changelog",
              label: "What’s new",
              detail: "Release notes and current version",
              icon: History,
            },
            {
              path: "settings",
              label: "Settings",
              detail: "Account, alerts and preferences",
              icon: Settings,
            },
            {
              path: "plans",
              label: "Plans",
              detail: "Membership and access",
              icon: Scale,
            },
          ]
            .filter(
              (tool) =>
                tool.path !== page &&
                (tool.path !== "trading" ||
                  !!demo ||
                  access.capabilities?.paperTrading),
            )
            .map(({ path, label, detail, icon: Icon }) => (
              <Link
                key={path}
                href={`${prefix}/${path}`}
                onNavigate={
                  path === "settings"
                    ? openSettings
                    : (event) => {
                        tools.current?.close();
                        if (["help", "changelog"].includes(path)) {
                          event.preventDefault();
                          try {
                            sessionStorage.setItem(
                              "auryn-document-scroll",
                              JSON.stringify({
                                href:
                                  window.location.pathname +
                                  window.location.search +
                                  window.location.hash,
                                top: window.scrollY,
                              }),
                            );
                          } catch {}
                          router.push(
                            documentHref(
                              path,
                              window.location.pathname +
                                window.location.search +
                                window.location.hash,
                            ),
                          );
                        }
                      }
                }
              >
                <span className="tool-icon">
                  <Icon size={21} />
                </span>
                <span>
                  <strong>{label}</strong>
                  <small>{detail}</small>
                </span>
                <ArrowUpRight size={17} className="tool-arrow" />
              </Link>
            ))}
        </div>
        <footer className="account-menu-footer">
          <button
            type="button"
            className="button"
            disabled={(!!demo && demo.routePrefix !== "") || signingOut}
            onClick={signOut}
          >
            <LogOut size={17} /> {signingOut ? "Signing out…" : "Sign out"}
          </button>
          {signOutError && <p role="alert">{signOutError}</p>}
        </footer>
      </dialog>
      <dialog
        data-auryn-dialog="search"
        className={`search-dialog ${experience.searchDialog}`}
        ref={search}
        onClick={closeOnBackdrop}
        aria-label="Search companies and crypto"
      >
        <header className="dialog-head">
          <h2>Find a company</h2>
          <button
            className="icon-button"
            aria-label="Close search"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => search.current?.close()}
          >
            <X size={21} />
          </button>
        </header>
        <Search autoFocus onNavigate={() => search.current?.close()} />
        <nav aria-label="Jump to workspace" className="command-shortcuts">
          {primary
            .filter((item) => item.path !== page)
            .map((item) => (
              <Link
                key={item.path}
                href={prefix + "/" + item.path}
                onClick={() => search.current?.close()}
              >
                {item.label} <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            ))}
        </nav>
      </dialog>
    </div>
  );
}
