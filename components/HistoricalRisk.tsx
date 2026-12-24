"use client";
import type { Research } from "@/lib/types";
import { targetsEstimates } from "@/lib/targets-estimates";
import PriceRiskCases from "./PriceRiskCases";
export default function HistoricalRisk({ research }: { research: Research }) {
  const risk = targetsEstimates(research).risk;
  return (
    <section className="studio-panel" aria-label="Historical price risk">
      <header className="section-head">
        <h3>Historical price risk</h3>
        <small>Past price outcomes · not forecasts</small>
      </header>
      {risk.available ? (
        <PriceRiskCases scenarios={risk} />
      ) : (
        <p className="muted">{risk.reason}</p>
      )}
    </section>
  );
}
