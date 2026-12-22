"use client";
import AlertDelivery from "./AlertDelivery";
import { initialAlertType } from "@/lib/alert-setup";
import { newRequestId } from "@/lib/client-id";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, RefreshCw, Trash2, Check } from "lucide-react";
import { api } from "@/lib/client";
import { useProduct, useResource } from "./Session";
import { PageHeading, Notice } from "./Ui";
import { alertDestination } from "@/lib/research-inbox";
import { quoteTime } from "@/lib/format";
type Rule = {
  key: string;
  body: {
    symbol: string;
    type: string;
    name: string;
    threshold: number | null;
    enabled: boolean;
  };
};
type Event = {
  source_url?: string;
  event_key?: string | null;
  rule_key?: string | null;
  id: string;
  symbol: string;
  title: string;
  detail: string;
  created_at: string;
  read_at: string | null;
};
const topics: Record<string, string> = {
  "day-down": "Daily price drop",
  "day-up": "Daily price gain",
  "price-below": "Price below my level",
  "price-above": "Price above my level",
  "company-news": "Company news",
  "analyst-news": "Analyst headlines",
  "insider-news": "Insider headlines",
  "pace-change": "Confirmed Pace change",
  "monthly-zone": "Confirmed monthly Pace zone",
  "atlas-change": "Atlas score change",
  "earnings-soon": "Earnings approaching",
  "new-filing": "New company filing",
  "exposure-approach": "Approaching a measured exposure strike",
  "exposure-cross": "Crossing a measured exposure strike",
  "interest-below": "Interest coverage falls below",
  "sbc-above": "Stock pay / revenue rises above",
  "current-below": "Current ratio falls below",
  "margin-below": "Operating margin falls below",
};
function noLevel(kind: string) {
  return (
    kind.endsWith("-news") || kind === "pace-change" || kind === "new-filing"
  );
}
function initialValue(kind: string) {
  if (kind.startsWith("day-") || kind === "sbc-above") return "10";
  if (kind === "current-below" || kind === "atlas-change") return "1";
  if (kind === "margin-below") return "0";
  if (kind.startsWith("exposure-")) return "100";
  return "2";
}
function ruleLabel({ type, threshold }: Rule["body"]) {
  const title = topics[type] ?? type.replaceAll("-", " ");
  if (noLevel(type) || threshold === null) return title;
  const value =
    type === "monthly-zone"
      ? "P" + threshold
      : type === "earnings-soon"
        ? threshold + (threshold === 1 ? " day" : " days")
        : type === "atlas-change"
          ? threshold + (threshold === 1 ? " point" : " points")
          : type.startsWith("day-") ||
              ["sbc-above", "margin-below"].includes(type)
            ? threshold + "%"
            : type === "interest-below" || type === "current-below"
              ? threshold + "×"
              : type.startsWith("price-") ||
                  type === "exposure-approach" ||
                  type === "exposure-cross"
                ? "$" + threshold
                : threshold;
  return title + " · " + value;
}
export default function AlertCenter() {
  const { demo, workspace, owner } = useProduct(),
    prefix = demo && demo.routePrefix !== "" ? "/preview" : "",
    previewRules = useMemo(
      () => (demo ? { documents: [] as Rule[] } : undefined),
      [demo],
    ),
    previewEvents = useMemo(
      () => (demo ? { events: [] as Event[] } : undefined),
      [demo],
    );
  const rules = useResource<{ documents: Rule[] }>(
      "documents?kind=alert",
      previewRules,
    ),
    events = useResource<{ events: Event[] }>("alerts", previewEvents);
  const params = useSearchParams();
  const requestedSymbol = params.get("symbol") ?? "";
  const [symbol, setSymbol] = useState(requestedSymbol),
    [type, setType] = useState(() => initialAlertType(params.get("type"))),
    [threshold, setThreshold] = useState(() => initialValue(type)),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const allEvents = events.data?.events ?? [];
  const unread = allEvents.filter((event) => !event.read_at);
  async function action(fn: () => Promise<unknown>, reloadRules = true) {
    setBusy(true);
    setMessage("");
    try {
      if (demo)
        throw Error(
          "This preview does not create alerts. Sign in to monitor your companies.",
        );
      await fn();
      if (reloadRules) rules.refresh();
      events.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    await action(async () => {
      await api(
        "documents",
        {
          kind: "alert",
          key: newRequestId(),
          body: {
            symbol: symbol.trim().toUpperCase(),
            type,
            threshold: noLevel(type) ? 0 : Number(threshold),
            enabled: true,
            name: "",
          },
        },
        undefined,
        owner,
      );
      setMessage("Alert created for " + symbol.trim().toUpperCase() + ".");
    });
  }
  return (
    <section data-plaid-page="alerts" className="alerts-studio">
      <PageHeading
        title="Alerts"
        subtitle="Track price moves, company news and changes in Pace and Atlas."
        action={
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              action(async () => {
                const r = await api<{
                  checked: number;
                  total: number;
                  remaining: number;
                  created: number;
                  errors: string[];
                }>(
                  "alerts",
                  {
                    op: "check",
                    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                  },
                  undefined,
                  owner,
                );
                setMessage(
                  `Checked ${r.checked} of ${r.total} enabled rules · ${r.created} new alerts${r.remaining ? " · More rules queued. Check again to continue." : ""}${r.errors.length ? ` · ${r.errors.join(" ")}` : ""}`,
                );
              })
            }
          >
            <RefreshCw size={16} />
            Check now
          </button>
        }
      />
      {(message || rules.error || events.error) && (
        <Notice>{message || rules.error || events.error}</Notice>
      )}
      {!demo && <AlertDelivery key={owner} owner={owner} />}
      <form onSubmit={add} className="alert-builder">
        <label>
          Company
          <input
            required
            list="saved-alert-symbols"
            value={symbol}
            placeholder="Ticker"
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
          />
          <datalist id="saved-alert-symbols">
            {workspace?.watchlist.map((w) => (
              <option key={w.symbol}>{w.symbol}</option>
            ))}
          </datalist>
        </label>
        <label>
          Notify me about
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setThreshold(initialValue(e.target.value));
            }}
          >
            {Object.entries(topics).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {!noLevel(type) && (
          <label>
            {type.startsWith("day-")
              ? "Move · %"
              : type === "atlas-change"
                ? "Change · points"
                : type === "monthly-zone"
                  ? "Exact Pace zone (0 = pause)"
                  : type === "earnings-soon"
                    ? "Days before earnings"
                    : type === "sbc-above" || type === "margin-below"
                      ? "Threshold · %"
                      : type === "interest-below" || type === "current-below"
                        ? "Threshold · ×"
                        : "Price · USD"}
            <input
              type="number"
              step={
                type === "monthly-zone" || type === "earnings-soon"
                  ? "1"
                  : ".01"
              }
              min={
                type === "atlas-change"
                  ? ".1"
                  : type === "margin-below"
                    ? "-1000"
                    : type === "monthly-zone"
                      ? "0"
                      : type === "earnings-soon"
                        ? "1"
                        : ".01"
              }
              max={
                type === "day-down"
                  ? "100"
                  : type === "day-up"
                    ? "1000"
                    : type === "atlas-change"
                      ? "10"
                      : type === "monthly-zone"
                        ? "4"
                        : type === "earnings-soon"
                          ? "30"
                          : undefined
              }
              required
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
            />
          </label>
        )}
        {type.startsWith("exposure-") && (
          <p className="small muted">
            Checks a fixed measured strike against fresh saved observations. The
            first check establishes a baseline. Later checks can record an
            approach within 0.5% or a crossing. Use a map cell for an
            expiration-specific rule.
          </p>
        )}
        <button className="button primary" disabled={busy}>
          <Plus size={16} />
          Create alert
        </button>
      </form>
      {(type.startsWith("day-") ||
        type.endsWith("-news") ||
        type === "pace-change" ||
        type === "atlas-change") && (
        <p className="footnote" role="status">
          {type.startsWith("day-")
            ? "Once per market day when a fresh observed price is " +
              (threshold || "…") +
              "% or more " +
              (type === "day-down" ? "below" : "above") +
              " the previous close. A brief move between checks can be missed."
            : type === "pace-change"
              ? "The first completed month sets a baseline. Future completed months trigger only when the zone changes."
              : type === "atlas-change"
                ? "The first balanced score sets a baseline. A change of at least " +
                  (threshold || "…") +
                  " points in either direction resets the baseline and triggers an alert."
                : "Each check uses the newest matching headline since you created this rule. News can be delayed." +
                  (type === "company-news"
                    ? ""
                    : " These are headline filters. They do not verify trades or rating changes.")}
        </p>
      )}
      {(type === "monthly-zone" ||
        type === "price-below" ||
        type === "price-above") && (
        <div className="panel" role="status" aria-live="polite">
          <strong>Alert preview · {symbol.trim() || "your company"}</strong>
          <p>
            {type === "monthly-zone"
              ? `Notify me when an available completed monthly reading is exactly P${threshold || "…"}. Each matching month can create one event per rule, even if the zone has not changed. A first check can match an already confirmed month.`
              : `Notify me once when an available, non-stale observed price is ${type === "price-above" ? "at or above" : "at or below"} my ${threshold || "…"} USD level. A first check can already meet this condition. Create a new rule to re-arm it.`}
          </p>
          <p className="footnote">
            {type === "monthly-zone"
              ? "Forming readings, intramonth band touches and weekly readings do not trigger this rule."
              : "A temporary move between checks can be missed."}{" "}
            Matching events appear in your alert history.
          </p>
        </div>
      )}
      <details className="workspace-help">
        <summary>How alerts work</summary>
        <p>
          Financial alerts use the first reading as a baseline. Later checks
          flag a crossing from within your limit to outside it. Missing data
          leaves the baseline in place.
        </p>
        <p>
          Checks use available source timestamps. Use Check now for a manual
          check. Choose automatic monitoring, email or push under Delivery &amp;
          schedule when available. Email delivery is subject to daily and
          monthly limits.
        </p>
      </details>
      <div className="two-col support">
        <section>
          <h2>Your rules</h2>
          {rules.data?.documents.length ? (
            rules.data.documents.map((r) => (
              <div className="compact-record" key={r.key}>
                <div>
                  <b>{r.body.symbol}</b>
                  <p>{ruleLabel(r.body)}</p>
                </div>
                <button
                  className="icon-button"
                  aria-label={`Remove ${r.body.symbol} alert`}
                  disabled={busy}
                  onClick={() =>
                    action(() =>
                      api(
                        "documents",
                        {
                          op: "delete",
                          kind: "alert",
                          key: r.key,
                        },
                        undefined,
                        owner,
                      ),
                    )
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          ) : (
            <p className="quiet-state">
              Choose a company and condition above to create your first alert.
            </p>
          )}
        </section>
        <section>
          <h2>Alert history</h2>
          {!!allEvents.length && (
            <div
              className="segments"
              role="group"
              aria-label="Filter alert history"
            >
              <button
                type="button"
                aria-pressed={!unreadOnly}
                className={!unreadOnly ? "active" : ""}
                onClick={() => setUnreadOnly(false)}
              >
                All · {allEvents.length}
              </button>
              <button
                type="button"
                aria-pressed={unreadOnly}
                className={unreadOnly ? "active" : ""}
                onClick={() => setUnreadOnly(true)}
              >
                Unread · {unread.length}
              </button>
            </div>
          )}
          {allEvents.length && unreadOnly && !unread.length ? (
            <p role="status">All caught up.</p>
          ) : allEvents.length ? (
            (unreadOnly ? unread : allEvents).map((e) => (
              <article className="compact-record" key={e.id}>
                <div>
                  {e.symbol?.toUpperCase() === "ACCOUNT" ||
                  /^(digest|portfolio):/.test(e.event_key ?? "") ? (
                    <b>{e.title}</b>
                  ) : (
                    <Link
                      href={
                        prefix +
                        alertDestination(e.symbol, e.event_key, e.rule_key)
                      }
                    >
                      <b>{e.title}</b>
                    </Link>
                  )}
                  <p>{e.detail}</p>
                  {e.source_url?.startsWith("https://") && (
                    <a
                      href={e.source_url}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      Read original source ↗
                    </a>
                  )}
                  <small>
                    {quoteTime(e.created_at)}
                    {e.read_at ? " · Read" : ""}
                  </small>
                </div>
                {!e.read_at && (
                  <button
                    className="icon-button"
                    disabled={busy || events.loading}
                    aria-label={`Mark alert read for ${e.symbol}`}
                    onClick={() =>
                      action(
                        () =>
                          api(
                            "alerts",
                            { op: "read", id: e.id },
                            undefined,
                            owner,
                          ),
                        false,
                      )
                    }
                  >
                    <Check size={17} />
                  </button>
                )}
              </article>
            ))
          ) : (
            <p className="quiet-state">
              Alerts will appear here when a check matches one of your rules.
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
