import {access,lstat,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {delimiter,dirname,isAbsolute,join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {read} from '../shared.mjs';
import {safeName} from './design.mjs';
import {generateService} from './connect.mjs';
import {validate} from './runtime/engine.mjs';
import {fingerprint} from './runtime/adapter.mjs';

const warning='Tool calls run trusted local adapter code with your permissions. This is not a sandbox.';
const help=[
  'adapt spec.json --out DIR',
  'Keep the reviewed adapter beside its spec. Use a .mjs or .py filename.',
  'Declare read-only tools with name, description and a closed object inputSchema using scalar parameters.',
  'Each call sends one JSON object {name,arguments} on stdin and reads one JSON result from stdout.',
  'Review the adapter and the application before calling it. Run adapt again if you change the adapter.',
  warning
].join('\n');

function fields(value,allowed,label) {
  if(!value||typeof value!=='object'||Array.isArray(value)) throw new Error(label+' must be an object.');
  for(const key of Object.keys(value)) {
    if(!allowed.includes(key)) throw new Error('Unsupported '+label+' field: '+key);
  }
}

function description(value) {
  return typeof value==='string'&&value.trim()&&value.length<=2048;
}

function bounds(definition) {
  const {type,minimum,maximum,minLength,maxLength}=definition;
  if(type==='string') {
    const valid=n=>n===undefined||(Number.isInteger(n)&&n>=0&&n<=8192);
    return valid(minLength)&&valid(maxLength)&&!(minLength>maxLength)&&maxLength!==0;
  }
  const valid=n=>n===undefined||Number.isFinite(n);
  return valid(minimum)&&valid(maximum)&&!(minimum>maximum);
}

function property(name,definition) {
  const extra={string:['minLength','maxLength'],number:['minimum','maximum'],integer:['minimum','maximum'],boolean:[]};
  if(!safeName(name)||typeof definition?.type!=='string'||!Object.hasOwn(extra,definition.type)) {
    throw new Error('Expected a scalar parameter: '+name);
  }
  fields(definition,['type','description','enum',...extra[definition.type]],name);
  if(!bounds(definition)||(definition.description!==undefined&&!description(definition.description))) {
    throw new Error('Invalid bounds or description: '+name);
  }
  const values=definition.enum;
  if(values===undefined) return;
  if(!Array.isArray(values)||!values.length||values.length>256||new Set(values).size!==values.length) {
    throw new Error('Expected a nonempty list of distinct enum values: '+name);
  }
  for(const v of values) validate({inputSchema:{properties:{[name]:definition}}},{[name]:v});
}

function readTool(tool) {
  fields(tool,['name','description','inputSchema'],'tool');
  if(!safeName(tool.name)||!description(tool.description)) throw new Error('Provide a tool name and description.');
  fields(tool.inputSchema,['type','properties','required','additionalProperties'],'inputSchema');
  const {type,properties,required=[],additionalProperties=false}=tool.inputSchema;
  if(type!=='object'||additionalProperties!==false||!properties||typeof properties!=='object'||Array.isArray(properties)) {
    throw new Error('Provide an object inputSchema with properties and no additional properties.');
  }
  if(Object.keys(properties).length>32) throw new Error('Use at most 32 parameters per tool.');
  for(const [key,value] of Object.entries(properties)) property(key,value);
  if(!Array.isArray(required)||new Set(required).size!==required.length||
     required.some(k=>!safeName(k)||!Object.hasOwn(properties,k))) throw new Error('Check required parameter names.');
  return {...tool,inputSchema:{type,properties,required,additionalProperties}};
}

// Pin the active interpreter path, keeping venv symlinks intact. Never search the application's cwd.
async function pythonPath() {
  const win=process.platform==='win32';
  const dirs=(process.env.PATH||'').split(delimiter).filter(d=>isAbsolute(d));
  for(const dir of dirs) {
    for(const bin of win?['python.exe','python3.exe']:['python3','python']) {
      const path=join(dir,bin);
      try {
        await access(path,constants.X_OK);
        return path;
      } catch(error) {
        if(!['ENOENT','ENOTDIR','EACCES'].includes(error.code)) throw error;
      }
    }
  }
  throw new Error('Activate Python 3 or a project virtual environment before generating this adapter.');
}

async function designFor(path) {
  const info=await lstat(path);
  if(!info.isFile()||info.size>1024*1024) throw new Error('Supply one local adapter specification up to 1 MiB.');
  const spec=JSON.parse(await read(path));
  fields(spec,['adapter','tools'],'spec');
  if(typeof spec.adapter!=='string'||!/^[\p{Letter}\p{Number}_-][\p{Letter}\p{Number}_. -]*\.(mjs|py)$/u.test(spec.adapter)) {
    throw new Error('Use a single .mjs or .py filename next to the specification.');
  }
  if(!Array.isArray(spec.tools)||!spec.tools.length||spec.tools.length>32) throw new Error('Declare 1 to 32 tools.');
  const tools=spec.tools.map(readTool);
  if(new Set(tools.map(t=>t.name)).size!==tools.length) throw new Error('Use distinct tool names.');
  const file=join(await realpath(dirname(path)),spec.adapter);
  const adapter={file,sha256:await fingerprint(file)};
  if(file.endsWith('.py')) adapter.python=await pythonPath();
  return {source:'adapter',tools,adapter};
}

export async function adapt(args) {
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{help:{type:'boolean',short:'h'},out:{type:'string'}}});
  if(values.help) {console.log(help);return;}
  if(positionals.length!==1||!values.out) throw new Error(help);
  const design=await designFor(resolve(positionals[0]));
  const target=resolve(values.out);
  await generateService(target,design);
  console.log(JSON.stringify({warning,adapter:design.adapter,tools:design.tools.map(t=>t.name),
    config:join(target,'client.local.json'),verify:join(target,'verify.mjs')},null,2));
}
