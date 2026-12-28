import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir,mkdtemp,rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter,join } from 'node:path';
import { claudeCommand } from '../packages/mcp/research/claude-cli.mjs';

async function folder(t) {
  const dir=await mkdtemp(join(tmpdir(),'claude-cli-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}
async function npmInstall(dir,bin,file) {
  const root=join(dir,'node_modules','@anthropic-ai','claude-code');
  await mkdir(join(root,'bin'),{recursive:true});
  await writeFile(join(dir,'claude.cmd'),'');
  await writeFile(join(root,'package.json'),JSON.stringify({bin}));
  await writeFile(join(root,file),'');
  return join(root,file);
}
const find=(...dirs)=>claudeCommand({platform:'win32',path:dirs.join(delimiter)});

test('an npm install is started through its own program, never through claude.cmd',async t=>{
  const script=await folder(t),native=await folder(t);
  const cli=await npmInstall(script,{claude:'cli.js'},'cli.js');
  const exe=await npmInstall(native,{claude:'bin/claude.exe'},join('bin','claude.exe'));
  assert.deepEqual(await find(script),{command:process.execPath,prefix:[cli]});
  assert.deepEqual(await find(native),{command:exe,prefix:[]});
});
test('claude.exe wins, and a missing CLI still surfaces as not found',async t=>{
  const npm=await folder(t),own=await folder(t);
  await npmInstall(npm,{claude:'cli.js'},'cli.js');
  await writeFile(join(own,'claude.exe'),'');
  assert.deepEqual(await find(npm,own),{command:join(own,'claude.exe'),prefix:[]});
  assert.deepEqual(await find(await folder(t)),{command:'claude.exe',prefix:[]});
  assert.deepEqual(await claudeCommand({platform:'linux'}),{command:'claude',prefix:[]});
});
test('an unrecognised claude.cmd is refused instead of run through a shell',async t=>{
  const bare=await folder(t),escaping=await folder(t);
  await writeFile(join(bare,'claude.cmd'),'');
  await npmInstall(escaping,{claude:'../../../claude.cmd'},'cli.js');
  await assert.rejects(find(bare),/沒有執行/);
  await assert.rejects(find(escaping),/沒有執行/);
});
