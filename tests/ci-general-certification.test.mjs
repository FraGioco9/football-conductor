import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {
 CERTIFICATION_POLICY_VERSION,
 CERTIFICATION_SCHEMA_VERSION,
 POLICY_FILES,
 REQUIRED_FULL_JOBS,
 buildCertificationRecord,
 computePolicyFilesDigest,
 determineValidationMode,
 parseLsTreeBlobs,
 selectReusableCertification,
 verifyPriorRunJobs,
 verifyReusableCertification
} from '../tools/ci-general-certification.mjs';

const workflow=readFileSync(new URL('../.github/workflows/ci-general.yml',import.meta.url),'utf8');
const economyPolicySource=workflow.split('  ECOV2_POLICY_SOURCE: |\n')[1]?.split('\njobs:')[0].replace(/^    /gm,'');
const economyPolicy=()=>import('data:text/javascript;base64,'+Buffer.from(economyPolicySource).toString('base64'));
const resultGateScript=workflow.split("node --input-type=module <<'NODE'\n")[1]?.split('\n          NODE')[0].replace(/^          /gm,'');

const REPO='FraGioco9/football-conductor';
const sha=c=>c.repeat(40);
const digest=c=>c.repeat(64);

function makePolicyBlobs(override={}){
 const map=new Map();
 POLICY_FILES.forEach((file,i)=>map.set(file,override[file]??sha(((i+1)%10).toString())));
 return map;
}

function makeContext(overrides={}){
 const blobs=makePolicyBlobs(overrides.policyBlobs);
 return {
  eventName:'pull_request',
  repository:REPO,
  pr:1189,
  headRepo:REPO,
  headSha:sha('a'),
  headTree:sha('b'),
  baseSha:sha('c'),
  mergeBaseSha:sha('d'),
  mergeCommitSha:sha('e'),
  workflowBlobSha:blobs.get('.github/workflows/ci-general.yml'),
  policyFilesDigest:computePolicyFilesDigest(blobs),
  currentRunId:2002,
  ...overrides
 };
}

function makeInv(ctx){
 return {revision:ctx.headSha,tree:ctx.headTree,module:sha('9')};
}

async function makeEcoV2Receipt(ctx,inv,event='pull_request'){
 const policy=await economyPolicy();
 const key={revision:inv.revision,tree:inv.tree};
 const proof={
  suite:{...key,totals:{tests:104,passed:104,failed:0,cancelled:0,skipped:0,todo:0},certification:'NOT_CERTIFIED',matrixRows:38,traceSummary:{matrixMapped:38}},
  replay:{...key,status:'PASS',networkRequests:0,wrongRevisionRejected:true,receipts:1,htmlSha256:digest('a'),exportSha256:digest('b'),reportDigest:digest('c')},
  closure:{...key,htmlSha256:digest('a'),evidenceDigest:digest('d')}
 };
 const id={event,repository:ctx.repository,pr:event==='pull_request'?ctx.pr:null,headRepo:ctx.headRepo,revision:ctx.headSha};
 return policy.receipt(id,inv,proof);
}

function makeFullJobs(overrides={}){
 return REQUIRED_FULL_JOBS.map(name=>({
  name,
  status:'completed',
  conclusion:'success',
  ...(overrides[name]||{})
 }));
}

function makePriorRun(ctx,overrides={}){
 return {
  id:1001,
  run_attempt:1,
  status:'completed',
  conclusion:'success',
  head_sha:ctx.headSha,
  event:'pull_request',
  repository:{full_name:ctx.repository},
  head_repository:{full_name:ctx.headRepo},
  ...overrides
 };
}

test('Draft -> Ready after valid FULL PASS reuses certification without re-running tests',async()=>{
 const policy=await economyPolicy();
 const ctx=makeContext();
 const inv=makeInv(ctx);
 const receipt=await makeEcoV2Receipt(ctx,inv,'workflow_dispatch');
 const cert=buildCertificationRecord({
  context:ctx,
  mode:'FULL',
  lanes:{source:true,backend:true,runtime:true,engine:true,browser:true,economy:true},
  ecov2Receipt:receipt,
  runId:1001,
  runAttempt:1
 });
 const reuse=await selectReusableCertification({
  runs:[makePriorRun(ctx,{event:'workflow_dispatch'})],
  expectedContext:ctx,
  fetchJobs:async()=>makeFullJobs(),
  fetchArtifactJson:async()=>cert,
  economyPolicy:policy,
  inv
 });
 assert.equal(reuse.reusable,true);
 assert.equal(reuse.sourceRunId,1001);
 assert.equal(reuse.reason,'EXACT_HEAD_FULL_CERTIFIED');

 const decision=determineValidationMode({
  eventName:'pull_request',
  action:'ready_for_review',
  isDraft:false,
  docsOnly:false,
  economyRequired:true,
  reuseResult:reuse
 });
 assert.deepEqual(decision,{mode:'REUSE',reused:true,runAllLanes:false});
});

