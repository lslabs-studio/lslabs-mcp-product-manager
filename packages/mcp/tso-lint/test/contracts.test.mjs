import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkTools} from '../lib/check.mjs';
import {checkText} from '../lib/report.mjs';
import {draftCards} from '../lib/cards.mjs';

const shape=(properties={},required=[],closed=false)=>({type:'object',properties,required,additionalProperties:!closed});
const string=description=>({type:'string',description});
const tool=(name,description,inputSchema=shape(),outputSchema)=>({name,description,inputSchema,outputSchema});
const inspect=(...list)=>checkTools(list).findings;
const rules=(...list)=>inspect(...list).map(f=>f.rule);

test('a required key forbidden by the schema is provable without invoking anything',()=>{
  const input=shape({code:string('User-provided voucher code.')},['coupon'],true);
  const suspect=tool('use_coupon','Use a coupon.',input);
  const [item]=inspect(suspect);
  assert.equal(item.rule,'impossible-input');
  assert.equal(item.status,'fail');
  assert.equal(item.evidence,'verified');
  assert.equal(item.blocker,true);
  assert.match(item.found,/coupon/);
  assert.match(checkText(checkTools([suspect])).split('\n')[0],/1 contradiction.*0 suspects/);
  for (const repair of [{additionalProperties:true},{required:['code']},{patternProperties:{'^coupon':{type:'string'}}}]) {
    assert.deepEqual(rules({...suspect,inputSchema:{...input,...repair}}),[]);
  }
});

test('method names in a neighboring dispatcher are not missing tools',()=>{
  const commands=tool('library_action','Run a named operation.',shape({
    method:{type:'string',enum:['lookup_reader','list_readers'],description:'Which operation to run.'}
  }));
  const key=string('Value returned by lookup_reader.');
  const read=tool('get_books','Get books.',shape({key},['key']));
  const optional={...read,inputSchema:shape({key})};
  const notes=list=>checkTools(list).untested.filter(row=>row.reason.includes('lookup_reader'));
  assert.match(notes([optional])[0].reason,/optional/i);
  assert.deepEqual(notes([optional,commands]),[]);
  assert.deepEqual(notes([read]),[]);
  assert.deepEqual(rules(commands,read),[]);
  assert.deepEqual(rules(read),['tool-reference-missing']);
  const note=tool('write_note','Post a note.',shape({note:string('Text provided by team_members.')}));
  assert.deepEqual(rules(note),[]);
});

test('nested tokens, punctuation, incidental words and Cursor as a title do not invent a missing field',()=>{
  const input=shape({cursor:{...string('Send nextCursor after the previous call.'),title:'Cursor'}},[],true);
  const output=shape({page:shape({nextCursor:string('Continuation token.')})},[],true);
  const normal=tool('list_letters','Return an envelope.',input,output);
  assert.deepEqual(rules(normal),[]);
  const custom=tool('list_photos','After a response, pass nextCursor as image_page.',shape({image_page:string('Token.')},[],true),output);
  assert.deepEqual(rules(custom),[]);
});

test('explicit graded labels and resource tier numbers are not opaque finish options',()=>{
  const log=tool('read_logs','Filter logs.',shape({
    severities:{type:'array',description:'Severity (I info, W warning, D1-D4 debug).',items:{type:'string',enum:['I','W','D1','D2','D3','D4']}},
    tier:{type:'string',description:'Workspace size class with default M10.',enum:['M5','M10','M20']}
  }));
  assert.deepEqual(rules(log),[]);
});

test('first page omission and next-page fields are checked in both directions',()=>{
  const cursor={cursor:string('Omit for the first page. Copy nextCursor on later pages.')};
  const next={nextCursor:string('Continuation for the next page.')};
  const list=(i,o)=>tool('list_songs','For another page, pass nextCursor back as cursor.',i,o);
  assert.deepEqual(rules(list(shape(cursor),shape(next))),[]);
  assert.deepEqual(rules(list(shape(cursor,['cursor']),shape(next))),['pagination-first-page']);
  assert.deepEqual(rules(list(shape({},[],true),shape(next))),['pagination-input']);
  assert.deepEqual(rules(list(shape(cursor),shape({},[],true))),['pagination-output']);
  assert.deepEqual(rules(list(shape(),shape())),[]);
});

