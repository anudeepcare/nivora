import { scenarioResearchInput } from "./scenario-reference.ts";
import type { Research } from "./types";
import { selectPriceReference } from "./price-reference.ts";
import { researchOutlook, type Outlook } from "./outlook.ts";
/** Shared default and explicitly selected fiscal-period projection, not an admission override. */
export function selectedScenarioProjection(
  input: Research,
  hasValuation: boolean,
  fiscalEnd?: string,
  calculate: typeof researchOutlook = researchOutlook,
): Outlook {
  const ordinary = calculate(input, {
    fiscalEnd: fiscalEnd || undefined,
  });
  return ordinary.available || (hasValuation && !fiscalEnd)
    ? ordinary
    : calculate(input, {
        fiscalEnd: fiscalEnd || undefined,
        priceAnchored: true,
      });
}

/** Publication policy only. Never change the calculated outcome to fit it. */
const automaticPriceRatio = 3;
export const REVENUE_MODEL_LIMITS = {
  multiple: 20,
  priceRatio: automaticPriceRatio,
} as const;
/** A trailing EV/revenue multiple applied to a much larger forecast is not a usable case. */
export function extremeRevenueModel(
  o: Extract<Outlook, { available: true }>,
  price: number | null | undefined,
) {
  return (
    o.basis === "revenue" &&
    (o.cases[1].multiple > REVENUE_MODEL_LIMITS.multiple ||
      (price != null &&
        price > 0 &&
        o.cases[1].target > REVENUE_MODEL_LIMITS.priceRatio * price))
  );
}

/** Applying a near-term P/E to distant or rebounding EPS can magnify
 * a small denominator. Apply the same base-price test as EV/revenue. */
export function extremeProjection(
  o: Extract<Outlook, { available: true }>,
  price: number | null | undefined,
) {
  return o.basis === "revenue"
    ? extremeRevenueModel(o, price)
    : price != null &&
        price > 0 &&
        o.cases[1].target > automaticPriceRatio * price;
}
/** Conditional outcomes are display-only. They cannot supply an independent
 * fair value, alter Pace, or be substituted for a different fiscal period. */
export function conditionalProjection(r: Research, fiscalEnd?: string) {
  if (r.company.assetType !== "stock" || !r.evidence?.estimates?.length)
    return null;
  const source = { ...r, history: r.history ?? [], facts: r.facts ?? [] };
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt);
  if (!selectPriceReference(source, now)) return null;
  const input = scenarioResearchInput(source);
  const forecast = selectedScenarioProjection(input, false, fiscalEnd);
  if (!forecast.available || (fiscalEnd && forecast.end !== fiscalEnd))
    return null;
  if (
    Date.parse(forecast.asOf) > now ||
    forecast.cases.length !== 3 ||
    (extremeProjection(forecast, input.quote.price) &&
      (!fiscalEnd || forecast.basis === "revenue"))
  )
    return null;
  const values = forecast.cases.map((c) => c.target);
  if (
    !values.every((n) => Number.isFinite(n) && n >= 0) ||
    values[1] <= 0 ||
    values[0] >= values[2] ||
    values[0] > values[1] ||
    values[1] > values[2]
  )
    return null;
  return forecast;
}
