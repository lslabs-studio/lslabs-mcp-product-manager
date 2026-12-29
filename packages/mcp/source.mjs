import { stat } from 'node:fs/promises';
import { join,resolve,dirname } from 'node:path';
import { exists,read } from '../shared.mjs';
import { checkUrl,loadPublic } from './runtime/http.mjs';

function parse(s) {
  const text=s.replace(/^\uFEFF/,'').trim();
  if (!text) throw new Error('來源為空');
  if (/^[{[]/.test(text)) return JSON.parse(text);
  if (/^(openapi|swagger):/m.test(text)) throw new Error('請將 OpenAPI 另存為 JSON');
  return text;
}
async function pick(dir) {
  for(const name of ['openapi.json','tools.json','index.html','README.md','product.md']) {
    const path=join(dir,name);
    if (await exists(path)) return path;
  }
  throw new Error('找不到 openapi.json、tools.json、index.html、README.md 或 product.md');
}
export async function inputOf(source) {
  if (/^https?:/i.test(source)) {
    const u=new URL(source);
    checkUrl(u);
    if (u.search || u.hash) throw new Error('請使用不含查詢字串與片段的公開網址');
    if(u.hostname==='github.com' && /^\/[^/]+\/[^/]+\/?$/.test(u.pathname))
      return {input:parse(await loadPublic('https://raw.githubusercontent.com'+u.pathname.replace(/\/$/,'')+'/HEAD/README.md',2)),origin:u.href,config:{}};
    return {input:parse(await loadPublic(u,3)),origin:u.href,config:{}};
  }
  const dir=resolve(source);
  const folder=(await stat(dir)).isDirectory();
  const file=folder?await pick(dir):dir;
  const optional=async name=>folder && await exists(join(dir,name))?join(dir,name):null;
  const configFile=await optional('project.json');
  const config=configFile?JSON.parse(await read(configFile)):{};
  for(const name of ['cases','fixtures','routing']) {
    const path=await optional(name+'.json');
    if(path) config[name]=JSON.parse(await read(path));
  }
  return {input:parse(await read(file)),config,origin:file.slice(dirname(file).length+1),
    replay:await optional('replay.json')||await optional('replay.jsonl'),checkout:await optional('checkout.json')};
}
