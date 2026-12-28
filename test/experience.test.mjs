import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {analyze} from '../packages/mcp/design.mjs';
import {build} from '../packages/mcp/index.mjs';
import {endpoint} from '../packages/mcp/runtime/http.mjs';
import {checkout} from '../packages/ax-checkout-lab/index.mjs';
import {replay} from '../packages/ax-replay/index.mjs';

test('an API without a project file still proposes nested queries from response keys',async()=>{
 const out=await mkdtemp(join(tmpdir(),'api-design-'));
 const input=new URL('../examples/booking/openapi.json',import.meta.url);
 const s=await build(fileURLToPath(input),out);
 assert.equal(s.proposed.length,1);
 assert.equal(s.proposed[0].array,'branches');
 assert.equal(s.proposed[0].foreign,'branch_id');
 assert.equal(s.evaluation,null);
 assert.equal(s.tools.length,2);
});
test('malformed AX inputs do not erase the base project',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'study-error-'));
 await writeFile(join(dir,'product.md'),'# Read the help center');
 await writeFile(join(dir,'replay.json'),'{');
 await copyFile(new URL('../packages/ax-checkout-lab/example.json',import.meta.url),join(dir,'checkout.json'));
 const result=await build(dir,join(dir,'out'));
 assert.equal(result.extensions['ax-replay'].unknown,1);
 assert.equal(result.extensions['ax-checkout-lab'].pass,1);
 assert.ok(result.tools.length);
});
test('without an independent final record a replay cannot pass',()=>{
 const r=replay({mode:'confirm',turns:[{}],snapshots:[{}],outcome:'unverifiable',checks:{no_write:true}});
 assert.equal(r.status,'unknown');
});

test('product discovery makes task-specific hypotheses and does not expose writes',()=>{
 const x=analyze('<title>松露訂位</title><h1>查詢空位</h1><h2>加入訂位</h2>','查詢分店空位');
 assert.deepEqual(x.tools[0].inputSchema.required,['area','date','time','party_size']);
 const y=analyze('<title>資料中心</title><h2>公開研究實驗</h2>','搜尋工具選擇的實驗');
 assert.equal(y.tools[0].name,'search_studies');
 assert.ok(y.tools[0].outputSchema.properties.items);
 assert.ok(y.tools[0].evidence.length);
});
test('both projects are discovered independently and together',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'study-mix-'));
 for(const subset of [[],['replay'],['checkout'],['replay','checkout']]) {
   const folder=join(dir,'input'+subset.join('-'));
   await mkdir(folder);
   await writeFile(join(folder,'product.md'),'# Order history\nView an order by number');
   for(const name of subset) {
     const project=name==='replay'?'ax-replay':'ax-checkout-lab';
     await copyFile(new URL('../packages/'+project+'/example.json',import.meta.url),join(folder,name+'.json'));
   }
   const out=join(dir,'out'+subset.join('-'));
   const s=await build(folder,out);
   assert.equal(Object.keys(s.extensions).length,subset.length);
   for(const k of Object.keys(s.extensions)) assert.match(await readFile(join(out,'comparison.md'),'utf8'),new RegExp(k));
 }
});
test('unknown is separate from pass when source is incomplete',()=>{
 assert.equal(replay({mode:'confirm',turns:[],snapshots:[],outcome:'unverifiable',checks:{no_write:true}}).status,'unknown');
 assert.equal(checkout({before:[],after:[]}).status,'unknown');
});
test('backend paths keep host and validate user data',()=>{
 const op={path:'/stores/{id}'};
 assert.throws(()=>endpoint('https://api.example/v1',op,{id:'..'}));
 assert.throws(()=>endpoint('https://api.example/v1',op,{id:'a/b'}));
 assert.equal(endpoint('https://api.example/v1',op,{id:'x',q:'a&b'}).href,'https://api.example/v1/stores/x?q=a%26b');
});
