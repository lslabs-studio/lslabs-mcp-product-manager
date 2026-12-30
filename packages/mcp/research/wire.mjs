import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { join } from 'node:path';

export function serviceConfig(dir) {
  return {mcpServers:{service:{command:process.execPath,args:[join(dir,'server.mjs')]}}};
}

export async function withServer(dir,base,work,{rotate=0,log}={}) {
  const args=[join(dir,'server.mjs'),...(base?['--base',base]:[]),...(rotate?['--rotate',String(rotate)]:[])];
  const child=spawn(process.execPath,args,
    {windowsHide:true,env:log?{...process.env,MCP_AUTORESEARCH_LOG:log}:process.env,stdio:['pipe','pipe','inherit'],timeout:180000});
  const closed=once(child,'close');
  const stream=createInterface({input:child.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]();
  let seq=0;
  function send(message) {child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n');}
  async function request(method,params={}) {
    const id=++seq;
    send({method,id,params});
    const {value,done}=await stream.next();
    if(done) throw new Error('MCP 伺服器提前結束');
    const reply=JSON.parse(value);
    if(reply.id!==id||reply.jsonrpc!=='2.0') throw new Error('MCP 訊息編號不符');
    return reply;
  }
  try {
    const init=await request('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'research',version:'0.4.0'}});
    if(!init.result?.capabilities?.tools) throw new Error('伺服器無工具');
    send({method:'notifications/initialized'});
    const {result:{tools}}=await request('tools/list');
    return await work(tools,params=>request('tools/call',params));
  } finally {
    child.stdin.end();
    await closed;
  }
}
