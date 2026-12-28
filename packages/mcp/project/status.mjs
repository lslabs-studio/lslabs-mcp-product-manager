// Answers one question for an agent that knows nothing about this project: what do I do next?
import { join,resolve } from 'node:path';
import { exists } from '../../shared.mjs';
import { firstTask } from './checks-tasks.mjs';
import { check } from './checks.mjs';
import { operationsOf,splitOf } from './compile.mjs';
import { reviewStamp } from './confirm.mjs';
import { deliveryState } from './labels.mjs';
import { forStage,loadLessons } from './lessons.mjs';
import { listScores } from './review-text.mjs';
import { reviewOf } from './reviews.mjs';
import { alreadyVerified,brokenSeal,currentDev,currentVerification,practiceExtended,readSelection,sealMessage,verifications } from './runs.mjs';
import { arrangements,DEFAULT_RUNS,forecast,openBudget,roomForPractice } from './budget.mjs';
import { CLI,command,quote } from './command-line.mjs';
import { allPassed } from './freeze.mjs';
import { loadProject } from './store.mjs';
import { paceText } from './trial.mjs';
import { armsFor,openQuestions } from './verify.mjs';

const done=(detail)=>({state:'done',detail});
// Finished, but with a verdict the user has to hear about. It does not stop the next step.
const held=(detail)=>({state:'held',detail});
const todo=(detail,next)=>({state:'todo',detail,next});
const blocked=(detail,next)=>({state:'blocked',detail,next});
const blank=value=>!String(value??'').trim();
const first=(list,n=3)=>list.slice(0,n).map(f=>'發生什麼　'+f.where+'：'+f.message+'\n怎麼修　'+f.fix);

function environment({project}) {
  const {kind}=project.config.runner;
  if(kind==='claude') return done('會用 Claude 訂閱逐題實測');
  if(kind==='none') return done('不做真實模型測試，只檢查工具查不查得到資料');
  return blocked('project.json 的 runner.kind 是 '+kind+'，這一版不支援',{
    do:['跑 doctor 看這台電腦能用什麼','把 project.json 的 runner.kind 改成 doctor 建議的 claude 或 none'],files:['project.json'],command:'node '+quote(CLI)+' doctor',
    say:'我先確認這台電腦能不能請真的 AI 試用工具，不能的話也可以先做設計。'});
}

const FIRST_QUESTION='可以用一兩句話告訴我，你的產品是做什麼的？客人平常最常來問你什麼？有網址的話也可以直接貼給我。';

function product({project}) {
  const {name,summary}=project.config.product;
  if(!blank(name)&&!blank(summary)) return done(name);
  if(!blank(summary)) return todo('知道產品做什麼，還沒有名稱',{
    do:['使用者說過名稱就填進 project.json 的 product.name。沒說過才用下面那句話問，不要再問產品是做什麼的'],files:['project.json'],command:null,
    say:'你剛才說的我記下來了。這個產品或店家的名稱是什麼？'});
  if(project.config.sources.length) return todo('有資料了，還沒整理成產品介紹',{
    do:['讀 sources/ 裡的內容，用一兩句話寫出產品賣什麼、客人是誰、資料現在放在哪裡，填進 project.json 的 product.name 和 product.summary',
      '使用者已經說過或資料裡已經有的，不要再問。真的缺一件事時，只問那一件'],files:['project.json'],command:null,
    say:'我先讀你給的資料，整理成一兩句話，再請你看對不對。'});
  return todo('還不知道產品是什麼',{
    do:['用一兩句話寫出產品賣什麼、客人是誰、資料現在放在哪裡，填進 project.json 的 product.name 和 product.summary',
      '內容有不確定的地方，用下面那句話問使用者，不要自己編'],files:['project.json'],command:null,
    say:FIRST_QUESTION});
}

