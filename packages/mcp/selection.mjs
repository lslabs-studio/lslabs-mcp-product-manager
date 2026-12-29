// A fixed variant competes against the original. No fragment of a query becomes a tool definition.
import './tso-lint/engine/check.js';
import {independentDescriptions,questionKey} from './prompts.mjs';

function splits(tools,rows) {
  const keys=new Set(),features=new Map(),dev=[],test=[];
  for(const row of rows) {
    const key=typeof row?.prompt==='string'&&questionKey(row.prompt);
    if(!key||keys.has(key)||!['dev','test'].includes(row.split)) throw new Error('題目空白、重複或未指定分組');
    if(row.expected!==null&&!tools.some(t=>t.name===row.expected)) throw new Error('預期工具不存在');
    const terms=[...new Set(globalThis.ToolDiff.tokenize(row.prompt))].sort().join(' ');
    if(terms&&features.has(terms)&&features.get(terms)!==row.split) {
      throw new Error('The development and holdout sets share identical BM25 query terms. Use a different task.');
    }
    features.set(terms,row.split);
    keys.add(key);
    (row.split==='dev'?dev:test).push(row);
  }
  if(!dev.length||!test.length) throw new Error('缺少獨立驗收題');
  return {dev,test};
}

function discoveryBundle(before,after,rows) {
  const cases=rows.map(({prompt,expected,split},i)=>({
    id:(split==='dev'?'dev':'holdout')+'-'+(i+1),query:prompt,expected:expected?[expected]:[],
    group:expected ? (prompt.includes(expected)?'direct':'indirect') : 'negative'
  }));
  return {before:{tools:before},after:{tools:after},k:1,cases};
}

function score(report,side) {
  const predictions=report.rows.map(row=>{
    const {ranking,status}=row[side];
    return {prompt:row.query,expected:row.expected[0]??null,predicted:status==='unknown'?null:ranking[0]?.name??null,status};
  });
  return {hits:report.summary[side],total:report.rows.length,predictions};
}

function variant(original,descriptions) {
  if(!descriptions||typeof descriptions!=='object'||Array.isArray(descriptions)) throw new Error('Provide a description map');
  for(const [name,text] of Object.entries(descriptions)) {
    if(!original.some(tool=>tool.name===name)) throw new Error('Unknown tool in candidate: '+name);
    if(typeof text!=='string'||!text.trim()||text.length>2000) throw new Error('Invalid candidate description: '+name);
  }
  return original.map(tool=>Object.hasOwn(descriptions,tool.name)?{...tool,description:descriptions[tool.name]}:tool);
}

export function tune(original,rows,descriptions={}) {
  const {dev,test}=splits(original,rows);
  const candidate=variant(original,descriptions);
  independentDescriptions(Object.values(descriptions),rows.map(r=>r.prompt));
  const trial=globalThis.ToolDiff.compare(discoveryBundle(original,candidate,dev));
  const {before,after,regressions,uncertain}=trial.summary;
  const accepted=after>before&&!regressions&&!uncertain;
  const iterations=Object.keys(descriptions).length?[{hits:after,regressions,uncertain,accepted}]:[];
  const tools=accepted?candidate:original;
  const baseline=score(trial,'before');
  const bundle=discoveryBundle(original,tools,test);
  const holdout=globalThis.ToolDiff.compare(bundle);
  const blocked=holdout.summary.regressions>0||holdout.summary.uncertain>0;
  return {tools,bundle,blocked,selected:accepted?'candidate':'original',iterations,baseline,
    dev:accepted?score(trial,'after'):baseline,originalHoldout:score(holdout,'before'),holdout:score(holdout,'after')};
}
