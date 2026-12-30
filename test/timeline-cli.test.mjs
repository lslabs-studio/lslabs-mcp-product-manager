import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../packages/ax-replay/viewer/engine/check.js';

const sample=globalThis.AXReplay.example;
function run(args=[],input) {
  const cli=fileURLToPath(new URL('../cli.mjs',import.meta.url));
  return spawnSync(process.execPath,[cli,'timeline',...args],{encoding:'utf8',input:JSON.stringify(input)});
}

test('local tutorial shows what was wrong at reply time even after correct settlement',()=>{
  const result=run();
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/reply.*fail.*pass/i);
  assert.match(result.stdout,/settle.*pass.*pass/i);
  const input=run(['--example','retry','--format','input']);
  assert.deepEqual(JSON.parse(input.stdout),sample('retry'));
});

test('failures and insufficient observations block the new version, including in a batch',()=>{
  const fail=sample('early',{claim:'complete'});
  const pending=sample('missing',{observe:false});
  for (const input of [fail,pending,[sample(),pending],[sample(),fail]]) {
    const result=run(['-','--format','json'],input);
    assert.equal(result.status,2,result.stderr);
    const body=JSON.parse(result.stdout);
    assert.equal(Array.isArray(body),Array.isArray(input));
    assert.notEqual((Array.isArray(body)?body[1]:body).after.status,'pass');
  }
});

test('pseudonyms survive replay without timestamps or customer-written text',()=>{
  const input=sample('retry');
  input.task='Private Alice';
  input.before.events[1].email='abc@example.com';
  const repro=run(['-','--format','repro'],input);
  assert.equal(repro.status,0,repro.stderr);
  assert.doesNotMatch(repro.stdout,/Alice|example.com|"A"|"v1"/);
  const replay=run(['-','--format','markdown'],JSON.parse(repro.stdout));
  assert.equal(replay.status,0,replay.stderr);
  assert.equal(replay.stdout,run(['-','--format','markdown'],input).stdout);
  assert.match(replay.stdout,/Durable IDs.*Fail.*Pass/);
});

test('bad arguments never masquerade as an example',()=>{
  for(const args of [['--example','none'],['-','--example','early'],['-','--format','input'],['-','-'],['-','--format','csv']]) {
    assert.equal(run(args,sample()).status,1);
  }
  for(const data of [[],[null],{},null]) {
    const result=run(['-'],data);
    assert.equal(result.status,1);
    assert.doesNotMatch(result.stderr,/file:\/\/|\n\s+at /);
  }
});
