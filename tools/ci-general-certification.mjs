// Exact-head CI certification and reuse verifier for ci-general.yml (AI-HARNESS-12).
// Pure Node.js 22, zero external dependencies, fail-closed on any ambiguity.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

export const CERTIFICATION_SCHEMA_VERSION=1;
export const CERTIFICATION_POLICY_VERSION='CI-CERT-01';
export const CERTIFICATION_ARTIFACT_NAME='ci-general-certification';
export const CERTIFICATION_FILE_NAME='certification.json';

export const REQUIRED_FULL_JOBS=Object.freeze([
 'Detect changes',
 'General source and site (1/4)',
 'General source and site (2/4)',
 'General source and site (3/4)',
 'General source and site (4/4)',
 'General backend contracts and migrations',
 'General local Worker and data integrity',
 'General match engine',
 'General desktop browser',
 'CI Result'
]);

export const POLICY_FILES=Object.freeze([
 '.github/workflows/ci-general.yml',
 'tools/ci-general.mjs',
 'tools/ci-general-certification.mjs',
 'tools/ci-discovery.mjs',
 'tools/ci-test-ownership.json',
 'tools/ci-general-tests.json',
 'tools/ci-general-scope.json',
 'tools/economy-v2-standalone/manifest.json'
]);

const hex40=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const hex64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const repoName=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(x);
const posInt=x=>Number.isSafeInteger(x)&&x>0;

export function parseLsTreeBlobs(listing){
 assert.equal(typeof listing,'string','Invalid git ls-tree output');
 const blobs=new Map();
 if(listing==='')return blobs;
 const entries=listing.endsWith('\0')?listing.slice(0,-1).split('\0'):listing.split('\0');
 for(const entry of entries){
  if(!entry)continue;
  const match=/^(100644|100755) blob ([a-f0-9]{40})\t([\s\S]+)$/.exec(entry);
  assert.ok(match,'Unexpected git ls-tree blob entry: '+entry);
  assert.ok(!blobs.has(match[3]),'Duplicate git ls-tree entry: '+match[3]);
  blobs.set(match[3],match[2]);
 }
 return blobs;
}

export function computePolicyFilesDigest(blobsMap,policyFiles=POLICY_FILES){
 const rows=[];
 for(const file of [...policyFiles].sort()){
  const sha=blobsMap.get(file);
  assert.ok(hex40(sha),'Missing policy file blob SHA for '+file);
  rows.push(`${file}:${sha}`);
 }
 return createHash('sha256').update(rows.join('\n')+'\n').digest('hex');
}

export function readGitCertificationContext(git,{eventName,repository,pr=null,headRepo,headSha,baseSha=null,mergeCommitSha=null,currentRunId=null}){
 assert.ok(repoName(repository),'Invalid repository');
 assert.ok(repoName(headRepo),'Invalid headRepo');
 assert.ok(hex40(headSha),'Invalid headSha');
 if(baseSha!==null)assert.ok(hex40(baseSha),'Invalid baseSha');
 if(mergeCommitSha!==null)assert.ok(hex40(mergeCommitSha),'Invalid mergeCommitSha');
 if(pr!==null)assert.ok(posInt(pr),'Invalid PR number');
 const headTree=git('rev-parse','HEAD^{tree}').trim();
 assert.ok(hex40(headTree),'Invalid headTree');
 const mergeBaseSha=baseSha?git('merge-base',baseSha,headSha).trim():null;
 if(mergeBaseSha!==null)assert.ok(hex40(mergeBaseSha),'Invalid mergeBaseSha');
 const listing=git('ls-tree','-z','HEAD','--', ...POLICY_FILES);
 const blobs=parseLsTreeBlobs(listing);
 const workflowBlobSha=blobs.get('.github/workflows/ci-general.yml');
 assert.ok(hex40(workflowBlobSha),'Missing workflow blob SHA');
 const policyFilesDigest=computePolicyFilesDigest(blobs);
 return {
  eventName,
  repository,
  pr,
  headRepo,
  headSha,
  headTree,
  baseSha,
  mergeBaseSha,
  mergeCommitSha,
  workflowBlobSha,
  policyFilesDigest,
  currentRunId
 };
}

