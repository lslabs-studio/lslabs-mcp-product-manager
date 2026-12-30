// Command-line front end for the guided project flow. Printing lives here, decisions live in the modules.
import { join } from 'node:path';
import { argumentsOf } from '../../shared.mjs';
import { capture } from './capture.mjs';
import { check } from './checks.mjs';
import { confirm } from './confirm.mjs';
import { deliver } from './deliver.mjs';
import { doctor } from './doctor.mjs';
import { freeze,tieText } from './freeze.mjs';
import { install } from './install.mjs';
import { OFFLINE_SCOPE } from './labels.mjs';
import { auditLessons,loadLessons } from './lessons.mjs';
import { review } from './reviews.mjs';
import { verdictText } from './review-text.mjs';
import { start } from './start.mjs';
import { command } from './command-line.mjs';
import { statusAt } from './status.mjs';
import { loadProject } from './store.mjs';
import { trial } from './trial.mjs';
import { verify } from './verify.mjs';

const print=(...lines)=>console.log(lines.flat(Infinity).filter(line=>(line??null)!==null).join('\n'));
const printJson=value=>console.log(JSON.stringify(value,null,2));
const nextHint=root=>'下一步　'+command('status',root);
const incomplete=()=>{process.exitCode=2;};

function wholeNumber(value,name,fallback) {
  if(value===undefined) return fallback;
  const number=Number(value);
  if(!Number.isSafeInteger(number)||number<1) throw new Error('--'+name+' 要是 1 以上的整數');
  return number;
}

function scoreLine(label,score,kind) {
  if(kind==='offline') return label+'　能送出指定查詢 '+score.pass+'/'+score.total+'　未測 '+score.untested+'（要接上 AI 才測得到）　用工具 '+score.calls+' 次　說明 '+score.bytes+' 位元組';
  return label+'　通過 '+score.pass+'/'+score.total+'　不該做卻做了 '+score.unsafe+'　沒測成 '+score.unknown+'　用工具 '+score.calls+' 次　說明 '+score.bytes+' 位元組';
}

function failureLines(rounds) {
  return rounds.flatMap((round,i)=>round.rows.filter(r=>['fail','unknown'].includes(r.status)).map(row=>[
    '',(row.status==='fail'?'沒過　':'沒測成　')+row.id+'　第 '+(i+1)+' 輪　'+row.prompt,
    row.reasons.map(r=>'  原因　'+r.text),
    row.answer?'  回答　'+row.answer.replace(/\s+/g,' ').slice(0,160):null]));
}

async function runDoctor(_args,opts) {
  const report=await doctor();
  if(!report.ok) process.exitCode=1;
  if(opts.json) return printJson(report);
  const mark=ok=>ok?'[可用]':'[缺少]';
  print('環境檢查','',mark(report.node.ok)+' Node.js '+report.node.version+(report.node.ok?'':'，需要 22 以上'),
    mark(report.claude.ready)+' Claude Code　'+report.claude.detail,'[略過] Codex　'+report.codex.detail,'',
    '建議的測試方式　'+(report.runner==='claude'?'claude，用訂閱額度逐題實測':'none，只檢查工具能否送出指定查詢，不問模型'),
    report.claude.ready?null:'想做真實模型測試，請安裝 Claude Code 並用 Pro 或 Max 帳號登入，再跑一次 doctor。',
    '','可以對使用者說　'+report.say);
}

async function runStart([dir],{name,summary,url,api,mcp,lang}) {
  const result=await start(dir,{name,summary,url,api,mcp,lang});
  print('專案建立好了　'+result.root,result.operations?'從文件讀到 '+result.operations+' 項後端能力，寫在 operations.json':null,
    '測試方式　'+result.environment.runner+'　'+result.environment.claude.detail,'',nextHint(result.root));
}

// A step or a problem may span lines; keep them aligned under their number.
const numbered=(text,i)=>'  '+(i+1)+'. '+text.replaceAll('\n','\n     ');
const STATE={done:'[完成]',held:'[暫緩]',todo:'[進行中]',blocked:'[受阻]',waiting:'[待辦]'};
async function runStatus([dir],{json}) {
  const report=await statusAt(dir);
  if(json) return printJson(report);
  const {next}=report;
  print((report.product||'（還沒命名的產品）')+'　'+report.stages.filter(s=>['done','held'].includes(s.state)).length+'/'+report.stages.length,'',
    report.stages.map(s=>STATE[s.state]+' '+s.title+'　'+s.detail),'',
    '下一步　'+next.title,next.do.map(numbered),
    next.files.length?'  要動的檔案　'+next.files.join('、'):null,next.command?'  指令　'+next.command:null,'',
    '可以對使用者說','  '+next.say,'',
    report.lessons.length?['這一步的經驗',report.lessons.map(l=>['  '+l.id+'　'+l.title,'    '+l.rule]),'']:null,
    report.budget?'模型請求 '+report.budget.used+'/'+report.budget.limit:null,(report.warnings?'檢查有 '+report.warnings+' 個提醒，跑 check 可看':null));
}

