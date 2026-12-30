import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {selectDevMode,localDevPlan,startLocalDev} from '../tools/dev.mjs';
import {readFileSync} from 'node:fs';
import {verifySharedPreviewReadiness} from '../tools/shared-nonproduction-proxy.mjs';

const target='https://app.preview.footballconductor.com';
function payload(value,status=200){
 return {status,headers:{'content-type':'application/json'},body:Buffer.from(JSON.stringify(value))};
}
function fakeProcess(flags){
 const proc=new EventEmitter(),messages=[];
 Object.assign(proc,{argv:['node','tools/dev.mjs',...flags],platform:'linux',execPath:'/node',
  env:{FC_ADMIN_API_TARGET:'https://production.example.invalid',FC_ADMIN_API_POOL:'production',
   FC_DEV_LAN:'1',FC_DEV_LAN_HOST:'10.0.0.8',SENTINEL:'preserved'},
  stdout:{write:s=>messages.push(s)},stderr:{write:s=>messages.push(s)},exitCode:0});
 return {proc,messages};
}
test('canonical DEV uses local Worker and shared Cloudflare Preview D1 and rejects --local and --shared',()=>{
 assert.deepEqual(selectDevMode([]),{mode:'remote-d1',lanAddress:null});
 assert.deepEqual(selectDevMode(['--lan','192.168.1.90']),{mode:'remote-d1',lanAddress:'192.168.1.90'});
 assert.throws(()=>selectDevMode(['--lan']),/DEV usage/);
 for(const flags of [['--remote'],['--shared'],['--shared',target],['--shared','https://example.invalid'],['--local'],['--local','--shared'],['--local','--lan','192.168.1.90'],['--lan','192.168.1.90','extra']])
  assert.throws(()=>selectDevMode(flags),/DEV usage/);
});

