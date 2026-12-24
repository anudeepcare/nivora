import { atlasV2 } from "./atlas-value-v2.ts";
import { targetsEstimates } from "./targets-estimates.ts";
import { scenarioResearchInput } from "./scenario-reference.ts";
import { priceRiskScenarios } from "./price-risk-scenarios.ts";
import type { Research } from "./types.ts";

type Triple = [number, number, number];
export type ScenarioDisplay = {
  basis: "atlas" | "earnings-sensitivity" | "historical-risk" | "unavailable";
  values: Triple | null;
  reference: number | null;
  date: string | null;
  label: string;
  detail: string;
};
function triple(values: number[]): Triple | null {
  return values.length === 3 &&
    values.every((n) => Number.isFinite(n) && n > 0) &&
    values[0] <= values[1] &&
    values[1] <= values[2]
    ? [values[0], values[1], values[2]]
    : null;
}

/** One presentation contract. A fallback cannot become Atlas fair value or change Pace. */
export function equityScenarioDisplay(
  r: Research,
  m = atlasV2(r),
): ScenarioDisplay {
  if (m.cases) {
    return {
      basis: "atlas",
      values: m.cases,
      reference: m.price,
      date: m.priceDate,
      label: "Present-value scenarios",
      detail: m.primaryMethod ?? "Atlas model",
    };
  }
  const forecast = targetsEstimates(r).forecast;
  if (
    forecast.available &&
    forecast.basis === "earnings" &&
    forecast.multipleSource === "reported-compatible"
  ) {
    const values = triple(forecast.cases.map((c) => c.target));
    const comparison = scenarioResearchInput(r).quote;
    if (values)
      return {
        basis: "earnings-sensitivity",
        values,
        reference: comparison.price,
        date: comparison.asOf,
        label: "Conditional earnings scenarios",
        detail:
          "Fiscal year ending " +
          forecast.end +
          " · EPS estimates × reported multiple; future price sensitivity, not fair value.",
      };
  }
  const risk = priceRiskScenarios(r);
  if (risk.available) {
    const values = triple(risk.cases.map((c) => c.target));
    if (values)
      return {
        basis: "historical-risk",
        values,
        reference: risk.reference,
        date: risk.referenceDate,
        label: "Historical price-risk scenarios",
        detail:
          risk.horizon +
          " sessions · 10th / 50th / 90th percentiles of past returns; not targets or fair value.",
      };
  }
  return {
    basis: "unavailable",
    values: null,
    reference: m.price,
    date: m.priceDate,
    label: "Scenarios unavailable",
    detail:
      m.reasons[0] ??
      (risk.available ? "Model inputs need review." : risk.reason),
  };
}
