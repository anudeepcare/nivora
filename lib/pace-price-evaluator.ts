import type { Candle } from "./types";
import { cycleReading } from "./accumulation-policy-v5.ts";
import { prepareTrendReading } from "./accumulation-policy-v3.ts";
import { classifyPace, preparePaceFeatures } from "./pace-classifier.ts";
import { classifyPaceV7, paceV7Signal } from "./pace-classifier-v7.ts";
/** Re-evaluate a hypothetical latest close with every historical input fixed. */
export function makePacePriceEvaluator(
  rows: Candle[],
  calibrated: boolean | "monthly-v7",
) {
  const monthly = new Map<string, Candle>();
  for (const bar of rows) monthly.set(bar.time.slice(0, 7), bar);
  const prior = [...monthly.values()].slice(0, -1).slice(-24),
    last = rows.at(-1);
  const trendAt = prepareTrendReading(prior);
  const at = calibrated ? preparePaceFeatures(rows) : null;
  return (price: number): number | null => {
    if (!last || !Number.isFinite(price) || price <= 0) return null;
    const bar = {
      ...last,
      close: price,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
    };
    const rule = cycleReading(prior, bar, trendAt(bar));
    if (!rule) return null;
    if (!calibrated || (calibrated !== "monthly-v7" && rule.multiplier === 0))
      return rule.multiplier;
    const features = at?.(price, rule.z, rule.deviation / 100);
    if (!features) return null;
    if (calibrated === "monthly-v7") {
      const label = classifyPaceV7(features);
      return label == null ? null : paceV7Signal(label).multiplier;
    }
    return classifyPace(features);
  };
}
