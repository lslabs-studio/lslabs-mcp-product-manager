import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { withServer } from './wire.mjs';

const get=async name=>JSON.parse(await readFile(new URL(name,import.meta.url),'utf8'));
const {base,checks}=await get('checks.json');
const here=fileURLToPath(new URL('./server/',import.meta.url));
const live=process.argv.includes('--live');
if(process.argv.includes('--config')) {
  console.log(JSON.stringify({mcpServers:{frankfurter:{command:process.execPath,
    args:[fileURLToPath(new URL('./server/server.mjs',import.meta.url)),...(live?['--base',base]:[])]}}},null,2));
} else {
  let passed=0;
  await withServer(here,live?base:null,async (tools,call)=>{
    console.log(live?'Live GET':'Captured responses',tools.map(t=>t.name));
    for(const {id,params,expected} of checks) {
      const reply=await call(params);
      const data=reply.result?.structuredContent;
      const ok=data?.mode===(live?'api':'fixture')&&Object.entries(expected).every(([k,v])=>data.result[k]===v);
      if(ok) passed++;
      console.log(id,ok?'PASS':'CHECK',JSON.stringify(data?.result??reply.error??reply.result?.content));
    }
  });
  console.log(passed+'/'+checks.length);
  if(!checks.length||passed!==checks.length) process.exitCode=2;
}
