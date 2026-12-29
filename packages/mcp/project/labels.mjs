// States what was measured, what was simulated and what nobody has checked yet.
import { join } from 'node:path';
import { exists,read } from '../../shared.mjs';
import { casesHash,designHashes,lookupsOf,operationsOf } from './compile.mjs';
import { readReviews } from './reviews.mjs';
import { parseFile,sameCall,stable } from './store.mjs';

const DATA_TEXT={
  simulated:'測試用的資料是模擬的，沒有接過真實系統。',
  recorded:'測試用的資料是從公開來源取得後存下來重放的，不是即時查詢。',
  mixed:'測試用的資料一部分是從公開來源存下來的，一部分是模擬的。'
};
export const OFFLINE_SCOPE='未做真實模型測試。只檢查工具能否送出指定查詢，包含模擬失敗的情境，未核對回傳資料的正確性。';
const MODEL_TEXT={
  measured:'成績是把題目一題一題交給真實的 AI 作答後算出來的。',
  offline:OFFLINE_SCOPE
};

// Only a tag next to the owner's own reason. The longer text is for tasks without one.
const RISK={read:{tag:'查詢'},write:{tag:'修改資料',todo:'會改資料，要先有本人確認、權限控管，並防止重複送出'},
  money:{tag:'金流',todo:'會動到錢，要先有登入、付款確認，並防止重複扣款'},'personal-data':{tag:'個人資料',todo:'牽涉個人資料，要先決定誰能看、怎麼證明是本人'}};
export function deferredText({title,risk,reason}) {
  const {tag=risk,todo='沒有寫原因'}=RISK[risk]??{};
  return {title:'「'+title+'」（'+tag+'）',reason:(String(reason??'').trim()||todo).replace(/[。.]+$/,'')+'。'};
}

export function labelsFor(project,label,kind) {
  const wanted=project.cases.flatMap(lookupsOf);
  const used=project.fixtures.filter(f=>wanted.some(call=>sameCall({op:f.tool,args:f.args},call)));
  const recorded=used.filter(f=>f.captured_at).length;
  const data=!recorded?'simulated':recorded===used.length?'recorded':'mixed';
  const {draft}=project.designs.find(d=>d.label===label);
  const names=new Set(operationsOf(draft));
  const planned=project.operations.filter(op=>names.has(op.name)&&op.status==='planned').map(op=>op.name);
  const model=kind==='model'?'measured':'offline';
  const unverified=['沒有用真實客人的對話測過。','只測查詢，沒有測訂購、付款、修改這類會改資料的動作。'];
  if(planned.length) unverified.unshift('這些後端功能還沒做出來：'+planned.join('、')+'。');
  if(data!=='recorded') unverified.unshift('接上真實系統後，資料格式、速度和錯誤情況可能不同。');
  if(model==='measured'&&project.designs.some(d=>d.draft.tools.length>1)) unverified.push('測試時換過工具的排列順序，但 Claude Code 會照名稱重新排序，所以還不能排除 AI 只是偏好排在前面的工具。');
  if(model==='offline') unverified.unshift('AI 會不會選對工具、該追問時會不會追問，都還沒測。');
  return {data,model,planned,dataText:DATA_TEXT[data],modelText:MODEL_TEXT[model],unverified};
}

export async function deliveryState(project) {
  const dir=join(project.root,'delivery'),file=join(dir,'evidence.json');
  if(!await exists(dir)) return {exists:false,problems:[]};
  if(!await exists(file)) return {exists:true,problems:['delivery 裡沒有 evidence.json，可能沒有產生完成']};
  let evidence;
  try { evidence=await parseFile(file); }
  catch(e) { return {exists:true,problems:['evidence.json 讀不出來。'+e.message]}; }
  const problems=[],hashes=designHashes(project);
  if(!hashes[evidence.design]||hashes[evidence.design]!==evidence.designHash) {
    return {exists:true,evidence,problems:['交付後設計又改過，這份交付已經過期']};
  }
  if(stable(labelsFor(project,evidence.design,evidence.kind))!==stable(evidence.labels)) problems.push('實測、模擬與未驗證的標示和專案現況不符');
  if(evidence.testHash!==casesHash(project,'test')) problems.push('驗收題或測試資料在交付後改過。這份交付的證據來自驗收 '+evidence.verification+'，和目前的內容不符');
  const {entries}=await readReviews(project,evidence.verification);
  if(stable(evidence.review?.entries??[])!==stable(entries)) problems.push('交付之後又登記了複核，報告裡的複核結果不是最新的');
  if(stable(evidence.handoff??[])!==stable(project.config.handoff)) problems.push('要告訴工程師的事（project.json 的 handoff）在交付後改過，next-steps.md 還是舊的');
  const page=join(dir,'index.html'),html=await exists(page)?await read(page):'';
  const shown=[evidence.labels?.dataText,evidence.labels?.modelText,...evidence.labels?.unverified??[]];
  if(shown.some(text=>!text||!html.includes(text))) problems.push('報告裡少了實測、模擬或未驗證的說明');
  return {exists:true,evidence,problems};
}
