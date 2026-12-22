"use client";
import { useState } from "react";
import Link from "next/link";

import styles from "./LocalInsight.module.css";
type Signal = { symbol: string; fact: string; source: string };
export default function DailyDesk({
  moves,
  news,
  events,
  weights,
  href,
}: {
  moves: Signal[];
  news: Signal[];
  events: Signal[];
  weights: Signal[];
  href: (s: string) => string;
}) {
  const [draft, write] = useState(""),
    [query, ask] = useState("Today's drivers");
  const q = query.toLowerCase();
  const all = [...moves, ...news, ...events, ...weights];
  const names = new Set(all.map((x) => x.symbol));
  const selected = [...names].filter((s) =>
    q.split(/[^a-z0-9/.]+/).includes(s.toLowerCase()),
  );
  const rows = /\b(buy|sell|predict|recommend|tomorrow)\b/.test(q)
    ? []
    : /earn|upcoming|event|calendar/.test(q)
      ? events
      : /news|headline/.test(q)
        ? news
        : /weight|exposure|concentrat/.test(q)
          ? weights
          : /move|driver|down|up|lost|gain|why|impact/.test(q)
            ? moves
            : selected.length
              ? all
              : [];
  const visible = rows
    .filter((x) => !selected.length || selected.includes(x.symbol))
    .slice(0, 6);
  return (
    <details className={styles.ask}>
      <summary>Explore your stocks</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft.trim());
        }}
      >
        <input
          placeholder="What moved my portfolio?"
          aria-label="Ask about today"
          maxLength={240}
          value={draft}
          onChange={(e) => write(e.target.value)}
        />
        <button>Ask</button>
      </form>
      <div className={styles.row}>
        {["Today's drivers", "Exposure", "News", "Calendar"].map((t) => (
          <button
            type="button"
            key={t}
            aria-pressed={t === query}
            onClick={() => {
              ask(t);
              write(t);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <p>
        Based on loaded holdings and followed companies. Quote times vary.
        Headlines alone cannot establish why a price moved.
      </p>
      <div aria-live="polite">
        {visible.length
          ? visible.map((x, i) => (
              <div className={styles.line} key={i}>
                <Link href={href(x.symbol)}>
                  <b>{x.symbol} ↗</b>
                </Link>
                {x.fact}
                <br />
                <small>{x.source}</small>
              </div>
            ))
          : "No matching observations. Try another topic or check the data coverage."}
      </div>
    </details>
  );
}
