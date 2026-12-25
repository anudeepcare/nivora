import type { Fact, Research } from "./types.ts";
import { sameProviderSymbol, US_EXCHANGES } from "./provider-symbol.ts";

// Review of the most recent USD statement against a SECOND observation.
// This is data lineage. A source difference is never erased by the selection.
const fields = [
  "revenue",
  "operatingIncome",
  "netIncome",
  "operatingCashFlow",
  "freeCashFlow",
] as const;
type Metric = (typeof fields)[number];
type Difference = {
  metric: Metric;
  original: number;
  alternative: number;
  resolution: "reported" | "cash-proxy" | "separate" | "review";
  reason: string;
};
export type StatementReview = {
  period: string;
  reportedPeriod: string;
  observedAt: string;
  compared: number;
  differences: Difference[];
  unresolved: number;
  summary: string;
};
type Row = Record<string, unknown>;
const obj = (v: unknown): v is Row =>
  !!v && typeof v === "object" && !Array.isArray(v);
const n = (v: unknown): v is number =>
  typeof v === "number" &&
  Number.isFinite(v) &&
  Math.abs(v) <= Number.MAX_SAFE_INTEGER;
const day = 86400000;
const iso = (v: unknown): v is string =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const stamp = (v: unknown): v is string =>
  typeof v === "string" &&
  iso(v.slice(0, 10)) &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v) &&
  Number.isFinite(Date.parse(v));
const usd = (v: unknown) =>
  v == null || v === "USD" || (obj(v) && v.code === "USD" && v.isUsd === true);
const compatible = (v: unknown, s: string) =>
  obj(v) &&
  !v.isPreview &&
  !v.sampleCompany &&
  v.available !== false &&
  [v.ticker, v.symbol].every(
    (t) => t == null || (typeof t === "string" && sameProviderSymbol(t, s)),
  ) &&
  usd(v.currency) &&
  usd(v.reportedCurrency) &&
  (v.unit == null || v.unit === "USD") &&
  (v.scale == null || v.scale === 1) &&
  v.isAdjusted !== true &&
  [v.basis, v.epsBasis].every(
    (t) => t == null || t === "GAAP_DILUTED" || t === "GAAP",
  );
const material = (a: number, b: number) =>
  Math.abs(a - b) > Math.max(1e6, 0.01 * Math.max(Math.abs(a), Math.abs(b)));
const matchMargin = (pct: unknown, v: number, rev: number) =>
  n(pct) && rev > 0 && Math.abs((100 * v) / rev - pct) <= 0.050001;

