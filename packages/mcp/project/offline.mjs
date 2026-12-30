// Functional check without a model: can this design reach every backend request a question needs?
// It says nothing about whether an AI would pick the right tool.
import { execute } from '../runtime/engine.mjs';
import { allows } from './grade.mjs';
import { sameCall } from './store.mjs';

function workflowAttempts(tool,wanted) {
  const {list,detail,foreign}=tool.workflow;
  const details=wanted.filter(call=>call.op===detail);
  return wanted.filter(call=>call.op===list).map(call=>{
    const args={...call.args};
    for(const [key,value] of Object.entries(details[0]?.args??{})) if(key!==foreign) args[key]=value;
    return args;
  });
}
const attemptsFor=(tool,wanted)=>tool.workflow?workflowAttempts(tool,wanted)
  :wanted.filter(call=>call.op===tool.operation).map(call=>call.args??{});

async function attempt(design,tool,args) {
  const backend=[];
  try {
    await execute(design,tool.name,args,undefined,request=>backend.push(request));
    return {tool:tool.name,arguments:args,backend,ok:true};
  } catch(e) {
    return {tool:tool.name,arguments:args,backend,ok:false,error:e.message};
  }
}

export async function offlineCase(design,testCase) {
  const {action,backend=[],allow=[]}=testCase.expect;
  if(action!=='call') return {status:'untested',unsafe:false,calls:[],
    reasons:[{code:'needs-model',text:'要不要追問或拒絕，只有接上真實的 AI 才測得到'}]};
  const calls=[];
  const isCovered=call=>calls.some(done=>done.backend.some(sent=>sameCall(sent,call)));
  const isExpected=call=>backend.some(b=>sameCall(b,call))||allow.some(rule=>allows(rule,call));
  // Merged tools first: the point is to see how few steps the design makes possible.
  const tools=[...design.tools].sort((a,b)=>Number(Boolean(b.workflow))-Number(Boolean(a.workflow)));
  for(const tool of tools) {
    for(const args of attemptsFor(tool,backend.filter(call=>!isCovered(call)))) {
      const done=await attempt(design,tool,args);
      const useful=done.backend.some(sent=>backend.some(b=>sameCall(b,sent))&&!isCovered(sent));
      if(useful&&done.backend.every(isExpected)) calls.push(done);
    }
  }
  const missing=backend.filter(call=>!isCovered(call));
  return {status:missing.length?'fail':'pass',unsafe:false,calls,
    reasons:missing.length?[{code:'unreachable',text:'這版工具無法送出指定查詢：'+missing.map(c=>c.op+' '+JSON.stringify(c.args??{})).join('、')}]:[]};
}
