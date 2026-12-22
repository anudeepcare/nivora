// Optional local tests, no network, credentials or account needed.
const fs = require("node:fs"), vm = require("node:vm"), assert = require("node:assert/strict")
const env = vm.createContext({})
vm.runInContext(fs.readFileSync(__dirname+"/Auryn/Calculations.js","utf8"), env)
const sample = require("./Auryn/Examples.json")
const run = p => JSON.parse(env.calculateAuryn(JSON.stringify(p)))
const shapes = new Set()
for (const [symbol, r] of Object.entries(sample)) {
  const d = run({r})
  assert.equal(r.company.symbol, symbol)
  assert.equal(r.demo, true)
  const last = r.history.at(-1), previous = r.history.at(-2)
  assert(Math.abs(last.close-r.quote.price)<1e-7, symbol+" price")
  assert(Math.abs(100*(last.close/previous.close-1)-r.quote.changePct)<1e-7, symbol+" change")
  assert(r.history.every(b=>b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close)),symbol+" range")
  shapes.add(r.history.slice(-21).map(b=>(b.close/last.close).toFixed(4)).join(","))
  assert.deepEqual(d.problems, [])
  assert.equal(d.atlas.metrics.length,15)
  assert.equal(d.catalog.length,36)
  assert.equal(d.annual.length,6)
  assert.equal(d.quarterly.length,24)
  assert.equal(d.ttm.length,21)
  assert.equal(d.indicators.length,6)
  assert.equal(d.pace.rows.length,36)
  assert(d.closing.high >= d.closing.last && d.closing.low <= d.closing.last)
  // The long and short controls in Valuation must request distinct return windows.
  assert.equal(d.risk.horizon,252)
  assert.equal(d.shortRisk.horizon,63)
  assert(d.risk.samples < d.shortRisk.samples)
  const { cases, outcome, reference, referenceRange } = d.reference
  assert.equal(reference.price,r.quote.price)
  assert.equal(reference.asOf,r.quote.asOf)
  if (cases.length) {
    assert.deepEqual(cases.map(row=>row.label),["Bear","Base","Bull"])
    assert.equal(outcome.currency,reference.currency)
    assert.equal(referenceRange,null)
    assert(cases.every((row,i)=>Number.isFinite(row.value) && row.value>0 && (!i || row.value>=cases[i-1].value)))
  } else {
    assert.equal(referenceRange.source,"history")
    assert.deepEqual(referenceRange.labels,["Bear","Base","Bull"])
    assert.equal(referenceRange.currency,reference.currency)
    assert.equal(referenceRange.asOf,reference.asOf)
    assert.equal(referenceRange.values[1],reference.price)
    assert(outcome.caveat)
  }
  console.log(symbol,"research OK")
}
assert.equal(shapes.size, Object.keys(sample).length)
// Fabricated examples. Keep price history identical while changing only the funding inputs.
const decisionFixtures = {}
{
  const expanding = structuredClone(sample.IREN)
  for (const fact of expanding.facts) {
    if (fact.end > "2025-06-30") {
      fact.value *= ({revenue: 1.7, operatingIncome: -0.12, capex: 5}[fact.metric] ?? 1)
    }
  }
  const burning = structuredClone(expanding)
  for (const fact of burning.facts) {
    if (fact.end > "2025-06-30" && fact.metric === "operatingCashFlow") fact.value *= -1
  }
  const reported = burning.facts.find(f => f.metric === "revenue" && f.end === "2026-06-30")
  for (const [metric, value] of Object.entries({cash: 100000000, debt: 198000000, equity: 70000000})) {
    burning.facts.push({...reported, id: "fixture:" + metric, metric, value, scope:"instant", start:null})
  }
  const severe = structuredClone(burning)
  severe.facts.find(f => f.metric === "equity").value *= -1
  Object.assign(decisionFixtures, {growthReview: expanding, funding: burning, insolvency: severe})
  for (const owns of [true, false]) {
    const baseline = run({r: expanding, owns})
    assert(baseline.annual.at(-1).operatingCashFlow > 0)
    assert(baseline.annual.at(-1).fcf < 0)
    for (const [report, code] of [[baseline, "growthReview"], [run({r: burning, owns}), "funding"], [run({r: severe, owns}), "insolvency"]]) {
      const decision = report.atlas.decision
      assert.equal(decision.growthCandidate, true)
      assert.equal(decision.explanation.code, code)
      assert.equal(decision.fundingAssessment.distress, code !== "growthReview")
      assert.equal(decision.fundingAssessment.operatingBurn, code !== "growthReview")
      assert.equal(report.atlas.edge.riskReview, code !== "growthReview")
      const expected = code === "growthReview" ? {entry: "Review", holding: "Review"} :
        {entry: "Avoid", holding: code === "funding" ? "Reduce" : "Sell"}
      assert.deepEqual(decision.actions, expected)
      assert.equal(decision.action, owns ? expected.holding : expected.entry)
      assert.equal(report.contribution.multiple, 0)
      assert.deepEqual(report.atlas.edge.pacePeriods, baseline.atlas.edge.pacePeriods)
    }
  }
  // A ticker rename and a suspected growth story must not grant an exemption.
  for (const percent of [19.99, 20, 25]) {
    const candidate = structuredClone(expanding)
    candidate.company.symbol = "TEST"
    for (const f of candidate.facts) if (f.metric === "revenue" && f.end > "2024-06-30") {
      const annual = 1e9 * (f.end > "2025-06-30" ? (100 + percent) / 100 : 1)
      f.value = f.scope === "annual" ? annual : annual / 4
    }
    decisionFixtures["growth-"+percent+"%"] = candidate
    const d = run({r:candidate, owns:true})
    const decision = d.atlas.decision, qualifies = percent >= 20
    assert.equal(decision.growthCandidate,qualifies)
    assert.equal(decision.explanation.code, qualifies ? "growthReview" : "record")
    assert.equal(decision.fundingAssessment.operatingBurn,false)
    assert.deepEqual(decision.actions,{entry:"Review",holding:"Review"})
    assert.equal(d.contribution.multiple,0)
  }
  decisionFixtures.missingFacts = {...expanding,facts:[]}
  const missing = run({r:decisionFixtures.missingFacts,owns:true})
  assert.equal(missing.atlas.decision.explanation.code,"financials")
  assert.equal(missing.contribution.multiple,0)
  console.log("Funding, ownership, missing evidence and 19.99%, 20% and 25% growth boundaries passed.")
  const candles = sample.APP.history
  const dirty = [null, {}, candles[0], ...candles.slice().reverse(), {...candles.at(-1), time:"2099-01-01"}]
  assert.deepEqual(run({r:{...sample.APP, history:dirty}, mode:"settledHistory"}),candles)
  console.log("All-history chart ordering, duplicate removal and invalid dates passed.")
}
const r = sample.APP
// APP's fixture qualifies for the cash-flow model. Compare the exact inputs
// consumed by CaseBand with the separately calculated decision and quote.
const app = run({r,owns:true})
const v = app.atlas.decision.valuation
assert.equal(v.basis,"cash-flow")
assert.deepEqual(app.reference.cases.map(row=>row.value),[v.bear,v.base,v.bull])
assert.deepEqual(app.reference.cases.map(row=>(row.value/app.reference.reference.price-1)*100),
                 app.atlas.cases.map(row=>row.change))