function read(r: Research, packet: unknown) {
  const e = r.evidence,
    t = e?.trailingEps,
    s = r.company.symbol;
  if (
    !e ||
    e.source !== "EODHD" ||
    e.reportingCurrency !== "USD" ||
    r.demo ||
    r.company.foreignListing ||
    r.company.assetType !== "stock" ||
    r.company.currency !== "USD" ||
    r.quote.currency !== "USD" ||
    !US_EXCHANGES.some((x) => x === r.company.exchange?.trim().toUpperCase()) ||
    !Array.isArray(r.facts) ||
    !r.facts.length ||
    !obj(packet) ||
    !obj(packet.data) ||
    !compatible(packet, s) ||
    !compatible(packet.data, s) ||
    t?.status !== "aligned" ||
    t.source !== "SentiSense" ||
    t.currency !== "USD" ||
    t.sentisense !== t.value ||
    !n(t.eodhd) ||
    !n(t.value) ||
    Math.sign(t.eodhd) !== Math.sign(t.value) ||
    Math.abs(t.value - t.eodhd) >
      Math.max(0.1, 0.05 * Math.abs(t.value)) + 1e-8 ||
    !stamp(r.retrievedAt)
  )
    return;
  const exported =
    packet.tool === "get_financials" && packet.schemaVersion === 1;
  const observedAt = exported ? packet.generatedAt : packet.retrievedAt;
  const observed = stamp(observedAt) ? Date.parse(observedAt) : NaN,
    now = Date.parse(r.retrievedAt);
  const period = t.eodhdPeriodEnd,
    reportedPeriod = t.periodEnd;
  if (
    !stamp(observedAt) ||
    observed > now ||
    now - observed > day ||
    !iso(period) ||
    !iso(reportedPeriod) ||
    reportedPeriod !== t.sentiPeriodEnd ||
    Math.abs(Date.parse(period) - Date.parse(reportedPeriod)) > 14 * day ||
    [period, reportedPeriod].some(
      (d) => Date.parse(d) > observed || now - Date.parse(d) > 180 * day,
    ) ||
    (e.lastSplitDate &&
      e.lastSplitDate > reportedPeriod &&
      e.lastSplitDate <= r.retrievedAt.slice(0, 10))
  )
    return;
  const data = packet.data;
  if (exported) {
    const tr = obj(data.pe) ? data.pe.trailing : null;
    if (
      !sameProviderSymbol(packet.ticker, s) ||
      (packet.source != null && packet.source !== "SentiSense") ||
      (packet.status != null && packet.status !== "available") ||
      !obj(tr) ||
      !compatible(tr, s) ||
      tr.epsTTM !== t.sentisense ||
      tr.basis !== "GAAP_DILUTED" ||
      tr.statementsOverdue !== false ||
      tr.unavailableReason != null ||
      tr.periodEndDate !== reportedPeriod
    )
      return;
  } else if (
    packet.source !== "SentiSense" ||
    packet.dataset !== "fundamentalsQuarterly" ||
    packet.status !== "available" ||
    packet.isPreview !== false ||
    !sameProviderSymbol(packet.symbol, s) ||
    !sameProviderSymbol(data.ticker, s)
  )
    return;
  const stmt = exported ? data.statements : data;
  if (
    !obj(stmt) ||
    !compatible(stmt, s) ||
    stmt.timeframe !== "quarterly" ||
    !Array.isArray(stmt.periods) ||
    !stmt.periods.length ||
    stmt.periods.length > 100 ||
    (exported
      ? !obj(stmt.currency) ||
        stmt.currency.code !== "USD" ||
        stmt.currency.isUsd !== true
      : stmt.reportedCurrency !== "USD")
  )
    return;
  const q = stmt.periods[0];
  let previous = Infinity;
  for (const p of stmt.periods) {
    if (
      !obj(p) ||
      !compatible(p, s) ||
      !/^Q[1-4]$/.test(String(p.fiscalPeriod)) ||
      !/^\d{4}$/.test(String(p.fiscalYear))
    )
      return;
    const idx = 4 * Number(p.fiscalYear) + Number(String(p.fiscalPeriod)[1]);
    if (idx >= previous) return;
    previous = idx;
  }
  if (
    Math.abs(Number(q.fiscalYear) - Number(reportedPeriod.slice(0, 4))) > 1 ||
    ((!exported || q.periodEndDate != null) &&
      q.periodEndDate !== reportedPeriod) ||
    ((!exported || q.periodMonths != null) && q.periodMonths !== 3) ||
    (q.secFiling != null && !obj(q.secFiling)) ||
    [q.filingDate, q.secFiling?.filed].some(
      (d) =>
        d != null &&
        (!iso(d) || d < reportedPeriod || Date.parse(d) > observed),
    ) ||
    (q.secFiling?.filed != null &&
      q.filingDate != null &&
      q.secFiling.filed !== q.filingDate)
  )
    return;
  const income = exported ? q.income : q,
    cash = exported ? q.cashFlow : q;
  if (
    !obj(income) ||
    !obj(cash) ||
    !compatible(income, s) ||
    !compatible(cash, s)
  )
    return;
  const facts = new Map<string, Fact>();
  for (const f of r.facts) {
    if (
      !f ||
      f.scope !== "quarterly" ||
      f.basis !== "Provider" ||
      ![
        "revenue",
        "netIncome",
        "operatingIncome",
        "grossProfit",
        "costOfRevenue",
        "interestExpense",
        "operatingCashFlow",
        "capex",
      ].includes(f.metric)
    )
      continue;
    if (
      f.end > period &&
      iso(f.filed) &&
      Date.parse(f.filed) <= now &&
      f.filed >= f.end
    )
      return;
    if (f.end !== period) continue;
    const category = ["operatingCashFlow", "capex"].includes(f.metric)
      ? "Cash_Flow"
      : "Income_Statement";
    if (
      facts.has(f.metric) ||
      f.currency !== "USD" ||
      f.unit !== "USD" ||
      !n(f.value) ||
      !iso(f.start) ||
      !iso(f.filed) ||
      f.filed < f.end ||
      Date.parse(f.filed) > observed ||
      f.id !==
        ["eodhd", s, category, "quarterly", period, f.metric].join(":") ||
      f.accession !== ["eodhd", s, "quarterly", period, f.filed].join(":")
    )
      return;
    const days = 1 + (Date.parse(period) - Date.parse(f.start)) / day;
    if (days < 65 || days > 110) return;
    facts.set(f.metric, f);
  }
  if (
    !facts.size ||
    new Set([...facts.values()].map((f) => f.start)).size !== 1
  )
    return;
  return {
    facts,
    period,
    reportedPeriod,
    observedAt,
    income,
    cash,
    fiscal: Number(q.fiscalPeriod[1]),
    exported,
    filing: q.filingDate ?? q.secFiling?.filed,
  };
}