test('remote D1 local Worker configuration targets the approved nonproduction resource only',()=>{
 const config=readFileSync(new URL('../backend/wrangler.shared-dev.toml',import.meta.url),'utf8');
 assert.match(config,/database_name = "football-conductor-dev"/);
 assert.match(config,/database_id = "49fd05a0-47c1-4861-a9ca-1852e2ab11a7"/);
 assert.doesNotMatch(config,/6a6c7803-56d3-4e7f-bd01-752d06a32341|football-architect-dev/);
 assert.match(config,/remote = true/);
 assert.match(config,/\[\[r2_buckets\]\]\nbinding = "PORTRAITS"\nbucket_name = "fc-player-portraits-dev"\njurisdiction = "eu"\nremote = true/);
 assert.match(config,/PLAYER_MODE = "local"/);
 assert.match(config,/PLAYER_ORIGIN = "http:\/\/app.localhost:2000"/);
 assert.match(config,/PLAYER_LOCAL_INBOX_ENABLED = "false"/);
 assert.doesNotMatch(config,/PLAYER_MODE = "production"|football-architect-prod"/);
 const pkg=JSON.parse(readFileSync(new URL('../backend/package.json',import.meta.url),'utf8'));
 assert.equal(pkg.scripts['dev:shared'],'wrangler dev --config wrangler.shared-dev.toml');
});

test('canonical DEV executes Worker code locally with Cloudflare Preview D1 and R2 bindings',()=>{
 const env={FC_ADMIN_API_TARGET:'https://production.invalid',FC_ADMIN_API_POOL:'production',FC_DEV_LAN:'1'};
 const [backend,frontend]=localDevPlan({platform:'linux',execPath:'/node',env});
 assert.deepEqual(backend.args,['run','dev:shared','--prefix','backend']);
 assert.equal(frontend.command,'/node');
 assert.deepEqual(frontend.args,['tools/dev-app-preview.mjs']);
 assert.equal(frontend.options.env.FC_ADMIN_API_TARGET,'http://127.0.0.1:8787');
 assert.equal(frontend.options.env.FC_ADMIN_API_POOL,'');

 const {proc,messages}=fakeProcess([]),spawned=[];
 const spawnChild=(command,args,options)=>{
  const child=new EventEmitter();Object.assign(child,{pid:100+spawned.length,killed:false,kill(){this.killed=true}});
  spawned.push({command,args,options,child});return child;
 };
 const dev=startLocalDev({proc,spawnChild});
 assert.equal(spawned.length,2);
 assert.deepEqual(spawned[0].args,['run','dev:shared','--prefix','backend']);
 assert.ok(messages.join('').includes('remote binding: football-conductor-dev D1'));
 assert.equal(spawned[1].options.env.FC_ADMIN_API_POOL,'');
 proc.emit('SIGINT');
 assert.ok(dev.children.every(c=>c.killed));
});

test('--lan launches local loopback Worker with explicit PLAYER_LAN_ORIGIN and Cloudflare Preview D1',()=>{
 const {proc,messages}=fakeProcess(['--lan','192.168.1.90']);
 const spawned=[];
 const interfaces=()=>({wifi:[{address:'192.168.1.90',family:'IPv4',internal:false}]});
 const spawnChild=(command,args,options)=>{
  const child=new EventEmitter();Object.assign(child,{pid:100+spawned.length,killed:false,kill(){this.killed=true}});
  spawned.push({command,args,options,child});return child;
 };
 const dev=startLocalDev({proc,spawnChild,interfaces});
 assert.equal(spawned.length,2);
 assert.deepEqual(spawned[0].args,['run','dev:shared','--prefix','backend','--','--var','PLAYER_LAN_ORIGIN:http://192.168.1.90:2000']);
 assert.equal(spawned[0].options.env.FC_DEV_LAN,'');
 assert.equal(spawned[1].options.env.FC_DEV_LAN,'1');
 assert.equal(spawned[1].options.env.FC_DEV_LAN_HOST,'192.168.1.90');
 assert.equal(spawned[1].options.env.FC_ADMIN_API_TARGET,'http://127.0.0.1:8787');
 assert.match(messages.join(''),/LAN app & API: http:\/\/192\.168\.1\.90:2000\/dashboard/);
 for(const bad of ['8.8.8.8','127.0.0.1','192.168.01.90','evil.invalid'])
  assert.throws(()=>localDevPlan({lanAddress:bad}),/RFC1918/);
 proc.emit('SIGINT');
 assert.ok(dev.children.every(c=>c.killed));
});

test('readiness checks environment, world and Players API anonymously, without any POST or cookies',async()=>{
 const calls=[];
 const ready=await verifySharedPreviewReadiness(target,{send:async(url,options)=>{
  calls.push({path:url.pathname+url.search,options});
  if(url.pathname==='/api/dev/environment')
   return payload({schemaVersion:1,pool:'dev-preview',origin:target,sharedWorld:true,separateSignIn:true});
  if(url.pathname==='/api/world')return payload({world:{generation:'world-id',seasonNumber:0}});
  if(url.pathname+url.search==='/api/players?offset=0')
   return payload({count:11,page:1,totalPages:1,players:Array.from({length:11},(_,i)=>({id:i+1}))});
  throw Error('unexpected request');
 }});
 assert.deepEqual(ready,{ready:true,count:11});
 assert.deepEqual(calls.map(c=>c.path),['/api/dev/environment','/api/world','/api/players?offset=0']);
 for(const c of calls){
  assert.equal(c.options.method,'GET');
  assert.deepEqual(c.options.headers,{'x-fc-expected-pool':'dev-preview'});
  assert.ok(!('body' in c.options));
 }
});

test('missing tables, stale Worker and wrong pool fail closed in shared readiness probe',async()=>{
 for(const bad of [
  {step:0,value:{schemaVersion:1,pool:'production',origin:target,sharedWorld:true,separateSignIn:true}},
  {step:1,value:{error:{code:'world_unavailable'}}},
  {step:2,value:{error:{code:'not_found'}}},
  {step:2,value:{count:11,page:1,players:[]}},
  {step:2,value:{count:1,page:1,players:[{id:'legacy-uuid'}]}}
 ]){
  let n=0;
  const readiness=await verifySharedPreviewReadiness(target,{send:async(url)=>{
   if(n++===bad.step)return payload(bad.value);
   if(url.pathname==='/api/dev/environment')return payload({schemaVersion:1,pool:'dev-preview',origin:target,sharedWorld:true,separateSignIn:true});
   if(url.pathname==='/api/world')return payload({world:{generation:'world-id'}});
   return payload({count:0,page:1,players:[]});
  }});
  assert.equal(readiness.ready,false);
 }
});

// Old project names must not select the API target, LAN, or privileged operator mode.
test('canonical FC DEV variables do not consume legacy FA operator settings',()=>{
 const legacy={FA_ADMIN_API_TARGET:'https://production.invalid',FA_ADMIN_API_POOL:'production',FA_DEV_LAN:'1',FA_DEV_LAN_HOST:'10.0.0.2',FA_DEV_OPERATOR_SOURCE:'a'.repeat(40)};
 const [worker,site]=localDevPlan({env:legacy});
 assert.deepEqual(worker.args,['run','dev:shared','--prefix','backend']);
 for(const child of [worker,site]){
  assert.equal(child.options.env.FC_ADMIN_API_TARGET,'http://127.0.0.1:8787');
  assert.equal(child.options.env.FC_ADMIN_API_POOL,'');
  assert.equal(child.options.env.FC_DEV_LAN,'');
  assert.equal(child.options.env.FC_DEV_LAN_HOST,'');
 }
 const source='b'.repeat(40);
 const [reviewed]=localDevPlan({env:{...legacy,FC_DEV_OPERATOR_SOURCE:source}});
 assert.deepEqual(reviewed.args,['run','dev:shared','--prefix','backend','--','--var','DEV_OPERATOR_ENABLED:true','--var','DEV_OPERATOR_SOURCE:'+source]);
 // LAN does not switch the operator off on this PC; the LAN proxy refuses it from other devices.
 const [both]=localDevPlan({lanAddress:'192.168.1.90',env:{FC_DEV_OPERATOR_SOURCE:source}});
 assert.deepEqual(both.args,['run','dev:shared','--prefix','backend','--','--var','DEV_OPERATOR_ENABLED:true','--var','DEV_OPERATOR_SOURCE:'+source,
  '--var','PLAYER_LAN_ORIGIN:http://192.168.1.90:2000']);
 assert.throws(()=>localDevPlan({lanAddress:'192.168.1.90',env:{FC_DEV_OPERATOR_SOURCE:'invalid'}}),/DEV operator requires/);
 assert.throws(()=>localDevPlan({env:{FC_DEV_OPERATOR_SOURCE:'invalid'}}),/DEV operator requires/);
});
