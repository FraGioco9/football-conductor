import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request} from 'node:http';
import {once} from 'node:events';
import {proxyAdminApi} from '../tools/dev-admin-api-proxy.mjs';
import {DEV_OPERATOR_MAX_BYTES,DEV_OPERATOR_TIMEOUT_MS,DEV_PHOTO_MAX_BYTES} from '../backend/src/dev-operator-wire.mjs';
import {upstreamTimeoutMs} from '../tools/shared-nonproduction-proxy.mjs';
const response=()=>({status:0,body:'',writeHead(status,headers){this.status=status;this.headers=headers},end(body=''){this.body=body}});
const req=(url='/api/world',remoteAddress='127.0.0.1',host='localhost:2000')=>({url,method:'GET',headers:{host},socket:{remoteAddress}});
test('only an exact V2 sporting advance can outlive the default 15-second local proxy timeout',()=>{
 assert.equal(upstreamTimeoutMs('/api/admin/seasons/advance','POST'),120000);
 for(const [path,method] of [
  ['/api/admin/seasons/advance','GET'],['/api/admin/seasons/events/advance','POST'],
  ['/api/admin/seasons/prepare','POST'],['/api/admin/world','GET'],
  ['/api/account/session','GET'],['/api/competitions/IT-1/seasons/1','GET'],
  ['/api/admin/seasons/advance?unexpected=true','POST']
 ])assert.equal(upstreamTimeoutMs(path,method),15000,path+' '+method);
});

test('bridge disabled leaves ordinary preview unchanged and ignores non-API paths',async()=>{
 assert.equal(await proxyAdminApi(req(),response(),{}),false);
 assert.equal(await proxyAdminApi(req('/settings'),response(),{target:'http://127.0.0.1:8787'}),false);
});
test('rejects external destinations, unsafe paths, non-loopback clients and unapproved hosts',async()=>{
 for(const target of ['https://127.0.0.1:8787','http://evil.invalid','http://user:pass@127.0.0.1:8787','http://127.0.0.1:8787/path','http://127.1:8787','http://2130706433:8787']){
  const res=response();await proxyAdminApi(req(),res,{target});assert.equal(res.status,503,target);
 }
 for(const r of [req('/api/world','192.168.1.2'),req('/api/world','127.0.0.1','evil.invalid:2000'),req('/api/admin/../world'),req('/api/admin/%2e%2e/world'),req('/api/world?url=http://evil.invalid')]){
  const res=response();await proxyAdminApi(r,res,{target:'http://127.0.0.1:8787'});assert.equal(res.status,403);
 }
});
test('forwards bounded same-origin API requests, Origin and cookies, without redirects or forwarded source trust',async()=>{
 const upstream=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  assert.equal(req.headers.origin,'http://app.localhost:2000');assert.equal(req.headers.cookie,'fc_player_local=synthetic');
  assert.equal(req.headers['x-forwarded-for'],undefined);
  assert.deepEqual(JSON.parse(body),{email:'synthetic@example.invalid',password:'test-only-password'});
  res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['fc_player_local=synthetic; HttpOnly; SameSite=Strict; Path=/']});res.end('{"ok":true}');
 });upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((req,res)=>proxyAdminApi(req,res,{target:'http://127.0.0.1:'+upstream.address().port}));bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 try{
  const result=await new Promise((resolve,reject)=>{
   const r=request({hostname:'127.0.0.1',port:bridge.address().port,path:'/api/account/login',method:'POST',headers:{Host:'app.localhost:2000',Origin:'http://app.localhost:2000','Content-Type':'application/json',Cookie:'fc_player_local=synthetic','X-Forwarded-For':'evil'}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body,cookie:res.headers['set-cookie']}))});r.on('error',reject);r.end(JSON.stringify({email:'synthetic@example.invalid',password:'test-only-password'}));
  });assert.equal(result.status,200);assert.equal(result.body,'{"ok":true}');assert.match(result.cookie[0],/HttpOnly/);
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))])}
});
test('public sporting bridge permits only canonical GET paths and strips operator credentials',async()=>{
 const upstream=createServer((req,res)=>{
  assert.ok(['/api/competitions/IT-1/seasons/1','/api/calendar/seasons/1/days/13','/api/clubs/IT-1/history','/api/clubs/IT-1/seasons/1/fixtures','/api/clubs/IT-1/kits','/api/clubs/IT-1/roster/stats','/api/clubs/IT-1/roster/stats?season=2','/api/players?offset=0','/api/players?ageMin=20&foot=left&nationality=ITA'].includes(req.url));
  for(const key of ['cookie','x-csrf-token','idempotency-key','origin'])assert.equal(req.headers[key],undefined);
  res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['must-not-cross=1']});res.end(JSON.stringify({data:'x'.repeat(80000)}));
 });upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const bridge=createServer((req,res)=>proxyAdminApi(req,res,{target}));bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 try{
  for(const path of ['/api/clubs/IT-41/kits','/api/clubs/IT-1/kits?club=IT-2','/api/competitions/ZZ-1/seasons/1','/api/competitions/IT-1/seasons/0','/api/competitions/IT-1/seasons/1?url=evil','/api/calendar/seasons/1/days/57','/api/calendar/seasons/0/days/1','/api/clubs/IT-1/seasons/1/overview','/api/clubs/IT-41/seasons/1/overview','/api/clubs/IT-1/seasons/0/overview','/api/clubs/IT-1/seasons/1/overview?unsafe=1','/api/clubs/IT-41/history','/api/clubs/IT-0/history','/api/clubs/IT-1/roster/stats?season=2&extra=1','/api/clubs/IT-1/history?unsafe=1','/api/clubs/IT-1/history/extra','/api/clubs/IT-41/seasons/1/fixtures','/api/clubs/IT-0/seasons/1/fixtures','/api/clubs/IT-01/seasons/1/fixtures','/api/clubs/IT-1/seasons/0/fixtures','/api/clubs/IT-1/seasons/01/fixtures','/api/clubs/IT-1/seasons/9007199254740992/fixtures','/api/clubs/IT-1/seasons/1/fixtures/extra','/api/clubs/IT-1/seasons/1/fixtures?admin=1','/api/clubs/IT-1/seasons/1/fixtures%2Fextra','/api/players/page/0','/api/players/page/1','/api/players/page/1?bad=1','/api/players/page/10000','/api/players?page=0','/api/players?page=-1','/api/players?page=01','/api/players?page=','/api/players?page=10000','/api/players?offset=0&sort=unknown','/api/players?offset=0&page=2','/api/players?view=overview','/api/players?ageMin=40&ageMax=20','/api/players?position=CF','/api/players?nationality=ZZZ','/api/players?foot=left&foot=right','/api/players?nationality=%49TA']){
   const res=response();await proxyAdminApi(req(path),res,{target});assert.equal(res.status,/[?%]/.test(path)?403:404);
  }
  const denied=response();await proxyAdminApi({...req('/api/competitions/IT-1/seasons/1'),method:'POST'},denied,{target});assert.equal(denied.status,405);
  const deniedClub=response();await proxyAdminApi({...req('/api/clubs/IT-1/seasons/1/overview'),method:'POST'},deniedClub,{target});assert.equal(deniedClub.status,404);
  const deniedHistory=response();await proxyAdminApi({...req('/api/clubs/IT-1/history'),method:'POST'},deniedHistory,{target});assert.equal(deniedHistory.status,405);
  const deniedFixtures=response();await proxyAdminApi({...req('/api/clubs/IT-1/seasons/1/fixtures'),method:'POST'},deniedFixtures,{target});assert.equal(deniedFixtures.status,405);
  for(const path of ['/api/competitions/IT-1/seasons/1','/api/calendar/seasons/1/days/13','/api/clubs/IT-1/history','/api/clubs/IT-1/seasons/1/fixtures','/api/clubs/IT-1/kits','/api/clubs/IT-1/roster/stats','/api/clubs/IT-1/roster/stats?season=2','/api/players?offset=0','/api/players?ageMin=20&foot=left&nationality=ITA']){
  const result=await new Promise((resolve,reject)=>{
   const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,headers:{Host:'localhost:2000',Cookie:'operator=private','X-CSRF-Token':'private'}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body,cookie:res.headers['set-cookie']}))});r.on('error',reject);r.end();
  });assert.equal(result.status,200);assert.equal(JSON.parse(result.body).data.length,80000);assert.equal(result.cookie,undefined);
  }
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))])}
});

test('#578 local Player Stats proxy forwards canonical anonymous GET and blocks unsafe variants',async()=>{
 const seen=[];
 const upstream=createServer((r,res)=>{
  seen.push({path:r.url,method:r.method,cookie:r.headers.cookie,origin:r.headers.origin,csrf:r.headers['x-csrf-token']});
  res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['private=secret']});
  res.end('{"playerId":42,"status":"empty","seasons":[]}');
 });upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=(path,method='GET')=>new Promise((resolve,reject)=>{
  const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,
   headers:{Host:'app.localhost:2000',Cookie:'secret=do-not-forward','X-CSRF-Token':'private'}},res=>{
    let body='';res.on('data',v=>body+=v);res.on('end',()=>resolve({status:res.statusCode,body,cookie:res.headers['set-cookie']}));
   });r.on('error',reject);r.end();
 });
 try{
  const good=await send('/api/players/42/stats');
  assert.equal(good.status,200);
  assert.deepEqual(JSON.parse(good.body),{playerId:42,status:'empty',seasons:[]});
  assert.equal(good.cookie,undefined);
  assert.deepEqual(seen,[{path:'/api/players/42/stats',method:'GET',cookie:undefined,origin:undefined,csrf:undefined}]);
  assert.equal((await send('/api/players/42/stats','POST')).status,405);
  for(const path of ['/api/players/0/stats','/api/players/01/stats','/api/players/9007199254740992/stats','/api/players/42/stats/extra'])
   assert.equal((await send(path)).status,404,path);
  for(const path of ['/api/players/42/stats?season=1','/api/players/42/stats%2Fother'])
   assert.equal((await send(path)).status,403,path);
  assert.equal(seen.length,1,'denied requests never reach the Worker');
 }finally{
  bridge.closeAllConnections();upstream.closeAllConnections();
  await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))]);
 }
});

