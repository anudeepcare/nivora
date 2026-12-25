import test from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RecordTable, {
  sortValue,
  compareValues,
  searchText,
} from "./helpers/record-table.mjs";
const order = (list, descending = false) =>
  list
    .slice()
    .sort((a, b) => compareValues(sortValue(a), sortValue(b), descending));
test("AURYN numeric columns preserve units, negatives and unknowns", () => {
  assert.deepEqual(
    order(["$100.30", "$9.99", "($1,040.00)", "$6.7M", "$50.6K", "$1.5B", "—"]),
    ["($1,040.00)", "$9.99", "$100.30", "$50.6K", "$6.7M", "$1.5B", "—"],
  );
  assert.deepEqual(order(["−51.3%", "N/A", "+4.2%", "0%", "-8%"], true), [
    "+4.2%",
    "0%",
    "-8%",
    "−51.3%",
    "N/A",
  ]);
  assert.equal(sortValue("2026-01-02").n, Date.UTC(2026, 0, 2));
  assert.equal(sortValue("$1,2").n, null);
});
test("Table sort preserves ties and supports mixed date formats and names", () => {
  assert.deepEqual(
    order(["Jan 2, 2026", "2025-11-30", "2026-01-02", "2026-03-05"]),
    ["2025-11-30", "Jan 2, 2026", "2026-01-02", "2026-03-05"],
  );
  assert.deepEqual(order(["Class 10", "Class 2", "Class 12"]), [
    "Class 2",
    "Class 10",
    "Class 12",
  ]);
});

test("Split signs and grouped values match typed filter terms", () => {
  assert.equal(searchText("− $ 1,205,655.50"), searchText("-$1205655.50"));
  assert.equal(searchText("+ 1.2 %"), searchText("+1.2%"));
  assert.equal(sortValue("− $ 4.8B").n, -4800000000);
  assert.equal(sortValue("NA"), null);
  assert.equal(sortValue("Not available"), null);
  assert.equal(sortValue(" + 9.9 %").n, 9.9);
});
function exampleTable(merged = false) {
  const heading = h(
    "tr",
    null,
    h("th", null, "Ticker"),
    h("th", null, "Change"),
  );
  return renderToStaticMarkup(
    h(
      RecordTable,
      { title: "observations" },
      h(
        "table",
        null,
        h(
          "thead",
          null,
          merged && h("tr", null, h("th", { colSpan: 2 }, "Price")),
          heading,
        ),
        h(
          "tbody",
          null,
          ...["100.0", "3.0", "−12.5"].map((value, i) =>
            h(
              "tr",
              { key: i },
              h("td", null, ["MU", "GOOGL", "NFLX"][i]),
              h(
                "td",
                null,
                h("strong", null, i === 0 ? "+" : "", value, "%"),
                h("small", null, "1 day"),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
test("Data bars use the primary signed percentage and retain its supporting label", () => {
  const html = exampleTable();
  assert.match(html, /Sort observations/);
  assert.match(html, /--magnitude:3%/);
  assert.match(html, /data-scale="negative"[^>]*--magnitude:12.5%/);
  assert.match(html, /<small>1 day<\/small>/);
});
test("Multi-row headers retain native order and all their data", () => {
  const html = exampleTable(true);
  assert.doesNotMatch(html, /Sort observations|Filter observations|data-scale/);
  assert.match(html, /colSpan="2">Price/i);
  assert.match(html, /GOOGL/);
});
