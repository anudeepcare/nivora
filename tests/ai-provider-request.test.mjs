import test from 'node:test';import assert from 'node:assert/strict';import {aiProviderRequest} from '../lib/ai-provider-request.ts';
test('capacity failure retries once with configured fallback and reports actual model',async()=>{const models=[];const r=await aiProviderRequest(async(_url,init)=>{const b=JSON.parse(init.body);models.push(b.model);return new Response('{}',{status:models.length===1?503:200});},'key','primary',{input:'x'},'secondary');assert.deepEqual(models,['primary','secondary']);assert.equal(r.model,'secondary');});
test('permission failures never retry and requests are bounded without fallback',async()=>{let calls=0;await aiProviderRequest(async()=>{calls++;return new Response('{}',{status:401});},'key','primary',{},'secondary');assert.equal(calls,1);calls=0;await aiProviderRequest(async()=>{calls++;return new Response('{}',{status:503});},'key','primary',{});assert.equal(calls,1);});
import { economyBody } from '../lib/ai-provider-request.ts';
test('economy mode retains dates, zero, negative, missing and passage facts',()=>{
const observations=[0,-1,null].map((value,i)=>({id:'F'+i,label:'Sales',unit:'USD',value,period:'2025-01-01',filed:'2025-03-01',passage:i?'quoted':null}));
const body={input:JSON.stringify({observations}),text:{format:{name:'auryn_question'}},max_output_tokens:1800};
const result=economyBody(body,'gpt-5.4-mini');
const {columns,rows}=JSON.parse(result.input).observations;
assert.deepEqual(rows.map(r=>Object.fromEntries(columns.map((c,i)=>[c,r[i]]))),observations);
assert.ok(result.input.length<body.input.length);assert.equal(result.max_output_tokens,1000);
assert.equal(economyBody(body,'other'),body);
});
test('no fallback on exhausted credits',async()=>{let count=0;await aiProviderRequest(async()=>{count++;return new Response('{}',{status:429})},'key','primary',{},'secondary');assert.equal(count,1)});