test('#580 Progression bridge allows only canonical anonymous GETs and strips credentials',async()=>{
 const seen=[];
 const upstream=createServer((r,res)=>{
  seen.push({path:r.url,cookie:r.headers.cookie,csrf:r.headers['x-csrf-token']});
  res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':'private=secret'});res.end('{"ok":true}');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=(path,method='GET')=>new Promise((resolve,reject)=>{
  const req=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,headers:{Host:'app.localhost:2000',Cookie:'private=secret','X-CSRF-Token':'secret'}},res=>{
   res.resume();res.on('end',()=>resolve({status:res.statusCode,cookie:res.headers['set-cookie']}));
  });req.on('error',reject);req.end();
 });
 try{
  const path='/api/players/42/progression';
  const allowed=[path,path+'?view=overview',path+'?period=season&season=0',path+'?view=chart&period=all_time',path+'?period=last_24h'];
  for(const p of allowed)assert.deepEqual(await send(p),{status:200,cookie:undefined});
  for(const suffix of ['?attribute=passing','?period=all_time&season=1','?view=overview&period=last_28','?period=season&period=season','?view=%63hart','?period=last_7&','?season=01','?cursor=secret'])assert.equal((await send(path+suffix)).status,403,suffix);
  assert.equal((await send(path,'POST')).status,405);
  assert.equal((await send('/api/players/0/progression')).status,404);
  assert.deepEqual(seen,allowed.map(path=>({path,cookie:undefined,csrf:undefined})));
 }finally{
  bridge.closeAllConnections();upstream.closeAllConnections();
  await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))]);
 }
});

test('LAN opt-in forwards public GETs without credentials, allows player and admin APIs with Origin/cookie, and blocks operator, inbox and non-RFC1918 clients',async()=>{
 const seen=[];
 const upstream=createServer(async(request,res)=>{
  const chunks=[];for await(const chunk of request)chunks.push(chunk);
  seen.push({url:request.url,method:request.method,host:request.headers.host,origin:request.headers.origin,cookie:request.headers.cookie,csrf:request.headers['x-csrf-token'],body:Buffer.concat(chunks).toString('utf8')});
  const isProtected=request.url.startsWith('/api/account/')||request.url.startsWith('/api/admin/')||request.url.endsWith('/training');
  if(!isProtected){
   for(const key of ['cookie','origin','x-csrf-token','idempotency-key'])assert.equal(request.headers[key],undefined,'public LAN read must not forward '+key);
   res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['private=must-not-leak']});res.end('{"ok":true}');
   return;
  }
  res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['fc_player_local=synthetic; HttpOnly; SameSite=Strict; Path=/']});
  res.end('{"ok":true}');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const host='192.168.50.10:2000',remote='192.168.50.22',opts={target,lanEnabled:true,lanHosts:['192.168.50.10']};
 const lanRequest=(path,method='GET',extraHeaders={},payload='')=>({
  ...req(path,remote,host),method,
  headers:{host,cookie:'fc_player_local=synthetic','x-csrf-token':'lan-csrf',...(method==='POST'?{origin:'http://'+host,'content-type':'application/json'}:{}),...extraHeaders},
  async *[Symbol.asyncIterator](){if(payload)yield Buffer.from(payload);}
 });
 try{
  for(const path of ['/api/world','/api/competitions/int-1/seasons/1','/api/calendar/seasons/1/days/13','/api/clubs/IT-1/history','/api/clubs/IT-1/seasons/1/fixtures','/api/clubs/IT-1/kits','/api/clubs/IT-1/roster/stats','/api/clubs/IT-1/roster/stats?season=2','/api/players?offset=0','/api/matches/1/events','/api/matches/1/context?season=1&competition=IT-1']){
   const res=response();await proxyAdminApi(lanRequest(path,'GET',{origin:'http://'+host}),res,opts);
   assert.equal(res.status,200,path);assert.equal(JSON.parse(res.body).ok,true);assert.equal(res.headers['set-cookie'],undefined);
  }
  const loginRes=response();
  await proxyAdminApi(lanRequest('/api/account/login','POST',{},JSON.stringify({email:'lan@example.invalid',password:'synthetic'})),loginRes,opts);
  assert.equal(loginRes.status,200);
  assert.match(loginRes.headers['set-cookie'][0],/^fc_player_local=synthetic; HttpOnly; SameSite=Strict; Path=\/$/);
  const sessionRes=response();
  await proxyAdminApi(lanRequest('/api/account/session','GET'),sessionRes,opts);
  assert.equal(sessionRes.status,200);
  const adminReadRes=response();
  await proxyAdminApi(lanRequest('/api/admin/world','GET'),adminReadRes,opts);
  assert.equal(adminReadRes.status,200);
  const adminWriteRes=response();
  await proxyAdminApi(lanRequest('/api/admin/seasons/prepare','POST',{},'{}'),adminWriteRes,opts);
  assert.equal(adminWriteRes.status,200);
  const trainingRes=response();
  await proxyAdminApi(lanRequest('/api/clubs/IT-1/training','GET'),trainingRes,opts);
  assert.equal(trainingRes.status,200);
  const protectedCalls=seen.filter(call=>call.url.startsWith('/api/account/')||call.url.startsWith('/api/admin/')||call.url.endsWith('/training'));
  assert.equal(protectedCalls.length,5);
  assert.ok(protectedCalls.every(call=>call.host===host&&call.cookie==='fc_player_local=synthetic'));
  assert.equal(protectedCalls[0].origin,'http://'+host);
  assert.equal(protectedCalls[3].csrf,'lan-csrf');
  for(const path of ['/api/dev','/api/dev/inbox','/api/dev/operator','/api/dev/unknown']){
   const res=response();await proxyAdminApi(lanRequest(path,'GET'),res,opts);assert.equal(res.status,403,path);
  }
  for(const [reason,request,options] of [
   ['LAN disabled',lanRequest('/api/world'),{...opts,lanEnabled:false}],
   ['LAN disabled on login',lanRequest('/api/account/login','POST',{},'{}'),{...opts,lanEnabled:false}],
   ['unknown Host', {...lanRequest('/api/world'),headers:{host:'192.168.50.99:2000'}},opts],
   ['leading zero Host', {...lanRequest('/api/account/session'),headers:{host:'192.168.050.10:2000'}},opts],
   ['external client',req('/api/world','8.8.8.8',host),opts],
   ['external client on login',req('/api/account/login','8.8.8.8',host),opts],
   ['wrong port',req('/api/world',remote,'192.168.50.10:2001'),opts],
   ['LAN POST missing Origin',{...lanRequest('/api/account/login','POST',{},'{}'),headers:{host,'content-type':'application/json'}},opts],
   ['LAN POST cross-origin',lanRequest('/api/account/login','POST',{origin:'http://app.localhost:2000'},'{}'),opts],
   ['LAN admin POST cross-origin',lanRequest('/api/admin/seasons/prepare','POST',{origin:'https://evil.invalid'},'{}'),opts],
   ['LAN GET forged Origin',lanRequest('/api/account/session','GET',{origin:'https://evil.invalid'}),opts],
   ['shared Preview pool refuses LAN login',lanRequest('/api/account/login','POST',{},'{}'),{...opts,target:'https://app.preview.footballconductor.com',pool:'dev-preview'}],
   ['context malformed',lanRequest('/api/matches/1/context?season=0&competition=IT-1'),opts],
   ['unsafe query',lanRequest('/api/competitions/int-1/seasons/1?admin=1'),opts],
   ['club query rejected',lanRequest('/api/clubs/IT-1/seasons/1/overview?admin=1'),opts],
   ['history query rejected',lanRequest('/api/clubs/IT-1/history?admin=1'),opts],
   ['fixtures query rejected',lanRequest('/api/clubs/IT-1/seasons/1/fixtures?admin=1'),opts],
   ['players query rejected',lanRequest('/api/players?offset=0&admin=1'),opts]
  ]){
   const res=response();await proxyAdminApi(request,res,options);assert.equal(res.status,403,reason);
  }
  for(const [reason,request] of [
   ['events POST denied',lanRequest('/api/matches/1/events','POST')],
   ['world POST denied',lanRequest('/api/world','POST')],
   ['fixtures POST rejected',lanRequest('/api/clubs/IT-1/seasons/1/fixtures','POST')],
   ['history POST rejected',lanRequest('/api/clubs/IT-1/history','POST')]
  ]){
   const res=response();await proxyAdminApi(request,res,opts);assert.equal(res.status,405,reason);
  }
  const ghost=response();await proxyAdminApi(lanRequest('/api/clubs/IT-1/seasons/1/overview'),ghost,opts);assert.equal(ghost.status,404);
 }finally{upstream.closeAllConnections();await new Promise(r=>upstream.close(r))}
});

test('protected next-season routes enforce exact method and forward only to the fixed Worker',async()=>{
 const seen=[];
 const upstream=createServer(async(req,res)=>{
  seen.push(req.url);assert.equal(req.method,'POST');
  assert.equal(req.headers['x-csrf-token'],'synthetic-csrf');assert.equal(req.headers['idempotency-key'],'synthetic-command');
  let body='';for await(const part of req)body+=part;assert.equal(JSON.parse(body).expectedRevision,70);
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{"ok":true}');
 });upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const bridge=createServer((req,res)=>proxyAdminApi(req,res,{target}));bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 try{
  for(const path of ['/api/admin/seasons/next-approve','/api/admin/seasons/next-prepare']){
   const denied=response();await proxyAdminApi(req(path),denied,{target});assert.equal(denied.status,405);
   const status=await new Promise((resolve,reject)=>{
    const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method:'POST',headers:{Host:'localhost:2000','Content-Type':'application/json','X-CSRF-Token':'synthetic-csrf','Idempotency-Key':'synthetic-command'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode))});r.on('error',reject);r.end(JSON.stringify({expectedRevision:70}));
   });assert.equal(status,200);
  }
  const unknown=response();await proxyAdminApi({...req('/api/admin/seasons/next-prepare-extra'),method:'POST'},unknown,{target});assert.equal(unknown.status,404);
  assert.deepEqual(seen,['/api/admin/seasons/next-approve','/api/admin/seasons/next-prepare']);
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))])}
});