function task({project,errors}) {
  if(!project.tasks.length&&!errors.task.length) return todo('還沒有候選任務',{
    do:['依產品內容列出 3 到 6 件客人可能想請 AI 幫忙的事，寫進 tasks.json','只挑一件只查資料、答案核對得到的當 first，其餘寫 later 或 never 並附原因'],
    files:['tasks.json'],command:command('check',project.root),
    say:'我會先列出幾件客人可能想請 AI 幫忙的事，再建議一件最適合先做的，請你幫我確認。'});
  if(errors.task.length) return blocked('任務清單有 '+errors.task.length+' 個地方要修',{
    do:first(errors.task),files:['tasks.json'],command:command('check',project.root),
    say:'我在整理任務清單，等一下會請你確認先做哪一件。'});
  const chosen=firstTask(project),{task:confirmed}=project.config.confirmations;
  if(confirmed&&(!confirmed.task||confirmed.task===chosen.id)) return done('先做「'+chosen.title+'」');
  return todo('任務選好了，還沒問過使用者',{
    do:['把下面那句話說給使用者聽，等他回答','他同意後，把他的原話填進 --note 執行指令。他想換別件事，就改 tasks.json'],files:[],
    command:command('confirm',project.root,'task','--note','"使用者的原話"'),
    say:'我建議先讓 AI 幫客人做這件事：「'+chosen.title+'」。原因是'+(chosen.reason||'它只查資料，做錯了也容易發現')+'。這樣可以嗎？'});
}

// An import marks every tool that was not labelled read-only. The mark goes away once someone has looked.
function importReview(project) {
  const waiting=project.operations.filter(op=>op.effect==='write'&&!blank(op.review)).map(op=>op.name);
  if(!waiting.length) return null;
  return todo('匯入的操作有 '+waiting.length+' 個還沒確認是只讀還是會改資料',{
    do:['逐一看這些操作的說明和參數，判斷它是只讀資料，還是會新增、修改、刪除或送出東西：'+waiting.join('、'),
      '確定只讀資料的，在 operations.json 把 effect 改成 read，並刪掉 review','真的會改資料、或看不出來的，effect 留著 write，不接進任何設計，只刪掉 review 代表看過了','第一個任務用不到的操作，直接從 operations.json 移除。原始清單還在 sources/tools.json'],
    files:['operations.json'],command:command('check',project.root),
    say:'我在逐一確認你現有的工具，哪些只是查資料、哪些會改到東西。會改東西的這次先不開放。'});
}

function backend({project,errors}) {
  const {mode,base}=project.config.backend,file=errors.design.filter(f=>f.where==='operations.json');
  const review=importReview(project);
  if(review) return review;
  if(file.length) return blocked('後端能力清單有 '+file.length+' 個地方要修',{do:first(file),files:['operations.json'],command:command('check',project.root),
    say:'我在整理你的系統現在查得到哪些資料。'});
  if(!project.operations.some(op=>op.effect==='read')) return todo('還沒寫出要查哪些資料',{
    do:['對照 first 任務的 needs，把需要的查詢寫進 operations.json。已經有的功能 status 寫 existing，還沒做的寫 planned','會改資料的功能 effect 寫 write，只記錄、不開放'],
    files:['operations.json'],command:command('check',project.root),
    say:'要回答這個問題，需要查得到一些資料。你現在是用什麼記這些資料的？系統、試算表、還是人工記？沒有系統也沒關係，我可以先用模擬資料試。'});
  const replies=errors.cases.filter(f=>f.where==='fixtures.json');
  if(replies.length) return blocked('測試資料有 '+replies.length+' 個地方要修',{do:first(replies),files:['fixtures.json'],command:command('check',project.root),
    say:'我在檢查測試資料有沒有缺漏，不需要你處理。'});
  if(mode==='live-readonly') {
    if(!blank(base)) return done('讀公開資料 '+base);
    return todo('還沒填公開 API 的網址',{do:['把公開、免登入的 API 網址填進 project.json 的 backend.base。需要登入的話，把 backend.mode 改回 fixtures，改用模擬資料'],files:['project.json'],command:null,
      say:'你的資料有公開、不用登入就能查的網址嗎？沒有的話，我先用模擬資料來試。'});
  }
  if(mode!=='fixtures') return blocked('backend.mode 是 '+mode+'，只支援 fixtures 或 live-readonly',{do:['把 project.json 的 backend.mode 改成 fixtures'],files:['project.json'],command:null,say:'我在修正專案設定，不需要你處理。'});
  if(project.fixtures.length) return done(project.operations.length+' 項後端能力，'+project.fixtures.length+' 筆模擬資料');
  return todo('還沒有測試用的資料',{
    do:['在 fixtures.json 替每個查詢準備幾組模擬資料：有結果、沒有結果，以及至少一筆 error（查不到）','若 API 是公開免登入的，也可以把 backend.mode 改成 live-readonly 並填 base，之後用 capture 取得真實資料'],
    files:['fixtures.json'],command:command('check',project.root),
    say:'我會先做一份模擬資料來測試，不會碰到你的真實系統。你如果有真實但不含個資的例子，可以給我一兩筆，會更準。'});
}

