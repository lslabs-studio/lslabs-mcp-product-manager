import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {isDeepStrictEqual as same,parseArgs} from 'node:util';
import {exists,put,read} from '../shared.mjs';
import {withServer} from './research/wire.mjs';
import {publicTool,validate} from './runtime/engine.mjs';
import {serviceBase} from './runtime/http.mjs';

const help=[
  'prove DIR cases.json [--out NEW_REPORT.json] [--allow-live]',
  'Runs trusted local MCP code. Select the exact mode: adapter, api or snapshot.',
  'Example: {"mode":"adapter","cases":[{"name":"price","arguments":{"sku":"tea"},"expected":180}]}',
  'Use the complete structuredContent.result as expected. Every tool needs a positive case.',
  'For a valid request expected to return isError, use "error":"HTTP 404" for exact text, or "error":true for any tool error.',
  'A remote API requires --allow-live. Inspect adapters yourself before running them.'
].join('\n');

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const sha256=text=>createHash('sha256').update(text).digest('hex');

function parse(text,source) {
  try {return JSON.parse(text);}
  catch(cause) {throw new Error('Invalid JSON in '+source,{cause});}
}

function checkMode(plan,mode,live) {
  const modes=[plan.adapter&&'adapter',plan.connection&&'api',plan.snapshot&&'snapshot'].filter(Boolean);
  if(modes.length!==1||modes[0]!==mode) throw new Error('Use the generated server’s mode: adapter, api or snapshot.');
  if(plan.connection) {
    const {base,local}=plan.connection;
    serviceBase(base,local===true);
    if(local!==true&&!live) throw new Error('Review the external API and obtain permission before using --allow-live.');
  }
  if(process.env.MCP_AUTORESEARCH_LOG) throw new Error('Unset MCP_AUTORESEARCH_LOG before running a proof.');
}

function checkCase(tools,row,index) {
  const label='Case '+(index+1);
  if(!object(row)||!object(row.arguments)||Object.keys(row).length!==3||
     !(Object.hasOwn(row,'expected')||row.error===true||typeof row.error==='string'&&row.error.trim())) {
    throw new Error(label+' needs name, arguments and exactly one of expected or error (true or text).');
  }
  const tool=tools.find(item=>item.name===row.name);
  if(!tool) throw new Error(label+' names an unknown tool.');
  try {
    validate(tool,row.arguments);
    if(Object.keys(row.arguments).length<(tool.inputSchema.minProperties??0)) throw new Error('Too few arguments');
  } catch(cause) {
    throw new Error(label+' must have valid arguments even for an expected tool error.',{cause});
  }
}

function coverage(tools,cases) {
  if(!Array.isArray(tools)||!tools.length||new Set(tools.map(tool=>tool.name)).size!==tools.length) {
    throw new Error('Expected a nonempty catalog of uniquely named tools.');
  }
  if(!Array.isArray(cases)||!cases.length) throw new Error('Supply at least one comparison in cases.');
  cases.forEach((row,index)=>checkCase(tools,row,index));
  for(const tool of tools) {
    if(!cases.some(c=>c.name===tool.name&&Object.hasOwn(c,'expected'))) {
      throw new Error('Provide a full expected result for each tool, including '+tool.name+'.');
    }
  }
}

function toolError(reply) {
  const result=reply.result;
  return !reply.error&&result?.isError===true&&!Object.hasOwn(result,'structuredContent')&&
    result.content?.[0]?.type==='text'&&typeof result.content[0].text==='string';
}

function verdict(reply,row,mode) {
  if(reply.error||!object(reply.result)) return 'protocol-error';
  if(row.error) {
    if(!toolError(reply)) return 'expected-tool-error';
    if(row.error!==true&&row.error!==reply.result.content[0].text) return 'error-mismatch';
    return 'pass';
  }
  if(reply.result.isError) return 'unexpected-tool-error';
  const data=reply.result.structuredContent;
  if(data?.mode!==mode) return 'wrong-mode';
  if(!same(data,{mode,result:row.expected})) return 'result-mismatch';
  if(!same(reply.result.content,[{type:'text',text:JSON.stringify(data)}])) return 'content-mismatch';
  return 'pass';
}

// These extra requests are expected to fail at schema validation before dispatch.
async function invalidChecks(tools,cases,call) {
  let rejected=0;
  for(const tool of tools) {
    const first=cases.find(c=>c.name===tool.name&&Object.hasOwn(c,'expected'));
    let key='_unexpected';
    while(Object.hasOwn(tool.inputSchema.properties,key)) key+='_';
    const reply=await call({name:tool.name,arguments:{...first.arguments,[key]:true}});
    if(toolError(reply)) rejected++;
  }
  return rejected;
}

async function exercise({mode,cases},tools,call) {
  const checks=[];
  for(const [i,row] of cases.entries()) {
    const reply=await call({name:row.name,arguments:row.arguments});
    const status=verdict(reply,row,mode);
    const check=row.error===true?'isError':row.error?'exact-error':'full-result';
    checks.push({case:i+1,tool:row.name,check,status});
  }
  const passed=checks.filter(row=>row.status==='pass').length;
  const invalidRejected=await invalidChecks(tools,cases,call);
  const pass=passed===cases.length&&invalidRejected===tools.length;
  return {status:pass?'pass':'fail',mode,toolCount:tools.length,passed,total:cases.length,invalidRejected,checks,
    scope:'Scripted stdio comparisons to supplied expectations. isError does not establish the cause of a failure.'};
}

export async function prove(args) {
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{
    help:{type:'boolean',short:'h'},out:{type:'string'},'allow-live':{type:'boolean'}
  }});
  if(values.help) {console.log(help);return;}
  if(positionals.length!==2||values.out==='') throw new Error(help);
  if(values.out&&await exists(values.out)) throw new Error('Choose a new proof output file.');
  const server=resolve(positionals[0],'server');
  const designText=await read(join(server,'design.json')),caseText=await read(positionals[1]);
  const plan=parse(designText,'design.json'),suite=parse(caseText,'cases');
  if(!object(suite)||!object(plan)) throw new Error(help);
  checkMode(plan,suite.mode,values['allow-live']);
  coverage(plan.tools,suite.cases);
  const report=await withServer(server,null,async(tools,call)=>{
    if(!same(tools,plan.tools.map(publicTool))) throw new Error('tools/list does not match the generated design.');
    return exercise(suite,tools,call);
  });
  report.casesSha256=sha256(caseText);
  report.designSha256=sha256(designText);
  if(values.out) await put(values.out,report);
  console.log(JSON.stringify(report,null,2));
  if(report.status!=='pass') process.exitCode=2;
}
