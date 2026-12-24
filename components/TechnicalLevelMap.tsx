"use client";
import { useState } from "react";
import { amount, percent, dateLabel } from "@/lib/format";
import s from "./TechnicalLevelMap.module.css";
type Level = {
  name: string;
  price: number | null;
  period: string;
  asOf: string | null;
};
export default function TechnicalLevelMap({
  spot,
  currency,
  levels,
}: {
  spot: number | null;
  currency: string;
  levels: Level[];
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const valid = levels
    .filter(
      (l): l is Level & { price: number } =>
        l.price !== null &&
        Number.isFinite(l.price) &&
        l.price > 0 &&
        spot !== null &&
        Number.isFinite((l.price / spot - 1) * 100),
    )
    .sort((a, b) => b.price - a.price);
  if (!spot || !Number.isFinite(spot) || spot <= 0 || !valid.length)
    return null;
  const max = Math.max(
    5,
    ...valid.map((l) => Math.abs((l.price / spot - 1) * 100)),
  );
  const focus = valid.find((l) => l.name === selected);
  const commonDate = valid.every((l) => l.asOf === valid[0].asOf)
    ? valid[0].asOf
    : null;
  return (
    <section className={s.map}>
      <header>
        <div>
          <h3>Moving averages</h3>
          {commonDate && <p>Through {dateLabel(commonDate)}</p>}
        </div>
        <span>
          Reference <strong>{amount(spot, currency)}</strong>
        </span>
      </header>
      <div className={s.levels}>
        {valid.map((l) => {
          const distance = (l.price / spot - 1) * 100;
          return (
            <button
              key={l.name}
              type="button"
              aria-pressed={selected === l.name}
              onClick={() => setSelected(selected === l.name ? null : l.name)}
            >
              <span>
                <strong>{l.name}</strong>
                <small>{l.period}</small>
                {!commonDate && (
                  <small>
                    {l.asOf ? dateLabel(l.asOf) : "Date not supplied"}
                  </small>
                )}
              </span>
              <span className={s.track} aria-hidden="true">
                <i style={{ left: `${50 + (distance / max) * 45}%` }} />
              </span>
              <span>
                <b>{amount(l.price, currency)}</b>
                <small>
                  {distance === 0
                    ? "At reference price"
                    : `${percent(Math.abs(distance))} ${distance > 0 ? "above" : "below"} price`}
                </small>
              </span>
            </button>
          );
        })}
      </div>
      {focus && (
        <p className={s.detail} role="status">
          <strong>{focus.name}</strong> · {focus.period}. Center marks the
          reference price.{" "}
          {focus.name.includes("WMA")
            ? "Recent closes carry greater weight."
            : "Each close has equal weight."}{" "}
          Crossing an average alone does not confirm a reversal.
        </p>
      )}
    </section>
  );
}
