import type { Research, Fact } from "./types";
export type Entry = { label: string; value: string; url?: string };
export type Sheet = {
  story?: { headline: string; body: string };
  title: string;
  sub: string;
  rows: Entry[];
  chart?: { label: string; points: { x: string; y: number }[]; bars?: boolean };
};
export type Book = { name: string; date: string; sheets: Sheet[] };
export type Grants = Partial<
  Record<
    | "overview"
    | "financials"
    | "value"
    | "news"
    | "technicals"
    | "business"
    | "analysts"
    | "advanced",
    boolean
  >
>;
const num = (n: number | null | undefined) =>
  n != null && Number.isFinite(n)
    ? n.toLocaleString("en-US", {
        maximumFractionDigits: Math.abs(n) >= 100000 ? 2 : 6,
      })
    : "Unavailable";
export function series(facts: Fact[], metric: string) {
  const rows = facts
    .filter(
      (f) =>
        f.metric === metric &&
        Number.isFinite(f.value) &&
        f.end &&
        ["annual", "instant"].includes(f.scope),
    )
    .sort(
      (a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed),
    );
  const latest = rows[0];
  if (!latest) return [];
  const used = new Set<string>();
  return rows
    .filter((f) => {
      if (
        f.scope !== latest.scope ||
        f.basis !== latest.basis ||
        f.unit !== latest.unit ||
        f.currency !== latest.currency ||
        used.has(f.end)
      )
        return false;
      used.add(f.end);
      return true;
    })
    .slice(0, 6)
    .reverse();
}
export function thesis(facts: Fact[]) {
  const sales = series(facts, "revenue"),
    [a, b] = sales.slice(-2);
  if (
    !a ||
    !b ||
    a.scope !== "annual" ||
    a.value <= 0 ||
    b.value <= 0 ||
    !changes(facts).some((x) => x.label === "Sales")
  )
    return;
  const pair = (key: string) =>
    [a, b].map(
      (period) =>
        series(facts, key).find(
          (f) =>
            f.start === period.start &&
            f.end === period.end &&
            f.scope === "annual" &&
            f.currency === period.currency &&
            f.unit === period.unit &&
            f.basis === period.basis,
        )?.value,
    );
  const [old, now] = pair("netIncome"),
    [, cash] = pair("operatingCashFlow");
  const pct = (v: number) => (100 * v).toFixed(1) + "%";
  const growth = b.value / a.value - 1;
  const rows: Entry[] = [];
  let headline =
    growth > 0
      ? "Sales grew. Did earnings keep up?"
      : growth < 0
        ? "Sales fell. How resilient are earnings?"
        : "Sales held steady. What changed in profit?";
  let body =
    "Sales " +
    (growth === 0
      ? "were flat"
      : (growth > 0 ? "rose " : "fell ") + pct(Math.abs(growth))) +
    " in the year ended " +
    b.end +
    ". ";
  if (old != null && now != null) {
    const m = now / b.value,
      prior = old / a.value,
      d = m - prior;
    headline =
      Math.abs(d) < 0.0005
        ? growth > 0 && old > 0 && now > old
          ? "Growth came from sales, not wider margins."
          : "Net margins barely moved."
        : d > 0
          ? "More profit per dollar of sales."
          : "Less profit per dollar of sales.";
    body +=
      "Net margin " +
      (Math.abs(d) < 0.0005
        ? "held near " + pct(m)
        : "moved from " + pct(prior) + " to " + pct(m)) +
      ".";
    rows.push({
      label: "Earnings bridge",
      value:
        "At the previous net margin, this year's sales would have produced " +
        compact(prior * b.value) +
        " " +
        b.unit +
        " of net income. Actual net income was " +
        compact(now) +
        " " +
        b.unit +
        ".",
    });
    if (cash != null && now > 0)
      rows.push({
        label: "Cash quality",
        value:
          "Operating cash flow was " +
          (cash / now).toFixed(2) +
          "x net income. " +
          (cash >= now
            ? "Operations generated enough cash to cover reported profit. Check how much remains after capital spending."
            : "Cash lagged profit. Check receivables and inventory before treating the gap as persistent."),
      });
    rows.push({
      label: "Downside test",
      value:
        "If net margin fell one percentage point on unchanged sales, annual profit would fall by " +
        compact(b.value * 0.01) +
        " " +
        b.unit +
        ". This is a sensitivity, not a forecast.",
    });
    rows.push({
      label: "Next filing",
      value:
        "Compare the next full year with " +
        pct(m) +
        " net margin. " +
        (growth > 0
          ? "Slower sales growth alongside a falling margin would weaken the growth case."
          : "Look for a recovery in sales without a further sacrifice in margin."),
    });
  } else
    body +=
      "Comparable profit figures are missing. Revenue alone cannot establish earnings quality.";
  return { headline, body, rows };
}
function compact(n: number) {
  return n.toLocaleString("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  });
}

export function changes(facts: Fact[]) {
  const result: Entry[] = [];
  for (const [metric, label] of Object.entries({
    revenue: "Sales",
    netIncome: "Profit",
    operatingCashFlow: "Operating cash flow",
    shares: "Share count",
    debt: "Debt",
  })) {
    const [a, b] = series(facts, metric).slice(-2);
    if (!a || !b) continue;
    const days = (Date.parse(b.end) - Date.parse(a.end)) / 86400000;
    if (!(days >= 350 && days <= 380)) continue;
    if (
      a.scope === "annual" &&
      (!a.start ||
        !b.start ||
        Math.abs(
          (Date.parse(b.start) - Date.parse(a.start)) / 86400000 - days,
        ) > 10)
    )
      continue;
    const unit = b.currency || b.unit;
    const amount = (n: number) =>
      unit === "USD"
        ? (n < 0 ? "-$" : "$") + compact(Math.abs(n))
        : compact(n) + " " + unit;
    const period = (date: string) =>
      new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
    const growth = a.value > 0 ? (b.value / a.value - 1) * 100 : null;
    result.push({
      label,
      value:
        amount(a.value) +
        " to " +
        amount(b.value) +
        (growth === null
          ? ""
          : "  (" + (growth > 0 ? "+" : "") + growth.toFixed(1) + "%)") +
        "  ·  " +
        period(a.end) +
        " to " +
        period(b.end),
      url: b.sourceUrl,
    });
  }
  return result;
}
export function companyBook(r: Research, g: Grants, full: boolean): Book {
  const q = r.quote,
    s = r.snapshot,
    e = r.evidence,
    date = r.retrievedAt;
  const points = (r.history || [])
    .filter(
      (c) =>
        c.time &&
        Number.isFinite(c.close) &&
        c.close > 0 &&
        c.time.slice(0, 10) < date.slice(0, 10),
    )
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(-252)
    .map((c) => ({ x: c.time, y: c.close }));
  const rows: Entry[] = [
    {
      label: q.stale ? "Older quote" : "Quote",
      value:
        num(q.price) +
        " " +
        q.currency +
        " · " +
        q.session +
        " · " +
        (q.asOf || "Time unavailable"),
    },
  ];
  if (s && g.overview)
    rows.push(
      { label: "Business", value: s.business },
      { label: "Review", value: s.existingOwner },
    );
  if (s && g.value) rows.push({ label: "Valuation", value: s.valuation });
  if (s?.monthly && g.technicals)
    rows.push({
      label: "Completed Pace",
      value:
        s.monthly.month + " · " + s.monthly.multiplier + "× planned amount",
    });
  if (g.overview && s?.risks?.[0])
    rows.push({ label: "Risk", value: s.risks[0] });
  if (g.technicals && points.length > 1) {
    const prices = points.map((x) => x.y),
      last = prices[prices.length - 1],
      high = Math.max(...prices);
    rows.push(
      {
        label: "Closing range",
        value:
          Math.min(...prices).toFixed(2) +
          " – " +
          high.toFixed(2) +
          " " +
          q.currency +
          " · " +
          prices.length +
          " observations",
      },
      {
        label: "From peak",
        value:
          ((last / high - 1) * 100).toFixed(2) + "% at the last plotted close",
      },
    );
  }
  const story = g.financials ? thesis(r.facts) : undefined;
  if (g.financials && !story && rows.length < 7)
    rows.push(...changes(r.facts).slice(0, 7 - rows.length));
  const sheets: Sheet[] = [
    {
      title: r.company.name || r.company.symbol,
      story,
      sub:
        (r.demo ? "Illustrative data · " : "") +
        r.company.symbol +
        " / Research overview",
      rows,
      chart:
        points.length > 1 && g.technicals
          ? { label: "Closing prices · " + q.currency, points }
          : undefined,
    },
  ];
  function add(
    title: string,
    sub: string,
    rows: Entry[],
    chart?: Sheet["chart"],
  ) {
    if (rows.length) sheets.push({ title, sub, rows, chart });
  }
  if (full) {
    if (g.overview && s)
      add(
        "Investment case",
        "Model observations · " + (s.financialPeriod || date.slice(0, 10)),
        [
          ...s.positives.map((value) => ({
            label: "Strength",
            value: value || "",
          })),
          ...s.risks.map((value) => ({ label: "Risk", value: value || "" })),
          { label: "Long term", value: s.horizons.longTerm },
        ].filter((x) => x.value),
      );
    if (g.financials) {
      add(
        "Inside the earnings",
        "Comparable fiscal observations · annual or point in time",
        [...(story?.rows ?? []), ...changes(r.facts)],
      );
      for (const [key, title] of Object.entries({
        revenue: "Revenue",
        netIncome: "Net income",
        operatingCashFlow: "Operating cash flow",
        eps: "Earnings per share",
        debt: "Debt",
        cash: "Cash",
        shares: "Shares outstanding",
      })) {
        const f = series(r.facts, key);
        if (!f.length) continue;
        if (f.length === 1 && story) {
          const summary = sheets.find((x) => x.title === "Inside the earnings");
          if (summary) {
            summary.rows.push({
              label: title,
              value: compact(f[0].value) + " " + f[0].unit + " · " + f[0].end,
              url: f[0].sourceUrl,
            });
            continue;
          }
        }
        const unit = f[0].unit || f[0].currency || "";
        add(
          title,
          f[0].basis + " · " + f[0].scope + " · " + unit,
          f.map((v, i) => ({
            label: v.end,
            value:
              (Math.abs(v.value) >= 1000000 ? compact(v.value) : num(v.value)) +
              (i > 0 && f[i - 1].value > 0
                ? " (" +
                  ((v.value / f[i - 1].value - 1) * 100).toFixed(1) +
                  "% vs prior shown)"
                : "") +
              " " +
              unit +
              " · " +
              v.form +
              " · filed " +
              v.filed,
            url: v.sourceUrl,
          })),
          f.length > 1
            ? {
                label: title + " · " + unit,
                bars: true,
                points: f.map((v) => ({ x: v.end, y: v.value })),
              }
            : undefined,
        );
      }
    }
    if (g.analysts && e) {
      const c = e.consensus;
      add(
        "Analyst coverage",
        "Provider observations · " + (e.updatedAt || "Date unavailable"),
        Object.entries({
          "Strong buy": c.strongBuy,
          Buy: c.buy,
          Hold: c.hold,
          Sell: c.sell,
          "Strong sell": c.strongSell,
        })
          .filter(([, v]) => v != null)
          .map(([label, n]) => ({ label, value: num(n) + " ratings" })),
      );
      add(
        "Earnings review",
        "Reported and estimated EPS · provider units",
        e.earnings
          .filter((v) => v.actual != null)
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 8)
          .map((v) => ({
            label: v.period || v.date,
            value:
              "Actual " +
              num(v.actual) +
              " · Estimate " +
              num(v.estimate) +
              " · " +
              v.date,
          })),
      );
    }
    if (g.business && e)
      add(
        "Reported holders",
        "Disclosure dates vary. Positions may have changed.",
        e.holders.slice(0, 10).map((h) => ({
          label: h.date,
          value:
            h.name +
            " · " +
            (h.shares == null
              ? "Share count unavailable"
              : compact(h.shares) + " shares"),
        })),
      );
    if (g.news)
      add(
        "Filing library",
        "Select a source to open the original disclosure.",
        r.filings
          .slice()
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 12)
          .map((f) => ({
            label: f.form,
            value: f.date + " · " + f.title,
            url: f.url,
          })),
      );
    add("Reading this report", "Scope and limitations", [
      {
        label: "Coverage",
        value:
          "Only available, permitted sections are included. Missing figures have not been replaced with zero.",
      },
      {
        label: "Price history",
        value:
          "Up to 252 observations before the report date. The latest quote may reflect a different session.",
      },
      {
        label: "Statements",
        value:
          "Each series uses the latest filing per end date with matching basis, units and scope. Changes use adjacent annual observations.",
      },
      ...(r.issues ?? [])
        .slice(0, 4)
        .map((value) => ({ label: "Data note", value })),
    ]);
  }
  return {
    name: r.company.symbol + (full ? " Research" : " Brief"),
    date,
    sheets,
  };
}
export function concentration(rows: { symbol: string; value: number }[]) {
  const totals = new Map<string, number>();
  for (const r of rows)
    if (Number.isFinite(r.value) && r.value > 0)
      totals.set(r.symbol, (totals.get(r.symbol) || 0) + r.value);
  const total = [...totals.values()].reduce((a, b) => a + b, 0);
  const items = Array.from(totals, ([symbol, value]) => ({
    symbol,
    value,
    weight: (value / total) * 100,
  })).sort((a, b) => b.value - a.value);
  return {
    items,
    total,
    top: items.slice(0, 3).reduce((a, b) => a + b.weight, 0),
    effective: items.length
      ? 10000 / items.reduce((a, b) => a + b.weight ** 2, 0)
      : 0,
  };
}

