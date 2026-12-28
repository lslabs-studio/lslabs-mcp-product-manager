// Saves public GET replies as fixtures so every later run replays the same data offline.
import { join } from 'node:path';
import { endpoint,loadPublic } from '../runtime/http.mjs';
import { validate } from '../runtime/engine.mjs';
import { lookupsOf } from './compile.mjs';
import { journal,sameCall,save,saveConfig } from './store.mjs';

function requestsOf(project) {
  const unique=[];
  for(const call of project.cases.flatMap(lookupsOf)) if(!unique.some(seen=>sameCall(seen,call))) unique.push({op:call.op,args:call.args??{}});
  return unique;
}

function operationFor(project,{op,args}) {
  const operation=project.operations.find(o=>o.name===op);
  if(operation?.effect!=='read'||operation.status!=='existing'||!operation.path) throw new Error('不是現有的公開查詢，或 operations.json 沒有填 path');
  validate(operation,args);
  return operation;
}

export async function capture(project,base,{load=loadPublic}={}) {
  const {backend}=project.config;
  if(backend.mode!=='live-readonly') throw new Error('這個專案用的是模擬資料，不需要抓取。真的要用公開 API，先把 project.json 的 backend.mode 改成 live-readonly。');
  const target=base??backend.base;
  if(!target) throw new Error('請用 --base 指定公開 API 的網址，例如 --base https://api.example.com');
  const requests=requestsOf(project);
  if(!requests.length) throw new Error('題庫裡還沒有要查的資料。先在 cases.json 寫好 expect.backend，再跑 capture。');
  const saved=[],failed=[];
  let fixtures=project.fixtures;
  for(const call of requests) {
    // A hand-written failure is a test condition, so real data must not replace it.
    if(fixtures.some(f=>f.error&&sameCall({op:f.tool,args:f.args},call))) continue;
    try {
      const url=endpoint(target,operationFor(project,call),call.args);
      const result=JSON.parse(await load(url));
      fixtures=fixtures.filter(f=>!sameCall({op:f.tool,args:f.args},call));
      fixtures.push({tool:call.op,args:call.args,result,captured_at:new Date().toISOString(),url:String(url)});
      saved.push(call);
    } catch(e) { failed.push({...call,reason:e.message}); }
  }
  project.fixtures=fixtures;
  backend.base=String(target);
  await save(join(project.root,'fixtures.json'),fixtures);
  await saveConfig(project);
  await journal(project.root,'capture',{base:backend.base,saved:saved.length,failed});
  return {saved,failed};
}
