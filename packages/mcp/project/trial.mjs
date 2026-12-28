// Runs questions one by one against one compiled design and stores what happened.
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exists,read } from '../../shared.mjs';
import { writeServer } from '../runtime-files.mjs';
import { check } from './checks.mjs';
import { casesHash,compileDesign,designHash,splitOf,toolBytes } from './compile.mjs';
import { grade,summarize } from './grade.mjs';
import { offlineCase } from './offline.mjs';
import { openBudget } from './budget.mjs';
import { createRunner,policy } from './runner.mjs';
import { devDir,devRecords,runnerKey } from './runs.mjs';
import { journal,save } from './store.mjs';

const PARALLEL=3;
const ATTEMPTS=2;
const SECONDS=[10,15];

// Said before a run starts, so nobody takes a long silence for a hang and asks everything again.
export function paceText(requests) {
  const [low,high]=SECONDS.map(s=>Math.ceil(requests/PARALLEL)*s/60),most=Math.ceil(high),least=Math.floor(low);
  const time=high<1?'不到 1 分鐘':least<1?most+' 分鐘以內':least===most?'大約 '+most+' 分鐘':'大約 '+least+' 到 '+most+' 分鐘';
  return '這次要問模型 '+requests+' 次，同時進行 '+PARALLEL+' 題，每題大約 '+SECONDS.join(' 到 ')+' 秒，預估'+time+'。跑完才會顯示結果，中間沒有新訊息是正常的，不要中斷或重跑。';
}

async function mapLimited(items,limit,work) {
  const results=new Array(items.length);
  let next=0;
  const lane=async()=>{
    while(next<items.length) {
      const i=next++;
      results[i]=await work(items[i],i);
    }
  };
  await Promise.all(Array.from({length:Math.min(limit,items.length)},lane));
  return results;
}

async function readLog(file) {
  if(!await exists(file)) return [];
  return (await read(file)).split('\n').filter(Boolean).map(line=>JSON.parse(line));
}

// One attempt: the answer comes from the model, the evidence from the server's own log.
async function attempt(testCase,{runner,design,system,workDir,rotation,budget,name}) {
  const logFile=join(workDir,name+'.jsonl'),started=Date.now();
  budget.take(runner.kind+':'+runner.model);
  let reply={},error=null;
  try {
    reply=await runner.ask({prompt:testCase.prompt,system,workDir,rotation,logFile,serverFile:join(workDir,'server.mjs')});
  } catch(e) { error=e.message; }
  const entries=await readLog(logFile);
  const order=entries.find(e=>e.type==='list')?.order??null;
  if(!error&&!order) error='模型沒有接上這個專案的工具';
  const calls=entries.filter(e=>e.type==='call').map(({tool,arguments:args,backend,ok,error:failure})=>
    ({tool,arguments:args,backend,ok,...(failure?{error:failure}:{})}));
  const graded=grade(testCase,{sent:calls.flatMap(c=>c.backend),answer:reply.text,error},design.operations);
  return {...graded,answer:reply.text??null,calls,order,models:reply.models??[],turns:reply.turns??null,ms:Date.now()-started,...(error?{error}:{})};
}

async function askCase(testCase,context,index) {
  let row={...grade(testCase,{error:'預算用完，沒有問到這題'}),answer:null,calls:[],order:null,models:[],turns:null,ms:0,attempts:0};
  // Retries of earlier questions can use up the budget, so look before every request.
  for(let n=1;n<=ATTEMPTS&&row.status==='unknown'&&context.budget.left()>0;n++) {
    row={...await attempt(testCase,{...context,name:'q'+index+'-'+n}),attempts:n};
  }
  return row;
}

const labelled=(testCase,row)=>({id:testCase.id,family:testCase.family,prompt:testCase.prompt,action:testCase.expect.action,...row});

// `previous` lets an interrupted round continue: only questions without a result are asked again.
export async function runRound({project,design,cases,runner,rotation,budget,previous}) {
  const at=new Date().toISOString();
  const settled=new Map((previous?.rows??[]).filter(r=>r.status!=='unknown').map(r=>[r.id,r]));
  const names=design.tools.map(t=>t.name),offset=rotation%names.length;
  const order=names.slice(offset).concat(names.slice(0,offset));
  if(runner.kind==='none') {
    const rows=[];
    for(const c of cases) rows.push(labelled(c,await offlineCase(design,c)));
    return {rotation,order,at,rows};
  }
  const workDir=await mkdtemp(join(tmpdir(),'mcp-trial-'));
  try {
    await writeServer(workDir,design);
    const context={runner,design,system:policy(project.config),workDir,rotation,budget};
    const rows=await mapLimited(cases,PARALLEL,async(c,i)=>settled.get(c.id)??labelled(c,await askCase(c,context,i)));
    return {rotation,order:rows.find(r=>r.order)?.order??order,at,rows};
  } finally {
    await rm(workDir,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
}

export function newRecord(project,label,split) {
  const {draft}=project.designs.find(d=>d.label===label);
  const design=compileDesign(project,draft);
  const kind=project.config.runner.kind==='none'?'offline':'model';
  return {design,record:{design:label,split,kind,runner:runnerKey(project),designHash:designHash(design),
    casesHash:casesHash(project,split),complete:false,score:null,rounds:[]}};
}

export function rescore(record,design) {
  record.score=summarize(record.rounds.flatMap(r=>r.rows),toolBytes(design));
  return record;
}

export async function requireSound(project,stages) {
  const {findings}=await check(project);
  const errors=findings.filter(f=>f.severity==='error'&&stages.includes(f.stage));
  if(errors.length) throw new Error('先修好 '+errors.length+' 個問題再測。第一個：'+errors[0].message+'（'+errors[0].id+'）。跑 check 可看全部。');
}

export async function trial(project,{design:label,runs=1,limit,budget:override,runner,split='dev',announce=()=>{}}) {
  if(split!=='dev') throw new Error('驗收題只能由 verify 使用，這裡只能跑練習題。先用 freeze 選版，再跑 verify。');
  if(!project.designs.some(d=>d.label===label)) throw new Error('找不到設計 '+(label??'（沒有指定）')+'。用 --design 指定 '+(project.designs.map(d=>d.label).join('、')||'一版，先建立 designs/A.json'));
  if(!project.cases.length) throw new Error('還沒有題庫。先寫好 cases.json 再測。');
  await requireSound(project,['design','cases']);
  const cases=splitOf(project,'dev').slice(0,limit);
  const worker=runner??createRunner(project.config.runner);
  const budget=await openBudget(project,override);
  if(worker.kind!=='none') {
    budget.require(cases.length*runs);
    await worker.preflight();
    announce(paceText(cases.length*runs));
  }
  const {design,record}=newRecord(project,label,'dev');
  const sequence=(await devRecords(project)).filter(r=>r.design===label).length+1;
  const file=join(devDir(project),label+'-'+sequence+'.json');
  for(let i=0;i<runs;i++) {
    record.rounds.push(await runRound({project,design,cases,runner:worker,rotation:i,budget}));
    rescore(record,design);
    record.complete=cases.length===splitOf(project,'dev').length&&i===runs-1;
    await save(file,record);
  }
  await journal(project.root,'trial',{design:label,split:'dev',runs,score:record.score});
  return {record,file,used:budget.used,budget:budget.limit};
}
