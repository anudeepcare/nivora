import { atlasNeedsReview, outsideAtlasRange } from "./atlas-publication.ts";
import { analystBand } from "./equity-scenario-display.ts";
import { conditionalProjection } from "./scenario-projection.ts";
import type { Research } from "./types";
import type { aurynDecision } from "./auryn-decision.ts";
import { scenarioHeadline } from "./scenario-headline.ts";

export type ScenarioCases = {
  bear: number;
  base: number;
  bull: number;
  source: string;
  kind: "model" | "analyst" | "history";
};
export {
  REVENUE_MODEL_LIMITS,
  extremeRevenueModel,
} from "./scenario-projection.ts";
/** The one bear / base / bull set for a stock, used wherever cases are shown so that
 * every panel agrees: a qualifying model first, then the named non-model headline. */
export function scenarioCases(
  r: Research,
  d: ReturnType<typeof aurynDecision>,
  options: { fundamentalsOnly?: boolean } = {},
): ScenarioCases | null {
  if (r.company.assetType !== "stock") return null;
  // The decision engine has already qualified this model against business,
  // currency, consecutive cash-flow history and dilution safeguards. Keep the
  // headline on the same valuation rather than replacing it with market multiples.
  const price =
    d.valuation?.referencePrice ?? d.atlas?.price ?? d.reference?.price;
  const review =
    d.valuation && price && price > 0
      ? outsideAtlasRange(d.valuation.base, price)
      : atlasNeedsReview(d.atlas);
  const valuation = review ? null : d.valuation;
  const validValuation =
    valuation &&
    [valuation.bear, valuation.base, valuation.bull].every(
      (value) => Number.isFinite(value) && value > 0,
    ) &&
    valuation.bear <= valuation.base &&
    valuation.base <= valuation.bull;
  const valuationCases: ScenarioCases | null = validValuation
    ? {
        bear: valuation.bear,
        base: valuation.base,
        bull: valuation.bull,
        source: valuation.label,
        kind: "model",
      }
    : null;
  if (valuationCases) return valuationCases;
  if (options.fundamentalsOnly) return null;
  const targets = analystBand(r);
  if (targets?.values) {
    const [bear, base, bull] = targets.values;
    return { bear, base, bull, source: targets.label, kind: "analyst" };
  }
  const projection = review ? null : conditionalProjection(r);
  if (projection) {
    const [bear, base, bull] = projection.cases.map((c) => c.target);
    return {
      bear,
      base,
      bull,
      source:
        projection.basis === "revenue"
          ? "Conditional revenue sensitivity"
          : projection.multipleSource === "price-implied"
            ? "Price-anchored earnings sensitivity"
            : "AURYN earnings model",
      kind: "model",
    };
  }
  if (!Array.isArray(r.history) || !Array.isArray(r.facts)) return null;
  const h = scenarioHeadline(r);
  return h
    ? {
        bear: h.bear,
        base: h.base,
        bull: h.bull,
        source: h.eyebrow,
        kind: h.source === "history" ? "history" : "analyst",
      }
    : null;
}
