// Pure source/selector/ledger contracts; never start a Worker or database here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=(p:string)=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
function moduleCheck(code:string){execFileSync(process.execPath,['--input-type=module','-e',code],{cwd:root,stdio:'pipe'});}
const bfcacheFixtureSource=String.raw`
 // Structural test data only. It can never satisfy production evidence validation.
 function makeBFCacheFixture(head,tree,tables,back='RESTORED',forward='EXCLUDED'){
  const contractId='RF05-BFCACHE-CERT-v2',digest=x=>hash(String(x)),cookiePolicy={httpOnly:true,sameSite:'Strict',path:'/'};
  const permission=(status=200,allRequired=true)=>({path:'/api/account/permissions',method:'GET',status,cacheControl:'no-store',resourceType:'fetch',authenticated:true,allRequired});
  const session={path:'/api/admin/session',method:'GET',status:200,cacheControl:'no-store',resourceType:'fetch',authenticated:true,csrfPresent:true};
  const draft=(status=200,code=null)=>({path:'/api/admin/players/draft',method:'POST',status,cacheControl:'private, no-store, max-age=0',resourceType:'fetch',authenticated:true,version:'1',csrfPresent:true,sameOrigin:true,privateHeaders:{pragma:'no-cache',referrerPolicy:'no-referrer',vary:'Cookie',robots:'noindex, nofollow',nosniff:'nosniff'},code,seedMode:'undetermined',statusValue:'preview',identityDigest:digest('identity'),responseDigest:digest('draft response')});
  const makeOp=(phase,label,preview=0,domain=tables)=>({phase,label,before:structuredClone(domain),after:structuredClone(domain),writesBefore:{preview,commit:0,other:0},writesAfter:{preview,commit:0,other:0}});
  const doc=(id,shown=1,restored=0,persisted=false)=>({id:digest(id),shown,restored,persisted,trusted:true,pendingChecks:1,pendingViolations:0});
  function history(kind,direction,path,outcome){
   const key=kind+'-'+direction,frame=digest(key+'frame'),loader=digest(key+'loader'),entry=digest(key+'entry'),restored=outcome==='RESTORED';
   const reasons=restored?[]:kind==='negative'||direction==='back'?['MainResourceHasCacheControlNoStore','JsNetworkRequestReceivedCacheControlNoStoreResource']:['BrowsingInstanceNotSwapped'];
   return {direction,path,entry,entryAfter:entry,frame,loader,frameAfter:frame,loaderAfter:loader,event:restored?'BackForwardCacheRestore':'Navigation',miss:restored?null:{frame,loader,reasons:[...reasons]},before:doc(key),after:restored?doc(key,2,1,true):doc(key+'new'),source:{document:{path,method:'GET',status:200,cacheControl:kind==='positive'?'public, max-age=60':'no-store',resourceType:'document',authenticated:false},privateFetch:kind==='positive'?[]:kind==='negative'?[{path:'/private-fixture',method:'GET',status:200,cacheControl:'private, no-store, max-age=0',resourceType:'fetch',authenticated:false}]:[direction==='back'?permission():draft()]},navigationType:restored?'navigate':'back_forward',reasons,outcome};
  }
  const controls={positive:{contextKind:'public-fixture',contextDigest:digest('pctx'),originKind:'loopback',cookieCount:0,history:history('positive','back','/first','RESTORED'),fixtureRequests:0,totalFixtureRequests:0,externalRequests:0,teardown:true},negative:{contextKind:'private-policy-fixture',contextDigest:digest('nctx'),originKind:'loopback',cookieCount:0,history:history('negative','back','/first','EXCLUDED'),fixtureRequests:1,totalFixtureRequests:2,externalRequests:0,teardown:true}};
  const steps=[makeOp(2,'cancel'),makeOp(2,'reload',3),makeOp(2,'back-link',3),makeOp(2,'back',3),makeOp(2,'forward',3),makeOp(3,'cancel'),makeOp(3,'reload',1)];
  const admin=[back,forward].map((outcome,i)=>{const label=i?'forward':'back',p=history('admin',label,i?'/admin/players/preview':'/admin/players',outcome);return {...p,authorization:{permissions:permission(),session:i?session:null,draft:i?draft():null,ready:true,cookiePolicy,contextDigest:digest('adminctx'),pendingChecks:1,pendingViolations:0},uiBefore:digest(label+'ui'),uiAfter:digest(label+'ui'),operation:steps.find(x=>x.phase===2&&x.label===label),...(i?{priorDraftDigest:draft().responseDigest}:{})};});
  const adversarialTables=structuredClone(tables);adversarialTables.player_generation_drafts.count=6;adversarialTables.generated_players.count=0;
  const cases=['permission-revoked','session-invalid','other-owner','expired','stale-world','stale-season'];
  const adversarial=cases.map(name=>{const revoked=name==='permission-revoked',invalid=name==='session-invalid',auth=revoked||invalid,obs={permissions:permission(invalid?401:200,!auth),session:auth?null:session,draft:auth?null:draft(name==='other-owner'?404:409,name==='other-owner'?'players_preview_not_found':name==='expired'?'players_preview_expired':'stale_players_preview'),rows:0,regenerateDisabled:true,commitDisabled:true,pendingViolations:0};return {case:name,fixtureOnly:true,precondition:{readStatus:200,seedMode:'automatic',identityDigest:digest(name+'identity'),responseDigest:digest(name+'response'),transition:name,changedRows:name==='other-owner'?0:1},contextDigest:digest('denial '+name),cookiePolicy,externalRequests:0,rows:0,regenerateDisabled:true,commitDisabled:true,pendingViolations:0,reloads:1,observations:['direct','reload'].map(action=>({action,...structuredClone(obs)})),operation:makeOp(0,name,0,adversarialTables),teardown:true};});
  return {contractId,evidenceKind:'structural-fixture',head,tree,phase:2,profile:'S1_V1_NATIVE',browser:{version:'145.0.7632.6',playwright:'1.58.2',channel:'chromium',headless:true,ignoredDefaultArgs:['--disable-back-forward-cache'],unsafeFlags:[],executableMatches:true,argvSha256:digest('structural argv'),executableSha256:digest('structural executable')},controls,admin,nativeAdminRestoreCount:admin.filter(x=>x.outcome==='RESTORED').length,nativeAdminExcludedCount:admin.filter(x=>x.outcome==='EXCLUDED').length,functional:{explicitPreviewPosts:3,commitPosts:0,otherWrites:0,externalRequests:0,steps,adversarial,adversarialDomain:{before:structuredClone(adversarialTables),after:structuredClone(adversarialTables)},adversarialTeardown:true}};
 }
`;
test('RF05 selection retains exact selectors, exclusions and name filters, rejects unknown selectors',()=>{
 moduleCheck(`import assert from 'node:assert/strict';import {parseSelection} from './backend/tools/run-rf05-runtime-profiles.mjs';
 const all=['tests/a-runtime.test.ts','tests/b-runtime.test.ts','tests/c-runtime.test.ts'];
 assert.deepEqual(parseSelection([],all),{files:all,options:[]});
 assert.deepEqual(parseSelection(['backend/tests/a-runtime.test.ts','tests/b-runtime.test.ts','--exclude','tests/b-runtime.test.ts','-t','exact name'],all),{files:[all[0]],options:['-t','exact name']});
 assert.deepEqual(parseSelection(['--exclude=tests/c-runtime.test.ts'],all).files,all.slice(0,2));
 assert.throws(()=>parseSelection(['tests/unknown-runtime.test.ts'],all));assert.throws(()=>parseSelection(['--exclude'],all));assert.throws(()=>parseSelection(['--passWithNoTests'],all));`);
});
test('RF05 source-only phase, writer metadata and workflow hooks remain explicit',()=>{
 const router=read('backend/src/http-admin.ts'),writer=read('backend/src/players-generation-command.ts');
 assert.equal(router.split('const playerReplayCreationFrozen:boolean=false;').length,2);
 assert.ok(!router.includes('const playerReplayCreationFrozen:boolean=true;'));
 assert.ok(writer.includes('const storedOptions={...options,_fcReplay:{version:replay.version,seedMode:replay.seedMode}};'));
 const generator=writer.indexOf('trial=generateTrialWithCatalog(options,');assert.ok(generator>=0&&generator<writer.indexOf('const storedOptions='));
 assert.ok(writer.includes('JSON.stringify(storedOptions),snapshot,trial.count,trial.seed'));
 const general=read('.github/workflows/ci-general.yml'),full=read('.github/workflows/ci-periodic-full.yml');
 for(const workflow of [general,full]){assert.ok(workflow.includes('backend/tools/run-rf05-build-evidence.mjs'));assert.ok(workflow.includes('tools/rf05-browser-replay.mjs'));assert.ok(workflow.includes('rf05-runtime-evidence/'));}
 assert.ok(general.includes('needs: [source, backend, runtime, engine, browser]'));
 assert.ok(general.includes('RF05 mandatory release scope on exact candidate'));assert.ok(general.includes('--certify-scope'));assert.ok(general.includes('test:contracts -- general-source'));assert.ok(general.includes('test:contracts -- general-backend'));assert.ok(general.includes('run: node tools/ci-general.mjs engine'));
 assert.ok(full.includes('npm --prefix backend test -- --exclude tests/lineup-season56-e2e-runtime.test.ts'));
 assert.ok(full.includes('npm --prefix backend test -- tests/lineup-season56-e2e-runtime.test.ts'));
 assert.ok(full.includes("npm --prefix backend test -- tests/worker-runtime.test.ts -t '#791 shared DEV Worker'"));
 const ownership=JSON.parse(read('tools/ci-test-ownership.json')),policy=JSON.parse(read('tools/ci-general-tests.json'));
 assert.equal(ownership.tests['backend/tests/rf05-native-writer-runtime.test.ts'],'backend-runtime');
 assert.equal(ownership.tests['backend/tests/rf05-profile-contract.test.ts'],'backend-contract');
 assert.ok(policy.runtime.includes('backend/tests/rf05-native-writer-runtime.test.ts'));
});
test('RF05 matrix has all 32 IDs, six markers, nine gates and rejects incomplete proof',()=>{
 moduleCheck(`import assert from 'node:assert/strict';import {requirements,markers,gates,validateLedger,BFCACHE_CONTRACT} from './tools/rf05-certification-ledger.mjs';
 const ids=[...Array.from({length:17},(_,i)=>'T'+String(i+1).padStart(2,'0')),...Array.from({length:15},(_,i)=>'RP'+String(i+1).padStart(2,'0'))];assert.deepEqual(Object.keys(requirements),ids);assert.equal(markers.length,6);assert.equal(gates.length,9);
 assert.throws(()=>validateLedger({version:1,head:'a'.repeat(40),tree:'b'.repeat(40),publicationAuthorized:false,newSkips:0,newExclusions:0,newRetries:0,newTodos:0,newAllowFailures:0,unresolvedAnomalies:0,scenarios:[]},'.'));
 assert.throws(()=>validateLedger({version:1,head:'a'.repeat(40),tree:'b'.repeat(40),publicationAuthorized:false,newSkips:0,newExclusions:0,newRetries:0,newTodos:0,newAllowFailures:0,unresolvedAnomalies:0,scenarios:ids.map(id=>({id,proofs:[]}))},'.'));
 for(const scenarios of [[],ids.map(id=>({id,proofs:[]}))])assert.throws(()=>validateLedger({version:2,contractId:BFCACHE_CONTRACT,head:'a'.repeat(40),tree:'b'.repeat(40),publicationAuthorized:false,newSkips:0,newExclusions:0,newRetries:0,newTodos:0,newAllowFailures:0,unresolvedAnomalies:0,scenarios},'.'));`);
});
test('RF05 ledger binds proof to a selected run, attempt, job, evidence excerpt and actual phases',()=>{
 moduleCheck(`import assert from 'node:assert/strict';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';
 import {requirements,markers,gates,gateClaims,validateLedger,validateRuns,BFCACHE_CONTRACT,bfClaimProjection} from './tools/rf05-certification-ledger.mjs';
 import {RF05_BASE,SPORTING_BASE,CONTRACTS_BASE,R1,approvedFiles,resetContractsDelta,resetContractsBefore,sportingResetDelta,sportingResetBefore,ciOptDelta,ciOptBefore} from './backend/tools/rf05-profile-sources.mjs';
 const temp=mkdtempSync(join(tmpdir(),'rf05-ledger-structural-'));const hash=v=>createHash('sha256').update(v).digest('hex');
 ${bfcacheFixtureSource}
 try{
 const head='a'.repeat(40),tree='b'.repeat(40),r1={head:'8de8d81875f9cbf1d247cbb710d08c43e041f5f9',tree:'7d4596140e5067de4bb4e9ed74fedd36802c74e3'};
 const gnames=['General source and site','General backend contracts and migrations','General local Worker and data integrity','General match engine','General desktop browser','CI Result'];
 const fnames={verify:['Verify regression source'],site:['site'],backend:['Full backend contracts, migrations and Worker'],'ongoing-world':['Isolated ongoing-world lifecycle (Node 22)'],'account-browser':['Account UI (chromium)','Account UI (webkit)','Admin access UI (chromium)','Admin access UI (webkit)'],'operator-final':['Final local operator persistence, restart and browser lifecycle'],'match-engine':['match-engine'],browser:['Full browser regression (core)','Full browser regression (responsive)','Full browser regression (webkit)'],result:['Full Regression Result']};
 let id=100;const job=(name,runId,conclusion='success')=>({name,runId,attempt:1,jobId:++id,head,conclusion,status:'completed'});
 const general={head,tree,runId:1,attempt:1,status:'completed',workflow:'.github/workflows/ci-general.yml',event:'pull_request',conclusion:'success',jobs:gnames.map(n=>job(n,1))};
 const baseGeneral={...RF05_BASE,runId:4,attempt:1,status:'completed',event:'push',workflow:'.github/workflows/ci-general.yml',conclusion:'success',jobs:gnames.map(n=>({...job(n,4),head:RF05_BASE.head,status:'completed'}))};
 const full={head,tree,runId:2,attempt:1,status:'completed',workflow:'.github/workflows/ci-periodic-full.yml',event:'workflow_dispatch',conclusion:'success',actualDispatch:true,lanes:Object.entries(fnames).map(([id,names])=>({id,conclusion:'success',jobs:names.map(n=>job(n,2))})),parity:{applicable:false,supportedCssDelta:false,baseSha:'',conclusion:'skipped',jobs:[job('Explicit base visual and CSS parity',2,'skipped')]}};
 const tables=Object.fromEntries(['player_generation_drafts','generated_players','player_portrait_profiles','player_market_values','world_state','sqlite_sequence','d1_migrations'].map(t=>[t,{count:0,sha256:hash(t)}]));
 const phases=['V0_GATED_TEST_ONLY','S1_V1_NATIVE','R1_FROZEN','R1_FROZEN','S1_V1_NATIVE'];
 const clientPairing={head,tree,assetsTree:'1'.repeat(40),adminTree:'2'.repeat(40),proxyFiles:Object.fromEntries(['tools/dev-admin-api-proxy.mjs','tools/shared-nonproduction-proxy.mjs','tools/dev-standings-preview.mjs'].map(p=>[p,'3'.repeat(40)]))};
 const bfcache=makeBFCacheFixture(head,tree,tables);
 const observed={version:2,contractId:BFCACHE_CONTRACT,bfcache,head,tree,r1,clientPairing,markers,teardown:true,publicationAuthorized:false,localBindingOnly:true,checkpoints:['initial','V0','S1','R1-read-only','R1-committed','S1-resumed'].map(label=>({label,tables})),events:phases.map((profile,i)=>({phase:i+1,profile,...(profile==='S1_V1_NATIVE'?{head,tree}:r1),route:i===3?'/commit':'/preview',expected:i===2?503:200,actual:i===2?503:200,bodySha256:hash('fixture')})).concat({phase:2,profile:'S1_V1_NATIVE',nativeBFCacheObserved:true,posts:3,regeneratedIdDigests:[hash('id1'),hash('id2'),hash('id3')],historyProof:bfcache.admin},...[2,3].map(phase=>({phase,profile:phase===2?'S1_V1_NATIVE':'R1_FROZEN',browser:true,clientHead:head,clientTree:tree,workerHead:phase===2?head:r1.head,workerTree:phase===2?tree:r1.tree,actual:phase===2?200:503,cancelPosts:0,externalRequests:0}))),networkIsolation:{unprivileged:true,noNewPrivileges:true,interfaces:['lo'],namespace:'net:[2]',parentNetworkNamespace:'net:[1]'}};
 const data=JSON.stringify(observed);writeFileSync(join(temp,'structural-fixture.json'),data);
 const historicalS0Runs=[{head:'c'.repeat(40),tree:'d'.repeat(40),runId:3,attempt:1,status:'completed',workflow:'.github/workflows/ci-general.yml',event:'push',historicalOnly:true,conclusion:'success',jobs:[{...job('General source and site',3),head:'c'.repeat(40)}]}];
 const proof=(profile='S1_V1_NATIVE')=>({status:'PASS',profile,...(profile==='S1_V1_NATIVE'?{head,tree}:profile==='HISTORICAL_S0'?{head:'c'.repeat(40),tree:'d'.repeat(40),historicalOnly:true}:r1),runId:profile==='HISTORICAL_S0'?3:1,jobId:profile==='HISTORICAL_S0'?historicalS0Runs[0].jobs[0].jobId:general.jobs[2].jobId,attempt:1,assertion:'synthetic structural fixture only',expected:true,actual:true,sha256:hash(data),artifact:'structural-fixture.json',location:{startLine:1,endLine:1,excerptSha256:hash(data)}});
 const addPaths=new Set(['backend/tools/rf05-profile-sources.mjs','backend/tools/run-rf05-runtime-profiles.mjs','backend/tools/rf05-native-build-evidence.mts','backend/tools/run-rf05-build-evidence.mjs','backend/tools/rf05-cross-version.mjs','backend/tests/rf05-native-writer-runtime.test.ts','backend/tests/rf05-profile-contract.test.ts','tools/rf05-browser-replay.mjs','tools/rf05-certification-ledger.mjs']);
 const entry=(path,added,before='4'.repeat(40),after='5'.repeat(40))=>({path,status:added?'A':'M',oldMode:added?'000000':'100644',newMode:'100644',before:added?'0'.repeat(40):before,after});
 const scope={version:1,head,tree,base:RF05_BASE,sportingBase:SPORTING_BASE,contractsBase:CONTRACTS_BASE,r1:R1,sourceOnly:true,publicationAuthorized:false,diffSha256:hash('structural fixture'),baselineDelta:Object.entries(resetContractsDelta).map(([p,after])=>entry(p,p==='backend/src/reset-contracts-command.ts',resetContractsBefore[p],after)),sportingDelta:Object.entries(sportingResetDelta).map(([p,after])=>entry(p,false,sportingResetBefore[p],after)),ciOptDelta:Object.entries(ciOptDelta).map(([p,after])=>entry(p,false,ciOptBefore[p],after)),changes:[...approvedFiles].map(p=>p==='backend/src/http-admin.ts'?entry(p,false,'61962923959988c8434a78d32a40696d35b815f9','fdf5efd4a96f28fdcb0459c2249283f02274c8ee'):p==='backend/src/players-generation-command.ts'?entry(p,false,'f9ad89e797fe19bf5d982d67e858e8cb2fe096bc','f0ce6fe47fc6c25b3372b7721753c66681c73324'):p==='tools/ci-general-tests.json'?entry(p,false,sportingResetDelta[p],'f5b09c9a02313941fbbf581e5ce3c4ea9391d19b'):Object.hasOwn(ciOptDelta,p)?entry(p,false,ciOptDelta[p]):entry(p,addPaths.has(p)))};
 const scopeData=JSON.stringify(scope);writeFileSync(join(temp,'scope-structural-fixture.json'),scopeData);
 const bfProof=claim=>{const p=proof();try{const projection=bfClaimProjection(bfcache,claim);return {...p,evidencePointer:projection.evidencePointer,expected:projection.value,actual:projection.value};}catch{return p;}};
 const report={version:2,contractId:BFCACHE_CONTRACT,head,tree,publicationAuthorized:false,newSkips:0,newExclusions:0,newRetries:0,newTodos:0,newAllowFailures:0,unresolvedAnomalies:0,general,full,baseGeneral,historicalS0Runs,scopeEvidence:{artifact:'scope-structural-fixture.json',sha256:hash(scopeData)},crossVersion:proof(),scenarios:Object.entries(requirements).map(([id,groups])=>({id,proofs:groups.map(([source,claim])=>({...((id==='T12'||id==='RP11')&&source==='backend/tools/rf05-cross-version.mjs'?bfProof(claim):proof(claim.toLowerCase().includes('historical')?'HISTORICAL_S0':source.endsWith('rf04-rollback-floor-runtime.test.ts')&&claim.startsWith('R1')?'R1_FROZEN':'S1_V1_NATIVE')),source,claim}))})),markers:markers.map(id=>({id,proofs:[id==='RF05_REAL_BROWSER_REPLAY'?bfProof('BFCache v2 actual browser replay and report binding'):proof()]})),gates:gates.map(id=>({id,proofs:gateClaims[id].map(claim=>({...(['G04','G05','G07','G09'].includes(id)?bfProof(claim):proof(claim.startsWith('R1 original')||claim.startsWith('R1 fresh')?'R1_FROZEN':claim.startsWith('V0 original')?'V0_GATED_TEST_ONLY':'S1_V1_NATIVE')),claim}))}))};
 assert.equal(validateLedger(report,temp,{structuralFixture:true}).independentRunInspectionStillRequired,true);assert.throws(()=>validateLedger(report,temp),'Structural data must not be accepted as native evidence');
 const bad=mutate=>{const copy=structuredClone(report);mutate(copy);assert.throws(()=>validateLedger(copy,temp,{structuralFixture:true}));};
 bad(r=>r.version=1);bad(r=>delete r.contractId);bad(r=>r.crossVersion.jobId=r.general.jobs[0].jobId);bad(r=>r.scenarios.find(s=>s.id==='T12').proofs.find(p=>p.claim==='native positive BFCache control').jobId=r.general.jobs[0].jobId);bad(r=>r.gates.find(g=>g.id==='G05').proofs.find(p=>p.claim==='BFCache v2 actual browser replay and report binding').jobId=r.general.jobs[0].jobId);bad(r=>r.scenarios.find(s=>s.id==='RP11').proofs.find(p=>p.claim==='native negative no-store control').evidencePointer='/bfcache/controls/positive');bad(r=>{const p=r.scenarios.find(s=>s.id==='T12').proofs.find(p=>p.claim==='native positive BFCache control');p.actual='EXCLUDED';p.expected='EXCLUDED';});bad(r=>delete r.markers.find(m=>m.id==='RF05_REAL_BROWSER_REPLAY').proofs[0].evidencePointer);
 bad(r=>r.scenarios[0].proofs[0].runId=99);bad(r=>r.scenarios[0].proofs[0].attempt=2);bad(r=>r.scenarios[0].proofs[0].jobId=r.full.parity.jobs[0].jobId);bad(r=>r.scenarios[0].proofs[0].location.endLine=2);bad(r=>r.scenarios[0].proofs[0].location.excerptSha256='0'.repeat(64));bad(r=>r.full.lanes[1].jobs[0].jobId=r.full.lanes[0].jobs[0].jobId);bad(r=>r.full.parity.jobs=[]);bad(r=>r.general.jobs.pop());bad(r=>r.newRetries=1);bad(r=>r.markers.pop());bad(r=>r.gates.pop());
 bad(r=>r.general.workflow='.github/workflows/ci-diagnostics.yml');bad(r=>r.general.status='in_progress');bad(r=>r.general.jobs[0].status='queued');bad(r=>r.full.event='schedule');bad(r=>r.full.workflow='.github/workflows/ci-general.yml');bad(r=>r.full.lanes[0].jobs[0].status='in_progress');
 bad(r=>delete r.historicalS0Runs);bad(r=>r.historicalS0Runs[0].jobs[0].jobId=r.general.jobs[2].jobId);bad(r=>r.historicalS0Runs[0].runId=r.baseGeneral.runId);bad(r=>r.historicalS0Runs[0].head=r.head);bad(r=>r.historicalS0Runs[0].jobs[0].status='in_progress');bad(r=>r.scenarios.find(x=>x.id==='T14').proofs[0].jobId=r.general.jobs[2].jobId);bad(r=>r.scenarios.find(x=>x.id==='T14').proofs[0].tree='9'.repeat(40));
 bad(r=>delete r.scopeEvidence);bad(r=>r.scopeEvidence.sha256='0'.repeat(64));bad(r=>r.baseGeneral.head=head);bad(r=>r.baseGeneral.conclusion='failure');bad(r=>r.baseGeneral.jobs.pop());bad(r=>r.baseGeneral.jobs[0].head=head);bad(r=>r.baseGeneral.runId=1);bad(r=>r.baseGeneral.jobs[0].status='in_progress');bad(r=>r.baseGeneral.jobs[0].jobId=r.full.parity.jobs[0].jobId);
 const badScope=mutate=>{const copy=structuredClone(scope);mutate(copy);const bytes=JSON.stringify(copy);writeFileSync(join(temp,'scope-structural-fixture.json'),bytes);bad(r=>r.scopeEvidence.sha256=hash(bytes));writeFileSync(join(temp,'scope-structural-fixture.json'),scopeData);};
 badScope(r=>r.base.head=r1.head);badScope(r=>r.tree='6'.repeat(40));badScope(r=>r.baselineDelta.pop());badScope(r=>r.sportingDelta.pop());badScope(r=>r.ciOptDelta.pop());badScope(r=>r.sportingBase.head=r1.head);badScope(r=>r.changes.find(c=>c.path==='.github/workflows/ci-general.yml').before='6'.repeat(40));badScope(r=>r.contractsBase.head=r1.head);badScope(r=>r.changes.find(c=>c.path==='tools/ci-general-tests.json').after='6'.repeat(40));badScope(r=>r.changes.pop());badScope(r=>r.changes.push(entry('assets/unrelated.js',false)));badScope(r=>r.changes.find(c=>c.path==='backend/src/http-admin.ts').after='6'.repeat(40));badScope(r=>r.changes[0].newMode='100755');
 const changed=structuredClone(observed);changed.events[2].profile='S1_V1_NATIVE';writeFileSync(join(temp,'structural-fixture.json'),JSON.stringify(changed));assert.throws(()=>validateLedger(report,temp,{structuralFixture:true}));
 }finally{rmSync(temp,{recursive:true,force:true});}`);
});


