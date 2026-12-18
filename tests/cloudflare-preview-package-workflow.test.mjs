import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

// The one-off PR integrations have already been merged (#496 and #263).
// Keep the verified builder and benchmark executable, but no dead PR workflow.
test('obsolete PR-specific workflows do not launch for unrelated changes',()=>{
 for(const name of ['cloudflare-preview-package.yml','render-01-perf.yml'])
   assert.equal(existsSync(new URL('../.github/workflows/'+name,import.meta.url)),false,name);
 assert.equal(existsSync(new URL('../tools/benchmark-standings-first-paint.mjs',import.meta.url)),true);
 assert.equal(existsSync(new URL('../backend/tools/prepare-preview.mts',import.meta.url)),true);
});

test('Cloudflare DEV Preview package remains behind an owner-only manual exact-head release',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/manual-cloudflare-dev-preview.yml',import.meta.url),'utf8');
 assert.match(workflow,/^  workflow_dispatch:$/m);
 assert.doesNotMatch(workflow,/^  (?:pull_request|push|schedule|workflow_run|repository_dispatch):/m);
 assert.match(workflow,/GITHUB_ACTOR.*FraGioco9/);
 assert.match(workflow,/GITHUB_TRIGGERING_ACTOR.*FraGioco9/);
 assert.match(workflow,/GITHUB_REF.*refs\/heads\/main/);
 assert.match(workflow,/EXPECTED_SHA.*GITHUB_SHA/);
 assert.match(workflow,/Verify main CI and build immutable public Worker package/);
 assert.match(workflow,/const workflows = \['ci-general\.yml'\]/);
 assert.doesNotMatch(workflow,/landing-checks\.yml|int24-browser-qa\.yml/);
 assert.match(workflow,/ref: \$\{\{ inputs\.expected_sha \}\}/);
 assert.match(workflow,/persist-credentials: false/);
 assert.match(workflow,/prepare-preview\.mts/);
 assert.match(workflow,/verifyPreviewPackage/);
 assert.match(workflow,/publicationAuthorized!==false/);
 assert.match(workflow,/app\.preview\.footballconductor\.com/);
 assert.match(workflow,/actions\/upload-artifact@v4/);
 assert.match(workflow,/Independently verify artifact hashes/);
 assert.match(workflow,/no Cloudflare credentials/);
 assert.match(workflow,/Deploy only to existing DEV\/Preview Worker/);
 assert.doesNotMatch(workflow,/--remote|d1 execute|wrangler d1|run migrations/i);
});

const repositoryWorkflows=['manual-cloudflare-dev-preview.yml','manual-debug-manifest-hash.yml'];
for(const name of repositoryWorkflows){
 test(name+' binds the canonical repository name to the immutable repository ID',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/'+name,import.meta.url),'utf8');
  assert.match(workflow,/^\s*\[\[ "\$GITHUB_REPOSITORY_ID" == "1405554413" \]\] \|\| exit 1$/m);
  assert.match(workflow,/^\s*\[\[ "\$GITHUB_REPOSITORY" == "FraGioco9\/football-conductor" \]\] \|\| exit 1$/m);
  assert.match(workflow,/GITHUB_EVENT_NAME.*workflow_dispatch/);
  assert.match(workflow,/GITHUB_REF.*refs\/heads\/main/);
  // Equality is symmetric, but the literal variables and fail-closed guard are mandatory.
  assert.match(workflow,/^\s*\[\[ (?:"\$EXPECTED_SHA" == "\$GITHUB_SHA"|"\$GITHUB_SHA" == "\$EXPECTED_SHA") \]\] \|\| \{[^\n]*exit 1; \}$/m);
  assert.doesNotMatch(workflow,/^  (?:pull_request|push|schedule|workflow_run|repository_dispatch):/m);
 });
 test(name+' rejects reused names and foreign repository identities in Bash',{skip:process.platform==='win32'?'Linux CI executes the Bash matrix; Windows runs static contracts':false},()=>{
  const workflow=readFileSync(new URL('../.github/workflows/'+name,import.meta.url),'utf8');
  const guards=workflow.split('\n').filter(line=>line.trimStart().startsWith('[[ "$GITHUB_REPOSITORY_ID"')||line.trimStart().startsWith('[[ "$GITHUB_REPOSITORY"'));
  assert.equal(guards.length,2);
  for(const [repository,id,expected] of [
   ['FraGioco9/football-architect','1405554413',1],
   ['FraGioco9/football-conductor','1405554413',0],
   ['FraGioco9/football-architect','999999999',1],
   ['FraGioco9/football-conductor','999999999',1],
   ['other/football-conductor','1405554413',1],
   ['FraGioco9/other','1405554413',1],
   ['FraGioco9/football-conductor','',1],
   ['','1405554413',1]
  ]){
   const run=spawnSync('bash',['-c','set -euo pipefail\n'+guards.join('\n')],{env:{...process.env,GITHUB_REPOSITORY:repository,GITHUB_REPOSITORY_ID:id},encoding:'utf8'});
   assert.ifError(run.error);
   assert.equal(run.status,expected,repository+' / '+id+' / '+run.stderr);
  }
 });
}