export function replay(r: Research, day: string, filings: boolean) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || day >= r.retrievedAt.slice(0, 10))
    return [];
  const rows = r.history
    .filter(
      (c) =>
        c.time.slice(0, 10) >= day &&
        c.time.slice(0, 10) < r.retrievedAt.slice(0, 10) &&
        Number.isFinite(c.close) &&
        c.close > 0,
    )
    .sort((a, b) => a.time.localeCompare(b.time));
  if (
    rows.length < 2 ||
    !(Date.parse(rows[0].time) - Date.parse(day) <= 7 * 86400000)
  )
    return [];
  const first = rows[0],
    last = rows[rows.length - 1];
  let peak = first.close,
    worst = 0;
  for (const r of rows) {
    peak = Math.max(peak, r.close);
    worst = Math.min(worst, 100 * (r.close / peak - 1));
  }
  const result: Entry[] = [
    {
      label: "Close to close",
      value:
        first.time +
        " to " +
        last.time +
        " · " +
        num(first.close) +
        " to " +
        num(last.close) +
        " " +
        r.quote.currency +
        " · " +
        (100 * (last.close / first.close - 1)).toFixed(2) +
        "%",
    },
    {
      label: "Largest drawdown",
      value:
        worst.toFixed(2) +
        "% from a running peak over " +
        rows.length +
        " observed closes",
    },
  ];
  if (filings)
    for (const f of r.filings
      .filter((f) => f.date >= day && f.date <= r.retrievedAt.slice(0, 10))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 4))
      result.push({
        label: f.form,
        value: f.date + " · " + f.title,
        url: f.url,
      });
  return result;
}
