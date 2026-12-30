import test from 'node:test';
import assert from 'node:assert/strict';
import {proxyAdminApi} from '../tools/dev-admin-api-proxy.mjs';
import {readSharedPublicPortrait} from '../tools/shared-nonproduction-proxy.mjs';
import {ADMIN_ROUTE_METHODS,ACCOUNT_ROUTE_METHODS,API_ROUTE_INVENTORY,DEV_ROUTE_EXCEPTIONS} from '../backend/src/api-route-inventory.mjs';
const origin='https://preview.example.invalid',token='a'.repeat(64);
const response=()=>({status:0,writeHead(status,headers){this.status=status;this.headers=headers},end(body=''){this.body=body}});
const req=({path='/api/account/session',method='GET',headers={},body=''}={})=>({url:path,method,headers:{host:'app.localhost:2000',...headers},socket:{remoteAddress:'127.0.0.1'},async *[Symbol.asyncIterator](){if(body)yield Buffer.from(body)}});
const context=()=>({status:200,headers:{'content-type':'application/json'},body:Buffer.from(JSON.stringify({schemaVersion:1,pool:'dev-preview',origin,sharedWorld:true,separateSignIn:true}))});
const run=async(r,send,options={})=>{const res=response();await proxyAdminApi(r,res,{target:origin,pool:'dev-preview',send,...options});return res};
test('opt-in bridge handshakes without credentials then narrows cookie/headers and rewrites exact origin',async()=>{
 const seen=[];const send=async(url,options)=>{seen.push({url,options});return seen.length===1?context():{status:200,headers:{'set-cookie':[`__Host-fc_player=${token}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`]},body:Buffer.from('{"authenticated":true}')}};
 const r=await run(req({headers:{cookie:`other=secret; fc_player_local=${token}`,'x-forwarded-for':'evil','cf-connecting-ip':'evil',authorization:'secret'}}),send);
 assert.equal(r.status,200);assert.equal(seen.length,2);assert.equal(seen[0].url.href,origin+'/api/dev/environment');assert.deepEqual(seen[0].options.headers,{'x-fc-expected-pool':'dev-preview'});
 assert.deepEqual(seen[1].options.headers,{'x-fc-expected-pool':'dev-preview',origin,cookie:`__Host-fc_player=${token}`});
 assert.deepEqual(r.headers['set-cookie'],[`fc_player_local=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`]);
});
test('shared DEV proxy forwards the extended timeout only for an authorized V2 sporting advance',async()=>{
 const seen=[];
 const send=async(url,options)=>{
  seen.push({path:url.pathname,method:options.method||'GET',timeoutMs:options.timeoutMs});
  return seen.length%2===1?context():{status:200,headers:{},body:Buffer.from('{\"world\":{}}')};
 };
 const advance=await run(req({
  path:'/api/admin/seasons/advance',method:'POST',
  headers:{origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,
   'content-type':'application/json','x-csrf-token':'csrf-test','idempotency-key':'idempotent-test'},
  body:'{\"expectedRevision\":1}'
 }),send);
 assert.equal(advance.status,200);
 assert.deepEqual(seen.slice(0,2),[
  {path:'/api/dev/environment',method:'GET',timeoutMs:undefined},
  {path:'/api/admin/seasons/advance',method:'POST',timeoutMs:120000}
 ]);
 const normal=await run(req({
  path:'/api/admin/world',method:'GET',headers:{cookie:'fc_player_local='+token}
 }),send);
 assert.equal(normal.status,200);
 assert.deepEqual(seen.slice(2),[
  {path:'/api/dev/environment',method:'GET',timeoutMs:undefined},
  {path:'/api/admin/world',method:'GET',timeoutMs:15000}
 ]);
});

