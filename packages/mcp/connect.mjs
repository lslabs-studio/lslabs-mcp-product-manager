import {mkdir,mkdtemp,rename,rm} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {exists,put,read} from '../shared.mjs';
import {serviceCatalog} from './design.mjs';
import {serviceConfig,withServer} from './research/wire.mjs';
import {writeServer} from './runtime-files.mjs';
import {publicTool} from './runtime/engine.mjs';
import {loadPublic,serviceBase} from './runtime/http.mjs';

const help=[
  'connect OPENAPI.json --list',
  'connect OPENAPI.json --get ID[,ID...] --out DIR [--base https://api.example.com/v1]',
  'Supply a local OpenAPI 3.0/3.1 JSON file or a public HTTPS document.',
  'Choose public GETs with operationId, scalar path/query parameters and a 200 application/json response.',
  'For a local service you run, use --base http://127.0.0.1:PORT[/path] --allow-local.',
  'Review DIR/tools.json and DIR/client.local.json. Generation does not call the API or register a client.',
  'node DIR/verify.mjs lists tools. Add TOOL and a JSON object to make a real request.'
].join('\n');

async function specification(source) {
  const remote=/^https?:/i.test(source);
  if(remote) serviceBase(source);
  const text=remote?await loadPublic(source):await read(source);
  try {return JSON.parse(text.replace(/^\uFEFF/,''));}
  catch(cause) {throw new Error('Supply an OpenAPI JSON file. Convert YAML to JSON first.',{cause});}
}

function selected(catalog,get=[]) {
  const ids=get.flatMap(v=>v.split(',')).map(v=>v.trim());
  if(!ids.length||ids.includes('')||new Set(ids).size!==ids.length) throw new Error('Select unique GET operation IDs with --get.');
  return ids.map(id=>{
    const tool=catalog.find(t=>t.name===id);
    if(!tool) throw new Error('Unavailable operation "'+id+'". Use --list to find eligible public GETs.');
    return tool;
  });
}

function defaultBase(doc,tools) {
  const servers=tools.map(tool=>{
    const item=doc.paths[tool.path];
    const choices=item.get.servers??item.servers??doc.servers;
    if(!Array.isArray(choices)||choices.length!==1) throw new Error('Select one public HTTPS server with --base.');
    try {return serviceBase(choices[0]?.url);}
    catch(cause) {throw new Error('Supply --base for your service. '+cause.message,{cause});}
  });
  if(new Set(servers).size!==1) throw new Error('The selected operations use different servers. Specify --base or create separate adapters.');
  return servers[0];
}

function plan(doc,catalog,options) {
  const tools=selected(catalog,options.get);
  const local=options['allow-local']===true;
  if(local&&!options.base) throw new Error('--allow-local needs an explicit --base for your local application.');
  const base=options.base===undefined?defaultBase(doc,tools):serviceBase(options.base,local);
  return {source:'openapi',connection:{base,local},tools};
}

export async function generateService(target,design) {
  if(await exists(target)) throw new Error('Choose a new output directory. Already exists: '+target);
  const parent=dirname(target);
  await mkdir(parent,{recursive:true});
  const staging=await mkdtemp(join(parent,'.mcp-service-'));
  try {
    const runtime=join(staging,'server');
    await writeServer(runtime,design);
    const copy=(path,to)=>read(new URL(path,import.meta.url)).then(text=>put(join(staging,to),text));
    if(design.adapter) await copy('./runtime/adapter.mjs','server/adapter.mjs');
    await copy('../../LICENSE','server/LICENSE');
    await copy('./research/wire.mjs','wire.mjs');
    await copy('./research/service-verify.mjs','verify.mjs');
    const tools=await withServer(runtime,null,async listed=>listed);
    if(!isDeepStrictEqual(tools,design.tools.map(publicTool))) throw new Error('Generated tools/list does not match the selected operations.');
    await put(join(staging,'tools.json'),{tools});
    await put(join(staging,'client.local.json'),serviceConfig(join(target,'server')));
    await rename(staging,target);
  } catch(error) {
    await rm(staging,{recursive:true,force:true});
    throw error;
  }
}

export async function connect(args) {
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{
    list:{type:'boolean'},help:{type:'boolean',short:'h'},get:{type:'string',multiple:true},
    base:{type:'string'},out:{type:'string'},'allow-local':{type:'boolean'}
  }});
  if(values.help) {console.log(help);return;}
  if(positionals.length!==1||(values.list?Object.keys(values).length!==1:!values.out||!values.get)) throw new Error(help);
  const doc=await specification(positionals[0]);
  const catalog=serviceCatalog(doc);
  if(values.list) {
    const operations=catalog.map(({name:id,path,description})=>({id,path,description}));
    console.log(JSON.stringify({operations},null,2));
    return;
  }
  const target=resolve(values.out);
  const design=plan(doc,catalog,values);
  await generateService(target,design);
  console.log(JSON.stringify({base:design.connection.base,tools:design.tools.map(t=>t.name),
    config:join(target,'client.local.json'),verify:join(target,'verify.mjs')},null,2));
}
