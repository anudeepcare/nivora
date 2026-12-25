import type { Research } from "./types";
import { scenarioResearchInput } from "./scenario-reference.ts";
import {
  perspective,
  latestFinancialEvidence,
  annualRows,
} from "./analysis.ts";
import { researchDecision } from "./decision-research.ts";
import { researchOutlook, consensusOutlook } from "./outlook.ts";
import { financingContext } from "./research-integrity.ts";
import { priceRiskScenarios } from "./price-risk-scenarios.ts";
import { modelCoverage } from "./research-depth.ts";
import { listingReconciliation } from "./listing-reconciliation.ts";
export function researchBrief(r: Research) {
  const p = perspective(r),
    d = researchDecision(r),
    outlook = researchOutlook(scenarioResearchInput(r)),
    consensus = consensusOutlook(r),
    coverage = modelCoverage(r.company.symbol, r.company.assetType, {
      description: r.evidence?.profile?.description ?? r.company.description,
      sector: r.evidence?.profile?.sector || r.company.sector,
      industry: r.evidence?.profile?.industry,
    }),
    latest = latestFinancialEvidence(r).latest,
    funding = financingContext(r);
  const checks: {
    label: string;
    status: "available" | "missing" | "conflicting";
    detail: string;
  }[] = [];
  checks.push({
    label: "Reporting period",
    status: latest ? "available" : "missing",
    detail: latest
      ? `${latest.end} · ${latest.currency}`
      : "Comparable reported financial periods are unavailable.",
  });
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt),
    stamp = Date.parse(r.quote.asOf ?? ""),
    recent =
      Number.isFinite(stamp) &&
      stamp <= now + 60000 &&
      now - stamp <= 4 * 86400000 &&
      !r.quote.stale;
  checks.push({
    label: "Recent quote",
    status: recent ? "available" : "missing",
    detail: recent
      ? r.quote.asOf!
      : "A fresh, non-stale dated quote is required. Historical chart observations do not establish a current entry price.",
  });
  const listing = listingReconciliation(r),
    mismatch = listing.status === "conflicting";
  checks.push({
    label: "Listing reconciliation",
    status: listing.status,
    detail: listing.detail,
  });
  checks.push({
    label: "Model suitability",
    status:
      coverage.classificationSource === "fallback" ? "missing" : "available",
    detail: coverage.method,
  });
  const specialist = coverage.family !== "operating-company";
  const previous = latestFinancialEvidence(r).prior;
  return {
    priceRisk: priceRiskScenarios(r),
    trajectory:
      r.company.assetType === "crypto"
        ? []
        : annualRows(r)
            .filter(
              (row) =>
                row.currency === latest?.currency &&
                row.basis === latest?.basis,
            )
            .slice(-5)
            .map((row) => ({
              end: row.end,
              currency: row.currency,
              revenue: row.revenue,
              fcf: row.fcf,
              margin: row.margin,
              shares: row.weightedShares ?? null,
            })),
    timing: {
      ma50: p.tech.ma50,
      ma200: p.tech.ma200,
      rsi: p.tech.rsi,
      trend: p.tech.trend,
    },
    businessNumbers: {
      currency: latest?.currency ?? r.quote.currency,
      revenue: latest?.revenue ?? null,
      runway: funding.investmentRunway,
      dilution: funding.dilution,
      sbcRevenue: funding.sbcRevenue,
      revenueGrowth:
        latest?.revenue != null &&
        previous?.revenue != null &&
        previous.revenue > 0
          ? (latest.revenue / previous.revenue - 1) * 100
          : null,
      fcf: latest?.fcf ?? null,
      operatingMargin:
        latest?.revenue != null &&
        latest.revenue > 0 &&
        latest.operatingIncome != null
          ? (latest.operatingIncome / latest.revenue) * 100
          : null,
    },
    scenarioEligible: outlook.available && outlook.basis === "earnings", // EPS × P/E does not use aggregate capitalization or outstanding shares.
    scenario: outlook.available
      ? {
          currency: outlook.currency,
          low: outlook.cases[0].target,
          base: outlook.cases[1].target,
          high: outlook.cases[2].target,
          asOf: outlook.asOf,
          end: outlook.end,
          years: outlook.years,
          annual: {
            low: outlook.cases[0].annual,
            base: outlook.cases[1].annual,
            high: outlook.cases[2].annual,
          },
          calculatedMultiple: outlook.calculatedMultiple === true,
        }
      : null,
    version: "research-brief-v2",
    decisionVersion: d.version,
    checks,
    coverage,
    conflicting: mismatch,
    listing,
    metrics: d.metricsAvailable,
    period: latest?.end ?? null,
    business: {
      title:
        r.company.assetType === "crypto"
          ? "Network & exposure review"
          : specialist
            ? coverage.family === "financial"
              ? "Review bank returns and credit risk"
              : latest?.fcf != null && latest.fcf < 0
                ? "Growth needs cash. Watch funding."
                : "Review the business and its funding"
            : d.stance,
      reason: specialist
        ? latest?.fcf != null && latest.fcf < 0
          ? "Investment exceeds internally generated cash. Check liquidity, financing and progress toward sustainable cash generation."
          : coverage.drivers.slice(0, 3).join(" · ")
        : (d.flags.find((x) => x.severe)?.text ??
          d.forCase[0]?.text ??
          "Review reported profitability, cash generation and funding together."),
    },
    value: {
      title:
        mismatch && !outlook.available
          ? "AURYN valuation is unavailable"
          : outlook.available
            ? "Fair value not established"
            : "Value not established",
      reason:
        mismatch && !outlook.available
          ? listing.detail
          : outlook.available
            ? "Forecast-multiple sensitivities omit a complete operating and financing plan. Build funded cases in Value; analyst targets remain separate."
            : outlook.reason,
    },
    accumulation: {
      version: p.dca.version,
      date: p.dca.confirmed?.date ?? null,
      close: p.dca.confirmed?.close ?? null,
      forming: p.dca.forming,
      drawdown: p.dca.confirmed?.drawdown ?? null,
      deviation: p.dca.confirmed?.deviation ?? null,
      multiplier: p.dca.confirmed?.multiplier ?? null,
      title: p.dca.confirmed
        ? `${p.dca.confirmed.multiplier}× · ${p.dca.confirmed.multiplier === 0 ? "Pause contributions" : "Monthly contribution condition"}`
        : "Monthly history needed",
      reason: p.dca.confirmed?.reason ?? p.dca.reason,
      month: p.dca.confirmed?.month ?? null,
    },
    risk:
      d.flags[0]?.title ??
      (specialist
        ? coverage.drivers[0]
        : "Review valuation assumptions and position concentration."),
    counterCase: d.against.slice(0, 2).map((x) => x.text),
    support: d.forCase.slice(0, 2).map((x) => x.text),
    consensus,
  };
}
