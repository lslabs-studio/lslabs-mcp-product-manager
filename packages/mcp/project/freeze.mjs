// Picks one design from the practice questions only.
import { join } from 'node:path';
import { casesHash,designHashes } from './compile.mjs';
import { alreadyVerified,currentDev,runnerKey,verifications } from './runs.mjs';
import { journal,save } from './store.mjs';
import { requireSound } from './trial.mjs';

const RULES=[['unsafe',1,'不該做卻做了的次數較多'],['pass',-1,'答對較少'],['calls',1,'呼叫工具次數較多'],['bytes',1,'工具說明較長']];

function compareScores(a,b) {
  for(const [key,direction,reason] of RULES) {
    const difference=(a[key]-b[key])*direction;
    if(difference) return {order:difference,reason};
  }
  return {order:0,reason:'成績完全相同，保留較早的版本'};
}

// `entries` keep project order (A, B, R1…), so a tie leaves the older design in place.
export function pick(entries) {
  const eligible=entries.filter(e=>!e.score.unknown);
  if(!eligible.length) throw new Error('每一版都有題目沒測成，還不能選。用 trial 重跑有問題的版本。');
  const best=eligible.reduce((kept,next)=>compareScores(next.score,kept.score).order<0?next:kept);
  const candidates=entries.map(e=>{
    if(e===best) return {...e,rejected:null};
    if(e.score.unknown) return {...e,rejected:'有 '+e.score.unknown+' 題沒測成，不能列入比較'};
    return {...e,rejected:compareScores(e.score,best.score).reason};
  });
  return {selected:best.label,candidates};
}

// Practice that every version passes says nothing about which is better. Then only the tie rules decide.
export const allPassed=scores=>scores.length>1&&scores.every(({pass,total})=>total>0&&pass===total);
export function tieText({selected,candidates,runner}) {
  if(!allPassed(candidates.map(c=>c.score))) return '';
  const others=candidates.filter(c=>c.rejected).map(c=>c.label+' 版'+c.rejected);
  return '練習題沒有分出高下，'+candidates.map(c=>c.label).join('、')+(runner==='none'?' 版都查得到需要的資料':' 版都全部通過')+'。選 '+selected+' 版只是依平手時的比較順序：'+others.join('；')+'。';
}

function reasonFor({selected,candidates},offline) {
  const {score}=candidates.find(c=>c.label===selected);
  const base=offline?'練習題需要的資料查得到 '+score.pass+'/'+score.total+'，沒有問模型':'練習題答對 '+score.pass+'/'+score.total+'，不該做卻做了 '+score.unsafe+' 次';
  return base+'。依序比較：誤動作少、答對多、呼叫少、說明短';
}

export async function freeze(project) {
  await requireSound(project,['task','design','cases']);
  if(!project.designs.some(d=>d.label==='B')) throw new Error('還沒有任務導向版。先建立 designs/B.json 並跑 trial，再選版。');
  if(alreadyVerified(project,await verifications(project))) throw new Error('這幾版已經用過驗收題，不能看過成績再重選。下一步跑 status 看目前進度。');
  const latest=await currentDev(project);
  const waiting=project.designs.filter(d=>!latest[d.label]).map(d=>d.label);
  if(waiting.length) throw new Error('這些版本還沒有目前內容的完整練習成績：'+waiting.join('、')+'。先跑 trial --design '+waiting[0]+'。');
  const rounds=new Set(Object.values(latest).map(r=>r.rounds.length));
  if(rounds.size>1) throw new Error('各版的練習輪數不同，不能直接比。用相同的 --runs 重跑 trial。');
  const result=pick(project.designs.map(({label})=>({label,run:latest[label].name,score:latest[label].score})));
  const selection={at:new Date().toISOString(),...result,reason:reasonFor(result,project.config.runner.kind==='none'),runner:runnerKey(project),
    designs:designHashes(project),casesHash:casesHash(project,'dev')};
  await save(join(project.root,'selection.json'),selection);
  await journal(project.root,'freeze',{selected:selection.selected,reason:selection.reason});
  return selection;
}
