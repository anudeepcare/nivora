import ListingMark from "./ListingMark";
import RecordTable from "./RecordTable";
import type { IntelligenceRow } from "@/lib/sentisense-view";
import layout from "./IntelligenceTable.module.css";
import s from "./SentiSensePanels.module.css";
/** One comparison surface for every provider dataset; citations never dictate row height. */
export default function IntelligenceTable({
  rows,
  title,
  dateHeading = "Date",
  measuresAsRows = false,
  tickerRows = false,
  pageSize = 10,
  headerSort = false,
  recordHeading,
  cellTone,
}: {
  rows: IntelligenceRow[];
  title: string;
  dateHeading?: string;
  measuresAsRows?: boolean;
  tickerRows?: boolean;
  pageSize?: number;
  headerSort?: boolean;
  recordHeading?: string;
  cellTone?: (label: string, value: string) => string | undefined;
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
  const recordLabel = (row: IntelligenceRow) =>
    row.href ? (
      <a href={row.href} target="_blank" rel="noopener noreferrer">
        {row.label} ↗
      </a>
    ) : (
      row.label
    );
  const summaryCell = (row: IntelligenceRow) =>
    present(row.text) ? (
      <details className={s.cellDetails}>
        <summary>Read summary</summary>
        <p>{row.text}</p>
      </details>
    ) : (
      missing
    );
  // A statement is read down a period and compared across periods. Profile and
  // float reports are the same shape with just one value column.
  if (measuresAsRows && columns.length) {
    return (
      <div
        className={`${s.tableRegion} ${layout.viewport} ${layout.matrix}`}
        tabIndex={0}
        role="region"
        aria-label={`${title} records`}
      >
        <RecordTable title={title} matrix>
          <table className={`${s.table} ${layout.table}`}>
            <caption className={layout.assistive}>
              {title}. A dash indicates a missing value.
            </caption>
            <thead>
              <tr>
                <th scope="col">Measure</th>
                {records.map(({ row }, index) => (
                  <th scope="col" key={index}>
                    {recordLabel(row)}
                    {present(row.date) && (
                      <span className={layout.periodDate}>
                        <span className={layout.assistive}>{dateHeading} </span>
                        {row.date}
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {columns.map((label) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {records.map(({ values }, index) => (
                    <td key={index} data-numeric={numeric.get(label)}>
                      {values.get(label) ?? missing}
                    </td>
                  ))}
                </tr>
              ))}
              {hasSummaries && records.length === 1 && (
                <tr>
                  <td colSpan={2} className={layout.overview}>
                    {summaryCell(records[0].row)}
                  </td>
                </tr>
              )}
              {hasSummaries && records.length > 1 && (
                <tr>
                  <th scope="row">Overview</th>
                  {records.map(({ row }, index) => (
                    <td key={index}>{summaryCell(row)}</td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </RecordTable>
      </div>
    );
  }
  return (
    <>
      <div
        className={`${s.tableRegion} ${layout.viewport}`}
        tabIndex={0}
        role="region"
        aria-label={`${title} records`}
      >
        <RecordTable title={title} pageSize={pageSize} headerSort={headerSort}>
          <table className={`${s.table} ${layout.table}`}>
            <caption className={layout.assistive}>
              {title}. A dash indicates a missing value.
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  {recordHeading ?? (tickerRows ? "Ticker" : "Record")}
                </th>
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
                    {tickerRows ? (
                      <span className={layout.security}>
                        <ListingMark symbol={row.label} />
                        {recordLabel(row)}
                      </span>
                    ) : (
                      recordLabel(row)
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
                        data-cell-tone={
                          value ? cellTone?.(label, value) : undefined
                        }
                        data-numeric={numeric.get(label)}
                        className={
                          value && number.test(value)
                            ? layout.atomic
                            : undefined
                        }
                      >
                        {!value ? (
                          missing
                        ) : value.length > 150 ||
                          label === "Source citation" ? (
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
                  {hasSummaries && <td>{summaryCell(row)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </RecordTable>
      </div>
    </>
  );
}