test('Draft -> Ready after IMPACT-only run rejects reuse and requires FULL',async()=>{
 const policy=await economyPolicy();
 const ctx=makeContext();
 const inv=makeInv(ctx);
 const impactJobs=makeFullJobs({
  'General source and site (1/4)':{conclusion:'skipped'},
  'General match engine':{conclusion:'skipped'}
 });
 const jobsCheck=verifyPriorRunJobs(impactJobs);
 assert.equal(jobsCheck.ok,false);
 assert.match(jobsCheck.reason,/job_not_success/);

 const reuse=await selectReusableCertification({
  runs:[makePriorRun(ctx)],
  expectedContext:ctx,
  fetchJobs:async()=>impactJobs,
  fetchArtifactJson:async()=>{throw Error('should not fetch artifact for IMPACT-only run');},
  economyPolicy:policy,
  inv
 });
 assert.equal(reuse.reusable,false);
 const decision=determineValidationMode({
  eventName:'pull_request',
  action:'ready_for_review',
  isDraft:false,
  docsOnly:false,
  economyRequired:true,
  reuseResult:reuse
 });
 assert.deepEqual(decision,{mode:'FULL',reused:false,runAllLanes:true});
});

test('new commit, main update, workflow/policy change, wrong PR/repo, or self-run invalidate certification',async()=>{
 const policy=await economyPolicy();
 const ctx=makeContext();
 const inv=makeInv(ctx);
 const receipt=await makeEcoV2Receipt(ctx,inv);
 const cert=buildCertificationRecord({
  context:ctx,
  mode:'FULL',
  lanes:{source:true,backend:true,runtime:true,engine:true,browser:true,economy:true},
  ecov2Receipt:receipt,
  runId:1001,
  runAttempt:1
 });

 // Valid baseline
 assert.equal(verifyReusableCertification(cert,ctx,policy,inv).reusable,true);

 // 1. New commit (headSha / headTree changed)
 const newHeadCtx=makeContext({headSha:sha('f')});
 assert.equal(verifyReusableCertification(cert,newHeadCtx,policy,makeInv(newHeadCtx)).reason,'head_sha_mismatch');
 const newTreeCtx=makeContext({headTree:sha('f')});
 assert.equal(verifyReusableCertification(cert,newTreeCtx,policy,makeInv(newTreeCtx)).reason,'head_tree_mismatch');

 // 2. Main moved ahead (baseSha / mergeBaseSha changed)
 assert.equal(verifyReusableCertification(cert,makeContext({baseSha:sha('f')}),policy,inv).reason,'base_sha_mismatch');
 assert.equal(verifyReusableCertification(cert,makeContext({mergeBaseSha:sha('f')}),policy,inv).reason,'merge_base_sha_mismatch');

 // 3. Workflow or CI policy file modified
 const changedWorkflowCtx=makeContext({policyBlobs:{'.github/workflows/ci-general.yml':sha('f')}});
 assert.equal(verifyReusableCertification(cert,changedWorkflowCtx,policy,inv).reason,'workflow_blob_mismatch');
 const changedPolicyCtx=makeContext({policyBlobs:{'tools/ci-general.mjs':sha('f')}});
 assert.equal(verifyReusableCertification(cert,changedPolicyCtx,policy,inv).reason,'policy_files_digest_mismatch');

 // 4. Evidence from another PR, fork, or repository
 assert.equal(verifyReusableCertification(cert,makeContext({pr:1190}),policy,inv).reason,'pr_mismatch');
 assert.equal(verifyReusableCertification(cert,makeContext({headRepo:'fork/football-conductor'}),policy,inv).reason,'head_repo_mismatch');
 assert.equal(verifyReusableCertification(cert,makeContext({repository:'other/repo'}),policy,inv).reason,'repository_mismatch');

 // 5. Self-run or wrong schema/mode
 assert.equal(verifyReusableCertification(cert,makeContext({currentRunId:1001}),policy,inv).reason,'self_run_not_reusable');
 assert.equal(verifyReusableCertification({...cert,mode:'IMPACT'},ctx,policy,inv).reason,'mode_not_full');
 assert.equal(verifyReusableCertification({...cert,schemaVersion:CERTIFICATION_SCHEMA_VERSION+1},ctx,policy,inv).reason,'schema_version_mismatch');
 assert.equal(verifyReusableCertification({...cert,policyVersion:CERTIFICATION_POLICY_VERSION+'-old'},ctx,policy,inv).reason,'policy_version_mismatch');

 // 6. Tampered Economy V2 receipt
 const badEco={...cert,ecov2Receipt:{...receipt,status:'LEGACY_NOT_APPLICABLE'}};
 assert.equal(verifyReusableCertification(badEco,ctx,policy,inv).reason,'ecov2_status_not_required_pass');

 // 7. Post-merge push to main never reuses
 const pushCtx=makeContext({eventName:'push'});
 assert.equal(verifyReusableCertification(cert,pushCtx,policy,inv).reason,'push_never_reuses');
 assert.deepEqual(determineValidationMode({eventName:'push',reuseResult:{reusable:true}}),{mode:'FULL',reused:false,runAllLanes:true});
});

