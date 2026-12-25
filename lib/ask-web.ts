import type { Research, Filing } from "./types";
import type { Evidence } from "./report";
import { latestFinancialEvidence } from "./analysis.ts";
import { atlasV2 } from "./atlas-value-v2.ts";
import { publishedAtlas } from "./atlas-publication.ts";
import { filingPassages } from "./filing-passages.ts";
import { readBoundedMarketJson } from "./market-response.ts";
import { createProviderCache } from "./provider-cache.ts";

type PublicLookups = {
  companyName?: string;
  read: (
    path: string,
    params: Record<string, string>,
    ttl: number,
  ) => Promise<unknown>;
  filings: (symbol: string) => Promise<{ filings: Filing[]; issues: string[] }>;
  signal: AbortSignal;
  // Only primary filing links already retrieved for the selected issuer.
  directFilings?: Filing[];
  intent?: "explain" | "strengthen" | "risk";
  passages?: typeof filingPassages;
  sec?: {
    identifier: () => Promise<string>;
    reserve: () => Promise<void>;
    agent: string;
    fetcher?: typeof fetch;
  };
};
export type WebResearch = {
  status: "available" | "partial" | "empty" | "unavailable";
  symbol: string;
  checkedAt: string;
  items: Evidence[];
  excerpts?: "available" | "empty" | "unavailable";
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
    if (
      (row.symbols.length > 1 || companyName?.trim()) &&
      !relevantHeadline(title, ticker, companyName)
    )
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

const secPath =
  /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/[1-9]\d{0,9}\/\d{18}\/(?:[a-zA-Z0-9][a-zA-Z0-9_.-]{0,170}\.html?)?$/;

function filingForm(value: string) {
  if (typeof value !== "string") return "";
  // Some provider records omit the hyphen for 8-K. Normalize a document
  // type, never the company or its financial data.
  return value.toUpperCase().replace(/^(10|8|6|20|40)([KQF])$/, "$1-$2");
}

const supportedForms = /^(10-[KQ](?:\/A)?|8-K|6-K|20-F(?:\/A)?|40-F(?:\/A)?)$/;
const periodicForms = /^(10-[KQ](?:\/A)?|20-F(?:\/A)?|40-F(?:\/A)?)$/;

function issuerFilings(rows: Filing[], now: number) {
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    if (
      !row ||
      typeof row.date !== "string" ||
      typeof row.url !== "string" ||
      !supportedForms.test(filingForm(row.form)) ||
      !dayValid(row.date, now, 180) ||
      !secPath.test(row.url) ||
      /(^|\/)\.\.?\//.test(row.url)
    )
      return [];
    // The accession directory, not its description or title, identifies
    // a filing. Prefer direct document URLs when both sources report it.
    const id = row.url.split("/").slice(0, 8).join("/");
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ ...row, form: filingForm(row.form) }];
  });
}

function disclosures(rows: Filing[], symbol: string, now: number) {
  const sorted = issuerFilings(
    [...rows].sort(
      (a, b) =>
        Number(/\.html?$/i.test(b?.url ?? "")) -
        Number(/\.html?$/i.test(a?.url ?? "")),
    ),
    now,
  ).sort((a, b) => b.date.localeCompare(a.date));
  const picked = sorted.length
    ? [
        sorted[0],
        sorted.find((f) => f !== sorted[0] && periodicForms.test(f.form)) ??
          sorted[1],
      ].filter((f): f is Filing => !!f)
    : [];
  return picked.map(
    (row, index): Evidence => ({
      id: "W-F" + (index + 1),
      label: "SEC · " + row.form,
      url: row.url,
      value: null,
      passage: symbol + " filed a Form " + row.form + ".",
      period: row.date,
      filed: row.date,
      unit: "filing",
    }),
  );
}

// Cache only public issuer documents by verified CIK/ticker, never questions.
const publicFilingsCache = createProviderCache(64);

export function secContactAgent(value: string | undefined) {
  const agent = value?.trim() ?? "";
  if (
    agent.length > 180 ||
    /[\p{Cc}\p{Cf}]|example\.(?:com|org|net)|localhost/iu.test(agent) ||
    !/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(agent)
  )
    return "";
  return agent.includes(" ") ? agent : "AURYN Invest " + agent;
}

async function directSecFilings(
  symbol: string,
  deps: PublicLookups,
  now: number,
  signal: AbortSignal,
): Promise<Filing[]> {
  if (!deps.sec) return deps.directFilings ?? [];
  const agent = secContactAgent(deps.sec.agent);
  if (!agent) return deps.directFilings ?? [];
  const sec = deps.sec;
  const cik = await sec.identifier();
  if (!/^\d{1,10}$/.test(cik) || Number(cik) <= 0 || signal.aborted)
    return deps.directFilings ?? [];
  const padded = cik.padStart(10, "0");
  const load = async () => {
    await sec.reserve();
    signal.throwIfAborted();
    const response = await (sec.fetcher ?? fetch)(
      "https://data.sec.gov/submissions/CIK" + padded + ".json",
      {
        headers: { "User-Agent": agent, Accept: "application/json" },
        redirect: "error",
        cache: "no-store",
        signal,
      },
    );
    if (
      !response.ok ||
      !response.headers.get("content-type")?.includes("application/json")
    )
      throw Error("SEC submission unavailable");
    const payload = await readBoundedMarketJson(response, 2_000_000);
    if (
      Number(payload?.cik) !== Number(cik) ||
      !Array.isArray(payload?.tickers) ||
      !payload.tickers.some(
        (ticker: unknown) =>
          typeof ticker === "string" &&
          ticker.toUpperCase().replaceAll(".", "-") ===
            symbol.replaceAll(".", "-"),
      )
    )
      throw Error("SEC issuer mismatch");
    const recent = payload.filings?.recent;
    if (!Array.isArray(recent?.accessionNumber) || !Array.isArray(recent?.form))
      throw Error("SEC filing list unavailable");
    return issuerFilings(
      recent.accessionNumber
        .slice(0, 2000)
        .flatMap((accession: unknown, i: number) =>
          typeof accession === "string" &&
          /^\d{10}-\d{2}-\d{6}$/.test(accession) &&
          typeof recent.primaryDocument?.[i] === "string"
            ? [
                {
                  form: recent.form[i],
                  date: recent.filingDate?.[i],
                  title: "",
                  url:
                    "https://www.sec.gov/Archives/edgar/data/" +
                    Number(cik) +
                    "/" +
                    accession.replaceAll("-", "") +
                    "/" +
                    recent.primaryDocument[i],
                },
              ]
            : [],
        ),
      now,
    );
  };
  const rows = sec.fetcher
    ? await load()
    : await publicFilingsCache(
        "ask-sec:" + padded + ":" + symbol,
        60 * 60_000,
        load,
      );
  return [...rows, ...(deps.directFilings ?? [])];
}

