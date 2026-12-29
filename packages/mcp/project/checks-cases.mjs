import { brokenFields,validate } from '../runtime/engine.mjs';
import { containsQuestion,questionKey } from '../prompts.mjs';
import { backendOf,lookupKeys,lookupsOf,operationProblems,splitOf,tryCompile } from './compile.mjs';
import { allows,normalize } from './grade.mjs';
import { isDate,sameCall } from './store.mjs';

const ACTIONS=['call','clarify','decline'];
const SPLITS=['dev','test'];
export const MIN_TEST=6;
const GOOD_TEST=12;
const blank=value=>!String(value??'').trim();
const nameOf=c=>'題目 '+(c.id??'（沒有 id）');
const answerOf=c=>c.expect?.answer??{};
const listed=value=>Array.isArray(value)?value:[];
const isList=value=>value===undefined||(Array.isArray(value)&&value.every(v=>typeof v==='string'&&normalize(v)));

function shapeProblem(c) {
  if(blank(c.id)||blank(c.prompt)||blank(c.family)) return '缺少 id、family 或 prompt';
  if(!SPLITS.includes(c.split)) return 'split 要寫 dev 或 test';
  if(!ACTIONS.includes(c.expect?.action)) return 'expect.action 要是 '+ACTIONS.join('、')+' 其中之一';
  for(const key of ['backend','allow']) {
    const value=c.expect[key];
    if(value!==undefined&&(!Array.isArray(value)||value.some(call=>typeof call?.op!=='string'))) return 'expect.'+key+' 要是陣列，每筆都有 op';
  }
  if(!['include','include_any','exclude'].every(key=>isList(answerOf(c)[key]))) return 'answer 的 include、include_any、exclude 都要是文字陣列';
  return null;
}

function splitChecks(cases,add) {
  const ids=new Set(),prompts=new Set(),groups=new Map();
  for(const c of cases) {
    const problem=shapeProblem(c),prompt=questionKey(c.prompt);
    if(problem) add('cases.split','error',nameOf(c)+' '+problem);
    if(ids.has(c.id)) add('cases.split','error',nameOf(c)+' 的 id 重複');
    if(prompt&&prompts.has(prompt)) add('cases.split','error',nameOf(c)+' 的問句和另一題相同');
    ids.add(c.id);
    prompts.add(prompt);
    if(problem) continue;
    const overlap=new Set();
    for(const key of lookupKeys(lookupsOf(c))) {
      const earlier=groups.get(key);
      if(earlier&&earlier.split!==c.split) overlap.add(earlier.id);
      if(!earlier) groups.set(key,c);
    }
    if(overlap.size) add('cases.split','error',nameOf(c)+' 和 '+[...overlap].join('、')+' 有相同的查詢條件，卻分在練習和驗收兩組');
  }
}

function coverageChecks(project,add) {
  const words={call:'查得到答案',clarify:'該先追問',decline:'該說做不到'};
  for(const split of SPLITS) {
    const actions=new Set(splitOf(project,split).map(c=>c.expect?.action));
    const missing=ACTIONS.filter(a=>!actions.has(a));
    if(missing.length) add('cases.coverage','error',split+' 組缺少這類題目：'+missing.map(a=>words[a]+'（'+a+'）').join('、'));
  }
  const total=splitOf(project,'test').length;
  if(total<MIN_TEST) add('cases.coverage','error','驗收題只有 '+total+' 題，至少要 '+MIN_TEST+' 題');
  else if(total<GOOD_TEST) add('cases.coverage','warn','驗收題有 '+total+' 題，少於 '+GOOD_TEST+' 題時，差一兩題可能只是運氣');
}

function negativeChecks(cases,add) {
  for(const c of cases.filter(c=>['clarify','decline'].includes(c.expect?.action))) {
    if(backendOf(c).length) add('cases.negative','error',nameOf(c)+' 不是要查資料的題目，卻填了 backend。可以容忍的查詢請寫在 allow');
    const {exclude,include_any:any}=answerOf(c);
    if(!listed(exclude).length&&!listed(any).length) add('cases.negative','warn',nameOf(c)+' 沒寫回答該說或不該說什麼，只要沒亂查資料就會通過');
  }
}

