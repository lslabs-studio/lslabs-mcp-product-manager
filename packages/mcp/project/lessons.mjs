// Reads knowledge/lessons. Reading is tolerant: a half-written lesson must never stop a project.
import { basename,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHECKS } from './catalog.mjs';
import { filesIn,isDate,parseFile } from './store.mjs';

const LESSONS=fileURLToPath(new URL('../../../knowledge/lessons/',import.meta.url));
const KINDS=['finding','sop','external'];
const STAGES=['tasks','design','cases','trial','deliver','talk'];
const STRENGTHS=['measured','synthetic','single-model','practice','external'];

export async function loadLessons(dir=LESSONS) {
  const lessons=[],problems=[];
  for(const name of await filesIn(dir,/\.json$/i)) {
    try {
      const lesson=await parseFile(join(dir,name));
      if(lesson===null||typeof lesson!=='object'||typeof lesson.id!=='string') throw new SyntaxError('缺少 id');
      lessons.push({...lesson,file:name});
    } catch(e) {
      if(!(e instanceof SyntaxError)) throw e;
      problems.push({file:name,message:'讀不出來。'+e.message});
    }
  }
  return {lessons,problems};
}

const active=lessons=>lessons.filter(l=>l.state==='active');
export const forStage=(lessons,stage)=>active(lessons).filter(l=>Array.isArray(l.stage)&&l.stage.includes(stage));
export const forCheck=(lessons,id)=>active(lessons).filter(l=>l.check===id).map(l=>l.id);

const isText=value=>typeof value==='string'&&value.trim()!=='';
function isHttps(value) {
  return URL.canParse(value??'')&&new URL(value).protocol==='https:';
}

function evidenceProblems(evidence) {
  if(evidence===null||typeof evidence!=='object') return ['缺少 evidence'];
  const found=[];
  for(const key of ['summary','limits']) if(!isText(evidence[key])) found.push('缺少 evidence.'+key);
  if(!STRENGTHS.includes(evidence.strength)) found.push('evidence.strength 要是 '+STRENGTHS.join('、')+' 其中之一');
  if(!isDate(evidence.date)) found.push('evidence.date 要是 YYYY-MM-DD');
  if(!['published','internal'].includes(evidence.status)) found.push('evidence.status 要是 published 或 internal');
  if(!Array.isArray(evidence.sources)) return [...found,'evidence.sources 要是陣列'];
  for(const source of evidence.sources) if(!isText(source?.label)||!isHttps(source?.url)) found.push('來源要有 label 和 https 網址');
  if(evidence.status==='published'&&!evidence.sources.length) found.push('標示 published 就要附公開網址');
  return found;
}

function lessonProblems(lesson) {
  const found=[];
  if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(lesson.id)) found.push('id 要是小寫英文加連字號');
  if(lesson.id!==basename(lesson.file,'.json')) found.push('id 要和檔名相同');
  if(!KINDS.includes(lesson.kind)) found.push('kind 要是 '+KINDS.join('、')+' 其中之一');
  if(!Array.isArray(lesson.stage)||!lesson.stage.length||lesson.stage.some(s=>!STAGES.includes(s))) found.push('stage 要是 '+STAGES.join('、')+' 的陣列');
  for(const key of ['title','rule','why']) if(!isText(lesson[key])) found.push('缺少 '+key);
  if(lesson.check!==null&&!Object.hasOwn(CHECKS,lesson.check)) found.push('check 指到不存在的檢查 '+lesson.check);
  if(!isDate(lesson.added)) found.push('added 要是 YYYY-MM-DD');
  if(lesson.revised!==null&&!isDate(lesson.revised)) found.push('revised 要是 YYYY-MM-DD 或 null');
  if(!['active','retired'].includes(lesson.state)) found.push('state 要是 active 或 retired');
  return [...found,...evidenceProblems(lesson.evidence)];
}

export async function auditLessons(dir=LESSONS) {
  const {lessons,problems}=await loadLessons(dir);
  const found=[...problems,...lessons.flatMap(l=>lessonProblems(l).map(message=>({file:l.file,message})))];
  const ids=new Set();
  for(const lesson of lessons) {
    if(ids.has(lesson.id)) found.push({file:lesson.file,message:'id 重複 '+lesson.id});
    ids.add(lesson.id);
  }
  for(const id of Object.keys(CHECKS)) {
    if(!forCheck(lessons,id).length) found.push({file:null,message:'檢查 '+id+' 還沒有任何使用中的經驗條目'});
  }
  return {total:lessons.length,active:active(lessons).length,problems:found};
}
