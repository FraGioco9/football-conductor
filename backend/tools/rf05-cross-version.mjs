// Synthetic test only. No user/DEV state, remote bindings, deploy or data conversion.
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createServer,connect} from 'node:net';
import {request as httpRequest,createServer as createHttpServer} from 'node:http';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {readFileSync,readlinkSync,readdirSync,lstatSync,realpathSync,existsSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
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
import {BFCACHE_CONTRACT,validateBFCacheEvidence,validateBFCacheControls} from '../../tools/rf05-certification-ledger.mjs';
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
const boundedGit=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',timeout:15000,killSignal:'SIGKILL'}).trim();
const clientIdentity=()=>({head:boundedGit('rev-parse','HEAD'),tree:boundedGit('rev-parse','HEAD^{tree}'),assetsTree:boundedGit('rev-parse','HEAD:assets'),adminTree:boundedGit('rev-parse','HEAD:admin'),proxyFiles:Object.fromEntries(['tools/dev-admin-api-proxy.mjs','tools/shared-nonproduction-proxy.mjs','tools/dev-standings-preview.mjs'].map(p=>[p,boundedGit('rev-parse','HEAD:'+p)]))});
const clientPairing=clientIdentity();
const {chromium}=await import(pathToFileURL(resolve(playwright)).href);
const state=await mkdtemp(join(await realpath(tmpdir()),'fc-rf05-synthetic-'));
const origin='http://app.localhost:2000',token='c'.repeat(64),version='X-FC-Player-Replay-Version',prefix='/api/admin/players';
const base={count:1,primaryNationality:'ITA',primaryPosition:'ST'};
const checkpoints=[],events=[],drafts=new Map();let actor,other,live=null,browser,sequence=0;
// Non-certifying progress, no URLs, credentials, IDs, options or raw errors.
// The CI timeout is unchanged. This harness-local budget starts after wrapper
// setup, so it is a conservative cap, not a measured job deadline.
const progressStart=performance.now(),progressDir=join(root,'rf05-cross-version-evidence');
const progress=[],TIMEOUT=Object.freeze({context:15000,server:15000,workerGrace:10000,workerHard:20000,api:45000,db:45000,protocol:45000,body:350000});
let failedLifecycle=false,bodyTimer=null,denialWorkerSequence=0,emergency=null;
const testServers=new Set();
function note(stage,status){
 assert.match(stage,/^[A-Za-z0-9._-]+$/);assert.ok(['START','END','FAIL','TIMEOUT'].includes(status));
 const entry={stage,status,elapsedMs:Math.round(performance.now()-progressStart)};
 progress.push(entry);mkdirSync(progressDir,{recursive:true});
 const payload={version:1,contractId:BFCACHE_CONTRACT,head:s1.head,tree:s1.tree,complete:false,kind:'lifecycle-diagnostic',entries:progress};
 const bytes=JSON.stringify(payload)+'\n',tmp=join(progressDir,'progress.tmp');
 writeFileSync(tmp,bytes);renameSync(tmp,join(progressDir,'progress.json'));
 console.log('RF05_LIFECYCLE '+JSON.stringify({...entry,progressSha256:hash(bytes)}));
}
async function stage(name,fn){if(emergency)await emergency;note(name,'START');try{const result=await fn();if(emergency)await emergency;note(name,'END');return result;}catch(e){if(e instanceof LifecycleTimeout)note(name,'TIMEOUT');note(name,'FAIL');throw e;}}
function syncStage(name,fn){assert.equal(emergency,null,'Emergency shutdown active');note(name,'START');try{const result=fn();assert.equal(emergency,null,'Emergency shutdown active');note(name,'END');return result;}catch(e){note(name,'FAIL');throw e;}}
class LifecycleTimeout extends Error{constructor(stage){super('RF05 lifecycle deadline: '+stage);this.stage=stage;}}
async function bounded(name,ms,fn){
 let timer;
 try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new LifecycleTimeout(name)),ms);})]);}
 finally{clearTimeout(timer);}
}
// Only a terminal failure may abandon an uncancellable library operation.
// Never continue to the next phase or report PASS with an outstanding handle.
function terminalFailure(name){
 failedLifecycle=true;
 if(emergency)return emergency;
 emergency=(async()=>{
  // Best-effort emergency cleanup only. Never assert teardown:true or delete
  // state while a pending database operation may still own it.
  try{
   note(name,'TIMEOUT');
   const worker=live;
   if(worker?.child.pid){
    try{
     process.kill(-worker.child.pid,'SIGKILL');
    }catch(e){if(e.code!=='ESRCH')note('worker.emergency-kill','FAIL');}
   }
   for(const tracked of testServers){
    try{tracked.server.close();for(const socket of tracked.sockets)socket.destroy();}
    catch{note('server.emergency-close','FAIL');}
   }
   if(browser){
    try{await bounded('browser.emergency-close',3000,()=>browser.close());note('browser.emergency-close','END');}
    catch{note('browser.emergency-close','FAIL');}
   }
   // The runner remains the last-resort owner of orphan-process cleanup;
   // this is an explicit incomplete failure, not a graceful teardown proof.
   note('replay.emergency-exit','FAIL');
  }finally{process.exit(1);}
 })();
 return emergency;
}
async function dbOperation(name,fn){
 return stage(name,async()=>{try{return await bounded(name,TIMEOUT.db,fn);}catch(e){if(e instanceof LifecycleTimeout)await terminalFailure(name);throw e;}});
}
async function closeBrowser(){
 if(!browser)return;
 await stage('browser.close',async()=>{try{await bounded('browser.close',TIMEOUT.context,()=>browser.close());}catch(e){failedLifecycle=true;if(e instanceof LifecycleTimeout)await terminalFailure('browser.close');throw e;}});
}
async function closeContext(context,name){
 if(!context)return;
 await stage(name,async()=>{
  try{await bounded(name,TIMEOUT.context,()=>context.close());}
  catch(e){failedLifecycle=true;await closeBrowser();throw e;}
 });
}
function trackServer(server){
 const sockets=new Set(),tracked={server,sockets,port:null};
 const rememberPort=()=>{const address=server.address();if(address&&typeof address==='object')tracked.port=address.port;};
 rememberPort();server.once('listening',rememberPort);
 server.on('connection',socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));});
 testServers.add(tracked);return tracked;
}
async function closeServer(tracked,name){
 const {server,sockets}=tracked;
 await stage(name,async()=>{
  // The close callback can precede the last socket's close event. The
  // callback, actual tracked events and port probe share ONE monotonic budget.
  const deadline=performance.now()+TIMEOUT.server;
  const remaining=()=>{const ms=deadline-performance.now();if(ms<=0)throw new LifecycleTimeout(name);return ms;};
  const counts=()=>'.sockets-'+sockets.size+'.listener-'+Number(server.listening);
  let verified=false;
  try{
   note(name+'.before'+counts(),'START');
   assert.ok(Number.isInteger(tracked.port)&&tracked.port>0,'Missing test server port');
   assert.equal(server.listening,true,'Test server was not listening at teardown');
   await bounded(name,remaining(),async()=>{
    await new Promise((ok,fail)=>{
     server.close(e=>e?fail(e):ok());
     server.closeIdleConnections?.();
    });
    // Never infer closure from destroyed or clear the registry: only the
    // actual close event registered by trackServer may remove a socket.
    while(sockets.size!==0)await delay(Math.min(10,remaining()));
    remaining();
    assert.equal(server.listening,false,'Test server listener remains');
    await portClosed(tracked.port,Math.min(1000,remaining()));
    remaining();
    assert.equal(server.listening,false,'Test server listener remains');
    assert.equal(sockets.size,0,'Test server sockets remain');
   });
   remaining();
   verified=true;
   note(name+'.after'+counts(),'END');
   testServers.delete(tracked);
  }catch(e){
   failedLifecycle=true;
   // Escalation is best-effort only, after the graceful path has failed.
   // No fresh server deadline, no successful report, no registry clearing.
   for(const socket of sockets){try{socket.destroy();}catch{note(name+'.destroy','FAIL');}}
   note(name+'.after'+counts(),'FAIL');
   if(server.listening||sockets.size!==0)await terminalFailure(name+'.forced');
   throw e;
  }
  assert.equal(verified,true);
 });
}
async function portClosed(p,ms=1000){
 await new Promise((ok,fail)=>{const probe=connect({host:'127.0.0.1',port:p});const timer=setTimeout(()=>{probe.destroy();fail(Error('Port teardown not verified'));},ms);
  probe.once('connect',()=>{clearTimeout(timer);probe.destroy();fail(Error('Previous listener still active'));});
  probe.once('error',e=>{clearTimeout(timer);e.code==='ECONNREFUSED'?ok():fail(e);});
 });
}
async function openDB(storage,options){return dbOperation('sqlite.offline.open',()=>openLocalDatabase(storage,options));}
async function closeDB(handle){return dbOperation('sqlite.offline.dispose',()=>handle.close());}
const domainTables=['player_generation_drafts','generated_players','player_portrait_profiles','player_market_values','world_state','sqlite_sequence','d1_migrations'];
const sortRows=rows=>rows.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
async function snapshot(storage=state){
 assert.equal(live,null,'No database handle while Worker runs');
 const h=await openDB(storage,{migrate:false,requireExisting:true});
 try{return await dbOperation('sqlite.offline.snapshot',async()=>Object.fromEntries(await Promise.all(domainTables.map(async t=>[t,sortRows((await h.db.prepare('SELECT * FROM '+t).all()).results)]))));}
 finally{await closeDB(h)}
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
async function workerRequest(target,path,{method='GET',headers={},body,timeout=TIMEOUT.api}={}){
 const url=new URL(target);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.protocol,'http:');
 const payload=body===undefined?null:Buffer.from(JSON.stringify(body));
 return new Promise((resolve,reject)=>{
  let absolute;const ok=value=>{clearTimeout(absolute);resolve(value);},fail=error=>{clearTimeout(absolute);reject(error);};
  const req=httpRequest({hostname:url.hostname,port:url.port,path,method,headers:{...headers,Host:new URL(origin).host,...(payload?{'Content-Length':payload.length}:{})},timeout},res=>{
   const chunks=[];let bytes=0;res.on('data',chunk=>{bytes+=chunk.length;if(bytes>4*1024*1024)req.destroy(Error('Unexpected Worker response size'));else chunks.push(chunk);});
   res.on('error',fail);res.on('aborted',()=>fail(Error('Worker response aborted')));
   res.on('end',()=>{if(!res.complete)return fail(Error('Incomplete Worker response'));try{ok(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers}));}catch(e){fail(e);}});
  });absolute=setTimeout(()=>{const e=Error('Worker absolute request deadline');req.destroy(e);fail(e);},timeout);req.on('error',fail);req.on('timeout',()=>req.destroy(Error('Worker request timed out')));req.end(payload??undefined);
 });
}
async function withWorker(source,profile,fn,{storage=state,canonical=true}={}){
 assert.equal(live,null);const src=identity(source),p=await port(),target='http://127.0.0.1:'+p;
 const args=[join(source,'backend/node_modules/wrangler/bin/wrangler.js'),'dev','--local','--inspector-port','0','--inspector-ip','127.0.0.1','--ip','127.0.0.1','--port',String(p),'--persist-to',storage,'--var','PLAYER_MODE:local','--var','PLAYER_ORIGIN:'+origin];
 const child=spawn(process.execPath,args,{cwd:join(source,'backend'),env:localEnv(src.head),stdio:['ignore','pipe','pipe'],detached:true});
 let logs='',spawnError;child.on('error',e=>{spawnError=e});const closed=new Promise(ok=>child.once('close',(code,signal)=>ok({code,signal})));
 child.stdout.on('data',v=>logs=(logs+v).slice(-2000));child.stderr.on('data',v=>logs=(logs+v).slice(-2000));
 live={child,profile,storage};const phase=canonical?++sequence:0;const lifecycle='worker.'+(canonical?String(phase):'denial-'+(++denialWorkerSequence));
 note(lifecycle+'.ready','START');
 try{
  let ready=false;for(let i=0;i<160;i++){if(spawnError||child.exitCode!==null||child.signalCode!==null)break;try{const r=await workerRequest(target,'/api/world',{timeout:1000});if(r.ok){await r.arrayBuffer();ready=true;break;}await r.arrayBuffer();}catch{}await delay(200);}
  assert.ok(ready,'Disposable Worker failed readiness');note(lifecycle+'.ready','END');
  const call=async(path,payload,header='1',expected=200,who=actor)=>{
   const headers={Cookie:who.cookie,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':who.csrf};if(header!==null)headers[version]=header;
   const response=await stage(lifecycle+'.api.'+path.slice(1),()=>workerRequest(target,prefix+path,{method:'POST',headers,body:payload}));
   const data=await response.json();assert.equal(response.status,expected,profile+' '+path+' '+JSON.stringify(data?.error??{}));
   assert.equal(response.headers.get('Cache-Control'),'private, no-store, max-age=0');assert.equal(response.headers.get('Location'),null);
   if(canonical)events.push({phase,profile,head:src.head,tree:src.tree,route:path,header,expected,actual:response.status,bodySha256:hash(JSON.stringify(data))});return data;
  };
  const preview=async(options)=>call('/preview',{options});
  const read=id=>call('/draft',{draftId:id});
  const commit=(id,header,repeat)=>call('/commit',{draftId:id,confirmation:'GENERATE PLAYERS'},header).then(r=>{assert.equal(r.batchId,id);assert.equal(r.count,1);assert.equal(r.alreadyCommitted,repeat);return r;});
  await stage(lifecycle+'.body',()=>fn({target,call,preview,read,commit,phase}));
 }finally{
  await stage(lifecycle+'.teardown',async()=>{
   const groupExists=()=>{if(!child.pid)return false;try{process.kill(-child.pid,0);return true;}catch(e){if(e.code==='ESRCH')return false;throw e;}};
   const killGroup=()=>{if(groupExists())process.kill(-child.pid,'SIGKILL');};
   let forced=false,timer,verified=false;
   try{
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');
    timer=setTimeout(()=>{forced=true;try{killGroup();}catch{note(lifecycle+'.kill','FAIL');}},TIMEOUT.workerGrace);
    const result=await stage(lifecycle+'.close',()=>bounded(lifecycle+'.close',TIMEOUT.workerHard,()=>closed));
    await stage(lifecycle+'.group',async()=>{for(let i=0;i<50&&groupExists();i++)await delay(100);assert.equal(groupExists(),false,'Worker process group remains active');});
    await stage(lifecycle+'.port',()=>portClosed(p));verified=true;
    assert.equal(forced,false,'Worker required forced termination');
    assert.notEqual(result.signal,'SIGKILL','Worker did not stop gracefully');
   }catch(e){
    failedLifecycle=true;try{killGroup();}catch{await terminalFailure(lifecycle+'.kill');}
    if(!verified){
     try{await bounded(lifecycle+'.forced-close',3000,()=>closed);for(let i=0;i<30&&groupExists();i++)await delay(100);assert.equal(groupExists(),false);await portClosed(p);verified=true;}
     catch{await terminalFailure(lifecycle+'.forced-close');}
    }
    throw e;
   }finally{clearTimeout(timer);if(verified)live=null;}
  });
 }
}
function checkRead(p,read,mode,requested){
 const {seed,...opts}=requested;
 const replay=mode==='V0'?{version:1,seedMode:'undetermined',replayOptions:opts,seedCandidate:p.summary.seed}:{version:1,seedMode:mode,replayOptions:mode==='manual'?requested:opts};
 assert.deepEqual(read.replay,replay);assert.deepEqual(read.options,{...requested,birthplaceEnabled:true,seed:p.summary.seed});
 assert.equal(read.summary.seed,p.summary.seed);assert.deepEqual(read.candidates,p.candidates);assert.equal(read.ccDenomination,p.ccDenomination);assert.ok(!Object.hasOwn(read.options,'_fcReplay'));
 for(const key of ['draftId','worldGeneration','seasonNumber','expiresAt'])assert.equal(read[key],p[key]);
}

const bfcache={contractId:BFCACHE_CONTRACT,evidenceKind:'native',head:s1.head,tree:s1.tree,phase:2,profile:'S1_V1_NATIVE',browser:null,controls:null,admin:[],functional:{steps:[],adversarial:[]}};
const requiredPermissions=['admin.access','admin.world.read','admin.world.write'];
const privatePaths=new Set(['/api/account/permissions','/api/admin/session',prefix+'/draft','/private-fixture']);
const contextOptions={viewport:{width:1440,height:900},locale:'en',serviceWorkers:'block'};
const digestJSON=value=>hash(JSON.stringify(value));
const domainDigest=s=>Object.fromEntries(Object.entries(s).map(([k,v])=>[k,{count:v.length,sha256:digestJSON(sortRows(v.map(row=>Object.fromEntries(Object.keys(row).sort().map(key=>[key,row[key]])))))}]));
// Direct read-only SQLite observation of the unique disposable backing file;
// never open a second Miniflare/D1 handle while Wrangler is live. No copy or backup.
// SQLite read transaction provides a consistent snapshot across the domain tables.
function liveDomain(storage){return syncStage('sqlite.live.snapshot',()=>{
 assert.equal(live?.storage,storage);assert.equal(realpathSync(storage),storage);
 assert.ok(storage.startsWith(realpathSync(tmpdir())+'/fc-rf05-'),'Only RF05 disposable state');
 const files=[];function collect(dir){for(const name of readdirSync(dir)){const p=join(dir,name),info=lstatSync(p);assert.ok(!info.isSymbolicLink(),'Synthetic state symlink');if(info.isDirectory())collect(p);else if(info.isFile()&&name.endsWith('.sqlite')&&name!=='metadata.sqlite')files.push(p);}}
 const dir=join(storage,'v3','d1');assert.equal(realpathSync(dir),dir);collect(dir);assert.equal(files.length,1,'Ambiguous local D1 layout');
 const db=new DatabaseSync(files[0],{readOnly:true});
 try{db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1000; BEGIN');try{return domainDigest(Object.fromEntries(domainTables.map(t=>[t,sortRows(db.prepare('SELECT * FROM '+t).all())])));}finally{db.exec('ROLLBACK');}}
 finally{db.close();}
});}
function beginOperation(obs,storage){return {before:liveDomain(storage),writesBefore:{...obs.writes}};}
function endOperation(obs,storage,start,phase,label){
 const result={phase,label,...start,after:liveDomain(storage),writesAfter:{...obs.writes}};
 assert.deepEqual(result.after,result.before,'Read-only operation mutated domain '+label);assert.deepEqual(result.writesAfter,result.writesBefore,'Implicit protected write '+label);return result;
}
// Passive RF05-only observation of the actual loopback proxy response for
// the expected permissions 401. The page consumes the status, not its JSON.
// No new HTTP request, response substitution, header mutation or fallback.
const permissionsPath='/api/account/permissions';
const networkRoute=path=>path===permissionsPath?'permissions':path==='/api/admin/session'?'session':path===prefix+'/draft'?'draft':path==='/private-fixture'?'fixture':'document';
function requestProof(headers,allowedOrigin){
 return {authenticated:/(?:^|;\s*)fc_player_local=/.test(headers.cookie??''),version:headers[version.toLowerCase()]??null,csrfPresent:typeof headers['x-csrf-token']==='string'&&headers['x-csrf-token'].length>0,sameOrigin:headers.origin===allowedOrigin};
}
function requestLifecycle(){
 let resolveTerminal;const terminal=new Promise(ok=>{resolveTerminal=ok;});
 return {state:'pending',terminal,settle(state){if(this.state==='pending'){this.state=state;resolveTerminal(state);}else if(state==='failed')this.state='failed';}};
}
function observeDeniedPermissionWire(server,allowedOrigin){
 let epoch=0,unexpected=false;const epochs=new Map(),matched=new Map(),host=new URL(allowedOrigin).host;
 const listener=(req,res)=>{
  if(new URL(req.url,'http://127.0.0.1').pathname!==permissionsPath)return;
  const list=epochs.get(epoch);
  if(!list){unexpected=true;return;}
  const entry={state:'pending',status:null,method:req.method,proof:requestProof(req.headers,allowedOrigin),payload:null};
  let settle;entry.ready=new Promise(ok=>{settle=ok;});list.push(entry);
  let length=0,invalid=req.url!==permissionsPath||req.headers.host!==host||req.method!=='GET';const chunks=[];
  const capture=(chunk,encoding)=>{
   if(chunk===undefined||chunk===null||typeof chunk==='function')return;
   try{const bytes=typeof chunk==='string'?Buffer.from(chunk,typeof encoding==='string'?encoding:undefined):Buffer.from(chunk);length+=bytes.length;if(length>65536)invalid=true;else chunks.push(bytes);}
   catch{invalid=true;}
  };
  // Only observe bytes; keep arguments, receiver and original return values.
  const write=res.write,end=res.end;
  res.write=function(...args){capture(args[0],args[1]);return write.apply(this,args);};
  res.end=function(...args){capture(args[0],args[1]);return end.apply(this,args);};
  const finish=state=>{
   if(entry.state!=='pending')return;
   entry.status=res.statusCode;
   if(state==='finished'&&!invalid){
    try{entry.bytes=Buffer.concat(chunks);entry.payload=JSON.parse(entry.bytes.toString('utf8'));assert.ok(entry.payload&&typeof entry.payload==='object'&&!Array.isArray(entry.payload));}
    catch{invalid=true;}
   }
   entry.state=state==='finished'&&!invalid?'finished':'failed';chunks.length=0;settle();
  };
  res.once('finish',()=>finish('finished'));res.once('close',()=>{if(!res.writableFinished)finish('failed');});res.once('error',()=>finish('failed'));
 };
 server.prependListener('request',listener);
 return {
  begin(next){assert.equal(unexpected,false,'Unscoped permissions wire request');if(epoch)assert.ok(epochs.get(epoch).every(x=>x.state==='finished'),'Previous permissions wire epoch incomplete');epoch=next;assert.ok(!epochs.has(epoch));epochs.set(epoch,[]);},
  states(e){return (epochs.get(e)??[]).map(x=>x.state);},
  async match(e,items){
   const list=epochs.get(e)??[];
   assert.equal(unexpected,false,'Unscoped permissions wire request');
   assert.ok(items.length>0,'Missing browser permissions response');
   assert.equal(list.length,items.length,'Permissions browser/wire count mismatch');
   await Promise.all(list.map(x=>x.ready));
   assert.equal(list.length,items.length,'Late permissions wire response');
   for(const x of list){assert.equal(x.state,'finished','Incomplete permissions wire response');assert.equal(x.status,401);assert.equal(x.method,'GET');assert.ok(x.payload.permissions===undefined||Array.isArray(x.payload.permissions),'Invalid permissions response');assert.equal(requiredPermissions.every(p=>x.payload.permissions?.includes(p)),false,'401 response granted permissions');}
   // Duplicates are admissible only when all actual proofs are identical.
   const proof=list[0];for(const x of list)assert.ok(JSON.stringify({proof:x.proof,payload:x.payload})===JSON.stringify({proof:proof.proof,payload:proof.payload}),'Ambiguous permissions wire correlation');
   for(const item of items){
    assert.equal(item.status,401);assert.equal(item.method,'GET');assert.equal(item.cacheControl,'no-store');if(item.nativeCompletion){assert.equal(item.nativeCompletion.kind,'cdp-loading-finished');assert.ok(item.lifecycle.state!=='failed'&&item.contextLifecycle.state!=='failed','Browser 401 request failed');assert.ok(item.nativeCompletion.bytes.equals(proof.bytes),'Native/server permissions body mismatch');}
    else assert.equal(item.lifecycle.state,'finished','Browser 401 request did not finish');
    Object.assign(item,proof.proof,{payload:structuredClone(proof.payload),headersStage:'wire-complete',bodyStage:'wire-complete'});
   }
   matched.set(e,items.length);
  },
  verify(){assert.equal(unexpected,false,'Unscoped permissions wire request');assert.ok(epochs.size>0,'Missing permission epochs');for(const [e,list] of epochs){assert.equal(matched.get(e),list.length,'Unmatched permissions wire response');assert.ok(list.length>0&&list.every(x=>x.state==='finished'),'Incomplete permissions wire epoch');}},
  close(){server.removeListener('request',listener);}
 };
}
function collectPrivateEvidence(item,req,response,allowedOrigin,wire,native=null){
 // Only the specifically armed session-invalid permissions 401 uses wire.
 if(wire&&item.path===permissionsPath&&item.status===401){
  item.headersStage='wire-pending';item.bodyStage='wire-pending';
  if(native)return Promise.resolve(); // records() requires independent CDP completion before wire.match.
  return item.lifecycle.terminal.then(state=>{assert.equal(state,'finished','Browser 401 request failed');});
 }
 item.headersStage='pending';item.bodyStage='pending';
 const headers=Promise.resolve().then(()=>req.allHeaders()).then(value=>{Object.assign(item,requestProof(value,allowedOrigin));item.headersStage='complete';},()=>{item.headersStage='failed';throw Error('Native request headers unavailable');});
 const body=Promise.resolve().then(()=>item.path==='/private-fixture'?response.finished():response.json()).then(value=>{if(item.path!=='/private-fixture')item.payload=value;item.bodyStage='complete';},()=>{item.bodyStage='failed';throw Error('Native response body unavailable');});
 return Promise.all([headers,body]);
}
function networkEvidenceDiagnostic(label,epoch,requests,wire,status){
 const safeLabel=/^[a-z0-9.-]+$/.test(label)?label:'epoch';
 for(const [i,x] of requests.entries()){
  const item=x.item,stage='browser.network-evidence.'+safeLabel+'.epoch-'+epoch+'.request-'+(i+1)+'.'+networkRoute(x.path)+'.status-'+(item?.status??0)+'.lifecycle-'+x.lifecycle.state+'.headers-'+(item?.headersStage??'unseen')+'.body-'+(item?.bodyStage??'unseen');
  note(stage,status);
 }
 if(wire)for(const [i,x] of requests.entries())if(x.item?.contextLifecycle)note('browser.network-evidence.'+safeLabel+'.epoch-'+epoch+'.request-'+(i+1)+'.context-'+x.item.contextLifecycle.state+'.route-'+(x.item.routeProof?.state??'unseen')+'.native-'+(x.item.nativeCompletion?'finished':'unseen'),status);
 if(wire)for(const [i,state] of wire.states(epoch).entries())note('browser.network-evidence.'+safeLabel+'.epoch-'+epoch+'.wire-'+(i+1)+'.'+state,status);
}
// Independent, passive CDP observation. Do not enable Fetch on a second
// session: Playwright owns interception and the existing loopback guard.
function deniedCdpTracker(cdp,allowedOrigin){
 const url=allowedOrigin+permissionsPath,epochs=new Map(),byId=new Map(),extra=new Map();
 let epoch=0,unexpected=false;
 const isPermission=value=>{try{return new URL(value).pathname===permissionsPath;}catch{return false;}};
 const signal=e=>{if(e){e.wake?.();e.wake=null;}};
 const current=()=>epochs.get(epoch);
 const metadata=id=>{if(!extra.has(id))extra.set(id,{request:0,response:0,status:null,fetch:0,earlyFailure:false});return extra.get(id);};
 const mutate=(id,fn)=>{const entry=byId.get(id);if(entry){fn(entry);signal(epochs.get(entry.epoch));}};
 cdp.on('Network.requestWillBeSent',p=>{
  if(!isPermission(p.request.url)&&!byId.has(p.requestId))return;
  const e=current();if(!e){unexpected=true;return;}
  if(byId.has(p.requestId)){mutate(p.requestId,x=>{x.invalid=true;});unexpected=true;return;}
  const entry={epoch,id:p.requestId,frame:p.frameId,loader:p.loaderId,method:p.request.method,kind:p.type,status:null,cache:null,response:false,terminal:'pending',invalid:p.request.url!==url||p.request.method!=='GET'||!!p.redirectResponse||!p.frameId||!p.loaderId};
  byId.set(p.requestId,entry);e.entries.push(entry);signal(e);
 });
 cdp.on('Network.responseReceived',p=>mutate(p.requestId,x=>{
  if(x.response||x.terminal!=='pending'||p.response.url!==url||(p.frameId!==undefined&&p.frameId!==x.frame)||p.loaderId!==x.loader||p.response.fromDiskCache||p.response.fromServiceWorker||p.response.fromPrefetchCache)x.invalid=true;
  x.response=true;x.status=p.response.status;
  x.cache=Object.entries(p.response.headers??{}).find(([k])=>k.toLowerCase()==='cache-control')?.[1]??null;
 }));
 cdp.on('Network.requestServedFromCache',p=>mutate(p.requestId,x=>{x.invalid=true;}));
 cdp.on('Network.loadingFinished',p=>mutate(p.requestId,x=>{
  if(x.terminal!=='pending'||!x.response||!Number.isFinite(p.encodedDataLength)||p.encodedDataLength<=0)x.invalid=true;
  x.terminal='finished';
 }));
 cdp.on('Network.loadingFailed',p=>{metadata(p.requestId).earlyFailure=true;mutate(p.requestId,x=>{x.terminal='failed';x.invalid=true;});});
 cdp.on('Network.requestWillBeSentExtraInfo',p=>{metadata(p.requestId).request++;});
 cdp.on('Network.responseReceivedExtraInfo',p=>{const m=metadata(p.requestId);m.response++;m.status=p.statusCode;mutate(p.requestId,x=>{if(m.response>1||m.status!==401)x.invalid=true;});});
 // These events are session-scoped and may not be visible to the passive
 // session. Observe if present, never infer absence of interception/auth.
 cdp.on('Fetch.requestPaused',p=>{if(isPermission(p.request?.url)){const e=current();if(e)e.fetch++;if(p.networkId)metadata(p.networkId).fetch++;}});
 cdp.on('Fetch.authRequired',p=>{if(isPermission(p.request?.url)){const e=current();if(e)e.auth++;}});
 const valid=(x,frame)=>{
  const m=metadata(x.id);
  assert.ok(!x.invalid&&!m.earlyFailure&&x.terminal!=='failed','Native permissions request failed or ambiguous');
  assert.ok(x.frame===frame.id&&x.loader===frame.loaderId,'Native permissions frame/loader mismatch');
  assert.ok(x.kind==='Fetch'||x.kind==='XHR','Unexpected native permissions resource type');
  assert.ok(m.request<=1&&m.response<=1&&(m.response===0||m.status===401),'Native permissions extra-info mismatch');
 };
 return {
  begin(next){assert.equal(unexpected,false,'Unscoped native permissions request');if(epoch)this.verifyEpoch(epoch);assert.ok(!epochs.has(next));epoch=next;epochs.set(epoch,{entries:[],fetch:0,auth:0,wake:null,matched:null});},
  async match(e,items,frame){
   const state=epochs.get(e);assert.ok(state&&frame.id&&frame.loaderId,'Missing native permission epoch/frame');
   assert.equal(items.length,1,'Ambiguous browser permissions request');
   const item=items[0];assert.ok(item.status===401&&item.method==='GET'&&item.cacheControl==='no-store'&&item.mainFrame,'Invalid browser permissions response');
   let x;
   for(;;){
    assert.equal(unexpected,false,'Unscoped native permissions request');assert.ok(state.entries.length<=1,'Ambiguous native permissions request');
    x=state.entries[0];if(x){valid(x,frame);if(x.terminal==='finished')break;}
    await new Promise(ok=>{state.wake=ok;});
   }
   assert.ok(x.response&&x.status===401&&x.cache==='no-store','Native permissions 401/no-store mismatch');
   let result;try{result=await cdp.send('Network.getResponseBody',{requestId:x.id});}catch{throw Error('Native permissions body unavailable');}
   assert.ok(typeof result?.body==='string'&&typeof result.base64Encoded==='boolean','Invalid native permissions body');
   assert.ok(result.body.length<=131072,'Native permissions body too large');
   const bytes=Buffer.from(result.body,result.base64Encoded?'base64':'utf8');assert.ok(bytes.length>0&&bytes.length<=65536,'Invalid native permissions body size');
   valid(x,frame);assert.equal(x.terminal,'finished');assert.equal(state.entries.length,1);
   assert.ok(item.lifecycle.state!=='failed'&&item.contextLifecycle.state!=='failed','Playwright permissions request failed');
   assert.ok(item.routeProof,'Missing original permissions interception');await item.routeProof.ready;
   assert.equal(item.routeProof.state,'continued','Permissions interception did not continue');
   assert.ok(item.lifecycle.state!=='failed'&&item.contextLifecycle.state!=='failed','Playwright permissions request failed');
   item.nativeCompletion={kind:'cdp-loading-finished',bytes};state.matched={item,frame};
  },
  verifyEpoch(e){const state=epochs.get(e);assert.ok(state&&state.entries.length===1&&state.matched,'Missing unique native permissions proof');const x=state.entries[0],{item,frame}=state.matched;valid(x,frame);assert.equal(x.terminal,'finished');assert.ok(item.lifecycle.state!=='failed'&&item.contextLifecycle.state!=='failed'&&item.routeProof.state==='continued','Late browser permissions failure');},
  verify(){assert.equal(unexpected,false,'Unscoped native permissions request');assert.ok(epochs.size>0);for(const [e,state] of epochs){this.verifyEpoch(e);const {item}=state.matched;const outcome=item.lifecycle.state==='finished'?'page-finished':item.contextLifecycle.state==='finished'?'context-only-finished':'native-only-finished';note('browser.network-native.final.epoch-'+e+'.'+outcome,'END');}},
  diagnostic(e,label,status){
   const state=epochs.get(e);if(!state)return;
   note('browser.network-native.'+label+'.epoch-'+e+'.count-'+state.entries.length+'.fetch-passive-'+state.fetch+'.auth-passive-'+state.auth,status);
   for(const [i,x] of state.entries.entries()){
    const m=metadata(x.id),safeStatus=Number.isInteger(x.status)?x.status:0;
    note('browser.network-native.'+label+'.epoch-'+e+'.request-'+(i+1)+'.status-'+safeStatus+'.terminal-'+x.terminal+'.request-extra-'+m.request+'.response-extra-'+m.response+'.fetch-linked-'+m.fetch+'.invalid-'+Number(x.invalid||m.earlyFailure),status);
   }
  }
 };
}
async function observedContext(allowedOrigin,cookie,wire=null){
 const context=await browser.newContext(contextOptions);
 try{
  let cookiePolicy=null;
  if(cookie){
   await context.addCookies([{name:'fc_player_local',value:cookie,url:allowedOrigin,httpOnly:true,sameSite:'Strict'}]);
   const actual=(await context.cookies(allowedOrigin)).find(c=>c.name==='fc_player_local');assert.ok(actual);assert.equal(actual.httpOnly,true);assert.equal(actual.sameSite,'Strict');assert.equal(actual.path,'/');
   cookiePolicy={httpOnly:actual.httpOnly,sameSite:actual.sameSite,path:actual.path};
  }
  await context.addInitScript(()=>{
   localStorage.setItem('football-conductor:language','en');localStorage.setItem('football-conductor:theme','light');
   const id=crypto.randomUUID();let shown=0,restored=0,trusted=false,persisted=false,pendingChecks=0,pendingViolations=0;
   addEventListener('pageshow',e=>{if(e.isTrusted){shown++;trusted=true;persisted=e.persisted;if(e.persisted)restored++;}});
   const visible=e=>!!e&&e.getClientRects().length>0&&!e.closest('[hidden]');
   function inspect(){
    const host=document.querySelector('#app-admin'),root=host?.querySelector('[data-admin-players-preview-page]');
    const pending=root?!!root.querySelector('[aria-busy="true"]'):host?.dataset.adminAccess==='pending';
    if(!pending)return;pendingChecks++;
    const rows=[...document.querySelectorAll('[data-admin-preview-rows] tr a')].some(visible);
    const enabled=[...document.querySelectorAll('[data-admin-preview-regenerate],[data-admin-players-commit],[data-admin-players-preview]')].some(e=>visible(e)&&!e.disabled);
    if(rows||enabled)pendingViolations++;
   }
   new MutationObserver(inspect).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','disabled','aria-busy','data-admin-access']});
   Object.defineProperty(window,'__rf05NativePage',{value:()=>({id,shown,restored,trusted,persisted,pendingChecks,pendingViolations})});
  });
  const external=[],errors=[],writes={preview:0,commit:0,other:0},posts=[],requests=new Map(),segments=new Map(),privateRequests=new Map(),routeProofs=new Map();let segment=0,label='epoch',native=null;
  await context.route('**/*',route=>{const req=route.request(),url=new URL(req.url());if(url.origin===allowedOrigin){
   if(wire&&url.pathname===permissionsPath){const proof={state:'pending',ready:null};if(routeProofs.has(req)){routeProofs.get(req).state='failed';return route.abort();}routeProofs.set(req,proof);proof.ready=route.continue().then(()=>{if(proof.state!=='failed')proof.state='continued';},()=>{proof.state='failed';throw Error('Permissions route continuation failed');});return proof.ready;}
   return route.continue();}external.push(url.origin);return route.abort();});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  let nativeSession=null;
  if(wire){nativeSession=await bounded('browser.native-cdp.attach',TIMEOUT.context,()=>context.newCDPSession(page));native=deniedCdpTracker(nativeSession,allowedOrigin);await bounded('browser.native-cdp.enable',TIMEOUT.context,()=>nativeSession.send('Network.enable'));}
  page.on('request',req=>{
   const path=new URL(req.url()).pathname;requests.set(req,segment);
   if(privatePaths.has(path))privateRequests.set(req,{epoch:segment,path,lifecycle:requestLifecycle(),contextLifecycle:requestLifecycle(),item:null});
   if(req.method()==='POST'&&path===prefix+'/preview'){assert.equal(req.headers()[version.toLowerCase()],'1');posts.push(req.postDataJSON());writes.preview++;}
   else if(req.method()==='POST'&&path===prefix+'/commit')writes.commit++;
   else if(path.startsWith('/api/')&&!['GET','HEAD','OPTIONS'].includes(req.method())&&path!==prefix+'/draft')writes.other++;
  });
  if(wire){context.on('requestfinished',req=>privateRequests.get(req)?.contextLifecycle.settle('finished'));context.on('requestfailed',req=>privateRequests.get(req)?.contextLifecycle.settle('failed'));}
  page.on('requestfinished',req=>privateRequests.get(req)?.lifecycle.settle('finished'));
  page.on('requestfailed',req=>privateRequests.get(req)?.lifecycle.settle('failed'));
  page.on('response',response=>{
   const req=response.request(),path=new URL(response.url()).pathname,resourceType=req.resourceType();
   if(resourceType==='document'&&req.frame()!==page.mainFrame())return;
   if(resourceType!=='document'&&!privatePaths.has(path))return;
   const epoch=requests.get(req);if(epoch===undefined)return;
   const records=segments.get(epoch)??[];segments.set(epoch,records);
   const headers=response.headers();
   const item={path,method:req.method(),status:response.status(),cacheControl:headers['cache-control']??'',resourceType,authenticated:false};
   if(path===prefix+'/draft')item.privateHeaders={pragma:headers.pragma??'',referrerPolicy:headers['referrer-policy']??'',vary:headers.vary??'',robots:headers['x-robots-tag']??'',nosniff:headers['x-content-type-options']??''};
   records.push(item);
   const privateRequest=privateRequests.get(req);
   if(privateRequest){
    privateRequest.item=item;item.lifecycle=privateRequest.lifecycle;item.contextLifecycle=privateRequest.contextLifecycle;
    if(native&&path===permissionsPath){item.mainFrame=req.frame()===page.mainFrame();Object.defineProperty(item,'routeProof',{get:()=>routeProofs.get(req)});}
    item.ready=collectPrivateEvidence(item,req,response,allowedOrigin,wire,native).catch(()=>{item.failed=true;});
   }else{item.failed=privatePaths.has(path);item.ready=Promise.resolve();}
  });
  const begin=(nextLabel='epoch')=>{label=nextLabel;segment++;segments.set(segment,[]);wire?.begin(segment);native?.begin(segment);return segment;};
  const records=async(epoch=segment)=>{
   const a=segments.get(epoch)??[],selected=()=>[...privateRequests.values()].filter(x=>x.epoch===epoch);
   try{
    networkEvidenceDiagnostic(label,epoch,selected(),wire,'START');native?.diagnostic(epoch,label,'START');
    await bounded('browser.network-evidence',TIMEOUT.protocol,async()=>{
     const current=selected();
     // A failed request must not leave the outer wait hostage to a getter.
     const failure=Promise.race(current.flatMap(x=>[x.lifecycle,...(native?[x.contextLifecycle]:[])].map(lifecycle=>lifecycle.terminal.then(state=>{if(state==='failed')throw Error('Native private request failed');return new Promise(()=>{});}))));
     // A request observed before its response is not silently discarded.
     await Promise.race([Promise.all(current.filter(x=>!x.item).map(x=>x.lifecycle.terminal)),failure]);
     await Promise.race([Promise.all(a.map(x=>x.ready)),failure]);
     assert.ok(a.every(x=>!x.failed),'Native network evidence unavailable');
     if(native){
      const {frameTree}=await Promise.race([nativeSession.send('Page.getFrameTree').catch(()=>{throw Error('Native permissions frame unavailable');}),failure]);
      await Promise.race([native.match(epoch,a.filter(x=>x.path===permissionsPath),frameTree.frame),failure]);
     }
     if(wire)await Promise.race([wire.match(epoch,a.filter(x=>x.path===permissionsPath)),failure]);
     assert.equal(selected().length,current.length,'Late private request during evidence collection');
     assert.ok(current.every(x=>x.item&&x.lifecycle.state!=='failed'),'Missing or failed native private response');
    });
    networkEvidenceDiagnostic(label,epoch,selected(),wire,'END');native?.diagnostic(epoch,label,'END');
   }catch(e){
    failedLifecycle=true;networkEvidenceDiagnostic(label,epoch,selected(),wire,e instanceof LifecycleTimeout?'TIMEOUT':'FAIL');native?.diagnostic(epoch,label,e instanceof LifecycleTimeout?'TIMEOUT':'FAIL');
    if(e instanceof LifecycleTimeout)await closeContext(context,'browser.evidence-timeout.close');
    throw e;
   }
   return a;
  };
  const publicRecord=x=>({path:x.path,method:x.method,status:x.status,cacheControl:x.cacheControl,resourceType:x.resourceType,authenticated:x.authenticated,...(x.privateHeaders?{privateHeaders:x.privateHeaders}:{})});
  const source=async(epoch=segment)=>{const a=await records(epoch),docs=a.filter(x=>x.resourceType==='document'&&x.status===200);assert.equal(docs.length,1,'Missing actual document response');return {document:publicRecord(docs[0]),privateFetch:a.filter(x=>privatePaths.has(x.path)).map(publicRecord)};};
  const evidence=async(epoch=segment)=>{const a=await records(epoch);const last=p=>a.filter(x=>x.path===p).at(-1);const perm=last('/api/account/permissions'),session=last('/api/admin/session'),draft=last(prefix+'/draft');
   return {permissions:perm?{...publicRecord(perm),allRequired:requiredPermissions.every(x=>perm.payload?.permissions?.includes(x))}:null,
    session:session?{...publicRecord(session),csrfPresent:typeof session.payload?.csrfToken==='string'&&session.payload.csrfToken.length>0}:null,
    draft:draft?{...publicRecord(draft),version:draft.version,csrfPresent:draft.csrfPresent,sameOrigin:draft.sameOrigin,code:draft.payload?.error?.code??null,seedMode:draft.payload?.replay?.seedMode??null,statusValue:draft.payload?.status??null,identityDigest:digestJSON([draft.payload?.draftId,draft.payload?.worldGeneration,draft.payload?.seasonNumber]),responseDigest:digestJSON(draft.payload)}:null};
  };
  const doc=async(expected=page.url(),before=null)=>{
   await page.waitForFunction(({expected,before})=>{const p=window.__rf05NativePage?.();return location.href===expected&&p&&p.shown>0&&(!before||p.id!==before.rawId||p.shown>before.shown);},{expected,before:before?{rawId:before.rawId,shown:before.shown}:null});
   const p=await page.evaluate(()=>window.__rf05NativePage());return {...p,rawId:p.id,id:hash(p.id)};
  };
  return {context,page,external,errors,writes,posts,cookiePolicy,contextDigest:hash(crypto.randomUUID()),begin,records,source,evidence,doc,assertWireComplete(){if(wire){wire.verify();native.verify();assert.ok(routeProofs.size===privateRequests.size&&[...privateRequests.values()].every(x=>x.path===permissionsPath&&x.item?.headersStage==='wire-complete'&&x.item?.bodyStage==='wire-complete'&&x.item?.nativeCompletion?.kind==='cdp-loading-finished'&&x.lifecycle.state!=='failed'&&x.contextLifecycle.state!=='failed'&&x.item.routeProof?.state==='continued'),'Late or unexpected private browser request');}},assertClean(){assert.deepEqual(errors,[]);assert.deepEqual(external,[],'Browser attempted non-local requests');}};
 }catch(e){await closeContext(context,'browser.context-init.close');throw e;}
}
const redactedDoc=({rawId,...p})=>p;
async function historyMonitor(obs){
 const {context,page}=obs,cdp=await context.newCDPSession(page),frames=[],misses=[];
 cdp.on('Page.frameNavigated',e=>{if(!e.frame.parentId)frames.push(e);});
 cdp.on('Page.backForwardCacheNotUsed',e=>misses.push(e));
 await cdp.send('Page.enable');
 return {close:()=>cdp.detach(),step:async(direction,expected,before,source,ready)=>{
  const frameStart=frames.length,missStart=misses.length;
  const {currentIndex,entries}=await cdp.send('Page.getNavigationHistory'),entry=entries[currentIndex+(direction==='back'?-1:1)];
  assert.ok(entry&&entry.url===expected,'Expected adjacent history entry');
  const path=new URL(expected).pathname;obs.begin();
  try{
   await cdp.send('Page.navigateToHistoryEntry',{entryId:entry.id});await page.waitForURL(expected,{waitUntil:'commit'});
   await obs.doc(expected,before);await ready();const after=await obs.doc(expected,before);
   let frame,miss;const same=before.id===after.id;
   for(let i=0;i<100;i++){
    frame=frames.slice(frameStart).find(e=>e.frame.url===expected);
    miss=frame&&misses.slice(missStart).find(e=>e.frameId===frame.frame.id&&e.loaderId===frame.frame.loaderId);
    if(frame&&(same||miss))break;await delay(20);
   }
   assert.ok(frame,'Missing correlated top-frame CDP navigation');
   const history=await cdp.send('Page.getNavigationHistory'),entryAfter=history.entries[history.currentIndex];assert.equal(entryAfter.id,entry.id);assert.equal(entryAfter.url,expected);
   const {frameTree}=await cdp.send('Page.getFrameTree');assert.equal(frameTree.frame.url,expected);assert.equal(frameTree.frame.id,frame.frame.id);assert.equal(frameTree.frame.loaderId,frame.frame.loaderId);
   miss=misses.slice(missStart).find(e=>e.frameId===frame.frame.id&&e.loaderId===frame.frame.loaderId);
   const nav=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0],reasons=[];function collect(node){if(!node)return;for(const item of node.reasons??[])reasons.push(item.reason);for(const child of node.children??[])collect(child);}collect(n?.notRestoredReasons);return {type:n?.type??null,reasons};});
   const cdpReasons=miss?[...new Set(miss.notRestoredExplanations.map(x=>x.reason))]:[];
   const result={direction,path,entry:hash(String(entry.id)),entryAfter:hash(String(entryAfter.id)),frame:hash(frame.frame.id),loader:hash(frame.frame.loaderId),frameAfter:hash(frameTree.frame.id),loaderAfter:hash(frameTree.frame.loaderId),event:frame.type,miss:miss?{frame:hash(miss.frameId),loader:hash(miss.loaderId),reasons:cdpReasons}:null,before:redactedDoc(before),after:redactedDoc(after),source,navigationType:nav.type,reasons:[...new Set([...cdpReasons,...(same?[]:nav.reasons)])],outcome:same?'RESTORED':'EXCLUDED'};
   console.log('RF05_BFCACHE_DIAGNOSTIC '+JSON.stringify(result));return result;
  }catch(e){console.log('RF05_BFCACHE_FAILURE '+JSON.stringify({direction,path,types:frames.slice(frameStart).filter(x=>x.frame.url===expected).map(x=>x.type),reasons:misses.slice(missStart).flatMap(x=>x.notRestoredExplanations.map(y=>y.reason))}));throw e;}
 }};
}
async function observeBrowserIdentity(){
 const packageFile=resolve(playwright,'../package.json'),pw=JSON.parse(readFileSync(packageFile,'utf8')).version;
 const cdp=await browser.newBrowserCDPSession();try{
  const {arguments:args}=await cdp.send('Browser.getBrowserCommandLine');
  const unsafeFlags=args.filter(a=>/^--(?:disable-back-forward-cache|enable-back-forward-cache|disable-web-security|ignore-certificate-errors|disable-site-isolation-trials)(?:=|$)/.test(a)||/^--(?:enable|disable)-features=.*(?:BackForwardCache|CacheControlNoStore|ProactivelySwapBrowsingInstance)/i.test(a));
  assert.deepEqual(unsafeFlags,[]);assert.ok(args.some(a=>a==='--headless'||a.startsWith('--headless=')));
  const version=browser.version();assert.equal(version,'145.0.7632.6');assert.equal(pw,'1.58.2');
  const executable=realpathSync(chromium.executablePath());assert.equal(realpathSync(args[0]),executable,'Actual Chromium executable differs');
  return {version,playwright:pw,channel:'chromium',headless:true,ignoredDefaultArgs:['--disable-back-forward-cache'],unsafeFlags,executableMatches:true,argvSha256:digestJSON(args),executableSha256:hash(readFileSync(executable))};
 }finally{await cdp.detach();}
}
async function controlJourney(negative){
 let fixtureRequests=0;const server=createHttpServer((req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path==='/private-fixture'&&negative){fixtureRequests++;res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'private, no-store, max-age=0'});res.end('benign fixture');return;}
  if(path==='/first'||path==='/second'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':negative?'no-store':'public, max-age=60'});
   const fetchScript=negative&&path==='/first'?"fetch('/private-fixture',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('fixture');return r.text()}).then(()=>document.body.dataset.ready='1')":"document.body.dataset.ready='1'";
   res.end('<!doctype html><meta charset="utf-8"><body><p>RF05 benign '+path+'</p><script>'+fetchScript+'</script></body>');return;}
  res.writeHead(404,{'Cache-Control':'no-store'});res.end();
 });
 const tracked=trackServer(server);let obs,monitor,result;
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');const o='http://127.0.0.1:'+server.address().port;
  obs=await observedContext(o);monitor=await historyMonitor(obs);
  const ready=()=>obs.page.locator('body[data-ready="1"]').waitFor();obs.begin();await obs.page.goto(o+'/first');await ready();const first=await obs.doc(),source=await obs.source();
  obs.begin();await obs.page.goto(o+'/second');await ready();await obs.doc();
  // On exclusion the first document executes its own Fetch again; wait for its UI.
  const history=await stage(negative?'control.N.history':'control.P.history',()=>monitor.step('back',o+'/first',first,source,ready));
  obs.assertClean();assert.equal(fixtureRequests,negative?2:0);const initialFixtureRequests=source.privateFetch.filter(x=>x.path==='/private-fixture').length;assert.equal(initialFixtureRequests,negative?1:0);const cookieCount=(await obs.context.cookies()).length;assert.equal(cookieCount,0);result={contextKind:negative?'private-policy-fixture':'public-fixture',contextDigest:obs.contextDigest,originKind:'loopback',cookieCount,history,fixtureRequests:initialFixtureRequests,totalFixtureRequests:fixtureRequests,externalRequests:obs.external.length};
 }finally{try{if(monitor)await closeMonitor(monitor);}finally{try{if(obs)await closeContext(obs.context,'control.context.close');}finally{await closeServer(tracked,'control.server.close');}}}
 return {...result,teardown:true};
}
async function closeMonitor(monitor){try{await stage('browser.cdp.detach',()=>bounded('browser.cdp.detach',TIMEOUT.context,()=>monitor.close()));}catch(e){failedLifecycle=true;await closeBrowser();throw e;}}
async function uiDigest(obs,isPreview){
 return digestJSON(await obs.page.evaluate(preview=>preview?[...document.querySelectorAll('[data-admin-preview-rows] tr a')].map(e=>[e.textContent,e.getAttribute('href')]):[...document.querySelectorAll('[data-players-option]')].map(e=>[e.getAttribute('data-players-option'),e.value,e.checked??null]),isPreview));
}
async function readyAdmin(obs,isPreview){
 const {page}=obs;
 if(isPreview){await page.locator('[data-admin-preview-rows] tr:not(.app-players-loading-row) a').first().waitFor({state:'visible'});await page.locator('[data-admin-players-commit]').waitFor({state:'visible'});}
 else{await page.locator('#app-admin[data-admin-access="granted"] [data-players-option="seed"]').waitFor({state:'visible'});}
}
async function authorizationProof(obs,isPreview){
 const a=await obs.evidence();const d=await obs.doc();assert.equal(a.permissions?.status,200);assert.equal(a.permissions.allRequired,true);
 if(isPreview){assert.equal(a.session?.status,200);assert.equal(a.session.csrfPresent,true);assert.equal(a.draft?.status,200);assert.equal(a.draft.seedMode,'undetermined');assert.equal(a.draft.statusValue,'preview');}
 return {...a,ready:true,cookiePolicy:obs.cookiePolicy,contextDigest:obs.contextDigest,pendingChecks:d.pendingChecks,pendingViolations:d.pendingViolations};
}

