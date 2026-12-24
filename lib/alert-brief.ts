import type { SupabaseClient } from "@supabase/supabase-js";
import { alertQuotes, type createAlertRun } from "./monitor";
import { dayMove, alertTimestamp } from "./alert-updates.ts";
import { usQuoteClock } from "./quote-clock.ts";
import { portfolioDay } from "./portfolio-day.ts";
import { normalizePositions } from "./workspace.ts";
import { symbolInput } from "./format.ts";
import type { QuoteRows } from "./portfolio-quotes";

type Run = ReturnType<typeof createAlertRun>;
type Settings = {
  smart?: import("./smart-policy").Smart;
  digest: boolean;
  portfolioDrop: number;
  zone: string;
  holdingMoves?: boolean;
  portfolioBrief?: boolean;
};
type Event = {
  rule_key: string;
  event_key: string;
  symbol: string;
  title: string;
  detail: string;
};
const dayMs = 86_400_000;

function formatter(zone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

function clock(at: Date, zone: string) {
  const parts = formatter(zone).formatToParts(at);
  const get = (field: string) => parts.find((p) => p.type === field)!.value;
  return {
    date: [get("year"), get("month"), get("day")].join("-"),
    minute: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

// The unique inbox key also guards simultaneous cron invocations. Saving an
// event never sends a message directly. Delivery checks consent separately.
async function save(
  db: SupabaseClient,
  user: string,
  events: Event[],
  cutoff?: Date,
) {
  if (!events.length) return 0;
  const result = await db
    .from("auryn_alert_events")
    .upsert(
      events.map((event) => ({
        ...event,
        user_id: user,
        snapshot_id: event.event_key,
        // Retain the briefing query boundary, so concurrent events that arrive
        // during its insert remain eligible for the following morning.
        ...(cutoff ? { created_at: cutoff.toISOString() } : {}),
      })),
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
  ["holding-move", "holding move"],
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
  return save(
    db,
    user,
    [
      {
        rule_key: rule,
        event_key: key,
        symbol: "ACCOUNT",
        title: "Your morning briefing",
        detail,
      },
    ],
    now,
  );
}

async function pending(
  db: SupabaseClient,
  user: string,
  rule: string,
  key: string,
) {
  const seen = await db
    .from("auryn_alert_events")
    .select("id")
    .eq("user_id", user)
    .eq("rule_key", rule)
    .eq("event_key", key)
    .limit(1);
  if (seen.error) throw Error("Portfolio alert history unavailable.");
  return !seen.data?.length;
}

// The scheduled run shares its provider budget across accounts and rules.
// Already-cached symbols are free. Rotate the remainder in five-minute slots
// rather than repeatedly checking only the first page of a large portfolio.
function coverage(run: Run, symbols: string[], now: Date) {
  const cached = symbols.filter((symbol) => run.quote.cached(symbol));
  const budget = run.remaining();
  if (symbols.length <= cached.length + budget) return symbols;
  if (!budget) return cached;
  const queue = symbols.filter((symbol) => !run.quote.cached(symbol)).sort();
  // Rotate once per tick, again per full pass, then per group of passes.
  // This visits each page once in an aligned pass. If an account is polled
  // every second tick of a two-page queue, the longer windows still rotate it.
  const pages = Math.ceil(queue.length / budget); // at least two
  let page = 0;
  for (
    let tick = Math.floor(now.getTime() / 300000);
    tick > 0;
    tick = Math.floor(tick / pages)
  ) {
    page = (page + tick) % pages;
  }
  const start = page * budget;
  return [...cached, ...queue.slice(start), ...queue.slice(0, start)].slice(
    0,
    cached.length + budget,
  );
}

type Move = { symbol: string; change: number; observed: Date };
const signedPct = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2) + "%";

function holdingEvent(move: Move, date: string, zone: string): Event {
  const direction = move.change > 0 ? "up" : "down";
  return {
    rule_key: "internal:holding-move",
    event_key: ["holding-move", date, move.symbol, direction].join(":"),
    symbol: move.symbol,
    title:
      "Holding move · " +
      move.symbol +
      " " +
      direction +
      " " +
      Math.abs(move.change).toFixed(2) +
      "%",
    detail:
      "Move since the previous close. Observed " +
      alertTimestamp(move.observed, zone) +
      ". Quotes may be delayed.",
  };
}

function insights(
  date: string,
  moves: Move[],
  eligible: number,
  weighted: number | null,
) {
  // Rank changes, not dollar contributions. A large position should not win
  // the "top gainer" label solely due to its size.
  const order = [...moves].sort(
    (a, b) => b.change - a.change || a.symbol.localeCompare(b.symbol),
  );
  const up = order.filter((move) => move.change > 0).length;
  const down = order.filter((move) => move.change < 0).length;
  const best = order[0],
    worst = order[order.length - 1];
  return [
    date + " near close · USD stocks vs. previous close.",
    weighted === null
      ? "Partial coverage of your holdings. " +
        moves.length +
        " of " +
        eligible +
        " eligible USD stocks observed. Overall move unavailable."
      : "Weighted stock move " +
        signedPct(weighted) +
        " on current quantities.",
    up + " up, " + down + " down, " + (moves.length - up - down) + " flat.",
    up ? "Top gainer " + best.symbol + " " + signedPct(best.change) + "." : "",
    down
      ? "Top loser " + worst.symbol + " " + signedPct(worst.change) + "."
      : "",
    "Quotes may be delayed. Excludes cash, borrowing and other assets.",
  ]
    .filter(Boolean)
    .join(" ");
}

async function portfolio(
  db: SupabaseClient,
  user: string,
  now: Date,
  settings: Settings,
  run: Run,
) {
  const market = usQuoteClock(now.getTime());
  // Include a post-close window for delayed observations. A schedule alone
  // never proves that a session occurred, so also check every quote below.
  if (
    !market.scheduled ||
    market.minutes < 570 ||
    market.minutes > market.close + 45 ||
    !run.open()
  )
    return 0;
  const smart =
    settings.smart && settings.smart.mode !== "Off" ? settings.smart : null;
  const threshold = settings.portfolioDrop;
  const dropKey = "portfolio:" + market.day;
  const escalation =
    smart &&
    threshold > 0 &&
    threshold < 5 &&
    (await pending(db, user, "internal:portfolio", "portfolio5:" + market.day));
  const firstDropPending =
    threshold > 0 && (await pending(db, user, "internal:portfolio", dropKey));
  const briefKey = "portfolio-brief:" + market.day;
  const movesEnabled = settings.holdingMoves === true;
  const drop =
    Number.isFinite(threshold) &&
    threshold >= 0.01 &&
    threshold <= 100 &&
    (smart && threshold < 5 ? escalation : firstDropPending);
  const brief =
    settings.portfolioBrief === true &&
    market.minutes >= market.close &&
    (await pending(db, user, "internal:portfolio-brief", briefKey));
  if ((!drop && !brief && !movesEnabled) || !run.open()) return 0;

  const lots = await db
    .from("portfolio_positions")
    .select("symbol,shares,asset_type,currency", { count: "exact" })
    .eq("user_id", user)
    .eq("asset_type", "EQUITY")
    .limit(500);
  if (lots.error) throw Error("Portfolio inputs unavailable.");
  if (!lots.data?.length || lots.count !== lots.data.length || !run.open())
    return 0;
  const invested = lots.data.filter((row) => row.asset_type !== "CASH");
  const positions = normalizePositions(invested);
  // Inconsistent lots never qualify the affected ticker or contribute to
  // an account percentage. Other valid holdings can still alert on their own.
  const invalid = new Set<string>();
  positions.forEach((p, i) => {
    const lot = invested[i];
    if (
      lot.asset_type !== "EQUITY" ||
      p.currency !== "USD" ||
      typeof lot.symbol !== "string" ||
      !Number.isFinite(p.quantity) ||
      p.quantity <= 0 ||
      p.symbol.includes("/")
    ) {
      invalid.add(p.symbol);
      return;
    }
    try {
      if (symbolInput(p.symbol) !== p.symbol) invalid.add(p.symbol);
    } catch {
      invalid.add(p.symbol);
    }
  });
  const symbols = [...new Set(positions.map((p) => p.symbol))].filter(
    (symbol) => !invalid.has(symbol),
  );
  const complete = invalid.size === 0;
  if (!symbols.length || (!complete && !movesEnabled && !brief)) return 0;
  const selected =
    movesEnabled || brief ? coverage(run, symbols, now) : symbols;
  if (!selected.length) return 0;

  const rows = await alertQuotes(run, selected);
  if (!run.open()) return 0;
  const quotes: QuoteRows = {};
  const moves: Move[] = [];
  for (const symbol of selected) {
    const row = rows[symbol],
      company = row?.company,
      q = row?.quote;
    if (
      !company ||
      company.symbol !== symbol ||
      company.assetType !== "stock" ||
      !q ||
      q.currency !== "USD" ||
      !q.asOf
    )
      continue;
    const changePct = dayMove(symbol, q, now.getTime());
    if (changePct == null || !Number.isFinite(changePct) || changePct <= -100)
      continue;
    const observedAt = new Date(q.asOf);
    const at = usQuoteClock(observedAt.getTime());
    if (
      at.day !== market.day ||
      at.minutes < 570 ||
      at.minutes > market.close ||
      (at.minutes === market.close && observedAt.getTime() % 60000 !== 0) ||
      /pre[- ]?market|after[- ]?hours|post[- ]?market|continuous|extended/i.test(
        q.session,
      )
    )
      continue;
    // Keep the existing drop rule's reported daily-change fallback. The
    // holding and close reports require an explicit reference close.
    quotes[symbol] = { quote: { ...q, changePct } };
    if (
      company.currency !== "USD" ||
      q.previousClose == null ||
      !Number.isFinite(q.previousClose) ||
      q.previousClose <= 0
    )
      continue;
    moves.push({ symbol, change: changePct, observed: observedAt });
  }
  const day =
    complete && (drop || brief) && selected.length === symbols.length
      ? portfolioDay(positions, quotes, now.getTime())
      : null;
  const pct =
    day &&
    day.covered === symbols.length &&
    !day.mixedQuoteDates &&
    day.movePct != null &&
    Number.isFinite(day.movePct)
      ? day.movePct
      : null;
  const events: Event[] = [];
  if (
    drop &&
    pct != null &&
    pct <= -threshold + 1e-10 &&
    (firstDropPending || (escalation && pct <= -5))
  ) {
    events.push({
      rule_key: "internal:portfolio",
      event_key: escalation && pct <= -5 ? "portfolio5:" + market.day : dropKey,
      symbol: "ACCOUNT",
      title: "Stock holdings down " + Math.abs(pct).toFixed(2) + "%",
      detail:
        "Compared with the previous close for your current USD stock holdings on " +
        market.day +
        ". Quotes may be delayed. Excludes cash and borrowing.",
    });
  }
  if (brief && moves.length) {
    const extra: string[] = [];
    if (smart) {
      if (smart.amounts && pct != null && day?.move != null)
        extra.push(
          "Estimated change · " +
            day.move.toLocaleString("en-US", {
              style: "currency",
              currency: "USD",
            }),
        );
      for (const bench of ["SPY", "QQQ"]) {
        if (!run.open() || !run.remaining()) break;
        try {
          const b = await run.quote(bench);
          const change = dayMove(bench, b.quote, now.getTime());
          if (
            b.company.symbol === bench &&
            b.quote.currency === "USD" &&
            change !== null &&
            b.quote.asOf &&
            usQuoteClock(Date.parse(b.quote.asOf)).minutes <= market.close
          )
            extra.push(
              bench +
                " ETF · " +
                signedPct(change) +
                (pct !== null
                  ? " · Relative " + signedPct(pct - change).replace("%", " pp")
                  : ""),
            );
        } catch {
          /* Optional market context. */
        }
      }
      if (day && smart.amounts)
        for (const driver of [...day.gainers, ...day.decliners]
          .sort((a, b) => Math.abs(b.move) - Math.abs(a.move))
          .slice(0, 3)) {
          extra.push(
            driver.symbol +
              " · " +
              signedPct(driver.changePct) +
              " · " +
              driver.move.toLocaleString("en-US", {
                style: "currency",
                currency: "USD",
              }),
          );
        }
    }
    events.push({
      rule_key: "internal:portfolio-brief",
      event_key: briefKey,
      symbol: "ACCOUNT",
      title: "Daily portfolio insights",
      detail:
        insights(
          market.day,
          moves,
          symbols.length,
          moves.length === symbols.length ? pct : null,
        ) + (extra.length ? "\n" + extra.join("\n") : ""),
    });
  }
  if (movesEnabled) {
    for (const move of moves) {
      if (Math.abs(move.change) + 1e-10 >= 5)
        events.push(holdingEvent(move, market.day, settings.zone));
    }
  }
  console.info("Stock alert scan", {
    eligible: symbols.length,
    covered: moves.length,
    matched: events.length,
  });
  return save(db, user, events);
}

// Crypto trades continuously. Keep its lots, reference prices and event keys
// independent of the US stock session, including on weekends.
async function cryptoPortfolio(
  db: SupabaseClient,
  user: string,
  now: Date,
  settings: Settings,
  run: Run,
) {
  if (!run.open() || (!settings.holdingMoves && !(settings.portfolioDrop > 0)))
    return 0;
  const lots = await db
    .from("portfolio_positions")
    .select("symbol,shares,asset_type,currency", { count: "exact" })
    .eq("user_id", user)
    .eq("asset_type", "CRYPTO")
    .limit(500);
  if (lots.error) throw Error("Crypto inputs unavailable.");
  if (!lots.data?.length || lots.count !== lots.data.length) return 0;
  const units = new Map<string, number>(),
    invalid = new Set<string>();
  for (const p of normalizePositions(lots.data)) {
    if (
      !/^[A-Z0-9]{2,12}\/USD$/.test(p.symbol) ||
      p.currency !== "USD" ||
      !Number.isFinite(p.quantity) ||
      p.quantity <= 0
    )
      invalid.add(p.symbol);
    else units.set(p.symbol, (units.get(p.symbol) ?? 0) + p.quantity);
  }
  const symbols = Array.from(units.keys()).filter((s) => !invalid.has(s));
  if (!symbols.length || !run.open()) return 0;
  const rows = await alertQuotes(run, coverage(run, symbols, now));
  // A live quote may arrive seconds after the scheduler started the scan.
  const received = Date.now();
  const checked =
    received >= now.getTime() && received - now.getTime() <= 40000
      ? received
      : now.getTime();
  const date = new Date(checked).toISOString().slice(0, 10);
  const events: Event[] = [];
  let absent = 0,
    missingReference = 0,
    rejected = 0;
  let before = 0,
    current = 0,
    covered = 0;
  for (const symbol of symbols) {
    const row = rows[symbol],
      q = row?.quote;
    if (
      !q ||
      row.company?.symbol !== symbol ||
      row.company.assetType !== "crypto" ||
      row.company.currency !== "USD" ||
      q.currency !== "USD" ||
      !q.asOf ||
      !q.previousClose ||
      !q.price ||
      !/continuous/i.test(q.session)
    ) {
      if (!q) absent++;
      else if (!q.previousClose) missingReference++;
      else rejected++;
      continue;
    }
    const change = dayMove(symbol, q, checked);
    if (change == null) {
      rejected++;
      continue;
    }
    covered++;
    before += units.get(symbol)! * q.previousClose;
    current += units.get(symbol)! * q.price;
    if (settings.holdingMoves && Math.abs(change) + 1e-10 >= 5) {
      const event = holdingEvent(
        { symbol, change, observed: new Date(q.asOf) },
        date,
        settings.zone,
      );
      event.title = event.title.replace("Holding move", "Crypto");
      event.detail =
        "Compared with the feed’s previous close. Observed " +
        alertTimestamp(new Date(q.asOf), settings.zone) +
        ". Quotes may be delayed.";
      events.push(event);
    }
  }
  const pct = ((current - before) * 100) / before;
  if (
    settings.portfolioDrop > 0 &&
    invalid.size === 0 &&
    covered === symbols.length &&
    Number.isFinite(pct) &&
    pct <= -settings.portfolioDrop + 1e-10
  )
    events.push({
      rule_key: "internal:portfolio",
      event_key: "crypto-drop:" + date,
      symbol: "ACCOUNT",
      title: "Crypto holdings down " + Math.abs(pct).toFixed(2) + "%",
      detail:
        "Current USD crypto holdings compared with the feed’s previous closes. Excludes stocks and cash. Quotes may be delayed.",
    });
  console.info("Crypto alert scan", {
    absent,
    missingReference,
    rejected,
    eligible: symbols.length,
    covered,
    matched: events.length,
  });
  return save(db, user, events);
}

export async function checkBrief(
  db: SupabaseClient,
  userId: string,
  settings: Settings,
  run: Run,
  now = new Date(),
) {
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
  if (
    settings.holdingMoves === true ||
    settings.portfolioBrief === true ||
    settings.portfolioDrop > 0
  ) {
    try {
      created += await portfolio(db, userId, now, settings, run);
    } catch {
      failed++;
    }
  }
  try {
    created += await cryptoPortfolio(db, userId, now, settings, run);
  } catch {
    failed++;
  }
  return { created, failed };
}
