// Creates a project folder from whatever the owner has: nothing, a page, an API document or an MCP tool list.
import { mkdir } from 'node:fs/promises';
import { dirname,join,resolve } from 'node:path';
import { exists,read } from '../../shared.mjs';
import { analyze } from '../design.mjs';
import { loadPublic } from '../runtime/http.mjs';
import { inputOf } from '../source.mjs';
import { doctor } from './doctor.mjs';
import { journal,save,skeleton } from './store.mjs';

const MAX_PAGE=200000;
const ENTITIES={'&nbsp;':' ','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'",'&amp;':'&'};

export function pageText(source) {
  if(typeof source!=='string') return JSON.stringify(source,null,2);
  return source.replace(/<!--[\s\S]*?-->|<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<\/?(p|div|section|article|li|ul|ol|h[1-6]|tr|table|br|header|footer|nav|main|title)\b[^>]*>/gi,'\n')
    .replace(/<[^>]*>/g,' ').replace(/&(nbsp|lt|gt|quot|#39|amp);/g,match=>ENTITIES[match])
    .split('\n').map(line=>line.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n').slice(0,MAX_PAGE);
}

async function readJson(source,load) {
  const text=/^https?:/i.test(source)?await load(source,3):await read(resolve(source));
  try { return JSON.parse(text.replace(/^\uFEFF/,'')); }
  catch(e) { throw new Error('這份文件不是 JSON。OpenAPI 若是 YAML，請先轉成 JSON。'+source,{cause:e}); }
}

const existing=({name,description,inputSchema,path,responseFields})=>({name,description,inputSchema,effect:'read',status:'existing',
  ...(path?{path}:{}),...(responseFields?.length?{responseFields}:{})});

async function importApi(source,load) {
  const document=await readJson(source,load);
  if(!document?.openapi||!document.paths) throw new Error('--api 需要 OpenAPI 3 的 JSON 文件。現有的 MCP 工具清單請改用 --mcp。');
  const plan=analyze(document);
  return {kind:'openapi',operations:plan.tools.map(existing),name:plan.product,
    files:{'openapi.json':document,'deferred.json':plan.deferred}};
}

// An unlabelled tool is treated as a write until someone confirms it only reads.
async function importMcp(source,load) {
  const document=await readJson(source,load),plan=analyze(document);
  const operations=plan.tools.map(tool=>tool.annotations?.readOnlyHint===true?existing(tool)
    :{...existing(tool),effect:'write',review:'原清單沒有標示唯讀。確認只查資料後，把 effect 改成 read。看過就刪掉這個 review 欄位。'});
  return {kind:'mcp',operations,name:'',files:{'tools.json':document}};
}

async function collect({url,api,mcp,summary},{load,readPage}) {
  if(api&&mcp) throw new Error('--api 和 --mcp 請擇一');
  const found=[];
  if(url) found.push({kind:'page',ref:url,operations:[],name:'',files:{'page.txt':pageText((await readPage(url)).input)+'\n'}});
  if(api) found.push({ref:api,...await importApi(api,load)});
  if(mcp) found.push({ref:mcp,...await importMcp(mcp,load)});
  if(summary) found.push({kind:'text',ref:'sources/notes.txt',operations:[],name:'',files:{'notes.txt':summary+'\n'}});
  return found;
}

export async function start(dir,{name,lang,summary='',...sources}={},{load=loadPublic,readPage=inputOf,diagnose=doctor}={}) {
  const root=resolve(dir);
  if(await exists(root)) throw new Error('這個目錄已經存在。要接著做就跑 status，要重新開始請換一個新的目錄名稱。'+root);
  const said=summary.trim(),found=await collect({...sources,summary:said},{load,readPage}),environment=await diagnose();
  const config=skeleton(),now=new Date().toISOString();
  config.product={...config.product,name:name??found.find(f=>f.name)?.name??'',summary:said,url:sources.url??null,language:lang??'zh-TW'};
  config.sources=found.map(({kind,ref})=>({kind,ref,read_at:now}));
  config.runner.kind=environment.runner;
  await mkdir(dirname(root),{recursive:true});
  await mkdir(root);
  for(const folder of ['sources','designs','runs']) await mkdir(join(root,folder));
  await save(join(root,'project.json'),config);
  await save(join(root,'operations.json'),found.flatMap(f=>f.operations));
  for(const list of ['tasks','fixtures','cases']) await save(join(root,list+'.json'),[]);
  for(const {files} of found) for(const [file,value] of Object.entries(files)) await save(join(root,'sources',file),value);
  await journal(root,'start',{sources:config.sources,runner:config.runner.kind});
  return {root,environment,operations:found.flatMap(f=>f.operations).length};
}
