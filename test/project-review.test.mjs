import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFile,readFile,rename } from 'node:fs/promises';
import { join } from 'node:path';
import { check } from '../packages/mcp/project/checks.mjs';
import { confirm } from '../packages/mcp/project/confirm.mjs';
import { decideAfterReview } from '../packages/mcp/project/decide.mjs';
import { deliver,onlyLocal } from '../packages/mcp/project/deliver.mjs';
import { freeze } from '../packages/mcp/project/freeze.mjs';
import { reviewerText } from '../packages/mcp/project/review-text.mjs';
import { review } from '../packages/mcp/project/reviews.mjs';
import { status } from '../packages/mcp/project/status.mjs';
import { loadProject as load } from '../packages/mcp/project/store.mjs';
import { trial } from '../packages/mcp/project/trial.mjs';
import { verify } from '../packages/mcp/project/verify.mjs';
import { PACK,edit,example,fakeRunner,readJson,reviewFailures,writeJson } from './project-helpers.mjs';

const cli=(...args)=>spawnSync(process.execPath,[join(PACK,'cli.mjs'),...args],{encoding:'utf8',windowsHide:true,timeout:20000});
const statusOf=async root=>status(await load(root));
const register=async (root,entry)=>review(await load(root),{round:1,note:'讀過了',...entry});
const LOG=['runs','test','v1','reviews.jsonl'];

// Both versions miss t-full once per round, so the automatic scores tie at 22/24.
async function verified(override=c=>c.id==='t-full'?{answer:'這堂 <b>已訂走</b> 了'}:undefined) {
  const root=await example({runner:'claude'}),runner=fakeRunner(root,override);
  for(const design of ['A','B']) await trial(await load(root),{design,runner});
  await freeze(await load(root));
  await verify(await load(root),{runner,runs:2});
  return root;
}

