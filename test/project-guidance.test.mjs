import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile,rename } from 'node:fs/promises';
import { join } from 'node:path';
import { capture } from '../packages/mcp/project/capture.mjs';
import { check } from '../packages/mcp/project/checks.mjs';
import { confirm } from '../packages/mcp/project/confirm.mjs';
import { deliver } from '../packages/mcp/project/deliver.mjs';
import { freeze } from '../packages/mcp/project/freeze.mjs';
import { start } from '../packages/mcp/project/start.mjs';
import { status } from '../packages/mcp/project/status.mjs';
import { loadProject as load } from '../packages/mcp/project/store.mjs';
import { paceText,trial } from '../packages/mcp/project/trial.mjs';
import { verify } from '../packages/mcp/project/verify.mjs';
import { EXAMPLE,PACK,edit,example,fakeRunner,readJson,reviewFailures,temporary,writeJson } from './project-helpers.mjs';

const cli=(...args)=>spawnSync(process.execPath,[join(PACK,'cli.mjs'),...args],{encoding:'utf8',windowsHide:true,timeout:20000});
const statusOf=async root=>status(await load(root));
const errorsOf=async root=>(await check(await load(root))).findings.filter(f=>f.severity==='error');
const byId=(cases,id)=>cases.find(c=>c.id===id);
async function practise(root,runner) {
  for(const design of ['A','B']) await trial(await load(root),{design,runner});
  await freeze(await load(root));
}
async function finished() {
  const root=await example();
  await practise(root);
  await verify(await load(root));
  await deliver(await load(root));
  await confirm(await load(root),'delivery','可以');
  assert.equal((await statusOf(root)).next.stage,'finished');
  return root;
}
// Same situations with new ids, wording, dates and class numbers.
async function freshBatch(root) {
  const renew=text=>text.replaceAll('2027-01-','2027-03-').replace(/"class_id":"(\w+)"/g,'"class_id":"N$1"');
  const cases=await readJson(root,'cases.json'),fixtures=await readJson(root,'fixtures.json');
  await writeJson(cases.map(c=>c.split!=='test'?c:{...c,id:'new-'+c.id,prompt:'另外想問，'+c.prompt,expect:JSON.parse(renew(JSON.stringify(c.expect)))}),root,'cases.json');
  await writeJson([...fixtures,...JSON.parse(renew(JSON.stringify(fixtures)))],root,'fixtures.json');
}

test('changing only a held-out question after verification breaks the seal',async()=>{
  const root=await finished(),original=await readJson(root,'cases.json');
  const changes=[
    ['cases.json',c=>{byId(c,'t-book').expect.answer.exclude=['絕對不會出現'];}],
    ['cases.json',c=>{byId(c,'t-closed').prompt+='？';}],
    ['cases.json',c=>c.map(x=>x.id==='t-closed'?{...x,id:'renamed',prompt:'換一種問法'}:x)],
    ['fixtures.json',f=>{f.find(x=>x.tool==='get_class_seats'&&x.result).result.remaining+=1;}]];
  for(const [file,change] of changes) {
    const before=await readJson(root,file);
    await edit(root,file,change);
    const sealed=(await errorsOf(root)).find(f=>f.id==='trial.sealed');
    assert.match(sealed.message,/已經看過成績，改過之後不能再當驗收題.*驗收 v1.*驗收題或它的測試資料/);
    await assert.rejects(verify(await load(root)),/已經看過成績/);
    const report=await statusOf(root);
    assert.equal(report.next.stage,'cases');
    assert.match(report.stages.find(s=>s.id==='cases').detail,/delivery\/ 的證據來自驗收 v1/);
    await writeJson(before,root,file);
  }
  assert.deepEqual(await readJson(root,'cases.json'),original);
  assert.equal((await statusOf(root)).next.stage,'finished','restoring the content restores the result');
});
test('one overlapping lookup is enough to reject a new batch, a fully new one is accepted',async()=>{
  const root=await finished(),old=byId(await readJson(root,'cases.json'),'t-next-thu').expect;
  await freshBatch(root);
  assert.deepEqual(await errorsOf(root).then(list=>list.map(f=>f.id)),['deliver.labels']);
  const renewed=await readJson(root,'cases.json');
  await edit(root,'cases.json',c=>{byId(c,'new-t-next-thu').expect={...old,backend:old.backend.slice(0,1),allow:[{op:'get_class_seats'}]};});
  assert.match((await errorsOf(root)).find(f=>f.id==='trial.sealed').message,/用過的題目：new-t-next-thu$/);
  await writeJson(renewed,root,'cases.json');

  assert.equal((await statusOf(root)).next.stage,'verify');
  assert.match((await verify(await load(root))).dir,/v2$/);
  const stale=await statusOf(root);
  assert.equal(stale.next.stage,'deliver');
  assert.match(stale.stages.at(-1).detail,/證據來自驗收 v1/);
  await rename(join(root,'delivery'),join(root,'delivery-old'));
  await deliver(await load(root));
  assert.match((await statusOf(root)).next.command,/confirm/,'approval of the first delivery does not cover the second');
});
test('changing practice questions after verification never leads back to picking again',async()=>{
  const root=await finished();
  await edit(root,'cases.json',c=>{byId(c,'d-cancel').expect.answer.include_any.push('請洽');});
  const {next,stages}=await statusOf(root);
  assert.equal(next.stage,'cases');
  assert.match(stages.find(s=>s.id==='cases').detail,/不能重新選版/);
});

