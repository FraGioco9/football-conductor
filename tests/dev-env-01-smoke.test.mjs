import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter, once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer, request} from 'node:http';
import {localDevPlan, startLocalDev, validateLanAddress, selectDevMode} from '../tools/dev.mjs';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';

function get(port,path,host,method='GET'){
 return new Promise((resolve,reject)=>{
  const req=request({hostname:'127.0.0.1',port,path,method,headers:{host}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));
   res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')}));
  });
  req.on('error',reject);req.end();
 });
}
async function listen(server){server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port;}
async function close(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}

test('default selected mode uses Cloudflare Preview D1 and rejects --local and --shared',()=>{
 assert.deepEqual(selectDevMode([]),{mode:'remote-d1',lanAddress:null});
 assert.deepEqual(selectDevMode(['--lan','192.168.1.90']),{mode:'remote-d1',lanAddress:'192.168.1.90'});
 for(const bad of [['--local'],['--local','--lan','192.168.1.90'],['--shared','https://app.preview.footballconductor.com'],['--remote']])
  assert.throws(()=>selectDevMode(bad),/DEV usage/);
});

test('DEV plan always launches local Worker against Cloudflare Preview D1 and strips inherited targets',()=>{
 for(const platform of ['win32','linux']){
  const [backend,frontend]=localDevPlan({platform,execPath:'/node',env:{FC_ADMIN_API_TARGET:'https://production.example.invalid',FC_ADMIN_API_POOL:'dev-preview',FC_DEV_LAN:'1',EXTRA:'retained'}});
  assert.equal(backend.command,platform==='win32'?'npm.cmd':'npm');
  assert.deepEqual(backend.args,['run','dev:shared','--prefix','backend']);
  assert.equal(backend.options.shell,platform==='win32');
  assert.equal(frontend.command,'/node');
  assert.deepEqual(frontend.args,['tools/dev-app-preview.mjs']);
  for(const item of [backend,frontend]){
   assert.equal(item.options.env.FC_ADMIN_API_TARGET,'http://127.0.0.1:8787');
   assert.equal(item.options.env.FC_ADMIN_API_POOL,'');
   assert.equal(item.options.env.FC_DEV_LAN,'');
   assert.equal(item.options.env.FC_DEV_LAN_HOST,'');
   assert.equal(item.options.env.EXTRA,'retained');
   assert.equal(item.options.stdio,'inherit');
  }
 }
});

test('DEV launcher starts both children, stops together and rejects extra CLI flags',()=>{
 const proc=new EventEmitter();const out=[];const spawned=[];
 Object.assign(proc,{argv:['node','tools/dev.mjs'],platform:'linux',execPath:'/node',env:{},stdout:{write:s=>out.push(s)},stderr:{write:s=>out.push(s)},exitCode:0});
 const spawnChild=(command,args,options)=>{
  const child=new EventEmitter();Object.assign(child,{pid:123+spawned.length,killed:false,kill(){this.killed=true;return true;}});
  spawned.push({command,args,options,child});return child;
 };
 const {children}=startLocalDev({proc,spawnChild});
 assert.equal(children.length,2);
 assert.ok(out.join('').includes('http://app.localhost:2000'));
 assert.ok(out.join('').includes('football-conductor-dev'));
 assert.equal(spawned[0].options.env.FC_ADMIN_API_TARGET,'http://127.0.0.1:8787');
 proc.emit('SIGINT');
 assert.ok(children.every(child=>child.killed));
 for(const badFlags of [['--remote'],['--local'],['--shared','https://app.preview.footballconductor.com']]){
  const bad=new EventEmitter();Object.assign(bad,{argv:['node','tools/dev.mjs',...badFlags]});
  assert.throws(()=>startLocalDev({proc:bad,spawnChild}),/DEV usage/);
 }
});

