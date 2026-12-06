// Fixed-upstream DEV API bridge: LAN opt-in allows anonymous public GETs only.
// Operator and Player endpoints always require loopback; never published.
import {proxySharedNonproduction,protectedResponseLimit,upstreamTimeoutMs,localCookie} from './shared-nonproduction-proxy.mjs';
import {accountClubRoleMethod} from '../backend/src/account-club-role-routes.mjs';
import {DEV_OPERATOR_MAX_BYTES,DEV_OPERATOR_TIMEOUT_MS} from '../backend/src/dev-operator-wire.mjs';
import {ADMIN_ROUTE_METHODS,ACCOUNT_ROUTE_METHODS,staticRouteMethod,isTrainingTransportPath} from '../backend/src/api-route-inventory.mjs';
import {isAllowedPublicPlayersPath} from '../backend/src/public-players-filters.mjs';
import {parseMatchDirectoryQuery,parseMatchContextQuery,parsePlayerMatchesQuery} from '../backend/src/public-match-query.mjs';
import {request as httpRequest} from 'node:http';
import {networkInterfaces} from 'node:os';
const loopback=address=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address);
const hostPattern=/^(?:localhost|app\.localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/;
const ipv4=value=>{
 const v=String(value||'').replace(/^::ffff:/,'');
 const parts=v.split('.');
 return parts.length===4&&parts.every(p=>/^\d{1,3}$/.test(p)&&Number(p)<=255)?parts.map(Number).join('.'):null;
};
const privateIPv4=value=>{
 const ip=ipv4(value);if(!ip)return false;
 const [a,b]=ip.split('.').map(Number);
 return a===10||a===172&&b>=16&&b<=31||a===192&&b===168;
};
// Host must be an actual local interface, not an arbitrary private Host header.
const lanHostAllowed=(host,lanHosts)=>{
 const address=/^((?:\d{1,3}\.){3}\d{1,3}):2000$/.exec(host||'')?.[1];
 if(!address||!privateIPv4(address))return false;
 const known=lanHosts??Object.values(networkInterfaces()).flatMap(items=>(items||[]).filter(x=>x.family==='IPv4'&&!x.internal).map(x=>x.address));
 return known.some(ip=>ipv4(ip)===ipv4(address));
};
const legacyDenominationHeader='x-fa-cc-denomination';
const reply=(res,status,code)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:{code}}));return true};
export async function proxyAdminApi(req,res,{target=process.env.FC_ADMIN_API_TARGET,pool=process.env.FC_ADMIN_API_POOL,send,lanEnabled=process.env.FC_DEV_LAN==='1',lanHosts=null,operatorSource=process.env.FC_DEV_OPERATOR_SOURCE,requestUpstream=httpRequest,financeLocalEnabled=process.env.FC_PRIVATE_FINANCE_HTTP==='local',financePreviewFixture=false}={}){
 const raw=req.url||'';
 if(!/^\/api\/(?:world(?:$|[?/#])|admin(?:\/|$)|account(?:\/|$)|competitions(?:\/|$)|calendar(?:\/|$)|dev(?:\/|$)|clubs(?:\/|$)|players(?:[/?]|$)|profiles(?:[/?]|$)|matches(?:[/?]|$))/.test(raw))return false;
 const shared=pool==='dev-preview';
 // The Preview path is test-only and cannot use the default network transport.
 // Local activation requires independent explicit proxy and Worker opt-ins.
 const financeNamespace=/^\/api\/(?:account\/wallet|clubs\/[^/?]+\/finances)(?:[/?]|$)/.test(raw);
 if(financeNamespace&&(!shared&&financeLocalEnabled||shared&&financePreviewFixture&&typeof send==='function'))
  return proxyPrivateFinance(req,res,{target,shared,send,requestUpstream,raw});
 if(!target)return false;
 // Validate original text too: URL normalizes alternative numeric IP spellings.
 if(!shared&&!/^http:\/\/(?:127\.0\.0\.1|\[::1\]):[1-9][0-9]{0,4}\/?$/.test(target))return reply(res,503,'admin_unavailable');
 let url;try{url=new URL(target)}catch{return reply(res,503,'admin_unavailable')}
 const clubHistory=/^\/api\/clubs\/((?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40))\/history$/.test(raw);
 // #553: match only the canonical anonymous club-season fixtures GET.
 const clubFixtures=/^\/api\/clubs\/((?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40))\/seasons\/([1-9][0-9]*)\/fixtures$/.exec(raw);
 const clubFixturesRead=!!clubFixtures&&Number.isSafeInteger(Number(clubFixtures[2]));
 const clubRoster=/^\/api\/clubs\/((?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40))\/roster(?:(?:\/contracts)?|\/stats(?:\?season=(?:0|[1-9][0-9]{0,8}))?)$/.test(raw);
 const singlePlayerMatch=/^\/api\/players\/([1-9][0-9]*)$/.exec(raw);
 const singlePlayer=!!singlePlayerMatch&&Number.isSafeInteger(Number(singlePlayerMatch[1]));
 // #578: allow exact numeric Player Detail Stats reads through both local
 // and shared DEV bridges. No query, suffix or encoded path is authorized.
 const playerContractMatch=/^\/api\/players\/([1-9][0-9]*)\/contracts$/.exec(raw);
 const playerContractRead=!!playerContractMatch&&Number.isSafeInteger(Number(playerContractMatch[1]));
 const playerStatsMatch=/^\/api\/players\/([1-9][0-9]*)\/stats$/.exec(raw);
 const singlePlayerStats=!!playerStatsMatch&&Number.isSafeInteger(Number(playerStatsMatch[1]));
 const matchesPlayer=/^\/api\/players\/([1-9][0-9]*)\/matches(?:\?(.*))?$/.exec(raw);
 const playerMatchesRead=!!matchesPlayer&&Number.isSafeInteger(Number(matchesPlayer[1]))&&(()=>{
  try{parsePlayerMatchesQuery(matchesPlayer[2]===undefined?'':'?'+matchesPlayer[2]);return true}catch{return false}
 })();
 // D12: canonical public read only; reject encoded/extra/duplicate filters.
 const progression=/^\/api\/players\/([1-9][0-9]*)\/progression(?:\?([A-Za-z0-9_=&]+))?$/.exec(raw);
 const progressionRead=!!progression&&Number.isSafeInteger(Number(progression[1]))&&(()=>{
  if(progression[2]===undefined)return true;
  const q=new URLSearchParams(progression[2]),keys=[...q.keys()];
  if(keys.some(k=>!['view','period','season'].includes(k))||new Set(keys).size!==keys.length)return false;
  // Reject empty segments and noncanonical pairs before URL normalization.
  if(progression[2].split('&').some(s=>!/^[a-z]+=[A-Za-z0-9_]+$/.test(s)))return false;
  const view=q.get('view')??'chart',period=q.get('period')??'season',season=q.get('season');
  if(view==='overview')return !q.has('period')&&!q.has('season');
  return view==='chart'&&['season','all_time','last_7','last_28','last_24h'].includes(period)&&
   (season===null||(period==='season'&&/^(?:0|[1-9][0-9]*)$/.test(season)&&Number.isSafeInteger(Number(season))));
 })();
 const playersRead=isAllowedPublicPlayersPath(raw)||singlePlayer||singlePlayerStats||playerMatchesRead||playerContractRead||progressionRead;
 // #612: official published match lists and numeric match details are public GETs.
 // Keep the proxy as strict as the Worker; reject unsafe, encoded and query paths.
 const matchList=/^\/api\/matches\/seasons\/([1-9][0-9]*)\/competitions\/((?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12]))$/.exec(raw);
 const matchDetail=/^\/api\/matches\/([1-9][0-9]*)(?:\/(?:stats|events))?$/.exec(raw);
 const directoryRead=raw.startsWith('/api/matches?')&&(()=>{
  try{parseMatchDirectoryQuery(raw.slice('/api/matches'.length));return true}catch{return false}
 })();
 const matchContext=/^\/api\/matches\/([1-9][0-9]*)\/context(\?.*)$/.exec(raw);
 const matchContextRead=!!matchContext&&Number.isSafeInteger(Number(matchContext[1]))&&(()=>{
  try{parseMatchContextQuery(matchContext[2]);return true}catch{return false}
 })();
 const matchesRead=directoryRead||matchContextRead||(!!matchList&&Number.isSafeInteger(Number(matchList[1])))||
  (!!matchDetail&&Number.isSafeInteger(Number(matchDetail[1])));
 // Contracts is a protected Admin route. Forward only the exact, bounded GET
 // filters the Worker understands; never turn it into an anonymous LAN read.
 const contractsListQuery=req.method==='GET'&&
  /^\/api\/admin\/contracts\?(?:page=[1-9][0-9]{0,3}|playerId=[1-9][0-9]{0,15})$/.test(raw)&&
  (!raw.includes('?playerId=')||Number.isSafeInteger(Number(raw.slice(raw.indexOf('=')+1))));
 const contractsPath=contractsListQuery?'/api/admin/contracts':raw;
 // Protected licensee lookup: only a canonical, single encoded q value may pass.
 // This does not widen anonymous or LAN access, and prevents query/path ambiguity.
 const licenseAccountPrefix='/api/admin/club-licenses/accounts?q=';
 const licenseAccountQuery=req.method==='GET'&&raw.startsWith(licenseAccountPrefix)&&(()=>{
  const encoded=raw.slice(licenseAccountPrefix.length);
  if(!encoded||encoded.length>1440)return false;
  try{
   const decoded=decodeURIComponent(encoded);
   return decoded.length>=2&&decoded.length<=120&&decoded===decoded.trim()&&
    !/[\x00-\x1f]/.test(decoded)&&encodeURIComponent(decoded)===encoded;
  }catch{return false}
 })();
 // Protected economy GET query envelope; semantic validation stays in Worker.
 const economyQuery=req.method==='GET'&&raw.length<=1024&&(()=>{
  const match=/^\/api\/admin\/economy\/(summary|reconciliation|clubs|ledger)\?([A-Za-z0-9_=&:%-]+)$/.exec(raw);
  if(!match)return false;
  const keys={summary:['season','view'],reconciliation:[],clubs:['page','checkpoint','country','club','status'],ledger:['cursor','checkpoint','season','day','purpose','accountKind','reversal','from','to']}[match[1]];
  const q=new URLSearchParams(match[2]);
  const shapes={season:/^[1-9][0-9]{0,9}$/,view:/^periods$/,page:/^[1-7]$/,checkpoint:/^[0-9a-f]{64}$/,country:/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)$/,club:/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/,status:/^(?:ready|uninitialized)$/,cursor:/^[1-9][0-9]{0,14}:[0-9a-f-]{36}$/i,day:/^(?:[0-9]|[1-4][0-9]|5[0-6])$/,purpose:/^[A-Z_]{1,40}$/,accountKind:/^(?:CLUB_TREASURY|USER_WALLET|PLATFORM_RESERVE|ISSUANCE_CONTROL)$/,reversal:/^(?:reversal|reversed|unreversed)$/,from:/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,to:/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/};
  for(const segment of match[2].split('&')){
   const pair=/^([A-Za-z]+)=([A-Za-z0-9_:-]+|[0-9]+%3A[0-9a-f-]+)$/.exec(segment);
   if(!pair)return false;
   const [,key]=pair,value=q.get(key);
   if(q.getAll(key).length!==1)return false;
   if(key==='season'&&Number(value)>1000000000)return false;
   if(!keys.includes(key)||!(key==='season'&&match[1]==='ledger'?/^(?:0|[1-9][0-9]{0,9})$/:shapes[key]).test(value))return false;
  }
  if(q.has('view')&&!q.has('season')||(q.has('cursor')||q.has('page')&&q.get('page')!=='1')&&!q.has('checkpoint'))return false;
  return true;
 })();
 // Private account Inbox: only bounded canonical query values and UUID paths.
 const inboxList=raw==='/api/account/inbox'||/^\/api\/account\/inbox\?(?:filter=(?:all|unread)|limit=(?:[1-9]|[1-4][0-9]|50)|cursor=[1-9][0-9]{0,14}\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:&(?:filter=(?:all|unread)|limit=(?:[1-9]|[1-4][0-9]|50)|cursor=[1-9][0-9]{0,14}\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})){0,2}$/.test(raw)&&(()=>{
  const keys=raw.split('?')[1].split('&').map(v=>v.split('=')[0]);return new Set(keys).size===keys.length;
 })();
 const inboxDetail=/^\/api\/account\/inbox\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/read)?$/.exec(raw);
 const inboxMethod=inboxList?'GET':inboxDetail?(inboxDetail[1]?'POST':'GET'):null;
 const matchesAdminQuery=req.method==='GET'&&/^\/api\/admin\/matches\?(?:season|competition|status|cursor)=[A-Za-z0-9._-]+(?:&(?:season|competition|status|cursor)=[A-Za-z0-9._-]+){0,3}$/.test(raw)&&raw.length<=512&&(()=>{
  const q=new URLSearchParams(raw.slice('/api/admin/matches'.length));
  for(const [key,value] of q){
   if(q.getAll(key).length!==1)return false;
   if(key==='season'&&(!/^(?:0|[1-9][0-9]*)$/.test(value)||!Number.isSafeInteger(Number(value))))return false;
   if(key==='competition'&&!/^(?:all|(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])$/.test(value))return false;
   if(key==='status'&&!/^(?:all|scheduled|awaiting_participants|completed|evidence_unavailable)$/.test(value))return false;
   if(key==='cursor'&&value.length>180)return false;
  }
  return true;
 })();
 const auditQuery=req.method==='GET'&&raw.startsWith('/api/admin/audit?')&&raw.length<=1024&&(()=>{
  const encoded=raw.slice('/api/admin/audit?'.length);
  if(!/^(?:[a-z]+=[A-Za-z0-9._:%-]+)(?:&[a-z]+=[A-Za-z0-9._:%-]+)*$/.test(encoded))return false;
  const q=new URLSearchParams(encoded),allowed=['category','operation','from','to','id','cursor','outcome'];
  for(const [key,value] of q)if(!allowed.includes(key)||q.getAll(key).length!==1||!value||!(/^[A-Za-z0-9._:|-]+$/.test(value)))return false;
  return true;
 })();
 const adminPath=auditQuery?'/api/admin/audit':matchesAdminQuery?'/api/admin/matches':economyQuery?raw.split('?')[0]:licenseAccountQuery?'/api/admin/club-licenses/accounts':contractsPath;
 const profileRead=/^\/api\/profiles\/[A-Za-z0-9_]{3,24}$/.test(raw);
 const publicRead=profileRead||raw==='/api/world/history'||playersRead||matchesRead||clubRoster||clubHistory||clubFixturesRead||/^\/api\/competitions\/(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])\/seasons\/[1-9][0-9]{0,8}$/.test(raw)||/^\/api\/calendar\/seasons\/[1-9][0-9]{0,8}\/days\/(?:[1-9]|[1-4][0-9]|5[0-6])$/.test(raw);
 // #581: exact anonymous World History archive GET (no query, suffix or cookie).
 const anonymousRead=publicRead||raw==='/api/world'||raw==='/api/world/history';
 const localClient=loopback(req.socket.remoteAddress)&&hostPattern.test(req.headers.host||'');
 const lanPublic=lanEnabled&&anonymousRead&&req.method==='GET'&&privateIPv4(req.socket.remoteAddress)&&lanHostAllowed(req.headers.host,lanHosts);
 if(!(localClient||lanPublic)||(raw.includes('%')&&!playersRead&&!licenseAccountQuery&&!economyQuery&&!auditQuery)||raw.includes('\\')||(raw.includes('?')&&!directoryRead&&!matchContextRead&&!playersRead&&!clubRoster&&!contractsListQuery&&!licenseAccountQuery&&!economyQuery&&!matchesAdminQuery&&!inboxList&&!auditQuery)||raw.includes('#')||/\/\.{1,2}(?:\/|$)/.test(raw))return reply(res,403,'forbidden');
 // Only the explicit shared-D1 loopback launcher may proxy the operator.
 const devOperator=raw==='/api/dev/operator'&&localClient&&!shared&&!lanEnabled&&
  req.headers.host==='app.localhost:2000'&&target.replace(/\/$/,'')==='http://127.0.0.1:8787'&&
  typeof operatorSource==='string'&&/^[a-f0-9]{40}$/.test(operatorSource);
 // Local delivery inbox is not a shared Preview browser route.
 const inbox=!shared&&raw==='/api/dev/inbox';
 const training=isTrainingTransportPath(raw);
 const player=raw.startsWith('/api/account/')||training;
 const clubRoleMethod=accountClubRoleMethod(raw);
 if(player&&!/^app\.localhost(?::\d{1,5})?$/.test(req.headers.host||''))return reply(res,403,'forbidden');
 const method=anonymousRead||inbox?'GET':devOperator?'GET|POST':staticRouteMethod(ADMIN_ROUTE_METHODS,adminPath)??staticRouteMethod(ACCOUNT_ROUTE_METHODS,raw)??clubRoleMethod??(training?'GET|POST':undefined)??inboxMethod;
 if(!method)return reply(res,404,'not_found');
 if(method==='GET|POST'?!['GET','POST'].includes(req.method):req.method!==method)return reply(res,405,'method_not_allowed');
 if((clubRoleMethod||training)&&(req.method==='POST'||req.headers.origin!==undefined)&&req.headers.origin!==`http://${req.headers.host}`)return reply(res,403,'forbidden');
 const chunks=[];let length=0;
 try{for await(const chunk of req){length+=chunk.length;if(length>(devOperator?DEV_OPERATOR_MAX_BYTES:training?256*1024:4096))return reply(res,413,'request_too_large');chunks.push(chunk)}}catch{return reply(res,400,'invalid_request')}
 const headers={};for(const key of anonymousRead?[]:['origin','content-type','cookie','x-csrf-token','idempotency-key','accept'])if(req.headers[key]!==undefined)headers[key]=req.headers[key];
 // Preserve the validated external loopback host for the Worker's exact-origin check.
 if(!publicRead)headers.host=req.headers.host;
 const body=Buffer.concat(chunks);if(anonymousRead&&body.length)return reply(res,400,'invalid_request');
 if(shared)return proxySharedNonproduction(req,res,{target,path:raw,body,publicRead:anonymousRead,send});
 const maxResponseBytes=devOperator?DEV_OPERATOR_MAX_BYTES:protectedResponseLimit(raw,anonymousRead);
 if(body.length)headers['content-length']=body.length;
 return new Promise(resolve=>{
  // Internal transport dependency for isolated tests; target admission above is unchanged.
  const upstream=requestUpstream({hostname:url.hostname.replace(/^\[|\]$/g,''),port:url.port,path:raw,method:req.method,headers,timeout:devOperator?DEV_OPERATOR_TIMEOUT_MS:upstreamTimeoutMs(raw,req.method)},response=>{
   const parts=[];let bytes=0;
   response.on('data',chunk=>{bytes+=chunk.length;if(bytes>maxResponseBytes)upstream.destroy(new Error('response too large'));else parts.push(chunk)});
   response.on('end',()=>{
    if(res.writableEnded)return;
    if(!response.complete||bytes>maxResponseBytes){resolve(reply(res,503,'admin_unavailable'));return}
    if(response.statusCode>=300&&response.statusCode<400){resolve(reply(res,503,'admin_unavailable'));return}
    const out={'Content-Type':inbox&&response.headers['content-type']?.startsWith('text/html')?'text/html; charset=utf-8':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    if(inboxMethod||clubRoleMethod||training)Object.assign(out,{'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Vary':'Cookie'});
    if(inbox&&response.headers['content-security-policy'])out['Content-Security-Policy']=response.headers['content-security-policy'];
    for(const key of anonymousRead?[]:['set-cookie','retry-after','allow'])if(response.headers[key]!==undefined)out[key]=response.headers[key];
    if(training&&typeof response.headers['x-csrf-token']==='string')out['X-CSRF-Token']=response.headers['x-csrf-token'];
    if(singlePlayer){
     const canonical=response.headers['x-fc-cc-denomination'],legacy=response.headers[legacyDenominationHeader];
     const version='cc-denomination-v2';
     if((canonical===undefined||canonical===version)&&(legacy===undefined||legacy===version)){
      if(canonical===version)out['X-FC-CC-Denomination']=version;
      if(legacy===version)out['X-FA-CC-Denomination']=version;
     }
    }
    res.writeHead(response.statusCode||503,out);res.end(Buffer.concat(parts));resolve(true);
   });
   response.on('error',()=>{if(!res.writableEnded)reply(res,503,'admin_unavailable');resolve(true)});
  });
  upstream.on('timeout',()=>upstream.destroy());upstream.on('error',()=>{if(!res.writableEnded)reply(res,503,'admin_unavailable');resolve(true)});
  upstream.end(body);
 });
}