test('RF05 BFCache v2 requires independent native controls, both Admin directions and functional/security invariants',()=>{
 moduleCheck(`import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {validateBFCacheEvidence} from './tools/rf05-certification-ledger.mjs';
 const hash=v=>createHash('sha256').update(v).digest('hex');
 ${bfcacheFixtureSource}
 const head='a'.repeat(40),tree='b'.repeat(40),opts={head,tree,structuralFixture:true};
 const tables=Object.fromEntries(['player_generation_drafts','generated_players','player_portrait_profiles','player_market_values','world_state','sqlite_sequence','d1_migrations'].map(t=>[t,{count:0,sha256:hash(t)}]));
 for(const back of ['RESTORED','EXCLUDED'])for(const forward of ['RESTORED','EXCLUDED']){
  const b=makeBFCacheFixture(head,tree,tables,back,forward);const actual=validateBFCacheEvidence(b,opts);assert.equal(actual.nativeAdminRestoreCount,[back,forward].filter(x=>x==='RESTORED').length);
 }
 const b=makeBFCacheFixture(head,tree,tables,'EXCLUDED','EXCLUDED');assert.throws(()=>validateBFCacheEvidence(b,{head,tree}));
 const bad=mutate=>{const x=structuredClone(b);mutate(x);assert.throws(()=>validateBFCacheEvidence(x,opts));};
 bad(x=>delete x.contractId);bad(x=>x.head='c'.repeat(40));bad(x=>x.tree='d'.repeat(40));bad(x=>x.phase=3);bad(x=>x.profile='R1_FROZEN');
 bad(x=>delete x.controls.positive);bad(x=>delete x.controls.negative);bad(x=>x.controls.positive.history.after.trusted=false);bad(x=>x.controls.positive.history.after.persisted=false);bad(x=>x.controls.positive.history.event='Navigation');bad(x=>x.controls.positive.history.after.id=hash('new'));bad(x=>x.controls.positive.history.after.shown=1);
 bad(x=>x.controls.negative.history.source.document.cacheControl='public, max-age=60');bad(x=>x.controls.negative.history.source.privateFetch=[]);bad(x=>x.controls.negative.history.miss.reasons=['BrowsingInstanceNotSwapped']);bad(x=>x.controls.negative.totalFixtureRequests=1);bad(x=>x.controls.negative.contextDigest=x.controls.positive.contextDigest);bad(x=>x.browser.unsafeFlags.push('--disable-web-security'));bad(x=>x.browser.version='146.0.0.0');bad(x=>x.browser.executableMatches=false);bad(x=>x.controls.positive.cookieCount=1);
 bad(x=>x.admin.pop());bad(x=>x.admin[1].direction='back');bad(x=>x.admin[1].path='/wrong');bad(x=>x.admin[1].entryAfter=hash('wrong'));bad(x=>x.admin[1].loaderAfter=hash('wrong'));bad(x=>x.admin[1].frameAfter=hash('wrong'));bad(x=>x.admin[1].miss.loader=hash('wrong'));bad(x=>x.admin[1].miss.frame=hash('wrong'));bad(x=>x.admin[1].reasons=['masked']);bad(x=>x.admin[1].miss.reasons=['masked']);bad(x=>x.admin[1].miss=null);bad(x=>x.admin[1].reasons.push('UnreviewedReason'));bad(x=>x.admin[1].source.privateFetch=[]);bad(x=>x.admin[1].source.privateFetch[0].authenticated=false);bad(x=>x.admin[1].source.document.cacheControl='private, max-age=60');bad(x=>x.admin[1].after.id=x.admin[1].before.id);bad(x=>x.admin[1].after.persisted=true);bad(x=>x.admin[1].after.restored=1);bad(x=>x.nativeAdminRestoreCount=1);
 bad(x=>x.admin[0].authorization.permissions.allRequired=false);bad(x=>x.admin[0].authorization.cookiePolicy.httpOnly=false);bad(x=>x.admin[0].authorization.pendingViolations=1);bad(x=>x.admin[0].authorization.pendingChecks=0);bad(x=>x.admin[0].uiAfter=hash('stale'));bad(x=>x.admin[1].authorization.session.csrfPresent=false);bad(x=>x.admin[1].authorization.draft.version='01');bad(x=>x.admin[1].authorization.draft.csrfPresent=false);bad(x=>x.admin[1].authorization.draft.sameOrigin=false);bad(x=>x.admin[1].authorization.draft.privateHeaders.vary='*');bad(x=>x.admin[1].authorization.draft.privateHeaders.referrerPolicy='unsafe-url');bad(x=>x.admin[1].authorization.draft.seedMode='manual');bad(x=>x.admin[1].authorization.draft.responseDigest=hash('changed'));
 bad(x=>x.functional.explicitPreviewPosts=4);bad(x=>x.functional.commitPosts=1);bad(x=>x.functional.externalRequests=1);bad(x=>x.functional.steps.pop());bad(x=>x.functional.steps[0].writesAfter.preview=1);bad(x=>x.functional.steps[0].after.generated_players.sha256=hash('modified'));bad(x=>x.functional.adversarial.pop());bad(x=>x.functional.adversarial[0].precondition.changedRows=0);bad(x=>x.functional.adversarial[2].precondition.changedRows=1);bad(x=>x.functional.adversarial[3].precondition.readStatus=404);bad(x=>x.functional.adversarial[0].observations[1].permissions.allRequired=true);bad(x=>x.functional.adversarial[1].observations[1].permissions.status=200);bad(x=>x.functional.adversarial[2].observations[0].draft.status=200);bad(x=>x.functional.adversarial[3].observations[0].draft.code='stale_players_preview');bad(x=>x.functional.adversarial[4].rows=1);bad(x=>x.functional.adversarial[5].commitDisabled=false);bad(x=>x.functional.adversarialTeardown=false);bad(x=>x.functional.adversarialDomain.after.player_generation_drafts.count=5);
 `);
});