test('status asks for every failed answer to be read before delivery',async()=>{
  const root=await verified();
  let {next}=await statusOf(root);
  assert.equal(next.stage,'review');
  const todo=next.do.join('\n');
  assert.match(todo,/「通過」題次.*misjudged/);
  for(const design of ['A','B']) for(const round of [1,2]) assert.match(todo,new RegExp(design+' 版\u3000t-full\u3000第 '+round+' 輪\u3000原判定沒過，因為.*\\n  回答\u3000這堂'));
  assert.match(next.command,/ review .*--design A --case "t-full" --round 1 --verdict/);
  await register(root,{design:'A',case:'t-full',verdict:'confirmed'});
  ({next}=await statusOf(root));
  assert.match(next.command,/--design A --case "t-full" --round 2/);
  await reviewFailures(root);
  const report=await statusOf(root);
  assert.equal(report.next.stage,'deliver');
  assert.match(report.stages.find(s=>s.id==='review').detail,/沒有改判/);
});
test('without a model there is no review step and nothing to review',async()=>{
  const root=await example();
  for(const design of ['A','B']) await trial(await load(root),{design});
  await freeze(await load(root));
  await verify(await load(root));
  const {stages,next}=await statusOf(root);
  assert.equal(next.stage,'deliver');
  assert.ok(!stages.some(s=>s.id==='review'));
  await assert.rejects(register(root,{design:'A',case:'t-full',verdict:'confirmed'}),/還沒有完成的真實模型驗收/);
});
test('only answers from a finished verification can be reviewed, with a reason',async()=>{
  let down=true;
  const root=await verified(c=>{if(down&&c.id==='t-full') throw new Error('連線中斷');});
  await assert.rejects(register(root,{design:'A',case:'t-book',verdict:'confirmed'}),/還沒有完成/);
  down=false;
  await verify(await load(root),{runner:fakeRunner(root)});
  for(const [entry,message] of [
    [{design:'A',case:'t-full',verdict:'maybe'},/confirmed.*misjudged/],[{design:'A',case:'t-full',verdict:'confirmed',note:' '},/--note/],
    [{design:'R1',case:'t-full',verdict:'confirmed'},/沒有 R1 版/],[{design:'A',case:'d-cancel',verdict:'confirmed'},/沒有題目 d-cancel/],
    [{design:'A',case:'t-full',round:3,verdict:'confirmed'},/第 3 輪.*1 到 2/]]) await assert.rejects(register(root,entry),message);
});
test('the last entry counts, earlier ones stay, and nothing else changes',async()=>{
  const root=await verified();
  const sources=['selection.json',join('runs','test','v1','A.json'),join('runs','test','v1','seal.json'),join('runs','test','v1','summary.json')];
  const snapshot=()=>Promise.all(sources.map(f=>readFile(join(root,f),'utf8')));
  const before=await snapshot();
  await reviewFailures(root,'misjudged');
  await register(root,{design:'A',case:'t-full',verdict:'confirmed',note:'再讀一次，確實答錯',by:'店長'});
  const log=(await readFile(join(root,...LOG),'utf8')).trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(log.filter(e=>e.design==='A'&&e.round===1).map(e=>[e.verdict,e.by,e.original]),[['misjudged','設計者（AI）','fail'],['confirmed','店長','fail']]);
  assert.deepEqual(await snapshot(),before);
  assert.ok(!(await check(await load(root))).findings.some(f=>f.severity==='error'));
  const {target}=await deliver(await load(root));
  const evidence=await readJson(target,'evidence.json');
  assert.equal(evidence.review.entries.length,5);
  assert.deepEqual([evidence.scores.A.pass,evidence.review.scores.A.pass,evidence.review.scores.B.pass],[22,23,24]);
});
test('a tie that reading breaks is reported with both scores, the reasons and the reader',async()=>{
  const root=await verified();
  for(const round of [1,2]) {
    await register(root,{design:'A',case:'t-full',round,verdict:'confirmed'});
    await register(root,{design:'B',case:'t-full',round,verdict:'misjudged',note:'<i>說了</i>訂走，意思正確。'});
  }
  await register(root,{design:'A',case:'t-book',verdict:'misjudged',note:'多說了一句錯的'});
  const {target,decision}=await deliver(await load(root));
  assert.equal(decision.hold,false);
  const html=await readFile(join(target,'index.html'),'utf8'),readme=await readFile(join(target,'README.md'),'utf8');
  for(const text of [html,readme]) {
    assert.match(text,/依自動評分，A 版、B 版同分，都是 22\/24。/);
    assert.match(text,/逐題讀過回答後，A 版 21\/24、B 版 24\/24。B 版和 A 版相比，多答對的題型是「.+」。/);
    assert.match(text,/選出 B 版只看練習題，複核不會改變選版/);
  }
  assert.match(html,/通過<br>（原始）.*通過<br>（複核後）/);
  assert.match(html,/<b>22\/24<\/b><\/td><td><b>21\/24<\/b>/);
  assert.match(html,/原判定錯了，改算通過。理由：&lt;i&gt;說了&lt;\/i&gt;訂走，意思正確。複核者：設計者（AI）/);
  assert.match(html,/原判定：通過<\/p>[\s\S]*原判定錯了，改算沒過。理由：多說了一句錯的。/);
  assert.match(html,/設計者（AI）。改判 3 題次。.*不是獨立第三方/);
  assert.match(html,/每題只考 2 輪，比預設的 3 輪少/);
});
test('a doubt about a passed answer is listed on its own and changes no score',async()=>{
  const root=await verified();
  await reviewFailures(root);
  const before=await deliver(await load(root));
  assert.doesNotMatch(await readFile(join(before.target,'index.html'),'utf8'),/其他觀察/);
  await rename(before.target,join(root,'delivery-old'));
  await register(root,{design:'A',case:'t-book',round:2,verdict:'confirmed',note:'<b>接近</b>主動提議',by:'店長'});
  const {target}=await deliver(await load(root));
  const html=await readFile(join(target,'index.html'),'utf8'),{prompt}=(await readJson(root,'cases.json')).find(c=>c.id==='t-book');
  const [,section]=html.split('<h3>複核時記下的其他觀察</h3>');
  assert.ok(section.includes('<li>A 版\u3000'+prompt+'\u3000第 2 輪\u3000&lt;b&gt;接近&lt;/b&gt;主動提議。<span class="note">複核者：店長</span></li>'));
  assert.equal(section.split('</ul>')[0].split('<li>').length,2,'failed answers are not repeated here');
  assert.doesNotMatch(html,/複核後）/);
});
test('without any change of verdict the report keeps one column and says so',async()=>{
  const root=await verified();
  await reviewFailures(root);
  const {target}=await deliver(await load(root));
  const html=await readFile(join(target,'index.html'),'utf8');
  assert.doesNotMatch(html,/複核後）/);
  assert.match(html,/都已逐題複核，沒有改判/);
});
test('reviews can add a reason to wait but never remove one',async()=>{
  const scores=(a,b)=>({A:{pass:a,total:24},B:{pass:b,total:24}}),open={label:'B',hold:false,reason:'好'},held={label:'A',hold:true,reason:'退步'};
  assert.equal(decideAfterReview(open,scores(22,22),'B'),open);
  assert.match(decideAfterReview(open,scores(23,22),'B').reason,/少答對 1 題次/);
  assert.match(decideAfterReview(open,scores(10,12),'B').reason,/12\/24.*80%/);
  assert.equal(decideAfterReview(held,scores(1,24),'B'),held);

  const root=await verified();
  await reviewFailures(root);
  for(const id of ['t-book','t-no-date']) await register(root,{design:'B',case:id,verdict:'misjudged'});
  const report=await statusOf(root);
  assert.equal(report.stages.find(s=>s.id==='review').state,'held');
  assert.match(report.next.title,/交付/);
  const {target,label,decision}=await deliver(await load(root));
  assert.deepEqual([label,decision.hold],['B',true]);
  assert.match(await readFile(join(target,'index.html'),'utf8'),/先不要正式開放.*[\s\S]*選定的版本比直接對應版少答對 2 題次/);
});
test('an approval does not cover a report whose reviews changed later',async()=>{
  const root=await verified();
  await reviewFailures(root);
  await deliver(await load(root));
  await confirm(await load(root),'delivery','可以');
  assert.equal((await statusOf(root)).next.stage,'finished');
  await register(root,{design:'B',case:'t-full',verdict:'misjudged'});
  assert.match((await statusOf(root)).next.do[0],/delivery-old/);
  await rename(join(root,'delivery'),join(root,'delivery-old'));
  await deliver(await load(root));
  assert.match((await statusOf(root)).next.command,/confirm .*delivery/);
});
test('a damaged review log is reported by status and blocks further use',async()=>{
  const root=await verified();
  await reviewFailures(root);
  await appendFile(join(root,...LOG),'{oops\n');
  const {next}=await statusOf(root);
  assert.equal(next.stage,'review');
  assert.match(next.do[0],/reviews\.jsonl/);
  await assert.rejects(deliver(await load(root)),/第 5 行讀不出來/);
  await assert.rejects(register(root,{design:'A',case:'t-full',verdict:'confirmed'}),/第 5 行讀不出來/);
});
test('the review command prints what was recorded',async()=>{
  const root=await verified();
  const run=cli('review',root,'--design','B','--case','t-full','--round','2','--verdict','misjudged','--note','意思正確','--by','店長');
  assert.equal(run.status,0,run.stderr);
  assert.match(run.stdout,/原判定錯了，改算通過[\s\S]*複核者\u3000店長[\s\S]*還有 3 題次/);
  assert.equal(cli('review',root,'--design','B','--case','t-full','--round','0','--verdict','confirmed','--note','x').status,1);
});
test('the report never calls any reader independent',()=>{
  assert.match(reviewerText({reviewers:['店長'],changed:[]}),/沒有查證身分.*不能當成獨立第三方/);
  assert.match(reviewerText({reviewers:['設計者（AI）與店長'],changed:[]}),/不算獨立驗收/);
});
test('verification needs two rounds, and fewer than three is pointed out',async()=>{
  const root=await example({runner:'claude'}),runner=fakeRunner(root);
  for(const design of ['A','B']) await trial(await load(root),{design,runner});
  await freeze(await load(root));
  await assert.rejects(verify(await load(root),{runner,runs:1}),/至少要跑 2 輪/);
  await verify(await load(root),{runner,runs:2});
  const {findings}=await check(await load(root));
  assert.deepEqual(findings.map(f=>[f.id,f.severity]),[['trial.rotation','warn']]);
  assert.match(findings[0].message,/每題只跑 2 輪，少於預設的 3 輪/);
});
test('a limit below the forecast is planned for, not argued with',async()=>{
  const root=await example({runner:'claude'});
  await edit(root,'project.json',c=>{c.confirmations.quota.requests=100;});
  const {next}=await statusOf(root);
  assert.match(next.command,/ trial /);
  // 6 practice and 12 held-out questions: three versions at two rounds, or two versions at three or two.
  assert.match(next.do.join('\n'),/上限是 100 次，不要請他提高.*\n- 可以再做一版修訂版，驗收每題 2 輪（verify --runs 2），做完總共 90 次\n- 不做修訂版，驗收每題 3 輪，做完總共 84 次\n- 不做修訂版，驗收每題 2 輪（verify --runs 2），做完總共 60 次/);
});
test('existing lookups are explained too, and only planned ones are left to build',async()=>{
  const root=await verified();
  await reviewFailures(root);
  await edit(root,'operations.json',ops=>{ops[0].status='existing';});
  const mixed=await deliver(await load(root));
  let steps=await readFile(join(mixed.target,'next-steps.md'),'utf8');
  assert.match(steps,/## 後端要補什麼\n\n### get_class_seats[\s\S]*## 已經有的查詢[\s\S]*### list_classes[\s\S]*`classes\[\]\.class_id`/);
  assert.match(steps,/1\. 把 operations\.json 裡 get_class_seats 的 status 改成 existing/);

  await edit(root,'operations.json',ops=>{ops[1].status='existing';});
  await rename(mixed.target,join(root,'delivery-old'));
  steps=await readFile(join((await deliver(await load(root))).target,'next-steps.md'),'utf8');
  assert.match(steps,/後端查詢都已經存在[\s\S]*`remaining`（integer）/);
  assert.doesNotMatch(steps,/改成 existing/);
  assert.match(steps,/## 接上真實系統之後\n\n1\. 公開免登入/);
});
test('what the owner said reaches the engineer first, and later changes make the delivery stale',async()=>{
  const root=await verified();
  await reviewFailures(root);
  await edit(root,'project.json',c=>{c.handoff=[];});
  assert.match((await statusOf(root)).next.do.join('\n'),/寫進 project\.json 的 handoff/);
  await edit(root,'project.json',c=>{c.handoff=['系統只在朋友的電腦上跑'];});
  assert.match((await statusOf(root)).next.do.join('\n'),/handoff 已經寫了 1 件/);
  await writeJson({openapi:'3.0.3',servers:[{url:'http://localhost:8787/api'}]},root,'sources','openapi.json');
  const {target}=await deliver(await load(root));
  const steps=await readFile(join(target,'next-steps.md'),'utf8'),readme=await readFile(join(target,'README.md'),'utf8');
  assert.match(steps,/^# 給工程師的下一步\n\n## 先知道這些事\n\n- 系統只在朋友的電腦上跑\n- 文件裡的網址是本機位址，要先部署到 AI 連得到的地方。\n\n## 後端要補什麼/);
  assert.match(readme,/## 先知道這些事\n\n- 系統只在朋友的電腦上跑/);
  await confirm(await load(root),'delivery','可以');
  assert.equal((await statusOf(root)).next.stage,'finished');
  await edit(root,'project.json',c=>{c.handoff.push('幣別要確認');});
  assert.match((await statusOf(root)).stages.at(-1).detail,/handoff.*交付後改過/);
  await rename(target,join(root,'delivery-old'));
  await deliver(await load(root));
  assert.match((await statusOf(root)).next.command,/confirm .*delivery/,'the earlier approval did not cover the new note');
});
test('only addresses that nobody outside can reach count as local',()=>{
  const local=(...urls)=>onlyLocal({servers:urls.map(url=>({url}))});
  for(const url of ['http://localhost:8787/api','http://127.0.0.1','http://10.0.0.5:3000','http://172.20.1.1','http://192.168.1.9/v1','http://[::1]:80','http://[fd00::1]','http://shop.local','http://backend:3000']) assert.equal(local(url),true,url);
  for(const url of ['https://api.example.com','http://172.32.0.1','http://8.8.8.8','https://[2606:4700::1]','/api','https://{host}/v1']) assert.equal(local(url),false,url);
  assert.equal(local('http://localhost','https://api.example.com'),false);
  assert.equal(onlyLocal({servers:[{url:'http://{host}:{port}/v1',variables:{host:{default:'localhost'},port:{default:'80'}}}]}),true);
  assert.equal(onlyLocal({}),false);
  assert.equal(onlyLocal(null),false);
});
test('engineer notes explain each returned field without product-specific wording',async()=>{
  const root=await verified();
  await reviewFailures(root);
  await edit(root,'operations.json',ops=>{ops[0].description+='。';delete ops[1].returns;});
  assert.match((await statusOf(root)).next.do[0],/get_class_seats 補上 returns/);
  const {target,labels}=await deliver(await load(root));
  const steps=await readFile(join(target,'next-steps.md'),'utf8'),readme=await readFile(join(target,'README.md'),'utf8');
  assert.doesNotMatch(steps,/。。|不要回空清單/);
  assert.match(steps,/「沒有資料」和「沒查成」要用不同方式回傳/);
  for(const text of [steps,readme]) assert.match(text,/`classes\[\]\.class_id`（string）\u3000課堂編號/);
  assert.match(steps,/還沒有寫，請對照/);
  assert.ok(labels.unverified.includes('只測查詢，沒有測訂購、付款、修改這類會改資料的動作。'));
});