test('Player bridge is app-only and enforces exact routes and methods',async()=>{
 const target='http://127.0.0.1:8787';
 for(const [path,method,host,expected] of [
  ['/api/account/login','POST','localhost:2000',403],
  ['/api/account/login','GET','app.localhost:2000',405],
  ['/api/account/unknown','POST','app.localhost:2000',404],
  ['/api/account/register?next=evil','POST','app.localhost:2000',403]
 ]){
  const result=response();await proxyAdminApi({...req(path,'127.0.0.1',host),method},result,{target});assert.equal(result.status,expected);
 }
});
test('Player bridge preserves validated app host and session cookie for Worker origin checks',async()=>{
 const upstream=createServer(async(req,res)=>{
  assert.equal(req.url,'/api/account/session');assert.equal(req.headers.host,'app.localhost:2000');
  assert.equal(req.headers.cookie,'fc_player_local=synthetic');assert.equal(req.headers['x-forwarded-host'],undefined);
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{"authenticated":true}');
 });upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((req,res)=>proxyAdminApi(req,res,{target:'http://127.0.0.1:'+upstream.address().port}));bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 try{
  const result=await new Promise((resolve,reject)=>{
   const r=request({hostname:'127.0.0.1',port:bridge.address().port,path:'/api/account/session',headers:{Host:'app.localhost:2000',Cookie:'fc_player_local=synthetic','X-Forwarded-Host':'evil.invalid'}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body}))});r.on('error',reject);r.end();
  });assert.equal(result.status,200);assert.equal(JSON.parse(result.body).authenticated,true);
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))]);}
});


test('Admin Players preview/commit/list bridge preserves authorization and accepts bounded full cohorts',async()=>{
 const preview=JSON.stringify({draftId:'synthetic-draft',candidates:[{display_name:'A'.repeat(95000)}],summary:{count:1}});
 const stored=JSON.stringify({count:100,players:[{display_name:'B'.repeat(95000)}]});
 const observed=[];
 const upstream=createServer(async(r,res)=>{
  const chunks=[];for await(const chunk of r)chunks.push(chunk);
  observed.push({path:r.url,method:r.method,body:Buffer.concat(chunks).toString()});
  assert.equal(r.headers.host,'app.localhost:2000');
  assert.equal(r.headers.origin,'http://app.localhost:2000');
  assert.equal(r.headers.cookie,'fc_player_local=synthetic');
  assert.equal(r.headers['x-csrf-token'],'synthetic-csrf');
  res.writeHead(200,{'Content-Type':'application/json'});
  res.end(r.url==='/api/admin/players/preview'?preview:r.url==='/api/admin/players'?stored:'{"count":1,"alreadyCommitted":false}');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target:'http://127.0.0.1:'+upstream.address().port}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=(path,method='GET',payload=null)=>new Promise((resolve,reject)=>{
  const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,
   headers:{Host:'app.localhost:2000',Origin:'http://app.localhost:2000',Cookie:'fc_player_local=synthetic',
    'X-CSRF-Token':'synthetic-csrf','Content-Type':'application/json'}},res=>{
   const parts=[];res.on('data',part=>parts.push(part));
   res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(parts).toString()}));
  });
  r.on('error',reject);r.end(payload===null?undefined:JSON.stringify(payload));
 });
 try{
  for(const path of ['/api/admin/players','/api/admin/players/preview','/api/admin/players/commit']){
   const badMethod=path==='/api/admin/players'?'POST':'GET';
   const denied=response();await proxyAdminApi({...req(path,'127.0.0.1','app.localhost:2000'),method:badMethod},denied,{target:'http://127.0.0.1:'+upstream.address().port});
   assert.equal(denied.status,405,path);
  }
  assert.equal((await send('/api/admin/players/preview','POST',{options:{count:100}})).body,preview);
  assert.equal((await send('/api/admin/players')).body,stored);
  assert.equal((await send('/api/admin/players/commit','POST',{draftId:'synthetic-draft',confirmation:'GENERATE PLAYERS'})).status,200);
  assert.deepEqual(observed.map(r=>[r.path,r.method]),[
   ['/api/admin/players/preview','POST'],['/api/admin/players','GET'],['/api/admin/players/commit','POST']]);
  assert.deepEqual(JSON.parse(observed[0].body),{options:{count:100}});
  assert.equal((await send('/api/admin/players/preview?unsafe=1','POST',{})).status,403);
  assert.equal((await send('/api/admin/players/unknown')).status,404);
  for(const [r,o] of [
   [req('/api/admin/players','192.168.1.30','192.168.1.99:2000'),{target:'http://127.0.0.1:'+upstream.address().port,lanEnabled:true,lanHosts:['192.168.1.10']}],
   [req('/api/admin/players','192.168.1.30','192.168.1.10:2000'),{target:'http://127.0.0.1:'+upstream.address().port,lanEnabled:false,lanHosts:['192.168.1.10']}],
   [req('/api/admin/players','8.8.8.8','192.168.1.10:2000'),{target:'http://127.0.0.1:'+upstream.address().port,lanEnabled:true,lanHosts:['192.168.1.10']}]
  ]){
   const blocked=response();await proxyAdminApi(r,blocked,o);
   assert.equal(blocked.status,403,'Unopted or external LAN access to Admin Players must be denied');
  }
 }finally{
  bridge.closeAllConnections();upstream.closeAllConnections();
  await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))]);
 }
});


test('Players offset query forwards only canonical GET requests and strips all secrets',async()=>{
 const seen=[];
 const upstream=createServer((req,res)=>{
  seen.push({url:req.url,method:req.method,cookie:req.headers.cookie,origin:req.headers.origin,csrf:req.headers['x-csrf-token']});
  res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['secret=must-not-cross']});
  const query=new URL(req.url,'http://localhost').searchParams;
  const page=Number(query.get('offset')||0)/50+1;
  res.end(JSON.stringify({count:51,page,pageSize:50,totalPages:2,players:[]}));
 });upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const bridge=createServer((req,res)=>proxyAdminApi(req,res,{target}));bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=path=>new Promise((resolve,reject)=>{
  const q=request({hostname:'127.0.0.1',port:bridge.address().port,path,headers:{Host:'app.localhost:2000',Cookie:'operator=private','X-CSRF-Token':'private'}},r=>{
   const chunks=[];r.on('data',c=>chunks.push(c));r.on('end',()=>resolve({status:r.statusCode,payload:Buffer.concat(chunks).toString(),cookie:r.headers['set-cookie']}));
  });q.on('error',reject);q.end();
 });
 try{
  for(const path of ['/api/players','/api/players?offset=0','/api/players?offset=50','/api/players?offset=100','/api/players/42']){
   const r=await send(path);
   assert.equal(r.status,200,path);assert.equal(r.cookie,undefined);
   const params=new URL(path,'http://localhost').searchParams;
   const expected=Number(params.get('offset')||0)/50+1;
   assert.equal(JSON.parse(r.payload).page,expected);
  }
  assert.deepEqual(seen.map(x=>x.url),['/api/players','/api/players?offset=0','/api/players?offset=50','/api/players?offset=100','/api/players/42']);
  // URLSearchParams encodes comma lists, UTF-8 names and attribute lists. The shared
  // parser validates these paths; the bridge must not reject valid percent escapes.
  const encoded=[
   '/api/players?offset=0&nationality=ITA%2CENG&nationalityScope=any',
   '/api/players?offset=0&position=ST%2CRW&positionScope=any',
   '/api/players?offset=0&attributes=passing_70_x%2Cvision_x_90',
   '/api/players?offset=0&name=Jo%C3%A3o',
   '/api/players?offset=0&name=Andrea+Rossi',
   '/api/players?offset=0&sort=age&order=desc',
   '/api/players?offset=0&sort=passing&order=asc'
  ];
  for(const path of encoded){
   const response=await send(path);
   assert.equal(response.status,200,path);
   assert.equal(response.cookie,undefined);
  }
  assert.deepEqual(seen.slice(5).map(x=>x.url),encoded,'forward canonical escapes unchanged');
  for(const r of seen){assert.equal(r.method,'GET');assert.equal(r.cookie,undefined);assert.equal(r.origin,undefined);assert.equal(r.csrf,undefined)}
  const before=seen.length;
  for(const path of ['/api/players?offset=1','/api/players?offset=-50','/api/players?offset=50&page=2','/api/players?page=1','/api/players?page=2','/api/players?page=0','/api/players?page=01','/api/players?page=-1','/api/players?page=10000','/api/players?offset=0&page=2','/api/players?offset=0&sort=unknown','/api/players?nationality=ITA%2CITA','/api/players?name=%25','/api/players?name=Andrea%20Rossi','/api/players?attributes=vision_60_x%2cpassing_20_x']){
   const r=await send(path);assert.equal(r.status,403,path);
  }
  for(const invalid of ['/api/players/page/1','/api/players/0','/api/players/01','/api/players/abc','/api/players/42/contract']){
   assert.equal((await send(invalid)).status,404,invalid);
  }
  assert.equal(seen.length,before,'invalid and legacy requests never reach backend');
 }finally{
  bridge.closeAllConnections();upstream.closeAllConnections();
  await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))]);
 }
});

test('Admin preview draft reload forwards a CSRF-protected POST only on the exact loopback route',async()=>{
 const draftId='11111111-1111-4111-8111-111111111111';
 const upstream=createServer(async(request,res)=>{
  assert.equal(request.url,'/api/admin/players/draft');
  assert.equal(request.method,'POST');
  assert.equal(request.headers.host,'app.localhost:2000');
  assert.equal(request.headers.origin,'http://app.localhost:2000');
  assert.equal(request.headers['x-csrf-token'],'test-csrf');
  assert.equal(request.headers.cookie,'fc_player_local=test-session');
  let body='';for await(const part of request)body+=part;
  assert.deepEqual(JSON.parse(body),{draftId});
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{"candidates":[]}');
 });upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const bridge=createServer((request,res)=>proxyAdminApi(request,res,{target}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 try{
  const send=(path,method,body)=>new Promise((resolve,reject)=>{
   const req2=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,
    headers:{Host:'app.localhost:2000',Origin:'http://app.localhost:2000',
     'Content-Type':'application/json','X-CSRF-Token':'test-csrf',Cookie:'fc_player_local=test-session'}},
    res=>{let responseBody='';res.on('data',c=>responseBody+=c);res.on('end',()=>resolve({status:res.statusCode,body:responseBody}))});
   req2.on('error',reject);req2.end(body?JSON.stringify(body):undefined);
  });
  assert.equal((await send('/api/admin/players/draft','GET')).status,405);
  assert.equal((await send('/api/admin/players/draft?draftId='+draftId,'POST',{draftId})).status,403);
  const ok=await send('/api/admin/players/draft','POST',{draftId});
  assert.equal(ok.status,200);assert.deepEqual(JSON.parse(ok.body),{candidates:[]});
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();
  await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))]);}
});

