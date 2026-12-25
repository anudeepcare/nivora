import { atlasNeedsReview, publishedAtlas } from "./atlas-publication.ts";
import { analystBand } from "./equity-scenario-display.ts";
import { conditionalProjection } from "./scenario-projection.ts";
import { currentPace } from "./current-pace.ts";
import { scenarioHeadline } from "./scenario-headline.ts";
import { consensusOutlook } from "./outlook.ts";
import { aurynDecision } from "./auryn-decision.ts";
import type { Research } from "./types";
import { adaptiveSettledBars } from "./accumulation-policy-v3.ts";
import { earningsCalendar } from "./earnings-calendar.ts";
import { researchBrief } from "./research-brief.ts";
import { closingWindow, settledResearch } from "./price-reference.ts";
import { quoteHealth } from "./quote-health.ts";
export type AtlasTarget =
  | "Snapshot"
  | "Financials"
  | "Analysts"
  | "Valuation"
  | "Technicals"
  | "Thesis"
  | "News"
  | "Advanced"
  | "Pace"
  | "Options";
export type AtlasSignal = {
  label: string;
  value: number | null;
  valueLabel?: string;
  unit: "percent" | "money" | "number" | "count";
  detail: string;
  target: AtlasTarget;
  score: null;
  metricLabel?: string;
};
const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
export function referenceAtlas(
  research: Research,
  asOf = Date.parse(research.retrievedAt),
  fiscalEnd?: string,
) {
  return datedAtlas(atlasEvidence(research, fiscalEnd), asOf);
}

