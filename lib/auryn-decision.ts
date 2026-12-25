import { atlasNeedsReview } from "./atlas-publication.ts";
import { currentPace } from "./current-pace.ts";
import { pacePresentation } from "./pace-presentation.ts";
import type { Research } from "./types";
import { evidenceOdds } from "./evidence-odds.ts";
import { latestFinancialEvidence, perspective } from "./analysis.ts";
import { researchBrief } from "./research-brief.ts";

import { financingContext, metricEvidence } from "./research-integrity.ts";
import { comparableGrowth } from "./research-summary.ts";
import { atlasV2 } from "./atlas-value-v2.ts";
import { selectPriceReference, settledResearch } from "./price-reference.ts";
import { amount, percent } from "./format.ts";

export type DecisionAction =
  | "Buy"
  | "Add"
  | "Hold"
  | "Reduce"
  | "Sell"
  | "Wait"
  | "Watch"
  | "Review"
  | "Avoid";
export type DecisionInput = {
  /** A computed but unreliable valuation cannot affirm an entry. */
  sensitiveValuation?: boolean;
  awaitingFirstClose?: boolean;
  ownsPosition: boolean;
  growthEligible?: boolean;
  growthCandidate?: boolean;
  confirmedPace?: number | null;
  priceUsable: boolean;
  financialsUsable: boolean;
  business: "strong" | "developing" | "weak" | "missing";
  value: "attractive" | "fair" | "expensive" | "unassessed";
  extended: boolean;
  distress: boolean;
  deterioration: boolean;
  operatingBurn?: boolean;
  insolvency: boolean;
  /** Measured-record state (lib/evidence-odds.ts). Absent leaves the price-zone rules unchanged. */
  record?: {
    business: "pass" | "mixed" | "fail";
    uptrend: boolean;
    deepFall: boolean;
  } | null;
};
/** Funding pressure requires operating liquidity evidence, not expansion capex alone. */
export function fundingRisk(x: {
  applicable: boolean;
  operatingCashFlow: number | null | undefined;
  freeCashFlow: number | null | undefined;
  interestCoverage: number | null | undefined;
  netDebt: number | null | undefined;
  operatingRunway: number | null | undefined;
  cash: number | null | undefined;
}) {
  const finite = (n: number | null | undefined): n is number =>
    n != null && Number.isFinite(n);
  const operatingBurn =
    x.applicable && finite(x.operatingCashFlow) && x.operatingCashFlow < 0;
  const shortRunway =
    operatingBurn &&
    finite(x.operatingRunway) &&
    x.operatingRunway >= 0 &&
    x.operatingRunway < 12;
  const interestPressure =
    x.applicable &&
    finite(x.interestCoverage) &&
    x.interestCoverage < 1 &&
    finite(x.netDebt) &&
    x.netDebt > 0 &&
    finite(x.freeCashFlow) &&
    x.freeCashFlow < 0;
  // Interest coverage is an accrual-profit warning. It is not proof that debt payments cannot be funded.
  const distress =
    shortRunway ||
    (operatingBurn && interestPressure && finite(x.cash) && x.cash <= 0);
  return { operatingBurn, shortRunway, interestPressure, distress };
}
/** Conservative funded-growth screen. These disclosed thresholds are heuristics, not backtested probabilities. */
export function fundedGrowthCase(x: {
  applicable: boolean;
  financialsUsable: boolean;
  growth: number | null | undefined;
  margin: number | null | undefined;
  priorMargin: number | null | undefined;
  cash: number | null | undefined;
  netDebt: number | null | undefined;
  operatingCashFlow: number | null | undefined;
  freeCashFlow: number | null | undefined;
  operatingRunway: number | null | undefined;
  investmentRunway: number | null | undefined;
  dilution: number | null | undefined;
}) {
  const finite = (v: number | null | undefined): v is number =>
    v != null && Number.isFinite(v);
  const checks = {
    comparableReports: x.applicable && x.financialsUsable,
    growth: finite(x.growth) && x.growth >= 20,
    marginProgress:
      finite(x.margin) &&
      finite(x.priorMargin) &&
      x.margin - x.priorMargin >= 5,
    netCash:
      finite(x.cash) && x.cash > 0 && finite(x.netDebt) && x.netDebt <= 0,
    dilution: finite(x.dilution) && x.dilution <= 10,
    operationsFunded:
      finite(x.operatingCashFlow) &&
      (x.operatingCashFlow >= 0 ||
        (finite(x.operatingRunway) && x.operatingRunway >= 24)),
    investmentFunded:
      finite(x.freeCashFlow) &&
      (x.freeCashFlow >= 0 ||
        (finite(x.investmentRunway) && x.investmentRunway >= 18)),
  };
  const descriptions: Record<keyof typeof checks, string> = {
    comparableReports: "Current, comparable reports without conflicting inputs",
    growth: "Revenue growth of at least 20%",
    marginProgress:
      "Operating margin improvement of at least 5 percentage points",
    netCash: "Positive cash and no net debt",
    dilution: "Reported diluted share growth of 10% or less",
    operationsFunded:
      "Nonnegative operating cash flow or at least 24 months of operating runway",
    investmentFunded:
      "Nonnegative cash after capex or at least 18 months of investment runway",
  };
  const requirements = (Object.keys(checks) as (keyof typeof checks)[]).map(
    (key) => ({ key, label: descriptions[key], met: checks[key] }),
  );
  return {
    eligible: Object.values(checks).every(Boolean),
    checks,
    requirements,
  };
}
/** Published screening policy. Thresholds are transparent heuristics, not fitted probabilities. */
export function assessDecision(x: DecisionInput): {
  action: DecisionAction;
  code:
    | "financials"
    | "insolvency"
    | "funding"
    | "deterioration"
    | "price"
    | "valuation"
    | "accumulation"
    | "history"
    | "pace"
    | "zone"
    | "entry"
    | "business"
    | "growthReview"
    | "record"
    | "trend"
    | "sensitivity"
    | "steady";
} {
  if (!x.financialsUsable) return { action: "Review", code: "financials" };
  if (x.insolvency)
    return { action: x.ownsPosition ? "Sell" : "Avoid", code: "insolvency" };
  if (x.distress || x.deterioration)
    return {
      action: x.ownsPosition ? "Reduce" : "Avoid",
      code: x.distress ? "funding" : "deterioration",
    };
  if (!x.priceUsable) return { action: "Review", code: "price" };
  const supported = x.business === "strong" || x.growthEligible === true;
  // Funding and solvency still take priority. Review never authorizes purchases.
  if (!supported && x.growthCandidate && x.record?.business === "fail")
    return { action: "Review", code: "growthReview" };
  // Evidence rules (verification/market-study-20261110): stocks losing money and
  // burning cash were higher a year later about 38% of the time whatever the price
  // zone; sound businesses did best in an uptrend and worst after a deep fall.
  if (!supported)
    return x.record?.business === "fail"
      ? {
          action:
            x.operatingBurn === true
              ? x.ownsPosition
                ? "Reduce"
                : "Avoid"
              : "Review",
          code: "record",
        }
      : { action: "Review", code: "business" };
  // A malformed zone must never fall through to the valuation-only entry rule.
  if (
    x.confirmedPace != null &&
    (!Number.isInteger(x.confirmedPace) ||
      x.confirmedPace < 0 ||
      x.confirmedPace > 4)
  )
    return { action: "Review", code: "history" };
  if (x.confirmedPace === 0)
    return { action: x.ownsPosition ? "Hold" : "Wait", code: "pace" };
  // The P1 trend exception cannot bypass the same drawdown that blocks P2.
  if (x.confirmedPace === 1 && x.record?.deepFall)
    return { action: x.ownsPosition ? "Hold" : "Wait", code: "steady" };
  if (
    x.confirmedPace === 1 &&
    x.record?.business === "pass" &&
    x.record.uptrend &&
    (x.value === "fair" || x.value === "attractive") &&
    !x.extended
  )
    return { action: x.ownsPosition ? "Add" : "Buy", code: "trend" };
  if (x.confirmedPace === 1)
    return { action: x.ownsPosition ? "Hold" : "Watch", code: "zone" };
  // A verified expensive Atlas result overrides the technical contribution zone.
  if (
    x.value === "expensive" &&
    x.confirmedPace != null &&
    x.confirmedPace >= 2
  )
    return { action: x.ownsPosition ? "Hold" : "Wait", code: "valuation" };
  // Review policy: a recovered trend can clear a deep drawdown only in
  // completed P3/P4 with affirmative valuation and business evidence.
  if (
    x.record?.deepFall &&
    (x.confirmedPace === 3 || x.confirmedPace === 4) &&
    x.record.business === "pass" &&
    x.record.uptrend &&
    !x.extended &&
    (x.value === "fair" || x.value === "attractive")
  )
    return { action: x.ownsPosition ? "Add" : "Buy", code: "trend" };
  if (
    x.record?.deepFall &&
    Number.isInteger(x.confirmedPace) &&
    x.confirmedPace! >= 2
  )
    return { action: x.ownsPosition ? "Hold" : "Wait", code: "steady" };
  if (x.confirmedPace == null && x.awaitingFirstClose)
    return { action: "Review", code: "history" };
  // A published sensitivity scenario is not independent support for an entry.
  if (x.sensitiveValuation && x.confirmedPace != null && x.confirmedPace >= 2)
    return { action: x.ownsPosition ? "Hold" : "Review", code: "sensitivity" };
  // Confirmed accumulation zones require a supported business.
  // Do not let forming readings, RSI or a conservative model rewrite this plan.
  if (
    Number.isInteger(x.confirmedPace) &&
    x.confirmedPace! >= 2 &&
    x.confirmedPace! <= 4
  )
    return { action: x.ownsPosition ? "Add" : "Buy", code: "accumulation" };
  if (x.value === "attractive" && !x.extended)
    return { action: x.ownsPosition ? "Add" : "Buy", code: "entry" };
  return {
    action: "Review",
    code: "history",
  };
}
export function evaluateDecision(x: DecisionInput): DecisionAction {
  return assessDecision(x).action;
}
export function annualizedReturn(
  target: number,
  price: number,
  years: number,
): number | null {
  if (
    ![target, price, years].every(Number.isFinite) ||
    target < 0 ||
    price <= 0 ||
    years <= 0
  )
    return null;
  const value = ((target / price) ** (1 / years) - 1) * 100;
  return Number.isFinite(value) ? value : null;
}
/** Levered cash-flow sensitivity; no enterprise-value/debt subtraction is mixed into equity cash flow. */
export function cashFlowValuation(x: {
  cashPerShare: number;
  growth: number;
  dilution: number;
}) {
  if (
    !Object.values(x).every(Number.isFinite) ||
    x.cashPerShare <= 0 ||
    x.growth <= -100 ||
    x.dilution < 0
  )
    return null;
  // A shrinking business must not be silently valued as flat growth.
  const growth = Math.min(10, x.growth);
  const presentValue = (
    startGrowth: number,
    discount: number,
    terminal: number,
  ) => {
    let cash = x.cashPerShare,
      pv = 0;
    for (let year = 1; year <= 10; year++) {
      const companyGrowth =
        startGrowth - ((startGrowth - terminal) * (year - 1)) / 9;
      cash *= (1 + companyGrowth / 100) / (1 + x.dilution / 100);
      pv += cash / (1 + discount / 100) ** year;
    }
    const perShareTerminal = (1 + terminal / 100) / (1 + x.dilution / 100) - 1;
    const terminalValue =
      (cash * (1 + perShareTerminal)) / (discount / 100 - perShareTerminal);
    const value = pv + terminalValue / (1 + discount / 100) ** 10;
    return Number.isFinite(value) && value > 0 ? value : null;
  };
  const bear = presentValue(Math.min(0, growth), 15, 1),
    base = presentValue(growth, 12, 2),
    bull = presentValue(Math.min(15, growth + 5), 10, 3);
  return bear != null &&
    base != null &&
    bull != null &&
    bear <= base &&
    base <= bull
    ? { bear, base, bull, growth, dilution: x.dilution }
    : null;
}
export type DecisionValuation = {
  basis: "cash-flow" | "earnings" | "sales" | "combined";
  label: string;
  bear: number;
  base: number;
  bull: number;
  years: number | null;
  annualReturn: number | null;
  downside: number;
  upside: number;
  entryPrice: number;
  assumptions: string;
  end: string | null;
  referencePrice?: number;
  referenceDate?: string;
};
export function aurynDecision(
  r: Research,
  options: { ownsPosition?: boolean; now?: number } = {},
) {
  const now = options.now ?? Date.now(),
    ownsPosition = options.ownsPosition ?? false;
  r = settledResearch(r);
  const reference = selectPriceReference(r, now);
  // Financial knowledge remains cut to its retrieval date. Price checks use wall-clock time.
  const { latest: p, prior: q } = latestFinancialEvidence(r),
    brief = researchBrief(r),
    funding = financingContext(r);
  const pace = currentPace(brief.accumulation, now);
  const comparable = p ? comparableGrowth(p, q) : null;
  // Avoid missing the 20% threshold due to binary rounding of 120 / 100.
  const growth =
    comparable != null && Math.abs(comparable - 20) < 1e-10 ? 20 : comparable;
  const family = brief.coverage.family;
  const specialist = [
    "financial",
    "insurance",
    "specialized-financial",
    "real-estate",
  ].includes(family);
  const bank = ["financial", "insurance", "specialized-financial"].includes(
    family,
  );
  const conflictMetrics = (
    bank
      ? ["revenue", "netIncome", "equity"]
      : [
          "revenue",
          "operatingIncome",
          "operatingCashFlow",
          "capex",
          "cash",
          "debt",
          "equity",
          "weightedShares",
        ]
  ) as (
    | "revenue"
    | "netIncome"
    | "equity"
    | "operatingIncome"
    | "operatingCashFlow"
    | "capex"
    | "cash"
    | "debt"
    | "weightedShares"
  )[];
  const priorMetrics = bank
    ? (["revenue", "equity"] as const)
    : ([
        "revenue",
        "operatingIncome",
        "weightedShares",
        "operatingCashFlow",
        "capex",
      ] as const);
  const conflicts = [
    ...(p
      ? conflictMetrics.filter(
          (metric) => metricEvidence(r, [metric]).status === "Conflicting",
        )
      : []),
    ...(q
      ? priorMetrics
          .filter(
            (metric) =>
              metricEvidence(r, [metric], false, "prior").status ===
              "Conflicting",
          )
          .map((metric) => `prior ${metric}`)
      : []),
  ];
  const financialsUsable =
    !conflicts.length &&
    r.company.assetType === "stock" &&
    !!p &&
    Number.isFinite(now) &&
    now - Date.parse(p.end) <= 550 * 86400000 &&
    Date.parse(p.end) <= now;
  const hasPositive = (v: number | null | undefined) =>
    v != null && Number.isFinite(v) && v > 0;
  const roe =
    p &&
    q &&
    p.netIncome != null &&
    p.equity != null &&
    q.equity != null &&
    p.equity > 0 &&
    q.equity > 0
      ? (p.netIncome / ((p.equity + q.equity) / 2)) * 100
      : null;
  const strong = bank
    ? hasPositive(p?.netIncome) &&
      roe != null &&
      roe >= 8 &&
      growth != null &&
      growth >= 0
    : !specialist &&
      hasPositive(p?.fcf) &&
      hasPositive(p?.operatingIncome) &&
      growth != null &&
      growth >= 0;
  const weak =
    !!p &&
    !specialist &&
    p.fcf != null &&
    p.fcf < 0 &&
    p.operatingIncome != null &&
    p.operatingIncome < 0 &&
    growth != null &&
    growth < 0;
  const businessChecks = bank
    ? [
        {
          label: "positive net income",
          value: p?.netIncome,
          met: hasPositive(p?.netIncome),
        },
        {
          label: "return on average equity of at least 8%",
          value: roe,
          met: roe != null && roe >= 8,
        },
        {
          label: "comparable revenue growth of zero or more",
          value: growth,
          met: growth != null && growth >= 0,
        },
      ]
    : [
        {
          label: "positive cash generation after capex",
          value: p?.fcf,
          met: hasPositive(p?.fcf),
        },
        {
          label: "positive operating profit",
          value: p?.operatingIncome,
          met: hasPositive(p?.operatingIncome),
        },
        {
          label: "comparable revenue growth of zero or more",
          value: growth,
          met: growth != null && growth >= 0,
        },
      ];
  const businessGaps = businessChecks
    .filter((check) => !check.met)
    .map(
      (check) =>
        `${check.value == null || !Number.isFinite(check.value) ? "Missing evidence for" : "Not met:"} ${check.label}`,
    );
  const business: DecisionInput["business"] = !p
    ? "missing"
    : strong
      ? "strong"
      : weak
        ? "weak"
        : "developing";
  const growthAssessment = fundedGrowthCase({
    applicable: !specialist && funding.annualBasis && growth != null,
    financialsUsable,
    growth,
    margin: p?.margin,
    priorMargin: q?.margin,
    cash: p?.cash,
    netDebt: p?.netDebt,
    operatingCashFlow: p?.operatingCashFlow,
    freeCashFlow: p?.fcf,
    operatingRunway: funding.operatingRunway,
    investmentRunway: funding.investmentRunway,
    dilution: funding.dilution,
  });
  // Negative investment cash flow alone is not a solvency diagnosis.
  const fundingAssessment = fundingRisk({
    applicable: !specialist,
    operatingCashFlow: p?.operatingCashFlow,
    freeCashFlow: p?.fcf,
    interestCoverage: p?.interestCoverage,
    netDebt: p?.netDebt,
    operatingRunway: funding.operatingRunway,
    cash: p?.cash,
  });
  const { operatingBurn, shortRunway, interestPressure } = fundingAssessment;
  const insolvency =
    financialsUsable &&
    operatingBurn &&
    funding.operatingRunway != null &&
    funding.operatingRunway < 6 &&
    p?.equity != null &&
    p.equity < 0 &&
    p.debt != null &&
    p.debt > 0;
  const distress = financialsUsable && fundingAssessment.distress;
  const deterioration =
    financialsUsable && weak && growth! < -10 && q?.fcf != null && q.fcf < 0;
  const reasons: string[] = [],
    risks: string[] = [],
    changeConditions: string[] = [];
  if (p && r.company.assetType === "stock") {
    if (growth != null)
      reasons.push(
        `Revenue ${growth >= 0 ? "grew" : "fell"} ${percent(Math.abs(growth))} over the comparable year.`,
      );
    if (!specialist && p.fcf != null)
      reasons.push(
        `${amount(p.fcf, p.currency, true)} cash ${p.fcf >= 0 ? "generated" : "used"} after capital spending.`,
      );
    if (bank && roe != null)
      reasons.push(`${percent(roe)} return on average equity.`);
    else if (p.margin != null)
      reasons.push(
        `${percent(p.margin)} operating margin in the latest complete period.`,
      );
    if (shortRunway)
      risks.push(
        `Cash covers about ${funding.operatingRunway!.toFixed(1)} months of the reported operating cash burn, before new financing.`,
      );
    if (interestPressure)
      risks.push(
        p.interestCoverage! < 0
          ? "Operations reported a loss, so operating profit did not cover interest. Review debt maturities and disclosed financing alongside cash and expansion spending."
          : `Operating profit covers ${p.interestCoverage!.toFixed(1)}× interest expense. Review debt maturities and financing; this ratio alone does not establish a cash shortfall.`,
      );
    if (insolvency)
      risks.unshift(
        "Negative reported equity and less than six months of operating cash runway put the funding case under acute pressure.",
      );
    if (deterioration)
      risks.push(
        "Revenue fell more than 10%, operations lost money and cash after capex was negative in both comparable periods.",
      );
    if (funding.dilution != null && funding.dilution > 3)
      risks.push(
        `Weighted diluted shares rose ${percent(funding.dilution)}; per-share progress must keep up.`,
      );
    if (p.sbcRevenue != null && p.sbcRevenue > 10)
      risks.push(
        `Share-based compensation is ${percent(p.sbcRevenue)} of revenue.`,
      );
    if (!specialist && p.fcf != null && p.fcf < 0 && !operatingBurn)
      risks.push(
        "Capital spending exceeds operating cash generation; future funding and investment returns matter.",
      );
  }
  // One independently calculated present-value model, shared with Overview,
  // Valuation, Compare and Watchlist. Timing and business screens remain separate.
  const atlas = atlasV2(r);
  let valuation: DecisionValuation | null = null;
  const price = atlas.price;
  if (
    atlas.cases &&
    price != null &&
    atlas.priceDate &&
    now - Date.parse(atlas.priceDate) <= 5 * 86400000
  ) {
    const [bear, base, bull] = atlas.cases;
    valuation = {
      basis:
        atlas.primaryMethod === "Combined present value"
          ? "combined"
          : atlas.primaryMethod === "Earnings model"
            ? "earnings"
            : atlas.primaryMethod === "Sales model"
              ? "sales"
              : "cash-flow",
      label: "Atlas present value",
      bear,
      base,
      bull,
      years: null,
      annualReturn: null,
      end: null,
      downside: (bear / price - 1) * 100,
      upside: (base / price - 1) * 100,
      entryPrice: Math.min(base * 0.8, bear / 0.65),
      referencePrice: price,
      referenceDate: atlas.priceDate,
      assumptions:
        atlas.methods.map((method) => method.inputs).join(" ") +
        " " +
        atlas.reasons.join(" "),
    };
  }
  let value: DecisionInput["value"] = "unassessed";
  if (valuation && price && atlas.status !== "High sensitivity") {
    const favorable = price <= valuation.entryPrice;
    value = favorable
      ? "attractive"
      : atlas.status === "Overvalued"
        ? "expensive"
        : "fair";
    reasons.push(
      `Atlas base value is ${percent(Math.abs(valuation.upside))} ${valuation.upside >= 0 ? "above" : "below"} the dated model reference price.`,
    );
    if (!favorable)
      risks.push(
        `The dated model reference price is above the conservative Atlas entry screen of ${amount(valuation.entryPrice, atlas.currency)}. This is a separate margin-of-safety screen, not a price forecast.`,
      );
  }
  if (!atlas.cases)
    risks.push(
      "Atlas model unavailable: " +
        (atlas.reasons[0] ?? "Review valuation inputs."),
    );
  if (atlas.status === "High sensitivity")
    risks.push(
      "The model is unusually sensitive to assumptions; review the inputs before treating it as a fair-value or entry signal.",
    );
  const odds = p
    ? evidenceOdds(r, {
        operatingMargin:
          p.revenue != null && p.revenue > 0 && p.operatingIncome != null
            ? (p.operatingIncome / p.revenue) * 100
            : null,
        fcf: p.fcf ?? null,
        dilution: funding.dilution,
        revenueGrowth: growth,
      })
    : null;
  const drawdownThreshold = 30;
  const record = odds
    ? {
        business: odds.business,
        uptrend: odds.trend === "up",
        deepFall: odds.offHigh >= drawdownThreshold,
      }
    : null;
  const tech = perspective(r).tech;
  const extended = tech.rsi != null && tech.rsi >= 75;
  const growthCandidate =
    !specialist && !strong && growth != null && growth >= 20;
  const decisionInputs = {
    growthCandidate,
    operatingBurn,
    ownsPosition,
    growthEligible: growthAssessment.eligible,
    confirmedPace: pace.eligibleLevel,
    sensitiveValuation: atlas.status === "High sensitivity",
    awaitingFirstClose: pace.awaitingClose && pace.historicalLevel === null,
    priceUsable:
      !!reference && !(pace.historicalLevel !== null && pace.level === null),
    financialsUsable,
    business,
    value,
    extended,
    distress,
    deterioration,
    insolvency,
    record,
  };
  const actions = {
    entry: evaluateDecision({ ...decisionInputs, ownsPosition: false }),
    holding: evaluateDecision({ ...decisionInputs, ownsPosition: true }),
  };
  const action = ownsPosition ? actions.holding : actions.entry;
  const assessment = assessDecision(decisionInputs);
  const actionLabels = {
    entry:
      assessment.code === "steady"
        ? "Wait · recovery"
        : assessment.code === "sensitivity"
          ? "Review valuation"
          : pacePresentation(actions.entry, pace.eligibleLevel).actionLabel,
    holding: pacePresentation(actions.holding, pace.eligibleLevel).actionLabel,
  };
  const actionLabel = ownsPosition ? actionLabels.holding : actionLabels.entry;
  if (assessment.code === "accumulation") {
    changeConditions.push(
      "Review the business after earnings and adjust the contribution pace when the next completed monthly reading changes. Stay within your planned cash budget and position limit.",
    );
    if (!valuation)
      risks.push(
        "A suitable valuation model is not established. Gradual accumulation is supported by the business screen and current eligible Pace, not a claim that this stock is cheap.",
      );
  }
  const paused =
    !reference ||
    !financialsUsable ||
    (pace.historicalLevel !== null && pace.level === null);
  const missingChecks = [
    (pace.eligibleLevel === 1 || pace.eligibleLevel === 2) &&
      (pace.awaitingClose && pace.level != null && pace.level >= 3
        ? `P3+ month-end confirmation (P${pace.eligibleLevel} eligible)`
        : "P3 or P4 confirmation"),
    record?.business !== "pass" && "a passing business record",
    !record?.uptrend && "a close above the 200-day average",
    extended && "RSI below 75",
    (value === "expensive" || value === "unassessed") &&
      "a fair or attractive valuation",
  ].filter((s): s is string => typeof s === "string");
  const blockers = missingChecks.join(", ");
  // Bind each visible condition to the exact check in assessDecision.
  // Never imply that a forming P4 alone is authorization to add.
  const recoveryChecks = [
    (pace.eligibleLevel === 1 || pace.eligibleLevel === 2) &&
      "P3+ at month-end",
    record?.business !== "pass" && "Business check",
    !record?.uptrend &&
      (odds
        ? "Close above " + amount(odds.average200, r.quote.currency) + " (200D)"
        : "Close above 200D"),
    extended && "RSI below 75",
    value === "unassessed" && "Valuation confirmation",
    value === "expensive" && "Price near fair value",
  ].filter((item): item is string => typeof item === "string");
  const entryReason =
    assessment.code === "steady" && recoveryChecks.length
      ? "Needs " + recoveryChecks.join(" · ")
      : assessment.code === "sensitivity"
        ? "Atlas assumptions are sensitive"
        : assessment.code === "valuation"
          ? "Price above Atlas fair value"
          : assessment.code === "zone"
            ? record?.business !== "pass"
              ? "P1 · Business screen incomplete"
              : !record.uptrend
                ? "P1 · Needs a close above the 200-day average"
                : extended
                  ? "P1 · RSI at or above 75"
                  : value === "expensive"
                    ? "P1 · Above Atlas fair value"
                    : "P1 · Valuation unconfirmed"
            : assessment.code === "pace"
              ? "P0 · Outside accumulation zones"
              : assessment.code === "accumulation" && value === "unassessed"
                ? "Pace only · Valuation unconfirmed"
                : assessment.code === "history"
                  ? pace.awaitingClose
                    ? "Awaiting monthly confirmation"
                    : "Insufficient price history"
                  : assessment.code === "price"
                    ? "Current price required"
                    : assessment.code === "financials"
                      ? "Current statements required"
                      : null;
  let headline = "The price needs a stronger margin of safety.";
  if (assessment.code === "sensitivity")
    headline = "The price zone qualifies, but Atlas cannot confirm an entry.";
  else if (assessment.code === "valuation")
    headline =
      "Atlas indicates the price is above fair value. Wait for a better entry.";
  else if (assessment.code === "trend")
    headline = "Business supported and the price trend is positive.";
  else if (assessment.code === "steady")
    headline = `Deep fall of 30% or more. Still needed: ${blockers}.`;
  else if (assessment.code === "growthReview")
    headline =
      "Revenue is growing rapidly. Check margins and funding before adding.";
  else if (assessment.code === "record")
    headline = operatingBurn
      ? "Operating losses coincide with cash used in operations and negative free cash flow."
      : "Operating losses and negative free cash flow warrant a funding review.";
  else if (action === "Buy" || action === "Add")
    headline =
      assessment.code === "accumulation"
        ? `Business supported; ${pace.eligibleLevel === 2 ? "initial" : pace.eligibleLevel === 3 ? "deeper" : "deep"} accumulation conditions met.`
        : "The business and valuation screens support a gradual entry.";
  else if (action === "Hold" || action === "Watch")
    headline =
      assessment.code === "zone"
        ? "Business supported; accumulation conditions not established."
        : "The business case holds; current eligible Pace pauses new contributions.";
  else if (action === "Sell")
    headline =
      "Cash runway and balance-sheet weakness threaten the holding case.";
  else if (action === "Reduce" || action === "Avoid")
    headline = distress
      ? "Funding pressure takes priority."
      : "The operating case has materially weakened.";
  else if (!reference)
    headline = "Refresh the price before making an entry decision.";
  else if (r.company.assetType !== "stock")
    headline = "Follow price and Pace for this instrument.";
  else if (conflicts.length)
    headline =
      "Source reports disagree on a decision input. Review the affected figures.";
  else if (!financialsUsable)
    headline = p
      ? "Refresh the financial report before sizing an entry."
      : "Price and Pace are ready; company analysis is still developing.";
  else if (assessment.code === "price")
    headline =
      "Refresh settled price history; the previous zone is historical.";
  else if (assessment.code === "history")
    headline = "The business screen passes. Current Pace needs recent history.";
  else if (assessment.code === "business")
    headline =
      "Review operating progress and funding before committing more capital.";
  if (
    (action === "Hold" || action === "Wait") &&
    pace.eligibleLevel === 0 &&
    financialsUsable &&
    reference &&
    (strong || growthAssessment.eligible)
  ) {
    headline =
      "The business case holds; current eligible Pace pauses new contributions.";
    changeConditions.unshift(
      "Reassess additions when a completed monthly Pace reading reaches P2 or higher and the business still qualifies.",
    );
  }
  if (assessment.code === "zone")
    changeConditions.unshift(
      "Consider a small entry only after a completed reading reaches P2 or higher and the business still qualifies. A healthy company can remain outside an accumulation zone.",
    );
  if (growthAssessment.eligible && !strong) {
    reasons.splice(
      1,
      0,
      "Growth and improving margins meet the funded-growth screen, with net cash and measured dilution.",
    );
    risks.push(
      "The growth path uses disclosed screening thresholds; future profitability and investment returns remain uncertain.",
    );
  }
  if (conflicts.length)
    changeConditions.unshift(
      `Reconcile conflicting ${conflicts.map((x) => x.replace(/([A-Z])/g, " $1").toLowerCase()).join(", ")} observations in the current or comparable reporting period. Other company facts remain available.`,
    );
  if (!reference)
    changeConditions.unshift(
      "Load a current quote or a recent completed daily close.",
    );
  if (distress || insolvency)
    changeConditions.unshift(
      "Reassess after disclosed financing or improving operating cash flow extends the funding runway.",
    );
  if (deterioration)
    changeConditions.unshift(
      "Look for renewed revenue growth and positive operating cash generation in the next comparable report.",
    );
  if (
    !specialist &&
    !strong &&
    growth != null &&
    growth >= 20 &&
    !growthAssessment.eligible &&
    financialsUsable &&
    !distress
  ) {
    const outstanding = growthAssessment.requirements.filter(
      (rule) => !rule.met,
    );
    changeConditions.unshift(
      `For the funded-growth path, establish: ${outstanding.map((rule) => rule.label.toLowerCase()).join("; ")}.`,
    );
  }
  if (business === "developing" && !distress)
    changeConditions.push(
      bank
        ? "Track return on equity and credit/capital disclosures in the next report."
        : "Track operating profitability and cash generation in the next report.",
    );
  if (extended)
    risks.push(
      "Short-term momentum is stretched (RSI at least 75). Use staged purchases and respect your position limit; this does not change the confirmed monthly Pace.",
    );
  if (
    !valuation &&
    financialsUsable &&
    reference &&
    !distress &&
    !insolvency &&
    !deterioration
  )
    changeConditions.push(
      specialist
        ? `Use ${brief.coverage.drivers.slice(0, 2).join(" and ")} to establish an applicable valuation.`
        : "Complete the dated earnings or funded cash-flow assumptions in Value.",
    );
  if (!changeConditions.length)
    changeConditions.push(
      "Reassess after the next earnings report or a material change in the price.",
    );
  const businessReview =
    specialist && !bank
      ? `This sector needs its own business assessment using ${brief.coverage.drivers.slice(0, 2).join(" and ")}; the ordinary-company cash-generation screen does not apply.`
      : `${businessGaps.join("; ")}. ${growth != null && growth >= 20 ? "The alternative funded-growth requirements must also be reviewed below." : "Price weakness alone does not establish a supported business case."}`;
  if (assessment.code === "business") changeConditions.unshift(businessReview);
  if (family === "operating-company" && growth != null && growth > 40) {
    reasons.unshift(
      atlas.methods.some((m) => m.name === "Cash-flow proxy")
        ? "Revenue growth exceeds 40%. Cash flow is used alongside dated earnings."
        : "Revenue growth exceeds 40%. A standalone cash-flow estimate is excluded.",
    );
  }
  if (!reasons.length && reference)
    reasons.push(
      `${amount(reference.price, reference.currency)} · ${reference.basis === "settled-close" ? "completed session" : "dated quote"} · ${reference.asOf.slice(0, 10)}.`,
    );
  const explanationText: Record<
    ReturnType<typeof assessDecision>["code"],
    { label: string; detail: string }
  > = {
    financials: {
      label:
        r.company.assetType !== "stock"
          ? "Price research only"
          : "Report check pending",
      detail: conflicts.length
        ? `Reports disagree on ${conflicts.map((x) => x.replace(/([A-Z])/g, " $1").toLowerCase()).join(", ")}. Other figures and Pace remain available.`
        : r.company.assetType !== "stock"
          ? "Company buy/sell rules do not apply to this instrument. Use its price history and accumulation reading."
          : "A current, comparable financial report is needed to assess the business. This is an incomplete assessment, not a negative business verdict.",
    },
    insolvency: {
      label: "Acute funding pressure",
      detail:
        "Reported cash covers less than six months of operating burn, with negative equity and outstanding debt.",
    },
    funding: {
      label: "Funding risk",
      detail:
        risks.find((x) => x.includes("months")) ??
        "Operating cash burn, uncovered interest and exhausted cash weaken the funding case.",
    },
    deterioration: {
      label: "Business deterioration",
      detail:
        "Revenue fell more than 10%, operations lost money and cash after capex was negative in both comparable periods.",
    },
    price: {
      label: "Price refresh needed",
      detail:
        "A current quote and recent settled price history are needed. A previous month’s zone cannot stand in for current conditions.",
    },
    pace: {
      label: "P0 pauses additions",
      detail:
        "The eligible price reading is P0. Pause new contributions, not the business assessment. Reassess after a completed month reaches P2 or higher if the business still qualifies. P0 is not a sell signal.",
    },
    zone: {
      label: "P1 · Outside the accumulation zone",
      detail:
        "The business screen passes, but a qualifying accumulation zone is not established. Watch for a new entry; hold an existing position if the business case remains intact. P1 does not prescribe a purchase amount.",
    },
    growthReview: {
      label: "Growth and funding review",
      detail: operatingBurn
        ? "Revenue grew at least 20% over the comparable year, but operations used cash. Check available funding and dilution."
        : "Revenue grew at least 20% over the comparable year, but operating margin and free cash flow were negative. Review capital spending and funding.",
    },
    record: {
      label: operatingBurn ? "Operating cash burn" : "Funding review",
      detail: headline,
    },
    trend: {
      label: "Above the 200-day average",
      detail: odds
        ? `The business check passes and the price is above its 200-day average. ${odds.detail} Add at your planned pace; no extra size for a deeper zone.`
        : "The business check passes and the price is above its 200-day average.",
    },
    sensitivity: {
      label: "Valuation unconfirmed",
      detail:
        atlas.reasons[0] ??
        "Review the range of Atlas estimates before adding.",
    },
    steady: {
      label: "Deep fall · wait",
      detail: odds
        ? `The price is ${odds.offHigh.toFixed(0)}% below its one-year high. ${odds.detail} Recovery needs ${blockers}.`
        : "The price has fallen deeply from its one-year high. Wait for it to steady before adding.",
    },
    valuation: {
      label: "Atlas valuation · wait",
      detail:
        "The business qualifies but the independent model estimates a value below the current reference price. A deep price zone alone does not authorize additional contributions.",
    },
    accumulation: {
      label: `${actionLabel} · P${pace.eligibleLevel}`,
      detail: pacePresentation(action, pace.eligibleLevel).detail,
    },
    history: {
      label: "Contribution history incomplete",
      detail:
        "The business screen passes, but a current eligible Pace level is not available and the separate valuation-entry screen does not qualify. Review the available business and price evidence; missing history is not a negative business verdict.",
    },
    entry: {
      label: "Entry conditions met",
      detail:
        "The business screen and independent valuation-entry conditions qualify. A contribution level is not available; size purchases to your risk budget without assuming a Pace level.",
    },
    business: {
      label: "Business checks to review",
      detail: businessReview,
    },
  };
  const explanation = {
    code: assessment.code,
    ...explanationText[assessment.code],
  };
  // Explain the binding rule independently of the displayed (possibly forming) price zone.
  const context =
    assessment.code === "sensitivity"
      ? {
          title: explanation.label,
          why: explanation.detail,
          next: "Check the next earnings and cash flow update.",
        }
      : assessment.code === "valuation"
        ? {
            title: "Price above Atlas fair value",
            why:
              explanation.detail +
              (odds?.offHigh != null && odds.offHigh >= drawdownThreshold
                ? ` The decline also exceeds the ${drawdownThreshold}% drawdown threshold.`
                : ""),
            next: "Recheck the price against Atlas and the business outlook before adding.",
          }
        : assessment.code === "steady" && odds
          ? {
              title: "Business passes · Deep drawdown",
              why: `The latest close is ${odds.offHigh.toFixed(1)}% below the highest close in ${odds.windowSessions} sessions. The ${drawdownThreshold}% drawdown check is still active.`,
              next: `This clears below ${drawdownThreshold}% drawdown. In completed P3/P4, recovery also qualifies above the 200-day average with a passing business record, fair or attractive value and no extension.`,
            }
          : assessment.code === "growthReview"
            ? {
                title: explanation.label,
                why: explanation.detail,
                next: "Check cash runway, changes in share count and margin progress in the next report. Contributions stay paused until the business qualifies.",
              }
            : assessment.code === "record"
              ? {
                  title: "Operating loss · Negative free cash flow",
                  why: operatingBurn
                    ? "Both operating income and operating cash flow are negative. The cash deficit starts before capital spending."
                    : p?.operatingCashFlow == null
                      ? "Operating cash flow is unavailable. Check funding before interpreting negative free cash flow."
                      : "Operating cash flow is nonnegative, but capital spending exceeds it. Review investment funding and dilution.",
                  next: "Check the next report for positive operating margin or free cash flow. Either would clear this specific test.",
                }
              : assessment.code === "funding" ||
                  assessment.code === "insolvency"
                ? {
                    title: explanation.label,
                    why: explanation.detail,
                    next: "Track operating cash flow, cash reserves and debt in the next report.",
                  }
                : assessment.code === "deterioration"
                  ? {
                      title: "Revenue and cash flow under pressure",
                      why: explanation.detail,
                      next: "Look for a smaller revenue decline, an operating profit or positive free cash flow.",
                    }
                  : assessment.code === "accumulation"
                    ? {
                        title: "Business and price checks pass",
                        why: "The business qualifies and the eligible price zone supports gradual accumulation.",
                        next: "Recheck the business after earnings and the price zone at month-end.",
                      }
                    : assessment.code === "trend"
                      ? {
                          title: "Business passes · Positive trend",
                          why: "The business qualifies and the latest close is above the 200-session average.",
                          next: "Review the trend and valuation when prices or earnings change.",
                        }
                      : null;
  const tone =
    action === "Buy" || action === "Add"
      ? "positive"
      : action === "Sell" || action === "Reduce" || action === "Avoid"
        ? "risk"
        : action === "Hold"
          ? "neutral"
          : "caution";
  return {
    version: "auryn-decision-v9-atlas-aligned",
    pace,
    explanation,
    context,
    actions,
    contextLabel: ownsPosition ? "For your holding" : "For new purchases",
    growthAssessment,
    growthCandidate,
    action,
    actionLabel,
    actionLabels,
    entryReason,
    recoveryChecks: assessment.code === "steady" ? recoveryChecks : [],
    tone,
    headline,
    reasons: reasons.slice(0, 4),
    risks,
    changeConditions,
    status: paused
      ? "paused"
      : value === "unassessed"
        ? "developing"
        : "assessed",
    business,
    value,
    reference,
    valuation,
    publishedValuation: atlasNeedsReview(atlas) ? null : valuation,
    atlas,
    fundingAssessment,
    brief,
    horizon: valuation?.years
      ? `${valuation.years.toFixed(1)} years · to ${valuation.end}`
      : valuation?.basis === "combined"
        ? "Long term · combined earnings and cash flow"
        : valuation?.basis === "cash-flow"
          ? "Long term · 10-year cash-flow model"
          : r.company.assetType === "stock"
            ? "Long-term business assessment"
            : "Price & accumulation",
    period: p?.end ?? null,
    model: brief.coverage.family,
    ownsPosition,
    confidence: paused
      ? "Assessment paused"
      : strong || growthAssessment.eligible
        ? "Business case supported"
        : "Developing case",
    method:
      "Rules-based research assessment, not a probability of profit. Review the stated model assumptions and portfolio concentration.",
  };
}