test('Admin Contracts bridge forwards only bounded authenticated list and mutation routes',async()=>{
 const seen=[];
 const upstream=createServer(async(request,res)=>{
  const chunks=[];for await(const chunk of request)chunks.push(chunk);
  const body=Buffer.concat(chunks).toString('utf8');
  seen.push({path:request.url,method:request.method,cookie:request.headers.cookie,origin:request.headers.origin,csrf:request.headers['x-csrf-token'],body});
  res.writeHead(200,{'Content-Type':'application/json'});
  res.end(JSON.stringify({ok:true}));
 });upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((request,res)=>proxyAdminApi(request,res,{target:'http://127.0.0.1:'+upstream.address().port}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=(path,method='GET',body)=>new Promise((resolve,reject)=>{
  const headers={Host:'app.localhost:2000',Cookie:'fc_player_local='+'f'.repeat(64)};
  if(method==='POST'){headers.Origin='http://app.localhost:2000';headers['X-CSRF-Token']='csrf-for-tests';headers['Content-Type']='application/json'}
  const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,headers},response=>{
   let data='';response.on('data',part=>data+=part);response.on('end',()=>resolve({status:response.statusCode,body:data}));
  });r.on('error',reject);r.end(body===undefined?undefined:JSON.stringify(body));
 });
 try{
  assert.equal((await send('/api/admin/contracts?page=1')).status,200);
  assert.equal((await send('/api/admin/contracts?page=9999')).status,200);
  assert.equal((await send('/api/admin/contracts?playerId=23')).status,200);
  assert.equal((await send('/api/admin/contracts?playerId=9007199254740991')).status,200);
  assert.equal((await send('/api/admin/contracts')).status,200);
  assert.equal((await send('/api/admin/contracts','POST',{playerId:23,clubKey:'IT-1'})).status,405);
  for(const path of ['/api/admin/contracts?page=0','/api/admin/contracts?page=01','/api/admin/contracts?page=1&page=2','/api/admin/contracts?playerId=0','/api/admin/contracts?playerId=01','/api/admin/contracts?playerId=99999999999999999','/api/admin/contracts?playerId=9007199254740992','/api/admin/contracts?unused=1','/api/admin/contracts?playerId=%31','/api/admin/contracts?playerId=23#x']){
   assert.equal((await send(path)).status,403,path);
  }
  assert.equal((await send('/api/admin/contracts?page=1','POST',{})).status,403);
  assert.equal((await send('/api/admin/contracts','DELETE')).status,405);
  assert.deepEqual(seen.map(x=>[x.path,x.method]),[
   ['/api/admin/contracts?page=1','GET'],['/api/admin/contracts?page=9999','GET'],
   ['/api/admin/contracts?playerId=23','GET'],['/api/admin/contracts?playerId=9007199254740991','GET'],['/api/admin/contracts','GET']]);
  assert.ok(seen.every(x=>x.cookie==='fc_player_local='+'f'.repeat(64)));
  assert.ok(seen.every(x=>x.csrf===undefined));
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();
  await Promise.all([new Promise(resolve=>bridge.close(resolve)),new Promise(resolve=>upstream.close(resolve))])}
});

test('MATCH-SLOTS: local DEV proxies numeric match IDs and published fixtures, but never unsafe or private calls',async()=>{
 const forwarded=[];
 const upstream=createServer((r,res)=>{
  forwarded.push(r.url);
  assert.equal(r.method,'GET');
  for(const key of ['cookie','origin','x-csrf-token','idempotency-key'])assert.equal(r.headers[key],undefined);
  res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['private=never-forward']});
  res.end(JSON.stringify({matchId:'1',status:'published',fixtures:[]}));
 });upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const server=createServer((r,res)=>proxyAdminApi(r,res,{target}));
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const send=(path,method='GET')=>new Promise((resolve,reject)=>{
  const r=request({hostname:'127.0.0.1',port:server.address().port,path,method,
   headers:{Host:'app.localhost:2000',Cookie:'admin=secret','X-CSRF-Token':'private','Idempotency-Key':'private'}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));
   res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks).toString(),cookie:res.headers['set-cookie']}));
  });r.on('error',reject);r.end();
 });
 try{
  const valid=['/api/matches/seasons/1/competitions/IT-1',
   '/api/matches/seasons/1/competitions/int-2','/api/matches/1','/api/matches/3896','/api/matches/1/stats','/api/matches/1/events','/api/matches/1/context?season=1&competition=IT-1','/api/matches/1/context?competition=int-2&season=2','/api/players/42/matches?season=all&competition=int-1&limit=100'];
  for(const path of valid){
   const result=await send(path);
   assert.equal(result.status,200,path);
   assert.equal(JSON.parse(result.body).status,'published');
   assert.equal(result.cookie,undefined,'anonymous public APIs never pass upstream cookies');
  }
  assert.deepEqual(forwarded,valid);
  const invalid=[
   ['/api/matches/1/events?extra=1',403],['/api/matches/0/events',404],['/api/matches/9007199254740992/events',404],
   ['/api/matches/1/context',404],['/api/matches/1/context?season=1',403],['/api/matches/1/context?season=0&competition=IT-1',403],
   ['/api/matches/1/context?season=1&competition=IT-3',403],['/api/matches/1/context?season=1&season=2&competition=IT-1',403],
   ['/api/matches/1/context?season=1&competition=IT-1&extra=1',403],['/api/matches/1/context?season=%31&competition=IT-1',403],
   ['/api/matches/9007199254740992/context?season=1&competition=IT-1',403],
   ['/api/players/42/matches?limit=101',403],['/api/players/42/matches?season=0',403],['/api/players/42/matches?competition=IT-3',403],
   ['/api/players/42/matches?cursor=',403],['/api/players/42/matches?limit=1&limit=2',403],
   ['/api/matches/0/stats',404],['/api/matches/01/stats',404],['/api/matches/1/stats?x=1',403],['/api/matches/1/stats/extra',404],['/api/matches/0',404],['/api/matches/01',404],
   ['/api/matches/m1_00ba05c95b47e3fa47eae54de51ba23d',404],
   ['/api/matches/9007199254740992',404],
   ['/api/matches/seasons/0/competitions/IT-1',404],
   ['/api/matches/seasons/01/competitions/IT-1',404],
   ['/api/matches/seasons/9007199254740992/competitions/IT-1',404],
   ['/api/matches/seasons/1/competitions/IT-3',404],
   ['/api/matches/seasons/1/competitions/it-1',404],
   ['/api/matches/1?admin=1',403],
   ['/api/matches/seasons/1/competitions/IT-1?admin=1',403],
   ['/api/matches/%31',403],['/api/matches/1%2Fextra',403],
  ];
  for(const [path,expected] of invalid)assert.equal((await send(path)).status,expected,path);
  for(const path of valid)assert.equal((await send(path,'POST')).status,405,path);
  assert.deepEqual(forwarded,valid,'invalid requests and methods must never reach the Worker');
 }finally{
  server.closeAllConnections();upstream.closeAllConnections();
  await Promise.all([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>upstream.close(resolve))]);
 }
});


test('#581 World History local bridge forwards only anonymous canonical GET without credentials',async()=>{
 const seen=[];
 const upstream=createServer((r,res)=>{
  seen.push({path:r.url,method:r.method,cookie:r.headers.cookie,origin:r.headers.origin,csrf:r.headers['x-csrf-token']});
  res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['private=unsafe']});
  res.end(JSON.stringify({schemaVersion:1,providerId:'authoritative-world-history',status:'empty',seasons:[]}));
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=(path,method='GET')=>new Promise((resolve,reject)=>{
  const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,
   headers:{Host:'app.localhost:2000',Cookie:'operator=private','X-CSRF-Token':'private'}},res=>{
    let body='';res.on('data',chunk=>body+=chunk);
    res.on('end',()=>resolve({status:res.statusCode,body,cookie:res.headers['set-cookie']}));
   });r.on('error',reject);r.end();
 });
 try{
  const ok=await send('/api/world/history');
  assert.equal(ok.status,200);assert.equal(JSON.parse(ok.body).status,'empty');
  assert.equal(ok.cookie,undefined);
  assert.deepEqual(seen,[{path:'/api/world/history',method:'GET',cookie:undefined,origin:undefined,csrf:undefined}]);
  assert.equal((await send('/api/world/history','POST')).status,405);
  assert.equal((await send('/api/world/history?season=1')).status,403);
  assert.equal((await send('/api/world/history/extra')).status,404);
  assert.equal((await send('/api/world/history%2F')).status,403);
  assert.equal(seen.length,1,'unsafe and private requests never reach the Worker');
 }finally{
  bridge.closeAllConnections();upstream.closeAllConnections();
  await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))]);
 }
});


