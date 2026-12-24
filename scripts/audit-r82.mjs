// AURYN R82 · private local diagnostics. Run in the installed R82 project root.
// Node 24. No arguments = offline fixtures. --live = NFLX. --live --examples = 7 symbols. --live --all = 50 stocks.
// --file FILE.json = offline replay of normalized AURYN Research records.
// For live mode use --env-file=.env.local before this filename. Provider charges can apply.
// Does not edit the app or send the diagnostic report anywhere.
import fs from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";

const root = pathToFileURL(process.cwd() + "/");
const load = (name) => import(new URL(name, root).href);
const flags = process.argv.slice(2);
const live = flags.includes("--live");
const all = flags.includes("--all");
const examples = flags.includes("--examples");
const offlineFile =
  flags[0] === "--file" && flags.length === 2 && !flags[1].startsWith("-")
    ? flags[1]
    : null;
function stop(message) {
  console.error(message);
  process.exit(2);
}
if (
  !offlineFile &&
  (flags.some((x) => !["--live", "--all", "--examples"].includes(x)) ||
    (!live && flags.length) ||
    (all && examples))
)
  stop(
    "Use no flags for local samples, --file FILE.json for saved Research, or --live with optional --examples or --all.",
  );
if (!fs.existsSync(new URL("lib/auryn-decision.ts", root)))
  stop("Run from the R82 folder containing package.json.");
const keys = ["EODHD", "SENTISENSE"].map(
  (name) => process.env[name + "_API_KEY"] || process.env[name + "_API_TOKEN"],
);
if (live && !keys.every((key) => key?.trim()))
  stop(
    "Live mode needs both data integrations configured locally. No requests made.",
  );

if (live && process.env.AURYN_SHARED_MARKET_GUARD === "true")
  stop(
    "Shared market guard is enabled. This read-only diagnostic cannot write to a shared cache. No requests made.",
  );

// Limit outbound reads in this process to the two R82 market services.
const originalFetch = globalThis.fetch;
const allowed = new Set(["https://eodhd.com", "https://app.sentisense.ai"]);
const reads = new Map();
globalThis.fetch = async (input, init) => {
  const url = new URL(input?.url || input);
  if (
    !live ||
    !allowed.has(url.origin) ||
    (init?.method || input?.method || "GET").toUpperCase() !== "GET"
  )
    throw new Error("Outside the market audit.");
  const counts = reads.get(url.hostname) ?? { attempts: 0, httpOK: 0 };
  reads.set(url.hostname, counts);
  counts.attempts++;
  const response = await originalFetch(input, { ...init, redirect: "error" });
  if (response.ok) counts.httpOK++;
  return response;
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/server") return next("next/server.js", context);
    if (specifier.startsWith("@/") || specifier.startsWith(".")) {
      const path = specifier.startsWith("@/")
        ? new URL(specifier.slice(2), root)
        : new URL(specifier, context.parentURL);
      if (
        path.href.startsWith(new URL("lib/", root).href) &&
        fs.existsSync(fileURLToPath(path) + ".ts")
      )
        return { shortCircuit: true, url: path.href + ".ts" };
    }
    return next(specifier, context);
  },
});
const { aurynDecision } = await load("lib/auryn-decision.ts");
const { equityScenarioDisplay } = await load("lib/equity-scenario-display.ts");
const { settledResearch } = await load("lib/price-reference.ts");
const { consensusOutlook } = await load("lib/outlook.ts");
const { perspective } = await load("lib/analysis.ts");
const { sameProviderSymbol } = await load("lib/provider-symbol.ts");
let research, samples;
if (live) {
  try {
    ({ research } = await load("lib/providers.ts"));
  } catch {
    stop(
      "R82 provider module could not load. Check the installed dependencies and Node 24 with --experimental-transform-types.",
    );
  }
} else if (offlineFile) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(offlineFile, "utf8"));
  } catch {
    stop("Could not read a JSON export.");
  }
  const source = data?.research ?? data;
  const records = Array.isArray(source)
    ? source.map((row) => [null, row?.research ?? row])
    : source?.company
      ? [[null, source]]
      : Object.entries(source ?? {});
  samples = Object.create(null);
  for (const [key, row] of records) {
    const symbol = row?.company?.symbol;
    if (
      !symbol ||
      typeof symbol !== "string" ||
      !/^[A-Z]{1,6}(?:[.-][A-Z])?$/.test(symbol) ||
      samples[symbol] ||
      (key && !sameProviderSymbol(key, symbol)) ||
      row.company.assetType !== "stock" ||
      !row.quote ||
      !Array.isArray(row.facts) ||
      !Array.isArray(row.history) ||
      !Number.isFinite(Date.parse(row.retrievedAt))
    )
      stop(
        "Expected distinct normalized AURYN stock Research records. No requests made.",
      );
    samples[symbol] = row;
  }
} else samples = (await load("tests/fixtures/demo.ts")).demoData.research;
const archive = "verification/r67-live-provider-final-retest.json";
const symbols = !live
  ? Object.keys(samples).filter((k) => samples[k].company.assetType === "stock")
  : examples
    ? ["MU", "CRDO", "CBRS", "GOOGL", "MP", "KTOS", "NFLX"]
    : all
      ? Object.keys(JSON.parse(fs.readFileSync(new URL(archive, root), "utf8")))
      : ["NFLX"];
