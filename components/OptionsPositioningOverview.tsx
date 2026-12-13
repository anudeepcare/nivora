"use client";
import { useMemo } from "react";
import { Activity, ArrowLeftRight, Layers, MoveHorizontal } from "lucide-react";
import { optionsPositioning } from "@/lib/options-positioning";
import { dateLabel } from "@/lib/format";
import styles from "./OptionsPositioningOverview.module.css";
const number = (n: number | null) =>
  n == null
    ? "Not supplied"
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);
export default function OptionsPositioningOverview({
  data,
}: {
  data: unknown;
}) {
  const p = useMemo(() => optionsPositioning(data), [data]);
  const maximum = Math.max(
    0,
    ...p.contracts.flatMap((c) => (c.volume == null ? [] : [c.volume])),
  );
  const wallMax = Math.max(1, ...p.walls.rows.map((row) => row.oi));
  const strikeGroups = new Map<number, { Put: number[]; Call: number[] }>();
  for (const row of p.walls.rows) {
    const group = strikeGroups.get(row.strike) ?? { Put: [], Call: [] };
    group[row.side === "Put" ? "Put" : "Call"].push(row.oi);
    strikeGroups.set(row.strike, group);
  }
  const sides = ["Put", "Call"] as const;
  const tiles = [
    ["ATM implied volatility", p.metrics.atmIv, "%", Activity, "volatility"],
    ["Put / call volume", p.metrics.pcVol, "×", ArrowLeftRight, "volume"],
    ["Put / call open interest", p.metrics.pcOi, "×", Layers, "interest"],
    [
      "1-day expected move · 90% range",
      p.metrics.expectedMove,
      "%",
      MoveHorizontal,
      "range",
    ],
  ] as const;
  return (
    <section
      className={styles.root}
      aria-label="Options positioning overview"
      data-atlas="options"
    >
      <header>
        <h3>Session snapshot</h3>
        <span>{p.asOf ? dateLabel(p.asOf) : "Snapshot date not supplied"}</span>
        <details data-info-disclosure>
          <summary aria-label="About options observations">ⓘ</summary>
          <p>
            End-of-day observations, not executable prices. Calls and puts do
            not reveal trade direction; the expected range is not guaranteed.
          </p>
        </details>
      </header>
      <div className={styles.metrics} data-quote-metrics="">
        {tiles.map(([label, value, unit, Icon, family]) => (
          <article key={label} data-family={family}>
            <span>
              <Icon size={16} aria-hidden="true" />
              {label}
            </span>
            <strong>
              {number(value)}
              {value != null ? unit : ""}
            </strong>
          </article>
        ))}
      </div>
      <section
        className={styles.volume}
        aria-label="Reported call and put volume"
      >
        <header>
          <h4>Reported volume</h4>
          <span className={styles.legend}>
            <span data-side="Call">
              <i aria-hidden="true" />
              Calls {number(p.call)}
            </span>
            <span data-side="Put">
              <i aria-hidden="true" />
              Puts {number(p.put)}
            </span>
          </span>
        </header>
        {p.callShare != null ? (
          <div
            className={styles.split}
            role="img"
            aria-label={`Calls ${(p.callShare * 100).toFixed(1)}%, puts ${((1 - p.callShare) * 100).toFixed(1)}% of supplied volume`}
          >
            <i style={{ width: `${p.callShare * 100}%` }} />
            <b style={{ width: `${(1 - p.callShare) * 100}%` }} />
          </div>
        ) : (
          <p>
            Volume split unavailable: both nonnegative readings and a positive
            total are required.
          </p>
        )}
      </section>
      <div className={styles.positionGrid} data-contracts="">
        <section
          className={styles.volume}
          aria-label="Reported open-interest concentrations"
        >
          <header>
            <h4>Open-interest concentrations</h4>
            <span>
              {p.walls.expiry
                ? `Expiry ${dateLabel(p.walls.expiry)}`
                : "Expiry not supplied"}
            </span>
          </header>
          {p.walls.rows.length ? (
            <div
              className={styles.scroll}
              tabIndex={0}
              role="region"
              aria-label="Reported strike open interest"
            >
              <div className={styles.strikeHead} aria-hidden="true">
                <span>Puts</span>
                <span>Strike</span>
                <span>Calls</span>
              </div>
              {[...strikeGroups].map(([strike, group]) => (
                <div className={styles.strikeRow} key={strike}>
                  <strong className={styles.strike}>${number(strike)}</strong>
                  {sides.map((side) => (
                    <div className={styles.wall} data-side={side} key={side}>
                      {group[side].length ? (
                        group[side].map((value, index) => (
                          <div className={styles.wallReading} key={index}>
                            <span>{number(value)}</span>
                            <div
                              className={styles.wallMeter}
                              role="meter"
                              aria-label={`${side} ${number(strike)} open interest`}
                              aria-valuemin={0}
                              aria-valuemax={wallMax}
                              aria-valuenow={value}
                            >
                              <span
                                style={{ width: `${(value / wallMax) * 100}%` }}
                              />
                            </div>
                          </div>
                        ))
                      ) : (
                        <span
                          className={styles.unreported}
                          aria-label={`${side} not supplied`}
                        >
                          —
                        </span>
                      )}
                      <span className="sr-only">{side} open interest</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <p>No dated strike-level concentrations supplied.</p>
          )}
          <p>
            {p.walls.maxPain != null && (
              <>Reported max pain ${number(p.walls.maxPain)} · </>
            )}
            Colors distinguish contract types, not trade direction. Open
            interest does not show dealer gamma. Partial chain only.
          </p>
        </section>
        <section
          className={styles.activity}
          aria-label="Reported unusual contract activity"
        >
          <header>
            <h4>Reported contract activity</h4>
            <span>
              {p.contracts.length} supplied{" "}
              {p.contracts.length === 1 ? "contract" : "contracts"}
            </span>
          </header>
          {p.contracts.length > 0 && (
            <p>
              Shading shows reported volume. This is not a full option chain.
            </p>
          )}
          {p.contracts.length ? (
            <div
              className={styles.scroll}
              tabIndex={0}
              role="region"
              aria-label="Contract activity list"
            >
              <ul className={styles.contractList}>
                {p.contracts.map((c) => (
                  <li key={c.contract}>
                    <details>
                      <summary
                        style={{
                          background:
                            c.volume != null && maximum > 0
                              ? `color-mix(in srgb, var(--plaid-violet, var(--blue)) ${Math.round((c.volume / maximum) * 6)}%, transparent)`
                              : undefined,
                        }}
                      >
                        <span>{dateLabel(c.expiry)}</span>
                        <span
                          className={styles.contractSide}
                          data-side={c.type}
                        >
                          {c.type}
                        </span>
                        <strong>${number(c.strike)}</strong>
                        <span>Volume {number(c.volume)}</span>
                      </summary>
                      <p>
                        {c.contract}
                        <br />
                        Open interest {number(c.oi)}
                      </p>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p>No dated, unambiguous contract observations supplied.</p>
          )}
          {!!p.omitted && (
            <small>
              {p.omitted} incomplete or ambiguous contract records omitted from
              the activity list; available source fields remain in the table
              below.
            </small>
          )}
        </section>
      </div>
      <section
        data-atlas="prints"
        className={styles.activity}
        aria-label="Published large-print summary"
      >
        <header>
          <h4>Published large prints</h4>
          <span>Latest session · Date unavailable</span>
        </header>
        <dl className={styles.printMetrics}>
          <div>
            <dt>Published event count</dt>
            <dd>{number(p.prints.count)}</dd>
          </div>
          <div>
            <dt>Largest premium percentile · 0–100</dt>
            <dd>{number(p.prints.percentile)}</dd>
          </div>
        </dl>
        <details className={styles.printMethod} data-quiet="">
          <summary>How large prints are measured</summary>
          <p>
            One event groups a contract’s fills into an order after the close.
            The percentile compares premium with this ticker’s trailing prints;
            it is not a probability or trade direction. This prints session may
            differ from the snapshot above. Strikes, sides and a contract-level
            tape are not supplied by this summary.
          </p>
        </details>
      </section>
    </section>
  );
}
