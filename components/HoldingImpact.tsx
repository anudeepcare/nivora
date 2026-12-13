"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, SlidersHorizontal } from "lucide-react";
import { holdingImpact } from "@/lib/holding-impact";
import { amount, percent } from "@/lib/format";
import { researchLink } from "@/lib/approved-workspace";
import s from "./HoldingImpact.module.css";

export default function HoldingImpact({
  items,
  invested,
  net,
  prefix,
}: {
  items: { symbol: string; weight: number; value: number }[];
  invested: number;
  net: number;
  prefix: string;
}) {
  const target = useSearchParams().get("impact");
  const [chosen, select] = useState("");
  const [move, adjust] = useState(0);
  const [expanded, toggle] = useState<boolean | null>(null);
  const requested = items.find((x) => x.symbol === target);
  const item = items.find((x) => x.symbol === chosen) ?? requested ?? items[0];
  if (!item) return null;
  const result = holdingImpact(item.value, invested, net, move);
  if (!result) return null;
  const open = expanded ?? !!requested;
  const tone =
    move < 0 ? "var(--red)" : move > 0 ? "var(--green)" : "var(--plaid-focus)";
  return (
    <section className={s.panel} aria-label="Portfolio impact">
      <button
        className={s.trigger}
        aria-expanded={open}
        aria-controls="impact-body"
        onClick={() => toggle(!open)}
        type="button"
      >
        <SlidersHorizontal size={19} aria-hidden />
        <strong>What if a holding moves?</strong>
        <span>
          {item.symbol} · {percent(item.weight)} of priced investments
        </span>
        <ChevronDown size={18} aria-hidden />
      </button>
      <div id="impact-body" hidden={!open}>
        <div className={s.layout}>
          <div className={s.inputs}>
            <div className={s.row}>
              <select
                aria-label="Holding to model"
                value={item.symbol}
                onChange={(event) => select(event.target.value)}
              >
                {items.map((x) => (
                  <option key={x.symbol} value={x.symbol}>
                    {x.symbol} · {amount(x.value)}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => adjust(0)} disabled={!move}>
                Reset
              </button>
            </div>
            <div className={s.row}>
              <label htmlFor="impact-range">Price change</label>
              <strong style={{ color: tone }}>{percent(move, true)}</strong>
            </div>
            <input
              type="range"
              id="impact-range"
              min={-50}
              max={50}
              step={1}
              value={move}
              aria-valuetext={percent(move, true)}
              onChange={(event) => adjust(Number(event.target.value))}
              style={{ accentColor: tone }}
            />
            <div className={s.row} aria-hidden>
              <small>−50%</small>
              <small>0%</small>
              <small>+50%</small>
            </div>
          </div>
          <div className={s.results} aria-live="polite" aria-atomic>
            <span>Change in value</span>
            <b style={{ color: tone }}>
              {move > 0 ? "+" : ""}
              {amount(result.delta)}
            </b>
            <div className={s.row}>
              <span>New net value</span>
              <strong>{amount(result.nextNet)}</strong>
            </div>
            <div className={s.row}>
              <span>{item.symbol} weight</span>
              <strong>
                {percent(item.weight)} → {percent(result.nextWeight)}
              </strong>
            </div>
            <div className={s.track} aria-hidden>
              <i style={{ width: result.nextWeight + "%" }} />
              <em style={{ left: item.weight + "%" }} />
            </div>
          </div>
        </div>
        <footer>
          <small>
            Hypothetical USD values using available prices. Other holdings and
            balances stay fixed. Weights exclude cash and unpriced holdings.
          </small>
          <Link href={researchLink(item.symbol, prefix) + "?tab=Valuation"}>
            View {item.symbol} scenarios <ArrowUpRight size={15} aria-hidden />
          </Link>
        </footer>
      </div>
    </section>
  );
}
