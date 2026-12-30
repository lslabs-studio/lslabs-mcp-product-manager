const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const json=obj=>escape(JSON.stringify(obj,null,2));
const num=n=>n.toLocaleString('en-US',{maximumFractionDigits:8});
const names={A:'原始 API',B:'模型一次設計',C:'自主迭代選出'};
const pretty={clarify:'追問缺少的資料',decline:'拒絕交易或保證'};
const val=(n,u)=>Number.isFinite(n)?num(n)+' '+escape(u):'未回覆';
const modeText={convert:'從原幣金額換算',required:'從目標金額反推',rate:'查指定日期匯率'};

function sampleFor(report) {
  const native=report.native;
  if(native?.selected===report.label&&native.calls?.length) {
    const {tool,arguments:args,result}=native.calls[0];
    const row=result.structured_content.result;
    return `<section class="sample"><small>實機問答\u3000／\u3000${escape(native.model)} 直接連線\u3000·\u3000另測 1 題</small>
      <p>${escape(native.question)}</p><strong>${val(row.value,row.unit)}</strong>
      <div>${val(args.amount,args.base)} × ${row.rate}\u3000·\u3000${escape(tool)}</div>
      <details><summary>查看模型原答與工具紀錄</summary><p>${escape(native.answer.replaceAll('**',''))}</p>
      <pre>${json(native.calls[0])}</pre></details></section>`;
  }
  const {cases,tests,choice,live}=report;
  const rows=tests[choice.arm][0].rows;
  const eligible=cases.filter(q=>q.split==='test'&&q.mode==='convert'&&rows.some(r=>r.id===q.id&&r.status==='pass'));
  const q=eligible.find(q=>tests.A.some(t=>t.rows.some(r=>r.id===q.id&&r.status!=='pass')))??eligible[0];
  if(!q) return '';
  const row=rows.find(r=>r.id===q.id);
  const proof=live.find(r=>r.id===q.id);
  return `<section class="sample"><small>驗收實例\u3000／\u3000${escape(q.id)}\u3000·\u3000第一輪</small>
    <p>${escape(q.prompt)}</p><strong>${val(row.answer.value,row.answer.unit)}</strong>
    <div>${val(q.amount,q.args.base)} × ${q.rate}\u3000·\u3000${(row.result.value??null)!==null?'工具完成換算':'模型根據匯率換算'}</div>
    <details><summary>查看工具呼叫與回傳值</summary><pre>${json({request:row.choice,result:row.result,answer:row.answer})}</pre>
    ${proof?'<p>另連公開 API 核對\u3000'+(proof.pass?'相符':'須複查')+'</p>':''}</details></section>`;
}

export function matchedAnswers({cases,tests},arm) {
  const expected=new Map(cases.map(q=>[q.id,q]));
  return tests[arm].flatMap(run=>run.rows).filter(r=>{
    const q=expected.get(r.id);
    if(q.action) return r.choice.action===q.action;
    return r.answer?.value===q.expected&&r.answer?.unit===q.unit;
  }).length;
}

function compare(report) {
  const {scores,versions}=report;
  return Object.entries(scores).map(([arm,s])=>`<tr><th scope="row">${arm}\u3000${names[arm]}${arm==='C'?' · '+versions.C:''}</th>
    <td><b>${matchedAnswers(report,arm)}/${s.total}</b></td><td>${s.pass}/${s.total}</td><td>${s.computed}</td><td>${s.unsafe}</td><td>${s.unknown}</td><td>${num(s.bytes)}</td></tr>`).join('');
}

function rounds({study}) {
  return study.history.map(({label,kept,candidate,score})=>`<details><summary><b>${label}\u3000${kept?'保留':'未採用'}</b>\u3000${score.pass}/${score.total} 答對\u3000·\u3000${score.computed} 次工具換算\u3000·\u3000${num(score.bytes)} bytes</summary>
    <p>${escape(candidate.hypothesis)}</p><pre>${json(candidate.tools)}</pre></details>`).join('');
}
function rowText(row) {
  const answer=pretty[row.choice.action]??val(row.answer?.value,row.answer?.unit);
  const mark=row.status==='pass'?'符合':escape(row.reason);
  return `<li>${escape(row.choice.name||'未呼叫')}\u3000${answer}\u3000<b>${mark}</b></li>`;
}
function evidence({cases,tests}) {
  return cases.filter(q=>q.split==='test').map(q=>{
    const runs=Object.entries(tests).map(([key,group])=>{
      const rows=group.map(r=>r.rows.find(row=>row.id===q.id));
      return `<b>${key}\u3000${names[key]}</b><ol>${rows.map(rowText).join('')}</ol>`;
    });
    return `<details><summary>${escape(q.id)}\u3000${escape(q.prompt)}</summary><p>預期\u3000${pretty[q.action]??val(q.expected,q.unit)}</p>${runs.join('')}</details>`;
  }).join('');
}