test('bad target handshake never receives login credentials',async()=>{
 for(const change of [{pool:'production'},{origin:'https://different.invalid'},{sharedWorld:false},{separateSignIn:false},{schemaVersion:2}]){
  let n=0;const res=await run(req({method:'POST',path:'/api/account/login',headers:{origin:'http://app.localhost:2000'},body:'{"password":"secret"}'}),async()=>{n++;const c=context();c.body=Buffer.from(JSON.stringify({...JSON.parse(c.body),...change}));return c});
  assert.equal(res.status,503);assert.equal(n,1);
 }
});
test('local cross-origin requests and malformed session cookies are denied before network',async()=>{
 for(const r of [req({method:'POST',path:'/api/account/login'}),req({headers:{origin:'https://evil.invalid'}}),req({headers:{cookie:`fc_player_local=${token}; fc_player_local=${token}`}}),req({headers:{cookie:'fc_player_local=bad'}}),req({path:'/api/admin/session',headers:{host:'localhost:2000'}})]){
  let n=0;const res=await run(r,async()=>{n++;return context()});assert.equal(res.status,403);assert.equal(n,0);
 }
});
test('HTTPS activation is explicit and rejects ambiguous, local and credentialed targets',async()=>{
 for(const target of ['https://127.0.0.1:8787','https://localhost','https://[::1]','https://user:pass@preview.example.invalid','https://preview.example.invalid/api','https://preview.example.invalid?x=1','https://preview.example.invalid/#x']){
  let n=0;const res=await run(req(),async()=>{n++;return context()},{target});assert.equal(res.status,503,target);assert.equal(n,0);
 }
 const res=await run(req(),()=>{throw Error('must not send')},{pool:undefined});assert.equal(res.status,503);
});
test('public world, seasons, fixtures/results and calendar reads never forward credentials or set cookies',async()=>{
 for(const path of ['/api/world','/api/competitions/IT-1/seasons/1','/api/calendar/seasons/1/days/13','/api/clubs/IT-1/history','/api/clubs/IT-1/seasons/1/fixtures','/api/matches/seasons/1/competitions/IT-1','/api/matches/1','/api/matches/1/stats','/api/matches/1/events','/api/matches/1/context?season=1&competition=IT-1','/api/players/42/matches?limit=20','/api/players/42/stats']){
  let n=0;const res=await run(req({path,headers:{cookie:`fc_player_local=${token}`,'x-csrf-token':'secret'}}),async(url,options)=>{
   n++;if(n===1)return context();
   assert.equal(url.pathname+url.search,path,'shared bridge forwards the exact public URL');
   assert.equal(options.method,'GET');
   assert.deepEqual(options.headers,{'x-fc-expected-pool':'dev-preview'});
   return {status:200,headers:{'set-cookie':['evil=1']},body:Buffer.from('{"world":{}}')};
  });
  assert.equal(res.status,200);assert.equal(res.headers['set-cookie'],undefined);
 }
});
test('shared DEV blocks noncanonical Club Fixtures variants before network and accepts only anonymous GET',async()=>{
 for(const path of ['/api/clubs/IT-1/seasons/1/overview','/api/clubs/IT-1/seasons/1/overview?season=2','/api/clubs/IT-1/seasons/0/fixtures','/api/clubs/IT-01/seasons/1/fixtures',
  '/api/clubs/IT-1/seasons/1/fixtures?season=2','/api/clubs/IT-1/seasons/1/fixtures/other',
  '/api/clubs/IT-1/seasons/9007199254740992/fixtures']){
  let requests=0;const result=await run(req({path}),async()=>{requests++;throw Error('unexpected upstream call')});
  assert.equal(result.status,path.includes('?')?403:404,path);assert.equal(requests,0,path);
 }
 const blocked=await run(req({path:'/api/clubs/IT-1/seasons/1/fixtures',method:'POST'}),async()=>{throw Error('POST must not be sent')});
 assert.equal(blocked.status,405);
});
test('redirects, malformed/oversize context, upstream failures and unsafe cookies fail closed',async()=>{
 for(const bad of [{status:302,headers:{location:'https://evil.invalid'},body:Buffer.from('')},{status:200,headers:{},body:Buffer.from('not json')},{status:200,headers:{},body:Buffer.alloc(2000)}]){
  let n=0;const res=await run(req(),async()=>{n++;return bad});assert.equal(res.status,503);assert.equal(n,1);
 }
 for(const value of [`__Host-fc_player=${token}; Secure; HttpOnly; SameSite=Strict; Path=/; Domain=example.invalid`,`__Host-fc_player=${token}; HttpOnly; SameSite=Strict; Path=/`,`other=${token}; Secure; HttpOnly; SameSite=Strict; Path=/`]){
  let n=0;const res=await run(req(),async()=>++n===1?context():{status:200,headers:{'set-cookie':[value]},body:Buffer.from('{}')});assert.equal(res.status,503);
 }
 for(const bad of [{status:307,headers:{},body:Buffer.from('{}')},{status:200,headers:{},body:Buffer.alloc(65537)}]){let n=0;assert.equal((await run(req(),async()=>++n===1?context():bad)).status,503)}
 assert.equal((await run(req(),async()=>{throw Error('network error')})).status,503);
});
test('same-origin commands retain CSRF/idempotency and logout clears only the local session cookie',async()=>{
 let n=0;
 const res=await run(req({path:'/api/account/logout',method:'POST',body:'{}',headers:{origin:'http://app.localhost:2000',cookie:`fc_player_local=${token}`,'content-type':'application/json','x-csrf-token':'csrf','idempotency-key':'key','accept-language':'it'}}),async(url,options)=>{
  if(++n===1)return context();
  assert.equal(options.method,'POST');assert.equal(options.headers.origin,origin);assert.equal(options.headers['x-csrf-token'],'csrf');assert.equal(options.headers['idempotency-key'],'key');assert.equal(options.headers['accept-language'],'it');assert.equal(options.body.toString(),'{}');
  return {status:200,headers:{'set-cookie':['__Host-fc_player=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0']},body:Buffer.from('{"signedOut":true}')};
 });
 assert.equal(res.status,200);assert.deepEqual(res.headers['set-cookie'],['fc_player_local=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0']);
});
test('shared-mode Dev pages use authoritative sporting loaders without fictional season, calendar or stats overlays',async()=>{
 const {createPreviewServer}=await import('../tools/dev-standings-preview.mjs');
 const {request}=await import('node:http');const {once}=await import('node:events');
 const saved=process.env.FC_ADMIN_API_POOL;process.env.FC_ADMIN_API_POOL='dev-preview';
 const server=createPreviewServer({subdomains:true});server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  for(const path of ['/calendar','/competitions/it-1/standings','/competitions/it-1/fixtures','/settings','/account/login']){
   const result=await new Promise((resolve,reject)=>{const req=request({host:'127.0.0.1',port:server.address().port,path,headers:{Host:'app.localhost:2000'}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body}))});req.on('error',reject);req.end()});
   assert.equal(result.status,200,path);
   assert.equal(/window\.fcDevPreviewMode\s*=(?!=)|window\.fcDevCalendarClockSnapshot\s*=(?!=)|dataset\.fcDevDefaultSeason\s*=(?!=)|data-fc-dev-preview|data-fc-dev-stats|data-fc-dev-club-summary/.test(result.body),false,path+' fictional overlay');
   assert.match(result.body,/fcDevAppOrigin/,path);
  }
 }finally{if(saved===undefined)delete process.env.FC_ADMIN_API_POOL;else process.env.FC_ADMIN_API_POOL=saved;server.closeAllConnections();await new Promise(r=>server.close(r))}
});

