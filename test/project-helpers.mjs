// Shared by the project tests. No network, no model: the fake runner drives the real stdio server.
import {after} from 'node:test';
import { cp,mkdtemp,readFile,rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProject } from '../packages/mcp/project/store.mjs';
import { compileDesign } from '../packages/mcp/project/compile.mjs';
import { offlineCase } from '../packages/mcp/project/offline.mjs';
import { review } from '../packages/mcp/project/reviews.mjs';
import { withServer } from '../packages/mcp/research/wire.mjs';

export const PACK=fileURLToPath(new URL('../',import.meta.url));
export const EXAMPLE=join(PACK,'examples','yoga-studio');
export const LESSON_FIXTURES=fileURLToPath(new URL('./fixtures/lessons/',import.meta.url));
const folders=[];
after(async()=>{
  for(const folder of folders) await rm(folder,{recursive:true,force:true,maxRetries:3});
});
export async function temporary() {
  const folder=await mkdtemp(join(tmpdir(),'mcp 專案 '));
  folders.push(folder);
  return folder;
}

export const readJson=async (...parts)=>JSON.parse(await readFile(join(...parts),'utf8'));
export const writeJson=(value,...parts)=>writeFile(join(...parts),JSON.stringify(value,null,2));
export async function edit(root,file,change) {
  const value=await readJson(root,file);
  await writeJson(change(value)??value,root,file);
}

export async function example({runner='none',budget=500}={}) {
  const root=join(await temporary(),'瑜伽 教室');
  await cp(EXAMPLE,root,{recursive:true});
  await edit(root,'project.json',config=>{config.runner.kind=runner;config.budget.requests=budget;
    if(runner!=='none') config.confirmations.quota={at:'2026-12-26T00:00:00.000Z',note:'可以',requests:10000};});
  return root;
}

// Answers every question correctly by default. `override(case, info)` may change one reply or throw.
export function fakeRunner(root,override=()=>undefined) {
  const asked=[];
  return {
    kind:'claude',model:'haiku',asked,
    preflight:async()=>{asked.preflight=true;},
    async ask({prompt,system,serverFile,logFile,rotation}) {
      const project=await loadProject(root),testCase=project.cases.find(c=>c.prompt===prompt);
      const design=await readJson(dirname(serverFile),'design.json');
      asked.push({id:testCase.id,rotation,system,tools:design.tools.map(t=>t.name)});
      const change=await override(testCase,{rotation,design,attempt:asked.filter(a=>a.id===testCase.id).length})??{};
      const planned=change.calls??(await offlineCase(design,testCase)).calls;
      await withServer(dirname(serverFile),null,async (_tools,call)=>{
        for(const {tool,arguments:args} of planned) await call({name:tool,arguments:args});
      },{rotate:rotation,log:logFile});
      const {include=[],include_any:any=[]}=testCase.expect.answer;
      return {text:change.answer??[...include,any[0]].filter(Boolean).join('、'),models:[{name:'fake',input:1,output:1}],turns:1+planned.length};
    }
  };
}

// Registers the same verdict for every failed answer of the first verification.
export async function reviewFailures(root,verdict='confirmed') {
  const {arms}=await readJson(root,'runs','test','v1','summary.json');
  for(const design of arms) {
    const {rounds}=await readJson(root,'runs','test','v1',design+'.json');
    for(const [i,{rows}] of rounds.entries()) for(const row of rows.filter(r=>r.status==='fail')) {
      await review(await loadProject(root),{design,case:row.id,round:i+1,verdict,note:'讀過了'});
    }
  }
}

export const compiled=async (root,label)=>{
  const project=await loadProject(root);
  return compileDesign(project,project.designs.find(d=>d.label===label).draft);
};