export function buildCertificationRecord({context,mode,lanes,ecov2Receipt,runId,runAttempt}){
 assert.equal(mode,'FULL','Only FULL runs may produce a reusable certification');
 assert.ok(posInt(runId),'Invalid runId');
 assert.ok(posInt(runAttempt),'Invalid runAttempt');
 for(const lane of ['source','backend','runtime','engine','browser']){
  assert.equal(lanes?.[lane],true,'FULL certification requires lane '+lane);
 }
 return {
  schemaVersion:CERTIFICATION_SCHEMA_VERSION,
  policyVersion:CERTIFICATION_POLICY_VERSION,
  repository:context.repository,
  pr:context.pr,
  headRepo:context.headRepo,
  headSha:context.headSha,
  headTree:context.headTree,
  baseSha:context.baseSha,
  mergeBaseSha:context.mergeBaseSha,
  mergeCommitSha:context.mergeCommitSha,
  workflowBlobSha:context.workflowBlobSha,
  policyFilesDigest:context.policyFilesDigest,
  mode:'FULL',
  lanes:{
   source:true,
   backend:true,
   runtime:true,
   engine:true,
   browser:true,
   economy:Boolean(lanes.economy)
  },
  ecov2Receipt:ecov2Receipt??null,
  runId,
  runAttempt
 };
}

export function verifyPriorRunJobs(jobs){
 if(!Array.isArray(jobs))return {ok:false,reason:'jobs_not_array'};
 const byName=new Map();
 for(const job of jobs){
  if(!job||typeof job.name!=='string')continue;
  byName.set(job.name,job);
 }
 for(const requiredName of REQUIRED_FULL_JOBS){
  const job=byName.get(requiredName);
  if(!job)return {ok:false,reason:'missing_job:'+requiredName};
  if(job.status!=='completed')return {ok:false,reason:'job_not_completed:'+requiredName+':'+job.status};
  if(job.conclusion!=='success')return {ok:false,reason:'job_not_success:'+requiredName+':'+job.conclusion};
 }
 return {ok:true,reason:'all_full_jobs_succeeded'};
}

export function verifyEcoV2ReceiptForReuse(receipt,expectedContext,economyPolicy,inv){
 if(!receipt||typeof receipt!=='object')return {ok:false,reason:'missing_ecov2_receipt'};
 if(receipt.version!=='ECOV2-GENERAL-01')return {ok:false,reason:'ecov2_version_mismatch'};
 if(receipt.repository!==expectedContext.repository)return {ok:false,reason:'ecov2_repository_mismatch'};
 if(receipt.headRepo!==expectedContext.headRepo)return {ok:false,reason:'ecov2_head_repo_mismatch'};
 if(receipt.revision!==inv.revision)return {ok:false,reason:'ecov2_revision_mismatch'};
 if(receipt.tree!==inv.tree)return {ok:false,reason:'ecov2_tree_mismatch'};
 if(receipt.module!==inv.module)return {ok:false,reason:'ecov2_module_mismatch'};
 if(inv.module!==null){
  if(receipt.status!=='REQUIRED_PASS')return {ok:false,reason:'ecov2_status_not_required_pass'};
  if(!receipt.evidence||typeof receipt.evidence!=='object')return {ok:false,reason:'ecov2_evidence_missing'};
  try{
   economyPolicy.evidence(inv,receipt.evidence.suite,receipt.evidence.replay,receipt.evidence.closure);
  }catch(error){
   return {ok:false,reason:'ecov2_evidence_invalid:'+error.message};
  }
  return {ok:true,reason:'ecov2_required_pass_verified'};
 }
 if(receipt.status!=='LEGACY_NOT_APPLICABLE'||receipt.evidence!==null){
  return {ok:false,reason:'ecov2_legacy_mismatch'};
 }
 return {ok:true,reason:'ecov2_legacy_verified'};
}