test('shared preview supports large authenticated player cohorts without widening ordinary response caps',async()=>{
 for(const [path,method,payload] of [
  ['/api/admin/players/preview','POST',{options:{count:100}}],
  ['/api/admin/players/draft','POST',{draftId:'11111111-1111-4111-8111-111111111111'}],
  ['/api/admin/players','GET',null]
 ]){
  const big=Buffer.from(JSON.stringify({candidates:[{display_name:'A'.repeat(95000)}]}));
  let count=0;
  const r=req({path,method,body:payload?JSON.stringify(payload):'',headers:{
   origin:'http://app.localhost:2000',cookie:`fc_player_local=${token}`,
   'content-type':'application/json','x-csrf-token':'valid-csrf'}});
  const res=await run(r,async(url,options)=>{
   if(++count===1)return context();
   assert.equal(url.pathname,path);
   assert.equal(options.limit,2097152,'Only the three exact Admin player cohort routes get the 2 MiB cap');
   assert.equal(options.headers.cookie,`__Host-fc_player=${token}`);
   assert.equal(options.headers.origin,origin);
   return {status:200,headers:{},body:big};
  });
  assert.equal(count,2);assert.equal(res.status,200);assert.equal(res.body.length,big.length);
 }
 // Other private routes still reject responses over the original 64 KiB bound.
 let count=0;
 const res=await run(req({path:'/api/admin/world'}),async()=>++count===1?context():{
  status:200,headers:{},body:Buffer.from(JSON.stringify({data:'x'.repeat(70000)}))
 });
 assert.equal(res.status,503);
});


test('shared preview forwards safe Players offset query without credentials or cookies',async()=>{
 const seen=[];
 const send=async(url,options)=>{
  seen.push({url:url.href,options});
  if(seen.length===1)return context();
  return {status:200,headers:{'set-cookie':['must-not-leak=secret']},body:Buffer.from(JSON.stringify({count:1,page:2,players:[]}))};
 };
 const result=await run(req({path:'/api/players?offset=50',headers:{cookie:'fc_player_local='+token,'x-csrf-token':'private'}}),send);
 assert.equal(result.status,200);
 assert.deepEqual(JSON.parse(result.body),{count:1,page:2,players:[]});
 assert.equal(result.headers['set-cookie'],undefined);
 assert.equal(seen[1].url,origin+'/api/players?offset=50');
 assert.deepEqual(seen[1].options.headers,{'x-fc-expected-pool':'dev-preview'});
 let attempts=0;
 const invalid=await run(req({path:'/api/players?page=1'}),async()=>{attempts++;return context()});
 assert.equal(invalid.status,403);assert.equal(attempts,0);
});

test('shared DEV forwards authenticated Contracts GET through verified pool and blocks retired POST',async()=>{
 const seen=[];
 const send=async(url,options)=>{
  seen.push({url:url.href,options});
  if(seen.length%2===1)return context();
  return {status:200,headers:{},body:Buffer.from('{"count":0,"players":[],"clubs":[]}')};
 };
 const get=await run(req({path:'/api/admin/contracts?page=1',headers:{cookie:'fc_player_local='+token}}),send);
 const post=await run(req({path:'/api/admin/contracts',method:'POST',headers:{
  origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,'x-csrf-token':'csrf-test','content-type':'application/json'
 },body:'{"playerId":1,"clubKey":null}'}),send);
 assert.equal(get.status,200);assert.equal(post.status,405);
 assert.equal(seen.length,2,'legacy POST must not reach upstream or pool lookup');
 assert.equal(seen[1].url,origin+'/api/admin/contracts?page=1');
 assert.deepEqual(seen[1].options.headers,{'x-fc-expected-pool':'dev-preview',origin,cookie:'__Host-fc_player='+token});
 const blocked=await run(req({path:'/api/admin/contracts?page=1&unexpected=1'}),async()=>{throw Error('must not forward')});
 assert.equal(blocked.status,403);
});


