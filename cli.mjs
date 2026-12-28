#!/usr/bin/env node
import {make} from './packages/mcp/make.mjs';
import { join } from 'node:path';
import { standalone } from './scripts/standalone.mjs';
import { fileURLToPath } from 'node:url';
import { argumentsOf,destination,audit,put,read } from './packages/shared.mjs';
import { build } from './packages/mcp/index.mjs';
import { research } from './packages/mcp/research/index.mjs';
import { replay } from './packages/ax-replay/index.mjs';
import { timeline } from './packages/ax-replay/timeline.mjs';
import { checkout } from './packages/ax-checkout-lab/index.mjs';
import { lab } from './packages/ax-checkout-lab/lab.mjs';
import { isProjectCommand,projectUsage,runProjectCommand } from './packages/mcp/project/commands.mjs';

const root=fileURLToPath(new URL('./',import.meta.url));
const usage=[
 'MCP Product Manager 0.6.1 · LS-Labs',
 '  node cli.mjs make brief.json --out DIR · Build and verify a read-only public snapshot',
 '  node cli.mjs tso diff|check|cards|verify|replay · Integrated tso-lint',
 '  node cli.mjs lab [order.json] [--out DIR] · Retry a simulated order and read back the files.',
 '  node cli.mjs timeline [pair.json | --example early|retry|approval|missing] [--format text|json|markdown|html|repro|input]',
 '  Compare approval, duplicate results, reply and settlement. Use - for stdin. Examples run offline.',
 '從零開始設計給 AI 用的工具。不知道下一步時就跑 status：',
 ...projectUsage,
 '其他獨立工具：',
 '  node cli.mjs research https://frankfurter.dev/ [--cases FILE] [--out DIR]',
 '  node cli.mjs demo [--out DIR]',
 '  node cli.mjs build <產品網址、文件、OpenAPI JSON、tools/list 或專案目錄> [--task 需求] [--out DIR]',
 '  node cli.mjs replay <事件.json 或 .jsonl> [--out DIR]',
 '  node cli.mjs checkout <訂單.json> [--out DIR]',
 '省略指令時跑完整離線示範。輸出至新目錄，不覆寫舊報告。'
].join('\n');

async function demo(out) {
  const s=await build(join(root,'examples','booking'),join(out,'lslabs-mcp-product-manager'));
  const ev=s.evaluation;
  const lines=['# MCP Product Manager · 完整離線示範','',
    '[第一步　查空位的工具規格](lslabs-mcp-product-manager/plan.md) · [比較設計](lslabs-mcp-product-manager/comparison.md)','',
    '開發題選出 '+ev.selected+'，驗收 '+(ev.holdout.total-ev.holdout.failed)+'/'+ev.holdout.total+'。合成資料與固定腳本，未呼叫模型。','',
    '以下為另外兩個子專案的獨立示例，包含刻意安排的錯誤。'];
  for(const [name,judge] of [['ax-replay',replay],['ax-checkout-lab',checkout]]) {
    const c=await audit(join(root,'packages',name,'example.json'),name,judge,join(out,name));
    lines.push('','['+name+']('+name+'/report.md)　通過 '+c.pass+'　攔下 '+c.fail+'　資料不足 '+c.unknown);
  }
  const route=await build(join(root,'examples','catalog'),join(out,'tool-selection'));
  lines.push('','[已有 MCP 的檢索對照](tool-selection/comparison.md)　'+route.selection.iterations.length+' 次候選修改');
  const orders=await lab(join(out,'retry-lab'));
  lines.push('','[Retry lab](retry-lab/README.md) · '+orders.before.orders+' → '+orders.after.orders+' local orders.',
    '', '[Replay with node cli.mjs tso diff](tool-selection/discovery.json) · Holdout cases, local lexical estimates only.');
  const discovery=JSON.parse(await read(join(out,'tool-selection','discovery.json')));
  const pair=JSON.parse(await read(join(out,'retry-lab','repro.json')));
  const study={total:ev.holdout.total,failed:ev.holdout.failed,queries:discovery.cases.length};
  await put(join(out,'index.html'),standalone({pair,summary:orders,study}));
  lines.splice(2,0,'[Open the interactive demo report](index.html) · Local fixtures. No live model or transaction.','');
  await put(join(out,'README.md'),lines.join('\n')+'\n');
  if(ev.holdout.failed || orders.after.status!=='pass') process.exitCode=2;
  console.log(lines.join('\n'));
}
function jobArguments(cmd,args) {
  const options={build:['out','task'],research:['out','cases']};
  const job=argumentsOf(args,Object.hasOwn(options,cmd)?options[cmd]:['out']);
  if(!['demo','research','build','replay','checkout','lab'].includes(cmd)) throw new Error(usage);
  const n=job._.length;
  if(cmd==='lab'?n>1:n!==(cmd==='demo'?0:1)) throw new Error(usage);
  return job;
}
async function main([cmd='demo',...args]) {
  if(['help','--help','-h'].includes(cmd)) {console.log(usage);return;}
  if(cmd==='make') return make(args);
  if(cmd==='tso') {
    process.argv=[process.execPath,join(root,'packages/mcp/tso-lint/cli.mjs'),...args];
    return import('./packages/mcp/tso-lint/cli.mjs');
  }
  if(cmd==='timeline') return timeline(args);
  if(isProjectCommand(cmd)) return runProjectCommand(cmd,args);
  const {_,out,task,cases}=jobArguments(cmd,args);
  const folder=await destination(out);
  if(cmd==='demo') await demo(folder);
  else if(cmd==='lab') {
    const {before,after}=await lab(folder,_[0]);
    console.log('Saved orders '+before.orders+' → '+after.orders+' · timeline '+after.timeline+' · checkout '+after.checkout);
    if(after.status!=='pass') process.exitCode=2;
  }
  else if(cmd==='research') await research(_[0],folder,cases);
  else if(cmd==='build') {
    const study=await build(_[0],folder,task);
    console.log(study.product,study.tools.map(t=>t.name).join(', '));
    if(study.evaluation?.holdout.failed || Object.values(study.extensions).some(c=>c.fail||c.unknown)) process.exitCode=2;
  } else {
    const counts=await audit(_[0],cmd,cmd==='replay'?replay:checkout,folder);
    console.log(counts);
    if(counts.fail||counts.unknown) process.exitCode=2;
  }
  console.log('輸出',folder);
}
main(process.argv.slice(2)).catch(e=>{console.error('MCP Product Manager — '+e.message.replace(/(?!\n)[\p{Cc}\p{Cf}]/gu,' '));process.exitCode=1;});
