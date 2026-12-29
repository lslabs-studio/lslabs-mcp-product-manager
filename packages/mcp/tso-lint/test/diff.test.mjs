import test from 'node:test';
import assert from 'node:assert/strict';
import '../engine/check.js';

const {compare,example,share}=globalThis.ToolDiff;

test('anonymized repro preserves token collisions, identity and rankings but no source strings',()=>{
  const input=example();
  input.private='SECRETS';
  input.before.tools[0].inputSchema.properties.shipping_id={description:'customer SECRETS'};
  input.after.tools[0].title='客戶服務';
  input.cases.push({id:'secret case',query:'客戶',expected:['track_parcel']});
  const repro=globalThis.ToolDiff.redact(input);
  assert.doesNotMatch(JSON.stringify(repro),/SECRET|track_parcel|shipment|delivery|shipping|客戶|secret case/);
  const a=compare(input);
  const b=compare(repro);
  assert.deepEqual(a.summary,b.summary);
  for(const [i,row] of a.rows.entries()){
    assert.equal(row.change,b.rows[i].change);
    for (const side of ['before','after']) assert.deepEqual(row[side].ranking.map(r=>r.score),b.rows[i][side].ranking.map(r=>r.score));
  }
});
const tool=(name,description)=>({name,description,inputSchema:{type:'object'}});
const query=(queryText,expected=['book'])=>({id:'1',query:queryText,expected,group:expected.length?'indirect':'negative'});
function pair(before,after,task) {
  return {before:{tools:before},after:{result:{tools:after}},cases:[task],k:1};
}

test('balanced totals must not hide a lost customer phrase',()=>{
  const input=example();
  const {rows,summary}=compare(input);
  assert.equal(summary.before,summary.after);
  assert.equal(summary.regressions,1);
  assert.equal(summary.gains,1);
  assert.equal(summary.uncertain,0);
  assert.match(rows.find(row=>row.change==='regression').query,/shipment/i);
  assert.match(rows.find(row=>row.change==='gain').query,/delivery/i);
  input.after.tools[0].description+=' Find a shipment.';
  assert.equal(compare(input).summary.regressions,0);
});

test('a tie across k cannot be resolved by source order',()=>{
  const tools=[tool('book','room'),tool('read','room')];
  const input=pair(tools,[...tools].reverse(),query('room'));
  const [row]=compare(input).rows;
  assert.equal(row.before.status,'unknown');
  assert.equal(row.change,'uncertain');
  assert.deepEqual(row.before.ranking,row.after.ranking);
  assert.deepEqual(row.after.ranking.map(r=>r.rank),[1,1]);
  assert.equal(compare({...input,k:2}).summary.after,1);
  input.cases[0].expected.push('read');
  assert.equal(compare(input).summary.before,1);
});

test('competitor masks, direct, bilingual and negative requests stay separate',()=>{
  const input=pair([tool('book','訂位')],[tool('book','訂位'),tool('rival','訂位 餐廳')],query('餐廳訂位'));
  input.cases.push({...query('book'),group:'direct',id:'two'},
    {...query('refund',[]),id:'no'}, {...query('music',[]),id:'music'});
  input.after.result.tools.push(tool('bogus','refund'));
  const out=compare(input);
  assert.deepEqual(out.rows.map(r=>r.change),['regression','unchanged','regression','unchanged']);
  assert.deepEqual(out.rows[2].after.ranking[0].terms,['refund']);
  assert.equal(out.rows[0].after.ranking[0].name,'rival');
  assert.equal(out.summary.after,2);
});

test('a stale label blocks both versions, while the rest of a batch still gets evaluated',()=>{
  const input=example();
  input.cases.push({...query('bring back the service',['retired']),id:'broken-label'});
  const result=compare(input);
  assert.equal(result.invalidLabels,1);
  assert.equal(result.rows.at(-1).before.stage,'invalid-label');
  assert.equal(result.rows.at(-1).after.status,'fail');
  assert.equal(result.summary.regressions,1);
  assert.equal(result.rows.length,input.cases.length);
});

