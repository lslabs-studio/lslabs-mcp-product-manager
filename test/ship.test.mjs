import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {withServer} from '../packages/mcp/research/wire.mjs';

const cli=fileURLToPath(new URL('../cli.mjs',import.meta.url));
const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:15000});
const examples=fileURLToPath(new URL('../examples/studio.json',import.meta.url));
const json=async path=>JSON.parse(await readFile(path,'utf8'));

test('make ships only listed columns, tests a real stdio process and includes discovery',async t=>{
  const root=await mkdtemp(join(tmpdir(),'無介面 '));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const out=join(root,'first');
  const r=run('make',examples,'--out',out);
  assert.equal(r.status,0,r.stderr);
  const proof=await json(join(out,'proof.json'));
  assert.equal(proof.status,'ready-local');
  assert.ok(proof.calls.length>=3);
  assert.equal(proof.missingNames.length,2);
  assert.ok(proof.missingNames.every(row=>row.status==='unknown'&&row.rows===0));
  assert.notEqual(proof.missingNames[0].term,proof.missingNames[1].term);
  assert.equal(proof.discovery.regressions,0);
  assert.ok(proof.discovery.gains>=1);
  assert.ok(!JSON.stringify(await json(join(out,'server','design.json'))).includes('staff-only'));
  assert.equal(run('tso','diff',join(out,'queries.json'),'--strict').status,0);
  assert.notEqual(run('make',examples,'--out',out).status,0);
  const spec=await json(examples);
  spec.tests[0].ids=['wrong'];
  const file=join(root,'bad.json');
  await writeFile(file,JSON.stringify(spec));
  const wrong=run('make',file,'--out',join(root,'wrong'));
  assert.equal(wrong.status,2,wrong.stderr);
  assert.equal((await json(join(root,'wrong','proof.json'))).status,'revise');
});

test('studio filters match the public example and proof preserves source values',async t=>{
  const root=await mkdtemp(join(tmpdir(),'studio '));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const out=join(root,'trial'),runResult=run('make',examples,'--out',out);
  assert.equal(runResult.status,0,runResult.stderr);
  const row={id:'a',day:'Saturday',class:'Yoga',level:'Beginner'};
  await withServer(join(out,'server'),null,async([tool],call)=>{
    for (const args of [{day:'Saturday'},{class:'Yoga'},{level:'beginner',class:'ＹＯＧＡ'}]) {
      const {result}=await call({name:tool.name,arguments:args});
      assert.deepEqual(result.structuredContent.result.items,[row]);
    }
    const {result}=await call({name:tool.name,arguments:{day:'Friday'}});
    assert.equal(result.structuredContent.result.status,'unknown');
    assert.deepEqual(result.structuredContent.result.items,[]);
  });
  const proof=await json(join(out,'proof.json'));
  assert.deepEqual(proof.calls[0].reply.items,[row]);
  assert.equal(proof.calls[0].checked,'rows');
  assert.doesNotMatch(JSON.stringify(proof),/staff-only/);
  assert.equal(proof.discovery.recorded,0);
});

test('a wrong answer under the right id prevents delivery of a local config',async t=>{
  const root=await mkdtemp(join(tmpdir(),'answer '));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const spec=await json(examples),file=join(root,'brief.json'),out=join(root,'trial');
  spec.tests[0].expectedRows=[{...spec.rows[0],class:'NOT YOGA'}];
  delete spec.tests[0].expectedRows[0].note;
  await writeFile(file,JSON.stringify(spec));
  const wrong=run('make',file,'--out',out);
  assert.equal(wrong.status,2,wrong.stderr);
  const proof=await json(join(out,'proof.json'));
  assert.deepEqual(proof.calls[0].actual,proof.calls[0].expected);
  assert.equal(proof.calls[0].ok,false);
  await assert.rejects(readFile(join(out,'client.local.json')),{code:'ENOENT'});
});

test('legacy ID-only checks flag the absence of independent source values',async t=>{
  const root=await mkdtemp(join(tmpdir(),'ids '));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const spec=await json(examples),file=join(root,'brief.json'),out=join(root,'trial');
  for(const item of spec.tests) delete item.expectedRows;
  spec.rows[1].level='Incorrect level';
  await writeFile(file,JSON.stringify(spec));
  const result=run('make',file,'--out',out);
  assert.equal(result.status,0,result.stderr);
  const proof=JSON.parse(result.stdout);
  assert.match(proof.evidence,/ID-only.*cannot detect incorrect source values/);
  assert.match(await readFile(join(out,'summary.md'),'utf8'),/ID-only.*cannot detect incorrect source values/);
});

test('copying a question into the description is rejected before writing a server',async t=>{
  const root=await mkdtemp(join(tmpdir(),'copy '));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const spec=await json(examples),file=join(root,'brief.json'),out=join(root,'trial');
  spec.description+=' ANY beginner    yoga?';
  await writeFile(file,JSON.stringify(spec));
  const copied=run('make',file,'--out',out);
  assert.equal(copied.status,1);
  assert.match(copied.stderr,/copied/i);
  await assert.rejects(readFile(join(out,'server','design.json')),{code:'ENOENT'});
});
