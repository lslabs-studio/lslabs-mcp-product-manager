import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const cli=fileURLToPath(new URL('../cli.mjs',import.meta.url));
const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:15000});
const examples=fileURLToPath(new URL('../examples/studio.json',import.meta.url));
const json=async path=>JSON.parse(await readFile(path,'utf8'));

test('an installed skill ships only listed columns, tests a real stdio process and includes discovery',async t=>{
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
