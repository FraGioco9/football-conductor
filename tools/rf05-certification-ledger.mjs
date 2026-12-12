// A manifest is a requirement, not evidence. Final certification also requires
// independent inspection of the original GitHub run/job/attempt and artifacts.
import assert from 'node:assert/strict';
import {readFileSync,realpathSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {RF05_BASE,SPORTING_BASE,CONTRACTS_BASE,validateScopeReport} from '../backend/tools/rf05-profile-sources.mjs';
const native='backend/tests/rf05-native-writer-runtime.test.ts',generation='backend/tests/players-generation-runtime.test.ts',floor='backend/tests/rf04-rollback-floor-runtime.test.ts',client='tests/admin-players-preview.test.mjs',browser='tools/ci-general-browser.mjs',e2e='backend/tools/rf05-cross-version.mjs';
const local='tests/dev-admin-api-proxy.test.mjs',shared='tests/dev-shared-d1.test.mjs',sharedProxy='tests/shared-nonproduction-proxy.test.mjs',portrait='backend/tests/player-portrait-runtime.test.ts';
// Each ID requires all listed independent coverage groups, not a single generic marker.
// Evidence producers must link actual assertions within the listed test source.
export const requirements=Object.freeze({
 T01:[[native,'four fresh auto previews'],[e2e,'actual browser regenerate']],
 T02:[[native,'manual exact candidate parity'],[e2e,'manual candidate parity and receipts']],
 T03:[[native,'manual legacy and canonical shapes, literal auto and whitespace'],[client,'ordinary form sentinel']],
 T04:[[native,'invalid seed and boundaries'],[client,'form sentinel and invalid seed']],
 T05:[[generation,'V0 fixture with seed'],[e2e,'naturally written V0 and cancel']],
 T06:[[generation,'V0 without seed']],
 T07:[[browser,'V0 automatic manual cancel and zero implicit posts'],[e2e,'real V0 cancel']],
 T08:[[generation,'unsupported malformed metadata and authorized commit'],[browser,'unknown envelope and raw metadata']],
 T09:[[generation,'D1 V0 and V1 fixture round-trip'],[e2e,'native cross-version row digests']],
 T10:[[native,'25 fields native'],[generation,'projection and strict allowlist']],
 T11:[[browser,'normal/direct/replaced history'],[e2e,'real direct, reload and Back']],
 T12:[[client,'V0/V1 history precedence'],[browser,'pending reload and pageshow'],[e2e,'native Chromium BFCache observed']],
 T13:[[floor,'authorization and stale/expired/owner gates'],[generation,'world and season, approval, CSRF'],[e2e,'cross-version owner and committed receipts']],
 T14:[[client,'historical C0/S0 C1/S0 V0 contract'],[floor,'R1 gate'],[e2e,'native C1/S1 and old client rejection']],
 T15:[[floor,'R1 freeze and mixed fixtures'],[e2e,'native V0 S1 R1 S1 without conversion']],
 T16:[[generation,'CC/public/commit/IDs'],[portrait,'atomic portrait and high water'],[e2e,'cross-version public and receipt invariance']],
 T17:[['tests/branding.test.mjs','native audit complete'],['General CI','exact-head 6/6 and overlap review']],
 RP01:[[floor,'header exact and scope'],[native,'native C1']],
 RP02:[[floor,'all invalid values duplicate and unread body'],[native,'S1 rejects old client']],
 RP03:[[floor,'auth CSRF origin pool precedence'],['backend/tests/shared-nonproduction-pool-runtime.test.ts','pool boundaries']],
 RP04:[[floor,'method/path/query/body strict'],[native,'private input rejection']],
 RP05:[[floor,'commit header independence'],[e2e,'pending and committed R1/S1 receipts']],
 RP06:[[local,'two exact private routes and status'],[e2e,'real browser through DEV proxy']],
 RP07:[[sharedProxy,'two shared private routes, header and response'],[shared,'pool and origin']],
 RP08:[[local,'other routes no header forwarding'],[sharedProxy,'no header on other shared routes'],[shared,'handshake and public routes']],
 RP09:[[floor,'hosted and public host/cache denial']],
 RP10:[[client,'historical baseline compatibility'],[floor,'R1 gate'],[e2e,'V0 natural writer before V1']],
 RP11:[[browser,'cached client reload and pending history'],[e2e,'native S1 browser and BFCache']],
 RP12:[[floor,'R1 mixed storage'],[e2e,'naturally produced V1 row read/commit/freeze']],
 RP13:[[client,'unknown envelope/raw blocked'],[e2e,'no S0 after V1 writes']],
 RP14:[[browser,'freeze and transport reload/cancel'],[e2e,'actual 503 and no writes']],
 RP15:[[generation,'storage seed snapshot CC and receipt'],[e2e,'native roundtrip'],['tests/branding.test.mjs','audit'],['General CI','6/6 exact-head']]
});
export const markers=Object.freeze(['RF05_NATIVE_V0_V1_ROUNDTRIP','RF05_R1_ROLLBACK_MIXED_STORAGE','RF05_R1_COMMIT_INVARIANCE','RF05_S1_RESUME','RF05_REAL_BROWSER_REPLAY','RF05_ISOLATION_NO_REMOTE']);
export const gates=Object.freeze(Array.from({length:9},(_,i)=>'G'+String(i+1).padStart(2,'0')));
export const gateClaims=Object.freeze({
 G01:['exact R1 and S1 identity','protected ref and ruleset','lock/schema/consumer/overlap inventory','local isolation','Reset Contracts baseline identity and reconciliation','Sporting Reset baseline identity and reconciliation','CI-OPT V2 baseline identity and reconciliation'],
 G02:['two production files only','private additive atomic writer and all 25 fields','reader/commit/Opening World unchanged'],
 G03:['R1 original runtime and marker evidence','V0 original runtime and marker evidence','R1 fresh A/B provenance and bytes'],
 G04:['32 scenario rows and actual assertions','all native S1 applicable regressions'],
 G05:['six cross-version markers with actual report','natural rows and cleanup verified'],
 G06:['487 baseline ownership and assertion inventory reconciliation','branding records and frames','engine/Reset Players/GEN04/security and all remaining baseline regressions','Reset Contracts exact-head regression','Sporting Reset exact-head regression','CI-OPT V2 exact-head regression'],
 G07:['General actual six job records','S1 fresh A/B provenance and bytes'],
 G08:['FULL actual same-head jobs and matrices','parity applicability and original limits'],
 G09:['original artifacts and attempts checked','no unresolved anomaly or unauthorized omission']
});
const sha=/^[a-f0-9]{40}$/,digest=/^[a-f0-9]{64}$/,numeric=/^[1-9][0-9]*$/;
const r1={head:'8de8d81875f9cbf1d247cbb710d08c43e041f5f9',tree:'7d4596140e5067de4bb4e9ed74fedd36802c74e3'};
const hash=b=>createHash('sha256').update(b).digest('hex');
function exactSet(actual,expected,label){assert.equal(new Set(actual).size,actual.length,'Duplicate '+label);assert.deepEqual([...actual].sort(),[...expected].sort(),label);}
function evidenceBytes(root,artifact,sha256){
 assert.ok(typeof artifact==='string'&&!isAbsolute(artifact)&&artifact.trim());assert.ok(digest.test(sha256));
 const full=realpathSync(resolve(root,artifact)),rel=relative(root,full);assert.ok(rel&&!rel.startsWith('..')&&!isAbsolute(rel),'Evidence path escapes its root');
 const bytes=readFileSync(full);assert.equal(hash(bytes),sha256,'Evidence bytes differ');return bytes;
}
function proof(record,head,tree,evidenceRoot,runs){
 assert.equal(record.status,'PASS');assert.ok(sha.test(record.head)&&sha.test(record.tree));
 assert.ok(['R1_FROZEN','V0_GATED_TEST_ONLY','S1_V1_NATIVE','HISTORICAL_S0'].includes(record.profile));
 if(record.profile==='S1_V1_NATIVE'){assert.equal(record.head,head);assert.equal(record.tree,tree);}
 else if(record.profile!=='HISTORICAL_S0'){assert.equal(record.head,r1.head);assert.equal(record.tree,r1.tree);}
 else assert.ok(record.historicalOnly===true&&record.head!==head&&record.head!==r1.head,'No S0 execution after V1 writes');
 assert.ok(numeric.test(String(record.runId))&&numeric.test(String(record.jobId))&&numeric.test(String(record.attempt)));
 const run=runs.get(String(record.runId));assert.ok(run,'Proof references an unselected run');
 assert.equal(String(record.attempt),String(run.attempt),'Proof references the wrong attempt');assert.ok(run.jobs.has(String(record.jobId)),'Proof references an unknown job');
 assert.equal(run.historicalOnly===true,record.profile==='HISTORICAL_S0','Historical and current runs cannot be interchanged');
 if(run.historicalOnly===true){assert.equal(record.head,run.head);assert.equal(record.tree,run.tree);}
 assert.ok(typeof record.assertion==='string'&&record.assertion.trim());assert.ok(Object.hasOwn(record,'expected')&&Object.hasOwn(record,'actual'));
 assert.deepEqual(record.actual,record.expected,'Observed value differs');assert.ok(digest.test(record.sha256));
 const bytes=evidenceBytes(evidenceRoot,record.artifact,record.sha256);
 const {startLine,endLine,excerptSha256}=record.location??{};
 const lines=bytes.toString('utf8').split('\n');
 assert.ok(Number.isSafeInteger(startLine)&&Number.isSafeInteger(endLine)&&startLine>=1&&endLine>=startLine&&endLine<=lines.length,'Invalid evidence line range');
 const excerpt=lines.slice(startLine-1,endLine).join('\n');assert.ok(excerpt.trim(),'Empty evidence excerpt');assert.ok(digest.test(excerptSha256));assert.equal(hash(excerpt),excerptSha256,'Evidence excerpt mismatch');
}
export function validateLedger(report,root){
 root=realpathSync(root);assert.equal(report.version,1);assert.ok(sha.test(report.head)&&sha.test(report.tree));assert.notEqual(report.head,r1.head);
 assert.equal(report.publicationAuthorized,false);assert.equal(report.newSkips,0);assert.equal(report.newExclusions,0);assert.equal(report.newRetries,0);assert.equal(report.newTodos,0);assert.equal(report.newAllowFailures,0);assert.equal(report.unresolvedAnomalies,0);
 const runs=validateRuns(report);
 // The RF05 release-scope gate is mandatory even when all ordinary CI jobs pass.
 // This is a separate, source-only exact-head artifact, not an asserted CI run.
 const scope=report.scopeEvidence;
 const sourceScope=JSON.parse(evidenceBytes(root,scope.artifact,scope.sha256).toString('utf8'));
 validateScopeReport(sourceScope,report.head,report.tree);
 validateBaseGeneral(report.baseGeneral,runs);
 registerHistoricalS0(report.historicalS0Runs,runs,report);
 exactSet(report.scenarios.map(x=>x.id),Object.keys(requirements),'scenario IDs');
 for(const row of report.scenarios){const expected=requirements[row.id].map(([source,claim])=>source+'\0'+claim);exactSet(row.proofs.map(x=>x.source+'\0'+x.claim),expected,row.id+' coverage');for(const p of row.proofs){
  if(p.claim.toLowerCase().includes('historical'))assert.equal(p.profile,'HISTORICAL_S0');
  else if(p.source===floor&&p.claim.startsWith('R1'))assert.equal(p.profile,'R1_FROZEN');
  else assert.equal(p.profile,'S1_V1_NATIVE');
  proof(p,report.head,report.tree,root,runs);
 }}
 exactSet(report.markers.map(x=>x.id),markers,'marker IDs');for(const m of report.markers){assert.ok(m.proofs.length);for(const p of m.proofs){assert.equal(p.profile,'S1_V1_NATIVE');proof(p,report.head,report.tree,root,runs);}}
 exactSet(report.gates.map(x=>x.id),gates,'gate IDs');for(const g of report.gates){exactSet(g.proofs.map(x=>x.claim),gateClaims[g.id],g.id+' gate claims');for(const p of g.proofs){if(p.claim.startsWith('R1 original')||p.claim.startsWith('R1 fresh'))assert.equal(p.profile,'R1_FROZEN');else if(p.claim.startsWith('V0 original'))assert.equal(p.profile,'V0_GATED_TEST_ONLY');else assert.equal(p.profile,'S1_V1_NATIVE');proof(p,report.head,report.tree,root,runs);}}
 // Require the actual cross-version JSON in addition to the ledger statements.
 const cross=report.crossVersion;assert.equal(cross.profile,'S1_V1_NATIVE');proof(cross,report.head,report.tree,root,runs);
 const observed=JSON.parse(evidenceBytes(root,cross.artifact,cross.sha256).toString('utf8'));
 for(const m of report.markers)assert.ok(m.proofs.some(p=>p.artifact===cross.artifact&&p.sha256===cross.sha256&&p.runId===cross.runId&&p.jobId===cross.jobId&&p.attempt===cross.attempt),'Marker lacks actual cross-version report: '+m.id);
 assert.equal(observed.head,report.head);assert.equal(observed.tree,report.tree);assert.deepEqual(observed.r1,r1);
 exactSet(observed.markers,markers,'actual cross-version markers');assert.equal(observed.teardown,true);assert.equal(observed.publicationAuthorized,false);assert.equal(observed.localBindingOnly,true);
 assert.deepEqual(observed.checkpoints.map(x=>x.label),['initial','V0','S1','R1-read-only','R1-committed','S1-resumed'],'cross-version checkpoint order');
 const tables=['player_generation_drafts','generated_players','player_portrait_profiles','player_market_values','world_state','sqlite_sequence','d1_migrations'];
 for(const c of observed.checkpoints){exactSet(Object.keys(c.tables),tables,'checkpoint tables');for(const t of Object.values(c.tables)){assert.ok(Number.isSafeInteger(t.count)&&t.count>=0);assert.ok(digest.test(t.sha256));}}
 assert.deepEqual(observed.checkpoints[2].tables,observed.checkpoints[3].tables,'R1 read-only state changed');
 const phases=new Map();for(const e of observed.events.filter(e=>e.route)){assert.ok(Number.isSafeInteger(e.phase)&&e.phase>0);assert.equal(e.actual,e.expected);assert.ok(digest.test(e.bodySha256));const identity={profile:e.profile,head:e.head,tree:e.tree};if(phases.has(e.phase))assert.deepEqual(phases.get(e.phase),identity);else phases.set(e.phase,identity);}
 const current={profile:'S1_V1_NATIVE',head:report.head,tree:report.tree},frozen={profile:'R1_FROZEN',...r1},v0={profile:'V0_GATED_TEST_ONLY',...r1};
 assert.deepEqual([...phases.keys()],[1,2,3,4,5]);assert.deepEqual([...phases.values()],[v0,current,frozen,frozen,current]);
 assert.ok(observed.events.some(e=>e.phase===3&&e.route==='/preview'&&e.actual===503));assert.ok(observed.events.some(e=>e.phase===4&&e.route==='/commit'&&e.actual===200));assert.ok(observed.events.some(e=>e.phase===5&&e.route==='/preview'&&e.actual===200));
 // Bind actual C1/S1 and C1/R1 browser observations to the same current client.
 const pairing=observed.clientPairing;
 assert.equal(pairing.head,report.head);assert.equal(pairing.tree,report.tree);assert.ok(sha.test(pairing.assetsTree)&&sha.test(pairing.adminTree));
 exactSet(Object.keys(pairing.proxyFiles),['tools/dev-admin-api-proxy.mjs','tools/shared-nonproduction-proxy.mjs','tools/dev-standings-preview.mjs'],'C1 proxy identities');assert.ok(Object.values(pairing.proxyFiles).every(v=>sha.test(v)));
 const journeys=observed.events.filter(e=>e.browser&&Object.hasOwn(e,'clientHead'));exactSet(journeys.map(e=>e.phase),[2,3],'actual C1/Worker browser pairings');
 for(const e of journeys){const expected=e.phase===2?current:frozen;assert.equal(e.profile,expected.profile);assert.equal(e.clientHead,report.head);assert.equal(e.clientTree,report.tree);assert.equal(e.workerHead,expected.head);assert.equal(e.workerTree,expected.tree);assert.equal(e.actual,e.phase===2?200:503);assert.equal(e.cancelPosts,0);assert.equal(e.externalRequests,0);}
 assert.ok(observed.events.some(e=>e.phase===2&&e.profile==='S1_V1_NATIVE'&&e.nativeBFCacheObserved===true));assert.ok(observed.networkIsolation.unprivileged&&observed.networkIsolation.noNewPrivileges);
 assert.deepEqual(observed.networkIsolation.interfaces,['lo']);assert.notEqual(observed.networkIsolation.namespace,observed.networkIsolation.parentNetworkNamespace);
 return {structurallyValid:true,independentRunInspectionStillRequired:true,head:report.head,tree:report.tree};
}
const generalNames=['General source and site','General backend contracts and migrations','General local Worker and data integrity','General match engine','General desktop browser','CI Result'];
export function validateBaseGeneral(base,runs){
 assert.equal(base.head,RF05_BASE.head);assert.equal(base.tree,RF05_BASE.tree);
 assert.equal(base.workflow,'.github/workflows/ci-general.yml');assert.equal(base.event,'push');assert.equal(base.status,'completed');assert.equal(base.conclusion,'success');
 assert.ok(numeric.test(String(base.runId))&&numeric.test(String(base.attempt)));assert.ok(!runs.has(String(base.runId)),'Baseline run is not an S1 run');
 exactSet(base.jobs.map(j=>j.name),generalNames,'baseline General jobs');const ids=base.jobs.map(j=>String(j.jobId));assert.equal(new Set(ids).size,ids.length);
 for(const j of base.jobs){assert.ok(numeric.test(String(j.jobId)));assert.equal(j.head,RF05_BASE.head);assert.equal(String(j.runId),String(base.runId));assert.equal(String(j.attempt),String(base.attempt));assert.equal(j.conclusion,'success');assert.equal(j.status,'completed');assert.ok([...runs.values()].every(r=>!r.allJobs.has(String(j.jobId))),'Baseline job reused as S1 proof');}
 return base;
}
// The existing historical-S0 coverage must reference its own actual completed
// run/job/attempt, never a current, floor or baseline job relabelled as S0.
export function registerHistoricalS0(history,runs,report){
 assert.ok(Array.isArray(history)&&history.length>0,'Historical S0 run evidence required');
 const used=new Set([...runs.values()].flatMap(r=>[...r.allJobs]));
 for(const j of report.baseGeneral.jobs)used.add(String(j.jobId));
 for(const run of history){
  assert.ok(numeric.test(String(run.runId))&&numeric.test(String(run.attempt)));assert.ok(!runs.has(String(run.runId)));assert.notEqual(String(run.runId),String(report.baseGeneral.runId));
  assert.ok(sha.test(run.head)&&sha.test(run.tree));assert.ok(![report.head,r1.head,RF05_BASE.head,SPORTING_BASE.head,CONTRACTS_BASE.head].includes(run.head),'Historical S0 requires a distinct historical source');
  assert.equal(run.historicalOnly,true);assert.equal(run.status,'completed');assert.equal(run.conclusion,'success');
  assert.ok(['.github/workflows/ci-general.yml','.github/workflows/ci-periodic-full.yml'].includes(run.workflow));assert.ok(['pull_request','push','workflow_dispatch','schedule'].includes(run.event));
  assert.ok(Array.isArray(run.jobs)&&run.jobs.length>0);const jobs=new Set();
  for(const j of run.jobs){const id=String(j.jobId);assert.ok(numeric.test(id)&&!used.has(id),'Historical job ID reused');used.add(id);jobs.add(id);
   assert.equal(j.head,run.head);assert.equal(String(j.runId),String(run.runId));assert.equal(String(j.attempt),String(run.attempt));assert.equal(j.status,'completed');assert.equal(j.conclusion,'success');assert.ok(typeof j.name==='string'&&j.name.trim());}
  runs.set(String(run.runId),{attempt:run.attempt,jobs,allJobs:jobs,historicalOnly:true,head:run.head,tree:run.tree});
 }
}
// Check the selected attempts and unique actual job identifiers before accepting any proof.
export function validateRuns(report){
 const runs=new Map(),allJobIds=new Set();
 function register(run,jobs){
  assert.ok(numeric.test(String(run.runId))&&numeric.test(String(run.attempt)));assert.ok(!runs.has(String(run.runId)),'Duplicate run');
  assert.equal(run.head,report.head);assert.equal(run.tree,report.tree);assert.equal(run.status,'completed');assert.equal(run.conclusion,'success');
  const ids=new Set(),allJobs=new Set();for(const job of jobs){const id=String(job.jobId);assert.ok(numeric.test(id));assert.ok(!allJobIds.has(id),'Duplicate job ID across lanes/runs');allJobIds.add(id);allJobs.add(id);if(job.conclusion==='success')ids.add(id);assert.equal(job.head,report.head);assert.equal(job.status,'completed');assert.equal(String(job.runId),String(run.runId));assert.equal(String(job.attempt),String(run.attempt));}
  runs.set(String(run.runId),{attempt:run.attempt,jobs:ids,allJobs});
 }
 assert.equal(report.general.workflow,'.github/workflows/ci-general.yml');assert.ok(['pull_request','push','workflow_dispatch'].includes(report.general.event));
 exactSet(report.general.jobs.map(j=>j.name),generalNames,'General jobs');for(const j of report.general.jobs)assert.equal(j.conclusion,'success');register(report.general,report.general.jobs);
 assert.equal(report.full.actualDispatch,true);assert.equal(report.full.workflow,'.github/workflows/ci-periodic-full.yml');assert.equal(report.full.event,'workflow_dispatch');
 const full=['verify','site','backend','ongoing-world','account-browser','operator-final','match-engine','browser','result'];
 exactSet(report.full.lanes.map(j=>j.id),full,'FULL lanes');for(const j of report.full.lanes){assert.equal(j.conclusion,'success');
  const expectedCount=j.id==='account-browser'?4:j.id==='browser'?3:1;
  assert.equal(j.jobs.length,expectedCount,j.id+' job count');
  const singleNames={verify:'Verify regression source',site:'site',backend:'Full backend contracts, migrations and Worker','ongoing-world':'Isolated ongoing-world lifecycle (Node 22)','operator-final':'Final local operator persistence, restart and browser lifecycle','match-engine':'match-engine',result:'Full Regression Result'};
  if(Object.hasOwn(singleNames,j.id))assert.equal(j.jobs[0].name,singleNames[j.id]);
  if(j.id==='account-browser')exactSet(j.jobs.map(x=>x.name),['Account UI (chromium)','Account UI (webkit)','Admin access UI (chromium)','Admin access UI (webkit)'],'account matrix');
  if(j.id==='browser')exactSet(j.jobs.map(x=>x.name),['Full browser regression (core)','Full browser regression (responsive)','Full browser regression (webkit)'],'browser matrix');
  for(const m of j.jobs)assert.equal(m.conclusion,'success');}
 const parity=report.full.parity;assert.equal(typeof parity.applicable,'boolean');assert.equal(parity.supportedCssDelta,parity.applicable);
 assert.equal(parity.jobs.length,1);const job=parity.jobs[0];assert.equal(job.name,'Explicit base visual and CSS parity');
 assert.equal(parity.conclusion,parity.applicable?'success':'skipped');assert.equal(job.conclusion,parity.conclusion);
 if(parity.applicable){assert.ok(sha.test(parity.baseSha));assert.notEqual(parity.baseSha,report.head);}else assert.equal(parity.baseSha,'');
 register(report.full,[...report.full.lanes.flatMap(j=>j.jobs),job]);
 return runs;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [file,evidenceRoot]=process.argv.slice(2);assert.ok(file&&evidenceRoot,'Supply actual ledger and evidence directory');
 console.log(JSON.stringify(validateLedger(JSON.parse(readFileSync(file,'utf8')),evidenceRoot)));
}