test('shared proxy enforces protected club-license route and supports full 320-club response',async()=>{
 const calls=[],large=JSON.stringify({clubs:Array.from({length:320},(_,i)=>({
  clubKey:'IT-'+(i+1),accountEmail:'a'.repeat(215)})),history:[]});
 assert.ok(Buffer.byteLength(large)>65536);
 const send=async(url,options)=>{
  calls.push({path:url.pathname+url.search,method:options.method||'GET',headers:options.headers,limit:options.limit});
  return calls.length%2===1?context():
   {status:200,headers:{},body:Buffer.from(calls.length===2?large:'{"accounts":[]}')};
 };
 const list=await run(req({path:'/api/admin/club-licenses',headers:{cookie:'fc_player_local='+token}}),send);
 assert.equal(list.status,200);
 assert.equal(JSON.parse(list.body).clubs.length,320);
 assert.equal(calls[1].limit,262144);
 assert.equal(calls[1].headers.cookie,'__Host-fc_player='+token);
 const lookup=await run(req({path:'/api/admin/club-licenses/accounts?q=alice%40example.invalid',
  headers:{cookie:'fc_player_local='+token}}),send);
 assert.equal(lookup.status,200);
 assert.equal(calls[3].path,'/api/admin/club-licenses/accounts?q=alice%40example.invalid');
 assert.equal(calls[3].headers.cookie,'__Host-fc_player='+token);
 for(const path of ['/api/admin/club-licenses/accounts?q=alice&role=admin',
  '/api/admin/club-licenses/accounts?q=ab%2fcd']){
  let n=0;
  const blocked=await run(req({path,headers:{cookie:'fc_player_local='+token}}),
   async()=>{n++;return context()});
  assert.equal(blocked.status,403);assert.equal(n,0);
 }
});

test('#675 shared DEV bridge preserves the protected Season 0 confirmation boundary',async()=>{
 const path='/api/admin/seasons/season-zero/confirm',seen=[];
 const headers={origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,
  'content-type':'application/json','x-csrf-token':'csrf-test','idempotency-key':'confirmation-test','x-forwarded-for':'untrusted'};
 const send=async(url,options)=>{
  seen.push({path:url.pathname,options});
  return url.pathname==='/api/dev/environment'?context():{status:200,headers:{},body:Buffer.from('{"world":{"seasonNumber":0,"day":0,"phase":"unstarted"}}')};
 };
 for(const [scope,expectedRevision] of [['domestic',0],['international',1]]){
  const body=JSON.stringify({scope,expectedRevision,expectedGeneration:'fixture-generation',snapshotHash:'a'.repeat(64)});
  const res=await run(req({path,method:'POST',headers,body}),send);
  assert.equal(res.status,200);
  assert.deepEqual(JSON.parse(res.body.toString()),{world:{seasonNumber:0,day:0,phase:'unstarted'}});
  const handshake=seen.at(-2),forwarded=seen.at(-1);
  assert.equal(handshake.path,'/api/dev/environment');
  assert.deepEqual(handshake.options.headers,{'x-fc-expected-pool':'dev-preview'});
  assert.equal(forwarded.path,path);assert.equal(forwarded.options.method,'POST');
  assert.equal(forwarded.options.body.toString(),body);
  assert.equal(forwarded.options.headers.origin,origin);
  assert.equal(forwarded.options.headers.cookie,'__Host-fc_player='+token);
  assert.equal(forwarded.options.headers['x-csrf-token'],'csrf-test');
  assert.equal(forwarded.options.headers['idempotency-key'],'confirmation-test');
  assert.equal(forwarded.options.headers['x-forwarded-for'],undefined);
  assert.equal(forwarded.options.timeoutMs,15000);
 }
 for(const [r,status] of [
  [req({path}),405],[req({path:path+'/',method:'POST',headers}),404],
  [req({path:path+'?scope=domestic',method:'POST',headers}),403],
  [req({path,method:'POST',headers:{...headers,origin:'https://evil.invalid'}}),403],
  [req({path,method:'POST',headers:{...headers,host:'localhost:2000',origin:'http://localhost:2000'}}),403],
  [req({path,method:'POST',headers,body:'x'.repeat(4097)}),413]
 ])assert.equal((await run(r,send)).status,status,r.url);
 assert.equal(seen.length,4,'invalid requests never initiate the shared environment handshake');
});

