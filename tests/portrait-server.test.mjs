import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('backend/portrait-server/worker.js'),config=read('backend/portrait-server/wrangler.toml');
const RUNTIME='import { DurableObject } from "cloudflare:workers";';
assert.equal(source.split(RUNTIME).length,2,'the runtime import must stay replaceable by this test');
const {PortraitTest,default:entry}=await import('data:text/javascript;base64,'+Buffer.from(source.replace(RUNTIME,
 'class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}')).toString('base64'));

const sha=value=>createHash('sha256').update(value).digest('hex');
const ORIGIN='https://photos.test',KEY='synthetic-owner-key',SECOND='synthetic-second-key',CODE='synthetic-code';
const ENV={OWNER_KEY_HASHES:sha(KEY)+', '+sha(SECOND),PAIR_CODE_HASH:sha(CODE)};
const REDIRECT='https://chatgpt.com/connector/oauth/abc',HOOK='https://hooks.openai.com/fc',FILE='https://files.oaiusercontent.com/photo.png';
const SIGNING=Buffer.alloc(32,7),EVENT='player_photo.requested';
const job=id=>({player_id:id,appearance_fingerprint:String(id).padStart(16,'0'),image_prompt:'Portrait text. '.repeat(20)});

/** A native 768 x 1024 transparent PNG header followed by `size` filler bytes. */
function png(fill=1,size=64){
 const bytes=Buffer.alloc(33+size,fill);
 Buffer.from('89504e470d0a1a0a0000000d49484452','hex').copy(bytes);
 bytes.writeUInt32BE(768,16);bytes.writeUInt32BE(1024,20);bytes[24]=8;bytes[25]=6;
 return bytes;
}

/** One server with empty storage; `web` stands in for ChatGPT's webhook and file hosts. */
function server(env=ENV){
 const saved=new Map(),web={events:[],hookStatus:200,file:png(),signed:true};
 const storage={
  get:async key=>structuredClone(saved.get(key)),
  put:async(key,value)=>{for(const [k,v] of typeof key==='object'?Object.entries(key):[[key,value]])saved.set(k,structuredClone(v))},
  delete:async key=>saved.delete(key)
 };
 const object=new PortraitTest({storage},env);
 const call=async(path,{key,json,form,headers={}}={})=>{
  const real=globalThis.fetch;
  globalThis.fetch=async(url,init={})=>{
   if(url===FILE)return new Response(web.file);
   assert.equal(url,HOOK,'the server contacted an unexpected address');
   const h=init.headers,mac=createHmac('sha256',SIGNING).update(h['webhook-id']+'.'+h['webhook-timestamp']+'.'+init.body).digest('base64');
   web.signed&&=h['webhook-signature']==='v1,'+mac;
   const body=JSON.parse(init.body);
   if(body.type==='verification')return Response.json({challenge:body.challenge});
   web.events.push(body);return new Response(null,{status:web.hookStatus});
  };
  try{
   const body=json!==undefined?JSON.stringify(json):form?new URLSearchParams(form).toString():undefined;
   return await object.fetch(new Request(ORIGIN+path,{method:body===undefined?'GET':'POST',body,redirect:'manual',headers:{
    ...(body===undefined?{}:{'content-type':json!==undefined?'application/json':'application/x-www-form-urlencoded'}),
    ...(key?{authorization:'Bearer '+key}:{}),...headers}}));
  }finally{globalThis.fetch=real}
 };
 const status=async()=>(await call('/owner/status',{key:KEY})).json();
 return {call,saved,web,status};
}

const verifier='v'.repeat(43),challenge=createHash('sha256').update(verifier).digest('base64url');
const authorization={client_id:'chatgpt-portrait-test',redirect_uri:REDIRECT,response_type:'code',code_challenge:challenge,code_challenge_method:'S256',state:'s1'};
async function connect(s){
 const allowed=await s.call('/authorize',{form:{...authorization,pair:CODE}});
 assert.equal(allowed.status,302);
 const target=new URL(allowed.headers.get('location'));
 assert.equal(target.origin+target.pathname,REDIRECT);assert.equal(target.searchParams.get('state'),'s1');
 const form={client_id:authorization.client_id,grant_type:'authorization_code',code:target.searchParams.get('code'),code_verifier:verifier,redirect_uri:REDIRECT};
 const issued=await s.call('/token',{form});
 assert.equal(issued.status,200);
 assert.equal((await s.call('/token',{form})).status,400,'an access code works once');
 return issued.json();
}
const rpc=async(s,token,method,params={})=>(await s.call('/mcp',{key:token,json:{jsonrpc:'2.0',id:1,method,params}})).json();
const tool=async(s,token,name,args={})=>(await rpc(s,token,'tools/call',{name,arguments:args})).result.structuredContent;
const subscribe=(s,token,url=HOOK)=>rpc(s,token,'events/subscribe',{name:EVENT,delivery:{mode:'webhook',url,secret:'whsec_'+SIGNING.toString('base64')}});
const send=(s,token,player,url=FILE)=>tool(s,token,'save_player_photo',{player_id:player.player_id,appearance_fingerprint:player.appearance_fingerprint,photo:{download_url:url,file_id:'f1'}});
async function ready(){const s=server(),token=(await connect(s)).access_token;assert.ok((await subscribe(s,token)).result.id);return {s,token}}

