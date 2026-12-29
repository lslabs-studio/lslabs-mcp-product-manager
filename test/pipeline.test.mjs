import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync,readFileSync,existsSync } from 'node:fs';
import { join } from 'node:path';
import {temporary} from './project-helpers.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const cwd = fileURLToPath(new URL('../', import.meta.url));
const sandbox = await temporary();
const file = (p) => join(sandbox, p);
const read = (p) => JSON.parse(readFileSync(file(p), 'utf8'));
function run(...params) {
  return spawnSync(process.execPath, params, {encoding:'utf8', cwd, timeout:15000, windowsHide:true});
}
function build(source, name, ...args) {
  const r = run('cli.mjs','build',source,'--out',file(name),...args);
  assert.equal(r.status,0,r.stderr);
  return read(name+'/study.json');
}
test('a lost holdout blocks the catalog build even when another holdout improves',()=>{
  const dir=file('catalog');
  mkdirSync(dir);
  const save=(name,value)=>writeFileSync(join(dir,name+'.json'),JSON.stringify(value));
  save('tools',{tools:[{name:'stock',description:'Inventory',inputSchema:{type:'object',properties:{}}}]});
  save('project',{descriptions:{stock:'Availability'}});
  save('routing',[
    {split:'dev',prompt:'Is availability low?',expected:'stock'},
    {split:'test',prompt:'Find inventory',expected:'stock'},
    {split:'test',prompt:'Check availability',expected:'stock'}
  ]);
  const result=run('cli.mjs','build',dir,'--out',file('held'));
  assert.equal(result.status,2,result.stderr);
  const {selected,blocked,originalHoldout,holdout}=read('held/routing.json');
  assert.equal(selected,'candidate','a holdout may block adoption but must never select a variant');
  assert.equal(blocked,true);
  assert.deepEqual([originalHoldout.hits,holdout.hits],[1,1]);
  assert.equal(read('held/suggestions.json').adopted,false);
  assert.equal(run('cli.mjs','tso','diff',file('held/discovery.json')).status,1);
});
test('a product page alone yields a bounded proposal, not made-up evaluation results',()=>{
  writeFileSync(file('site.html'), '<title>Plant Lab</title><script>send_secret()</script><h1>Search plants by name</h1><p>Look up growing zones for herbs.</p>');
  const report=build(file('site.html'),'draft','--task','查詢種植區域');
  assert.equal(report.source,'page');
  assert.equal(report.evaluation,null);
  assert.equal(report.product,'Plant Lab');
  assert.ok(!JSON.stringify(report).includes('send_secret'));
  assert.ok(!existsSync(file('draft/server/server.mjs')));
  assert.ok(read('draft/tools.json').tools.length);
  assert.notEqual(run('cli.mjs','build',file('site.html'),'--out',file('draft')).status,0);
});
test('OpenAPI imports paths, rejects writes and does not require AX',()=>{
  const report=build('examples/booking/openapi.json','spec');
  assert.deepEqual(report.extensions,{});
  assert.deepEqual(read('spec/tools.json').tools.map(t=>t.name),['list_branches','get_availability']);
  assert.ok(report.deferred.some(d=>d.name==='create_booking'));
  assert.equal(report.evaluation,null);
});
test('a study selects on development cases, then reports unseen cases and saves a portable server',()=>{
  const summary=build('examples/booking','lab');
  assert.deepEqual(summary.extensions,{});
  assert.equal(summary.evaluation.holdout.total,12);
  assert.equal(summary.evaluation.holdout.failed,0);
  assert.ok(summary.evaluation.candidates.length>=2);
  assert.equal(summary.evaluation.selected,'workflow');
  const check=run(file('lab/server/verify.mjs'));
  assert.equal(check.status,0,check.stderr);
  assert.match(check.stdout,/12\/12/);
  const messages=[
    {id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}}},
    {method:'notifications/initialized'}, {id:2,method:'tools/list'},
    {id:3,method:'tools/call',params:{name:'find_available_tables',arguments:{area:'信義區',date:'2027-01-08',time:'19:00',party_size:4}}},
    {id:4,method:'tools/call',params:{name:'find_available_tables',arguments:{}}},
    {id:5,method:'tools/call',params:{name:'create_booking',arguments:{}}}
  ].map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n');
  const r=spawnSync(process.execPath,[file('lab/server/server.mjs')],{cwd:sandbox,input:messages+'\n',encoding:'utf8',timeout:8000,windowsHide:true});
  assert.equal(r.status,0,r.stderr);
  const rows=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(rows.map(x=>x.id),[1,2,3,4,5]);
  const release=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
  assert.equal(rows[0].result.serverInfo.version,release.version);
  assert.equal(rows[1].result.tools[0].name,'find_available_tables');
  assert.ok(rows[2].result.structuredContent.items.length);
  assert.equal(rows[3].result.isError,true);
  assert.equal(rows[4].error.code,-32602);
});
test('full demo runs both AX projects without flags',()=>{
  const d=run('cli.mjs','demo','--out',file('demo'));
  assert.equal(d.status,0,d.stderr);
  assert.equal(read('demo/ax-replay/report.json').rows[0].status,'fail');
  assert.equal(read('demo/ax-checkout-lab/report.json').rows[0].status,'pass');
  assert.ok(existsSync(file('demo/lslabs-mcp-product-manager/server/server.mjs')));
  const page=readFileSync(file('demo/index.html'),'utf8');
  const data=JSON.parse(decodeURIComponent(page.match(/data-replay="([^"]+)"/)[1]));
  assert.equal(data.summary.before.orders,2);
  assert.equal(data.summary.after.orders,1);
  assert.equal(data.study.total,12);
  assert.equal(data.study.failed,0);
  assert.ok(data.study.queries>0);
});
test('tool manifest preserves names and schema, with no false backend claim',()=>{
  const t={name:'stock',description:'查庫存',inputSchema:{type:'object',properties:{sku:{type:'string'}},required:['sku']}};
  writeFileSync(file('tools.json'),JSON.stringify({result:{tools:[t]}}));
  const s=build(file('tools.json'),'existing','--task','查品項庫存');
  assert.equal(s.source,'mcp');
  assert.equal(s.evaluation,null);
  assert.deepEqual(read('existing/tools.json').tools[0].inputSchema,t.inputSchema);
});