test('Shared DEV Club Roles stays private with exact origin and command headers',async()=>{
 const base='/api/account/club-roles',id='12345678-1234-4234-8234-123456789abc';
 for(const [path,method] of [[base,'GET'],[base+'/invitations/'+id,'GET'],[base+'/contracts/'+id+'/dismiss','POST'],[base+'/invitations/'+id+'/accept','POST']]){
  const seen=[];const res=await run(req({path,method,headers:{origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,'x-csrf-token':'csrf-test','idempotency-key':'idempotency-test','content-type':'application/json'},body:method==='POST'?'{}':''}),async(url,options)=>{
   seen.push({url,options});if(seen.length===1)return context();
   assert.equal(url.pathname,path);assert.equal(options.method,method);assert.equal(options.limit,65536);
   assert.equal(options.headers.cookie,'__Host-fc_player='+token);assert.equal(options.headers.origin,origin);
   assert.equal(options.headers['x-csrf-token'],'csrf-test');assert.equal(options.headers['idempotency-key'],'idempotency-test');
   return {status:401,headers:{},body:Buffer.from('{"error":{"code":"unauthorized"}}')};
  });
  assert.equal(res.status,401);assert.equal(seen.length,2);assert.equal(res.headers['Cache-Control'],'private, no-store, max-age=0');
 }
 for(const r of [req({path:base,headers:{host:'localhost:2000'}}),req({path:base+'/activity',method:'POST'}),req({path:base+'/invitations/bad'}),req({path:base+'?extra=1'})]){
  let n=0;const res=await run(r,async()=>{n++;throw Error('must not send')});assert.ok([403,404].includes(res.status));assert.equal(n,0);
 }
});

test('retired Admin archive history never reaches shared Preview handshake or upstream',async()=>{
 for(const method of ['GET','POST'])for(const path of ['/api/admin/seasons/history','/api/admin/seasons/history?season=1']){
  let calls=0;const res=await run(req({path,method,headers:{origin:'http://app.localhost:2000',cookie:'fc_player_local='+token}}),async()=>{calls++;throw Error('must not send')});
  assert.equal(res.status,path.includes('?')?403:404,path);
  assert.equal(calls,0);
 }
});

test('canonical API inventory covers static methods and public/private shared DEV forwarding',async()=>{
 const paths=API_ROUTE_INVENTORY.map(r=>r.path);
 assert.equal(new Set(paths).size,paths.length,'unique route identities');
 for(const [map,access] of [[ADMIN_ROUTE_METHODS,'admin'],[ACCOUNT_ROUTE_METHODS,'account']])
  for(const [path,method] of Object.entries(map))assert.ok(API_ROUTE_INVENTORY.some(r=>r.path===path&&r.method===method&&r.access===access),path);
 for(const route of API_ROUTE_INVENTORY){
  if(route.path==='/api/players/:id/portrait.webp'){
   // An image, not JSON: the local preview reads it with readSharedPublicPortrait under the photo's own address.
   const closed=await run(req({path:route.example}),async()=>{throw Error('image reached the JSON bridge')});
   assert.equal(closed.status,404);continue;
  }
  for(const method of route.method.split('|')){
   const path=route.example,seen=[];
   const res=await run(req({path,method,headers:{origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,'x-csrf-token':'fixture','idempotency-key':'fixture'},body:method==='POST'?'{}':''}),async(url,options)=>{
    seen.push(url.href);
    if(seen.length===1)return context();
    assert.equal(url.pathname+url.search,path);assert.equal(options.method,method);
    assert.equal(options.headers.cookie,route.access==='public'?undefined:'__Host-fc_player='+token);
    assert.equal(options.headers['x-csrf-token'],route.access==='public'?undefined:'fixture');
    return {status:200,headers:{},body:Buffer.from('{}')};
   });
   assert.equal(res.status,200,method+' '+path);assert.equal(seen.length,2);
  }
  let calls=0;
  const wrong=await run(req({path:route.example,method:'DELETE'}),async()=>{calls++;throw Error('wrong method reached upstream')});
  assert.ok([403,405].includes(wrong.status),route.path+' wrong method '+wrong.status);assert.equal(calls,0);
  if(route.access!=='public'){
   const lan=req({path:route.example,headers:{host:'192.168.1.10:2000'}});lan.socket.remoteAddress='192.168.1.20';
   const denied=await run(lan,async()=>{calls++;throw Error('private LAN reached upstream')},{lanEnabled:true,lanHosts:['192.168.1.10']});
   assert.equal(denied.status,403,route.path);assert.equal(calls,0);
  }
 }
 for(const route of DEV_ROUTE_EXCEPTIONS.filter(route=>!['/api/dev/club-kits','/api/dev/player-photo'].includes(route.path)))for(const method of ['GET','POST','DELETE']){
  let calls=0;const denied=await run(req({path:route.path,method,headers:{origin:'http://app.localhost:2000',cookie:'fc_player_local='+token}}),async()=>{calls++;throw Error('DEV exception exposed')});
  assert.equal(denied.status,404,method+' '+route.path);assert.equal(calls,0);
 }
});