test('manual release fixes the app origin with no dispatch choice and independently validates it',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/manual-cloudflare-dev-preview.yml',import.meta.url),'utf8');
 assert.deepEqual([...workflow.split('\npermissions:')[0].matchAll(/^      ([a-z_]+):$/gm)].map(match=>match[1]),['expected_sha']);
 assert.doesNotMatch(workflow,/\bpreview_origin\b/);
 assert.ok(!workflow.includes('https://preview.football-architect.workers.dev'));
 assert.ok(workflow.includes('c.workers_dev!==false||c.preview_urls!==false'));
 assert.equal(workflow.split('PREVIEW_ORIGIN: https://app.preview.footballconductor.com').length-1,2);
 assert.ok(workflow.includes('--origin "$PREVIEW_ORIGIN"'));
 assert.ok(workflow.includes("if(process.env.PREVIEW_ORIGIN!=='https://app.preview.footballconductor.com')throw Error('Unapproved Preview origin')"));
 const guard=workflow.split('\n').find(line=>line.trimStart().startsWith('[[ "$PREVIEW_ORIGIN"'));
 assert.ok(guard);
 if(process.platform!=='win32')for(const [origin,status] of [['https://preview.football-architect.workers.dev',1],['https://app.preview.footballconductor.com',0],['https://preview.footballconductor.com',1],['https://app.preview.footballconductor.com/',1],['https://app.preview.footballconductor.com.evil.invalid',1],['https://app.footballconductor.com',1],['',1]]){
  const run=spawnSync('bash',['-c','set -euo pipefail\n'+guard],{env:{...process.env,PREVIEW_ORIGIN:origin}});
  assert.equal(run.status,status,origin);
 }
});


 // Execute the actual pre-checkout verifier from the workflow, using a local mock API.
const verifierWorkflow=readFileSync(new URL('../.github/workflows/manual-cloudflare-dev-preview.yml',import.meta.url),'utf8');
const embedded=verifierWorkflow.match(/node <<'EXACT_HEAD_CI_NODE'\n([\s\S]*?)\n\s*EXACT_HEAD_CI_NODE/)[1];
const boundary=embedded.indexOf("const {execFileSync} = require('node:child_process');");
assert.ok(boundary>0);
const verifyExactHead=new Function(embedded.slice(0,boundary)+'\nreturn verifyExactHead;')();
const sha='a'.repeat(40), repository='FraGioco9/football-conductor', repositoryId=1405554413;
const identity={id:repositoryId,full_name:repository};
const general='ci-general.yml', site='landing-checks.yml', browser='int24-browser-qa.yml';
const run=(wf,id,overrides={})=>({id,run_number:id,run_attempt:1,head_sha:sha,event:'push',head_branch:'main',
 path:'.github/workflows/'+wf,repository:identity,head_repository:identity,status:'completed',conclusion:'success',...overrides});