test('explicit LAN opt-in binds only an owned RFC1918 interface and configures loopback Worker LAN origin',()=>{
 const interfaces={wifi:[{address:'192.168.1.90',family:'IPv4',internal:false}]};
 assert.equal(validateLanAddress('192.168.1.90',interfaces),'192.168.1.90');
 for(const address of ['0.0.0.0','127.0.0.1','8.8.8.8','192.168.1.91','192.168.1.090','192.168.1.256','app.192.168.1.90','::1']){
  assert.throws(()=>validateLanAddress(address,interfaces),/LAN address/);
 }
 const [backend,frontend]=localDevPlan({lanAddress:'192.168.1.90',env:{FC_ADMIN_API_TARGET:'https://production.invalid',FC_ADMIN_API_POOL:'dev-preview',FC_DEV_LAN:'1',FC_DEV_LAN_HOST:'10.0.0.2'}});
 assert.deepEqual(backend.args,['run','dev:shared','--prefix','backend','--','--var','PLAYER_LAN_ORIGIN:http://192.168.1.90:2000']);
 for(const spec of [backend,frontend]){
  assert.equal(spec.options.env.FC_ADMIN_API_TARGET,'http://127.0.0.1:8787');
  assert.equal(spec.options.env.FC_ADMIN_API_POOL,'');
 }
 assert.equal(backend.options.env.FC_DEV_LAN,'');
 assert.equal(backend.options.env.FC_DEV_LAN_HOST,'');
 assert.equal(frontend.options.env.FC_DEV_LAN,'1');
 assert.equal(frontend.options.env.FC_DEV_LAN_HOST,'192.168.1.90');
 const out=[],spawned=[];
 const proc=new EventEmitter();
 Object.assign(proc,{argv:['node','tools/dev.mjs','--lan','192.168.1.90'],platform:'linux',execPath:'/node',env:{},stdout:{write:s=>out.push(s)},stderr:{write:s=>out.push(s)},exitCode:0});
 const spawnChild=(command,args,options)=>{
  const child=new EventEmitter();
  Object.assign(child,{pid:300+spawned.length,killed:false,kill(){this.killed=true;return true;}});
  spawned.push({command,args,options,child});
  return child;
 };
 const start=startLocalDev({proc,spawnChild,interfaces:()=>interfaces});
 assert.equal(start.children.length,2);
 assert.deepEqual(spawned[0].args,['run','dev:shared','--prefix','backend','--','--var','PLAYER_LAN_ORIGIN:http://192.168.1.90:2000']);
 assert.equal(spawned[0].options.env.FC_DEV_LAN,'');
 assert.equal(spawned[1].options.env.FC_DEV_LAN_HOST,'192.168.1.90');
 assert.match(out.join(''),/http:\/\/192\.168\.1\.90:2000\/dashboard/);
 proc.emit('SIGINT');
 assert.ok(start.children.every(child=>child.killed));
});

test('#1119: the local site reads player photos from the archive through the local Worker',async()=>{
 const oldTarget=process.env.FC_ADMIN_API_TARGET,oldPool=process.env.FC_ADMIN_API_POOL;
 const photo=readFileSync(new URL('./fixtures/synthetic-portrait.webp',import.meta.url)),asked=[];
 const worker=createServer((req,res)=>{
  asked.push(req.url);
  const found=req.url==='/api/players/44/portrait.webp';
  // 63 answers with something that is not a photo: it must never reach the page.
  const wrong=req.url==='/api/players/63/portrait.webp';
  res.writeHead(found||wrong?200:404,{'Content-Type':found?'image/webp':'application/json'});
  res.end(found?photo:'{}');
 });
 let server;
 try{
  worker.listen(8787,'127.0.0.1');await once(worker,'listening');
  process.env.FC_ADMIN_API_TARGET='http://127.0.0.1:8787';process.env.FC_ADMIN_API_POOL='';
  server=createPreviewServer({subdomains:true,devPreview:true});
  const port=await listen(server),path=id=>'/assets/players/portraits/'+id+'.webp';
  const found=await get(port,path(44),'app.localhost:2000');
  assert.equal(found.status,200);assert.equal(found.headers['content-type'],'image/webp');
  assert.match(found.body,/^RIFF[\s\S]{4}WEBP/);
  const head=await get(port,path(44),'app.localhost:2000','HEAD');
  assert.equal(head.status,200);assert.equal(head.body,'');
  for(const id of ['64','63','01'])assert.equal((await get(port,path(id),'app.localhost:2000')).status,404,id);
  assert.deepEqual(asked,['44','44','64','63'].map(id=>'/api/players/'+id+'/portrait.webp'));
 }finally{
  if(server)await close(server);
  await close(worker);
  if(oldTarget===undefined)delete process.env.FC_ADMIN_API_TARGET;else process.env.FC_ADMIN_API_TARGET=oldTarget;
  if(oldPool===undefined)delete process.env.FC_ADMIN_API_POOL;else process.env.FC_ADMIN_API_POOL=oldPool;
 }
});