// Identify a repeated fiscal YTD spend only when the latest figure
// equals cumulative spend from the earlier quarters of this fiscal year.
function repeatedSpend(
  r: Research,
  period: string,
  fiscal: number,
  spend: number,
) {
  if (fiscal < 3 || fiscal > 4 || !(spend > 0)) return false;
  const rows = r.facts
    .filter(
      (f) =>
        f.metric === "capex" &&
        f.scope === "quarterly" &&
        f.end < period &&
        f.basis === "Provider",
    )
    .sort((a, b) => b.end.localeCompare(a.end));
  const anchor = r.facts
    .filter(
      (f) =>
        f.scope === "annual" &&
        f.metric === "capex" &&
        f.end < period &&
        f.basis === "Provider",
    )
    .sort((a, b) => b.end.localeCompare(a.end))[0];
  if (
    !anchor ||
    !iso(anchor.end) ||
    !iso(anchor.filed) ||
    anchor.filed < anchor.end ||
    anchor.filed > period ||
    anchor.currency !== "USD" ||
    anchor.unit !== "USD"
  )
    return false;
  const earlier = rows.filter((f) => f.end > anchor.end);
  if (earlier.length !== fiscal - 1) return false;
  let last = period,
    sum = 0;
  for (const f of earlier) {
    const gap = (Date.parse(last) - Date.parse(f.end)) / day;
    if (
      !iso(f.end) ||
      !iso(f.filed) ||
      f.filed < f.end ||
      f.filed > period ||
      !iso(f.start) ||
      f.currency !== "USD" ||
      f.unit !== "USD" ||
      gap < 65 ||
      gap > 110 ||
      f.id !==
        [
          "eodhd",
          r.company.symbol,
          "Cash_Flow",
          "quarterly",
          f.end,
          "capex",
        ].join(":") ||
      !Number.isSafeInteger(f.value) ||
      !(f.value > 0)
    )
      return false;
    last = f.end;
    sum += f.value;
  }
  const gap = (Date.parse(last) - Date.parse(anchor.end)) / day;
  return gap >= 65 && gap <= 110 && sum === spend;
}