const g=run(general,10), s=run(site,11), b=run(browser,12);
const generalNames=['General source and site','General backend contracts and migrations','General local Worker and data integrity','General match engine','General desktop browser','CI Result'];
function jobEvidence(r=g){
 return {total_count:generalNames.length,jobs:generalNames.map((name,i)=>({name,id:100+i,run_id:r.id,
  run_attempt:r.run_attempt,head_sha:r.head_sha,status:'completed',conclusion:'success'}))};
}
function check({indexed={},pages=[[g]],direct=[g],errorAt=null,evidence,secondGeneral}={}){
 const log=[], calls=[];let generalReads=0;
 const api=endpoint=>{
  calls.push(endpoint);
  if(endpoint===errorAt)throw Error('API error');
  const wf=endpoint.match(/workflows\/([^/]+)\/runs\?/);
  if(wf)return {workflow_runs:indexed[wf[1]]??[]};
  const page=endpoint.match(/runs\?per_page=100&page=(\d+)$/);
  if(page)return {workflow_runs:pages[Number(page[1])-1]??[]};
  const jobs=endpoint.match(/runs\/(\d+)\/attempts\/(\d+)\/jobs\?per_page=100$/);
  if(jobs){
   const r=direct.find(row=>row.id===Number(jobs[1])&&row.run_attempt===Number(jobs[2]));
   return evidence??jobEvidence(r);
  }
  const id=endpoint.match(/runs\/(\d+)$/);
  if(id){
   const r=direct.find(row=>row.id===Number(id[1]));
   if(r?.path==='.github/workflows/'+general&&++generalReads===2&&secondGeneral)return secondGeneral;
   return r;
  }
  throw Error('Unexpected API endpoint: '+endpoint);
 };
 verifyExactHead(api,sha,repository,repositoryId,message=>log.push(message));
 return {log,calls};
}
test('DEV Preview exact-head discovery recovers unfiltered runs with direct verification',()=>{
 const {log,calls}=check();
 assert.equal(log.length,1);
 assert.ok(log[0].includes('source=unfiltered'));
 assert.ok(calls.some(url=>url.endsWith('/runs/10')));
 assert.ok(calls.some(url=>url.endsWith('/runs/10/attempts/1/jobs?per_page=100')));
 assert.ok(calls.filter(url=>url.endsWith('/runs/10')).length===2);
 assert.ok(!calls.some(url=>url.includes(site)||url.includes(browser)));
 assert.ok(check({indexed:{[general]:[g]}}).log[0].includes('source=indexed'));
});
test('DEV Preview discovery reaches later pages and fails closed at its bound',()=>{
 const noise=Array.from({length:100},(_,i)=>run(site,1000+i,{head_sha:'b'.repeat(40)}));
 assert.equal(check({pages:[noise,[g]]}).log.length,1);
 assert.throws(()=>check({indexed:{[general]:[g]},pages:[noise,noise,noise]}),/recent listing bound reached/);
});
test('DEV Preview discovery never substitutes foreign, stale, wrong event or legacy runs',()=>{
 for(const bad of [
  {...g,head_sha:'b'.repeat(40)}, {...g,event:'workflow_dispatch'}, {...g,head_branch:'topic'},
  {...g,path:'.github/workflows/other.yml'}, {...g,repository:{...identity,id:1}},
  {...g,head_repository:{...identity,id:1}}, {...g,run_attempt:0}
 ])assert.throws(()=>check({indexed:{[general]:[bad]},pages:[[bad,s,b]]}),/no matching run/);
 assert.throws(()=>check({pages:[[s,b]],direct:[s,b]}),/ci-general.yml.*no matching run/);
 // Unrelated legacy failures do not block genuine General evidence.
 assert.equal(check({pages:[[g,{...s,conclusion:'failure'},{...b,conclusion:'failure'}]]}).log.length,1);
});
test('DEV Preview discovery blocks newer failures, pending runs and conflicting same-attempt evidence',()=>{
 for(const bad of [
  run(general,13,{conclusion:'failure'}), run(general,13,{status:'in_progress',conclusion:null}),
  {...g,run_attempt:2,conclusion:'failure'}, {...g,conclusion:'cancelled'}
 ])assert.throws(()=>check({indexed:{[general]:[g]},pages:[[bad]],direct:[g,bad]}),/latest run not successful/);
 const retry={...g,run_attempt:2};
 assert.equal(check({indexed:{[general]:[g]},pages:[[retry]],direct:[retry]}).log.length,1);
});
test('DEV Preview discovery rejects direct mismatch, newly pending attempt and API errors',()=>{
 for(const bad of [{...g,head_branch:'other'},{...g,run_attempt:2,status:'in_progress',conclusion:null},{...g,conclusion:'failure'}])
  assert.throws(()=>check({direct:[bad]}),/direct run mismatch/);
 assert.throws(()=>check({errorAt:'repos/'+repository+'/actions/runs?per_page=100&page=1'}),/API error/);
});
test('DEV Preview requires all six actual general CI jobs on the exact latest attempt',()=>{
 const pristine=jobEvidence();
 assert.equal(check({evidence:pristine}).log.length,1);
 for(const name of generalNames){
  for(const patch of [{conclusion:'failure'},{conclusion:'skipped'},{conclusion:'cancelled'},{status:'in_progress'},{head_sha:'b'.repeat(40)},{run_attempt:2},{run_id:99},{id:0}]){
   const jobs=pristine.jobs.map(j=>j.name===name?{...j,...patch}:j);
   assert.throws(()=>check({evidence:{...pristine,jobs}}),/general job not successful/);
  }
  const jobs=pristine.jobs.filter(j=>j.name!==name);
  assert.throws(()=>check({evidence:{total_count:jobs.length,jobs}}),/incomplete general job evidence/);
 }
 const duplicate=pristine.jobs.map((j,i)=>i===0?{...j,name:pristine.jobs[1].name}:j);
 assert.throws(()=>check({evidence:{...pristine,jobs:duplicate}}),/general job not successful/);
 assert.throws(()=>check({evidence:{...pristine,total_count:7}}),/incomplete general job evidence/);
 assert.throws(()=>check({secondGeneral:{...g,run_attempt:2,status:'in_progress',conclusion:null}}),/direct run changed during job verification/);
 assert.throws(()=>check({errorAt:'repos/'+repository+'/actions/runs/10/attempts/1/jobs?per_page=100'}),/API error/);
});

