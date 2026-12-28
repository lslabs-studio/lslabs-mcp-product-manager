// Readings of single answers after verification. They sit beside the scores and never change them.
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { exists,read } from '../../shared.mjs';
import { decideAfterReview } from './decide.mjs';
import { currentVerification,readSelection,verifications } from './runs.mjs';
import { journal } from './store.mjs';

const VERDICTS=['confirmed','misjudged'];
const DEFAULT_REVIEWER='設計者（AI）';
const OPPOSITE={pass:'fail',fail:'pass'};

const fileOf=(project,id)=>join(project.root,'runs','test',id,'reviews.jsonl');
const keyOf=entry=>JSON.stringify([entry.design,entry.case,entry.round]);
export const rowsOf=(records,label)=>records[label].rounds.flatMap((round,i)=>round.rows.map(row=>({...row,design:label,round:i+1})));
const isFinished=v=>Boolean(v?.summary)&&!v.summary.unfinished&&v.summary.kind==='model';

// `broken` lists line numbers that cannot be read, so that status can say so instead of stopping.
export async function readReviews(project,id) {
  const file=fileOf(project,id),entries=[],broken=[];
  if(!await exists(file)) return {entries,broken};
  for(const [i,line] of (await read(file)).split('\n').entries()) {
    if(!line.trim()) continue;
    try { entries.push(JSON.parse(line)); }
    catch(e) {
      if(!(e instanceof SyntaxError)) throw e;
      broken.push(i+1);
    }
  }
  return {entries,broken};
}

// The last entry for a question counts. Earlier ones stay in the file as history.
function assess({records,summary},entries) {
  const latest=new Map(entries.map(entry=>[keyOf(entry),entry]));
  const rows=summary.arms.flatMap(label=>rowsOf(records,label)).map(row=>{
    const review=latest.get(keyOf({...row,case:row.id}))??null;
    return {...row,review,reviewed:review?.verdict==='misjudged'?OPPOSITE[row.status]:row.status};
  });
  const count=(label,status)=>rows.filter(r=>r.design===label&&r.reviewed===status).length;
  return {rows,
    pending:summary.kind==='model'?rows.filter(r=>r.status==='fail'&&!r.review):[],
    changed:rows.filter(r=>r.reviewed!==r.status),
    reviewers:[...new Set(rows.flatMap(r=>r.review?[r.review.by]:[]))],
    scores:Object.fromEntries(summary.arms.map(label=>[label,{...summary.scores[label],pass:count(label,'pass'),fail:count(label,'fail')}]))};
}

export async function reviewOf(project,verified) {
  const {entries,broken}=await readReviews(project,verified.id),assessment=assess(verified,entries);
  const {decision,selected}=verified.summary;
  return {entries,broken,assessment,decision:assessment.changed.length?decideAfterReview(decision,assessment.scores,selected):decision};
}

// Reviews the run that belongs to the current content, or the latest finished one if the content has moved on.
async function finishedRun(project) {
  const known=await verifications(project),{selection}=await readSelection(project);
  const current=selection?currentVerification(project,known,selection.selected):null;
  const run=isFinished(current)?current:known.findLast(isFinished);
  if(!run) throw new Error('還沒有完成的真實模型驗收，沒有回答可以複核。先跑 status 看下一步。');
  return run;
}

export async function review(project,{design,case:id,round,verdict,note,by}) {
  if(!VERDICTS.includes(verdict)) throw new Error('--verdict 要是 confirmed（原判定正確）或 misjudged（原判定錯了）。');
  if(!String(note??'').trim()) throw new Error('請用 --note 寫下讀完這題回答之後的理由。');
  const run=await finishedRun(project);
  if(!run.summary.arms.includes(design)) throw new Error('驗收 '+run.id+' 沒有 '+(design??'（沒有指定）')+' 版。--design 可以是 '+run.summary.arms.join('、')+'。');
  const row=rowsOf(run.records,design).find(r=>r.id===id&&r.round===round);
  if(!row) throw new Error('驗收 '+run.id+' 的 '+design+' 版沒有題目 '+(id??'（沒有指定）')+' 第 '+(round??'（沒有指定）')+' 輪。輪數是 1 到 '+run.summary.runs+'。');
  const {broken}=await readReviews(project,run.id);
  if(broken.length) throw new Error('複核紀錄第 '+broken.join('、')+' 行讀不出來，先修好再登記。'+fileOf(project,run.id));
  const entry={at:new Date().toISOString(),verification:run.id,design,case:id,round,original:row.status,reasons:row.reasons.map(r=>r.text),
    verdict,note:note.trim(),by:String(by??'').trim()||DEFAULT_REVIEWER};
  await appendFile(fileOf(project,run.id),JSON.stringify(entry)+'\n');
  await journal(project.root,'review',{verification:run.id,design,case:id,round,verdict});
  const {assessment}=await reviewOf(project,run);
  return {entry,row,file:fileOf(project,run.id),pending:assessment.pending.length};
}
