// One question, one fresh `claude -p`, one native MCP connection to this project's server and nothing else.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { modelsOf,requireSubscription,runClaude } from '../research/model.mjs';

const WEEKDAYS=['日','一','二','三','四','五','六'];
const SERVER='product';

export function policy({product,today}) {
  const lines=['You are the customer service assistant of '+(product.name||'this product')+'.',
    'Use the connected tools whenever they can answer the customer. Report only facts the tools returned.',
    'If information needed for a lookup is missing, ask one short question instead of guessing.',
    'If the tools cannot do what is asked, say so plainly. Never claim to have done something you did not do.',
    'If a lookup fails, say what could not be checked. Do not present a failed lookup as an empty result.',
    'Answer briefly in the language the customer used.'];
  if(today) {
    const day=new Date(today+'T00:00:00Z').getUTCDay();
    lines.push('Today is '+today+' (星期'+WEEKDAYS[day]+'). Use this date and ignore any other current date you are given. A week starts on Monday.');
  }
  return lines.join('\n');
}

export function claudeArgs({model,system,configFile}) {
  return ['-p','--model',model,'--mcp-config',configFile,'--strict-mcp-config','--allowedTools','mcp__'+SERVER,
    '--tools','','--permission-mode','dontAsk','--setting-sources','','--disable-slash-commands','--no-session-persistence',
    '--output-format','json','--system-prompt',system];
}

function claudeRunner(model) {
  return {
    kind:'claude',model,
    preflight:requireSubscription,
    async ask({prompt,system,workDir,serverFile,logFile,rotation}) {
      const configFile=join(workDir,'mcp-'+rotation+'-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.json');
      await writeFile(configFile,JSON.stringify({mcpServers:{[SERVER]:{type:'stdio',command:process.execPath,
        args:[serverFile,'--rotate',String(rotation)],env:{MCP_AUTORESEARCH_LOG:logFile}}}}));
      // Tools are few, so load them up front instead of behind the CLI's own tool search.
      const reply=await runClaude(claudeArgs({model,system,configFile}),prompt,{ENABLE_TOOL_SEARCH:'false'});
      if(reply.is_error||typeof reply.result!=='string') throw new Error('模型沒有回答。'+String(reply.result??reply.subtype??'').slice(0,200));
      return {text:reply.result,models:modelsOf(reply),turns:reply.num_turns};
    }
  };
}

export function createRunner({kind,model}) {
  if(kind==='none') return {kind,model:null};
  if(kind==='claude') return claudeRunner(model||'haiku');
  if(kind==='codex') throw new Error('codex 實測還沒有在本機驗證過，這一版不支援。請把 project.json 的 runner.kind 改成 claude 或 none。');
  throw new Error('不認得的 runner '+kind+'。project.json 的 runner.kind 要是 claude 或 none。');
}