function checkSummary({errors,warnings,pending}) {
  if(!pending.length) return '檢查結果　'+errors+' 個要修，'+warnings+' 個提醒';
  const unwritten='還有 '+pending.length+' 個部分沒寫，所以沒檢查';
  const written=errors?'目前寫好的部分有 '+errors+' 個要修':'目前寫好的部分沒有要修的問題';
  return [written+(warnings?'，'+warnings+' 個提醒':'')+'；'+unwritten,'還沒寫　'+pending.join('、')];
}

async function runCheck([dir],{json}) {
  const project=await loadProject(dir),report=await check(project);
  if(report.errors) incomplete();
  if(json) return printJson(report);
  print(checkSummary(report),
    report.findings.map(f=>['',(f.severity==='error'?'[要修] ':'[提醒] ')+f.id+'　'+f.where,'  '+f.message,'  為什麼　'+f.why,'  怎麼修　'+f.fix,
      '  經驗條目　'+(f.lessons.join('、')||'還沒有')]),'',nextHint(project.root));
}

const CONFIRMED={task:'先做的任務',quota:'使用訂閱額度',delivery:'交付內容'};
async function runConfirm([dir,what],{note,requests}) {
  const project=await loadProject(dir),record=await confirm(project,what,note,{requests:wholeNumber(requests,'requests')});
  print('記下來了　'+CONFIRMED[what]+(record.requests?'，總共最多 '+record.requests+' 次':'')+'　「'+record.note+'」','',nextHint(project.root));
}

async function runCapture([dir],{base}) {
  const project=await loadProject(dir),{saved,failed}=await capture(project,base);
  print('存下 '+saved.length+' 筆公開資料，之後測試都離線重放',failed.map(f=>'沒取得　'+f.op+' '+JSON.stringify(f.args)+'　'+f.reason),'',nextHint(project.root));
  if(failed.length) throw new Error('有 '+failed.length+' 筆沒取得。確認網址、path 與條件後再跑一次 capture，已存的會更新。');
}

async function runTrial([dir],opts) {
  const project=await loadProject(dir);
  const {record,file,used,budget}=await trial(project,{design:opts.design,split:opts.split,runs:wholeNumber(opts.runs,'runs',1),
    limit:wholeNumber(opts.limit,'limit'),budget:wholeNumber(opts.budget,'budget'),announce:print});
  print(trialLines({record,file,used,budget}),'',nextHint(project.root));
}

const trialLines=({record,file,used,budget})=>[
  (record.kind==='offline'?OFFLINE_SCOPE:'練習題實測　'+record.runner)+(record.complete?'':'　只跑了部分題目，不能用來選版'),
  scoreLine(record.design+' 版',record.score,record.kind),...failureLines(record.rounds),
  '','紀錄　'+file,record.kind==='offline'?null:'模型請求 '+used+'/'+budget];

async function runFreeze([dir]) {
  const project=await loadProject(dir),selection=await freeze(project);
  print('選出 '+selection.selected+' 版　'+selection.reason,selection.candidates.filter(c=>c.rejected).map(c=>'沒選 '+c.label+' 版　'+c.rejected),
    tieText(selection)||null,'','從現在起不要再改設計。驗收題只能用一次。',nextHint(project.root));
}

async function runVerify([dir],opts) {
  const project=await loadProject(dir);
  const result=await verify(project,{runs:wholeNumber(opts.runs,'runs'),budget:wholeNumber(opts.budget,'budget'),announce:print});
  print('驗收　'+result.cases+' 題 × '+result.runs+' 輪',result.kind==='offline'?OFFLINE_SCOPE:null,
    result.arms.map(label=>scoreLine(label+' 版'+(label===result.selected?'（選定）':''),result.scores[label],result.kind)),
    result.arms.length<3?'選定的就是 '+result.selected+' 版，沒有另外的第三版可比':null,'',
    (result.decision.hold?'先不要採用　':result.kind==='offline'?'可以往下走　':'可以採用　')+result.decision.reason,'',nextHint(project.root));
  if(result.decision.hold) incomplete();
}

async function runReview([dir],{design,case:id,round,verdict,note,by}) {
  const project=await loadProject(dir);
  const {entry,row,file,pending}=await review(project,{design,case:id,round:wholeNumber(round,'round'),verdict,note,by});
  const reviewed=verdict==='confirmed'?row.status:row.status==='pass'?'fail':'pass';
  print('記下來了　'+entry.design+' 版　'+entry.case+'　第 '+entry.round+' 輪　'+verdictText({review:entry,reviewed}),'複核者　'+entry.by,'紀錄　'+file,
    '原始成績、選版和封存都不變。'+(pending?'還有 '+pending+' 題次沒過的回答沒複核。':'沒過的回答都複核完了。'),'',nextHint(project.root));
}