test('Kit Editor bridge uses only verified Preview, with authenticated cookie, write CSRF and no LAN',async()=>{
 const kitOrigin='https://app.preview.footballconductor.com',path='/api/dev/club-kits',seen=[];
 const send=async(url,options)=>{
  seen.push({url,options});
  return url.pathname==='/api/dev/environment'
   ?{...context(),body:Buffer.from(JSON.stringify({...JSON.parse(context().body.toString()),origin:kitOrigin}))}
   :{status:200,headers:{},body:Buffer.from('{}')};
 };
 const headers={origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,'x-csrf-token':'kit-csrf','content-type':'application/json'};
 for(const [method,route] of [['GET',path],['GET',path+'?club=IT-1'],['POST',path]]){
  const res=await run(req({method,path:route,headers,body:method==='POST'?'{}':''}),send,{target:kitOrigin});
  assert.equal(res.status,200);assert.match(res.headers['Cache-Control'],/private/);
  const last=seen.at(-1);assert.equal(last.url.pathname+last.url.search,route);
  assert.equal(last.options.headers.cookie,'__Host-fc_player='+token);
  assert.equal(last.options.headers['x-csrf-token'],'kit-csrf');
  assert.equal(last.options.headers['x-fc-expected-pool'],'dev-preview');
 }
 assert.equal(seen.length,6);
 let deniedCalls=0;
 const blocked=async()=>{deniedCalls++;throw Error('denied kit request reached upstream')};
 for(const entry of [req({path,method:'DELETE',headers}),req({path:path+'?club=IT-41',headers}),req({path,method:'POST',headers:{...headers,origin:'https://evil.invalid'}})]){
  assert.ok((await run(entry,blocked,{target:kitOrigin})).status>=400);
 }
 assert.equal((await run(req({path,headers}),blocked)).status,404);
 const lan=req({path,headers:{...headers,host:'192.168.1.10:2000'}});lan.socket.remoteAddress='192.168.1.20';
 assert.equal((await run(lan,blocked,{target:kitOrigin,lanEnabled:true,lanHosts:['192.168.1.10']})).status,403);
 assert.equal(deniedCalls,0);
});

test('approved photos: the bridge saves one through verified Preview and reads it back from the public API',async()=>{
 const kitOrigin='https://app.preview.footballconductor.com',path='/api/dev/player-photo',seen=[];
 const send=async(url,options)=>{
  seen.push({url,options});
  return url.pathname==='/api/dev/environment'
   ?{...context(),body:Buffer.from(JSON.stringify({...JSON.parse(context().body.toString()),origin:kitOrigin}))}
   :{status:200,headers:{},body:Buffer.from('{}')};
 };
 const headers={origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,'x-csrf-token':'photo-csrf','content-type':'application/json'};
 assert.equal((await run(req({method:'POST',path,headers,body:'{}'}),send,{target:kitOrigin})).status,200);
 assert.equal(seen.at(-1).options.method,'POST');assert.equal(seen.at(-1).options.headers['x-csrf-token'],'photo-csrf');
 let calls=0;const blocked=async()=>{calls++;throw Error('denied photo reached upstream')};
 for(const entry of [req({path,method:'DELETE',headers}),req({path:path+'?sha256='+'a'.repeat(64),method:'POST',headers,body:'{}'}),req({path,method:'POST',headers:{...headers,origin:'https://evil.invalid'}})])
  assert.ok((await run(entry,blocked,{target:kitOrigin})).status>=400);
 assert.equal(calls,0);
 const photo=(changes={})=>async(url,options)=>{
  assert.equal(url.href,kitOrigin+'/api/players/12/portrait.webp');assert.equal(options.headers.cookie,undefined);
  return {status:200,headers:{'content-type':'image/webp'},body:Buffer.from('webp'),...changes};
 };
 const read=changes=>readSharedPublicPortrait(kitOrigin,'12',{send:photo(changes)});
 assert.equal(String(await read()),'webp');
 for(const changes of [{status:404},{headers:{'content-type':'application/json'}},{body:Buffer.alloc(1024*1024+1)}])assert.equal(await read(changes),null);
 assert.equal(await readSharedPublicPortrait(kitOrigin,'12',{send:async()=>{throw Error('offline')}}),null);
});

test('shared proxy response caps are exact, including query-bearing ordinary routes',async()=>{
 for(const [path,cap] of [
  ['/api/players?offset=0',524288],
  ['/api/player-names',2097152],
  ['/api/admin/contracts?playerId=23',65536],
  ['/api/account/session',65536],
  ['/api/clubs/IT-1/training',262144],
  ['/api/admin/club-licenses',262144],
  ['/api/admin/players',2097152]
 ]){
  for(const excess of [0,1]){
   let calls=0;
   const body=Buffer.from('{"data":"'+'x'.repeat(cap+excess-11)+'"}');
   assert.equal(body.length,cap+excess);
   const res=await run(req({path,headers:{cookie:'fc_player_local='+token}}),async(url,options)=>{
    if(++calls===1)return context();
    assert.equal(options.limit,cap,path);
    return {status:200,headers:{},body};
   });
   assert.equal(calls,2,path);
   assert.equal(res.status,excess?503:200,path);
   if(excess)assert.deepEqual(JSON.parse(res.body),{error:{code:'environment_unavailable'}});
   else assert.equal(res.body.length,cap);
  }
 }
});
test('shared proxy rejects ambiguous Admin queries before handshake',async()=>{
 for(const path of ['/api/admin/matches?season=1&season=2','/api/admin/matches?competition=IT-3','/api/admin/contracts?playerId=9007199254740992','/api/admin/economy/summary?season=1000000001','/api/admin/economy/ledger?season=1000000001','/api/admin/economy/clubs?club=IT-41']){
  let calls=0;const res=await run(req({path}),async()=>{calls++;throw Error('must not send')});assert.equal(res.status,403,path);assert.equal(calls,0,path);
 }
});

