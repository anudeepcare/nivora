import test from "node:test";
import assert from "node:assert/strict";
import { evidenceFor } from "../lib/report.ts";
test("APP cash history retains prior-year components within the verified evidence budget", () => {
  const dates = ["2026-09-30","2026-06-30","2026-03-31","2025-12-31","2025-09-30"];
  const facts = dates.flatMap(end => ["operatingCashFlow","capex","netIncome","revenue","eps","shares","assets","debt","cash","equity","inventory","payables","receivables","interestExpense","buybacks","dividends","grossProfit"].map(metric => ({
    metric,end,filed:end,scope:"quarterly",unit:"USD",value:42,sourceUrl:"https://www.sec.gov/Archives/example"
  })));
  facts.unshift({...facts[0],end:"2026-10-01",sourceUrl:"https://example.invalid"});
  const data = {facts,retrievedAt:"2026-12-22"};
  assert.equal(evidenceFor(data).some(e=>e.period===dates.at(-1)),false);
  const rows = evidenceFor(data,true);
  assert.equal(rows.length,64);
  assert.ok(rows.every(e=>e.url.startsWith("https://www.sec.gov/Archives/")));
  for(const day of dates) for(const metric of ["operatingCashFlow","capex"])
    assert.ok(rows.some(e=>e.period===day && e.label.startsWith(metric+" ·")));
});

import {freeCashComparison} from "../lib/ask-evidence.ts";
test("APP quarterly FCF compares fiscal years and rejects incompatible records",()=>{
 const rows=[2026,2025].flatMap(y=>["operatingCashFlow","capex"].map((m,i)=>({
 label:m+" · "+y+" · quarterly",period:y+"-09-30",filed:y+"-11-01",start:y+"-07-01",basis:"Provider",unit:"USD",value:i?(y===2026?-10:10):(y===2026?100:70)
 })));
 assert.match(freeCashComparison(rows).text,/\$90.*\$60/);
 for(const patch of [{start:"2026-01-01"},{basis:"Other"},{unit:"EUR"},{value:Infinity},{filed:"2025-01-01"}])
 assert.equal(freeCashComparison([{...rows[0],...patch},...rows.slice(1)]),undefined);
 assert.equal(freeCashComparison(rows.slice(1)),undefined);
 assert.equal(freeCashComparison([...rows,rows[0]]),undefined);
});
