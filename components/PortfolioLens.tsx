"use client";
import { useMemo, useState } from "react";
import { concentration } from "@/lib/report30";
import ReportButton from "./ReportButton";

import styles from "./LocalInsight.module.css";
type Item = { symbol: string; value: number };
export default function PortfolioLens({
  items,
  missing,
}: {
  items: Item[];
  missing: number;
}) {
  const x = useMemo(() => concentration(items), [items]);
  const [ticker, pick] = useState(""),
    [amount, plan] = useState(""),
    [move, adjust] = useState(-10);
  const selected = x.items.find((i) => i.symbol === ticker) || x.items[0];
  const cash = Number(amount);
  if (!selected || !x.total) return null;
  const valid = Number.isFinite(cash) && cash >= 0 && cash <= 1e10;
  const dollar = (v: number) =>
    v.toLocaleString("en-US", { style: "currency", currency: "USD" });
  const label = "Top three · " + x.top.toFixed(1) + "% of priced investments";
  const detail =
    "Equivalent to " +
    x.effective.toFixed(1) +
    " equally weighted positions by concentration. This does not account for correlations.";
  const scope =
    "USD · " +
    missing +
    " unpriced excluded · excludes cash, debt and managed balances";
  return (
    <details className={styles.ask}>
      <summary>
        Contribution planner <small>{x.items.length} priced</small>
      </summary>
      <div className={styles.split}>
        <section>
          <h3>Portfolio concentration</h3>
          <p>{detail}</p>
          <p>{scope}</p>
        </section>
        <section>
          <h3>What if you invest more in {selected.symbol}?</h3>
          <div className={styles.row}>
            <select
              aria-label="Investment"
              value={selected.symbol}
              onChange={(e) => pick(e.target.value)}
            >
              {x.items.map((i) => (
                <option key={i.symbol}>{i.symbol}</option>
              ))}
            </select>
            <input
              type="number"
              min="0"
              inputMode="decimal"
              placeholder="New cash in USD"
              aria-label="New cash in USD"
              value={amount}
              onChange={(e) => plan(e.target.value)}
            />
          </div>
          {valid && cash > 0 ? (
            <>
              <label>
                {selected.symbol} price change · {move}%
                <input
                  type="range"
                  min="-90"
                  max="100"
                  value={move}
                  onChange={(e) => adjust(Number(e.target.value))}
                  style={{ width: "100%", minHeight: 44 }}
                />
              </label>
              <p aria-live="polite">
                <strong style={{ fontSize: "1.45rem", display: "block" }}>
                  {dollar(((selected.value + cash) * move) / 100)}
                </strong>
                Change in portfolio value if other holdings stay flat. Investing{" "}
                {dollar(cash)} first changes the weight from{" "}
                {selected.weight.toFixed(1)}% to{" "}
                {(((selected.value + cash) / (x.total + cash)) * 100).toFixed(
                  1,
                )}
                % before the move.
              </p>
              <p>
                The gain or loss equals {dollar(selected.value + cash)} after
                your contribution multiplied by {move}%.
              </p>
            </>
          ) : (
            <p>
              Enter a contribution above $0 and up to $10 billion to see the new
              weight and test a price move.
            </p>
          )}
        </section>
      </div>
      <ReportButton
        label="Download private portfolio PDF"
        make={() => ({
          name: "Private Portfolio",
          date: new Date().toISOString(),
          sheets: [
            {
              title: "Portfolio X-ray",
              sub: scope,
              story: {
                headline: "Portfolio concentration",
                body:
                  label +
                  ". Your largest holding is " +
                  x.items[0].symbol +
                  " at " +
                  x.items[0].weight.toFixed(1) +
                  "%. " +
                  detail,
              },
              chart:
                x.items.length > 1
                  ? {
                      label: "Largest holdings by weight (%)",
                      bars: true,
                      points: x.items
                        .slice(0, 5)
                        .map((i) => ({ x: i.symbol, y: i.weight })),
                    }
                  : undefined,
              rows: [
                { label: "Priced holdings", value: dollar(x.total) },
                ...(valid && cash > 0
                  ? [
                      {
                        label: "Hypothetical change",
                        value:
                          selected.symbol +
                          " moving " +
                          move +
                          "% after a " +
                          dollar(cash) +
                          " contribution would change holdings by " +
                          dollar(((selected.value + cash) * move) / 100) +
                          " if other prices stay flat.",
                      },
                    ]
                  : []),
                ...x.items.map((i) => ({
                  label: i.symbol,
                  value: dollar(i.value) + " · " + i.weight.toFixed(2) + "%",
                })),
              ],
            },
          ],
        })}
      />
    </details>
  );
}
