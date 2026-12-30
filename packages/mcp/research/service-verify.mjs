// Runs beside wire.mjs and server/ after generation. Listing never queries the API.
import {fileURLToPath} from 'node:url';
import {serviceConfig,withServer} from './wire.mjs';

const dir=fileURLToPath(new URL('./server/',import.meta.url));
async function verify([name,raw,...extra]) {
  if(extra.length||name==='--config'&&raw!==undefined) throw new Error('Usage: node verify.mjs [--config | TOOL [JSON]]');
  if(name==='--config') return serviceConfig(dir);
  const args=JSON.parse(raw??'{}');
  if(!args||typeof args!=='object'||Array.isArray(args)) throw new Error('Supply one JSON object of tool arguments.');
  return withServer(dir,null,async (tools,call)=>{
    if(!name) return {tools};
    const {error,result}=await call({name,arguments:args});
    if(error) throw new Error(error.message);
    if(result.isError) throw new Error(result.content[0].text);
    return result.structuredContent;
  });
}
try {
  console.log(JSON.stringify(await verify(process.argv.slice(2)),null,2));
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}
