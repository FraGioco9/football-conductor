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
  // Exercise the original main release guard pair independently of the temporary Support Draft path.
  const release=name==='manual-cloudflare-dev-preview.yml'?workflow.split('\n  package:\n')[1]?.split('\n  deploy:\n')[0]:workflow;
  assert.ok(release);
  const guards=release.split('\n').filter(line=>line.trimStart().startsWith('[[ "$GITHUB_REPOSITORY_ID"')||line.trimStart().startsWith('[[ "$GITHUB_REPOSITORY"'));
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


test('SI-06C Draft route stages only, with owner/exact CI gate and no automatic deployment',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/manual-cloudflare-dev-preview.yml',import.meta.url),'utf8');
 assert.match(workflow,/package:\n    if: \$\{\{ github.ref == 'refs\/heads\/main' \}\}/);
 const prepare=workflow.split('\n  support_prepare:\n')[1]?.split('\n  support_stage:\n')[0];
 const stage=workflow.split('\n  support_stage:\n')[1]?.split('\n  package:\n')[0];
 assert.ok(prepare);assert.match(prepare,/gate-support-app-stage\.mjs/);
 assert.doesNotMatch(prepare,/secrets\.|CLOUDFLARE_API_TOKEN/);
 assert.ok(stage);
 assert.match(stage,/if: \$\{\{ github.ref == 'refs\/heads\/support-inbox-1021' \}\}/);
 assert.match(stage,/needs: support_prepare/);
 assert.doesNotMatch(stage,/actions\/checkout|git clone|npm ci/);
 const verify=stage.indexOf('Independently verify immutable package'),secret=stage.indexOf('secrets.CLOUDFLARE_PREVIEW_API_TOKEN');
 assert.ok(verify>=0&&secret>verify);
 assert.match(stage,/Artifact hash mismatch/);
 assert.match(stage,/m\.sourceTree!==process\.env\.SOURCE_TREE/);
 assert.ok(stage.includes('Read-only Support UI, exact app bindings and all send/ingress/maintenance gates verified'));
 assert.match(stage,/versions upload/);
 assert.match(stage,/--keep-vars --no-bundle/);
 assert.doesNotMatch(stage,/--no-autoconfig/);
 assert.match(stage,/wrangler-support-stage\.json" --keep-vars --no-bundle/);
 assert.doesNotMatch(stage,/wrangler["']?\s+deploy|versions deploy|d1 execute|secret put|--remote/);
 const general=readFileSync(new URL('../.github/workflows/ci-general.yml',import.meta.url),'utf8');
 assert.match(general,/support-app-preview-offline-package/);
 assert.match(general,/support-worker-preview-offline-package/);
 const workerPackage=general.split('      - name: Prepare immutable dedicated Support Preview package (offline)')[1]?.split('      - name: Prepare immutable Support application Preview package (offline)')[0];
 assert.ok(workerPackage);
 assert.equal(workerPackage.split("github.event.pull_request.number == 1025").length-1,2);
 assert.equal(workerPackage.split("github.event.pull_request.head.repo.full_name == github.repository").length-1,2);
 assert.ok(workerPackage.includes('node backend/tools/prepare-support-preview.mjs --source-sha "$EXPECTED_SHA" --output "$RUNNER_TEMP/fc-support-worker-preview"'));
 assert.doesNotMatch(workerPackage,/wrangler|versions upload|--remote/);
 assert.doesNotMatch(general,/connector-handoff|CLOUDFLARE_API_TOKEN|secrets\./);
});

test('SI-06C staging identity guard rejects foreign repositories, non-owner and mismatched dispatch in Bash',{skip:process.platform==='win32'?'Linux CI executes the Bash matrix':false},()=>{
 const workflow=readFileSync(new URL('../.github/workflows/manual-cloudflare-dev-preview.yml',import.meta.url),'utf8');
 const stage=workflow.split('\n  support_stage:\n')[1]?.split('\n  package:\n')[0];
 assert.ok(stage);
 const guards=stage.split('\n').filter(line=>line.trimStart().startsWith('[[ "$GITHUB_REPOSITORY"'));
 assert.equal(guards.length,1);
 const valid={GITHUB_REPOSITORY:'FraGioco9/football-conductor',GITHUB_REPOSITORY_ID:'1405554413',GITHUB_ACTOR:'FraGioco9',GITHUB_TRIGGERING_ACTOR:'FraGioco9',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/support-inbox-1021',GITHUB_SHA:'a'.repeat(40),EXPECTED_SHA:'a'.repeat(40)};
 const cases=[{}, {GITHUB_REPOSITORY:'FraGioco9/football-architect'}, {GITHUB_REPOSITORY:'other/football-conductor'}, {GITHUB_REPOSITORY_ID:'999999999'}, {GITHUB_ACTOR:'other'}, {GITHUB_TRIGGERING_ACTOR:'other'}, {GITHUB_EVENT_NAME:'pull_request'}, {GITHUB_REF:'refs/heads/main'}, {GITHUB_SHA:'b'.repeat(40)}, {EXPECTED_SHA:'b'.repeat(40)}, ...Object.keys(valid).map(key=>({[key]:''}))];
 for(const [i,patch] of cases.entries()){
  const run=spawnSync('bash',['-c','set -euo pipefail\n'+guards[0]],{env:{...process.env,...valid,...patch},encoding:'utf8'});
  assert.ifError(run.error);
  assert.equal(run.status,i===0?0:1,JSON.stringify(patch)+' / '+run.stderr);
 }
});


test('BR-10A native-only staging preserves restricted notifications and rejects retired bindings',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/manual-cloudflare-dev-preview.yml',import.meta.url),'utf8');
 const stage=workflow.split('\n  support_stage:\n')[1]?.split('\n  package:\n')[0];
 assert.ok(stage);
 const verify=stage.indexOf('Approved destination not verified'),config=stage.indexOf('stage.send_email=['),upload=stage.indexOf('versions upload');
 assert.ok(verify>=0&&verify<config&&config<upload);
 assert.ok(stage.includes("allowed_sender_addresses:['notifications@footballconductor.com'],allowed_destination_addresses:[recipient]"));
 assert.ok(stage.includes("PLAYER_EMAIL_DELIVERY_ENABLED:'cloudflare-preview'"));
 assert.ok(stage.includes("::add-mask::"));
 assert.ok(stage.includes("Unexpected destination restriction"));
 assert.ok(stage.includes("Cannot verify unchanged deployment"));
 assert.ok(stage.includes("27b019dc-ca94-43ef-b48a-8351979fa9a0"));
 assert.ok(stage.includes("Active sender restriction drift"));
 assert.ok(stage.includes("Active destination restriction drift"));
 assert.ok(stage.includes("BR10A_NATIVE_STAGED_VERSION"));
 assert.ok(stage.includes("assert.equal(a.bindings.length,14)"));
 assert.ok(stage.includes("assert.equal(v.bindings.length,14)"));
 assert.ok(stage.includes("Retired Gmail binding present in active version"));
 assert.ok(stage.includes("Retired Gmail binding present in staged version"));
 assert.ok(stage.includes("Cannot verify unchanged Support deployment"));
 assert.doesNotMatch(stage,/GMAIL_(?:CLIENT_ID|CLIENT_SECRET|REFRESH_TOKEN):'secret_text'/);
 const inventories=[...stage.matchAll(/const expected=\{(ASSETS:'assets',DB:'d1',EMAIL:'send_email',[^\n]+)\};/g)].map(m=>Object.fromEntries([...m[1].matchAll(/([A-Z_]+):'([^']+)'/g)].map(x=>[x[1],x[2]])));
 const expected={ASSETS:'assets',DB:'d1',EMAIL:'send_email',PLAYER_EMAIL_DELIVERY_ENABLED:'plain_text',PLAYER_EMAIL_FROM:'plain_text',PLAYER_EMAIL_PREVIEW_RECIPIENTS:'plain_text',PLAYER_MODE:'plain_text',PLAYER_ORIGIN:'plain_text',PLAYER_TRUSTED_SOURCE:'plain_text',PREVIEW_SOURCE_SHA:'plain_text',SUPPORT_ADMIN_ACTOR_ID:'plain_text',SUPPORT_ENABLED:'plain_text',SUPPORT_INTERNAL_TOKEN:'secret_text',SUPPORT_SERVICE:'service'};
 assert.deepEqual(inventories,[expected,expected]);
 assert.ok(stage.includes("assert.deepEqual(Object.fromEntries(a.bindings.map(b=>[b.name,b.type])),expected)"));
 assert.ok(stage.includes("assert.deepEqual(Object.fromEntries(v.bindings.map(b=>[b.name,b.type])),expected)"));
 assert.doesNotMatch(stage,/versions deploy|d1 execute|secret put|--remote/);
});