// Review normalized statements only after EPS and period validation. Preserve
// the first feed's values alongside any selection, even for derived cash flow.
export function reviewStatements(r: Research, packet: unknown): Research {
  const ctx = read(r, packet);
  if (!ctx || !r.evidence) return r;
  const {
    facts,
    period,
    reportedPeriod,
    observedAt,
    income,
    cash,
    fiscal,
    exported,
    filing,
  } = ctx;
  const get = (key: string) => facts.get(key)?.value;
  const cfo = facts.get("operatingCashFlow"),
    cap = facts.get("capex");
  const fcf =
    cfo && cap && cfo.accession === cap.accession
      ? cfo.value - Math.abs(cap.value)
      : undefined;
  const differences: Difference[] = [];
  let compared = 0;
  for (const metric of fields) {
    const original = metric === "freeCashFlow" ? fcf : get(metric);
    const alternative = (
      metric === "operatingCashFlow" || metric === "freeCashFlow"
        ? cash
        : income
    )[metric];
    if (!n(original) || !n(alternative)) continue;
    compared++;
    if (!material(original, alternative)) continue;
    differences.push({
      metric,
      original,
      alternative,
      resolution: "review",
      reason:
        "The two statement amounts differ. Check the filing before relying on the margin or cash estimate.",
    });
  }
  if (!differences.length) return r;
  const patches = new Map<Fact, Fact>();
  const s = r.company.symbol;
  const put = (
    metric: string,
    value: number,
    reason: string,
    keys: string[],
  ) => {
    const original = facts.get(metric);
    if (!original) return;
    const sourceUrl = "https://app.sentisense.ai/";
    patches.set(original, {
      ...original,
      value,
      id: ["auryn", s, "quarterly", period, metric].join(":"),
      form: reason,
      sourceUrl,
      sourceUrls: [original.sourceUrl, sourceUrl],
      derivedFrom: [
        original.id,
        ...keys.map((key) =>
          ["sentisense", s, "quarterly", reportedPeriod, key].join(":"),
        ),
      ],
    });
  };
  const { revenue, netIncome, operatingIncome, grossProfit, costOfRevenue } =
    income;
  const equal = (key: string, value: unknown) => n(value) && value === get(key);
  const dated = (key: string) => {
    const f = facts.get(key);
    return (
      f && f.filed >= reportedPeriod && (filing == null || filing === f.filed)
    );
  };
  const sameIncome = ["revenue", "netIncome", "operatingIncome"].every(
    (k) =>
      dated(k) && facts.get(k)?.accession === facts.get("revenue")?.accession,
  );
  const paired = equal("revenue", revenue) && equal("netIncome", netIncome);
  const grossIdentity =
    n(revenue) &&
    revenue > 0 &&
    n(grossProfit) &&
    n(costOfRevenue) &&
    Math.abs(revenue - grossProfit - costOfRevenue) <= 1;
  const cashTie = !!cfo && cash.operatingCashFlow === cfo.value;
  const broker = r.evidence.statementInputs;
  const supportedCash =
    broker?.period === period &&
    broker.cashFiled === cfo?.filed &&
    broker.investing != null &&
    broker.investing === cash.investingCashFlow;
  const millions = (amount: number) =>
    "$" +
    (amount / 1e6).toLocaleString("en-US", { maximumFractionDigits: 3 }) +
    " million";
  const changes = (key: Metric) => differences.find((v) => v.metric === key);
  const op = changes("operatingIncome");
  const reported =
    n(revenue) &&
    revenue > 0 &&
    n(operatingIncome) &&
    (exported
      ? matchMargin(income.operatingMarginPercent, operatingIncome, revenue)
      : (income.operatingMarginPercent == null ||
          matchMargin(
            income.operatingMarginPercent,
            operatingIncome,
            revenue,
          )) &&
        filing != null);
  const validGross =
    grossIdentity &&
    equal("costOfRevenue", costOfRevenue) &&
    equal("grossProfit", grossProfit);
  if (
    op &&
    sameIncome &&
    paired &&
    reported &&
    cashTie &&
    (validGross || (!exported && costOfRevenue == null && grossProfit == null))
  ) {
    put(
      "operatingIncome",
      op.alternative,
      "SentiSense quarterly operating income",
      ["operatingIncome"],
    );
    op.resolution = "reported";
    op.reason =
      "Selected the quarterly operating line after the revenue, net income and cash from operations matched.";
  }
  // Some companies carry a translated income block alongside unconverted
  // issuer figures. Require a separate parent-income bridge, share check,
  // two margin identities and cash corroboration before selecting the block.
  const rev = changes("revenue"),
    net = changes("netIncome");
  if (
    rev &&
    op &&
    net &&
    sameIncome &&
    reported &&
    grossIdentity &&
    cashTie &&
    supportedCash &&
    broker?.incomeFiled === facts.get("revenue")?.filed &&
    broker?.parentBridge === net.alternative &&
    net.alternative === income.bottomLineNetIncome &&
    n(income.epsDiluted) &&
    n(income.weightedAverageSharesDiluted) &&
    income.weightedAverageSharesDiluted > 0 &&
    Math.abs(
      net.alternative / income.weightedAverageSharesDiluted - income.epsDiluted,
    ) <= 0.00500001 &&
    matchMargin(income.netMarginPercent, net.alternative, rev.alternative) &&
    ["costOfRevenue", "grossProfit"].every(
      (k) =>
        dated(k) && facts.get(k)?.accession === facts.get("revenue")?.accession,
    ) &&
    n(grossProfit) &&
    n(costOfRevenue)
  ) {
    for (const d of [rev, op, net]) {
      d.resolution = "reported";
      d.reason =
        "Selected the reported income block. Its parent earnings, diluted shares, margins and cash statement reconcile.";
      put(
        d.metric,
        d.alternative,
        "SentiSense quarterly income, parent basis",
        [d.metric],
      );
    }
    put("grossProfit", grossProfit, "SentiSense quarterly gross profit", [
      "grossProfit",
    ]);
    put(
      "costOfRevenue",
      costOfRevenue,
      "SentiSense quarterly cost of revenue",
      ["costOfRevenue"],
    );
  }
  // A bank's normalized revenue can be gross, net of interest, or after a
  // provision. An inferred residual is not a verified provision.
  if (
    rev &&
    /^banks?\b/i.test(r.evidence.profile?.industry ?? "") &&
    grossIdentity &&
    grossProfit === rev.original &&
    equal("grossProfit", grossProfit) &&
    equal("costOfRevenue", costOfRevenue) &&
    equal("netIncome", netIncome)
  ) {
    rev.resolution = "separate";
    rev.reason =
      "Gross revenue and revenue after costs use different bases. Confirm interest expense and credit provisions in the bank filing.";
    const interest = get("interestExpense");
    // The gross/net interest identity supports the arithmetic only. Never call
    // the residual a provision or splice the implied amount into a trailing sum.
    if (
      broker?.period === period &&
      broker.incomeFiled === facts.get("revenue")?.filed &&
      n(interest) &&
      interest > 0 &&
      broker.interestBridge === interest &&
      interest < costOfRevenue &&
      [
        "interestExpense",
        "revenue",
        "costOfRevenue",
        "grossProfit",
        "netIncome",
      ].every(
        (k) =>
          dated(k) &&
          facts.get(k)?.accession === facts.get("revenue")?.accession,
      )
    ) {
      const net = rev.alternative - interest;
      rev.reason =
        "Subtracting " +
        millions(interest) +
        " of interest expense from gross revenue implies " +
        millions(net) +
        " net of interest. The remaining " +
        millions(net - rev.original) +
        " difference requires a filing check for credit provisions or other deductions. The trailing series keeps its original basis.";
    }
  }
  const cashDiff = changes("freeCashFlow");
  if (
    cashDiff &&
    cap &&
    cfo &&
    cashTie &&
    !changes("operatingCashFlow") &&
    paired &&
    dated("capex")
  ) {
    const spending = cfo.value - cashDiff.alternative;
    const present = Math.abs(cap.value);
    const disclosed = cash.capitalExpenditure;
    const corroborated = n(disclosed) && Math.abs(disclosed) === spending;
    const residual = repeatedSpend(r, period, fiscal, present);
    const tie = supportedCash && cash.investingCashFlow === -spending;
    if (
      spending > 0 &&
      Number.isSafeInteger(spending) &&
      n(cash.investingCashFlow) &&
      cash.investingCashFlow < 0 &&
      (disclosed == null || corroborated) &&
      supportedCash &&
      (tie || residual) &&
      (tie ||
        Math.abs(spending + cash.investingCashFlow) <=
          Math.abs(cash.investingCashFlow) * 0.01)
    ) {
      put(
        "capex",
        spending,
        "Inferred spending from reconciled operating and free cash flow",
        ["operatingCashFlow", "freeCashFlow", "investingCashFlow"],
      );
      cashDiff.resolution = "cash-proxy";
      cashDiff.reason = tie
        ? "Implied spending equals both feeds’ net investing outflow. The cash estimate remains a proxy."
        : "The prior fiscal quarters’ spending repeats in the latest quarter. The alternative cash proxy is consistent with net investing outflow.";
    } else if (spending > 0 && spending < present) {
      cashDiff.resolution = "separate";
      cashDiff.reason =
        "The other estimate deducts less spending. The operating cash less reported capital spending proxy is retained.";
    }
  } else if (
    cashDiff &&
    cfo &&
    cap &&
    !changes("operatingCashFlow") &&
    paired &&
    n(cash.operatingCashFlow) &&
    Math.abs(cash.operatingCashFlow - cfo.value) <= 1e6 &&
    cash.operatingCashFlow - cashDiff.alternative > 0 &&
    cash.operatingCashFlow - cashDiff.alternative < Math.abs(cap.value)
  ) {
    cashDiff.resolution = "separate";
    cashDiff.reason =
      "Operating cash is within rounding tolerance. Implied spending differs. The original capital spending proxy is retained.";
  }
  if (cashDiff?.resolution === "separate" && cap && n(cash.operatingCashFlow)) {
    const implied = cash.operatingCashFlow - cashDiff.alternative;
    const delta = Math.abs(cap.value) - implied;
    if (implied > 0 && delta > 0)
      cashDiff.reason +=
        " Reported spending is " +
        millions(Math.abs(cap.value)) +
        ". The other cash figure implies " +
        millions(implied) +
        ", a difference of " +
        millions(delta) +
        ".";
  }
  const reasons = Array.from(new Set(differences.map((d) => d.reason)));
  const unresolved = differences.filter(
    (d) => d.resolution === "review",
  ).length;
  const statementReview: StatementReview = {
    period,
    reportedPeriod,
    observedAt,
    compared,
    differences,
    unresolved,
    summary:
      "Quarter ending " +
      reportedPeriod +
      " · EODHD and SentiSense. " +
      reasons.join(" "),
  };
  return {
    ...r,
    facts: patches.size ? r.facts.map((f) => patches.get(f) ?? f) : r.facts,
    evidence: { ...r.evidence, statementReview },
  };
}
