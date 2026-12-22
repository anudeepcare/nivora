"use client";
import ReportButton from "./ReportButton";
import { useEffect, useMemo, useState } from "react";
import { noteHints } from "@/lib/local-insight";
import Link from "next/link";
import { thesisMetrics } from "@/lib/thesis-rules";
import { researchDecision } from "@/lib/decision-research";
import { Save, BookmarkCheck, Pencil, X } from "lucide-react";
import { useProduct, useResource } from "./Session";
import { api } from "@/lib/client";
import type { Research } from "@/lib/types";
import { Notice, Source } from "./Ui";
export default function ResearchNotes({ research: r }: { research: Research }) {
  const decision = useMemo(() => researchDecision(r), [r]);
  const { demo } = useProduct(),
    preview = useMemo(() => (demo ? { documents: [] } : undefined), [demo]),
    records = useResource<{
      documents: { key: string; body: Record<string, string> }[];
    }>(
      "documents?kind=note&key=" + encodeURIComponent(r.company.symbol),
      preview,
    );
  const empty = useMemo(
    () => ({
      thesis: "",
      counterargument: "",
      condition: "",
      milestone: "",
      sourceUrl: "",
      evidenceDate: "",
      reviewDate: "",
      status: "researching",
      horizon: "long-term",
      monitorEnabled: "false",
      monitorMetric: "margin",
      monitorThreshold: "",
    }),
    [],
  );
  const [form, setForm] = useState(empty),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [editing, setEditing] = useState(false);
  useEffect(() => {
    if (editing) return;
    const found = records.data?.documents.find(
      (x) => x.key === r.company.symbol,
    );
    setForm(found ? { ...empty, ...found.body } : empty);
  }, [records.data, r.company.symbol, empty, editing]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (demo)
        throw Error(
          "Preview notes are illustrative; sign in to save your own research.",
        );
      await api("documents", {
        kind: "note",
        key: r.company.symbol,
        body: form,
      });
      setEditing(false);
      records.refresh();
      if (form.monitorEnabled === "true") {
        try {
          const result = await api<{ rows: { reason: string }[] }>(
            "thesis-monitor",
            { symbol: r.company.symbol },
          );
          setMessage(
            result.rows.map((x) => x.reason).join(" ") ||
              "Condition saved; no completed check returned.",
          );
          return;
        } catch {
          setMessage(
            "Thesis saved. The evidence check could not complete; try Check condition.",
          );
          return;
        }
      }
      setMessage(
        "Thesis saved. Your interpretation stays separate from reported evidence.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }
  async function snapshot() {
    setBusy(true);
    try {
      if (demo)
        throw Error("Snapshot saving is disabled in this design preview.");
      await api("observations", { symbol: r.company.symbol });
      setMessage(
        "Dated research snapshot saved. Later observations will not rewrite it.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Snapshot failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className={`support decision-record ${!form.thesis && !editing ? "record-empty" : ""}`}
    >
      <header className="section-heading">
        <div>
          <h2>My notes</h2>
        </div>
        <div className="note-actions">
          {!editing && form.thesis && (
            <ReportButton
              label="Private memo PDF"
              make={() => ({
                name: r.company.symbol + " Private memo",
                date: new Date().toISOString(),
                sheets: [
                  {
                    title: r.company.symbol + " / Investment memo",
                    sub: "Private · includes your saved notes",
                    rows: Object.entries({
                      Thesis: form.thesis,
                      Risk: form.counterargument,
                      Milestone: form.milestone,
                      Condition: form.condition,
                      Review: form.reviewDate,
                      Status: form.status,
                    })
                      .filter(([, value]) => value)
                      .map(([label, value]) => ({ label, value })),
                  },
                ],
              })}
            />
          )}
          <button
            className="button"
            disabled={busy || records.loading || !!records.error}
            aria-expanded={editing}
            aria-controls="thesis-editor"
            onClick={() => {
              if (editing) {
                const saved = records.data?.documents.find(
                  (x) => x.key === r.company.symbol,
                );
                setForm(saved ? { ...empty, ...saved.body } : empty);
              }
              setEditing(!editing);
              setMessage("");
            }}
          >
            <Pencil size={16} />
            {editing
              ? "Close editor"
              : form.thesis
                ? "Edit thesis"
                : "Add a note"}
          </button>
          <button className="button" disabled={busy} onClick={snapshot}>
            <BookmarkCheck size={16} />
            Save snapshot
          </button>
        </div>
      </header>
      {form.monitorEnabled === "true" && !editing && (
        <button
          className="button"
          disabled={busy || !!demo}
          onClick={async () => {
            setBusy(true);
            try {
              const result = await api<{ rows: { reason: string }[] }>(
                "thesis-monitor",
                { symbol: r.company.symbol },
              );
              setMessage(
                result.rows.map((x) => x.reason).join(" ") ||
                  "No enabled saved condition was found.",
              );
            } catch (e) {
              setMessage(e instanceof Error ? e.message : "Check unavailable");
            } finally {
              setBusy(false);
            }
          }}
        >
          Check saved condition
        </button>
      )}
      {!demo && !editing && <JournalTimeline research={r} />}
      {records.error && <Notice error>{records.error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {!editing &&
        (form.thesis ||
          form.counterargument ||
          form.condition ||
          form.milestone) && (
          <div className="thesis-summary">
            {[
              ["Reason to own", form.thesis],
              ["Counterargument", form.counterargument],
              ["Review trigger", form.condition],
              ["Next milestone", form.milestone],
            ]
              .filter(([, text]) => text)
              .map(([label, text]) => (
                <div key={label}>
                  <span>{label}</span>
                  <p>{text}</p>
                </div>
              ))}
            {form.sourceUrl && (
              <Source href={form.sourceUrl}>Saved source</Source>
            )}
          </div>
        )}
      {(form.thesis || form.condition) && (
        <div className="record-evidence-check">
          <h4>Review against current evidence</h4>
          {decision.tripwires.some((t) => t.breached) ? (
            decision.tripwires
              .filter((t) => t.breached)
              .map((t) => (
                <p key={t.id}>
                  <strong>{t.label}</strong> · {t.value.toFixed(1)}
                  {t.unit === "percent" ? "%" : "×"} · review {t.direction}{" "}
                  {t.threshold}
                  {t.unit === "percent" ? "%" : "×"}
                </p>
              ))
          ) : (
            <p>
              No available threshold is currently breached. This does not
              validate your written thesis.
            </p>
          )}
          <Link
            className="auryn-inline-link"
            href={`${demo ? "/preview" : ""}/research/${encodeURIComponent(r.company.symbol.replace("/", "-"))}?tab=Snapshot`}
          >
            Review evidence & save threshold alerts →
          </Link>
          <p className="small muted">
            Written conditions are your interpretation. These checks do not
            automatically interpret free text or monitor continuously.
          </p>
        </div>
      )}
      {editing && (
        <form id="thesis-editor" className="research-note-form" onSubmit={save}>
          <button
            className="button"
            type="button"
            disabled={!form.thesis.trim()}
            onClick={() => {
              const hints = noteHints(form.thesis);
              const next = { ...form };
              for (const k of [
                "milestone",
                "condition",
                "counterargument",
              ] as const)
                if (!next[k] && hints[k]) next[k] = hints[k].slice(0, 1500);
              setMessage(
                JSON.stringify(next) === JSON.stringify(form)
                  ? "Include a risk, time horizon or if-condition in the thesis. Existing fields stay unchanged."
                  : "Review the extracted sentences before saving.",
              );
              setForm(next);
            }}
          >
            ✦ Organize my thesis
          </button>
          <fieldset>
            <legend>Measurable thesis check</legend>
            <label>
              Metric
              <select
                value={form.monitorMetric}
                onChange={(e) =>
                  setForm({ ...form, monitorMetric: e.target.value })
                }
              >
                {Object.entries(thesisMetrics).map(([key, m]) => (
                  <option key={key} value={key}>
                    {m.label} {m.direction} ({m.unit})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Threshold
              <input
                type="number"
                step="any"
                value={form.monitorThreshold}
                onChange={(e) =>
                  setForm({ ...form, monitorThreshold: e.target.value })
                }
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={form.monitorEnabled === "true"}
                onChange={(e) =>
                  setForm({ ...form, monitorEnabled: String(e.target.checked) })
                }
              />
              Check this condition when saving; keep review events in Alerts
            </label>
            <p className="small muted">
              This evaluates one explicit financial condition. Background checks
              require the owner’s scheduled monitor; other accounts can check on
              demand. Your written thesis is never automatically marked broken.
            </p>
          </fieldset>
          <div className="two-col">
            <label>
              Reason to own
              <textarea
                value={form.thesis}
                maxLength={3000}
                onChange={(e) => setForm({ ...form, thesis: e.target.value })}
                placeholder="What gives this business an enduring advantage?"
              />
            </label>
            <label>
              Pre-mortem: how could this go wrong?
              <textarea
                value={form.counterargument}
                maxLength={2000}
                onChange={(e) =>
                  setForm({ ...form, counterargument: e.target.value })
                }
                placeholder="What could make this thesis wrong?"
              />
            </label>
            <label>
              Measurable evidence that would change your mind?
              <textarea
                value={form.condition}
                maxLength={1500}
                onChange={(e) =>
                  setForm({ ...form, condition: e.target.value })
                }
                placeholder="Name a measurable condition, not just a share-price move."
              />
            </label>
            <label>
              Next milestone
              <textarea
                value={form.milestone}
                maxLength={1500}
                onChange={(e) =>
                  setForm({ ...form, milestone: e.target.value })
                }
                placeholder="Separate delivered results from management targets."
              />
            </label>
          </div>
          <div className="form-grid">
            <label>
              Original source
              <input
                type="url"
                value={form.sourceUrl}
                placeholder="https://…"
                onChange={(e) =>
                  setForm({ ...form, sourceUrl: e.target.value })
                }
              />
            </label>
            <label>
              Evidence date
              <input
                type="date"
                value={form.evidenceDate}
                onChange={(e) =>
                  setForm({ ...form, evidenceDate: e.target.value })
                }
              />
            </label>
            <label>
              Thesis status
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {["researching", "intact", "review", "broken"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Horizon
              <select
                value={form.horizon}
                onChange={(e) => setForm({ ...form, horizon: e.target.value })}
              >
                {["tactical", "swing", "long-term"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <button className="button primary" disabled={busy}>
            <Save size={16} />
            {busy ? "Saving…" : "Save thesis"}
          </button>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => {
              const saved = records.data?.documents.find(
                (x) => x.key === r.company.symbol,
              );
              setForm(saved ? { ...empty, ...saved.body } : empty);
              setEditing(false);
            }}
          >
            <X size={15} />
            Cancel
          </button>
        </form>
      )}
    </section>
  );
}

function JournalTimeline({ research: r }: { research: Research }) {
  const [open, toggle] = useState(false);
  const result = useResource<{
    versions: Array<{ saved_at: string; body: Record<string, string> }>;
  }>(
    open ? "note-history?key=" + encodeURIComponent(r.company.symbol) : null,
    undefined,
    0,
  );
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary style={{ cursor: "pointer", paddingBlock: 12 }}>
        Decision journal · previous versions
      </summary>
      {open && (
        <>
          <p>
            Up to 20 previous versions. Comparisons use displayed closes,
            excluding dividends and trades.
          </p>
          {result.error ? (
            <Notice error>{result.error}</Notice>
          ) : result.loading ? (
            "Loading journal…"
          ) : !result.data?.versions.length ? (
            "Your next edit will keep the previous version here."
          ) : (
            result.data.versions.map((v, i) => {
              const day = v.saved_at.slice(0, 10);
              const prices = r.history
                .filter(
                  (c) =>
                    c.time.slice(0, 10) < r.retrievedAt.slice(0, 10) &&
                    Number.isFinite(c.close) &&
                    c.close > 0,
                )
                .sort((a, b) => a.time.localeCompare(b.time));
              const before = prices
                  .filter((c) => c.time.slice(0, 10) < day)
                  .at(-1),
                last = prices.at(-1);
              return (
                <details key={v.saved_at + i}>
                  <summary>
                    {day} · {v.body.status || "Research"}
                  </summary>
                  {["thesis", "counterargument", "milestone", "condition"].map(
                    (k) =>
                      typeof v.body[k] === "string" &&
                      v.body[k] && (
                        <p key={k}>
                          <strong>{k}</strong> · {v.body[k]}
                        </p>
                      ),
                  )}
                  {before &&
                    last &&
                    last.time > before.time &&
                    Date.parse(day) - Date.parse(before.time) <=
                      7 * 86400000 && (
                      <p>
                        Close to close · {before.time} to {last.time} ·{" "}
                        {((last.close / before.close - 1) * 100).toFixed(2)}%
                      </p>
                    )}
                </details>
              );
            })
          )}
        </>
      )}
    </details>
  );
}
