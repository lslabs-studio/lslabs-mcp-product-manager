import { proposals } from './discovery.mjs';
import { endpointPath } from './runtime/http.mjs';

const schema = (properties={},required=[])=>({type:'object',properties,required,additionalProperties:false});
export const safeName=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['__proto__','constructor','prototype'].includes(s);
const tidy = s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim().slice(0,320);
const key = (s,alt)=>s.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,80)||alt;
const writeIntent=/(?:^|[_\s])(post|create|cancel|delete|write|pay|purchase|send|update|remove)(?:$|[_\s])|刪除|取消|付款|下單|寄出|建立訂單/i;

function pagePlan(text,task) {
  const html=text.slice(0,500000).replace(/<!--[\s\S]*?-->|<(script|style|nav|footer|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
  const title=html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const headings=[...html.matchAll(/<h[123]\b[^>]*>([\s\S]*?)<\/h[123]>|^#{1,3}\s+(.+)$/gim)].map(m=>tidy(m[1]||m[2])).filter(Boolean);
  const content=tidy(html);
  const product=tidy(title)||headings[0]||content.slice(0,60);
  if (!product) throw new Error('沒有可讀的產品資訊，請提供公開說明或 API 文件');
  const evidence=[...new Set([...headings,content])].filter(Boolean).slice(0,12);
  const rank=s=>/(search|find|lookup|list|browse|compare|查询|查詢|搜尋|檢索|庫存|空位|比較|篩選)/i.test(s)?2:0;
  const lead=[...evidence].filter(s=>!writeIntent.test(s)).sort((a,b)=>rank(b)-rank(a))[0];
  const job=task||lead||product;
  const name='lookup_'+key(lead||product,'product_info').slice(0,50);
  const tools=proposals({job,evidence,product,task,fallback:name});
  return {source:'page',product,task:job,evidence,tools,deferred:[{name:'writes',reason:'頁面不能授權執行任何寫入'}]};
}
function localRef(doc,v) {
  if (!v?.$ref) return v;
  if (!v.$ref.startsWith('#/components/')) return null;
  return v.$ref.slice(2).split('/').reduce((o,k)=>o && Object.hasOwn(o,k)?o[k]:null,doc);
}
function parameterDefinition(p,s) {
  if (!['string','number','integer','boolean'].includes(s.type)) return null;
  if (s.pattern || s.oneOf || s.allOf || s.anyOf || (s.exclusiveMinimum??null)!==null || (s.exclusiveMaximum??null)!==null) return null;
  const definition={type:s.type,description:tidy(p.description||s.description||p.name)};
  for (const key of ['enum','minimum','maximum','minLength','maxLength','format']) {
    if ((s[key]??null)!==null) definition[key]=s[key];
  }
  return definition;
}
function paramsOf(doc,path,item,op) {
  const params=new Map(),required=[];
  for (const raw of [...item.parameters??[],...op.parameters??[]]) {
    const p=localRef(doc,raw);
    const s=localRef(doc,p?.schema);
    if (!p||!s||!safeName(p.name)||!['path','query'].includes(p.in)) return null;
    if ((p.in==='path')!==path.includes('{'+p.name+'}')) return null;
    const definition=parameterDefinition(p,s);
    if (!definition) return null;
    params.set(p.name,{definition,required:p.required||p.in==='path'});
  }
  if ([...path.matchAll(/\{(.+?)\}/g)].some(m=>!params.has(m[1]))) return null;
  const props=Object.fromEntries([...params].map(([k,p])=>{if(p.required)required.push(k);return [k,p.definition];}));
  return schema(props,required);
}
function responseSchema(doc,op) {
  const response=localRef(doc,op.responses?.['200']);
  return localRef(doc,response?.content?.['application/json']?.schema);
}

// A running service has a narrower contract than a design proposal. Only explicit
// operation IDs, scalar parameters with standard encoding and JSON replies qualify.
function serviceParam(doc,raw) {
  const p=localRef(doc,raw);
  if(!p||p.allowReserved||p.content||p.deprecated) return false;
  if(p.style&&p.style!==(p.in==='path'?'simple':'form')) return false;
  const schema=localRef(doc,p.schema);
  if(['const','not','multipleOf','if','then','else'].some(k=>Object.hasOwn(schema,k))) return false;
  return !/^(?:api[-_]?key|access[-_]?token|auth(?:orization)?|bearer|password|secret|token)$/i.test(p.name);
}
function eligibleServiceRead(doc,tool) {
  const item=doc.paths[tool.path],op=item.get;
  const security=op.security??doc.security??[];
  const words=(tool.name+' '+tool.path).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-./{}]/g,' ');
  if(!op.operationId||op.callbacks||!Array.isArray(security)||writeIntent.test(words)) return false;
  const params=[...item.parameters??[],...op.parameters??[]];
  if(!params.every(p=>serviceParam(doc,p))) return false;
  const sample=Object.fromEntries(Object.keys(tool.inputSchema.properties).map(k=>[k,'sample']));
  try {endpointPath(tool,sample);}
  catch {return false;}
  const response=localRef(doc,op.responses?.['200']);
  return Boolean(response?.content?.['application/json']);
}
export function serviceCatalog(doc) {
  if(!/^3\.[01]\.\d+$/.test(doc?.openapi)||!doc.paths||typeof doc.paths!=='object'||Array.isArray(doc.paths)) {
    throw new Error('Supply an OpenAPI 3.0 or 3.1 JSON document with paths.');
  }
  return analyze(doc).tools.filter(t=>eligibleServiceRead(doc,t)).map(tool=>{
    const type=responseSchema(doc,doc.paths[tool.path].get)?.type;
    return typeof type==='string'?{...tool,responseType:type}:tool;
  });
}
function suggestJoins(doc,tools) {
  const proposals=[];
  for(const list of tools) {
    const props=responseSchema(doc,doc.paths[list.path].get)?.properties;
    for(const [array,field] of Object.entries(props??{})) {
      const fields=localRef(doc,field?.items)?.properties;
      if(!safeName(array)||field?.type!=='array'||!fields) continue;
      const children=tools.filter(t=>t.path.startsWith(list.path+'/{'));
      for(const detail of children) {
        const foreign=detail.path.slice(list.path.length+2).split('}')[0];
        const id=Object.hasOwn(fields,foreign)?foreign:'id';
        if(!fields[id]?.type||fields[id].type!==detail.inputSchema.properties[foreign]?.type) continue;
        const name=key('find_'+array+'_'+detail.name,'lookup');
        proposals.push({name,list:list.name,detail:detail.name,array,id,foreign,
          description:list.description+'，逐筆'+detail.description+'，列出未知項目'});
      }
    }
  }
  return proposals;
}
function deferredRead(method,op,doc,name) {
  return method!=='get'||op.requestBody||op.deprecated||(op.security??doc.security)?.length||
    writeIntent.test(name)||/^book[_A-Z]/.test(name);
}
function apiPlan(doc,task) {
  const tools=[],deferred=[];
  for (const [path,item] of Object.entries(doc.paths)) {
    for (const [method,op] of Object.entries(item)) {
      if (!/^(get|post|put|delete|patch|options|head|trace)$/.test(method)) continue;
      const name=op.operationId||key(method+path,'operation');
      if(deferredRead(method,op,doc,name)) {
        deferred.push({name,reason:'非公開唯讀、需授權、已淘汰或可能寫入'}); continue;
      }
      const inputSchema=paramsOf(doc,path,item,op);
      if(!inputSchema||!safeName(name)) {deferred.push({name,reason:'名稱或參數不在可執行子集'}); continue;}
      const raw=responseSchema(doc,op);
      const responseFields=(raw?.required??[]).map(k=>({key:k,type:localRef(doc,raw.properties?.[k])?.type}));
      tools.push({name,description:tidy(op.summary||op.description||name),inputSchema,path,responseFields});
    }
  }
  return {source:'openapi',product:tidy(doc.info?.title)||'API',task,tools,deferred,proposed:suggestJoins(doc,tools)};
}
export function analyze(input,task='') {
  if (typeof input==='string') return pagePlan(input,task);
  let plan;
  if (input?.openapi && input.paths) plan=apiPlan(input,task);
  else {
    const tools=Array.isArray(input)?input:input?.result?.tools??input?.tools;
    if(!Array.isArray(tools)||!tools.length) throw new Error('需要 OpenAPI 3 JSON 或 MCP tools/list');
    plan={source:'mcp',product:tidy(input.name)||'MCP',task,tools:tools.map(t=>({name:t.name,description:tidy(t.description),inputSchema:t.inputSchema||schema(),annotations:t.annotations})),deferred:[]};
  }
  const names=plan.tools.map(t=>t.name);
  if(!names.every(safeName)||names.length!==new Set(names).size) throw new Error('工具名稱必須有效且唯一');
  plan.task ||= plan.tools[0]?.description||'確認可開放的唯讀能力';
  return plan;
}
export function makeWorkflow(tools,w) {
  const list=tools.find(t=>t.name===w.list), detail=tools.find(t=>t.name===w.detail);
  if(!list||!detail||list===detail||![w.name,w.array,w.id,w.foreign].every(safeName)||tools.some(t=>t.name===w.name)) throw new Error('請檢查工作流名稱與工具映射');
  const left=list.inputSchema.properties,right={...detail.inputSchema.properties};
  if (!Object.hasOwn(right,w.foreign)||!detail.inputSchema.required.includes(w.foreign)) throw new Error('缺少關聯鍵');
  delete right[w.foreign];
  if (Object.keys(left).some(k=>Object.hasOwn(right,k))) throw new Error('合併參數衝突');
  const required=[...list.inputSchema.required,...detail.inputSchema.required.filter(k=>k!==w.foreign)];
  return {name:w.name,description:tidy(w.description||w.name),inputSchema:schema({...left,...right},required),workflow:w};
}
