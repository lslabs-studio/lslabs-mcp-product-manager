import { backendOf,operationProblems,toolBytes,tryCompile } from './compile.mjs';
import { stable } from './store.mjs';

// Practical limits for one task, not measured thresholds. They only warn.
const MAX_TOOLS=10;
const MAX_BYTES=8000;

const bindingOf=tool=>stable(tool.operation??[tool.workflow?.list,tool.workflow?.detail]);
const blank=value=>!String(value??'').trim();

function fieldChanges(before,after) {
  const changes=[];
  for(const key of ['name','description','operation','workflow']) {
    if(stable(before[key]??null)!==stable(after[key]??null)) changes.push(after.name+' 的 '+key);
  }
  const params=new Set([...Object.keys(before.params??{}),...Object.keys(after.params??{})]);
  for(const key of params) if(before.params?.[key]!==after.params?.[key]) changes.push(after.name+' 的參數說明 '+key);
  return changes;
}

// Folding the endpoints a merged tool covers into that tool is one idea, not several changes.
function isMerge(removed,added) {
  if(added.length!==1||!added[0].workflow||!removed.length) return false;
  const {list,detail}=added[0].workflow;
  return removed.every(tool=>[list,detail].includes(tool.operation));
}

export function changesBetween(parent,child) {
  const rest=[...parent.tools],added=[],changes=[];
  const take=test=>{
    const i=rest.findIndex(test);
    return i<0?null:rest.splice(i,1)[0];
  };
  const unmatched=child.tools.filter(tool=>{
    const before=take(t=>t.name===tool.name);
    if(before) changes.push(...fieldChanges(before,tool));
    return !before;
  });
  for(const tool of unmatched) {
    const before=take(t=>bindingOf(t)===bindingOf(tool));
    if(before) changes.push(...fieldChanges(before,tool));
    else added.push(tool);
  }
  if(isMerge(rest,added)) return [...changes,'合併成 '+added[0].name];
  return [...changes,...added.map(t=>'新增 '+t.name),...rest.map(t=>'移除 '+t.name)];
}

function revisionProblem(project,{label,draft}) {
  const parent=project.designs.find(d=>d.label===draft.parent);
  if(!parent||parent.label===label) return '沒有指出是從哪一版改的，parent 要填現有的版本';
  if(blank(draft.change)) return '沒寫改了什麼，請填 change';
  const changes=changesBetween(parent.draft,draft);
  if(!changes.length) return '和 '+parent.label+' 版沒有差別';
  return changes.length>1?'一次改了 '+changes.length+' 個地方：'+changes.join('、'):null;
}

function baselineChecks(project,add) {
  const baseline=project.designs.find(d=>d.label==='A');
  if(!baseline) return add('design.baseline-present','error','designs/','還沒有直接對應版 designs/A.json');
  const {tools}=baseline.draft;
  if(tools.some(t=>t.workflow)) add('design.baseline-present','error',baseline.file,'A 版是對照用的，不能放合併過的工具');
  const wrapped=tools.map(t=>t.operation).filter(Boolean);
  if(new Set(wrapped).size!==wrapped.length) add('design.baseline-present','error',baseline.file,'A 版裡同一個操作包了兩次');
  const needed=new Set(project.cases.flatMap(backendOf).map(call=>call.op));
  const missing=[...needed].filter(name=>project.operations.some(op=>op.name===name&&op.effect==='read')&&!wrapped.includes(name));
  if(missing.length) add('design.baseline-present','warn',baseline.file,'題庫會用到、A 版卻沒有開放的操作：'+missing.join('、'));
}

function sizeChecks(design,file,add) {
  const bytes=toolBytes(design);
  if(design.tools.length>MAX_TOOLS) add('design.size','warn',file,'有 '+design.tools.length+' 個工具，一個任務通常用不到這麼多');
  if(bytes>MAX_BYTES) add('design.size','warn',file,'工具說明共 '+bytes+' 位元組，偏長');
}

export function designChecks(project) {
  const found=[],add=(id,severity,where,message,fix)=>{found.push({id,severity,where,message,fix});};
  const names=project.operations.map(op=>op.name);
  if(new Set(names).size!==names.length) add('design.tool-fields','error','operations.json','有兩個操作同名');
  for(const op of project.operations) {
    for(const {message,fix} of operationProblems(op)) add('design.tool-fields','error','operations.json',(op.name??'（未命名）')+'：'+message,fix);
  }
  if(!project.designs.length) return found;
  baselineChecks(project,add);
  for(const {label,file,draft} of project.designs) {
    const writes=draft.tools.filter(t=>[t.operation,t.workflow?.list,t.workflow?.detail]
      .some(name=>project.operations.some(op=>op.name===name&&op.effect==='write')));
    for(const tool of writes) add('design.readonly','error',file,(tool.name??'（未命名）')+' 會改到資料');
    const {design,error}=tryCompile(project,draft);
    if(design) sizeChecks(design,file,add);
    else if(!writes.length) add('design.tool-fields','error',file,error);
    if(blank(draft.hypothesis)) add('design.tool-fields','warn',file,'沒寫 hypothesis，請用一句話說這版為什麼會比較好');
    const problem=label.startsWith('R')?revisionProblem(project,{label,draft}):null;
    if(problem) add('design.one-change','error',file,problem);
  }
  return found;
}