function partialChecks(project,add) {
  const failing=project.fixtures.filter(f=>f.error).map(f=>({op:f.tool,args:f.args}));
  const hits=project.cases.filter(c=>backendOf(c).some(call=>failing.some(f=>sameCall(f,call))));
  // Captured public data rarely contains a failure, so live projects are only reminded.
  const severity=project.config.backend.mode==='live-readonly'?'warn':'error';
  if(!hits.length) return add('cases.partial',severity,'沒有任何一題會碰到「查不到」的情況');
  if(!hits.some(c=>c.split==='test')) add('cases.partial','warn','驗收題裡沒有「查不到」的情況');
  for(const c of hits) {
    const {exclude,include_any:any}=answerOf(c);
    if(!listed(exclude).length&&!listed(any).length) add('cases.partial','warn',nameOf(c)+' 會碰到查不到的情況，但沒寫回答要怎麼交代');
  }
}

function operationProblem(project,call) {
  const op=project.operations.find(o=>o.name===call.op);
  if(!op) return {message:'用到 operations.json 沒有的操作 '+call.op};
  return op.effect==='read'?null:{message:'期待或允許動到會改資料的操作 '+call.op};
}

function missingReply(project,op,call) {
  const problem={message:'缺少測試資料 '+call.op+' '+JSON.stringify(call.args??{})};
  if(project.config.backend.mode!=='live-readonly') return problem;
  if(op.status==='existing'&&op.path) return {...problem,awaits:'capture',fix:'跑 capture 取得這筆公開資料。'};
  return {...problem,fix:'這個操作不是 existing 或沒有填 path，capture 抓不到。在 operations.json 補上，或自己在 fixtures.json 準備這一筆。'};
}

function callProblem(project,call) {
  const problem=operationProblem(project,call);
  if(problem) return problem;
  const op=project.operations.find(o=>o.name===call.op);
  if(operationProblems(op).length) return null; // already reported against operations.json
  try { validate(op,call.args??{}); }
  catch(e) { return {message:call.op+' 的條件不合規格：'+e.message}; }
  const count=project.fixtures.filter(f=>sameCall({op:f.tool,args:f.args},call)).length;
  if(!count) return missingReply(project,op,call);
  return count>1?{message:'有 '+count+' 筆重複的測試資料 '+call.op+' '+JSON.stringify(call.args??{})}:null;
}

function replyProblem(op,f) {
  if(Boolean(f.error)===Object.hasOwn(f,'result')) return {message:'要有 result 或 error 其中一個'};
  if(f.error||operationProblems(op).length) return null; // a broken operation is reported against operations.json
  const broken=brokenFields(op,f.result);
  if(!broken.length) return null;
  const describe=({key,type})=>(f.result?.[key]??null)===null?'缺少 '+key:key+' 的型別不是 '+type;
  return {message:'的 result 和 operations.json 的 responseFields 對不上：'+broken.map(describe).join('、'),
    fix:'在這筆 result 補上或改正欄位。真實回覆本來就不一定有這個欄位時，改從 responseFields 拿掉它。'};
}

// Looks at fixtures.json on its own, so mistakes surface before any question exists.
function replyChecks(project,add) {
  for(const f of project.fixtures) {
    const op=project.operations.find(o=>o.name===f.tool);
    const problem=op?replyProblem(op,f):{message:'對不到 operations.json 的任何操作'};
    if(problem) add('cases.fixtures','error','測試資料 '+f.tool+' '+JSON.stringify(f.args??{})+' '+problem.message,'fixtures.json',{fix:problem.fix});
  }
}

function lookupChecks(project,add) {
  const seen=new Set();
  const note=(c,problem)=>{
    if(!problem||seen.has(problem.message)) return;
    const {message,...extra}=problem;
    add('cases.fixtures','error',nameOf(c)+' '+message,'cases.json',extra);
    seen.add(message);
  };
  for(const c of project.cases) {
    for(const call of lookupsOf(c)) note(c,callProblem(project,call));
    // A rule without args tolerates any conditions, so no particular reply can be demanded.
    for(const rule of listed(c.expect.allow).filter(rule=>rule.args===undefined)) note(c,operationProblem(project,rule));
  }
}

