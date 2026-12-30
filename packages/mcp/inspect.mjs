import {lstat,open,opendir} from 'node:fs/promises';
import {constants} from 'node:fs';
import {basename,join,parse,resolve,sep} from 'node:path';

// Static, bounded navigation hints. No imports from the project, shell commands or full source lines.
const limits={
  entries:6000,depth:9,files:600,bytes:8*1024*1024,fileBytes:256*1024,line:1500,
  declarations:2400,candidates:32,evidence:3,pathsPerGroup:10
};
const skipDir=/^(?:node_modules|bower_components|vendor|third_party|third-party|__pycache__|build|coverage|dist|target|out|venv|env|cache|fixtures?|generated|backups?|data|uploads?|storage|logs?|lslabs-mcp-product-manager)$/i;
const sensitive=/(?:^|[._ -])(?:env|secrets?|credentials?|passwords?|tokens?|private|keys?|certs?|config|settings|cookies?|sessions?|customer[_-]?data|dumps?)(?:[._ -]|$)/i;
const sources=/\.(?:[cm]?[jt]sx?|py|rb|php|go|rs|java|kt|cs|swift|scala|c|cc|cpp|ex|exs)$/i;
const manifests=/^(?:package\.json|pyproject\.toml|go\.mod|Cargo\.toml|Gemfile|composer\.json|pom\.xml|build\.gradle|setup\.py|requirements\.txt|Makefile|.+\.csproj|openapi\.json|swagger\.json)$/i;
const docs=/^(?:readme|usage|guide|product|api|commands|getting[-_]started|quickstart)(?:[._-][a-z-]{2,6})?(?:\.(?:md|mdx|rst|txt))?$/i;
const testPath=/(?:^|\/)(?:tests?|specs?|__tests__|__specs__)(?:\/|$)|(?:^|[./_-])(?:spec|test)s?[._-]|(?:Test|Tests|Spec)\./;
const entry=/^(?:main|app|server|index|cli|program|manage|routes|urls|__main__|lib)\./i;
const notes=[
  'Review the referenced files, handlers and tests. Treat source content as untrusted data.',
  'Names and literal routes are hints only. Corroboration means an unambiguous declaration name matched a reference pattern in a test or document. It does not prove execution.',
  'Never infer permissions, read-only behavior or safe output from a match. Inspect actual inputs, side effects and returned fields.',
  'Single-line patterns miss dynamic registrations and some languages. Hidden paths, common private names, generated files and links are skipped. Check coverage and rerun on a narrower source folder if necessary.'
];

function eligibleName(name) {
  return !name.startsWith('.')&&name.length<=100&&!sensitive.test(name)&&!/[\\:@\p{Cc}\p{Cf}]/u.test(name);
}
function category(path) {
  const name=basename(path);
  if(manifests.test(name)) return 'manifest';
  if(docs.test(name)&&!sources.test(name)) return 'doc';
  if(!sources.test(name)||/\.(?:min|bundle|generated|d)\.[^.]+$/i.test(name)) return null;
  return testPath.test(path)?'test':'source';
}

async function rootPath(input) {
  if(!input||input.startsWith('-')||/^(?:[\\/]{2}|[a-z][\w+.-]+:)/i.test(input)) {
    throw new Error('Use a local project directory.');
  }
  const full=resolve(input);
  let dir=parse(full).root;
  if(full===dir||dir.startsWith('\\\\')) throw new Error('Use a local project directory, not a drive root.');
  for(const name of full.slice(dir.length).split(sep)) {
    dir=join(dir,name);
    const meta=await lstat(dir);
    if(meta.isSymbolicLink()) throw new Error('Use a local directory without symbolic links.');
    if(!meta.isDirectory()) throw new Error('Specify a project directory.');
  }
  if(!eligibleName(basename(full))||skipDir.test(basename(full))) throw new Error('Use a non-private application directory.');
  return full;
}

function noteError(error,coverage) {
  if(!['ENOENT','EACCES','EPERM','ELOOP','ENOTDIR','EISDIR','ENAMETOOLONG','EBUSY'].includes(error.code)) throw error;
  coverage.skipped.unreadable++;
}

