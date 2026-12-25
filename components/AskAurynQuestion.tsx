"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { useProduct } from "./Session";
import type { Evidence } from "@/lib/report";
import styles from "./AskAurynQuestion.module.css";
import type { WebResearch, AskMetric } from "@/lib/ask-web";
type Answer = {
  webResearch?: WebResearch;
  metricCards?: AskMetric[];
  insights?: string[];
  move?: { delta: number; currency: string };
  recordsOnly?: boolean;
  recordNotice?: string;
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
type QuestionProps = {
  symbol: string;
  allowWeb?: boolean;
  initialQuestion?: string;
  screen?: string;
};
export default function AskAurynQuestion(props: QuestionProps) {
  const { owner } = useProduct();
  // A sign-out, account switch or company change must not show a previous
  // session's question or response.
  return (
    <QuestionPane
      key={JSON.stringify([owner, props.symbol, props.initialQuestion])}
      {...props}
    />
  );
}
function QuestionPane({
  symbol,
  allowWeb = false,
  initialQuestion = "",
  screen = "Research",
}: QuestionProps) {
  const { demo, workspace, owner } = useProduct();
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );
  const [question, setQuestion] = useState(initialQuestion),
    [busy, setBusy] = useState(false),
    [answer, setAnswer] = useState<Answer | null>(null),
    [error, setError] = useState("");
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
  const [includeWeb, setIncludeWeb] = useState(false);
  const canCheck = allowWeb && !demo && !symbol.includes("/");
  const web = answer?.webResearch;
  const sources =
    answer?.sources.filter((s) => !web || !s.id.startsWith("W-")) ?? [];
  const citeIds = new Set(answer?.claims.flatMap((c) => c.evidenceIds));
  const webChoice = canCheck && (
    <div className={styles.webChoice}>
      <button
        type="button"
        aria-pressed={includeWeb}
        disabled={busy}
        onClick={() => setIncludeWeb(!includeWeb)}
      >
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          stroke="currentColor"
          fill="none"
          strokeWidth="1.7"
        >
          <circle cx="12" cy="12" r="9.5" />
          <ellipse cx="12" cy="12" rx="4.6" ry="9.5" />
          <path d="M2.5 12h19" />
        </svg>
        Check web sources
        <span>{includeWeb ? "On" : "Off"}</span>
      </button>
      {includeWeb && (
        <small>
          Only {symbol} goes to market data sources for headlines and filing
          records. Available SEC filing excerpts are checked too.
        </small>
      )}
    </div>
  );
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
  const fingerprint = JSON.stringify([symbol, question.trim().toLowerCase()]);
  const answered = !!answer && last === fingerprint;
  const context = /pace/i.test(screen)
    ? "What does the current Pace zone mean and what would change it?"
    : /chart|technical|indicator/i.test(screen)
      ? "What does the price trend show and where is the risk?"
      : /scenario|value/i.test(screen)
        ? "What assumptions separate the bear and bull valuation scenarios?"
        : /event|news/i.test(screen)
          ? "What recent news could affect earnings?"
          : /ownership/i.test(screen)
            ? "What changed in institutional ownership?"
            : /options/i.test(screen)
              ? "What can we tell from the options data?"
              : "How well does operating cash flow support earnings?";
  async function submit(q: string, history: string[]) {
    if (pending.current || busy || demo) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    setReveal(false);
    try {
      const result = await api<Answer>(
        `ask/${encodeURIComponent(symbol)}`,
        {
          question:
            q.trim().toUpperCase() === symbol
              ? "What is the investment case for " + symbol + "?"
              : !history.length &&
                  /^(explain( this)?|why|what does this mean|what about this)[?!.]*$/i.test(
                    q.trim(),
                  )
                ? context
                : q,
          ...(history.length ? { previous: history } : {}),
          ...(includeWeb && canCheck ? { webResearch: true } : {}),
        },
        controller.signal,
        owner || undefined,
      );
      if (controller.signal.aborted || pending.current !== controller) return;
      if (
        result.webResearch &&
        (!includeWeb ||
          !canCheck ||
          result.webResearch.symbol !== symbol.toUpperCase())
      )
        throw new Error(
          "The source check did not match this company. Please retry.",
        );
      setLast(JSON.stringify([symbol, q.trim().toLowerCase()]));
      setThread({ symbol, owner, questions: history });
      setQuestion(q);
      setFollow("");
      setAnswer(result);
    } catch (e) {
      if (!controller.signal.aborted && pending.current === controller)
        setError(
          e instanceof Error ? e.message : "Question could not be answered.",
        );
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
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
              [screen === "Research" ? "Cash flow" : "Explain " + screen]:
                context,
              "Fair value":
                "What supports Atlas fair value and what could change it?",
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
          </div>
        )}
        {!answered && webChoice}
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
                question.trim().toUpperCase() !== symbol)
            }
          >
            {busy ? "Reviewing evidence…" : answered ? "Answered" : "Ask AURYN"}
          </button>
        </div>
      </form>
      {demo && <p>AI questions are disabled in this design preview.</p>}
      {busy && (
        <div className={styles.busyRow}>
          <p role="status">Reviewing available evidence for {symbol}…</p>
          <button
            type="button"
            onClick={() => {
              pending.current?.abort();
              pending.current = null;
              setBusy(false);
              setError(
                "Question canceled. If AI had already started, the attempt may count toward your allowance.",
              );
            }}
          >
            Cancel
          </button>
        </div>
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
                  setIncludeWeb(false);
                  setThread({ symbol, owner, questions: [] });
                  setFollow("");
                  setError("");
                  setReveal(false);
                  setAnswer(null);
                  setQuestion("");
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
          {answer.insights?.map((line, i) => (
            <p className={styles.metric} key={i}>
              {line}
            </p>
          ))}
          {answer.recordsOnly && (
            <div role="status">
              <strong>What the records show</strong>
              <p>
                {answer.recordNotice ??
                  (answer.paceNote ||
                  (!answer.calculation && answer.insights?.length)
                    ? "Figures calculated by AURYN. AI commentary couldn’t be verified."
                    : answer.calculation
                      ? answer.calculation +
                        " Calculated from the reported figures. AI commentary unavailable."
                      : answer.limitations[0]?.startsWith(
                            "The latest quarter lacks",
                          )
                        ? answer.limitations[0]
                        : "I couldn’t verify an AI answer for " +
                          symbol +
                          ". Check the available records or ask about one metric.")}
              </p>
              {answer.recordNotice && answer.calculation && (
                <p className={styles.metric}>{answer.calculation}</p>
              )}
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
            <div className={styles.claim} data-lead={index === 0} key={index}>
              {(index === 0 ||
                claim.kind !== answer.claims[index - 1].kind) && (
                <strong>
                  {index === 0
                    ? "In brief"
                    : claim.kind === "interpretation"
                      ? "Why it matters"
                      : "Key takeaway"}
                </strong>
              )}
              <p>
                {claim.text}{" "}
                {web?.items
                  .filter((item) => claim.evidenceIds.includes(item.id))
                  .map((item) => (
                    <a
                      className={styles.cite}
                      key={item.id}
                      href={item.url}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {item.label.split(" · ")[0]} ↗
                    </a>
                  ))}
              </p>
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
          {!!answer.metricCards?.length && (
            <section className={styles.context}>
              <strong>{symbol} · AURYN metrics</strong>
              <dl className={styles.cards}>
                {answer.metricCards.map((card) => (
                  <div key={card.label}>
                    <dt>{card.label}</dt>
                    <dd>{card.value}</dd>
                    <small>{card.detail}</small>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {web && (
            <section className={styles.context}>
              <strong>Web sources · {web.symbol}</strong>
              <small>
                Checked {new Date(web.checkedAt).toLocaleString()} ·{" "}
                {web.items.length} records
              </small>
              {web.status !== "available" && (
                <p role="status">
                  {web.status === "partial"
                    ? "Some sources were unavailable."
                    : web.status === "empty"
                      ? "No recent eligible headlines or filings were found."
                      : "Web sources could not be checked."}
                </p>
              )}
              {web.items.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <small>
                    {item.label} · {item.period}
                    {citeIds.has(item.id) ? " · Cited" : ""}
                  </small>
                  <span>{item.passage} ↗</span>
                </a>
              ))}
              {web.excerpts && web.excerpts !== "available" && (
                <small>
                  Direct SEC filing excerpts were unavailable. Only filing
                  metadata was included.
                </small>
              )}
              {!!web.items.length && (
                <small>
                  Headlines, filing records and labeled excerpts. Open the
                  original source for the full text.
                </small>
              )}
            </section>
          )}
          {!!sources.length && (
            <details
              open={answer.recordsOnly && !web?.items.length ? true : undefined}
            >
              <summary>Sources ({sources.length})</summary>
              <dl className={styles.facts}>
                {sources.map((f) => (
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
            !answer.metricCards?.length &&
            !web?.items.length &&
            !answer.facts.length && (
              <p>No eligible evidence was available to answer this question.</p>
            )}
          <small>
            {answer.claims.length ? "AI analysis" : "Report"} ·{" "}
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
              </small>
              {webChoice}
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
