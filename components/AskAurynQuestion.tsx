"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { useProduct } from "./Session";
import type { Evidence } from "@/lib/report";
import styles from "./AskAurynQuestion.module.css";
type Answer = {
  recordsOnly?: boolean;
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
function readableLabel(label:string) {
  const [metric,...parts]=label.split(" · ");
  const name=metric.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/^./,v=>v.toUpperCase());
  return [name,...parts.filter(v=>!/^\d{4}-\d{2}-\d{2}$/.test(v)&&v!=="instant")].join(" · ");
}
export default function AskAurynQuestion({
  symbol,
  initialQuestion = "", onReport, scenarios=false, allowNews=true,
}: {
  symbol: string;
  initialQuestion?: string; onReport?:(query:string)=>void; scenarios?:boolean; allowNews?:boolean;
}) {
  const { demo } = useProduct();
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
  const updateSearch = (next: typeof publicSearch) => {setAnswer(null);setError("");setPublicSearch(next)};
  const search =
    publicSearch.symbol === symbol
      ? publicSearch
      : { symbol, enabled: false, topic: "", days: 7 as 7 | 14 };
  const [last, setLast] = useState("");
  const fingerprint = JSON.stringify([
    symbol,
    question.trim().toLowerCase(),
    search.enabled ? [search.topic.trim(), search.days] : null,
  ]);
  const answered = !!answer && last === fingerprint;
  return (
    <section className={styles.ask} aria-label="Ask a stock question">
      <form hidden={answered && !initialQuestion}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || demo || answered) return;
          setLast(fingerprint);
          setBusy(true);
          setError("");
          setAnswer(null);
          try {
            setAnswer(
              await api<Answer>(`ask/${encodeURIComponent(symbol)}`, {
                question: question.trim().toUpperCase() === symbol ? "What is the investment case for "+symbol+"?" : question,
                ...(search.enabled
                  ? {
                      publicNewsSearch: {
                        enabled: true,
                        topic: search.topic.trim() || "company news",
                        days: search.days,
                      },
                    }
                  : {}),
              }),
            );
          } catch (e) {
            setError(
              e instanceof Error
                ? e.message
                : "Question could not be answered.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {!initialQuestion && (
          <>
            <label htmlFor={`ask-${symbol}`}>
              Ask about {symbol}
            </label>
            <textarea
              id={`ask-${symbol}`}
              value={question}
              onChange={(e) => {
                setAnswer(null);
                setError("");
                setQuestion(e.target.value);
              }}
              maxLength={1200}
              minLength={Math.min(3,symbol.length)}
              required
              disabled={busy || !!demo}
              rows={2}
              placeholder="What could drive growth, and what could go wrong?"
            />
          </>
        )}
        {!question && !initialQuestion && <div className={styles.prompts}>
          {Object.entries({"Thesis":"What is the investment case for "+symbol+"?", "Fundamentals":"How do earnings compare with operating cash flow?", "Outlook":"What could drive growth next quarter?", "Risks":"What is the main balance sheet risk for "+symbol+"?"}).map(([label,q])=>
            <button key={label} type="button" onClick={()=>setQuestion(q)}>{label}</button>)}
          {scenarios && onReport && <button type="button" onClick={()=>onReport("Scenarios")}>Bear · Base · Bull</button>}
        </div>}
        {allowNews && <label className={styles.searchOptIn}>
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
        </label>}
        {search.enabled && (
          <div className={styles.publicSearch}>
            <label htmlFor={`public-topic-${symbol}`}>Public topic (optional)</label>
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
              ; {search.days} days, up to 20 story summaries. Your question and
              portfolio stay out of this search. Do not enter private details
              in this topic. Automated privacy checks are limited. This replaces
              the ordinary news feed for this question.
            </small>
          </div>
        )}
        <div className={styles.actions}>
          <small>
            OpenAI receives your question and public sources. Do not include private financial details.
          </small>
          {onReport && <button className={styles.local} type="button" disabled={busy} onClick={()=>onReport(question)}>Search report</button>}
          <button
            type="submit"
            disabled={
              busy ||
              answered ||
              !!demo ||
              (question.trim().length < 3 && question.trim().toUpperCase() !== symbol) ||
              (search.enabled && search.topic.trim().length === 1)
            }
          >
            {busy
              ? "Reviewing evidence…"
              : answered
                ? "Answered"
                : "Ask AURYN"}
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
          <div className={styles.answerHead}><strong>{symbol} · {answer.recordsOnly ? "Report" : "Research note"}</strong>
            {!initialQuestion && <button type="button" onClick={()=>{setAnswer(null);setQuestion("");document.getElementById("ask-"+symbol)?.focus()}}>New question</button>}</div>
          <h3 className={styles.question}>{question}</h3>
          {answer.recordsOnly && <div role="status"><strong>What the records show</strong>
            <p>{answer.limitations[0]?.startsWith("The latest quarter lacks") ? answer.limitations[0] : "I couldn’t verify an AI answer for "+symbol+". Check the available records or ask about one metric."}</p></div>}
          {answer.publicNewsSearch && (
            <p>
              Public-topic search: {answer.publicNewsSearch.status} ·{" "}
              {answer.publicNewsSearch.observations} eligible observations in
              the past {answer.publicNewsSearch.days} days.
            </p>
          )}
          {answer.claims.map((claim, index) => (
            <div className={styles.claim} key={index}>
              {(index===0 || claim.kind!==answer.claims[index-1].kind) && <strong>
                {claim.kind === "interpretation"
                  ? "Why it matters"
                  : "Key takeaway"}
              </strong>}
              <p>{claim.text}</p>
              <div className={styles.highlights}>
                {claim.evidenceIds.map(id=>answer.sources.find(s=>s.id===id))
                  .filter((s):s is Evidence=>!!s && typeof s.value==="number" && !s.passage &&
                    !answer.claims.slice(0,index).some(c=>c.evidenceIds.includes(s.id)))
                  .slice(0,2).map(s=><a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer">
                    <span>{readableLabel(s.label)}</span>
                    <b>{s.value?.toLocaleString("en-US",{...(s.unit==="USD"?{style:"currency",currency:"USD"}:{}),notation:Math.abs(s.value??0)>=1e6?"compact":"standard",maximumSignificantDigits:4})}{s.unit==="USD"?"":" "+s.unit}</b>
                    <small>{/^\d{4}-\d{2}-\d{2}$/.test(s.period)?new Date(s.period+"T00:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}):s.period}</small>
                  </a>)}
              </div>
              <details className={styles.citations}><summary>View sources ({claim.evidenceIds.length})</summary>
                {claim.evidenceIds.map((id) => {
                  const source = answer.sources.find((s) => s.id === id);
                  return source ? (
                    <a
                      key={id}
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {readableLabel(source.label)} · {source.period}{" "}
                    </a>
                  ) : null;
                })}
              </details>
            </div>
          ))}
          {!!answer.facts.length && (
            <details open={answer.recordsOnly && !answer.facts.some(f=>f.passage)}><summary>All reported figures ({answer.facts.length})</summary><dl className={styles.facts}>
              {answer.facts.map((f) => (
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
                          notation: Math.abs(f.value ?? 0) >= 1e6 ? "compact" : "standard", maximumFractionDigits: 2,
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
            </dl></details>
          )}
          {!!answer.limitations.length && <details>
            <summary>What’s missing</summary>
            {answer.limitations.map((text, i) => (
              <p key={i}>{text}</p>
            ))}
          </details>}
          {!answer.claims.length && !answer.facts.length && (
            <p>No eligible evidence was available to answer this question.</p>
          )}
          <small>
            {answer.claims.length ? "AI analysis ·" : "Source records only."}
            Generated {new Date(answer.generatedAt).toLocaleString()}.
          </small>
        </div>
      )}
    </section>
  );
}
