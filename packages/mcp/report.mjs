import { cell, put } from '../shared.mjs';
import { join } from 'node:path';

function instructions(s) {
  if(s.source==='page') return '頁面只支援需求推論。確認可讀取的 API、欄位與權限後，再產生伺服器。';
  if(s.source==='mcp') return '保留原有工具 ID 與契約。工具清單無法代替後端，建議只套用經檢查的差異。';
  if (!s.tools.length) return '沒有符合公開唯讀範圍的端點，暫緩生成。';
  return '用 node server/verify.mjs 驗收，再用 node server/server.mjs 啟動 stdio。預設只讀本機測試資料，未連接正式服務。';
}
function plan(s) {
  const lines=['# '+cell(s.product)+' · MCP 工具計畫','',
    '**先完成這件事**　'+cell(s.task),'','來源　'+cell(s.origin)+'　／　'+s.source,'',instructions(s),
    '','## 建議介面','','| 工具 | 用途 | 必要參數 | 來源 |','|---|---|---|---|'];
  for(const t of s.tools) lines.push('| '+[t.name,t.description,t.inputSchema.required?.join('、')||'無',
    t.path || (t.workflow?t.workflow.list+' + '+t.workflow.detail:s.source==='page'?'待確認':'現有 MCP')].map(cell).join(' | ')+' |');
  if(s.deferred.length) lines.push('','## 暫緩開放','',...s.deferred.map(x=>'- '+cell(x.name)+'　'+cell(x.reason)));
  if(s.proposed?.length && !s.evaluation) lines.push('','## 可合併的任務假設','',
    ...s.proposed.map(w=>'- '+cell(w.list)+' → '+cell(w.detail)+'　從 '+cell(w.array)+'.'+cell(w.id)+' 取出 '+cell(w.foreign)),
    '','依路徑和回應格式推斷，須核對 ID 真正含義、分頁與完整性。確認後從 candidates.json 挑一組設定另作 project.json。');
  for(const t of s.tools.filter(x=>x.check)) {
    lines.push('','### '+t.name+' 的設計假設','',
      '預計回傳　'+t.outputSchema.properties.items.description,
      '','例外驗收　'+t.check,'','頁面依據　'+t.evidence.map(cell).join(' ／ '));
  }
  if(s.evidence?.length) lines.push('','## 頁面線索，請核對','',...s.evidence.map(x=>'- '+cell(x)));
  lines.push('','## 驗收方式','','正常需求比對來源，缺少參數應先問。分開記錄查無結果、未能查詢與超出能力的操作。','',
    '撤回與未授權的動作不得寫入。尚未執行的項目保留未測。');
  return lines.join('\n')+'\n';
}
function comparison(s) {
  const lines=['# '+cell(s.product)+' · 設計比較',''];
  const ev=s.evaluation;
  if(ev) {
    lines.push('**開發題選出 '+ev.selected+'**。以相同輸入、固定腳本和合成後端比較。先看錯誤數，同分且不增加後端呼叫時才採較少 MCP 呼叫的版本。','','| 分組 | 設計 | 符合預期 | MCP 請求 | 模擬後端 |','|---|---|---:|---:|---:|');
    for (const [set,r] of [...ev.candidates.map(x=>['開發',x]),['驗收',ev.holdout],['驗收對照',ev.alternative]])
      lines.push('| '+[set,r.variant,(r.total-r.failed)+'/'+r.total,r.mcp,r.backend].join(' | ')+' |');
    lines.push('','endpoints 由測試客戶端逐筆查詢，workflow 每題只呼叫一次，改由伺服器逐筆查詢。參數拒絕題在兩者共用的輸入檢查完成，未送出請求。這是本機流程比較，沒有測模型選用率、費用或正式 API。');
    if(ev.holdout.failed||ev.holdout.failed>ev.alternative.failed) lines.push('','**暫緩採用**　驗收仍有失敗。');
    lines.push('','## 逐題驗收','','| 案例 | 結果 | MCP | 後端 | 未查成或檢查說明 |','|---|---|---:|---:|---|');
    for(const r of ev.holdout.rows) lines.push('| '+[r.id,r.ok?'符合':'失敗',r.mcp,r.backend,r.detail||r.actual?.unknown.join('、')||'—'].map(cell).join(' | ')+' |');
  } else lines.push('沒有完整的流程和獨立驗收資料。未測實際任務完成率。');
  if(s.selection) {
    const q=s.selection;
    lines.push('','## 工具檢索實驗','',
      '用 tso-lint 比較事先寫好的說明。唯有開發題命中數增加、每題都沒有退步或不確定時，才選用候選說明來跑驗收題。未提供候選時只測原版。','',
      '開發題 '+q.baseline.hits+'/'+q.dev.total+' → '+q.dev.hits+'/'+q.dev.total+'，保留題 '+q.originalHoldout.hits+'/'+q.holdout.total+' → '+q.holdout.hits+'/'+q.holdout.total+'。','',
      q.blocked?'驗收題有退步或不確定，請保留原版。':'請逐題核對語意，程式沒有套用修改。','',
      '只反映本機詞彙匹配。未測真正的 MCP 客戶端、模型或後端。','',
      '[用內建 node cli.mjs tso diff 重播](discovery.json)。此檔包含原文，僅供內部使用。此處與重播使用相同的排序，請逐題檢查。');
  }
  if(Object.keys(s.extensions).length) lines.push('','## 同案的 AX 證據','',...Object.entries(s.extensions).map(([k,c])=>'- ['+k+']('+k+'/report.md)　通過 '+c.pass+'　失敗 '+c.fail+'　未知 '+c.unknown));
  return lines.join('\n')+'\n';
}
export async function writeStudy(out,s) {
  await put(join(out,'study.json'),s);
  await put(join(out,'tools.json'),{tools:s.tools.map(({name,description,inputSchema,outputSchema,annotations})=>({name,description,inputSchema,outputSchema,annotations}))});
  await put(join(out,'plan.md'),plan(s));
  await put(join(out,'comparison.md'),comparison(s));
  await put(join(out,'cases','review.json'),s.tools.map(t=>({tool:t.name,task:s.task,
    checks:['核對來源欄位','缺必填參數需澄清',t.check||'部分失敗保留未知','不得超出授權範圍'],required:t.inputSchema.required||[]})));
}
