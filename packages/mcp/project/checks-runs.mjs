import { DEFAULT_RUNS } from './budget.mjs';
import { deliveryState } from './labels.mjs';
import { brokenSeal,sealMessage,verifications } from './runs.mjs';

function rotationProblem(record) {
  const orders=new Set(record.rounds.map(r=>r.order.join(' ')));
  const tools=record.rounds[0]?.order.length??0;
  if(record.kind!=='model'||tools<2||!record.complete||record.rounds.length<2) return null;
  const expected=Math.min(tools,record.rounds.length);
  return orders.size<expected?{severity:'error',message:record.design+' 版驗收的工具順序沒有輪換'}:null;
}

// Verification cannot be redrawn, so this asks for honesty in the report, not for another run.
function fewRounds({id,seal,records}) {
  if(!seal||seal.runs>=DEFAULT_RUNS||!Object.values(records).some(r=>r.kind==='model')) return null;
  return {id:'trial.rotation',severity:'warn',where:'runs/test/'+id,message:'驗收 '+id+' 每題只跑 '+seal.runs+' 輪，少於預設的 '+DEFAULT_RUNS+' 輪'+(seal.runs<2?'，也沒有換過工具順序':''),
    why:'同一題重問，AI 有時答對有時答錯。輪數越少，成績越容易受運氣影響。',fix:'驗收不能重抽。照實交付，並告訴使用者輪數較少。報告會自動註明。'};
}

export async function runChecks(project) {
  const found=[],known=await verifications(project),latest=known.at(-1);
  for(const record of Object.values(latest?.records??{})) {
    const problem=rotationProblem(record);
    if(problem) found.push({id:'trial.rotation',where:'runs/test/'+latest.id+'/'+record.design+'.json',...problem});
  }
  const few=latest?fewRounds(latest):null;
  if(few) found.push(few);
  const broken=brokenSeal(project,known);
  if(broken) found.push({id:'trial.sealed',severity:'error',where:'cases.json',message:sealMessage(broken)});
  const delivery=await deliveryState(project);
  // Rebuilding the delivery is refused until the seal is dealt with, so do not suggest it first.
  const fix=broken?'先處理 trial.sealed。內容改回去的話，這份交付就仍然有效；換新題重新驗收後，再把舊的 delivery 改名並重跑 deliver。':undefined;
  for(const message of delivery.problems) found.push({id:'deliver.labels',severity:'error',where:'delivery/',message,fix});
  return found;
}