assert.equal(app.reference.outcome.caveat,v.assumptions)
// Synthetic evidence for the web Atlas projection path. No cash-flow history
// and no reported P/E. A compatible near-term EPS range can still qualify.
const sparse = {...r,history:[],facts:[],filings:[]}
const estimate = {frequency:"annual",currency:r.quote.currency}
const evidence = {updatedAt:r.quote.asOf,reportingCurrency:r.quote.currency,estimates:[
  {...estimate,date:"2026-12-31",period:"FY2026",epsLow:4,eps:5,epsHigh:6},
  {...estimate,date:"2029-10-17",period:"FY2029",epsLow:6,eps:8,epsHigh:10}
]}
const projected = run({r:{...sparse,evidence}})
assert.deepEqual(projected.atlas.cases,[])
assert.equal(projected.reference.outcome.method,"Price-anchored earnings sensitivity")
assert.equal(projected.reference.outcome.end,evidence.estimates[1].date)
assert.equal(projected.reference.cases[1].value,r.quote.price/5*8)
assert(projected.reference.cases.every(row=>Number.isFinite(row.annual)))
const analyst = {updatedAt:r.quote.asOf,consensus:{low:100,target:120,high:150}}
const published = run({r:{...sparse,evidence:analyst}}).reference
assert.deepEqual(published.cases,[])
assert.equal(published.referenceRange.source,"analyst")
assert.deepEqual(published.referenceRange.labels,["Low target","Consensus","High target"])
assert.deepEqual(published.referenceRange.values,[100,120,150])
for (const missing of [sparse,
  {...sparse,evidence:{...analyst,consensus:{target:120}}},
  {...sparse,evidence:{...analyst,updatedAt:"2020-01-01"}},
  {...sparse,evidence,quote:{...r.quote,currency:"EUR"}},
  {...sparse,evidence,quote:{...r.quote,price:null,asOf:null}}]) {
  const result = run({r:missing}).reference
  assert.deepEqual(result.cases,[])
  assert.equal(result.referenceRange,null)
  assert(result.outcome.caveat)
}
const recent = run({r:{...sparse,history:r.history.slice(-120)}})
assert.equal(recent.risk.available,false)
assert.equal(recent.shortRisk.horizon,20)
assert.equal(recent.reference.referenceRange.source,"history")
console.log("Atlas models, history, published ranges, missing evidence and 20/63/252-session risk OK")
assert.equal(run({mode:"peers", r, peers:[sample.AAPL,sample.NVDA], months:12}).comparison.rows.length,3)
assert.equal(run({mode:"bank",input:{book:20,roe:12,cost:10,growth:3}}).value,20*9/7)
assert.equal(run({mode:"scenario",input:{capacity:1,revenuePerUnit:100,utilization:80,fcfMargin:20,years:5,multiple:20,netDebt:1,shares:50,dilution:1,discount:10}}).futureEquity,319)
assert.equal(run({mode:"csv",input:"symbol,quantity,cost,currency\nMSFT,2,10,USD"})[0].quantity,2)
assert.throws(()=>run({mode:"csv",input:"symbol,quantity\nMSFT,-1"}))
for(const policy of ["legacy","current-v7"]) assert(Array.isArray(run({mode:"backtest",r,fee:10,policy}).history))
// A different fixture series tests date alignment, without introducing any market data.
const positions=[{symbol:"APP",quantity:1,assetType:"stock",currency:"USD",cost:180}]
const input={positions,quotes:{APP:{quote:r.quote}},history:{APP:{candles:r.history,source:"demo"},SPY:{candles:sample.MSFT.history},QQQ:{candles:[]}},period:"1Y",asOf:"2026-10-17"}
const basket=run({mode:"basket",input})
assert(basket.points.length>220)
assert(basket.overlays[0].points.length>220)
assert.equal(basket.overlays[1].points.length,0)
const plan=run({mode:"monthly",input:{positions,quotes:{APP:r.quote},now:Date.parse("2026-10-17T02:00Z"),candidates:["APP"],budgetCents:12123,capPercent:100}})
assert.equal(plan.rows.reduce((n,x)=>n+x.contributionCents,plan.retainedCents),12123)
console.log("Peer comparison, scenario models, import, DCA, benchmarks and allocation OK")
for (const r of Object.values(sample)) {
  for(const period of ['forming','confirmed']){
    const z=run({mode:'bands',r,period})
    assert.equal(z.ladder.length,5)
    assert.equal(z.ladder.filter(s=>s.current).length,1)
    assert(z.ranges.every(s=>s.low<=s.high && s.level>=0 && s.level<=4))
    assert(z.ranges.some(s=>s.low<=z.reference && z.reference<=s.high))
  }
  for(const style of ['Balanced','Growth','Value','Income','Quality']){
    const report=run({mode:'score',r,style})
    assert.equal(report.style,style)
    assert.equal(report.lenses.length,8)
    assert(report.lenses.every(l=>l.score===null || (l.score>=0&&l.score<=10)))
  }
}
const option=run({mode:"payoff",input:{legs:[{type:'call',quantity:1,strike:100,premium:4.5}],shares:0,stockCost:0,spot:110}})
assert.equal(option.maxLoss,450)
assert.equal(option.atSpot,550)
assert.deepEqual(option.breakEven,[104.5])
const dcf=run({mode:"cash",input:{cashFlow:8,growth:10,discount:10,terminal:3},price:120})
assert(Math.abs(dcf.value-156.44347713079438)<1e-7)
console.log("Completed and forming Pace levels, Atlas styles, expiry values and discounted cash flow OK")
const baseline=run({r}).atlas.decision.reference
const horizons=run({mode:'horizons',r,reference:baseline})
assert.equal(horizons.usable,true)
assert.equal(horizons.price,baseline.price)
for(const asOf of ['2020-01-01T00:00:00Z','2030-01-01T00:00:00Z','bad date']){
 assert.equal(run({mode:'horizons',r,reference:{...baseline,asOf}}).usable,false)
}
const eps=run({mode:'eps',input:{price:100,annualReturn:8,multiple:25,years:3,eps:null}})
assert.equal(eps.gapPercent,null)
assert(Math.abs(eps.requiredEps - 5.038848)<1e-7)