test('failed, cancelled, in-progress, or mismatched-artifact runs are never reused',async()=>{
 const policy=await economyPolicy();
 const ctx=makeContext();
 const inv=makeInv(ctx);
 const receipt=await makeEcoV2Receipt(ctx,inv);
 const cert=buildCertificationRecord({
  context:ctx,
  mode:'FULL',
  lanes:{source:true,backend:true,runtime:true,engine:true,browser:true,economy:true},
  ecov2Receipt:receipt,
  runId:1001,
  runAttempt:1
 });

 const badRuns=[
  makePriorRun(ctx,{id:1002,conclusion:'failure'}),
  makePriorRun(ctx,{id:1003,conclusion:'cancelled'}),
  makePriorRun(ctx,{id:1004,status:'in_progress',conclusion:null}),
  makePriorRun(ctx,{id:1005,head_sha:sha('f')}),
  makePriorRun(ctx,{id:1006,head_repository:{full_name:'fork/football-conductor'}}),
  makePriorRun(ctx,{id:2002}) // currentRunId
 ];
 const noReuse=await selectReusableCertification({
  runs:badRuns,
  expectedContext:ctx,
  fetchJobs:async()=>makeFullJobs(),
  fetchArtifactJson:async()=>cert,
  economyPolicy:policy,
  inv
 });
 assert.equal(noReuse.reusable,false);
 assert.equal(noReuse.inspected,0);

 // Artifact runId mismatch must be rejected
 const mismatch=await selectReusableCertification({
  runs:[makePriorRun(ctx,{id:1099})],
  expectedContext:ctx,
  fetchJobs:async()=>makeFullJobs(),
  fetchArtifactJson:async()=>cert, // cert.runId is 1001 != 1099
  economyPolicy:policy,
  inv
 });
 assert.equal(mismatch.reusable,false);
 assert.equal(mismatch.reason,'artifact_run_id_mismatch');
});

