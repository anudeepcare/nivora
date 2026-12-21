import type { SupabaseClient } from "@supabase/supabase-js";
import { alertQuotes, type createAlertRun } from "./monitor";
import { dayMove } from "./alert-updates.ts";
import { portfolioDay } from "./portfolio-day.ts";
import { normalizePositions } from "./workspace.ts";
import { symbolInput } from "./format.ts";
import type { QuoteRows } from "./portfolio-quotes";

type Run = ReturnType<typeof createAlertRun>;
type Settings = { digest: boolean; portfolioDrop: number; zone: string };
const dayMs = 86_400_000;
const ny = "America/New_York";

function formatter(zone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}
const exchange = formatter(ny);

function clock(at: Date, zone: string) {
  const parts = (zone === ny ? exchange : formatter(zone)).formatToParts(at);
  const get = (field: string) => parts.find((p) => p.type === field)!.value;
  return {
    date: [get("year"), get("month"), get("day")].join("-"),
    minute: Number(get("hour")) * 60 + Number(get("minute")),
    weekday: !["Sat", "Sun"].includes(get("weekday")),
  };
}

// The unique inbox key also guards simultaneous cron invocations. Saving an
// event never sends a message directly. Delivery checks consent separately.
async function save(
  db: SupabaseClient,
  user: string,
  rule: string,
  key: string,
  title: string,
  detail: string,
  cutoff?: Date,
) {
  const result = await db
    .from("auryn_alert_events")
    .upsert(
      {
        user_id: user,
        rule_key: rule,
        event_key: key,
        symbol: "ACCOUNT",
        snapshot_id: key,
        // Retain the briefing query boundary, so concurrent events that arrive
        // during its insert remain eligible for the following morning.
        ...(cutoff ? { created_at: cutoff.toISOString() } : {}),
        title,
        detail,
      },
      { onConflict: "user_id,rule_key,event_key", ignoreDuplicates: true },
    )
    .select("id");
  if (result.error) throw Error("Could not save the account alert.");
  return result.data?.length ?? 0;
}

const categories = new Map([
  ["news", "news"],
  ["earnings", "earnings"],
  ["monthly", "Pace"],
  ["atlas", "Atlas"],
  ["filing", "filing"],
  ["financial", "financials"],
  ["exposure", "options"],
  ["price", "price"],
]);

// Avoid copying free-form inbox text, positions, external links or dollar
// amounts into a notification. The detailed items remain in the signed-in app.
function highlight(event: { symbol: string; event_key: string }) {
  const kind = event.event_key.split(":")[0];
  if (kind === "portfolio") return "Portfolio move";
  if (
    !/^[A-Z0-9][A-Z0-9.-]{0,14}(\/USD)?$/.test(event.symbol) ||
    event.symbol === "ACCOUNT"
  )
    return "";
  return event.symbol + " " + (categories.get(kind) ?? "alert");
}

async function morning(
  db: SupabaseClient,
  user: string,
  now: Date,
  zone: string,
) {
  const local = clock(now, zone);
  if (local.minute < 480 || local.minute >= 540) return 0;
  const rule = "internal:morning",
    key = "digest:" + local.date;
  const last = await db
    .from("auryn_alert_events")
    .select("event_key,created_at")
    .eq("user_id", user)
    .eq("rule_key", rule)
    .order("created_at", { ascending: false })
    .limit(1);
  if (last.error) throw Error("Briefing history unavailable.");
  const prior = last.data?.[0];
  if (prior?.event_key === key) return 0;
  // Span adjacent morning deliveries across 23/25-hour DST days. A returning
  // subscriber gets just the last day, without a backlog of older events.
  const age = now.getTime() - Date.parse(prior?.created_at ?? "");
  const recent = age > 0 && age <= 26 * 3600_000;
  const start = recent
    ? prior.created_at
    : new Date(now.getTime() - dayMs).toISOString();
  const rows = await db
    .from("auryn_alert_events")
    .select("symbol,event_key", { count: "exact" })
    .eq("user_id", user)
    .gt("created_at", start)
    .lte("created_at", now.toISOString())
    .not("event_key", "like", "digest:%")
    .not("event_key", "like", "test:%")
    .order("created_at", { ascending: false })
    .limit(20);
  if (rows.error || rows.count == null)
    throw Error("Briefing activity unavailable.");
  const total = rows.count;
  const highlights = [
    ...new Set((rows.data ?? []).map(highlight).filter(Boolean)),
  ].slice(0, 3);
  const period = recent ? "since your last briefing" : "in the past 24 hours";
  const detail =
    total === 0
      ? "No new alerts were recorded " + period + "."
      : total +
        (total === 1 ? " alert " : " alerts ") +
        period +
        "." +
        (highlights.length ? " Latest · " + highlights.join(" · ") : "");
  return save(db, user, rule, key, "Your morning briefing", detail, now);
}