test('imported tools are reviewed one by one, and unsupported parameters get concrete advice',async()=>{
  const base=await temporary(),file=join(base,'tools.json');
  const schema=properties=>({type:'object',properties,required:[]});
  await writeJson({tools:[{name:'look',description:'查',inputSchema:schema({q:{type:'string',title:'Q',pattern:'x'}})},
    {name:'save',description:'存',inputSchema:schema({})},{name:'bulk',description:'批次',inputSchema:schema({ids:{type:'array'}})}]},file);
  const {root}=await start(join(base,'shop'),{name:'店',mcp:file},{diagnose:async()=>({runner:'none',claude:{detail:''}})});
  await edit(root,'project.json',c=>{c.product.summary='賣東西';c.confirmations.task={task:'find-open-classes'};});
  await writeJson(await readJson(EXAMPLE,'tasks.json'),root,'tasks.json');
  const review=await statusOf(root);
  assert.equal(review.next.stage,'backend');
  assert.match(review.next.do.join('\n'),/look、save、bulk[\s\S]*effect 改成 read[\s\S]*留著 write/);
  const fixes=(await errorsOf(root)).map(f=>f.fix);
  assert.match(fixes[0],/刪掉參數 q 的 title.*註記.*pattern 的意思寫進.*從 operations.json 移除/);
  assert.match(fixes[1],/從 operations.json 移除.*不是必填就刪掉這個參數.*一次只收一個值/);
  await edit(root,'operations.json',ops=>{for(const op of ops) delete op.review;ops[0].effect='read';});
  const {next}=await statusOf(root);
  assert.equal(next.title,'資料來源');
  assert.match(next.do[0],/^發生什麼\u3000operations\.json：.*\n怎麼修\u3000/);
});
test('replies missing a declared field are reported before any question is written',async()=>{
  const root=await example();
  await writeJson([],root,'cases.json');
  await edit(root,'fixtures.json',f=>{
    const seats=f.filter(x=>x.tool==='get_class_seats'&&x.result);
    delete seats[0].result.remaining;
    seats[1].result.remaining='3';
  });
  const found=(await errorsOf(root)).filter(f=>f.id==='cases.fixtures');
  assert.match(found[0].message,/get_class_seats \{"class_id":"\w+"\}.*缺少 remaining/);
  assert.match(found[1].message,/remaining 的型別不是 integer/);
  assert.equal((await statusOf(root)).next.stage,'backend');
});
test('live projects capture first and write the answers afterwards',async()=>{
  const root=await example();
  await edit(root,'project.json',c=>{c.backend={mode:'live-readonly',base:'https://api.example.com'};});
  await edit(root,'operations.json',ops=>{
    Object.assign(ops[0],{status:'existing',path:'/classes'});
    Object.assign(ops[1],{status:'existing',path:'/classes/{class_id}/seats'});
  });
  const answers=await readJson(root,'cases.json');
  await writeJson([],root,'fixtures.json');
  await edit(root,'cases.json',c=>{for(const x of c.filter(y=>y.expect.action==='call')) delete x.expect.answer;byId(c,'d-closed').expect.backend=[];});
  assert.match((await statusOf(root)).next.do[0],/沒寫要查什麼/);
  await edit(root,'cases.json',c=>{byId(c,'d-closed').expect.backend=byId(answers,'d-closed').expect.backend;});
  assert.match((await statusOf(root)).next.command,/ capture /);
  await capture(await load(root),undefined,{load:async url=>url.pathname==='/classes'?'{"classes":[]}':'{"remaining":2}'});
  const {next}=await statusOf(root);
  assert.equal(next.stage,'cases');
  assert.match(next.do[0],/依抓到的資料.*\n題目 d-sat-morning/);
  await writeJson(answers,root,'cases.json');
  assert.equal((await statusOf(root)).next.stage,'trial');
});

