import type { IntelligenceRow } from "@/lib/sentisense-view";
import layout from "./IntelligenceTable.module.css";
import s from "./SentiSensePanels.module.css";
/** One comparison surface for every provider dataset; citations never dictate row height. */
export default function IntelligenceTable({
  rows,
  title,
  dateHeading = "Date",
}: {
  rows: IntelligenceRow[];
  title: string;
  dateHeading?: string;
}) {
  if (!rows.length) return null;
  const present = (value?: string | null) =>
    !!value?.trim() && !["Not supplied", "—", "–"].includes(value.trim());
  const number =
    /^\(?[+−-]?(?:[A-Z]{3}\s*)?[$€£¥]?\d[\d,.]*(?:[KMBT])?(?:%|×|\s[A-Z]{3})?\)?$/;
  const hasDates = rows.some((row) => present(row.date));
  const hasSummaries = rows.some((row) => present(row.text));
  // Ignore wholly absent measures. Keep the column when even one value is zero.
  const numeric = new Map<string, boolean | undefined>();
  const records = rows.map((row) => {
    const values = new Map<string, string>();
    for (const { label, value } of row.cells) {
      if (!numeric.has(label)) numeric.set(label, undefined);
      if (!present(value) || values.has(label)) continue;
      values.set(label, value);
      numeric.set(label, (numeric.get(label) ?? true) && number.test(value));
    }
    return { row, values };
  });
  const columns = Array.from(numeric.keys()).filter(
    (label) => numeric.get(label) !== undefined,
  );
  const missing = (
    <>
      <span aria-hidden="true">—</span>
      <span className={layout.assistive}>Not supplied</span>
    </>
  );
  return (
    <>
      {rows.length > 7 && (
        <label className={s.rowToggle}>
          <input type="checkbox" /> Show all {rows.length} rows
        </label>
      )}
      <div
        className={`${s.tableRegion} ${layout.viewport}`}
        tabIndex={0}
        role="region"
        aria-label={`${title} records`}
      >
        <table className={`${s.table} ${layout.table}`}>
          <caption className={layout.assistive}>
            {title}. A dash indicates a missing value.
          </caption>
          <thead>
            <tr>
              <th scope="col">Record</th>
              {hasDates && (
                <th className={layout.dateColumn} scope="col">
                  {dateHeading}
                </th>
              )}
              {columns.map((label) => (
                <th scope="col" key={label} data-numeric={numeric.get(label)}>
                  {label}
                </th>
              ))}
              {hasSummaries && <th scope="col">Provider summary</th>}
            </tr>
          </thead>
          <tbody>
            {records.map(({ row, values }, i) => (
              <tr key={`${row.label}:${row.date}:${i}`}>
                <th scope="row">
                  {row.href ? (
                    <a
                      href={row.href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {row.label} ↗
                    </a>
                  ) : (
                    row.label
                  )}
                  {hasDates && present(row.date) && (
                    <span className={layout.rowDate}>
                      {dateHeading !== "Date" && <span>{dateHeading} </span>}
                      {row.date}
                    </span>
                  )}
                </th>
                {hasDates && (
                  <td data-date-column="" className={layout.atomic}>
                    {present(row.date) ? row.date : missing}
                  </td>
                )}
                {columns.map((label) => {
                  const value = values.get(label);
                  return (
                    <td
                      key={label}
                      data-numeric={numeric.get(label)}
                      className={
                        value && number.test(value) ? layout.atomic : undefined
                      }
                    >
                      {!value ? (
                        missing
                      ) : value.length > 150 || label === "Source citation" ? (
                        <details className={s.cellDetails}>
                          <summary>
                            {label === "Source citation"
                              ? "View source citation"
                              : "Read full detail"}
                          </summary>
                          <p>{value}</p>
                        </details>
                      ) : (
                        value
                      )}
                    </td>
                  );
                })}
                {hasSummaries && (
                  <td>
                    {present(row.text) ? (
                      <details className={s.cellDetails}>
                        <summary>Read summary</summary>
                        <p>{row.text}</p>
                      </details>
                    ) : (
                      missing
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
