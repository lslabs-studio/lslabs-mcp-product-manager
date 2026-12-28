// The single use of the held-out questions. The seal is written before the first question is asked.
import { join } from 'node:path';
import { DEFAULT_RUNS,MIN_RUNS,openBudget } from './budget.mjs';
import { splitOf } from './compile.mjs';
import { decide } from './decide.mjs';
import { createRunner } from './runner.mjs';
import { brokenSeal,currentVerification,nextVerificationDir,readSelection,sealFor,sealMessage,verifications } from './runs.mjs';
import { journal,save } from './store.mjs';
import { newRecord,paceText,requireSound,rescore,runRound } from './trial.mjs';

const needsWork=round=>!round||round.rows.some(r=>r.status==='unknown');

// Refuses anything that would let earlier results influence this one. Returns a run to resume, if any.
async function openRun(project) {
  await requireSound(project,['task','design','cases']);
  const known=await verifications(project),broken=brokenSeal(project,known);
  if(broken) throw new Error(sealMessage(broken));
  const {selection,current}=await readSelection(project);
  if(!selection) throw new Error('還沒選版。先跑 freeze，選好之後才能用驗收題。');
  if(!current) throw new Error('選版之後，設計、練習題或測試方式又改過。先重跑 trial 和 freeze。');
  const earlier=currentVerification(project,known,selection.selected);
  if(earlier?.summary&&!earlier.summary.unfinished) throw new Error('這個版本已經驗收完了（'+earlier.id+'），不能重抽成績。下一步跑 deliver。');
  return {selected:selection.selected,earlier,dir:earlier?.dir??nextVerificationDir(project,known)};
}

export const armsFor=selected=>['A','B',selected].filter((label,i,all)=>all.indexOf(label)===i);
const missingAnswers=(round,total)=>round?round.rows.filter(r=>r.status==='unknown').length:total;

// How many questions still have to be asked. `earlier` is an interrupted run to continue.
export function openQuestions(project,selected,earlier,runs=DEFAULT_RUNS) {
  const total=splitOf(project,'test').length,rounds=Array.from({length:earlier?.seal.runs??runs},(_,i)=>i);
  return armsFor(selected).flatMap(label=>rounds.map(i=>missingAnswers(earlier?.records[label]?.rounds[i],total))).reduce((sum,n)=>sum+n,0);
}

export async function verify(project,{runs=DEFAULT_RUNS,budget:override,runner,announce=()=>{}}={}) {
  const {selected,earlier,dir}=await openRun(project);
  const worker=runner??createRunner(project.config.runner),offline=worker.kind==='none';
  const rounds=offline?1:earlier?.seal.runs??runs;
  if(!offline&&!earlier&&runs<MIN_RUNS) throw new Error('驗收每題至少要跑 '+MIN_RUNS+' 輪。只跑一輪，看不出答對答錯是不是碰巧。額度不夠時跑 status，看上限內做得到的安排。');
  const arms=armsFor(selected);
  const cases=splitOf(project,'test'),budget=await openBudget(project,override);
  const work=Object.fromEntries(arms.map(label=>{
    const {design,record}=newRecord(project,label,'test');
    return [label,{design,record:earlier?.records[label]??record}];
  }));
  if(!offline) {
    const questions=openQuestions(project,selected,earlier,runs);
    budget.require(questions);
    await worker.preflight();
    announce(paceText(questions));
  }
  if(!earlier) await save(join(dir,'seal.json'),{...sealFor(project,selected),runs:rounds,at:new Date().toISOString()});
  for(let i=0;i<rounds;i++) {
    // Later rounds start with a different design so no version always runs first.
    for(const label of arms.slice(i%arms.length).concat(arms.slice(0,i%arms.length))) {
      const {design,record}=work[label];
      if(!needsWork(record.rounds[i])) continue;
      record.rounds[i]=await runRound({project,design,cases,runner:worker,rotation:i,budget,previous:record.rounds[i]});
      rescore(record,design);
      record.complete=record.rounds.length===rounds;
      await save(join(dir,label+'.json'),record);
    }
  }
  const scores=Object.fromEntries(arms.map(label=>[label,work[label].record.score]));
  const summary={at:new Date().toISOString(),kind:offline?'offline':'model',selected,arms,runs:rounds,cases:cases.length,
    scores,unfinished:arms.reduce((sum,label)=>sum+scores[label].unknown,0),decision:decide(scores,selected,offline?'offline':'model')};
  await save(join(dir,'summary.json'),summary);
  await journal(project.root,'verify',{selected:summary.selected,scores,decision:summary.decision});
  return {...summary,dir,used:budget.used,budget:budget.limit};
}