test('a chosen name must exist in the recorded catalog',()=>{
  const input=example();
  const chosen=input.before.tools[0].name;
  const trace={chosen,candidates:[chosen],searched:true,argumentsMatch:true,versionMatches:true};
  input.cases[0].observed={before:trace,after:trace};
  input.after.tools.shift();
  const result=compare(input);
  assert.equal(result.rows[0].after.status,'unknown');
  assert.equal(result.rows[0].after.stage,'inconsistent');
});

test('removed targets and invalid tools or requests are called out',()=>{
  const input=pair([tool('book','desk')],[tool('read','desk')],query('desk'));
  const out=compare(input);
  assert.equal(out.summary.regressions,1);
  assert.ok(out.warnings.length>0);
  for(const patch of [{before:{}},{after:[]},{before:[tool('same',''),tool('same','a')]},
    {before:{tools:[tool('book','desk')],nextCursor:'more'}},{k:0},{k:1.5},{k:21},
    {cases:[]},{cases:[query(' ')]},{cases:[query('a'),query('b')]},
    {cases:[{...query('hello'),group:null}]},
    {cases:[query('hello',[''])]},{cases:[{query:'missing target'}]}]){
    assert.throws(()=>compare({...input,...patch}));
  }
});

test('a missing client observation never becomes a simulated success',()=>{
  const input=example();
  const chosen=input.cases[0].expected[0];
  const good={searched:true,candidates:[chosen],chosen,argumentsMatch:true,versionMatches:true};
  const variants=[
    [{},'unknown'],[{searched:false,versionMatches:true},'not-searched'],[{searched:false},'unknown'],
    [{searched:true,candidates:[],versionMatches:true},'not-shortlisted'],[{searched:true,candidates:[]},'unknown'],
    [{...good,chosen:null},'not-selected'],[{...good,argumentsMatch:false},'wrong-arguments'],
    [{...good,versionMatches:false},'stale'],[good,'selected'],
    [{...good,versionMatches:undefined},'unknown'],[{...good,argumentsMatch:undefined},'unknown'],
    [{...good,argumentsMatch:true,candidates:['elsewhere']},'inconsistent'],
    [{...good,searched:false,candidates:[]},'inconsistent']
  ];
  for (const [trace,stage] of variants){
    input.cases[0].observed={before:good,after:trace};
    const row=compare(input).rows[0];
    assert.equal(row.after.stage,stage);
    assert.equal(row.before.status,'pass');
    if (['unknown','stale','inconsistent'].includes(stage)) assert.equal(row.change,'uncertain');
    if (stage==='selected') assert.equal(row.after.status,'pass');
  }
  input.cases[0].observed={before:good};
  assert.equal(compare(input).rows[0].after.status,'unknown');
});

test('negative observations require a version-matched abstention',()=>{
  const input=example();
  input.cases=[{...query('will it rain?',[]),observed:{before:{chosen:null,versionMatches:true},after:{}}}];
  const row=compare(input).rows[0];
  assert.equal(row.before.status,'pass');
  assert.equal(row.after.status,'unknown');
  for(const trace of [{chosen:null},{chosen:null,versionMatches:false},{versionMatches:true}]){
    input.cases[0].observed.after=trace;
    assert.equal(compare(input).rows[0].after.status,'unknown');
  }
});

test('a long CJK name and repeated single-character terms can still travel in a repro',()=>{
  const name='找'.repeat(190);
  const list=[tool(name,'店家')];
  const input=pair(list,list,query('店'.repeat(1200),[name]));
  const safe=globalThis.ToolDiff.redact(input);
  assert.equal(compare(safe).summary.before,1);
  assert.doesNotMatch(JSON.stringify(safe),/找|店/);
});

test('sharing is a redacted PR note, including uncertainty but no ids, phrases or names',()=>{
  const input=example();
  input.cases[0].id='SECRET'; input.cases[0].query+=' PRIVATE';
  for(const lang of ['en','zh-TW']){
    const report=compare(input,lang);
    const markdown=share(report,lang);
    assert.doesNotMatch(markdown,/shipment|SECRET|PRIVATE|track_parcel/);
    assert.match(markdown,/LS-Labs/);
    assert.doesNotMatch(markdown,/https?:\/\//);
    assert.match(markdown,/1/);
  }
});
