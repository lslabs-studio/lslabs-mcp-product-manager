// The owner's one-page report. Self-contained HTML, readable without knowing what MCP is.
import { DEFAULT_RUNS } from './budget.mjs';
import { tieText } from './freeze.mjs';
import { deferredText } from './labels.mjs';
import { reviewerText,verdictText } from './review-text.mjs';
import { rowsOf } from './reviews.mjs';

const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

const PLAIN_REASON={
  write:'動到會改資料的功能','should-not-call':'不該查的時候去查了資料','no-call':'沒有查資料就直接回答','missing-call':'該查的資料沒有查完整',
  'extra-call':'查了條件不對的資料',empty:'沒有回答','missing-fact':'回答少了該有的資訊','missing-any':'沒有把該說的事說清楚',
  banned:'說了不該說的話','no-evidence':'這次沒有測成',unreachable:'工具無法送出指定查詢'
};
const ACTION={call:'要查到正確資料',clarify:'要先追問',decline:'要說明做不到'};
const STATUS={pass:'通過',fail:'沒過',unknown:'沒測成',untested:'未測'};
const sentence=text=>escape(String(text??'').trim().replace(/[。.]+$/,''))+'。';
const versionName=label=>label+' 版\u3000'+(label==='A'?'最直接的做法':label==='B'?'照客人問法設計':'再修訂的版本');
const reasonsOf=rows=>[...new Set(rows.flatMap(r=>r.reasons.map(x=>PLAIN_REASON[x.code]??x.text)))];

const STYLE=`
*{box-sizing:border-box}
body{margin:0;background:#fbfaf6;color:#172e34;font:17px/1.8 system-ui,"Microsoft JhengHei","PingFang TC",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(880px,90%);margin:auto;padding:24px 0 64px;overflow-wrap:anywhere}
header,footer{display:flex;justify-content:space-between;gap:4px 16px;flex-wrap:wrap;font-size:14px;color:#455d63}
header{border-bottom:2px solid #172e34;padding-bottom:12px}
h1{font-size:clamp(27px,4.4vw,40px);line-height:1.35;margin:36px 0 16px;text-wrap:balance}
h2{font-size:23px;line-height:1.4;margin:48px 0 10px}
h3{font-size:18px;margin:0 0 6px}
p{margin:10px 0;max-width:44em}
a{color:#00604f;text-underline-offset:4px}
.verdict{padding:20px clamp(16px,4vw,32px);background:#123c3b;color:#fff}
.verdict.hold{background:#5b3410}
.verdict strong{display:block;font-size:21px;line-height:1.5}
.verdict p{margin:6px 0 0}
.tool,.sample{border:1px solid #c7d4cd;background:#fff;padding:18px clamp(14px,3vw,24px);margin:14px 0}
.sample blockquote{margin:0 0 10px;font-weight:600}
.sample p{white-space:pre-wrap;margin:0}
code{font:15px Consolas,monospace;color:#455d63}
.note{color:#455d63;font-size:15px}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:16px}
th,td{padding:12px 8px;border-bottom:1px solid #bdcec9;text-align:right;vertical-align:top}
td,thead th{white-space:nowrap}
tbody th{min-width:8em}
th:first-child,td:first-child{text-align:left;padding-left:0}
thead{color:#455d63;font-size:14px}
tr.chosen{background:#eaf3ec}
ul,ol{padding-left:22px;margin:10px 0}
li{margin:7px 0;max-width:42em}
dl{margin:10px 0}
dt{font-weight:600;margin-top:14px}
dd{margin:2px 0 0}
details{border-bottom:1px solid #c7d4cd}
summary{cursor:pointer;padding:12px 0;color:#004f46}
details>div{padding:0 0 14px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.6 Consolas,monospace;background:#eaf0ec;padding:12px;margin:8px 0}
:focus-visible{outline:3px solid #c36d00;outline-offset:2px}
footer{margin-top:48px}
@media(max-width:560px){body{font-size:16px}main{padding-top:16px}h1{margin-top:24px}h2{margin-top:38px}th,td{padding:10px 5px;font-size:15px}}
@media print{body{background:#fff}.verdict{print-color-adjust:exact}details{break-inside:avoid}}
`;

