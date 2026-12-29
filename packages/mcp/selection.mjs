// A fixed variant competes against the original. No fragment of a query becomes a tool definition.
import './tso-lint/engine/check.js';

const compact=text=>text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]+/gu,'');

// Exact, long quotation only. Ordinary product names and short overlapping terms are useful.
export function independentDescriptions(descriptions,queries) {
  const all=descriptions.map(compact);
  for(const query of queries) {
    const key=compact(query);
    const phrase=(query.match(/[\p{L}\p{N}]+/gu)?.length??0)>1 || /\p{Script=Han}{4}/u.test(key);
    if(key.length>=4 && all.some(text=>text===key||(phrase&&text.includes(key)))) {
      throw new Error('Check for a question copied into a description. Write the scope independently.');
    }
  }
}

function splits(tools,rows) {
  const keys=new Set(),dev=[],test=[];
  for(const row of rows) {
    const key=typeof row?.prompt==='string'&&compact(row.prompt);
    if(!key||keys.has(key)||!['dev','test'].includes(row.split)) throw new Error('題目空白、重複或未指定分組');
    if(row.expected!==null&&!tools.some(t=>t.name===row.expected)) throw new Error('預期工具不存在');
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
  return {tools,bundle,selected:accepted?'candidate':'original',iterations,baseline,
    dev:accepted?score(trial,'after'):baseline,originalHoldout:score(holdout,'before'),holdout:score(holdout,'after')};
}