async function portfolio(
  db: SupabaseClient,
  user: string,
  now: Date,
  threshold: number,
  run: Run,
) {
  const market = clock(now, ny);
  // Include a post-close window for delayed observations. A schedule alone
  // never proves that a session occurred, so also check every quote below.
  if (!market.weekday || market.minute < 570 || market.minute > 1005) return 0;
  const rule = "internal:portfolio",
    key = "portfolio:" + market.date;
  const seen = await db
    .from("auryn_alert_events")
    .select("id")
    .eq("user_id", user)
    .eq("rule_key", rule)
    .eq("event_key", key)
    .limit(1);
  if (seen.error) throw Error("Portfolio alert history unavailable.");
  if (seen.data?.length) return 0;
  const lots = await db
    .from("portfolio_positions")
    .select("symbol,shares,asset_type,currency", { count: "exact" })
    .eq("user_id", user)
    .limit(500);
  if (lots.error) throw Error("Portfolio inputs unavailable.");
  if (!lots.data?.length || lots.count !== lots.data.length) return 0;
  const invested = lots.data.filter((row) => row.asset_type !== "CASH");
  if (
    !invested.length ||
    invested.some(
      (row) => row.asset_type !== "EQUITY" || row.currency !== "USD",
    )
  )
    return 0;
  const positions = normalizePositions(invested);
  for (const p of positions) {
    if (
      !Number.isFinite(p.quantity) ||
      p.quantity <= 0 ||
      p.symbol.includes("/")
    )
      return 0;
    try {
      if (symbolInput(p.symbol) !== p.symbol) return 0;
    } catch {
      return 0;
    }
  }
  const symbols = [...new Set(positions.map((p) => p.symbol))];
  const rows = await alertQuotes(run, symbols);
  const quotes: QuoteRows = {};
  for (const symbol of symbols) {
    const row = rows[symbol],
      company = row?.company,
      q = row?.quote;
    if (
      !company ||
      company.symbol !== symbol ||
      company.assetType !== "stock" ||
      !q ||
      q.currency !== "USD" ||
      q.stale ||
      !q.asOf ||
      !q.price ||
      q.price <= 0
    )
      return 0;
    const stamp = Date.parse(q.asOf);
    if (
      !Number.isFinite(stamp) ||
      stamp > now.getTime() ||
      now.getTime() - stamp > 45 * 60_000
    )
      return 0;
    const at = clock(new Date(stamp), ny);
    if (at.date !== market.date || at.minute < 570 || at.minute > 960) return 0;
    const changePct = dayMove(symbol, q, now.getTime());
    if (changePct == null || !Number.isFinite(changePct) || changePct <= -100)
      return 0;
    quotes[symbol] = { quote: { ...q, changePct } };
  }
  const day = portfolioDay(positions, quotes, now.getTime());
  const pct = day.movePct;
  if (
    day.covered !== symbols.length ||
    day.mixedQuoteDates ||
    pct == null ||
    !Number.isFinite(pct) ||
    pct > -threshold + 1e-10
  )
    return 0;
  return save(
    db,
    user,
    rule,
    key,
    "Stock holdings down " + Math.abs(pct).toFixed(2) + "%",
    "Compared with the previous close for your current USD stock holdings on " +
      market.date +
      ". Quotes may be delayed. Excludes cash and borrowing.",
  );
}

export async function checkBrief(
  db: SupabaseClient,
  userId: string,
  settings: Settings,
  run: Run,
  now = new Date(),
) {
  const drop = settings.portfolioDrop;
  let created = 0,
    failed = 0;
  // Keep the briefing available even if the market source is unavailable.
  if (settings.digest) {
    try {
      created += await morning(db, userId, now, settings.zone);
    } catch {
      failed++;
    }
  }
  if (Number.isFinite(drop) && drop >= 0.01 && drop <= 100) {
    try {
      created += await portfolio(db, userId, now, drop, run);
    } catch {
      failed++;
    }
  }
  return { created, failed };
}
