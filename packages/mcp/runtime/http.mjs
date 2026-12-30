import { request } from 'node:https';
import { request as localRequest } from 'node:http';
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
export function checkUrl(url,origin=url.origin) {
  if (url.protocol!=='https:'||url.port||url.username||url.password||url.hostname.includes(':')||
    (isIPv4(url.hostname)&&!allowedAddress(url.hostname))) throw new Error('只接受公開 HTTPS，不接受帳密或自訂連接埠');
  if(url.origin!==origin) throw new Error('Refusing a change of origin. Supply the final public HTTPS URL directly.');
}
const redirects=new Set([301,302,303,307,308]);

async function get(url,signal,{transport=request,json=false}={}) {
  return new Promise((resolve,reject)=>{
    const options={agent:false,lookup:publicLookup,family:4,signal,
      headers:{'user-agent':'lslabs-mcp-product-manager/0.8.0-rc.1','accept':json?'application/json':'application/json,text/html,text/plain'}};
    const req=transport(url,options,res=>{
      const status=res.statusCode;
      if (!json && redirects.has(status) && res.headers.location) {
        res.destroy();
        resolve({location:res.headers.location});
        return;
      }
      if(status<200 || status>299) {res.destroy();reject(new Error('HTTP '+status));return;}
      if(json&&!/^application\/(?:[\w.-]+\+)?json(?:\s*;|$)/i.test(res.headers['content-type']??'')) {
        res.destroy();reject(new Error('Expected a JSON content type'));return;
      }
      let bytes=0;
      const chunks=[];
      res.on('error',reject);
      res.on('data',chunk=>{
        bytes+=chunk.length;
        if(bytes>4_000_000) res.destroy(new Error('單一來源上限 4 MB'));
        else chunks.push(chunk);
      });
      res.on('end',()=>resolve({body:Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error',reject);
    req.end();
  });
}

// Local access is available only to an explicitly configured, single loopback service.
// It never changes the network policy for public imports, capture, or research.
export function serviceBase(value,local=false) {
  if(typeof value!=='string'||!/^(?:https|http):\/\/[^/]/.test(value)||/[\s{}?#\\]/.test(value)) {
    throw new Error('Pass --base with an absolute service URL, without variables or a query string.');
  }
  const url=new URL(value);
  if(url.username||url.password) throw new Error('Service URLs must not contain credentials.');
  if(local) {
    if(!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}(?:\/|$)/.test(value)||url.hostname!=='127.0.0.1') {
      throw new Error('--allow-local requires an explicit --base http://127.0.0.1:PORT[/path].');
    }
  } else {
    checkUrl(url);
    if(!url.hostname.includes('.')||/\.(?:localhost|local|internal|lan)\.?$/i.test(url.hostname)) {
      throw new Error('A public HTTPS service is required.');
    }
  }
  // URL serialization normally drops :80, but the local opt-in must keep a port.
  const address=local&&!url.port?'http://127.0.0.1:80'+url.pathname:url.href;
  return address.replace(/\/$/,'');
}

// Unlike a document import, the user authorized this specific GET. Never follow a redirect.
export async function serviceRead(connection,tool,args) {
  const local=connection.local===true;
  const base=serviceBase(connection.base,local);
  const url=endpoint(base,tool,args);
  const {body}=await get(url,AbortSignal.timeout(12000),{json:true,transport:local?localRequest:request});
  try {return JSON.parse(body);}
  catch(cause) {throw new Error('The service did not return valid JSON.',{cause});}
}

// One deadline for the entire read. Every hop opens a fresh connection and checks its DNS answer.
export async function loadPublic(link,hops=3) {
  if(!Number.isInteger(hops)||hops<0||hops>3) throw new Error('Use a redirect limit from 0 to 3');
  let url=new URL(link);
  const {origin}=url;
  const signal=AbortSignal.timeout(12000);
  for(let i=0;i<=hops;i++) {
    checkUrl(url,origin);
    const {body,location}=await get(url,signal);
    if(!location) return body;
    url=new URL(location,url);
  }
  throw new Error('Too many redirects');
}

export function endpointPath(tool,args) {
  if(!tool.path.startsWith('/')||/[?#\\%]/.test(tool.path)) throw new Error('不支援此端點路徑');
  const path=tool.path.replace(/\{([^}]+)\}/g,(_,k)=>{
    if (!Object.hasOwn(args,k) || !String(args[k]) || /[\\/%]/.test(args[k])) throw new Error('缺少合法路徑參數');
    return encodeURIComponent(args[k]);
  });
  if(path.split('/').some(x=>x==='..'||x==='.') || /[{}]/.test(path)) throw new Error('端點路徑不合法');
  return path;
}

export function endpoint(base,tool,args) {
  const url=new URL(base);
  if(url.search||url.hash||url.username||url.password) throw new Error('API 基址須為無帳密或參數的 HTTPS URL');
  url.pathname=url.pathname.replace(/\/$/,'')+endpointPath(tool,args);
  for(const [k,v] of Object.entries(args)) if(!tool.path.includes('{'+k+'}')) url.searchParams.set(k,v);
  return url;
}
