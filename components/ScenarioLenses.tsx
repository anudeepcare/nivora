"use client";
import { useMemo, useSyncExternalStore } from "react";
import type { Research } from "@/lib/types";
import { aurynDecision } from "@/lib/auryn-decision";
import { selectedScenarioProjection } from "@/lib/scenario-projection";
import { extremeProjection } from "@/lib/scenario-projection";
import { scenarioResearchInput } from "@/lib/scenario-reference";
import { subscribe, selectedEnds } from "@/lib/scenario-period";
import { scenarioLenses, type ScenarioLensModel } from "@/lib/scenario-lenses";
import { dateLabel, percent, priceAmount } from "@/lib/format";
import s from "./ScenarioLenses.module.css";

type Decision = ReturnType<typeof aurynDecision>;
/** Cross-check of every qualifying bear/base/bull method on one price axis.
 * Reads existing engines only; it never feeds back into the decision or Pace. */
export default function ScenarioLenses({
  research: r,
  decision,
  hideSingle = false,
  excludeAnalyst = false,
}: {
  research: Research;
  decision?: Decision;
  /** Skip the section when only one method qualifies and it is already shown above. */
  hideSingle?: boolean;
  excludeAnalyst?: boolean;
}) {
  const now = Date.parse(r.priceObservedAt ?? r.retrievedAt);
  const d = useMemo(
    () => decision ?? aurynDecision(r, { now }),
    [decision, r, now],
  );
  const period = useSyncExternalStore(
    subscribe,
    () => selectedEnds.get(r.company.symbol) ?? "",
    () => "",
  );
  const model = useMemo<ScenarioLensModel | null>(() => {
    if (r.company.assetType !== "stock") return null;
    const outlook = selectedScenarioProjection(
      scenarioResearchInput(r),
      !!d.publishedValuation,
      period,
    );
    // Apply the same check as Atlas before including a model in the comparison.
    if (outlook.available && extremeProjection(outlook, d.reference?.price))
      return null;
    if (outlook.available)
      return {
        label:
          outlook.basis === "revenue"
            ? "AURYN revenue model"
            : outlook.multipleSource === "price-implied"
              ? "AURYN price-anchored earnings"
              : "AURYN earnings model",
        bear: outlook.cases[0].target,
        base: outlook.cases[1].target,
        bull: outlook.cases[2].target,
        end: outlook.end,
        asOf: outlook.asOf,
        note: outlook.caveat,
      };
    return d.publishedValuation
      ? {
          label:
            d.publishedValuation.basis === "cash-flow"
              ? "AURYN cash-flow model"
              : "AURYN earnings model",
          bear: d.publishedValuation.bear,
          base: d.publishedValuation.base,
          bull: d.publishedValuation.bull,
          end: d.publishedValuation.end,
          note: d.publishedValuation.assumptions,
        }
      : null;
  }, [r, d, period]);
  const view = useMemo(
    () => scenarioLenses(r, { model, now }),
    [r, model, now],
  );
  if (!view.available) return null;
  const { currency, reference } = view;
  const lenses = excludeAnalyst
    ? view.lenses.filter((lens) => lens.kind !== "analyst")
    : view.lenses;
  if (!lenses.length || (hideSingle && lenses.length < 2)) return null;
  const prices = [
    reference.price,
    ...lenses.flatMap((x) =>
      [x.bear, x.base, x.bull].filter((v): v is number => v != null),
    ),
  ];
  const low = Math.min(...prices),
    high = Math.max(...prices);
  const at = (price: number) => 2 + (96 * (price - low)) / (high - low || 1);
  const money = (v: number | null) =>
    v == null ? "—" : priceAmount(v, currency);
  const gap = (v: number) => percent((v / reference.price - 1) * 100, true);
  const labels = (kind: (typeof lenses)[number]["kind"]) => {
    if (kind === "history") return ["10th pct.", "Median", "90th pct."];
    if (kind === "risk") return ["Lower", "Reference", "Upper"];
    if (kind === "analyst") return ["Low", "Consensus", "High"];
    return ["Bear", "Base", "Bull"];
  };
  return (
    <section
      className={s.root}
      aria-label="Source ranges by horizon"
      data-agreement={view.agreement.level}
    >
      <header className={s.heading}>
        <div>
          <span className={s.eyebrow}>Supporting observations</span>
          <h3>Source ranges by horizon</h3>
        </div>
        <p>
          {lenses.length} method{lenses.length === 1 ? "" : "s"} · reference{" "}
          {money(reference.price)} · {dateLabel(reference.asOf)}
        </p>
      </header>
      <p>
        Historical ranges describe past observations. Analyst targets reflect
        opinions. Neither gives the odds of a future price.
      </p>
      <div
        className={s.plot}
        role="img"
        aria-label={`Scenario ranges by method. Current ${money(reference.price)}. ${lenses
          .map(
            (x) =>
              `${x.label}: ${labels(x.kind)[0]} ${money(x.bear)}, ${labels(x.kind)[1]} ${money(x.base)}, ${labels(x.kind)[2]} ${money(x.bull)}`,
          )
          .join(". ")}.`}
      >
        {lenses.map((x) => (
          <div className={s.row} key={x.id}>
            <div className={s.label}>
              <strong>{x.label}</strong>
              <small>{x.horizon}</small>
              {x.track && (
                <small className={s.record} data-verdict={x.track.verdict}>
                  {x.track.verdict === "too-few"
                    ? `Past check: ${x.track.inside} of ${x.track.tests} held · too few to judge`
                    : `Past check: held ${x.track.inside} of ${x.track.tests} (${x.track.hitRate.toFixed(0)}%) · ${
                        x.track.verdict === "consistent"
                          ? "in line with the 80% design"
                          : x.track.verdict === "too-narrow"
                            ? "ran narrower than the 80% design"
                            : "ran wider than the 80% design"
                      }`}
                </small>
              )}
            </div>
            <div className={s.track}>
              <i
                className={s.now}
                style={{ left: `${at(reference.price)}%` }}
              />
              {x.bear != null && x.bull != null && (
                <i
                  className={s.range}
                  style={{
                    left: `${at(x.bear)}%`,
                    width: `${Math.max(0.5, at(x.bull) - at(x.bear))}%`,
                  }}
                />
              )}
              {x.bear != null && (
                <i
                  className={s.dot}
                  data-case="bear"
                  style={{ left: `${at(x.bear)}%` }}
                />
              )}
              {x.bull != null && (
                <i
                  className={s.dot}
                  data-case="bull"
                  style={{ left: `${at(x.bull)}%` }}
                />
              )}
              <i
                className={s.dot}
                data-case="base"
                data-neutral={x.neutralBase}
                style={{ left: `${at(x.base)}%` }}
              />
            </div>
            <div className={s.values} data-method-values="">
              <span data-case="bear">
                <em>{labels(x.kind)[0]}</em>
                {money(x.bear)}
                {x.bear != null && <small>{gap(x.bear)}</small>}
              </span>
              <span data-case="base">
                <em>{labels(x.kind)[1]}</em>
                {money(x.base)}
                <small>{x.neutralBase ? "= price" : gap(x.base)}</small>
              </span>
              <span data-case="bull">
                <em>{labels(x.kind)[2]}</em>
                {money(x.bull)}
                {x.bull != null && <small>{gap(x.bull)}</small>}
              </span>
            </div>
          </div>
        ))}
        <p className={s.axis}>
          <span>{money(low)}</span>
          <span>
            <i className={s.nowKey} /> Current {money(reference.price)}
          </span>
          <span>{money(high)}</span>
        </p>
      </div>
      {view.warnings.map((warning) => (
        <p className={s.warning} role="note" key={warning}>
          {warning}
        </p>
      ))}
      <details className={s.basis}>
        <summary>How each method works &amp; its limits</summary>
        <ul>
          {lenses.map((x) => (
            <li key={x.id}>
              <strong>{x.label}</strong>
              {x.asOf ? ` · data through ${dateLabel(x.asOf)}` : ""}. {x.note}
            </li>
          ))}
        </ul>
        <p>
          Past check: each historical row is rebuilt at earlier dates using only
          prices known then and scored against what followed, one
          non-overlapping period at a time. A 10th–90th percentile range is
          designed to contain about 80% of outcomes. A past record does not
          guarantee the current range will hold.
        </p>
        <p>{view.caveat}</p>
      </details>
    </section>
  );
}
