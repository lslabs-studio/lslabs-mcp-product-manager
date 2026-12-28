import { readFile, mkdir, writeFile, stat } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';

export const read = path => readFile(path,'utf8').then(s=>s.replace(/^\uFEFF/,''));
export async function exists(file) {
  try { await stat(file); return true; }
  catch(e){ if (e.code==='ENOENT') return false; throw e; }
}
export async function put(path,value) {
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,typeof value==='string'?value:JSON.stringify(value,null,2)+'\n',{flag:'wx'});
}
export async function destination(path) {
  const out=resolve(path||join('runs',new Date().toISOString().replace(/[:.]/g,'-')+'-'+process.pid));
  await mkdir(dirname(out),{recursive:true});
  try { await mkdir(out); }
  catch(e){ if(e.code==='EEXIST') throw new Error('輸出目錄已存在，請指定新路徑。'+out,{cause:e}); throw e; }
  return out;
}
export const cell = v=>String(v??'').replace(/[\r\n|<>]/g,' ').slice(0,300);
export function argumentsOf(args,names,flags=[]) {
  const opts={_:[]};
  for(let i=0;i<args.length;i++) {
    if(!args[i].startsWith('--')) {opts._.push(args[i]);continue;}
    const key=args[i].slice(2);
    if(flags.includes(key)) {opts[key]=true;continue;}
    if(!names.includes(key)||!args[i+1]||args[i+1].startsWith('--')) throw new Error('不認得的選項或缺少值 '+args[i]);
    opts[key]=args[++i];
  }
  return opts;
}
export async function audit(input,kind,judge,out) {
  const text=await read(input);
  const data=input.endsWith('.jsonl')?text.split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s)):JSON.parse(text);
  const cases=Array.isArray(data)?data:[data];
  if (!cases.length) throw new Error('沒有可驗收的資料');
  const rows=cases.map((row,i)=>({id:row?.id??row?.run??String(i+1),...judge(row)}));
  const counts=Object.fromEntries(['pass','fail','unknown'].map(k=>[k,rows.filter(r=>r.status===k).length]));
  const sections=rows.map(r=>{
    const lines=['## '+cell(r.id)+' · '+r.status, r.issues.map(cell).join('、') || (r.status==='unknown'?'證據不足':'符合本次檢查'),r.scope];
    if(r.steps) lines.push(...r.steps.map(s=>'- '+s.step+'　'+cell(s.action)+'　後台紀錄 '+cell(s.recorded?.join('、')||'∅')));
    if(r.orderIds) lines.push('訂單編號 '+cell(r.orderIds.join('、')||'∅'));
    return lines.filter(Boolean).join('\n\n');
  });
  await put(join(out,'report.json'),{kind,counts,rows});
  await put(join(out,'report.md'),['# '+kind,'通過 '+counts.pass+'　失敗 '+counts.fail+'　證據不足 '+counts.unknown,...sections].join('\n\n')+'\n');
  return counts;
}
export async function runAudit(kind,judge,demo) {
  try {
    const {_,out}=argumentsOf(process.argv.slice(2),['out']);
    if(_.length>1) throw new Error('用法 '+kind+' [path.json] [--out DIR]');
    const output=await destination(out);
    const counts=await audit(_[0]||demo,kind,judge,output);
    console.log(kind,counts,join(output,'report.md'));
    if (_[0] && (counts.fail || counts.unknown)) process.exitCode=2;
  } catch(e){console.error(e.message);process.exitCode=1;}
}
