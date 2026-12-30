import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {PACK,temporary} from './project-helpers.mjs';

test('translations start with service conversion and keep the Skill, offline and lint commands in sync',async()=>{
  const commands=async suffix=>{
    const readme=await readFile(join(PACK,'README'+suffix+'.md'),'utf8');
    return [...readme.matchAll(/^`{3}sh\r?\n([\s\S]*?)`{3}/gm)].map(([,block])=>block.trim());
  };
  const primary=await commands('');
  const launch='npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main';
  assert.equal(primary[0],launch+' connect openapi.json --get getProduct --out product-mcp');
  assert.ok(primary.includes(launch+' install --to .agents/skills'));
  assert.match(primary.join('\n'),/npm pack .*@lslabs-studio\/tso-lint/);
  assert.match(primary.join('\n'),/node cli.mjs tso diff/);
  for(const suffix of ['.ja','.zh-TW','.zh-CN']) assert.deepEqual(await commands(suffix),primary);
});

test('tso-lint has an independent executable and HTML export without the parent packages',async()=>{
  const root=join(PACK,'packages/mcp/tso-lint'),cwd=await temporary();
  const manifest=JSON.parse(await readFile(join(root,'package.json')));
  assert.equal(manifest.bin['tso-lint'],'cli.mjs');
  for(const file of manifest.files) await cp(join(root,file),join(cwd,file),{recursive:true});
  const run=(...args)=>spawnSync(process.execPath,['cli.mjs',...args],{cwd,encoding:'utf8',windowsHide:true});
  const r=run('diff','--format','html');
  assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/Content-Security-Policy/);
  assert.equal(run('diff','--format','json').status,0);
  assert.equal(run('check','examples/parcel/tools.after.json').status,0);
  assert.equal(existsSync(join(cwd,'examples/github-mcp-server')),false);
});

test('the checkout viewer belongs to AX Replay',()=>{
  assert.equal(existsSync(join(PACK,'index.html')),false);
  assert.equal(existsSync(join(PACK,'packages/ax-replay/viewer/index.html')),true);
});

test('research needs explicit consent before setup even with a URL',async()=>{
  const cwd=await temporary();
  const r=spawnSync(process.execPath,[join(PACK,'cli.mjs'),'research','https://example.test/','--out','live'],
    {cwd,encoding:'utf8',windowsHide:true});
  assert.equal(r.status,1);
  assert.match(r.stderr,/--allow-live/);
  assert.equal(existsSync(join(cwd,'live')),false);
});
