"use client";
import { SecurityLogo } from "./Ui";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { MarketEvent } from "@/lib/home-feed";
import type { QuoteRows } from "@/lib/portfolio-quotes";
import { ArrowUpRight, Bell, Bookmark, Check } from "lucide-react";
import { api } from "@/lib/client";
import { useProduct, useResource } from "./Session";
import {
  researchInbox,
  homeHighlights,
  rankedInbox,
  holdingImpact,
  type InboxAlert,
} from "@/lib/research-inbox";
import { dateLabel, amount } from "@/lib/format";
import styles from "./ResearchInbox.module.css";

export default function ResearchInbox({
  today,
  events = [],
  coverageIssue = false,
  quotes = {},
  now = Date.now(),
  visible = true,
}: {
  today: string;
  events?: MarketEvent[];
  coverageIssue?: boolean;
  quotes?: QuoteRows;
  now?: number;
  visible?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [scope, setScope] = useState("All");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const { workspace, demo, cache } = useProduct();
  const notes = useResource<{
    documents: {
      key: string;
      body: { reviewDate?: string; condition?: string };
    }[];
  }>("documents?kind=note", demo ? { documents: [] } : undefined);
  const alerts = useResource<{ events: InboxAlert[] }>(
    "alerts",
    demo ? { events: [] } : undefined,
  );
  const refresh = alerts.refresh;
  useEffect(() => {
    if (demo || !visible) return;
    // Only read the account's existing inbox. Checking provider rules is a separate action.
    let last = cache.get("alerts")?.at ?? Date.now();
    function sync() {
      const stamp = Math.max(last, cache.get("alerts")?.at ?? 0);
      if (document.visibilityState !== "visible" || Date.now() - stamp < 120000)
        return;
      last = Date.now();
      refresh();
    }
    sync();
    const timer = window.setInterval(sync, 120000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [demo, visible, cache, refresh]);
  async function markRead(id: string) {
    if (busy || demo) return;
    setBusy(true);
    setMessage("");
    try {
      await api("alerts", { op: "read", id });
      refresh();
    } catch {
      setMessage("Couldn’t mark the alert read. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const positions = workspace?.positions ?? [];
  const held = new Set(
    positions
      .filter((p) => p.assetType !== "cash" && p.quantity > 0)
      .map((p) => p.symbol),
  );
  const watch = new Set(workspace?.watchlist.map((w) => w.symbol) ?? []);
  const followed = [...new Set([...held, ...watch])];
  const impact = holdingImpact(positions, quotes, now);
  const items = researchInbox({
    today,
    events,
    positions,
    followed,
    alerts: alerts.data?.events ?? [],
  });
  for (const note of notes.data?.documents ?? []) {
    const date = note.body.reviewDate;
    if (
      followed.includes(note.key) &&
      date &&
      date <= today &&
      Number.isFinite(Date.parse(date))
    )
      items.push({
        id: `${note.key}:review:${date}`,
        symbol: note.key,
        date,
        title: `${note.key} · Your saved review`,
        detail:
          note.body.condition ||
          "Revisit the question you saved for this company.",
        href: `/research/${encodeURIComponent(note.key.replace("/", "-"))}?tab=Thesis&view=notes`,
      });
  }
  const filters = [
    { label: "All", rows: items },
    { label: "Holdings", rows: items.filter((x) => held.has(x.symbol)) },
    {
      label: "Watchlist",
      rows: items.filter((x) => watch.has(x.symbol) && !held.has(x.symbol)),
    },
  ].filter(
    (f, index) => !index || (f.rows.length > 0 && f.rows.length < items.length),
  );
  const filter = filters.find((f) => f.label === scope) ?? filters[0];
  const ranked = rankedInbox(filter.rows, today, held);
  const short = homeHighlights(filter.rows, today, held).slice(0, 5);
  const highlights = expanded ? ranked : short;
  const prefix = demo && demo.routePrefix !== "" ? "/preview" : "";
  const incomplete = notes.error || alerts.error || coverageIssue;
  if (!items.length && !impact) {
    const loading =
      (!alerts.data && alerts.loading) || (!notes.data && notes.loading);
    return (
      <section
        className={styles.quiet}
        data-clear={!incomplete && !loading && followed.length > 0}
        aria-label="Today’s highlights"
      >
        <div>
          <h2>
            <Bell size={16} aria-hidden="true" />
            Alerts &amp; reviews
          </h2>
          <span role="status">
            {incomplete
              ? "Some updates couldn’t load."
              : loading
                ? "Checking for updates…"
                : !followed.length
                  ? "Follow a company to see updates here."
                  : "No new alerts or reviews."}
          </span>
        </div>
        <Link
          href={prefix + (demo || !followed.length ? "/watchlist" : "/alerts")}
        >
          {demo || !followed.length ? "Watchlist" : "Manage alerts"}{" "}
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </section>
    );
  }
  return (
    <section
      className={styles.inbox}
      data-today-inbox=""
      aria-label="Today’s highlights"
    >
      <header>
        <h2>{items.length ? "Needs your attention" : "Portfolio impact"}</h2>
        <Link href={prefix + (demo ? "/watchlist" : "/alerts")}>
          {demo ? "Watchlist" : "Alerts"} <ArrowUpRight size={16} />
        </Link>
      </header>
      {impact && (
        <Link
          className={styles.impact}
          data-holding-impact=""
          href={`${prefix}/research/${encodeURIComponent(impact.leader.symbol)}?tab=Snapshot`}
        >
          <span>Largest stock impact · {dateLabel(impact.day)}</span>
          <strong>
            <span>
              <SecurityLogo symbol={impact.leader.symbol} size={26} />
              {impact.leader.symbol}
            </span>
            <b data-gain={impact.leader.move > 0}>
              {impact.leader.move > 0 ? "+" : "−"}
              {amount(Math.abs(impact.leader.move), "USD")}
            </b>
          </strong>
          <small>
            Estimate based on current shares · {impact.covered}/{impact.total}{" "}
            stocks
          </small>
        </Link>
      )}
      {filters.length > 1 && (
        <div
          className={styles.filters}
          role="group"
          aria-label="Filter highlights"
        >
          {filters.map((f) => (
            <button
              type="button"
              key={f.label}
              aria-pressed={filter === f}
              onClick={() => {
                setScope(f.label);
                setExpanded(false);
              }}
            >
              {f.label} · {f.rows.length}
            </button>
          ))}
        </div>
      )}
      <div className={styles.cards}>
        {highlights.map((item) => {
          const alert = item.id.startsWith("alert:");
          const earnings = item.id.includes(":earnings:");
          const Icon = alert ? Bell : Bookmark;
          return (
            <article
              key={item.id}
              className={styles.row}
              data-kind={alert ? "alert" : "review"}
            >
              <div className={styles.highlight}>
                <span className={styles.category}>
                  <Icon size={16} />
                  {alert ? "Alert" : earnings ? "Earnings" : "Review"} ·{" "}
                  {held.has(item.symbol) ? "Held" : "Watchlist"}
                </span>
                <time dateTime={item.date}>{dateLabel(item.date)}</time>
                <h3>{item.title}</h3>
                <p>{item.detail}</p>
              </div>
              <div className={styles.actions}>
                <Link
                  href={prefix + item.href}
                  className={styles.action}
                  aria-label={`Open ${item.title}`}
                >
                  {item.id.endsWith(":cost-basis")
                    ? "Portfolio"
                    : earnings
                      ? "Earnings"
                      : item.id.includes(":review:")
                        ? "Review note"
                        : "Research"}{" "}
                  <ArrowUpRight size={16} />
                </Link>
                {alert && !demo && (
                  <button
                    className={styles.read}
                    type="button"
                    aria-label={`Mark ${item.title} as read`}
                    disabled={busy || alerts.loading}
                    onClick={() => markRead(item.id.slice(6))}
                  >
                    <Check size={15} />
                    Mark read
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {ranked.length > short.length && (
        <button
          className={styles.expand}
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          {expanded ? "Show highlights" : `Show all ${ranked.length} items`}
        </button>
      )}
      {message && <small role="alert">{message}</small>}
      {incomplete && (
        <small>
          Some updates could not be loaded. These highlights may be incomplete.
        </small>
      )}
    </section>
  );
}