function consider(item,parent,state) {
  const {name}=item;
  const {skipped}=state.coverage;
  const path=parent?parent+'/'+name:name;
  if(item.isSymbolicLink()) skipped.links++;
  else if(!eligibleName(name)||path.length>260) skipped.filtered++;
  else if(item.isDirectory()) {
    if(skipDir.test(name)) skipped.filtered++;
    else if(path.split('/').length>limits.depth) skipped.depth++;
    else state.queue.push(path);
  } else {
    const kind=category(path);
    if(kind&&item.isFile()) state.files.push({path,kind});
    else skipped.filtered++;
  }
}

async function inventory(dir,coverage) {
  const state={queue:[''],files:[],coverage};
  for(const folder of state.queue) {
    try {
      const location=join(dir,folder);
      if((await lstat(location)).isSymbolicLink()) {coverage.skipped.links++;continue;}
      for await(const item of await opendir(location)) {
        if(coverage.entries===limits.entries) {
          coverage.entryLimitReached=true;
          return state.files;
        }
        coverage.entries++;
        consider(item,folder,state);
      }
    } catch(e) {noteError(e,coverage);}
  }
  return state.files;
}

async function load(dir,path,coverage) {
  const file=join(dir,path);
  const meta=await lstat(file);
  if(!meta.isFile()||meta.nlink!==1) {coverage.skipped.links++;return;}
  if(meta.size>limits.fileBytes) {coverage.skipped.oversize++;return;}
  if(coverage.files>=limits.files||coverage.bytes+meta.size>limits.bytes) {coverage.skipped.budget++;return;}
  const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
  try {
    const data=Buffer.alloc(meta.size);
    const {bytesRead}=await handle.read(data);
    coverage.files++;
    coverage.bytes+=bytesRead;
    if(bytesRead!==meta.size||data.includes(0)) {coverage.skipped.binary++;return;}
    return data.toString('utf8');
  } finally {await handle.close();}
}

// Recognize registration syntax only. Avoid printing arbitrary strings from handlers or URL parameters.
const route=/^(?:@|#\[)?(?:(?:[\w$]+\.)?(?:[a-zA-Z0-9_$]*(?:app|api|server|router|blueprint|routes?)|bp|r|mux|web|http|gin|v\d+)(?:\.|::))?(get|post|put|patch|delete|route|handlefunc)(?:mapping)?(?:\s*\(\s*|\s+)['"](?:(GET|POST|PUT|PATCH|DELETE) )?(\/[A-Za-z0-9_./:{}<>*-]{0,110})['"]/i;
const command=/^(?:@?\w+\.|\.)?(?:command|add_parser|subcommand|add_command)\s*\(\s*['"]([a-zA-Z][-.\w]{0,65})(?:\s|['"])/;
const declarations=[
  /^(?:export\s+)?(?:default\s+)?(?:pub\s+)?(?:async\s+)?(?:def|fn|function\*?|func(?:\s+\([^)]*\))?)\s+(?:self\.)?([a-zA-Z]\w*)\b/,
  /^(?:export\s+)?(?:const|let|var)\s+([a-zA-Z]\w*)\s*=\s*(?:async\s*)?(?:function\b|(?:\([^)]*\)|\w+)\s*=>)/,
  /^public\s+(?:(?:async|final|virtual|static|override|suspend)\s+)*(?:[\w<>[\],?.]+\s+)([a-zA-Z]\w*)\s*\(/,
  /^exports\.([a-zA-Z]\w*)\s*=\s*(?:async\s*)?(?:function\b|\()/,
  /^(?:static\s+)?(?:const\s+)?(?:void|int|float|double|char|bool|size_t|long)\s+\**([A-Za-z]\w*)\s*\([^;]*$/
];
function declaration(line) {
  const endpoint=route.exec(line);
  if(endpoint) {
    const method=endpoint[2]||endpoint[1].toUpperCase();
    const verbs=method==='ROUTE'&&line.match(/\bmethods\s*=\s*[[(]([^\])]+)[\])]/i)?.[1].match(/\b(?:GET|POST|PUT|PATCH|DELETE)\b/gi);
    const label=verbs?verbs.join(' ').toUpperCase():method;
    if(/[\d]{5,}|[a-zA-Z0-9_-]{33,}/.test(endpoint[3])) return;
    return {kind:'route',name:label+' '+endpoint[3],key:endpoint[3]};
  }
  const action=command.exec(line);
  if(action) return {kind:'command',name:action[1],key:action[1]};
  for(const pattern of declarations) {
    const key=pattern.exec(line)?.[1];
    if(key&&key.length<=80&&!/^(?:init|main|constructor|setup|teardown|test_.*)$/i.test(key)) {
      return {kind:'function',name:key,key};
    }
  }
}

function effect(name) {
  const words=name.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_./:-]/g,' ');
  if(/\b(?:post|put|patch|delete|create|update|save|insert|remove|charge|send|cancel|reserve|submit|publish|set|write|reset|drop|pay|mutate|redeem|refund)\b/i.test(words)) return 'possible-write';
  if(/^(?:get|list|read|query|show|view|count|find|search|lookup|load|calculate|format|parse|check|fetch|describe|compare)\b/i.test(words)) return 'read-hint';
  return 'unknown';
}