test('canonical site/app routing, hard refresh, assets and local API bridge remain isolated',async()=>{
 const oldTarget=process.env.FC_ADMIN_API_TARGET,oldPool=process.env.FC_ADMIN_API_POOL;
 const seen=[];
 const worker=createServer((req,res)=>{
  seen.push({url:req.url,method:req.method,host:req.headers.host});
  res.writeHead(200,{'Content-Type':'application/json'});
  res.end(JSON.stringify({path:req.url,kind:req.url==='/api/world'?'local-world':'local-player'}));
 });
 let server;
 try{
  const workerPort=await listen(worker);
  process.env.FC_ADMIN_API_TARGET='http://127.0.0.1:'+workerPort;
  process.env.FC_ADMIN_API_POOL='';
  server=createPreviewServer({subdomains:true});
  const port=await listen(server);
  const site=await get(port,'/','localhost:2000');
  assert.equal(site.status,200);assert.match(site.body,/http:\/\/app\.localhost:2000\/dashboard/);
  const app=await get(port,'/','app.localhost:2000');
  assert.equal(app.status,200);assert.match(app.body,/id="app-dashboard"/);
  assert.match(app.body,/http:\/\/localhost:2000/);
  for(const path of ['/dashboard','/competitions','/competitions/it-1/standings?season=1','/competitions/int-1/fixtures?season=1','/clubs/it/1/overview','/account/login']){
   const first=await get(port,path,'app.localhost:2000');
   const refresh=await get(port,path,'app.localhost:2000');
   assert.equal(first.status,200,path);
   assert.equal(refresh.status,200,path+' hard refresh');
   assert.equal(first.body,refresh.body,path+' stable response');
   assert.equal(first.headers['cache-control'],'no-store');
  }
  for(const path of ['/assets/app.js','/assets/app.css','/assets/competition-tabs.js','/competitions/_shared/manifest.json']){
   assert.equal((await get(port,path,'app.localhost:2000')).status,200,path);
  }
  // #1119: photos are not files; this Worker is not the photo archive, so every one is missing.
  for(const id of ['44','64','01'])
   assert.equal((await get(port,'/assets/players/portraits/'+id+'.webp','app.localhost:2000')).status,404,id);
  const head=await get(port,'/assets/app.css','app.localhost:2000','HEAD');
  assert.equal(head.status,200);assert.equal(head.body,'');
  const legacy=await get(port,'/competitions/it-1?season=1&view=standings','app.localhost:2000');
  assert.equal(legacy.status,308);assert.equal(legacy.headers.location,'/competitions/it-1/standings?season=1');
  const world=await get(port,'/api/world','app.localhost:2000');
  assert.equal(world.status,200);assert.equal(JSON.parse(world.body).kind,'local-world');
  assert.equal((await get(port,'/api/world','localhost:2000')).status,200);
  assert.equal((await get(port,'/api/account/session','localhost:2000')).status,403);
  assert.equal((await get(port,'/api/account/session','app.localhost:2000')).status,200);
  assert.equal((await get(port,'/api/world?x=1','app.localhost:2000')).status,403);
  assert.equal((await get(port,'/tools/dev.mjs','app.localhost:2000')).status,404);
  assert.equal((await get(port,'/app/dashboard','app.localhost:2000')).status,404);
  assert.equal((await get(port,'/','other.localhost:2000')).status,403);
  assert.ok(seen.some(call=>call.url==='/api/world'));
  assert.ok(seen.every(call=>call.host==='localhost:2000'||call.host==='app.localhost:2000'));
 }finally{
  if(server)await close(server);await close(worker);
  if(oldTarget===undefined)delete process.env.FC_ADMIN_API_TARGET;else process.env.FC_ADMIN_API_TARGET=oldTarget;
  if(oldPool===undefined)delete process.env.FC_ADMIN_API_POOL;else process.env.FC_ADMIN_API_POOL=oldPool;
 }
});
