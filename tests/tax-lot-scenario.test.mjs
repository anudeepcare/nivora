import test from 'node:test';
import assert from 'node:assert/strict';
import { taxLotScenario } from '../lib/tax-lot-scenario.ts';

const input = {quantity:10.5, adjustedBasisPerShare:100, salePricePerShare:80, saleFees:5, acquired:'2025-12-24', sale:'2026-12-24'};
test('tax lot loss includes fees and both boundaries of review window',()=>{
 const result=taxLotScenario(input);
 assert.deepEqual(result,{gross:840,proceeds:835,basis:1050,gain:-215,term:'short-term',longTermFrom:'2026-12-25',washReview:{first:'2026-11-24',last:'2027-01-23'}});
});
test('calendar anniversary, not 365 days, controls term',()=>{
 assert.equal(taxLotScenario({...input, sale:'2026-12-25'}).term,'long-term');
 assert.equal(taxLotScenario({...input,acquired:'2023-03-01',sale:'2024-03-01'}).term,'short-term');
 assert.equal(taxLotScenario({...input,acquired:'2024-02-29',sale:'2025-02-28'}).term,'short-term');
 assert.equal(taxLotScenario({...input,acquired:'2024-02-29',sale:'2025-03-01'}).term,'long-term');
});
test('gain, zero basis, no wash review on gains or breakeven',()=>{
 assert.equal(taxLotScenario({...input,adjustedBasisPerShare:0}).gain,835);
 assert.equal(taxLotScenario({...input,adjustedBasisPerShare:0}).washReview,null);
 assert.equal(taxLotScenario({...input,adjustedBasisPerShare:80,saleFees:0}).washReview,null);
});
test('invalid/blank/nonfinite inputs never become a valid calculation',()=>{
 for (const patch of [{quantity:0},{quantity:NaN},{saleFees:1000},{saleFees:-1},{salePricePerShare:-1},{adjustedBasisPerShare:-1},{acquired:'2026-02-30'},{sale:'2024-01-01'},{sale:''},{quantity:1e308,salePricePerShare:1e308}]) assert.equal(taxLotScenario({...input,...patch}),null);
});
test('round half-cent losses symmetrically and avoid negative zero',()=>{
 const small={...input,quantity:1,adjustedBasisPerShare:1,salePricePerShare:0.995,saleFees:0};
 assert.equal(taxLotScenario(small).gain,-0.01);
 assert.equal(taxLotScenario({...small,salePricePerShare:0.999}).gain,0);
 assert.equal(taxLotScenario({...small,salePricePerShare:0.999}).washReview,null);
});