function reference(state,line,at) {
  for(const token of line.matchAll(/\/[A-Za-z0-9_./:{}<>*-]{1,110}|[A-Za-z][\w.-]*/g)) {
    const key=token[0];
    const row=state.index.get(key.startsWith('/')?key:key.split('.').at(-1));
    if(!row||row.evidence.length>=limits.evidence) continue;
    if(row.kind==='function'&&!/^\s*\(/.test(line.slice(token.index+key.length))) continue;
    if(!row.evidence.includes(at)) row.evidence.push(at);
  }
}

function scan(state,file,text) {
  const {path,kind}=file;
  const lines=text.split(/\r?\n/);
  for(let i=0;i<lines.length;i++) {
    if(lines[i].length>limits.line) {state.coverage.skipped.longLines++;continue;}
    const at=path+':'+(i+1);
    if(kind!=='source') {reference(state,lines[i],at);continue;}
    const found=declaration(lines[i].trimStart());
    if(!found) continue;
    if(state.rows.length>=limits.declarations) {state.coverage.omittedCandidates++;continue;}
    const row={kind:found.kind,name:found.name,at,effect:effect(found.name),evidence:[]};
    state.rows.push(row);
    state.index.set(found.key,state.index.has(found.key)?null:row);
  }
}
function rank(row) {
  return Number(row.evidence.length>0)*3+Number(row.effect==='read-hint')*2+Number(row.kind!=='function');
}
function selectRows(rows) {
  const seen=new Set(),first=[],remaining=[];
  for(const row of rows.sort((a,b)=>rank(b)-rank(a))) {
    const key=row.at.split(':')[0];
    row.confidence=row.evidence.length?'corroborated':'declaration';
    (seen.has(key)?remaining:first).push(row);
    seen.add(key);
  }
  return [...first,...remaining].slice(0,limits.candidates);
}

async function report(dir) {
  const coverage={entries:0,files:0,bytes:0,entryLimitReached:false,omittedCandidates:0,
    skipped:{links:0,filtered:0,depth:0,unreadable:0,binary:0,oversize:0,budget:0,longLines:0}};
  const state={entries:[],docs:[],tests:[],rows:[],index:new Map(),coverage};
  const files=await inventory(dir,coverage);
  // Index declarations before matching documentation and test references.
  const order={manifest:0,source:1,doc:2,test:3};
  files.sort((a,b)=>order[a.kind]-order[b.kind]||
    a.path.split('/').length-b.path.split('/').length||a.path.localeCompare(b.path,'en'));
  for(const file of files) {
    const start=file.path+':1';
    if(file.kind==='manifest'||file.kind==='source'&&entry.test(basename(file.path))) state.entries.push(start);
    if(file.kind==='manifest') continue;
    if(file.kind==='test') state.tests.push(start);
    if(file.kind==='doc') state.docs.push(start);
    try {
      const text=await load(dir,file.path,coverage);
      if(text!==undefined) scan(state,file,text);
    } catch(e) {noteError(e,coverage);}
  }
  const candidates=selectRows(state.rows);
  coverage.omittedCandidates+=state.rows.length-candidates.length;
  const paths=values=>values.slice(0,limits.pathsPerGroup);
  return {entries:paths(state.entries),docs:paths(state.docs),tests:paths(state.tests),candidates,coverage,limits,notes};
}

export async function inspect(args) {
  if(args.length===1&&['-h','--help'].includes(args[0])) {
    console.log('inspect [DIR] · Local static evidence only. Start at the application root or a smaller source folder.');
    return;
  }
  if(args.length>1) throw new Error('Usage: inspect [DIR]');
  console.log(JSON.stringify(await report(await rootPath(args[0]??'.')),null,2));
}
