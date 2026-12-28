// Reads and writes one project folder. Malformed files become `problems` instead of exceptions,
// because an agent mid-way through writing them still needs status and check to work.
import { createHash,randomUUID } from 'node:crypto';
import { appendFile,mkdir,readdir,rename,unlink,writeFile } from 'node:fs/promises';
import { basename,dirname,join,resolve } from 'node:path';
import { exists,read } from '../../shared.mjs';

const VERSION=1;
const LISTS=['tasks','operations','fixtures','cases'];
const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

const isTextList=value=>Array.isArray(value)&&value.every(v=>typeof v==='string'&&v.trim()!=='');

export const skeleton=()=>({
  version:VERSION,
  product:{name:'',summary:'',url:null,language:'zh-TW'},
  today:null,
  sources:[],
  backend:{mode:'fixtures',base:null},
  runner:{kind:'none',model:'haiku'},
  budget:{requests:200},
  confirmations:{task:null,quota:null,delivery:null},
  handoff:[]
});

function withDefaults(raw) {
  const base=skeleton();
  const merged={...base,...raw};
  for(const key of ['product','backend','runner','budget','confirmations']) {
    merged[key]={...base[key],...(isObject(raw[key])?raw[key]:{})};
  }
  if(!Array.isArray(merged.sources)) merged.sources=[];
  return merged;
}

export async function save(path,value) {
  await mkdir(dirname(path),{recursive:true});
  const temporary=join(dirname(path),'.'+randomUUID()+'.tmp');
  await writeFile(temporary,typeof value==='string'?value:JSON.stringify(value,null,2)+'\n',{flag:'wx'});
  try { await rename(temporary,path); }
  catch (error) {
    await unlink(temporary).catch(()=>{ /* keep the original write error */ });
    throw error;
  }
}

export async function parseFile(path) {
  const text=await read(path);
  try { return JSON.parse(text); }
  catch(e) { throw new SyntaxError(basename(path)+' 不是正確的 JSON。'+e.message,{cause:e}); }
}

export async function readOptional(path,fallback=null) {
  return await exists(path)?parseFile(path):fallback;
}

export async function filesIn(dir,pattern) {
  if(!await exists(dir)) return [];
  return (await readdir(dir)).filter(name=>pattern.test(name)).sort();
}

async function readList(root,name,problems) {
  const file=name+'.json';
  try {
    const value=await readOptional(join(root,file),[]);
    if(Array.isArray(value)&&value.every(isObject)) return value;
    problems.push({file,message:file+' 最外層要是陣列，而且每一筆都是物件'});
  } catch(e) {
    if(!(e instanceof SyntaxError)) throw e;
    problems.push({file,message:e.message});
  }
  return [];
}

const designRank=label=>label==='A'?0:label==='B'?1:1+Number(label.slice(1));

async function readDesigns(root,problems) {
  const designs=[];
  for(const name of await filesIn(join(root,'designs'),/\.json$/i)) {
    const label=basename(name,'.json'),file='designs/'+name;
    if(!/^(A|B|R[1-9]\d*)$/.test(label)) {
      problems.push({file,message:file+' 的檔名只能是 A.json、B.json 或 R1.json、R2.json…'});
      continue;
    }
    try {
      const draft=await parseFile(join(root,'designs',name));
      if(!isObject(draft)||!Array.isArray(draft.tools)||!draft.tools.every(isObject)) throw new SyntaxError('缺少 tools 陣列');
      if(draft.label!==label) problems.push({file,message:file+' 裡的 label 要和檔名相同，應該是 '+label});
      designs.push({label,file,draft});
    } catch(e) {
      if(!(e instanceof SyntaxError)) throw e;
      problems.push({file,message:file+' 讀不出來。'+e.message});
    }
  }
  return designs.sort((a,b)=>designRank(a.label)-designRank(b.label));
}

export async function loadProject(dir) {
  const root=resolve(dir);
  const file=join(root,'project.json');
  if(!await exists(file)) throw new Error('這裡還不是專案目錄（找不到 project.json）。先跑 start 建立一個新專案。'+root);
  let raw;
  try { raw=await parseFile(file); }
  catch(e) { throw new Error('專案設定讀不出來，請先修好。'+e.message,{cause:e}); }
  if(!isObject(raw)||raw.version!==VERSION) throw new Error('project.json 的 version 要是 '+VERSION+'。這個版本的工具讀不懂其他格式。');
  const problems=[],project={root,config:withDefaults(raw),problems};
  if(!isTextList(project.config.handoff)) problems.push({file:'project.json',message:'handoff 要是文字陣列，每一筆是一件要告訴工程師的事',fix:'改成 "handoff": ["第一件事","第二件事"]，沒有要交代的就填 []。'});
  for(const name of LISTS) project[name]=await readList(root,name,problems);
  project.designs=await readDesigns(root,problems);
  return project;
}

export const saveConfig=project=>save(join(project.root,'project.json'),project.config);

export async function journal(root,event,detail={}) {
  await appendFile(join(root,'journal.jsonl'),JSON.stringify({at:new Date().toISOString(),event,...detail})+'\n');
}

export function isDate(value) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value??'')) return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.valueOf())&&date.toISOString().startsWith(value);
}

function canonical(value) {
  if(Array.isArray(value)) return value.map(canonical);
  if(!isObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
}
export const stable=value=>JSON.stringify(canonical(value));
export const hash=value=>createHash('sha256').update(stable(value)).digest('hex').slice(0,16);
export const sameCall=(a,b)=>a.op===b.op&&stable(a.args??{})===stable(b.args??{});
