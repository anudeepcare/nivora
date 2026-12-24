"use client";
import type { ReactNode } from "react";
import type { Research } from "@/lib/types";
import { dateLabel } from "@/lib/format";

import { NewsAndFilings } from "./ResearchEvidence";
export default function CompanyUpdates({
  research: r,
  preview = false,
  children,
}: {
  research: Research;
  preview?: boolean;
  children?: ReactNode;
}) {
  const next = r.evidence?.earnings
    ?.filter((x) => x.date >= r.retrievedAt.slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  return (
    <div className="depth-news" data-atlas="coverage">
      {children}
      <NewsAndFilings
        research={r}
        additionalEvidence={
          <section className="au-panel activity-evidence">
            <header className="au-panel-head">
              <h2>Reported activity</h2>
              <details data-info-disclosure className="transaction-note">
                <summary aria-label="About reported activity">ⓘ</summary>
                {next?.estimate != null && (
                  <p>Estimate currency and accounting basis not supplied.</p>
                )}
                <p>
                  Sales can reflect tax, diversification or trading plans. Check
                  roles, transaction codes and filing dates before treating a
                  named person as a company insider.
                </p>
              </details>
            </header>
            <div className="activity-items">
              <div className="activity-next">
                <h3>Next earnings</h3>
                <p className="context-note">
                  <strong>
                    {next ? dateLabel(next.date) : "No upcoming date supplied"}
                  </strong>
                </p>
                {next?.estimate != null && (
                  <p>
                    <strong>EPS estimate {next.estimate.toFixed(2)}</strong>
                  </p>
                )}
              </div>
              <div className="activity-trades">
                <h3>Transactions</h3>
                {r.evidence?.insiders?.length ? (
                  r.evidence.insiders.slice(0, 4).map((item, i) => (
                    <div className="stat-pair" key={i}>
                      <span>
                        {item.name}
                        <small className="muted">
                          {dateLabel(item.date)} ·{" "}
                          {item.code === "S"
                            ? "Sale"
                            : item.code === "P"
                              ? "Purchase"
                              : `Code ${item.code}`}
                        </small>
                      </span>
                      <strong>
                        {item.change == null
                          ? "Quantity not supplied"
                          : Math.abs(item.change).toLocaleString()}{" "}
                        {item.change != null ? "shares" : ""}
                      </strong>
                    </div>
                  ))
                ) : (
                  <p className="context-note">
                    No transaction records supplied.
                  </p>
                )}
              </div>
            </div>
          </section>
        }
      />
    </div>
  );
}
