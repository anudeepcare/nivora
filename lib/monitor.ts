import { checkExposureAlert } from "./exposure-monitor";
import type { MarketCapture } from "./market-workspace-server";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanDocument, type AlertRule } from "./documents";
import { getAccess, requestAccess } from "./access-server";
import { allowMarketUser } from "./shared-market";
import { quoteHealth } from "./quote-health";
import { researchDecision } from "./decision-research";
import {
  compareReading,
  dayMove,
  dayEvent,
  headlineEvent,
  type UpdateEvent,
} from "./alert-updates";
import { research, quote } from "./providers";
import { canonical } from "./canonical";
import { eodEnabled, eodRequest, eodNews } from "./eodhd";
import { eodTicker } from "./eodhd-normalize";
import { calendarHighlights, marketDay } from "./home-feed";
import { latestFinancialEvidence } from "./analysis";
import { evaluateAlert } from "./alert-policy";
/** A single job owns these caches. Only provider data is shared, never user state.
 * Existing distributed provider limits still apply to every underlying request.
 */
export function createAlertRun(
  maxSources = 12,
  deadlineMs = Date.now() + 40000,
) {
  let remaining =
    Number.isSafeInteger(maxSources) && maxSources >= 0 ? maxSources : 0;
  const open = () => Number.isFinite(deadlineMs) && Date.now() < deadlineMs;
  function shared<T>(load: (symbol: string) => Promise<T>) {
    const entries = new Map<string, Promise<T>>();
    const read = (symbol: string) => {
      if (!open()) throw Error("Alert job time limit reached.");
      const ready = entries.get(symbol);
      if (ready) return ready;
      if (!remaining) throw Error("Alert source budget reached.");
      remaining--;
      // Cache failures for this cycle too. Avoid hammering a failing source.
      const reading = load(symbol);
      entries.set(symbol, reading);
      return reading;
    };
    return Object.assign(read, {
      cached: (symbol: string) => entries.has(symbol),
    });
  }
  return {
    open,
    remaining: () => remaining,
    quote: shared(quote),
    extended: shared((symbol: string) => quote(symbol, { sessions: true })),
    report: shared(research),
    news: shared(eodNews),
    calendar: shared(async (symbol) => {
      const from = marketDay();
      return eodRequest(
        "calendar/earnings",
        {
          symbols: eodTicker(symbol),
          from,
          to: new Date(Date.parse(from) + 30 * 86400000)
            .toISOString()
            .slice(0, 10),
        },
        300000,
      );
    }),
  };
}

export async function alertQuotes(
  run: ReturnType<typeof createAlertRun>,
  symbols: string[],
) {
  const rows: Record<string, Awaited<ReturnType<typeof quote>>> = Object.create(
    null,
  );
  const queue = [...new Set(symbols)];
  // Portfolio alerts require every holding. Don't spend a partial budget when
  // the caller cannot possibly receive complete coverage during this run.
  if (
    queue.filter((symbol) => !run.quote.cached(symbol)).length > run.remaining()
  )
    return rows;
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(queue.length, 3) }, async () => {
      while (next < queue.length && run.open()) {
        const symbol = queue[next++];
        try {
          const row = await run.quote(symbol);
          if (row.company.symbol === symbol) rows[symbol] = row;
        } catch {
          // An absent key represents unavailable coverage, never a zero price.
        }
      }
    }),
  );
  return rows;
}