test('the user is asked for the whole quota once, and again only beyond it',async()=>{
  const root=await example({runner:'claude',budget:100}),runner=fakeRunner(root);
  await edit(root,'project.json',c=>{c.confirmations.quota=null;});
  await assert.rejects(trial(await load(root),{design:'A',runner}),/還沒有取得同意.*status/);
  const ask=(await statusOf(root)).next;
  assert.match(ask.say,/大約要問 84 次.*最多大約 126 次.*可以開始嗎/);
  assert.match(ask.command,/confirm .* quota --requests 126 --note/);
  await assert.rejects(confirm(await load(root),'quota','好'),/--requests/);
  assert.equal((await confirm(await load(root),'quota','好，用吧',{requests:90})).requests,90);
  assert.equal((await load(root)).config.budget.requests,100);
  assert.doesNotMatch((await statusOf(root)).next.say,/可以開始嗎/);
  await practise(root,runner);
  assert.doesNotMatch((await statusOf(root)).next.say,/可以開始嗎/);

  await edit(root,'project.json',c=>{c.confirmations.quota.requests=50;});
  const again=(await statusOf(root)).next;
  assert.equal(again.stage,'verify');
  assert.doesNotMatch(again.say,/可以開始嗎/,'a stated limit is not a reason to ask for more');
  assert.match(again.do[0],/上限是 50 次，已經用了 12 次.*不要請他提高.*驗收題減到 9 題以內，驗收每題 2 輪.*總共 48 次/);
  assert.match(again.command,/ check /);
  await edit(root,'project.json',c=>{c.confirmations.quota.requests=60;});
  const fits=(await statusOf(root)).next;
  assert.match(fits.command,/ verify .* --runs 2$/);
  assert.match(fits.say,/最多 60 次.*改考 2 輪.*總共 60 次/);
  await edit(root,'project.json',c=>{c.confirmations.quota.requests=20;});
  assert.match((await statusOf(root)).next.say,/20 次額度不夠.*不再用額度/);
  await edit(root,'project.json',c=>{c.confirmations.quota.requests=50;});
  await assert.rejects(verify(await load(root),{runner,budget:500}),/超過使用者同意的 50 次.*--requests 84/s);
  await assert.rejects(confirm(await load(root),'quota','好',{requests:12}),/已經用了 12 次/);
  await confirm(await load(root),'quota','好',{requests:150});
  assert.equal((await load(root)).config.budget.requests,150,'the project cap must not ask the same question again');
  assert.equal((await verify(await load(root),{runner})).used,84);
});
// Two harder practice questions with their own conditions.
const harder=root=>Promise.all([
  edit(root,'cases.json',c=>[...c,...['02','03'].map(day=>({id:'d-hard-'+day,split:'dev',family:'更難',prompt:'四月 '+day+' 日早上有課嗎？',
    expect:{action:'call',backend:[{op:'list_classes',args:{date:'2027-04-'+day,period:'morning'}}],allow:[],answer:{include_any:['沒有課']}}}))]),
  edit(root,'fixtures.json',f=>[...f,...['02','03'].map(day=>({tool:'list_classes',args:{date:'2027-04-'+day,period:'morning'},result:{classes:[]}}))])]);
const trialBoth=async (root,runner)=>{for(const design of ['A','B']) await trial(await load(root),{design,runner});};

