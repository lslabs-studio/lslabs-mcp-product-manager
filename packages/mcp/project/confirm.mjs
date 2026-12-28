import { firstTask } from './checks-tasks.mjs';
import { deliveryState } from './labels.mjs';
import { hash,journal,saveConfig } from './store.mjs';
import { openBudget } from './budget.mjs';
import { requireSound } from './trial.mjs';

async function agreeToQuota(project,requests) {
  if(project.config.runner.kind==='none') throw new Error('這個專案不會問模型（runner.kind 是 none），不需要確認額度。');
  if(!Number.isSafeInteger(requests)||requests<1) throw new Error('請用 --requests 寫出使用者同意的請求總數，從專案開始累計。跑 status 會算好這個數字。');
  const {used}=await openBudget(project);
  if(requests<=used) throw new Error('已經用了 '+used+' 次。--requests 是從專案開始累計的總數，要比這個數字大。');
  // Agreeing to more than the project's own cap would otherwise lead to the same question twice.
  project.config.budget.requests=Math.max(project.config.budget.requests,requests);
}

// Ties an approval to the reviews in the report and the notes for the engineer. Deliveries made before either existed
// count as having none, and without notes the stamp stays what it was, so earlier approvals remain valid.
export function reviewStamp({review,handoff=[]}) {
  const entries=review?.entries??[];
  return hash(handoff.length?{entries,handoff}:entries);
}

export async function confirm(project,what,note,{requests}={}) {
  if(!['task','quota','delivery'].includes(what)) throw new Error('要確認的項目只能是 task（先做哪個任務）、quota（使用訂閱額度）或 delivery（交付內容）。');
  if(!String(note??'').trim()) throw new Error('請用 --note 附上使用者自己說的話。沒有問過使用者就不要確認。');
  const record={at:new Date().toISOString(),note:note.trim()};
  if(what==='task') {
    const task=firstTask(project);
    if(!task) throw new Error('tasks.json 還沒有 decision 為 first 的任務，先寫好再問使用者。');
    await requireSound(project,['task']);
    record.task=task.id;
  } else if(what==='quota') {
    await agreeToQuota(project,requests);
    record.requests=requests;
  } else {
    const {evidence,problems}=await deliveryState(project);
    if(!evidence||problems.length) throw new Error('還沒有可以確認的交付。先跑 deliver，在對話中說明結果後再確認。'+(problems[0]??''));
    record.design=evidence.designHash;
    record.verification=evidence.verification;
    record.reviews=reviewStamp(evidence);
  }
  project.config.confirmations[what]=record;
  await saveConfig(project);
  await journal(project.root,'confirm',{what,...record});
  return record;
}