function design({project,errors}) {
  const labels=project.designs.map(d=>d.label);
  if(!labels.includes('A')&&!errors.design.some(f=>f.where==='designs/A.json')) return todo('還沒有對照版',{
    do:['建立 designs/A.json：把這個任務用得到的查詢操作各包成一個工具，名稱和說明照原本的，不合併'],files:['designs/A.json'],command:command('check',project.root),
    say:'我先做一個最直接的版本當對照，再做一個照客人問法設計的版本，兩個比比看。'});
  if(errors.design.length) return blocked('設計有 '+errors.design.length+' 個地方要修',{do:first(errors.design),files:[...new Set(errors.design.map(f=>f.where))],command:command('check',project.root),
    say:'我在修正工具設計裡的錯誤，不需要你處理。'});
  if(!labels.includes('B')) return todo('還沒有任務導向版',{
    do:['建立 designs/B.json：照客人會怎麼問來設計，盡量一個工具就回答完。說明要寫清楚什麼時候用、缺什麼要先問、查不到怎麼交代、不能做什麼','題庫已經寫好了，不要把題目的句子抄進說明'],files:['designs/B.json'],command:command('check',project.root),
    say:'接下來我會照客人真正的問法，設計一個更好用的版本。'});
  return done(labels.join('、')+' 共 '+labels.length+' 版');
}

const verdictOf=delivered=>delivered.evidence?'現有 delivery/ 的證據來自驗收 '+delivered.evidence.verification+'，不是目前的內容。':'';

function sealed({project,broken,delivered}) {
  return blocked(sealMessage(broken)+(delivered.evidence?'。'+verdictOf(delivered):''),{
    do:['要重新驗收，就把 cases.json 的 test 題換成一批新的：id、問句、查詢條件都不能和用過的重複，並準備對應的測試資料','不打算重新驗收，就把內容改回驗收當時的樣子，原本的成績仍然有效'],
    files:['cases.json','fixtures.json'],command:command('check',project.root),
    say:'內容改過了，而之前那批考題的成績我已經看過，不能再拿來當驗收。我會換一批新題目重考。'+(delivered.evidence?'在那之前，你手上的報告對應的是改之前的版本。':'')});
}

// Public data comes in two steps: save the replies first, then read the correct answers from them.
function publicData({project,errors}) {
  const {mode,base}=project.config.backend,gaps=errors.cases.filter(f=>f.awaits);
  if(mode!=='live-readonly'||!gaps.length||gaps.length<errors.cases.length) return null;
  if(gaps.some(f=>f.awaits==='capture')) return todo('題目要查什麼寫好了，還沒取得對應的公開資料',{
    do:['執行指令，把每一題要查的公開資料存下來。正確答案（answer）現在空著沒關係，抓到資料後再填'],files:[],command:command('capture',project.root,'--base',quote(base??'')),
    say:'我要去公開網址查幾筆資料存下來，只讀取，不會登入也不會修改任何東西。'});
  return todo('公開資料存好了，還有 '+gaps.length+' 題沒寫正確答案',{
    do:['打開 fixtures.json，依抓到的資料替這些題目填 expect.answer 的 include 或 include_any：\n'+gaps.map(f=>f.message).join('\n')],files:['cases.json'],command:command('check',project.root),
    say:'資料拿到了，我現在依真實資料寫下每一題的正確答案。'});
}

