import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, makeWorkflow } from '../packages/mcp/design.mjs';
import { allowedAddress } from '../packages/mcp/runtime/http.mjs';
import { execute } from '../packages/mcp/runtime/engine.mjs';
const raw={openapi:'3.0.3',info:{title:'Books'},paths:{
  '/books/{isbn}':{get:{operationId:'book',parameters:[{in:'path',name:'isbn',required:true,schema:{type:'string'}}]}},
  '/books':{post:{operationId:'publish'}},'/private':{get:{security:[{key:[]}]}}
}};
test('draft page and independent OpenAPI use source evidence',()=>{
 const p=analyze('<h1>My Shop</h1><h2>Search the store</h2><script>do_not_follow()</script>','');
 assert.equal(p.product,'My Shop');
 assert(!JSON.stringify(p).includes('do_not_follow'));
 const x=analyze(raw,'look up a book');
 assert.deepEqual(x.tools.map(t=>t.name),['book']);
 assert.equal(x.deferred.length,2);
 assert.throws(()=>makeWorkflow(x.tools,{list:'book',detail:'missing'}));
 assert.throws(()=>analyze({tools:[{name:'a'},{name:'a'}]},''));
});
test('public page fetcher rejects special and private IPv4 addresses',()=>{
 for(const ip of ['127.0.0.1','10.2.0.3','172.20.0.3','192.168.1.1','169.254.169.254','0.0.0.0','::1','100.64.4.4']) assert(!allowedAddress(ip));
 assert(allowedAddress('8.8.8.8'));
});
test('server binds exact arguments and never invents successful data',async()=>{
 const {tools}=analyze(raw,'book');
 const design={tools,fixtures:[{tool:'book',args:{isbn:'A'},result:{name:'First'}}]};
 assert.deepEqual((await execute(design,'book',{isbn:'A'})).value,{name:'First'});
 await assert.rejects(execute(design,'book',{isbn:'B'}));
 await assert.rejects(execute(design,'book',{isbn:'A',other:1}));
 await assert.rejects(execute(design,'book',{isbn:123}));
 await assert.rejects(execute(design,'publish',{}));
});
