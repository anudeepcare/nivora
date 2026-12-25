import {
  publicNewsRequest,
  publicNewsEvidence,
} from "../lib/ask-public-news.ts";
import test from "node:test";
import assert from "node:assert/strict";
import * as ask from "../lib/ask-evidence.ts";
test("explicit requested order and focus beat dictionary order; exclusions and earnings calls are respected", () => {
  assert.deepEqual(ask.selectedAskTopics("Options, earnings and news"), [
    "options",
    "earnings",
    "news",
  ]);
  assert.deepEqual(
    ask.selectedAskTopics("News and earnings; focus on options"),
    ["options", "news", "earnings"],
  );
  assert.deepEqual(
    ask.selectedAskTopics("Explain the earnings call, not options or news"),
    ["earnings"],
  );
  assert.deepEqual(ask.selectedAskTopics("Analyst upgrades and downgrades"), [
    "analystChanges",
  ]);
  assert.deepEqual(
    ask.selectedAskTopics("Analyst upgrades and consensus targets"),
    ["analystChanges", "analysts"],
  );
});
test("repeated focus, narrow negation and lowercase explicit subjects are handled", () => {
  assert.deepEqual(
    ask.askEvidencePlan("News, earnings and options; focus on options", "TEST")
      .topics,
    ["options", "news"],
  );
  assert.deepEqual(ask.selectedAskTopics("No news, focus on options"), [
    "options",
  ]);
  assert.deepEqual(ask.selectedAskTopics("Not only news but also earnings"), [
    "news",
    "earnings",
  ]);
  assert.deepEqual(
    ask.selectedAskTopics("earnings were not good and analyst downgrades"),
    ["earnings", "analystChanges"],
  );
  assert.deepEqual(ask.selectedAskTopics("Skip news and options; earnings"), [
    "earnings",
  ]);
  assert.ok(ask.askEvidencePlan("News for $aapl", "TEST").error);
  assert.equal(ask.askEvidencePlan("News for $test", "TEST").error, null);
});
test("focus supports complete analyst phrases and named topic lists", () => {
  assert.deepEqual(
    ask.askEvidencePlan(
      "News earnings options; focus on analyst upgrades",
      "TEST",
    ).topics,
    ["analystChanges", "news"],
  );
  assert.deepEqual(
    ask.askEvidencePlan(
      "News earnings options; focus on analysts downgrades",
      "TEST",
    ).topics,
    ["analystChanges", "news"],
  );
  assert.deepEqual(
    ask.askEvidencePlan(
      "News earnings options; focus on options and earnings",
      "TEST",
    ).topics,
    ["options", "earnings"],
  );
});
test("typed plan keeps selected subject explicit and blocks unsupported or ambiguous subject without guessing", () => {
  assert.equal(typeof ask.askEvidencePlan, "function");
  const plan = ask.askEvidencePlan("Options, earnings and news", "TEST");
  assert.deepEqual(plan.topics, ["options", "earnings"]);
  assert.deepEqual(plan.omitted, ["news"]);
  assert.equal(plan.error, null);
  for (const [q, s] of [
    ["news", ""],
    ["Compare $TEST and $OTHER news", "TEST"],
    ["News for $OTHER", "TEST"],
    ["Analyze my portfolio holdings", "TEST"],
    ["News across all stocks", "TEST"],
  ])
    assert.ok(ask.askEvidencePlan(q, s).error);
  assert.equal(
    ask.askEvidencePlan("How is this company changing?", "TEST").error,
    null,
  );
  assert.deepEqual(
    ask.askEvidencePlan("How is this company changing?", "TEST").topics,
    [],
  );
});
test("analyst-change evidence uses dated published firm actions, not consensus or invented target units", async () => {
  const now = "2026-11-18T12:00:00Z",
    calls = [];
  const result = (dataset, data, patch = {}) => ({
    dataset,
    data,
    symbol: "TEST",
    status: "available",
    isPreview: false,
    retrievedAt: now,
    asOf: null,
    ...patch,
  });
  const run = (patch = {}) =>
    ask.askTopicEvidence("TEST", ["analystChanges"], {
      now: () => now,
      news: async () => {
        throw Error("not requested");
      },
      read: async (s, d) => {
        calls.push(d);
        return d === "profile"
          ? result(d, { kind: "STOCK" })
          : result(
              d,
              [
                {
                  firm: "Example Research",
                  actionDate: "2026-11-17",
                  actionType: "UPGRADE",
                  fromGrade: "Hold",
                  toGrade: "Buy",
                  priceTarget: 999,
                  secret: "DO_NOT_FORWARD",
                },
                {
                  firm: "Future",
                  actionDate: "2026-11-19",
                  actionType: "DOWNGRADE",
                },
                {
                  ticker: "OTHER",
                  firm: "Wrong",
                  actionDate: "2026-11-17",
                  actionType: "UPGRADE",
                },
              ],
              patch,
            );
      },
    });
  const out = await run();
  assert.deepEqual(calls, ["profile", "analystActions"]);
  assert.equal(out.evidence.length, 1);
  assert.equal(out.evidence[0].value, null);
  assert.equal(out.evidence[0].period, "2026-11-17");
  assert.match(out.evidence[0].passage, /Example Research.*UPGRADE.*Hold.*Buy/);
  assert.match(out.evidence[0].url, /analyst-ratings/);
  assert.doesNotMatch(
    JSON.stringify(out.evidence),
    /999|DO_NOT_FORWARD|Future|Wrong/,
  );
  assert.equal(
    (await run({ isPreview: true, status: "preview" })).evidence.length,
    0,
  );
});
import fs from "node:fs";
import ts from "typescript";
import {
  stockQuestion,
  askSchema,
  validateAnswer,
  readAskBody,
  synthesisSchema,
  synthesisReviewSchema,
  validateSynthesis,
  validateSynthesisReview,
} from "../lib/ask-auryn.ts";
import { createAskDeadline, askModelTimeout } from "../lib/ask-deadline.ts";
import { readBoundedMarketJson } from "../lib/market-response.ts";
function load(file, bindings, name) {
  const source = fs.readFileSync(file, "utf8"),
    ast = ts.createSourceFile(
      file,
      source,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
  const js = ts.transpileModule(
    ast.statements
      .filter((n) => !ts.isImportDeclaration(n))
      .map((n) =>
        n
          .getText(ast)
          .replace(/^export default /, "")
          .replace(/^export /, ""),
      )
      .join("\n"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  return new Function(...Object.keys(bindings), js + ";return " + name)(
    ...Object.values(bindings),
  );
}
test("actual Ask route enforces selected topics before acquisition and carries dated action citations into escaped UI", async () => {
  const now = new Date().toISOString(),
    calls = [],
    features = [],
    modelInputs = [];
  let researchCalls = 0,
    deny = false,
    reviewSafe = true,
    malformed = false, malicious = false,
    hangResearch = false;
  class HttpError extends Error {
    constructor(m, status) {
      super(m);
      this.status = status;
    }
  }
  const result = (dataset, data) => ({
    symbol: "TEST",
    dataset,
    data,
    status: "available",
    isPreview: false,
    retrievedAt: now,
    asOf: now.slice(0, 10),
  });
  const cashFacts = [];
  const POST = load(
    "app/api/ask/[symbol]/route.ts",
    {
      account: async () => ({
        user: { id: "test-user", email_confirmed_at: now },
        db: { rpc: async () => ({ data: true }) },
      }),
      failure: (e) =>
        Response.json({ error: e.message }, { status: e.status || 500 }),
      HttpError,
      limit: async () => {},
      privateJson: Response.json,
      requestAccess: async () => ({ sampleOnly: false,features:{technicals:true} }),
      perspective:()=>({dca:{}}),
      currentPace:()=>({level:1,date:"2026-12-21",provisional:true}),
      PACE_LEVELS:["Paused","Watch zone"],
      requireFeature: (_, f) => {
        features.push(f);
        if (deny && f === "analysts") throw new HttpError("locked", 403);
      },
      reserveAccess: async () => {},
      researchSymbol: (s) => s,
      research: async () => {
        researchCalls++;
        if (hangResearch) return new Promise(() => {});
        return {};
      },
      evidenceFor: () => [...cashFacts],
      analystStatus: () => ({ available: true }),
      createAskDeadline: (signal) =>
        createAskDeadline(signal, hangResearch ? 10 : 55000),
      askModelTimeout,
      readAskBody,
      readBoundedMarketJson,
      synthesisSchema,
      synthesisReviewSchema,
      validateSynthesis,
      validateSynthesisReview,
      stockQuestion,
      askSchema,
      validateAnswer,
      ...ask,
      publicNewsRequest,
      publicNewsEvidence,
      readPublicationSearch: async () => {
        throw Error("No public search consent");
      },
      sentisenseRead: async (s, d) => {
        calls.push([s, d]);
        return result(
          d,
          d === "profile"
            ? { kind: "STOCK" }
            : d === "analystActions"
              ? [
                  {
                    firm: "<script>untrusted</script>",
                    actionDate: now.slice(0, 10),
                    actionType: "UPGRADE",
                    fromGrade: "Hold",
                    toGrade: "Buy",
                    priceTarget: 987,
                  },
                ]
              : { latest: { callVol: 0 } },
        );
      },
      eodNews: async () => {
        throw Error("news omitted");
      },
      process: {
        env: { OPENAI_API_KEY: "synthetic", OPENAI_MODEL: "fixture" },
      },
      aiProviderRequest: async (_fetch, _key, _model, body) => {
        const input = JSON.parse(body.input);
        modelInputs.push(input);
        const fact = input.observations.find((e) =>
          e.id.startsWith("T-analystChanges-"),
        ) ?? input.observations[0];
        return {
          response: Response.json({
            status: "completed",
            output: [
              {
                type: "message",
                content: [
                  {
                    type: "output_text",
                    text: JSON.stringify(
                      input.claims
                        ? {
                            safe: reviewSafe,
                            claims: input.claims.map((_, index) => ({
                              index,
                              supported: reviewSafe,
                            })),
                          }
                        : {
                            answer: [
                              {
                                text: malformed ? "Unverified 500% growth." : malicious
                                  ? "The chief executive has resigned."
                                  : "A published analyst action is available, but it does not establish a change in company performance.",
                                evidenceIds: [fact.id],
                              },
                            ],
                            interpretation: [],
                            missing: ["causal_evidence"],
                            factIds: [fact.id],
                          },
                    ),
                  },
                ],
              },
            ],
          }),
        };
      },
    },
    "POST",
  );
  const req = (q,previous) =>
      new Request("https://example.test/api/ask/TEST", {
        method: "POST",
        body: JSON.stringify({
          question: q,previous,
        }),
      }),
    context = { params: Promise.resolve({ symbol: "TEST" }) };
  const oversized = new Request("https://example.test/api/ask/TEST", {
    method: "POST",
    body: new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(8193));
      },
    }),
    duplex: "half",
  });
  assert.equal((await POST(oversized, context)).status, 400);
  assert.equal(
    (
      await POST(
        new Request("https://example.test/api/ask/TEST", {
          method: "POST",
          body: JSON.stringify({
            question: "Analyst upgrades",
            portfolio: { private: "SHOULD_NOT_LEAVE" },
          }),
        }),
        context,
      )
    ).status,
    400,
  );
  assert.equal(researchCalls, 0);
  assert.equal(calls.length, 0);
  assert.equal((await POST(req("News for $OTHER"), context)).status, 400);
  assert.equal(researchCalls, 0);
  assert.equal(calls.length, 0);
  deny = true;
  assert.equal((await POST(req("Analyst upgrades"), context)).status, 403);
  assert.equal(calls.length, 0);
  deny = false;
  const response = await POST(
    req("Analyst upgrades then options and news"),
    context,
  );
  assert.equal(response.status, 200);
  const answer = await response.json();
  assert.deepEqual(calls, [
    ["TEST", "profile"],
    ["TEST", "analystActions"],
    ["TEST", "options"],
  ]);
  assert.ok(features.includes("analysts") && features.includes("options"));
  assert.equal(modelInputs.length, 2);
  assert.match(
    answer.limitations.join(" "),
    /Not retrieved in this answer: news/,
  );
  assert.doesNotMatch(JSON.stringify(modelInputs), /SHOULD_NOT_LEAVE|987/);
  assert.match(answer.facts[0].url, /analyst-ratings/);
  assert.equal(answer.facts[0].period, now.slice(0, 10));
  malformed = true;
  const limited = await (await POST(req("Analyst upgrades"),context)).json();
  assert.equal(limited.recordsOnly,true);
  assert.deepEqual(limited.claims,[]);
  assert.ok(limited.facts.length);
  assert.doesNotMatch(JSON.stringify(limited),/Unverified 500%/);
  malformed=false;
  reviewSafe = false;
  malicious = true;
  const rejected = await POST(
    req("Did the chief executive resign? Analyst upgrades"),
    context,
  );
  assert.equal(rejected.status, 200);
  const fallback = await rejected.json();
  assert.equal(fallback.recordsOnly,true);
  assert.deepEqual(fallback.claims,[]);
  assert.doesNotMatch(
    JSON.stringify(fallback),
    /chief executive has resigned/,
  );
  assert.doesNotMatch(JSON.stringify(modelInputs), /SHOULD_NOT_LEAVE/);
  const compare = "How do earnings compare with operating cash flow?";
  const beforeCash = modelInputs.length;
  const fact = (id,name,period,unit="USD") => ({id,label:name+" · "+period+" · quarterly",period,unit,value:42,filed:period,url:"https://example.test"});
  cashFacts.push(fact("E1","netIncome","2025-03-31"),fact("E2","operatingCashFlow","2024-12-31"));
  const unmatched = await (await POST(req(compare),context)).json();
  assert.equal(unmatched.recordsOnly,true);
  assert.equal(unmatched.facts.length,1);
  assert.equal(modelInputs.length,beforeCash);
  cashFacts.push(fact("E3","operatingCashFlow","2025-03-31","EUR"));
  await POST(req(compare),context);
  assert.equal(modelInputs.length,beforeCash);
  cashFacts[2].unit="USD";
  malformed=true;
  const pair=await (await POST(req(compare),context)).json();
  assert.equal(modelInputs.length,beforeCash+1);
  assert.deepEqual(pair.facts.map(f=>f.id),["E1","E3"]);
  assert.match(pair.calculation,/were equal/);
  assert.match(pair.insights[0], /2025-03-31 .*100% of net income/);
  cashFacts[0].value=-42;
  const loss=await (await POST(req(compare),context)).json();
  assert.ok(!loss.insights.some(line=>line.includes("% of net income")));
  cashFacts[0].value=52;
  malformed=false;
  const rejectedPair=await (await POST(req("Compare net income and operating cash flow for the latest reported quarter."),context)).json();
  assert.deepEqual(rejectedPair.claims,[]);
  assert.equal(rejectedPair.calculation,"Net income was 10 USD above operating cash flow.");
  cashFacts[0].value=32;
  const below=await (await POST(req("Earnings vs operating cash flow?"),context)).json();
  assert.equal(below.calculation,"Net income was 10 USD below operating cash flow.");
  const timing=await (await POST(req("Buy now or wait"),context)).json();
  assert.match(timing.paceNote,/P1 · Watch zone/);
  assert.deepEqual(timing.claims,[]);
  const contextReply=await (await POST(req("Explain that simply",["Buy now or wait"]),context)).json();
  assert.match(contextReply.paceNote,/P1/);
  assert.deepEqual(modelInputs.at(-1).previous,["Buy now or wait"]);
  const pairReply=await (await POST(req("Compare TEST with META"),context)).json();
  assert.match(pairReply.insights[0],/TEST .* vs META/);
  assert.equal(new Set(pairReply.sources.map(s=>s.id)).size,pairReply.sources.length);
  assert.equal((await POST(req("Explain that",["one","two","three"]),context)).status,400);
  assert.equal((await POST(req("Compare TEST with"),context)).status,400);
  cashFacts.length=0;
  malformed=true;
  for (const date of ["2025-03-31","2024-03-31"]) {
    cashFacts.push(fact("O"+date,"operatingCashFlow",date),fact("C"+date,"capex",date));
  }
  const history=await (await POST(req("How has free cash flow changed over the last year?"),context)).json();
  assert.equal(history.recordsOnly,true);
  assert.deepEqual(history.sources.map(f=>f.id),cashFacts.map(f=>f.id));
  cashFacts.forEach(f=>{f.start=f.period.slice(0,4)+"-01-01"; f.basis="Provider";f.value=f.id.startsWith("C")?-10:(f.period.startsWith("2025")?100:70)});
  const yearly=await (await POST(req("How has TEST free cash flow changed year over year? Compare the same quarter last year and explain what changed."),context)).json();
  assert.match(yearly.insights.join(" "),/\$90.*\$60/);
  assert.equal(yearly.sources.length,4);
  cashFacts.length=0;
  malformed=false;
  hangResearch = true;
  const modelCount = modelInputs.length;
  const timed = await POST(req("What are the earnings?"), context);
  assert.equal(timed.status, 503);
  assert.match(
    JSON.stringify(await timed.json()),
    /exceeded the available time/,
  );
  assert.equal(modelInputs.length, modelCount);
  hangResearch = false;
  const React = await import("react"),
    { renderToStaticMarkup } = await import("react-dom/server");
  let cursor = 0;
  const states = ["question", false, answer, ""];
  const UI = load(
    "components/AskAurynQuestion.tsx",
    {
      React,
      useState: (initial) => [
        cursor < states.length ? states[cursor++] : initial,
        () => {},
      ],
      useRef: (value) => ({ current: value }),
      useEffect: () => {},
      useProduct: () => ({ demo: false }),
      api: async () => {},
      styles: new Proxy({}, { get: (_, k) => String(k) }),
    },
    "AskAurynQuestion",
  );
  const html = renderToStaticMarkup(
    React.createElement(UI, { symbol: "TEST" }),
  );
  assert.match(html, /&lt;script&gt;untrusted&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>|987/);
  assert.match(html, /Published analyst action/);
});

