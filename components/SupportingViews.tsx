"use client";
import plaidDiscovery from "./PlaidDiscovery.module.css";
import EvidenceDetails from "./EvidenceDetails";
import ComparisonCharts from "./ComparisonCharts";
import ContributionCompare from "./ContributionCompare";
import decisionStyles from "./DecisionLists.module.css";
import compareStyles from "./CompareReference.module.css";
import { APP_VERSION } from "@/lib/releases";
import settingsStyles from "./SettingsPage.module.css";
import helpStyles from "./HelpPage.module.css";
import { SettingsSignalPolicies } from "./SettingsExperience";
import { sameProviderSymbol } from "@/lib/provider-symbol";
import { SUPPORT_EMAIL } from "@/lib/site-metadata";
import { ContextLink } from "./ContextLink";
import AccountDeletion from "./AccountDeletion";
import { PrivacyChoices } from "./AnalyticsConsent";
import PaceGuidance from "./PaceGuidance";
import Search from "./Search";
import PaceHelp from "./PaceHelp";
import { loadComparison, comparisonCompatibility } from "@/lib/comparison";
import { researchEdge } from "@/lib/edge-research";

import DisplayPreferences from "./DisplayPreferences";
import ResearchPreferenceControls from "./ResearchPreferences";
import PwaDiagnostics from "./PwaDiagnostics";
import { useAccess } from "./Access";
import { settingsReturnHref } from "@/lib/settings-navigation";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Radio,
  Palette,
  BookOpen,
  UserRound,
  ArrowUpRight,
  Bell,
  FlaskConical,
  ShieldCheck,
  RefreshCw,
  ArrowLeft,
  ChevronRight,
  LogOut,
} from "lucide-react";
import { useProduct, useResource } from "./Session";
import { readResource } from "@/lib/resource-cache";
import { PageHeading, Notice, Empty, SecurityLogo, Help } from "./Ui";
import { ResearchHome } from "./Workspace";
import { api, authClient, signOutAndRedirect } from "@/lib/client";
import { amount, percent, dateLabel, symbolInput } from "@/lib/format";
import { perspective } from "@/lib/analysis";
import type { Research } from "@/lib/types";
export function Settings() {
  const { workspace, demo, owner } = useProduct();
  const { access } = useAccess();
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const [backHref, setBackHref] = useState(`${prefix}/overview`);
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [account, setAccount] = useState<{
    email: string;
    providers: string[];
  } | null>(null);
  useEffect(() => {
    setBackHref(
      settingsReturnHref(
        new URLSearchParams(window.location.search).get("from"),
        prefix,
      ),
    );
  }, [prefix]);
  const [currentSection, setCurrentSection] = useState("settings-signals");
  useEffect(() => {
    const sync = () => {
      const id = window.location.hash.slice(1);
      setCurrentSection(
        document
          .getElementById(id)
          ?.matches(".workspace-settings-groups > section")
          ? id
          : "settings-signals",
      );
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    if (demo && demo.routePrefix !== "") return;
    let active = true;
    authClient()
      .auth.getUser()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setMessage("Account details could not be loaded. Please try again.");
          return;
        }
        if (data.user)
          setAccount({
            email: data.user.email || "",
            providers: [
              ...new Set((data.user.identities || []).map((x) => x.provider)),
            ],
          });
      })
      .catch(() => {
        if (active)
          setMessage("Account details could not be loaded. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [demo]);
  async function update(e: React.FormEvent) {
    e.preventDefault();
    if (demo && demo.routePrefix !== "") {
      setMessage("Account changes are disabled in the preview.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await authClient().auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      setMessage("Password updated.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Password update failed.");
    } finally {
      setBusy(false);
    }
  }
  const email =
    account?.email ||
    workspace?.email ||
    (demo ? "Design preview" : "Loading account…");
  return (
    <section
      data-plaid-page="settings"
      className={`settings-page workspace-settings ${settingsStyles.page}`}
    >
      <div className="settings-page-toolbar">
        <Link
          href={backHref}
          scroll={false}
          className="settings-back"
          aria-label="Back to previous screen"
        >
          <ArrowLeft size={18} /> Back
        </Link>
        <PageHeading
          title="Settings"
          subtitle="Your research, display, and portfolio preferences."
        />
      </div>
      {message && (
        <div className="settings-feedback" role="status">
          <Notice>{message}</Notice>
        </div>
      )}
      <div className="workspace-account-row" data-atlas="account">
        <span className="settings-profile-avatar" aria-hidden="true">
          {email[0]?.toUpperCase() || "A"}
        </span>
        <div>
          <strong title={email}>{email}</strong>
          <p>
            {access.owner
              ? "Owner access"
              : access.plan === "pro"
                ? "Pro membership"
                : "Free membership"}
          </p>
        </div>
        <Link className="text-link" href={`${prefix}/plans`}>
          Manage plan <ArrowUpRight size={16} />
        </Link>
        <button
          type="button"
          className="settings-signout"
          disabled={(!!demo && demo.routePrefix !== "") || busy || signingOut}
          onClick={async () => {
            if (demo && demo.routePrefix !== "") return;
            setSigningOut(true);
            setMessage("");
            try {
              await signOutAndRedirect();
            } catch (error) {
              setMessage(
                error instanceof Error
                  ? error.message
                  : "Could not sign out. Please try again.",
              );
              setSigningOut(false);
            }
          }}
        >
          <LogOut size={17} /> {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
      <nav className="settings-section-links" aria-label="Settings sections">
        {(
          [
            ["settings-signals", "Signals", Radio],
            ["settings-appearance", "Appearance", Palette],
            ["settings-research", "Research", BookOpen],
            ["settings-policy", "Guardrails", ShieldCheck],
            ["settings-account", "Account", UserRound],
            ["settings-notifications", "Alerts", Bell],
          ] as const
        ).map(([id, label, Icon]) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={currentSection === id ? "location" : undefined}
            aria-controls={id}
            onClick={(event) => {
              if (
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              window.history.replaceState(window.history.state, "", `#${id}`);
              setCurrentSection(id);
            }}
          >
            <Icon size={19} aria-hidden="true" />
            {label}
          </a>
        ))}
      </nav>
      <div
        className="workspace-settings-groups"
        data-selected-section={currentSection}
      >
        <SettingsSignalPolicies section="signals" />
        <section id="settings-appearance" className="workspace-setting-group">
          <header>
            <span>
              <small>APPEARANCE</small>
              <strong>Display preferences</strong>
            </span>
          </header>
          <div className="workspace-setting-body">
            <DisplayPreferences />
          </div>
        </section>
        <section id="settings-research" className="workspace-setting-group">
          <header>
            <span>
              <small>RESEARCH</small>
              <strong>Research defaults</strong>
            </span>
          </header>
          <div className="workspace-setting-body">
            <ResearchPreferenceControls showConcentration={false} />
          </div>
        </section>
        <SettingsSignalPolicies section="policy" />
        <SettingsSignalPolicies section="notifications" />
        <section id="settings-account" className="workspace-setting-group">
          <header>
            <span>
              <small>ACCOUNT</small>
              <strong>Sign-in & security</strong>
            </span>
          </header>
          <div className="workspace-setting-body">
            {!!account?.providers.length && (
              <div
                className="account-identities"
                aria-label="Connected sign-in methods"
              >
                {account.providers.map((provider) => (
                  <span key={provider}>
                    {provider === "google"
                      ? "Google"
                      : provider === "x" || provider === "twitter"
                        ? "X"
                        : provider === "email"
                          ? "Email"
                          : provider}
                  </span>
                ))}
              </div>
            )}
            <details className="settings-password-change">
              <summary>Change password</summary>
              <form className="password-form" onSubmit={update}>
                <label>
                  New password
                  <input
                    type="password"
                    minLength={8}
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <p>
                  Use at least 8 characters and a password you don’t use
                  elsewhere.
                </p>
                <button
                  className="button primary"
                  disabled={busy || (!!demo && demo.routePrefix !== "")}
                >
                  {busy ? "Saving…" : "Update password"}
                </button>
              </form>
            </details>
            {!demo && !access.preview && owner && owner !== "preview" && (
              <AccountDeletion owner={owner} key={owner} />
            )}
          </div>
        </section>
      </div>
      <nav
        className="workspace-settings-shortcuts"
        data-account-support={currentSection === "settings-account"}
        aria-label="Account and support"
      >
        <ContextLink page="help">
          <ShieldCheck size={18} />
          <span>Help & support</span>
          <ChevronRight size={17} />
        </ContextLink>
        <ContextLink page="changelog">
          <Bell size={18} />
          <span>What’s new · {APP_VERSION}</span>
          <ChevronRight size={17} />
        </ContextLink>
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          title={`Opens your email app to ${SUPPORT_EMAIL}`}
        >
          <ShieldCheck size={18} />
          <span>
            Email support{" "}
            <small className="settings-email-hint">Opens your email app</small>
          </span>
          <ChevronRight size={17} />
        </a>
        <div className="settings-analytics-shortcut">
          <PrivacyChoices />
        </div>
        {access.owner && (
          <Link href={`${prefix}/owner`}>
            <ShieldCheck size={18} />
            <span>Admin controls</span>
            <ChevronRight size={17} />
          </Link>
        )}
      </nav>
    </section>
  );
}

export function Compare({ initialSymbols = "" }: { initialSymbols?: string }) {
  const { demo, workspace, cache } = useProduct(),
    prefix = demo && demo.routePrefix !== "" ? "/preview" : "",
    [draft, setDraft] = useState(initialSymbols),
    [symbols, setSymbols] = useState(initialSymbols),
    [rows, setRows] = useState<Research[]>([]),
    [success, setSuccess] = useState(""),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [editing, setEditing] = useState(!initialSymbols),
    [referenceSymbol, setReferenceSymbol] = useState(
      initialSymbols.split(",")[0] ?? "",
    );
  useEffect(() => {
    if (!symbols) {
      setRows([]);
      return;
    }
    let active = true;
    setRows([]);
    setLoading(true);
    setError("");
    loadComparison(symbols.split(","), (s) => {
      if (demo) return Promise.resolve(demo.research[s]);
      const key = `research/${encodeURIComponent(s.replace("/", "-"))}`;
      return readResource(cache, key, 300000, () => api<Research>(key));
    })
      .then(({ rows, issues }) => {
        if (active) {
          setRows(rows);
          setError(issues.join(" "));
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [symbols, demo, cache]);
  const savedPreview = useMemo(
      () => (demo ? { documents: [] } : undefined),
      [demo],
    ),
    saved = useResource<{
      documents: { key: string; body: { name: string; symbols: string[] } }[];
    }>("documents?kind=comparison", savedPreview);
  async function saveComparison() {
    if (saving || rows.length < 2) return;
    setSaving(true);
    setSuccess("");
    try {
      if (demo) throw Error("Sign in to save a comparison.");
      await api("documents", {
        kind: "comparison",
        key:
          "comparison-" +
          rows
            .map((r) => r.company.symbol)
            .join("-")
            .slice(0, 60),
        body: {
          name: rows.map((r) => r.company.symbol).join(" / "),
          symbols: rows.map((r) => r.company.symbol),
        },
      });
      saved.refresh();
      setSuccess("Comparison saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }
  const selected = draft.split(/[\s,]+/).filter(Boolean);
  const picks = useMemo(() => {
    if (!editing || !workspace) return [];
    const items: string[] = [];
    for (const { symbol } of [
      ...(workspace.watchlist ?? []),
      ...(workspace.positions ?? []).filter(
        (p) => p.assetType === "stock" && p.quantity > 0,
      ),
    ]) {
      if (
        symbol.includes("/") ||
        items.some((s) => sameProviderSymbol(s, symbol))
      )
        continue;
      if (demo && !demo.research[symbol]) continue;
      items.push(symbol);
      if (items.length === 6) break;
    }
    return items;
  }, [editing, workspace, demo]);
  function changeSelection(symbol: string, toggle = false) {
    const remaining = selected.filter((s) => !sameProviderSymbol(s, symbol));
    if (remaining.length !== selected.length) {
      if (toggle) setDraft(remaining.join(", "));
    } else if (selected.length < 4) {
      setDraft([...selected, symbol].join(", "));
    } else {
      setError("Remove a company before adding another.");
      return;
    }
    setError("");
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const list = selected
        .map(symbolInput)
        .filter(
          (s, i, all) =>
            all.findIndex((other) => sameProviderSymbol(other, s)) === i,
        );
      if (list.length < 2 || list.length > 4)
        throw Error("Choose two to four companies.");
      setSuccess("");
      setDraft(list.join(", "));
      setSymbols(list.join(","));
      setEditing(false);
      setReferenceSymbol(list[0]);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check the symbols");
    }
  }
  // Keep the comparison stable while editing tickers or switching the highlighted column.
  const values = useMemo(
    () =>
      rows.map((r) => ({
        r,
        p: perspective(r),
        edge: researchEdge(
          r,
          !!workspace?.positions.some(
            (p) =>
              sameProviderSymbol(p.symbol, r.company.symbol) && p.quantity > 0,
          ),
          demo ? Date.parse(r.retrievedAt) : Date.now(),
        ),
      })),
    [rows, workspace?.positions, demo],
  );
  const compatibility = comparisonCompatibility(
    values.map(({ p }) => ({
      currency: p.last?.currency,
      end: p.last?.end,
      basis: p.periodBasis,
    })),
  );
  const sharedDate = (dates: (string | undefined | null)[]) =>
    dates.length > 1 &&
    dates[0] &&
    dates.every((date) => date && dateLabel(date) === dateLabel(dates[0]))
      ? dateLabel(dates[0])
      : null;
  const quoteDate = sharedDate(
    values.map(({ r }) => (r.quote?.price != null ? r.quote.asOf : null)),
  );
  const modelDate = sharedDate(
    values.map(({ edge }) => edge.decision.publishedValuation?.referenceDate),
  );
  const reportDate = values.every(
    ({ p }) => p.periodBasis === values[0]?.p.periodBasis,
  )
    ? sharedDate(values.map(({ p }) => p.last?.end))
    : null;
  const metricValue = (p: ReturnType<typeof perspective>, i: number) =>
    i === 1
      ? p.growth
      : i === 4
        ? p.last?.margin
        : i === 5
          ? p.last?.fcfMargin
          : null;
  const scales = new Map(
    [1, 4, 5].map(
      (i) =>
        [
          i,
          Math.max(
            0,
            ...values.map(({ p }) => Math.abs(metricValue(p, i) ?? 0)),
          ),
        ] as const,
    ),
  );
  return (
    <section
      className={`${decisionStyles.compare} ${compareStyles.page} ${plaidDiscovery.compare}`}
    >
      <header
        className={compareStyles.heading}
        data-reading-heading=""
        data-plaid-tone="purple"
      >
        <div className="number-first-title">
          <h1>Compare companies</h1>
          <Help label="Comparing companies">
            <p>
              Highlighted column is a comparison reference, not a ranking. No
              automatic winner or allocation is inferred.
            </p>
            <p>
              Check reporting dates and currencies when comparing figures.
              Dashes indicate missing observations. Bars compare signed
              percentages with the largest magnitude in the same row.
            </p>
          </Help>
        </div>
        {(!editing || values.length > 0) && (
          <div className={compareStyles.actions}>
            <button
              disabled={saving}
              className="button primary"
              type="button"
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              {editing
                ? "Done"
                : values.length
                  ? "Change companies"
                  : "Choose companies"}
            </button>
            {rows.length >= 2 && !demo && !editing && (
              <button type="button" disabled={saving} onClick={saveComparison}>
                {saving ? "Saving…" : "Save comparison"}
              </button>
            )}
          </div>
        )}
      </header>
      <div className={compareStyles.editor} hidden={!editing}>
        <div className="source-line">
          {saved.data?.documents.map((d) => (
            <button
              className="text-button"
              key={d.key}
              onClick={() => {
                setSuccess("");
                setDraft(d.body.symbols.join(","));
                setSymbols(d.body.symbols.join(","));
                setReferenceSymbol(d.body.symbols[0] ?? "");
                setEditing(false);
              }}
            >
              {d.body.name}
            </button>
          ))}
        </div>
        <div className={compareStyles.prompt}>
          <label htmlFor="compare-symbols">Choose 2–4 tickers</label>
          <span aria-live="polite">{selected.length} of 4</span>
        </div>
        <form className="compare-search" onSubmit={submit}>
          <input
            maxLength={100}
            id="compare-symbols"
            aria-label="Companies to compare"
            placeholder="MSFT, AAPL"
            autoCapitalize="characters"
            spellCheck={false}
            autoComplete="off"
            value={draft}
            onChange={(e) => {
              setError("");
              setDraft(e.target.value.toUpperCase());
            }}
          />
          <button className="button primary" disabled={loading}>
            {loading ? "Loading evidence…" : "Compare companies"}
          </button>
        </form>
        <div className={compareStyles.helpers}>
          <details className={decisionStyles.lookup}>
            <summary>Find companies by name</summary>
            <div className="compare-picker">
              <Search onSelect={changeSelection} />
            </div>
          </details>
          {picks.length > 0 && (
            <div
              className={compareStyles.picks}
              role="group"
              aria-label="Watchlist and holdings"
            >
              <span>Your stocks</span>
              {picks.map((symbol) => {
                const active = selected.some((s) =>
                  sameProviderSymbol(s, symbol),
                );
                return (
                  <button
                    type="button"
                    key={symbol}
                    aria-pressed={active}
                    onClick={() => changeSelection(symbol, true)}
                  >
                    <SecurityLogo symbol={symbol} size={22} />
                    {symbol}
                    <span aria-hidden="true">{active ? "✓" : "+"}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {error && <Notice error>{error}</Notice>}
      {success && <Notice>{success}</Notice>}
      {compatibility.length > 0 && (
        <p className="context-note">{compatibility.join(" ")}</p>
      )}
      {values.length ? (
        <div
          className={`table-scroll ${compareStyles.matrix}`}
          role="region"
          aria-label="Company comparison, scroll for more metrics and columns"
          tabIndex={0}
        >
          <table className="compare-table">
            <colgroup>
              <col style={{ width: `${(1 / (values.length + 1)) * 100}%` }} />
              {values.map(({ r }) => (
                <col
                  key={r.company.symbol}
                  style={{ width: `${100 / (values.length + 1)}%` }}
                />
              ))}
            </colgroup>
            <thead aria-label="Decision comparison">
              <tr>
                <th scope="col">
                  Metric
                  {quoteDate && (
                    <small className={compareStyles.shared}>
                      Quotes
                      <br />
                      {quoteDate}
                    </small>
                  )}
                  {reportDate && (
                    <small className={compareStyles.shared}>
                      {values[0].p.periodBasis}
                      <br />
                      {reportDate}
                    </small>
                  )}
                </th>
                {values.map(({ r, p }) => (
                  <th
                    scope="col"
                    key={r.company.symbol}
                    data-reference={
                      r.company.symbol === referenceSymbol || undefined
                    }
                  >
                    <Link
                      href={`${prefix}/research/${encodeURIComponent(r.company.symbol.replace("/", "-"))}`}
                    >
                      <SecurityLogo symbol={r.company.symbol} size={30} />
                      {r.company.symbol}
                    </Link>
                    {r.quote?.price != null && (
                      <div className={compareStyles.quote}>
                        <strong>
                          {amount(r.quote.price, r.quote.currency)}
                        </strong>
                        {(!quoteDate || r.quote.stale) && (
                          <small>
                            {[
                              r.quote.stale ? "Older quote" : null,
                              quoteDate ? null : dateLabel(r.quote.asOf),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        )}
                      </div>
                    )}
                    <button
                      aria-label={"Use " + r.company.symbol + " as reference"}
                      className={compareStyles.referenceButton}
                      type="button"
                      aria-pressed={r.company.symbol === referenceSymbol}
                      onClick={() => setReferenceSymbol(r.company.symbol)}
                    >
                      {r.company.symbol === referenceSymbol
                        ? "Reference"
                        : "Use as reference"}
                    </button>
                    {!reportDate && (
                      <small className={decisionStyles.basisDate}>
                        {p.periodBasis} · {dateLabel(p.last?.end)}
                      </small>
                    )}
                    <details className={decisionStyles.basis}>
                      <summary>Accounting basis</summary>
                      <dl>
                        <div>
                          <dt>Company</dt>
                          <dd>{r.company.name}</dd>
                        </div>

                        <div>
                          <dt>Reporting currency</dt>
                          <dd>{p.last?.currency || "Unavailable"}</dd>
                        </div>
                      </dl>
                    </details>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                "Revenue",
                "Revenue growth",
                "Net income",
                "Free cash flow",
                "Operating margin",
                "Free cash flow margin",
                "Atlas value",
                "Price trend",
                "AURYN View",
                "AURYN Pace",
              ].map((label, i) => (
                <tr key={label}>
                  <th scope="row">
                    {label}
                    {label === "Atlas value" && modelDate && (
                      <small className={compareStyles.shared}>
                        {modelDate}
                      </small>
                    )}
                  </th>
                  {values.map(({ r, p, edge }) => {
                    const measure = metricValue(p, i);
                    const scale = scales.get(i) ?? 0;
                    const model = edge.decision.publishedValuation;
                    return (
                      <td
                        data-numeric={i < 6 || undefined}
                        key={r.company.symbol}
                        data-reference={
                          r.company.symbol === referenceSymbol || undefined
                        }
                      >
                        {
                          [
                            p.last?.revenue == null
                              ? "—"
                              : amount(p.last.revenue, p.last.currency, true),
                            p.growth == null ? "—" : percent(p.growth),
                            p.last?.netIncome == null
                              ? "—"
                              : amount(p.last.netIncome, p.last.currency, true),
                            p.last?.fcf == null
                              ? "—"
                              : amount(p.last.fcf, p.last.currency, true),
                            p.last?.margin == null
                              ? "—"
                              : percent(p.last.margin),
                            p.last?.fcfMargin == null
                              ? "—"
                              : percent(p.last.fcfMargin),
                            <Link
                              key="atlas"
                              className={compareStyles.atlas}
                              href={`${prefix}/research/${encodeURIComponent(r.company.symbol.replace("/", "-"))}?tab=Valuation`}
                              aria-label={
                                model
                                  ? undefined
                                  : `Review ${r.company.symbol} valuation coverage`
                              }
                            >
                              {model ? (
                                <>
                                  {(["bear", "base", "bull"] as const).map(
                                    (k) => (
                                      <span key={k} data-case={k}>
                                        <span>{k}</span>
                                        <b>
                                          {amount(model[k], r.quote.currency)}
                                        </b>
                                      </span>
                                    ),
                                  )}
                                  {!modelDate && (
                                    <small>
                                      {dateLabel(model.referenceDate)}
                                    </small>
                                  )}
                                </>
                              ) : (
                                "Check coverage ↗"
                              )}
                            </Link>,
                            p.tech.trend || "—",
                            <div key="view">
                              <strong>{edge.decision.contextLabel}</strong>
                              {edge.decision.context?.title &&
                                edge.decision.context.title !==
                                  edge.pacePresentation.actionLabel && (
                                  <small className="block">
                                    {edge.decision.context.title}
                                  </small>
                                )}
                              <EvidenceDetails
                                reason={edge.reason}
                                entry={edge.decision.actionLabels.entry}
                                holding={edge.decision.actionLabels.holding}
                              />
                            </div>,
                            <div key="pace">
                              <strong>
                                {edge.pacePresentation.actionLabel || "Review"}
                              </strong>{" "}
                              <span className={compareStyles.zone}>
                                {edge.pacePresentation.code}
                              </span>
                              <details className={compareStyles.readings}>
                                <summary>Period readings</summary>
                                <PaceGuidance
                                  view={edge.pacePresentation}
                                  readings={edge.pacePeriods}
                                  compact
                                />
                              </details>
                            </div>,
                          ][i]
                        }
                        {!compatibility.length &&
                          measure != null &&
                          scale > 0 && (
                            <span
                              aria-hidden="true"
                              className={compareStyles.scale}
                            >
                              <i
                                style={{
                                  width: (Math.abs(measure) * 50) / scale + "%",
                                  left: measure < 0 ? undefined : "50%",
                                  right: measure < 0 ? "50%" : undefined,
                                  background:
                                    measure < 0 ? "var(--red)" : "var(--green)",
                                }}
                              />
                            </span>
                          )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : loading ? (
        <p role="status">Loading comparison…</p>
      ) : null}
      {values.length >= 2 && (
        <details className={compareStyles.contribution}>
          <summary>Test your next addition</summary>
          <p>
            Apply the same amount to each company independently. No suggested
            allocation is generated.
          </p>
          <ContributionCompare
            defaultOpen
            symbols={values.map(({ r }) => r.company.symbol)}
            prefix={prefix}
          />
        </details>
      )}
      {values.length > 0 && (
        <div className={compareStyles.tools}>
          <PaceHelp trigger="Understand AURYN Pace" />
          <details className={decisionStyles.details}>
            <summary>Price and financial charts</summary>
            <ComparisonCharts research={values.map(({ r }) => r)} />
          </details>
        </div>
      )}
    </section>
  );
}
export function HelpPage() {
  const topics = [
    [
      "Business economics",
      "AURYN separates reported financial results from a long-term investment thesis. Positive revenue or cash flow alone does not prove a moat. Company disclosures, competition and financing need their own evidence.",
    ],
    [
      "Valuation scenarios",
      "Cash-flow scenarios show how growth, dilution and required return affect estimated value. They are assumption-driven sensitivity analyses. Specialized businesses, ADRs and incomplete share records require further reconciliation.",
    ],
    [
      "Monthly accumulation",
      "Monthly Pace uses price history to assess pullbacks and extensions. For eligible U.S. equities, calibrated readings also use daily trend, volatility and momentum, subject to the model’s release date and sufficient data. Older or ineligible readings can use an earlier policy. The forming month is provisional; completed months and weekly readings are shown separately. A multiplier is not leverage, a return forecast or a trade instruction.",
    ],
    [
      "Price history and technicals",
      "Quotes and chart bars have separate observation timestamps. Filing links and calculation details remain available where supported. Chart ranges do not change the business assessment. Fibonacci prices are references based on displayed anchors, not confirmed support.",
    ],
    [
      "Live and extended-session prices",
      "Research streams available trades and checks quotes every minute when streaming is unavailable. Portfolio defaults to five-minute checks; Live adds streaming with a two-minute fallback, while Hourly and Manual reduce requests. Updates pause in hidden pages. Premarket and after-hours observations appear when available; closed markets retain the latest observation. Crypto can update continuously. A refresh checks for new data; it does not create a new trade or change an observation timestamp. Delays, coverage and connection limits can apply.",
    ],
    [
      "Portfolio accounting",
      "Holdings show recorded positions and unrealized gains or losses, with missing prices disclosed. Managed balances and margin debt are shown separately. After confirming a complete USD ledger, the account history view can compare account value and net contributions with SPY and QQQ using the same dated deposits and withdrawals. Only supported U.S.-listed instruments are covered. Benchmarks are hypothetical balances, not percentage returns.",
    ],
    [
      "AI research",
      "AI can summarize and challenge supplied evidence. A source citation is not a guarantee that the interpretation is correct. Reports require configured access and explicit generation; they do not place orders.",
    ],
    [
      "Sources and access",
      "Company statements use available financial data and SEC company facts. Period, currency and source details stay attached to the evidence. Availability varies by listing and reporting history. Commercial display rights must be confirmed with market-data providers before selling access.",
    ],
  ];
  return (
    <article className={`help-article ${helpStyles.page}`}>
      <PageHeading
        title="Methodology & data"
        subtitle="Understand the numbers. Know their limits."
      />
      <div className={helpStyles.layout}>
        <nav className={helpStyles.topics} aria-label="Methodology topics">
          {topics.map(([title], index) => (
            <a key={title} href={`#methodology-${index}`}>
              {title}
            </a>
          ))}
        </nav>
        <div className={helpStyles.reader}>
          {topics.map(([title, text], index) => (
            <section key={title} id={`methodology-${index}`}>
              <span className={helpStyles.number} aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h2>{title}</h2>
              <p>{text}</p>
            </section>
          ))}
          <PwaDiagnostics />
        </div>
      </div>
    </article>
  );
}
