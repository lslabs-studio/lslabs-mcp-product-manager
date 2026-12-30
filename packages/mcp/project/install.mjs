// Copy only the Skill and its runtime. Never infer a client directory or register anything.
import {copyFile,lstat,mkdir,mkdtemp,rename,rm} from 'node:fs/promises';
import {homedir} from 'node:os';
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {exists} from '../../shared.mjs';

const PACK=fileURLToPath(new URL('../../../',import.meta.url));
const under=(dir,files)=>files.map(file=>join(dir,file));
const FILES=[
  'SKILL.md','LICENSE','agents/openai.yaml','cli.mjs','packages/shared.mjs','examples/studio.json',
  ...under('examples/service',['app.mjs','openapi.json']),
  ...under('examples/counter',['app.mjs','bridge.mjs','spec.json','cases.json']),
  ...under('guide',['adapter.md','study.md','make.md','glossary.md','formats.md','journey.md']),
  ...under('examples/yoga-studio',['project.json','tasks.json','cases.json','fixtures.json','operations.json',
    'designs/A.json','designs/B.json','sources/owner-notes.txt']),
  ...under('packages/mcp',['inspect.mjs','adapt.mjs','prove.mjs','connect.mjs','design.mjs','discovery.mjs','make.mjs','prompts.mjs','source.mjs','runtime-files.mjs',
    'runtime/adapter.mjs','runtime/engine.mjs','runtime/http.mjs','runtime/server.mjs','runtime/quote.mjs',
    'research/claude-cli.mjs','research/delivery-verify.mjs','research/model.mjs','research/service-verify.mjs','research/wire.mjs']),
  ...under('packages/mcp/project',[
    'budget','capture','catalog','checks-cases','checks-designs','checks-runs','checks-tasks','checks',
    'command-line','commands','compile','confirm','decide','deliver','doctor','freeze','grade','install',
    'labels','lessons','offline','report','review-text','reviews','runner','runs','start','status',
    'store','trial','verify'
  ].map(name=>name+'.mjs')),
  ...under('packages/mcp/tso-lint/lib',[
    'basis','cards','check','command','context','contracts','diagnose','diff','input','observe','replay',
    'report','schema','text','verify','wording'
  ].map(name=>name+'.mjs')),
  ...under('knowledge/lessons',[
    'asking-is-not-permission','change-one-thing','check-the-system-not-the-claim',
    'count-situations-not-repeats','do-not-copy-description-into-tests',
    'do-not-promise-ai-will-pick-you','keep-a-plain-baseline','keep-tool-text-short',
    'label-how-you-know','let-server-do-fixed-steps','missing-test-data-is-a-setup-error',
    'read-failed-answers-before-concluding','rotate-tool-order','say-not-found-clearly',
    'say-what-input-is-needed','seal-the-final-test','separate-read-from-write','start-with-one-task',
    'talk-about-consequences-first','test-what-it-should-refuse','unknown-is-not-empty',
    'use-customer-words','writes-need-dedupe-first'
  ].map(name=>name+'.json')),
  ...under('packages/mcp/tso-lint',['LICENSE','docs/queries.md','examples/discovery/observed.json',
    'engine/check.js','scripts/standalone.mjs','index.html','ui/app.js','ui/style.css',
    'ui/inspect.js','ui/mark.svg','ui/port.js','ui/query.js','ui/words.js'])
];

// Accept either separator in a home-relative path, including Windows examples pasted on Linux.
const expandHome=(path,home)=>/^~(?=$|[\\/])/.test(path)?join(home,path.slice(1).replaceAll('\\','/')):path;

export async function install(to,{from=PACK,home=homedir()}={}) {
  if(!to) throw new Error('請用 --to 指定 skills 目錄，例如 --to ~/.claude/skills。這個指令不會自己猜位置。');
  const folder=resolve(expandHome(to,home));
  const target=join(folder,'lslabs-mcp-product-manager');
  const inside=relative(resolve(from),target);
  if(inside!=='..'&&!inside.startsWith('..'+sep)&&!isAbsolute(inside)) throw new Error('不能裝到這個套件自己的資料夾裡。');
  if(await exists(target)) throw new Error('那裡已經裝過了。要更新的話，先把舊的資料夾改名，再跑一次。'+target);
  try {
    for(const file of FILES) {
      if(!(await lstat(join(from,file))).isFile()) throw new Error('Not a regular file: '+file);
    }
  }
  catch(cause) {throw new Error('這份套件不完整。'+cause.message,{cause});}
  await mkdir(folder,{recursive:true});
  const staging=await mkdtemp(join(folder,'.mcp-install-'));
  try {
    for(const file of FILES) {
      const dest=join(staging,file);
      await mkdir(dirname(dest),{recursive:true});
      await copyFile(join(from,file),dest);
    }
    await rename(staging,target);
  } catch(error) {
    await rm(staging,{recursive:true,force:true});
    throw error;
  }
  return {target,count:FILES.length};
}