/** One raw-target admission and one canonical response contract for both DEV
 * transports. The shared path is callable only with the explicit fixture gate.
 * No general route inventory, LAN exception, cookie forwarding or public read
 * fallback is broadened by this opt-in. */
async function proxyPrivateFinance(req,res,{target,shared,send,requestUpstream,raw}){
 const {parsePrivateFinanceIntent,privateFinanceErrorResponse,privateFinanceTransportResponse}=
  await import('../backend/src/private-finance-contract.ts');
 const write=async response=>{
  const body=Buffer.from(await response.arrayBuffer());
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(body);return true;
 };
 const reject=status=>write(privateFinanceErrorResponse(status));
 const host=req.headers.host;
 if(!loopback(req.socket?.remoteAddress)||typeof host!=='string'||!/^app\.localhost(?::\d{1,5})?$/.test(host)||
    (req.headers.origin!==undefined&&req.headers.origin!=='http://'+host))return reject(403);
 let intent;
 try{intent=parsePrivateFinanceIntent(req.method,raw)}catch(error){return reject(error.status===405?405:422)}
 if(!intent)return reject(404);
 if(req.headers['transfer-encoding']!==undefined||
    (req.headers['content-length']!==undefined&&req.headers['content-length']!=='0'))return reject(422);
 let session;
 try{session=localCookie(req.headers.cookie)}catch{return reject(403)}
 try{for await(const chunk of req)if(chunk.length)return reject(422)}catch{return reject(422)}
 const policy=(status,denomination,payload)=>privateFinanceTransportResponse(intent,status,denomination,payload);
 if(shared)return proxySharedNonproduction(req,res,{target,path:raw,body:Buffer.alloc(0),publicRead:false,send,privateResponse:policy});
 if(typeof target!=='string'||!/^http:\/\/(?:127\.0\.0\.1|\[::1\]):[1-9][0-9]{0,4}\/?$/.test(target))return reject(503);
 let url;
 try{url=new URL(target)}catch{return reject(503)}
 const headers={host};
 if(req.headers.origin!==undefined)headers.origin=req.headers.origin;
 if(session)headers.cookie=session.replace(/^__Host-(f[ac]_player)=/,'$1_local=');
 const limit=protectedResponseLimit(raw,false);
 try{
  const result=await new Promise((resolve,rejectUpstream)=>{
   const upstream=requestUpstream({hostname:url.hostname.replace(/^\[|\]$/g,''),port:url.port,path:raw,method:'GET',headers,timeout:upstreamTimeoutMs(raw,'GET')},response=>{
    const chunks=[];let bytes=0;
    response.on('data',chunk=>{
     bytes+=chunk.length;
     if(bytes>limit){rejectUpstream(new Error('response too large'));upstream.destroy()}
     else chunks.push(Buffer.from(chunk));
    });
    response.on('error',rejectUpstream);
    response.on('end',()=>{
     if(!response.complete||bytes>limit||!Number.isInteger(response.statusCode)||response.statusCode<200||response.statusCode>599||response.statusCode>=300&&response.statusCode<400)
      return rejectUpstream(new Error('invalid response'));
     resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks)});
    });
   });
   upstream.on('timeout',()=>{rejectUpstream(new Error('timeout'));upstream.destroy()});
   upstream.on('error',rejectUpstream);upstream.end(Buffer.alloc(0));
  });
  const marker=result.headers['x-fc-cc-denomination'],legacy=result.headers[legacyDenominationHeader];
  const denomination=typeof marker==='string'&&(legacy===undefined||legacy===marker)?marker:null;
  const payload=result.status===200?JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(result.body)):null;
  return write(policy(result.status,denomination,payload));
 }catch{return reject(503)}
}
