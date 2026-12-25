import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as evidence from "../lib/ask-evidence.ts";
import * as ask from "../lib/ask-auryn.ts";
import * as deadline from "../lib/ask-deadline.ts";
import * as news from "../lib/ask-public-news.ts";
import { collectWebResearch, secContactAgent } from "../lib/ask-web.ts";

const now = Date.parse("2026-12-25T05:00:00Z");
const acc = "0000000123-26-000001";
const dir = "https://www.sec.gov/Archives/edgar/data/123/000000012326000001/";
const document = dir + "quarterly.htm";
const disclosure = {
  form: "10-Q",
  date: "2026-11-01",
  url: dir,
  title: "Quarterly filing",
};
const data = {
  cik: "0000000123",
  tickers: ["TEST"],
  filings: {
    recent: {
      accessionNumber: [acc, "0000000123-26-000002"],
      form: ["10-Q", "8-K"],
      filingDate: ["2026-11-01", "2026-12-21"],
      primaryDocument: ["quarterly.htm", "current.htm"],
    },
  },
};
const sources = () => ({
  read: async () => [
    {
      title: "Example Labs reported new results",
      symbols: ["TEST.US"],
      date: "2026-12-24T19:30:00Z",
      link: "https://finance.yahoo.com/news/example-results.html",
    },
    {
      title: "Unrelated competitor gets a new price target",
      symbols: ["TEST.US"],
      date: "2026-12-24T19:30:00Z",
      link: "https://finance.yahoo.com/news/competitor-results.html",
    },
  ],
  companyName: "Example Labs Inc.",
  filings: async () => ({ filings: [disclosure], issues: [] }),
  signal: new AbortController().signal,
});

test("opt-in direct SEC research links actual bounded filing excerpts, validates CIK/ticker, deduplicates metadata and filters incidental headlines", async () => {
  const urls = [];
  let permits = 0;
  const report = await collectWebResearch("TEST", {
    ...sources(),
    intent: "explain",
    sec: {
      agent: "AURYN team operations@auryn.test",
      identifier: async () => "123",
      reserve: async () => { permits++; },
      fetcher: async (url, init) => {
        urls.push(url);
        assert.equal(init.redirect, "error");
        assert.ok(init.signal);
        assert.match(init.headers["User-Agent"], /operations@auryn.test/);
        if (url === "https://data.sec.gov/submissions/CIK0000000123.json")
          return Response.json(data);
        assert.equal(url, document);
        const filing = "Cash flows from operating activities reflect customer receipts and operating disbursements. This document is a synthetic fixture, not a market observation. " +
          "Reported amounts and related accounting policies appear in the financial statements. ".repeat(12);
        return new Response("<html><body>" + filing + "</body></html>", { headers: { "Content-Type": "text/html" } });
      },
    },
  }, now);
  assert.equal(report.status, "available");
  assert.equal(report.excerpts, "available");
  assert.equal(permits, 2);
  assert.deepEqual(urls, ["https://data.sec.gov/submissions/CIK0000000123.json", document]);
  assert.equal(report.items.filter((r) => r.unit === "headline").length, 1);
  assert.equal(report.items.filter((r) => r.unit === "filing").length, 2);
  assert.ok(report.items.some((r) => r.id.startsWith("W-X") && r.url === document && r.passage.includes("Cash flows from operating activities")));
  assert.equal(new Set(report.items.map((r) => r.id)).size, report.items.length);
  assert.ok(report.items.some((r) => r.label === "SEC · 8-K"));
  assert.ok(!report.items.some((r) => r.url === dir));
});

