import assert from 'node:assert/strict';
import {execFile,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {readFile,rename,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join} from 'node:path';
import test from 'node:test';
import {promisify} from 'node:util';
import {serviceCatalog} from '../packages/mcp/design.mjs';
import {serviceBase} from '../packages/mcp/runtime/http.mjs';
import {withServer} from '../packages/mcp/research/wire.mjs';
import {PACK,temporary,readJson} from './project-helpers.mjs';

const run=promisify(execFile);
const cli=(cwd,...args)=>spawnSync(process.execPath,[join(PACK,'cli.mjs'),'connect','api.json',...args],
  {cwd,encoding:'utf8',windowsHide:true,timeout:25000});
const params=[
  {in:'path',name:'sku',required:true,schema:{type:'string',maxLength:24}},
  {in:'query',name:'quantity',schema:{type:'integer',minimum:1,maximum:3}},
  {in:'query',name:'label',schema:{type:'string'}}
];
const response={type:'object',required:['stock'],properties:{stock:{type:'integer'}}};
const responses={200:{description:'Item',content:{'application/json':{schema:response}}}};
const operation={operationId:'getProduct',summary:'Available units',parameters:params,responses};
const spec={openapi:'3.0.3',info:{title:'Service',version:'1'},servers:[{url:'https://store.example.test/v1'}],
  paths:{
    '/products/{sku}':{get:operation},
    '/products':{get:{operationId:'listProducts',responses},post:{operationId:'add',responses}},
    '/private':{get:{operationId:'private',security:[{account:[]}],responses}},
    '/old':{get:{operationId:'outdated',deprecated:true,responses}},
    '/changes':{get:{operationId:'cancelOrder',responses}}
  }};

async function source(doc=spec) {
  const dir=await temporary();
  await writeFile(join(dir,'api.json'),JSON.stringify(doc));
  return dir;
}

test('a live catalog requires a named public JSON read with supported serialization',()=>{
  const get={security:[],responses};
  const field={in:'query',name:'tag',schema:{type:'string'}};
  const paths={
    '/public':{get:{...get,operationId:'readPublic'}},
    '/guarded':{get:{operationId:'readPrivate',responses}},
    '/changed':{get:{...get,operationId:'updateAccount'}},
    '/ambiguous':{get},
    '/unknown':{get:{...get,operationId:'needsToken',parameters:[{...field,name:'api_key'}]}},
    '/unsupported':{get:{...get,operationId:'needsArray',parameters:[{...field,schema:{type:'array'}}]}},
    '/complex':{get:{...get,operationId:'matrix',parameters:[{...field,style:'deepObject'}]}},
    '/html':{get:{...get,operationId:'readHtml',responses:{200:{content:{'text/html':{}}}}}},
    '/bad?path=1':{get:{...get,operationId:'readBadPath'}},
    '/bad-type':{get:{...get,operationId:'readFixed',parameters:[{...field,schema:{type:'string',const:'fixed'}}]}}
  };
  const tools=serviceCatalog({...spec,paths,security:[{account:[]}]});
  assert.deepEqual(tools.map(t=>t.name),['readPublic']);
  for(const openapi of ['2.0','3.2.0',undefined]) assert.throws(()=>serviceCatalog({...spec,openapi}),/OpenAPI/);
});

test('the loopback opt-in remains explicit when the configured port is the HTTP default',()=>{
  const base='http://127.0.0.1:80/v1';
  assert.equal(serviceBase(serviceBase(base,true),true),base);
  assert.throws(()=>serviceBase(base),/HTTPS/);
  assert.throws(()=>serviceBase('http://127.0.0.1/v1',true),/--base/);
});

test('list eligible GETs and generate just the chosen operations without contacting the API',async()=>{
  const dir=await source();
  const list=cli(dir,'--list');
  assert.equal(list.status,0,list.stderr);
  assert.deepEqual(JSON.parse(list.stdout).operations.map(o=>o.id),['getProduct','listProducts']);
  const output=cli(dir,'--get','listProducts,getProduct','--out','mcp');
  assert.equal(output.status,0,output.stderr);
  const tools=await readJson(dir,'mcp','tools.json');
  assert.deepEqual(tools.tools.map(t=>t.name),['listProducts','getProduct']);
  assert.ok(tools.tools.every(t=>t.annotations.readOnlyHint));
  const config=await readJson(dir,'mcp','client.local.json');
  assert.deepEqual(config.mcpServers.service,{command:process.execPath,args:[join(dir,'mcp','server','server.mjs')]});
  const design=await readJson(dir,'mcp','server','design.json');
  assert.equal(design.connection.base,'https://store.example.test/v1');
  assert.doesNotMatch(JSON.stringify(design),/private|cancelOrder|account|outdated/);
  assert.equal(cli(dir,'--get','getProduct','--out','mcp').status,1);
  assert.deepEqual(await readJson(dir,'mcp','tools.json'),tools);
});

test('selection is explicit and atomic, and local access cannot come from a document',async()=>{
  const dir=await source({...spec,servers:[{url:'http://127.0.0.1:43120/v1'}]});
  const normal='https://store.example.test';
  for(const args of [
    ['--base',normal],['--get','getProduct'],['--allow-local','--get','getProduct'],
    ['--get','getProduct','--base','http://127.0.0.1:43120/v1'],
    ['--get','getProduct','--base','http://localhost:43120/v1','--allow-local'],
    ['--get','getProduct','--base',normal+'?version=1'],
    ...['getProduct,add','private','outdated','cancelOrder','getProduct,getProduct','missing'].map(id=>['--get',id,'--base',normal])
  ]) {
    const result=cli(dir,...args,'--out','mcp');
    assert.equal(result.status,1,args.join(' '));
    assert.equal(existsSync(join(dir,'mcp')),false);
  }
});

test('a service with multiple possible servers needs one explicit base',async()=>{
  const dir=await source({...spec,servers:[...spec.servers,{url:'https://other.example.test'}]});
  const output=cli(dir,'--get','getProduct','--out','live');
  assert.equal(output.status,1);
  assert.match(output.stderr,/--base/);
  assert.equal(cli(dir,'--get','getProduct','--base','https://store.example.test/api','--out','live').status,0);
});

test('effective operation and path servers must agree unless the operator supplies a base',async()=>{
  const doc=structuredClone(spec);
  doc.paths['/products/{sku}'].get.servers=[{url:'https://chosen.example.test/api/'}];
  doc.paths['/products'].servers=[{url:'https://other.example.test/api'}];
  const dir=await source(doc);
  const output=cli(dir,'--get','getProduct','--out','detail');
  assert.equal(output.status,0,output.stderr);
  assert.equal(JSON.parse(output.stdout).base,'https://chosen.example.test/api');
  const both=['--get','getProduct','--get','listProducts','--out','both'];
  assert.equal(cli(dir,...both).status,1);
  const chosen=cli(dir,...both,'--base','https://store.example.test/api');
  assert.equal(chosen.status,0,chosen.stderr);
  assert.deepEqual(JSON.parse(chosen.stdout).tools,['getProduct','listProducts']);
});

async function service(t) {
  const requests=[];
  const server=createServer((request,reply)=>{
    requests.push([request.method,request.url]);
    const {pathname}=new URL(request.url,'http://127.0.0.1');
    reply.setHeader('content-type','application/json');
    if(pathname==='/v1/products/moved') reply.writeHead(302,{location:'/v1/products/other'});
    if(pathname==='/v1/products/empty') return reply.end('{}');
    if(pathname==='/v1/products/text') return reply.end('not a JSON reply');
    if(pathname==='/v1/products/down') reply.writeHead(503);
    if(pathname==='/v1/products/wrong') return reply.end('[{"stock":1}]');
    if(pathname==='/v1/products/html') reply.setHeader('content-type','text/html');
    reply.end(JSON.stringify({stock:requests.length}));
  });
  server.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  return {base:'http://127.0.0.1:'+server.address().port+'/v1',requests};
}

test('the generated stdio process calls its fixed service afresh and checks errors before returning data',async t=>{
  const {base,requests}=await service(t);
  const dir=await source();
  const result=cli(dir,'--get','getProduct','--base',base,'--allow-local','--out','服務 MCP');
  assert.equal(result.status,0,result.stderr);
  assert.equal(requests.length,0);
  const target=join(await temporary(),'independent');
  await rename(join(dir,'服務 MCP'),target);
  const log=join(target,'experiment.jsonl');
  const override=spawnSync(process.execPath,[join(target,'server','server.mjs'),'--base','https://other.example.test'],
    {cwd:dir,windowsHide:true,encoding:'utf8',timeout:10000});
  assert.equal(override.status,1);
  assert.match(override.stderr,/fixed base/);
  await withServer(join(target,'server'),null,async (tools,call)=>{
    assert.deepEqual(tools.map(t=>t.name),['getProduct']);
    for(const args of [{},{sku:'a',quantity:4},{sku:'a',other:1}]) {
      assert.equal((await call({name:'getProduct',arguments:args})).result.isError,true);
    }
    assert.ok((await call({name:'listProducts',arguments:{}})).error);
    assert.equal(requests.length,0);
    for(const stock of [1,2]) {
      const res=await call({name:'getProduct',arguments:{sku:'oolong tea',quantity:2,label:'A & B'}});
      assert.deepEqual(res.result.structuredContent,{mode:'api',result:{stock}});
      assert.deepEqual(requests.at(-1),['GET','/v1/products/oolong%20tea?quantity=2&label=A+%26+B']);
    }
    for(const sku of ['moved','down','empty','text','wrong','html']) {
      const failure=await call({name:'getProduct',arguments:{sku}});
      assert.equal(failure.result.isError,true,sku);
      assert.equal(failure.result.structuredContent,undefined);
    }
    assert.equal(requests.length,8,'no redirects, retries or invented fallback reads');
  },{log});
  assert.equal(existsSync(log),false,'service reads do not inherit guided experiment logging');
  const verify=join(target,'verify.mjs');
  const {stdout}=await run(process.execPath,[verify,'getProduct',JSON.stringify({sku:'tea'})],{cwd:dir,windowsHide:true});
  assert.deepEqual(JSON.parse(stdout),{mode:'api',result:{stock:9}});
  const listed=await run(process.execPath,[verify],{cwd:dir,windowsHide:true});
  assert.equal(JSON.parse(listed.stdout).tools[0].name,'getProduct');
  const moved=await run(process.execPath,[verify,'--config'],{cwd:dir,windowsHide:true});
  assert.deepEqual(JSON.parse(moved.stdout).mcpServers.service.args,[join(target,'server','server.mjs')]);
  assert.equal(requests.length,9);
  assert.doesNotMatch(await readFile(join(target,'server','design.json'),'utf8'),/listProducts|private|cancelOrder/);
});
