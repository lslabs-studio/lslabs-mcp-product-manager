import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {syncBuiltinESMExports} from 'node:module';
import {Readable} from 'node:stream';
import https from 'node:https';
import {loadPublic} from '../packages/mcp/runtime/http.mjs';
import {inputOf} from '../packages/mcp/source.mjs';

// Simulate the transport after URL selection. No DNS or external requests are made.
function transport(t,responses) {
  const calls=[];
  const mock=t.mock.method(https,'request',(url,options,onResponse)=>{
    const {status,location,body=''}=responses[calls.length];
    calls.push({url:url.href,options});
    const stream=Object.assign(Readable.from([Buffer.from(body)]),{statusCode:status,headers:{location}});
    return Object.assign(new EventEmitter(),{end:()=>onResponse(stream)});
  });
  syncBuiltinESMExports();
  t.after(()=>{mock.mock.restore();syncBuiltinESMExports();});
  return calls;
}

test('same origin HTTPS redirects share a deadline and reapply transport controls',async t=>{
  const calls=transport(t,[{status:301,location:'moved'},{status:308,location:'/v2/'},{status:200,body:'ok'}]);
  const base='https://api.example.test';
  assert.equal(await loadPublic(base+'/v1/'),'ok');
  assert.deepEqual(calls.map(c=>c.url),[base+'/v1/',base+'/v1/moved',base+'/v2/']);
  assert.ok(calls[0].options.signal);
  assert.equal(typeof calls[0].options.lookup,'function');
  for (const {options} of calls){
    assert.equal(options.signal,calls[0].options.signal);
    assert.equal(options.lookup,calls[0].options.lookup);
    assert.equal(options.family,4);
    assert.equal(options.agent,false);
  }
});

test('a different origin or unsupported scheme stays out of scope',async t=>{
  const base='https://api.example.test';
  const targets=['https://docs.example.test/','http://api.example.test/','https://api.example.test:8443/'];
  const calls=transport(t,targets.map(location=>({status:302,location})));
  for(const target of targets) await assert.rejects(loadPublic(base,2),/origin|HTTPS/,target);
  assert.equal(calls.length,targets.length);
});

test('a repository shortcut follows the same public URL rules before choosing its README',async t=>{
  const calls=transport(t,Array(3).fill({status:200,body:'# Example'}));
  await assert.rejects(inputOf('http://github.com/example/project'),/HTTPS/);
  await assert.rejects(inputOf('https://github.com:8443/example/project'),/HTTPS/);
  assert.equal((await inputOf('https://github.com/example/project')).input,'# Example');
  assert.deepEqual(calls.map(call=>call.url),['https://raw.githubusercontent.com/example/project/HEAD/README.md']);
});

test('the 4 MB cap counts body bytes including multi-byte text',async t=>{
  const body='文'.repeat(1_333_333);
  transport(t,[{status:200,body:body+'x'},{status:200,body:body+'xx'}]);
  assert.equal((await loadPublic('https://api.example.test/')).length,body.length+1);
  await assert.rejects(loadPublic('https://api.example.test/'),/4 MB/);
});

test('loops and non-redirect 3xx responses stop without returning partial data',async t=>{
  const location='/another';
  const calls=transport(t,[{status:307,location},{status:307,location},{status:304,location}]);
  const url='https://api.example.test/';
  await assert.rejects(loadPublic(url,1),/307|redirect/);
  await assert.rejects(loadPublic(url,3),/304/);
  assert.equal(calls.length,3);
});
