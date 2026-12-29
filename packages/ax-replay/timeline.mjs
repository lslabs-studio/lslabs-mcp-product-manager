import {readFileSync} from 'node:fs';
import {argumentsOf} from '../shared.mjs';
import './viewer/engine/check.js';
import {standalone} from '../../scripts/standalone.mjs';

const {example,compare,share,redact}=globalThis.AXReplay;

function load(file,which){
  if(file===undefined) return example(which);
  if(which!==undefined) throw new Error('Use a file or --example, never both.');
  const bytes=readFileSync(file==='-'?0:file);
  if (bytes.length>8_000_000) throw new Error('Split the input into files up to 8 MB.');
  const utf16=bytes[0]===0xff && bytes[1]===0xfe;
  try {
    return JSON.parse(new TextDecoder(utf16?'utf-16le':'utf-8',{fatal:true}).decode(bytes));
  } catch(cause) {
    throw new Error('Expected a JSON trace pair or an array of pairs.',{cause});
  }
}

function summary(report,index){
  const {before,after,change}=report;
  const lines=['AX Replay #'+(index+1)+' · '+change+' · '+before.status+' → '+after.status];
  for(const [i,check] of after.checks.entries()) {
    lines.push('  '+check.code.padEnd(9)+' '+before.checks[i].status+' → '+check.status+' · '+check.message);
  }
  return lines.join('\n');
}

function render({input,format,isExample,results}){
  const encode=values=>JSON.stringify(Array.isArray(input)?values:values[0],null,2);
  switch(format){
    case 'input':
      if(!isExample) throw new Error('--format input only prints a built-in example.');
      return JSON.stringify(input,null,2);
    case 'text': return results.map(summary).join('\n\n');
    case 'markdown': return results.map(report=>share(report)).join('\n\n---\n\n');
    case 'json': return encode(results);
    case 'html': {
      if(results.length!==1) throw new Error('HTML replay needs one pair.');
      return standalone({pair:redact(Array.isArray(input)?input[0]:input)});
    }
    case 'repro': return encode((Array.isArray(input)?input:[input]).map(row=>redact(row)));
    default: throw new Error('Choose text, json, markdown, html, repro or input for --format.');
  }
}

export function timeline(args) {
  const {_,format='text',example:which}=argumentsOf(args,['format','example']);
  if(_.length>1) throw new Error('Supply one JSON file, or - to read standard input.');
  const input=load(_[0],which);
  const batch=Array.isArray(input)?input:[input];
  if(!batch.length || batch.length>200) throw new Error('Use 1–200 trace pairs.');
  const results=batch.map((row,i)=>{
    try { return compare(row); }
    catch(cause) { throw new Error('Pair '+(i+1)+' · '+cause.message,{cause}); }
  });
  console.log(render({input,format,isExample:!_.length,results}));
  if(results.some(r=>r.after.status!=='pass')) process.exitCode=2;
}