test("story evidence preserves editorial provenance and never substitutes assembly for event time", async () => {
  const now = "2026-11-18T12:00:00Z";
  const evidence = await ask.askTopicEvidence("TEST", ["news"], {
    now: () => now,
    news: async () => ({ status: "unavailable", articles: [] }),
    read: async (_, dataset) => ({
      dataset,
      symbol: "TEST",
      status: "available",
      isPreview: false,
      retrievedAt: now,
      asOf: null,
      data:
        dataset === "profile"
          ? { kind: "STOCK" }
          : [
              {
                tickers: ["TEST"],
                brokeAt: null,
                cluster: {
                  title: "Undated editorial",
                  clusteredAt: Date.parse(now) / 1000,
                },
              },
              {
                tickers: ["TEST"],
                brokeAt: Date.parse("2026-11-17T12:00:00Z") / 1000,
                cluster: {
                  title: "Dated editorial",
                  clusteredAt: Date.parse(now) / 1000,
                },
              },
            ],
    }),
  });
  assert.equal(evidence.evidence.length, 1);
  assert.equal(evidence.evidence[0].period, "2026-11-17");
  assert.match(evidence.evidence[0].label, /Provider-generated/);
  assert.match(evidence.evidence[0].url, /docs\/api\/documents/);
  assert.match(evidence.limitations.join(" "), /assembly time is not/);
});