test('club licenses proxy forwards only protected canonical reads, account lookups and writes',async()=>{
 const seen=[];
 const upstream=createServer(async(r,res)=>{
  const parts=[];for await(const chunk of r)parts.push(chunk);
  const body=Buffer.concat(parts).toString('utf8');
  seen.push({url:r.url,method:r.method,origin:r.headers.origin,cookie:r.headers.cookie,
   csrf:r.headers['x-csrf-token'],body});
  const payload=r.url==='/api/admin/club-licenses'
   ?{clubs:Array.from({length:320},(_,i)=>({clubKey:'IT-'+(i+1),accountEmail:'x'.repeat(220)})),history:[]}
   :r.url?.includes('/accounts?q=')?{accounts:[{id:'fixture-account',email:'alice@example.invalid'}]}:{ok:true};
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(payload));
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target:'http://127.0.0.1:'+upstream.address().port}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=(path,method='GET')=>new Promise((resolve,reject)=>{
  const headers={Host:'app.localhost:2000',Cookie:'fc_player_local=fixture'};
  if(method==='POST'){headers.Origin='http://app.localhost:2000';headers['Content-Type']='application/json';headers['X-CSRF-Token']='fixture-csrf'}
  const requestBody=method==='POST'?JSON.stringify({clubKey:'IT-1',accountId:'fixture-account',expectedAccountId:null,expectedVersion:0}):undefined;
  const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,headers},res=>{
   const parts=[];res.on('data',x=>parts.push(x));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(parts).toString('utf8')}));
  });r.on('error',reject);r.end(requestBody);
 });
 try{
  const list=await send('/api/admin/club-licenses');
  assert.equal(list.status,200);
  assert.equal(JSON.parse(list.body).clubs.length,320,'320-club payload must fit the protected size cap');
  assert.ok(Buffer.byteLength(list.body)>65536,'assert the test actually covers the raised response size cap');
  for(const q of ['alice%40example.invalid','Fran%C3%A7ois','a%26b','sam%2Bclub']){
   const result=await send('/api/admin/club-licenses/accounts?q='+q);
   assert.equal(result.status,200,q);assert.equal(JSON.parse(result.body).accounts.length,1);
  }
  const write=await send('/api/admin/club-licenses','POST');
  assert.equal(write.status,200);
  assert.equal(seen.length,6);
  assert.ok(seen.every(x=>x.cookie==='fc_player_local=fixture'),'all routes remain protected');
  assert.equal(seen.at(-1).origin,'http://app.localhost:2000');
  assert.equal(seen.at(-1).csrf,'fixture-csrf');
  assert.deepEqual(JSON.parse(seen.at(-1).body),{clubKey:'IT-1',accountId:'fixture-account',expectedAccountId:null,expectedVersion:0});
  for(const bad of [
   '/api/admin/club-licenses?extra=1',
   '/api/admin/club-licenses/accounts?q=a',
   '/api/admin/club-licenses/accounts?q=ab&q=cd',
   '/api/admin/club-licenses/accounts?q=ab%00cd',
   '/api/admin/club-licenses/accounts?q=ab%2fcd',
   '/api/admin/club-licenses/accounts?q=%61bc',
   '/api/admin/club-licenses/accounts?q=ab%zz',
   '/api/admin/club-licenses/accounts?q=ab/../../world'
  ])assert.equal((await send(bad)).status,403,bad);
  assert.equal((await send('/api/admin/club-licenses','PUT')).status,405);
  assert.equal((await send('/api/admin/club-licenses/accounts','POST')).status,405);
  const denied=response();
  await proxyAdminApi(req('/api/admin/club-licenses','192.168.1.50','app.localhost:2000'),denied,
   {target:'http://127.0.0.1:'+upstream.address().port,lanEnabled:true,lanHosts:['192.168.1.50']});
  assert.equal(denied.status,403,'never expose licenses to LAN');
  assert.equal(seen.length,6,'invalid or unauthenticated paths do not reach the Worker');
 }finally{
  bridge.closeAllConnections();upstream.closeAllConnections();
  await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))]);
 }
});

test('#791 operator bridge is unavailable by default, outside the exact loopback DEV target or in LAN/hosted Preview',async()=>{
 const source='a'.repeat(40),target='http://127.0.0.1:8787',path='/api/dev/operator';
 for(const [request,options,expected] of [
  [req(path,'127.0.0.1','app.localhost:2000'),{target,operatorSource:''},404],
  [req(path,'127.0.0.1','app.localhost:2000'),{target,operatorSource:'wrong'},404],
  [req(path,'127.0.0.1','localhost:2000'),{target,operatorSource:source},404],
  [req(path,'127.0.0.1','app.localhost:2000'),{target,operatorSource:'',lanEnabled:true},404],
  [req(path,'192.168.1.20','app.localhost:2000'),{target,operatorSource:source,lanEnabled:true,lanHosts:['192.168.1.10']},403],
  [req(path,'192.168.1.20','192.168.1.10:2000'),{target,operatorSource:source,lanEnabled:true,lanHosts:['192.168.1.10']},403],
  [req(path,'127.0.0.1','192.168.1.10:2000'),{target,operatorSource:source,lanEnabled:true,lanHosts:['192.168.1.10']},403],
  [req(path,'127.0.0.1','app.localhost:2000'),{target:'http://127.0.0.1:8788',operatorSource:source},404],
  [req(path,'127.0.0.1','app.localhost:2000'),{target:'https://preview.football-architect.workers.dev',pool:'dev-preview',operatorSource:source},404],
  [req(path,'192.168.1.20','app.localhost:2000'),{target,operatorSource:source},403]
 ]){
  const res=response();await proxyAdminApi(request,res,options);assert.equal(res.status,expected);
 }
});

test('#830 denomination opt-in proxy allows only explicit canonical anonymous player reads',async()=>{
 const seen=[];
 const upstream=createServer((r,res)=>{
  seen.push({path:r.url,cookie:r.headers.cookie});
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{}');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target:'http://127.0.0.1:'+upstream.address().port}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 try{
  const send=async(path,method='GET')=>{const res=await fetch('http://127.0.0.1:'+bridge.address().port+path,{method,headers:{Cookie:'private=secret'}});await res.text();return res.status};
  const allowed=['/api/players?sort=market_value_cc&offset=0&valueMin=1001','/api/players/42','/api/clubs/IT-1/roster','/api/clubs/IT-1/roster/contracts'];
  for(const path of allowed){assert.equal(await send(path),200);assert.equal(await send(path,'POST'),405)}
  for(const path of ['/api/players?denomination=cc2&sort=market_value_cc&offset=0&valueMin=1001','/api/players/42?denomination=cc2','/api/clubs/IT-1/roster?denomination=cc2','/api/clubs/IT-1/roster/contracts?denomination=cc2','/api/players?denomination=arc2','/api/players/42?denomination=arc2','/api/clubs/IT-1/roster?denomination=arc2','/api/clubs/IT-1/roster/contracts?denomination=arc2','/api/players?sort=market_value_arc','/api/players?denomination=arc1','/api/players?denomination=arc2&denomination=arc2','/api/players/42?denomination=arc2&offset=0','/api/clubs/IT-1/roster/stats?denomination=arc2','/api/clubs/IT-1/roster?denomination=%61rc2','/api/players?denomination=cc2&denomination=arc2','/api/players/42?denomination=cc2&offset=0','/api/clubs/IT-1/roster/stats?denomination=cc2','/api/clubs/IT-1/roster?denomination=%63c2'])assert.equal(await send(path),403);
  assert.deepEqual(seen,allowed.map(path=>({path,cookie:undefined})));
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))])}
});

test('Monitoring bridge forwards only an exact protected GET',async()=>{
 const seen=[];
 const upstream=createServer((req,res)=>{seen.push([req.url,req.method,req.headers.cookie]);res.writeHead(200,{'Content-Type':'application/json'});res.end('{"checkedAt":1770000000}');});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const bridge=createServer((req,res)=>proxyAdminApi(req,res,{target}));bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 try{
  const send=(path,method='GET')=>new Promise((resolve,reject)=>{const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,headers:{Host:'app.localhost:2000',Cookie:'synthetic=session'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode))});r.on('error',reject);r.end();});
  assert.equal(await send('/api/admin/monitoring'),200);
  assert.equal(await send('/api/admin/monitoring','POST'),405);
  assert.equal(await send('/api/admin/monitoring?season=1'),403);
  assert.equal(await send('/api/admin/monitoring-extra'),404);
  assert.deepEqual(seen,[['/api/admin/monitoring','GET','synthetic=session']]);
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))])}
});

// #591: private path never joins the anonymous LAN transport.
test('Admin Matches proxy forwards bounded GET filters only on loopback',async()=>{
 const upstream=createServer((request,res)=>{
  assert.equal(request.method,'GET');assert.ok(request.headers.cookie);
  res.setHeader('content-type','application/json');res.end(JSON.stringify({path:request.url}));
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 try{
  for(const path of ['/api/admin/matches','/api/admin/matches?season=1&competition=IT-1&status=awaiting_participants','/api/admin/matches?status=evidence_unavailable','/api/admin/matches?season=0','/api/admin/matches?season=1&competition=int-2&status=completed']){
   const request={...req(path),headers:{host:'localhost:2000',cookie:'fc_player_local=synthetic'},async *[Symbol.asyncIterator](){}};
   const res=response();await proxyAdminApi(request,res,{target});assert.equal(res.status,200,path);
   assert.equal(JSON.parse(res.body.toString()).path,path);
  }
  for(const path of ['/api/admin/matches?status=%31','/api/admin/matches?debug=1','/api/admin/matches?season=1#x','/api/admin/matches?season=1&season=2','/api/admin/matches?status=all&status=scheduled','/api/admin/matches?season=01','/api/admin/matches?season=9007199254740992','/api/admin/matches?competition=IT-3','/api/admin/matches?status=failed','/api/admin/matches?cursor='+'x'.repeat(181)]){
   const res=response();await proxyAdminApi(req(path),res,{target});assert.equal(res.status,403,path);
  }
  const post=response();await proxyAdminApi({...req('/api/admin/matches'),method:'POST'},post,{target});assert.equal(post.status,405);
  const lanOk=response();await proxyAdminApi({...req('/api/admin/matches','192.168.1.30','192.168.1.10:2000'),headers:{host:'192.168.1.10:2000',cookie:'fc_player_local=synthetic'},async *[Symbol.asyncIterator](){}},lanOk,{target,lanEnabled:true,lanHosts:['192.168.1.10']});assert.equal(lanOk.status,200);
  const lanDenied=response();await proxyAdminApi(req('/api/admin/matches','192.168.1.30','192.168.1.99:2000'),lanDenied,{target,lanEnabled:true,lanHosts:['192.168.1.10']});assert.equal(lanDenied.status,403);
 }finally{upstream.close();await once(upstream,'close')}
});


test('private Inbox bridge forwards only canonical list, detail and read-state paths',async()=>{
 const seen=[];
 const upstream=createServer(async(r,res)=>{
  const chunks=[];for await(const chunk of r)chunks.push(chunk);
  seen.push({url:r.url,method:r.method,cookie:r.headers.cookie,csrf:r.headers['x-csrf-token'],body:Buffer.concat(chunks).toString('utf8')});
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{}');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target:'http://127.0.0.1:'+upstream.address().port}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const id='00000000-0000-4000-8000-000000000001',base='/api/account/inbox';
 const send=(path,method='GET',host='app.localhost:2000')=>new Promise((resolve,reject)=>{
  const headers={Host:host,Cookie:'fc_player_local=fixture'};
  if(method==='POST')Object.assign(headers,{Origin:'http://app.localhost:2000','Content-Type':'application/json','X-CSRF-Token':'fixture-csrf'});
  const q=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,headers},res=>{
   res.resume();res.on('end',()=>resolve({status:res.statusCode,headers:res.headers}));
  });q.on('error',reject);q.end(method==='POST'?'{"read":true}':undefined);
 });
 try{
  for(const path of [base,base+'?filter=unread&limit=25&cursor=1.'+id,base+'/'+id]){
   const result=await send(path);assert.equal(result.status,200);assert.equal(result.headers['cache-control'],'private, no-store, max-age=0');assert.equal(result.headers.vary,'Cookie');
  }
  assert.equal((await send(base+'/'+id+'/read','POST')).status,200);
  assert.equal(seen.length,4);assert.ok(seen.every(x=>x.cookie==='fc_player_local=fixture'));assert.equal(seen.at(-1).csrf,'fixture-csrf');assert.deepEqual(JSON.parse(seen.at(-1).body),{read:true});
  for(const path of [base+'?recipient=other',base+'?filter=all&filter=unread',base+'?limit=51',base+'/'+id+'/read?x=1',base+'/%2e%2e/session']){
   assert.ok([403,404].includes((await send(path)).status),path);
  }
  assert.equal((await send(base,'POST')).status,405);
  assert.equal((await send(base,'GET','localhost:2000')).status,403);
  assert.equal(seen.length,4,'invalid requests never reach upstream');
 }finally{await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))])}
});