if (
  !symbols.length ||
  !symbols.every((x) => /^[A-Z]{1,6}(?:[.-][A-Z])?$/.test(x)) ||
  (all && symbols.length !== 50)
)
  stop("Check the R82 symbol list.");
const round = (n) => (Number.isFinite(n) ? Number(n.toFixed(4)) : null);
function diagnose(symbol, r) {
  if (!r || !sameProviderSymbol(r.company.symbol, symbol))
    return { symbol, error: "Missing or mismatched listing" };
  if (!r.history.length && !r.facts.length && !(r.quote?.price > 0))
    return { symbol, error: "No observations" };
  const settled = settledResearch(r);
  const d = aurynDecision(r, { now: Date.parse(r.retrievedAt) });
  const scenario = equityScenarioDisplay(r);
  const bars = settled.history
    .filter((x) => Number.isFinite(x.close) && x.close > 0)
    .sort((a, b) => a.time.localeCompare(b.time));
  const close = bars.at(-1)?.close;
  const ma =
    bars.length >= 200
      ? bars.slice(-200).reduce((s, x) => s + x.close, 0) / 200
      : null;
  const high =
    bars.length >= 200
      ? Math.max(...bars.slice(-252).map((x) => x.close))
      : null;
  const targets = consensusOutlook(r);
  return {
    symbol,
    observedAt: r.retrievedAt,
    issueCount: r.issues?.length ?? 0,
    financialPeriod: d.period,
    entry: d.actions.entry,
    holder: d.actions.holding,
    rule: d.explanation.code,
    reason: d.entryReason ?? d.explanation.label,
    pace: d.pace.level,
    provisional: d.pace.provisional,
    completedPace: d.pace.historicalLevel,
    completedDate: d.pace.historicalDate,
    eligiblePace: d.pace.eligibleLevel,
    business: d.business,
    entryValueCheck: d.value,
    closeDate: bars.at(-1)?.time ?? null,
    close: round(close),
    sessions: bars.length,
    avg200: round(ma),
    above200: ma == null ? null : close > ma,
    percentBelowHigh: high ? round(100 * (1 - close / high)) : null,
    rsi: round(perspective(settled).tech.rsi),
    atlasStatus: d.atlas.status,
    atlasMethod: d.atlas.primaryMethod ?? null,
    modelInputs: d.atlas.methods.map((m) => ({
      method: m.name,
      assumptions: m.inputs,
    })),
    displaySource: scenario.basis,
    reference: scenario.reference,
    referenceDate: scenario.date,
    scenarios: scenario.values
      ? {
          labels:
            scenario.basis === "analyst-band"
              ? ["Low", "Mean", "High"]
              : ["Bear", "Base", "Bull"],
          values: scenario.values.map(round),
          changePct:
            scenario.reference > 0
              ? scenario.values.map((x) =>
                  round(100 * (x / scenario.reference - 1)),
                )
              : null,
        }
      : null,
    review: scenario.review ?? null,
    rawAtlasForReview: d.atlas.cases?.map(round) ?? null,
    analyst: targets
      ? {
          asOf: targets.asOf,
          low: round(targets.low),
          mean: round(targets.target),
          high: round(targets.high),
          reference: round(targets.referencePrice),
          referenceDate: targets.referenceAsOf,
          changePct: round(targets.change),
        }
      : null,
    supplementalEstimates:
      r.evidence?.estimateObservation?.source ===
      "SentiSense analyst estimates",
    supplementalTargets:
      r.evidence?.consensus?.targetSource === "SentiSense analyst consensus",
  };
}
const rows = [];
for (const symbol of symbols) {
  if (live && rows.length) await wait(1250);
  let row;
  try {
    row = diagnose(
      symbol,
      live
        ? await research(symbol, { analystFallback: true })
        : samples[symbol],
    );
  } catch {
    row = { symbol, error: "Research read or calculation failed" };
  }
  rows.push(row);
  console.log(
    symbol,
    row.error ||
      [row.atlasStatus, row.entry, row.rule, row.displaySource].join(" · "),
  );
}
const checked = rows.filter((r) => !r.error);
const incomplete = checked.filter(
  (r) => !r.sessions || !r.financialPeriod || r.issueCount > 0,
);
const undervalued = checked.filter((r) => r.atlasStatus === "Undervalued");
const buys = (list) => list.filter((r) => r.entry === "Buy").length;
const report = {
  mode: live
    ? "R82 local provider check"
    : offlineFile
      ? "R82 saved Research replay"
      : "Synthetic R82 samples only",
  createdAt: new Date().toISOString(),
  httpReads: Object.fromEntries(reads),
  requested: symbols.length,
  computed: checked.length,
  needsSourceCheck: incomplete.map((r) => r.symbol),
  buy: buys(checked),
  undervalued: undervalued.length,
  undervaluedBuy: buys(undervalued),
  rows,
};
const json = JSON.stringify(report, null, 2) + "\n";
if (keys.some((k) => k && k.length >= 6 && json.includes(k)))
  stop("Sensitive value detected. Report withheld.");
const file =
  "AURYN-signals-" +
  (live ? "" : offlineFile ? "replay-" : "sample-") +
  report.createdAt.replace(/\D/g, "") +
  ".json";
fs.writeFileSync(file, json, { flag: "wx", mode: 0o600 });
console.log("Local report", file);
if (
  checked.length < symbols.length ||
  ((live || offlineFile) && incomplete.length)
)
  process.exitCode = 1;
