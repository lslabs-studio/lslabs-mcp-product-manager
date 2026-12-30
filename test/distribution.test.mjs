import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {PACK,temporary} from './project-helpers.mjs';

test('translations start with Skill installation and keep the Skill, offline and lint commands in sync',async()=>{
  const commands=async suffix=>{
    const readme=await readFile(join(PACK,'README'+suffix+'.md'),'utf8');
    return [...readme.matchAll(/^`{3}sh\r?\n([\s\S]*?)`{3}/gm)].map(([,block])=>block.trim());
  };
  const primary=await commands('');
  const launch='npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main';
  assert.equal(primary[0],launch+' install --to .agents/skills');
  assert.ok(primary.includes(launch+' connect openapi.json --get getProduct --out product-mcp'));
  assert.match(primary.join('\n'),/npm pack .*@lslabs-studio\/tso-lint/);
  assert.match(primary.join('\n'),/node cli.mjs tso diff/);
  for(const suffix of ['.ja','.zh-TW','.zh-CN']) assert.deepEqual(await commands(suffix),primary);
});

test('a fresh Skill takes an app directory all the way to verified calls without OpenAPI',async()=>{
  const dir=await temporary();
  const call=(cli,...args)=>{
    const r=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',windowsHide:true,timeout:30000});
    assert.equal(r.status,0,r.stderr);
    return r.stdout;
  };
  call(join(PACK,'cli.mjs'),'install','--to','skills');
  const cli=join(dir,'skills','lslabs-mcp-product-manager','cli.mjs');
  await cp(join(PACK,'examples','counter'),join(dir,'counter'),{recursive:true});
  const info=JSON.parse(call(cli,'inspect','counter'));
  assert.ok(info.candidates.some(c=>c.at.startsWith('app.mjs:')));
  call(cli,'adapt','counter/spec.json','--out','server');
  const report=JSON.parse(call(cli,'prove','server','counter/cases.json','--out','results.json'));
  assert.equal(report.status,'pass');
  assert.equal(report.mode,'adapter');
  assert.equal(report.invalidRejected,1);
  assert.equal(existsSync(join(dir,'server','client.local.json')),true);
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
