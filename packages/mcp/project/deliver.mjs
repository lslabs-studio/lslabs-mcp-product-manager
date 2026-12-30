// Assembles delivery/: a plain-language report for the owner and a runnable server for the engineer.
import { mkdtemp,rename } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { join } from 'node:path';
import { exists,put,read } from '../../shared.mjs';
import { publicTool } from '../runtime/engine.mjs';
import { allowedAddress } from '../runtime/http.mjs';
import { withServer } from '../research/wire.mjs';
import { writeServer } from '../runtime-files.mjs';
import { firstTask } from './checks-tasks.mjs';
import { casesHash,compileDesign,designHash,operationsOf,splitOf } from './compile.mjs';
import { deferredText,labelsFor } from './labels.mjs';
import { offlineCase } from './offline.mjs';
import { page } from './report.mjs';
import { conclusionLines } from './review-text.mjs';
import { reviewOf } from './reviews.mjs';
import { currentVerification,readSelection,verifications } from './runs.mjs';
import { journal,readOptional } from './store.mjs';

async function checksFor(design,cases) {
  const checks=[];
  for(const c of cases.filter(c=>c.expect.action==='call')) {
    const {calls}=await offlineCase(design,c);
    for(const call of calls) checks.push({id:c.id,params:{name:call.tool,arguments:call.arguments}});
  }
  return checks;
}

// The expected replies are read back from the delivered server itself, over stdio.
const recordReplies=(dir,checks)=>withServer(dir,null,async (_tools,call)=>{
  const recorded=[];
  for(const check of checks) {
    const {result,error}=await call(check.params);
    if(error) throw new Error('交付的伺服器沒有正常回應。'+error.message);
    if(result.isError) {recorded.push({...check,expected:{error:result.content[0].text}});continue;}
    const data=Object.fromEntries(Object.entries(result.structuredContent).filter(([key])=>key!=='mode'));
    recorded.push({...check,expected:{data}});
  }
  return recorded;
});

const trimmed=text=>String(text??'').trim().replace(/[。.]+$/,'');
// What each part of a reply means, for the person who has to build the real lookup.
const returnLines=op=>(op.returns??[]).map(r=>'`'+r.field+'`'+(r.type?'（'+r.type+'）':'')+'　'+trimmed(r.meaning));
const usedBy=(project,design)=>project.operations.filter(op=>operationsOf(design).includes(op.name));

// Hosts that only answer on the engineer's own machine or network.
function isLocalServer(url) {
  const host=new URL(url).hostname.replace(/^\[|\]$/g,'');
  if(isIPv4(host)) return !allowedAddress(host);
  return !/[.:]/.test(host)||/\.(localhost|local|internal|lan)$/.test(host)||/^(::1?$|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/.test(host);
}

const serverUrl=server=>String(server?.url??'').replace(/\{([^}]+)\}/g,(whole,key)=>server.variables?.[key]?.default??whole);

// Relative addresses and unfilled templates say nothing about where the system runs, so they are left out.
export function onlyLocal(document) {
  const urls=(Array.isArray(document?.servers)?document.servers:[]).map(serverUrl).filter(url=>/^https?:/i.test(url)&&!url.includes('{')&&URL.canParse(url));
  return urls.length>0&&urls.every(isLocalServer);
}

// What the owner said and the document shows about the real system. The engineer reads this first.
async function engineerNotes(project) {
  const document=await readOptional(join(project.root,'sources','openapi.json'));
  return [...project.config.handoff,...(onlyLocal(document)?['文件裡的網址是本機位址，要先部署到 AI 連得到的地方。']:[])];
}
const notesSection=notes=>notes.length?['## 先知道這些事','',...notes.map(text=>'- '+text.trim()),'']:[];

const inputLine=op=>'- 輸入：'+(Object.entries(op.inputSchema.properties).map(([k,p])=>k+'（'+p.type+'，'+(p.description??'')+'）').join('、')||'無');
const meaningLines=(op,missing)=>op.returns?.length?['- 回傳內容的意思：',...returnLines(op).map(line=>'  - '+line)]:['- 回傳內容的意思：'+missing];
const fieldsOf=op=>(op.responseFields??[]).map(f=>f.key).join('、');

