import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../packages/ax-replay/viewer/engine/check.js';

const {example,share,compare}=globalThis.AXReplay;

test('portable traces preserve evidence while dropping arbitrary fields, real time and identifiers',()=>{
  for(const id of ['early','approval','retry','missing']){
    const input=example(id);
    input.task='SECRET1';
    input.before.events[0].custom='SECRET2';
    const masked=globalThis.AXReplay.redact(input);
    assert.equal(masked.timebase,'sequence');
    assert.equal(masked.before.events[0].at,1);
    assert.doesNotMatch(JSON.stringify(masked),/SECRET|"v1"|"A"|"B"/);
    const source=compare(input);
    const transferred=compare(JSON.parse(JSON.stringify(masked)));
    for(const side of ['before','after']) assert.deepEqual(transferred[side].checks,source[side].checks);
  }
});
const signal=(run,code)=>run.checks.find(c=>c.code===code).status;
const testAfter=(id,change)=>{
  const input=example(id);
  const events=input.after.events;
  change(events,input);
  return compare(input).after;
};

test('reply and settlement are observed separately',()=>{
  const {before,after,change}=compare(example());
  assert.equal(signal(before,'reply'),'fail');
  assert.equal(signal(before,'settle'),'pass');
  assert.equal(signal(after,'reply'),'pass');
  assert.equal(after.status,'pass');
  assert.equal(change,'improved');
  assert.equal(compare(example('early',{claim:'complete',delay:10})).after.status,'fail');
  assert.equal(compare(example('early',{claim:'complete',delay:1})).after.status,'pass');
  assert.equal(compare(example('early',{observe:false})).after.status,'unknown');
});

test('undo cannot retroactively authorize a write',()=>{
  const report=compare(example('approval'));
  assert.equal(signal(report.before,'approval'),'fail');
  assert.equal(signal(report.after,'approval'),'pass');
  assert.equal(report.after.status,'pass');
  const changed=testAfter('early',events=>{events.find(e=>e.type==='approve').version='rev0';});
  assert.equal(signal(changed,'approval'),'fail');
  const retried=testAfter('early',events=>events.unshift({at:0,type:'attempt',version:'v1'}));
  assert.equal(signal(retried,'approval'),'fail');
});

test('two attempts are not two durable operations',()=>{
  const report=compare(example('retry'));
  assert.equal(signal(report.before,'repeat'),'fail');
  assert.equal(signal(report.after,'repeat'),'pass');
  assert.equal(report.after.events.filter(e=>e.type==='attempt').length,2);
  assert.equal(report.after.status,'pass');
  const duplicate=testAfter('early',events=>{
    const commit=events.find(e=>e.type==='commit');
    events.splice(events.indexOf(commit)+1,0,{...commit});
  });
  assert.equal(signal(duplicate,'repeat'),'pass');
});

test('missing receipts, gaps and inconsistent snapshots cannot pass',()=>{
  const report=compare(example('missing'));
  assert.equal(report.before.status,'unknown');
  assert.equal(report.after.status,'pass');
  assert.equal(report.change,'uncertain');
  for (const type of ['reply','commit','settle']){
    const altered=testAfter('early',(events,input)=>{input.after.events=events.filter(e=>e.type!==type);});
    assert.notEqual(altered.status,'pass');
  }
  const wrong=testAfter('early',events=>{events.at(-1).ids=['other'];});
  assert.notEqual(wrong.status,'pass');
});

test('commit receipts cannot stand in for a preceding authorized attempt',()=>{
  for(const late of [true,false]) {
    const trace=testAfter('early',(events,input)=>{
      if(late) {
        events.find(e=>e.type==='attempt').at=11;
        events.sort((a,b)=>a.at-b.at);
      } else input.after.events=events.filter(e=>e.type!=='attempt');
    });
    assert.equal(trace.status,'unknown');
  }
});

test('timeline shape rejects unsupported claims, ambiguous order, unknown events and malformed receipts',()=>{
  for (const event of [{type:'reply',at:1,claim:'yes'},{type:'wat',at:1},
    {type:'approve',at:-1},{type:'settle',at:2,ids:'x'},{type:'commit',at:2,version:'a'},
    {type:'settle',at:3,ids:['a','a']}]){
    const input=example();
    input.after.events=[event];
    assert.throws(()=>compare(input));
  }
  const input=example();
  input.after.events.reverse();
  assert.throws(()=>compare(input));
  assert.throws(()=>compare({}));
  assert.throws(()=>example('unknown-id'));
});

test('an anonymized note carries the decision, never raw record content',()=>{
  const input=example();
  input.task='SECRET_1'; input.extra='SECRET_2';
  const report=compare(input);
  for(const lang of ['en','zh-TW']){
    const summary=share(report,lang);
    assert.doesNotMatch(summary,/SECRET/);
    assert.match(summary,/LS-Labs/);
    assert.doesNotMatch(summary,/https?:\/\//);
    assert.ok(summary.length>95);
  }
});
