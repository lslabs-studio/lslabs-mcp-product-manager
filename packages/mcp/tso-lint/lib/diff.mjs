import '../engine/check.js';
import {standalone} from '../scripts/standalone.mjs';
import { InputError,readJson } from './input.mjs';
import { printable } from './text.mjs';

const {example,compare,redact,share}=globalThis.ToolDiff;
const encode=value=>JSON.stringify(value,null,2);
const label=value=>printable(value).replace(/\s+/g,' ').trim();

function loadTask(file,options) {
  const {before,after,cases}=options;
  const paths=[before,after,cases].filter(p=>p!==undefined);
  if (!paths.length) return file===undefined ? example() : readJson(file);
  if (paths.length!==3 || file!==undefined) throw new InputError('Use one bundle or all three flags --before --after --cases.');
  if (paths.filter(p=>p==='-').length>1) throw new InputError('Read standard input only once.');
  const tasks=readJson(cases);
  return {before:readJson(before),after:readJson(after),cases:Array.isArray(tasks)?tasks:tasks?.cases,k:tasks?.k};
}

function showReport(report,mode) {
  const {summary,recorded,k,warnings,rows}=report;
  const {before,after,total,regressions,gains,uncertain}=summary;
  const header=[
    'tso-lint · '+mode+' · '+(total-recorded)+' lexical (k='+k+'), '+recorded+' observed',
    'Passes '+before+'/'+total+' → '+after+'/'+total+' · lost '+regressions+' · gained '+gains+' · uncertain '+uncertain
  ];
  const details=rows.map(({id,change,query,before:a,after:b},i)=>{
    const hit=b.ranking.length?' Top match: '+label(b.ranking[0].name)+'.':'';
    return '#'+(i+1)+' '+change+' · '+a.status+' → '+b.status+' · '+label(id)+' · '+label(query)+'\n  '+b.reason+hit;
  });
  return [...header,...details,...warnings.map(w=>'! '+w)].join('\n');
}

function gate(report,strict) {
  if (report.invalidLabels) return 2;
  if (report.summary.regressions || (strict && report.rows.some(r=>r.after.status==='fail'))) return 1;
  return report.summary.uncertain ? 3 : 0;
}

function render(input,report,mode,format) {
  switch (format) {
    case 'text': return showReport(report,mode);
    case 'markdown': return share(report);
    case 'html': return standalone(redact(input));
    case 'repro': return encode(redact(input));
    case 'json': return encode(report);
    case 'input':
      if (mode!=='example') throw new InputError('--format input only prints the built-in example.');
      return encode(input);
    default: throw new InputError('Choose text, json, markdown, html, repro or input for --format.');
  }
}

export function diffFiles([file],options) {
  try {
    const input=loadTask(file,options);
    const mode=file!==undefined || options.before!==undefined ? (options.strict?'strict':'regressions') : 'example';
    if (options.k!==undefined) {
      if (!/^(?:[1-9]|1\d|20)$/.test(options.k)) throw new InputError('--k needs an integer from 1 to 20.');
      input.k=Number(options.k);
    }
    const report=compare(input);
    const result=render(input,report,mode,options.format);
    process.stdout.write(result+'\n');
    return mode==='example'?0:gate(report,options.strict);
  } catch (cause) {
    throw new InputError(cause.message,{cause});
  }
}
