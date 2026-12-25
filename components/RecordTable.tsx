"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
  type CSSProperties,
} from "react";
import s from "./RecordTable.module.css";

type Part = ReactElement<{
  children?: ReactNode;
  colSpan?: number;
  rowSpan?: number;
  trigger?: string;
  style?: CSSProperties;
  "aria-hidden"?: boolean | string;
  "aria-sort"?: "ascending" | "descending";
  "data-sort-value"?: string | number;
  "data-scale"?: string;
}>;
const parts = (node: ReactNode) =>
  Children.toArray(node).filter((item): item is Part => isValidElement(item));

function label(node: ReactNode): string {
  return Children.toArray(node)
    .map((item): string => {
      if (!isValidElement<Part["props"]>(item)) return String(item);
      if (
        item.props["aria-hidden"] === true ||
        item.props["aria-hidden"] === "true" ||
        item.type === "svg"
      )
        return "";
      return item.props.trigger ?? label(item.props.children);
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

const sizes: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };
const natural = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

// A sign, currency or percent may occupy its own React node.
function normalize(value: string) {
  return value
    .trim()
    .replace(/−/g, "-")
    .replace(/([+$€£¥-])\s+(?=[$€£¥\d])/g, "$1")
    .replace(/(\d)\s+([%×])/g, "$1$2");
}

export function searchText(value: string) {
  return normalize(value)
    .toLowerCase()
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, "$1");
}

export function sortValue(value: string) {
  const text = normalize(value);
  if (
    !text ||
    /^(?:[-—–]|Not supplied|N\/?A|Not available|Unavailable)$/i.test(text)
  )
    return null;
  if (/^(?:\d{4}-\d\d-\d\d|[A-Za-z]{3,9} \d{1,2}, \d{4})$/.test(text)) {
    const n = Date.parse(
      /^\d/.test(text) ? text + "T00:00:00Z" : text + " UTC",
    );
    if (Number.isFinite(n)) return { n, unit: "date", text };
  }
  const m = text.match(
    /^(\()?([+-]?)([A-Z]{3}|[$€£¥])?\s*([+-]?)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*([KMBT]?)(%|×|x|\s[A-Z]{3})?(\))?$/,
  );
  if (m && !!m[1] === !!m[8]) {
    const n =
      (m[1] || m[2] === "-" || m[4] === "-" ? -1 : 1) *
      Number(m[5].replace(/,/g, "")) *
      (sizes[m[6]] ?? 1);
    if (Number.isFinite(n))
      return { n, unit: (m[3] ?? "") + (m[7]?.trim() ?? ""), text };
  }
  return { n: null, unit: "text", text };
}

type Value = ReturnType<typeof sortValue>;
export function compareValues(a: Value, b: Value, descending: boolean) {
  // Unknowns stay at the bottom, including in descending order.
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  const diff =
    a.n != null && b.n != null && a.unit === b.unit
      ? a.n - b.n
      : natural.compare(a.unit, b.unit) || natural.compare(a.text, b.text);
  return descending ? -diff : diff;
}

function magnitude(values: Value[]) {
  const valid = values.filter((v) => v != null);
  if (
    valid.length < 2 ||
    valid.some(
      (v) => v.n == null || v.unit === "date" || v.unit !== valid[0].unit,
    )
  )
    return 0;
  const ns = valid.map((v) => Math.abs(v.n!));
  return new Set(ns).size > 1 ? Math.max(...ns) : 0;
}

/** Keep original links, caption, disclosures, row keys and focusable scroll region.
 * Matrix rows carry unlike units, so compare values across each row only.
 * Never infer a ranking for grouped headings, merged rows or interactive editors.
 */
function readTable(table: Part, matrix: boolean) {
  const sections = parts(table.props.children);
  const head = sections.find((el) => el.type === "thead");
  const body = sections.find((el) => el.type === "tbody");
  const heads = parts(head?.props.children);
  if (
    !body ||
    !head ||
    heads.length !== 1 ||
    sections.filter((el) => el.type === "tbody").length !== 1
  )
    return;
  const headers = parts(heads[0].props.children);
  if (headers.some((c) => c.props.rowSpan || c.props.colSpan)) return;
  const titles = headers.map((th) => label(th.props.children));
  const rows = parts(body.props.children).map((row) => {
    const cells = parts(row.props.children);
    const shown = cells.map((cell) => label(cell.props.children));
    return {
      row,
      cells,
      search: shown.map(searchText).join(" "),
      values: cells.map((cell, i) => {
        const raw = cell.props["data-sort-value"];
        if (raw != null) return sortValue(String(raw));
        const value = sortValue(shown[i]);
        if (value?.unit !== "text") return value;
        // Keep secondary notes searchable without ranking numbers by those notes.
        const primary = parts(cell.props.children).filter(
          (c) => c.type === "strong",
        );
        if (primary.length !== 1) return value;
        const main = sortValue(label(primary[0].props.children));
        return main?.n != null ? main : value;
      }),
    };
  });
  const records = rows.filter((r) => r.cells.length === headers.length);
  const notes = rows.filter((r) => r.cells.length !== headers.length);
  if (
    records.length < 2 ||
    notes.some(
      (r) =>
        r.cells.length !== 1 || r.cells[0].props.colSpan !== headers.length,
    ) ||
    records.some((r) => r.cells.some((c) => c.props.rowSpan || c.props.colSpan))
  )
    return;
  const choices = titles
    .map((name, i) => ({ name, i }))
    .filter(
      ({ name, i }) =>
        name &&
        (!matrix || i === 0) &&
        new Set(records.map((r) => r.values[i]?.text)).size > 1,
    );
  const max = matrix
    ? []
    : headers.map((_, i) => magnitude(records.map((r) => r.values[i])));
  const data = records.map(({ row, cells, search, values }) => {
    const limit = matrix ? magnitude(values.slice(1)) : 0;
    const points = cells.map((cell, i) => {
      const n = values[i]?.n;
      const extent = matrix ? limit : max[i];
      if (
        i === 0 ||
        parts(cell.props.children).some(
          (el) => "data-magnitude" in el.props || el.type === "meter",
        ) ||
        n == null ||
        !extent ||
        (matrix ? values.length < 4 : records.length < 3)
      )
        return cell;
      return cloneElement(cell, {
        "data-scale": n < 0 ? "negative" : "value",
        style: {
          ...cell.props.style,
          "--magnitude": (Math.abs(n) / extent) * 100 + "%",
        } as CSSProperties,
      });
    });
    return { row: cloneElement(row, {}, points), search, values };
  });
  return {
    sections,
    head,
    body,
    headerRow: heads[0],
    headers,
    choices,
    data,
    notes,
  };
}

export default function RecordTable({
  children,
  title,
  matrix = false,
  sortOnly = false,
  page = false,
}: {
  children: Part;
  title: string;
  matrix?: boolean;
  sortOnly?: boolean;
  page?: boolean;
}) {
  const [query, filter] = useState("");
  const [order, sort] = useState("");
  const [descending, reverse] = useState(false);
  const table = useMemo(() => readTable(children, matrix), [children, matrix]);
  if (!table || (sortOnly && !table.choices.length)) return children;
  const { sections, head, body, headerRow, headers, choices, data, notes } =
    table;
  const column = choices.find((c) => c.name === order)?.i ?? -1;
  const words = searchText(query).split(/\s+/);
  const rows = data.filter((r) => words.every((w) => r.search.includes(w)));
  if (column !== -1)
    rows.sort((a, b) =>
      compareValues(a.values[column], b.values[column], descending),
    );
  const rendered = sections.map((el) => {
    if (el === body)
      return cloneElement(
        body,
        {},
        rows.length ? (
          [...rows.map((r) => r.row), ...notes.map((r) => r.row)]
        ) : (
          <tr>
            <td colSpan={headers.length} className={s.empty}>
              No matching rows
            </td>
          </tr>
        ),
      );
    if (el === head && column !== -1)
      return cloneElement(
        head,
        {},
        cloneElement(
          headerRow,
          {},
          headers.map((header, i) =>
            i === column
              ? cloneElement(header, {
                  "aria-sort": descending ? "descending" : "ascending",
                })
              : header,
          ),
        ),
      );
    return el;
  });
  return (
    <>
      <div
        className={s.tools}
        role="group"
        aria-label={title + " table controls"}
      >
        {!sortOnly && (
          <input
            type="search"
            aria-label={"Filter " + title}
            value={query}
            onChange={(e) => filter(e.target.value)}
            placeholder={matrix ? "Metric" : page ? "Filter page" : "Filter"}
          />
        )}
        {choices.length > 0 && (
          <select
            aria-label={"Sort " + title}
            value={column === -1 ? "" : order}
            onChange={(e) => {
              sort(e.target.value);
              reverse(false);
            }}
          >
            <option value="">
              {column === -1
                ? page
                  ? "Sort page"
                  : "Sort by"
                : "Original order"}
            </option>
            {choices.map(({ name, i }) => (
              <option key={i} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
        {column !== -1 && (
          <button
            type="button"
            aria-label={descending ? "Sort ascending" : "Sort descending"}
            title={descending ? "Sort ascending" : "Sort descending"}
            onClick={() => reverse(!descending)}
          >
            {descending ? "↓" : "↑"}
          </button>
        )}
        <span
          role="status"
          data-order={column !== -1 && !query ? order : undefined}
        >
          {query
            ? rows.length + " / " + data.length
            : column !== -1
              ? descending
                ? "Descending"
                : "Ascending"
              : data.length + " rows"}
        </span>
      </div>
      {cloneElement(children, {}, rendered)}
    </>
  );
}
