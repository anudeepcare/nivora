import { aurynDecision } from "./auryn-decision.ts";
import { scenarioCases } from "./scenario-cases.ts";
import {
  companyBook,
  thesis,
  series,
  changes,
  type Sheet,
  type Grants,
  type Entry,
} from "./report30.ts";
import type { Research } from "./types";
const fmt = (v: number) =>
  v.toLocaleString("en-US", {
    maximumFractionDigits: 2,
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
  });
const delta = (v: number, b: number) => ((v / b - 1) * 100).toFixed(1) + "%";
function sentence(value: string) {
  const t = value.replace(/\s+/g, " ").trim();
  return t.length <= 610 ? t : t.slice(0, 608).replace(/\s+\S*$/, "") + "…";
}
export function researchDesk(r: Research, g: Grants) {
  const company = r.company,
    stock = company.assetType === "stock",
    now = Date.parse(r.priceObservedAt || r.retrievedAt);
  const overview: Entry[] = [],
    timing: Entry[] = [],
    risks: Entry[] = [],
    valuation: Entry[] = [],
    business: Entry[] = [],
    cash: Entry[] = [];
  const points: { x: string; y: number }[] = [];
  const result = { overview, timing, risks, valuation, business, cash, points };
  if (!stock) return result;
  if (g.business || g.overview) {
    const description = company.description || r.evidence?.profile?.description;
    if (description)
      business.push({
        label: "What it does",
        value: sentence(description),
        url: company.website,
      });
    const industry = [company.sector, r.evidence?.profile?.industry]
      .filter(Boolean)
      .join(" / ");
    if (industry) business.push({ label: "Industry", value: industry });
  }
  if (g.financials) {
    const facts = r.facts ?? [],
      t = thesis(facts);
    if (t) cash.push({ label: "Operating story", value: t.body }, ...t.rows);
    const flow = series(facts, "operatingCashFlow").at(-1);
    if (flow && flow.start && flow.scope === "annual") {
      const cap = series(facts, "capex").find(
        (f) =>
          f.start === flow.start &&
          f.end === flow.end &&
          f.basis === flow.basis &&
          f.currency === flow.currency &&
          f.unit === flow.unit,
      );
      if (cap) {
        const free = flow.value - Math.abs(cap.value);
        cash.push({
          label: "After capex",
          value:
            fmt(flow.value) +
            " operating cash less " +
            fmt(Math.abs(cap.value)) +
            " capital spending = " +
            fmt(free) +
            " " +
            flow.unit +
            " for the year ended " +
            flow.end +
            ". " +
            (free < 0
              ? "Check the cash balance and financing needs."
              : "This is before financing and distributions."),
          url: flow.sourceUrl,
        });
      }
    }
  }
  if (!g.overview && !g.value && !g.technicals) return result;
  try {
    const d = aurynDecision(r, { now }),
      p = d.pace,
      ref = d.reference;
    if (g.overview) {
      overview.push(
        { label: "Decision Atlas", value: d.headline },
        { label: "New capital", value: d.actionLabels.entry },
        { label: "Existing holder", value: d.actionLabels.holding },
      );
      if (d.explanation.detail !== d.headline)
        overview.push({ label: "Why", value: d.explanation.detail });
      for (const v of d.reasons.slice(0, 3))
        business.push({ label: "Evidence", value: v });
      for (const v of d.risks.slice(0, 4))
        risks.push({ label: "Risk", value: v });
      for (const v of d.changeConditions.slice(0, 3))
        risks.push({ label: "Review trigger", value: v });
    }
    if (g.technicals) {
      if (p.historicalLevel != null)
        timing.push({
          label: "Completed Pace",
          value: "P" + p.historicalLevel + " · " + p.historicalDate,
        });
      if (p.provisional && p.level != null)
        timing.push({
          label: "Forming Pace",
          value:
            "P" + p.level + " · " + p.date + " · May change before month-end.",
        });
      timing.push({
        label: "Eligible Pace",
        value:
          p.eligibleLevel == null
            ? "Insufficient recent evidence for a current level."
            : "P" +
              p.eligibleLevel +
              (p.awaitingClose
                ? " · Higher level awaits confirmation."
                : " · Monthly contribution discipline, separate from valuation."),
      });
    }
    if (g.value) {
      const cases = scenarioCases(r, d);
      if (
        ref &&
        ref.price > 0 &&
        cases &&
        [cases.bear, cases.base, cases.bull].every(
          (n) => Number.isFinite(n) && n >= 0,
        )
      ) {
        const scope =
          cases.kind === "model"
            ? "Model sensitivity"
            : cases.kind === "history"
              ? "Historical return scenarios"
              : "Analyst range";
        valuation.push({
          label: scope,
          value:
            cases.source +
            " · " +
            ref.currency +
            " " +
            fmt(ref.price) +
            " reference · " +
            ref.asOf.slice(0, 10) +
            ". " +
            (cases.kind === "model"
              ? "These are assumptions, not forecasts."
              : "This is not an independent estimate of intrinsic value."),
        });
        for (const [label, n] of [
          ["Bear", cases.bear],
          ["Base", cases.base],
          ["Bull", cases.bull],
        ] as const) {
          points.push({ x: label, y: n });
          valuation.push({
            label,
            value:
              fmt(n) +
              " " +
              ref.currency +
              " · " +
              delta(n, ref.price) +
              " vs reference",
          });
        }
        if (
          d.valuation &&
          cases.kind === "model" &&
          cases.base === d.valuation.base
        )
          valuation.push(
            { label: "Model horizon", value: d.horizon },
            { label: "Assumptions", value: d.valuation.assumptions },
          );
        valuation.push({
          label: "Reading the range",
          value:
            "The reference is " +
            (ref.price > cases.base
              ? "above"
              : ref.price === cases.base
                ? "at"
                : "below") +
            " the midpoint case. The gap from bear to bull is " +
            fmt(cases.bull - cases.bear) +
            " " +
            ref.currency +
            " per share. The endpoints are not maximum losses or gains.",
        });
      } else
        valuation.push({
          label: "Valuation limits",
          value:
            "No comparable range with a dated price reference. Review the reporting period, currency and available estimates before using a target.",
        });
    }
  } catch {
    if (g.overview)
      overview.push({
        label: "Coverage",
        value:
          "The decision model could not be completed with this report. Check the underlying disclosures.",
      });
  }
  return result;
}
export function equityBook(r: Research, g: Grants) {
  const book = companyBook(r, g, true);
  if (r.company.assetType !== "stock") return book;
  const d = researchDesk(r, g),
    front = book.sheets[0],
    extra: Sheet[] = [];
  const add = (
    title: string,
    sub: string,
    rows: Entry[],
    chart?: Sheet["chart"],
  ) => {
    if (rows.length) extra.push({ title, sub, rows, chart });
  };
  const stamp =
    (r.demo ? "ILLUSTRATIVE  /  " : "") + r.company.symbol + "   /   ";
  const first = front.rows[0];
  if (d.overview.length) {
    front.rows = [first, ...d.overview.slice(1, 3)];
    front.story = {
      headline: "The investment case",
      body: [
        sentence(d.overview[0].value),
        d.cash.find((x) => x.label === "Operating story")?.value,
      ]
        .filter(Boolean)
        .join(" "),
    };
  }
  const drivers = d.business.slice();
  const assumptions = d.valuation.filter((x) =>
    ["Assumptions", "Model horizon"].includes(x.label),
  );
  const risk = d.risks.find((row) => row.label === "Risk");
  if (front.story && risk && front.story.body.length + risk.value.length < 450)
    front.story.body += " Key risk: " + sentence(risk.value);
  if (d.points.length === 3) {
    const [low, mid, high] = d.points.map((p) => p.y);
    const model =
      assumptions.length > 0 &&
      d.valuation.some(
        (x) => x.label === "Model horizon" && x.value.includes("cash-flow"),
      );
    const gap = mid > 0 ? fmt(((high - low) / mid) * 100) : null;
    if (gap)
      drivers.push({
        label: "Valuation uncertainty",
        value:
          "The distance between the low and high cases amounts to " +
          gap +
          "% of the middle case. " +
          (model
            ? "That spread reflects how sensitive today's value is to future cash generation and the return investors require."
            : "The range describes alternative outcomes. It gives no probability of reaching them."),
      });
    if (model)
      assumptions.push(
        {
          label: "Bear case",
          value:
            "Lower initial cash flow and slower growth reduce value. A higher required return cuts the present value of distant cash flows. Watch for rising capital spending without a matching increase in operating cash.",
        },
        {
          label: "Base case",
          value:
            "The model combines recent sales and free cash flow growth. If margins fall, that proxy can overstate future cash per share.",
        },
        {
          label: "Bull case",
          value:
            "A lower required return and faster long-run growth lift the value of later years. Sustained cash generation after reinvestment would support this case. Share issuance can dilute that benefit.",
        },
      );
  }
  add(
    "Business and operating drivers",
    stamp + "Company profile and reported performance",
    drivers,
  );
  add(
    "Earnings and cash conversion",
    stamp + "Annual statements and operating sensitivities",
    d.cash.filter((row) => !front.story || row.label !== "Operating story"),
  );
  const pts = d.points;
  add(
    "What the price implies",
    stamp + "Three scenarios and the inputs behind them",
    d.valuation.filter((x) => !assumptions.includes(x)),
    pts.length === 3 && pts.every((p) => Number.isFinite(p.y))
      ? {
          bars: true,
          label: "Scenario price  /  " + r.quote.currency,
          points: pts,
        }
      : undefined,
  );
  add(
    "What would change the outcome?",
    stamp + "Scenario analysis and model limits",
    assumptions,
  );
  add(
    "Decision Atlas and Pace",
    stamp + "Separate business evidence from monthly timing",
    [...d.overview.slice(3), ...d.timing, ...d.risks],
  );
  const links: Entry[] = [];
  if (g.financials)
    for (const x of [...(r.facts ?? [])].sort((a, b) =>
      b.filed.localeCompare(a.filed),
    ))
      if (
        x.sourceUrl?.startsWith("https://") &&
        !links.some((v) => v.url === x.sourceUrl) &&
        links.length < 5
      )
        links.push({
          label: x.form,
          value: "Filed " + x.filed + " · period ended " + x.end,
          url: x.sourceUrl,
        });
  if (g.news || g.business)
    for (const x of [...(r.filings ?? [])]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 4))
      if (!links.some((v) => v.url === x.url))
        links.push({
          label: x.form,
          value: x.date + " · " + x.title,
          url: x.url,
        });
  if (r.historySource && g.technicals)
    links.push({ label: "Prices", value: r.historySource });
  links.push({
    label: "Report timestamp",
    value:
      r.retrievedAt +
      " · Verify the dates on the individual statements. No personal positions or notes are included.",
  });
  add(
    "Evidence and filing dates",
    stamp + "Sources available in this report",
    links,
  );
  const appendix = book.sheets
    .slice(1)
    .filter((x) => x.title !== "Investment case");
  const bridge = appendix.find((x) => x.title === "Inside the earnings");
  if (bridge) {
    bridge.rows = bridge.rows.filter(
      (x) => !d.cash.some((y) => y.label === x.label),
    );
    bridge.title = "Year-over-year changes";
  }
  const sources = extra.pop()!;
  const tail = appendix.filter((x) => x.rows.length);
  const method = tail.find((x) => x.title === "Reading this report");
  if (method) sources.rows.push(...method.rows);
  if (
    bridge &&
    bridge.rows.length &&
    drivers.length < 7 &&
    bridge.rows.length <= 6
  ) {
    drivers.push(...bridge.rows);
    bridge.rows = [];
  }
  book.sheets = [
    front,
    ...extra,
    ...tail.filter((x) => x !== method && x.rows.length),
    sources,
  ];
  return book;
}