export function verifyReusableCertification(cert,expectedContext,economyPolicy,inv){
 if(!expectedContext||typeof expectedContext!=='object')return {reusable:false,reason:'missing_expected_context'};
 if(expectedContext.eventName==='push')return {reusable:false,reason:'push_never_reuses'};
 if(!cert||typeof cert!=='object')return {reusable:false,reason:'missing_certification'};
 if(cert.schemaVersion!==CERTIFICATION_SCHEMA_VERSION)return {reusable:false,reason:'schema_version_mismatch'};
 if(cert.policyVersion!==CERTIFICATION_POLICY_VERSION)return {reusable:false,reason:'policy_version_mismatch'};
 if(cert.mode!=='FULL')return {reusable:false,reason:'mode_not_full'};
 if(cert.repository!==expectedContext.repository)return {reusable:false,reason:'repository_mismatch'};
 if(cert.headRepo!==expectedContext.headRepo)return {reusable:false,reason:'head_repo_mismatch'};
 if(!posInt(cert.pr)||!posInt(expectedContext.pr)||cert.pr!==expectedContext.pr){
  return {reusable:false,reason:'pr_mismatch'};
 }
 if(!hex40(cert.headSha)||cert.headSha!==expectedContext.headSha)return {reusable:false,reason:'head_sha_mismatch'};
 if(!hex40(cert.headTree)||cert.headTree!==expectedContext.headTree)return {reusable:false,reason:'head_tree_mismatch'};
 if(!hex40(cert.baseSha)||!hex40(expectedContext.baseSha)||cert.baseSha!==expectedContext.baseSha){
  return {reusable:false,reason:'base_sha_mismatch'};
 }
 if(!hex40(cert.mergeBaseSha)||!hex40(expectedContext.mergeBaseSha)||cert.mergeBaseSha!==expectedContext.mergeBaseSha){
  return {reusable:false,reason:'merge_base_sha_mismatch'};
 }
 if(!hex40(cert.workflowBlobSha)||cert.workflowBlobSha!==expectedContext.workflowBlobSha){
  return {reusable:false,reason:'workflow_blob_mismatch'};
 }
 if(!hex64(cert.policyFilesDigest)||cert.policyFilesDigest!==expectedContext.policyFilesDigest){
  return {reusable:false,reason:'policy_files_digest_mismatch'};
 }
 if(!posInt(cert.runId)||!posInt(cert.runAttempt))return {reusable:false,reason:'invalid_source_run_id'};
 if(expectedContext.currentRunId&&cert.runId===expectedContext.currentRunId){
  return {reusable:false,reason:'self_run_not_reusable'};
 }
 for(const lane of ['source','backend','runtime','engine','browser']){
  if(cert.lanes?.[lane]!==true)return {reusable:false,reason:'missing_certified_lane:'+lane};
 }
 const ecoCheck=verifyEcoV2ReceiptForReuse(cert.ecov2Receipt,expectedContext,economyPolicy,inv);
 if(!ecoCheck.ok)return {reusable:false,reason:ecoCheck.reason};
 return {
  reusable:true,
  reason:'EXACT_HEAD_FULL_CERTIFIED',
  sourceRunId:cert.runId,
  sourceRunAttempt:cert.runAttempt
 };
}

export async function selectReusableCertification({runs,expectedContext,fetchJobs,fetchArtifactJson,economyPolicy,inv,maxCandidates=10}){
 if(expectedContext.eventName==='push'){
  return {reusable:false,reason:'push_never_reuses',inspected:0};
 }
 if(!posInt(expectedContext.pr)||!hex40(expectedContext.baseSha)){
  return {reusable:false,reason:'missing_pr_or_base_context',inspected:0};
 }
 if(!Array.isArray(runs)||runs.length===0){
  return {reusable:false,reason:'no_prior_runs',inspected:0};
 }
 const eligible=runs
  .filter(run=>run&&typeof run==='object'
   &&posInt(run.id)
   &&run.id!==expectedContext.currentRunId
   &&run.status==='completed'
   &&run.conclusion==='success'
   &&run.head_sha===expectedContext.headSha
   &&run.repository?.full_name===expectedContext.repository
   &&run.head_repository?.full_name===expectedContext.headRepo
   &&(run.event==='pull_request'||run.event==='workflow_dispatch'))
  .sort((a,b)=>b.id-a.id)
  .slice(0,maxCandidates);

 const rejections=[];
 for(const run of eligible){
  let jobs;
  try{
   jobs=await fetchJobs(run.id);
  }catch(error){
   rejections.push({runId:run.id,reason:'jobs_fetch_error:'+error.message});
   continue;
  }
  const jobsCheck=verifyPriorRunJobs(jobs);
  if(!jobsCheck.ok){
   rejections.push({runId:run.id,reason:jobsCheck.reason});
   continue;
  }
  let cert;
  try{
   cert=await fetchArtifactJson(run.id);
  }catch(error){
   rejections.push({runId:run.id,reason:'artifact_fetch_error:'+error.message});
   continue;
  }
  if(!cert){
   rejections.push({runId:run.id,reason:'artifact_missing'});
   continue;
  }
  if(cert.runId!==run.id||cert.runAttempt!==run.run_attempt){
   rejections.push({runId:run.id,reason:'artifact_run_id_mismatch'});
   continue;
  }
  const check=verifyReusableCertification(cert,expectedContext,economyPolicy,inv);
  if(check.reusable){
   return {
    reusable:true,
    reason:check.reason,
    sourceRunId:run.id,
    sourceRunAttempt:run.run_attempt,
    certification:cert,
    inspected:rejections.length+1
   };
  }
  rejections.push({runId:run.id,reason:check.reason});
 }
 return {
  reusable:false,
  reason:rejections.length?rejections[0].reason:'no_eligible_full_run',
  inspected:eligible.length,
  rejections
 };
}

