import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { type Smart, forms, tier, classify } from "./smart-policy";
import { dayMove, headlineEvent } from "./alert-updates";
import { marketDay, calendarHighlights } from "./home-feed";
import { symbolInput } from "./format";
import { type createAlertRun } from "./monitor";
import {
  researchVisitSnapshot,
  researchChanges,
  type VisitSnapshot,
} from "./research-changes";
import { canonical } from "./canonical";
import { allowMarketUser } from "./shared-market";
import { alertCIK, eodFilings } from "./eodhd";
import { usQuoteClock } from "./quote-clock";
import type { Filing } from "./types";
type Run = ReturnType<typeof createAlertRun>;
type Anchor = {
  visit?: VisitSnapshot;
  day?: string;
  up?: number;
  down?: number;
  files?: string[];
  monthly?: string;
  pace?: number;
  atlas?: string;
  value?: string;
  basis?: string;
  headlines?: string[];
  recent?: string;
  seen?: number;
};
type Memory = {
  cursor: number;
  deep: number;
  start: string;
  entries: Record<string, Anchor>;
};
type Item = {
  symbol: string;
  event_key: string;
  rule_key: string;
  title: string;
  detail: string;
  source_url?: string;
};
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
async function filings(symbol: string, day: string): Promise<Filing[]> {
  const ua = process.env.AURYN_SEC_CONTACT;
  if (ua && /^[\w.+-]+@[\w.-]+\.[a-z]+$/i.test(ua)) {
    const cik = await alertCIK(symbol);
    if (/^\d{1,10}$/.test(cik)) {
      const res = await fetch(
        "https://data.sec.gov/submissions/CIK" +
          cik.padStart(10, "0") +
          ".json",
        {
          headers: { "User-Agent": "AURYN Invest " + ua },
          signal: AbortSignal.timeout(4000),
          redirect: "error",
        },
      );
      if (!res.ok) throw Error("SEC feed unavailable");
      const payload = await res.json();
      if (Number(payload.cik) !== Number(cik)) throw Error("Issuer mismatch");
      return forms(payload.filings?.recent, cik, day);
    }
  }
  return (await eodFilings(symbol)).filings;
}
export async function smartScan(
  db: SupabaseClient,
  id: string,
  p: Smart,
  run: Run,
  newsAccess: boolean,
  zone: string,
) {
  if (p.mode === "Off" || !run.open()) return 0;
  const now = Date.now(),
    day = marketDay(now),
    clock = usQuoteClock(now);
  const [lots, watch, saved] = await Promise.all([
    db
      .from("portfolio_positions")
      .select("symbol,shares,currency,asset_type")
      .eq("user_id", id)
      .limit(500),
    p.watch
      ? db.from("watchlist_items").select("symbol").eq("user_id", id).limit(500)
      : { data: [], error: null },
    db
      .from("auryn_signal_state")
      .select("body")
      .eq("user_id", id)
      .maybeSingle(),
  ]);
  if (lots.error || watch.error || saved.error)
    throw Error("Monitoring sources unavailable");
  const state: Memory = saved.data?.body ?? {
    cursor: 0,
    deep: 0,
    start: new Date(now).toISOString(),
    entries: {},
  };
  const held = new Map<string, number>(),
    pool = new Set<string>(),
    fav = new Set<string>();
  for (const s of p.favorites.split(",").filter(Boolean)) {
    fav.add(symbolInput(s));
    pool.add(symbolInput(s));
  }
  for (const row of lots.data ?? []) {
    if (
      row.asset_type === "CASH" ||
      row.currency !== "USD" ||
      !(Number(row.shares) > 0)
    )
      continue;
    try {
      const s = symbolInput(row.symbol);
      held.set(s, (held.get(s) ?? 0) + Number(row.shares));
      pool.add(s);
    } catch {}
  }
  for (const row of watch.data ?? []) {
    try {
      pool.add(symbolInput(row.symbol));
    } catch {}
  }
  const symbols = [...pool].sort(),
    stocks = symbols.filter((s) => !s.includes("/"));
  for (const k of Object.keys(state.entries))
    if (!pool.has(k)) delete state.entries[k];
  const items: Item[] = [];
  let errors = 0;
  const emit = (
    symbol: string,
    key: string,
    title: string,
    detail: string,
    push: boolean,
    category = "standard",
    url?: string,
  ) => {
    items.push({
      symbol,
      event_key: key,
      rule_key: "internal:smart-" + (push ? category : "inbox"),
      title: title.slice(0, 130),
      detail: detail.slice(0, 600),
      ...(url && /^https:\/\//.test(url) && url.length < 1500
        ? { source_url: url }
        : {}),
    });
  };
  const rotate = (a: string[], n: number, count: number) =>
    a.length
      ? Array.from(
          { length: Math.min(a.length, count) },
          (_, i) => a[(n + i) % a.length],
        )
      : [];
  const extended =
    clock.scheduled && clock.minutes > clock.close && clock.minutes < 1200;
  const batch = rotate(
    symbols,
    state.cursor,
    Math.max(0, Math.min(28, run.remaining() - 4)),
  );
  if (!extended)
    for (const s of symbols)
      if (run.quote.cached(s) && !batch.includes(s)) batch.push(s);
  const prices = new Map<string, number>();
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  for (let i = 0; i < batch.length && run.open(); i += 5) {
    const slice = batch.slice(i, i + 5);
    await Promise.all(
      slice.map(async (symbol) => {
        const crypto = symbol.includes("/");
        if (
          !crypto &&
          (!clock.scheduled || clock.minutes < 570 || clock.minutes >= 1200)
        )
          return;
        try {
          const row =
            extended && !crypto
              ? await run.extended(symbol)
              : await run.quote(symbol);
          const q = row.quote;
          if (
            row.company.symbol !== symbol ||
            q.currency !== "USD" ||
            !q.price ||
            !q.previousClose
          )
            return;
          let move = dayMove(symbol, q, now);
          if (move === null) return;
          const after =
            extended && !crypto && /after|post|extended/i.test(q.session);
          if (after) {
            if (!q.sessionClose || q.sessionClose <= 0) return;
            move = 100 * (q.price / q.sessionClose - 1);
          }
          if (
            !crypto &&
            !after &&
            usQuoteClock(Date.parse(q.asOf ?? "")).minutes < 570
          )
            return;
          const ref = after ? q.sessionClose! : q.previousClose;
          if (
            !Number.isFinite(ref) ||
            ref <= 0 ||
            q.price <= ref / 2 ||
            q.price >= ref * 2
          )
            return;
          if (!crypto && held.has(symbol))
            prices.set(symbol, held.get(symbol)! * q.price);
          const at = (state.entries[symbol] ??= {});
          const session =
            (crypto ? new Date(now).toISOString().slice(0, 10) : day) +
            (after ? "-extended" : "");
          if (at.day !== session) {
            at.day = session;
            at.up = at.down = 0;
          }
          const side = move > 0 ? "up" : "down",
            level = tier(move, at[side] ?? 0);
          if (!level) return;
          at[side] = level;
          const impact = (q.price - ref) * (held.get(symbol) ?? 0);
          const detail =
            (after
              ? "Since regular close"
              : crypto
                ? "Since UTC reference close"
                : "Since previous close") +
            " · $" +
            q.price.toFixed(2) +
            (p.amounts && held.has(symbol)
              ? " · Estimated impact " +
                impact.toLocaleString("en-US", {
                  style: "currency",
                  currency: "USD",
                })
              : "");
          const threshold =
            p.mode === "Essential" && !fav.has(symbol)
              ? Math.max(10, p.threshold)
              : p.threshold;
          emit(
            symbol,
            ["price", session, symbol, side, level].join(":"),
            symbol +
              " " +
              (move > 0 ? "+" : "") +
              move.toFixed(2) +
              "%" +
              (after ? " after hours" : ""),
            detail,
            level >= threshold &&
              (!crypto || p.overnight || (hour >= 7 && hour < 22)),
            level >= 10 ? "urgent" : "move",
          );
        } catch {
          errors++;
        }
      }),
    );
    state.cursor += slice.length;
  }
  const allStocks = [...held.keys()].filter((s) => !s.includes("/"));
  if (prices.size === allStocks.length && prices.size > 1) {
    const total = [...prices.values()].reduce((a, b) => a + b, 0);
    for (const [symbol, value] of prices) {
      const w = (100 * value) / total;
      if (w >= p.weight && p.weight < 100)
        emit(
          symbol,
          "weight:" + day + ":" + symbol,
          symbol + " · " + w.toFixed(1) + "% of stocks",
          "Current share of monitored USD stock value, excluding cash and crypto.",
          true,
        );
    }
  }
  const canNews =
    p.news && newsAccess && (await allowMarketUser(id).catch(() => false));
  const deep = rotate(stocks, state.deep, 2);
  for (const symbol of deep) {
    if (!run.open() || run.remaining() < 1) break;
    state.deep++;
    const a = (state.entries[symbol] ??= {});
    const important = fav.has(symbol) || p.mode === "Comprehensive";
    if (canNews)
      try {
        const news = await run.news(symbol);
        for (const n of news.items.slice(0, 12)) {
          const e = headlineEvent(
            {
              symbol,
              type: "company-news",
              enabled: true,
              threshold: null,
              name: "News",
            },
            [n],
            state.start,
            now,
            zone,
          );
          if (!e) continue;
          const kind = classify(n.title);
          const fingerprint = hash(
            n.title.toLowerCase().replace(/[^a-z0-9]/g, ""),
          );
          if (a.headlines?.includes(fingerprint)) continue;
          a.headlines = [fingerprint, ...(a.headlines ?? [])].slice(0, 60);
          const high = kind !== "News" && kind !== "Analyst update";
          const move = items.find(
            (x) =>
              x.symbol === symbol &&
              x.event_key.startsWith("price:") &&
              x.rule_key !== "internal:smart-inbox",
          );
          if (high && move && !move.detail.includes("Related headline"))
            move.detail +=
              " · Related headline (cause unverified) — " +
              n.title.slice(0, 115);
          emit(
            symbol,
            e.event_key,
            symbol + " · " + kind,
            e.detail,
            !move && (high || (important && kind === "Analyst update")),
            "news",
            n.url,
          );
        }
      } catch {
        errors++;
      }
    if (p.filings && run.open())
      try {
        const rows = await filings(symbol, day);
        if (rows.length || !a.files) {
          for (const row of rows) {
            const key = hash(row.url);
            if (
              !a.files ||
              a.files.includes(key) ||
              Date.parse(row.date) < now - 4 * 86400000
            )
              continue;
            const offer = /^(S-[13]|424B)/.test(row.form);
            emit(
              symbol,
              "filing:" + key,
              symbol + " · " + row.form + " filed",
              row.date +
                " · " +
                row.title +
                (offer
                  ? " · Filing alone does not confirm share issuance."
                  : ""),
              important || !/^(4|13F)/.test(row.form),
              "filing",
              row.url,
            );
          }
          a.files = [
            ...new Set([...rows.map((x) => hash(x.url)), ...(a.files ?? [])]),
          ].slice(0, 200);
        }
      } catch {
        errors++;
      }
    if (p.research && run.open() && run.remaining())
      try {
        const r = await run.report(symbol);
        if (r.company.symbol !== symbol || r.quote.stale) continue;
        const visit = researchVisitSnapshot(r, null, now);
        if (a.visit)
          for (const event of researchChanges(a.visit, visit)) {
            if (event.destination === "Analysts")
              emit(
                symbol,
                "analyst:" + symbol + ":" + day + ":" + hash(event.label),
                symbol + " · " + event.label,
                event.detail,
                important,
              );
          }
        a.visit = visit;
        const c = canonical(r),
          m = c.monthly;
        const basis = [c.policy, c.decision.version, held.has(symbol)].join(
          ":",
        );
        const same = a.basis === basis;
        if (m && m.month && m.multiplier != null) {
          if (
            same &&
            a.monthly &&
            m.month > a.monthly &&
            a.pace !== m.multiplier
          )
            emit(
              symbol,
              "monthly:" + symbol + ":" + m.month,
              symbol + " · Completed Pace changed",
              String(a.pace) + "× → " + m.multiplier + "× · " + m.month,
              true,
            );
          if (!a.monthly || m.month >= a.monthly) {
            a.monthly = m.month;
            a.pace = m.multiplier;
          }
        }
        const step = held.has(symbol) ? c.decision.owning : c.decision.buying;
        if (same && a.atlas && a.atlas !== step.label)
          emit(
            symbol,
            "atlas:" + symbol + ":" + day + ":" + step.code,
            symbol + " · " + step.label,
            a.atlas + " → " + step.label + " · " + step.reason,
            true,
          );
        a.atlas = step.label;
        if (same && a.value && a.value !== c.valuation)
          emit(
            symbol,
            "valuation:" + symbol + ":" + day,
            symbol + " · Valuation changed",
            a.value + " → " + c.valuation,
            p.mode !== "Essential",
          );
        a.value = c.valuation;
        a.basis = basis;
        const bars = r.history.filter(
          (x) =>
            x.time.slice(0, 10) < day &&
            Date.parse(x.time) > now - 365 * 86400000,
        );
        if (
          bars.length >= 240 &&
          r.quote.price &&
          dayMove(symbol, r.quote, now) !== null
        ) {
          const price = r.quote.price,
            high = price > Math.max(...bars.map((b) => b.high)),
            low = price < Math.min(...bars.map((b) => b.low));
          if (high || low)
            emit(
              symbol,
              "range:" + symbol + ":" + day + ":" + high,
              symbol + " · New 52-week " + (high ? "high" : "low"),
              "Compared with available prior trading sessions.",
              true,
            );
          const mean = bars.slice(-200).reduce((n, b) => n + b.close, 0) / 200;
          if (a.seen && Math.sign(a.seen) !== Math.sign(price - mean))
            emit(
              symbol,
              "trend:" + symbol + ":" + day,
              symbol + " crossed the 200-session average",
              "Now " +
                (price > mean ? "above" : "below") +
                " $" +
                mean.toFixed(2),
              important,
            );
          a.seen = price - mean;
        }
      } catch {
        errors++;
      }
    if (p.research && run.open() && run.remaining())
      try {
        const end = new Date(Date.parse(day) + 86400000)
          .toISOString()
          .slice(0, 10);
        for (const e of calendarHighlights(
          await run.calendar(symbol),
          null,
          [symbol],
          day,
          end,
        )) {
          if (e.date === end || (e.date === day && e.actual != null))
            emit(
              symbol,
              "earnings:" + symbol + ":" + e.date + ":" + (e.actual != null),
              symbol +
                (e.actual != null
                  ? " · Earnings reported"
                  : " · Earnings tomorrow"),
              e.date +
                (e.actual != null
                  ? " · Reported EPS " + e.actual
                  : " · Scheduled date may change."),
              true,
            );
        }
      } catch {
        errors++;
      }
  }
  const routine = items.filter((e) => e.rule_key === "internal:smart-move");
  if (routine.length >= 3) {
    for (const e of routine) e.rule_key = "internal:smart-inbox";
    emit(
      "ACCOUNT",
      "cluster:" +
        day +
        ":" +
        hash(
          routine
            .map((x) => x.event_key)
            .sort()
            .join(","),
        ),
      routine.length + " stocks crossed your move threshold",
      routine.map((e) => e.title).join(" · "),
      true,
      "move",
    );
  }
  if (items.length) {
    const result = await db.from("auryn_alert_events").upsert(
      items.map((e) => ({
        ...e,
        user_id: id,
        snapshot_id: e.event_key,
        source_url: e.source_url ?? null,
      })),
      { onConflict: "user_id,rule_key,event_key", ignoreDuplicates: true },
    );
    if (result.error) throw Error("Alert write unavailable");
  }
  const result = await db
    .from("auryn_signal_state")
    .upsert({ user_id: id, body: state }, { onConflict: "user_id" });
  if (result.error) throw Error("Monitoring state unavailable");
  return errors;
}
