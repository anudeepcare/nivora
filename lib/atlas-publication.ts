import type { atlasV2 } from "./atlas-value-v2.ts";

type Atlas = ReturnType<typeof atlasV2>;

// The existing Atlas sensitivity limits are a publication guard, not a
// constraint on intrinsic value. Keep the calculation for inspection.
export function outsideAtlasRange(base: number, price: number) {
  return base / price > 2.5 || base / price < 0.25;
}

export function atlasNeedsReview(model?: Pick<Atlas, "cases" | "price">) {
  return !!(
    model?.cases &&
    model.price != null &&
    model.price > 0 &&
    outsideAtlasRange(model.cases[1], model.price)
  );
}
export const reviewReason =
  "The Atlas base falls outside 0.25× to 2.5× the reference price. Check earnings, cash flow and share adjustments before relying on it.";

export function publishedAtlas(model: Atlas): Atlas {
  return atlasNeedsReview(model)
    ? {
        ...model,
        cases: null,
        upside: null,
        reasons: [reviewReason, ...model.reasons],
      }
    : model;
}
