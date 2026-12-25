"use client";
import ListingMark from "./ListingMark";
import RecordTable from "./RecordTable";
import { ArrowUpRight } from "lucide-react";
import { useState, useEffect } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { EarningsAnalysisView } from "@/lib/earnings-analysis";
const EarningsAnalysisPanel = dynamic(() => import("./EarningsAnalysisPanel"));
import { useResource } from "./Session";
import {
  type GlobalCalendar,
  earningsSessions,
  calendarDayGroups,
  earningsWindow,
} from "@/lib/global-earnings";
import { dateLabel } from "@/lib/format";
import { marketTime } from "@/lib/market-time";
import s from "./GlobalEarningsCalendar.module.css";
const sessions = {
  before_open: "Before open",
  after_close: "After close",
  during_market: "During market",
  unknown: "Time not announced",
};
const figure = (x: number | null) =>
  x === null
    ? "Not supplied"
    : x.toLocaleString(undefined, {
        maximumFractionDigits: 2,
        notation: Math.abs(x) >= 1000000 ? "compact" : "standard",
      });
export default function GlobalEarningsCalendar({
  pageTitle = false,
}: { pageTitle?: boolean } = {}) {
  const Title = pageTitle ? "h1" : "h2";
  const [days, setDays] = useState(14);
  const [view, setView] = useState<"calendar" | EarningsAnalysisView>(
    "calendar",
  );
  const [day, setDay] = useState(() => earningsWindow(7)?.from ?? "");
  useEffect(() => {
    const update = () => setDay(earningsWindow(7)?.from ?? "");
    const timer = window.setInterval(update, 60000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  return (
    <section
      className={s.root}
      aria-label="Market earnings calendar"
      data-market-report="earnings"
    >
      <header className={s.lead}>
        <Title>Earnings calendar</Title>
        <div
          className="auryn-view-tabs"
          role="group"
          aria-label="Earnings view"
        >
          {(
            [
              ["calendar", "Upcoming"],
              ["recent", "Reported"],
              ["statistics", "Weekly stats"],
              ["ranked", "Ranked"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={view === value}
              onClick={() => setView(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      {view === "calendar" ? (
        <CalendarWindow
          key={`${days}:${day}`}
          days={days}
          day={day}
          setDays={setDays}
        />
      ) : (
        <EarningsAnalysisPanel key={`${view}:${day}`} view={view} />
      )}
    </section>
  );
}
function CalendarWindow({
  days,
  day,
  setDays,
}: {
  days: number;
  day: string;
  setDays: (n: number) => void;
}) {
  const result = useResource<GlobalCalendar>(
    `global-earnings?days=${days}&day=${encodeURIComponent(day)}`,
    undefined,
    300000,
  );
  const [status, setStatus] = useState("all"),
    [session, setSession] = useState("all"),
    [search, setSearch] = useState(""),
    [date, setDate] = useState(""),
    [requestedPage, setPage] = useState(0),
    [layout, setLayout] = useState<"tiles" | "table">("tiles");
  const data = result.data;
  const today = earningsWindow(7)?.from ?? "";
  const upcoming =
    data?.events.filter((e) => !e.reported && e.date >= today) ?? [];
  const matches = upcoming.filter(
    (e) =>
      (status === "all" || e.confirmed === (status === "confirmed")) &&
      (session === "all" || e.session === session) &&
      `${e.ticker} ${e.company}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const dates = data
    ? calendarDayGroups(matches, data.windowStart, data.windowEnd).filter(
        (group) => group.events.length > 0,
      )
    : [];
  const chosenDay = dates.find((group) => group.date === date);
  const filtered = chosenDay?.events ?? matches;
  const busiest = Math.max(1, ...dates.map((group) => group.events.length));
  const lastPage = Math.max(0, Math.ceil(filtered.length / 25) - 1);
  const page = Math.min(requestedPage, lastPage);
  const shown = filtered.slice(page * 25, page * 25 + 25);
  const matchingFilters =
    status !== "all" || session !== "all" || !!search.trim();
  function chooseDay(value: string) {
    setDate(value);
    setPage(0);
  }
  function clearFilters() {
    setStatus("all");
    setSession("all");
    setSearch("");
    chooseDay("");
  }
  return (
    <>
      <div className={s.toolbar}>
        <div
          className="auryn-detail-tabs"
          role="group"
          aria-label="Calendar window"
        >
          {[7, 14, 30].map((n) => (
            <button
              key={n}
              aria-pressed={days === n}
              onClick={() => setDays(n)}
            >
              {n} days
            </button>
          ))}
        </div>
        <div className={s.filters}>
          <label className={s.search}>
            <span className="sr-only">Company or ticker</span>
            <svg
              viewBox="0 0 24 24"
              width="17"
              height="17"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="m15 15 6 6" />
            </svg>
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                chooseDay("");
              }}
              placeholder="Company or ticker"
            />
          </label>
          <label>
            <span className="sr-only">Confirmation</span>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                chooseDay("");
              }}
            >
              <option value="all">All dates</option>
              <option value="confirmed">Company confirmed</option>
              <option value="estimated">Estimated date</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Report session</span>
            <select
              value={session}
              onChange={(e) => {
                setSession(e.target.value);
                chooseDay("");
              }}
            >
              <option value="all">All sessions</option>
              {earningsSessions.map((v) => (
                <option key={v} value={v}>
                  {sessions[v]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {result.loading ? (
        <p role="status">Loading the earnings schedule…</p>
      ) : result.error ? (
        <div role="status">
          <p>{result.error}</p>
          <div className={s.controls}>
            <button type="button" onClick={result.refresh}>
              Retry calendar
            </button>
          </div>
        </div>
      ) : data ? (
        <>
          {dates.length > 2 && (
            <div
              className={s.dateRail}
              role="group"
              aria-label="Filter reports by date"
            >
              <button
                type="button"
                aria-pressed={!chosenDay}
                onClick={() => chooseDay("")}
              >
                All days
              </button>
              {dates.map(({ date: value, events }) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={chosenDay?.date === value}
                  aria-label={`${dateLabel(value)}, ${events.length} ${events.length === 1 ? "report" : "reports"}`}
                  onClick={() =>
                    chooseDay(chosenDay?.date === value ? "" : value)
                  }
                >
                  <time dateTime={value}>
                    {new Intl.DateTimeFormat("en-US", {
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(value))}
                  </time>
                  <b>{events.length}</b>
                  <span aria-hidden="true">
                    <i
                      style={{ width: (events.length / busiest) * 100 + "%" }}
                    />
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className={s.resultsBar}>
            <div
              className={s.summaryRow}
              aria-label="Loaded calendar summary"
              aria-live="polite"
            >
              <strong>
                {dateLabel(data.windowStart)} – {dateLabel(data.windowEnd)}
              </strong>
              <span>
                <b>{filtered.length}</b>{" "}
                <span className="sr-only">Loaded reports</span>
                <span aria-hidden="true">
                  {filtered.length === 1 ? "report" : "reports"}
                </span>
              </span>
              <span>
                <b>{filtered.filter((e) => e.confirmed).length}</b> confirmed
              </span>
              {matchingFilters && (
                <button type="button" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </div>
            <div
              className={s.layoutSwitch}
              role="group"
              aria-label="Calendar layout"
            >
              {(["tiles", "table"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={layout === v}
                  onClick={() => setLayout(v)}
                >
                  {v === "tiles" ? "Calendar" : "List"}
                </button>
              ))}
            </div>
          </div>
          {data.preview && (
            <p className={s.notice}>
              Limited provider preview. Only the first week of the requested
              window is included.{" "}
              {data.totalCount !== null
                ? `${data.totalCount} matching events were reported before the preview limit.`
                : ""}{" "}
              This is not complete global coverage.
            </p>
          )}
          {filtered.length === 0 ? (
            <div role="status" className={s.empty}>
              {matchingFilters ? (
                <>
                  No matching reports.{" "}
                  <button type="button" onClick={clearFilters}>
                    Show all dates and sessions
                  </button>
                </>
              ) : (
                <>
                  No reports returned. This does not establish that no companies
                  report during this window.
                </>
              )}
            </div>
          ) : layout === "tiles" ? (
            <div
              className={s.calendarGrid}
              data-report-days=""
              aria-label="Reports by calendar date"
            >
              {(chosenDay ? [chosenDay] : dates).map((group) => (
                <section
                  className={s.dayTile}
                  key={group.date}
                  data-today={group.date === today}
                >
                  <header>
                    <time dateTime={group.date}>
                      <span>
                        {group.date === today
                          ? "Today"
                          : new Intl.DateTimeFormat("en-US", {
                              weekday: "short",
                              timeZone: "UTC",
                            }).format(new Date(group.date))}
                      </span>
                      <strong>
                        {new Intl.DateTimeFormat("en-US", {
                          month: "short",
                          day: "numeric",
                          timeZone: "UTC",
                        }).format(new Date(group.date))}
                      </strong>
                    </time>
                    {dates.length > 1 && !chosenDay && (
                      <small>
                        {group.events.length}{" "}
                        {group.events.length === 1 ? "report" : "reports"}
                      </small>
                    )}
                  </header>
                  <div className={s.symbolGrid}>
                    {group.events.map((e) => (
                      <Link
                        className={s.event}
                        key={e.ticker + e.date}
                        href={`/research/${encodeURIComponent(e.ticker)}?tab=News`}
                      >
                        <span className={s.identity}>
                          <b>
                            <ListingMark symbol={e.ticker} />
                            {e.ticker}
                          </b>
                          {e.company && e.company !== e.ticker && (
                            <span>{e.company}</span>
                          )}
                        </span>
                        <span className={s.release}>
                          <span>{sessions[e.session]}</span>
                          <small data-confirmed={e.confirmed}>
                            {e.confirmed ? "Confirmed" : "Estimated"}
                            {e.quarter && " · " + e.quarter}
                          </small>
                        </span>
                        <span className={s.estimate}>
                          EPS est.
                          <span
                            className={
                              e.eps == null ? s.missing : s.metricValue
                            }
                          >
                            {e.eps == null ? "—" : figure(e.eps)}
                          </span>
                        </span>
                        <span className={s.estimate}>
                          Revenue est.
                          <span
                            className={
                              e.revenue == null ? s.missing : s.metricValue
                            }
                          >
                            {e.revenue == null ? "—" : figure(e.revenue)}
                          </span>
                        </span>
                        <ArrowUpRight
                          className={s.arrow}
                          size={18}
                          aria-hidden="true"
                        />
                      </Link>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div
              className={s.scroll}
              tabIndex={0}
              role="region"
              aria-label="Upcoming earnings table"
            >
              <RecordTable page title="upcoming earnings on this page" sortOnly>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Date / session</th>
                      <th scope="col">Company</th>
                      <th scope="col">Status / period</th>
                      <th scope="col">EPS estimate</th>
                      <th scope="col">Revenue estimate</th>
                      <th scope="col">Call details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((e) => (
                      <tr key={`${e.ticker}:${e.date}`}>
                        <td
                          data-field="Date / session"
                          data-sort-value={e.date}
                        >
                          <time dateTime={e.date}>{dateLabel(e.date)}</time>
                          <small>{sessions[e.session]}</small>
                        </td>
                        <td data-field="Company">
                          <Link
                            href={`/research/${encodeURIComponent(e.ticker)}?tab=News`}
                          >
                            <ListingMark symbol={e.ticker} />
                            {e.ticker}
                          </Link>
                          {e.company && e.company !== e.ticker && (
                            <small>{e.company}</small>
                          )}
                        </td>
                        <td data-field="Status / period">
                          <span
                            className={s.status}
                            data-confirmed={e.confirmed}
                          >
                            {e.confirmed ? "Confirmed" : "Estimated"}
                          </span>
                          {e.quarter && <small>{e.quarter}</small>}
                        </td>
                        <td data-field="EPS estimate">
                          <span
                            className={
                              e.eps === null ? s.missing : s.metricValue
                            }
                          >
                            {figure(e.eps)}
                          </span>
                        </td>
                        <td data-field="Revenue estimate">
                          <span
                            className={
                              e.revenue === null ? s.missing : s.metricValue
                            }
                          >
                            {figure(e.revenue)}
                          </span>
                        </td>
                        <td data-field="Call details">
                          {e.callTime ? (
                            <time dateTime={e.callTime}>
                              {marketTime(e.callTime, false, true)}
                            </time>
                          ) : (
                            <span aria-label="Time not supplied">—</span>
                          )}
                          {e.webcast && (
                            <a
                              href={e.webcast}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Company webcast{" "}
                              <ArrowUpRight size={14} aria-hidden="true" />
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </RecordTable>
            </div>
          )}
          {layout === "table" && filtered.length > 25 && (
            <div className={s.controls}>
              <button disabled={page === 0} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span>
                Page {page + 1} of{" "}
                {Math.max(1, Math.ceil(filtered.length / 25))}
              </span>
              <button
                disabled={(page + 1) * 25 >= filtered.length}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
          <details className={s.disclosure}>
            <summary>Data &amp; coverage</summary>
            <p className={s.note}>
              This curated US equity universe covers selected companies.
              Estimates come from the earnings calendar. The currency and
              accounting basis are not supplied per row.
            </p>
            <p className={s.note}>
              {data.windowStart}–{data.windowEnd} · dates follow
              America/New_York. Session labels indicate when a company expects
              to report. Snapshot received{" "}
              {marketTime(data.retrievedAt, false, true)}.
            </p>
            <p className={s.note}>
              Snapshot built{" "}
              {data.generatedAt
                ? marketTime(data.generatedAt, false, true)
                : "at an unavailable time"}
              . Server snapshots are cached for 24 hours. This loaded view can
              be older. Check the receipt date above. Schedules may change
              between updates.
            </p>
            <p className={s.note}>
              {data.events.filter((e) => e.reported).length} rows already
              carrying results excluded from upcoming reports. {data.omitted}{" "}
              unsupported rows omitted.
            </p>
          </details>
        </>
      ) : null}
    </>
  );
}
