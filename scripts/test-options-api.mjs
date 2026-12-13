import {
  setupFixtureAccess,
  fixtureAccessResponse,
} from "./fixture-access.mjs";
// Built-handler tests with synthetic auth and dataset transport. No live provider calls.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url),
  route = require("../.next/server/app/api/options/[symbol]/route.js")
    .routeModule.userland;
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://options-fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "fixture";
process.env.AURYN_ACCESS_ENABLED = "false";
process.env.AURYN_SHARED_MARKET_GUARD = "false";
process.env.EODHD_API_KEY = "fixture-not-a-secret";
process.env.AURYN_OPTIONS_ENABLED = "false";
process.env.AURYN_OPTIONS_PROVIDER = "eodhd";
let vendor = 0;
setupFixtureAccess();
globalThis.fetch = async (input) => {
  const accessFixture = fixtureAccessResponse(input);
  if (accessFixture) return accessFixture;
  const u = new URL(String(input));
  if (u.pathname === "/auth/v1/user")
    return Response.json({
      id: "fixture-user",
      email: "fixture@example.invalid",
      app_metadata: {},
      user_metadata: {},
    });
  if (u.hostname === "eodhd.com") vendor++;
  throw Error("Unexpected request " + u.pathname);
};
const req = (symbol, auth = true) =>
    new Request("https://auryn.example/api/options/" + symbol, {
      headers: auth ? { Authorization: "Bearer fixture" } : {},
    }),
  ctx = (s) => ({ params: Promise.resolve({ symbol: s }) });
let r = await route.GET(req("APP", false), ctx("APP"));
assert.equal(r.status, 401);
r = await route.GET(req("APP"), ctx("APP"));
assert.equal(r.status, 200);
assert.equal((await r.json()).status, "unavailable");
assert.equal(vendor, 0);
r = await route.GET(req("BTC/USD"), ctx("BTC/USD"));
assert.equal(r.status, 400);
assert.equal(vendor, 0);
process.env.AURYN_OPTIONS_ENABLED = "true";
r = await route.GET(req("APP"), ctx("APP"));
assert.equal(r.status, 200);
const unavailable = await r.json();
assert.equal(unavailable.status, "unavailable");
assert.deepEqual(unavailable.contracts, []);
assert.equal(unavailable.complete, false);
assert.equal(vendor, 0);
console.log(
  "4 options API checks passed for authorization, disabled access, instrument validation and provider isolation.",
);
process.env.AURYN_OPTIONS_PROVIDER = "alpaca";
process.env.ALPACA_PAPER_API_KEY = "fixture";
process.env.ALPACA_PAPER_API_SECRET = "fixture";
process.env.AURYN_ALPACA_OPTIONS_FEED = "indicative";
const contract =
  "APP" +
  new Date(Date.now() + 30 * 86400000)
    .toISOString()
    .slice(2, 10)
    .replaceAll("-", "") +
  "C00100000";
let alpacaCalls = 0;
const previousFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const accessFixture = fixtureAccessResponse(input);
  if (accessFixture) return accessFixture;
  const u = new URL(String(input));
  if (u.hostname === "data.alpaca.markets") {
    alpacaCalls++;
    assert.equal(u.searchParams.get("feed"), "indicative");
    return Response.json({
      snapshots: {
        [contract]: {
          latestQuote: {
            bp: 10,
            ap: 11,
            t: new Date(Date.now() - 30000).toISOString(),
          },
          impliedVolatility: 0.4,
          greeks: { gamma: 0.02 },
        },
      },
    });
  }
  if (u.hostname === "paper-api.alpaca.markets") {
    alpacaCalls++;
    assert.equal(u.pathname, "/v2/options/contracts");
    return Response.json({
      option_contracts: [
        {
          symbol: contract,
          multiplier: "100",
          size: "100",
          open_interest: "200",
          open_interest_date: new Date().toISOString().slice(0, 10),
        },
      ],
    });
  }
  return previousFetch(input, options);
};
r = await route.GET(req("APP"), ctx("APP"));
assert.equal(r.status, 200);
const alpaca = await r.json();
assert.equal(alpaca.status, "available");
assert.equal(alpaca.complete, false);
assert.equal(alpaca.paginationComplete, true);
assert.equal(alpaca.contracts.length, 1);
assert.equal(alpaca.contracts[0].id, contract);
assert.equal(alpaca.contracts[0].standard, false);
assert.equal(vendor, 0);
assert.equal(alpaca.contracts[0].oi, 200);
assert.equal(alpaca.contracts[0].volume, null);
assert.match(alpaca.frequency, /Indicative/);
assert.equal(alpacaCalls, 2);
r = await route.GET(req("APP"), ctx("APP"));
assert.equal(r.status, 200);
assert.equal(alpacaCalls, 2);
console.log(
  "2 additional Alpaca route checks passed: snapshot/metadata join and cached response. Synthetic transport only.",
);
