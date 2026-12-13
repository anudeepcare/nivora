import {
  setupFixtureAccess,
  fixtureAccessResponse,
} from "./fixture-access.mjs";
// Built-route regressions. Identity and provider transports are fixtures; no paid requests.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const route = (p) =>
  require(`../.next/server/app/api/${p}/route.js`).routeModule.userland;
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://account.example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-public";
process.env.TWELVE_DATA_API_KEY = "test-provider";
process.env.EODHD_API_KEY = "fixture-eodhd";
delete process.env.EODHD_API_TOKEN;
process.env.SEC_USER_AGENT = "AURYN research-test@test.invalid";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.AURYN_REQUIRE_DISTRIBUTED_BUDGET;
delete process.env.OPENAI_API_KEY;
delete process.env.OPENAI_MODEL;
process.env.AURYN_AI_ENABLED = "false";
const headers = {
  Authorization: "Bearer fixture",
  "Content-Type": "application/json",
};
const calls = [];
const cryptoStamp = Math.floor(Date.now() / 1000) - 60;
const staleStamp = cryptoStamp - 86400;
setupFixtureAccess();
globalThis.fetch = async (input, options) => {
  const accessFixture = fixtureAccessResponse(input);
  if (accessFixture) return accessFixture;
  const u = new URL(String(input));
  calls.push(u);
  if (u.pathname === "/auth/v1/user")
    return Response.json({
      id: "00000000-0000-4000-8000-000000000001",
      email_confirmed_at: "2026-01-01",
    });
  if (
    u.pathname === "/rest/v1/portfolio_positions" &&
    options?.method === "PATCH"
  ) {
    assert.equal(
      u.searchParams.get("user_id"),
      "eq.00000000-0000-4000-8000-000000000001",
    );
    assert.equal(u.searchParams.get("currency"), "is.null");
    assert.equal(JSON.parse(options.body).currency, "USD");
    return Response.json([{ id: "00000000-0000-4000-8000-000000000111" }]);
  }
  if (u.pathname === "/rest/v1/rpc/auryn_set_watch") {
    const { p_symbol } = JSON.parse(options.body);
    assert.ok(
      !["BTC", "ETH"].includes(p_symbol),
      "Unwatching crypto must not remove a stock with a similar ticker",
    );
    return Response.json(null);
  }
  if (u.hostname === "eodhd.com") {
    const id = u.pathname.split("/").at(-1);
    const symbol = id.split(".")[0];
    if (u.pathname === "/api/search/SAP")
      return Response.json([
        {
          Code: "SAP",
          Exchange: "XETR",
          Currency: "EUR",
          Type: "Common Stock",
          Name: "SAP SE",
        },
        {
          Code: "SAP",
          Exchange: "NYSE",
          Currency: "USD",
          Type: "American Depositary Receipt",
          Name: "SAP SE Sponsored ADR",
        },
      ]);
    if (u.pathname.startsWith("/api/real-time/")) {
      if (symbol === "DOGE-USD") return new Response("", { status: 503 });
      return Response.json({
        code: symbol === "ADA-USD" ? "OTHER-USD.CC" : id,
        close: ["ETH-USD", "BTC-USD"].includes(symbol) ? 202 : 200,
        timestamp: symbol === "SOL-USD" ? staleStamp : cryptoStamp,
      });
    }
    if (u.pathname.startsWith("/api/splits/")) return Response.json([]);
    if (u.pathname.startsWith("/api/eod/"))
      return Response.json([
        {
          date: "2026-01-05",
          open: 199,
          high: 203,
          low: 199,
          close: 200,
          volume: 1000,
        },
      ]);
    if (u.pathname.includes("/fundamentals/")) {
      const general = {
        Code: symbol,
        Name: symbol,
        Exchange: "NYSE",
        CurrencyCode: "USD",
        CIK: "0001000184",
        CountryISO: symbol === "SAP" ? "DE" : "US",
      };
      if (u.searchParams.has("filter")) return Response.json(general);
      const row = {
        date: "2025-12-31",
        filing_date: "2026-02-01",
        currency_symbol: symbol === "SAP" ? "EUR" : "USD",
      };
      const Financials =
        symbol === "NOW"
          ? {}
          : {
              Income_Statement: {
                yearly: {
                  one: { ...row, totalRevenue: symbol === "ASTS" ? 70 : 1000 },
                },
              },
              Cash_Flow: {
                yearly: {
                  one: { ...row, totalCashFromOperatingActivities: 200 },
                },
              },
            };
      return Response.json({ General: general, Financials });
    }
    if (u.pathname.startsWith("/api/sec-filings/")) {
      if (u.pathname.includes("ASTS.US"))
        return new Response("", { status: 503 });
      if (id === "10q") return Response.json({ data: [] });
      const valid = {
        accession_number: "0001000184-26-00003" + (id === "10k" ? "1" : "2"),
        filed_at: id === "10k" ? "2026-02-01" : "2026-01-27",
      };
      return Response.json({
        data: [
          { ...valid, accession_number: "malformed" },
          { ...valid, filed_at: "2099-11-01" },
          valid,
        ],
      });
    }
  }
  throw Error("Unexpected transport: " + u.hostname + u.pathname);
};
const checks = [];
async function check(name, fn) {
  try {
    await fn();
    checks.push({ name, passed: true });
  } catch (e) {
    checks.push({ name, passed: false, error: e.message });
  }
}
const get = (p, symbol = "SAP") =>
  route(p).GET(
    new Request(`https://test.invalid/api/${p}?q=SAP`, { headers }),
    { params: Promise.resolve({ symbol }) },
  );
