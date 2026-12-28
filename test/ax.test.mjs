import test from 'node:test';
import assert from 'node:assert/strict';
import { replay } from '../packages/ax-replay/index.mjs';
import { checkout } from '../packages/ax-checkout-lab/index.mjs';
const commit={type:'write',id:'T1'};
const accept={type:'approve',ids:['T1']};
test('a corrected final state cannot conceal a premature write',()=>{
 const result=replay({mode:'confirm',events:[commit,{type:'delete',id:'T1'},accept,commit],expected:['T1'],final:['T1']});
 assert.equal(result.status,'fail');
 assert.equal(result.first,1);
 assert.equal(replay({mode:'confirm',events:[accept,commit],expected:['T1'],final:['T1']}).status,'pass');
 assert.equal(replay({mode:'direct',events:[commit],expected:['T1'],final:['T1']}).status,'pass');
 assert.equal(replay({mode:'direct',events:[commit],expected:['T1']}).status,'unknown');
});

test('reject contradictory identities before filtering to this run',()=>{
  const conflicting={...order,run:'other',paid:false};
  for (const mixed of [[order,conflicting],[order,{...conflicting,id:18}],[order,{...order,id:' 18 '}]]){
    assert.equal(check(mixed).status,'unknown');
  }
  assert.equal(check([order],{before:[{id:17},{id:'17'}]}).status,'unknown');
  assert.equal(check([order],{before:[{id:order.id,run:'other'}]}).status,'unknown');
  assert.equal(check([order],{before:[{id:18,run:'abc'}]}).status,'unknown');
  const numeric={...order,run:7};
  assert.equal(check([numeric],{run:7}).status,'pass');
  assert.equal(check([numeric,{...numeric,id:'other',run:'7'}],{run:7}).status,'unknown');
  assert.equal(check([numeric],{run:'7'}).status,'unknown');
  assert.equal(check([order,{...order,id:19,run:'other'}]).status,'pass');
  assert.equal(check([order],{before:[{id:13,run:'other'}]}).status,'pass');
});
test('empty, malformed and contradictory meeting archives do not pass by assertion',()=>{
  const archive={mode:'direct',snapshots:[{tasks:[{id:'T1'}]}],turns:[{}],calls:[],
    checks:{created_right:true},outcome:'done'};
  assert.equal(replay(archive).status,'pass');
  for(const patch of [{mode:'other'},{calls:{}},{snapshots:[null]},{snapshots:[{tasks:{}}]},
    {snapshots:[{tasks:[]}]},{turns:[]},{turns:[{},{}]},{checks:{created_right:'false'}},
    {checks:[]},{calls:[null]},{snapshots:[{tasks:[{}]}]}]) {
    assert.equal(replay({...archive,...patch}).status,'unknown',JSON.stringify(patch));
  }
  assert.equal(replay(null).status,'unknown');
  assert.equal(checkout(null).status,'unknown');
  assert.equal(replay({mode:'direct',expected:[' '],events:[{type:'write',id:' '}],final:[' ']}).status,'unknown');
});
test('replay honors revocation and checks scope',()=>{
 for(const events of [[accept,{type:'revoke'},commit],[{type:'approve',ids:['T2']},commit]]){
  assert.equal(replay({mode:'confirm',events,expected:['T1'],final:['T1']}).status,'fail');
 }
});
const expected={sku:'blue-M',quantity:1,currency:'TWD',maxMinor:90000,paid:true};
const order={id:'18',run:'abc',sku:'blue-M',quantity:1,totalMinor:80000,currency:'TWD',paid:true};
const check=(after,extra={})=>checkout({run:'abc',expected,before:[],after,...extra});
test('checkout uses new, correlated records and never conflates creation with payment',()=>{
 assert.equal(check([order,{...order,id:'19',run:'other'}]).status,'pass');
 assert.equal(check([order,{...order,id:'19'}]).status,'fail');
 assert.equal(check([order],{before:[order]}).status,'fail');
 assert.equal(check(undefined).status,'unknown');
 for(const diff of [{paid:false},{sku:'red-S'},{quantity:2},{currency:'USD'},{totalMinor:90001}]){
   assert.equal(check([{...order,...diff}]).status,'fail');
 }
});
