import test from 'node:test';
import assert from 'node:assert/strict';
import {temporary} from './project-helpers.mjs';
import { capture,casesFrom,compile } from '../packages/mcp/research/frankfurter.mjs';
import { propose,trial } from '../packages/mcp/research/trial.mjs';
import { writeServer } from '../packages/mcp/research/index.mjs';
import { decision,checksFor } from '../packages/mcp/research/deliver.mjs';
import { matchedAnswers } from '../packages/mcp/research/report.mjs';

const raw={path:'/rate/{base}/{quote}',name:'getRate',inputSchema:{type:'object',
  properties:{date:{type:'string',format:'date'},base:{type:'string'},quote:{type:'string'}},required:['date','base','quote']}};
const cases=await casesFrom();
const dev=cases.filter(q=>q.split==='dev');
const q=dev[0];
const row={...q.args,rate:100};
const service={raw,fixtures:[]};
const draft={tools:[{mode:'convert',name:'convert',description:'From base to quote.'}]};
test('an inverse quote with the right amount is visible separately from strict contract checks',()=>{
  const answer={value:180.57,unit:'USD'};
  const rows=[{id:'x',answer,status:'fail'},{id:'x',answer:{...answer,value:180.56},status:'fail'}];
  assert.equal(matchedAnswers({cases:[{id:'x',expected:180.57,unit:'USD'}],tests:{A:[{rows}]}},'A'),1);
});
test('independent GET disagreement stops the experiment',async()=>{
  await assert.rejects(capture(service,[q],async url=>JSON.stringify(url.includes('/rates?')?[{...row,rate:99}]:row)));
  assert.equal(service.fixtures.length,0);
});
test('design feedback contains failure reasons without dev prompts, raw replies or customer fields',async()=>{
  const rows=[{id:q.id,prompt:q.prompt,reason:'not selected',status:'fail',rpc:{private:'private row'}}];
  const incumbent={rows,score:{pass:0}};
  const input={label:'R1',best:draft,incumbent,last:{...incumbent,candidate:draft,kept:false}};
  await propose(service,input,async(label,prompt,parse)=>{
    assert.equal(label,'R1-design');
    assert.match(prompt,/not selected/);
    assert.ok(!prompt.includes(q.prompt));
    assert.doesNotMatch(prompt,/private row/);
    return parse(draft);
  });
});
test('a pasted question in a research tool blocks the trial before model use',async()=>{
  const dir=await temporary();
  const changed=structuredClone(draft);
  changed.tools[0].description+=' '+q.prompt;
  await writeServer(dir,compile(service,changed));
  await assert.rejects(trial({dir,cases:[q],label:'B',ask:()=>assert.fail('called model')}),/copied/i);
});
test('MCP stdio roundtrip isolates answer keys and held-out questions from design and execution',async()=>{
  await capture(service,[q],async url=>JSON.stringify(url.includes('/rates?')?[row]:row));
  const dir=await temporary();
  const harness=async(label,prompt,parse)=>{
    assert.ok(!prompt.includes(cases.at(-1).prompt));
    assert.ok(!prompt.includes('"expected"'));
    if(label==='B-design') {
      assert.ok(!prompt.includes(q.prompt));
      return parse(draft);
    }
    if(label==='B-choose') return parse({choices:[{id:q.id,action:'call',name:'convert',arguments:{...q.args,amount:q.amount}}]});
    assert.ok(prompt.includes('"value":10000'));
    return parse({answers:[{id:q.id,value:10000,unit:'JPY'}]});
  };
  const plan=compile(service,await propose(service,{label:'B'},harness));
  await writeServer(dir,plan);
  const result=await trial({dir,cases:[q],label:'B',ask:harness});
  assert.equal(result.score.pass,1);
  assert.equal(result.rows[0].rpc.result.structuredContent.mode,'fixture');
  assert.equal(checksFor([q],plan)[0].expected.value,10000);
});
test('a regression on holdout blocks adoption without further tuning',()=>{
  const A={pass:3},B={pass:4};
  assert.equal(decision({A,B,C:{pass:2}}).arm,'A');
  assert.equal(decision({A,B,C:{pass:3}}).hold,true);
  assert.equal(decision({A,B,C:{pass:5,unsafe:1}}).hold,true);
  assert.equal(decision({A,B,C:B}).hold,false);
});