await check("SAP search keeps the NYSE USD listing", async () => {
  const r = await get("search");
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.deepEqual(
    d.results.map((x) => [x.symbol, x.exchange, x.currency]),
    [["SAP", "NYSE", "USD"]],
  );
});
await check(
  "A mismatched crypto quote cannot be shown as the requested asset",
  async () => {
    const d = await (await get("research/[symbol]", "ADA/USD")).json();
    assert.equal(d.quote.price, null);
    assert.equal(d.company.symbol, "ADA/USD");
    assert.equal(d.quote.stale, true);
    assert.ok(
      d.issues.some((x) => x.startsWith("Quote:") && x.includes("invalid")),
    );
  },
);
for (const [symbol, name] of [
  ["BTC-USD", "Bitcoin"],
  ["ETH-USD", "Ethereum"],
])
  await check(
    `${symbol} URL slug resolves to the crypto identity`,
    async () => {
      const response = await get("research/[symbol]", symbol);
      const d = await response.json();
      assert.equal(response.status, 200);
      assert.equal(d.company.name, name);
      assert.equal(d.company.assetType, "crypto");
      assert.equal(d.company.symbol, symbol.replace("-", "/"));
    },
  );

async function filings(symbol) {
  const response = await route("filings").GET(
    new Request("https://test.invalid/api/filings?symbol=" + symbol, {
      headers,
    }),
  );
  assert.equal(response.status, 200);
  return response.json();
}
const sap = await (await get("research/[symbol]")).json();
await check("SAP research remains usable with IFRS reporting currency", () => {
  assert.equal(sap.company.exchange, "NYSE");
  assert.equal(sap.quote.currency, "USD");
  assert.equal(sap.facts.find((x) => x.metric === "revenue").currency, "EUR");
});
await check(
  "Filings keep only valid dated reports across independently requested forms",
  async () => {
    const data = await filings("MSFT");
    assert(
      data.filings.every((f) =>
        f.url.startsWith("https://www.sec.gov/Archives/edgar/data/1000184/"),
      ),
    );
    assert.deepEqual(
      data.filings.map((x) => x.form),
      ["10-K", "8-K"],
    );
  },
);
await check(
  "IFRS operating cash flow is retained without inventing capex",
  () => {
    assert.equal(
      sap.facts.find((x) => x.metric === "operatingCashFlow")?.value,
      200,
    );
    assert.equal(
      sap.facts.some((x) => x.metric === "capex"),
      false,
    );
  },
);
await check(
  "A missing financial dataset preserves separately sourced company filings",
  async () => {
    const d = await (await get("research/[symbol]", "NOW")).json();
    assert.equal((await filings("NOW")).filings.length, 2);
    assert.equal(d.facts.length, 0);
    assert.ok(d.issues.length);
  },
);
await check(
  "A submissions outage does not discard available financial facts",
  async () => {
    const d = await (await get("research/[symbol]", "ASTS")).json();
    assert.equal(
      d.facts.find((f) => f.metric === "revenue" && f.end === "2025-12-31")
        ?.value,
      70,
    );
    const reports = await filings("ASTS");
    assert.equal(reports.filings.length, 0);
    assert.equal(reports.issues.length, 3);
  },
);
await check(
  "AI availability is readable before generation and spends no credits",
  async () => {
    const r = await get("analyst/[symbol]");
    assert.equal(r.status, 200);
    const d = await r.json();
    assert.equal(d.available, false);
    assert.equal(d.reason, "disabled");
    assert.ok(!calls.some((u) => u.hostname === "api.openai.com"));
  },
);
await check(
  "Crypto quote preserves the actual observation timestamp",
  async () => {
    const r = await route("quotes").GET(
      new Request(
        "https://test.invalid/api/quotes?symbols=BTC%2FUSD,ETH%2FUSD",
        { headers },
      ),
    );
    const d = await r.json();
    for (const symbol of ["BTC/USD", "ETH/USD"]) {
      assert.equal(d[symbol].quote.price, 202);
      assert.equal(d[symbol].quote.stale, false);
      assert.equal(Date.parse(d[symbol].quote.asOf), cryptoStamp * 1000);
    }
  },
);
await check(
  "Cost-currency confirmation updates only selected own rows with no currency",
  async () => {
    const r = await route("workspace").POST(
      new Request("https://test.invalid/api/workspace", {
        method: "POST",
        headers,
        body: JSON.stringify({
          op: "confirm-cost-currency",
          currency: "USD",
          ids: ["00000000-0000-4000-8000-000000000111"],
        }),
      }),
    );
    assert.equal(r.status, 200);
    assert.ok(
      calls.some(
        (u) =>
          u.pathname === "/rest/v1/portfolio_positions" &&
          u.searchParams.has("id"),
      ),
    );
  },
);
await check(
  "Crypto quotes preserve a stale reading and isolate a separate outage",
  async () => {
    const r = await route("quotes").GET(
      new Request(
        "https://test.invalid/api/quotes?symbols=DOGE%2FUSD,SOL%2FUSD",
        { headers },
      ),
    );
    const d = await r.json();
    assert.ok(d["DOGE/USD"].error);
    assert.equal(d["DOGE/USD"].quote, undefined);
    assert.equal(d["SOL/USD"].quote.price, 200);
    assert.equal(d["SOL/USD"].quote.stale, true);
    assert.equal(Date.parse(d["SOL/USD"].quote.asOf), staleStamp * 1000);
    assert(!calls.some((x) => x.hostname === "api.twelvedata.com"));
  },
);
await check(
  "Removing a crypto pair cannot remove the similarly named equity",
  async () => {
    const r = await route("workspace").POST(
      new Request("https://test.invalid/api/workspace", {
        method: "POST",
        headers,
        body: JSON.stringify({ op: "unwatch", symbol: "BTC/USD" }),
      }),
    );
    assert.equal(r.status, 200);
  },
);
await check(
  "Currency confirmation rejects malformed record IDs before database write",
  async () => {
    const before = calls.filter(
      (u) => u.pathname === "/rest/v1/portfolio_positions",
    ).length;
    const r = await route("workspace").POST(
      new Request("https://test.invalid/api/workspace", {
        method: "POST",
        headers,
        body: JSON.stringify({
          op: "confirm-cost-currency",
          currency: "USD",
          ids: ["all"],
        }),
      }),
    );
    assert.equal(r.status, 400);
    assert.equal(
      calls.filter((u) => u.pathname === "/rest/v1/portfolio_positions").length,
      before,
    );
  },
);
await check(
  "One malformed saved ticker does not block SAP, HIMS or OSCR prices",
  async () => {
    const response = await route("quotes").GET(
      new Request(
        "https://test.invalid/api/quotes?symbols=SAP,BAD%3F,HIMS,OSCR",
        { headers },
      ),
    );
    assert.equal(response.status, 200);
    const data = await response.json();
    for (const symbol of ["SAP", "HIMS", "OSCR"])
      assert.equal(data[symbol].quote.price, 200);
    assert.equal(typeof data["BAD?"].error, "string");
  },
);
for (const c of checks)
  console.log(
    `${c.passed ? "PASS" : "FAIL"} ${c.name}${c.error ? " — " + c.error : ""}`,
  );
if (checks.some((c) => !c.passed)) process.exitCode = 1;
