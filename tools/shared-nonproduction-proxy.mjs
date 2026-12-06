// Server-only opt-in bridge to the single shared nonproduction account/world DB.
import {request as httpsRequest} from 'node:https';
import {isIP} from 'node:net';
import {accountClubRoleMethod} from '../backend/src/account-club-role-routes.mjs';
import {isTrainingTransportPath} from '../backend/src/api-route-inventory.mjs';
import {isPublicMatchId,referenceFromPublicMatch} from '../assets/match-references.mjs';
// Keep ordinary private responses tightly bounded. Player previews contain up to
// 1000 full player records, so only these exact protected routes get a larger cap.
// Match-day finalization may stage 100+ V2 fixtures before returning; keep
// ordinary proxy requests short, but do not abandon a committed day at 15 s.
export const upstreamTimeoutMs=(path,method)=>
 path==='/api/admin/seasons/advance'&&method==='POST'?120000:15000;
import {protectedResponseLimit} from '../backend/src/api-response-bounds.mjs';
export {protectedResponseLimit};
const legacyDenominationHeader='x-fa-cc-denomination';
const fail=res=>{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":{"code":"environment_unavailable"}}');return true};
const forbidden=res=>{res.writeHead(403,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":{"code":"forbidden"}}');return true};
export function sendSharedHttps(url,{method='GET',headers={},body=Buffer.alloc(0),limit=65536,timeoutMs=15000}={}){
 return new Promise((resolve,reject)=>{
  const request=httpsRequest(url,{method,headers},response=>{
   const chunks=[];let length=0;
   response.on('data',chunk=>{length+=chunk.length;if(length>limit)request.destroy(new Error('response too large'));else chunks.push(chunk)});
   response.on('error',reject);
   response.on('end',()=>{if(response.complete)resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks)});else reject(new Error('incomplete response'))});
  });
  const timer=setTimeout(()=>request.destroy(new Error('upstream timeout')),timeoutMs);
  request.on('close',()=>clearTimeout(timer));request.on('error',reject);request.end(body);
 });
}
function targetOrigin(target){
 const url=new URL(target);
 if(url.protocol!=='https:'||url.origin!==target||url.username||url.password||url.search||url.hash||url.pathname!=='/'||isIP(url.hostname.replace(/^\[|\]$/g,''))||!url.hostname.includes('.')||url.hostname.endsWith('.localhost')||url.hostname.endsWith('.local'))throw Error('invalid target');
 return url;
}
export function localCookie(value){
 if(value===undefined)return '';
 if(typeof value!=='string')throw Error('invalid cookie');
 const cookies=value.split(';').map(v=>v.trim()).filter(v=>v.startsWith('fa_player_local=')||v.startsWith('fc_player_local='));
 if(cookies.length>1||cookies.length===1&&!/^f[ac]_player_local=[a-f0-9]{64}$/.test(cookies[0]))throw Error('invalid cookie');
 return cookies.length?(cookies[0].startsWith('fc_player_local=')?'__Host-fc_player=':'__Host-fa_player=')+cookies[0].split('=')[1]:'';
}
function responseCookie(values,session){
 if(values===undefined)return undefined;
 if(!Array.isArray(values)||values.length!==1)throw Error('unexpected cookie');
 const parts=values[0].split(';').map(v=>v.trim());
 if(parts.length!==6||!/^__Host-f[ac]_player=(?:[a-f0-9]{64})?$/.test(parts[0]))throw Error('invalid cookie');
 // Reader-first bridge must not silently switch aliases or introduce a canonical
 // cookie to a legacy/no-cookie client. A later rollout owns that protocol.
 const expected=session.startsWith('__Host-fc_player=')?'__Host-fc_player=':'__Host-fa_player=';
 if(!parts[0].startsWith(expected))throw Error('unexpected cookie alias');
 const attrs=parts.slice(1);
 if(new Set(attrs).size!==5||!['Secure','HttpOnly','SameSite=Strict','Path=/'].every(v=>attrs.includes(v)))throw Error('unsafe cookie');
 const age=attrs.find(v=>/^Max-Age=(?:0|2592000)$/.test(v));
 if(!age||(parts[0].endsWith('='))!==(age==='Max-Age=0'))throw Error('invalid lifetime');
 return [`${parts[0].startsWith('__Host-fc_player=')?'fc_player_local':'fa_player_local'}=${parts[0].split('=')[1]}; HttpOnly; SameSite=Strict; Path=/; ${age}`];
}
function validResponse(response,limit){
 if(!response||!Number.isInteger(response.status)||response.status<200||response.status>=300&&response.status<400||response.status>599||!Buffer.isBuffer(response.body)||response.body.length>limit)throw Error('invalid response');
 return response;
}
// The HTML first paint may read only the anonymous public world, with the same
// environment handshake as API proxying. No credential or operator mutation.
export async function readSharedPublicWorld(target,{send=sendSharedHttps,timeoutMs=2500}={}){
 try{
  const url=targetOrigin(target),marker={'x-fa-expected-pool':'dev-preview'};
  const handshake=validResponse(await send(new URL('/api/dev/environment',url),{headers:marker,limit:1024,timeoutMs}),1024);
  if(handshake.status!==200)return null;
  const env=JSON.parse(handshake.body.toString('utf8'));
  if(!env||env.schemaVersion!==1||env.pool!=='dev-preview'||env.origin!==url.origin||env.sharedWorld!==true||env.separateSignIn!==true)return null;
  const response=validResponse(await send(new URL('/api/world',url),{headers:marker,limit:4096,timeoutMs}),4096);
  return response.status===200?JSON.parse(response.body.toString('utf8'))?.world??null:null;
 }catch{return null}
}
/** Read-only preflight used by the opt-in shared DEV launcher: never starts a
 * frontend pointed at an incompatible/missing Players API or an unsafe pool.
 * It sends no cookies, CSRF tokens, credentials or writes. */
