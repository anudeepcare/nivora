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
  console.log(symbol,"research OK")
}
assert.equal(shapes.size, Object.keys(sample).length)
const r = sample.APP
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
module.exports={run,sample}