test('economy period and filter query envelopes stay protected and bounded',async()=>{
 const seen=[];const upstream=createServer((request,res)=>{seen.push(request.url);res.writeHead(200,{'Content-Type':'application/json'});res.end('{}')});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 try{
  const valid=['/api/admin/economy/summary?view=periods&season=1','/api/admin/economy/summary?season=1000000000','/api/admin/economy/clubs?club=BR-40','/api/admin/economy/ledger?season=1000000000','/api/admin/economy/clubs?country=IT&status=ready','/api/admin/economy/ledger?season=0&day=0&purpose=PAYROLL_AI&from=2026-01-01&to=2026-01-02'];
  for(const path of valid){const res=response();await proxyAdminApi({...req(path),async *[Symbol.asyncIterator](){}},res,{target});assert.equal(res.status,200,path);}
  assert.deepEqual(seen,valid);
  for(const path of ['/api/admin/economy/summary?denomination=cc2','/api/admin/economy/summary?view=periods&season=1&denomination=cc2','/api/admin/economy/clubs?denomination=cc2','/api/admin/economy/ledger?denomination=cc2','/api/admin/economy/reconciliation?denomination=cc2','/api/admin/economy/summary?view=periods','/api/admin/economy/clubs?country=IT&country=BR','/api/admin/economy/ledger?actorId=secret','/api/admin/economy/ledger?day=57','/api/admin/economy/ledger?purpose=%50AYROLL_AI','/api/admin/economy/summary?denomination=cc2&season=1','/api/admin/economy/summary?season=1000000001','/api/admin/economy/ledger?season=1000000001','/api/admin/economy/clubs?club=IT-41','/api/admin/economy/clubs?club=BR-99']){
   const res=response();await proxyAdminApi(req(path),res,{target});assert.equal(res.status,403,path);
  }
  const lanOk=response();await proxyAdminApi({...req(valid[0],'192.168.1.30','192.168.1.10:2000'),async *[Symbol.asyncIterator](){}},lanOk,{target,lanEnabled:true,lanHosts:['192.168.1.10']});assert.equal(lanOk.status,200);
  const lanDenied=response();await proxyAdminApi(req(valid[0],'192.168.1.30','192.168.1.99:2000'),lanDenied,{target,lanEnabled:true,lanHosts:['192.168.1.10']});assert.equal(lanDenied.status,403);
 }finally{upstream.closeAllConnections();await new Promise(r=>upstream.close(r))}
});

test('#675 Season 0 confirmations use the exact protected POST through the local DEV proxy',async()=>{
 const path='/api/admin/seasons/season-zero/confirm',seen=[];
 const upstream=createServer(async(r,res)=>{
  const chunks=[];for await(const chunk of r)chunks.push(chunk);
  seen.push({path:r.url,method:r.method,headers:r.headers,body:Buffer.concat(chunks).toString('utf8')});
  const allowed=r.headers.cookie==='fc_player_local=fixture'&&r.headers['x-csrf-token']==='fixture-csrf';
  res.writeHead(allowed?200:401,{'Content-Type':'application/json'});
  res.end(allowed?'{"world":{"seasonNumber":0,"phase":"unstarted","day":0}}':'{"error":{"code":"unauthorized"}}');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const target='http://127.0.0.1:'+upstream.address().port;
 const options={target,pool:'',lanEnabled:false};
 const bodyFor=(scope,expectedRevision)=>JSON.stringify({scope,expectedGeneration:'fixture-generation',expectedRevision,snapshotHash:'a'.repeat(64)});
 const post=(body,headers={},url=path)=>({...req(url,'127.0.0.1','app.localhost:2000'),method:'POST',
  headers:{host:'app.localhost:2000',origin:'http://app.localhost:2000','content-type':'application/json',...headers},
  async *[Symbol.asyncIterator](){yield Buffer.from(body)}});
 const credentials={cookie:'fc_player_local=fixture','x-csrf-token':'fixture-csrf','idempotency-key':'fixture-confirmation','x-forwarded-for':'untrusted'};
 try{
  for(const [scope,revision] of [['domestic',0],['international',1]]){
   const body=bodyFor(scope,revision),res=response();
   await proxyAdminApi(post(body,credentials),res,options);
   assert.equal(res.status,200,scope);
   assert.deepEqual(JSON.parse(res.body.toString()),{world:{seasonNumber:0,phase:'unstarted',day:0}});
   const forwarded=seen.at(-1);
   assert.equal(forwarded.path,path);assert.equal(forwarded.method,'POST');
   assert.equal(forwarded.body,body);
   for(const name of ['origin','content-type','cookie','x-csrf-token','idempotency-key'])
    assert.equal(forwarded.headers[name],post(body,credentials).headers[name],name);
   assert.equal(forwarded.headers['x-forwarded-for'],undefined);
  }
  const denied=response();
  await proxyAdminApi(post(bodyFor('domestic',0)),denied,options);
  assert.equal(denied.status,401,'the Worker authentication rejection is not masked');
  assert.equal(seen.length,3);
  for(const [request,status] of [
   [req(path),405],[{...req(path),method:'PUT'},405],
   [post('{}',credentials,path+'/'),404],[post('{}',credentials,path+'/extra'),404],
   [post('{}',credentials,path+'?scope=domestic'),403],
   [post('{}',credentials,path.replace('confirm','%63onfirm')),403],
   [{...post('{}',credentials),socket:{remoteAddress:'192.168.1.30'},headers:{...post('{}',credentials).headers,host:'192.168.1.10:2000'}},403],
   [post('x'.repeat(4097),credentials),413]
  ]){
   const res=response();await proxyAdminApi(request,res,{...options,lanEnabled:true,lanHosts:['192.168.1.10']});
   assert.equal(res.status,status,request.method+' '+request.url);
  }
  assert.equal(seen.length,3,'rejected methods, paths, LAN and oversized bodies never reach the Worker');
 }finally{upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve))}
});

// API-CLEANUP-01 A02: retired paths must not be forwarded, even with credentials.
test('retired Admin routes and duplicate World read are not proxied',async()=>{
 const paths=['/api/admin/login','/api/admin/logout','/api/admin/seasons/calendar','/api/admin/seasons/start','/api/account/admin/world','/api/admin/seasons/history'];
 for(const path of paths)for(const method of ['GET','POST']){
  const res=response();
  await proxyAdminApi({...req(path,'127.0.0.1','app.localhost:2000'),method},res,{target:'http://127.0.0.1:8787'});
  assert.equal(res.status,404,path+' '+method);
 }
});

test('retired singular Player namespace is not routed by the DEV bridge',async()=>{
 for(const path of ['/api/player/login','/api/player/session','/api/player/admin/world','/api/player/account/profile','/api/player/inbox']){
  for(const method of ['GET','POST']){
   const res=response();
   const handled=await proxyAdminApi({...req(path,'127.0.0.1','app.localhost:2000'),method},res,{target:'http://127.0.0.1:8787'});
   assert.equal(handled,false,path+' '+method);
   assert.equal(res.status,0);
  }
 }
});

// A03.2: old infrastructure URLs must never be forwarded; the remote handshake is not a local browser API.
test('retired DEV endpoints are not forwarded and handshake stays upstream-only',async()=>{
 const options={target:'http://127.0.0.1:8787',operatorSource:'a'.repeat(40)};
 for(const path of ['/api/environment','/api/local-dev/inbox']){
  const res=response();
  assert.equal(await proxyAdminApi(req(path,'127.0.0.1','app.localhost:2000'),res,options),false,path);
 }
 for(const path of ['/api/admin/dev-operator','/api/dev/environment']){
  const res=response();
  await proxyAdminApi(req(path,'127.0.0.1','app.localhost:2000'),res,options);
  assert.equal(res.status,404,path);
 }
});

test('private Club Roles local routes forward only exact methods and same-origin requests',async()=>{
 const base='/api/account/club-roles',id='12345678-1234-4234-8234-123456789abc';
 const valid=[[base,'GET'],[base+'/activity','POST'],[base+'/invitations','POST'],[base+'/invitations/'+id,'GET'],...['accept','decline','cancel'].map(x=>[base+'/invitations/'+id+'/'+x,'POST']),...['disable-renewal','resign','dismiss'].map(x=>[base+'/contracts/'+id+'/'+x,'POST'])];
 const seen=[];
 const upstream=createServer(async(r,res)=>{
  let body='';for await(const chunk of r)body+=chunk;
  seen.push([r.url,r.method]);
  assert.equal(r.headers.cookie,'fc_player_local=synthetic');
  assert.equal(r.headers.origin,'http://app.localhost:2000');
  assert.equal(r.headers['x-csrf-token'],'csrf-test');
  assert.equal(r.headers['idempotency-key'],'idempotency-test');
  assert.equal(r.headers['x-forwarded-for'],undefined);
  assert.equal(body,r.method==='POST'?'{}':'');
  res.writeHead(403,{'Content-Type':'application/json'});res.end('{"error":{"code":"permission_denied"}}');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const opts={target:'http://127.0.0.1:'+upstream.address().port,lanEnabled:true,lanHosts:['192.168.1.10']};
 const make=(path,method,remote='127.0.0.1',host='app.localhost:2000',origin='http://app.localhost:2000',body=method==='POST'?'{}':'')=>({...req(path,remote,host),method,headers:{host,origin,cookie:'fc_player_local=synthetic','content-type':'application/json','x-csrf-token':'csrf-test','idempotency-key':'idempotency-test','x-forwarded-for':'untrusted'},async *[Symbol.asyncIterator](){if(body)yield Buffer.from(body)}});
 try{
  for(const [path,method] of valid){
   const res=response();await proxyAdminApi(make(path,method),res,opts);
   assert.equal(res.status,403,path);assert.equal(JSON.parse(res.body).error.code,'permission_denied');assert.equal(res.headers['Cache-Control'],'private, no-store, max-age=0');
   const wrong=response();await proxyAdminApi(make(path,method==='GET'?'POST':'GET'),wrong,opts);assert.equal(wrong.status,405,path);
   const lan=response();await proxyAdminApi(make(path,method,'192.168.1.20','192.168.1.10:2000'),lan,opts);assert.equal(lan.status,403,path);
  }
  for(const [r,status] of [[make(base+'/invitations/bad','GET'),404],[make(base+'/invitations/'+id+'?extra=1','GET'),403],[make(base+'/contracts/'+id+'/unknown','POST'),404],[make(base+'/activity','POST','127.0.0.1','app.localhost:2000','https://evil.invalid'),403],[make(base,'GET','127.0.0.1','localhost:2000'),403],[make(base+'/invitations','POST','127.0.0.1','app.localhost:2000','http://app.localhost:2000','x'.repeat(4097)),413]]){
   const res=response();await proxyAdminApi(r,res,opts);assert.equal(res.status,status,r.url);
  }
  assert.deepEqual(seen,valid,'only exact protected requests reach Worker; upstream permission errors are preserved');
 }finally{upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve))}
});

