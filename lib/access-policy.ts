import type { Research } from "./types";
export const featureNames = {
  overview: "Complete overview",
  business: "Business analysis",
  financials: "Financial statements",
  value: "Value scenarios",
  technicals: "Technical desk & Pace history",
  analysts: "Analyst coverage",
  news: "Company news",
  advanced: "Advanced workbench",
  options: "Options & positioning",
  portfolio: "Portfolio insights",
  home: "Personalized Home",
  ai: "AI analysis",
  longHistory: "Long chart history",
} as const;
export type Feature = keyof typeof featureNames;
export type Rule = "free" | "pro" | "beta" | "off";
export type AccessConfig = {
  mode: "private" | "beta";
  freeResearch: number;
  proResearch: number;
  freeWatchlist: number;
  proWatchlist: number;
  proAi: number;
  rules: Partial<Record<Feature, Rule>>;
};
export const defaultAccessConfig: AccessConfig = {
  mode: "beta",
  freeResearch: 100,
  proResearch: -1,
  freeWatchlist: 5,
  proWatchlist: 50,
  proAi: 10,
  rules: { overview: "free", news: "free", home: "free" },
};
function plainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
export function cleanAccessConfig(value: unknown): AccessConfig {
  if (!plainObject(value)) throw Error("Invalid access settings.");
  const v = value;
  const allowed = [
    "mode",
    "freeResearch",
    "proResearch",
    "freeWatchlist",
    "proWatchlist",
    "proAi",
    "rules",
  ];
  if (Object.keys(v).some((k) => !allowed.includes(k)))
    throw Error("Unknown access setting.");
  const result = {
    ...defaultAccessConfig,
    rules: { ...defaultAccessConfig.rules },
  };
  if (v.mode !== undefined) {
    if (v.mode !== "private" && v.mode !== "beta")
      throw Error("Choose private or beta mode.");
    result.mode = v.mode;
  }
  for (const k of [
    "freeResearch",
    "proResearch",
    "freeWatchlist",
    "proWatchlist",
    "proAi",
  ] as const) {
    if (k === "proResearch" && v[k] === -1) continue;
    if (v[k] !== undefined) {
      if (
        typeof v[k] !== "number" ||
        !Number.isInteger(v[k]) ||
        v[k] < 0 ||
        v[k] > 1000
      )
        throw Error("Limits must be whole numbers from 0 to 1000.");
      result[k] = v[k];
    }
  }
  if (v.rules !== undefined) {
    if (!plainObject(v.rules)) throw Error("Invalid feature rules.");
    for (const [k, r] of Object.entries(v.rules)) {
      if (
        !Object.hasOwn(featureNames, k) ||
        typeof r !== "string" ||
        !["free", "pro", "beta", "off"].includes(r)
      )
        throw Error("Invalid feature rule.");
      result.rules[k as Feature] = r as Rule;
    }
  }
  // Permanent public tiers; tolerate legacy stored settings, never reinstate invitation gates.
  result.mode = "beta";
  result.freeResearch = 100;
  result.proResearch = -1;
  return result;
}
// Postgres returns timestamps with offsets. Accept legacy date-only records as
// UTC midnight but never let Date.parse silently roll an invalid day forward.
export function accessTime(value: unknown, allowDateOnly = true) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(
      value,
    ) ||
    (!allowDateOnly && value.length === 10)
  )
    return NaN;
  const day = value.slice(0, 10),
    date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day)
    ? Date.parse(value)
    : NaN;
}
type Input = {
  enabled: boolean;
  owner: boolean;
  licensed: boolean;
  now: string;
  preview?: string | null;
  config?: Partial<AccessConfig>;
  grant?: { expiresAt: string; revoked?: boolean } | null;
  subscription?: { status: string; paidUntil: string } | null;
};
export function resolveAccess(i: Input) {
  if (
    typeof i.owner !== "boolean" ||
    typeof i.enabled !== "boolean" ||
    typeof i.licensed !== "boolean"
  )
    throw Error("Invalid access context.");
  const config = cleanAccessConfig(i.config ?? {}),
    now = accessTime(i.now);
  const preview =
    i.owner && (i.preview === "free" || i.preview === "pro") ? i.preview : null;
  const beta =
    !preview &&
    !!i.grant &&
    (i.grant.revoked === undefined || i.grant.revoked === false) &&
    accessTime(i.grant.expiresAt) > now;
  const paid =
    !preview &&
    !!i.subscription &&
    ["active", "trialing", "past_due"].includes(i.subscription.status) &&
    accessTime(i.subscription.paidUntil) > now;
  const plan =
    preview ?? (!i.enabled || i.owner || beta || paid ? "pro" : "free");
  const admitted = true;
  const features = Object.fromEntries(
    (Object.keys(featureNames) as Feature[]).map((k) => {
      const rule = config.rules[k] ?? "pro";
      const quotaAvailable = k !== "ai" || (plan === "pro" && config.proAi > 0);
      return [
        k,
        (!i.enabled && !preview) ||
          (i.owner && !preview) ||
          (quotaAvailable &&
            (rule === "free" ||
              (rule === "pro" && plan === "pro") ||
              (rule === "beta" && beta))),
      ];
    }),
  ) as Record<Feature, boolean>;
  return {
    enabled: i.enabled,
    owner: i.owner,
    preview,
    plan,
    sampleOnly: i.enabled && !i.owner && !i.licensed,
    admitted,
    source:
      i.owner && !preview
        ? "owner"
        : paid
          ? "subscription"
          : beta
            ? "complimentary"
            : !i.enabled
              ? "personal"
              : "free",
    features,
    proFeatures: (Object.keys(featureNames) as Feature[]).filter(
      (key) =>
        ((config.rules[key] ?? "pro") === "pro" ||
          (key === "ai" && config.rules.ai === "free")) &&
        (key !== "ai" || config.proAi > 0),
    ),
    limits: {
      research: plan === "pro" ? config.proResearch : config.freeResearch,
      watchlist: plan === "pro" ? config.proWatchlist : config.freeWatchlist,
      ai: plan === "pro" ? config.proAi : 0,
    },
    grantUntil: beta ? i.grant!.expiresAt : null,
    paidUntil: paid ? i.subscription!.paidUntil : null,
    billingReady: false as const,
  };
}
export type Access = ReturnType<typeof resolveAccess>;
/** Never return locked raw evidence in an otherwise cached full research payload. */
export function projectResearch<T extends Research>(r: T, a: Access): T {
  if ((!a.enabled || a.owner) && !a.preview) return r;
  const rich =
    a.features.overview ||
    a.features.business ||
    a.features.financials ||
    a.features.value ||
    a.features.advanced;
  const latest = new Map<string, Research["facts"][number]>();
  for (const f of r.facts)
    if (
      ["revenue", "netIncome", "operatingCashFlow", "capex"].includes(
        f.metric,
      ) &&
      (!latest.has(f.metric) || f.end > latest.get(f.metric)!.end)
    )
      latest.set(f.metric, f);
  const e = r.evidence;
  const analyst =
    a.features.analysts ||
    a.features.overview ||
    a.features.value ||
    a.features.advanced;
  const evidence =
    e && (rich || a.features.analysts)
      ? {
          ...e,
          highlights: rich ? e.highlights : {},
          filedEps: rich ? e.filedEps : undefined,
          statementReview: rich ? e.statementReview : undefined,
          statementInputs: undefined,
          trailingEps: rich ? e.trailingEps : undefined,
          reportedShareObservation: rich
            ? e.reportedShareObservation
            : undefined,
          listingObservations: rich ? e.listingObservations : undefined,
          estimateObservation: rich ? e.estimateObservation : undefined,
          multiples: rich ? e.multiples : {},
          consensus: analyst
            ? e.consensus
            : {
                rating: null,
                target: null,
                low: null,
                high: null,
                strongBuy: null,
                buy: null,
                hold: null,
                sell: null,
                strongSell: null,
              },
          ownership:
            a.features.business || a.features.advanced
              ? e.ownership
              : {
                  outstanding: null,
                  institutions: null,
                  insiders: null,
                  float: null,
                },
          holders: a.features.business || a.features.advanced ? e.holders : [],
          insiders:
            a.features.business || a.features.advanced ? e.insiders : [],
          earnings: rich ? e.earnings : [],
          estimates: rich ? e.estimates : [],
        }
      : undefined;
  const result = {
    ...r,
    history: a.features.longHistory
      ? r.history
      : r.history.slice(a.features.technicals ? -756 : -252),
    facts: rich ? r.facts : [...latest.values()],
    filings: a.features.business ? r.filings : [],
    snapshot: undefined,
    evidence,
  };
  return result as T;
}