// Receipt formulas, printable exports and local filing text comparisons.
{
  const reports = Object.values(sample);
  for (const report of reports) {
    const receipt = run({ mode: "receipt", r: report });
    assert.equal(receipt.rows.length, 5);
    assert(receipt.rows.every(x => x.period <= report.retrievedAt.slice(0, 10)));
    const rows = Object.fromEntries(receipt.rows.map(row => [row.label, row]));
    assert.equal(rows.Revenue.unit, report.quote.currency);
    assert.equal(rows["Revenue growth"].unit, "%");
    assert(rows.Revenue.value > 0);
  }
  const empty = run({mode:"receipt",r:{...sample.APP, facts:[]}});
  assert.deepEqual(empty.rows, []);
  const input = { before:"Revenue\nOld figure", after:"Revenue\nNew figure" };
  const changes = run({mode:"passages",input});
  assert.deepEqual(changes.map(x=>x.kind),["same","removed","added"]);
  assert.throws(()=>run({mode:"passages",input:{...input,after:"x".repeat(30001)}}));
  assert.throws(()=>run({mode:"passages",input:{...input,after:"\n".repeat(250)}}));
  const special = { ...sample.APP, company: {...sample.APP.company,sector:'=3,"Example"'} };
  const result = run({mode:"peers",r:special,peers:reports.filter(x=>x.company.symbol!=="APP").slice(0,5),months:12});
  assert.equal(result.evidence.rows.length,Math.min(reports.length,6));
  assert.equal(result.evidence.csv.split("\r\n").length,result.evidence.rows.length+1);
  assert(result.evidence.csv.includes('"\'=3,""Example"""'));
  assert(!result.evidence.csv.match(/holding|email|privateNote/i));
  console.log("Receipts, CSV quoting, spreadsheet formula protection and bounded filing comparison OK");
}

