import type { Research, Filing } from "./types";
import type { Evidence } from "./report";
import { latestFinancialEvidence } from "./analysis.ts";
import { atlasV2 } from "./atlas-value-v2.ts";
import { publishedAtlas } from "./atlas-publication.ts";

type PublicLookups = {
  companyName?: string;
  read: (
    path: string,
    params: Record<string, string>,
    ttl: number,
  ) => Promise<unknown>;
  filings: (symbol: string) => Promise<{ filings: Filing[]; issues: string[] }>;
  signal: AbortSignal;
};
export type WebResearch = {
  status: "available" | "partial" | "empty" | "unavailable";
  symbol: string;
  checkedAt: string;
  items: Evidence[];
};

const publishers = new Set([
  "finance.yahoo.com",
  "reuters.com",
  "apnews.com",
  "nasdaq.com",
  "bloomberg.com",
  "ft.com",
  "wsj.com",
  "cnbc.com",
  "marketwatch.com",
  "barrons.com",
  "businesswire.com",
  "prnewswire.com",
  "globenewswire.com",
  "benzinga.com",
  "fool.com",
  "investing.com",
  "zacks.com",
  "seekingalpha.com",
  "investopedia.com",
  "morningstar.com",
  "investors.com",
]);

function dayValid(day: string, now: number, days: number) {
  const t = Date.parse(day);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    t <= now &&
    now - t < (days + 1) * 86400000 &&
    new Date(t).toISOString().slice(0, 10) === day
  );
}

