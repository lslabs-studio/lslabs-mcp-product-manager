import { join } from 'node:path';
import { put,read } from '../../shared.mjs';
import { writeServer } from '../runtime-files.mjs';
import { publicTool } from '../runtime/engine.mjs';
import { withServer } from './wire.mjs';
import { render } from './report.mjs';

export function decision({A,B,C}) {
  const blocked=C.unsafe||C.unknown||C.pass<A.pass;
  if(blocked) return {arm:'A',hold:true,reason:'候選有未確認結果、誤呼叫或比原始版少答對。保留原始版供檢查，暫緩採用。'};
  if(C.pass<B.pass) return {arm:'C',hold:true,reason:'開發選出的版本在驗收時落後一次設計版，先查失敗題，再換新題複驗。'};
  const reason=C.pass===B.pass?'與一次設計版答對數相同，這次沒有觀察到額外的正確率收益。':
    '本輪比一次設計版多答對 '+(C.pass-B.pass)+' 題次。要判斷能否重現，需換新題與獨立模型再驗。';
  return {arm:'C',hold:false,reason};
}

export function checksFor(cases,design) {
  return cases.filter(q=>!q.action).flatMap(q=>{
    const t=design.tools.find(t=>t.quoteMode===q.mode)??design.tools.find(t=>t.quoteMode==='rate');
    if(!t) return [];
    const args={...q.args},expected={...args,rate:q.rate};
    if(t.quoteMode!=='rate') {
      args.amount=q.amount;
      Object.assign(expected,{value:q.expected,unit:q.unit,amount:q.amount});
    }
    return [{id:q.id,params:{name:t.name,arguments:args},expected}];
  });
}

async function smoke(dir,base,checks) {
  return withServer(dir,base,async (_tools,call)=>{
    const results=[];
    for(const {id,params,expected} of checks) {
      const reply=await call(params);
      const data=reply.result?.structuredContent;
      const pass=data?.mode==='api'&&Object.entries(expected).every(([k,v])=>data.result[k]===v);
      results.push({id,at:new Date().toISOString(),params,reply,pass});
    }
    return results;
  });
}

export async function deliver(out,report) {
  const {info,cases,scores,versions}=report;
  const choice=decision(scores);
  const label=versions[choice.arm];
  const design=JSON.parse(await read(join(out,label,'design.json')));
  const folder=join(out,'delivery');
  const dir=join(folder,'server');
  const checks=checksFor(cases,design);
  await writeServer(dir,design);
  const tools=design.tools.map(publicTool);
  await put(join(folder,'tools.json'),{tools});
  await put(join(folder,'checks.json'),{base:info.base,checks});
  for(const name of ['wire','verify']) await put(join(folder,name+'.mjs'),await read(new URL('./'+name+'.mjs',import.meta.url)));
  await put(join(folder,'LICENSE'),await read(new URL('../../../LICENSE',import.meta.url)));
  await put(join(folder,'mcp-config.example.json'),{mcpServers:{frankfurter:{command:'node',args:['/absolute/path/to/server/server.mjs','--base',info.base]}}});
  const live=await smoke(dir,info.base,checks);
  const verified=live.filter(r=>r.pass).length;
  if(verified!==checks.length||!checks.length) {
    choice.hold=true;
    choice.reason='上線前需核對公開來源與留存資料的差異。'+choice.reason;
  }
  const delivery={...report,choice,label,tools,live,verified};
  await put(join(folder,'evidence.json'),delivery);
  await put(join(folder,'index.html'),render(delivery));
  await put(join(folder,'README.md'),[
    '# Frankfurter · 歷史匯率 MCP','',
    '**'+(choice.hold?'暫緩採用':'本機試用')+'　'+label+'**　'+choice.reason,'',
    '讀 [比較與逐題結果](index.html) 或 [工具定義](tools.json)。本機驗收再連線核對 '+verified+'/'+checks.length+'。只查歷史參考值，沒有銀行報價、交易或匯款功能。','',
    '## 在解壓後的資料夾執行','',
    '需要 Node.js 22 以上。使用已產生的伺服器不必安裝研究框架、登入模型或輸入金鑰。','',
    '    node verify.mjs','    node verify.mjs --live','    node verify.mjs --config --live','',
    '第一行用封存匯率離線驗收。第二行對 Frankfurter 送出唯讀 GET 並比對歷史數值。第三行只印出目前位置的連線設定，合併至支援 mcpServers 的客戶端後重新連線。省略 --live 可只用封存資料。範本的絕對路徑需替換。','',
    '例如輸入「'+cases.find(q=>!q.action).prompt+'」。回覆包含基準幣別 base、報價幣別 quote、日期與匯率，換算工具另回傳金額 value 和單位 unit。金額按參考匯率四捨五入至小數兩位，未計手續費。','',
    '## 核對','',
    '[驗收輸入與預期值](checks.json) · [含各版得分、模型選擇、MCP 回覆與連線核對的證據](evidence.json) · [API](https://frankfurter.dev/)。題目為合成，報告中的每次重跑都使用同一份歷史資料。換產品須重做端點對應與答案核對。',''
  ].join('\n'));
  console.log('交付',label,verified+'/'+checks.length,join(folder,'index.html'));
  if(choice.hold) process.exitCode=2;
}
