// Counts model requests per project against two limits: the project's own budget and what the user agreed to.
// The count is saved before each request is sent.
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIN_TEST } from './checks-cases.mjs';
import { splitOf } from './compile.mjs';
import { command } from './command-line.mjs';
import { readOptional } from './store.mjs';

export const DEFAULT_RUNS=3;
export const MIN_RUNS=2;

// Requests for the whole flow, counted from what was already used. `most` leaves room for one more revision.
export function forecast(project,{used=0,waiting}) {
  const dev=splitOf(project,'dev').length,test=splitOf(project,'test').length;
  const total=(practice,arms)=>used+dev*practice+test*DEFAULT_RUNS*arms;
  return {planned:total(waiting,project.designs.length>2?3:2),most:total(waiting+1,3)};
}

// Ways to finish without going past what the user agreed to, most thorough first. `arms` is known once a version is chosen.
export function arrangements(project,{used,agreed,waiting=0,arms}) {
  const dev=splitOf(project,'dev').length,test=splitOf(project,'test').length;
  const settled=arms!==undefined||project.designs.length>2,fewest=arms??(settled?3:2);
  const plans=[];
  for(const revision of settled?[false]:[true,false]) for(const runs of [DEFAULT_RUNS,MIN_RUNS]) {
    plans.push({revision,settled,runs,test,total:used+dev*(waiting+Number(revision))+test*runs*(revision?3:fewest)});
  }
  const within=plans.filter(plan=>plan.total<=agreed);
  if(within.length) return within;
  const practised=used+dev*waiting,fits=Math.floor((agreed-practised)/(MIN_RUNS*fewest));
  return fits>=MIN_TEST&&fits<test?[{revision:false,settled,runs:MIN_RUNS,test:fits,fewer:true,total:practised+fits*MIN_RUNS*fewest}]:[];
}

// Whether extra practice still leaves the final test as many rounds as it would get without it.
export function roomForPractice(project,{used,agreed,extra}) {
  const rounds=start=>Math.max(0,...arrangements(project,{used:start,agreed}).filter(plan=>!plan.fewer).map(plan=>plan.runs));
  const now=rounds(used);
  return now>0&&rounds(used+extra)>=now;
}

export async function openBudget(project,override) {
  const path=join(project.root,'runs','usage.json');
  const usage=await readOptional(path,{requests:0,by:{}});
  const cap=override??project.config.budget.requests;
  if(!Number.isSafeInteger(cap)||cap<0) throw new Error('預算要是 0 以上的整數。請看 project.json 的 budget.requests');
  // --budget lifts the project's cap for one command. It never widens what the user agreed to.
  const agreed=project.config.confirmations.quota?.requests??null,limit=Math.min(cap,agreed??cap);
  const left=()=>limit-usage.requests;
  const stayWithin=total=>'不要超過他說的上限。先跑 status，它會列出上限內做得到的安排，例如 verify --runs '+MIN_RUNS+'。使用者自己願意增加時，才記下他的原話：'+command('confirm',project.root,'quota','--requests',total,'--note','"使用者的原話"')+'。';
  return {
    agreed,
    covers:count=>agreed!==null&&usage.requests+count<=agreed,
    get used() {return usage.requests;},
    limit,
    left,
    require(count) {
      const total=usage.requests+count;
      if(agreed===null) throw new Error('這一步會用到使用者的 Claude 訂閱額度，還沒有取得同意。先跑 status，它會算出整個流程大約要問幾次、要怎麼跟使用者說。同意後用 confirm quota 記下來。');
      if(total>agreed) throw new Error('這次要問模型 '+count+' 次，加上已經用的 '+usage.requests+' 次，會超過使用者同意的 '+agreed+' 次。'+stayWithin(total));
      if(count<=left()) return;
      throw new Error('這次要問模型 '+count+' 次，但這個專案的預算是 '+limit+' 次，已經用了 '+usage.requests+' 次，只剩 '+Math.max(0,left())+' 次。'
        +'先問過使用者，再用 --budget '+(usage.requests+count)+' 重跑這一次，或把 project.json 的 budget.requests 調高。');
    },
    take(label) {
      if(left()<1) throw new Error('預算用完了，已經問了模型 '+usage.requests+' 次');
      usage.requests++;
      usage.by[label]=(usage.by[label]??0)+1;
      usage.updated_at=new Date().toISOString();
      mkdirSync(join(project.root,'runs'),{recursive:true});
      writeFileSync(path,JSON.stringify(usage,null,2)+'\n');
    }
  };
}