export async function verifySharedPreviewReadiness(target,{send=sendSharedHttps,timeoutMs=5000}={}){
 try{
  const url=targetOrigin(target),headers={'x-fa-expected-pool':'dev-preview'};
  const probe=async(path,limit)=>{
   const reply=validResponse(await send(new URL(path,url),{method:'GET',headers,limit,timeoutMs}),limit);
   if(reply.status!==200)return null;
   return JSON.parse(reply.body.toString('utf8'));
  };
  const env=await probe('/api/dev/environment',1024);
  if(!env||env.schemaVersion!==1||env.pool!=='dev-preview'||env.origin!==url.origin||
     env.sharedWorld!==true||env.separateSignIn!==true)
   return {ready:false,reason:'environment_handshake_unavailable'};
  const world=await probe('/api/world',4096);
  if(!world||!world.world||typeof world.world!=='object'||typeof world.world.generation!=='string')
   return {ready:false,reason:'world_api_unavailable'};
  const directory=await probe('/api/players?offset=0',524288);
  if(!directory||!Number.isSafeInteger(directory.count)||directory.count<0||
     directory.page!==1||!Array.isArray(directory.players)||
     directory.players.length!==Math.min(directory.count,50)||
     directory.players.some(player=>!Number.isSafeInteger(player?.id)||player.id<1))
   return {ready:false,reason:'players_api_unavailable'};
  return {ready:true,count:directory.count};
 }catch{return {ready:false,reason:'shared_preview_unreachable'}}
}
export async function proxySharedNonproduction(req,res,{target,path,body,publicRead,send=sendSharedHttps,privateResponse}){
 // The optional response policy is supplied only by a caller that has
 // already admitted a private intent. Registered routes use the default.
 const respond=async(status,denomination,payload)=>{
  const response=privateResponse(status,denomination,payload);
  const bytes=Buffer.from(await response.arrayBuffer());
  res.writeHead(response.status,Object.fromEntries(response.headers));
  res.end(bytes);return true;
 };
 const reject=()=>privateResponse?respond(403,null,null):forbidden(res);
 const unavailable=()=>privateResponse?respond(503,null,null):fail(res);
 let url,session;
 try{url=targetOrigin(target)}catch{return unavailable()}
 // The caller already validates loopback socket, Host, method, path and body bound.
 // Private endpoints additionally require app.localhost, and POST requires exact Origin.
 const origin=`http://${req.headers.host}`;
 if(!publicRead&&!/^app\.localhost(?::\d{1,5})?$/.test(req.headers.host||''))return reject();
 if((req.method==='POST'||req.headers.origin!==undefined)&&req.headers.origin!==origin)return reject();
 try{session=publicRead?'':localCookie(req.headers.cookie)}catch{return reject()}
 try{
  const marker={'x-fa-expected-pool':'dev-preview'};
  const handshake=validResponse(await send(new URL('/api/dev/environment',url),{headers:{...marker},limit:1024}),1024);
  if(handshake.status!==200)throw Error('handshake rejected');
  const context=JSON.parse(handshake.body.toString('utf8'));
  if(!context||context.schemaVersion!==1||context.pool!=='dev-preview'||context.origin!==url.origin||context.sharedWorld!==true||context.separateSignIn!==true)throw Error('wrong environment');
  const headers={...marker};
  if(!publicRead){
   headers.origin=url.origin;
   for(const key of ['content-type','x-csrf-token','idempotency-key','accept-language'])if(req.headers[key]!==undefined)headers[key]=req.headers[key];
   if(session)headers.cookie=session;
  }
  if(body.length)headers['content-length']=body.length;
  const maxResponseBytes=protectedResponseLimit(path,publicRead);
  const result=validResponse(await send(new URL(path,url),{method:req.method,headers,body,limit:maxResponseBytes,timeoutMs:upstreamTimeoutMs(path,req.method)}),maxResponseBytes);
  const payload=JSON.parse(privateResponse?new TextDecoder('utf-8',{fatal:true}).decode(result.body):result.body.toString('utf8'));
  if(privateResponse){
   const denomination=result.headers['x-fc-cc-denomination'];
   const legacy=result.headers[legacyDenominationHeader];
   return await respond(result.status,typeof denomination==='string'&&(legacy===undefined||legacy===denomination)?denomination:null,payload);
  }
  const out={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  if(!publicRead&&(/^\/api\/account\/inbox(?:[/?]|$)/.test(path)||accountClubRoleMethod(path)||isTrainingTransportPath(path)))Object.assign(out,{'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Vary':'Cookie'});
  if(!publicRead){
   const cookie=responseCookie(result.headers['set-cookie'],session);if(cookie)out['set-cookie']=cookie;
   for(const key of ['retry-after','allow'])if(typeof result.headers[key]==='string')out[key]=result.headers[key];
   if(isTrainingTransportPath(path)&&typeof result.headers['x-csrf-token']==='string')out['X-CSRF-Token']=result.headers['x-csrf-token'];
  }
  if(publicRead&&/^\/api\/players\/[1-9][0-9]*$/.test(path)){
     const canonical=result.headers['x-fc-cc-denomination'],legacy=result.headers[legacyDenominationHeader];
     const version='cc-denomination-v2';
     if((canonical===undefined||canonical===version)&&(legacy===undefined||legacy===version)){
      if(canonical===version)out['X-FC-CC-Denomination']=version;
      if(legacy===version)out['X-FA-CC-Denomination']=version;
     }
    }
  res.writeHead(result.status,out);res.end(result.body);return true;
 }catch{return unavailable()}
}

/**
 * Read an anonymous, publication-verified match on the *same* authorized
 * shared Preview pool as /api/world. No cookies, commands or caller headers.
 */
export async function readSharedPublicMatch(target,matchId,{send=sendSharedHttps,timeoutMs=2500}={}){
 if(!isPublicMatchId(matchId))return null;
 try{
  const url=targetOrigin(target),marker={'x-fa-expected-pool':'dev-preview'};
  const handshake=validResponse(await send(new URL('/api/dev/environment',url),
   {headers:marker,limit:1024,timeoutMs}),1024);
  if(handshake.status!==200)return null;
  const env=JSON.parse(handshake.body.toString('utf8'));
  if(!env||env.schemaVersion!==1||env.pool!=='dev-preview'||env.origin!==url.origin||
     env.sharedWorld!==true||env.separateSignIn!==true)return null;
  const response=validResponse(await send(new URL('/api/matches/'+matchId,url),
   {headers:marker,limit:16384,timeoutMs}),16384);
  if(response.status!==200)return null;
  const payload=JSON.parse(response.body.toString('utf8'));
  return referenceFromPublicMatch(payload,matchId)?payload:null;
 }catch{return null}
}
