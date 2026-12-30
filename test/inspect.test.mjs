import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,realpath,symlink,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {PACK,temporary} from './project-helpers.mjs';

const run=(cwd,...args)=>execFileSync(process.execPath,[join(PACK,'cli.mjs'),'inspect',...args],
  {cwd,encoding:'utf8',timeout:25000,stdio:'pipe',windowsHide:true});
async function project(files) {
  const root=await temporary();
  for(const [name,contents] of Object.entries(files)) {
    const file=join(root,name);
    await mkdir(dirname(file),{recursive:true});
    await writeFile(file,contents);
  }
  return realpath(root);
}

test('inspect distinguishes app declarations from references and reports line numbers without executing the app',async()=>{
  const root=await project({
    'package.json':'{"main":"server.mjs"}',
    'README.md':'Search for available dates with findSlots().',
    'server.mjs':"import {writeFileSync} from 'node:fs';\nwriteFileSync('ran.txt','yes');\nrouter.get('/classes/:id', lookup)\nrouter.post('/reserve', post)",
    'src/日程.py':'# def not_a_function()\nasync def findSlots(day):\n    return "PRIVATE_RECORD"',
    'test/calendar.test.ts':'function fakeData() {}\nexpect(findSlots(day)).toEqual([])',
    'test/sample.py':'findSlotsElsewhere(day)',
    'tests/routes.py':"client.get('/fake')"
  });
  const output=run(root);
  assert.equal(run(PACK,root),output);
  assert.equal(existsSync(join(root,'ran.txt')),false);
  assert.doesNotMatch(output,/PRIVATE_RECORD|fakeData|not_a_function|\/fake|ran.txt|findSlotsElsewhere|writeFileSync/);
  const {entries,docs,tests,candidates}=JSON.parse(output);
  assert.ok(entries.includes('package.json:1'));
  assert.ok(docs.includes('README.md:1'));
  assert.ok(tests.includes('test/calendar.test.ts:1'));
  const slots=candidates.find(c=>c.name==='findSlots');
  assert.equal(slots.kind,'function');
  assert.equal(slots.at,'src/日程.py:2');
  assert.equal(slots.effect,'read-hint');
  assert.equal(slots.confidence,'corroborated');
  assert.deepEqual(slots.evidence.sort(),['README.md:1','test/calendar.test.ts:2']);
  assert.equal(candidates.find(c=>c.name==='GET /classes/:id').effect,'read-hint');
  assert.equal(candidates.find(c=>c.name==='POST /reserve').effect,'possible-write');
  assert.doesNotMatch(output,/node_modules|[A-Z]:\\\\/);
});

test('inspect includes non-HTTP entry points and keeps uncertain or mutating behavior visible',async()=>{
  const root=await project({
    'cli.py':"parser.add_parser('balance')\n@app.route('/cancel', methods=['GET'])",
    'main.go':'package main\nfunc (s Store) ListBookings() {}',
    'lib/prices.rb':'def calculate_price(item)',
    'src/lib.rs':'pub fn update_stock() {}',
    'src/order.ts':'export const runWorkflow = async () => true;',
    'src/Items.java':'public static String findItem(int id) {',
    'routes.php':"Route::get('/shop', 'index');"
  });
  const {candidates}=JSON.parse(run(root));
  const get=name=>candidates.find(c=>c.name===name);
  assert.equal(get('balance').kind,'command');
  assert.equal(get('ListBookings').effect,'read-hint');
  assert.equal(get('calculate_price').at,'lib/prices.rb:1');
  assert.equal(get('update_stock').effect,'possible-write');
  assert.equal(get('runWorkflow').effect,'unknown');
  assert.equal(get('findItem').confidence,'declaration');
  assert.equal(get('GET /shop').kind,'route');
  assert.equal(candidates.find(c=>c.name.endsWith('/cancel')).effect,'possible-write');
});

test('inspect avoids dependencies, private data, symlinks, binary and generated input',async()=>{
  const fake='def confidentialName():';
  const root=await project({
    '.env.py':fake,'credentials.py':fake,'config/tokens.js':'export function confidentialName(){}',
    'node_modules/x/src.py':fake,'vendor/pricing.py':fake,'.agents/skills/tool.py':fake,
    'skills/lslabs-mcp-product-manager/cli.mjs':'export function confidentialName(){}',
    'database.sql':fake,'db.sqlite':fake,'data/records.py':fake,
    'fake.py':Buffer.from('x\0x\n'+fake),'broken.py':'x'.repeat(1024*1024)+'\n'+fake,
    'db.py':'def currentPrices():\n    return 4'
  });
  const out=run(root);
  assert.doesNotMatch(out,/confidentialName|otherProject|\.env|credentials|mirror/);
  const info=JSON.parse(out);
  assert.equal(info.candidates.length,1);
  assert.equal(info.coverage.skipped.binary,1);
  assert.equal(info.coverage.skipped.oversize,1);
});

test('inspect never follows symlink directories, even as project ancestors',async()=>{
  const outside=await project({'external.py':'def otherProject():'});
  const root=await project({});
  const link=join(root,'mirror');
  await symlink(outside,link,process.platform==='win32'?'junction':'dir');
  const out=run(root);
  assert.doesNotMatch(out,/otherProject|mirror/);
  assert.equal(JSON.parse(out).coverage.skipped.links,1);
  assert.throws(()=>run(root,link),/link/i);
  assert.throws(()=>run(root,link+'/subdir'),/link/i);
});

test('inspect bounds its output and reports what is missing',async()=>{
  const root=await project({
    'bulk.py':Array.from({length:500},(_,i)=>'def method'+i+'():').join('\n'),
    'views.py':'@router.get("/catalog")',
    'other.lua':'print("this is outside the supported patterns")'
  });
  const {limits,coverage,candidates,notes}=JSON.parse(run(root));
  assert.equal(candidates.length,limits.candidates);
  assert.ok(coverage.omittedCandidates>0);
  assert.ok(candidates.some(c=>c.at==='views.py:1'));
  assert.ok(notes.length);
  const empty=await temporary();
  assert.deepEqual(JSON.parse(run(empty)).candidates,[]);
  assert.throws(()=>run(root,'one','two'),/inspect/);
  assert.throws(()=>run(root,'https://example.invalid'),/local/i);
});

test('ordinary words and ambiguous names do not establish a link to a function',async()=>{
  const root=await project({
    'README.md':'Read the format and compare shipping prices. Select format in settings.',
    'src/a.js':'export function format() {}\nexport function findItem() {}',
    'src/b.js':'export function findItem() {}\nexport function findPrice() {}',
    'test/a.test.js':'a.findItem();\nb.findPrice(7);',
    'urls.py':"@app.route('/offers', methods=['GET','POST'])"
  });
  const {candidates}=JSON.parse(run(root));
  const corroborated=candidates.filter(row=>row.confidence==='corroborated');
  assert.deepEqual(corroborated.map(row=>row.name),['findPrice']);
  assert.deepEqual(corroborated[0].evidence,['test/a.test.js:2']);
  assert.equal(candidates.find(c=>c.at==='urls.py:1').effect,'possible-write');
});
