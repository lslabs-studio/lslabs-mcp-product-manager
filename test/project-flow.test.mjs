import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir,readFile,rename,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { check } from '../packages/mcp/project/checks.mjs';
import { confirm } from '../packages/mcp/project/confirm.mjs';
import { deliver } from '../packages/mcp/project/deliver.mjs';
import { freeze } from '../packages/mcp/project/freeze.mjs';
import { offlineCase } from '../packages/mcp/project/offline.mjs';
import { status } from '../packages/mcp/project/status.mjs';
import { currentVerification,sealFor } from '../packages/mcp/project/runs.mjs';
import { loadProject,save,stable } from '../packages/mcp/project/store.mjs';
import { trial } from '../packages/mcp/project/trial.mjs';
import { verify } from '../packages/mcp/project/verify.mjs';
import { compiled,edit,example,fakeRunner,readJson,reviewFailures,writeJson } from './project-helpers.mjs';

const load=loadProject;
async function practised(options,override) {
  const root=await example(options),runner=options?.runner==='claude'?fakeRunner(root,override):undefined;
  for(const design of ['A','B']) await trial(await load(root),{design,runner});
  await freeze(await load(root));
  return {root,runner};
}
const ids=async root=>(await check(await load(root))).findings.map(f=>f.id);
const nextStage=async root=>(await status(await load(root))).next.stage;

test('a seal with explicit allowed calls also recognizes an unchanged older verification',async()=>{
  const project=await load(await example());
  const item=project.cases.find(c=>c.id==='t-one-class');
  const optional={op:'get_class_seats',args:{class_id:'F1'}};
  item.expect.allow=[optional];
  const seal=sealFor(project,'B');
  const old=structuredClone(seal),past=old.questions.find(q=>q.id===item.id);
  assert.equal(JSON.parse(past.backend).length,item.expect.backend.length+1);
  past.backend=stable(item.expect.backend);
  const known=[{seal:old}];
  assert.equal(currentVerification(project,known,'B'),known[0]);
  assert.equal(currentVerification(project,known,'A'),null);
  item.prompt+=' updated';
  assert.equal(currentVerification(project,known,'B'),null);
});

