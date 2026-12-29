import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../engine/check.js';

function cli(args=[],input) {
  const path=fileURLToPath(new URL('../cli.mjs',import.meta.url));
  return spawnSync(process.execPath,[path,'diff',...args],{input:JSON.stringify(input),encoding:'utf8'});
}
const sample=globalThis.ToolDiff.example;

test('the tutorial exits cleanly, putting the same data through a gate catches the loss',()=>{
  const demo=cli();
  assert.equal(demo.status,0,demo.stderr);
  assert.match(demo.stdout,/4\/5.*4\/5/);
  assert.match(demo.stdout,/shipment/i);
  assert.deepEqual(JSON.parse(cli(['--format','input']).stdout),sample());
  const report=cli(['-','--format','json'],sample());
  assert.equal(report.status,1,report.stderr);
  assert.equal(JSON.parse(report.stdout).summary.regressions,1);
});

test('an interactive HTML repro replays the loss without revealing the source query',()=>{
  const input=sample();
  input.cases[0].id='Private_Account_247';
  const output=cli(['-','--format','html'],input);
  assert.equal(output.status,1,output.stderr);
  assert.match(output.stdout,/^<!doctype html>/i);
  assert.doesNotMatch(output.stdout,/Private_Account_247|src="ui\/|src="engine\//);
  const match=output.stdout.match(/data-replay="([^"]+)"/);
  const payload=JSON.parse(decodeURIComponent(match[1]));
  assert.deepEqual(payload,globalThis.ToolDiff.redact(input));
  assert.equal(globalThis.ToolDiff.compare(payload).summary.regressions,1);
});

test('the shop example has one lost phrase, a strict repair and a failed argument check',()=>{
  const file=name=>fileURLToPath(new URL('../examples/discovery/'+name+'.json',import.meta.url));
  const run=after=>cli(['--before',file('before'),'--after',file(after),'--cases',file('cases'),'--format','json','--strict']);
  const first=run('after');
  assert.equal(first.status,1,first.stderr);
  assert.equal(JSON.parse(first.stdout).summary.regressions,1);
  const fixed=run('fixed');
  assert.equal(fixed.status,0,fixed.stderr);
  assert.equal(JSON.parse(fixed.stdout).summary.after,5);
  const evidence=cli([file('observed'),'--format','json']);
  assert.equal(evidence.status,1,evidence.stderr);
  assert.equal(JSON.parse(evidence.stdout).rows[0].after.stage,'wrong-arguments');
});

test('strict comparison never credits a gain to a missing version or a contradictory trace',()=>{
  const chosen='stock';
  const tools=[{name:chosen},{name:'other'}];
  const full={chosen,versionMatches:true,searched:true,candidates:[chosen],argumentsMatch:true};
  for(const [patch,negative=false] of [
    [{versionMatches:undefined,chosen:null}], [{versionMatches:undefined,searched:false,candidates:[],chosen:null}],
    [{versionMatches:undefined},true], [{chosen:'other'}], [{chosen:'missing',candidates:['missing']}],
    [{candidates:[chosen,chosen]}], [{candidates:[chosen,'missing']}], [{candidates:['missing'],chosen:null},true],
    [{searched:false,chosen:null}], [{searched:false,chosen:null},true]
  ]) {
    const observed={before:{...full,...patch},after:negative?{versionMatches:true,chosen:null}:full};
    const task={id:'x',query:'stock',expected:negative?[]:[chosen],observed};
    const result=cli(['-','--format','json','--strict'],{before:tools,after:tools,cases:[task]});
    assert.equal(result.status,3,result.stdout);
    const doc=JSON.parse(result.stdout);
    assert.equal(doc.summary.gains,0);
    assert.equal(doc.rows[0].before.status,'unknown');
  }
});

test('a scrubbed case can be piped into the same gate',()=>{
  const repro=cli(['-','--format','repro'],sample());
  assert.equal(repro.status,1,repro.stderr);
  assert.doesNotMatch(repro.stdout,/shipment|parcel|delivery/);
  const md=cli(['-','--format','markdown'],JSON.parse(repro.stdout));
  assert.equal(md.status,1,md.stderr);
  assert.match(md.stdout,/Lost 1/);
  assert.equal(md.stdout,cli(['--format','markdown']).stdout);
});

test('no new losses differs from all green, and uncertainty is never silently accepted',()=>{
  const input=sample();
  input.after=input.before;
  assert.equal(cli(['-'],input).status,0);
  assert.equal(cli(['-','--strict'],input).status,1);
  input.cases[0].query='is it';
  assert.equal(cli(['-'],input).status,3);
  input.cases[0].expected=['does_not_exist'];
  const result=cli(['-'],input);
  assert.equal(result.status,2);
  assert.match(result.stdout,/invalid/i);
});

test('invalid options or mixed sources cannot silently run the tutorial',()=>{
  for(const args of [['--k','0'],['--before','a'],['-','--after','b'],['--format','share'],['-','--format','input']]) {
    const result=cli(args,sample());
    assert.equal(result.status,2,args.join(' '));
    assert.doesNotMatch(result.stderr,/\n\s+at |file:\/\//);
  }
  assert.match(cli(['--k','3']).stdout,/k=3/);
  const input=sample();
  input.cases[0].query='secret\n\u001b[31mshipment';
  const {stdout}=cli(['-'],input);
  assert(!stdout.includes(String.fromCodePoint(0x1b)));
  assert.doesNotMatch(stdout,/secret\n/);
});
