import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {promisify} from 'node:util';
import {PACK,readJson,temporary,writeJson} from './project-helpers.mjs';

const run=promisify(execFile);
async function cli(cwd,...args) {
  try {
    const out=await run(process.execPath,[join(PACK,'cli.mjs'),...args],{cwd,timeout:35000,windowsHide:true});
    return {...out,code:0};
  } catch(error) {
    if(!Number.isInteger(error.code)) throw error;
    return error;
  }
}

const name='find_classes';
const expected={source:'North studio · example public timetable',asOf:'2026-12-01',example:true,status:'matched',
  items:[{id:'a',day:'Saturday',class:'Yoga',level:'Beginner'}]};
const ok={name,arguments:{class:'Yoga'},expected};
const example=async()=>{
  const dir=await temporary();
  const made=await cli(dir,'make',join(PACK,'examples/studio.json'),'--out','local');
  assert.equal(made.code,0,made.stderr);
  return dir;
};
async function prove(dir,cases,...args) {
  await writeJson(cases,dir,'cases.json');
  return cli(dir,'prove','local','cases.json',...args);
}

test('a snapshot proof checks the entire result, requires its own output file and omits row data',async()=>{
  const dir=await example();
  const absent={name,arguments:{day:'PrivateValue'},expected:{...expected,items:[],status:'unknown'}};
  const input={mode:'snapshot',cases:[ok,absent]};
  const actual=await prove(dir,input,'--out','report.json');
  assert.equal(actual.code,0,actual.stderr);
  const report=await readJson(dir,'report.json');
  assert.deepEqual(JSON.parse(actual.stdout),report);
  assert.equal(report.status,'pass');
  assert.equal(report.invalidRejected,1);
  assert.equal(report.passed,2);
  assert.equal(report.mode,'snapshot');
  assert.doesNotMatch(actual.stdout,/PrivateValue|North studio|Yoga|Saturday/);
  const repeated=await prove(dir,input,'--out','report.json');
  assert.equal(repeated.code,1);
  assert.deepEqual(await readJson(dir,'report.json'),report);
  const wrong=await prove(dir,{mode:'snapshot',cases:[{...ok,expected:{...expected,items:[{id:'a'}]}}]});
  assert.equal(wrong.code,2);
  assert.doesNotMatch(wrong.stdout,/North studio|Yoga|Saturday/);
  assert.equal(JSON.parse(wrong.stdout).status,'fail');
});

test('reject empty suites, missing or contradictory expectations, bad arguments, unknown tools and mode confusion',async()=>{
  const dir=await example();
  for(const input of [
    {mode:'fixture',cases:[ok]}, {mode:'api',cases:[ok]}, {mode:'snapshot',cases:[]},
    ...[{name,arguments:ok.arguments},{...ok,error:true},{...ok,name:'other'},
      {...ok,arguments:{}},{...ok,arguments:{class:42}},{name,arguments:ok.arguments,error:true}]
      .map(c=>({mode:'snapshot',cases:[c]}))
  ]) {
    const result=await prove(dir,input);
    assert.equal(result.code,1,JSON.stringify(input));
    assert.doesNotMatch(result.stderr,/North studio|Yoga/);
  }
});

test('an external API needs consent even when the cases file chooses api mode',async()=>{
  const dir=await temporary();
  const made=await cli(dir,'connect',join(PACK,'examples/service/openapi.json'),
    '--base','https://catalog.example.com','--get','getProduct','--out','local');
  assert.equal(made.code,0,made.stderr);
  const blocked=await prove(dir,{mode:'api',cases:[{name:'getProduct',arguments:{sku:'tea'},expected:{}}]});
  assert.equal(blocked.code,1);
  assert.match(blocked.stderr,/--allow-live/);
});

test('require every tool before making calls, check a live loopback service and separate error checks',async t=>{
  const calls=[];
  const server=createServer((req,res)=>{
    calls.push(req.url);
    res.setHeader('content-type','application/json');
    if(req.url==='/products/missing') res.writeHead(404);
    res.end(JSON.stringify(req.url==='/products'?[]:{sku:'cup',name:'Cup',price:490,revision:3}));
  });
  t.after(()=>server.close());
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const dir=await temporary();
  const made=await cli(dir,'connect',join(PACK,'examples/service/openapi.json'),'--get','getProduct,listProducts',
    '--base','http://127.0.0.1:'+server.address().port,'--allow-local','--out','local');
  assert.equal(made.code,0,made.stderr);
  const list={name:'listProducts',arguments:{},expected:[]};
  const missing={name:'getProduct',arguments:{sku:'missing'},error:'HTTP 404'};
  const cases={mode:'api',cases:[list,missing]};
  assert.equal((await prove(dir,cases)).code,1);
  assert.deepEqual(calls,[]);
  cases.cases.push({name:'getProduct',arguments:{sku:'cup'},expected:{name:'Cup',sku:'cup',revision:3,price:490}});
  const result=await prove(dir,cases);
  assert.equal(result.code,0,result.stderr);
  assert.deepEqual(calls,['/products','/products/missing','/products/cup']);
  assert.equal(JSON.parse(result.stdout).invalidRejected,2);
  assert.doesNotMatch(result.stdout,/:\s*490\b|cup|missing|HTTP 404/);
  missing.error='HTTP 503';
  const different=await prove(dir,cases);
  assert.equal(different.code,2);
  assert.equal(JSON.parse(different.stdout).checks[1].status,'error-mismatch');
  missing.arguments.sku='cup';
  assert.equal((await prove(dir,cases)).code,2);
});

test('a proof rejects an incorrect mode on the wire even when returned rows and design agree',async()=>{
  const dir=await example();
  const file=join(dir,'local','server','server.mjs');
  const original=await readFile(file,'utf8');
  await writeFile(file,original.replace(/const mode=.*?;/,"const mode='fixture';"));
  const result=await prove(dir,{mode:'snapshot',cases:[ok]});
  assert.equal(result.code,2,result.stderr);
  assert.equal(JSON.parse(result.stdout).checks[0].status,'wrong-mode');
});

test('verify a generated adapter through stdio and detect changes in the underlying application',async()=>{
  const dir=await temporary();
  const tool={name:'find_price',description:'Look up the price by item.',inputSchema:{
    type:'object',additionalProperties:false,required:['item'],properties:{item:{type:'string'}}
  }};
  await writeJson({adapter:'adapter.mjs',tools:[tool]},dir,'design.json');
  await writeFile(join(dir,'adapter.mjs'),[
    "import {readFileSync} from 'node:fs';",
    "const {item}=JSON.parse(readFileSync(0,'utf8')).arguments;",
    "if(item!=='hat') process.exit(1);",
    "console.log(readFileSync('price.json','utf8'));"
  ].join('\n'));
  const built=await cli(dir,'adapt','design.json','--out','local');
  assert.equal(built.code,0,built.stderr);
  const data={mode:'adapter',cases:[
    {name:tool.name,arguments:{item:'hat'},expected:{price:25}},
    {name:tool.name,arguments:{item:'unlisted'},error:true}
  ]};
  await writeJson({price:25},dir,'price.json');
  const proof=await prove(dir,data);
  assert.equal(proof.code,0,proof.stderr);
  assert.equal(JSON.parse(proof.stdout).passed,2);
  await writeJson({price:26},dir,'price.json');
  const stale=await prove(dir,data);
  assert.equal(stale.code,2);
  assert.equal(JSON.parse(stale.stdout).checks[0].status,'result-mismatch');
});
