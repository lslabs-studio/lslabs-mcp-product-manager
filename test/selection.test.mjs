import test from 'node:test';
import assert from 'node:assert/strict';
import { tune } from '../packages/mcp/selection.mjs';
import { partition } from '../packages/mcp/runtime/experiment.mjs';
test('selection only scores a supplied alternative, even when a development query is missed',()=>{
 const tools=[{name:'stock',description:'inventory'},{name:'price',description:'cost'}];
 const data=[{prompt:'有現貨嗎',split:'dev',expected:'stock'},{prompt:'現貨火星',split:'test',expected:'stock'}];
 const descriptions={stock:'Inventory and 現貨 by product code'};
 const noCandidate=tune(tools,data);
 assert.deepEqual(noCandidate.tools,tools);
 assert.equal(noCandidate.selected,'original');
 const r=tune(tools,data,descriptions);
 assert.equal(r.selected,'candidate');
 assert.equal(r.holdout.hits,1);
 assert.equal(r.tools[0].description,descriptions.stock);
 assert.doesNotMatch(JSON.stringify(r.tools),/有現貨嗎|火星/);
 const changed=tune(tools,[data[0],{...data[1],expected:'price'}],descriptions);
 assert.deepEqual(changed.tools,r.tools);
 assert.equal(changed.holdout.hits,0);
 assert.throws(()=>tune(tools,data,{stock:'Inventory • 有 現貨嗎？'}),/copied/i);
 assert.throws(()=>tune(tools,data,{stock:'Inventory • 現貨火星'}),/copied/i);
 assert.throws(()=>tune(tools,data,{typo:'Inventory'}),/unknown tool/i);
 assert.throws(()=>tune(tools,[data[0],{...data[0],split:'test'}]));
 assert.throws(()=>tune(tools,[data[0],{...data[0],prompt:'有 現貨嗎？',split:'test'}]));
});
test('a higher total cannot hide a lost dev case or an ambiguous choice',()=>{
 const tools=[{name:'stock',description:'inventory'},{name:'price',description:'cost'}];
 const data=['in inventory','availability','warehouse','reserve'].map((prompt,i)=>
   ({prompt,split:i===3?'test':'dev',expected:'stock'}));
 const r=tune(tools,data,{stock:'Warehouse availability'});
 assert.equal(r.iterations[0].hits,2);
 assert.equal(r.iterations[0].regressions,1);
 assert.deepEqual(r.tools,tools);
 const uncertain=tune(tools,data,{stock:'Inventory warehouse availability',price:'Cost warehouse availability'});
 assert.ok(uncertain.iterations[0].uncertain>0);
 assert.equal(uncertain.selected,'original');
});
test('a Latin word suffix is not a pasted question',()=>{
  const rows=[{split:'dev',prompt:'Which warehouse?',expected:'stock'},
    {split:'test',prompt:'Use stock',expected:'stock'}];
  const result=tune([{name:'stock',description:'Inventory'}],rows,{stock:'Warehouse stock by product.'});
  assert.equal(result.selected,'candidate');
});
test('a BM25 holdout cannot reuse the exact development terms in a different order',()=>{
  const tools=[{name:'stock',description:'Inventory'}];
  for(const [a,b] of [['What is availability?','Please show availability.'],['Red price','Price RED red']]) {
    const rows=[{split:'dev',prompt:a,expected:'stock'},{split:'test',prompt:b,expected:'stock'}];
    assert.throws(()=>tune(tools,rows,{stock:'Warehouse availability'}),/BM25/);
  }
});
test('reject leakage across fixtures, including shuffled keys',()=>{
 assert.throws(()=>partition([{split:'dev',id:'1',args:{n:1,b:2},expect:{}},{split:'test',id:'2',args:{b:2,n:1},expect:{}}]));
});
