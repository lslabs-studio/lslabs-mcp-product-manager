// Copies the skill into a skills folder the caller names. Never guesses a location or edits client settings.
import { cp,mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename,isAbsolute,join,relative,resolve,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exists } from '../../shared.mjs';

const PACK=fileURLToPath(new URL('../../../',import.meta.url));
const CONTENT=['SKILL.md','README.md','README.zh-TW.md','README.zh-CN.md','README.ja.md','METHOD.md','LICENSE','package.json','cli.mjs','agents','guide','knowledge','packages','examples','index.html','ui','engine','docs','scripts','GUIDE.zh-TW.md','EXAMPLES.md','SECURITY.md','CONTRIBUTING.md','CHANGELOG.md'];
const ESSENTIAL=['SKILL.md','package.json','cli.mjs','packages'];
const GENERATED=['runs','delivery','node_modules'];

// Accept either separator in a home-relative path, including Windows examples pasted on Linux.
const expandHome=(path,home)=>/^~(?=$|[\\/])/.test(path)?join(home,path.slice(1).replaceAll('\\','/')):path;

export async function install(to,{from=PACK,home=homedir()}={}) {
  if(!to) throw new Error('請用 --to 指定 skills 目錄，例如 --to ~/.claude/skills。這個指令不會自己猜位置。');
  const target=join(resolve(expandHome(to,home)),'lslabs-mcp-product-manager');
  const inside=relative(resolve(from),target);
  if(inside!=='..'&&!inside.startsWith('..'+sep)&&!isAbsolute(inside)) throw new Error('不能裝到這個套件自己的資料夾裡。');
  if(await exists(target)) throw new Error('那裡已經裝過了。要更新的話，先把舊的資料夾改名，再跑一次。'+target);
  const missing=[];
  for(const name of CONTENT) if(!await exists(join(from,name))) missing.push(name);
  const broken=missing.filter(name=>ESSENTIAL.includes(name));
  if(broken.length) throw new Error('這份套件不完整，缺少 '+broken.join('、')+'。');
  await mkdir(target,{recursive:true});
  for(const name of CONTENT.filter(n=>!missing.includes(n))) {
    await cp(join(from,name),join(target,name),{recursive:true,filter:source=>!GENERATED.includes(basename(source))});
  }
  return {target,missing};
}