// Optional cross-check with the matching web source and its local fixtures.
// Node 24: node CheckModels.cjs --web /path/to/web
if (require.main === module && process.argv[2] === "--web") {
  const root = require("node:path").resolve(process.argv[3])
  const {isDeepStrictEqual} = require("node:util")
  const {aurynDecision} = require(root+"/lib/auryn-decision.ts")
  const {pacePeriods,contributionGuide} = require(root+"/lib/pace-presentation.ts")
  const {referenceAtlas} = require(root+"/lib/reference-atlas.ts")
  const {priceRiskScenarios} = require(root+"/lib/price-risk-scenarios.ts")
  const {universe} = require(root+"/tests/helpers/market-universe.mjs")
  const reports = {
    ...sample,
    ...Object.fromEntries(universe(1).map(({kind,research})=>[kind,{...research,facts:[],filings:[]}])),
    observed:require(root+"/tests/fixtures/iren-observed-20261019.json"),
    empty:sparse,
    currency:{...sparse,evidence,quote:{...r.quote,currency:"EUR"}},
    anchored:{...sparse,evidence},
    forward:{...sparse,evidence:{...evidence,multiples:{ForwardPE:r.quote.price/5}}}
  }
  // Pass both engines the same JSON, including nulls in the invalid-bar fixture.
  const json = value => JSON.parse(JSON.stringify(value))
  // Match approvedResearch's clock. Otherwise a newer session can change eligibility
  // between a replayed iOS report and a website calculation using Date.now().
  let comparisons = 0
  function checkDecision(id, report, owns, result) {
    const at = report.priceObservedAt ?? report.retrievedAt, now = Date.parse(at)
    assert(Number.isFinite(now),id+" needs a fixed observation date")
    const web = aurynDecision(json(report), {now, ownsPosition: owns})
    const expected = json({
      decision: web, periods: pacePeriods(web.brief.accumulation),
      contribution: contributionGuide(web.action, web.pace.eligibleLevel)
    })
    const actual = {
      decision: result.atlas?.decision, periods: result.atlas?.edge?.pacePeriods,
      contribution: result.contribution
    }
    if (!isDeepStrictEqual(actual,expected)) {
      // A raw assertion diff can print the entire research report. Keep CI diagnostics bounded.
      const fields = new Set([...Object.keys(actual.decision ?? {}), ...Object.keys(expected.decision)])
      const changed = [...fields].filter(k => !isDeepStrictEqual(actual.decision?.[k],expected.decision[k]))
      for (const field of ["periods","contribution"]) {
        if (!isDeepStrictEqual(actual[field],expected[field])) changed.push(field)
      }
      const summary = ({decision,contribution}) => JSON.stringify({
        version: decision?.version, action: decision?.action, reason: decision?.explanation?.code,
        pace: decision?.pace?.level, completed: decision?.pace?.historicalLevel,
        eligible: decision?.pace?.eligibleLevel, multiple: contribution?.multiple
      })
      console.error(`Website and iOS disagree on ${id} (${owns ? "holding" : "entry"}, ${at}).`)
      console.error("iOS", summary(actual))
      console.error("Web", summary(expected))
      console.error("Different fields:", changed.join(", "))
      console.error("Check the website revision and Review/WebsiteParity.patch before release.")
      process.exit(1)
    }
    comparisons++
  }
  for (const [id,input] of Object.entries(decisionFixtures)) {
    for (const owns of [false,true]) checkDecision(id,input,owns,run({r:input,owns}))
  }
  for (const [id,input] of Object.entries(reports)) {
    const report = json(input), result = run({r:report})
    checkDecision(id,report,false,result)
    checkDecision(id,report,true,run({r:report,owns:true}))
    assert.deepEqual(result.reference,json(referenceAtlas(report)),id+" reference Atlas")
    for (const [field,horizon] of [["shortRisk",63],["risk",252]]) {
      assert.deepEqual(result[field],json(priceRiskScenarios(report,{horizon})),id+" "+field)
    }
  }
  console.log(comparisons+" full decisions matched web, including forming and completed Pace, eligibility and contributions")
  console.log(Object.keys(reports).length+" reports matched web Atlas and both risk calculations")
  const {latestFinancialEvidence} = require(root+"/lib/analysis.ts")
  const {periodReceipts,comparePassages} = require(root+"/lib/research-receipt.ts")
  const {earningsReview,earningsThesisChecks} = require(root+"/lib/earnings-review.ts")
  const {comparisonRows,csvRows} = require(root+"/lib/research-workbench.ts")
  for (const [id,input] of Object.entries(reports)) {
    const report = json(input), {latest,prior,periodBasis} = latestFinancialEvidence(report)
    const day = report.retrievedAt.slice(0,10)
    const receipt = run({mode:"receipt",r:report})
    // Swift validates source URLs before display. Compare the underlying dated numbers and formulas.
    const numbers = rows => rows.map(({sources,...rest})=>rest)
    assert.deepEqual({...receipt,rows:numbers(receipt.rows)},json({
      periodBasis,rows:numbers(periodReceipts(latest,prior,day)),
      earnings:earningsReview(report.evidence?.earnings??[],day),
      checks:earningsThesisChecks(latest,prior)
    }),id+" research receipt")
  }
  const subjects = Object.values(sample)
  const rows = comparisonRows(subjects)
  const exported = run({mode:"peers",r:subjects[0],peers:subjects.slice(1),months:12}).evidence
  assert.deepEqual(exported.rows,json(rows),"comparison records")
  assert.equal(exported.csv,csvRows([
    ["symbol","sector","period","start","scope","basis","currency","revenue","operating_margin_pct","fcf_margin_pct","net_debt","forward_pe","retrieved_at"],
    ...rows.map(r=>[r.symbol,r.sector,r.end,r.start,r.scope,r.basis,r.currency,r.revenue,r.margin,r.fcfMargin,r.netDebt,r.forwardPE,r.asOf])
  ]),"comparison CSV")
  const text = {before:"Growth\n\nReturns\nOpening",after:"Growth\n\nOutlook\nReturns"}
  assert.deepEqual(run({mode:"passages",input:text}),comparePassages(text.before,text.after),"filing comparison")
  console.log(Object.keys(reports).length+" report receipts, "+subjects.length+" comparison rows, CSV and filing diff matched web")
}
module.exports={run,sample,decisionFixtures,sparse,evidence}

