import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const require=createRequire(import.meta.url);
const {KEY,create}=require('../assets/admin-permissions-cache.js');
function storage(){
 const data=new Map();
 return {data,getItem:key=>data.has(key)?data.get(key):null,
  setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
}
const page=(s,type='navigate')=>({sessionStorage:s,performance:{getEntriesByType:()=>[{type}]}});
test('Admin route changes reuse one permissions lookup per browser tab',()=>{
 const s=storage(),a=create(page(s));assert.equal(a.read(),null);
 assert.equal(a.write(['admin.access','admin.world.read','admin.world.write']),true);
 assert.deepEqual(create(page(s)).read(),['admin.access','admin.world.read','admin.world.write']);
 assert.equal(a.write([]),true);assert.deepEqual(create(page(s)).read(),[]);
});
test('refresh, manual invalidation and separate tabs require another check',()=>{
 const s=storage(),first=create(page(s));first.write(['admin.access']);
 assert.deepEqual(create(page(s)).read(),['admin.access']);
 assert.equal(create(page(s,'reload')).read(),null);
 create(page(s)).write(['admin.access']);create(page(s)).clear();
 assert.equal(create(page(s)).read(),null);
 assert.equal(create(page(storage())).read(),null);
});
test('malformed or manipulated snapshots fail closed',()=>{
 const s=storage();
 for(const raw of ['invalid',JSON.stringify({version:2,permissions:['admin.access']}),
  JSON.stringify({version:1,permissions:'admin.access'}),
  JSON.stringify({version:1,permissions:['<script>']})]){
  s.setItem(KEY,raw);assert.equal(create(page(s)).read(),null);
 }
});
test('disabled storage fails closed and cannot break Admin pages',()=>{
 const win={performance:{getEntriesByType:()=>[{type:'navigate'}]},get sessionStorage(){throw Error('denied')}};
 const c=create(win);assert.equal(c.read(),null);assert.equal(c.write(['admin.access']),false);assert.doesNotThrow(()=>c.clear());
});


test('legacy branded permissions cache is ignored and does not authorize or populate the new cache',()=>{
 const s=storage();s.setItem('fa:admin:permissions:v1',JSON.stringify({version:1,permissions:['admin.access','admin.world.read']}));
 const c=create(page(s));assert.equal(c.read(),null);assert.equal(JSON.parse(s.getItem('fa:admin:permissions:v1')).version,1);assert.equal(s.getItem(KEY),null);
 assert.equal(KEY,'fc:admin:permissions:v1');assert.equal(c.write(['admin.access']),true);assert.deepEqual(c.read(),['admin.access']);
});

test('Admin permission cache exposes only the canonical document global',()=>{
 const source=readFileSync(new URL('../assets/admin-permissions-cache.js',import.meta.url),'utf8');
 const window={document:{}};runInNewContext(source,{window});
 assert.equal(typeof window.fcAdminPermissionsCache.create,'function');
 assert.equal(window.fcAdminPermissionsCache.KEY,'fc:admin:permissions:v1');
 assert.equal(window.faAdminPermissionsCache,undefined);
});

// RF-03: reauthorize reconstructed History documents; ordinary navigation retains the per-tab hint.
for(const [name,type,legacy,retain] of [
 ['navigate','navigate',false,true],['reload','reload',false,false],['back_forward','back_forward',false,false],
 ['legacy navigate',0,true,true],['legacy reload',1,true,false],['legacy back_forward',2,true,false]
])test('RF03 cache History: '+name,()=>{
 const s=storage(),grants=['admin.access','admin.world.read','admin.world.write'];
 create(page(s,'navigate')).write(grants);
 const win=legacy?{sessionStorage:s,performance:{navigation:{type}}}:page(s,type);
 assert.deepEqual(create(win).read(),retain?grants:null,name);
});
