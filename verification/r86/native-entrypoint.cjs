// Run from web project: node verification/r86/native-entrypoint.cjs /path/ios/Auryn/Calculations.js /private/research.json /private/audit.json
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const c=vm.createContext({});vm.runInContext(fs.readFileSync(process.argv[2],'utf8'),c);
const records=JSON.parse(fs.readFileSync(process.argv[3])),audit=JSON.parse(fs.readFileSync(process.argv[4])).audit;
let mismatches=[];
for(const [symbol,r] of Object.entries(records)){
 const result=JSON.parse(c.calculateAuryn(JSON.stringify({r}))),expected=audit.find(t=>t.symbol===symbol).display;
 assert.deepStrictEqual(result.valuationDisplay?.methodNote,expected?.methodNote,symbol+" valuation explanation mismatch");
 assert.deepStrictEqual(result.valuationDisplay?.methodBases,expected?.methodBases,symbol + ' valuation inputs mismatch');
 assert.deepStrictEqual(result.closeMultiples, audit.find(t=>t.symbol===symbol).closeMultiples, symbol + ' P/E mismatch');
 if(result.problems.length||result.valuationDisplay?.basis!==expected?.basis||JSON.stringify(result.valuationDisplay?.values)!==JSON.stringify(expected?.values))mismatches.push({symbol,problems:result.problems});
 console.log(symbol,result.problems.length,result.valuationDisplay?.basis);
}
assert.equal(Object.keys(records).length,Number(process.env.AURYN_EXPECTED_COUNT||250));console.log('Mismatches',JSON.stringify(mismatches));assert.equal(mismatches.length,0);