async function browserJourney(target,{v0Id,autoId,phase,frozen=false}){
 process.env.FC_ADMIN_API_TARGET=target;process.env.FC_ADMIN_API_POOL='';process.env.FC_DEV_LAN='';delete process.env.FC_DEV_OPERATOR_SOURCE;
 const server=createPreviewServer({subdomains:true,devPreview:true});
 const tracked=trackServer(server);let context,created=[];const journey=frozen?'R1.browser':'S1.browser';
 try{
  server.listen(2000,'127.0.0.1');await once(server,'listening');
  const obs=await observedContext(origin,token);context=obs.context;const {page,posts,external,errors}=obs;
  const beginOp=()=>beginOperation(obs,state);
  const finishOp=(start,label)=>{const proof=endOperation(obs,state,start,phase,label);bfcache.functional.steps.push(proof);return proof;};
  const direct=id=>origin+'/admin/players/preview?draftId='+id;
  const loaded=async()=>{await page.locator('[data-admin-preview-rows] tr:not(.app-players-loading-row) a').first().waitFor({state:'visible'});};
  const regen=page.locator('[data-admin-preview-regenerate]'),dialog=page.locator('[data-player-replay-choice]');
  obs.begin();await page.goto(direct(v0Id));await loaded();await regen.click();await dialog.waitFor();
  const cancelStart=beginOp();await dialog.locator('[data-player-replay-mode="cancel"]').click();await dialog.waitFor({state:'detached'});assert.equal(posts.length,0);finishOp(cancelStart,'cancel');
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
   const reloadStart=beginOp();obs.begin();await page.reload();await loaded();assert.equal(posts.length,1);assert.equal(await page.locator('[data-admin-players-commit]').isEnabled(),true);finishOp(reloadStart,'reload');
  }else{
   const auto=await regenerate(()=>regen.click(),autoId);created.push(auto);
   assert.equal(posts.length,3);assert.ok(!Object.hasOwn(auto.options,'seed'));
   const reloadStart=beginOp();obs.begin();await page.reload();await loaded();assert.equal(posts.length,3);finishOp(reloadStart,'reload');
   const linkStart=beginOp();obs.begin();await page.locator('[data-admin-preview-back]').click();await page.waitForURL(u=>u.pathname==='/admin/players');await readyAdmin(obs,false);assert.equal(posts.length,3);finishOp(linkStart,'back-link');
   const monitor=await historyMonitor(obs);const historyProof=[];
   try{
    const listUrl=page.url(),listDocument=await obs.doc(),listSource=await obs.source(),listUI=await uiDigest(obs,false);
    obs.begin();await page.goto(direct(v0Id));await loaded();const previewDocument=await obs.doc(),previewSource=await obs.source(),previewUI=await uiDigest(obs,true);
    const priorDraft=(await obs.evidence()).draft;assert.equal(priorDraft.status,200);assert.equal(priorDraft.seedMode,'undetermined');
    const backStart=beginOp();const back=await monitor.step('back',listUrl,listDocument,listSource,()=>readyAdmin(obs,false));
    assert.equal(new URL(page.url()).pathname,'/admin/players');assert.equal(posts.length,3);
    const backAuth=await authorizationProof(obs,false),backUI=await uiDigest(obs,false);assert.equal(backUI,listUI);
    historyProof.push({...back,authorization:backAuth,uiBefore:listUI,uiAfter:backUI,operation:finishOp(backStart,'back')});
    const forwardStart=beginOp();const forward=await monitor.step('forward',direct(v0Id),previewDocument,previewSource,()=>readyAdmin(obs,true));assert.equal(posts.length,3);
    const forwardAuth=await authorizationProof(obs,true),forwardUI=await uiDigest(obs,true);assert.equal(forwardUI,previewUI);assert.equal(forwardAuth.draft.responseDigest,priorDraft.responseDigest);
    historyProof.push({...forward,authorization:forwardAuth,uiBefore:previewUI,uiAfter:forwardUI,priorDraftDigest:priorDraft.responseDigest,operation:finishOp(forwardStart,'forward')});
   }finally{await closeMonitor(monitor);}
   const nativeBFCacheObserved=historyProof.some(e=>e.outcome==='RESTORED');
   bfcache.admin=historyProof;bfcache.nativeAdminRestoreCount=historyProof.filter(e=>e.outcome==='RESTORED').length;bfcache.nativeAdminExcludedCount=historyProof.filter(e=>e.outcome==='EXCLUDED').length;
   Object.assign(bfcache.functional,{explicitPreviewPosts:posts.length,commitPosts:obs.writes.commit,otherWrites:obs.writes.other,externalRequests:external.length});
   assert.deepEqual(obs.writes,{preview:3,commit:0,other:0});
   console.log('RF05_BFCACHE_HISTORY '+JSON.stringify(historyProof));note('S1.browser.post-history','START');
   events.push({phase,profile:'S1_V1_NATIVE',browser:true,regeneratedIds:created.map(x=>x.id),posts:posts.length,nativeBFCacheObserved,historyProof});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[],'Browser attempted non-local requests');
  assert.equal(obs.writes.commit,0);assert.equal(obs.writes.other,0);
  syncStage(journey+'.client-identity',()=>assert.deepEqual(clientIdentity(),clientPairing));
  if(!frozen)note('S1.browser.post-history','END');
  events.push({phase,profile:frozen?'R1_FROZEN':'S1_V1_NATIVE',browser:true,actual:frozen?503:200,cancelPosts:0,previewPosts:posts.length,externalRequests:external.length,clientHead:clientPairing.head,clientTree:clientPairing.tree,workerHead:frozen?R1.head:s1.head,workerTree:frozen?R1.tree:s1.tree});return created;
 }finally{try{await closeContext(context,journey+'.context.close');}finally{try{await closeServer(tracked,journey+'.server.close');}finally{delete process.env.FC_ADMIN_API_TARGET;}}}
}

