// Shipped inside delivery/. Replays the acceptance lookups against the delivered server.
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { withServer } from './wire.mjs';

const {base,checks}=JSON.parse(await readFile(new URL('checks.json',import.meta.url),'utf8'));
const folder=fileURLToPath(new URL('./server/',import.meta.url));
const live=process.argv.includes('--live');
if(live&&!base) throw new Error('這份交付只有模擬資料，還沒有可以連線的服務。請看 next-steps.md。');

if(process.argv.includes('--config')) {
  const args=[fileURLToPath(new URL('./server/server.mjs',import.meta.url)),...(live?['--base',base]:[])];
  console.log(JSON.stringify({mcpServers:{product:{command:process.execPath,args}}},null,2));
} else {
  let passed=0;
  await withServer(folder,live?base:null,async (_tools,call)=>{
    for(const {id,params,expected} of checks) {
      const {result}=await call(params);
      const {mode,...data}=result?.structuredContent??{};
      const same=Object.hasOwn(expected,'error')
        ? result?.isError===true && result.content?.[0]?.text===expected.error
        : result?.isError!==true && (result?.structuredContent??null)!==null && isDeepStrictEqual(data,expected.data);
      if(same) passed++;
      console.log((same?'相符　':'不符　')+id+'　'+params.name+(mode?'　'+mode:''));
    }
  });
  console.log((live?'連線查詢 ':'離線重放 ')+passed+'/'+checks.length+' 相符');
  if(!checks.length||passed!==checks.length) process.exitCode=2;
}