test('a dependency remains visible in prose, including when an argument has that name',()=>{
  const find=tool('resolve_store','Return a store reference.',shape(),shape({storeRef:string('Internal store reference.')}));
  const reserve=note=>tool('hold_item','Reserve an item.',shape({storeRef:string(note)},['storeRef']));
  const action=reserve('Pass the storeRef field returned by resolve_store.');
  assert.deepEqual(rules(find,action),[]);
  for (const ref of ['Reference returned by resolve_store.','請使用 resolve_store 回傳的編號。','取自 resolve_store 的結果。']) {
    assert.deepEqual(rules(reserve(ref)),['tool-reference-missing']);
  }
  assert.deepEqual(rules({...find,outputSchema:shape({name:string('Display name')},[],true)},action),['source-field-unlisted']);
  const request=tool('notify','Call the "resolve_store" tool first.',shape({resolve_store:string('Lookup preference.')}));
  assert.deepEqual(rules(request),['tool-reference-missing']);
  assert.ok(draftCards([action])[0].checks.some(c=>c.missing_names?.includes('resolve_store')));
});

test('do not demand optional external lookups for the minimum invocation or interpret paper formats',()=>{
  const input=shape({paper:{type:'string',enum:['A5','A6']},tag:string('A tag returned by list_custom_tags.')},['paper']);
  const print=tool('print_card','Print a card.',input);
  assert.deepEqual(rules(print),[]);
  assert.ok(checkTools([print]).untested.some(row=>/list_custom_tags/.test(row.reason)));
  assert.deepEqual(rules(tool('tag','Tag the card.',{...input,required:['tag']})),['tool-reference-missing']);
});

test('limited access and explicit instruction conflicts surface as questions',()=>{
  const hold=description=>tool('hold','Hold a ticket.',shape({key:string(description)},['key']));
  assert.deepEqual(rules(hold('Staff only. A customer cannot supply this code.')),['source-inaccessible']);
  assert.deepEqual(rules(hold('A customer cannot supply this code. Read it from the signed receipt.')),[]);
  const ask=tool('choose_seat','Never ask the visitor to clarify. Never choose the seat yourself.');
  assert.deepEqual(rules(ask),['clarification-blocked']);
});

test('code meanings can be in a tool description or a const title',()=>{
  const choose=(description,field)=>tool('choose','Set the selected coating. '+description,shape({finish:field},['finish']));
  const colors={type:'string',description:'Requested coating.',enum:['A7','Y9']};
  assert.deepEqual(rules(choose('',colors)),['input-code-unexplained']);
  assert.deepEqual(rules(choose('Use A7 for red and Y9 for blue.',colors)),[]);
  assert.deepEqual(rules(choose('Use A7 for red and X8 for blue.',colors)),['input-code-mismatch']);
  assert.deepEqual(rules(choose('Copy the code exactly from the customer ticket.',colors)),[]);
  const variants={oneOf:[{const:'1',title:'Green'},{const:'9',title:'Gold'}]};
  assert.deepEqual(rules(choose('',variants)),[]);
  assert.deepEqual(rules(choose('',{oneOf:variants.oneOf.map(v=>({const:v.const}))})),['input-code-unexplained']);
  assert.deepEqual(rules(choose('',{type:'integer',enum:[10,25,50],description:'Results per page.'})),[]);
});

test('outcome codes use the full local legend, and contradictions are not explanations',()=>{
  const from=(description,node)=>tool('station','Read station availability. '+description,shape(),shape({state:node}));
  const status={...string('Reservation status.'),enum:['G1','X2']};
  assert.deepEqual(rules(from('G1 means free. X2 means occupied.',status)),[]);
  const [problem]=inspect(from('G1 means free.',status));
  assert.match(problem.found,/X2/);
  assert.doesNotMatch(problem.found,/G1/);
  const item=from('A true state means available.',{type:'boolean',description:'True means the station is not available.'});
  assert.deepEqual(rules(item),['outcome-conflict']);
  assert.deepEqual(rules(from('A true state means available.',{type:'boolean',description:'True means the station is available.'})),[]);
});
