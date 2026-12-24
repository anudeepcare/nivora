"use client";
import type { Research } from "@/lib/types";
import { targetsEstimates } from "@/lib/targets-estimates";
import PriceRiskCases from "./PriceRiskCases";
export default function HistoricalRisk({ research }: { research: Research }) {
  const risk = targetsEstimates(research).risk;
  return (
    <section className="studio-panel" aria-label="Historical price risk">
      {risk.available ? (
        <PriceRiskCases scenarios={risk} />
      ) : (
        <>
          <h3>Historical price risk</h3>
          <p className="muted">{risk.reason}</p>
        </>
      )}
    </section>
  );
}
