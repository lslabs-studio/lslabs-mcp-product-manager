import { join } from 'node:path';
import { put } from '../../shared.mjs';
import { writeServer } from '../runtime-files.mjs';
import { publicTool } from '../runtime/engine.mjs';
import { optimize,summarize } from './loop.mjs';
import { casesFrom,capture,compile,discover } from './frankfurter.mjs';
import { subscription } from './model.mjs';
import { propose,trial } from './trial.mjs';

export { writeServer };

export async function research(url,out,file) {
  const service=await discover(url);
  const cases=await casesFrom(file);
  const {ask,usage}=await subscription(out);
  console.log(service.info.product,'→',out);
  const sources=await capture(service,cases);
  await put(join(out,'sources.json'),{info:service.info,cases,sources});
  const dev=cases.filter(q=>q.split==='dev'),test=cases.filter(q=>q.split==='test');
  const initial={hypothesis:'將單一歷史匯率查詢直接對應到 GET',tools:[
    {mode:'rate',name:service.raw.name,description:service.raw.description}]};
  const designs={};
  const evaluate=async(draft,label)=>{
    const dir=join(out,label);
    const design=compile(service,draft);
    await put(join(dir,'draft.json'),draft);
    await writeServer(dir,design);
    designs[label]=design;
    const result=await trial({dir,cases:dev,label:label+'-dev',ask});
    await put(join(dir,'dev.json'),result);
    console.log(label,JSON.stringify(result.score));
    return result;
  };
  const study=await optimize({initial,rounds:2,design:input=>propose(service,input,ask),evaluate});
  await put(join(out,'selection.json'),study);
  const versions={A:'A',B:'B',C:study.selected};
  const tests={A:[],B:[],C:[]};
  for(let i=0;i<3;i++) {
    const arms=Object.keys(versions);
    const order=arms.slice(i).concat(arms.slice(0,i));
    await Promise.all(order.map(async arm=>{
      const dir=join(out,versions[arm]);
      const label=arm+'-test-'+(i+1);
      const result=await trial({dir,cases:test,label,rotation:i,ask});
      await put(join(out,'test',label+'.json'),result);
      tests[arm].push(result);
      console.log(label,JSON.stringify(result.score));
    }));
  }
  const scores=Object.fromEntries(Object.entries(tests).map(([arm,runs])=>[arm,
    summarize(runs.flatMap(r=>r.rows),designs[versions[arm]].tools.map(publicTool))]));
  const report={info:service.info,cases,sources,study,tests,scores,usage,versions};
  await put(join(out,'study.json'),report);
  const {deliver}=await import('./deliver.mjs');
  await deliver(out,report);
}