test('RF05 release scope is separate from ordinary admission; raw diff retains paths and rejects deletion',()=>{
 moduleCheck(`import assert from 'node:assert/strict';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {execFileSync} from 'node:child_process';
 import {preflight,certifyRf05Scope,readDelta,RF05_BASE,R1} from './backend/tools/rf05-profile-sources.mjs';
 assert.notEqual(RF05_BASE.head,R1.head);assert.doesNotMatch(preflight.toString(),/approvedFiles|readDelta|certifyRf05Scope/);assert.match(certifyRf05Scope.toString(),/validateScopeReport/);
 assert.throws(()=>certifyRf05Scope('bad','bad'));
 const dir=mkdtempSync(join(tmpdir(),'rf05-raw-diff-fixture-'));const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8'}).trim();
 try{git('init','-q');git('config','user.name','Synthetic fixture');git('config','user.email','fixture@example.invalid');git('config','commit.gpgsign','false');
 writeFileSync(join(dir,'old.txt'),'old');git('add','--','old.txt');git('commit','-qm','fixture baseline');const base=git('rev-parse','HEAD');
 writeFileSync(join(dir,'old.txt'),'new');writeFileSync(join(dir,'unrelated file.txt'),'fixture');git('add','--','old.txt','unrelated file.txt');git('commit','-qm','fixture delta');const head=git('rev-parse','HEAD');
 const delta=readDelta(dir,base,head);assert.deepEqual(delta.map(x=>[x.path,x.status]),[['old.txt','M'],['unrelated file.txt','A']]);assert.equal(delta[1].before,'0'.repeat(40));assert.equal(delta[1].newMode,'100644');
 git('rm','--','old.txt');git('commit','-qm','fixture deletion');assert.throws(()=>readDelta(dir,base,git('rev-parse','HEAD')));
 }finally{rmSync(dir,{recursive:true,force:true});}`);
});

