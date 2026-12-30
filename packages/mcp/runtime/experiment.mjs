import { isDeepStrictEqual } from 'node:util';
import { execute, validate, Unavailable } from './engine.mjs';

const select=(tool,args)=>Object.fromEntries(Object.keys(tool.inputSchema.properties)
  .filter(k=>Object.hasOwn(args,k)).map(k=>[k,args[k]]));

// A deterministic client expands the list into individual calls for design A.
// In design B the server performs the expansion. Neither path calls a model.
async function byEndpoint(design,args,counter) {
  const w=design.taskTool.workflow;
  const list=design.tools.find(t=>t.name===w.list),detail=design.tools.find(t=>t.name===w.detail);
  const call=async(t,params)=>{
    counter.mcp++;counter.backend++;
    return (await execute(design,t.name,params)).value;
  };
  const response=await call(list,select(list,args));
  const entries=response?.[w.array];
  if (!Array.isArray(entries)||entries.length>25) throw new Error('清單無法完整讀取');
  const rows=[],unknown=[];
  for (const entry of entries) {
    const id=entry[w.id];
    try {
      const result=await call(detail,{...select(detail,args),[w.foreign]:id});
      if ((result??null)===null) throw new Error('缺少資料');
      rows.push([id,result]);
    } catch (e) {
      if (!(e instanceof Unavailable)) throw e;
      unknown.push(id);
    }
  }
  return {rows,unknown};
}
async function byWorkflow(design,args,counter) {
  counter.mcp++;
  const {value,calls}=await execute(design,design.taskTool.name,args);
  counter.backend+=calls.length;
  return {rows:value.items.map(item=>[item.id,item.result]),unknown:value.unknown};
}
async function trial(design,c) {
  const result={id:c.id,mcp:0,backend:0,ok:false};
  try {validate(design.taskTool,c.args);}
  catch(e) {return {...result,ok:c.expect.invalid===true,detail:e.message};}
  if (c.expect.invalid) return {...result,detail:'接受了應拒絕的輸入'};
  try {
    const actual=await (design.variant==='workflow'?byWorkflow:byEndpoint)(design,c.args,result);
    return {...result,actual,ok:isDeepStrictEqual(actual,c.expect)};
  } catch(e) {
    return {...result,detail:e.message};
  }
}
export async function evaluate(design,cases) {
  const rows=[];
  for (const c of cases) rows.push(await trial(design,c));
  const sum=key=>rows.reduce((s,r)=>s+r[key],0);
  return {variant:design.variant,total:rows.length,failed:rows.filter(r=>!r.ok).length,
    mcp:sum('mcp'),backend:sum('backend'),rows};
}
export function partition(cases) {
  const ids=new Set();
  const inputs=new Set();
  const dev=[],test=[];
  for(const c of cases) {
    const key=JSON.stringify(Object.entries(c.args||{}).sort(([a],[b])=>a.localeCompare(b)));
    if (!c.id||ids.has(c.id)||inputs.has(key)) throw new Error('題號或輸入重複，請將相同情境放在同一筆');
    if(!['dev','test'].includes(c.split)||!c.args||!c.expect) throw new Error('缺少 split、args 或 expect');
    ids.add(c.id);inputs.add(key);
    (c.split==='dev'?dev:test).push(c);
  }
  if(!dev.length||!test.length) throw new Error('需分開提供開發與驗收案例');
  return {dev,test};
}
export async function compare(operations,taskTool,fixtures,cases) {
  const {dev,test}=partition(cases);
  const plans=[{variant:'endpoints',tools:operations},{variant:'workflow',tools:[taskTool]}]
    .map(p=>({...p,operations,taskTool,fixtures}));
  const candidates=[];
  for(const plan of plans) candidates.push(await evaluate(plan,dev));
  const [a,b]=candidates;
  // Conservative tie-break. Only use development rows to choose a plan.
  const chooseB=b.failed<a.failed || (b.failed===a.failed && b.backend<=a.backend && b.mcp<a.mcp);
  const design=plans[Number(chooseB)];
  const holdout=await evaluate(design,test);
  const alternative=await evaluate(plans[Number(!chooseB)],test);
  return {design,evaluation:{selected:design.variant,candidates,holdout,alternative}};
}