test('retired Admin archive history query cannot reach local DEV upstream',async()=>{
 for(const method of ['GET','POST'])for(const query of ['?season=1','?season=0','?season=1&season=2']){
  const r=response();await proxyAdminApi({...req('/api/admin/seasons/history'+query,'127.0.0.1','app.localhost:2000'),method},r,{target:'http://127.0.0.1:8787'});
  assert.equal(r.status,403);
 }
});

test('local proxy accepts exact response caps and rejects a single excess byte without a partial success',async()=>{
 const cases=[
  ['/api/world','GET',524288],
  ['/api/account/session','GET',65536],
  ['/api/admin/club-licenses','GET',262144],
  ['/api/admin/players','GET',2097152]
 ];
 let size=0;
 const upstream=createServer((r,res)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end('{"data":"'+'x'.repeat(size-11)+'"}')});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target:'http://127.0.0.1:'+upstream.address().port,pool:''}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=(path,method)=>new Promise((resolve,reject)=>{
  const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,headers:{Host:'app.localhost:2000'}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks)}));
  });r.on('error',reject);r.end();
 });
 try{
  for(const [path,method,cap] of cases){
   size=cap;const accepted=await send(path,method);assert.equal(accepted.status,200,path);assert.equal(accepted.body.length,cap,path);
   size=cap+1;const denied=await send(path,method);assert.equal(denied.status,503,path);assert.deepEqual(JSON.parse(denied.body),{error:{code:'admin_unavailable'}});
  }
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))])}
});

test('isolated operator rejects oversized body, unexpected query and method before contacting fixed upstream',async()=>{
 const source='a'.repeat(40),path='/api/dev/operator';
 const options={target:'http://127.0.0.1:8787',pool:'',lanEnabled:false,operatorSource:source};
 assert.equal(DEV_OPERATOR_MAX_BYTES,8388608);
 assert.equal(DEV_OPERATOR_TIMEOUT_MS,300000);
 const make=(url,method,chunks)=>({...req(url,'127.0.0.1','app.localhost:2000'),method,async *[Symbol.asyncIterator](){for(const chunk of chunks)yield chunk}});
 const oversized=response();
 await proxyAdminApi(make(path,'POST',[Buffer.alloc(DEV_OPERATOR_MAX_BYTES),Buffer.alloc(1)]),oversized,options);
 assert.equal(oversized.status,413);assert.deepEqual(JSON.parse(oversized.body),{error:{code:'request_too_large'}});
 const wrong=response();await proxyAdminApi(make(path,'DELETE',[]),wrong,options);assert.equal(wrong.status,405);
 const query=response();await proxyAdminApi(make(path+'?extra=1','GET',[]),query,options);assert.equal(query.status,403);
 const ordinary=response();
 await proxyAdminApi(make('/api/account/profile','POST',[Buffer.alloc(4097)]),ordinary,options);
 assert.equal(ordinary.status,413);
});

test('isolated operator still answers on this PC while LAN is enabled',async()=>{
 const calls=[];
 const upstream=createServer((r,res)=>{calls.push(r.headers.host);res.writeHead(200,{'Content-Type':'application/json'});res.end('{}')});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 try{
  const res=response();
  await proxyAdminApi({...req('/api/dev/operator','127.0.0.1','app.localhost:2000'),async *[Symbol.asyncIterator](){}},res,
   {target:'http://127.0.0.1:8787',pool:'',lanEnabled:true,lanHosts:['192.168.1.10'],operatorSource:'a'.repeat(40),
    requestUpstream:(options,callback)=>request({...options,port:upstream.address().port},callback)});
  assert.equal(res.status,200);assert.deepEqual(calls,['app.localhost:2000']);
 }finally{upstream.closeAllConnections();await new Promise(r=>upstream.close(r))}
});

test('isolated operator success accepts the exact 8 MiB response and rejects one excess byte',async()=>{
 const cap=DEV_OPERATOR_MAX_BYTES,source='a'.repeat(40),path='/api/dev/operator';
 let size=cap;const calls=[];
 // An ephemeral fake upstream, never the running Worker or port 8787.
 const upstream=createServer((r,res)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end('{"data":"'+'x'.repeat(size-11)+'"}')});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const requestUpstream=(options,callback)=>{
  calls.push({hostname:options.hostname,port:options.port,path:options.path,method:options.method,timeout:options.timeout});
  // Assert the production-selected target before redirecting only the test transport.
  assert.equal(options.hostname,'127.0.0.1');assert.equal(String(options.port),'8787');
  assert.equal(options.path,path);assert.equal(options.timeout,DEV_OPERATOR_TIMEOUT_MS);
  return request({...options,port:upstream.address().port},callback);
 };
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target:'http://127.0.0.1:8787',pool:'',lanEnabled:false,operatorSource:source,requestUpstream}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=()=>new Promise((resolve,reject)=>{
  const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method:'GET',headers:{Host:'app.localhost:2000'}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks)}));
  });r.on('error',reject);r.end();
 });
 try{
  const accepted=await send();assert.equal(accepted.status,200);assert.equal(accepted.body.length,cap);
  assert.equal(JSON.parse(accepted.body).data.length,cap-11);
  size=cap+1;const denied=await send();assert.equal(denied.status,503);assert.deepEqual(JSON.parse(denied.body),{error:{code:'admin_unavailable'}});
  assert.equal(calls.length,2);
  assert.ok(calls.every(call=>call.method==='GET'));
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))])}
});


test('#1007 local proxy preserves valid denomination headers only on detail reads',async()=>{
 let headers={};
 const upstream=createServer((req,res)=>{res.writeHead(200,headers);res.end('{}')});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((req,res)=>proxyAdminApi(req,res,{target:'http://127.0.0.1:'+upstream.address().port}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 try{
  for(const [values,canonical,legacy] of [
  [{},false,false],
  [{'x-fc-cc-denomination':'cc-denomination-v2'},true,false],
  [{'x-fa-cc-denomination':'cc-denomination-v2'},false,false],
  [{'x-fc-cc-denomination':'cc-denomination-v2','x-fa-cc-denomination':'cc-denomination-v2'},false,false],
  [{'x-fc-cc-denomination':'bad','x-fa-cc-denomination':'cc-denomination-v2'},false,false],
  [{'x-fc-cc-denomination':'cc-denomination-v2','x-fa-cc-denomination':'bad'},false,false],
  [{'x-fc-cc-denomination':'cc-denomination-v2, cc-denomination-v2'},false,false],
  [{'x-fc-cc-denomination':'cc-denomination-v2','x-future-cc-denomination':'cc-denomination-v2'},false,false],
  [{'x-fc-cc-denomination':'cc-denomination-v2','x-unrelated':'value'},true,false],
 ]){
   headers=values;
   for(const path of ['/api/players/42','/api/players/42/stats']){
    const res=await fetch('http://127.0.0.1:'+bridge.address().port+path);await res.text();
    assert.equal(res.status,200,path);
    assert.equal(res.headers.get('X-FC-CC-Denomination'),canonical&&path.endsWith('/42')?'cc-denomination-v2':null);
    assert.equal(res.headers.get('X-FA-CC-Denomination'),legacy&&path.endsWith('/42')?'cc-denomination-v2':null);
   }
  }
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))])}
});

test('RF03 local replay negotiation is exact-route only, preserves invalid or absent values and upstream errors',async()=>{
 const header='x-fc-player-replay-version',seen=[];let freeze=false;
 const upstream=createServer(async(r,res)=>{
  const chunks=[];for await(const chunk of r)chunks.push(chunk);
  seen.push({path:r.url,method:r.method,version:r.headers[header],csrf:r.headers['x-csrf-token'],cookie:r.headers.cookie,body:Buffer.concat(chunks).toString()});
  const replay=r.method==='POST'&&['/api/admin/players/preview','/api/admin/players/draft'].includes(r.url);
  res.writeHead(replay?(freeze?503:409):200,{'Content-Type':'application/json'});
  res.end(replay?(freeze?'{"error":{"code":"players_replay_temporarily_unavailable"}}':'{"error":{"code":"players_replay_upgrade_required"}}'):'{}');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const bridge=createServer((r,res)=>proxyAdminApi(r,res,{target:'http://127.0.0.1:'+upstream.address().port}));
 bridge.listen(0,'127.0.0.1');await once(bridge,'listening');
 const send=(path,method,value)=>new Promise((resolve,reject)=>{
  const headers={Host:'app.localhost:2000',Origin:'http://app.localhost:2000',Cookie:'fc_player_local=synthetic','X-CSRF-Token':'synthetic-csrf','Content-Type':'application/json'};
  if(value!==undefined)headers[header]=value;
  const r=request({hostname:'127.0.0.1',port:bridge.address().port,path,method,headers},res=>{
   const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));
  });r.on('error',reject);r.end(method==='POST'?'{}':undefined);
 });
 try{
  for(const path of ['/api/admin/players/preview','/api/admin/players/draft'])for(const value of [undefined,'1','','01','1.0','+1','0','2','text',['1','1'],'1, 2']){
   const result=await send(path,'POST',value);
   assert.equal(result.status,409);
   assert.deepEqual(JSON.parse(result.body),{error:{code:'players_replay_upgrade_required'}});
   assert.match(result.headers['cache-control'],/private, no-store/);
   assert.deepEqual(seen.at(-1),{path,method:'POST',version:Array.isArray(value)?value.join(', '):value,csrf:'synthetic-csrf',cookie:'fc_player_local=synthetic',body:'{}'});
  }
  for(const [path,method] of [['/api/admin/players/commit','POST'],['/api/admin/session','GET'],['/api/world','GET']]){
   const result=await send(path,method,'1');assert.equal(result.status,200);assert.equal(seen.at(-1).version,undefined);
  }
  const count=seen.length;
  assert.equal((await send('/api/admin/players/draft?unsafe=1','POST','1')).status,403);
  assert.equal((await send('/api/admin/players/preview','GET','1')).status,405);
  assert.equal(seen.length,count);
  console.log('RF03_LOCAL_PROXY PASS');
  freeze=true;
  const frozen=await send('/api/admin/players/preview','POST','1');
  assert.equal(frozen.status,503);assert.deepEqual(JSON.parse(frozen.body),{error:{code:'players_replay_temporarily_unavailable'}});
  assert.match(frozen.headers['cache-control'],/private, no-store/);
  assert.equal(seen.length,count+1);assert.equal(seen.at(-1).version,'1');
  console.log('RF04_LOCAL_FREEZE_TRANSPORT PASS');
 }finally{bridge.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>bridge.close(r)),new Promise(r=>upstream.close(r))]);}
});