test("wrong SEC issuer, malformed direct documents, missing contact and budget denial never trigger filing download", async () => {
  for (const invalid of [
    { ...data, cik: "124" },
    { ...data, tickers: ["OTHER"] },
    { ...data, filings: { recent: { ...data.filings.recent, primaryDocument: ["../unsafe.htm", "https://evil.test"] } } },
  ]) {
    const urls = [];
    const result = await collectWebResearch("TEST", {
      ...sources(),
      sec: {
        agent: "AURYN team operations@auryn.test",
        identifier: async () => "123",
        reserve: async () => {},
        fetcher: async (url) => { urls.push(url); return Response.json(invalid); },
      },
    }, now);
    assert.equal(urls.length, 1);
    assert.ok(result.items.some((r) => r.url === dir));
    assert.ok(!result.items.some((r) => r.unit === "excerpt"));
  }
  for (const agent of ["", "AURYN contact@example.com", "bad\r\nHeader: x"]) {
    let calls = 0;
    const result = await collectWebResearch("TEST", {
      ...sources(),
      sec: {
        agent,
        identifier: async () => { calls++; return "123"; },
        reserve: async () => { calls++; },
      },
    }, now);
    assert.equal(calls, 0);
    assert.equal(secContactAgent(agent), "");
    assert.ok(!result.items.some((r) => r.unit === "excerpt"));
  }
  let downloads = 0;
  const denied = await collectWebResearch("TEST", {
    ...sources(),
    sec: {
      agent: "ops@auryn.test",
      identifier: async () => "123",
      reserve: async () => { throw Error("rate limited"); },
      fetcher: async () => { downloads++; throw Error("unexpected"); },
    },
  }, now);
  assert.equal(downloads, 0);
  assert.equal(denied.excerpts, "unavailable");
  assert.ok(denied.items.some((r) => r.url === dir));
});

class HttpError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
function harness({ available = true, quota = { data: true }, financials = true, monthError } = {}) {
  const calls = [];
  const code = ts.transpileModule(readFileSync("app/api/ask/[symbol]/route.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const refs = [{ id: "E1", label: "revenue · 2026-09-30 · quarterly", value: 102, unit: "USD", period: "2026-09-30", filed: "2026-11-01", url: dir }];
  const imports = {
    "ask-deadline": deadline,
    "ask-evidence": evidence,
    "ask-auryn": ask,
    "ask-public-news": news,
    server: {
      HttpError,
      account: async () => ({ user: { id: "verified", email_confirmed_at: "yes" }, db: { rpc: async () => { calls.push("daily"); return quota; } } }),
      limit: async () => {},
      failure: (e) => ({ status: e.status, error: e.message }),
      privateJson: (x) => x,
    },
    "access-server": {
      requestAccess: async () => ({ features: { financials, ai: true, news: true } }),
      requireFeature: () => {},
      reserveAccess: async (_, __, bucket) => { calls.push(bucket); if (bucket === "ai" && monthError) throw monthError; },
    },
    "analyst-status": { analystStatus: () => ({ available, message: "AI setup is incomplete." }) },
    providers: { researchSymbol: (s) => s, research: async () => ({}) },
    report: { evidenceFor: () => refs },
    "ai-provider-request": { aiProviderRequest: async () => { calls.push("MODEL"); throw Error("provider failure"); } },
  };
  const exports = {};
  new Function("require", "exports", code)((id) => imports[id.split("/").at(-1)] ?? {}, exports);
  return {
    calls,
    run: () => exports.POST(
      new Request("https://example.test/api/ask/TEST", {
        method: "POST",
        body: JSON.stringify({ question: "What is revenue?" }),
      }),
      { params: Promise.resolve({ symbol: "TEST" }) },
    ),
  };
}

test("AI configuration, daily quota and plan entitlement failures retain dated records without authorizing a model call", async () => {
  for (const input of [
    { available: false },
    { quota: { error: { message: "internal SQL failure" } } },
    { quota: { data: false } },
    { monthError: new HttpError("exceeded", 429) },
    { monthError: new HttpError("unavailable", 503) },
  ]) {
    const h = harness(input);
    const response = await h.run();
    assert.equal(response.recordsOnly, true);
    assert.equal(response.facts[0].value, 102);
    assert.equal(response.claims.length, 0);
    assert.ok(response.recordNotice);
    assert.ok(!h.calls.includes("MODEL"));
    assert.doesNotMatch(JSON.stringify(response), /internal SQL failure/);
    if (input.available === false) assert.deepEqual(h.calls, ["research"]);
  }
});

test("AI permission does not expose disabled financial statements", async () => {
  const h = harness({ financials: false });
  const response = await h.run();
  assert.deepEqual(response.facts, []);
  assert.deepEqual(response.sources, []);
  assert.deepEqual(h.calls, ["research"]);
});