async function adversarialBrowser(target,storage,cases){
 process.env.FC_ADMIN_API_TARGET=target;process.env.FC_ADMIN_API_POOL='';process.env.FC_DEV_LAN='';delete process.env.FC_DEV_OPERATOR_SOURCE;
 const server=createPreviewServer({subdomains:true,devPreview:true});const tracked=trackServer(server);
 try{
  server.listen(2000,'127.0.0.1');await once(server,'listening');
  for(const test of cases){
   note('denial.'+test.case,'START');const wire=test.case==='session-invalid'?observeDeniedPermissionWire(server,origin):null;let obs,result;
   try{
    obs=await observedContext(origin,test.who.cookie.slice('fc_player_local='.length),wire);
    const url=origin+'/admin/players/preview?draftId='+test.id;
    const start=beginOperation(obs,storage),observations=[];
    for(const action of ['direct','reload']){
     obs.begin('denial.'+test.case+'.'+action);if(action==='direct')await obs.page.goto(url);else await obs.page.reload();
     const page=obs.page;await page.waitForFunction(()=>{
      const body=document.querySelector('[data-admin-preview-rows]'),regen=document.querySelector('[data-admin-preview-regenerate]'),commit=document.querySelector('[data-admin-players-commit]'),root=document.querySelector('[data-admin-players-preview-page]');
      return body&&regen?.disabled&&commit?.disabled&&root&&!root.querySelector('[aria-busy="true"]')&&!body.querySelector('a,.app-players-loading-row');
     });
     const {permissions,session,draft}=await obs.evidence(),doc=await obs.doc();
     const rows=await page.locator('[data-admin-preview-rows] a').count(),regenerateDisabled=await page.locator('[data-admin-preview-regenerate]').isDisabled(),commitDisabled=await page.locator('[data-admin-players-commit]').isDisabled();
     assert.equal(rows,0);assert.equal(regenerateDisabled,true);assert.equal(commitDisabled,true);assert.equal(doc.pendingViolations,0);
     if(test.case==='permission-revoked'){assert.equal(permissions?.status,200);assert.equal(permissions.allRequired,false);assert.equal(session,null);assert.equal(draft,null);}
     else if(test.case==='session-invalid'){assert.equal(permissions?.status,401);if(action==='direct')assert.equal(permissions.authenticated,true);assert.equal(permissions.cacheControl,'no-store');assert.equal(permissions.allRequired,false);assert.equal(session,null);assert.equal(draft,null);}
     else{assert.equal(permissions?.status,200);assert.equal(permissions.allRequired,true);assert.equal(draft?.status,test.status);assert.equal(draft.code,test.code);assert.equal(draft.cacheControl,'private, no-store, max-age=0');}
     observations.push({action,permissions,session,draft,rows,regenerateDisabled,commitDisabled,pendingViolations:doc.pendingViolations});
    }
    const operation=endOperation(obs,storage,start,0,test.case);obs.assertClean();assert.deepEqual(obs.writes,{preview:0,commit:0,other:0});
    const last=observations.at(-1);result={case:test.case,fixtureOnly:true,precondition:test.precondition,contextDigest:obs.contextDigest,cookiePolicy:obs.cookiePolicy,externalRequests:obs.external.length,rows:last.rows,regenerateDisabled:last.regenerateDisabled,commitDisabled:last.commitDisabled,pendingViolations:last.pendingViolations,reloads:1,observations,operation};
   }finally{try{if(obs)await closeContext(obs.context,'denial.'+test.case+'.context.close');if(result)obs.assertWireComplete();}finally{wire?.close();}}
   bfcache.functional.adversarial.push({...result,teardown:true});note('denial.'+test.case,'END');
  }
 }finally{try{await closeServer(tracked,'denial.server.close');}finally{delete process.env.FC_ADMIN_API_TARGET;}}
}
async function runAdversarial(){
 // Separate disposable database; never mutate canonical phase sequence/checkpoints.
 const storage=await mkdtemp(join(await realpath(tmpdir()),'fc-rf05-denials-'));let owner,outsider,revoked,invalid;
 try{
  let h=await openDB(storage);try{
   const now=Math.floor(Date.now()/1000);
   owner=await seedUnifiedOperator(h.db,'rf05-deny-owner','rf05-deny-owner@example.invalid',now,'1'.repeat(64));
   outsider=await seedUnifiedOperator(h.db,'rf05-deny-other','rf05-deny-other@example.invalid',now,'2'.repeat(64));
   revoked=await seedUnifiedOperator(h.db,'rf05-deny-revoked','rf05-deny-revoked@example.invalid',now,'3'.repeat(64));
   invalid=await seedUnifiedOperator(h.db,'rf05-deny-invalid','rf05-deny-invalid@example.invalid',now,'4'.repeat(64));
  }finally{await closeDB(h);}
  const cases=[];
  await withWorker(root,'S1_V1_NATIVE',async({call})=>{
   for(const [name,writer,reader,status,code] of [
    ['permission-revoked',revoked,revoked,403,'permission_denied'],
    ['session-invalid',invalid,invalid,401,'authentication_required'],
    ['other-owner',owner,outsider,404,'players_preview_not_found'],
    ['expired',owner,owner,409,'players_preview_expired'],
    ['stale-world',owner,owner,409,'stale_players_preview'],
    ['stale-season',owner,owner,409,'stale_players_preview']]){
    const p=await call('/preview',{options:base},'1',200,writer);
    const read=await call('/draft',{draftId:p.draftId},'1',200,writer);checkRead(p,read,'automatic',base);
    cases.push({case:name,id:p.draftId,who:reader,status,code,precondition:{readStatus:200,seedMode:read.replay.seedMode,identityDigest:digestJSON([read.draftId,read.worldGeneration,read.seasonNumber]),responseDigest:digestJSON(read),transition:name,changedRows:0}});
   }
  },{storage,canonical:false});
  assert.equal(live,null);h=await openDB(storage,{migrate:false,requireExisting:true});
  try{
   const change=async(name,sql,...values)=>{const r=await h.db.prepare(sql).bind(...values).run();assert.equal(r.meta.changes,1,'Fixture transition not applied');cases.find(x=>x.case===name).precondition.changedRows=r.meta.changes;};
   await change('permission-revoked',"DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.write'",revoked.playerId);
   await change('session-invalid','DELETE FROM player_sessions WHERE account_id=?',invalid.playerId);
   await change('expired','UPDATE player_generation_drafts SET created_at=created_at-7200,expires_at=expires_at-7200 WHERE id=?',cases.find(x=>x.case==='expired').id);
   await change('stale-world','UPDATE player_generation_drafts SET world_generation=? WHERE id=?',crypto.randomUUID(),cases.find(x=>x.case==='stale-world').id);
   await change('stale-season','UPDATE player_generation_drafts SET season_number=season_number+1 WHERE id=?',cases.find(x=>x.case==='stale-season').id);
  }finally{await closeDB(h);}
  const before=await snapshot(storage);
  await withWorker(root,'S1_V1_NATIVE',async({target})=>adversarialBrowser(target,storage,cases),{storage,canonical:false});
  const after=await snapshot(storage);assert.deepEqual(after,before,'Negative browser suite mutated domain');
  bfcache.functional.adversarialDomain={before:domainDigest(before),after:domainDigest(after)};
 }finally{assert.equal(live,null);await stage('denial.storage.remove',async()=>{await rm(storage,{recursive:true,force:true});assert.equal(existsSync(storage),false);});}
 bfcache.functional.adversarialTeardown=true;
}

