// Synthetic test only. No user/DEV state, remote bindings, deploy or data conversion.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer,connect} from 'node:net';
import {request as httpRequest} from 'node:http';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {readFileSync,readlinkSync} from 'node:fs';
import {tmpdir,networkInterfaces} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {root,R1,identity,requireClean,git,hash,localEnv,preflight,writeEvidence,router} from './rf05-profile-sources.mjs';
import {openLocalDatabase} from './operator-local.mts';
import {seedUnifiedOperator} from '../tests/fixtures/unified-operator.ts';
import {calculatePlayerMarketValueBaseCc} from '../src/player-market-value.mjs';
import {marketValueIndexVersion} from '../src/player-market-value-index.ts';
import {nullableBaseToCc} from '../../assets/cc-denomination.mjs';
import {createPreviewServer} from '../../tools/dev-standings-preview.mjs';
const [r1,v0,playwright,manifest]=process.argv.slice(2);
assert.ok(r1&&v0&&playwright&&manifest,'Use the isolated RF05 profile wrapper');
const {s1,lockSha256,v0Patch,parentNetworkNamespace}=JSON.parse(manifest);
const namespace=readlinkSync('/proc/self/ns/net');
assert.ok(/^net:\[\d+\]$/.test(parentNetworkNamespace));assert.notEqual(namespace,parentNetworkNamespace);
assert.ok(process.getuid()>0&&process.getgid()>0,'Candidate tests must be unprivileged');
const processStatus=readFileSync('/proc/self/status','utf8');assert.match(processStatus,/^CapEff:\s+0+$/m);assert.match(processStatus,/^NoNewPrivs:\s+1$/m);
const network=networkInterfaces();assert.deepEqual(Object.keys(network),['lo']);
assert.ok(network.lo?.length&&network.lo.every(address=>address.internal));
assert.ok(network.lo.some(address=>address.address==='127.0.0.1'));
const routes=readFileSync('/proc/net/route','utf8').trim().split('\n').slice(1);assert.ok(routes.every(line=>line.split(/\s+/)[0]==='lo'));
const wranglerConfig=readFileSync(join(root,'backend/wrangler.toml'),'utf8');
assert.equal(wranglerConfig.split('[[d1_databases]]').length,2);
assert.ok(wranglerConfig.includes('database_id = "00000000-0000-4000-8000-000000000001"'));
assert.ok(!/^\s*remote\s*=\s*true/m.test(wranglerConfig));
assert.deepEqual(preflight(),s1);
for(const dir of [r1,v0])assert.deepEqual(identity(dir),{head:R1.head,tree:R1.tree});
requireClean(r1);assert.equal(git(v0,'diff','--name-only'),router);
assert.equal(hash(readFileSync(join(r1,router))),v0Patch.originalSha256);
assert.equal(hash(readFileSync(join(v0,router))),v0Patch.profileSha256);
assert.equal(readFileSync(join(v0,router),'utf8'),readFileSync(join(r1,router),'utf8').replace('const playerReplayCreationFrozen:boolean=true;','const playerReplayCreationFrozen:boolean=false;'));
// Shared storage is valid only for compatible schemas. RF05 uses identical
// migration/binding inputs; a future schema change requires a reviewed compatibility
// proof rather than a silent conversion or a skipped rollback test.
assert.equal(git(root,'diff','--name-only',R1.head,s1.head,'--','backend/migrations','backend/support-migrations','backend/support-recovery-migrations','backend/wrangler.toml'),'','R1/S1 shared-storage compatibility requires review');
// Serve the current, exact C1 client in BOTH S1 and R1 phases. Record the
// actual pairing instead of requiring unrelated Admin assets to equal R1.
const clientIdentity=()=>({head:identity(root).head,tree:identity(root).tree,assetsTree:git(root,'rev-parse','HEAD:assets'),adminTree:git(root,'rev-parse','HEAD:admin'),proxyFiles:Object.fromEntries(['tools/dev-admin-api-proxy.mjs','tools/shared-nonproduction-proxy.mjs','tools/dev-standings-preview.mjs'].map(p=>[p,git(root,'rev-parse','HEAD:'+p)]))});
const clientPairing=clientIdentity();
const {chromium}=await import(pathToFileURL(resolve(playwright)).href);
const state=await mkdtemp(join(await realpath(tmpdir()),'fc-rf05-synthetic-'));
const origin='http://app.localhost:2000',token='c'.repeat(64),version='X-FC-Player-Replay-Version',prefix='/api/admin/players';
const base={count:1,primaryNationality:'ITA',primaryPosition:'ST'};
const checkpoints=[],events=[],drafts=new Map();let actor,other,live=null,browser,sequence=0;
const domainTables=['player_generation_drafts','generated_players','player_portrait_profiles','player_market_values','world_state','sqlite_sequence','d1_migrations'];
const sortRows=rows=>rows.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
async function snapshot(){
 assert.equal(live,null,'No database handle while Worker runs');
 const h=await openLocalDatabase(state,{migrate:false,requireExisting:true});
 try{return Object.fromEntries(await Promise.all(domainTables.map(async t=>[t,sortRows((await h.db.prepare('SELECT * FROM '+t).all()).results)])));}
 finally{await h.close()}
}
function recordSnapshot(label,s){
 checkpoints.push({label,tables:Object.fromEntries(Object.entries(s).map(([k,v])=>[k,{count:v.length,sha256:hash(JSON.stringify(v))}]))});return s;
}
const row=(s,id)=>{const r=s.player_generation_drafts.find(r=>r.id===id);assert.ok(r,'Missing draft '+id);return r;};
function unchanged(before,after,ids,{committed=[]}={}){
 for(const id of ids){const a=row(before,id),b=row(after,id);if(committed.includes(id)){assert.equal(a.status,'preview');assert.equal(b.status,'committed');assert.ok(b.committed_at>=a.created_at);assert.deepEqual({...b,status:a.status,committed_at:a.committed_at},a);}else assert.deepEqual(b,a);}
 assert.deepEqual(after.world_state,before.world_state);assert.deepEqual(after.d1_migrations,before.d1_migrations);
}
const permanentTables=['generated_players','player_portrait_profiles','player_market_values'];
function preservePermanent(before,after,added){
 for(const t of permanentTables){
  const key=t==='generated_players'?'id':'player_id',oldIds=new Set(before[t].map(x=>x[key]));
  assert.deepEqual(after[t].filter(x=>oldIds.has(x[key])),before[t],t+' previous rows');
  assert.equal(after[t].length,before[t].length+added,t+' exact delta');
 }
}
function exactDrafts(before,after,newIds){
 assert.deepEqual(after.player_generation_drafts.map(d=>d.id).sort(),[...before.player_generation_drafts.map(d=>d.id),...newIds].sort());
}
function checkStorage(s,p,requested,mode){
 const r=row(s,p.draftId),expected={...requested,birthplaceEnabled:true,seed:p.summary.seed};
 if(mode!=='V0')expected._fcReplay={version:1,seedMode:mode};
 assert.deepEqual(JSON.parse(r.options_json),expected);assert.equal(r.seed,p.summary.seed);assert.equal(r.count,p.summary.count??requested.count);
 const storedCandidates=JSON.parse(r.candidates_json);assert.equal(storedCandidates.length,requested.count);
 assert.deepEqual(p.candidates.map(({preview_id,market_value_cc,...candidate},i)=>{assert.equal(preview_id,'trial-'+String(i+1).padStart(4,'0'));assert.equal(market_value_cc,nullableBaseToCc(calculatePlayerMarketValueBaseCc(candidate)));return candidate;}),storedCandidates);
 assert.equal(r.world_generation,p.worldGeneration);assert.equal(r.season_number,p.seasonNumber);assert.equal(r.expires_at,p.expiresAt);
 drafts.set(p.draftId,{p,requested,mode});
 return r;
}
async function port(){const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise((ok,fail)=>s.close(e=>e?fail(e):ok()));return p;}
// The Worker enforces URL origin, not merely the Origin header. Node fetch
// overwrites a caller-supplied Host header; use the same explicit loopback
// transport as the DEV proxy without changing the configured origin.
async function workerRequest(target,path,{method='GET',headers={},body,timeout=45000}={}){
 const url=new URL(target);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.protocol,'http:');
 const payload=body===undefined?null:Buffer.from(JSON.stringify(body));
 return new Promise((ok,fail)=>{
  const req=httpRequest({hostname:url.hostname,port:url.port,path,method,headers:{...headers,Host:new URL(origin).host,...(payload?{'Content-Length':payload.length}:{})},timeout},res=>{
   const chunks=[];let bytes=0;res.on('data',chunk=>{bytes+=chunk.length;if(bytes>4*1024*1024)req.destroy(Error('Unexpected Worker response size'));else chunks.push(chunk);});
   res.on('error',fail);res.on('aborted',()=>fail(Error('Worker response aborted')));
   res.on('end',()=>{if(!res.complete)return fail(Error('Incomplete Worker response'));try{ok(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers}));}catch(e){fail(e);}});
  });req.on('error',fail);req.on('timeout',()=>req.destroy(Error('Worker request timed out')));req.end(payload??undefined);
 });
}
async function withWorker(source,profile,fn){
 assert.equal(live,null);const src=identity(source),p=await port(),target='http://127.0.0.1:'+p;
 const args=[join(source,'backend/node_modules/wrangler/bin/wrangler.js'),'dev','--local','--inspector-port','0','--inspector-ip','127.0.0.1','--ip','127.0.0.1','--port',String(p),'--persist-to',state,'--var','PLAYER_MODE:local','--var','PLAYER_ORIGIN:'+origin];
 const child=spawn(process.execPath,args,{cwd:join(source,'backend'),env:localEnv(src.head),stdio:['ignore','pipe','pipe'],detached:true});
 let logs='',spawnError;child.on('error',e=>{spawnError=e});const closed=new Promise(ok=>child.once('close',(code,signal)=>ok({code,signal})));
 child.stdout.on('data',v=>logs=(logs+v).slice(-2000));child.stderr.on('data',v=>logs=(logs+v).slice(-2000));
 live={child,profile};sequence++;const phase=sequence;
 try{
  let ready=false;for(let i=0;i<160;i++){if(spawnError||child.exitCode!==null||child.signalCode!==null)break;try{const r=await workerRequest(target,'/api/world',{timeout:1000});if(r.ok){await r.arrayBuffer();ready=true;break;}await r.arrayBuffer();}catch{}await delay(200);}
  assert.ok(ready,'Disposable Worker failed readiness');
  const call=async(path,payload,header='1',expected=200,who=actor)=>{
   const headers={Cookie:who.cookie,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':who.csrf};if(header!==null)headers[version]=header;
   const response=await workerRequest(target,prefix+path,{method:'POST',headers,body:payload});
   const data=await response.json();assert.equal(response.status,expected,profile+' '+path+' '+JSON.stringify(data?.error??{}));
   assert.equal(response.headers.get('Cache-Control'),'private, no-store, max-age=0');assert.equal(response.headers.get('Location'),null);
   events.push({phase,profile,head:src.head,tree:src.tree,route:path,header,expected,actual:response.status,bodySha256:hash(JSON.stringify(data))});return data;
  };
  const preview=async(options)=>call('/preview',{options});
  const read=id=>call('/draft',{draftId:id});
  const commit=(id,header,repeat)=>call('/commit',{draftId:id,confirmation:'GENERATE PLAYERS'},header).then(r=>{assert.equal(r.batchId,id);assert.equal(r.count,1);assert.equal(r.alreadyCommitted,repeat);return r;});
  await fn({target,call,preview,read,commit,phase});
 }finally{
  if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');
  const groupExists=()=>{if(!child.pid)return false;try{process.kill(-child.pid,0);return true;}catch(e){if(e.code==='ESRCH')return false;throw e;}};
  const killGroup=()=>{if(groupExists())process.kill(-child.pid,'SIGKILL');};
  const timer=setTimeout(killGroup,10000);
  try{
   const result=await closed;assert.notEqual(result.signal,'SIGKILL','Worker did not stop gracefully');
   for(let i=0;i<50&&groupExists();i++)await delay(100);
   assert.equal(groupExists(),false,'Worker process group remains active');
   await new Promise((ok,fail)=>{const probe=connect({host:'127.0.0.1',port:p});probe.setTimeout(1000);probe.once('connect',()=>{probe.destroy();fail(Error('Previous Worker still listening'));});probe.once('timeout',()=>{probe.destroy();fail(Error('Worker port teardown not verified'));});probe.once('error',e=>e.code==='ECONNREFUSED'?ok():fail(e));});
  }finally{clearTimeout(timer);killGroup();live=null;}
 }
}
function checkRead(p,read,mode,requested){
 const {seed,...opts}=requested;
 const replay=mode==='V0'?{version:1,seedMode:'undetermined',replayOptions:opts,seedCandidate:p.summary.seed}:{version:1,seedMode:mode,replayOptions:mode==='manual'?requested:opts};
 assert.deepEqual(read.replay,replay);assert.deepEqual(read.options,{...requested,birthplaceEnabled:true,seed:p.summary.seed});
 assert.equal(read.summary.seed,p.summary.seed);assert.deepEqual(read.candidates,p.candidates);assert.equal(read.ccDenomination,p.ccDenomination);assert.ok(!Object.hasOwn(read.options,'_fcReplay'));
 for(const key of ['draftId','worldGeneration','seasonNumber','expiresAt'])assert.equal(read[key],p[key]);
}
async function browserJourney(target,{v0Id,autoId,phase,frozen=false}){
 process.env.FC_ADMIN_API_TARGET=target;process.env.FC_ADMIN_API_POOL='';process.env.FC_DEV_LAN='';delete process.env.FC_DEV_OPERATOR_SOURCE;
 const server=createPreviewServer({subdomains:true,devPreview:true});
 let context,created=[];
 try{
  server.listen(2000,'127.0.0.1');await once(server,'listening');
  context=await browser.newContext({viewport:{width:1440,height:900},locale:'en',serviceWorkers:'block'});
  await context.addCookies([{name:'fc_player_local',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);
  await context.addInitScript(()=>{
   localStorage.setItem('football-conductor:language','en');localStorage.setItem('football-conductor:theme','light');
   // Document-local proof; a fresh document cannot inherit the previous document's observation.
   const id=crypto.randomUUID();let shown=0,restored=0;
   addEventListener('pageshow',e=>{if(e.isTrusted){shown++;if(e.persisted)restored++;}});
   Object.defineProperty(window,'__rf05NativePage',{value:()=>({id,shown,restored})});
  });
  const external=[];await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin)return route.continue();external.push(url.origin);return route.abort()});
  const page=await context.newPage(),posts=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname===prefix+'/preview'){assert.equal(r.headers()[version.toLowerCase()],'1');posts.push(r.postDataJSON());}});
  const direct=id=>origin+'/admin/players/preview?draftId='+id;
  const loaded=async()=>{await page.locator('[data-admin-preview-rows] tr:not(.app-players-loading-row) a').first().waitFor({state:'visible'});};
  const regen=page.locator('[data-admin-preview-regenerate]'),dialog=page.locator('[data-player-replay-choice]');
  await page.goto(direct(v0Id));await loaded();await regen.click();await dialog.waitFor();
  await dialog.locator('[data-player-replay-mode="cancel"]').click();await dialog.waitFor({state:'detached'});assert.equal(posts.length,0);
  const regenerate=async(action,previous)=>{
   const responsePromise=page.waitForResponse(r=>new URL(r.url()).pathname===prefix+'/preview'&&r.request().method()==='POST');
   const detailPromise=page.waitForRequest(r=>r.method()==='POST'&&new URL(r.url()).pathname===prefix+'/draft'&&r.postDataJSON()?.draftId!==previous);
   await action();const response=await responsePromise;assert.equal(response.status(),200);const detail=await detailPromise;await loaded();
   const id=detail.postDataJSON().draftId;assert.ok(id&&id!==previous);return {id,options:posts.at(-1).options};
  };
  if(!frozen){
   await regen.click();await dialog.waitFor();await dialog.locator('input').fill('  auto  ');
   const manual=await regenerate(()=>dialog.locator('[data-player-replay-mode="manual"]').click(),v0Id);
   assert.equal(manual.options.seed,'  auto  ');created.push(manual);
   await page.goto(direct(v0Id));await loaded();await regen.click();await dialog.waitFor();
   const auto=await regenerate(()=>dialog.locator('[data-player-replay-mode="automatic"]').click(),v0Id);
   assert.ok(!Object.hasOwn(auto.options,'seed'));created.push(auto);
  }
  await page.goto(direct(autoId));await loaded();
  if(frozen){
   const responsePromise=page.waitForResponse(r=>new URL(r.url()).pathname===prefix+'/preview'&&r.request().method()==='POST');
   await regen.click();const response=await responsePromise;assert.equal(response.status(),503);
   await page.getByText('Generation is temporarily unavailable. Reload when service is restored.',{exact:true}).waitFor();
   assert.equal(await regen.isDisabled(),true);assert.equal(posts.length,1);assert.ok(!Object.hasOwn(posts[0].options,'seed'));
   await page.reload();await loaded();assert.equal(posts.length,1);assert.equal(await page.locator('[data-admin-players-commit]').isEnabled(),true);
  }else{
   const auto=await regenerate(()=>regen.click(),autoId);created.push(auto);
   assert.equal(posts.length,3);assert.ok(!Object.hasOwn(auto.options,'seed'));
   await page.reload();await loaded();assert.equal(posts.length,3);
   await page.locator('[data-admin-preview-back]').click();await page.waitForURL(u=>u.pathname==='/admin/players');await page.locator('[data-players-option="seed"]').waitFor();assert.equal(posts.length,3);
   // Real adjacent session-history entries; no synthetic events or response/header overrides.
   const cdp=await context.newCDPSession(page);
   const frameEvents=[],excluded=[];
   cdp.on('Page.frameNavigated',e=>{if(!e.frame.parentId)frameEvents.push({url:e.frame.url,type:e.type});});
   cdp.on('Page.backForwardCacheNotUsed',e=>excluded.push(...e.notRestoredExplanations.map(x=>x.reason)));
   const documentProof=async(expected=page.url(),before=null)=>{
    // On restore the old document already has an initial pageshow. Wait for
    // a NEW trusted pageshow of the target document, not that old observation.
    await page.waitForFunction(({expected,before})=>{
     const proof=window.__rf05NativePage?.();
     return location.href===expected&&proof&&proof.shown>0&&(!before||proof.id!==before.id||proof.shown>before.shown);
    },{expected,before});
    return page.evaluate(()=>window.__rf05NativePage());
   };
   const historyStep=async(direction,expected,before,ready)=>{
    frameEvents.length=0;excluded.length=0;
    const {currentIndex,entries}=await cdp.send('Page.getNavigationHistory');
    const entry=entries[currentIndex+(direction==='back'?-1:1)];
    assert.ok(entry&&entry.url===expected,'Expected adjacent Admin history entry');
    const diagnostic={direction,path:new URL(expected).pathname};
    try{
     await cdp.send('Page.navigateToHistoryEntry',{entryId:entry.id});
     await page.waitForURL(expected,{waitUntil:'commit'});
     const after=await documentProof(expected,before);await ready();assert.equal(posts.length,3);
     const navigation=await page.evaluate(()=>{
      const n=performance.getEntriesByType('navigation')[0];
      const reasons=[];function collect(node){if(!node)return;for(const item of node.reasons??[])reasons.push(item.reason);for(const child of node.children??[])collect(child);}
      collect(n?.notRestoredReasons);return {type:n?.type??null,reasons};
     });
     // CDP and DOM events need not reach Node in the same order. No navigation retry.
     if(after.id===before.id&&after.restored>before.restored){
      for(let i=0;i<100&&!frameEvents.some(e=>e.url===expected&&e.type==='BackForwardCacheRestore');i++)await delay(20);
     }
     const types=frameEvents.filter(e=>e.url===expected).map(e=>e.type);
     return {...diagnostic,types,reasons:[...new Set([...excluded,...navigation.reasons])],navigationType:navigation.type,
      sameDocument:after.id===before.id,restoredDelta:after.restored-before.restored,
      native:after.id===before.id&&after.restored>before.restored&&types.includes('BackForwardCacheRestore')};
    }finally{
     console.log('RF05_BFCACHE_DIAGNOSTIC '+JSON.stringify({...diagnostic,types:frameEvents.filter(e=>e.url===expected).map(e=>e.type),excluded:[...new Set(excluded)]}));
    }
   };
   const historyProof=[];
   try{
    await cdp.send('Page.enable');
    const listUrl=page.url(),listDocument=await documentProof();
    await page.goto(direct(v0Id));await loaded();const previewDocument=await documentProof();
    historyProof.push(await historyStep('back',listUrl,listDocument,()=>page.locator('[data-players-option="seed"]').waitFor()));
    assert.equal(new URL(page.url()).pathname,'/admin/players');assert.equal(posts.length,3);
    historyProof.push(await historyStep('forward',direct(v0Id),previewDocument,loaded));assert.equal(posts.length,3);
   }finally{await cdp.detach();}
   console.log('RF05_BFCACHE_HISTORY '+JSON.stringify(historyProof));
   const nativeBFCacheObserved=historyProof.some(e=>e.native);
   assert.equal(nativeBFCacheObserved,true,'Native Chromium BFCache not observed; no synthetic event may substitute');
   events.push({phase,profile:'S1_V1_NATIVE',browser:true,regeneratedIds:created.map(x=>x.id),posts:posts.length,nativeBFCacheObserved,historyProof});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[],'Browser attempted non-local requests');
  assert.deepEqual(clientIdentity(),clientPairing);
  events.push({phase,profile:frozen?'R1_FROZEN':'S1_V1_NATIVE',browser:true,actual:frozen?503:200,cancelPosts:0,previewPosts:posts.length,externalRequests:external.length,clientHead:clientPairing.head,clientTree:clientPairing.tree,workerHead:frozen?R1.head:s1.head,workerTree:frozen?R1.tree:s1.tree});return created;
 }finally{if(context)await context.close();await new Promise((ok,fail)=>server.close(e=>e?fail(e):ok()));delete process.env.FC_ADMIN_API_TARGET;}
}
let initial,v0state,s1state,r1state,finalState;const markers=[];
try{
 const handle=await openLocalDatabase(state);try{const now=Math.floor(Date.now()/1000);actor=await seedUnifiedOperator(handle.db,'rf05-e2e','rf05-e2e@example.invalid',now,token);other=await seedUnifiedOperator(handle.db,'rf05-other','rf05-other@example.invalid',now,'e'.repeat(64));}finally{await handle.close()}
 initial=recordSnapshot('initial',await snapshot());assert.equal(initial.generated_players.length,0);
 const v0drafts=[];
 await withWorker(v0,'V0_GATED_TEST_ONLY',async({preview,commit})=>{
  for(const options of [base,{...base,seed:'  auto  '},{...base,seed:'fc-auto-12345678-1234-4234-8234-123456789abc'},{...base,seed:'auto'}])v0drafts.push({p:await preview(options),options});
  await commit(v0drafts[3].p.draftId,'01',false);
 });
 v0state=recordSnapshot('V0',await snapshot());assert.equal(v0state.generated_players.length,1);preservePermanent(initial,v0state,1);exactDrafts(initial,v0state,v0drafts.map(d=>d.p.draftId));
 for(const [i,{p,options}] of v0drafts.entries())assert.equal(checkStorage(v0state,p,options,'V0').status,i===3?'committed':'preview');
 const s1drafts=[];browser=await chromium.launch({channel:'chromium',headless:true,ignoreDefaultArgs:['--disable-back-forward-cache']});
 await withWorker(root,'S1_V1_NATIVE',async({call,preview,read,commit,target,phase})=>{
  for(const {p,options} of v0drafts)checkRead(p,await read(p.draftId),'V0',options);
  for(const options of [base,base,{...base,seed:'  auto  '},{...base,seed:'  auto  '},{...base,seed:'fc-auto-12345678-1234-4234-8234-123456789abc'},{...base,seed:'auto'}]){const p=await preview(options),mode=Object.hasOwn(options,'seed')?'manual':'automatic';checkRead(p,await read(p.draftId),mode,options);s1drafts.push({p,options,mode});}
  const seeds=s1drafts.slice(0,2).map(d=>d.p.summary.seed);assert.equal(new Set(seeds).size,2);
  for(const d of s1drafts.filter(d=>d.mode==='manual'))assert.equal(d.p.summary.seed,d.options.seed);
  const strip=x=>x.map(({preview_id,...rest})=>rest);assert.deepEqual(strip(s1drafts[2].p.candidates),strip(s1drafts[3].p.candidates));
  for(const route of ['/preview','/draft'])assert.deepEqual(await call(route,{},null,409),{error:{code:'players_replay_upgrade_required'}});
  await commit(s1drafts[5].p.draftId,null,false);
  const uiDrafts=await browserJourney(target,{v0Id:v0drafts[0].p.draftId,autoId:s1drafts[0].p.draftId,phase});
  for(const d of uiDrafts){const p=await read(d.id),mode=Object.hasOwn(d.options,'seed')?'manual':'automatic';checkRead(p,p,mode,d.options);s1drafts.push({p,options:d.options,mode});}
 });
 s1state=recordSnapshot('S1',await snapshot());unchanged(v0state,s1state,v0drafts.map(d=>d.p.draftId));assert.equal(s1state.generated_players.length,2);preservePermanent(v0state,s1state,1);exactDrafts(v0state,s1state,s1drafts.map(d=>d.p.draftId));
 for(const [i,{p,options,mode}] of s1drafts.entries())assert.equal(checkStorage(s1state,p,options,mode).status,i===5?'committed':'preview');
 const ui=events.find(e=>e.regeneratedIds);assert.ok(ui);const uiRows=ui.regeneratedIds.map(id=>row(s1state,id));assert.equal(JSON.parse(uiRows[0].options_json)._fcReplay.seedMode,'manual');assert.equal(uiRows[0].seed,'  auto  ');
 assert.equal(new Set([s1drafts[0].p.summary.seed,s1drafts[1].p.summary.seed,...uiRows.slice(1).map(r=>r.seed)]).size,4);
 markers.push('RF05_NATIVE_V0_V1_ROUNDTRIP');
 // Read-only rollback checkpoint: valid preview is frozen before body/domain, and browser cancel/reload do not write.
 await withWorker(r1,'R1_FROZEN',async({call,read,target,phase})=>{
  for(const [id,d] of drafts)checkRead(d.p,await read(id),d.mode,d.requested);
  for(const path of ['/preview','/draft'])assert.deepEqual(await call(path,{},null,409),{error:{code:'players_replay_upgrade_required'}});
  assert.deepEqual(await call('/preview',{options:base},'1',503),{error:{code:'players_replay_temporarily_unavailable'}});
  assert.deepEqual(await call('/draft',{draftId:s1drafts[0].p.draftId},'1',404,other),{error:{code:'players_preview_not_found'}});
  await browserJourney(target,{v0Id:v0drafts[0].p.draftId,autoId:s1drafts[0].p.draftId,phase,frozen:true});
 });
 const frozenState=recordSnapshot('R1-read-only',await snapshot());assert.deepEqual(frozenState,s1state);markers.push('RF05_R1_ROLLBACK_MIXED_STORAGE');
 const pending=[v0drafts[0].p.draftId,v0drafts[1].p.draftId,s1drafts[0].p.draftId,s1drafts[2].p.draftId];
 const receipts=[];
 await withWorker(r1,'R1_FROZEN',async({commit,call,target})=>{
  for(let i=0;i<pending.length;i++)receipts.push(await commit(pending[i],[null,'1','01',null][i],false));
  for(const id of [v0drafts[3].p.draftId,s1drafts[5].p.draftId,...pending])await commit(id,'01',true);
  const publicResponse=await workerRequest(target,'/api/players');assert.equal(publicResponse.status,200);const list=await publicResponse.json();assert.equal(list.count,6);for(const p of list.players)for(const k of ['_fcReplay','replay','seedCandidate','seedMode','seed','replayOptions'])assert.ok(!Object.hasOwn(p,k));
 });
 r1state=recordSnapshot('R1-committed',await snapshot());unchanged(s1state,r1state,s1state.player_generation_drafts.map(d=>d.id),{committed:pending});
 assert.equal(r1state.generated_players.length,6);assert.equal(r1state.player_portrait_profiles.length,6);assert.equal(r1state.player_market_values.length,6);
 preservePermanent(s1state,r1state,4);exactDrafts(s1state,r1state,[]);
 const oldIds=s1state.generated_players.map(p=>p.id),newRows=r1state.generated_players.filter(p=>!oldIds.includes(p.id));assert.equal(newRows.length,4);
 const high=s1state.sqlite_sequence.find(r=>r.name==='generated_players')?.seq??0;
 assert.deepEqual(newRows.map(p=>Number(p.id)).sort((a,b)=>a-b),[1,2,3,4].map(i=>Number(high)+i));
 const indexVersion=await marketValueIndexVersion();
 for(const id of pending){
  const stored=row(s1state,id),players=newRows.filter(p=>p.batch_id===id);assert.equal(players.length,stored.count);
  const candidates=JSON.parse(stored.candidates_json);
  for(const [i,p] of players.sort((a,b)=>a.id-b.id).entries()){
   assert.equal(p.world_generation,stored.world_generation);assert.equal(p.entry_season,stored.season_number);
   const {id:payloadId,retirement_age,...payload}=JSON.parse(p.payload_json);assert.equal(payloadId,p.id);assert.ok(Number.isInteger(retirement_age)&&retirement_age>=33&&retirement_age<=40);
   const {id:unusedId,preview_id,retirement_seed,retirement_age:unusedAge,...candidate}=candidates[i];assert.deepEqual(payload,candidate);
   const portrait=r1state.player_portrait_profiles.find(x=>x.player_id===p.id);assert.ok(portrait);assert.equal(portrait.schema_version,'player-portraits-v5');assert.equal(portrait.prompt_version,'player-portrait-v4.2');assert.equal(JSON.parse(portrait.snapshot_json).player_id,p.id);
   const market=r1state.player_market_values.find(x=>x.player_id===p.id);assert.ok(market);assert.equal(market.config_version,indexVersion);assert.equal(market.market_value_cc,calculatePlayerMarketValueBaseCc(payload));
  }
 }
 markers.push('RF05_R1_COMMIT_INVARIANCE');
 let resumed;
 await withWorker(root,'S1_V1_NATIVE',async({read,commit,preview,call})=>{
  for(const [id,d] of drafts)checkRead(d.p,await read(id),d.mode,d.requested);
  for(let i=0;i<pending.length;i++){const repeat=await commit(pending[i],null,true);assert.deepEqual(repeat,{...receipts[i],alreadyCommitted:true});}
  assert.deepEqual(await call('/preview',{},null,409),{error:{code:'players_replay_upgrade_required'}});
  resumed=await preview(base);checkRead(resumed,await read(resumed.draftId),'automatic',base);
 });
 finalState=recordSnapshot('S1-resumed',await snapshot());unchanged(r1state,finalState,r1state.player_generation_drafts.map(d=>d.id));
 for(const t of ['generated_players','player_portrait_profiles','player_market_values','sqlite_sequence'])assert.deepEqual(finalState[t],r1state[t]);exactDrafts(r1state,finalState,[resumed.draftId]);assert.equal(checkStorage(finalState,resumed,base,'automatic').status,'preview');
 markers.push('RF05_S1_RESUME','RF05_REAL_BROWSER_REPLAY');
 requireClean(root);requireClean(r1);assert.deepEqual(identity(root),s1);
 assert.equal(readlinkSync('/proc/self/ns/net'),namespace);assert.deepEqual(Object.keys(networkInterfaces()),['lo']);
}finally{
 if(browser)await browser.close();assert.equal(live,null);await rm(state,{recursive:true,force:true});
}
markers.push('RF05_ISOLATION_NO_REMOTE');
const report={version:1,head:s1.head,tree:s1.tree,r1:{head:R1.head,tree:R1.tree},lockSha256,v0Patch,clientPairing,checkpoints,events,markers,teardown:true,localBindingOnly:true,publicationAuthorized:false,networkIsolation:{parentNetworkNamespace,namespace,interfaces:['lo'],unprivileged:true,noNewPrivileges:true,localDatabaseConfigSha256:hash(wranglerConfig)}};
writeEvidence('rf05-cross-version-evidence','report.json',report);
for(const marker of markers)console.log(marker+' PASS');