test('RF05 server teardown waits for actual socket close events within one deadline and fails closed',()=>{
 // Exercise the exact harness functions without importing its Worker/DB/browser entrypoint.
 const source=read('backend/tools/rf05-cross-version.mjs');
 const extract=(from:string,to:string)=>{const first=source.indexOf(from),last=source.indexOf(to,first);assert.ok(first>=0&&last>first);return source.slice(first,last);};
 moduleCheck(`import assert from 'node:assert/strict';import {EventEmitter,once} from 'node:events';import {createServer,connect} from 'node:net';import {setTimeout as delay} from 'node:timers/promises';
 const testServers=new Set(),TIMEOUT={server:1000},notes=[],emergencies=[];let failedLifecycle=false;
 const stage=async(name,fn)=>fn(),note=(name,status)=>notes.push({name,status}),terminalFailure=async name=>{emergencies.push(name);};
 ${extract('class LifecycleTimeout extends Error','// Only a terminal failure')}
 ${extract('function trackServer(server){','async function openDB(')}
 const real=createServer();real.listen(0,'127.0.0.1');await once(real,'listening');const port=real.address().port;
 try{await assert.rejects(portClosed(port),/Previous listener still active/);}finally{await new Promise((ok,fail)=>real.close(e=>e?fail(e):ok()));}
 await portClosed(port);
 function fixture(){
  const server=new EventEmitter();server.listening=false;server.address=()=>server.listening?{port}:null;
  let callback,closeCalls=0,idleCalls=0,destroyCalls=0;
  server.close=cb=>{closeCalls++;server.listening=false;callback=cb;};server.closeIdleConnections=()=>{idleCalls++;};
  const tracked=trackServer(server);server.listening=true;server.emit('listening');
  const socket=new EventEmitter();socket.destroyed=false;socket.destroy=()=>{destroyCalls++;socket.destroyed=true;};server.emit('connection',socket);
  return {server,tracked,socket,callback:e=>callback(e),counts:()=>({closeCalls,idleCalls,destroyCalls})};
 }
 // Callback first: even a destroyed flag is not an observed close event.
 const a=fixture();let done=false;const pending=closeServer(a.tracked,'callback-first').then(()=>{done=true;});
 await Promise.resolve();a.callback();a.socket.destroyed=true;await delay(0);
 assert.equal(done,false);assert.equal(a.tracked.sockets.size,1);assert.equal(testServers.has(a.tracked),true);assert.equal(a.counts().destroyCalls,0);
 a.socket.emit('close');await pending;assert.equal(done,true);assert.equal(testServers.has(a.tracked),false);assert.equal(a.tracked.sockets.size,0);assert.deepEqual(a.counts(),{closeCalls:1,idleCalls:1,destroyCalls:0});
 // Opposite order must also wait for callback. Multiple socket events must drain.
 const b=fixture(),second=new EventEmitter();second.destroy=()=>assert.fail('Unexpected forced close');b.server.emit('connection',second);
 let finished=false;const reverse=closeServer(b.tracked,'events-first').then(()=>{finished=true;});
 await Promise.resolve();b.socket.emit('close');second.emit('close');await delay(0);assert.equal(finished,false);
 b.callback();await reverse;assert.equal(finished,true);assert.equal(testServers.has(b.tracked),false);
 // A socket that never emits close cannot pass, even after forced destroy.
 TIMEOUT.server=50;const c=fixture(),expired=closeServer(c.tracked,'persistent');await Promise.resolve();c.callback();
 await assert.rejects(expired,LifecycleTimeout);assert.equal(failedLifecycle,true);assert.equal(c.counts().destroyCalls,1);assert.equal(c.tracked.sockets.size,1);assert.equal(testServers.has(c.tracked),true);assert.deepEqual(emergencies,['persistent.forced']);
 c.socket.emit('close');assert.equal(testServers.has(c.tracked),true);assert.equal(notes.some(x=>x.name.startsWith('persistent.after')&&x.status==='END'),false);
 // A callback error must remain a failure, even with no sockets left.
 TIMEOUT.server=1000;const d=fixture(),bad=closeServer(d.tracked,'callback-error');await Promise.resolve();d.socket.emit('close');d.callback(Error('close callback failed'));
 await assert.rejects(bad,/close callback failed/);assert.equal(testServers.has(d.tracked),true);assert.equal(d.counts().destroyCalls,0);
 // A live listener on the actual loopback port must prevent PASS even when
 // the callback and tracked events have completed.
 const active=createServer();active.listen(0,'127.0.0.1');await once(active,'listening');
 try{const e=fixture();e.tracked.port=active.address().port;const badPort=closeServer(e.tracked,'active-port');await Promise.resolve();e.socket.emit('close');e.callback();
 await assert.rejects(badPort,/Previous listener still active/);assert.equal(testServers.has(e.tracked),true);}
 finally{await new Promise((ok,fail)=>active.close(e=>e?fail(e):ok()));}
 assert.equal(failedLifecycle,true);`);
});