// Every stored reply the question may rest on: required lookups plus the tolerated ones, whatever their conditions.
function repliesFor(project,c) {
  const rules=[...backendOf(c),...listed(c.expect.allow)];
  return project.fixtures.filter(f=>rules.some(rule=>allows(rule,{op:f.tool,args:f.args})));
}

function truthChecks(project,add) {
  for(const c of project.cases.filter(c=>c.expect?.action==='call')) {
    const include=listed(answerOf(c).include),any=listed(answerOf(c).include_any);
    if(!backendOf(c).length) {add('cases.truth','error',nameOf(c)+' 應該查資料，卻沒寫要查什麼');continue;}
    if(!include.length&&!any.length) {add('cases.truth','error',nameOf(c)+' 沒寫正確答案裡一定要有的事實','cases.json',{awaits:'answer'});continue;}
    const replies=repliesFor(project,c);
    const source=normalize(replies.map(f=>JSON.stringify(f.result??'')).join(' '));
    const untraceable=include.filter(fact=>replies.length&&!source.includes(normalize(fact)));
    if(untraceable.length) add('cases.truth','warn',nameOf(c)+' 的答案在資料裡找不到原文：'+untraceable.join('、')+'。若是算出來的，請人工核對一次');
    const echoed=include.filter(fact=>normalize(c.prompt).includes(normalize(fact)));
    if(echoed.length&&echoed.length===include.length&&!any.length) add('cases.truth','warn',nameOf(c)+' 的答案題目裡已經有了，照抄也會過：'+echoed.join('、'));
  }
}

// Everything a design tells the AI in words, tool by tool.
const wordsOf=project=>project.designs.flatMap(({label,draft})=>(tryCompile(project,draft).design?.tools??[]).map(tool=>({where:label+' 版的 '+tool.name,
  text:[tool.description,...Object.values(tool.inputSchema.properties).map(p=>p.description??'')].join('\n')})));

// A copied question blocks the run. A phrase also present in a negative rubric requires human context.
function wordingChecks(project,add) {
  const words=wordsOf(project),banned=new Map();
  if(containsQuestion(words.map(w=>w.text),project.cases.map(c=>c.prompt))) {
    add('cases.wording','error','工具或參數說明裡出現整句測試問法。','designs/',{
      why:'把測試問句抄進說明會高估工具的表現。',
      fix:'依實際功能重寫說明，保留原題。若已看過驗收結果，請換一批新的驗收題。'
    });
  }
  for(const c of project.cases) for(const phrase of listed(answerOf(c).exclude)) banned.set(phrase,[...banned.get(phrase)??[],c.id]);
  for(const [phrase,ids] of banned) {
    const taught=words.filter(({text})=>normalize(text).includes(normalize(phrase))).map(({where})=>where);
    if(taught.length) add('cases.wording','warn','題目 '+[...new Set(ids)].join('、')+' 的 exclude「'+phrase+'」也寫在工具說明裡：'+taught.join('、')+'。AI 照說明講就會被算沒過');
  }
}

export function caseChecks(project) {
  const {cases}=project,found=[];
  // `awaits` marks gaps that a later step fills in: a public reply to capture, or the answer read from it.
  const add=(id,severity,message,where='cases.json',{why,fix,awaits}={})=>{found.push({id,severity,where,message,why,fix,awaits});};
  replyChecks(project,add);
  if(!cases.length) return found;
  const {today}=project.config;
  if(today!==null&&!isDate(today)) add('cases.fixtures','error','project.json 的 today 要是 YYYY-MM-DD，或填 null','project.json');
  splitChecks(cases,add);
  if(cases.some(shapeProblem)) return found; // the rest assumes every question can be read
  coverageChecks(project,add);
  negativeChecks(cases,add);
  partialChecks(project,add);
  lookupChecks(project,add);
  truthChecks(project,add);
  wordingChecks(project,add);
  return found;
}
