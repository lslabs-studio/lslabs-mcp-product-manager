import { readFileSync } from 'node:fs';
import { evaluate, partition } from './experiment.mjs';
import { validate } from './engine.mjs';

const json=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const design=json('design.json');
if(!design.tools?.length) throw new Error('沒有可供測試的工具');
for (const t of design.tools) {
  const s=t.inputSchema;
  if(stray(s)) throw new Error('無法驗證 schema '+t.name);
  if(s.required.length) {
    let accepted=true;
    try {validate(t,{});} catch {accepted=false;}
    if(accepted) throw new Error('未拒絕缺漏參數');
  }
}
function stray(schema) {
  return schema.type!=='object'||!Array.isArray(schema.required)||schema.required.some(k=>!Object.hasOwn(schema.properties,k));
}
if(design.taskTool) {
  const {test}=partition(json('cases.json'));
  const r=await evaluate(design,test);
  console.log('離線案例 '+(r.total-r.failed)+'/'+r.total+'　MCP '+r.mcp+'　模擬後端 '+r.backend);
  for(const row of r.rows.filter(r=>!r.ok)) console.error('未通過',row.id);
  if(r.failed) process.exitCode=1;
} else console.log('工具規格檢查通過。沒有評測後端。');
