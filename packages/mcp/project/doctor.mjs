// Looks at this computer only. Reports what is missing instead of throwing.
import { spawnSync } from 'node:child_process';
import { isSubscription,runClaude } from '../research/model.mjs';

const isWindows=process.platform==='win32';
const onPath=name=>spawnSync(isWindows?'where.exe':'which',[name],{windowsHide:true,stdio:'ignore'}).status===0;

async function claudeStatus() {
  try {
    const status=await runClaude(['auth','status','--json']);
    if(isSubscription(status)) return {installed:true,ready:true,detail:'已登入 Claude '+status.subscriptionType};
    return {installed:true,ready:false,detail:status.loggedIn?'已登入，但不是 Pro 或 Max 訂閱':'已安裝，還沒登入'};
  } catch(e) {
    if(e.code!=='ENOENT') return {installed:true,ready:false,detail:'已安裝，但查不到登入狀態。'+e.message};
    return {installed:false,ready:false,detail:'找不到 Claude Code 命令列'};
  }
}

export async function doctor({node=process.versions.node,claude=claudeStatus,hasCodex=()=>onPath('codex')}={}) {
  const [major,minor]=node.split('.').map(Number);
  const nodeOk=major>=24||(major===22&&minor>=13),state=await claude();
  const codex=hasCodex();
  const runner=state.ready?'claude':'none';
  const say=!nodeOk?'請使用 Node.js 22.x（至少 22.13）或 24 以上。'
    :state.ready?'環境沒問題。等工具設計好之後，我可以請真的 AI 一題一題試用，會用到你的 Claude 訂閱額度。'
    :'可以開始設計。這台電腦還不能請真的 AI 試用工具，所以我會先檢查工具能否送出指定查詢，報告裡也會寫清楚這一點。';
  return {ok:nodeOk,node:{version:node,ok:nodeOk},claude:state,
    codex:{installed:codex,ready:false,detail:codex?'找得到，但這一版還不支援用它實測':'找不到，這一版也還不支援'},runner,say};
}