test('event matrix covers Draft IMPACT, duplicate dispatch REUSE, Reopened REUSE, and Ready->Draft no-op',()=>{
 // Draft opened / synchronize -> IMPACT
 assert.deepEqual(determineValidationMode({eventName:'pull_request',action:'opened',isDraft:true,docsOnly:false,economyRequired:false}),{mode:'IMPACT',reused:false,runAllLanes:false});
 assert.deepEqual(determineValidationMode({eventName:'pull_request',action:'synchronize',isDraft:true,docsOnly:false,economyRequired:false}),{mode:'IMPACT',reused:false,runAllLanes:false});
 // Draft docs-only -> DOCS_ONLY
 assert.deepEqual(determineValidationMode({eventName:'pull_request',action:'synchronize',isDraft:true,docsOnly:true,economyRequired:false}),{mode:'DOCS_ONLY',reused:false,runAllLanes:false});
 // Duplicate workflow_dispatch on already-certified candidate -> REUSE
 assert.deepEqual(determineValidationMode({eventName:'workflow_dispatch',dispatchMode:'FULL',reuseResult:{reusable:true}}),{mode:'REUSE',reused:true,runAllLanes:false});
 // workflow_dispatch REUSE with insufficient evidence fails closed to FULL
 assert.deepEqual(determineValidationMode({eventName:'workflow_dispatch',dispatchMode:'REUSE',reuseResult:{reusable:false}}),{mode:'FULL',reused:false,runAllLanes:true});
 // Reopened unchanged PR with valid FULL certification -> REUSE
 assert.deepEqual(determineValidationMode({eventName:'pull_request',action:'reopened',isDraft:true,docsOnly:false,reuseResult:{reusable:true}}),{mode:'REUSE',reused:true,runAllLanes:false});
 // Ready -> Draft (converted_to_draft) is not a trigger in ci-general.yml
 assert.doesNotMatch(workflow,/converted_to_draft/);
 // Concurrency preserves in-progress runs on ready_for_review / workflow_dispatch, cancels obsolete runs on synchronize
 assert.match(workflow,/group: general-ci-\$\{\{ github\.event\.pull_request\.number \|\| inputs\.pr_number \|\| github\.ref \}\}/);
 assert.match(workflow,/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' && github\.event\.action != 'ready_for_review' \}\}/);
});

test('CI Result gate independently verifies REUSE certification and rejects forged or push reuse',async()=>{
 assert.ok(resultGateScript);
 const ctx=makeContext();
 const inv=makeInv(ctx);
 const receipt=await makeEcoV2Receipt(ctx,inv,'workflow_dispatch');
 const cert=buildCertificationRecord({
  context:ctx,
  mode:'FULL',
  lanes:{source:true,backend:true,runtime:true,engine:true,browser:true,economy:true},
  ecov2Receipt:receipt,
  runId:1001,
  runAttempt:1
 });
 const envBase={
  EXPECTED_SHA:ctx.headSha,
  GITHUB_REPOSITORY:REPO,
  GITHUB_EVENT_NAME:'pull_request',
  GITHUB_REF:'refs/pull/1189/merge',
  RUN_ID:'2002',
  RUN_ATTEMPT:'1',
  ECOV2_POLICY_SOURCE:economyPolicySource
 };
 const event={
  repository:{full_name:REPO},
  number:1189,
  action:'ready_for_review',
  pull_request:{
   number:1189,
   base:{ref:'main',sha:ctx.baseSha,repo:{full_name:REPO}},
   head:{sha:ctx.headSha,repo:{full_name:REPO}}
  }
 };
 const dir=mkdtempSync(join(tmpdir(),'ci-cert-gate-'));
 try{
  const eventPath=join(dir,'event.json');
  writeFileSync(eventPath,JSON.stringify(event));
  const runGate=(needs,envOverrides={})=>spawnSync(process.execPath,['--input-type=module','-e',resultGateScript],{
   encoding:'utf8',
   env:{...process.env,...envBase,...envOverrides,GITHUB_EVENT_PATH:eventPath,RESULTS:JSON.stringify(needs)}
  });

  const validReuseNeeds={
   changes:{
    result:'success',
    outputs:{
     site:'false',backend:'false',engine:'false',browser:'false',docs_only:'false',economy:'false',
     mode:'REUSE',reused:'true',
     ecov2_inventory:JSON.stringify(inv),
     ecov2_scope:JSON.stringify({baselineModule:inv.module,workflowChanged:false}),
     cert_context:JSON.stringify(ctx),
     certification:JSON.stringify(cert)
    }
   },
   source:{result:'skipped'},
   backend:{result:'skipped'},
   runtime:{result:'skipped'},
   engine:{result:'skipped'},
   browser:{result:'skipped'}
  };
  const pass=runGate(validReuseNeeds);
  assert.equal(pass.status,0,pass.stderr);
  assert.match(pass.stdout,/CI_CERTIFICATION_REUSED/);
  assert.match(pass.stdout,/REUSED_EXACT_HEAD_PASS/);

  // Forged reuse with wrong headSha or wrong baseSha or wrong PR or failed lane must fail
  for(const badCert of [
   {...cert,headSha:sha('f')},
   {...cert,baseSha:sha('f')},
   {...cert,pr:9999},
   {...cert,mode:'IMPACT'},
   {...cert,workflowBlobSha:sha('f')},
   {...cert,policyFilesDigest:digest('f')},
   {...cert,runId:2002},
   {...cert,ecov2Receipt:{...receipt,revision:sha('f')}}
  ]){
   const badNeeds=structuredClone(validReuseNeeds);
   badNeeds.changes.outputs.certification=JSON.stringify(badCert);
   assert.notEqual(runGate(badNeeds).status,0,'forged certification must fail CI Result');
  }

  // Reused run cannot hide a failed lane
  const failedLane=structuredClone(validReuseNeeds);
  failedLane.backend={result:'failure'};
  assert.notEqual(runGate(failedLane).status,0);

  // Push to main must never pass with reused=true
  const pushEvent={repository:{full_name:REPO},ref:'refs/heads/main',after:ctx.headSha};
  writeFileSync(eventPath,JSON.stringify(pushEvent));
  const pushRes=runGate(validReuseNeeds,{GITHUB_EVENT_NAME:'push',GITHUB_REF:'refs/heads/main',GITHUB_SHA:ctx.headSha});
  assert.notEqual(pushRes.status,0,'push to main must reject reuse');
 }finally{
  rmSync(dir,{recursive:true,force:true});
 }
});

test('parseLsTreeBlobs rejects malformed or duplicate entries',()=>{
 const listing=`100644 blob ${sha('1')}\t.github/workflows/ci-general.yml\x00100644 blob ${sha('2')}\ttools/ci-general.mjs\x00`;
 const blobs=parseLsTreeBlobs(listing);
 assert.equal(blobs.size,2);
 assert.throws(()=>parseLsTreeBlobs(`120000 blob ${sha('1')}\ta\x00`));
 assert.throws(()=>parseLsTreeBlobs(listing+listing));
});
