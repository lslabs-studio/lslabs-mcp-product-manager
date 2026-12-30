// This is a trusted local integration, with the caller's OS permissions. No shell or user-supplied argv.
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {dirname} from 'node:path';

const limit=1024*1024;
const environment=['PATH','SystemRoot','WINDIR','TEMP','TMPDIR','TMP','LANG','LC_ALL','TZ'];

export async function fingerprint(path) {
  const info=await lstat(path);
  if(!info.isFile()||!info.size||info.size>limit) throw new Error('Choose a regular nonempty adapter file up to 1 MiB.');
  return createHash('sha256').update(await readFile(path)).digest('hex');
}

function parseReply(bytes) {
  try {
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    return JSON.parse(text,(_,value)=>{
      if(typeof value==='number'&&!Number.isFinite(value)) throw new Error('Non-finite value');
      return value;
    });
  } catch(cause) {
    throw new Error('Adapter must return one UTF-8 JSON value on stdout.',{cause});
  }
}

function failure(error) {
  if(error.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return 'Adapter exceeded the 1 MiB output limit.';
  if(error.killed) return 'Adapter timed out after 12 seconds.';
  if(typeof error.code==='number') return 'Adapter returned exit code '+error.code+'.';
  return 'Could not run the configured adapter. Check its runtime and application directory.';
}

export async function invoke(adapter,name,args) {
  const input=JSON.stringify({name,arguments:args})+'\n';
  if(Buffer.byteLength(input)>65536) throw new Error('Adapter input exceeds 64 KiB.');
  const {file,sha256,python}=adapter;
  let current;
  try { current=await fingerprint(file); }
  catch(cause) { throw new Error('Adapter file unavailable. Review and regenerate the server.',{cause}); }
  if(sha256!==current) throw new Error('Adapter changed. Review and regenerate the server.');
  const argv=python?['-B','-E','-X','utf8',file]:[file];
  const env=Object.fromEntries(environment.filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
  const options={cwd:dirname(file),windowsHide:true,env,encoding:'buffer',timeout:12000,killSignal:'SIGKILL',maxBuffer:limit};
  const bytes=await new Promise((resolve,reject)=>{
    const child=execFile(python||process.execPath,argv,options,(error,stdout)=>{
      if(error) reject(new Error(failure(error),{cause:error}));
      else resolve(stdout);
    });
    child.stdin.on('error',cause=>reject(new Error('Adapter could not read the request.',{cause})));
    child.stdin.end(input);
  });
  return parseReply(bytes);
}
