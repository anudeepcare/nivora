"use client";
import RecordTable from "./RecordTable";
import layout from "./OwnershipPicture.module.css";
import { Help } from "./Ui";
import type { Research } from "@/lib/types";
import { percent, dateLabel } from "@/lib/format";
export default function OwnershipPicture({
  research: r,
  sourceRecords = false,
  showEmpty = false,
}: {
  research: Research;
  sourceRecords?: boolean;
  showEmpty?: boolean;
}) {
  const e = r.evidence;
  if (
    !e ||
    (e.ownership.institutions == null &&
      e.ownership.insiders == null &&
      !e.holders.length)
  )
    return showEmpty ? (
      <section
        className="ownership-picture"
        data-atlas="ownership"
        role="status"
      >
        <h2>Ownership</h2>
        <p>
          This preview has no reported institutional or insider holdings for{" "}
          {r.company.symbol}.
        </p>
      </section>
    ) : null;
  if (sourceRecords)
    return (
      <section
        className="ownership-picture"
        data-atlas="ownership"
        aria-label="Additional dated ownership source records"
      >
        <header className="section-head">
          <h3>
            Ownership totals{" "}
            <Help label="Additional source records">
              <p
                className="small muted"
                data-source-ref={e.source || undefined}
              >
                Aggregate reporting date not supplied. Retrieval time is not the
                reporting date. Dates and share bases can differ by filing.
              </p>
              These positions are delayed disclosures, not live buying or
              selling.
            </Help>
          </h3>
          <small className="muted">Date not supplied</small>
        </header>
        <dl className={`ownership-source-aggregates ${layout.aggregates}`}>
          <div>
            <dt>Institutions</dt>
            <dd>{percent(e.ownership.institutions)}</dd>
          </div>
          <div>
            <dt>Insiders</dt>
            <dd>{percent(e.ownership.insiders)}</dd>
          </div>
        </dl>

        {e.holders.length > 0 && (
          <details data-research-disclosure>
            <summary>Additional source records · {e.holders.length}</summary>
            <div
              className={`table-scroll ${layout.scroll}`}
              tabIndex={0}
              role="region"
              aria-label="Reported ownership positions"
            >
              <RecordTable title="reported holdings">
                <table className={layout.table}>
                  <caption>Delayed positions by filing date</caption>
                  <thead>
                    <tr>
                      <th scope="col">Holder</th>
                      <th scope="col">Reported date</th>
                      <th scope="col">Shares</th>
                      <th scope="col">Reported ownership</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.holders.map((h, i) => (
                      <tr key={h.name + h.date + i}>
                        <th scope="row">{h.name}</th>
                        <td data-field="Reported">{dateLabel(h.date)}</td>
                        <td data-field="Shares">
                          {h.shares?.toLocaleString() ?? "—"}
                        </td>
                        <td data-field="Ownership">
                          {h.percent != null &&
                            h.percent >= 0 &&
                            h.percent <= 100 && (
                              <meter
                                className="holder-share"
                                min="0"
                                max="100"
                                value={h.percent}
                                aria-label={h.name + " ownership percentage"}
                              />
                            )}{" "}
                          {percent(h.percent)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </RecordTable>
            </div>
          </details>
        )}
      </section>
    );
  const largest = e.holders.reduce<(typeof e.holders)[number] | null>(
    (best, holder) =>
      holder.percent != null &&
      (best?.percent == null || holder.percent > best.percent)
        ? holder
        : best,
    null,
  );
  return (
    <section data-atlas="ownership" className="ownership-picture">
      <header className="section-head">
        <h3>
          Reported ownership{" "}
          <Help label="Reported ownership">
            Different reporting dates and share classes may limit comparability.
            Ownership is not proof of a moat or a return forecast.
          </Help>
        </h3>
      </header>
      <div className="context-highlights">
        <div>
          <span>
            Institutions{" "}
            <Help label="Institutional ownership">
              Reported institutional ownership can exceed 100% because of
              lending, short interest, reporting dates and different share
              bases. It is not evidence of current buying.
            </Help>
          </span>
          <strong>{percent(e.ownership.institutions)}</strong>
        </div>
        <div>
          <span>
            Insiders{" "}
            <Help label="Insider ownership">
              Reported insider holdings are separate from reported transactions.
              Compare filing dates before drawing a conclusion.
            </Help>
          </span>
          <strong>{percent(e.ownership.insiders)}</strong>
        </div>
      </div>
      {largest && (
        <p className="ownership-leading">
          <strong>Largest supplied holder: {largest.name}</strong>
          <span>
            {percent(largest.percent)} · reported {dateLabel(largest.date)}
          </span>
        </p>
      )}
      {e.holders.length > 0 && (
        <div
          className={`table-scroll ${layout.scroll}`}
          tabIndex={0}
          role="region"
          aria-label="Reported ownership positions"
        >
          <RecordTable title="ownership positions">
            <table className={layout.table}>
              <caption>
                Reported positions are delayed disclosures, not live buying or
                selling.
              </caption>
              <thead>
                <tr>
                  <th>Holder</th>
                  <th>Reported date</th>
                  <th>Shares</th>
                  <th>Ownership</th>
                </tr>
              </thead>
              <tbody>
                {e.holders.slice(0, 8).map((h, i) => (
                  <tr key={h.name + i}>
                    <th>{h.name}</th>
                    <td data-field="Reported">{dateLabel(h.date)}</td>
                    <td data-field="Shares">
                      {h.shares?.toLocaleString() ?? "—"}
                    </td>
                    <td data-field="Ownership">
                      {h.percent != null &&
                        h.percent >= 0 &&
                        h.percent <= 100 && (
                          <meter
                            className="holder-share"
                            min="0"
                            max="100"
                            value={h.percent}
                            aria-label={h.name + " ownership percentage"}
                          />
                        )}{" "}
                      {percent(h.percent)}
                    </td>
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
