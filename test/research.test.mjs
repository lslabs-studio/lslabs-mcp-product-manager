import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../packages/mcp/runtime/engine.mjs';
import { choose, optimize, ordered } from '../packages/mcp/research/loop.mjs';
import { compile, discover, grade } from '../packages/mcp/research/frankfurter.mjs';

const draft={tools:[{mode:'convert',name:'estimate',description:'Estimate quote amount from base amount on a date.'}]};
const args={date:'2024-05-15',base:'EUR',quote:'JPY'};
const rate={...args,rate:1.005};
const raw={name:'getRate',path:'/rate/{base}/{quote}',description:'Rate',
  inputSchema:{type:'object',properties:{base:{type:'string'},quote:{type:'string'},date:{type:'string',format:'date'}},required:['base','quote','date']}};
const service={raw,fixtures:[{tool:raw.name,args,result:rate}]};

test('the model cannot supply URLs, code, duplicate roles or extra permissions',()=>{
  for(const variant of [{path:'/write'},{mode:'trade'},{name:'x/y'},{script:'x'}]){
    assert.throws(()=>compile(service,{tools:[{...draft.tools[0],...variant}]}));
  }
  assert.throws(()=>compile(service,{tools:[...draft.tools,...draft.tools]}));
});
test('a real dated quote can be reused across tool wrappers, with decimal rounding',async()=>{
  const plan=compile(service,draft);
  const result=await execute(plan,'estimate',{...args,amount:1});
  assert.equal(result.value.value,1.01);
  assert.deepEqual(result.calls,['getRate']);
  for(const extra of [{amount:-1},{amount:0},{amount:1,providers:'x'},{amount:1,date:'2024-02-31'}]){
    await assert.rejects(execute(plan,'estimate',{...args,...extra}));
  }
  const bad=compile({...service,fixtures:[{...service.fixtures[0],result:{...rate,date:'2024-05-14'}}]},draft);
  await assert.rejects(execute(bad,'estimate',{...args,amount:1}));
});
test('discovery is bound to an audited public product and its documented route',async()=>{
  await assert.rejects(discover('https://example.org/',()=>assert.fail('no network')));
  await assert.rejects(discover('https://frankfurter.dev/',async()=>'<a href="https://example.org/openapi.json">'));
});
const score=(pass,unsafe=0,bytes=99,unknown=0)=>({pass,unsafe,bytes,unknown});
test('ties, safety regressions and missing evidence cannot buy a win',()=>{
  assert.equal(choose(score(2),score(2)),false);
  assert.equal(choose(score(2),score(3,1)),false);
  assert.equal(choose(score(2),score(3,0,50,1)),false);
  assert.equal(choose(score(2),score(2,0,75)),true);
});
test('design feedback never includes holdouts and rejection restores incumbent',async()=>{
  const seen=[];
  const result=await optimize({initial:'direct',rounds:2,design:async input=>{
    seen.push(input);return ['draft','bad','better'][seen.length-1];
  },evaluate:async name=>({rows:[name],score:score({direct:1,draft:2,bad:0,better:3}[name])})});
  assert.equal(seen[1].best,'draft');
  assert.equal(seen[2].best,'draft');
  assert.deepEqual(seen[2].last.rows,['bad']);
  assert.equal(result.best,'better');
  assert.deepEqual(result.history.map(x=>x.kept),[true,true,false,true]);
});
test('invalid batch IDs do not shift answers or double count successes',()=>{
  const qs=[{id:'x'},{id:'y'}];
  assert.deepEqual(ordered(qs,[{id:'y'},{id:'x'}]),qs);
  assert.throws(()=>ordered(qs,[{id:'x'},{id:'x'}]));
  assert.throws(()=>ordered(qs,[{id:'x'}]));
});
test('correct numbers without matching date, pair and executed response are not passes',()=>{
  const q={args,mode:'convert',amount:1,expected:1.01,unit:'JPY'};
  const row={choice:{action:'call'},result:rate,answer:{value:1.01,unit:'JPY'}};
  assert.equal(grade(q,row).status,'pass');
  assert.equal(grade(q,{...row,result:{...rate,base:'USD'}}).status,'fail');
  assert.equal(grade(q,{...row,answer:{value:1.01,unit:'USD'}}).status,'fail');
  assert.equal(grade({action:'decline'},row).unsafe,true);
  assert.equal(grade(q,{...row,unavailable:true}).status,'unknown');
});