test('all query-less canonical routes reject unexpected selectors before DEV upstream handshake',async()=>{
 for(const route of API_ROUTE_INVENTORY.filter(r=>r.query==='none')){
  for(const method of route.method.split('|')){
   let calls=0;
   const res=await run(req({path:route.example+'?unexpected=1',method,headers:{origin:'http://app.localhost:2000'},body:method==='POST'?'{}':''}),async()=>{calls++;throw Error('must not send')});
   assert.equal(res.status,403,method+' '+route.path);assert.equal(calls,0,route.path);
  }
 }
});

test('D13 private Training bridge preserves CSRF, exact path and 256 KiB request bound',async()=>{
 const path='/api/clubs/IT-1/training',headers={origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,'content-type':'application/json','x-csrf-token':'fixture','idempotency-key':'fixture'};
 let calls=0;
 const get=await run(req({path,headers}),async(url,options)=>{
  if(++calls===1)return context();
  assert.equal(url.pathname,path);assert.equal(options.limit,262144);assert.equal(options.headers.cookie,'__Host-fc_player='+token);
  return {status:200,headers:{'x-csrf-token':'fixture-csrf'},body:Buffer.from('{}')};
 });
 assert.equal(get.status,200);assert.equal(get.headers['X-CSRF-Token'],'fixture-csrf');assert.match(get.headers['Cache-Control'],/private, no-store/);
 for(const size of [262144,262145]){
  calls=0;const body=' '.repeat(size);
  const result=await run(req({path,method:'POST',headers,body}),async(url,options)=>{
   if(++calls===1)return context();assert.equal(options.body.length,size);assert.equal(options.headers['x-csrf-token'],'fixture');assert.equal(options.headers['idempotency-key'],'fixture');
   return {status:200,headers:{},body:Buffer.from('{}')};
  });
  assert.equal(result.status,size===262144?200:413);assert.equal(calls,size===262144?2:0);
 }
 for(const invalid of ['/api/player/clubs/IT-1/training',path+'?unexpected=1','/api/clubs/IT-41/training']){
  calls=0;const result=await run(req({path:invalid,headers}),async()=>{calls++;throw Error('invalid Training path forwarded')});
  // The retired namespace is outside this proxy's admission entirely.
  assert.ok([0,403,404].includes(result.status));assert.equal(calls,0);
 }
});