async function runDeliver([dir]) {
  const project=await loadProject(dir),result=await deliver(project);
  print('交付完成　'+result.target,(result.decision.hold?'先不要正式開放':result.labels.model==='offline'?'先用 '+result.label+' 版往下走':'建議採用 '+result.label+' 版'),result.conclusion,
    result.labels.modelText,result.labels.dataText,'','給使用者看　'+join(result.target,'index.html'),
    '給工程師看　'+join(result.target,'next-steps.md'),'檢查伺服器　node "'+join(result.target,'verify.mjs')+'"','',nextHint(project.root));
  if(result.decision.hold) incomplete();
}

async function runKnowledge([action='list',id],{stage}) {
  if(action==='check') {
    const report=await auditLessons();
    print('經驗條目 '+report.total+' 條，使用中 '+report.active+' 條',report.problems.length?report.problems.map(p=>'[要修] '+(p.file??'整體')+'　'+p.message):'格式與檢查對應都正確');
    if(report.problems.length) incomplete();
    return;
  }
  const {lessons,problems}=await loadLessons();
  if(action==='show') {
    const lesson=lessons.find(l=>l.id===id);
    if(!lesson) throw new Error('找不到經驗條目 '+(id??'（沒有指定）')+'。跑 knowledge list 可看全部。');
    return printJson(lesson);
  }
  if(action!=='list') throw new Error('knowledge 只支援 list、show <id>、check。');
  const shown=lessons.filter(l=>l.state==='active'&&(!stage||l.stage?.includes(stage)));
  print(shown.map(l=>l.id+'　'+l.title+'　['+(l.stage??[]).join(', ')+']'),shown.length?null:'沒有符合的經驗條目',problems.map(p=>'讀不出來　'+p.file));
}

async function runInstall(_args,{to}) {
  const {target,count}=await install(to);
  print('Installed the Skill ('+count+' files) at '+target,'No client settings changed. AX and live research labs stay in the full package.');
}

// positional: [min, max] arguments that are not options
const COMMANDS={
  doctor:{run:runDoctor,positional:[0,0],flags:['json'],usage:'doctor [--json]'},
  start:{run:runStart,positional:[1,1],options:['name','summary','url','api','mcp','lang'],usage:'start <新目錄> [--name 名稱] [--summary "使用者的原話或摘要"] [--url 網址] [--api OpenAPI檔案或網址] [--mcp 工具清單檔案] [--lang zh-TW]'},
  status:{run:runStatus,positional:[1,1],flags:['json'],usage:'status <專案目錄> [--json]'},
  check:{run:runCheck,positional:[1,1],flags:['json'],usage:'check <專案目錄> [--json]'},
  confirm:{run:runConfirm,positional:[2,2],options:['note','requests'],usage:'confirm <專案目錄> task|quota|delivery --note "使用者原話" [--requests 同意的請求總數，quota 才需要]'},
  capture:{run:runCapture,positional:[1,1],options:['base'],usage:'capture <專案目錄> --base 公開API網址'},
  trial:{run:runTrial,positional:[1,1],options:['design','split','runs','limit','budget'],usage:'trial <專案目錄> --design A [--runs 1] [--limit N] [--budget N]'},
  freeze:{run:runFreeze,positional:[1,1],usage:'freeze <專案目錄>'},
  verify:{run:runVerify,positional:[1,1],options:['runs','budget'],usage:'verify <專案目錄> [--runs 3，至少 2] [--budget N]'},
  review:{run:runReview,positional:[1,1],options:['design','case','round','verdict','note','by'],usage:'review <專案目錄> --design A --case 題目id --round 1 --verdict confirmed|misjudged --note "讀完回答後的理由" [--by 複核者]'},
  deliver:{run:runDeliver,positional:[1,1],usage:'deliver <專案目錄>'},
  knowledge:{run:runKnowledge,positional:[0,2],options:['stage'],usage:'knowledge [list|show <id>|check] [--stage 階段]'},
  install:{run:runInstall,positional:[0,0],options:['to'],usage:'install --to <skills 目錄>'}
};
export const projectUsage=Object.values(COMMANDS).map(c=>'  node cli.mjs '+c.usage);
export const isProjectCommand=name=>Object.hasOwn(COMMANDS,name);

export async function runProjectCommand(name,args) {
  const {run,positional:[min,max],options=[],flags=[],usage}=COMMANDS[name];
  const {_,...opts}=argumentsOf(args,options,flags);
  if(_.length<min||_.length>max) throw new Error('用法　node cli.mjs '+usage);
  await run(_,opts);
}