// Saved earnings cases use the website's current annual reporting basis.
{
  const copy=structuredClone(sample.APP), anchor=copy.facts.find(x=>x.scope==="annual"&&x.end==="2026-06-30"&&x.metric==="netIncome")
  for (const [metric,unit,value] of [['weightedShares','shares',1000000000],['eps','USD/shares',anchor.value/1000000000]]) copy.facts.push({...anchor,id:metric,metric,unit,value})
  const personal=opts=>run({mode:'earningsPlan',...opts}), base=personal({r:copy})
  assert.equal(base.input.shares,1e9)
  for(const years of [1,3,5]){
    const edit={...base,years,selected:'Bull',input:{...base.input,growth:14,dilution:2,margin:22}}
    const {draft,cases}=personal({base,edit,savedAt:"2026-12-19T21:01:12Z"})
    assert.equal(draft.selected,"Bull")
    assert.equal(draft.years,years)
    assert.equal(cases.length,3)
    assert.equal(cases[1].rows.length,years)
    const terminal=cases[1].rows[years-1].presentValue
    assert(Math.abs(terminal-(base.input.revenue*1.14**years*0.22/(1e9*1.02**years)*20/1.1**years))<1e-9)
    const restore={...draft,input:{...draft.input,shares:100,revenue:10}}
    const fresh=personal({base,restore})
    assert.equal(fresh.input.shares,base.input.shares)
    assert.equal(fresh.input.revenue,base.input.revenue)
    assert.equal(fresh.input.growth,14)
    for (const bad of [{currency:"EUR"},{symbol:"OTHER"},{version:2},{years:4},{input:{...draft.input,margin:-1}}]) assert.deepEqual(personal({base,restore:{...draft,...bad}}),{})
  }
  assert.deepEqual(personal({r:sample.APP}),{})
  assert.deepEqual(personal({r:{...copy,company:{...copy.company,foreignListing:true}}}),{})
  assert.deepEqual(personal({r:{...copy,quote:{...copy.quote,currency:'EUR'}}}),{})
  console.log("Projection validation, baseline refresh, restore eligibility, year 1, 3 and 5, and discount parity OK")
}
