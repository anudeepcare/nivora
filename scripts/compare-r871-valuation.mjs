// Replays the production normalizer and valuation model against recorded,
// provider-supplied statements, adjusted split history, and archived price anchors.
// Raw provider payloads and reference report are private inputs, not bundled.
// For --baseline only: extract lib/atlas-value-v2.ts from the original R87.0 ZIP
// into lib/_r871_baseline.ts, run the baseline, then delete that temporary file.
import fs from "node:fs";
import path from "node:path";
import {
  normalizeEodFundamentals,
  normalizeEodBars,
} from "../lib/eodhd-normalize.ts";
import { withEarningsChecks } from "../lib/eps-reconciliation.ts";
import { atlasV2 } from "../lib/atlas-value-v2.ts";
import { publishedAtlas } from "../lib/atlas-publication.ts";
const [dir, referencePath, outputPath, baselineFlag] = process.argv.slice(2);
if (!dir || !referencePath || !outputPath)
  throw Error(
    "Usage: providerDirectory reference.json output.json [--baseline]",
  );
const calc =
  baselineFlag === "--baseline"
    ? (await import("../lib/_r871_baseline.ts")).atlasV2
    : atlasV2;
const reference = JSON.parse(fs.readFileSync(referencePath, "utf8"));
const asOf = "2026-12-25T16:20:00.000Z",
  day = "2026-12-24";
const rows = [],
  normalizedResearch = {};
for (const symbol of [
  ...new Set([
    ...Object.keys(reference.g.six.rows),
    ...Object.keys(reference.g.strict.rows),
    ...Object.keys(reference.g.broad.rows),
    "APP",
    "META",
  ]),
]) {
  try {
    const read = (type) =>
      JSON.parse(
        fs.readFileSync(path.join(dir, `${symbol}.${type}.json`), "utf8"),
      );
    const raw = read("fund");
    if (fs.existsSync(path.join(dir, symbol + ".est.json"))) {
      const e = read("est");
      Object.assign(raw, e);
    }
    const f = normalizeEodFundamentals(symbol, raw, asOf);
    const bars = normalizeEodBars(read("price"), false, read("split"), asOf);
    const latest = bars.at(-1),
      previous = bars.at(-2);
    if (
      !latest ||
      !previous ||
      latest.time.slice(0, 10) !== day ||
      Math.abs(latest.close - reference.x[symbol].price) > 0.005
    )
      throw Error("Price anchor mismatch");
    const quote = {
      price: latest.close,
      sessionClose: latest.close,
      previousClose: previous.close,
      changePct: (latest.close / previous.close - 1) * 100,
      currency: "USD",
      asOf: day + "T18:00:00.000Z",
      session: "Market closed",
      source: "EODHD daily history · official closing price",
      stale: false,
    };
    const r = withEarningsChecks({
      company: f.company,
      quote,
      history: bars,
      historySource: "EODHD split-adjusted daily",
      facts: f.facts,
      evidence: f.evidence,
      filings: f.filings,
      issues: f.issues,
      retrievedAt: asOf,
    });
    normalizedResearch[symbol] = r;
    const model = calc(r);
    const base = model?.cases?.[1] ?? null;
    const published = publishedAtlas(model)?.cases?.[1] ?? null;
    const eligible = reference.x[symbol]?.now?.covered === true;
    const six = eligible ? reference.g.six.rows[symbol] : null,
      strict = eligible ? reference.g.strict.rows[symbol] : null,
      broad = eligible ? reference.g.broad.rows[symbol] : null,
      matched = eligible ? reference.g.match.rows[symbol] : null;
    rows.push({
      symbol,
      price: latest.close,
      priceDate: day,
      base,
      published,
      cases: model?.cases ?? null,
      methods: model?.methods ?? [],
      status: model?.status ?? null,
      family: model?.family ?? null,
      archivedBase: reference.x[symbol].now?.base ?? null,
      referenceSix: six?.ref ?? null,
      referenceStrict: strict?.ref ?? null,
      referenceBroad: broad?.ref ?? null,
      referenceMatched: matched?.ref ?? null,
      sourceCount: six?.count ?? null,
      gapBroad: base && broad ? 100 * Math.abs(base / broad.ref - 1) : null,
      gapMatched:
        base && matched ? 100 * Math.abs(base / matched.ref - 1) : null,
      gapSix: base && six ? 100 * Math.abs(base / six.ref - 1) : null,
      gapStrict: base && strict ? 100 * Math.abs(base / strict.ref - 1) : null,
    });
  } catch (e) {
    rows.push({ symbol, error: String(e?.stack ?? e).slice(0, 500) });
  }
}
const median = (values) => {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b);
  return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null;
};
const summary = {
  requested: rows.length,
  success: rows.filter((r) => !r.error).length,
  sixCount: rows.filter((r) => r.gapSix != null).length,
  sixMedian: median(rows.map((r) => r.gapSix)),
  strictCount: rows.filter((r) => r.gapStrict != null).length,
  strictMedian: median(rows.map((r) => r.gapStrict)),
  broadCount: rows.filter((r) => r.gapBroad != null).length,
  broadMedian: median(rows.map((r) => r.gapBroad)),
  matchedCount: rows.filter((r) => r.gapMatched != null).length,
  matchedMedian: median(rows.map((r) => r.gapMatched)),
  unvalued: rows.filter((r) => !r.error && !r.base).map((r) => r.symbol),
  errors: rows.filter((r) => r.error),
};
fs.writeFileSync(
  outputPath,
  JSON.stringify(
    {
      asOf,
      day,
      model: baselineFlag === "--baseline" ? "R87.0" : "R87.1",
      summary,
      rows,
    },
    null,
    2,
  ) + "\n",
);
if (process.env.R871_NORMALIZED_OUT)
  fs.writeFileSync(
    process.env.R871_NORMALIZED_OUT,
    JSON.stringify(normalizedResearch),
  );
console.log(summary);