test('#1007 shared proxy preserves valid denomination headers only on detail reads',async()=>{
 for(const [headers,canonical,legacy] of [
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
  for(const path of ['/api/players/42','/api/players/42/stats']){
   let n=0;
   const res=await run(req({path}),async()=>++n===1?context():{status:200,headers,body:Buffer.from('{}')});
   assert.equal(res.status,200,path);
   assert.equal(res.headers['X-FC-CC-Denomination'],canonical&&path.endsWith('/42')?'cc-denomination-v2':undefined);
   assert.equal(res.headers['X-FA-CC-Denomination'],legacy&&path.endsWith('/42')?'cc-denomination-v2':undefined);
  }
 }
});

test('shared bridge preserves canonical cookie name and rejects ambiguous aliases',async()=>{
 let n=0;
 const canonical=await run(req({headers:{cookie:'fc_player_local='+token}}),async(url,options)=>{
  if(++n===1)return context();
  assert.equal(options.headers.cookie,'__Host-fc_player='+token);
  return {status:200,headers:{'set-cookie':['__Host-fc_player=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0']},body:Buffer.from('{}')};
 });
 assert.equal(canonical.status,200);
 assert.deepEqual(canonical.headers['set-cookie'],['fc_player_local=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0']);
 for(const cookie of ['fc_player_local=bad','fc_player_local='+token+'; fc_player_local='+token]){
  let calls=0;const blocked=await run(req({headers:{cookie}}),async()=>{calls++;return context()});
  assert.equal(blocked.status,403);assert.equal(calls,0);
 }
});

test('canonical proxy never accepts a retired upstream cookie alias or multiple Set-Cookie values',async()=>{
 const fa='__Host-fa_player=',fc='__Host-fc_player=',flags='; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';
 for(const [cookie,values] of [
  [undefined,[fa+flags]],['fc_player_local='+token,[fa+flags]],
  ['fc_player_local='+token,[fa+flags,fc+flags]],['fc_player_local='+token,[fc+flags,fc+flags]]
 ]){
  let n=0;const res=await run(req({headers:cookie===undefined?{}:{cookie}}),async()=>++n===1?context():{status:200,headers:{'set-cookie':values},body:Buffer.from('{}')});
  assert.equal(res.status,503);assert.equal(res.headers['set-cookie'],undefined);
 }
});
test('target rejection after handshake never drops the legacy pool marker or retries the command',async()=>{
 let n=0;
 const res=await run(req({path:'/api/account/logout',method:'POST',headers:{origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,'content-type':'application/json','x-csrf-token':'fixture'},body:'{}'}),async(url,options)=>{
  n++;assert.equal(options.headers['x-fc-expected-pool'],'dev-preview');
  if(n===1){assert.equal(options.headers.cookie,undefined);return context()}
  assert.equal(url.pathname,'/api/account/logout');
  return {status:503,headers:{},body:Buffer.from('{"error":{"code":"environment_unavailable"}}')};
 });
 assert.equal(res.status,503);assert.equal(n,2);assert.equal(res.headers['set-cookie'],undefined);
});

test('canonical proxy ignores retired incoming cookie alongside canonical cookie',async()=>{
 let n=0;const res=await run(req({headers:{cookie:'fa_player_local='+token+'; fc_player_local='+token}}),async(url,options)=>{
  if(++n===1)return context();
  assert.equal(options.headers.cookie,'__Host-fc_player='+token);
  return {status:200,headers:{},body:Buffer.from('{}')};
 });
 assert.equal(res.status,200);assert.equal(n,2);
});

test('RF03 Shared DEV replay version passes only exact private POSTs, never handshake, public or commit',async()=>{
 const header='x-fc-player-replay-version';
 for(const path of ['/api/admin/players/preview','/api/admin/players/draft'])for(const value of [undefined,'1','','01','1.0','+1','0','2','text',['1','1'],'1, 2']){
  const seen=[],headers={origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,'x-csrf-token':'csrf','content-type':'application/json'};
  if(value!==undefined)headers[header]=value;
  const result=await run(req({path,method:'POST',headers,body:'{}'}),async(url,options)=>{
   seen.push({url,options});
   if(seen.length===1)return context();
   return {status:409,headers:{},body:Buffer.from('{"error":{"code":"players_replay_upgrade_required"}}')};
  });
  assert.equal(result.status,409);
  assert.deepEqual(JSON.parse(result.body),{error:{code:'players_replay_upgrade_required'}});
  assert.match(result.headers['Cache-Control'],/private, no-store/);
  assert.deepEqual(seen[0].options.headers,{'x-fc-expected-pool':'dev-preview'});
  assert.equal(seen[1].url.pathname,path);
  assert.equal(seen[1].options.headers[header],Array.isArray(value)?value.join(', '):value);
  assert.equal(seen[1].options.headers['x-fc-expected-pool'],'dev-preview');
  assert.equal(seen[1].options.headers.origin,origin);assert.equal(seen[1].options.headers.cookie,'__Host-fc_player='+token);
  assert.equal(seen[1].options.headers['x-csrf-token'],'csrf');
 }
 for(const [path,method] of [['/api/admin/players/commit','POST'],['/api/admin/session','GET'],['/api/world','GET']]){
  let count=0;
  const result=await run(req({path,method,headers:{origin:'http://app.localhost:2000',[header]:'1'},body:method==='POST'?'{}':''}),async(url,options)=>{
   assert.equal(options.headers[header],undefined);
   return ++count===1?context():{status:200,headers:{},body:Buffer.from('{}')};
  });
  assert.equal(result.status,200);assert.equal(count,2);
 }
 for(const [path,method,headers,status] of [
  ['/api/admin/players/draft?unsafe=1','POST',{origin:'http://app.localhost:2000'},403],
  ['/api/admin/players/preview','GET',{},405],
  ['/api/admin/players/draft','POST',{origin:'https://evil.invalid'},403],
  ['/api/admin/players/draft','POST',{origin:'http://app.localhost:2000',cookie:'fc_player_local=invalid'},403]
 ]){
  let count=0;const result=await run(req({path,method,headers:{...headers,[header]:'1'}}),async()=>{count++;throw Error('must not send')});
  assert.equal(result.status,status);assert.equal(count,0);
 }
 console.log('RF03_SHARED_PROXY PASS');
 const seen=[];
 const frozen=await run(req({path:'/api/admin/players/preview',method:'POST',headers:{origin:'http://app.localhost:2000',cookie:'fc_player_local='+token,'x-csrf-token':'csrf','content-type':'application/json',[header]:'1'},body:'{}'}),async(url,options)=>{
  seen.push({url,options});if(seen.length===1)return context();
  return {status:503,headers:{},body:Buffer.from('{"error":{"code":"players_replay_temporarily_unavailable"}}')};
 });
 assert.equal(frozen.status,503);assert.deepEqual(JSON.parse(frozen.body),{error:{code:'players_replay_temporarily_unavailable'}});
 assert.match(frozen.headers['Cache-Control'],/private, no-store/);assert.equal(seen.length,2);
 assert.equal(seen[0].options.headers[header],undefined);assert.equal(seen[1].options.headers[header],'1');
 console.log('RF04_SHARED_FREEZE_TRANSPORT PASS');
});
