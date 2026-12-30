import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {resolve,join,dirname} from 'node:path';
import '../packages/ax-replay/viewer/engine/check.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const temp=mkdtempSync(join(tmpdir(),'AX lab 教學 '));
after(()=>{
  assert.equal(dirname(resolve(temp)),resolve(tmpdir()));
  rmSync(temp,{recursive:true});
});

test('one share file carries verified sequence and readback, excludes private order details',()=>{
  const config=JSON.parse(readFileSync(join(root,'examples','lab','order.json'),'utf8'));
  config.task='Private_Account_247';
  config.expected.sku=config.order.sku='PRIVATE-ITEM-234';
  config.order.totalMinor=config.expected.maxMinor+1;
  writeFileSync(join(temp,'private.json'),JSON.stringify(config));
  const result=run(['lab','private.json','--out','private']);
  assert.equal(result.status,2,result.stderr);
  const html=readFileSync(join(temp,'private/index.html'),'utf8');
  const pair=read('private/repro.json');
  const fresh=run(['timeline','private/pair.json','--format','html']);
  assert.equal(fresh.status,0,fresh.stderr);
  for (const file of [html,fresh.stdout]) {
    assert.doesNotMatch(file,/Private_Account_247|PRIVATE-ITEM-234|offer-v2|src="ui\/|src="engine\/|href="README.md"/);
    const payload=JSON.parse(decodeURIComponent(file.match(/data-replay="([^"]+)"/)[1]));
    assert.deepEqual(payload.pair,pair);
  }
  const data=JSON.parse(decodeURIComponent(html.match(/data-replay="([^"]+)"/)[1]));
  assert.equal(data.summary.after.checkout,'fail');
  assert.equal(data.summary.after.timeline,'pass');
});
const read=file=>JSON.parse(readFileSync(join(temp,file),'utf8'));
function run(args){
  return spawnSync(process.execPath,[join(root,'cli.mjs'),...args],{cwd:temp,encoding:'utf8',windowsHide:true});
}

test('lost reply receipt really creates two local orders before the change and one after it',()=>{
  const result=run(['lab','--out','case']);
  assert.equal(result.status,0,result.stderr);
  const pair=read('case/pair.json');
  const summary=globalThis.AXReplay.compare(pair);
  assert.equal(summary.before.status,'fail');
  assert.equal(summary.after.status,'pass');
  for (const side of ['before','after']) {
    const files=readdirSync(join(temp,'case',side,'orders'));
    const events=pair[side].events;
    assert.equal(files.length,side==='before'?2:1);
    assert.equal(events.filter(e=>e.type==='attempt').length,2);
    assert.deepEqual(events.at(-1).ids,files.map(n=>read('case/'+side+'/orders/'+n).id).sort());
    const order=run(['checkout','case/'+side+'/checkout.json','--out',side+'-check']);
    assert.equal(order.status,side==='before'?2:0,order.stderr);
  }
  assert.equal(run(['timeline','case/pair.json']).status,0);
  assert.notEqual(run(['lab','--out','case']).status,0);
});

test('settlement can be correct at the record level but still fail the product task',()=>{
  const config=JSON.parse(readFileSync(join(root,'examples','lab','order.json'),'utf8'));
  config.order.totalMinor=config.expected.maxMinor+1;
  writeFileSync(join(temp,'over.json'),JSON.stringify(config));
  const result=run(['lab','over.json','--out','over']);
  assert.equal(result.status,2,result.stderr);
  const report=read('over/report.json');
  assert.equal(report.after.timeline,'pass');
  assert.equal(report.after.checkout,'fail');
  assert.equal(report.after.status,'fail');
});

test('a missing authorization or a late reply is observable, invalid fixture rates are errors',()=>{
  const config=JSON.parse(readFileSync(join(root,'examples','lab','order.json'),'utf8'));
  for(const [name,patch,status] of [['no',{approve:false},2],['fast',{commitAt:1},0],['bad',{commitAt:-1},1]]) {
    writeFileSync(join(temp,name+'.json'),JSON.stringify({...config,...patch}));
    assert.equal(run(['lab',name+'.json','--out',name]).status,status,name);
  }
  const no=read('no/report.json');
  assert.equal(no.after.timeline,'fail');
  assert.equal(read('fast/pair.json').after.events.find(e=>e.type==='reply').claim,'complete');
});

test('a catalog study exports a holdout-only bundle without promoting a guessed description',()=>{
  const result=run(['build',join(root,'examples','catalog'),'--out','catalog']);
  assert.equal(result.status,0,result.stderr);
  const pair=read('catalog/discovery.json');
  const raw=JSON.parse(readFileSync(join(root,'examples','catalog','tools.json'),'utf8'));
  const routing=JSON.parse(readFileSync(join(root,'examples','catalog','routing.json'),'utf8'));
  assert.deepEqual(pair.before.tools,raw.tools);
  assert.deepEqual(pair.cases.map(row=>row.query),routing.filter(r=>r.split==='test').map(r=>r.prompt));
  assert.equal(pair.cases.at(-1).group,'negative');
  assert.notDeepEqual(pair.after,pair.before);
  assert.equal(read('catalog/suggestions.json').adopted,false);
});
