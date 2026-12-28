import { request } from 'node:https';
import { isIPv4 } from 'node:net';
import { lookup } from 'node:dns';

export function allowedAddress(ip) {
  if (!isIPv4(ip)) return false;
  const [a,b,c]=ip.split('.').map(Number);
  if ([0,10,127].includes(a)||a>=224) return false;
  if (a===172 && b>=16 && b<=31) return false;
  if ((a===100 && b>=64 && b<=127) || (a===169 && b===254)) return false;
  if (a===192 && [0,168,88].includes(b)) return false;
  if (a===198 && ([18,19].includes(b) || (b===51 && c===100))) return false;
  return !(a===203 && b===0 && c===113);
}
function publicLookup(host,_,cb) {
  lookup(host,{family:4},(err,address)=>{
    if(err) return cb(err);
    if(!allowedAddress(address)) return cb(new Error('只接受公開 IPv4 位址'));
    cb(null,address,4);
  });
}
export async function loadPublic(link,hops=0) {
  const url=new URL(link);
  if (url.protocol!=='https:'||url.port||url.username||url.password||url.hostname.includes(':')||
    (isIPv4(url.hostname)&&!allowedAddress(url.hostname))) throw new Error('只接受公開 HTTPS，不接受帳密或自訂連接埠');
  return new Promise((resolve,reject)=>{
    const options={agent:false,lookup:publicLookup,family:4,signal:AbortSignal.timeout(12000),
      headers:{'user-agent':'lslabs-mcp-product-manager/0.6.1','accept':'application/json,text/html,text/plain'}};
    const req=request(url,options,res=>{
      const status=res.statusCode;
      if (status>=300 && status<400 && hops>0 && res.headers.location) {
        res.resume();
        try {resolve(loadPublic(new URL(res.headers.location,url),hops-1));} catch(e){reject(e);}
        return;
      }
      if(status<200 || status>299) {res.resume();reject(new Error('HTTP '+status));return;}
      let bytes=0;
      const chunks=[];
      res.on('error',reject);
      res.on('data',chunk=>{
        bytes+=chunk.length;
        if(bytes>4_000_000) res.destroy(new Error('單一來源上限 4 MB'));
        else chunks.push(chunk);
      });
      res.on('end',()=>resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error',reject);
    req.end();
  });
}

export function endpoint(base,tool,args) {
  const url=new URL(base);
  if(url.search||url.hash||url.username||url.password) throw new Error('API 基址須為無帳密或參數的 HTTPS URL');
  if(!tool.path.startsWith('/')||/[?#\\%]/.test(tool.path)) throw new Error('不支援此端點路徑');
  const path=tool.path.replace(/\{([^}]+)\}/g,(_,k)=>{
    if (!Object.hasOwn(args,k) || !String(args[k]) || /[\\/%]/.test(args[k])) throw new Error('缺少合法路徑參數');
    return encodeURIComponent(args[k]);
  });
  if(path.split('/').some(x=>x==='..'||x==='.') || /[{}]/.test(path)) throw new Error('端點路徑不合法');
  url.pathname=url.pathname.replace(/\/$/,'')+path;
  for(const [k,v] of Object.entries(args)) if(!tool.path.includes('{'+k+'}')) url.searchParams.set(k,v);
  return url;
}