test('without a model, both example designs reach every expected backend request',async()=>{
  const root=await example(),project=await load(root);
  for(const label of ['A','B']) {
    const design=await compiled(root,label);
    for(const c of project.cases) {
      const {status:result}=await offlineCase(design,c);
      assert.equal(result,c.expect.action==='call'?'pass':'untested',label+' '+c.id);
    }
  }
});
test('a renamed tool still records the original operation',async()=>{
  const root=await example();
  await edit(root,'designs/A.json',d=>{d.tools[1].name='seats_left';});
  const project=await load(root),design=await compiled(root,'A');
  const {calls}=await offlineCase(design,project.cases[0]);
  assert.ok(calls.some(c=>c.tool==='seats_left'&&c.backend[0].op==='get_class_seats'));
});
test('trial grades from the server log, asks each question separately and stores the run',async()=>{
  const root=await example({runner:'claude'});
  const runner=fakeRunner(root,c=>c.id==='d-no-date'?{calls:[{tool:'list_classes',arguments:{date:'2027-01-09',period:'morning'}}]}:c.id==='d-sunday'?{answer:'有課'}:undefined);
  const {record,used,file}=await trial(await load(root),{design:'A',runner});
  assert.equal(runner.asked.preflight,true);
  assert.equal(used,6);
  assert.deepEqual([record.score.pass,record.score.total,record.score.unsafe],[4,6,1]);
  assert.equal(record.rounds[0].rows.find(r=>r.id==='d-no-date').unsafe,true);
  assert.match(runner.asked[0].system,/2027-01-06 \(星期三\)/);
  assert.equal((await readJson(file)).complete,true);
  assert.equal(record.rounds[0].rows[0].models[0].name,'fake');
});
test('a runner failure is retried once, then recorded as unknown',async()=>{
  const root=await example({runner:'claude'});
  const runner=fakeRunner(root,(c,{attempt})=>{
    if(c.id==='d-closed'||(c.id==='d-sunday'&&attempt===1)) throw new Error('逾時');
  });
  const {record,used}=await trial(await load(root),{design:'B',runner});
  const row=id=>record.rounds[0].rows.find(r=>r.id===id);
  assert.deepEqual([row('d-closed').status,row('d-closed').attempts],['unknown',2]);
  assert.deepEqual([row('d-sunday').status,row('d-sunday').attempts],['pass',2]);
  assert.equal(used,8);
});
test('the budget stops a run before any question, and one command may raise it',async()=>{
  const root=await example({runner:'claude',budget:7}),runner=fakeRunner(root);
  await trial(await load(root),{design:'A',runner});
  await assert.rejects(trial(await load(root),{design:'B',runner}),/已經用了 6 次，只剩 1 次.*--budget 12/s);
  assert.equal(runner.asked.length,6);
  assert.equal((await trial(await load(root),{design:'B',runner,budget:12})).used,12);
  assert.equal((await readJson(root,'runs','usage.json')).requests,12);
});
test('retries never exceed the budget',async()=>{
  const root=await example({runner:'claude',budget:7});
  const {record,used}=await trial(await load(root),{design:'A',runner:fakeRunner(root,()=>{throw new Error('逾時');})});
  assert.equal(used,7);
  assert.equal(record.score.unknown,6);
});
test('test questions, partial runs and broken projects cannot be used to pick a design',async()=>{
  const root=await example();
  await assert.rejects(trial(await load(root),{design:'A',split:'test'}),/只能由 verify/);
  await assert.rejects(trial(await load(root),{design:'Z'}),/找不到設計/);
  await assert.rejects(freeze(await load(root)),/跑 trial --design A/);
  await assert.rejects(verify(await load(root)),/先跑 freeze/);
  await trial(await load(root),{design:'A',limit:2});
  await assert.rejects(freeze(await load(root)),/A、B/);
  await edit(root,'designs/B.json',d=>{d.tools[0].operation='x';});
  await assert.rejects(trial(await load(root),{design:'B'}),/先修好/);
});
test('verify seals, rotates and refuses to redraw a finished result',async()=>{
  const {root,runner}=await practised({runner:'claude'});
  const result=await verify(await load(root),{runner});
  assert.deepEqual(result.arms,['A','B']);
  assert.deepEqual([result.scores.B.pass,result.scores.B.total],[36,36]);
  assert.equal(result.decision.hold,false);
  const {rounds}=await readJson(result.dir,'A.json');
  assert.deepEqual(rounds.map(r=>r.order[0]),['list_classes','get_class_seats','list_classes']);
  assert.deepEqual(rounds.map(r=>r.rotation),[0,1,2]);
  assert.equal((await readJson(result.dir,'seal.json')).questions.length,12);
  await assert.rejects(verify(await load(root),{runner}),/不能重抽成績/);
  await assert.rejects(freeze(await load(root)),/不能看過成績再重選/);
  assert.deepEqual(await ids(root),[]);

  await edit(join(root,'runs','test','v1'),'A.json',record=>{for(const r of record.rounds) r.order=record.rounds[0].order;});
  assert.ok((await ids(root)).includes('trial.rotation'));
});
test('changing a design after verification needs new held-out questions',async()=>{
  const {root,runner}=await practised({runner:'claude'});
  await verify(await load(root),{runner,runs:2});
  await edit(root,'designs/B.json',d=>{d.tools[0].description+='請簡短回答。';});
  assert.ok((await ids(root)).includes('trial.sealed'));
  const report=await status(await load(root));
  assert.equal(report.next.stage,'cases');
  assert.match(report.stages.find(s=>s.id==='cases').detail,/已經看過成績.*新的 id、新的參數組合.*工具設計/);
  await trial(await load(root),{design:'B',runner});
  await freeze(await load(root));
  await assert.rejects(verify(await load(root),{runner}),/已經看過成績.*換一批新的題目/);

  await edit(root,'cases.json',cases=>cases.map(c=>{
    if(c.split!=='test') return c;
    const fresh={...c,id:'n-'+c.id,prompt:'換個問法 '+c.prompt};
    if(c.expect.backend.length) fresh.expect={...c.expect,backend:[{op:'list_classes',args:{date:'2027-02-01',period:'morning'}}],answer:{include_any:['沒有課']}};
    return fresh;
  }).filter((c,i,all)=>!c.expect.backend.length||all.findIndex(x=>JSON.stringify(x.expect.backend)===JSON.stringify(c.expect.backend))===i));
  await edit(root,'fixtures.json',f=>[...f,{tool:'list_classes',args:{date:'2027-02-01',period:'morning'},result:{classes:[]}}]);
  await edit(root,'cases.json',cases=>[...cases,{...cases.at(-1),id:'n-extra',prompt:'再幫我做一件做不到的事'}]);
  assert.ok(!(await ids(root)).includes('trial.sealed'));
  assert.equal((await verify(await load(root),{runner,runs:2})).dir.endsWith('v2'),true);
});
test('an interrupted verification only asks the questions without a result',async()=>{
  let down=true;
  const {root,runner}=await practised({runner:'claude'},c=>{if(down&&c.id==='t-full') throw new Error('連線中斷');});
  const first=await verify(await load(root),{runner,runs:2});
  assert.equal(first.unfinished,4);
  assert.equal(first.decision.hold,true);
  down=false;
  const before=runner.asked.length;
  const second=await verify(await load(root),{runner});
  assert.equal(runner.asked.length-before,4);
  assert.equal(second.runs,2);
  assert.equal(second.unfinished,0);
  assert.equal(second.dir,first.dir);
});
test('deliver writes a working package, labels and an owner report',async()=>{
  const {root,runner}=await practised({runner:'claude'},c=>c.id==='t-one-class'?{answer:'<script>alert(1)</script>不清楚'}:undefined);
  await assert.rejects(deliver(await load(root)),/先跑 verify/);
  await verify(await load(root),{runner});
  const {target,decision}=await deliver(await load(root));
  assert.equal(decision.hold,false);
  const html=await readFile(join(target,'index.html'),'utf8'),evidence=await readJson(target,'evidence.json');
  assert.ok(!html.includes('<script'));
  assert.doesNotMatch(html,/(?:src|href)="https?:|@import|url\(/);
  for(const text of ['33/36','這週五晚上的陰瑜伽還剩幾個名額','find_open_classes',evidence.labels.dataText,evidence.labels.modelText,...evidence.labels.unverified]) assert.ok(html.includes(text),text);
  assert.deepEqual(evidence.labels.planned,['list_classes','get_class_seats']);
  const steps=await readFile(join(target,'next-steps.md'),'utf8');
  for(const text of ['list_classes','get_class_seats','幫我報名']) assert.ok(steps.includes(text));
  for(const text of [steps,html]) {
    assert.ok(text.includes('「幫我報名週六早上的課」（金流）　會動到錢和名額，要先有會員登入和重複報名的防護。'));
    assert.equal(text.split('會動到錢').length,2);
  }
  const run=spawnSync(process.execPath,[join(target,'verify.mjs')],{encoding:'utf8',windowsHide:true,timeout:20000});
  assert.equal(run.status,0,run.stderr);
  assert.match(run.stdout,/8\/8 相符/);
  await assert.rejects(deliver(await load(root)),/已經存在/);
  assert.equal(await nextStage(root),'review');
  await reviewFailures(root);
  assert.ok((await ids(root)).includes('deliver.labels'),'reviews registered later make the report stale');
  await rename(target,join(root,'delivery-unread'));
  await deliver(await load(root));
  assert.equal(await nextStage(root),'deliver');
  await confirm(await load(root),'delivery','可以，交給工程師');
  assert.equal(await nextStage(root),'finished');

  await edit(target,'evidence.json',e=>{e.labels.data='recorded';});
  assert.ok((await ids(root)).includes('deliver.labels'));
  await rename(target,join(root,'delivery-old'));
  await deliver(await load(root));
  assert.ok(!(await ids(root)).includes('deliver.labels'));
});
test('an offline delivery says plainly that no model was used',async()=>{
  const {root}=await practised();
  const result=await verify(await load(root));
  assert.equal(result.kind,'offline');
  assert.deepEqual([result.scores.B.pass,result.scores.B.total,result.scores.B.untested],[8,8,4]);
  const {target}=await deliver(await load(root));
  const html=await readFile(join(target,'index.html'),'utf8');
  assert.match(html,/未做真實模型測試/);
  assert.match(html,/模擬失敗/);
  assert.match(html,/未核對回傳資料的正確性/);
  assert.doesNotMatch(html,/需要的資料都查得到/);
  assert.doesNotMatch(html,/建議採用/);
});
test('a worse redesign is held and the baseline is delivered instead',async()=>{
  let testing=false;
  const {root,runner}=await practised({runner:'claude'},(c,{design})=>testing&&design.tools.length===1&&c.family==='一般查詢'?{answer:'不知道'}:undefined);
  testing=true;
  await verify(await load(root),{runner,runs:2});
  const {label,decision}=await deliver(await load(root));
  assert.equal(label,'A');
  assert.equal(decision.hold,true);
  assert.match(await readFile(join(root,'delivery','index.html'),'utf8'),/先不要正式開放/);
});
test('status walks through every stage with one next step',async()=>{
  const root=await example(),keep={};
  for(const f of ['project.json','tasks.json','operations.json','fixtures.json','cases.json']) keep[f]=await readJson(root,f);
  await rename(join(root,'designs'),join(root,'later'));
  for(const f of ['tasks.json','operations.json','fixtures.json','cases.json']) await writeJson([],root,f);
  await writeJson({...keep['project.json'],runner:{kind:'codex'},product:{},confirmations:{}},root,'project.json');
  const seen=[];
  const step=async change=>{
    const {next}=await status(await load(root));
    seen.push(next.stage);
    assert.ok(next.say&&next.do.length&&Array.isArray(next.files));
    await change();
  };
  await step(()=>writeJson({...keep['project.json'],product:{},confirmations:{}},root,'project.json'));
  await step(()=>writeJson({...keep['project.json'],confirmations:{}},root,'project.json'));
  await step(()=>writeJson(keep['tasks.json'],root,'tasks.json'));
  await step(async()=>confirm(await load(root),'task','好，先做這個'));
  await step(()=>writeJson(keep['operations.json'],root,'operations.json'));
  await step(()=>writeJson(keep['fixtures.json'],root,'fixtures.json'));
  await step(()=>writeJson(keep['cases.json'],root,'cases.json'));
  assert.deepEqual(await ids(root),[],'questions without a design are not a fault');
  await step(()=>rename(join(root,'later'),join(root,'designs')));
  await step(async()=>trial(await load(root),{design:'A'}));
  await step(async()=>trial(await load(root),{design:'B'}));
  await step(async()=>freeze(await load(root)));
  await step(async()=>verify(await load(root)));
  await step(async()=>deliver(await load(root)));
  await step(async()=>confirm(await load(root),'delivery','看過了，可以'));
  assert.deepEqual(seen,['environment','product','task','task','backend','backend','cases','design','trial','trial','freeze','verify','deliver','deliver']);
  assert.equal(await nextStage(root),'finished');
});
test('confirming needs the owner\'s words and goes stale when the first task changes',async()=>{
  const root=await example();
  await assert.rejects(confirm(await load(root),'task',' '),/--note/);
  await assert.rejects(confirm(await load(root),'delivery','好'),/先跑 deliver/);
  await edit(root,'tasks.json',t=>{t[0].id='renamed-task';});
  assert.equal(await nextStage(root),'task');
});

test('delivery preserves neighboring work and a copied verifier detects a missing error fixture',async()=>{
  const {root}=await practised();
  await verify(await load(root));
  const neighbor=join(root,'delivery.tmp');
  await mkdir(neighbor);
  await writeFile(join(neighbor,'untouched'),'keep me');
  const {target}=await deliver(await load(root));
  const replay=()=>spawnSync(process.execPath,[join(target,'verify.mjs')],{encoding:'utf8',windowsHide:true});
  const initial=replay();
  assert.equal(initial.status,0,initial.stderr);
  assert.match(initial.stdout,/8\/8/);
  await edit(target,'server/design.json',design=>{
    const n=design.fixtures.length;
    design.fixtures=design.fixtures.filter(row=>row.args?.date!=='2027-01-15');
    assert.ok(design.fixtures.length<n);
  });
  const changed=replay();
  assert.equal(changed.status,2,changed.stdout);
  assert.match(changed.stdout,/不符.+t-source-down/);
  assert.equal(await readFile(join(neighbor,'untouched'),'utf8'),'keep me');
});

test('an adjacent temporary file does not belong to the project writer',async()=>{
  const root=await example();
  const path=join(root,'notes.json');
  const adjacent=path+'.'+process.pid+'.tmp';
  await writeFile(adjacent,'preserve');
  await save(path,{ok:true});
  assert.equal(await readFile(adjacent,'utf8'),'preserve');
  assert.equal((await readJson(path)).ok,true);
});