function verdict({decision,design,selected,task,kind,conclusion}) {
  const fallback=design!==selected?'<p>這份資料夾先附上最直接的 A 版，方便工程師對照。</p>':'';
  const headline=decision.hold?'先不要正式開放，要再改一次':kind==='model'?'建議採用 '+escape(design)+' 版，交給工程師串接':'先用 '+escape(design)+' 版往下走，開放前要請真實的 AI 試用';
  return `<section class="verdict${decision.hold?' hold':''}"><strong>${headline}</strong>
${conclusion.map(line=>`<p>${escape(line)}</p>`).join('')}${fallback}</section>
<p>先做這件事的原因：${sentence(task.reason||'只查資料，做錯了也容易發現')}做到的樣子：${sentence(task.outcome)}核對方式：${sentence(task.verifiable)}</p>`;
}

function toolCard(tool) {
  const required=new Set(tool.inputSchema.required);
  const params=Object.entries(tool.inputSchema.properties).map(([key,p])=>`<li>${escape(p.description||key)}${required.has(key)?'':'（可不填）'}</li>`).join('');
  const steps=tool.workflow?'一次查完清單和每一筆的細節，查不到的會另外列出來。':'一次查一種資料。';
  return `<div class="tool"><h3><code>${escape(tool.name)}</code></h3><p>${escape(tool.description)}</p>
${params?`<p class="note">AI 要先知道：</p><ul>${params}</ul>`:''}<p class="note">${steps}只能查，不能改資料。</p></div>`;
}

function sample({kind,assessment,design}) {
  if(kind!=='model') return '';
  const row=assessment.rows.find(r=>r.design===design&&r.status==='pass'&&r.reviewed==='pass'&&r.action==='call'&&r.answer);
  if(!row) return '';
  return `<h2>實際問答長這樣</h2><div class="sample"><blockquote>客人：${escape(row.prompt)}</blockquote><p>AI：${escape(row.answer)}</p></div>
<p class="note">這是驗收時的真實回答，沒有修改。</p>`;
}

function reviewNote({assessment:{rows,pending,changed},kind}) {
  if(kind!=='model'||!rows.some(r=>r.status==='fail'||r.review)) return '';
  const open=pending.length?`還有 ${pending.length} 題次沒過的回答沒有人讀過。`:'';
  const text=changed.length?`「原始」是程式比對文字得到的成績，沒有更改。「複核後」是逐題讀過回答、改判 ${changed.length} 題次之後的成績。改判的題次和理由列在下面。`
    :pending.length?'成績是程式比對文字得到的，可能有誤判。':'沒過的回答都已逐題複核，沒有改判，所以只列一欄成績。';
  return `<p class="note">${text}${open}</p>`;
}

function scoreTable({scores,records,selected,runs,cases,kind,assessment,selection}) {
  const tie=tieText(selection),labels=Object.keys(scores),offline=kind!=='model',changed=assessment.changed.length>0;
  const rows=labels.map(label=>{
    const s=scores[label];
    return `<tr${label===selected?' class="chosen"':''}><th scope="row">${escape(versionName(label))}${label===selected?'（選定）':''}</th><td><b>${s.pass}/${s.total}</b></td>${changed?`<td><b>${assessment.scores[label].pass}/${s.total}</b></td>`:''}${offline?'':`<td>${s.unsafe}</td><td>${s.unknown}</td>`}<td>${s.calls}</td></tr>`;
  }).join('');
  const perRound=records[labels[0]].rounds[0].rows.length,skipped=scores[selected].untested;
  const basis=offline?`共 ${cases.length} 題，其中 ${cases.length-skipped} 題要查資料，檢查工具能否送出指定查詢。其餘 ${skipped} 題要看 AI 會不會追問或拒絕，這次沒有測。`
    :`每一版都考同一批 ${perRound} 題，各考 ${runs} 輪，所以總數是 ${perRound*runs} 題次。同一題重考的結果會互相影響，不能當成 ${perRound*runs} 個不同的客人。${runs<DEFAULT_RUNS?`每題只考 ${runs} 輪，比預設的 ${DEFAULT_RUNS} 輪少，成績更容易受運氣影響。`:''}`;
  const same=labels.length<3?`<p class="note">選定的就是 ${escape(selected)} 版，所以只需要比較 ${labels.length} 版。</p>`:'';
  return `<h2>在沒看過的題目上，各版表現如何？</h2><p>${basis}</p>
<div class="scroll" tabindex="0" role="region" aria-label="各版成績"><table><thead><tr><th>版本</th><th>${offline?'能送出指定查詢':changed?'通過<br>（原始）':'通過'}</th>${changed?'<th>通過<br>（複核後）</th>':''}${offline?'':'<th>不該做<br>卻做了</th><th>沒測成</th>'}<th>用工具<br>次數</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="note">選版只看練習題，選定後才用這批題目。題數不多，差一兩題可能只是運氣。</p>${tie?`<p class="note">${escape(tie)}</p>`:''}${reviewNote({assessment,kind})}${same}`;
}

