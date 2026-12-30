// Turns designs/<label>.json into the design.json that runtime/server.mjs executes.
import { makeWorkflow,safeName } from '../design.mjs';
import { publicTool } from '../runtime/engine.mjs';
import { hash,stable } from './store.mjs';

const SCALARS=['string','number','integer','boolean'];
const KEYWORDS=['type','description','enum','minimum','maximum','minLength','maxLength','format'];

// Keywords that describe a parameter without narrowing what it accepts.
const ANNOTATIONS=['title','examples','example','deprecated','readOnly','writeOnly','$comment'];
const DROP_UNUSED='第一個任務用不到這個操作的話，直接把整筆從 operations.json 移除，匯入的原始清單仍留在 sources/。';

function keywordFix(key,extra) {
  const notes=extra.filter(k=>ANNOTATIONS.includes(k)),limits=extra.filter(k=>!ANNOTATIONS.includes(k));
  return [notes.length?'刪掉參數 '+key+' 的 '+notes.join('、')+'，這只是註記，不影響意義。':'',
    limits.length?'把 '+limits.join('、')+' 的意思寫進參數 '+key+' 的 description，再刪掉那個欄位。':'',DROP_UNUSED].join('');
}
const typeFix=key=>DROP_UNUSED+'用得到時看參數 '+key+' 是不是必填：不是必填就刪掉這個參數；必填的話，改寫成一次只收一個值的查詢（例如 dates 陣列改成一個 date 字串），'
  +'status 改成 planned，之後請工程師補上這個查詢。型別若寫成 ["string","null"]，改成 "string" 就好。';

function paramProblems(properties) {
  const found=[];
  for(const [key,param] of Object.entries(properties)) {
    if(!safeName(key)) {found.push({message:'參數名稱 '+key+' 只能用英文、數字、底線、點或連字號'});continue;}
    if(!SCALARS.includes(param?.type)) {found.push({message:'參數 '+key+' 的型別是 '+(JSON.stringify(param?.type)??'（沒有寫）')+'，只支援 '+SCALARS.join('、'),fix:typeFix(key)});continue;}
    const extra=Object.keys(param).filter(k=>!KEYWORDS.includes(k));
    if(extra.length) found.push({message:'參數 '+key+' 用了還不支援的限制 '+extra.join('、'),fix:keywordFix(key,extra)});
  }
  return found;
}

// Each problem has a message, and a fix when the general advice for the check is too vague.
export function operationProblems(op) {
  const found=[],add=message=>{found.push({message});};
  if(!safeName(op.name)) add('操作名稱只能用英文、數字、底線、點或連字號');
  if(!String(op.description??'').trim()) add('缺少 description');
  if(!['read','write'].includes(op.effect)) add('effect 要寫 read 或 write');
  if(!['existing','planned'].includes(op.status)) add('status 要寫 existing 或 planned');
  const fields=op.responseFields??[];
  if(!Array.isArray(fields)||fields.some(f=>typeof f?.key!=='string')) add('responseFields 要是陣列，每筆都有 key');
  const returns=op.returns??[];
  if(!Array.isArray(returns)||returns.some(r=>!String(r?.field??'').trim()||!String(r?.meaning??'').trim())) add('returns 要是陣列，每筆都有 field（欄位）與 meaning（意思）');
  const schema=op.inputSchema;
  if(schema?.type!=='object'||typeof schema.properties!=='object'||schema.properties===null) return [...found,{message:'inputSchema 要是 type: object 並列出 properties'}];
  found.push(...paramProblems(schema.properties));
  const required=schema.required??[];
  if(!Array.isArray(required)||required.some(key=>!Object.hasOwn(schema.properties,key))) add('required 裡有不存在的參數');
  return found;
}

const normalized=op=>({...op,inputSchema:{...op.inputSchema,required:op.inputSchema.required??[],additionalProperties:false}});

function describeParams(schema,overrides={}) {
  const properties={...schema.properties};
  for(const [key,description] of Object.entries(overrides)) {
    if(!Object.hasOwn(properties,key)) throw new Error('params 提到不存在的參數 '+key);
    if(typeof description!=='string'||!description.trim()) throw new Error('params.'+key+' 要是一段說明文字');
    properties[key]={...properties[key],description};
  }
  return {...schema,properties};
}

