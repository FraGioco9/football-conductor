// Pure source/selector/ledger contracts; never start a Worker or database here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=(p:string)=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
function moduleCheck(code:string){execFileSync(process.execPath,['--input-type=module','-e',code],{cwd:root,stdio:'pipe'});}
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
 moduleCheck(`import assert from 'node:assert/strict';import {requirements,markers,gates,validateLedger} from './tools/rf05-certification-ledger.mjs';
 const ids=[...Array.from({length:17},(_,i)=>'T'+String(i+1).padStart(2,'0')),...Array.from({length:15},(_,i)=>'RP'+String(i+1).padStart(2,'0'))];assert.deepEqual(Object.keys(requirements),ids);assert.equal(markers.length,6);assert.equal(gates.length,9);
 assert.throws(()=>validateLedger({version:1,head:'a'.repeat(40),tree:'b'.repeat(40),publicationAuthorized:false,newSkips:0,newExclusions:0,newRetries:0,newTodos:0,newAllowFailures:0,unresolvedAnomalies:0,scenarios:[]},'.'));
 assert.throws(()=>validateLedger({version:1,head:'a'.repeat(40),tree:'b'.repeat(40),publicationAuthorized:false,newSkips:0,newExclusions:0,newRetries:0,newTodos:0,newAllowFailures:0,unresolvedAnomalies:0,scenarios:ids.map(id=>({id,proofs:[]}))},'.'));`);
});
test('RF05 ledger binds proof to a selected run, attempt, job, evidence excerpt and actual phases',()=>{
 moduleCheck(`import assert from 'node:assert/strict';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';
 import {requirements,markers,gates,gateClaims,validateLedger,validateRuns} from './tools/rf05-certification-ledger.mjs';
 import {RF05_BASE,SPORTING_BASE,CONTRACTS_BASE,R1,approvedFiles,resetContractsDelta,resetContractsBefore,sportingResetDelta,sportingResetBefore,ciOptDelta,ciOptBefore} from './backend/tools/rf05-profile-sources.mjs';
 const temp=mkdtempSync(join(tmpdir(),'rf05-ledger-structural-'));const hash=v=>createHash('sha256').update(v).digest('hex');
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
 const observed={head,tree,r1,clientPairing,markers,teardown:true,publicationAuthorized:false,localBindingOnly:true,checkpoints:['initial','V0','S1','R1-read-only','R1-committed','S1-resumed'].map(label=>({label,tables})),events:phases.map((profile,i)=>({phase:i+1,profile,...(profile==='S1_V1_NATIVE'?{head,tree}:r1),route:i===3?'/commit':'/preview',expected:i===2?503:200,actual:i===2?503:200,bodySha256:hash('fixture')})).concat({phase:2,profile:'S1_V1_NATIVE',nativeBFCacheObserved:true},...[2,3].map(phase=>({phase,profile:phase===2?'S1_V1_NATIVE':'R1_FROZEN',browser:true,clientHead:head,clientTree:tree,workerHead:phase===2?head:r1.head,workerTree:phase===2?tree:r1.tree,actual:phase===2?200:503,cancelPosts:0,externalRequests:0}))),networkIsolation:{unprivileged:true,noNewPrivileges:true,interfaces:['lo'],namespace:'net:[2]',parentNetworkNamespace:'net:[1]'}};
 const data=JSON.stringify(observed);writeFileSync(join(temp,'structural-fixture.json'),data);
 const historicalS0Runs=[{head:'c'.repeat(40),tree:'d'.repeat(40),runId:3,attempt:1,status:'completed',workflow:'.github/workflows/ci-general.yml',event:'push',historicalOnly:true,conclusion:'success',jobs:[{...job('General source and site',3),head:'c'.repeat(40)}]}];
 const proof=(profile='S1_V1_NATIVE')=>({status:'PASS',profile,...(profile==='S1_V1_NATIVE'?{head,tree}:profile==='HISTORICAL_S0'?{head:'c'.repeat(40),tree:'d'.repeat(40),historicalOnly:true}:r1),runId:profile==='HISTORICAL_S0'?3:1,jobId:profile==='HISTORICAL_S0'?historicalS0Runs[0].jobs[0].jobId:general.jobs[2].jobId,attempt:1,assertion:'synthetic structural fixture only',expected:true,actual:true,sha256:hash(data),artifact:'structural-fixture.json',location:{startLine:1,endLine:1,excerptSha256:hash(data)}});
 const addPaths=new Set(['backend/tools/rf05-profile-sources.mjs','backend/tools/run-rf05-runtime-profiles.mjs','backend/tools/rf05-native-build-evidence.mts','backend/tools/run-rf05-build-evidence.mjs','backend/tools/rf05-cross-version.mjs','backend/tests/rf05-native-writer-runtime.test.ts','backend/tests/rf05-profile-contract.test.ts','tools/rf05-browser-replay.mjs','tools/rf05-certification-ledger.mjs']);
 const entry=(path,added,before='4'.repeat(40),after='5'.repeat(40))=>({path,status:added?'A':'M',oldMode:added?'000000':'100644',newMode:'100644',before:added?'0'.repeat(40):before,after});
 const scope={version:1,head,tree,base:RF05_BASE,sportingBase:SPORTING_BASE,contractsBase:CONTRACTS_BASE,r1:R1,sourceOnly:true,publicationAuthorized:false,diffSha256:hash('structural fixture'),baselineDelta:Object.entries(resetContractsDelta).map(([p,after])=>entry(p,p==='backend/src/reset-contracts-command.ts',resetContractsBefore[p],after)),sportingDelta:Object.entries(sportingResetDelta).map(([p,after])=>entry(p,false,sportingResetBefore[p],after)),ciOptDelta:Object.entries(ciOptDelta).map(([p,after])=>entry(p,false,ciOptBefore[p],after)),changes:[...approvedFiles].map(p=>p==='backend/src/http-admin.ts'?entry(p,false,'61962923959988c8434a78d32a40696d35b815f9','fdf5efd4a96f28fdcb0459c2249283f02274c8ee'):p==='backend/src/players-generation-command.ts'?entry(p,false,'f9ad89e797fe19bf5d982d67e858e8cb2fe096bc','f0ce6fe47fc6c25b3372b7721753c66681c73324'):p==='tools/ci-general-tests.json'?entry(p,false,sportingResetDelta[p],'f5b09c9a02313941fbbf581e5ce3c4ea9391d19b'):Object.hasOwn(ciOptDelta,p)?entry(p,false,ciOptDelta[p]):entry(p,addPaths.has(p)))};
 const scopeData=JSON.stringify(scope);writeFileSync(join(temp,'scope-structural-fixture.json'),scopeData);
 const report={version:1,head,tree,publicationAuthorized:false,newSkips:0,newExclusions:0,newRetries:0,newTodos:0,newAllowFailures:0,unresolvedAnomalies:0,general,full,baseGeneral,historicalS0Runs,scopeEvidence:{artifact:'scope-structural-fixture.json',sha256:hash(scopeData)},crossVersion:proof(),scenarios:Object.entries(requirements).map(([id,groups])=>({id,proofs:groups.map(([source,claim])=>({...proof(claim.toLowerCase().includes('historical')?'HISTORICAL_S0':source.endsWith('rf04-rollback-floor-runtime.test.ts')&&claim.startsWith('R1')?'R1_FROZEN':'S1_V1_NATIVE'),source,claim}))})),markers:markers.map(id=>({id,proofs:[proof()]})),gates:gates.map(id=>({id,proofs:gateClaims[id].map(claim=>({...proof(claim.startsWith('R1 original')||claim.startsWith('R1 fresh')?'R1_FROZEN':claim.startsWith('V0 original')?'V0_GATED_TEST_ONLY':'S1_V1_NATIVE'),claim}))}))};
 assert.equal(validateLedger(report,temp).independentRunInspectionStillRequired,true);
 const bad=mutate=>{const copy=structuredClone(report);mutate(copy);assert.throws(()=>validateLedger(copy,temp));};
 bad(r=>r.scenarios[0].proofs[0].runId=99);bad(r=>r.scenarios[0].proofs[0].attempt=2);bad(r=>r.scenarios[0].proofs[0].jobId=r.full.parity.jobs[0].jobId);bad(r=>r.scenarios[0].proofs[0].location.endLine=2);bad(r=>r.scenarios[0].proofs[0].location.excerptSha256='0'.repeat(64));bad(r=>r.full.lanes[1].jobs[0].jobId=r.full.lanes[0].jobs[0].jobId);bad(r=>r.full.parity.jobs=[]);bad(r=>r.general.jobs.pop());bad(r=>r.newRetries=1);bad(r=>r.markers.pop());bad(r=>r.gates.pop());
 bad(r=>r.general.workflow='.github/workflows/ci-diagnostics.yml');bad(r=>r.general.status='in_progress');bad(r=>r.general.jobs[0].status='queued');bad(r=>r.full.event='schedule');bad(r=>r.full.workflow='.github/workflows/ci-general.yml');bad(r=>r.full.lanes[0].jobs[0].status='in_progress');
 bad(r=>delete r.historicalS0Runs);bad(r=>r.historicalS0Runs[0].jobs[0].jobId=r.general.jobs[2].jobId);bad(r=>r.historicalS0Runs[0].runId=r.baseGeneral.runId);bad(r=>r.historicalS0Runs[0].head=r.head);bad(r=>r.historicalS0Runs[0].jobs[0].status='in_progress');bad(r=>r.scenarios.find(x=>x.id==='T14').proofs[0].jobId=r.general.jobs[2].jobId);bad(r=>r.scenarios.find(x=>x.id==='T14').proofs[0].tree='9'.repeat(40));
 bad(r=>delete r.scopeEvidence);bad(r=>r.scopeEvidence.sha256='0'.repeat(64));bad(r=>r.baseGeneral.head=head);bad(r=>r.baseGeneral.conclusion='failure');bad(r=>r.baseGeneral.jobs.pop());bad(r=>r.baseGeneral.jobs[0].head=head);bad(r=>r.baseGeneral.runId=1);bad(r=>r.baseGeneral.jobs[0].status='in_progress');bad(r=>r.baseGeneral.jobs[0].jobId=r.full.parity.jobs[0].jobId);
 const badScope=mutate=>{const copy=structuredClone(scope);mutate(copy);const bytes=JSON.stringify(copy);writeFileSync(join(temp,'scope-structural-fixture.json'),bytes);bad(r=>r.scopeEvidence.sha256=hash(bytes));writeFileSync(join(temp,'scope-structural-fixture.json'),scopeData);};
 badScope(r=>r.base.head=r1.head);badScope(r=>r.tree='6'.repeat(40));badScope(r=>r.baselineDelta.pop());badScope(r=>r.sportingDelta.pop());badScope(r=>r.ciOptDelta.pop());badScope(r=>r.sportingBase.head=r1.head);badScope(r=>r.changes.find(c=>c.path==='.github/workflows/ci-general.yml').before='6'.repeat(40));badScope(r=>r.contractsBase.head=r1.head);badScope(r=>r.changes.find(c=>c.path==='tools/ci-general-tests.json').after='6'.repeat(40));badScope(r=>r.changes.pop());badScope(r=>r.changes.push(entry('assets/unrelated.js',false)));badScope(r=>r.changes.find(c=>c.path==='backend/src/http-admin.ts').after='6'.repeat(40));badScope(r=>r.changes[0].newMode='100755');
 const changed=structuredClone(observed);changed.events[2].profile='S1_V1_NATIVE';writeFileSync(join(temp,'structural-fixture.json'),JSON.stringify(changed));assert.throws(()=>validateLedger(report,temp));
 }finally{rmSync(temp,{recursive:true,force:true});}`);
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