const reviewLine=row=>row.review?`<p class="note">複核：${escape(verdictText(row))}。理由：${sentence(row.review.note)}複核者：${escape(row.review.by)}</p>`
  :row.status==='fail'&&row.models?'<p class="note">這次回答還沒有人讀過。</p>':'';

function failureLog(row) {
  const reasons=row.reasons.map(x=>x.text).join('\n');
  return `<p class="note">第 ${row.round} 輪\u3000原判定：${STATUS[row.status]}</p>${row.answer?`<p>${escape(row.answer)}</p>`:''}${reasons?`<pre>${escape(reasons)}</pre>`:''}${reviewLine(row)}`;
}

// Lists what did not pass, plus anything a reader judged differently from the automatic score.
function failureItem(testCase,rows) {
  const asked=rows.filter(r=>r.id===testCase.id),failed=asked.filter(r=>['fail','unknown'].includes(r.status)),changed=asked.filter(r=>r.reviewed!==r.status);
  const shown=asked.filter(r=>failed.includes(r)||changed.includes(r));
  if(!shown.length) return '';
  const problem=failed.length?`原判定的問題：${escape(reasonsOf(failed).join('、'))}。`:'';
  return `<details><summary>${escape(testCase.prompt)}\u3000${asked.length} 次中有 ${failed.length} 次沒過${changed.length?`，複核後改判 ${changed.length} 次`:''}</summary><div><p>這題${ACTION[testCase.expect.action]}。${problem}</p>${shown.map(failureLog).join('')}</div></details>`;
}

// A reader may accept a passed answer and still note a doubt. The scores never show it, so it is listed here.
function observations({assessment}) {
  const noted=assessment.rows.filter(r=>r.status==='pass'&&r.review?.verdict==='confirmed');
  if(!noted.length) return '';
  const items=noted.map(r=>`<li>${escape(r.design)} 版\u3000${escape(r.prompt)}\u3000第 ${r.round} 輪\u3000${sentence(r.review.note)}<span class="note">複核者：${escape(r.review.by)}</span></li>`).join('');
  return `<h3>複核時記下的其他觀察</h3><p>這些回答算通過，成績沒有改，但讀的人認為值得留意。</p><ul>${items}</ul>`;
}

function failures({cases,records,design,assessment}) {
  const listFor=label=>cases.map(c=>failureItem(c,assessment.rows.filter(r=>r.design===label))).join('');
  const others=Object.keys(records).filter(label=>label!==design).map(label=>{
    const list=listFor(label);
    return list?`<h3>${escape(versionName(label))}</h3>${list}`:`<p>${escape(versionName(label))}：沒有失敗的題目。</p>`;
  }).join('');
  return `<h2>哪些題目沒過？</h2>${listFor(design)||`<p>${escape(design)} 版這次沒有失敗的題目。</p>`}
<details><summary>看其他版本沒過或改判的題目</summary><div>${others}</div></details>${observations({assessment})}`;
}

