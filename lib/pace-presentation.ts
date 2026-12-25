import type { DecisionAction } from "./auryn-decision";

export const PACE_LEVELS = [
  "Paused",
  "Watch zone",
  "Initial zone",
  "Deeper zone",
  "Deep zone",
] as const;
export const PACE_DESCRIPTIONS = [
  "Price-extension pause. Pause new buying and reassess; this is not a sell signal.",
  "No accumulation zone established. Watch for a new entry; hold if already owned and the business remains supported.",
  "Initial accumulation zone. Start or add small if the business qualifies, within your cash budget and position limit.",
  "Deeper accumulation zone. Buy or add gradually if the business qualifies, within your cash budget and position limit.",
  "Deepest qualifying price zone. Consider a larger part of your planned accumulation only if the business qualifies, within your cash budget and position limit.",
] as const;
export const PACE_EXPLANATION =
  "P means Pace — AURYN’s accumulation-zone scale. P0 pauses buying; P1 watches; P2 starts small; P3 builds gradually; P4 supports deeper planned accumulation when the business qualifies. Levels describe price conditions relative to history, not purchase multiples, business quality, fair value or expected returns. Business risks can block buying at any level.";
export function paceLevel(value: number | null | undefined): number | null {
  return value != null && Number.isInteger(value) && value >= 0 && value <= 4
    ? value
    : null;
}
export function paceCode(value: number | null | undefined): string {
  const level = paceLevel(value);
  return level == null ? "Pending" : `P${level}`;
}
export function contributionGuide(
  action: DecisionAction,
  level: number | null | undefined,
) {
  const rawLevel = paceLevel(level);
  const permitted = action === "Buy" || action === "Add";
  const multiple =
    permitted && rawLevel != null && rawLevel >= 2
      ? rawLevel === 2
        ? 1
        : rawLevel === 3
          ? 2
          : 4
      : 0;
  if (multiple === 0) {
    if (permitted && rawLevel === 1)
      return {
        multiple: 0,
        label: "Trend entry",
        meaning:
          "P1 sets no contribution amount. Stay within your budget and position limit.",
      } as const;
    if (permitted && rawLevel === null)
      return {
        multiple: 0,
        label: "No Pace amount",
        meaning:
          "Position size depends on your budget until monthly history is available.",
      } as const;
    const gatedZone = action === "Review" && rawLevel != null;
    const label =
      rawLevel === 0
        ? "0× · price pause"
        : ["Reduce", "Sell", "Avoid"].includes(action)
          ? "Additions blocked"
          : gatedZone
            ? `${paceCode(rawLevel)} zone · business gate`
            : action === "Review"
              ? rawLevel == null
                ? "Business evidence pending"
                : `${paceCode(rawLevel)} zone · business gate`
              : action === "Watch" && rawLevel === 1
                ? "P1 watch zone"
                : rawLevel != null
                  ? `${paceCode(rawLevel)} zone · entry pending`
                  : "Entry conditions pending";
    const meaning =
      rawLevel === 0
        ? "P0 is a price-extension pause. New buyer: pause; existing holder: this is not a sell signal."
        : ["Reduce", "Sell", "Avoid"].includes(action)
          ? "A risk action takes priority over the price zone. Do not add until the holding case is reviewed."
          : gatedZone
            ? `A ${paceCode(rawLevel)} price zone is visible. Complete the stated business and data checks before assigning a contribution; the zone does not override them.`
            : action === "Review"
              ? "A price zone may be visible, but the business or data checks have not qualified a contribution."
              : rawLevel === 1
                ? "P1 is a watch zone. No contribution multiple is assigned yet; existing holders can hold only while the business case remains supported."
                : "The price zone is visible, but this assessment does not qualify a contribution. Existing holders should follow the separate holding guidance.";
    return { multiple: 0, label, meaning } as const;
  }
  if (multiple === 1)
    return {
      multiple: 1,
      label: "1× your planned contribution",
      meaning: "Start with your normal planned amount.",
    } as const;
  if (multiple === 2)
    return {
      multiple: 2,
      label: "2× your planned contribution",
      meaning: "Twice your normal planned amount.",
    } as const;
  return {
    multiple: 4,
    label: "Up to 4× your planned contribution",
    meaning: "A maximum guide, only within your budget and position limit.",
  } as const;
}
type Reading = {
  multiplier?: number | null;
  date?: string | null;
  month?: string | null;
  reason?: string | null;
};
/** Choose the latest available display reading without masking its state. */
export function dcaDisplay(input: {
  confirmed?: Reading | null;
  forming?: Reading | null;
}) {
  const reading = input.forming ?? input.confirmed ?? null;
  return {
    reading,
    period: input.forming
      ? "Current month · provisional"
      : input.confirmed
        ? `${input.confirmed.month ?? ""} · closing history`
        : "View coverage",
  } as const;
}
/** Keep period identity: a forming P4 and a completed P2 are different observations. */
export function pacePeriods(
  input: Reading & { forming?: Reading | null },
  weekly = false,
) {
  return (
    [
      {
        key: "forming",
        label: `Current ${weekly ? "week" : "month"} · forming`,
        value: input.forming,
      },
      {
        key: "confirmed",
        label: `Previous ${weekly ? "week" : "month"} closing zone`,
        value: input,
      },
    ] as const
  ).map(({ key, label, value }) => ({
    key,
    label,
    code: paceCode(value?.multiplier),
    level: paceLevel(value?.multiplier),
    name:
      paceLevel(value?.multiplier) == null
        ? null
        : PACE_LEVELS[value!.multiplier!],
    date: value?.date ?? null,
    month: value?.month ?? null,
    reason: value?.reason ?? null,
  }));
}
export function pacePresentation(
  action: DecisionAction,
  multiplier: number | null | undefined,
  eligible: number | null | undefined = multiplier,
) {
  const rawLevel = paceLevel(multiplier);
  const candidate = paceLevel(eligible);
  const eligibleLevel =
    rawLevel == null || candidate == null
      ? null
      : Math.min(rawLevel, candidate);
  const blocked = ["Reduce", "Sell", "Avoid"].includes(action);
  const permitted = action === "Buy" || action === "Add";
  const gatedReview = action === "Review" && rawLevel != null;
  const status = blocked
    ? "paused"
    : action === "Hold"
      ? "maintain"
      : permitted
        ? "active"
        : "context";
  const label = blocked
    ? "Additions paused"
    : action === "Hold"
      ? "Maintain position"
      : !permitted
        ? gatedReview
          ? `${paceCode(rawLevel)} business gate`
          : "Price context"
        : eligibleLevel == null
          ? "Building history"
          : eligibleLevel === 1
            ? "Trend entry"
            : PACE_LEVELS[eligibleLevel];
  const detail = blocked
    ? `The AURYN View is ${action}. Review the business risk before adding; the price-only reading does not override it.`
    : action === "Hold"
      ? rawLevel === 0
        ? PACE_DESCRIPTIONS[0]
        : rawLevel != null && rawLevel >= 2
          ? "A deeper price zone is visible. Check the decision reason before adding."
          : PACE_DESCRIPTIONS[1]
      : action === "Review"
        ? gatedReview
          ? `A ${paceCode(rawLevel)} price zone is visible. Review the stated business or data checks before adding; the zone does not establish business quality on its own.`
          : "Review the stated business or data checks before adding. A price reading alone cannot complete the assessment or establish business quality."
        : !permitted
          ? "Entry conditions are not yet met. This reading explains the price setup; it is not an instruction to add."
          : eligibleLevel == null
            ? "The business and price case align; a contribution level needs enough completed price history."
            : eligibleLevel === 0
              ? "The price policy pauses scheduled contributions. P0 is not a sell signal."
              : eligibleLevel === 1
                ? "Positive trend entry only. Stay within the existing position limit and budget."
                : PACE_DESCRIPTIONS[eligibleLevel];
  const effectiveCode =
    permitted && eligibleLevel != null && eligibleLevel > 0
      ? paceCode(eligibleLevel)
      : null;
  const actionLabel = permitted
    ? eligibleLevel === 0
      ? "Pause new contributions"
      : eligibleLevel === 1
        ? `${action} · trend`
        : eligibleLevel === 2
          ? `${action} small`
          : eligibleLevel === 4
            ? `${action} in stages`
            : `${action} gradually`
    : action === "Hold"
      ? rawLevel === 0
        ? "Hold · pause additions"
        : "Hold"
      : action === "Wait"
        ? "Wait before buying"
        : gatedReview
          ? "Review business"
          : action;
  return {
    action,
    actionLabel,
    eligibleLevel,
    effectiveCode,
    rawLevel,
    code: paceCode(rawLevel),
    label,
    status,
    permitted,
    detail,
    explanation: PACE_EXPLANATION,
  };
}
