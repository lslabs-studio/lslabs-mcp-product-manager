import './tso-lint/engine/check.js';
import {independentDescriptions,questionKey} from './prompts.mjs';
import {checkTools} from './tso-lint/lib/check.mjs';
import {withServer} from './research/wire.mjs';
import {writeServer} from './runtime-files.mjs';
import {copyFile, mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';

const strings=x=>typeof x==='string'&&x.trim().length>0&&x.length<=512&&!/[\p{Cc}\p{Cf}]/u.test(x);
const field=x=>strings(x)&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(x)&&!Object.hasOwn(Object.prototype,x);
const list=x=>Array.isArray(x)&&x.length>0&&new Set(x).size===x.length;
const save=(folder,file,data)=>writeFile(join(folder,file),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
function requireThat(ok,message) {
  if (!ok) throw new Error(message);
}

function selection(spec) {
  const {rows,fields,filters}=spec;
  requireThat(list(fields)&&fields.includes('id')&&fields.every(field),'List public fields including id');
  requireThat(list(filters)&&filters.every(k=>fields.includes(k)),'List permitted lookup fields');
  requireThat(Array.isArray(rows)&&rows.length>0&&rows.length<=5000,'Use 1–5000 source rows');
  const items=rows.map(row=>Object.fromEntries(fields.map(k=>{
    requireThat(row&&Object.hasOwn(row,k)&&strings(row[k]),'Missing or invalid public value: '+k);
    return [k,row[k]];
  })));
  requireThat(list(items.map(row=>row.id)), 'Duplicate source ids');
  return items;
}

function prepare(spec) {
  const {tool,source,description,before,asOf,filters,example}=spec;
  requireThat([source,description,before].every(strings)&&field(tool)&&typeof example==='boolean',
    'Specify source, example status, lookup name and two descriptions');
  requireThat(/^\d{4}-\d{2}-\d{2}$/.test(asOf)&&Number.isFinite(Date.parse(asOf))&&new Date(asOf).toISOString().slice(0,10)===asOf,
    'Use a source date YYYY-MM-DD');
  const rows=selection(spec);
  const properties=Object.fromEntries(filters.map(k=>[k,{type:'string',minLength:1,maxLength:512,
    description:'Exact '+k+' (case insensitive). Examples: '+[...new Set(rows.map(row=>row[k]))].slice(0,4).join(', ')}]));
  return {snapshot:{source,asOf,example,rows},tools:[{name:tool,description,
    inputSchema:{type:'object',properties,required:[],minProperties:1,additionalProperties:false}}]};
}

function queries(spec,tools) {
  const groups=['direct','indirect','negative'];
  const {questions}=spec;
  requireThat(Array.isArray(questions)&&questions.every(q=>strings(q?.query)&&groups.includes(q.group))&&
    groups.every(g=>questions.some(q=>q.group===g)),'Include direct, indirect and negative intent');
  requireThat(list(questions.map(q=>questionKey(q.query))),'Repeat question');
  independentDescriptions([spec.before,spec.description],questions.map(q=>q.query));
  return {before:{tools:[{...tools[0],description:spec.before}]},after:{tools},
    cases:questions.map(({query,group},i)=>({id:'q'+(i+1),query,group,expected:group==='negative'?[]:[spec.tool]}))};
}

function checkReply(test,snapshot,result) {
  const {args,ids:expected,expectedRows}=test;
  const reply=result?.structuredContent?.result;
  const rows=reply?.items;
  const sourceRows=snapshot.rows.filter(r=>expected.includes(r.id));
  const checked=expectedRows===undefined?'ids':'rows';
  const provenance=reply?.source===snapshot.source&&reply?.asOf===snapshot.asOf&&reply?.example===snapshot.example;
  const ok=provenance&&sourceRows.length===expected.length&&same(rows,sourceRows)&&
    (checked==='ids'||same(rows,expectedRows))&&reply.status===(expected.length?'matched':'unknown');
  return {args,expected,actual:rows?.map(r=>r.id)??null,checked,reply,ok};
}

async function callsFor(spec,design,call) {
  const {tests,tool}=spec;
  requireThat(Array.isArray(tests)&&tests.some(t=>t.ids?.length)&&tests.some(t=>t.ids?.length===0),
    'Provide at least one match and one no-match with expected ids');
  const calls=[];
  for(const test of tests) {
    requireThat(Array.isArray(test.ids)&&test.ids.every(strings)&&new Set(test.ids).size===test.ids.length,
      'Test ids must be an array of unique strings');
    requireThat(test.expectedRows===undefined||Array.isArray(test.expectedRows),'expectedRows must be an array');
    const result=(await call({name:tool,arguments:test.args})).result;
    calls.push(checkReply(test,design.snapshot,result));
  }
  for(const args of [{},{_unlisted:'x'}]) {
    const reply=await call({name:tool,arguments:args});
    requireThat(reply.result?.isError===true,'Unexpected acceptance of unsupported filter');
  }
  return calls;
}

// Check two values absent from the first filter without sending the source anywhere.
async function unknownChecks(spec,design,call) {
  const key=spec.filters[0];
  const values=new Set(design.snapshot.rows.map(row=>row[key].trim().normalize('NFKC').toLowerCase()));
  const checks=[];
  for(const word of ['Zorblaxia','Quillovar']) {
    let term=word;
    for(let i=1;values.has(term.toLowerCase());i++) term=word+'-'+i;
    const response=await call({name:spec.tool,arguments:{[key]:term}});
    const body=response.result?.structuredContent?.result;
    const rows=Array.isArray(body?.items)?body.items.length:null;
    checks.push({term,status:body?.status??'invalid',rows});
  }
  return checks;
}

async function exercise(folder,spec,design,input) {
  return withServer(join(folder,'server'),null,async(tools,call)=>{
    requireThat(tools.length===1&&tools[0].name===spec.tool&&tools[0].description===spec.description&&
      same(tools[0].inputSchema,design.tools[0].inputSchema)&&tools[0].annotations?.readOnlyHint,'Catalog mismatch');
    const audit=checkTools(tools,{spec:'2025-11-25'});
    const report=globalThis.ToolDiff.compare(input);
    const calls=await callsFor(spec,design,call);
    const missingNames=await unknownChecks(spec,design,call);
    const noFallback=missingNames.every(row=>row.status==='unknown'&&row.rows===0);
    const missed=report.rows.filter(r=>r.after.status!=='pass').map(r=>r.id);
    const pass=noFallback&&!missed.length&&calls.every(c=>c.ok)&&!audit.findings.some(f=>f.kind==='spec');
    const proof={status:pass?'ready-local':'revise',source:spec.source,asOf:spec.asOf,example:spec.example,
      calls,missingNames,invalidRejected:2,discovery:{...report.summary,recorded:report.recorded},missed,definitionFindings:audit.findings.length,
      evidence:'Scripted local stdio calls and a separate lexical comparison of supplied descriptions. No model or live integration tested.'};
    if(calls.some(c=>c.checked==='ids')) {
      proof.evidence+=' ID-only checks cannot detect incorrect source values. Supply independent expectedRows.';
    }
    await save(folder,'audit.json',audit);
    await save(folder,'queries.json',input);
    await save(folder,'proof.json',proof);
    await save(folder,'discovery.json',report);
    return proof;
  });
}

export async function make(args) {
  requireThat(args.length===3&&args[1]==='--out','make brief.json --out NEW_DIRECTORY');
  const spec=JSON.parse((await readFile(args[0],'utf8')).replace(/^\uFEFF/,''));
  const design=prepare(spec);
  const input=queries(spec,design.tools);
  const folder=resolve(args[2]);
  await mkdir(folder);
  const server=join(folder,'server');
  await writeServer(server,design);
  await copyFile(new URL('../../LICENSE',import.meta.url),join(server,'LICENSE'));
  const proof=await exercise(folder,spec,design,input);
  if(proof.status!=='ready-local') process.exitCode=2;
  else await save(folder,'client.local.json',{mcpServers:{[spec.tool]:{command:'node',args:[join(server,'server.mjs')]}}});
  const summary=['# '+spec.tool,proof.status,proof.evidence,
    'Source type: '+(spec.example?'synthetic demo':'dated snapshot'),
    'Lookup checks: '+proof.calls.filter(r=>r.ok).length+'/'+proof.calls.length,
    'Checks with separate expected rows: '+proof.calls.filter(r=>r.checked==='rows').length+'/'+proof.calls.length,
    'Absent terms returning unknown with zero rows: '+proof.missingNames.filter(r=>r.status==='unknown'&&r.rows===0).length+'/2',
    'Lexical, one tool: '+proof.discovery.before+' → '+proof.discovery.after+' of '+proof.discovery.total,
    'Missed IDs: '+(proof.missed.join(', ')||'none')];
  await writeFile(join(folder,'summary.md'),summary.join('\n\n')+'\n',{flag:'wx'});
  process.stdout.write(JSON.stringify(proof)+'\n');
}