test('RF05 session-invalid evidence binds actual 401 wire bytes and browser completion without pending raw-header/body getters',()=>{
 const source=read('backend/tools/rf05-cross-version.mjs');
 const first=source.indexOf('const permissionsPath='),last=source.indexOf('async function observedContext(',first);assert.ok(first>=0&&last>first);
 moduleCheck(`import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';import {setImmediate as tick} from 'node:timers/promises';
 const prefix='/api/admin/players',version='X-FC-Player-Replay-Version',requiredPermissions=['admin.access','admin.world.read','admin.world.write'],notes=[];const note=(stage,status)=>notes.push({stage,status});
 ${source.slice(first,last)}
 const origin='http://app.localhost:2000',server=new EventEmitter(),wire=observeDeniedPermissionWire(server,origin);
 const forbidden=()=>{assert.fail('401 must not call pending Playwright getters');};
 function browser(){const lifecycle=requestLifecycle(),item={path:permissionsPath,method:'GET',status:401,cacheControl:'no-store',lifecycle};const ready=collectPrivateEvidence(item,{allHeaders:forbidden},{json:forbidden},origin,wire);return {item,lifecycle,ready};}
 function respond({status=401,body='{"error":{"code":"authentication_required"}}',cookie='fc_player_local=synthetic-secret',finish=true}={}){
  const res=new EventEmitter();res.statusCode=status;res.writableFinished=false;res.write=function(){return false;};res.end=function(){if(finish){this.writableFinished=true;this.emit('finish');}else this.emit('close');return this;};
  server.emit('request',{url:permissionsPath,method:'GET',headers:{host:'app.localhost:2000',cookie}},res);assert.equal(res.end(body),res);
 }
 wire.begin(1);const a=browser();let done=false;const ready=a.ready.then(()=>{done=true;});respond();await Promise.resolve();assert.equal(done,false);a.lifecycle.settle('finished');await ready;await wire.match(1,[a.item]);
 wire.verify();assert.equal(a.item.authenticated,true);assert.equal(a.item.payload.error.code,'authentication_required');assert.equal(a.item.headersStage,'wire-complete');assert.equal(a.item.bodyStage,'wire-complete');
 networkEvidenceDiagnostic('denial.session-invalid.direct',1,[{path:permissionsPath,lifecycle:a.lifecycle,item:a.item}],wire,'END');
 assert.equal(notes.some(x=>/synthetic-secret|authentication_required|app.localhost/.test(x.stage)),false);assert.ok(notes.some(x=>x.stage.includes('status-401.lifecycle-finished.headers-wire-complete.body-wire-complete')));
 wire.begin(2);const b=browser();respond();b.lifecycle.settle('failed');await assert.rejects(b.ready,/Browser 401 request failed/);await assert.rejects(wire.match(2,[b.item]),/Browser 401 request did not finish/);
 wire.begin(3);const c=browser();c.lifecycle.settle('finished');await c.ready;await assert.rejects(wire.match(3,[c.item]),/count mismatch/);
 wire.begin(4);const d=browser();respond({status:403});d.lifecycle.settle('finished');await d.ready;await assert.rejects(wire.match(4,[d.item]));
 wire.begin(5);const e=browser();respond();e.lifecycle.settle('finished');await e.ready;await wire.match(5,[e.item]);respond();await assert.rejects(wire.match(5,[e.item]),/count mismatch/);assert.throws(()=>wire.verify(),/Unmatched permissions wire response/);
 wire.begin(6);const f=browser();respond({body:'not JSON'});f.lifecycle.settle('finished');await f.ready;await assert.rejects(wire.match(6,[f.item]),/Incomplete permissions wire response/);
 wire.close();assert.equal(server.listenerCount('request'),0);
 const server2=new EventEmitter(),wire2=observeDeniedPermissionWire(server2,origin);wire2.begin(1);const missing={path:permissionsPath,method:'GET',status:401,cacheControl:'no-store',lifecycle:requestLifecycle()};missing.lifecycle.settle('finished');
 const partial=new EventEmitter();partial.statusCode=401;partial.writableFinished=false;partial.write=()=>true;partial.end=function(){this.emit('close');return this;};
 server2.emit('request',{url:permissionsPath,method:'GET',headers:{host:'app.localhost:2000',cookie:'fc_player_local=synthetic-secret'}},partial);partial.end('{}');await assert.rejects(wire2.match(1,[missing]),/Incomplete permissions wire response/);wire2.close();
 // Non-401 protected responses retain both native getters.
 const normal={path:prefix+'/draft',status:409,lifecycle:requestLifecycle()};let releaseHeaders,releaseBody;
 const headers=new Promise(ok=>{releaseHeaders=ok;}),body=new Promise(ok=>{releaseBody=ok;});const p=collectPrivateEvidence(normal,{allHeaders:()=>headers},{json:()=>body},origin,null);
 await Promise.resolve();releaseBody({error:{code:'stale_players_preview'}});await tick();assert.equal(normal.bodyStage,'complete');assert.equal(normal.headersStage,'pending');
 releaseHeaders({cookie:'fc_player_local=synthetic-secret','x-fc-player-replay-version':'1','x-csrf-token':'synthetic',origin});await p;
 assert.equal(normal.authenticated,true);assert.equal(normal.csrfPresent,true);assert.equal(normal.sameOrigin,true);assert.equal(normal.version,'1');assert.equal(normal.payload.error.code,'stale_players_preview');

 // Actual loopback HTTP bytes and write/end forwarding, with browser events
 // simulated here only; the General replay must provide real browser events.
 const {createServer,request}=await import('node:http');
 const {once}=await import('node:events');
 const real=createServer((req,res)=>{res.writeHead(401,{'Cache-Control':'no-store','Content-Type':'application/json'});res.write('{"error":');res.end('{"code":"authentication_required"}}');});
 real.listen(0,'127.0.0.1');await once(real,'listening');const actualWire=observeDeniedPermissionWire(real,origin);
 try{
  actualWire.begin(1);
  const bytes=await new Promise((ok,fail)=>{const req=request({hostname:'127.0.0.1',port:real.address().port,path:permissionsPath,headers:{host:'app.localhost:2000',cookie:'fc_player_local=synthetic-secret'}},res=>{const parts=[];res.on('data',x=>parts.push(x));res.on('error',fail);res.on('end',()=>ok({status:res.statusCode,cacheControl:res.headers['cache-control'],body:Buffer.concat(parts).toString('utf8')}));});req.on('error',fail);req.end();});
  assert.deepEqual(bytes,{status:401,cacheControl:'no-store',body:'{"error":{"code":"authentication_required"}}'});
  const lifecycle=requestLifecycle(),item={path:permissionsPath,method:'GET',status:bytes.status,cacheControl:bytes.cacheControl,lifecycle};
  const ready=collectPrivateEvidence(item,{allHeaders:forbidden},{json:forbidden},origin,actualWire);lifecycle.settle('finished');await ready;await actualWire.match(1,[item]);actualWire.verify();
  assert.equal(item.authenticated,true);assert.equal(item.payload.error.code,'authentication_required');
 }finally{actualWire.close();await new Promise((ok,fail)=>real.close(e=>e?fail(e):ok()));}
 const bad={path:permissionsPath,status:200,lifecycle:requestLifecycle()};await assert.rejects(collectPrivateEvidence(bad,{allHeaders:async()=>{throw Error('raw');}},{json:async()=>({permissions:[]})},origin,null),/Native request headers unavailable/);assert.equal(bad.headersStage,'failed');
 `);
});