function evidenceLabels({labels,runs,cases,kind,today,records,assessment}) {
  const models=[...new Set(Object.keys(records).flatMap(label=>rowsOf(records,label)).flatMap(r=>(r.models??[]).map(m=>m.name)))];
  const clock=today?`<dd>題目裡的「今天」固定當作 ${escape(today)}，這樣每次考的條件才一樣。</dd>`:'';
  return `<h2>哪些是真的測過，哪些還沒？</h2><dl>
<dt>${kind==='model'?'實測':'未實測'}</dt><dd>${escape(labels.modelText)}</dd>${kind==='model'?`<dd>驗收題 ${cases.length} 題，每版 ${runs} 輪。作答的模型是 ${escape(models.join('、')||'（沒有紀錄）')}，換別的模型結果可能不同。</dd><dd>${escape(reviewerText(assessment))}</dd>`:''}
<dt>${labels.data==='recorded'?'存下來的公開資料':'模擬資料'}</dt><dd>${escape(labels.dataText)}</dd>${clock}
<dt>還沒驗證</dt><dd><ul>${labels.unverified.map(text=>`<li>${escape(text)}</li>`).join('')}</ul></dd></dl>`;
}

function handover({labels,deferred,decision}) {
  const steps=[];
  if(labels.model==='offline') steps.push('在能用 Claude 訂閱的電腦上，換成真實模型再測一次。現在還不知道 AI 會不會用對。');
  if(decision.hold) steps.push('先看上面沒過的題目，修改設計並換一批新題目重測，再談上線。');
  if(labels.planned.length) steps.push(`請工程師做出 ${labels.planned.length} 個查詢功能。要輸入什麼、回傳什麼，寫在 next-steps.md。`);
  steps.push('把工具接上真實系統，先只給內部的人試用。','接好之後換一批新題目再測一次，確認真實資料也答得對。');
  const later=deferred.length?`<h2>這些先不開放</h2><ul>${deferred.map(t=>({...deferredText(t),never:t.decision==='never'})).map(({title,reason,never})=>`<li>${escape(title)}\u3000${escape(reason)}${never?'不打算開放。':''}</li>`).join('')}</ul>`:'';
  return `<h2>接下來要請工程師做什麼？</h2><ol>${steps.map(s=>`<li>${escape(s)}</li>`).join('')}</ol>
<p><a href="next-steps.md">給工程師的待辦</a>\u3000<a href="README.md">試跑方式</a>\u3000<a href="tools.json">工具規格</a></p>${later}`;
}

const statusText=row=>STATUS[row.status]+(row.reviewed===row.status?'':`（複核後${STATUS[row.reviewed]}）`);

function allQuestions({cases,assessment,design}) {
  const rows=assessment.rows.filter(r=>r.design===design);
  const items=cases.map(c=>`<li>${escape(c.prompt)}\u3000<span class="note">${ACTION[c.expect.action]}\u3000${rows.filter(r=>r.id===c.id).map(statusText).join('、')}</span></li>`).join('');
  return `<details><summary>看全部 ${cases.length} 題驗收題</summary><div><ol>${items}</ol></div></details>`;
}

export function page(report) {
  const {product,task,design,tools,at}=report,name=product.name||'你的產品';
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(name)}\u3000AI 工具設計報告</title><style>${STYLE}</style></head><body><main>
<header><b>${escape(name)}</b><span>${escape(at.slice(0,10))}\u3000MCP Product Manager 0.8.0-rc.1</span></header>
<h1>先讓 AI 幫客人回答「${escape(task.title)}」</h1>
${verdict(report)}
<h2>AI 會拿到什麼工具？</h2><p>${escape(design)} 版共有 ${tools.length} 個工具。下面的說明就是 AI 會讀到的內容。</p>${tools.map(toolCard).join('')}
${sample(report)}
${scoreTable(report)}
${failures(report)}
${allQuestions(report)}
${evidenceLabels(report)}
${handover(report)}
<footer><a href="evidence.json">每一題的完整紀錄</a><span>由 LS-Labs MCP Product Manager 產生</span></footer>
</main></body></html>
`;
}
