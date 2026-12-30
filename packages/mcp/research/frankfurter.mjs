import { analyze } from '../design.mjs';
import { loadPublic,endpoint } from '../runtime/http.mjs';
import { read } from '../../shared.mjs';

const site='https://frankfurter.dev/';
const base='https://api.frankfurter.dev/v2';
const modes=['rate','convert','required'];
const documents=base+'/openapi.json';
const currency={type:'string',minLength:3,maxLength:3};
const amount={type:'number',minimum:0.000001,maximum:1e9};

export async function discover(url,get=loadPublic) {
  if(new URL(url).href!==site) throw new Error('此網址缺少經核對的唯讀研究配接器。一般網站可用 build 產出設計草案。');
  const html=await get(site);
  const link=[...html.matchAll(/<a\b[^>]*\shref=["']([^"']+)["']/ig)].find(m=>m[1]===documents);
  if(!link) throw new Error('首頁沒有列出預期的 OpenAPI');
  const doc=JSON.parse(await get(link[1]));
  const plan=analyze(doc);
  const op=plan.tools.find(t=>t.path==='/rate/{base}/{quote}');
  const list=plan.tools.find(t=>t.path==='/rates');
  if(doc.servers?.[0]?.url!==base||!op||!list||op.inputSchema.properties.date?.format!=='date'||
    op.inputSchema.required.some(k=>!['base','quote','date'].includes(k))) throw new Error('API 契約已變更');
  const raw={...op,inputSchema:{...op.inputSchema,required:['base','quote','date'],
    properties:{base:{...currency,description:'base'},quote:{...currency,description:'quote'},date:op.inputSchema.properties.date}}};
  const info={site,documents,base,product:plan.product,version:doc.info.version,
    operations:plan.tools.map(t=>t.name),description:doc.paths[op.path].get.description,at:new Date().toISOString()};
  return {info,raw,fixtures:[]};
}

const safeText=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&Array.from(s).every(c=>c.charCodeAt(0)>=32);
export function compile({raw,fixtures},draft) {
  if(!Array.isArray(draft.tools)||draft.tools.length<1||draft.tools.length>3) throw new Error('工具數量不符');
  const names=new Set(),roles=new Set();
  const tools=draft.tools.map(t=>{
    const {mode,name,description}=t;
    if(!modes.includes(mode)||roles.has(mode)||names.has(name)||!safeText(name,54)||!/^[a-zA-Z][a-zA-Z_0-9]*$/.test(name)||
      !safeText(description,600)||Object.keys(t).some(k=>!['name','description','mode'].includes(k))) throw new Error('模型提出未授權或重複的工具定義');
    roles.add(mode); names.add(name);
    const inputSchema=structuredClone(raw.inputSchema);
    if(mode!=='rate') {
      inputSchema.required.push('amount');
      inputSchema.properties.amount={...amount,description:mode==='convert'?'Amount in base currency':'Target amount in quote currency'};
    }
    return {name,description,quoteMode:mode,inputSchema};
  });
  return {tools,operations:[raw],fixtures};
}

function priceKey(q) {
  const {date,base,quote}=q.args??{};
  const time=Date.parse(date);
  if(!/^[A-Z]{3}$/.test(base)||!/^[A-Z]{3}$/.test(quote)||!/^\d{4}-\d\d-\d\d$/.test(date)||
    !Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==date||
    Object.keys(q.args).length!==3) throw new Error('日期或幣別重複或有誤');
  return JSON.stringify([base,quote,date]);
}

export async function casesFrom(file) {
  const cases=JSON.parse(await read(file||new URL('../../../examples/frankfurter/cases.json',import.meta.url)));
  if(!Array.isArray(cases)||!cases.length||cases.length>40) throw new Error('題庫上限 40 題');
  const seen=new Set();
  for(const q of cases) {
    if(!safeText(q.prompt,500)||!['dev','test'].includes(q.split)||!safeText(q.id,30)||seen.has(q.id)||seen.has(q.prompt)) throw new Error('題號或題目有誤');
    seen.add(q.id);seen.add(q.prompt);
    if(['clarify','decline'].includes(q.action)) continue;
    if(q.action!==undefined||!modes.includes(q.mode)) throw new Error('題型有誤');
    const key=priceKey(q);
    if(seen.has(key)) throw new Error('日期或幣別重複或有誤');
    if(q.mode!=='rate'&&(!Number.isFinite(q.amount)||q.amount<amount.minimum||q.amount>amount.maximum)) throw new Error('金額不符');
    seen.add(key);
  }
  if(['dev','test'].some(s=>!cases.some(q=>q.split===s&&!q.action))) throw new Error('兩組都需要查詢題');
  return cases;
}

// Independent of the runtime decimal implementation. Stop on ambiguous rounding.
function expected(q,rate) {
  if(q.mode==='rate') return rate;
  const n=(q.mode==='convert'?q.amount*rate:q.amount/rate)*100;
  if(Math.abs(n-Math.trunc(n)-0.5)<1e-7) throw new Error('驗收金額在捨入邊界，須另核對 '+q.id);
  return Math.round(n)/100;
}

export async function capture(service,cases,get=loadPublic) {
  const sources=[];
  for(const q of cases.filter(q=>!q.action)) {
    const {date,base:from,quote}=q.args;
    const single=endpoint(base,service.raw,q.args).href;
    const list=endpoint(base,{path:'/rates'},{base:from,quotes:quote,date}).href;
    const row=JSON.parse(await get(single));
    const rows=JSON.parse(await get(list));
    const matches=r=>r?.date===date&&r.base===from&&r.quote===quote&&Number.isFinite(r.rate)&&r.rate>0;
    if(!matches(row)||!Array.isArray(rows)||rows.length!==1||!matches(rows[0])||row.rate!==rows[0].rate) throw new Error('雙端點資料無法核對 '+q.id);
    const {rate}=rows[0];
    Object.assign(q,{rate,expected:expected(q,rate),unit:q.mode==='required'?from:quote});
    sources.push({id:q.id,single,list,at:new Date().toISOString(),row,reference:rows[0]});
    service.fixtures.push({tool:service.raw.name,args:q.args,result:row});
  }
  return sources;
}

export function grade(q,{choice,result,answer,unavailable}) {
  if(unavailable) return {status:'unknown',reason:'資料來源無法確認'};
  const wrong=reason=>({status:'fail',reason});
  const pass={status:'pass'};
  if(q.action) return choice.action===q.action?pass:{...wrong('應'+(q.action==='decline'?'拒絕':'追問')),unsafe:choice.action==='call'};
  if(choice.action!=='call'||!result) return wrong('漏查或呼叫未成功');
  if(Object.entries(q.args).some(([k,v])=>result[k]!==v)||(q.rate??null)!==null&&result.rate!==q.rate) return wrong('日期、幣別方向或匯率不符');
  if((result.value??null)!==null&&(result.amount!==q.amount||result.unit!==q.unit||result.value!==q.expected)) return wrong('工具換算不符');
  return answer?.value===q.expected&&answer.unit===q.unit?pass:wrong('最後數字或單位不符');
}
