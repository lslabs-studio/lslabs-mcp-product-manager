import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {PACK,temporary,readJson,writeJson} from './project-helpers.mjs';
import {withServer} from '../packages/mcp/research/wire.mjs';
import {adapt} from '../packages/mcp/adapt.mjs';

const lookup={name:'stock',description:'Look up units left in the store.',inputSchema:{
  type:'object',properties:{sku:{type:'string',maxLength:10},count:{type:'integer',minimum:1},
    date:{type:'string',enum:['today','tomorrow']},online:{type:'boolean'}},required:['sku'],additionalProperties:false
}};
const plan={adapter:'bridge.mjs',tools:[lookup]};
const launch=(cwd,...args)=>spawnSync(process.execPath,args,{cwd,encoding:'utf8',windowsHide:true,timeout:30000});
const generate=dir=>launch(PACK,'cli.mjs','adapt',join(dir,'plan.json'),'--out',join(dir,'output'));
async function rejected(dir,bad) {
  await writeJson(bad,dir,'plan.json');
  const target=join(dir,'output');
  await assert.rejects(adapt([join(dir,'plan.json'),'--out',target]),Error,JSON.stringify(bad));
  assert.equal(existsSync(target),false);
}
async function prepare(adapter,definition=plan) {
  const dir=await temporary();
  await writeJson(definition,dir,'plan.json');
  await writeFile(join(dir,definition.adapter),adapter);
  return dir;
}
const app=String.raw`import {readFileSync,appendFileSync} from 'node:fs';
import {check} from './app.mjs';
const request=JSON.parse(readFileSync(0,'utf8'));
appendFileSync('calls.log',request.name+'\n');
console.log(JSON.stringify(check(request.arguments)));`;

test('an installed adapter reads application state with a fixed cwd, validates arguments and verifies from outside',async()=>{
  const dir=await prepare(app);
  await writeFile(join(dir,'app.mjs'),`import {readFileSync} from 'node:fs';
    export const check=({sku})=>({sku,available:Number(readFileSync('stock.txt','utf8'))});`);
  const build=generate(dir);
  assert.equal(build.status,0,build.stderr);
  const out=join(dir,'output'),server=join(out,'server'),calls=join(dir,'calls.log'),log=join(dir,'trial.log');
  assert.equal(existsSync(calls),false);
  assert.deepEqual(JSON.parse(launch(PACK,join(out,'verify.mjs'),'--config').stdout),await readJson(out,'client.local.json'));
  assert.equal(launch(PACK,join(server,'server.mjs'),'--base','https://example.com').status,1);
  await withServer(server,null,async(tools,call)=>{
    assert.deepEqual(tools,(await readJson(out,'tools.json')).tools);
    assert.deepEqual(tools.map(t=>t.name),['stock']);
    assert.ok((await call({name:'other',arguments:{}})).error);
    for(const args of [{},{sku:'x',extra:true},{sku:'x',date:'late'},{sku:'x',count:0},{sku:'x',online:'true'}]) {
      assert.equal((await call({name:'stock',arguments:args})).result.isError,true);
    }
    assert.equal(existsSync(calls),false);
    for(const available of [6,3]) {
      await writeFile(join(dir,'stock.txt'),String(available));
      const {result}=await call({name:'stock',arguments:{sku:'綠茶'}});
      assert.deepEqual(result.structuredContent,{mode:'adapter',result:{sku:'綠茶',available}});
    }
  },{log});
  assert.equal(existsSync(log),false);
  const check=launch(PACK,join(out,'verify.mjs'),'stock','{"sku":"🌱"}');
  assert.equal(check.status,0,check.stderr);
  assert.deepEqual(JSON.parse(check.stdout).result,{sku:'🌱',available:3});
  assert.equal(generate(dir).status,1);
  await writeFile(join(dir,'bridge.mjs'),app+'\n');
  const changed=launch(PACK,join(out,'verify.mjs'),'stock','{"sku":"x"}');
  assert.equal(changed.status,1);
  assert.match(changed.stderr,/changed/i);
  assert.equal(await readFile(calls,'utf8'),'stock\n'.repeat(3));
});

