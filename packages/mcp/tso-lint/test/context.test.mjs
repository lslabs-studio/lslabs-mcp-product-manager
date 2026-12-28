import test from 'node:test';
import assert from 'node:assert/strict';
import {checkTools} from '../lib/check.mjs';

const text={type:'string'};
const flag={type:'boolean'};
function entry(name,description,properties={},output,annotations) {
  const tool={name,description,inputSchema:{type:'object',properties,required:Object.keys(properties)}};
  if(output) tool.outputSchema={type:'object',properties:output};
  if(annotations) tool.annotations=annotations;
  return tool;
}
const rules=(...tools)=>checkTools(tools).findings.map(f=>f.tool+' '+f.rule);
const reference='edit tool-reference-missing';

test('a field assignment or inline operation is not a shortened tool name',()=>{
  for (const desc of [
    'Use remove_label_ids=123 to clear a label.',
    'Use remove_label_ids: 123 to clear a label.',
    'Use find_replace for edits. Send {"type":"find_replace"} inside the operations list.',
    'It is more efficient than calling update_note five times.',
    'This is more reliable than setting labels via update_note.',
    'Use edit with add_caption for a title.'
  ]) assert.deepEqual(rules(entry('edit',desc)),[],desc);
  for(const desc of ['Use remove_labels for this.','Instead call update_note.','Use the delete_note tool.']) {
    assert.deepEqual(rules(entry('edit',desc)),[reference],desc);
  }
});

test('an identifier has a local source only when a related tool can supply it',()=>{
  const remove=entry('remove_workspace','Remove a workspace.',{workspace_id:text});
  const flag='remove_workspace required-input-unexplained';
  assert.deepEqual(rules(remove),[flag]);
  assert.deepEqual(rules(remove,entry('list_invoices','List invoice IDs.')),[flag]);
  assert.deepEqual(rules(remove,entry('list_workspaces','List all workspaces and their IDs.')),[]);
  assert.deepEqual(rules(remove,entry('list_workspaces','List workspace summaries.',{},{titles:{type:'array',items:text}})),[flag]);
  assert.deepEqual(rules(remove,entry('create_workspace','Start a workspace and return a workspace ID.')),[]);
  assert.deepEqual(rules(entry('detail','Use an author ID or a URL from search.',{author_id_or_url:text})),[]);
});

test('nested examples, fixed width and self-evident labels do not justify noise on a sibling',()=>{
  const t=entry('create_watcher','Create a watcher.',{
    region:{...text,minLength:2,maxLength:2},name:text,title:text,
    lines:{type:'array',items:{type:'object',properties:{sku:{...text,description:'Stock number.'}}}},
    fileSizeLimit:{type:'number'}
  });
  const findings=checkTools([t]).findings;
  assert.deepEqual(findings.map(f=>f.field),['/inputSchema/properties/fileSizeLimit']);
});

test('recognize actual result flags, not a record field, fixed value, count or any token named code',()=>{
  const list=entry('list_models','List deployed models.',{},{
    totalResults:{type:'integer'},focusOnUserCode:flag,success:{...flag,const:true},
    model:{type:'object',properties:{expired:flag,status:{type:'integer'}}},
    is_partial:flag,total:{type:'integer'},returned:{type:'integer'}
  });
  assert.deepEqual(rules(list),[]);
  const find=entry('list_orders','List orders.',{},{incomplete_results:flag});
  assert.deepEqual(rules(find),['list_orders outcome-unexplained']);
});

test('success alone needs a follow-up for a deferred or destructive action',()=>{
  const merge=entry('merge_workspace','Merge a workspace.',{},{success:flag});
  const blocker='merge_workspace outcome-unexplained';
  assert.deepEqual(rules(merge),[]);
  assert.deepEqual(rules(merge,entry('list_workspaces','Check the status here to see when merge and reset complete.')),[blocker]);
  assert.deepEqual(rules({...merge,annotations:{destructiveHint:true}}),[blocker]);
  assert.deepEqual(rules({...merge,description:'Queue a merge and return immediately.'}),[blocker]);
});

test('explicit side-effect limits and opposite destructive hints remain distinguishable',()=>{
  const link=entry('create_order_link','Creates a link only. Nothing is charged or booked.',{},null,{readOnlyHint:true});
  const write=entry('create_order','Create an order.',{},null,{readOnlyHint:true});
  const read=entry('api_post_search','Search by title.',{},null,{destructiveHint:true});
  assert.deepEqual(rules(link,write,read),['create_order hint-conflict','api_post_search hint-conflict']);
});

test('format alone cannot tell an agent whose contact information is required',()=>{
  const contact={...text,format:'email'};
  const item=entry('find_policy','Find the policy using an email.',{email:contact});
  assert.deepEqual(rules(item),['find_policy required-input-unexplained']);
  item.inputSchema.properties.email={...contact,description:'Email of the account owner.'};
  assert.deepEqual(rules(item),[]);
});

test('an ordinary step is different from two tools competing for the same task',()=>{
  const first=entry('list_sites','List sites.');
  assert.deepEqual(rules(first,entry('delete_site','Call list_sites rather than asking the user for the address.')),[]);
  const a=entry('fill','Fill in one input.');
  const b=entry('fill_many','Fill in multiple inputs. Prefer this tool over fill when entering a form.');
  assert.deepEqual(rules(a,b),['fill boundary-one-sided']);
  assert.deepEqual(rules(entry('list_all','List entries from all namespaces.'),entry('list_ns','List entries from the specified namespace.')),[]);
});

test('a lookup with an optional update is not a read and a checked address is not the sender',()=>{
  const mix=entry('scale','Get or update the scale.',{},null,{destructiveHint:true});
  const contact=entry('inspect','Look up a number.',{phone:{...text,description:'The phone number to check in E.164 format.'}});
  assert.deepEqual(rules(mix,contact),[]);
  assert.deepEqual(rules(entry('apply_format','Use a template.\napply_format with create_header for titles.')),[]);
});

test('result summaries can name their collection and allow null entries',()=>{
  const orders=entry('list_orders','List orders.',{},{order_count:text,returned_orders:text,is_partial:flag});
  const tree=entry('list_files','List all files.',{},{files:{type:['null','array']},truncated:flag});
  assert.deepEqual(rules(orders,tree),[]);
  const unresolved=entry('get_status','Read progress.',{},{success:{...flag,description:'Status flag.'}});
  assert.deepEqual(rules(unresolved),['get_status outcome-unexplained']);
});

test('a generic return sentence should not clear the result of a queued operation',()=>{
  const good=entry('start_job','Queue a job and return immediately.',{},
    {success:{...flag,description:'True when the job was accepted, not when the job has finished.'}});
  assert.deepEqual(rules(good),[]);
});

test('a cursor or numeric end index explicitly explains where the returned slice ends',()=>{
  const textPage=entry('read_book','Returns one text window. Pass nextInput to continue.',{},
    {truncated:flag,startIndex:text,endIndex:text,totalLength:text,nextInput:text});
  const attachment=entry('search_files','List files. Use nextOffset to continue.',{},
    {truncated:flag,hasMore:flag,returned:text,nextOffset:text,files:{type:'array'},actions:{type:'array'}});
  assert.deepEqual(rules(textPage,attachment),[]);
  const noSignal=entry('inspect','Get the full source.',{},{truncated:flag});
  assert.deepEqual(rules(noSignal),['inspect outcome-unexplained']);
});