export function determineValidationMode({eventName,action=null,isDraft=false,docsOnly=false,economyRequired=false,dispatchMode='FULL',reuseResult=null}){
 const canReuse=Boolean(reuseResult&&reuseResult.reusable===true);
 if(eventName==='push'){
  return {mode:'FULL',reused:false,runAllLanes:true};
 }
 if(eventName==='workflow_dispatch'){
  if(canReuse)return {mode:'REUSE',reused:true,runAllLanes:false};
  return {mode:'FULL',reused:false,runAllLanes:true};
 }
 if(eventName==='pull_request'){
  if(canReuse&&(!isDraft||action==='ready_for_review'||action==='reopened')){
   return {mode:'REUSE',reused:true,runAllLanes:false};
  }
  if(docsOnly&&!economyRequired){
   return {mode:'DOCS_ONLY',reused:false,runAllLanes:false};
  }
  if(!isDraft||action==='ready_for_review'){
   return {mode:'FULL',reused:false,runAllLanes:true};
  }
  return {mode:'IMPACT',reused:false,runAllLanes:false};
 }
 throw Error('Unsupported eventName: '+eventName);
}

export async function githubApiJson(url,token){
 const res=await fetch(url,{
  headers:{
   Accept:'application/vnd.github+json',
   Authorization:`Bearer ${token}`,
   'X-GitHub-Api-Version':'2022-11-28',
   'User-Agent':'football-conductor-ci-certification'
  }
 });
 if(!res.ok)throw Error(`GitHub API ${res.status} for ${url}`);
 return res.json();
}

export async function downloadCertificationArtifact(archiveUrl,token){
 const res=await fetch(archiveUrl,{
  headers:{
   Accept:'application/vnd.github+json',
   Authorization:`Bearer ${token}`,
   'X-GitHub-Api-Version':'2022-11-28',
   'User-Agent':'football-conductor-ci-certification'
  },
  redirect:'manual'
 });
 let zipBuffer;
 if(res.status>=300&&res.status<400){
  const location=res.headers.get('location');
  if(!location)throw Error('Artifact redirect missing location');
  const blobRes=await fetch(location);
  if(!blobRes.ok)throw Error(`Artifact download ${blobRes.status}`);
  zipBuffer=Buffer.from(await blobRes.arrayBuffer());
 }else if(res.ok){
  zipBuffer=Buffer.from(await res.arrayBuffer());
 }else{
  throw Error(`Artifact download ${res.status}`);
 }
 const dir=mkdtempSync(join(tmpdir(),'ci-cert-'));
 try{
  const zipPath=join(dir,'artifact.zip');
  writeFileSync(zipPath,zipBuffer);
  const raw=execFileSync('unzip',['-p',zipPath,CERTIFICATION_FILE_NAME],{encoding:'utf8',maxBuffer:2*1024*1024});
  return JSON.parse(raw);
 }finally{
  rmSync(dir,{recursive:true,force:true});
 }
}