test('practice that every version passes is made harder once, then the tie rule is named',async()=>{
  const root=await example({runner:'claude'}),runner=fakeRunner(root);
  await trialBoth(root,runner);
  let {next}=await statusOf(root);
  assert.equal(next.stage,'freeze');
  assert.match(next.do[0],/這份練習題分不出高下，補 2 到 3 題更難的練習題（不同參數組合）再測一次/);
  assert.match(next.command,/ check /);
  assert.match(next.say,/最多大約 18 次/);

  await edit(root,'cases.json',c=>{byId(c,'d-cancel').expect.answer.include_any.push('請洽');});
  await trialBoth(root,runner);
  assert.match((await statusOf(root)).next.command,/ check /,'rewording an answer key is not a harder question');

  await harder(root);
  assert.equal((await statusOf(root)).next.stage,'trial');
  await trialBoth(root,runner);
  ({next}=await statusOf(root));
  assert.match(next.do[0],/已經補過更難的練習題/);
  assert.match(next.command,/ freeze /);
  await freeze(await load(root));
  await verify(await load(root),{runner,runs:2});
  const {target}=await deliver(await load(root));
  assert.match(await readFile(join(target,'index.html'),'utf8'),/練習題沒有分出高下，A、B 版都全部通過。選 B 版只是依平手時的比較順序：A 版呼叫工具次數較多。/);
});
test('a decided practice, a tight limit or no model never asks for harder questions',async()=>{
  const root=await example({runner:'claude'}),runner=fakeRunner(root,(c,{design})=>c.id==='d-closed'&&design.tools.length>1?{answer:'不知道'}:undefined);
  await trialBoth(root,runner);
  assert.match((await statusOf(root)).next.command,/ freeze /);
  await freeze(await load(root));
  await verify(await load(root),{runner,runs:2});
  assert.doesNotMatch(await readFile(join((await deliver(await load(root))).target,'index.html'),'utf8'),/沒有分出高下/);

  const tight=await example({runner:'claude'});
  await trialBoth(tight,fakeRunner(tight));
  await edit(tight,'project.json',c=>{c.confirmations.quota.requests=90;});
  const {next}=await statusOf(tight);
  assert.match(next.command,/ freeze /);
  assert.match(next.do[0],/次數不夠再補練習題，不要請他提高/);

  const offline=await example();
  await trialBoth(offline);
  assert.match((await statusOf(offline)).next.do.join(),/執行指令選版/);
});
test('trial and verify say how long they take before the first question',async()=>{
  assert.match(paceText(6),/問模型 6 次.*同時進行 3 題.*10 到 15 秒，預估不到 1 分鐘.*不要中斷或重跑/);
  assert.match(paceText(18),/預估大約 1 到 2 分鐘/);
  assert.match(paceText(72),/預估大約 4 到 6 分鐘/);
  const root=await example({runner:'claude'}),runner=fakeRunner(root),said=[];
  const announce=text=>said.push([runner.asked.length,text]);
  assert.ok((await statusOf(root)).next.do.includes(paceText(6)));
  for(const design of ['A','B']) await trial(await load(root),{design,runner,announce});
  await freeze(await load(root));
  assert.ok((await statusOf(root)).next.do.includes(paceText(72)));
  await verify(await load(root),{runner,runs:2,announce});
  assert.deepEqual(said,[[0,paceText(6)],[6,paceText(6)],[12,paceText(48)]]);
});
test('a project without a model needs no quota',async()=>{
  const root=await example();
  await assert.rejects(confirm(await load(root),'quota','好',{requests:10}),/不需要確認額度/);
  assert.match((await statusOf(root)).next.command,/ trial /);
});
test('a held verdict offers both ways on and never reads as a success',async()=>{
  let testing=false;
  const root=await example({runner:'claude'}),runner=fakeRunner(root,c=>testing&&c.family==='一般查詢'?{answer:'不知道'}:undefined);
  await practise(root,runner);
  testing=true;
  await verify(await load(root),{runner,runs:2});
  let report=await statusOf(root);
  assert.equal(report.stages.find(s=>s.id==='verify').state,'held');
  assert.equal(report.next.stage,'review');
  await reviewFailures(root);
  report=await statusOf(root);
  assert.equal(report.next.stage,'deliver');
  assert.match(report.next.do.join('\n'),/照實交付[\s\S]*再改一版.*R1.*test 題整批換成新的/);
  assert.match(report.next.say,/先不要採用，原因是/);
  await deliver(await load(root));
  await confirm(await load(root),'delivery','了解');
  assert.match((await statusOf(root)).next.title,/先不要採用/);
});
test('check does not read as a pass while parts are unwritten, and status splits cause from fix',async()=>{
  const root=await example();
  assert.match(cli('check',root).stdout,/檢查結果\u30000 個要修，0 個提醒/);
  await writeJson([],root,'cases.json');
  const partial=cli('check',root);
  assert.equal(partial.status,0);
  assert.match(partial.stdout,/目前寫好的部分沒有要修的問題；還有 1 個部分沒寫，所以沒檢查/);
  assert.doesNotMatch(partial.stdout,/0 個要修/);
  await edit(root,'tasks.json',t=>{t[1].reason='';});
  assert.match(cli('status',root).stdout,/ {2}1\. 發生什麼\u3000tasks\.json：.*\n {5}怎麼修\u3000/);
});