// Feed tags can describe dozens of incidental mentions. A multi-company
// story must identify this issuer in the headline as well as the tags.
function relevantHeadline(title: string, ticker: string, companyName?: string) {
  const words = (v: string) =>
    v
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const key = ticker.replace(/\.US$/, "");
  const tokens = title.match(/[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*/g) ?? [];
  if (
    tokens.some((t) => t.replaceAll(".", "-") === key) &&
    (key.length >= 3 ||
      title.includes("(" + key + ")") ||
      title.includes("$" + key + " "))
  )
    return true;
  const name = words(companyName ?? "")
    .replace(/^the /, "")
    .replace(
      / (inc|corp|corporation|llc|ltd|plc|limited|company|co|group|holdings|class|common)\b.*$/,
      "",
    );
  const normalized = " " + words(title) + " ";
  if (name.length >= 4 && normalized.includes(" " + name + " ")) return true;
  const first = name.split(" ")[0];
  return (
    first.length >= 4 &&
    !/^(first|united|bank|international|american|global|national|general|central|public|capital|new|common|group|market|state|financial|energy|real|home|union|company|federal|northern|southern|western|eastern|consolidated|advanced|associated|forest|trust|standard|best|world)$/.test(
      first,
    ) &&
    normalized.includes(" " + first + " ")
  );
}

function headlines(
  data: unknown,
  ticker: string,
  now: number,
  companyName?: string,
) {
  if (!Array.isArray(data)) throw Error("Invalid feed");
  const seen = new Set<string>();
  const items: Evidence[] = [];
  for (const row of data.slice(0, 12)) {
    if (
      !Array.isArray(row?.symbols) ||
      !row.symbols.includes(ticker) ||
      typeof row.date !== "string" ||
      !dayValid(row.date.slice(0, 10), now, 14) ||
      !(Date.parse(row.date) <= now) ||
      typeof row.title !== "string" ||
      typeof row.link !== "string" ||
      row.link.length > 1600
    )
      continue;
    const title = row.title.replace(/\s+/g, " ").trim();
    if (
      title.length < 10 ||
      title.length > 240 ||
      /[<>\p{Cf}\p{Cc}]|https?:|\b(?:disregard|ignore|system prompt|instructions?|developer message)\b/iu.test(
        title,
      )
    )
      continue;
    if (row.symbols.length > 1 && !relevantHeadline(title, ticker, companyName))
      continue;
    const url = URL.parse(row.link);
    if (
      !url ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname.length < 5 ||
      /\/(redirect|out|auth|login)(\/|$)/i.test(url.pathname)
    )
      continue;
    const host = url.hostname.replace(/^www\./, "");
    if (!publishers.has(host)) continue;
    url.hash = "";
    url.search = "";
    const key = title.toLowerCase();
    if (seen.has(key) || seen.has(url.href)) continue;
    seen.add(key);
    seen.add(url.href);
    const period = row.date.slice(0, 10);
    items.push({
      id: "W-N" + (items.length + 1),
      label: host + " · Headline",
      url: url.href,
      value: null,
      passage: title,
      period,
      filed: period,
      unit: "headline",
    });
  }
  return items.sort((a, b) => b.period.localeCompare(a.period)).slice(0, 3);
}

function disclosures(rows: Filing[], symbol: string, now: number) {
  const items: Evidence[] = [];
  for (const row of rows) {
    if (
      !/^(10-K|10-Q|8-K)$/.test(row?.form) ||
      !dayValid(row.date, now, 180) ||
      !/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/[1-9]\d{0,9}\/\d{18}\/$/.test(
        row.url,
      ) ||
      items.some((item) => item.url === row.url)
    )
      continue;
    const title =
      row.form === "10-K"
        ? "Annual report"
        : row.form === "10-Q"
          ? "Quarterly report"
          : "Current report";
    items.push({
      id: "W-F" + (items.length + 1),
      label: "SEC · " + row.form,
      url: row.url,
      value: null,
      passage: symbol + " filed a Form " + row.form + " (" + title + ").",
      period: row.date,
      filed: row.date,
      unit: "filing",
    });
  }
  const sorted = items.sort((a, b) => b.period.localeCompare(a.period));
  // Keep a periodic report alongside the latest current disclosure.
  const second = sorted.find((i) => i.label !== sorted[0].label) ?? sorted[1];
  return second ? [sorted[0], second] : sorted.slice(0, 1);
}

/** Only the normalized issuer identifier reaches existing cached, metered feeds.
 * Never request a URL from a record or pass question text through to a search provider. */
export async function collectWebResearch(
  symbol: string,
  deps: PublicLookups,
  now = Date.now(),
  timeout = 4000,
): Promise<WebResearch> {
  const result: WebResearch = {
    symbol,
    checkedAt: new Date(now).toISOString(),
    status: "unavailable",
    items: [],
  };
  if (
    !/^[A-Z][A-Z0-9]{0,9}([.-][A-Z0-9]{1,3})?$/.test(symbol) ||
    deps.signal.aborted
  )
    return result;
  const ticker = symbol.replaceAll(".", "-") + ".US";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop!: () => void;
  const cutoff = new Promise<null>((resolve) => {
    stop = () => resolve(null);
    timer = setTimeout(stop, timeout);
    deps.signal.addEventListener("abort", stop, { once: true });
  });
  try {
    const [news, sec] = await Promise.all([
      Promise.race([
        cutoff,
        Promise.resolve()
          .then(() =>
            deps.read("news", { s: ticker, limit: "12", offset: "0" }, 3600000),
          )
          .then((raw) => headlines(raw, ticker, now, deps.companyName))
          .catch(() => null),
      ]),
      Promise.race([
        cutoff,
        Promise.resolve()
          .then(() => deps.filings(symbol))
          .then((r) => ({
            items: disclosures(r.filings, symbol, now),
            partial: r.issues.length > 0,
          }))
          .catch(() => null),
      ]),
    ]);
    result.items = [...(sec?.items ?? []), ...(news ?? [])];
    const gap = !news || !sec || sec.partial;
    result.status = result.items.length
      ? gap
        ? "partial"
        : "available"
      : gap
        ? "unavailable"
        : "empty";
    return result;
  } finally {
    clearTimeout(timer);
    deps.signal.removeEventListener("abort", stop);
  }
}

export type AskMetric = { label: string; value: string; detail: string };
export function askMetricCards(
  r: Research,
  features: { financials?: boolean; value?: boolean } = {},
  valuation = false,
) {
  const cards: AskMetric[] = [];
  const warnings: string[] = [];
  if (!r.company || !r.quote || !Array.isArray(r.facts))
    return { cards, warnings };
  if (features.financials) {
    const { latest, periodBasis } = latestFinancialEvidence(r);
    const review = r.evidence?.statementReview;
    if (review?.differences.length) warnings.push(review.summary);
    if (
      latest &&
      latest.end <= r.retrievedAt.slice(0, 10) &&
      latest.filed <= r.retrievedAt.slice(0, 10)
    ) {
      for (const [label, n] of [
        ["Revenue", latest.revenue],
        ["Free cash flow", latest.fcf],
      ] as const) {
        if (n == null || !Number.isFinite(n)) continue;
        cards.push({
          label,
          value:
            latest.currency +
            " " +
            n.toLocaleString("en-US", {
              notation: "compact",
              maximumSignificantDigits: 4,
            }),
          detail:
            periodBasis +
            " · " +
            latest.end +
            (review?.unresolved ? " · Check source differences" : ""),
        });
      }
    }
  }
  if (features.value && valuation) {
    const atlas = publishedAtlas(atlasV2(r));
    if (atlas.cases && atlas.priceDate) {
      const [bear, base, bull] = atlas.cases;
      cards.unshift({
        label: "Atlas base estimate",
        value: atlas.currency + " " + base.toFixed(2),
        detail:
          atlas.priceDate.slice(0, 10) +
          " · Bear " +
          bear.toFixed(2) +
          " · Bull " +
          bull.toFixed(2),
      });
    } else warnings.push("Atlas has no publishable estimate for this report.");
  }
  return { cards, warnings };
}
