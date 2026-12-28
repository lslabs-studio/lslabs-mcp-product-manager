import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp,mkdir,readFile,writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { capture } from '../packages/mcp/project/capture.mjs';
import { doctor } from '../packages/mcp/project/doctor.mjs';
import { install } from '../packages/mcp/project/install.mjs';
import { auditLessons,loadLessons } from '../packages/mcp/project/lessons.mjs';
import { claudeArgs,createRunner } from '../packages/mcp/project/runner.mjs';
import { pageText,start } from '../packages/mcp/project/start.mjs';
import { status } from '../packages/mcp/project/status.mjs';
import { loadProject } from '../packages/mcp/project/store.mjs';
import { LESSON_FIXTURES,PACK,edit,example,readJson,temporary,writeJson } from './project-helpers.mjs';

const none=async()=>({runner:'none',claude:{detail:'測試'}});
const cli=(...args)=>spawnSync(process.execPath,[join(PACK,'cli.mjs'),...args],{encoding:'utf8',windowsHide:true,timeout:20000});

test('start works with nothing but a folder name and never overwrites',async()=>{
  const root=join(await temporary(),'新 專案');
  await start(root,{name:'小店'},{diagnose:none});
  const {config,problems}=await loadProject(root);
  assert.equal(config.product.name,'小店');
  assert.equal(config.runner.kind,'none');
  assert.deepEqual(problems,[]);
  await assert.rejects(start(root,{},{diagnose:none}),/已經存在.*status/s);
});
test('start keeps what the owner said, and status does not ask for it again',async()=>{
  const base=await temporary(),said='我開一間民宿，客人最常問有沒有空房。';
  const {root}=await start(join(base,'a'),{name:'小屋',summary:' '+said+' '},{diagnose:none});
  const {config}=await loadProject(root);
  assert.equal(config.product.summary,said);
  assert.deepEqual(config.sources.map(s=>[s.kind,s.ref]),[['text','sources/notes.txt']]);
  assert.equal(await readFile(join(root,'sources','notes.txt'),'utf8'),said+'\n');
  assert.equal((await status(await loadProject(root))).next.stage,'task');

  const productStep=async change=>{
    await edit(root,'project.json',change);
    const {next}=await status(await loadProject(root));
    assert.equal(next.stage,'product');
    return next.say;
  };
  assert.match(await productStep(c=>{c.product.name='';}),/名稱是什麼/);
  assert.doesNotMatch(await productStep(c=>{c.product={};}),/做什麼的/,'the notes already answer that');
  assert.match(await productStep(c=>{c.sources=[];}),/做什麼的/);
  const before=cli('status',join(base,'nothing'),'--json');
  assert.match(JSON.parse(before.stdout).next.command,/--summary/);
});
test('start imports a page as text, an API as operations and an unlabelled MCP tool as a write',async()=>{
  const base=await temporary();
  const page=await start(join(base,'page'),{url:'https://example.com/'},{diagnose:none,readPage:async()=>({input:'<title>植物店</title><script>secret()</script><p>查 &amp; 看</p>'})});
  assert.equal(pageText('<p>a</p><p>b</p>'),'a\nb');
  const text=await readFile(join(page.root,'sources','page.txt'),'utf8');
  assert.ok(text.includes('植物店')&&text.includes('查 & 看')&&!text.includes('secret'));

  const api=await start(join(base,'api'),{api:join(PACK,'examples','booking','openapi.json')},{diagnose:none});
  const operations=await readJson(api.root,'operations.json');
  assert.deepEqual(operations.map(o=>[o.name,o.effect,o.status]),[['list_branches','read','existing'],['get_availability','read','existing']]);
  assert.ok((await readJson(api.root,'sources','deferred.json')).some(d=>d.name==='create_booking'));

  const file=join(base,'tools.json'),inputSchema={type:'object',properties:{},required:[]};
  await writeJson({tools:[{name:'look',description:'查',inputSchema,annotations:{readOnlyHint:true}},{name:'save',description:'存',inputSchema}]},file);
  const mcp=await start(join(base,'mcp'),{mcp:file},{diagnose:none});
  assert.deepEqual((await readJson(mcp.root,'operations.json')).map(o=>o.effect),['read','write']);
});
test('a failed import leaves no folder behind',async()=>{
  const root=join(await temporary(),'x');
  await assert.rejects(start(root,{url:'https://example.com/'},{diagnose:none,readPage:async()=>{throw new Error('HTTP 500');}}),/500/);
  assert.equal(existsSync(root),false);
});
test('doctor recommends a runner without throwing',async()=>{
  const ready=await doctor({node:'22.1.0',claude:async()=>({installed:true,ready:true,detail:''}),hasCodex:()=>true});
  assert.deepEqual([ready.ok,ready.runner,ready.codex.ready],[true,'claude',false]);
  const missing=await doctor({node:'20.0.0',claude:async()=>({installed:false,ready:false,detail:''}),hasCodex:()=>false});
  assert.deepEqual([missing.ok,missing.runner],[false,'none']);
});
test('the claude runner exposes only this server and codex is refused',()=>{
  const args=claudeArgs({model:'haiku',system:'x',configFile:'c.json'}),after=flag=>args[args.indexOf(flag)+1];
  assert.equal(after('--tools'),'');
  assert.equal(after('--setting-sources'),'');
  assert.equal(after('--allowedTools'),'mcp__product');
  assert.equal(after('--permission-mode'),'dontAsk');
  for(const flag of ['--strict-mcp-config','--no-session-persistence','--disable-slash-commands']) assert.ok(args.includes(flag));
  assert.throws(()=>createRunner({kind:'codex'}),/不支援/);
});
test('capture stores public replies, keeps written failures and reports what it could not get',async()=>{
  const root=await example();
  await assert.rejects(capture(await loadProject(root),'https://api.example.com'),/模擬資料/);
  await edit(root,'project.json',c=>{c.backend.mode='live-readonly';});
  await edit(root,'operations.json',ops=>{
    Object.assign(ops[0],{status:'existing',path:'/classes'});
    Object.assign(ops[1],{status:'existing',path:'/classes/{class_id}/seats'});
  });
  const asked=[];
  const load=async url=>{
    asked.push(String(url));
    if(url.pathname.includes('/A1/')) throw new Error('HTTP 503');
    return url.pathname==='/classes'?'{"classes":[]}':'{"remaining":2}';
  };
  const {saved,failed}=await capture(await loadProject(root),'https://api.example.com',{load});
  assert.deepEqual(failed.map(f=>f.args.class_id),['A1']);
  assert.equal(saved.length,asked.length-1);
  const project=await loadProject(root),stored=project.fixtures.filter(f=>f.captured_at);
  assert.equal(stored.length,saved.length);
  assert.ok(project.fixtures.some(f=>f.error));
  assert.equal(project.config.backend.base,'https://api.example.com');
});
test('status shows active lessons for the stage and tolerates a missing or broken folder',async()=>{
  const root=await example();
  await edit(root,'project.json',c=>{c.confirmations.task=null;});
  const {lessons}=await loadLessons(LESSON_FIXTURES);
  assert.equal(lessons.length,2);
  const report=await status(await loadProject(root),{lessons});
  assert.deepEqual(report.lessons.map(l=>l.id),['fixture-first-task']);
  assert.deepEqual(await loadLessons(join(root,'none')),{lessons:[],problems:[]});
  await writeFile(join(root,'broken.json'),'{');
  assert.equal((await loadLessons(root)).problems.some(p=>p.file==='broken.json'),true);
});
test('knowledge check finds format errors, unknown checks and uncovered checks',async()=>{
  const dir=join(await temporary(),'lessons');
  await cp(LESSON_FIXTURES,dir,{recursive:true});
  const clean=await auditLessons(dir);
  assert.ok(clean.problems.every(p=>p.file===null));
  assert.ok(!clean.problems.some(p=>p.message.includes('tasks.first-single')));
  assert.ok(clean.problems.some(p=>p.message.includes('design.size')),'a retired lesson covers nothing');
  await edit(dir,'fixture-first-task.json',l=>{l.check='no.such';l.added='2026-02-30';l.evidence.sources=[{label:'x',url:'http://example.com'}];l.id='other';});
  const messages=(await auditLessons(dir)).problems.filter(p=>p.file).map(p=>p.message).join('\n');
  for(const text of ['no.such','added','https','檔名']) assert.ok(messages.includes(text),text);
});
test('every shipped lesson is valid and every check has an active lesson',async()=>{
  assert.deepEqual((await auditLessons()).problems,[]);
});
test('install copies the skill to the named folder only, without generated runs',async()=>{
  const from=join(await temporary(),'pack'),to=join(await temporary(),'skills');
  await mkdir(join(from,'examples','demo','runs'),{recursive:true});
  await mkdir(join(from,'packages'));
  for(const f of ['SKILL.md','package.json','cli.mjs','examples/demo/a.json','examples/demo/runs/x.json','packages/x.mjs','secret.txt']) await writeFile(join(from,f),'x');
  const {target,missing}=await install(to,{from});
  assert.ok(existsSync(join(target,'examples','demo','a.json')));
  assert.ok(!existsSync(join(target,'examples','demo','runs'))&&!existsSync(join(target,'secret.txt')));
  assert.ok(missing.includes('guide'));
  await assert.rejects(install(to,{from}),/已經裝過/);
  await assert.rejects(install(from,{from}),/自己的資料夾/);
  await assert.rejects(install(undefined,{from}),/--to/);
});
test('install expands ~ to the home folder and prints the full path',async()=>{
  const from=join(await temporary(),'pack'),home=await temporary();
  await mkdir(join(from,'packages'),{recursive:true});
  for(const f of ['SKILL.md','package.json','cli.mjs']) await writeFile(join(from,f),'x');
  for(const [to,folder] of [
    ['~',home],
    ['~/.claude/skills',join(home,'.claude','skills')],
    ['~\\other',join(home,'other')],
    ['~\\nested\\skills',join(home,'nested','skills')]
  ]) {
    const {target}=await install(to,{from,home});
    assert.equal(target,join(folder,'lslabs-mcp-product-manager'));
    assert.ok(existsSync(join(target,'SKILL.md')));
  }
  const run=spawnSync(process.execPath,[join(PACK,'cli.mjs'),'install','--to','~/cli-skills'],{cwd:home,encoding:'utf8',windowsHide:true,timeout:20000,env:{...process.env,HOME:home,USERPROFILE:home}});
  assert.equal(run.status,0,run.stderr);
  assert.ok(run.stdout.includes(join(home,'cli-skills','lslabs-mcp-product-manager')));
  assert.equal(existsSync(join(home,'~')),false);
});
test('an installed copy of this package runs on its own',async()=>{
  const {target}=await install(await temporary());
  const run=spawnSync(process.execPath,[join(target,'cli.mjs'),'check',join(target,'examples','yoga-studio')],{encoding:'utf8',windowsHide:true,timeout:20000});
  assert.equal(run.status,0,run.stderr);
});
test('exit codes: status is always 0, bad input 1, failed checks 2',async()=>{
  const root=await example(),missing=join(root,'nowhere');
  const report=cli('status',missing,'--json');
  assert.equal(report.status,0);
  assert.match(JSON.parse(report.stdout).next.command,/start/);
  assert.equal(cli('check',missing).status,1);
  assert.equal(cli('trial',root,'--design','A','--split','test').status,1);
  assert.equal(cli('check',root).status,0);
  await writeFile(join(root,'tasks.json'),'[{}]');
  assert.equal(cli('check',root).status,2);
  await writeFile(join(root,'project.json'),'{');
  assert.equal(cli('status',root).status,0);
});