export function atlasEvidence(research: Research, fiscalEnd?: string) {
  research = settledResearch(research);
  const brief = researchBrief(research);
  const catalyst = earningsCalendar(research, Date.parse(research.retrievedAt));
  const holders = (research.evidence?.holders ?? []).filter(
    (row) => row.name && Number.isFinite(Date.parse(row.date)),
  );
  const observedAt = research.priceObservedAt ?? research.retrievedAt;
  const riskBars = closingWindow(
    adaptiveSettledBars(
      research.history,
      observedAt,
      research.company.assetType === "crypto" ? "crypto" : "us-equity",
    ),
  );
  const peak =
    riskBars.length >= 20
      ? Math.max(...riskBars.map((bar) => bar.close))
      : null;
  const drawdown =
    peak && peak > 0 ? (riskBars.at(-1)!.close / peak - 1) * 100 : null;
  const ownershipDate = research.evidence?.updatedAt;
  const ownershipAt = Date.parse(ownershipDate ?? "");
  const institutions =
    Number.isFinite(ownershipAt) && ownershipAt <= Date.parse(observedAt)
      ? finite(research.evidence?.ownership?.institutions)
      : null;
  const decision = aurynDecision(research, { now: Date.parse(observedAt) });
  const model = publishedAtlas(decision.atlas);
  const hasBand =
    !model.cases && !research.company.foreignListing && !!analystBand(research);
  const tones = ["orange", "cyan", "violet"];
  const projection =
    (!model.cases && !hasBand && !atlasNeedsReview(decision.atlas)) || fiscalEnd
      ? conditionalProjection(research, fiscalEnd)
      : null;
  const cases = projection
    ? projection.cases.map((c, index) => ({
        label: c.name,
        value: c.target,
        annual: c.annual,
        tone: tones[index],
      }))
    : model.cases
      ? model.cases.map((value, index) => ({
          label: ["Bear", "Base", "Bull"][index],
          value,
          annual: null,
          tone: tones[index],
        }))
      : [];
  // Mirror Scenarios' existing historical fallback without passing it off as
  // a model. Published targets are a separate reference, never model inputs.
  const fallback =
    !cases.length &&
    research.company.assetType === "stock" &&
    typeof research.quote.currency === "string" &&
    /^[A-Z]{3}$/.test(research.quote.currency) &&
    research.company.currency === research.quote.currency
      ? scenarioHeadline(research)
      : null;
  const analyst = !cases.length && hasBand ? consensusOutlook(research) : null;
  const referenceRange =
    !analyst &&
    fallback?.source === "history" &&
    [fallback.bear, fallback.base, fallback.bull].every(
      (value) => Number.isFinite(value) && value > 0,
    )
      ? {
          source: "history" as const,
          title: fallback.horizon
            ? `${fallback.eyebrow} · ${fallback.horizon}`
            : fallback.eyebrow,
          note: "Same price-risk range as Scenarios. Not a valuation or forecast.",
          values: [fallback.bear, fallback.base, fallback.bull],
          labels: ["Lower", "Reference", "Upper"],
          asOf: fallback.referenceAsOf ?? null,
          currency: research.quote.currency,
        }
      : analyst?.low != null && analyst.high != null
        ? {
            source: "analyst" as const,
            title: "Published analyst targets",
            note: "From the research snapshot. Analyst opinion, not AURYN fair value.",
            values: [analyst.low, analyst.target, analyst.high],
            labels: ["Low target", "Consensus", "High target"],
            asOf: analyst.asOf,
            currency: research.quote.currency,
          }
        : null;
  const outcome = projection
    ? {
        currency: projection.currency,
        method:
          projection.basis === "revenue"
            ? "Conditional revenue sensitivity"
            : projection.multipleSource === "price-implied"
              ? "Price-anchored earnings sensitivity"
              : "Conditional earnings sensitivity",
        caveat:
          projection.caveat +
          " These fiscal scenarios do not establish present value.",
        asOf: projection.asOf,
        end: projection.end,
      }
    : {
        currency: model.currency,
        method: model.cases ? "Atlas present value" : "Model range unavailable",
        caveat: model.cases
          ? model.methods.map((m) => m.inputs).join(" ")
          : (model.reasons[0] ?? "Qualified model inputs are missing."),
        asOf: model.priceDate,
        end: null,
      };
  const signals: AtlasSignal[] = [
    {
      label: "Business",
      value: finite(brief.businessNumbers.revenueGrowth),
      unit: "percent",
      detail: brief.business.reason,
      target: "Financials",
      score: null,
    },
    {
      label: "Value",
      value: model.cases?.[1] ?? null,
      unit: "money",
      detail:
        model.status +
        " · " +
        (model.reasons[0] ?? "Conditional present-value calculation."),
      target: "Valuation",
      score: null,
    },
    {
      label: "Momentum",
      value: finite(brief.timing.rsi),
      unit: "number",
      detail:
        brief.timing.rsi == null
          ? "Completed price history is needed for RSI."
          : `RSI 14 · ${brief.timing.trend}. This is a price indicator, not a forecast.`,
      target: "Technicals",
      score: null,
    },
    {
      label: "Catalysts",
      value: null,
      valueLabel: catalyst.next?.date,
      unit: "count",
      detail: catalyst.next
        ? `Next scheduled earnings ${catalyst.next.date}; date may change. Calendar evidence updated ${catalyst.updatedAt}.`
        : catalyst.status,
      target: "News",
      score: null,
    },
    {
      label: "Ownership",
      metricLabel: "INSTITUTIONAL %",
      value: institutions != null && institutions >= 0 ? institutions : null,
      unit: "percent",
      detail:
        institutions != null && institutions >= 0
          ? `Reported institutional ownership; evidence updated ${ownershipDate}. Snapshot, not ownership trend or conviction. Reporting periods may differ; ownership can exceed 100%.`
          : holders.length
            ? `${holders.length} dated holder records are available, but an aggregate institutional percentage is not supplied. Counts are not a directional signal.`
            : "A dated aggregate institutional ownership percentage is unavailable. Open Ownership for supplied filing evidence.",
      target: "Thesis",
      score: null,
    },
    {
      label: "Risk",
      metricLabel: "DRAWDOWN",
      value: drawdown,
      unit: "percent",
      detail:
        drawdown == null
          ? "At least 20 completed observations are needed for drawdown. " +
            brief.risk
          : `Latest settled close below the highest close in ${riskBars.length} supplied sessions, ${riskBars[0].time} to ${riskBars.at(-1)!.time}. Not maximum historical drawdown or a loss forecast.`,
      target: "Advanced",
      score: null,
    },
  ];
  if (research.company.assetType === "crypto") {
    const move = (sessions: number): AtlasSignal => {
      const from = riskBars.at(-sessions - 1),
        to = riskBars.at(-1);
      return {
        label: sessions + " sessions",
        metricLabel: sessions + " SESSIONS",
        unit: "percent",
        target: "Technicals",
        score: null,
        value:
          from && to && from.close > 0
            ? finite((to.close / from.close - 1) * 100)
            : null,
        detail:
          from && to
            ? "Settled close change from " + from.time + " to " + to.time + "."
            : "Needs " + (sessions + 1) + " settled closes.",
      };
    };
    signals.splice(0, 6, move(30), move(7), signals[2], move(90), move(180), {
      ...signals[5],
      target: "Technicals",
    });
  }
  return {
    brief,
    actionLabels: decision.actionLabels,
    // Keep the quote's session and source so a reopened PWA can recheck
    // freshness without rerunning the valuation or historical classifiers.
    decisionQuote:
      decision.reference?.basis === "quote" ? research.quote : undefined,
    priceDependent: ["Buy", "Watch", "Wait"].includes(decision.actions.entry),
    entryReason: decision.entryReason,
    eligiblePace: decision.pace.eligibleLevel,
    context: decision.context,
    targetComparison:
      decision.context &&
      !research.company.foreignListing &&
      /^[A-Z]{3}$/.test(research.quote.currency)
        ? consensusOutlook(research)
        : null,
    signals,
    cases,
    reference: decision.reference,
    referenceRange,
    horizon: projection?.years ?? null,
    model,
    outcome,
  };
}
export function datedAtlas(
  evidence: ReturnType<typeof atlasEvidence>,
  asOf: number,
) {
  const { brief } = evidence;
  const current = currentPace(brief.accumulation, asOf);
  const reading = current.provisional
    ? brief.accumulation.forming
    : brief.accumulation;
  const multiplier = current.level;
  const completed =
    current.historicalLevel !== null &&
    Date.parse(current.historicalDate ?? "") <= asOf;
  const { model, decisionQuote } = evidence;
  const closeAge = asOf - Date.parse(model.priceDate ?? "");
  // Match selectPriceReference's four-day decision window. The dated model
  // itself can remain inspectable after that window closes.
  const recentClose =
    model.priceBasis === "settled-close" &&
    model.price != null &&
    model.priceDate &&
    closeAge >= 0 &&
    closeAge <= 4 * 86400000
      ? {
          basis: "settled-close" as const,
          asOf: model.priceDate,
          price: model.price,
          currency: model.currency,
        }
      : null;
  const reference =
    Number.isFinite(asOf) &&
    decisionQuote &&
    !quoteHealth(decisionQuote, asOf)?.stale
      ? evidence.reference
      : recentClose;
  const paused =
    evidence.priceDependent &&
    (!reference || current.eligibleLevel !== evidence.eligiblePace);
  return {
    ...evidence,
    reference,
    eligiblePace: current.eligibleLevel,
    ...(paused
      ? {
          actionLabels: { entry: "Review", holding: "Review" },
          entryReason: "Current price required",
          context: null,
          targetComparison: null,
        }
      : {}),
    pace:
      multiplier !== null &&
      Number.isInteger(multiplier) &&
      multiplier >= 0 &&
      multiplier <= 4
        ? multiplier
        : null,
    hasCompleted: completed,
    paceState:
      multiplier === null
        ? "unavailable"
        : current.provisional
          ? "forming"
          : "confirmed",
    paceDate: current.date,
    paceReason:
      multiplier === null && completed
        ? "No recent reading is available. The previous close is shown for context."
        : reading?.reason,
  };
}

/** Presentation precision only; original model horizon remains unchanged. */
export function atlasHorizonLabel(years: number | null | undefined): string {
  if (years == null || !Number.isFinite(years) || years <= 0) return "";
  const label = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
  }).format(years);
  return `${label} ${label === "1" ? "year" : "years"}`;
}