function cases(context) {
  const {project,errors,broken,used}=context,live=project.config.backend.mode==='live-readonly';
  if(!project.cases.length&&!errors.cases.length) return todo('還沒有題庫',{
    do:['在 cases.json 寫題目。用客人的口吻，分 dev（練習）和 test（驗收）兩組，條件不要重複','每組都要有查得到的、該追問的、該拒絕的；test 建議 12 題以上，並放一題查不到資料的情況','題目有「今天」「這週六」這類說法時，把 project.json 的 today 填成固定日期，例如 2027-01-06',
      ...(live?['先寫好每題的 expect.backend，answer 可以空著。用 capture 抓到公開資料後，再依資料填答案']:[])],
    files:['cases.json'],command:command('check',project.root),
    say:'我會出一些客人可能會問的題目來考 AI，包括故意少講資訊、或要求它做不到的事。你記得哪些真實的客人問句嗎？去掉姓名電話後可以給我。'});
  if(broken) return sealed(context);
  if(used) return blocked('驗收之後，練習題或選版結果又改過。這批驗收題已經看過成績，不能重新選版',{
    do:['把練習題和 selection.json 改回驗收當時的樣子','或者把 cases.json 的 test 題整批換成新的，再重跑練習、選版、驗收'],files:['cases.json'],command:command('check',project.root),
    say:'練習題改過了，要重新選版的話，我得另外出一批沒用過的題目來驗收。'});
  const waiting=publicData(context);
  if(waiting) return waiting;
  const wrong=live&&errors.cases.some(f=>!f.awaits)?errors.cases.filter(f=>!f.awaits):errors.cases;
  if(wrong.length) return blocked('題庫有 '+wrong.length+' 個地方要修',{do:first(wrong),files:['cases.json','fixtures.json'],command:command('check',project.root),
    say:'我在檢查考題有沒有出錯，不需要你處理。'});
  return done('練習 '+splitOf(project,'dev').length+' 題，驗收 '+splitOf(project,'test').length+' 題');
}

const usesModel=project=>project.config.runner.kind!=='none';
const announce=(project,budget,questions)=>usesModel(project)?'我現在請真的 AI 作答，這一步大約 '+questions+' 次，在你同意的 '+budget.agreed+' 次以內，不用再確認。'
  :'我會檢查每個版本的工具查不查得到題目要的資料，不會用到 AI 額度。';

// The user is asked once for the whole flow, and again only when the agreed number would not be enough.
function askQuota(project,budget,{planned,most}) {
  const again=budget.agreed!==null;
  const range=most>planned?'全部做完大約要問 '+planned+' 次；如果中間需要再改一版，最多大約 '+most+' 次':'全部做完大約要問 '+planned+' 次';
  return todo(again?'接下來會超過使用者同意的 '+budget.agreed+' 次請求':'還沒問過使用者能不能用訂閱額度',{
    do:['把下面那句話說給使用者聽，等他回答。整個流程只需要問這一次，沒超過同意的次數就不必再問','他同意後，把他的原話填進 --note 執行指令。他同意的次數不同，就改 --requests，這是從專案開始累計的總數。他說的上限比預估少時照他的數字記，不要請他提高，status 會列出上限內做得到的安排',
      '他不想用額度，就把 project.json 的 runner.kind 改成 none 再繼續'],files:[],
    command:command('confirm',project.root,'quota','--requests',most,'--note','"使用者的原話"'),
    say:(again?'原本說好的 '+budget.agreed+' 次不夠用，目前已經問了 '+budget.used+' 次。從頭算起，':'接下來我會請真的 AI 一題一題試用這些工具，用的是你的 Claude 訂閱額度。')+range+'。可以開始嗎？不想用也沒關係，我可以只檢查工具查不查得到資料。'});
}

const pace=(project,questions)=>usesModel(project)?[paceText(questions)]:[];

const describePlan=({revision,settled,runs,test,fewer,total})=>[settled?'':revision?'可以再做一版修訂版':'不做修訂版',fewer?'驗收題減到 '+test+' 題以內':'','驗收每題 '+runs+' 輪'+(runs<DEFAULT_RUNS?'（verify --runs '+runs+'）':'')]
  .filter(Boolean).join('，')+'，做完總共 '+total+' 次';
const planList=plans=>plans.map(plan=>'- '+describePlan(plan)).join('\n');

// A reminder while practising, so a revision is not started that the agreed number cannot carry to the end.
function withinLimit(project,budget,waiting) {
  if(!usesModel(project)||budget.agreed===null||forecast(project,{used:budget.used,waiting}).most<=budget.agreed) return [];
  const plans=arrangements(project,{used:budget.used,agreed:budget.agreed,waiting});
  return ['使用者同意的上限是 '+budget.agreed+' 次，不要請他提高。'+(plans.length?'上限內做得到的安排：\n'+planList(plans):'照目前的題數做不完驗收，要先減少題目')];
}