function existingLines(op) {
  return ['### '+op.name,'',trimmed(op.description)+'。','',inputLine(op),
    ...(fieldsOf(op)?['- 工具需要的欄位：'+fieldsOf(op)]:[]),...(op.path?['- 路徑：'+op.path]:[]),
    ...meaningLines(op,'沒有另外寫，以現有系統的文件為準'),''];
}

const plannedLines=op=>['### '+op.name,'',trimmed(op.description)+'。目前只有模擬資料，要做出真正的查詢。','',inputLine(op),
  '- 一定要回傳：'+(fieldsOf(op)||'請對照 server/design.json 裡的 fixtures'),
  ...meaningLines(op,'還沒有寫，請對照 server/design.json 裡的 fixtures 向設計的一方確認'),
  '- 路徑：'+(op.path??'尚未決定，做好後填進 operations.json 的 path'),
  '- 「沒有資料」和「沒查成」要用不同方式回傳，並寫明各自的意思。逾時、連不上、權限不足都算沒查成，要回錯誤。上面的說明若已經寫了空清單代表什麼，以它為準。',''];

function connectSteps(planned) {
  const steps=[...(planned.length?['把 operations.json 裡 '+planned.map(op=>op.name).join('、')+' 的 status 改成 existing 並填好 path。']:[]),
    '公開免登入的查詢可以把 backend.mode 改成 live-readonly，用 capture 取得真實資料。需要登入的系統，請在自己的伺服器裡處理權限，這份交付沒有登入功能。',
    '換一批新的驗收題，重新跑 trial、freeze、verify。'];
  return steps.map((text,i)=>(i+1)+'. '+text);
}

function nextSteps(project,labels,design,notes=[]) {
  const operations=usedBy(project,design);
  const planned=operations.filter(op=>op.status==='planned'),ready=operations.filter(op=>op.status==='existing');
  const lines=['# 給工程師的下一步','',...notesSection(notes),'## 後端要補什麼','',
    ...(planned.length?planned.flatMap(plannedLines):['這版工具用到的後端查詢都已經存在，不用另外做。','']),
    ...(ready.length?['## 已經有的查詢','','接上之前，請核對真實系統的回傳和下面寫的一致。','',...ready.flatMap(existingLines)]:[])];
  const later=project.tasks.filter(t=>t.decision==='later');
  if(later.length) lines.push('## 之後才開放','',...later.map(deferredText).map(({title,reason})=>'- '+title+'　'+reason),'');
  lines.push('## 還沒驗證','',...labels.unverified.map(text=>'- '+text),'',
    '## 接上真實系統之後','',...connectSteps(planned));
  return lines.join('\n')+'\n';
}

function readme(project,evidence,design,conclusion,notes) {
  const {decision,labels,checks}=evidence,live=project.config.backend.mode==='live-readonly';
  const described=usedBy(project,design).filter(op=>op.returns?.length);
  return ['# '+(project.config.product.name||'產品')+' · 給 AI 用的查詢工具','',
    '**'+(decision.hold?'先不要正式開放':'可以交給工程師串接')+'**　'+conclusion.join('')+'先看 [報告](index.html)，工程師再看 [下一步](next-steps.md)。','',
    labels.modelText,labels.dataText,'',...notesSection(notes),
    '## 在這個資料夾試跑','','需要 Node.js 22 以上，不必安裝其他東西，也不用金鑰。','',
    '    node verify.mjs','    node verify.mjs --config',...(live?['    node verify.mjs --live','    node verify.mjs --config --live']:[]),'',
    '第一行重放 '+checks+' 筆驗收查詢，確認伺服器完整。第二行印出這台電腦的連線設定，貼進支援 mcpServers 的 AI 客戶端後重新連線。'
      +(live?'加上 --live 會改查公開網址，資料更新時可能和存下來的不同。':'目前只會回傳模擬資料，不能給真實客人使用。'),'',
    ...(described.length?['## 回傳內容的意思','',...described.flatMap(op=>['**'+op.name+'**','',...returnLines(op).map(line=>'- '+line),''])]:[]),
    '## 檔案','','| 檔案 | 內容 |','|---|---|','| index.html | 給產品負責人的報告 |','| next-steps.md | 給工程師的待辦 |','| tools.json | 工具名稱、說明與參數 |',
    '| server/ | 可用 stdio 啟動的伺服器 |','| evidence.json | 每一題的回答、查詢紀錄與評分 |','| checks.json | verify.mjs 使用的查詢與預期回傳 |','| mcp-config.example.json | 連線設定範本，路徑要換成自己的 |',''].join('\n');
}

