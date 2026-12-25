import RecordTable from "./helpers/record-table.mjs";
import { reportIssue } from "../lib/report-availability.ts";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { intelligenceView } from "../lib/sentisense-view.ts";
import { ownershipLinks } from "../lib/research-visual-evidence.ts";
function loadComponent(name = "IntelligenceTable") {
  const ast = ts.createSourceFile(
    "table.tsx",
    fs.readFileSync(`components/${name}.tsx`, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getText(ast).replace(/^export default /, ""))
    .join("\n");
  const code = ts.transpileModule(body, {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return new Function(
    "React",
    "s",
    "layout",
    "ownershipLinks",
    "useState",
    "RecordTable",
    code + ";return " + name + ";",
  )(
    React,
    new Proxy({}, { get: (_, k) => k }),
    new Proxy({}, { get: (_, k) => k }),
    ownershipLinks,
    React.useState,
    RecordTable,
  );
}
function harness(hiddenSignals = [], customResult) {
  const ast = ts.createSourceFile(
    "panels.tsx",
    fs.readFileSync("components/SentiSensePanels.tsx", "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) =>
      n
        .getText(ast)
        .replace(/^export default /, "")
        .replace(/^export /, ""),
    )
    .join("\n");
  const code = ts.transpileModule(body, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
    },
  }).outputText;
  let selected;
  const requests = [];
  const bindings = {
    React,
    observeResearchRail: () => {},
    useWorkspacePreferences: () => ({ preferences: { hiddenSignals } }),
    Link: ({ children, ...props }) => React.createElement("a", props, children),
    useState: (initial) => [
      selected ?? initial,
      (value) => {
        selected = value;
      },
    ],
    intelligenceView,
    reportIssue,
    IntelligenceTable: loadComponent(),
    OwnershipEvidenceMap: loadComponent("OwnershipEvidenceMap"),
    // Render the normally portalled dialog contents in a closed disclosure
    // so we can check provenance and the initial reading order separately.
    Help: ({ label, children }) =>
      React.createElement(
        "details",
        null,
        React.createElement("summary", null, label),
        children,
      ),
    InsiderAnalystEvidence: () => null,
    ProviderRating: () => null,
    StockInsights: () => null,
    NamedAnalystProfiles: () => null,
    OptionsPositioningOverview: () => null,
    s: new Proxy({}, { get: (_, key) => key }),
    SentiSenseConsensus: () =>
      React.createElement("p", null, "Analyst consensus"),
    useResource: (key) => {
      requests.push(key);
      return {
        loading: false,
        data: {
          symbol: key.split("/")[1].split("?")[0],
          dataset: key.split("dataset=")[1],
          ...(customResult ?? {
            status: "available",
            isPreview: false,
            retrievedAt: "2026-11-17T12:00:00Z",
            data: key.includes("insiders")
              ? [
                  {
                    insiderName: "Director A",
                    transactionCode: "F",
                    sharesTransacted: 10,
                  },
                ]
              : { holders: [{ filerName: "Fund A", shares: 200 }] },
          }),
        },
      };
    },
  };
  const Component = new Function(
    ...Object.keys(bindings),
    code + ";return SentiSensePanels;",
  )(...Object.values(bindings));
  return {
    Component,
    requests,
    render: (props) =>
      renderToStaticMarkup(React.createElement(Component, props)),
    click: (props, label) => {
      const tree = Component(props),
        nav = tree.props.children[1].props.children[0],
        select =
          nav.type === "label" &&
          nav.props.children.find((child) => child.type === "select"),
        option =
          select &&
          select.props.children.find((child) => child.props.children === label);
      if (option) {
        select.props.onChange({ target: { value: option.props.value } });
        return;
      }
      const button = nav.props.children.find((child) =>
        React.Children.toArray(child.props.children).some(
          (part) =>
            part === label ||
            (React.isValidElement(part) &&
              part.props["aria-hidden"] !== "true" &&
              part.props.children === label),
        ),
      );
      assert.ok(button);
      button.props.onClick();
    },
  };
}
test("intelligence picker rerenders selected dataset, preserves labels and lazily fetches only its section", () => {
  const h = harness(),
    props = { symbol: "AAPL", group: "ownership" };
  const first = h.render(props);
  assert.match(first, /Fund A/);
  assert.equal(h.requests.length, 1);
  assert.match(h.requests[0], /dataset=holders/);
  h.click(props, "Insiders");
  const next = h.render(props);
  assert.match(next, /Director A/);
  assert.doesNotMatch(next, /Fund A/);
  assert.equal(h.requests.length, 2);
  assert.match(h.requests[1], /dataset=insiders/);
  assert.doesNotMatch(next, /<select/);
  assert.equal((next.match(/aria-pressed="true"/g) || []).length, 1);
  assert.match(
    next,
    /<button[^>]+aria-pressed="true"><span[^>]*><\/span><span>Insiders<\/span><\/button>/,
  );
});
test("demo does not make paid provider calls", () => {
  const h = harness();
  assert.equal(
    h.render({ symbol: "AAPL", group: "events", preview: true }),
    "",
  );
  assert.equal(h.requests.length, 0);
});

test("hidden evidence preferences remove providers without hiding restore control", () => {
  const h = harness(["options"]);
  const html = h.render({ symbol: "AAPL", group: "options" });
  assert.match(html, /Research panels hidden/);
  assert.match(html, /href="\/settings"/);
  assert.equal(h.requests.length, 0);
  const ownership = harness(["institutions", "congressional"]);
  const page = ownership.render({ symbol: "AAPL", group: "ownership" });
  assert.doesNotMatch(page, />Institutions<|>Public officials</);
  assert.match(ownership.requests[0], /dataset=insiders/);
});

test("shared evidence table keeps full source detail in disclosure without expanding every row", () => {
  const Table = loadComponent();
  const citation = "Source evidence ".repeat(40);
  const html = renderToStaticMarkup(
    React.createElement(Table, {
      title: "Financials",
      rows: [
        {
          label: "Q3",
          date: "2026-09-30",
          href: null,
          cells: [
            { label: "Value", value: "0 USD" },
            { label: "Source citation", value: citation },
          ],
        },
      ],
    }),
  );
  assert.match(html, /<table/);
  assert.match(html, /scope="col" data-numeric="true">Value/);
  assert.match(html, /0 USD/);
  assert.match(html, /<details/);
  assert.match(html, /View source citation/);
  assert.ok(html.includes(citation));
  assert.doesNotMatch(html, /<details[^>]*open/);
});
test("provider identity stays in metadata while visible source details describe the feed", () => {
  const h = harness();
  const html = h.render({ symbol: "AAPL", group: "ownership" });
  assert.match(
    html,
    /<details><summary>Institutional ownership · dates &amp; coverage<\/summary>.*Returned holder subset.*data-source-ref="SentiSense">Company research feed.*<\/details>/,
  );
  const visible = html.replace(/<details>.*?<\/details>/g, "");
  assert.doesNotMatch(
    visible,
    /Returned holder subset|Bar length compares|Company research feed|Data source details/,
  );
  assert.match(visible, /Fund A/);
  assert.equal((visible.match(/Institutional ownership/g) || []).length, 1);
  assert.doesNotMatch(html, /<details[^>]*open/);
  assert.doesNotMatch(
    html,
    /aria-label="SentiSense research"|<span[^>]*>SentiSense<\/span>/,
  );
});

test("evidence table preserves amounts as atomic cells and distinguishes fiscal dates", () => {
  const Table = loadComponent();
  const html = renderToStaticMarkup(
    React.createElement(Table, {
      title: "Consensus by period",
      dateHeading: "Fiscal period ending",
      rows: [
        {
          label: "Quarter",
          date: "2026-12-31",
          href: null,
          cells: [
            { label: "Revenue mean", value: "$12,345,678,901.25" },
            { label: "EPS", value: "-$1.25" },
            { label: "Context", value: "Provider reporting basis" },
          ],
        },
      ],
    }),
  );
  assert.match(html, /scope="col">Fiscal period ending<\/th>/);
  assert.match(html, /class="atomic">2026-12-31<\/td>/);
  assert.ok(
    html.includes(
      '<td data-numeric="true" class="atomic">$12,345,678,901.25</td>',
    ),
  );
  assert.ok(
    html.includes('<td data-numeric="true" class="atomic">-$1.25</td>'),
  );
  assert.ok(
    html.includes('<td data-numeric="false">Provider reporting basis</td>'),
  );
});

test("GOOG estimates explicitly display verified primary-class records without relabeling them", () => {
  const result = {
    symbol: "GOOGL",
    status: "preview",
    isPreview: true,
    retrievedAt: "2026-11-18",
    data: { ticker: "GOOGL", estimates: [], surprises: [] },
  };
  const props = { symbol: "GOOG", group: "analysts" };
  const h = harness([], result);
  h.click(props, "Estimates");
  const html = h.render(props);
  assert.match(h.requests.at(-1), /intelligence\/GOOGL\?dataset=estimates/);
  assert.match(html, /GOOGL · Alphabet Class A estimates/);
  assert.match(html, /not GOOG Class C per-share estimates/);
  assert.match(html, /Limited provider preview/);
  for (const bad of [
    { ...result, symbol: "GOOG" },
    { ...result, data: { ...result.data, ticker: "MSFT" } },
  ]) {
    const x = harness([], bad);
    x.click(props, "Estimates");
    const rejected = x.render(props);
    assert.match(rejected, /unverified for the primary share class/);
    assert.doesNotMatch(rejected, /Limited provider preview/);
  }
});

test("expanded provenance exposes distinct labels and retains the exact retrieval timestamp", () => {
  const h = harness([], {
    status: "available",
    source: "SentiSense",
    isPreview: false,
    asOf: "2026-10-30",
    retrievedAt: "2026-11-17T12:00:00Z",
    totalCount: 0,
    data: { holders: [{ filerName: "Fund A", shares: 200 }] },
  });
  const html = h.render({ symbol: "AAPL", group: "ownership" });
  assert.match(
    html,
    /<summary>Institutional ownership · dates &amp; coverage<\/summary>.*<dl class="provenanceFields">/,
  );
  assert.match(html, /<dt>Evidence date<\/dt><dd>2026-10-30<\/dd>/);
  assert.match(
    html,
    /<dt>Retrieved<\/dt><dd><time dateTime="2026-11-17T12:00:00Z">2026-11-17 12:00:00 UTC<\/time><\/dd>/,
  );
  assert.match(html, /<dt>Coverage<\/dt><dd>0 provider records in scope/);
});

test("business picker scopes report data to the selected company and dataset", () => {
  const props = { symbol: "APP", group: "indicators" };
  const data = {
    ticker: "APP",
    kind: "STOCK",
    name: "AppLovin",
    sector: "Technology",
  };
  for (const changes of [
    { symbol: "AAPL" },
    { dataset: "estimates" },
    { data: { ...data, ticker: "AAPL" } },
    { data: { ...data, symbol: "SAP" } },
    { symbol: undefined },
  ]) {
    const h = harness([], { status: "available", data, ...changes });
    h.click(props, "Company profile");
    const page = h.render(props);
    assert.match(page, /verify this report for APP/);
    assert.match(page, /Retry Company profile/);
    assert.doesNotMatch(page, /Technology|AppLovin/);
  }
  const h = harness([], { status: "available", data });
  h.click(props, "Company profile");
  assert.match(h.render(props), /AppLovin/);
  assert.deepEqual(h.requests, ["intelligence/APP?dataset=profile"]);
});

test("transient API statuses permit retries, while permanent coverage and entitlement states do not", () => {
  for (const status of [
    "unavailable",
    "rate-limited",
    "invalid-response",
    "subject-mismatch",
    "no-coverage",
    "restricted",
    "unauthorized",
    "invalid-request",
  ]) {
    const h = harness([], { status, data: null, retryAfterSeconds: 12 });
    const html = h.render({ symbol: "NBIS", group: "ownership" });
    const canRetry = [
      "unavailable",
      "rate-limited",
      "invalid-response",
      "subject-mismatch",
    ].includes(status);
    assert.equal(html.includes("Retry "), canRetry, status);
    if (status === "rate-limited") assert.match(html, /in 12 seconds/);
    assert.doesNotMatch(html, /<table/);
  }
});

test("financial reports compare periods by metric and retain zeroes, currencies and exact dates", () => {
  const props = { symbol: "SAP", group: "indicators" };
  const h = harness([], {
    status: "available",
    data: {
      ticker: "SAP",
      reportedCurrency: "EUR",
      periods: [
        {
          periodEndDate: "2024-12-31",
          fiscalYear: 2024,
          fiscalPeriod: "FY",
          revenue: 22,
        },
        {
          periodEndDate: "2025-12-31",
          fiscalYear: 2025,
          fiscalPeriod: "FY",
          revenue: 0,
          totalAssets: 100,
        },
        {
          periodEndDate: "2023-12-31",
          fiscalYear: 2023,
          fiscalPeriod: "FY",
          periodMonths: 12,
        },
      ],
    },
  });
  h.click(props, "Annual statements");
  const html = h.render(props);
  assert.match(html, /scope="col">Measure<\/th>/);
  assert.match(html, /FY 2025.*2025-12-31.*FY 2024.*2024-12-31/);
  assert.match(
    html,
    /scope="row">Revenue<\/th><td data-numeric="true">0 EUR<\/td><td data-numeric="true">22 EUR/,
  );
  assert.match(html, /Total assets.*100 EUR.*Not supplied/);
  assert.doesNotMatch(html, /FY 2023|Net income|Period months/);
});

test("unavailable trailing statements do not expose stale values or provider reason codes", () => {
  const props = { symbol: "IREN", group: "indicators" };
  const h = harness([], {
    status: "available",
    data: {
      ticker: "IREN",
      available: false,
      reason: "INTERNAL_NOT_READY",
      fetchedAt: "2026-10-01",
      revenueTTM: 123,
    },
  });
  h.click(props, "Trailing profile");
  const html = h.render(props);
  assert.match(html, /No reported figures available for IREN/);
  assert.doesNotMatch(html, /INTERNAL_NOT_READY|123|<table/);
});

test("populated IREN shows one ownership heading and scale with notes and raw rows closed", () => {
  const h = harness([], {
    status: "available",
    isPreview: false,
    source: "SentiSense",
    asOf: "2026-09-30",
    retrievedAt: "2026-12-24T12:22:00Z",
    data: {
      ticker: "IREN",
      reportDate: "2026-09-30",
      holders: [
        { filerName: "Fund X", shares: 456, pctOfClassOutstanding: 3.45 },
        { filerName: "Bank Y", shares: 123, pctOfClassOutstanding: 2.41 },
      ],
    },
  });
  const page = h.render({ symbol: "IREN", group: "ownership" });
  const visible = page.replace(/<details[^>]*>[\s\S]*?<\/details>/g, "");
  assert.equal((visible.match(/<h3>/g) || []).length, 1);
  assert.equal((visible.match(/role="meter"/g) || []).length, 2);
  assert.match(
    visible,
    /Reported 2026-09-30.*Subset.*Fund X.*3\.45%.*Bank Y.*2\.41%/,
  );
  assert.doesNotMatch(
    visible,
    /<table|Returned holder subset|Bar length compares|Data source details|SentiSense<|EODHD</,
  );
  assert.match(
    page,
    /<summary>Shares &amp; quarterly changes<\/summary>.*<table.*456/,
  );
  assert.match(page, /Bar length compares ownership/);
  assert.doesNotMatch(page, /<details[^>]*open/);
});
