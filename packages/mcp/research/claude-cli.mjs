// Finds a Claude CLI that can be started without a shell. Arguments include product text, so cmd.exe must never see them.
import { readFile,stat } from 'node:fs/promises';
import { basename,delimiter,extname,isAbsolute,join,relative,resolve,sep } from 'node:path';

const PACKAGE=['@anthropic-ai','claude-code'];
const isFile=path=>stat(path).then(s=>s.isFile(),()=>false);

// npm's claude.cmd only forwards to the package beside it, so read that package and start its program directly.
async function behindShim(dir) {
  const root=basename(dir).toLowerCase()==='.bin'?join(dir,'..',...PACKAGE):join(dir,'node_modules',...PACKAGE);
  let bin;
  try { ({bin}=JSON.parse(await readFile(join(root,'package.json'),'utf8'))); } catch { return null; }
  const entry=typeof bin==='string'?bin:bin?.claude;
  if(typeof entry!=='string') return null;
  const file=resolve(root,entry),inside=relative(root,file);
  if(inside==='..'||inside.startsWith('..'+sep)||isAbsolute(inside)||!await isFile(file)) return null;
  const type=extname(file).toLowerCase();
  if(type==='.exe') return {command:file,prefix:[]};
  return ['.js','.mjs','.cjs'].includes(type)?{command:process.execPath,prefix:[file]}:null;
}

export async function claudeCommand({platform=process.platform,path=process.env.PATH??''}={}) {
  if(platform!=='win32') return {command:'claude',prefix:[]};
  const dirs=path.split(delimiter).map(d=>d.trim().replace(/^"|"$/g,'')).filter(isAbsolute);
  for(const dir of dirs) if(await isFile(join(dir,'claude.exe'))) return {command:join(dir,'claude.exe'),prefix:[]};
  let shim=null;
  for(const dir of dirs) {
    if(!await isFile(join(dir,'claude.cmd'))) continue;
    const found=await behindShim(dir);
    if(found) return found;
    shim??=join(dir,'claude.cmd');
  }
  if(shim) throw new Error('找到 '+shim+'，但認不出它對應的程式，為了安全沒有執行。請改用官方安裝程式或 npm 全域安裝 Claude Code。');
  return {command:'claude.exe',prefix:[]}; // spawn reports ENOENT, which doctor reads as not installed
}
