// Exercise the actual npm binaries from fresh, unrelated user directories.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const source=fileURLToPath(new URL('../',import.meta.url));
const json=path=>JSON.parse(readFileSync(path,'utf8'));
const main=json(join(source,'package.json')).name;
const lint=json(join(source,'packages/mcp/tso-lint/package.json')).name;
const npmCli=process.env.npm_execpath;
assert.ok(npmCli,'Run npm run test:package');

function run(cwd,args,expected=0) {
  const result=spawnSync(process.execPath,args,{cwd,windowsHide:true,encoding:'utf8',timeout:90000,maxBuffer:4e6});
  if(result.error) throw result.error;
  assert.equal(result.status,expected,[args.join(' '),result.stderr,result.stdout].join('\n'));
  return result.stdout;
}
const npm=(cwd,args,expected)=>run(cwd,[npmCli,'--offline','--no-audit','--no-fund',...args],expected);

function checkDocs(root) {
  const paths=readdirSync(root,{recursive:true});
  assert.equal(paths.some(path=>path.includes('github-mcp-server')),false,'third-party fixture in distribution');
  for(const path of paths.filter(p=>p.endsWith('.md'))) {
    const file=join(root,path);
    const text=readFileSync(file,'utf8');
    for(const [,target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if(/^(https?:|#|mailto:)/.test(target)) continue;
      const local=join(dirname(file),decodeURI(target.split('#')[0]));
      assert.ok(existsSync(local),path+' → '+target);
    }
  }
}

function consumer(dest,name) {
  const workspace=name===lint?['--workspace',lint]:[];
  const [bundle]=JSON.parse(npm(source,['pack','--ignore-scripts','--json','--pack-destination',dest,...workspace]));
  assert.equal(bundle.name,name);
  const dir=join(dest,name===lint?'工具 比對':'產品 測試');
  mkdirSync(dir);
  writeFileSync(join(dir,'package.json'),JSON.stringify({private:true,scripts:{start:name===lint?'tso-lint':main}}));
  npm(dir,['install','--ignore-scripts','--omit=dev','--package-lock=false',join(dest,bundle.filename)]);
  const root=join(dir,'node_modules',name);
  checkDocs(root);
  const {bin,dependencies={}}=json(join(root,'package.json'));
  assert.deepEqual(dependencies,{});
  assert.deepEqual(json(join(root,'package.json')).engines,json(join(source,'package.json')).engines);
  for(const cmd of Object.keys(bin)) {
    const file=cmd+(process.platform==='win32'?'.cmd':'');
    assert.ok(existsSync(join(dir,'node_modules/.bin',file)),cmd);
  }
  assert.equal(bundle.files.some(f=>/(^|\/)(test|runs|delivery|node_modules)\//.test(f.path)),false);
  const cli=(args,expected)=>npm(dir,['run','--silent','start','--',...args],expected);
  const {filename,entryCount,size,unpackedSize,integrity}=bundle;
  console.log(JSON.stringify({filename,entryCount,size,unpackedSize,integrity}));
  return {dir,root,cli};
}

function checkLint({dir,root,cli}) {
  assert.ok(existsSync(join(root,'docs/queries.md')));
  const sample=cli(['diff','--format','input']);
  writeFileSync(join(dir,'catalog.json'),sample);
  const report=JSON.parse(cli(['diff','catalog.json','--strict','--format','json'],1));
  assert.equal(report.summary.regressions,1);
  assert.equal(report.summary.gains,1);
  assert.match(cli(['diff','--format','html']),/Content-Security-Policy/);
  cli(['check','node_modules/'+lint+'/examples/parcel/tools.after.json']);
  console.log('tso-lint: independent binary, lost and gained request, strict exit, HTML, check');
}

function checkGuided(dir,skill) {
  const runStep=(args,status)=>run(dir,[join(skill,'cli.mjs'),...args],status);
  cpSync(join(skill,'examples/yoga-studio'),join(dir,'study'),{recursive:true});
  assert.equal(json(join(dir,'study/project.json')).runner.kind,'none');
  runStep(['check','study']);
  for(const label of ['A','B']) runStep(['trial','study','--design',label]);
  runStep(['freeze','study']);
  runStep(['verify','study']);
  runStep(['verify','study'],1);
  runStep(['deliver','study']);
  assert.match(run(dir,['study/delivery/verify.mjs']),/8\/8/);
}

function checkProduct({dir,root,cli}) {
  const brief='node_modules/'+main+'/examples/studio.json';
  cli(['make',brief,'--out','trial']);
  const proof=json(join(dir,'trial/proof.json'));
  assert.equal(proof.status,'ready-local');
  assert.equal(proof.calls.length,4);
  assert.ok(proof.calls.every(c=>c.ok&&c.checked==='rows'));
  assert.equal(proof.calls[0].reply.items[0].day,'Saturday');
  cli(['tso','diff','trial/queries.json','--strict']);
  cli(['install','--to','skills']);
  const skill=join(dir,'skills',main);
  assert.equal(existsSync(join(skill,'packages/labs.mjs')),false);
  checkDocs(skill);
  checkGuided(dir,skill);
  run(dir,[join(skill,'cli.mjs'),'make',join(skill,'examples/studio.json'),'--out','local']);
  run(dir,[join(skill,'cli.mjs'),'tso','diff','local/queries.json','--strict']);
  const files=readdirSync(skill,{recursive:true}).map(path=>statSync(join(skill,path))).filter(stat=>stat.isFile());
  console.log(JSON.stringify({skillFiles:files.length,skillBytes:files.reduce((sum,file)=>sum+file.size,0)}));
  cli(['demo','--out','lab']);
  run(dir,[join(dir,'lab',main,'server/verify.mjs')]);
  for(const name of ['ax-replay','ax-checkout-lab']) {
    run(dir,[join(root,'packages',name,'cli.mjs'),'--out',name]);
    assert.equal(json(join(dir,name,'report.json')).kind,name);
  }
  assert.match(cli(['timeline','--example','early','--format','html']),/Content-Security-Policy/);
  console.log('Full package: stdio rows, strict diff, Skill, guided checks, demo, verify, both AX CLIs, timeline');
}

const dest=mkdtempSync(join(tmpdir(),'MCP 套件 '));
try {
  checkLint(consumer(dest,lint));
  checkProduct(consumer(dest,main));
} finally {
  rmSync(dest,{recursive:true,force:true,maxRetries:3});
}
