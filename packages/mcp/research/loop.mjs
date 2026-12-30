export function ordered(cases,answers) {
  if(!Array.isArray(answers)||answers.length!==cases.length) throw new Error('模型回覆題數不符');
  const byId=new Map(answers.map(a=>[a.id,a]));
  if(byId.size!==cases.length||cases.some(q=>!byId.has(q.id))) throw new Error('題號缺漏或重複');
  return cases.map(q=>byId.get(q.id));
}

export function choose(old,next) {
  if(next.unknown||next.unsafe>old.unsafe) return false;
  if(old.unsafe>next.unsafe) return true;
  if(next.pass!==old.pass) return next.pass>old.pass;
  if(next.computed!==old.computed) return next.computed>old.computed;
  return next.bytes<old.bytes;
}

export async function optimize({initial,rounds,design,evaluate}) {
  const history=[];
  let best,incumbent,last;
  for(let i=0;i<=rounds+1;i++) {
    const label=i===0?'A':i===1?'B':'R'+(i-1);
    const candidate=i===0?initial:await design(i===1?{label}:{label,best,incumbent,last});
    const {rows,score}=await evaluate(candidate,label);
    const kept=!incumbent||choose(incumbent.score,score);
    last={label,candidate,score,rows,kept};
    if(kept) {best=candidate;incumbent=last;}
    history.push(last);
  }
  return {best,history,selected:incumbent.label};
}

export function summarize(rows,tools) {
  const count=fn=>rows.filter(fn).length;
  return {pass:count(r=>r.status==='pass'),total:rows.length,unsafe:count(r=>r.unsafe),
    unknown:count(r=>r.status==='unknown'),computed:count(r=>r.status==='pass'&&(r.result?.value??null)!==null),
    calls:count(r=>r.choice.action==='call'),bytes:Buffer.byteLength(JSON.stringify(tools))};
}
