import { join } from 'node:path';
import { inputOf } from './source.mjs';
import { analyze,makeWorkflow } from './design.mjs';
import { compare } from './runtime/experiment.mjs';
import { writeStudy } from './report.mjs';
import { tune } from './selection.mjs';
import { read,put,audit } from '../shared.mjs';
import { replay } from '../ax-replay/index.mjs';
import { checkout } from '../ax-checkout-lab/index.mjs';

async function exportServer(out,design,cases) {
  const dir=join(out,'server');
  for(const name of ['server','engine','quote','experiment','http','verify']) {
    const text=await read(new URL('./runtime/'+name+'.mjs',import.meta.url));
    await put(join(dir,name+'.mjs'),text);
  }
  await put(join(dir,'design.json'),design);
  if(cases) await put(join(dir,'cases.json'),cases);
  await put(join(out,'mcp-config.example.json'),{mcpServers:{product:{command:'node',args:[join(dir,'server.mjs')]}}});
}
async function setupApi(plan,config,out) {
  let design={tools:plan.tools,fixtures:config.fixtures||[]};
  if(!config.workflow && plan.proposed.length) {
    await put(join(out,'candidates.json'),plan.proposed.map(workflow=>({task:plan.task,workflow})));
  }
  if(config.workflow) {
    const taskTool=makeWorkflow(plan.tools,config.workflow);
    await put(join(out,'candidates.json'),{endpoints:plan.tools,workflow:[taskTool]});
    if(config.cases) {
      const result=await compare(plan.tools,taskTool,design.fixtures,config.cases);
      design=result.design;
      plan.evaluation=result.evaluation;
      plan.tools=design.tools;
    } else plan.deferred.push({name:taskTool.name,reason:'已提出合併版本，待補對照題'});
  }
  if (plan.tools.length) await exportServer(out,design,config.cases);
}
async function attach(path,label,judge,out) {
  try {
    return await audit(path,label,judge,out);
  } catch(e) {
    if (!(e instanceof SyntaxError || e instanceof TypeError || e.message==='沒有可驗收的資料')) throw e;
    const counts={pass:0,fail:0,unknown:1};
    await put(join(out,'report.json'),{kind:label,counts,error:'invalid_input'});
    await put(join(out,'report.md'),'# '+label+'\n\n無法解析輸入，請檢查 JSON 格式和資料欄位。未執行驗收。\n');
    return counts;
  }
}
function discoveryBundle(before,after,routing) {
  const cases=routing.filter(r=>r.split==='test').map(({prompt,expected},i)=>({
    id:'holdout-'+(i+1),query:prompt,expected:expected?[expected]:[],
    group:expected ? (prompt.includes(expected)?'direct':'indirect') : 'negative'
  }));
  return {before:{tools:before},after:{tools:after},k:1,cases};
}

export async function build(source,out,task) {
  const {input,origin,config,replay:log,checkout:orders}=await inputOf(source);
  const s={...analyze(input,task||config.task),origin,evaluation:null,extensions:{}};
  if (config.routing) {
    const {tools,...result}=tune(s.tools,config.routing);
    s.selection=result;
    const changes=tools.flatMap((t,i)=>t.description===s.tools[i].description?[]:[{name:t.name,from:s.tools[i].description,to:t.description}]);
    await put(join(out,'suggestions.json'),{changes,adopted:false,review:'只做檢索實驗，使用前須核對語意'});
    await put(join(out,'routing.json'),result);
    await put(join(out,'discovery.json'),discoveryBundle(s.tools,tools,config.routing));
  }
  if(s.source==='openapi') await setupApi(s,config,out);
  if(log) s.extensions['ax-replay']=await attach(log,'AX Replay',replay,join(out,'ax-replay'));
  if(orders) s.extensions['ax-checkout-lab']=await attach(orders,'AX Checkout Lab',checkout,join(out,'ax-checkout-lab'));
  await writeStudy(out,s);
  return s;
}
