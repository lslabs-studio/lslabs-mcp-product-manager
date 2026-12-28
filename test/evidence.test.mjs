import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { analyze,makeWorkflow } from '../packages/mcp/design.mjs';
import { evaluate,compare } from '../packages/mcp/runtime/experiment.mjs';
import { execute } from '../packages/mcp/runtime/engine.mjs';
import { replay } from '../packages/ax-replay/index.mjs';
const sample=async name=>JSON.parse(await readFile(new URL('../examples/booking/'+name+'.json',import.meta.url)));
const spec=await sample('openapi');
spec.paths['/branches/{branch_id}/availability'].get.responses['200'].content={
  'application/json':{schema:{type:'object',required:['available'],properties:{available:{type:'boolean'}}}}
};
const {tools:operations}=analyze(spec);
const taskTool=makeWorkflow(operations,(await sample('project')).workflow);
const fixtures=await sample('fixtures'),cases=await sample('cases');
const entry=cases.find(c=>c.id==='partial-unknown');
const record=fixtures.find(f=>f.args.branch_id==='X2'&&f.args.date===entry.args.date);
const original={operations,tools:[taskTool],variant:'workflow',taskTool,fixtures};
test('timeouts are not interchangeable with missing or duplicated fixture records',async()=>{
 for(const invalid of [fixtures.filter(f=>f!==record),[...fixtures,record]]) {
  const plan={...original,fixtures:invalid};
  await assert.rejects(execute(plan,taskTool.name,entry.args));
  assert.equal((await evaluate(plan,[entry])).failed,1);
  const exp=await compare(operations,taskTool,invalid,cases);
  assert.equal(exp.evaluation.holdout.failed,1);
  assert.equal(exp.evaluation.alternative.failed,1);
 }
});
test('invalid return fields cannot masquerade as a successful result or a recorded timeout',async()=>{
 for(const invalid of [{},{available:'yes'}]) {
  const plan={...original,fixtures:fixtures.map(row=>row===record?{tool:row.tool,args:row.args,result:invalid}:row)};
  await assert.rejects(execute(plan,taskTool.name,entry.args));
 }
});
test('queued writes without a receipt stay unknown',()=>{
 assert.equal(replay({mode:'direct',turns:[{}],snapshots:[{tasks:[],queue:[{}]}],outcome:'unverifiable',checks:{created_right:false}}).status,'unknown');
});