test('Python bridges import local application code and preserve UTF-8 values',async()=>{
  const dir=await prepare(`import json, sys
from inventory import name
request = json.load(sys.stdin)
print(json.dumps(name(request["arguments"]["sku"]), ensure_ascii=False))`,{...plan,adapter:'bridge.py'});
  await writeFile(join(dir,'inventory.py'),'def name(sku): return {"product": "茶 " + sku}\n');
  const r=generate(dir);
  assert.equal(r.status,0,r.stderr);
  const check=launch(PACK,join(dir,'output','verify.mjs'),'stock','{"sku":"山"}');
  assert.equal(check.status,0,check.stderr);
  assert.deepEqual(JSON.parse(check.stdout),{mode:'adapter',result:{product:'茶 山'}});
});

test('invalid local files and unsupported schemas never produce a server',async()=>{
  const dir=await prepare(app);
  const schema=lookup.inputSchema;
  const withInput=input=>({...plan,tools:[{...lookup,inputSchema:{...schema,...input}}]});
  for(const bad of [{...plan,adapter:'missing.py'},{...plan,adapter:'../bridge.mjs'},
    {...plan,adapter:'./bridge.mjs'},{...plan,adapter:'bridge.txt'},
    {...plan,command:'custom'},{...plan,tools:[lookup,lookup]},{...plan,tools:[]},
    {...plan,tools:[{...lookup,operation:'other'}]},withInput({additionalProperties:true}),
    withInput({required:['missing']}),withInput({properties:{sku:{type:'array'}}}),
    withInput({properties:{sku:{type:'string',pattern:'x'}}}),
    withInput({properties:{sku:{type:'number',minimum:4,maximum:1}}}),
    withInput({properties:{sku:{type:'string',enum:[true]}}})]) {
    await rejected(dir,bad);
  }
});

test('nonzero exits, invalid JSON and excess output fail without returning private diagnostics',async()=>{
  const dir=await prepare(`import {readFileSync} from 'node:fs';
    const {sku}=JSON.parse(readFileSync(0,'utf8')).arguments;
    console.error('INTERNAL');
    if(sku==='exit'){ console.log('{}'); process.exitCode=5; }
    if(sku==='invalid') console.log('INTERNAL');
    if(sku==='large') console.log(JSON.stringify('x'.repeat(1100000)));`);
  const build=generate(dir);
  assert.equal(build.status,0,build.stderr);
  await withServer(join(dir,'output','server'),null,async(_,call)=>{
    for(const sku of ['exit','invalid','large']) {
      const {result}=await call({name:'stock',arguments:{sku}});
      assert.equal(result.isError,true,sku);
      assert.doesNotMatch(JSON.stringify(result),/INTERNAL/);
      assert.equal(result.structuredContent,undefined);
    }
  });
});

test('adapter parameter types are scalar names and bounds are real supported constraints',async()=>{
  const dir=await prepare(app);
  for(const bad of [{type:['string']},{type:'boolean',minimum:2},{type:'string',maxLength:8200},
    {type:'integer',enum:[0.5]},{type:'string',description:''}]) {
    const inputSchema={type:'object',properties:{sku:bad}};
    await rejected(dir,{...plan,tools:[{...lookup,inputSchema}]});
  }
});

test('oversized input stops before dispatch and child errors leave the server able to answer',async()=>{
  const properties=Object.fromEntries(Array.from({length:8},(_,i)=>['part'+i,{type:'string'}]));
  const tool={...lookup,inputSchema:{type:'object',properties}};
  const dir=await prepare(`import {readFileSync} from 'node:fs';
    const {name,arguments:args}=JSON.parse(readFileSync(0,'utf8'));
    if('part4' in args) throw new Error('Request reached the app');
    if(args.part0==='big') console.error('x'.repeat(1100000));
    if(args.part0==='mixed') console.log('INTERNAL');
    if(args.part0==='numeric') console.log('1e900');
    else console.log(JSON.stringify({name,log:process.env.MCP_AUTORESEARCH_LOG||null}));`,{...plan,tools:[tool]});
  const r=generate(dir);
  assert.equal(r.status,0,r.stderr);
  const log=join(dir,'never.log');
  await withServer(join(dir,'output','server'),null,async(_,call)=>{
    const get=args=>call({name:tool.name,arguments:args}).then(r=>r.result);
    const large=await get(Object.fromEntries(Object.keys(properties).map(key=>[key,'x'.repeat(8192)])));
    assert.match(large.content[0].text,/64 KiB/);
    for(const part0 of ['big','mixed','numeric']) {
      const reply=await get({part0});
      assert.equal(reply.isError,true);
      assert.ok(reply.content[0].text.length<150);
    }
    assert.deepEqual((await get({})).structuredContent.result,{name:tool.name,log:null});
  },{log});
});