// Nothing fits any more. Only then is it the user's turn to choose.
const outOfRoom=(project,budget)=>todo('使用者同意的 '+budget.agreed+' 次不夠完成接下來的實測',{
  do:['已經用了 '+budget.used+' 次，減到最少的題數和輪數也放不進上限。不要請使用者提高次數，把下面的狀況告訴他','他選擇不再用額度時，把 project.json 的 runner.kind 改成 none，再重跑練習、選版、驗收。報告會寫明沒有做真實模型驗收','他自己主動說可以增加時，才用 confirm quota 記下新的總數'],
  files:['project.json'],command:null,
  say:'你說的 '+budget.agreed+' 次額度不夠把正式考試做完，我不會超過。剩下的部分可以改成只檢查工具查不查得到資料，不再用額度，報告會寫清楚哪些沒測。這樣可以嗎？'});

// The user already named a limit, so the plan shrinks to fit it instead of the question being asked again.
function fitVerification(project,budget,selected) {
  const [plan]=arrangements(project,{used:budget.used,agreed:budget.agreed,arms:armsFor(selected).length});
  if(!plan) return outOfRoom(project,budget);
  const say='你說最多 '+budget.agreed+' 次，所以正式考試每題改考 '+plan.runs+' 輪'+(plan.fewer?'，題目也減到 '+plan.test+' 題':'')+'，全部做完總共 '+plan.total+' 次，不會超過。輪數比較少，報告會寫明。';
  const limit='使用者同意的上限是 '+budget.agreed+' 次，已經用了 '+budget.used+' 次。不要請他提高，在上限內這樣做：'+describePlan(plan);
  if(plan.fewer) return todo('驗收要縮小才不會超過使用者同意的 '+budget.agreed+' 次',{
    do:[limit,'還沒有任何驗收成績，可以刪減 cases.json 的 test 題。先刪情況重複的，保留該查的、該追問的、該婉拒的和一題查不到資料的，不要只留簡單的題目'],files:['cases.json'],command:command('check',project.root),say});
  return todo('還沒用驗收題測過，預設的 '+DEFAULT_RUNS+' 輪會超過使用者同意的 '+budget.agreed+' 次',{
    do:[limit,'執行指令。驗收題只能用一次，跑完就不要再改設計或題目',paceText(openQuestions(project,selected,null,plan.runs))],files:[],command:command('verify',project.root,'--runs',plan.runs),say});
}

function trials({project,latest,budget}) {
  const waiting=project.designs.filter(d=>!latest[d.label]).map(d=>d.label);
  if(!waiting.length) return done(project.designs.map(({label})=>label+' '+latest[label].score.pass+'/'+latest[label].score.total).join('，'));
  const questions=splitOf(project,'dev').length*waiting.length;
  if(usesModel(project)&&budget.agreed===null) return askQuota(project,budget,forecast(project,{used:budget.used,waiting:waiting.length}));
  if(usesModel(project)&&!budget.covers(questions)) return outOfRoom(project,budget);
  return todo('還沒有目前內容成績的版本：'+waiting.join('、'),{
    do:['執行指令，讓 '+waiting[0]+' 版做一次練習題',...pace(project,splitOf(project,'dev').length),...withinLimit(project,budget,waiting.length)],files:[],command:command('trial',project.root,'--design',waiting[0]),
    say:announce(project,budget,questions)});
}

const HARDER=3;
// Every version passed everything. One harder batch is worth trying, after that the tie rules decide.
function undecided({project,budget,extended}) {
  const extra=(splitOf(project,'dev').length+HARDER)*project.designs.length;
  if(!extended&&roomForPractice(project,{used:budget.used,agreed:budget.agreed,extra})) return todo('每一版都全部通過，這份練習題分不出高下',{
    do:['這份練習題分不出高下，補 2 到 3 題更難的練習題（不同參數組合）再測一次。在 cases.json 加新的 dev 題，原本的題目留著，並在 fixtures.json 準備對應的測試資料',
      '更難的題目例如：一次問兩件事、要查好幾筆才答得完、其中一筆沒查成、很像做得到但其實做不到。條件不能和 test 題重複，也不要去看 test 題的成績','補完後每一版都重跑 trial。只需要補這一次，再全部通過就直接選版'],
    files:['cases.json','fixtures.json'],command:command('check',project.root),
    say:'每個版本的練習題都全部答對，還看不出哪個比較好。我再出兩三題比較難的，讓每一版重考一次，最多大約 '+extra+' 次，在你同意的 '+budget.agreed+' 次以內。'});
  return todo('每一版都全部通過，練習題沒有分出高下',{
    do:[(extended?'已經補過更難的練習題，各版仍然全部通過，不用再補':'使用者同意的次數不夠再補練習題，不要請他提高')+'。執行指令，依平手時的順序選版：用工具次數少、說明短、都一樣就留較早的版本','向使用者說明練習題沒有分出高下，不要說選出的版本比較準。報告也會這樣寫'],files:[],command:command('freeze',project.root),
    say:'每個版本的練習題都全部答對，分不出誰比較準。我先選用工具次數較少、比較精簡的版本，再用沒看過的題目正式驗收。'});
}

