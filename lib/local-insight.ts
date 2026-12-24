import type { Research } from "./types";
import { equityQuoteMove } from "./quote-change.ts";
export type EvidenceLine = { tag: string; text: string; url?: string };
export function evidence(r: Research) {
  const items: EvidenceLine[] = [];
  const add = (tag: string, text: string, url?: string) =>
    items.push({
      tag,
      text,
      url: url?.startsWith("https://") ? url : undefined,
    });
  const q = r.quote,
    s = r.snapshot,
    move =
      r.company.assetType === "crypto"
        ? q?.changePct
        : equityQuoteMove(q?.price, q?.previousClose, q?.changePct);
  if (q?.price != null)
    add(
      "Price",
      r.company.symbol +
        " · " +
        q.currency +
        " " +
        q.price.toLocaleString("en-US", { maximumFractionDigits: 6 }) +
        (move != null ? " · " + move.toFixed(2) + "%" : "") +
        " · " +
        q.session +
        " · " +
        (q.asOf || "Time unavailable") +
        (q.stale ? " · Older quote" : ""),
    );
  if (s) {
    if (s.monthly)
      add(
        "Pace",
        s.monthly.month +
          " · " +
          s.monthly.multiplier +
          "× the planned amount. This is the completed month, not a forecast.",
      );
    add(
      "Value",
      s.valuation + " · " + (s.financialPeriod || r.retrievedAt.slice(0, 10)),
    );
    for (const line of s.risks ?? []) if (line) add("Risk", line);
    for (const line of s.positives ?? []) if (line) add("Business", line);
  }
  for (const [metric, tag] of Object.entries({
    revenue: "Revenue",
    netIncome: "Profit",
    eps: "EPS",
    debt: "Debt",
    cash: "Cash",
    operatingCashFlow: "Cash flow",
    grossProfit: "Gross profit",
    operatingIncome: "Operating profit",
    shares: "Shares",
  })) {
    const f = (r.facts ?? [])
      .filter((x) => x.metric === metric && Number.isFinite(x.value))
      .sort(
        (a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed),
      )[0];
    if (f)
      add(
        tag,
        [
          f.value.toLocaleString(
            "en-US",
            Math.abs(f.value) >= 1000000
              ? { notation: "compact", maximumFractionDigits: 2 }
              : { maximumFractionDigits: 5 },
          ),
          f.currency || f.unit,
          "·",
          f.start ? f.start + " to" : "as of",
          f.end,
          f.form,
        ].join(" "),
        f.sourceUrl,
      );
  }
  for (const x of (r.filings ?? [])
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8))
    add("Filing", x.form + " · " + x.date + " · " + x.title, x.url);
  for (const i of (r.issues ?? []).slice(0, 3)) add("Risk", i);
  return items;
}
export function answer(lines: EvidenceLine[], query: string) {
  const q = query.toLowerCase().trim();
  if (/\b(buy|sell|predict|tomorrow|target price)\b/.test(q)) return [];
  if (
    !q ||
    /\b(overview|brief|summary|summarize|fundamentals|thesis|atlas)\b/.test(q)
  )
    return lines.slice(0, 6);
  const terms: Record<string, RegExp> = {
    Price: /price|quote|move|down today|up today/,
    Pace: /pace|monthly/,
    Value: /valu|expensive|cheap/,
    Risk: /risk|missing|weak/,
    Business: /strength|business/,
    Revenue: /sales|revenue/,
    Profit: /profit|income|earning/,
    EPS: /eps|earning/,
    Debt: /debt|borrow/,
    Cash: /cash/,
    "Cash flow": /cash|flow/,
    Shares: /share|dilut/,
    Filing: /filing|sec\b|10-k|10-q|8-k/,
    "Operating profit": /margin|operating/,
    "Gross profit": /gross|margin/,
  };
  const form = q.match(/10-k|10-q|8-k/)?.[0];
  return lines
    .filter(
      (x) =>
        q
          .split(/[^a-z0-9-]+/)
          .some(
            (word) =>
              terms[x.tag]?.test(word) &&
              /^(prices?|quotes?|moves?|pace|monthly|valuation|valuations|value|expensive|cheap|risks?|missing|weaknesses|weak|strengths?|business|sales|revenues?|profits?|income|earnings?|eps|debt|borrowings?|cash|flow|shares?|dilution|filings?|sec|10-k|10-q|8-k|margins?|operating|gross)$/.test(
                word,
              ),
          ) &&
        (!form || x.text.toLowerCase().includes(form)),
    )
    .slice(0, 8);
}
export function noteHints(text: string) {
  const fragments = text
    .split(/[.!?;\n]+(?:\s+|$)/)
    .map((x) => x.trim())
    .filter(Boolean);
  return {
    counterargument: fragments.find((s) =>
      /\brisk|however|unless|downside|concern/i.test(s),
    ),
    milestone: fragments.find((s) =>
      /next|quarter|by 20|milestone|months|years/i.test(s),
    ),
    condition: fragments.find((s) =>
      /\bif\b|below|above|reconsider|invalidate/i.test(s),
    ),
  };
}