test('the public source holds no key, key fingerprint, account or player text',()=>{
 for(const text of [source,config]){
  assert.doesNotMatch(text,/\b[a-f0-9]{32}\b|\b[a-f0-9]{64}\b/i);
  assert.doesNotMatch(text,/account_id\s*=|whsec_[A-Za-z0-9+/=]{8}|Bearer [A-Za-z0-9]{16}/);
 }
 assert.doesNotMatch(source,/Unretouched|footballer in his/i);
});

test('the names the running server depends on are unchanged',async()=>{
 for(const line of ['name = "fc-portrait-plus-test"','main = "worker.js"','name = "TEST"','class_name = "PortraitTest"'])assert.ok(config.includes(line),line);
 assert.ok(read('backend/src/player-photo-queue.ts').includes('https://fc-portrait-plus-test.'));
 let named;const reply=await entry.fetch('request',{TEST:{idFromName:name=>named=name,get:id=>({fetch:async request=>[id,request]})}});
 assert.equal(named,'one');assert.deepEqual(reply,['one','request']);
});

test('missing or malformed secrets close the whole server',async()=>{
 for(const env of [{},{OWNER_KEY_HASHES:ENV.OWNER_KEY_HASHES},{PAIR_CODE_HASH:ENV.PAIR_CODE_HASH},{...ENV,OWNER_KEY_HASHES:''},{...ENV,OWNER_KEY_HASHES:sha(KEY)+',nope'},{...ENV,PAIR_CODE_HASH:'x'}])
  for(const path of ['/owner/status','/mcp','/authorize','/.well-known/oauth-protected-resource'])
   assert.equal((await server(env).call(path,{key:KEY})).status,503);
});

test('owner addresses and ChatGPT tools refuse anyone without the right access',async()=>{
 const s=server(),{access_token:token}=await connect(s);
 for(const key of [undefined,'wrong',token]){
  for(const path of ['/owner/status','/owner/photo'])assert.equal((await s.call(path,{key})).status,401);
  for(const path of ['/owner/request','/owner/discard','/owner/next'])assert.equal((await s.call(path,{key,json:job(7)})).status,401);
 }
 for(const key of [KEY,SECOND])assert.equal((await s.call('/owner/status',{key})).status,200);
 for(const key of [undefined,'wrong',KEY])assert.equal((await s.call('/mcp',{key,json:{jsonrpc:'2.0',id:1,method:'tools/list'}})).status,401);
 assert.deepEqual((await rpc(s,token,'tools/list')).result.tools.map(x=>x.name),['get_next_player','save_player_photo']);
});

test('ChatGPT connects once per code, only from chatgpt.com, and renews its access',async()=>{
 const s=server();
 assert.equal((await s.call('/register',{json:{redirect_uris:['https://evil.test/connector/oauth/x']}})).status,400);
 assert.equal((await s.call('/register',{json:{redirect_uris:[REDIRECT]}})).status,201);
 assert.equal((await s.call('/authorize',{form:{...authorization,redirect_uri:'https://evil.test/',pair:CODE}})).status,400);
 assert.equal((await s.call('/authorize',{form:{...authorization,pair:CODE},headers:{origin:'https://evil.test'}})).status,403);
 assert.notEqual((await s.call('/authorize',{form:{...authorization,pair:'wrong'}})).status,302);
 const first=await connect(s);
 assert.notEqual((await s.call('/authorize',{form:{...authorization,pair:CODE}})).status,302,'the code was already used');
 const renewed=await (await s.call('/token',{form:{client_id:authorization.client_id,grant_type:'refresh_token',refresh_token:first.refresh_token}})).json();
 assert.equal((await rpc(s,first.access_token,'ping')).error,'unauthorized');
 assert.deepEqual((await rpc(s,renewed.access_token,'ping')).result,{});
});

test('a new server has nothing to generate and keeps no request it could not deliver',async()=>{
 const s=server(),token=(await connect(s)).access_token,empty=await s.status();
 assert.deepEqual([empty.player_id,empty.waiting,empty.listening,empty.photos],[null,false,false,[]]);
 assert.equal((await tool(s,token,'get_next_player')).state,'complete');
 assert.equal((await send(s,token,job(7))).error,'wrong_player');
 const refused=await s.call('/owner/request',{key:KEY,json:job(7)});
 assert.equal(refused.status,200);assert.equal((await refused.json()).delivered,false);
 assert.equal((await s.status()).waiting,false);
 assert.equal((await s.call('/owner/request',{key:KEY,json:{...job(7),image_prompt:'short'}})).status,400);
});