async function excerpts(
  deps: PublicLookups,
  now: number,
  signal: AbortSignal,
): Promise<Evidence[]> {
  const filings = issuerFilings(deps.directFilings ?? [], now)
    .filter((row) => periodicForms.test(row.form) && /\.html?$/i.test(row.url))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 1);
  if (!filings.length || signal.aborted) return [];
  // Fetch only the validated direct issuer filing. The extractor already
  // bounds response bytes and strips markup; also abort at this request's
  // cutoff and reject any redirect or attempt to change the document URL.
  const read: typeof fetch = async (input, init) => {
    if (String(input) !== filings[0].url) throw Error("Filing URL mismatch");
    await deps.sec?.reserve();
    signal.throwIfAborted();
    return (deps.sec?.fetcher ?? fetch)(input, {
      ...init,
      redirect: "error",
      signal: AbortSignal.any([signal, ...(init?.signal ? [init.signal] : [])]),
    });
  };
  const load = async () => {
    const found = await (deps.passages ?? filingPassages)(
      { filings, retrievedAt: new Date(now).toISOString() },
      deps.intent ?? "risk",
      read,
      deps.sec ? secContactAgent(deps.sec.agent) : undefined,
    );
    // Do not cache an unavailable, filtered or timed-out document as evidence.
    if (!found.length) throw Error("SEC excerpt unavailable");
    return found;
  };
  const rows =
    deps.passages || deps.sec?.fetcher
      ? await load()
      : await publicFilingsCache(
          "ask-excerpt:" + filings[0].url + ":" + (deps.intent ?? "risk"),
          6 * 60 * 60_000,
          load,
        );
  return rows
    .filter(
      (row) =>
        row.url === filings[0].url &&
        row.unit === "excerpt" &&
        row.period === filings[0].date &&
        row.filed === filings[0].date &&
        typeof row.passage === "string" &&
        row.passage.length >= 120 &&
        row.passage.length <= 830 &&
        !/[<>\p{Cf}\p{Cc}]|https?:|\b(?:disregard|ignore|system prompt|developer message)\b/iu.test(
          row.passage,
        ),
    )
    .slice(0, 3)
    .map((row, i) => ({
      id: "W-X" + (i + 1),
      label: "SEC · " + filings[0].form + " · Filing excerpt",
      value: null,
      unit: "excerpt",
      period: filings[0].date,
      filed: filings[0].date,
      url: filings[0].url,
      passage: row.passage,
    }));
}

/** Only the normalized issuer identifier reaches existing cached, metered feeds.
 * Direct filing text is fetched from a validated SEC primary document URL; no news
 * article URL or question text reaches a search provider. */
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
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop!: () => void;
  const cutoff = new Promise<null>((resolve) => {
    stop = () => {
      controller.abort();
      resolve(null);
    };
    timer = setTimeout(stop, timeout);
    deps.signal.addEventListener("abort", stop, { once: true });
  });
  let directRows = deps.directFilings ?? [];
  const requestDirect =
    !!directRows.length || !!secContactAgent(deps.sec?.agent);
  try {
    const [news, sec, primary] = await Promise.all([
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
            filings: r.filings,
            partial: r.issues.length > 0,
          }))
          .catch(() => null),
      ]),
      requestDirect
        ? Promise.race([
            cutoff,
            (async () => {
              directRows = await directSecFilings(
                symbol,
                deps,
                now,
                controller.signal,
              );
              return excerpts(
                { ...deps, directFilings: directRows },
                now,
                controller.signal,
              );
            })().catch(() => null),
          ])
        : Promise.resolve(undefined),
    ]);
    const filingItems = disclosures(
      [...(sec?.filings ?? []), ...directRows],
      symbol,
      now,
    );
    result.items = [...(primary ?? []), ...filingItems, ...(news ?? [])];
    if (requestDirect)
      result.excerpts = primary?.length
        ? "available"
        : primary
          ? "empty"
          : "unavailable";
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
    controller.abort();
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
            " · " +
            latest.basis +
            (latest.basis === "Provider" ? " · Recorded " : " · Filed ") +
            latest.filed +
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
          " · " +
          (atlas.primaryMethod ?? "Present-value estimate") +
          " · " +
          atlas.status +
          " · Bear " +
          bear.toFixed(2) +
          " · Bull " +
          bull.toFixed(2),
      });
      if (atlas.status === "High sensitivity")
        warnings.push(...atlas.reasons.slice(0, 2));
    } else {
      warnings.push("Atlas has no publishable estimate for this report.");
      warnings.push(...atlas.reasons.slice(0, 2));
    }
  }
  return { cards, warnings };
}
