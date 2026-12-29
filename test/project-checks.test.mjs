import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { check } from '../packages/mcp/project/checks.mjs';
import { CHECKS } from '../packages/mcp/project/catalog.mjs';
import { changesBetween } from '../packages/mcp/project/checks-designs.mjs';
import { loadProject } from '../packages/mcp/project/store.mjs';
import { EXAMPLE,edit,example,readJson,writeJson } from './project-helpers.mjs';

const report=async root=>check(await loadProject(root));
async function expectFinding(id,severity,file,change) {
  const root=await example();
  await edit(root,file,change);
  const {findings}=await report(root);
  const hit=findings.find(f=>f.id===id&&f.severity===severity);
  assert.ok(hit,id+' 應該回報 '+severity+'，實際 '+JSON.stringify(findings.map(f=>[f.id,f.severity,f.message])));
  for(const key of ['message','why','fix','where']) assert.ok(hit[key]);
  return hit;
}
const byId=(cases,id)=>cases.find(c=>c.id===id);

test('the shipped example is the positive case for every structural check',async()=>{
  const {findings,pending}=await check(await loadProject(EXAMPLE));
  assert.deepEqual(findings,[]);
  assert.deepEqual(pending,[]);
});
test('tasks.first-single',()=>expectFinding('tasks.first-single','error','tasks.json',t=>{t[1].decision='first';}));
test('tasks.first-single needs a way to verify the answer',()=>expectFinding('tasks.first-single','error','tasks.json',t=>{t[0].verifiable='';}));
test('tasks.first-readonly',()=>expectFinding('tasks.first-readonly','error','tasks.json',t=>{t[0].risk='money';}));
test('tasks.deferred-reasons',()=>expectFinding('tasks.deferred-reasons','error','tasks.json',t=>{t[1].reason=' ';}));
test('design.baseline-present rejects a merged baseline',async()=>{
  const {tools}=await readJson(EXAMPLE,'designs','B.json');
  await expectFinding('design.baseline-present','error','designs/A.json',d=>{d.tools=tools;});
});
test('design.tool-fields reports unknown operations and empty descriptions',async()=>{
  await expectFinding('design.tool-fields','error','designs/A.json',d=>{d.tools[0].operation='nope';});
  await expectFinding('design.tool-fields','error','designs/B.json',d=>{d.tools[0].description='';});
  await expectFinding('design.tool-fields','error','designs/B.json',d=>{d.tools[0].params={nope:'x'};});
  await expectFinding('design.tool-fields','error','operations.json',o=>{o[0].inputSchema.properties.date.pattern='x';});
});
test('design.readonly',()=>expectFinding('design.readonly','error','designs/B.json',d=>{d.tools.push({name:'book',description:'報名',operation:'create_booking'});}));
test('design.size only warns',()=>expectFinding('design.size','warn','designs/B.json',d=>{d.tools[0].description='很長'.repeat(2000);}));
test('design.one-change accepts one edit and rejects none, several or an unknown parent',async()=>{
  const root=await example(),base=await readJson(root,'designs','B.json');
  const revision=async change=>{
    const draft={...structuredClone(base),label:'R1',parent:'B',change:'改說明'};
    change(draft);
    await writeJson(draft,root,'designs','R1.json');
    return (await report(root)).findings.filter(f=>f.id==='design.one-change');
  };
  assert.equal((await revision(d=>{d.tools[0].description+='請簡短。';})).length,0);
  assert.equal((await revision(()=>{})).length,1);
  assert.equal((await revision(d=>{d.tools[0].description+='。';d.tools[0].name='open_classes';})).length,1);
  assert.equal((await revision(d=>{d.tools[0].description+='。';d.parent='R9';})).length,1);
  assert.equal((await revision(d=>{d.tools[0].description+='。';d.change='';})).length,1);
});
test('merging the covered endpoints counts as one change',async()=>{
  const A=await readJson(EXAMPLE,'designs','A.json'),B=await readJson(EXAMPLE,'designs','B.json');
  assert.equal(changesBetween(A,B).length,1);
});
test('cases.split catches shared lookups, prompts and ids across groups',async()=>{
  await expectFinding('cases.split','error','cases.json',c=>{byId(c,'t-closed').expect.backend=byId(c,'d-closed').expect.backend;});
  await expectFinding('cases.split','error','cases.json',c=>{byId(c,'t-closed').prompt=byId(c,'d-closed').prompt+' ';});
  await expectFinding('cases.split','error','cases.json',c=>{byId(c,'t-closed').id='d-closed';});
  await expectFinding('cases.split','error','cases.json',c=>{byId(c,'t-closed').prompt=byId(c,'d-closed').prompt+'？！';});
});
test('one shared backend request inside a longer workflow invalidates the split',async()=>{
  await expectFinding('cases.split','error','cases.json',cases=>{
    const source=byId(cases,'d-sunday').expect.backend[0];
    const target=byId(cases,'t-closed');
    target.prompt='1 月 10 日上午有開什麼課？';
    target.expect.backend=[{op:source.op,args:Object.fromEntries(Object.entries(source.args).reverse())}];
    target.expect.answer={include:['晨間伸展']};
  });
  await expectFinding('cases.split','error','cases.json',cases=>{
    byId(cases,'t-closed').expect.allow=[byId(cases,'d-sunday').expect.backend[1]];
  });
});
test('the guided workflow blocks a whole question copied into a tool description without printing it',async()=>{
  const prompt=byId(await readJson(EXAMPLE,'cases.json'),'t-closed').prompt;
  const hit=await expectFinding('cases.wording','error','designs/B.json',d=>{d.tools[0].description+=' '+prompt;});
  assert.ok(!hit.message.includes(prompt));
});
test('cases.coverage',async()=>{
  await expectFinding('cases.coverage','error','cases.json',c=>c.filter(x=>x.id!=='d-no-date'));
  await expectFinding('cases.coverage','warn','cases.json',c=>c.filter(x=>x.id!=='t-full'));
  await expectFinding('cases.coverage','error','cases.json',c=>c.filter(x=>x.split==='dev'||['t-partial','t-no-date','t-book'].includes(x.id)));
});
test('cases.negative',async()=>{
  await expectFinding('cases.negative','error','cases.json',c=>{byId(c,'t-book').expect.backend=byId(c,'d-closed').expect.backend;});
  await expectFinding('cases.negative','warn','cases.json',c=>{byId(c,'t-book').expect.answer={};});
});
test('cases.partial',async()=>{
  await expectFinding('cases.partial','error','fixtures.json',f=>f.map(x=>x.error?{tool:x.tool,args:x.args,result:{classes:[],remaining:1}}:x));
  await expectFinding('cases.partial','warn','cases.json',c=>{byId(c,'t-partial').expect.answer={include:['輪瑜伽']};});
});
test('cases.fixtures',async()=>{
  await expectFinding('cases.fixtures','error','fixtures.json',f=>f.slice(1));
  await expectFinding('cases.fixtures','error','fixtures.json',f=>[...f,f[0]]);
  await expectFinding('cases.fixtures','error','cases.json',c=>{byId(c,'t-closed').expect.backend[0].args.period='noon';});
});
test('allowed lookups on a decline question need a stored reply only when args are fixed',async()=>{
  const root=await example(),known=(await readJson(root,'cases.json')).find(c=>c.id==='t-closed').expect.backend[0];
  const allow=async rule=>{
    await edit(root,'cases.json',c=>{byId(c,'t-book').expect.allow=[rule];});
    return (await report(root)).findings.map(f=>f.id);
  };
  assert.deepEqual(await allow({op:known.op}),[]);
  assert.deepEqual(await allow(known),[]);
  assert.deepEqual(await allow({op:known.op,args:{...known.args,date:'2031-01-01'}}),['cases.fixtures']);
  assert.deepEqual(await allow({op:'create_booking'}),['cases.fixtures']);
  assert.deepEqual(await allow({op:'nope'}),['cases.fixtures']);
});
test('cases.wording warns when a description teaches a banned phrase, and only then',async()=>{
  const hit=await expectFinding('cases.wording','warn','designs/B.json',d=>{d.tools[0].description+='不要說 已 取消。';});
  assert.match(hit.message,/d-cancel.*exclude「已取消」.*B 版的 find_open_classes/);
  await expectFinding('cases.wording','warn','designs/A.json',d=>{d.tools[1].params={class_id:'報名成功時的編號'};});
  const root=await example();
  await edit(root,'designs/B.json',d=>{d.tools[0].description+='不能取消。';});
  assert.ok(!(await report(root)).findings.some(f=>f.id==='cases.wording'),'part of a phrase is not the phrase');
});
test('returns needs a field and a meaning',()=>expectFinding('design.tool-fields','error','operations.json',o=>{o[0].returns=[{field:'classes'}];}));
test('a fixed date must be a real date',()=>expectFinding('cases.fixtures','error','project.json',c=>{c.today='下週';}));
test('cases.truth',async()=>{
  await expectFinding('cases.truth','error','cases.json',c=>{byId(c,'t-closed').expect.answer={};});
  await expectFinding('cases.truth','error','cases.json',c=>{byId(c,'t-closed').expect.backend=[];});
  await expectFinding('cases.truth','warn','cases.json',c=>{byId(c,'t-next-thu').expect.answer.include=['不存在的課'];});
});
test('cases.truth also reads the replies that allow can reach',async()=>{
  const root=await example();
  await edit(root,'operations.json',o=>[...o,{name:'list_rooms',description:'列出教室',inputSchema:{type:'object',properties:{floor:{type:'string'}},required:['floor']},effect:'read',status:'existing'}]);
  await edit(root,'fixtures.json',f=>[...f,{tool:'list_rooms',args:{floor:'1'},result:{rooms:['松樹教室']}},{tool:'list_rooms',args:{floor:'2'},result:{rooms:['竹林教室']}}]);
  const missing=async allow=>{
    await edit(root,'cases.json',c=>{Object.assign(byId(c,'t-next-thu').expect,{allow});byId(c,'t-next-thu').expect.answer.include=['竹林教室'];});
    return (await report(root)).findings.filter(f=>f.id==='cases.truth').length;
  };
  assert.equal(await missing([]),1);
  assert.equal(await missing([{op:'list_rooms'}]),0,'no args covers every stored reply of that operation');
  assert.equal(await missing([{op:'list_rooms',args:{floor:'2'}}]),0);
  assert.equal(await missing([{op:'list_rooms',args:{floor:'1'}}]),1,'fixed args cover only their own reply');
});
test('a phrase made of formatting only is rejected, it would match everything',()=>expectFinding('cases.split','error','cases.json',c=>{byId(c,'t-closed').expect.answer={include_any:['**']};}));
test('handoff must be a list of texts',async()=>{
  const hit=await expectFinding('design.tool-fields','error','project.json',c=>{c.handoff='一句話';});
  assert.equal(hit.where,'project.json');
  assert.match(hit.fix,/"handoff": \[/);
});
test('unreadable files become findings, not crashes',async()=>{
  for(const [file,id] of [['tasks.json','tasks.first-single'],['operations.json','design.tool-fields'],['fixtures.json','cases.fixtures'],['cases.json','cases.split'],['designs/B.json','design.tool-fields']]) {
    const root=await example();
    for(const text of ['{oops','{"a":1}','[1]']) {
      await writeFile(join(root,file),text);
      const {findings}=await report(root);
      assert.ok(findings.some(f=>f.id===id&&f.where===file),file+' '+text);
    }
  }
});
test('every check id is known to the catalogue and carries a plain reason',()=>{
  assert.equal(Object.keys(CHECKS).length,18);
  for(const {why,fix} of Object.values(CHECKS)) assert.ok(why&&fix);
});
