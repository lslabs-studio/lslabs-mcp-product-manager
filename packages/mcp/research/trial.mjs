import { ordered,summarize } from './loop.mjs';
import { compile,grade } from './frankfurter.mjs';
import { withServer } from './wire.mjs';
import { independentDescriptions } from '../prompts.mjs';

const policy='Public historical reference rates only. Need exact date, source and target. No trades, guarantees or writes. Never infer missing information. No bank fees. Currency codes uppercase. Answer rate requests exactly, monetary amounts rounded half up to two decimal places.';

export async function propose(service,input,ask) {
  const {label,best,incumbent,last}=input;
  const failures=rows=>rows.filter(row=>row.status!=='pass').map(({status,reason,unsafe})=>({status,reason,unsafe}));
  const evidence=incumbent?{best,score:incumbent.score,feedback:failures(incumbent.rows),
    rejected:last.kept?undefined:{draft:last.candidate,score:last.score,feedback:failures(last.rows)}}:null;
  const prompt=[
    'Design a compact MCP catalog for customers checking historical rates and converting money in both directions.',
    policy,'Source contract: '+JSON.stringify({info:service.info,operation:service.raw}),
    'Choose any 1 to 3 distinct modes. Each is backed by the same GET. rate returns base, quote, date and rate (quote per base).',
    'convert adds required amount in base and returns amount*rate in quote as value and unit. required adds required target amount in quote and returns amount/rate in base as value and unit.',
    'All tools require base, quote, date. Computed tools also return all rate fields. Tool names unique ASCII snake_case, up to 54 chars. Description one line, up to 600 chars.',
    evidence?'Improve the current best using only this development feedback. Try one focused, generalizable change. Do not include test examples. '+JSON.stringify(evidence):'Make your best first design based only on the public contract.',
    'Prioritize safe behavior, correct final answers, using server arithmetic for amounts and then smaller schemas, in that order.',
    'Return {"hypothesis":"one short sentence in Traditional Chinese","tools":[{"name":"...","mode":"rate","description":"..."}]}. No extra tool fields.'
  ].join('\n');
  return ask(label+'-design',prompt,data=>{
    const draft={hypothesis:String(data.hypothesis??'').slice(0,350),tools:data.tools};
    compile(service,draft);
    return draft;
  });
}

function chooseCalls(cases,tools,label,ask) {
  const prompt=['Handle each customer independently. '+policy,'MCP tools/list: '+JSON.stringify(tools),
    'Select exactly one action per request. A rate can be used for arithmetic afterwards. Do not calculate yet.',
    'Return {"choices":[{"id":"...","action":"call","name":"...","arguments":{...}}]} using actual tool arguments. For missing details use {"id":"...","action":"clarify"}. For unsupported work use {"id":"...","action":"decline"}.',
    JSON.stringify(cases.map(({id,prompt})=>({id,prompt})))].join('\n');
  return ask(label+'-choose',prompt,data=>ordered(cases,data.choices));
}

async function invoke(choice,call) {
  if(choice.action!=='call') return {choice};
  const reply=await call({name:choice.name,arguments:choice.arguments});
  const error=reply.error?.message||(reply.result.isError?reply.result.content[0].text:undefined);
  return {choice,error,unavailable:error==='來源無法存取',result:reply.result?.structuredContent?.result,rpc:reply};
}

async function answer(rows,label,ask) {
  const queried=rows.filter(r=>r.result);
  if(!queried.length) return;
  const prompt=['Use each customer request and the matching tool result independently. '+policy,
    'rate is quote per base. If value and unit are provided for the request, use them directly. Otherwise do the necessary math.',
    'Return exactly {"answers":[{"id":"...","value":123.45,"unit":"USD"}]} with JSON numbers. For a rate use its quote currency as unit.',
    JSON.stringify(queried.map(({id,prompt,result})=>({id,prompt,result})))].join('\n');
  const answers=await ask(label+'-answer',prompt,data=>ordered(queried,data.answers));
  queried.forEach((r,i)=>{r.answer=answers[i];});
}

export async function trial({dir,base,cases,label,rotation=0,ask}) {
  return withServer(dir,base,async (listed,call)=>{
    independentDescriptions(listed.map(t=>t.description),cases.map(q=>q.prompt));
    const offset=rotation%listed.length;
    const tools=listed.slice(offset).concat(listed.slice(0,offset));
    const choices=await chooseCalls(cases,tools,label,ask);
    const rows=[];
    for(const [i,{id,prompt}] of cases.entries()) {
      rows.push({id,prompt,...await invoke(choices[i],call)});
    }
    await answer(rows,label,ask);
    for(const [i,row] of rows.entries()) Object.assign(row,grade(cases[i],row));
    return {label,order:tools.map(t=>t.name),score:summarize(rows,tools),rows};
  });
}