export async function checkAlerts(
  db: SupabaseClient,
  userId: string,
  request?: Request,
  run?: ReturnType<typeof createAlertRun>,
  zone?: string,
) {
  const rules = await db
    .from("auryn_documents")
    .select("key,body,created_at", { count: "exact" })
    .eq("user_id", userId)
    .eq("kind", "alert");
  if (rules.error) throw Error("Alert rules unavailable.");
  if (rules.count != null && rules.count > (rules.data?.length ?? 0))
    throw Error(
      "Alert coverage is incomplete: the account rule list was truncated. No complete-coverage claim can be made.",
    );
  const enabled = (rules.data ?? [])
    .filter((v) => v.body?.enabled)
    .sort((a, b) => a.key.localeCompare(b.key));
  const cursorKey = run
    ? "internal:scheduled-alert-cursor"
    : "internal:alert-monitor-cursor";
  const rotate = enabled.length > 12 || (!!run && enabled.length > 1);
  let batch = enabled.slice(0, 12);
  if (rotate) {
    const cursor = await db
      .from(process.env.AURYN_ENVIRONMENT === "staging-live" ? "auryn_stage_documents" : "auryn_documents")
      .select("body")
      .eq("user_id", userId)
      .eq("kind", "view")
      .eq("key", cursorKey)
      .maybeSingle();
    if (cursor.error) throw Error("Alert continuation could not be read.");
    const after =
      typeof cursor.data?.body?.filter === "string"
        ? cursor.data.body.filter
        : "";
    const next = enabled.findIndex(
      (record) => record.key.localeCompare(after) > 0,
    );
    const start = next < 0 ? 0 : next;
    batch = [...enabled.slice(start), ...enabled.slice(0, start)].slice(0, 12);
  }
  let checked = 0,
    created = 0;
  const errors: string[] = [];
  const exposureSources = new Map<string, Promise<MarketCapture>>();
  const sources = new Map<string, Awaited<ReturnType<typeof research>>>();
  let newsAllowed: Promise<boolean> | undefined;
  const write = async (event: UpdateEvent, ruleKey: string) => {
    const saved = await db
      .from("auryn_alert_events")
      .upsert(
        { ...event, user_id: userId, rule_key: ruleKey },
        { onConflict: "user_id,rule_key,event_key", ignoreDuplicates: true },
      )
      .select("id");
    if (saved.error) throw Error("Could not persist the alert.");
    created += saved.data?.length ?? 0;
  };
  let attempted = 0;
  for (const record of batch) {
    if (run && !run.open()) {
      errors.push("Alert time budget reached. Remaining checks are pending.");
      break;
    }
    let rule = record.body as AlertRule;
    // Users can also save rows directly through their own database policy.
    // Revalidate rules before a client check or multi-account service read.
    if (run || request) {
      try {
        rule = cleanDocument("alert", record.body) as AlertRule;
        if (!rule.enabled) throw Error("Invalid rule.");
      } catch {
        errors.push(
          "A saved rule needs a valid symbol, condition and threshold.",
        );
        attempted++;
        continue;
      }
    }
    const quoteRule =
      rule.type === "day-down" ||
      rule.type === "day-up" ||
      rule.type === "price-below" ||
      rule.type === "price-above";
    const newsRule =
      rule.type === "company-news" ||
      rule.type === "insider-news" ||
      rule.type === "analyst-news";
    // A suspended run must resume with the first unattempted rule.
    if (
      run &&
      !run.remaining() &&
      !(quoteRule ? run.quote : newsRule ? run.news : run.report).cached(
        rule.symbol,
      )
    ) {
      errors.push(
        "The source budget is exhausted. Remaining checks are pending.",
      );
      break;
    }
    attempted++;
    // Checkpoint only the rule about to be attempted. A terminated request
    // resumes its unattempted tail on the next invocation.
    if (rotate) {
      const saved = await db.from(process.env.AURYN_ENVIRONMENT === "staging-live" ? "auryn_stage_documents" : "auryn_documents").upsert(
        {
          user_id: userId,
          kind: "view",
          key: cursorKey,
          body: {
            name: "Internal alert continuation",
            symbols: [],
            filter: record.key,
            horizon: "",
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,kind,key" },
      );
      if (saved.error) throw Error("Alert continuation could not be saved.");
    }
    try {
      if (rule.type.startsWith("exposure-")) {
        if (run) {
          errors.push(rule.symbol + " exposure requires an interactive check.");
          continue;
        }
        const result = await checkExposureAlert(
          db,
          userId,
          record,
          exposureSources,
          request,
        );
        checked += result.checked;
        created += result.created;
        if (result.error) errors.push(result.error);
        continue;
      }
      if (quoteRule) {
        const row = await (run ? run.quote(rule.symbol) : quote(rule.symbol));
        const q = quoteHealth(row.quote);
        if (
          !q ||
          q.stale ||
          q.price == null ||
          row.company.symbol !== rule.symbol ||
          q.currency !== "USD"
        ) {
          errors.push(rule.symbol + " needs a fresh, matching USD quote.");
          continue;
        }
        let event: UpdateEvent | null;
        if (rule.type === "day-down" || rule.type === "day-up") {
          if (dayMove(rule.symbol, q) === null) {
            errors.push(
              rule.symbol +
                " needs a current session change or previous close.",
            );
            continue;
          }
          event = dayEvent(rule, q, Date.now(), zone);
        } else {
          event = evaluateAlert(
            rule,
            {
              snapshotId: createHash("sha256")
                .update(JSON.stringify([rule.symbol, q]))
                .digest("hex"),
              price: q.price,
              stale: q.stale,
              monthly: null,
              month: null,
              filings: [],
            },
            record.created_at,
          );
        }
        if (event) await write(event, record.key);
        checked++;
        continue;
      }
      if (newsRule) {
        newsAllowed ??= (async () => {
          const access = request
            ? await requestAccess(request, userId)
            : await getAccess(userId);
          return (
            !access.sampleOnly &&
            access.features.news &&
            (await allowMarketUser(userId))
          );
        })();
        if (!(await newsAllowed)) {
          errors.push(rule.symbol + " requires available news access.");
          continue;
        }
        const source = run
          ? await run.news(rule.symbol)
          : await eodNews(rule.symbol);
        const event = headlineEvent(
          rule,
          source.items,
          record.created_at,
          Date.now(),
          zone,
        );
        if (event) await write(event, record.key);
        checked++;
        continue;
      }
      let r = sources.get(rule.symbol);
      if (!r) {
        r = await (run ? run.report(rule.symbol) : research(rule.symbol));
        sources.set(rule.symbol, r);
      }
      let earnings =
        r.evidence?.earnings.map((e) => ({ date: e.date, actual: e.actual })) ??
        [];
      if (rule.type === "earnings-soon" && eodEnabled()) {
        const from = marketDay(r.retrievedAt),
          to = new Date(Date.parse(from) + 30 * 86400000)
            .toISOString()
            .slice(0, 10);
        try {
          const raw = run
            ? await run.calendar(rule.symbol)
            : await eodRequest(
                "calendar/earnings",
                { symbols: eodTicker(rule.symbol), from, to },
                300000,
              );
          earnings = calendarHighlights(raw, null, [rule.symbol], from, to).map(
            (e) => ({
              date: e.date,
              actual:
                e.actual ??
                earnings.find((known) => known.date === e.date)?.actual ??
                null,
            }),
          );
        } catch {
          errors.push(
            `${rule.symbol}: scheduled earnings could not be refreshed; existing report dates were used.`,
          );
        }
      }
      const c = canonical(r);
      if (rule.type === "pace-change" || rule.type === "atlas-change") {
        const pace = rule.type === "pace-change";
        const score = pace ? null : researchDecision(r, "Balanced");
        const value = pace ? c.monthly?.multiplier : score?.overall;
        const at = pace ? c.monthly?.month : r.retrievedAt;
        if (
          value == null ||
          !at ||
          (!pace && (r.quote.stale || !score?.period))
        ) {
          errors.push(
            rule.symbol +
              " needs a complete " +
              (pace ? "monthly Pace reading." : "Balanced score."),
          );
          continue;
        }
        // Exclude changed evidence coverage and model revisions from movement alerts.
        const basis = pace
          ? (c.monthly?.policyVersion ?? c.policy)
          : JSON.stringify([
              score?.version,
              score?.currency,
              score?.lenses.map((l) => [
                l.id,
                l.metrics.filter((m) => m.score != null).map((m) => m.id),
              ]),
            ]);
        const stateKey =
          "internal:watch:" +
          createHash("sha256")
            .update(
              JSON.stringify([
                record.key,
                record.created_at,
                rule.type,
                rule.threshold,
                rule.symbol,
              ]),
            )
            .digest("hex")
            .slice(0, 48);
        const state = await db
          .from(process.env.AURYN_ENVIRONMENT === "staging-live" ? "auryn_stage_documents" : "auryn_documents")
          .select("body")
          .eq("user_id", userId)
          .eq("kind", "view")
          .eq("key", stateKey)
          .maybeSingle();
        if (state.error) throw Error("Alert baseline unavailable.");
        const old = state.data?.body?.anchor;
        const { event, baseline } = compareReading(
          rule,
          { value, at, basis },
          old ?? null,
          c.id,
        );
        // A failed event write must leave the old anchor for a later retry.
        if (event) await write(event, record.key);
        if (baseline) {
          const saved = await db.from(process.env.AURYN_ENVIRONMENT === "staging-live" ? "auryn_stage_documents" : "auryn_documents").upsert(
            {
              user_id: userId,
              kind: "view",
              key: stateKey,
              body: {
                name: rule.type,
                symbols: [rule.symbol],
                anchor: baseline,
              },
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id,kind,key" },
          );
          if (saved.error) throw Error("Could not save the change baseline.");
        }
        checked++;
        continue;
      }

      checked++;
      let financial:
        | {
            value: number;
            period: string;
            previous: number | null;
            currency: string;
            basis: string;
          }
        | undefined;
      const financialRule = [
        "interest-below",
        "sbc-above",
        "current-below",
        "margin-below",
      ].includes(rule.type);
      const stateKey = `fin-alert:${createHash("sha256").update(record.key).digest("hex")}`;
      if (financialRule) {
        const p = latestFinancialEvidence(r).latest;
        const v =
          rule.type === "interest-below"
            ? p?.interestCoverage
            : rule.type === "sbc-above"
              ? p?.sbcRevenue
              : rule.type === "current-below"
                ? p?.currentRatio
                : p?.margin;
        if (!p || v == null || !Number.isFinite(v)) {
          errors.push(
            `${rule.symbol}: the dated financial input for ${rule.type} is unavailable; the rule was not evaluated.`,
          );
          continue;
        }
        const state = await db
          .from(process.env.AURYN_ENVIRONMENT === "staging-live" ? "auryn_stage_documents" : "auryn_documents")
          .select("body")
          .eq("user_id", userId)
          .eq("kind", "view")
          .eq("key", stateKey)
          .maybeSingle();
        if (state.error) throw Error("Financial alert baseline unavailable.");
        const old = state.data?.body;
        const previous =
          old?.filter !== "" &&
          typeof old?.filter === "string" &&
          Number.isFinite(Number(old.filter)) &&
          old?.name === rule.type &&
          old?.symbols?.[0] === rule.symbol &&
          old?.currency === p.currency &&
          old?.basis === p.basis
            ? Number(old.filter)
            : null;
        // A backwards reporting period must not replace newer baseline evidence.
        if (old?.horizon && p.end < old.horizon) continue;
        financial = {
          value: v,
          period: p.end,
          previous,
          currency: p.currency,
          basis: p.basis,
        };
      }
      const event = evaluateAlert(
        rule,
        {
          financial,
          asOf: r.retrievedAt,
          earnings,
          snapshotId: c.id,
          price: r.quote.price,
          stale: r.quote.stale,
          monthly: c.monthly?.multiplier ?? null,
          month: c.monthly?.month ?? null,
          filings: r.filings,
        },
        record.created_at,
      );
      const saveBaseline = async () => {
        if (!financial) return;
        const saved = await db.from(process.env.AURYN_ENVIRONMENT === "staging-live" ? "auryn_stage_documents" : "auryn_documents").upsert(
          {
            user_id: userId,
            kind: "view",
            key: stateKey,
            body: {
              name: rule.type,
              symbols: [rule.symbol],
              filter: String(financial.value),
              horizon: financial.period,
              currency: financial.currency,
              basis: financial.basis,
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,kind,key" },
        );
        if (saved.error) throw Error("Financial baseline could not be saved.");
      };
      if (!event) {
        await saveBaseline();
        continue;
      }
      await write(event, record.key);
      await saveBaseline();
    } catch {
      errors.push(
        rule.symbol +
          " could not be checked. The source or alert store was unavailable.",
      );
    }
  }
  return {
    checked,
    created,
    errors,
    total: enabled.length,
    batchSize: attempted,
    remaining: Math.max(0, enabled.length - attempted),
    checkedAt: new Date().toISOString(),
  };
}
