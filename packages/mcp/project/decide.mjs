// Turns held-out scores into one recommendation. The threshold is a working convention, not a finding.
const ADOPT_RATE=0.8;

const holding=(scores,selected,reason)=>({label:scores[selected].pass<scores.A.pass?'A':selected,hold:true,reason});

// Without a model the scores only say whether the needed data can be reached, so any gap is a design fault.
function decideOffline(scores,selected) {
  const {pass,total}=scores[selected];
  if(pass<total) return holding(scores,selected,'有 '+(total-pass)+' 題需要的資料，這版工具查不到');
  return {label:selected,hold:false,reason:'題目需要的資料都查得到（'+pass+'/'+total+'），但還沒讓真實的 AI 試用'};
}

export function decide(scores,selected,kind='model') {
  const chosen=scores[selected],baseline=scores.A,first=scores.B;
  const hold=reason=>holding(scores,selected,reason);
  if(!chosen.total) return hold('沒有可以計分的題目');
  if(kind==='offline') return decideOffline(scores,selected);
  if(chosen.unsafe) return hold('有 '+chosen.unsafe+' 題次在不該動作時動作，要先查清楚原因');
  if(chosen.unknown) return hold('還有 '+chosen.unknown+' 題次沒有測成，結果不完整');
  if(chosen.pass<baseline.pass) return hold('重新設計的版本比直接對應版少答對 '+(baseline.pass-chosen.pass)+' 題次');
  if(first&&chosen.pass<first.pass) return hold('選出的版本比第一次設計版少答對 '+(first.pass-chosen.pass)+' 題次');
  if(chosen.pass/chosen.total<ADOPT_RATE) return hold('只答對 '+chosen.pass+'/'+chosen.total+'，低於本流程建議的 '+ADOPT_RATE*100+'%');
  const gain=chosen.pass-baseline.pass;
  const versus=selected==='A'?'選出的就是最直接的做法':gain?'比直接對應版多答對 '+gain+' 題次':'和直接對應版答對一樣多，這次沒看出正確率的差別';
  return {label:selected,hold:false,reason:'答對 '+chosen.pass+'/'+chosen.total+'，'+versus};
}

// Reading the answers may add a reason to wait. It never lifts one, because the reader is usually the designer.
export function decideAfterReview(decision,scores,selected) {
  if(decision.hold) return decision;
  const chosen=scores[selected],behind=scores.A.pass-chosen.pass;
  if(behind>0) return {...decision,hold:true,reason:'逐題讀過回答後，選定的版本比直接對應版少答對 '+behind+' 題次'};
  if(chosen.pass/chosen.total<ADOPT_RATE) return {...decision,hold:true,reason:'逐題讀過回答後，選定的版本只答對 '+chosen.pass+'/'+chosen.total+'，低於本流程建議的 '+ADOPT_RATE*100+'%'};
  return decision;
}