function compileTool(tool,operations) {
  const description=String(tool.description??'').trim();
  if(!safeName(tool.name)||!description) throw new Error('每個工具都要有英文名稱與說明 '+(tool.name??'（未命名）'));
  if(Boolean(tool.operation)===Boolean(tool.workflow)) throw new Error(tool.name+' 只能填 operation 或 workflow 其中一種');
  const names=tool.operation?[tool.operation]:[tool.workflow.list,tool.workflow.detail];
  const used=names.map(name=>operations.find(op=>op.name===name));
  if(used.includes(undefined)) throw new Error(tool.name+' 用到 operations.json 沒有的操作 '+names.filter((_,i)=>!used[i]).join('、'));
  if(used.some(op=>op.effect!=='read')) throw new Error(tool.name+' 包到會改資料的操作，現階段只能開放查詢');
  if(tool.operation) return {name:tool.name,description,inputSchema:describeParams(used[0].inputSchema,tool.params),operation:tool.operation};
  const merged=makeWorkflow(operations,{...tool.workflow,name:tool.name,description});
  return {...merged,description,inputSchema:describeParams(merged.inputSchema,tool.params)};
}

export function compileDesign(project,draft) {
  if(!draft.tools.length) throw new Error('設計裡還沒有任何工具');
  const broken=project.operations.find(op=>operationProblems(op).length);
  if(broken) throw new Error('先修好 operations.json 的 '+(broken.name??'（未命名）')+'。'+operationProblems(broken)[0].message);
  const operations=project.operations.map(normalized);
  const tools=draft.tools.map(tool=>compileTool(tool,operations));
  if(new Set(tools.map(t=>t.name)).size!==tools.length) throw new Error('同一版裡有兩個工具同名');
  return {tools,operations,fixtures:project.fixtures};
}

export function tryCompile(project,draft) {
  try { return {design:compileDesign(project,draft)}; }
  catch(e) { return {error:e.message}; }
}

export const toolBytes=design=>Buffer.byteLength(JSON.stringify(design.tools.map(publicTool)));

const usedOperations=tool=>tool.operation?[tool.operation]:[tool.workflow.list,tool.workflow.detail];
export const operationsOf=({tools})=>[...new Set(tools.flatMap(usedOperations))];

// Changes when anything the model or the backend could notice changes, not when notes are edited.
export function designHash(design) {
  const used=operationsOf(design);
  const operations=design.operations.filter(op=>used.includes(op.name))
    .map(({name,inputSchema,path,responseFields})=>({name,inputSchema,path,responseFields}));
  return hash({tools:design.tools.map(({name,description,inputSchema,operation,workflow})=>({name,description,inputSchema,operation,workflow})),operations});
}

export function designHashes(project) {
  return Object.fromEntries(project.designs.map(({label,draft})=>{
    const {design}=tryCompile(project,draft);
    return [label,design?designHash(design):null];
  }));
}

export const backendOf=testCase=>Array.isArray(testCase.expect?.backend)?testCase.expect.backend:[];
// Every lookup with known conditions, required or merely tolerated. Each one needs a stored reply.
export const lookupsOf=testCase=>[...backendOf(testCase),...(Array.isArray(testCase.expect?.allow)?testCase.expect.allow:[]).filter(rule=>rule.args!==undefined)];
// A call without arguments has no varying conditions. Check all other calls, including explicit allow rules.
export const lookupKeys=calls=>calls.filter(call=>Object.keys(call.args??{}).length)
  .map(call=>stable([call.op,call.args]));
export const splitOf=(project,split)=>project.cases.filter(c=>c.split===split);

// Covers the questions, the expected facts and the stored replies they rely on.
export function casesHash(project,split) {
  const cases=splitOf(project,split);
  const needed=new Set(cases.flatMap(lookupsOf).map(call=>stable([call.op,call.args??{}])));
  // Held-out answers may also rest on lookups tolerated with any conditions, so the seal covers those replies too.
  const open=new Set(split==='test'?cases.flatMap(c=>Array.isArray(c.expect?.allow)?c.expect.allow:[]).filter(rule=>rule.args===undefined).map(rule=>rule.op):[]);
  const fixtures=project.fixtures.filter(f=>open.has(f.tool)||needed.has(stable([f.tool,f.args??{}])))
    .map(({tool,args,result,error})=>({tool,args,result,error}));
  return hash({cases,fixtures,today:project.config.today});
}
