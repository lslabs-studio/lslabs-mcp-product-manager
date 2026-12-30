// Local deterministic clock and file-backed orders. No payment or network code.
import {mkdir,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {put,read} from '../shared.mjs';
import {checkout} from './index.mjs';
import '../ax-replay/viewer/engine/check.js';
import {standalone} from '../../scripts/standalone.mjs';

const sample=new URL('../../examples/lab/order.json',import.meta.url);
const run='demo-intent-1';
const trace=globalThis.AXReplay;
const timing=value=>Number.isFinite(value)&&value>=0&&value<=86400;

function validate(c) {
  if(!c || ![c.commitAt,c.retryAt,c.replyAt].every(timing) || c.retryAt===0){
    throw new Error('Use seconds from 0 to 86400 for commitAt, replyAt and retryAt. Retry must come after the first attempt.');
  }
  if(typeof c.approve!=='boolean') throw new Error('Set approve to true or false.');
  const check=checkout({run,before:[],after:[{...c.order,id:'sample',run}],expected:c.expected,settled:true});
  if(check.status==='unknown') throw new Error('Check expected and order against examples/lab/order.json.');
  const empty={events:[]};
  trace.compare({task:c.task,version:c.version,before:empty,after:empty});
}

function clock(c) {
  const actions=[];
  if(c.approve) actions.push({at:0,type:'approve'});
  for (const [n,at] of [0,c.retryAt].entries()) {
    actions.push({at,type:'attempt'},{at:at+c.commitAt,type:'commit',n});
  }
  actions.push({at:c.replyAt,type:'reply'});
  actions.push({at:Math.max(c.retryAt+c.commitAt,c.replyAt)+1,type:'settle'});
  return actions.sort((a,b)=>a.at-b.at);
}

async function snapshot(folder) {
  const names=(await readdir(folder)).sort();
  return Promise.all(names.map(async file=>JSON.parse(await read(join(folder,file)))));
}

async function commit(folder,id,order) {
  const path=join(folder,id+'.json');
  try {
    await put(path,{...order,id,run});
    return true;
  } catch(error){
    if(error.code!=='EEXIST') throw error;
    const row=JSON.parse(await read(path));
    if(row.id!==id || row.run!==run) throw new Error('Unexpected existing order.',{cause:error});
    return false;
  }
}

async function play(c,out,reuseKey) {
  const folder=join(out,'orders');
  await mkdir(folder,{recursive:true});
  const before=await snapshot(folder);
  const events=[];
  for(const {type,at,n} of clock(c)) {
    if(type==='reply'||type==='settle'){
      const ids=(await snapshot(folder)).map(item=>item.id);
      const e={at,type,ids};
      if(type==='reply') e.claim=(!reuseKey||ids.length===1)?'complete':'pending';
      events.push(e);
    } else if(type==='commit'){
      const id='order-'+(reuseKey?1:n+1);
      if(await commit(folder,id,c.order)) events.push({type,at,version:c.version,id});
    } else events.push({type,at,version:c.version});
  }
  const data={run,expected:c.expected,before,after:await snapshot(folder),settled:true};
  await put(join(out,'checkout.json'),data);
  return {events,checkout:checkout(data)};
}

function verdict(timeline,task) {
  const status=[timeline.status,task.status];
  return {timeline:timeline.status,checkout:task.status,orders:task.orderIds?.length??null,
    status:status.includes('fail')?'fail':status.includes('unknown')?'unknown':'pass'};
}

function describe(result) {
  const row=(label,x)=>'| '+[label,x.orders,x.timeline,x.checkout,x.status].join(' | ')+' |';
  return [
    '# One intent, two attempts','',
    'Local fixture with a simulated clock. Neither implementation receives an acknowledgement for its first call.',
    'Before uses a new key and announces completion immediately. After reuses the same key and checks the read-back at reply time.','',
    '| Design | Saved orders | Timeline | Product checks | Overall |',
    '| --- | ---: | --- | --- | --- |',
    row('Before',result.before),row('After',result.after),'',
    '[Open the local interactive comparison](index.html) · Ordinal steps, substituted identifiers and product verdicts.',
    'Open [pair.json](pair.json) in AX Replay to inspect authorization, reply and settlement.',
    'Compare [before](before/checkout.json) and [after](after/checkout.json) for SKU, quantity, currency, price cap and payment.',
    'The two changes are bundled. This example does not isolate their effects or test any live service.',''
  ].join('\n');
}

export async function lab(out,file=sample) {
  const config=JSON.parse(await read(file));
  validate(config);
  const before=await play(config,join(out,'before'),false);
  const after=await play(config,join(out,'after'),true);
  const pair={task:config.task,version:config.version,before:{events:before.events},after:{events:after.events}};
  const timeline=trace.compare(pair);
  const result={before:verdict(timeline.before,before.checkout),after:verdict(timeline.after,after.checkout)};
  await put(join(out,'pair.json'),pair);
  const sequence=trace.redact(pair);
  await put(join(out,'index.html'),standalone({pair:sequence,summary:result}));
  await put(join(out,'repro.json'),sequence);
  await put(join(out,'report.json'),result);
  await put(join(out,'README.md'),describe(result));
  return result;
}