let initial,v0state,s1state,r1state,finalState;const markers=[];
try{
 note('replay.body','START');bodyTimer=setTimeout(()=>{void terminalFailure('replay.body');},TIMEOUT.body);
 const handle=await openDB(state);try{const now=Math.floor(Date.now()/1000);actor=await seedUnifiedOperator(handle.db,'rf05-e2e','rf05-e2e@example.invalid',now,token);other=await seedUnifiedOperator(handle.db,'rf05-other','rf05-other@example.invalid',now,'e'.repeat(64));}finally{await closeDB(handle)}
 initial=recordSnapshot('initial',await stage('checkpoint.initial',()=>snapshot()));assert.equal(initial.generated_players.length,0);
 const v0drafts=[];
 await withWorker(v0,'V0_GATED_TEST_ONLY',async({preview,commit})=>{
  for(const options of [base,{...base,seed:'  auto  '},{...base,seed:'fc-auto-12345678-1234-4234-8234-123456789abc'},{...base,seed:'auto'}])v0drafts.push({p:await preview(options),options});
  await commit(v0drafts[3].p.draftId,'01',false);
 });
 v0state=recordSnapshot('V0',await stage('checkpoint.V0',()=>snapshot()));assert.equal(v0state.generated_players.length,1);preservePermanent(initial,v0state,1);exactDrafts(initial,v0state,v0drafts.map(d=>d.p.draftId));
 for(const [i,{p,options}] of v0drafts.entries())assert.equal(checkStorage(v0state,p,options,'V0').status,i===3?'committed':'preview');
 const s1drafts=[];browser=await chromium.launch({channel:'chromium',headless:true,ignoreDefaultArgs:['--disable-back-forward-cache']});
 bfcache.browser=await observeBrowserIdentity();
 bfcache.controls={};bfcache.controls.positive=await stage('control.P',()=>controlJourney(false));bfcache.controls.negative=await stage('control.N',()=>controlJourney(true));
 validateBFCacheControls(bfcache.browser,bfcache.controls);
 await withWorker(root,'S1_V1_NATIVE',async({call,preview,read,commit,target,phase})=>{
  for(const {p,options} of v0drafts)checkRead(p,await read(p.draftId),'V0',options);
  for(const options of [base,base,{...base,seed:'  auto  '},{...base,seed:'  auto  '},{...base,seed:'fc-auto-12345678-1234-4234-8234-123456789abc'},{...base,seed:'auto'}]){const p=await preview(options),mode=Object.hasOwn(options,'seed')?'manual':'automatic';checkRead(p,await read(p.draftId),mode,options);s1drafts.push({p,options,mode});}
  const seeds=s1drafts.slice(0,2).map(d=>d.p.summary.seed);assert.equal(new Set(seeds).size,2);
  for(const d of s1drafts.filter(d=>d.mode==='manual'))assert.equal(d.p.summary.seed,d.options.seed);
  const strip=x=>x.map(({preview_id,...rest})=>rest);assert.deepEqual(strip(s1drafts[2].p.candidates),strip(s1drafts[3].p.candidates));
  for(const route of ['/preview','/draft'])assert.deepEqual(await call(route,{},null,409),{error:{code:'players_replay_upgrade_required'}});
  await commit(s1drafts[5].p.draftId,null,false);
  const uiDrafts=await stage('S1.browser.journey',()=>browserJourney(target,{v0Id:v0drafts[0].p.draftId,autoId:s1drafts[0].p.draftId,phase}));
  for(const [i,d] of uiDrafts.entries()){const p=await stage('S1.readback.'+String(i+1),()=>read(d.id)),mode=Object.hasOwn(d.options,'seed')?'manual':'automatic';checkRead(p,p,mode,d.options);s1drafts.push({p,options:d.options,mode});}
 });
 s1state=recordSnapshot('S1',await stage('checkpoint.S1',()=>snapshot()));unchanged(v0state,s1state,v0drafts.map(d=>d.p.draftId));assert.equal(s1state.generated_players.length,2);preservePermanent(v0state,s1state,1);exactDrafts(v0state,s1state,s1drafts.map(d=>d.p.draftId));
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
  await stage('R1.browser.journey',()=>browserJourney(target,{v0Id:v0drafts[0].p.draftId,autoId:s1drafts[0].p.draftId,phase,frozen:true}));
 });
 const frozenState=recordSnapshot('R1-read-only',await stage('checkpoint.R1-read-only',()=>snapshot()));assert.deepEqual(frozenState,s1state);markers.push('RF05_R1_ROLLBACK_MIXED_STORAGE');
 const pending=[v0drafts[0].p.draftId,v0drafts[1].p.draftId,s1drafts[0].p.draftId,s1drafts[2].p.draftId];
 const receipts=[];
 await withWorker(r1,'R1_FROZEN',async({commit,call,target})=>{
  for(let i=0;i<pending.length;i++)receipts.push(await commit(pending[i],[null,'1','01',null][i],false));
  for(const id of [v0drafts[3].p.draftId,s1drafts[5].p.draftId,...pending])await commit(id,'01',true);
  const publicResponse=await workerRequest(target,'/api/players');assert.equal(publicResponse.status,200);const list=await publicResponse.json();assert.equal(list.count,6);for(const p of list.players)for(const k of ['_fcReplay','replay','seedCandidate','seedMode','seed','replayOptions'])assert.ok(!Object.hasOwn(p,k));
 });
 r1state=recordSnapshot('R1-committed',await stage('checkpoint.R1-committed',()=>snapshot()));unchanged(s1state,r1state,s1state.player_generation_drafts.map(d=>d.id),{committed:pending});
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
 finalState=recordSnapshot('S1-resumed',await stage('checkpoint.S1-resumed',()=>snapshot()));unchanged(r1state,finalState,r1state.player_generation_drafts.map(d=>d.id));
 for(const t of ['generated_players','player_portrait_profiles','player_market_values','sqlite_sequence'])assert.deepEqual(finalState[t],r1state[t]);exactDrafts(r1state,finalState,[resumed.draftId]);assert.equal(checkStorage(finalState,resumed,base,'automatic').status,'preview');
 await stage('denial.suite',()=>runAdversarial());
 validateBFCacheEvidence(bfcache,{head:s1.head,tree:s1.tree});
 markers.push('RF05_S1_RESUME','RF05_REAL_BROWSER_REPLAY');
 requireClean(root);requireClean(r1);assert.deepEqual(identity(root),s1);
 assert.equal(readlinkSync('/proc/self/ns/net'),namespace);assert.deepEqual(Object.keys(networkInterfaces()),['lo']);
 note('replay.body','END');
 }catch(e){
 // A failed attempt can retain redacted partial diagnostics, never the final report or PASS markers.
 writeEvidence('rf05-cross-version-evidence','bfcache-diagnostic.json',{version:2,contractId:BFCACHE_CONTRACT,head:s1.head,tree:s1.tree,complete:false,bfcache});
 throw e;
}finally{
 note('replay.teardown','START');
 try{await closeBrowser();}finally{try{assert.equal(live,null);await stage('canonical.storage.remove',async()=>{await rm(state,{recursive:true,force:true});assert.equal(existsSync(state),false);});}finally{clearTimeout(bodyTimer);}}
}
assert.equal(failedLifecycle,false,'Lifecycle failure cannot certify');assert.equal(testServers.size,0,'Test server cleanup incomplete');
note('replay.teardown','END');
markers.push('RF05_ISOLATION_NO_REMOTE');
const reportEvents=events.map(e=>{if(!Object.hasOwn(e,'regeneratedIds'))return e;const {regeneratedIds,...rest}=e;return {...rest,regeneratedIdDigests:regeneratedIds.map(id=>hash(id))};});
const report={version:2,contractId:BFCACHE_CONTRACT,bfcache,head:s1.head,tree:s1.tree,r1:{head:R1.head,tree:R1.tree},lockSha256,v0Patch,clientPairing,checkpoints,events:reportEvents,markers,teardown:true,localBindingOnly:true,publicationAuthorized:false,networkIsolation:{parentNetworkNamespace,namespace,interfaces:['lo'],unprivileged:true,noNewPrivileges:true,localDatabaseConfigSha256:hash(wranglerConfig)}};
writeEvidence('rf05-cross-version-evidence','report.json',report);
for(const marker of markers)console.log(marker+' PASS');