test('subscriptions accept only OpenAI addresses',async()=>{
 const s=server(),token=(await connect(s)).access_token;
 for(const url of ['https://evil.test/','http://hooks.openai.com/','https://openai.com.evil.test/'])assert.equal((await subscribe(s,token,url)).error.code,-32602);
 assert.equal((await s.status()).listening,false);
 assert.ok((await subscribe(s,token)).result.refreshBefore);
 assert.equal((await s.status()).listening,true);assert.ok(s.web.signed);
 await rpc(s,token,'events/unsubscribe',{name:EVENT,delivery:{url:HOOK}});
 assert.equal((await s.status()).listening,false);
});

test('one request at a time, exact text out, exact photo back',async()=>{
 const {s,token}=await ready(),player=job(7);
 s.web.file=png(3,2_100_000);
 assert.equal((await s.call('/owner/request',{key:KEY,json:player})).status,202);
 assert.equal(s.web.events.length,1);assert.equal(s.web.events[0].data.player_id,7);assert.ok(s.web.signed);
 assert.equal((await s.call('/owner/request',{key:KEY,json:job(8)})).status,409);
 const next=await tool(s,token,'get_next_player');
 assert.deepEqual(next,{state:'ready',...player,aspect_ratio:'3:4'});
 assert.equal((await send(s,token,job(8))).error,'wrong_player');
 assert.equal((await send(s,token,player,'https://evil.test/a.png')).error,'file_source_not_allowed');
 const original=s.web.file;s.web.file=Buffer.from('<html>not an image</html>');
 assert.equal((await send(s,token,player)).error,'not_an_image');
 s.web.file=Buffer.alloc(20971521);assert.equal((await send(s,token,player)).error,'too_large');
 s.web.file=original;
 const saved=await send(s,token,player);
 assert.deepEqual([saved.state,saved.width,saved.height,saved.sha256],['received',768,1024,sha(original)]);
 assert.equal((await send(s,token,player)).already,true);
 assert.equal((await tool(s,token,'get_next_player')).state,'complete');
 const photo=await s.call('/owner/photo?sha256='+saved.sha256,{key:KEY});
 assert.equal(photo.headers.get('content-type'),'image/png');
 assert.equal(sha(Buffer.from(await photo.arrayBuffer())),sha(original));
});

test('several photos wait together; discarding one removes only its pixels',async()=>{
 const {s,token}=await ready(),hashes=[];
 for(const id of [7,8,9]){
  s.web.file=png(id);
  assert.equal((await s.call('/owner/request',{key:KEY,json:job(id)})).status,202);
  hashes.push((await send(s,token,job(id))).sha256);
 }
 const waiting=async()=>(await s.status()).photos.map(x=>x.player_id);
 assert.deepEqual(await waiting(),[7,8,9]);
 assert.equal((await s.call('/owner/discard',{key:KEY,json:{sha256:hashes[1]}})).status,200);
 assert.deepEqual(await waiting(),[7,9]);
 assert.equal((await s.call('/owner/photo?sha256='+hashes[1],{key:KEY})).status,404);
 assert.equal((await s.call('/owner/discard',{key:KEY,json:{sha256:hashes[1]}})).status,404);
 assert.equal(sha(Buffer.from(await (await s.call('/owner/photo?sha256='+hashes[0],{key:KEY})).arrayBuffer())),hashes[0]);
 s.web.hookStatus=410;
 assert.equal((await (await s.call('/owner/request',{key:KEY,json:job(7)})).json()).delivered,false);
 assert.deepEqual(await waiting(),[7,9],'an undelivered request changes nothing');
 s.web.hookStatus=200;
 assert.equal((await s.call('/owner/request',{key:KEY,json:job(7)})).status,202);
 assert.deepEqual(await waiting(),[9],'a new request for the same player replaces the old photo');
});

test('storage written by the first version stays readable',async()=>{
 const s=server(),bytes=png(5),photo={type:'image/png',bytes:bytes.length,sha256:sha(bytes),parts:1,player_id:2301,appearance_fingerprint:'0'.repeat(16)};
 // The first photo predates stored requests: it has no job and its pixels use the "b" prefix.
 s.saved.set('photo2',photo);s.saved.set('b0',new Uint8Array(bytes));
 s.saved.set('round',3);s.saved.set('job3',{...job(8),aspect_ratio:'3:4'});
 const status=await s.status();
 assert.deepEqual([status.request,status.player_id,status.photos.map(x=>x.player_id)],[3,8,[2301]]);
 assert.equal(sha(Buffer.from(await (await s.call('/owner/photo?sha256='+photo.sha256,{key:KEY})).arrayBuffer())),photo.sha256);
});