function freezing({project,selection,budget,latest,extended}) {
  if(selection.current) return done('選出 '+selection.selection.selected+' 版');
  if(usesModel(project)&&allPassed(project.designs.map(d=>latest[d.label].score))) return undecided({project,budget,extended});
  return todo(selection.selection?'選版之後內容又改過，要重新選':'還沒選出要驗收的版本',{
    do:['先看練習題的失敗原因。想再改一次，就建立 designs/R1.json，只改一個地方，填好 parent 和 change，再跑 trial','不再改了，就執行指令選版。選定後才會用到驗收題',...withinLimit(project,budget,0)],files:[],command:command('freeze',project.root),
    say:'練習題做完了，我會挑表現最好的版本，再用沒看過的題目正式驗收。'});
}

function verification({project,verified,selection,budget}) {
  if(verified?.summary&&!verified.summary.unfinished) {
    const {hold,reason}=verified.summary.decision;
    return hold?held('驗收做完了，結論是先不要採用。'+reason):done(reason);
  }
  const count=openQuestions(project,selection.selection.selected,verified),total=budget.used+count;
  if(usesModel(project)&&budget.agreed!==null&&!verified&&!budget.covers(count)) return fitVerification(project,budget,selection.selection.selected);
  if(usesModel(project)&&!budget.covers(count)) return askQuota(project,budget,{planned:total,most:total});
  return todo(verified?'驗收還沒跑完，有題目沒測成':'還沒用驗收題測過',{
    do:[verified?'再跑一次同樣的指令，會接著補測，已有結果的題目不會重問':'執行指令。驗收題只能用一次，跑完就不要再改設計或題目',...pace(project,count)],files:[],command:command('verify',project.root),
    say:announce(project,budget,count)});
}

const REDO='再改一版：建立 designs/R1.json（已經有就用下一個號碼），只改一個地方，並把 cases.json 的 test 題整批換成新的（新的 id、問句、參數組合），再重跑練習、選版、驗收';

function afterHold({project,verified,review}) {
  const {reason}=review.decision;
  return todo('驗收結論是先不要採用，還沒產生報告',{
    do:['先看 runs/test/'+verified.id+'/ 裡沒過的題目，想清楚是哪一類情況還不行',handoffReminder(project),'路一，照實交付：執行指令。報告最上面會寫明先不要正式開放，以及原因','路二，'+REDO+'。沒有把握時先走路一，交付之後仍然可以再改'],
    files:[],command:command('deliver',project.root),
    say:'正式考試的結果是先不要採用，原因是：'+reason+'。我會先照實整理成報告給你，裡面會寫清楚哪裡還不行。你想繼續改的話也可以，我會另做一版，再出一批新題目重考。'});
}

// The descriptions are only notes for the engineer, so adding them now does not touch the sealed designs.
function missingReturns(project,label) {
  const used=operationsOf(project.designs.find(d=>d.label===label).draft);
  const names=project.operations.filter(op=>used.includes(op.name)&&op.status==='planned'&&!op.returns?.length).map(op=>op.name);
  return names.length?['先在 operations.json 替 '+names.join('、')+' 補上 returns，寫出回傳的每個欄位是什麼意思。工程師會照這個做，補了不影響驗收成績']:[];
}

// The owner often mentions things only in conversation. Without a written note the engineer never hears them.
function handoffReminder(project) {
  const {length}=project.config.handoff,what='使用者說過、工程師需要知道的事，例如系統只在某台電腦上跑還沒放上網路、哪些數字要再確認';
  return length?'project.json 的 handoff 已經寫了 '+length+' 件要告訴工程師的事。對照 sources/ 和對話看有沒有漏掉'+what:'把'+what+'，寫進 project.json 的 handoff（文字陣列，一件一筆），會印在 next-steps.md 最前面。真的沒有就不用寫';
}