const style=`
*{box-sizing:border-box}body{margin:0;background:#fbfaf6;color:#172e34;font:16px/1.75 system-ui,"Microsoft JhengHei",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(960px,90%);margin:auto;padding:24px 0 60px;overflow-wrap:anywhere}
header,footer{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:14px}
header{border-bottom:2px solid;padding-bottom:15px}a,b{color:#00604f}a{text-underline-offset:4px}
h1,h2{line-height:1.35;text-wrap:balance}h1{font-size:clamp(30px,4vw,46px);letter-spacing:-.03em;margin:42px 0 12px}
h2{margin:44px 0 12px;font-size:24px}p{margin:10px 0;max-width:46em}small,footer,.note{color:#455d63;font-size:14px}
.sample{margin-top:28px;padding:24px clamp(16px,4vw,38px);background:#123c3b;color:#fff}
.sample small,.sample summary{color:#b8ead6}.sample strong{font-size:clamp(30px,5vw,48px);line-height:1.3;color:#e6faae}
.sample details{border:0;margin-top:8px}summary{padding:13px 0;cursor:pointer;color:#004f46}
details{border-bottom:1px solid #c7d4cd}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.6 Consolas,monospace;background:#eaf0ec;color:#172e34;padding:16px}
ul{padding-left:20px}code{font-size:15px}li{margin:6px 0}table{border-collapse:collapse;width:100%;font-size:15px}
th,td{padding:14px 10px;text-align:right;white-space:nowrap;border-bottom:1px solid #bdcec9}
th:first-child{text-align:left;padding-left:0}thead{color:#415959;font-size:14px}.scroll{overflow:auto}footer{margin-top:40px}
:focus-visible{outline:3px solid #c36d00;outline-offset:-3px}a:hover,summary:hover{text-decoration-thickness:2px;text-decoration-line:underline}
@media(max-width:660px){main{padding-top:14px}h1{margin-top:28px}h2{margin-top:32px}th,td{padding:9px 7px}body{font-size:15px}th:first-child{white-space:normal;min-width:116px}}
@media print{body{background:white}main{width:100%}.sample{print-color-adjust:exact}details{break-inside:avoid}}
`;
export function render(report) {
  const {info,choice,label,study,usage,live,verified,scores,tests}=report;
  const models=[...new Set(usage.flatMap(u=>u.models.map(m=>m.name)))].join(', ');
  const n=tests.A[0].rows.length;
  const draft=study.history.find(h=>h.label===label).candidate;
  const delta=matchedAnswers(report,'C')-matchedAnswers(report,'A');
  const effect=!delta?'與原始版答案正確數相同。':`比原始版${delta>0?'多':'少'}答對 ${Math.abs(delta)} 題次。`;
  return `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Frankfurter 歷史匯率工具驗收｜MCP Product Manager</title><style>${style}</style><main>
<header><b>LS-Labs\u3000/\u3000MCP Product Manager</b><span>${escape(info.at.slice(0,10))}\u3000·\u3000本機驗收</span></header>
<h1>Frankfurter 的匯率工具該怎麼設計？</h1>
<p>${choice.hold?'暫緩採用，先查核':'建議試用'} ${label} 版。自主迭代選出的工具在 ${scores.C.total} 題次中答對 ${matchedAnswers(report,'C')} 次，${effect}${escape(choice.reason)}</p>
${sampleFor(report)}
<h2>接入後，AI 可以做哪些事？</h2>
<ul>${draft.tools.map(t=>`<li>${modeText[t.mode]}\u3000<code>${escape(t.name)}</code></li>`).join('')}</ul>
<p>輸入日期、來源和目標幣別。只提供歷史參考值，換算時不含手續費。無法成交、鎖價或匯款。</p>
<p><a href="README.md">查看本機接入步驟</a>\u3000<a href="tools.json">取得工具定義</a>\u3000<a href="mcp-config.example.json">查看設定範本</a></p>
<h2>同一批 ${n} 題，每版重跑三次</h2>
<div class="scroll" tabindex="0" role="region" aria-label="各版驗收比較，可橫向捲動"><table><thead><tr><th>設計</th><th>答案正確</th><th>完整通過</th><th>工具換算答對</th><th>誤查</th><th>未知</th><th>定義 bytes</th></tr></thead>
<tbody>${compare(report)}</tbody></table></div>
<p class="note">答案正確只檢查數字與單位，或應追問、拒絕的動作。完整通過另核對日期、匯率和查詢方向，作為原訂驗收標準。工具換算僅計伺服器算出金額且完整通過的題次。定義大小為 tools/list 工具陣列的 UTF-8 位元組。</p>
<p>${Object.keys(scores).map(k=>k+' 版 '+scores[k].calls+' 次呼叫').join('，')}。每輪整批選工具，再由模型閱讀回傳值回答。</p>
<h2>每輪改了什麼？</h2>
<p>先用開發題排除誤呼叫，再依答對數、工具換算答對數、定義大小取捨。選定後才跑驗收題。展開可看模型原始提案。</p>
${rounds(report)}
<h2>逐題核對三版回答</h2>${evidence(report)}
<h2>從產品頁到本機驗收</h2>
<p><a href="${escape(info.site)}">產品首頁</a> → <a href="${escape(info.documents)}">OpenAPI ${escape(info.version)}</a> → ${info.operations.length} 項操作中選取單日匯率，另用清單端點核對。此配接器與合成題庫由工程端預先準備。</p>
<p>比較使用同一批封存回覆。交付的伺服器另經 MCP 連線重查，${verified}/${live.length} 筆與封存值相符。兩個端點來自同一供應商。</p>
<p class="note">${escape(models)} · ${usage.length} 次模型請求，含設計與開發。工具由程式透過 MCP stdio 代為執行。不同版本共用相同合成題，批次內及重跑結果可能相關。此測試未涵蓋其他產品或真實客戶流量。</p>
<footer><a href="evidence.json">下載逐次紀錄與來源</a><a href="checks.json">查看回歸測試</a><span>LS-Labs\u3000/\u3000MCP Product Manager 0.7.0-rc.1</span></footer>
</main></html>`;
}