test('DEV match-player snapshot uses only the fixed loopback Worker, GET and no credentials',async()=>{
 const path='/api/dev/match-players',target='http://127.0.0.1:8787';
 const calls=[];
 const upstream=createServer((r,res)=>{calls.push({path:r.url,method:r.method,host:r.headers.host,cookie:r.headers.cookie});
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{"source":"dev-database","slots":{}}')});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const requestUpstream=(options,callback)=>{
  assert.equal(options.hostname,'127.0.0.1');assert.equal(String(options.port),'8787');
  return request({...options,port:upstream.address().port},callback);
 };
 const make=(url=path,method='GET',host='app.localhost:2000',remote='127.0.0.1')=>({
  ...req(url,remote,host),method,headers:{host,cookie:'ignore-me'},async *[Symbol.asyncIterator](){}
 });
 try{
  const valid=response();await proxyAdminApi(make(),valid,{target,requestUpstream});
  assert.equal(valid.status,200);assert.deepEqual(calls,[{path,method:'GET',host:'app.localhost:2000',cookie:undefined}]);
  for(const [request,opts] of [[make(path,'POST'),{target}],[make(path,'GET','localhost:2000'),{target}],
   [make(path,'GET','192.168.1.3:2000','192.168.1.3'),{target,lanEnabled:true}],
   [make(path+'?x=1'),{target}],[make(),{target,pool:'dev-preview'}]]){
   const denied=response();await proxyAdminApi(request,denied,{...opts,requestUpstream});
   assert.ok(denied.status>=400);
  }
  assert.equal(calls.length,1);
  const lan={target,lanEnabled:true,lanHosts:['192.168.1.3'],requestUpstream};
  const phone=response();await proxyAdminApi(make(path,'GET','192.168.1.3:2000','192.168.1.7'),phone,lan);
  assert.equal(phone.status,200);assert.deepEqual(calls.pop(),{path,method:'GET',host:'192.168.1.3:2000',cookie:undefined});
  const write=response();await proxyAdminApi(make(path,'POST','192.168.1.3:2000','192.168.1.7'),write,lan);
  assert.ok(write.status>=400);assert.equal(calls.length,1);
 }finally{upstream.closeAllConnections();await new Promise(r=>upstream.close(r))}
});

test('Kit Editor and Photo Review APIs work from an opted-in LAN device with its own session, Origin and CSRF',async()=>{
 const target='http://127.0.0.1:8787',host='192.168.1.3:2000',calls=[];
 const upstream=createServer((r,res)=>{calls.push({call:r.method+' '+r.url,host:r.headers.host,cookie:r.headers.cookie,origin:r.headers.origin,csrf:r.headers['x-csrf-token']});r.resume();
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{}')});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const requestUpstream=(options,callback)=>request({...options,port:upstream.address().port},callback);
 const make=(url,method='GET',headers={},remote='192.168.1.7')=>({...req(url,remote,host),method,
  headers:{host,cookie:'fc_player_local=synthetic',...headers},async *[Symbol.asyncIterator](){if(method==='POST')yield Buffer.from('{}')}});
 const write={origin:'http://'+host,'content-type':'application/json','x-csrf-token':'lan-csrf'};
 const lan={target,lanEnabled:true,lanHosts:['192.168.1.3'],requestUpstream};
 try{
  for(const path of ['/api/dev/club-kits','/api/dev/player-photo']){
   const read=response();await proxyAdminApi(make(path),read,lan);assert.equal(read.status,200,path);
   assert.deepEqual(calls.pop(),{call:'GET '+path,host,cookie:'fc_player_local=synthetic',origin:undefined,csrf:undefined});
   const saved=response();await proxyAdminApi(make(path,'POST',write),saved,lan);assert.equal(saved.status,200,path);
   assert.deepEqual(calls.pop(),{call:'POST '+path,host,cookie:'fc_player_local=synthetic',origin:'http://'+host,csrf:'lan-csrf'});
   for(const [reason,incoming,options] of [
    ['missing Origin',make(path,'POST',{...write,origin:undefined}),lan],
    ['foreign Origin',make(path,'POST',{...write,origin:'http://evil.example'}),lan],
    ['LAN disabled',make(path),{...lan,lanEnabled:false}],
    ['host not selected',make(path),{...lan,lanHosts:['192.168.1.4']}],
    ['public client',make(path,'GET',{},'8.8.8.8'),lan],
    ['shared mode',make(path),{...lan,target:'https://app.preview.footballconductor.com',pool:'dev-preview'}]]){
    const denied=response();await proxyAdminApi(incoming,denied,options);assert.ok(denied.status>=400,path+' '+reason);
   }
   assert.equal(calls.length,0,path);
  }
 }finally{upstream.closeAllConnections();await new Promise(r=>upstream.close(r))}
});

test('Kit Editor API refuses unknown hosts, queries and methods, with or without LAN',async()=>{
 const path='/api/dev/club-kits',target='http://127.0.0.1:8787',calls=[];
 const upstream=createServer((r,res)=>{calls.push(r.method+' '+r.url);r.resume();
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{}')});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const requestUpstream=(options,callback)=>request({...options,port:upstream.address().port},callback);
 const make=(url=path,method='GET',host='app.localhost:2000',remote='127.0.0.1')=>({
  ...req(url,remote,host),method,headers:{host},async *[Symbol.asyncIterator](){}
 });
 try{
  for(const url of [path,path+'?club=IT-1',path+'?club=ENG-40']){
   const valid=response();await proxyAdminApi(make(url),valid,{target,requestUpstream});assert.equal(valid.status,200,url);
  }
  const lanLoopback=response();await proxyAdminApi(make(),lanLoopback,{target,lanEnabled:true,requestUpstream});assert.equal(lanLoopback.status,200);
  assert.deepEqual(calls,['GET '+path,'GET '+path+'?club=IT-1','GET '+path+'?club=ENG-40','GET '+path]);
  for(const [incoming,options] of [[make(path+'?club=IT-41'),{target}],[make(path+'?club=IT-1&x=1'),{target}],
   [make(path+'?club=IT-1','POST'),{target}],[make(path,'PUT'),{target}],[make(path,'GET','localhost:2000'),{target}],
   [make(path,'GET','192.168.1.3:2000','192.168.1.3'),{target,lanEnabled:true}],[make(path,'POST','192.168.1.3:2000','192.168.1.3'),{target,lanEnabled:true}],
   [make(),{target:'https://example.invalid'}],[make(),{target,pool:'dev-preview'}]]){
   const denied=response();await proxyAdminApi(incoming,denied,{...options,requestUpstream});assert.ok(denied.status>=400,incoming.url);
  }
  assert.equal(calls.length,4);
 }finally{upstream.closeAllConnections();await new Promise(r=>upstream.close(r))}
});

test('Photo Review API reads the queue, saves one approval and refuses unknown hosts, in local and approved shared mode',async()=>{
 const path='/api/dev/player-photo',target='http://127.0.0.1:8787',calls=[];
 const upstream=createServer((r,res)=>{calls.push(r.method+' '+r.url);r.resume();
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{}')});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const requestUpstream=(options,callback)=>request({...options,port:upstream.address().port},callback);
 const make=(url=path,method='GET',host='app.localhost:2000',remote='127.0.0.1')=>({
  ...req(url,remote,host),method,headers:{host},async *[Symbol.asyncIterator](){}
 });
 try{
  for(const options of [{target},{target,lanEnabled:true}]){
   const valid=response();await proxyAdminApi(make(),valid,{...options,requestUpstream});assert.equal(valid.status,200);
  }
  assert.deepEqual(calls,['GET '+path,'GET '+path]);
  const one=path+'?sha256='+'a'.repeat(64),opened=response();await proxyAdminApi(make(one),opened,{target,requestUpstream});
  assert.equal(opened.status,200);assert.equal(calls.pop(),'GET '+one);
  const approval=size=>({...make(path,'POST'),async *[Symbol.asyncIterator](){yield Buffer.alloc(size,32)}});
  const saved=response();await proxyAdminApi(approval(DEV_PHOTO_MAX_BYTES),saved,{target,requestUpstream});
  assert.equal(saved.status,200);assert.equal(calls.pop(),'POST '+path);
  const large=response();await proxyAdminApi(approval(DEV_PHOTO_MAX_BYTES+1),large,{target,requestUpstream});assert.equal(large.status,413);
  for(const [incoming,options] of [[make(path+'?player=1'),{target}],[make(path+'?sha256=a'),{target}],[make(one+'&player=1'),{target}],[make(one,'POST'),{target}],[make(path,'DELETE'),{target}],
   [make(path,'POST','192.168.1.3:2000','192.168.1.3'),{target,lanEnabled:true}],
   [make(path,'GET','localhost:2000'),{target}],[make(path,'GET','192.168.1.3:2000','192.168.1.3'),{target,lanEnabled:true}],
   [make(),{target:'https://example.invalid'}],[make(),{target,pool:'dev-preview'}]]){
   const denied=response();await proxyAdminApi(incoming,denied,{...options,requestUpstream});assert.ok(denied.status>=400,incoming.method+' '+incoming.url);
  }
  assert.equal(calls.length,2);
 }finally{upstream.closeAllConnections();await new Promise(r=>upstream.close(r))}
});