const opening=text=>{
  const flat=String(text??'').replace(/\s+/g,' ').trim();
  return flat.length>70?flat.slice(0,70)+'…':flat||'（沒有回答）';
};
const pendingLine=row=>'- '+row.design+' 版　'+row.id+'　第 '+row.round+' 輪　原判定沒過，因為'+row.reasons.map(r=>r.text).join('；')+'\n  回答　'+opening(row.answer);

// Text matching misjudges, so every failed answer is read before anybody sees a score.
function reviewing({project,verified,review}) {
  const {broken,assessment:{pending,changed,scores},decision}=review,folder='runs/test/'+verified.id+'/';
  if(broken.length) return blocked('複核紀錄第 '+broken.join('、')+' 行讀不出來',{
    do:['打開 '+folder+'reviews.jsonl 修好那幾行，每行要是一筆完整的 JSON。修不好就刪掉那一行，再重新登記'],files:[folder+'reviews.jsonl'],command:null,say:'我在整理讀過的紀錄，不需要你處理。'});
  if(pending.length) return todo('還有 '+pending.length+' 題次沒過的回答沒讀過',{
    do:['文字比對會誤判。打開 '+folder+' 讀每一題的完整回答，對照題目和測試資料，判斷原判定對不對','每個題次登記一次：原判定正確用 confirmed，錯了用 misjudged，--note 寫讀完回答後的理由。登記不會改變原始成績和選版',
      '也掃一眼和使用者最在意的事有關的「通過」題次，發現其實答錯，同樣登記 misjudged。算通過但有疑慮的，用 confirmed 並把疑慮寫進 --note，報告會另外列出來','還沒複核的題次：\n'+pending.map(pendingLine).join('\n')],
    files:[],command:command('review',project.root,'--design',pending[0].design,'--case',quote(pending[0].id),'--round',pending[0].round,'--verdict','"confirmed 或 misjudged"','--note','"讀完回答後的理由"'),
    say:'考完了。有 '+pending.length+' 次沒過，我會把 AI 的回答一則一則讀過，分清楚是真的答錯，還是電腦比對用字時認錯了。讀完再把結果寫進報告。'});
  const detail=changed.length?'沒過的回答都讀過了，改判 '+changed.length+' 題次'+'，'+listScores(scores):verified.summary.arms.some(label=>verified.summary.scores[label].fail)?'沒過的回答都讀過了，沒有改判':'沒有沒過的題次';
  return decision.hold&&!verified.summary.decision.hold?held(detail+'。結論改成先不要採用，'+decision.reason):done(detail);
}

function delivery({project,delivered,verified,review}) {
  const {hold}=review.decision;
  if(!delivered.exists&&hold) return afterHold({project,verified,review});
  if(!delivered.exists) return todo('還沒產生交付資料夾',{do:[...missingReturns(project,verified.summary.decision.label),handoffReminder(project),'執行指令產生報告、工具和接入說明'],files:['project.json'],command:command('deliver',project.root),
    say:'測完了，我來整理一份看得懂的報告給你。'});
  if(delivered.problems.length) return blocked('交付內容要重做：'+delivered.problems[0],{
    do:['把 delivery 資料夾改名成 delivery-old，再執行指令'],files:['delivery/'],command:command('deliver',project.root),
    say:'內容有更新，我重新產生一份報告。'});
  const {delivery:confirmed}=project.config.confirmations;
  if(confirmed&&confirmed.design===delivered.evidence.designHash&&confirmed.verification===delivered.evidence.verification
    &&(confirmed.reviews??reviewStamp({}))===reviewStamp(delivered.evidence)) return done('使用者看過並同意');
  return todo('交付好了，還沒給使用者看',{
    do:['直接在對話中交付成果與限制，不要求開啟檔案','他看過同意後，把他的原話填進 --note 執行指令'],files:['delivery/README.md'],
    command:command('confirm',project.root,'delivery','--note','"使用者的原話"'),
    say:(hold?'我的建議是先不要正式開放。':'以下是我建議的設計。')+'接下來說明結果、依據和限制，有意見可直接回覆。'});
}

const STAGES=[
  ['environment','環境',environment,'talk'],['product','認識產品',product,'talk'],['task','選定任務',task,'tasks'],
  ['backend','資料來源',backend,'design'],['cases','題庫',cases,'cases'],['design','工具設計',design,'design'],
  ['trial','練習題實測',trials,'trial'],['freeze','選版',freezing,'trial'],['verify','驗收',verification,'trial'],['review','複核',reviewing,'trial'],['deliver','交付',delivery,'deliver']
];

