"use client";
import { useState, useEffect } from "react";
import { RefreshCw } from "lucide-react";
import type { AccountDirectory, AccountRow } from "@/lib/owner-accounts";
import { api } from "@/lib/client";
import s from "./OwnerAccounts.module.css";

function stamp(value: string) {
  return (
    <time dateTime={value}>
      {new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })}
    </time>
  );
}

export default function OwnerAccounts({
  grants,
  onGrant,
  busy,
}: {
  grants?: { email: string; expires_at: string; revoked_at: string | null }[];
  onGrant: (email: string) => void;
  busy: boolean;
}) {
  const [directory, setDirectory] = useState<AccountDirectory | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    api<AccountDirectory>("owner/accounts", undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setDirectory(data);
          setPage(0);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reload]);
  const rows = directory?.accounts ?? [];
  const asOf = directory ? Date.parse(directory.asOf) : 0;
  const recent = (r: AccountRow) =>
    Date.parse(r.created) >= asOf - 7 * 86400000;
  const choices = [
    { id: "all", title: "Accounts", matches: () => true },
    { id: "recent", title: "New in 7 days", matches: recent },
    {
      id: "waiting",
      title: "Unconfirmed",
      matches: (r: AccountRow) => !r.confirmed,
    },
    {
      id: "stuck",
      title: "No first sign-in",
      matches: (r: AccountRow) => r.confirmed && !r.last,
    },
  ];
  const query = search.trim().toLowerCase();
  const selected = choices.find((c) => c.id === filter) ?? choices[0];
  const results = rows.filter(
    (r) =>
      selected.matches(r) &&
      [r.name, r.email, ...r.methods].join(" ").toLowerCase().includes(query),
  );
  const size = 8,
    start = page * size;
  return (
    <section className={s.directory} aria-labelledby="accounts-title">
      <div className={s.heading}>
        <div>
          <h2 id="accounts-title">Registered users</h2>
          <p>
            {directory ? (
              <>Updated {stamp(directory.asOf)}</>
            ) : (
              "All sign-up methods"
            )}
          </p>
        </div>
        <button
          type="button"
          className="button"
          disabled={loading}
          onClick={() => setReload((n) => n + 1)}
        >
          <RefreshCw size={15} aria-hidden="true" />
          Refresh
        </button>
      </div>
      {loading && <p role="status">Loading accounts…</p>}
      {error && (
        <p role="alert">
          Couldn’t refresh accounts.{" "}
          {directory ? "Previous results are still shown. " : ""}Try again.
        </p>
      )}
      {directory && (
        <>
          {directory.partial && (
            <p role="status">
              Showing up to 1,000 accounts. Counts and search apply to this
              list.
            </p>
          )}
          <div className={s.filters} role="group" aria-label="Filter accounts">
            {choices.map((c) => (
              <button
                type="button"
                key={c.id}
                aria-pressed={filter === c.id}
                onClick={() => {
                  setFilter(c.id);
                  setPage(0);
                }}
              >
                <strong>{rows.filter(c.matches).length}</strong>
                {c.title}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="Find a registered user"
            autoComplete="off"
            placeholder="Search name, email or sign-in method"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
          {filter === "stuck" && (
            <p>Email confirmed, with no recorded sign-in.</p>
          )}
          {!results.length ? (
            <p role="status">No accounts match.</p>
          ) : (
            <ul className={s.list}>
              {results.slice(start, start + size).map((r) => {
                const grant = grants?.find(
                  (g) =>
                    g.email.toLowerCase() === r.email.toLowerCase() &&
                    !g.revoked_at &&
                    Date.parse(g.expires_at) > Date.now(),
                );
                return (
                  <li key={r.email || r.created}>
                    <div className={s.who}>
                      <strong>{r.name || r.email || "No email"}</strong>
                      {r.name && <span>{r.email}</span>}
                      <small>
                        {r.methods.join(" · ") || "Unknown method"}
                        {r.owner ? " · Owner" : ""}
                      </small>
                    </div>
                    <div>
                      <small>Joined</small>
                      {stamp(r.created)}
                    </div>
                    <div>
                      <small>Last sign-in</small>
                      {r.last ? (
                        stamp(r.last)
                      ) : (
                        <strong className={s.waiting}>
                          {r.confirmed ? "Never signed in" : "Email pending"}
                        </strong>
                      )}
                    </div>
                    <div className={s.action}>
                      {r.owner ? (
                        "Full access"
                      ) : grant ? (
                        <>Trial ends {stamp(grant.expires_at)}</>
                      ) : r.email && r.confirmed ? (
                        <button
                          type="button"
                          className="button"
                          aria-label={`Grant trial to ${r.email}`}
                          disabled={busy || !grants}
                          onClick={() => onGrant(r.email)}
                        >
                          Grant trial
                        </button>
                      ) : (
                        "Awaiting email"
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {results.length > size && (
            <div className={s.pager}>
              <button
                type="button"
                className="button"
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span role="status">
                {start + 1}–{Math.min(start + size, results.length)} of{" "}
                {results.length}
              </span>
              <button
                type="button"
                className="button"
                disabled={start + size >= results.length}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
