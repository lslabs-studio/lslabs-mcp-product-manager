const RISKS=['read','write','money','personal-data'];
const DECISIONS=['first','later','never'];
const blank=value=>!String(value??'').trim();
const nameOf=task=>'「'+(task.title||task.id||'未命名任務')+'」';

export const firstTask=project=>project.tasks.find(t=>t.decision==='first');

export function taskChecks({tasks}) {
  if(!tasks.length) return [];
  const found=[],add=(id,severity,message)=>found.push({id,severity,where:'tasks.json',message});
  const first=tasks.filter(t=>t.decision==='first');
  if(first.length!==1) add('tasks.first-single','error','要恰好一個先做的任務，現在有 '+first.length+' 個');
  const ids=tasks.map(t=>t.id);
  if(ids.some(blank)||new Set(ids).size!==ids.length) add('tasks.first-single','error','每個任務都要有不重複的 id');
  for(const task of tasks) {
    if(blank(task.title)) add('tasks.first-single','error',nameOf(task)+' 缺少 title，請用客人會說的話');
    if(!DECISIONS.includes(task.decision)) add('tasks.first-single','error',nameOf(task)+' 的 decision 要是 '+DECISIONS.join('、')+' 其中之一');
    if(!RISKS.includes(task.risk)) add('tasks.first-readonly','error',nameOf(task)+' 的 risk 要是 '+RISKS.join('、')+' 其中之一');
    if(['later','never'].includes(task.decision)&&blank(task.reason)) add('tasks.deferred-reasons','error',nameOf(task)+' 沒寫現在不做的原因');
  }
  for(const task of first) {
    for(const key of ['outcome','verifiable']) if(blank(task[key])) add('tasks.first-single','error',nameOf(task)+' 缺少 '+key);
    if(RISKS.includes(task.risk)&&task.risk!=='read') add('tasks.first-readonly','error',nameOf(task)+' 的風險是 '+task.risk+'，不能當第一個開放的任務');
  }
  return found;
}