test('RF05 CDP 401 requires unique frame/loader, real loadingFinished and identical wire body; never accepts cancellation',()=>{
 const source=read('backend/tools/rf05-cross-version.mjs');
 const first=source.indexOf('const permissionsPath='),last=source.indexOf('async function observedContext(',first);assert.ok(first>=0&&last>first);
 moduleCheck(`import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';import {setImmediate as tick} from 'node:timers/promises';
 const prefix='/api/admin/players',version='X-FC-Player-Replay-Version',requiredPermissions=['admin.access','admin.world.read','admin.world.write'],notes=[];const note=(stage,status)=>notes.push({stage,status});
 ${source.slice(first,last)}
 const origin='http://app.localhost:2000',url=origin+permissionsPath,frame={id:'private-frame-id',loaderId:'private-loader-id'},body='{"error":{"code":"authentication_required"}}';
 function fixture(){
  const cdp=new EventEmitter(),server=new EventEmitter(),wire=observeDeniedPermissionWire(server,origin),native=deniedCdpTracker(cdp,origin);let commands=[],actualBody=body;
  cdp.send=async(method,params)=>{commands.push(method);assert.equal(method,'Network.getResponseBody');assert.equal(params.requestId,'private-network-id');return {body:actualBody,base64Encoded:false};};
  const item={path:permissionsPath,method:'GET',status:401,cacheControl:'no-store',mainFrame:true,lifecycle:requestLifecycle(),contextLifecycle:requestLifecycle(),routeProof:{state:'continued',ready:Promise.resolve()}};
  native.begin(1);wire.begin(1);
  const event={requestId:'private-network-id',frameId:frame.id,loaderId:frame.loaderId,type:'Fetch'};
  const start=(overrides={})=>cdp.emit('Network.requestWillBeSent',{...event,request:{url,method:'GET'},...overrides});
  const response=(overrides={})=>cdp.emit('Network.responseReceived',{...event,response:{url,status:401,headers:{'Cache-Control':'no-store'}},...overrides});
  const finish=()=>cdp.emit('Network.loadingFinished',{requestId:event.requestId,encodedDataLength:120});
  const fail=()=>cdp.emit('Network.loadingFailed',{requestId:event.requestId,canceled:true,errorText:'private-raw-error'});
  const sendWire=()=>{const res=new EventEmitter();res.statusCode=401;res.writableFinished=false;res.write=()=>true;res.end=function(){this.writableFinished=true;this.emit('finish');return this;};server.emit('request',{url:permissionsPath,method:'GET',headers:{host:'app.localhost:2000',cookie:'fc_player_local=private-secret'}},res);res.end(body);};
  return {cdp,wire,native,item,start,response,finish,fail,sendWire,commands,setBody:v=>{actualBody=v;},match:()=>native.match(1,[item],frame)};
 }
 const a=fixture();a.cdp.emit('Network.requestWillBeSentExtraInfo',{requestId:'private-network-id',headers:{Cookie:'private-secret'}});a.start();a.response();a.sendWire();
 let completed=false;const pending=a.match().then(()=>{completed=true;});await tick();assert.equal(completed,false);assert.equal(a.commands.length,0);
 a.cdp.emit('Network.responseReceivedExtraInfo',{requestId:'private-network-id',statusCode:401});a.finish();await pending;await a.wire.match(1,[a.item]);a.native.verify();a.wire.verify();
 assert.equal(a.item.lifecycle.state,'pending');assert.equal(a.item.contextLifecycle.state,'pending');assert.equal(a.item.nativeCompletion.kind,'cdp-loading-finished');assert.equal(a.item.authenticated,true);assert.equal(a.item.headersStage,'wire-complete');assert.deepEqual(a.commands,['Network.getResponseBody']);
 a.native.diagnostic(1,'denial.session-invalid.direct','END');assert.ok(notes.some(x=>x.stage.includes('terminal-finished.request-extra-1.response-extra-1')));assert.ok(notes.every(x=>!/private-|app.localhost|authentication_required/.test(x.stage)));
 a.item.contextLifecycle.settle('finished');a.item.contextLifecycle.settle('failed');assert.throws(()=>a.native.verify(),/Late browser permissions failure/);
 const b=fixture();b.start();b.response();b.sendWire();const canceled=b.match();b.fail();await assert.rejects(canceled,/Native permissions request failed/);assert.equal(b.commands.length,0);
 const c=fixture();c.start();c.response();c.finish();c.sendWire();c.setBody('{"error":{"code":"different"}}');await c.match();await assert.rejects(c.wire.match(1,[c.item]),/Native.server permissions body mismatch/);
 const d=fixture();d.start({loaderId:'wrong-loader'});d.response();d.finish();await assert.rejects(d.match(),/Native permissions request failed|frame.loader mismatch/);
 const e=fixture();e.start();e.response();e.finish();e.start({requestId:'other-id'});await assert.rejects(e.match(),/Ambiguous native permissions request/);
 const f=fixture();f.start();f.response();f.cdp.emit('Network.responseReceivedExtraInfo',{requestId:'private-network-id',statusCode:403});f.finish();await assert.rejects(f.match(),/Native permissions request failed/);
 const g=fixture();g.start();g.response();g.finish();g.item.routeProof.state='failed';await assert.rejects(g.match(),/interception did not continue/);
 const j=fixture();j.start();j.response();j.finish();j.item.lifecycle.settle('failed');await assert.rejects(j.match(),/Playwright permissions request failed/);
 const k=fixture();k.start();k.response();k.finish();k.cdp.send=async()=>{throw Error('private-raw-error');};await assert.rejects(k.match(),/Native permissions body unavailable/);
 const l=fixture();l.start();l.response();l.finish();await l.match();l.start({requestId:'late-id'});assert.throws(()=>l.native.verify(),/Missing unique native permissions proof/);
 const m=fixture();m.start();m.response();m.finish();await assert.rejects(m.native.match(1,[m.item,m.item],frame),/Ambiguous browser permissions request/);
 const n=fixture();n.start();n.response();n.finish();n.item.status=403;await assert.rejects(n.match(),/Invalid browser permissions response/);
 const o=fixture();o.fail();o.start();o.response();o.finish();await assert.rejects(o.match(),/Native permissions request failed/);
 const q=fixture();q.start();q.response();q.finish();q.fail();await assert.rejects(q.match(),/Native permissions request failed/);
 const z=fixture();z.start();z.response({response:{url,status:401,headers:{'Cache-Control':'no-store'},fromDiskCache:true}});z.finish();await assert.rejects(z.match(),/Native permissions request failed/);
 `);
});
