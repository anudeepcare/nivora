"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { useProduct } from "./Session";
import type { Evidence } from "@/lib/report";
import styles from "./AskAurynQuestion.module.css";
type Answer = {
  insights?: string[];
  move?: { delta: number; currency: string };
  recordsOnly?: boolean;
  paceNote?: string;
  calculation?: string;
  publicNewsSearch?: { status: string; days: number; observations: number };
  claims: {
    text: string;
    evidenceIds: string[];
    kind?: "answer" | "interpretation";
  }[];
  facts: Evidence[];
  sources: Evidence[];
  limitations: string[];
  generatedAt: string;
};
function readableLabel(label: string) {
  const [metric, ...parts] = label.split(" · ");
  const name = metric
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (v) => v.toUpperCase());
  return [
    name,
    ...parts.filter((v) => !/^\d{4}-\d{2}-\d{2}$/.test(v) && v !== "instant"),
  ].join(" · ");
}
export default function AskAurynQuestion({
  symbol,
  initialQuestion = "",
  onReport,
  scenarios = false,
  allowNews = true,
}: {
  symbol: string;
  initialQuestion?: string;
  onReport?: (query: string) => void;
  scenarios?: boolean;
  allowNews?: boolean;
}) {
  const { demo, workspace, owner } = useProduct();
  const [question, setQuestion] = useState(initialQuestion),
    [busy, setBusy] = useState(false),
    [answer, setAnswer] = useState<Answer | null>(null),
    [error, setError] = useState("");
  const [publicSearch, setPublicSearch] = useState({
    symbol,
    enabled: false,
    topic: "",
    days: 7 as 7 | 14,
  });
  const updateSearch = (next: typeof publicSearch) => {
    setAnswer(null);
    setError("");
    setPublicSearch(next);
  };
  const search =
    publicSearch.symbol === symbol
      ? publicSearch
      : { symbol, enabled: false, topic: "", days: 7 as 7 | 14 };
  const [last, setLast] = useState("");
  const [thread, setThread] = useState<{
    symbol: string;
    owner: string;
    questions: string[];
  }>({ symbol, owner, questions: [] });
  const previous =
    thread.symbol === symbol && thread.owner === owner ? thread.questions : [];
  const [follow, setFollow] = useState("");
  const [reveal, setReveal] = useState(false);
  const move = answer?.move;
  const lots =
    move && reveal
      ? workspace?.positions.filter(
          (p) => p.symbol === symbol && p.assetType === "stock",
        )
      : undefined;
  const impact =
    move &&
    lots?.length &&
    lots.every(
      (p) => p.currency === move.currency && Number.isFinite(p.quantity),
    )
      ? lots.reduce((sum, p) => sum + p.quantity * move.delta, 0)
      : null;
  const fingerprint = JSON.stringify([
    symbol,
    question.trim().toLowerCase(),
    search.enabled ? [search.topic.trim(), search.days] : null,
  ]);
  const answered = !!answer && last === fingerprint;
  async function submit(q: string, history: string[]) {
    if (busy || demo) return;
    setBusy(true);
    setError("");
    setReveal(false);
    try {
      const result = await api<Answer>(`ask/${encodeURIComponent(symbol)}`, {
        question:
          q.trim().toUpperCase() === symbol
            ? "What is the investment case for " + symbol + "?"
            : q,
        ...(history.length ? { previous: history } : {}),
        ...(search.enabled
          ? {
              publicNewsSearch: {
                enabled: true,
                topic: search.topic.trim() || "company news",
                days: search.days,
              },
            }
          : {}),
      });
      setLast(
        JSON.stringify([
          symbol,
          q.trim().toLowerCase(),
          search.enabled ? [search.topic.trim(), search.days] : null,
        ]),
      );
      setThread({ symbol, owner, questions: history });
      setQuestion(q);
      setFollow("");
      setAnswer(result);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Question could not be answered.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.ask} aria-label="Ask a stock question">
      <form
        hidden={answered && !initialQuestion}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || demo || answered) return;
          await submit(question, []);
        }}
      >
        {!initialQuestion && (
          <>
            <label htmlFor={`ask-${symbol}`}>Ask about {symbol}</label>
            <textarea
              id={`ask-${symbol}`}
              value={question}
              onChange={(e) => {
                setAnswer(null);
                setError("");
                setQuestion(e.target.value);
              }}
              maxLength={1200}
              minLength={Math.min(3, symbol.length)}
              required
              disabled={busy || !!demo}
              rows={2}
              placeholder="What could drive growth, and what could go wrong?"
            />
          </>
        )}
        {!question && !initialQuestion && (
          <div className={styles.prompts}>
            {Object.entries({
              "Buy or wait?": "Buy now or wait?",
              Outlook: "What could drive growth next quarter?",
              Compare: "Compare " + symbol + " with ",
              Risks: "What is the main balance sheet risk for " + symbol + "?",
            }).map(([label, q]) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setQuestion(q);
                  document.getElementById("ask-" + symbol)?.focus();
                }}
              >
                {label}
              </button>
            ))}
            {scenarios && onReport && (
              <button type="button" onClick={() => onReport("Scenarios")}>
                Bear · Base · Bull
              </button>
            )}
          </div>
        )}
        <details className={styles.options}>
          <summary>
            {search.enabled ? "Options · News included" : "Options"}
          </summary>
          {allowNews && (
            <label className={styles.searchOptIn}>
              <input
                type="checkbox"
                checked={search.enabled}
                disabled={busy || !!demo}
                onChange={(e) =>
                  updateSearch({
                    symbol,
                    enabled: e.target.checked,
                    topic: "",
                    days: 7,
                  })
                }
              />
              <span>Include news</span>
            </label>
          )}
          {search.enabled && (
            <div className={styles.publicSearch}>
              <label htmlFor={`public-topic-${symbol}`}>
                Public topic (optional)
              </label>
              <input
                id={`public-topic-${symbol}`}
                name="public-topic"
                value={search.topic}
                minLength={2}
                maxLength={239 - symbol.length}
                disabled={busy || !!demo}
                onChange={(e) =>
                  updateSearch({ ...search, topic: e.target.value })
                }
                placeholder="Company news"
              />
              <label htmlFor={`public-days-${symbol}`}>News window</label>
              <select
                id={`public-days-${symbol}`}
                value={search.days}
                disabled={busy || !!demo}
                onChange={(e) =>
                  updateSearch({
                    ...search,
                    days: Number(e.target.value) as 7 | 14,
                  })
                }
              >
                <option value={7}>Past 7 days</option>
                <option value={14}>Past 14 days</option>
              </select>
              <small>
                News search uses {symbol}
                {search.topic.trim()
                  ? ` ${search.topic.trim()}`
                  : " + company news"}
                ; {search.days} days, up to 20 story summaries. Your question
                and portfolio stay out of this search. Do not enter private
                details in this topic. Automated privacy checks are limited.
                This replaces the ordinary news feed for this question.
              </small>
            </div>
          )}
          {onReport && (
            <button
              className={styles.local}
              type="button"
              disabled={busy}
              onClick={() => onReport(question)}
            >
              Search report
            </button>
          )}
        </details>
        <div className={styles.actions}>
          <small>
            OpenAI receives your question and public sources.{" "}
            {"Do not include private financial details."}
          </small>

          <button
            type="submit"
            disabled={
              busy ||
              answered ||
              !!demo ||
              (question.trim().length < 3 &&
                question.trim().toUpperCase() !== symbol) ||
              (search.enabled && search.topic.trim().length === 1)
            }
          >
            {busy ? "Reviewing evidence…" : answered ? "Answered" : "Ask AURYN"}
          </button>
        </div>
      </form>
      {demo && <p>AI questions are disabled in this design preview.</p>}
      {busy && (
        <p role="status">Reviewing the available evidence for {symbol}…</p>
      )}
      {error && <p role="alert">{error}</p>}
      {answer && (
        <div aria-live="polite" className={styles.response}>
          <div className={styles.answerHead}>
            <strong>
              {symbol} · {answer.recordsOnly ? "Report" : "Research note"}
            </strong>
            {!initialQuestion && (
              <button
                type="button"
                onClick={() => {
                  setThread({ symbol, owner, questions: [] });
                  setFollow("");
                  setError("");
                  setReveal(false);
                  setAnswer(null);
                  setQuestion("");
                  setPublicSearch({
                    symbol,
                    enabled: false,
                    days: 7,
                    topic: "",
                  });
                  requestAnimationFrame(() =>
                    document.getElementById("ask-" + symbol)?.focus(),
                  );
                }}
              >
                New question
              </button>
            )}
          </div>
          {!!previous.length && (
            <details>
              <summary>Earlier questions</summary>
              {previous.map((q, i) => (
                <p key={i}>{q}</p>
              ))}
            </details>
          )}
          <h3 className={styles.question}>{question}</h3>
          {answer.paceNote && (
            <div className={styles.pace}>
              <strong>AURYN Pace</strong>
              <p>{answer.paceNote}</p>
            </div>
          )}
          {answer.insights?.map((line, i) => (
            <p className={styles.metric} key={i}>
              {line}
            </p>
          ))}
          {move && (
            <div>
              <button type="button" onClick={() => setReveal(!reveal)}>
                {reveal
                  ? "Hide position impact"
                  : "Show my position impact on this device"}
              </button>
              {reveal && (
                <p>
                  {impact === null
                    ? "No matching position with a verified currency."
                    : "Estimated change · " +
                      impact.toLocaleString("en-US", {
                        style: "currency",
                        currency: move.currency,
                      })}
                </p>
              )}
            </div>
          )}
          {answer.recordsOnly && (
            <div role="status">
              <strong>What the records show</strong>
              <p>
                {answer.paceNote || answer.insights?.length
                  ? "AURYN calculations are shown above. AI commentary could not be verified."
                  : answer.calculation
                    ? answer.calculation +
                      " Calculated from the reported figures. AI commentary unavailable."
                    : answer.limitations[0]?.startsWith(
                          "The latest quarter lacks",
                        )
                      ? answer.limitations[0]
                      : "I couldn’t verify an AI answer for " +
                        symbol +
                        ". Check the available records or ask about one metric."}
              </p>
            </div>
          )}
          {answer.publicNewsSearch && (
            <p>
              Public-topic search: {answer.publicNewsSearch.status} ·{" "}
              {answer.publicNewsSearch.observations} eligible observations in
              the past {answer.publicNewsSearch.days} days.
            </p>
          )}
          {answer.claims.map((claim, index) => (
            <div className={styles.claim} key={index}>
              {(index === 0 ||
                claim.kind !== answer.claims[index - 1].kind) && (
                <strong>
                  {claim.kind === "interpretation"
                    ? "Why it matters"
                    : "Key takeaway"}
                </strong>
              )}
              <p>{claim.text}</p>
              <div className={styles.highlights}>
                {claim.evidenceIds
                  .map((id) => answer.sources.find((s) => s.id === id))
                  .filter(
                    (s): s is Evidence =>
                      !!s &&
                      typeof s.value === "number" &&
                      !s.passage &&
                      !answer.claims
                        .slice(0, index)
                        .some((c) => c.evidenceIds.includes(s.id)),
                  )
                  .slice(0, 2)
                  .map((s) => (
                    <a
                      key={s.id}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>{readableLabel(s.label)}</span>
                      <b>
                        {s.value?.toLocaleString("en-US", {
                          ...(s.unit === "USD"
                            ? { style: "currency", currency: "USD" }
                            : {}),
                          notation:
                            Math.abs(s.value ?? 0) >= 1e6
                              ? "compact"
                              : "standard",
                          maximumSignificantDigits: 4,
                        })}
                        {s.unit === "USD" ? "" : " " + s.unit}
                      </b>
                      <small>
                        {/^\d{4}-\d{2}-\d{2}$/.test(s.period)
                          ? new Date(
                              s.period + "T00:00:00Z",
                            ).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                              timeZone: "UTC",
                            })
                          : s.period}
                      </small>
                    </a>
                  ))}
              </div>
            </div>
          ))}
          {!!answer.sources.length && (
            <details>
              <summary>Sources ({answer.sources.length})</summary>
              <dl className={styles.facts}>
                {answer.sources.map((f) => (
                  <div key={f.id}>
                    <dt>
                      <a href={f.url} target="_blank" rel="noopener noreferrer">
                        {readableLabel(f.label)}
                      </a>
                    </dt>
                    <dd>
                      {f.passage || (
                        <>
                          {f.value?.toLocaleString(undefined, {
                            notation:
                              Math.abs(f.value ?? 0) >= 1e6
                                ? "compact"
                                : "standard",
                            maximumFractionDigits: 2,
                          })}{" "}
                          {f.unit}
                        </>
                      )}
                    </dd>
                    <small>
                      Period {f.period} ·{" "}
                      {f.id.startsWith("T-") ? "checked" : "recorded"} {f.filed}
                    </small>
                  </div>
                ))}
              </dl>
            </details>
          )}
          {!!answer.limitations.length && (
            <details>
              <summary>Coverage and limits</summary>
              {answer.limitations.map((text, i) => (
                <p key={i}>{text}</p>
              ))}
            </details>
          )}
          {!answer.paceNote &&
            !answer.insights?.length &&
            !answer.claims.length &&
            !answer.facts.length && (
              <p>No eligible evidence was available to answer this question.</p>
            )}
          <small>
            {answer.claims.length ? "AI analysis" : "Report"}·{" "}
            {new Date(answer.generatedAt).toLocaleString()}.
          </small>
          {!initialQuestion && (
            <form
              className={styles.follow}
              onSubmit={async (e) => {
                e.preventDefault();
                if (follow.trim().length >= 3)
                  await submit(follow, [...previous, question].slice(-2));
              }}
            >
              <label htmlFor={"follow-" + symbol}>Follow up on {symbol}</label>
              <textarea
                id={"follow-" + symbol}
                rows={2}
                value={follow}
                maxLength={1200}
                disabled={busy}
                onChange={(e) => setFollow(e.target.value)}
                placeholder="What would change that view?"
              />
              <small>
                OpenAI gets up to two earlier questions with this follow-up.
                {search.enabled ? " News search stays on." : ""}
              </small>
              <button type="submit" disabled={busy || follow.trim().length < 3}>
                {busy ? "Checking…" : "Ask follow-up"}
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