export async function deliver(project) {
  if(!project.config.confirmations.task) throw new Error('使用者還沒有同意先做哪個任務。先問過使用者，再跑 confirm task。');
  const {selection,current}=await readSelection(project);
  if(!selection||!current) throw new Error('還沒有對應目前內容的選版結果。先跑 status 看下一步。');
  const verified=currentVerification(project,await verifications(project),selection.selected);
  if(!verified?.summary) throw new Error('還沒有驗收結果。先跑 verify。');
  const target=join(project.root,'delivery');
  if(await exists(target)) throw new Error('delivery 資料夾已經存在，不會覆寫。要重新產生，先把它改名成 delivery-old 再跑一次。');

  const {summary}=verified,{label}=summary.decision;
  const {entries,broken,assessment,decision}=await reviewOf(project,verified);
  if(broken.length) throw new Error('複核紀錄 runs/test/'+verified.id+'/reviews.jsonl 第 '+broken.join('、')+' 行讀不出來，先修好再交付。');
  const conclusion=conclusionLines({summary,decision,assessment}),{changed,reviewers,pending,scores}=assessment;
  const design=compileDesign(project,project.designs.find(d=>d.label===label).draft);
  const labels=labelsFor(project,label,summary.kind),task=firstTask(project),notes=await engineerNotes(project);
  // Built beside the target and renamed at the end, so a failure never leaves half a delivery.
  const folder=await mkdtemp(join(project.root,'.delivery-'));
  const dir=join(folder,'server'),live=project.config.backend.mode==='live-readonly';
  await writeServer(dir,design);
  const checks=await recordReplies(dir,await checksFor(design,splitOf(project,'test')));
  const evidence={at:new Date().toISOString(),product:project.config.product,today:project.config.today,task,deferred:project.tasks.filter(t=>t!==task),
    design:label,designHash:designHash(design),selected:summary.selected,decision,automaticDecision:summary.decision,kind:summary.kind,verification:verified.id,testHash:casesHash(project,'test'),labels,handoff:project.config.handoff,
    review:{entries,scores,reviewers,pending:pending.length,changed:changed.map(r=>({design:r.design,case:r.id,round:r.round,from:r.status,to:r.reviewed}))},
    scores:summary.scores,runs:summary.runs,cases:splitOf(project,'test'),selection,records:verified.records,
    designs:project.designs.map(d=>({label:d.label,...d.draft})),checks:checks.length};
  await put(join(folder,'evidence.json'),evidence);
  await put(join(folder,'tools.json'),{tools:design.tools.map(publicTool)});
  await put(join(folder,'checks.json'),{base:live?project.config.backend.base:null,checks});
  await put(join(folder,'verify.mjs'),await read(new URL('../research/delivery-verify.mjs',import.meta.url)));
  await put(join(folder,'wire.mjs'),await read(new URL('../research/wire.mjs',import.meta.url)));
  await put(join(folder,'mcp-config.example.json'),{mcpServers:{product:{command:'node',args:['/換成實際路徑/delivery/server/server.mjs',...(live?['--base',project.config.backend.base]:[])]}}});
  await put(join(folder,'next-steps.md'),nextSteps(project,labels,design,notes));
  await put(join(folder,'README.md'),readme(project,evidence,design,conclusion,notes));
  await put(join(folder,'index.html'),page({...evidence,tools:design.tools,assessment,conclusion}));
  await rename(folder,target);
  await journal(project.root,'deliver',{design:label,hold:decision.hold});
  return {target,label,decision,conclusion,labels,checks:checks.length};
}
