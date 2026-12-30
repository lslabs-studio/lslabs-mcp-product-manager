import { isDeepStrictEqual } from 'node:util';
import { endpoint,loadPublic,serviceRead } from './http.mjs';
import { datedQuote } from './quote.mjs';

function valid(s,x) {
  if (s.type==='integer'? !Number.isSafeInteger(x):typeof x!==s.type) return false;
  if (s.enum && !s.enum.includes(x)) return false;
  if (typeof x==='number') return Number.isFinite(x)&&!(x<s.minimum||x>s.maximum);
  if (typeof x!=='string') return true;
  if (!x.trim() || x.length>8192 || [...x].length<s.minLength || [...x].length>s.maxLength) return false;
  if (s.format==='date') {
    const d=new Date(x+'T00:00:00Z');
    return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===x;
  }
  return s.format!=='time'||/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
}
export function validate(tool,args) {
  if (!args||typeof args!=='object'||Array.isArray(args)) throw new Error('工具參數應為物件');
  const {properties,required=[]}=tool.inputSchema;
  for(const k of required) if(!Object.hasOwn(args,k)) throw new Error('缺少必要參數 '+k);
  for(const [k,v] of Object.entries(args)) {
    if(!Object.hasOwn(properties,k)||!valid(properties[k],v)) throw new Error('參數不符 '+k);
  }
}
const subset=(args,tool)=>Object.fromEntries(Object.entries(args).filter(([k])=>Object.hasOwn(tool.inputSchema.properties,k)));

export class Unavailable extends Error {}
// The declared fields a reply does not deliver, either absent or of another type.
export function brokenFields(tool,value) {
  return (tool.responseFields??[]).filter(field=>{
    const v=value?.[field.key];
    const type=Array.isArray(v)?'array':typeof v;
    const validType=!field.type || (field.type==='integer'?Number.isSafeInteger(v):field.type===type);
    return (v??null)===null||!validType;
  });
}
function verifyFields(tool,value) {
  if(tool.responseType) {
    const kind=Array.isArray(value)?'array':value===null?'null':typeof value;
    const valid=tool.responseType==='integer'?Number.isSafeInteger(value):kind===tool.responseType;
    if(!valid) throw new Error('Unexpected service response type. Expected '+tool.responseType+'.');
  }
  const [broken]=brokenFields(tool,value);
  if(broken) throw new Error('回傳缺少必要值或型別不符 '+broken.key);
  return value;
}
async function requestData(design,tool,args,base) {
  if(design.connection) return verifyFields(tool,await serviceRead(design.connection,tool,args));
  if (base) {
    const url=endpoint(base,tool,args);
    let body;
    try { body=await loadPublic(url); }
    catch(e) { throw new Unavailable('來源無法存取',{cause:e}); }
    return verifyFields(tool,JSON.parse(body));
  }
  const matches=(design.fixtures||[]).filter(x=>x.tool===tool.name&&isDeepStrictEqual(x.args,args));
  if (matches.length!==1) throw new Error('此參數無唯一測試資料，未連接正式服務');
  if (matches[0].error && Object.hasOwn(matches[0],'result')) throw new Error('測試資料不可同時有回覆和錯誤');
  if (matches[0].error) throw new Unavailable('模擬服務失敗');
  if (!Object.hasOwn(matches[0],'result')) throw new Error('缺少測試輸出');
  return verifyFields(tool,matches[0].result);
}
async function joinRows(w,args,call,defs) {
  const list=defs.find(t=>t.name===w.list),detail=defs.find(t=>t.name===w.detail);
  const result=await call(list,subset(args,list));
  const rows=result?.[w.array];
  if (!Array.isArray(rows)||rows.length>25) throw new Error('清單缺失或超過 25 筆，未完成查詢');
  const items=[],unknown=[],ids=new Set();
  for(const row of rows) {
    const id=row?.[w.id];
    if((id??null)===null||ids.has(id)) throw new Error('清單缺少識別碼或重複');
    ids.add(id);
    try {
      const value=await call(detail,{...subset(args,detail),[w.foreign]:id});
      if((value??null)===null) throw new Error('缺少詳細資料');
      items.push({id,source:row,result:value});
    } catch (e) {
      if (!(e instanceof Unavailable)) throw e;
      unknown.push(id);
    }
  }
  return {items,unknown,complete:unknown.length===0};
}
// `record` receives every backend request before it is sent, including ones that then fail.
export async function execute(design,name,args,base,record=()=>{}) {
  const tool=design.tools.find(t=>t.name===name);
  if(!tool) throw new Error('未知工具');
  validate(tool,args);
  if(design.snapshot) {
    if(base||!Object.keys(args).length) throw new Error('Use a named filter on this offline snapshot');
    const {source,asOf,example,rows}=design.snapshot;
    const norm=v=>v.trim().normalize('NFKC').toLowerCase();
    const items=rows.filter(row=>Object.entries(args).every(([k,v])=>norm(row[k])===norm(v)));
    const value={source,asOf,example,status:items.length?'matched':'unknown',items};
    return {value,calls:[]};
  }
  const calls=[];
  const call=async(t,a)=>{
    validate(t,a);
    calls.push(t.name);
    record({op:t.name,args:a});
    return requestData(design,t,a,base);
  };
  if(tool.quoteMode) return {value:await datedQuote(tool.quoteMode,args,design.operations[0],call),calls};
  if(tool.workflow) return {value:await joinRows(tool.workflow,args,call,design.operations),calls};
  // A renamed tool keeps the operation's own name for fixtures, paths and scoring.
  const target=tool.operation?design.operations.find(t=>t.name===tool.operation):tool;
  if(!target) throw new Error('工具沒有對應的後端操作');
  const value=await call(target,args);
  return {value,calls};
}
export const publicTool = ({name,description,inputSchema})=>({name,description,inputSchema,annotations:{readOnlyHint:true}});