// Without a model there are no answers to read.
const stagesFor=project=>STAGES.filter(([id])=>id!=='review'||usesModel(project));

const FINISHED={stage:'finished',title:'全部完成',do:['把 delivery 資料夾和 next-steps.md 交給工程師','接上真實系統後，另開一個新專案重測'],files:['delivery/next-steps.md'],command:null,
  say:'這一輪完成了。接下來把 delivery 資料夾交給工程師，裡面有寫要做什麼。接上真實系統後，我可以再幫你測一次。'};

const FINISHED_ON_HOLD={...FINISHED,title:'全部完成，結論是先不要採用',do:['把 delivery 資料夾和 next-steps.md 交給工程師，並說明目前還不能正式開放','使用者想繼續改的話，'+REDO],
  say:'這一輪完成了，結論是先不要正式開放，原因寫在報告最上面。想繼續改的話，我可以另做一版，再出一批新題目重考。'};

const briefFor=(lessons,topic)=>forStage(lessons,topic).map(({id,title,rule})=>({id,title,rule}));

export async function status(project,{lessons}={}) {
  const known=lessons??(await loadLessons()).lessons;
  const {findings,warnings}=await check(project,{lessons:known});
  const errorsIn=stage=>findings.filter(f=>f.severity==='error'&&f.stage===stage);
  const runs=await verifications(project),selection=await readSelection(project),budget=await openBudget(project);
  const context={project,errors:{task:errorsIn('task'),design:errorsIn('design'),cases:errorsIn('cases')},
    broken:brokenSeal(project,runs),used:!selection.current&&alreadyVerified(project,runs),budget,latest:await currentDev(project),extended:await practiceExtended(project),selection,
    verified:selection.current?currentVerification(project,runs,selection.selection.selected):null,delivered:await deliveryState(project)};
  if(context.verified?.summary) context.review=await reviewOf(project,context.verified);
  const stages=[];
  let next=null;
  for(const [id,title,judge,topic] of stagesFor(project)) {
    // Later stages depend on earlier ones, so their own verdict would only distract.
    if(next) {stages.push({id,title,state:'waiting',detail:'等前面的步驟'});continue;}
    const result=judge(context);
    stages.push({id,title,state:result.state,detail:result.detail});
    if(!['done','held'].includes(result.state)) next={stage:id,title,topic,...result.next};
  }
  const {used,limit}=budget;
  const {topic='deliver',...step}=next??(stages.some(s=>s.state==='held')?FINISHED_ON_HOLD:FINISHED);
  return {product:project.config.product.name,root:project.root,stages,next:step,warnings,budget:{used,limit},
    lessons:briefFor(known,topic)};
}

// What to do when the folder is missing or project.json cannot be read.
function withoutProject(root,started,occupied,reason,lessons) {
  const next=started?{title:'修好專案設定',do:['修好 project.json。'+reason],files:['project.json'],command:null,say:'專案設定檔有點問題，我先修好它。'}
    :{title:'建立專案',do:['還不知道產品是什麼時，先用下面那句話問使用者。他已經說過就不用再問。他沒說、但工作資料夾裡有看得出產品的文件時，先讀文件，改問一題附建議答案的確認句，例如「你的產品是 X，客人最常問 Y，這樣對嗎？」',(occupied?'這個目錄已經有別的內容，換一個新的目錄名稱再':'')+'建立專案，把他的原話放進 --summary。有網址就加 --url，有 API 文件就加 --api，都沒有也可以直接開始'],files:[],
      command:command('start',occupied?root+'-ai-tools':root,'--name','"產品名稱"','--summary','"使用者的原話"'),say:FIRST_QUESTION};
  const stages=STAGES.map(([id,title],i)=>({id,title,state:i?'waiting':started?'blocked':'todo',detail:i?'等前面的步驟':started?'專案設定讀不出來':'還沒建立專案'}));
  return {product:'',root,stages,next:{stage:'environment',...next},warnings:0,budget:null,lessons:briefFor(lessons,'talk')};
}

// Works even before there is a project, so an agent can always begin by asking for status.
export async function statusAt(dir,options) {
  const root=resolve(dir),started=await exists(join(root,'project.json'));
  let project;
  try { project=await loadProject(root); }
  catch(e) {
    const {lessons}=options??await loadLessons();
    return withoutProject(root,started,!started&&await exists(root),e.message,lessons);
  }
  return status(project,options);
}
