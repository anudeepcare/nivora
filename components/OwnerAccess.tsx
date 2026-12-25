"use client";
import { useEffect, useState, useRef } from "react";
import {
  Users,
  SlidersHorizontal,
  CreditCard,
  Mail,
  BookOpen,
  Plus,
  X,
} from "lucide-react";
import styles from "./OwnerAccess.module.css";
import Link from "next/link";
import OwnerAccounts from "./OwnerAccounts";
import SupportInbox from "./SupportInbox";
import OwnerHandbook, { handbookChapterFromHash } from "./OwnerHandbook";
import OwnerEvidenceTools from "./OwnerEvidenceTools";
import { api } from "@/lib/client";
import { useAccess } from "./Access";
import {
  featureNames,
  defaultAccessConfig,
  type AccessConfig,
  type Feature,
  type Rule,
} from "@/lib/access-policy";
import { dateLabel } from "@/lib/format";
type Grant = {
  user_id: string;
  email: string;
  expires_at: string;
  revoked_at: string | null;
  cohort: string;
};
type Data = {
  config: AccessConfig;
  grants: Grant[];
  grantCount?: number | null;
  audit: { action: string; created_at: string; target: string | null }[];
  usage: number;
  enabled: boolean;
};
export default function OwnerAccess() {
  const { access, refresh } = useAccess();
  const grantDialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Data | null>(null),
    [config, setConfig] = useState(defaultAccessConfig),
    [email, setEmail] = useState(""),
    [expiry, setExpiry] = useState(""),
    [cohort, setCohort] = useState("friends"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [panel, setPanel] = useState("people"),
    [duration, setDuration] = useState<number | null>(null),
    [memberSearch, setMemberSearch] = useState(""),
    [memberFilter, setMemberFilter] = useState("active"),
    [memberSort, setMemberSort] = useState("expiry"),
    [endGroup, setEndGroup] = useState("");
  const load = async () => {
    const d = await api<Data>("owner/access");
    setData(d);
    setConfig(d.config);
    return d;
  };
  useEffect(() => {
    if (access.owner) void load().catch((e) => setMessage(e.message));
  }, [access.owner]);
  useEffect(() => {
    if (!access.owner) return;
    function openBookmarkedHandbook() {
      if (handbookChapterFromHash(window.location.hash) !== null)
        setPanel("handbook");
    }
    openBookmarkedHandbook();
    window.addEventListener("hashchange", openBookmarkedHandbook);
    return () =>
      window.removeEventListener("hashchange", openBookmarkedHandbook);
  }, [access.owner]);
  async function checkBilling() {
    setBusy(true);
    setMessage("");
    try {
      const r = await api<{ message: string }>("billing", { action: "check" });
      setMessage(r.message);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Billing check failed.");
    } finally {
      setBusy(false);
    }
  }
  async function save(body: unknown) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    let persisted = false;
    try {
      const result = await api<{ saved: boolean; grant?: Grant }>(
        "owner/access",
        body,
      );
      if (result.saved !== true)
        throw new Error(
          "Save could not be confirmed. Refresh before retrying.",
        );
      persisted = true;
      if (result.grant) grantDialog.current?.close();
      setEndGroup("");
      await load();
      await refresh();
      setMessage(
        result.grant
          ? `Pro access saved for ${result.grant.email} until ${new Date(result.grant.expires_at).toLocaleString()}.`
          : "Access updated. Payment subscriptions were not changed.",
      );
    } catch (e) {
      setMessage(
        persisted
          ? "Saved. Reload to see the updated records."
          : e instanceof Error
            ? e.message
            : "Update failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  const sections = [
    ["people", "People"],
    ["features", "Features"],
    ["payments", "Payments"],
    ["support", "Support"],
    ["handbook", "Owner handbook"],
    ["evidence", "Validation & records"],
  ];
  function selectPanel(id: string) {
    if (
      id !== "handbook" &&
      handbookChapterFromHash(window.location.hash) !== null
    )
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    setPanel(id);
    setMessage("");
  }
  const grants = data?.grants ?? [];
  const partial =
    !!data &&
    (data.grantCount != null
      ? data.grantCount > grants.length
      : grants.length >= 100);
  const now = Date.now();
  const statusOf = (g: Grant) =>
    g.revoked_at
      ? "revoked"
      : Date.parse(g.expires_at) > now
        ? "active"
        : "expired";
  const active = grants.filter((g) => statusOf(g) === "active");
  const expiring = active.filter(
    (g) => Date.parse(g.expires_at) <= now + 7 * 86400000,
  );
  const search = memberSearch.trim().toLowerCase();
  const filteredMembers = grants
    .filter(
      (g) =>
        (g.email.toLowerCase().includes(search) ||
          g.cohort.toLowerCase().includes(search)) &&
        (memberFilter === "all" ||
          (memberFilter === "soon"
            ? expiring.includes(g)
            : statusOf(g) === memberFilter)),
    )
    .sort((left, right) =>
      memberSort === "email"
        ? left.email.localeCompare(right.email)
        : (Date.parse(left.expires_at) - Date.parse(right.expires_at)) *
          (memberSort === "latest" ? -1 : 1),
    );
  function localDate(timestamp: number) {
    const date = new Date(timestamp);
    return new Date(timestamp - date.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  }
  if (!access.owner)
    return (
      <section className="membership-state">
        <h1>Owner controls</h1>
        <p>This area is available only to the configured workspace owner.</p>
      </section>
    );
  return (
    <section data-plaid-page="owner" className={styles.root}>
      <Link className={styles.back} href="/settings">
        ← Back to settings
      </Link>
      <header className={styles.heading} data-admin-heading="">
        <div>
          <h1>Admin controls</h1>
          {data && (
            <p className={styles.summary}>
              <span>
                <strong>{active.length}</strong> active Pro grants
              </span>
              <span>
                <strong>{expiring.length}</strong> expire in 7 days
              </span>
              {partial && (
                <span>
                  Latest {grants.length}
                  {data.grantCount ? ` of ${data.grantCount}` : ""} grants
                </span>
              )}
            </p>
          )}
        </div>
        <label className={styles.preview}>
          Preview access
          <select
            aria-label="Preview access"
            disabled={busy}
            value={access.preview ?? "owner"}
            onChange={(e) => {
              try {
                if (e.target.value === "owner")
                  sessionStorage.removeItem("auryn-owner-preview");
                else
                  sessionStorage.setItem("auryn-owner-preview", e.target.value);
                void refresh();
              } catch {
                setMessage("Preview could not be changed.");
              }
            }}
          >
            <option value="owner">Owner</option>
            <option value="free">Free</option>
            <option value="pro">Pro</option>
          </select>
        </label>
        <label className={styles.sectionChoice}>
          Section
          <select
            aria-label="Admin section"
            value={panel}
            onChange={(e) => selectPanel(e.currentTarget.value)}
          >
            {sections.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </header>
      <nav className="admin-section-nav" aria-label="Admin sections">
        {sections.map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={panel === id}
            aria-controls={`admin-${id}`}
            onClick={() => selectPanel(id)}
          >
            {id === "people" ? (
              <Users size={17} aria-hidden="true" />
            ) : id === "features" ? (
              <SlidersHorizontal size={17} aria-hidden="true" />
            ) : id === "payments" ? (
              <CreditCard size={17} aria-hidden="true" />
            ) : id === "handbook" ? (
              <BookOpen size={17} aria-hidden="true" />
            ) : (
              <Mail size={17} aria-hidden="true" />
            )}
            {label}
          </button>
        ))}
      </nav>
      {panel === "handbook" && (
        <section id="admin-handbook">
          <OwnerHandbook />
        </section>
      )}
      {panel === "evidence" && (
        <section id="admin-evidence">
          <OwnerEvidenceTools />
        </section>
      )}
      {message && (
        <p className="membership-feedback" role="status">
          {message}
        </p>
      )}
      {panel === "people" && partial && (
        <p role="status">
          Quick trials are unavailable while only part of the grant list is
          loaded. Check existing access before using Grant access.
        </p>
      )}
      {panel === "people" && (
        <OwnerAccounts
          grants={data?.grants}
          busy={busy || partial}
          onGrant={(address) => {
            setEmail(address);
            setCohort("trial");
            setDuration(7);
            setExpiry(localDate(Date.now() + 7 * 86400000));
            setMessage("");
            grantDialog.current?.showModal();
          }}
        />
      )}
      {!data ? (
        <button
          className="button"
          onClick={() => void load().catch((e) => setMessage(e.message))}
        >
          Load controls
        </button>
      ) : (
        <>
          <section
            id="admin-features"
            hidden={panel !== "features"}
            className="membership-panel"
          >
            <header>
              <div>
                <h2>Feature access</h2>
                <p>
                  {data.enabled
                    ? "Rules apply to member accounts. The owner keeps full access."
                    : "Controls are inactive on this deployment."}
                </p>
              </div>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save({ action: "settings", config });
              }}
            >
              <div className="owner-field-grid">
                <div className={styles.allowances}>
                  <div>
                    <span>Free · companies per month</span>
                    <strong>{config.freeResearch}</strong>
                  </div>
                  <div>
                    <span>Pro · company research</span>
                    <strong>Unlimited</strong>
                  </div>
                </div>
                {(["freeWatchlist", "proWatchlist", "proAi"] as const).map(
                  (k) => (
                    <label key={k}>
                      {
                        {
                          freeResearch: "Free research / month",
                          proResearch: "Pro research / month",
                          freeWatchlist: "Free watchlist",
                          proWatchlist: "Pro watchlist",
                          proAi: "Pro AI / month",
                        }[k]
                      }
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        required
                        disabled={busy}
                        value={Number.isFinite(config[k]) ? config[k] : ""}
                        onChange={(e) =>
                          setConfig({ ...config, [k]: e.target.valueAsNumber })
                        }
                      />
                    </label>
                  ),
                )}
              </div>
              <h3>Who can use each feature</h3>
              <div className="owner-feature-grid">
                {Object.entries(featureNames).map(([key, label]) => (
                  <label key={key}>
                    <span>
                      {label}
                      {key === "ai" && config.proAi === 0
                        ? " · 0 requests"
                        : ""}
                    </span>
                    <select
                      disabled={busy}
                      data-access-rule={config.rules[key as Feature] ?? "pro"}
                      value={config.rules[key as Feature] ?? "pro"}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          rules: {
                            ...config.rules,
                            [key]: e.target.value as Rule,
                          },
                        })
                      }
                    >
                      {key !== "ai" ? (
                        <option value="free">Everyone</option>
                      ) : config.rules.ai === "free" ? (
                        <option value="free" disabled>
                          Pro quota only
                        </option>
                      ) : null}
                      <option value="pro">All Pro</option>
                      <option value="beta">Complimentary only</option>
                      <option value="off">Off</option>
                    </select>
                  </label>
                ))}
              </div>
              <button className="button primary" disabled={busy}>
                {busy ? "Saving…" : "Save access rules"}
              </button>
            </form>
          </section>
          <section
            id="admin-people"
            hidden={panel !== "people"}
            className="membership-panel"
          >
            <header className={styles.sectionHeading}>
              <div>
                <h2>Complimentary Pro</h2>
                <p role="status">
                  {filteredMembers.length} of {grants.length} grants shown
                </p>
              </div>
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() => {
                  setEmail("");
                  setCohort("friends");
                  setExpiry("");
                  setDuration(null);
                  setMessage("");
                  grantDialog.current?.showModal();
                }}
              >
                <Plus size={16} aria-hidden="true" />
                Grant access
              </button>
            </header>

            {partial && (
              <p role="status">
                Counts and filters cover the {grants.length} most recently
                updated grants. Ending group access affects the entire group.
              </p>
            )}
            <div className="admin-member-tools">
              <label>
                Find a member
                <input
                  type="search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Email or group"
                />
              </label>
              <label>
                Status
                <select
                  value={memberFilter}
                  onChange={(e) => setMemberFilter(e.target.value)}
                >
                  <option value="active">Active</option>
                  <option value="soon">Ends ≤7d</option>
                  <option value="expired">Expired</option>
                  <option value="revoked">Revoked</option>
                  <option value="all">All grants</option>
                </select>
              </label>
              <label>
                Sort by
                <select
                  value={memberSort}
                  onChange={(e) => setMemberSort(e.target.value)}
                >
                  <option value="expiry">Ending first</option>
                  <option value="latest">Ending last</option>
                  <option value="email">Email A–Z</option>
                </select>
              </label>
            </div>
            {!filteredMembers.length ? (
              <p className={styles.noMembers} role="status">
                {data.grants.length
                  ? "No members match this filter."
                  : "No complimentary grants yet."}
              </p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.members}>
                  <caption className="sr-only">
                    Complimentary member access
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Member</th>
                      <th scope="col">Group</th>
                      <th scope="col">Access · local time</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.map((g) => (
                      <tr key={g.user_id}>
                        <td data-label="Member">
                          <strong>{g.email}</strong>
                        </td>
                        <td data-label="Group">{g.cohort}</td>
                        <td data-label="Access">
                          <span
                            className={styles.grantStatus}
                            data-status={statusOf(g)}
                          >
                            {statusOf(g) === "active"
                              ? "Active"
                              : g.revoked_at
                                ? "Revoked"
                                : "Expired"}
                          </span>
                          <small>
                            {g.revoked_at
                              ? "Ended"
                              : statusOf(g) === "active"
                                ? "Until"
                                : "Expired on"}{" "}
                            <time dateTime={g.revoked_at ?? g.expires_at}>
                              {new Date(
                                g.revoked_at ?? g.expires_at,
                              ).toLocaleString(undefined, {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </time>
                          </small>
                        </td>
                        <td
                          data-label="Actions"
                          className="admin-member-actions"
                        >
                          <button
                            type="button"
                            className="button"
                            disabled={busy}
                            onClick={() => {
                              setEmail(g.email);
                              setCohort(g.cohort);
                              const start =
                                statusOf(g) === "active"
                                  ? Date.parse(g.expires_at)
                                  : Date.now();
                              setExpiry(localDate(start + 30 * 86400000));
                              setDuration(null);
                              setMessage(
                                `Review the new date for ${g.email}, then give access to save.`,
                              );
                              grantDialog.current?.showModal();
                            }}
                          >
                            Extend 30 days
                          </button>
                          <button
                            className="button"
                            disabled={busy || statusOf(g) !== "active"}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `End complimentary Pro for ${g.email}? Paid subscriptions stay active.`,
                                )
                              )
                                void save({
                                  action: "revoke",
                                  userId: g.user_id,
                                });
                            }}
                          >
                            Revoke
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <details className={styles.danger}>
              <summary>End group access</summary>
              <p>
                Only complimentary grants are revoked. Paid subscriptions are
                untouched.
              </p>
              <label>
                Group name
                <input
                  value={endGroup}
                  autoComplete="off"
                  onChange={(e) => setEndGroup(e.target.value)}
                  maxLength={40}
                />
              </label>
              <button
                className="button"
                disabled={busy || !endGroup.trim()}
                onClick={() => {
                  if (
                    window.confirm(
                      `Revoke complimentary access for all members of group “${endGroup.trim()}”?`,
                    )
                  )
                    void save({
                      action: "revoke-cohort",
                      cohort: endGroup.trim(),
                    });
                }}
              >
                Revoke this group
              </button>
            </details>
          </section>
          <section
            id="admin-payments"
            hidden={panel !== "payments"}
            className="membership-panel"
          >
            <h2>Payments</h2>
            <p>
              Check your billing connection. Manage invoices and subscriptions
              in Stripe.
            </p>
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => void checkBilling()}
            >
              {busy ? "Checking…" : "Check Stripe connection"}
            </button>
            <a
              className="button"
              href="https://dashboard.stripe.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Stripe ↗
            </a>
            <div className="admin-plan-defaults">
              <strong>Free · 100 companies/month</strong>
              <p>Pro · $2.99/month · Unlimited company research</p>
            </div>
          </section>
          <details
            hidden={panel !== "people"}
            className="membership-panel admin-activity"
          >
            <summary>Recent activity</summary>
            <p>
              {data.usage} recorded research/AI usage entries this UTC month.
            </p>
            {data.audit.map((a, i) => (
              <div className="owner-audit-row" key={i}>
                <span>
                  {(
                    {
                      grant: "Pro access granted",
                      revoke: "Complimentary access revoked",
                      settings: "Feature settings updated",
                      "revoke-cohort": "Group access ended",
                    } as Record<string, string>
                  )[a.action] ?? a.action}
                  {a.target
                    ? ` · ${data.grants.find((g) => g.user_id === a.target)?.email ?? a.target}`
                    : ""}
                </span>
                <time>{new Date(a.created_at).toLocaleString()}</time>
              </div>
            ))}
          </details>
        </>
      )}
      <dialog
        ref={grantDialog}
        className={styles.dialog}
        aria-labelledby="grant-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <header className={styles.dialogHeading}>
          <h2 id="grant-title">Grant Pro access</h2>
          <button
            type="button"
            aria-label="Close grant access"
            disabled={busy}
            onClick={() => grantDialog.current?.close()}
          >
            <X size={20} />
          </button>
        </header>

        <p>Use an existing account email and choose an end date.</p>
        <div className="admin-duration-row" aria-label="Quick access duration">
          <span>Quick duration</span>
          {[7, 30, 90].map((days) => (
            <button
              type="button"
              className="button"
              key={days}
              aria-pressed={duration === days}
              disabled={busy}
              onClick={() => {
                setDuration(days);
                setMessage("");
                setExpiry(localDate(Date.now() + days * 86400000));
              }}
            >
              {days} days
            </button>
          ))}
        </div>
        <form
          className="owner-grant-form"
          onSubmit={(e) => {
            e.preventDefault();
            const end = Date.parse(expiry);
            if (
              !Number.isFinite(end) ||
              end <= Date.now() ||
              end > Date.now() + 366 * 86400000 ||
              localDate(end) !== expiry.slice(0, 16)
            ) {
              setMessage("Choose a valid local time within the next year.");
              return;
            }
            if (!cohort.trim()) {
              setMessage("Enter a group name.");
              return;
            }
            void save({
              action: "grant",
              email: email.trim(),
              expiresAt: new Date(end).toISOString(),
              cohort: cohort.trim(),
            });
          }}
        >
          <label>
            Account email
            <input
              type="email"
              required
              autoComplete="off"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Access ends · your local time
            <input
              type="datetime-local"
              required
              value={expiry}
              onChange={(e) => {
                setExpiry(e.target.value);
                setDuration(null);
              }}
            />
          </label>
          <label>
            Group
            <input
              maxLength={40}
              required
              value={cohort}
              onChange={(e) => setCohort(e.target.value)}
            />
          </label>
          {expiry && (
            <p className="admin-expiry-summary">
              Access will end {new Date(expiry).toLocaleString()}. Review the
              date before saving.
            </p>
          )}
          <button className="button primary" disabled={busy}>
            Grant complimentary Pro
          </button>
        </form>

        {message && <p role="status">{message}</p>}
      </dialog>
      {panel === "support" && (
        <section id="admin-support">
          <SupportInbox />
        </section>
      )}
    </section>
  );
}
