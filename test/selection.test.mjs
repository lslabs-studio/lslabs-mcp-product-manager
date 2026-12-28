import test from 'node:test';
import assert from 'node:assert/strict';
import { tune } from '../packages/mcp/selection.mjs';
import { partition } from '../packages/mcp/runtime/experiment.mjs';
test('selection vocabulary never learns from held-out answers',()=>{
 const tools=[{name:'stock',description:'inventory'},{name:'price',description:'cost'}];
 const data=[{prompt:'有現貨嗎',split:'dev',expected:'stock'},{prompt:'現貨火星',split:'test',expected:'stock'}];
 const r=tune(tools,data);
 assert.equal(r.selected,'vocabulary');
 assert.equal(r.holdout.hits,1);
 assert.ok(r.tools[0].description.includes('有現貨嗎'));
 assert(!JSON.stringify(r.tools).includes('火星'));
 assert.notEqual(tune(tools,[data[0],{...data[1],expected:'price'}]).holdout.hits,1);
 assert.throws(()=>tune(tools,[data[0],{...data[0],split:'test'}]));
});
test('reject leakage across fixtures, including shuffled keys',()=>{
 assert.throws(()=>partition([{split:'dev',id:'1',args:{n:1,b:2},expect:{}},{split:'test',id:'2',args:{b:2,n:1},expect:{}}]));
});