test('CI-IMPACT-01 deploy uses only a pre-merge General+FULL certificate bound to the squash tree and parent',()=>{
 const verifyMergedHead=new Function(embedded.slice(0,boundary)+'\nreturn verifyMergedHead;')();
 const main='b'.repeat(40),base='c'.repeat(40),tree='d'.repeat(40),number=1102,branch='ci/ci-impact-01';
 const pr={number,merged:true,state:'closed',merge_commit_sha:main,merged_at:'2026-12-19T10:00:00Z',base:{ref:'main',repo:identity},head:{sha,ref:branch,repo:identity}};
 const evidenceRun=run(general,20,{event:'pull_request',head_branch:branch,actor:{login:'FraGioco9'},updated_at:'2026-12-19T09:59:00Z',pull_requests:[{number,head:{sha,repo:identity},base:{sha:base,ref:'main',repo:identity}}]});
 const names=[...generalNames,...['Verify regression source','site','Full backend contracts, migrations and Worker','Isolated ongoing-world lifecycle (Node 22)','Account UI (chromium)','Account UI (webkit)','Admin access UI (chromium)','Admin access UI (webkit)','Final local operator persistence, restart and browser lifecycle','match-engine','Full browser regression (core)','Full browser regression (responsive)','Full browser regression (webkit)','Explicit base visual and CSS parity','Full Regression Result'].map(n=>'Full regression / '+n)];
 const jobs=names.map((name,i)=>({name,id:300+i,run_id:20,run_attempt:1,head_sha:sha,status:'completed',conclusion:name.endsWith('Explicit base visual and CSS parity')?'skipped':'success'}));
 const invoke=({merged=pr,mainTree=tree,headTree=tree,parent=base,r=evidenceRun,rows=jobs,associated=[pr]}={})=>{
  const log=[];
  const api=endpoint=>{
   if(endpoint.endsWith('/commits/'+main))return {sha:main,commit:{tree:{sha:mainTree}},parents:[{sha:parent}]};
   if(endpoint.endsWith('/commits/'+sha))return {sha,commit:{tree:{sha:headTree}}};
   if(endpoint.endsWith('/commits/'+main+'/pulls?per_page=100'))return associated;
   if(endpoint.endsWith('/pulls/'+number))return merged;
   if(endpoint.includes('/workflows/')||endpoint.includes('/runs?'))return {workflow_runs:[r]};
   if(endpoint.includes('/jobs?'))return {total_count:rows.length,jobs:rows};
   if(endpoint.endsWith('/runs/20'))return r;
   throw Error('Unexpected '+endpoint);
  };
  verifyMergedHead(api,main,repository,repositoryId,m=>log.push(m));return log;
 };
 assert.equal(invoke().length,2);
 for(const args of [
  {headTree:'e'.repeat(40)},{parent:'e'.repeat(40)},{associated:[]},{associated:[pr,pr]},
  {merged:{...pr,merged:false}},{merged:{...pr,merge_commit_sha:sha}},
  {r:{...evidenceRun,event:'push'}},{r:{...evidenceRun,updated_at:'2026-12-19T10:01:00Z'}},
  {r:{...evidenceRun,conclusion:'failure'}},{r:{...evidenceRun,pull_requests:[]}},
  {rows:jobs.filter(j=>!j.name.endsWith('Full Regression Result'))},
  {rows:jobs.map(j=>j.name.endsWith('Full Regression Result')?{...j,conclusion:'skipped'}:j)},
  {rows:jobs.map(j=>j.name==='CI Result'?{...j,conclusion:'failure'}:j)}
 ])assert.throws(()=>invoke(args));
 assert.match(verifierWorkflow,/verifyMergedHead\(api, process\.env\.EXPECTED_SHA/);
 assert.doesNotMatch(verifierWorkflow,/verifyExactHead\(api, process\.env\.EXPECTED_SHA/);
});
