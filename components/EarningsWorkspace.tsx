"use client";
import RecordTable from "./RecordTable";
import type { Research } from "@/lib/types";
import { earningsSurprise } from "@/lib/research-workbench";
import { dateLabel, percent, amount } from "@/lib/format";
export default function EarningsWorkspace({
  research: r,
}: {
  research: Research;
}) {
  const day = r.retrievedAt.slice(0, 10),
    rows = (r.evidence?.earnings ?? [])
      .filter((e) => e.date <= day && (e.actual != null || e.estimate != null))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8);
  const filed = r.evidence?.filedEps;
  const future = (r.evidence?.estimates ?? [])
    .filter((e) => e.date > day)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);
  if (!rows.length && !future.length && !filed) return null;
  return (
    <section className="earnings-workspace">
      <header className="section-head">
        <div>
          <h3>Earnings</h3>
          {filed && (
            <p>
              <strong>
                GAAP diluted EPS {amount(filed.value, filed.currency)}
              </strong>{" "}
              · Quarter ended {dateLabel(filed.period)} · {filed.source}
              {filed.quarterCheck === "cross-checked" &&
                " · Q4 · statement cross-check"}
            </p>
          )}
          {rows.some((e) => e.basisReview) && (
            <p className="small muted">
              Provider EPS may include adjustments. We hide the surprise when
              the actual and estimate may use different accounting bases.
            </p>
          )}
        </div>
      </header>
      {rows.length > 0 && (
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="EPS results and surprise"
        >
          <RecordTable title="quarterly EPS">
            <table>
              <caption>Quarterly EPS</caption>
              <thead>
                <tr>
                  <th>Reported</th>
                  <th>Period end</th>
                  <th>Provider EPS</th>
                  <th>Est.</th>
                  <th>Surprise</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e, i) => {
                  const surprise = e.basisReview
                    ? null
                    : earningsSurprise(e.actual, e.estimate);
                  return (
                    <tr key={e.date + e.period + i}>
                      <td>
                        {dateLabel(e.date)}
                        {e.gaapDiluted != null &&
                          e.period !== filed?.period && (
                            <small className="block">
                              GAAP diluted EPS {amount(e.gaapDiluted, "USD")}
                            </small>
                          )}
                      </td>
                      <td>{e.period ? dateLabel(e.period) : "—"}</td>
                      <td>{e.actual?.toFixed(2) ?? "—"}</td>
                      <td>{e.estimate?.toFixed(2) ?? "—"}</td>
                      <td
                        className={
                          surprise == null
                            ? "muted"
                            : surprise < 0
                              ? "red"
                              : "green"
                        }
                      >
                        {e.basisReview ? "Review" : percent(surprise, true)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </RecordTable>
        </div>
      )}
      {future.length > 0 && (
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Future earnings estimates"
        >
          <RecordTable title="analyst estimates">
            <table>
              <caption>Analyst estimates</caption>
              <thead>
                <tr>
                  <th>Period end</th>
                  <th>Scope</th>
                  <th>Revenue</th>
                  <th>EPS</th>
                  <th>Analysts</th>
                </tr>
              </thead>
              <tbody>
                {future.map((e, i) => (
                  <tr key={e.date + e.frequency + i}>
                    <td>{dateLabel(e.date)}</td>
                    <td>{e.frequency || "Not supplied"}</td>
                    <td>
                      {e.revenue != null && e.currency
                        ? amount(e.revenue, e.currency, true)
                        : "—"}
                    </td>
                    <td className={e.eps != null && e.eps < 0 ? "red" : ""}>
                      {e.eps != null && e.currency
                        ? amount(e.eps, e.currency)
                        : "—"}
                    </td>
                    <td>{e.analysts ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </RecordTable>
        </div>
      )}
    </section>
  );
}
