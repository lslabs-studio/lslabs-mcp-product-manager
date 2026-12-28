// Local lexical shortlist proxy. No model, no labels read during ranking.
function tokens(s) {
  const pieces=s.normalize('NFKC').toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\d]+/gu)??[];
  return new Set(pieces.flatMap(p=>/^\p{Script=Han}/u.test(p)&&p.length>1?
    Array.from(p).slice(1).map((_,i)=>p.slice(i,i+2)):p));
}
function score(prompt,tool) {
  const words=tokens(prompt), text=tokens(tool.name+' '+tool.description);
  return [...words].filter(t=>text.has(t)).length/(Math.sqrt(text.size)||1);
}
function match(prompt,tools) {
  const top=tools.map(t=>({name:t.name,value:score(prompt,t)})).sort((a,b)=>b.value-a.value);
  return !top[0]?.value||top[0].value===top[1]?.value?null:top[0].name;
}
function evaluate(tools,data) {
  const predictions=data.map(c=>({prompt:c.prompt,expected:c.expected,predicted:match(c.prompt,tools)}));
  return {hits:predictions.filter(c=>c.expected===c.predicted).length,total:data.length,predictions};
}
function splits(tools,rows) {
  const keys=new Set(),dev=[],test=[];
  for (const r of rows) {
    const key=r.prompt?.trim().toLowerCase().replace(/\s+/g,' ');
    if(!key||keys.has(key)||!['dev','test'].includes(r.split)) throw new Error('題目空白、重複或未指定分組');
    if(r.expected!==null&&!tools.some(t=>t.name===r.expected)) throw new Error('預期工具不存在');
    keys.add(key); (r.split==='dev'?dev:test).push(r);
  }
  if(!dev.length||!test.length) throw new Error('缺少獨立驗收題');
  return {dev,test};
}
export function tune(original,rows) {
  const {dev,test}=splits(original,rows);
  let tools=original;
  const baseline=evaluate(original,dev), iterations=[];
  let hits=baseline.hits;
  for(const row of dev) {
    if(iterations.length>=16||!row.expected||match(row.prompt,tools)===row.expected) continue;
    const words=[row.prompt.trim()].filter(p=>p.length<=64 && !/[\d@<>\r\n]/u.test(p));
    if(!words.length) continue;
    const changed=tools.map(t=>t.name===row.expected?{...t,description:t.description+' · 適用問法「'+words[0]+'」'}:t);
    const trial=evaluate(changed,dev);
    const accepted=trial.hits>hits;
    iterations.push({tool:row.expected,terms:words,hits:trial.hits,accepted});
    if(accepted) {tools=changed;hits=trial.hits;}
  }
  return {tools,selected:tools===original?'original':'vocabulary',iterations,baseline,
    dev:evaluate(tools,dev),originalHoldout:evaluate(original,test),holdout:evaluate(tools,test)};
}
