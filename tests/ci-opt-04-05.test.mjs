// Historical pre-cutover workflow contracts use inert source fixtures, not active CI.
// Live workflow topology and coverage are checked in ci-general-contract.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('FULL gate waits for missing evidence rather than failing at the first observation',()=>{
 const source=readFileSync('tools/ci-full-evidence.cjs','utf8');
 assert.match(source,/while\s*\(/);
 assert.match(source,/PENDING/);
 assert.match(source,/BLOCKED/);
 assert.doesNotMatch(source,/core.setFailed\('Missing FULL workflow/);
});
test('test ownership inventory rejects additions before running suites',async()=>{
 const {auditDiscovery}=await import('../tools/ci-discovery.mjs');
 const result=auditDiscovery();assert.ok(result.total>150);
 assert.throws(()=>auditDiscovery({extra:['tests/unrecognized.test.mjs']}),/Unclassified/);
});
test('diagnostics retain assertion data and never infer a flaky pass',async()=>{
 const {diagnose}=await import('../tools/ci-diagnostics.mjs');
 const result=diagnose({text:'AssertionError [ERR_ASSERTION]: score\nactual: 1\nexpected: 24',command:['node','--test','tests/example.test.mjs'],exitCode:1});
 assert.equal(result.status,'FAIL');assert.match(result.reproduce,/node/);assert.match(result.actual,/1/);assert.match(result.expected,/24/);
 assert.equal(result.category,'Product regression');assert.equal(result.classification,'provisional');
});

const {evaluateRun,verify,requirements}=await import('../tools/ci-full-evidence.cjs');
const sha='a'.repeat(40);
function run(overrides={}){return {id:1,head_sha:sha,event:'pull_request',status:'completed',conclusion:'success',run_attempt:1,html_url:'https://example.invalid/1',...overrides};}
function jobs(workflow){return requirements[workflow].map(([name,step,execution])=>({name,conclusion:'success',steps:[...new Set([step,execution||step])].map(name=>({name,conclusion:'success'}))}));}
for(const workflow of Object.keys(requirements)){
 test(workflow+': FULL evidence excludes stale, skipped, pending, failed and cancelled runs',()=>{
  const good=jobs(workflow);
  assert.equal(evaluateRun(run(),good,sha,workflow).state,'PASS');
  assert.equal(evaluateRun(run({head_sha:'b'.repeat(40)}),good,sha,workflow).state,'STALE');
  assert.equal(evaluateRun(run({status:'in_progress',conclusion:null}),good,sha,workflow).state,'PENDING');
  assert.equal(evaluateRun(run({conclusion:'failure'}),good,sha,workflow).state,'FAIL');
  assert.equal(evaluateRun(run({conclusion:'cancelled'}),good,sha,workflow).state,'CANCELLED');
  assert.equal(evaluateRun(run(),[],sha,workflow).state,'MISSING');
  good[0].steps[0].conclusion='skipped';assert.equal(evaluateRun(run(),good,sha,workflow).state,'NARROW');
 });
}
function withPlan(workflow,proof){
 const name=workflow==='landing-checks.yml'?'head-exact':'scope';
 const job=proof.find(j=>j.name===name);
 const step={name:'Record exact-head dependency impact plan',conclusion:'success'};
 if(job)job.steps.push(step);
 else proof.push({name,conclusion:'success',steps:[step]});
 return proof;
}
test('current gate requires successful exact-head shadow planner execution in every workflow',()=>{
 for(const wf of Object.keys(requirements)){
  const proof=wf==='admin-world-checks.yml'?currentAdminProof():jobs(wf);
  const options={requirePlan:true,requireOngoing:wf==='admin-world-checks.yml'};
  assert.equal(evaluateRun(run(),proof,sha,wf,options).state,'MISSING');
  withPlan(wf,proof);
  assert.equal(evaluateRun(run(),proof,sha,wf,options).state,'PASS');
  const scope=proof.find(j=>j.name===(wf==='landing-checks.yml'?'head-exact':'scope'));
  scope.steps.find(s=>s.name==='Record exact-head dependency impact plan').conclusion='skipped';
  assert.equal(evaluateRun(run(),proof,sha,wf,options).state,'MISSING');
 }
});
function currentAdminProof(){
 const proof=jobs('admin-world-checks.yml');
 for(const engine of ['chromium','webkit']){
  proof.find(j=>j.name==='Account UI ('+engine+')').steps.push(
   {name:'Verify exact head',conclusion:'success'},
   {name:'Verify dedicated Admin access and Settings isolation',conclusion:'skipped'});
  proof.push({name:'Admin access UI ('+engine+')',conclusion:'success',steps:[
   {name:'Verify exact head',conclusion:'success'},
   {name:'Verify account matrix',conclusion:'skipped'},
   {name:'Verify dedicated Admin access and Settings isolation',conclusion:'success'},
   {name:'FULL Admin access coverage completed',conclusion:'success'}]});
 }
 proof[0].steps.push(...['Test password and world contracts (no remote services)',
  'Verify D1-compatible SQLite migration locally','Typecheck backend with pinned TypeScript',
  'Audit backend imports and cycles (read-only BE-01)','Verify ongoing-world lifecycle without bootstrap'].map(name=>({name,conclusion:'success'})));
 proof.find(j=>j.name.startsWith('Final local operator')).steps.push(...['Verify DEV operator runtime and PowerShell regressions before full rehearsal',
  'Verify operator bootstrap, recovery and local persistence across restart'].map(name=>({name,conclusion:'success'})));
 return proof;
}
test('current Admin proof requires fresh ongoing-world execution and never accepts the retired rehearsal',()=>{
 const wf='admin-world-checks.yml',proof=currentAdminProof(),check=()=>evaluateRun(run(),proof,sha,wf,{requireOngoing:true}).state;
 assert.equal(check(),'PASS');
 const ongoing=proof[0].steps.find(s=>s.name==='Verify ongoing-world lifecycle without bootstrap');
 for(const conclusion of ['skipped','cancelled','failure']){ongoing.conclusion=conclusion;assert.equal(check(),'MISSING');}
 ongoing.conclusion='success';
 const operator=proof.find(j=>j.name.startsWith('Final local operator'));
 operator.steps.push({name:'Execute isolated economic rehearsal',conclusion:'success'});
 assert.equal(check(),'MISSING');operator.steps.pop();
 operator.steps.find(s=>s.name==='Verify operator bootstrap, recovery and local persistence across restart').conclusion='skipped';
 assert.equal(check(),'MISSING');
 assert.equal(evaluateRun(run(),jobs(wf),sha,wf,{requireOngoing:true}).state,'MISSING');
});
function fake({stale=false,missing=false,failed=false}={}){
 let tick=0,calls=0;
 const api={pulls:{get:async()=>({data:{state:'open',head:{sha:stale&&calls++>0?'b'.repeat(40):sha,repo:{full_name:'owner/repo'}},base:{ref:'main'}}})},actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs'}};
 const github={rest:api,paginate:async(method,opts)=>method==='runs'?(missing||tick===0?[]:[run({id:Object.keys(requirements).indexOf(opts.workflow_id)+1,conclusion:failed?'failure':'success'})]):withPlan(Object.keys(requirements)[opts.run_id-1],Object.keys(requirements)[opts.run_id-1]==='admin-world-checks.yml'?currentAdminProof():jobs(Object.keys(requirements)[opts.run_id-1]))};
 const core={info:()=>{},summary:{addHeading(){return this},addCodeBlock(){return this},async write(){}}};
 return {github,core,context:{repo:{owner:'owner',repo:'repo'}},prNumber:1,expected:sha,maxWaitMs:3,intervalMs:1,now:()=>tick,wait:async()=>{tick++}};
}
test('gate observes evidence completion without rerunning suites',async()=>{assert.equal((await verify(fake())).length,3)});
test('gate invalidates a changed PR HEAD while waiting',async()=>{await assert.rejects(verify(fake({stale:true})),/stale HEAD/)});
test('gate deadline stays BLOCKED rather than passing absent evidence',async()=>{await assert.rejects(verify(fake({missing:true})),/BLOCKED.*PENDING/)});
test('failed evidence never waits into a successful result',async()=>{await assert.rejects(verify(fake({failed:true})),/FAIL\/CANCELLED/)});
test('reuse accepts only earlier completed exact-head FULL runs and excludes current run',async()=>{
 const {findReusable}=await import('../tools/ci-full-evidence.cjs');
 const github={rest:{actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs'}},paginate:async(method)=>method==='runs'?[run({id:3}),run({id:2}),run({id:1,head_sha:'b'.repeat(40)})]:withPlan('landing-checks.yml',jobs('landing-checks.yml'))};
 assert.equal(await findReusable({github,owner:'owner',repo:'repo',sha,workflow:'landing-checks.yml',currentRun:3}),2);
 assert.equal(await findReusable({github,owner:'owner',repo:'repo',sha,workflow:'landing-checks.yml',currentRun:2}),null);
});
test('a failed FULL with skipped success marker cannot fall back to earlier green',()=>{
 const skipped=jobs('landing-checks.yml');skipped[0].steps[0].conclusion='skipped';
 assert.equal(evaluateRun(run({conclusion:'failure'}),skipped,sha,'landing-checks.yml').state,'FAIL');
 assert.equal(evaluateRun(run({conclusion:'cancelled'}),skipped,sha,'landing-checks.yml').state,'CANCELLED');
});
test('manual dispatch cannot replace PR-base-dependent FULL coverage',()=>{
 assert.equal(evaluateRun(run({event:'workflow_dispatch'}),jobs('int24-browser-qa.yml'),sha,'int24-browser-qa.yml').state,'IGNORED');
});
test('source execution is required even when a reuse-only run succeeds',()=>{
 const proof=jobs('landing-checks.yml');proof[0].steps.find(s=>s.name==='Site contracts (full)').conclusion='skipped';
 assert.equal(evaluateRun(run(),proof,sha,'landing-checks.yml').state,'REUSED');
});
test('discovery refuses unsupported test suffixes',async()=>{
 const {auditDiscovery}=await import('../tools/ci-discovery.mjs');
 for(const name of ['tests/new.test.js','tests/new.test.cjs','backend/tests/new.test.cts'])assert.throws(()=>auditDiscovery({extra:[name]}),/Unclassified/);
});
test('unknown paths fail closed and direct dependent contracts are selected',async()=>{
 const {classifyImpact}=await import('../tools/ci-opt-01-impact.mjs');
 for(const p of ['assets/competition-never-before-seen.js','calendar/unknown.R'])assert.equal(classifyImpact([p]).mode,'full');
 assert.ok(classifyImpact(['assets/competition-overview-teams.mjs']).tests.includes('tests/competition-overview-teams.test.mjs'));
});

test('stacked PRs skip FULL gate, but main-base verification remains strict on base edits',()=>{
 const source=readFileSync('docs/ci/legacy-workflow-fixtures/ci-opt-03-full-gate.yml.txt','utf8');
 assert.match(source,/types: \[[^\]]*edited\]/);
 assert.match(source,/if: \$\{\{ github\.event_name == 'workflow_dispatch' \|\| github\.event\.pull_request\.base\.ref == 'main' \}\}/);
 assert.match(source,/pr\.base\.ref!=='main'/);
});

test('gate executes its tested observer inline, without evaluating candidate code',()=>{
 const source=readFileSync('docs/ci/legacy-workflow-fixtures/ci-opt-03-full-gate.yml.txt','utf8');
 const observer=readFileSync('tools/ci-full-evidence.cjs','utf8').split('\n').filter(l=>!l.startsWith('module.exports=')).join('\n').trim();
 const embedded=source.split('      - name: Verify exact PR head and complete FULL workflow evidence')[1].split('          script: |\n')[1].split('\n').map(l=>l.startsWith('            ')?l.slice(12):l).join('\n');
 assert.ok(embedded.startsWith(observer));assert.doesNotMatch(embedded,/require\(/);
 assert.match(source,/Checkout trusted base policy/);assert.match(source,/node "\$POLICY_ROOT\/tools\/ci-active-plan\.mjs"/);
 assert.doesNotMatch(source,/node (?:\.\/|fa-candidate\/)tools\/ci-active-plan/);
});

test('ownership labels cannot hide executable tests in manual or helper lanes',async()=>{
 const {auditDiscovery}=await import('../tools/ci-discovery.mjs');
 const manifest=JSON.parse(readFileSync('tools/ci-test-ownership.json','utf8'));
 manifest.tests['tests/ci-opt-04-05.test.mjs']='manual';
 assert.throws(()=>auditDiscovery({manifest}),/Executable test/);
});

test('FULL proof for another PR base is stale even on identical source HEAD',()=>{
 const old=run({pull_requests:[{number:1,head:{sha},base:{sha:'b'.repeat(40)}}]});
 assert.equal(evaluateRun(old,jobs('landing-checks.yml'),sha,'landing-checks.yml',{prNumber:1,baseSha:'c'.repeat(40)}).state,'STALE');
});

test('FULL Admin proof requires independently completed Chromium and WebKit account jobs',()=>{
 const names=requirements['admin-world-checks.yml'].map(([name])=>name);
 for(const name of ['Account UI (chromium)','Account UI (webkit)'])assert.ok(names.includes(name));
 const incomplete=jobs('admin-world-checks.yml').filter(j=>j.name!=='Account UI (webkit)');
 assert.notEqual(evaluateRun(run(),incomplete,sha,'admin-world-checks.yml').state,'PASS');
});
test('account engine matrix is independent of Worker contracts and preserves both engines',()=>{
 const source=readFileSync('docs/ci/legacy-workflow-fixtures/admin-world-checks.yml.txt','utf8');
 const matrix=source.split('\n  account-browser:')[1]?.split('\n  operator-final:')[0];
 assert.ok(matrix,'separate account job');assert.match(matrix,/needs: scope/);assert.doesNotMatch(matrix,/needs:.*password-policy/);
 assert.match(matrix,/fail-fast: false/);assert.match(matrix,/engine: \[chromium, webkit\]/);
 assert.match(matrix,/suite: \[account, admin\]/);
 assert.match(matrix,/matrix\.suite == 'account' && !needs\.scope\.outputs\.reuse/);
 assert.match(matrix,/matrix\.suite == 'admin' && !needs\.scope\.outputs\.reuse/);
 assert.match(matrix,/diagnostics-account-\$\{\{ matrix\.engine \}\}-\$\{\{ matrix\.suite \}\}/);
 for(const suite of ['player-safe-return','account-pages','account-feedback','account-usability','control-focus','profile-navigation','account-interaction','account-layout','competition-season-zero-club-links'])assert.ok(matrix.includes('tests/'+suite+'-browser.mjs'),suite);
 assert.match(matrix,/tests\/admin-settings-browser\.mjs/);assert.match(matrix,/FC_AUTH_BROWSER: \$\{\{ matrix.engine \}\}/);
});
// TEST-SUITE-02 (#738): the real five-action Chrome journey is not optional on
// ordinary Match Engine PRs. This contract protects the workflow, not just the
// existence of a test file that could silently remain skipped forever.
function verifyMatchEngineActionLabGate(source){
 const job=source.split(/\r?\n  match-engine:\r?\n/)[1]?.split(/\r?\n  [a-z][a-z0-9-]*:\r?\n/)[0];
 assert.ok(job,'ME-01 must retain its match-engine job');
 assert.match(source,/^on:\r?\n  pull_request:\r?\n    paths:\r?\n      - 'match-engine\/\*\*'$/m,
  'Normal Match Engine file edits must trigger ME-01');
 assert.match(source,/^      - '\.github\/workflows\/match-engine-01\.yml'$/m,
  'Changes to the ME-01 workflow must trigger its own test');
 assert.match(job,/ref: \$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/,
  'Checkout must use exact PR HEAD');
 assert.match(job,/      - name: Verify exact PR HEAD\r?\n/);
 for(const command of [
  'npm --prefix match-engine test',
  'node --test tests/app-subdomain-preview.test.mjs tests/app-canonical-routes.test.mjs',
  'node --test match-engine/tests/lab-viewport-browser.test.mjs'
 ])assert.ok(job.includes('run: '+command),'ME-01 lost retained check: '+command);
 const marker='      - name: Five Action LABs clean-stack Chrome interaction';
 assert.equal(job.split(marker).length,2,'Exactly one Action LAB Chrome step is required');
 const stepStart=job.indexOf(marker),rest=job.slice(stepStart);
 const nextStep=rest.search(/\r?\n      - (?:name|uses):/);
 const actionStep=nextStep<0?rest:rest.slice(0,nextStep);
 assert.doesNotMatch(actionStep,/^\s*if:/m,'Action LAB must not be branch-gated or skipped');
 assert.doesNotMatch(actionStep,/^\s*continue-on-error:/m,'Action LAB failure must be fatal');
 assert.match(actionStep,/^\s*run: node --test match-engine\/tests\/action-labs-browser\.test\.mjs\s*$/m,
  'ME-01 must execute real Action LAB Chrome, not a placeholder');
 const viewport=job.indexOf('      - name: Browser viewport fit (Chrome, Advanced settings open and closed)');
 const benchmark=job.indexOf('      - name: Measured local CPU / memory sample');
 assert.ok(viewport>=0&&viewport<stepStart&&benchmark>stepStart,
  'Keep localhost:2000 browser steps sequential: viewport, actions, benchmark');
}

test('ME-01 requires the five Action LAB journeys on every matching PR HEAD',()=>{
 verifyMatchEngineActionLabGate(readFileSync('docs/ci/legacy-workflow-fixtures/match-engine-01.yml.txt','utf8'));
});
test('ME-01 workflow contract detects historical branch skips and silent coverage loss',()=>{
 const source=readFileSync('docs/ci/legacy-workflow-fixtures/match-engine-01.yml.txt','utf8');
 const command='        run: node --test match-engine/tests/action-labs-browser.test.mjs';
 const marker='      - name: Five Action LABs clean-stack Chrome interaction';
 const altered=[
  ['historic branch-name gate',source.replace(command,"        if: branch-only\n"+command)],
  ['continue-on-error',source.replace(command,'        continue-on-error: true\n'+command)],
  ['placeholder command',source.replace(command,'        run: echo skipped')],
  ['missing Action LAB step',source.replace(marker+'\n'+command,'')],
  ['no normal Match Engine path',source.replace("      - 'match-engine/**'","      - 'docs/**'")],
  ['lost viewport prerequisite',source.replace('      - name: Browser viewport fit (Chrome, Advanced settings open and closed)','      - name: Deprecated viewport')],
  ['lost exact PR HEAD',source.replace('ref: '+'$'+'{{ github.event.pull_request.head.sha || github.sha }}','ref: main')]
 ];
 for(const [reason,broken] of altered){
  assert.notEqual(broken,source,'Mutation fixture must change workflow: '+reason);
  assert.throws(()=>verifyMatchEngineActionLabGate(broken),{name:'AssertionError'},reason);
 }
});


test('isolated Browser FULL evidence cannot pass with missing or skipped required lanes',()=>{
 const workflow='int24-browser-qa.yml';
 const proof=jobs(workflow);
 proof[0].steps.push({name:'Verify browser lane results',conclusion:'success'});
 const scope={name:'scope',conclusion:'success',steps:[
  {name:'Select browser lanes',conclusion:'success'},
  {name:'CSS parity required',conclusion:'success'},
  {name:'Visual parity required',conclusion:'success'}
 ]};
 proof.push(scope);
 for(const lane of ['core','responsive','webkit','css','visual'])proof.push({name:'Browser lane ('+lane+')',conclusion:'success',steps:[{name:'Run loopback preview and browser checks',conclusion:'success'}]});
 assert.equal(evaluateRun(run(),proof,sha,workflow).state,'PASS');
 for(const name of ['scope','Browser lane (core)','Browser lane (responsive)','Browser lane (webkit)','Browser lane (css)','Browser lane (visual)']){
  assert.equal(evaluateRun(run(),proof.filter(j=>j.name!==name),sha,workflow).state,'MISSING',name);
 }
 const aggregate=proof.find(j=>j.name==='chromium');
 const marker=aggregate.steps.pop();
 assert.equal(evaluateRun(run(),proof,sha,workflow).state,'MISSING','isolated jobs must not downgrade to legacy proof');
 aggregate.steps.push(marker);
 const webkit=proof.find(j=>j.name==='Browser lane (webkit)');
 for(const conclusion of ['failure','cancelled','skipped']){
  webkit.conclusion=conclusion;
  assert.equal(evaluateRun(run(),proof,sha,workflow).state,'MISSING',conclusion);
 }
 webkit.conclusion='success';
 webkit.steps[0].conclusion='skipped';
 assert.equal(evaluateRun(run(),proof,sha,workflow).state,'MISSING');
 webkit.steps[0].conclusion='success';
 scope.steps[1].conclusion='skipped';scope.steps[2].conclusion='skipped';
 assert.equal(evaluateRun(run(),proof,sha,workflow).state,'MISSING','unexpected parity lanes contradict scope markers');
 assert.equal(evaluateRun(run(),proof.filter(j=>!['Browser lane (css)','Browser lane (visual)'].includes(j.name)),sha,workflow).state,'PASS');
});

test('Match Engine exceptions permit only appended test files and static LAB routes',async()=>{
 const {staticRoutes,newTestCommands}=await import('../tools/ci-match-engine.cjs');
 const manifest=(command,dependencies={})=>JSON.stringify({scripts:{test:command},dependencies});
 const original='node --test tests/core.test.mjs';
 assert.ok(newTestCommands(manifest(original),manifest(original+' tests/pass.test.mjs')));
 for(const next of [manifest('node --test tests/pass.test.mjs'),manifest(original+' && true'),
  manifest(original+' tests/pass.test.mjs',{rapier:'latest'})])assert.equal(newTestCommands(manifest(original),next),false);
 const old="const MATCH_ENGINE_LAB = Object.freeze({\n  '/existing': 'existing'\n});\nserve();";
 const route="  '/__fa_match_engine__/lab-shot-calibration.mjs': 'match-engine/src/lab-shot-calibration.mjs',\n";
 const next=old.replace("  '/existing'",route+"  '/existing'");
 const exists=p=>p==='match-engine/src/lab-shot-calibration.mjs';
 assert.ok(staticRoutes(old,next,exists));
 for(const invalid of [next.replace('serve();','proxy();'),next.replace(route,route+route),
  next.replace('match-engine/src','backend/src'),next.replace("'/existing': 'existing'","'/existing': 'other'")])
  assert.equal(staticRoutes(old,invalid,exists),false);
 assert.equal(staticRoutes(old,next,()=>false),false);
 const canonicalRoute=route.replace('__fa_match_engine__','__fc_match_engine__');
 const canonical=old.replace("  '/existing'",canonicalRoute+"  '/existing'");
 assert.ok(staticRoutes(old,canonical,exists),'canonical route additions remain eligible only under existing constraints');
 assert.equal(staticRoutes(next,canonical,exists),false,'namespace cutover must not reuse isolated evidence');
 assert.equal(staticRoutes(next,next.replace(route,route+canonicalRoute),exists),false,'mixed route families fail closed');
 assert.equal(staticRoutes(canonical,canonical.replace(canonicalRoute,canonicalRoute+route),exists),false,'legacy route may not be added to canonical map');
});

test('inherited Admin evidence requires exact PR, base, head and executed proof on the candidate',async()=>{
 const {inheritedAdmin}=await import('../tools/ci-full-evidence.cjs');
 const base='b'.repeat(40),current=run({pull_requests:[{number:1,head:{sha},base:{sha:base}}]});
 const proof=[{name:'scope',conclusion:'success',steps:[{name:'Verified unchanged economic scope against executed FULL source',conclusion:'success'}]},
  {name:'Admin foundation contracts (Node 22)',conclusion:'success',steps:[{name:'FULL coverage completed',conclusion:'skipped'}]}];
 assert.ok(inheritedAdmin(current,proof,sha,1,base));
 assert.equal(inheritedAdmin(current,proof,sha,2,base),false);
 assert.equal(inheritedAdmin(current,proof,sha,1,sha),false);
 assert.equal(inheritedAdmin(current,proof,base,1,base),false);
 for(const conclusion of ['failure','skipped','cancelled']){
  proof[0].steps[0].conclusion=conclusion;
  assert.equal(inheritedAdmin(current,proof,sha,1,base),false);
 }
});

test('economic inheritance walks merged main trees and rejects changed consumers or incomplete source jobs',async()=>{
 const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join,dirname}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const {economicSource,isolatedConsumers,isolatedDiff}=await import('../tools/ci-match-engine.cjs');
 const previous=process.cwd(),temp=mkdtempSync(join(tmpdir(),'fc-economic-ci-'));
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
 const put=(p,data)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,data);};
 const commit=title=>{git('add','.');git('commit','-qm',title);return git('rev-parse','HEAD');};
 try{
  process.chdir(temp);git('init','-q');git('config','user.name','CI');git('config','user.email','ci@example.invalid');
  put('match-engine/src/sidebar-shell.mjs','export const value=1;');const parent=commit('initial');
  put('backend/src/economy.ts','export const balance=1;');const base=commit('certified policy (#7)');
  const tree=git('rev-parse',base+'^{tree}');put('match-engine/src/core.mjs','export const gravity=10;');const head=commit('lab');
  const sourceSha='e'.repeat(40),identity={full_name:'owner/repo'};
  const pr={base:{ref:'main',sha:base},head:{sha:head,repo:identity}};
  const receipt=run({head_sha:sourceSha,pull_requests:[{number:7,head:{sha:sourceSha},base:{ref:'main',sha:parent}}]});
  const proof=jobs('admin-world-checks.yml');
  const operator=proof.find(j=>j.name.startsWith('Final local operator'));
  operator.steps.push(...['Execute isolated economic rehearsal','Verify DEV operator runtime and PowerShell regressions before full rehearsal',
    'Verify operator bootstrap, recovery and local persistence across restart'].map(name=>({name,conclusion:'success'})));
  const source={number:7,merged:true,merge_commit_sha:base,base:{ref:'main'},head:{sha:sourceSha,repo:identity}};
  const commitData={tree:{sha:tree}};
  const github={rest:{pulls:{get:async()=>({data:source})},git:{getCommit:async()=>({data:commitData})},
   actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs'}},paginate:async method=>method==='runs'?[receipt]:proof};
  const check=()=>economicSource({github,owner:'owner',repo:'repo',pr});
  assert.equal((await check()).source,sourceSha);
  // An internal stacked PR must prove the entire main-to-head diff,
  // not just its immediate parent diff, using the same executed receipt.
  git('update-ref','refs/remotes/origin/main',base);
  github.rest.repos={getBranch:async()=>({data:{commit:{sha:base}}})};
  const stackParent=head;
  put('match-engine/src/player-movement.mjs','export const speed=7;');
  const stackHead=commit('stacked isolated lab');
  const stacked={base:{ref:'feat/parent',sha:stackParent,repo:identity},head:{sha:stackHead,repo:identity}};
  const stackedCheck=()=>economicSource({github,owner:'owner',repo:'repo',pr:stacked});
  const inherited=await stackedCheck();
  assert.equal(inherited.source,sourceSha);
  assert.equal(inherited.base,stackParent);
  assert.equal(inherited.mainBase,base);
  assert.equal(inherited.mode,'match-engine');
  operator.steps.at(-1).conclusion='skipped';assert.equal(await stackedCheck(),null);operator.steps.at(-1).conclusion='success';
  stacked.base.repo={full_name:'foreign/repo'};assert.equal(await stackedCheck(),null);stacked.base.repo=identity;
  github.rest.repos.getBranch=async()=>({data:{commit:{sha:parent}}});
  assert.equal(await stackedCheck(),null);
  github.rest.repos.getBranch=async()=>({data:{commit:{sha:base}}});
  // Parent contains an economic change; the child's isolated diff cannot
  // launder it. Main-to-candidate must deny the inherited rehearsal.
  git('checkout','--detach',base);
  put('backend/src/economy.ts','export const balance=2;');const unsafeParent=commit('economic parent');
  put('match-engine/src/core.mjs','export const gravity=11;');const unsafeHead=commit('isolated child');
  stacked.base.sha=unsafeParent;stacked.head.sha=unsafeHead;
  assert.equal(await stackedCheck(),null);
  git('checkout','--detach',head);
  // Continue the original direct-main negative cases at their exact HEAD.
  operator.steps.at(-1).conclusion='skipped';assert.equal(await check(),null);operator.steps.at(-1).conclusion='success';
  commitData.tree.sha=parent;assert.equal(await check(),null);commitData.tree.sha=tree;
  pr.head.sha=base;assert.equal(await check(),null);pr.head.sha=head;
  put('backend/src/adapter.ts',"export {gravity} from '../../match-engine/src/core.mjs';");
  const shared=commit('shared consumer');assert.equal(isolatedDiff(head,shared),false);assert.equal(isolatedConsumers(shared),false);
  git('mv','match-engine/src/core.mjs','match-engine/src/lab.mjs');
  assert.equal(isolatedDiff(shared,commit('rename')),false);
 }finally{process.chdir(previous);rmSync(temp,{recursive:true,force:true});}
});

test('ME-01 evidence rejects a skipped candidate check, cancellation and stale base',async()=>{
 const {engineEvidence}=await import('../tools/ci-full-evidence.cjs');
 const base='b'.repeat(40);
 const exact=run({pull_requests:[{number:1,head:{sha},base:{sha:base}}]});
 const steps=['Verify exact PR HEAD','Install pinned physics candidate','Focused core and route security tests',
  'Existing routing/preview regressions','Browser viewport fit (Chrome, Advanced settings open and closed)',
  'Five Action LABs clean-stack Chrome interaction','Measured local CPU / memory sample'].map(name=>({name,conclusion:'success'}));
 const github={rest:{actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs'}},
  paginate:async method=>method==='runs'?[exact]:[{name:'match-engine',conclusion:'success',steps}]};
 const check=async baseSha=>(await engineEvidence({github,owner:'owner',repo:'repo',sha,prNumber:1,baseSha})).state;
 assert.equal(await check(base),'PASS');
 steps[4].conclusion='skipped';assert.equal(await check(base),'MISSING');
 exact.conclusion='cancelled';assert.equal(await check(base),'FAIL');
 assert.equal(await check(sha),'MISSING');
});

test('economic receipt verifies the remaining operator executions and cannot become a new FULL source',()=>{
 const wf='admin-world-checks.yml',proof=jobs(wf);
 const operator=proof.find(j=>j.name.startsWith('Final local operator'));
 const rehearsal={name:'Execute isolated economic rehearsal',conclusion:'success'};
 const remaining={name:'Verify operator bootstrap, recovery and local persistence across restart',conclusion:'success'};
 operator.steps.push(rehearsal,remaining,{name:'Verify DEV operator runtime and PowerShell regressions before full rehearsal',conclusion:'success'});
 assert.equal(evaluateRun(run(),proof,sha,wf).state,'PASS');
 rehearsal.conclusion='skipped';assert.equal(evaluateRun(run(),proof,sha,wf).state,'MISSING');
 proof.push({name:'scope',conclusion:'success',steps:[{name:'Verified isolated economic inputs',conclusion:'success'}]});
 assert.equal(evaluateRun(run(),proof,sha,wf).state,'ECONOMY_INHERITED');
 remaining.conclusion='skipped';assert.equal(evaluateRun(run(),proof,sha,wf).state,'MISSING');
});

test('selected public evidence requires executed site checks and verifies browser scope',async()=>{
 const {selectedPublicEvidence}=await import('../tools/ci-full-evidence.cjs');
 const base='b'.repeat(40),receipt=run({pull_requests:[{number:1,head:{sha},base:{sha:base}}]});
 const step=(name,conclusion='success')=>({name,conclusion});
 const job=(name,...steps)=>({name,conclusion:'success',steps});
 const scope=job('scope',step('Certified impacted suites'));
 const aggregate=job('chromium',step('Verify browser lane results'),step('FULL coverage completed','skipped'),step('Run loopback preview and browser checks'));
 const lane=job('Browser lane (core)',step('Run loopback preview and browser checks'));
 const check=(jobs,b=base)=>selectedPublicEvidence('int24-browser-qa.yml',receipt,jobs,sha,1,b);
 assert.equal(check([scope,aggregate,lane]),true);assert.equal(check([scope,aggregate]),false);
 assert.equal(check([scope,aggregate,lane],sha),false);
 lane.steps[0].conclusion='skipped';assert.equal(check([scope,aggregate,lane]),false);
 aggregate.steps[2].conclusion='skipped';assert.equal(check([scope,aggregate]),true);
 const site=[job('head-exact',step('Certified impacted suites')),job('landing',step('Site essential contracts (FAST and TARGETED)'),step('FULL coverage completed','skipped'))];
 assert.equal(selectedPublicEvidence('landing-checks.yml',receipt,site,sha,1,base),true);
 site[1].steps[0].conclusion='skipped';assert.equal(selectedPublicEvidence('landing-checks.yml',receipt,site,sha,1,base),false);
});


test('merged Admin history requires original executed receipt and independent FULL gate',async()=>{
 const {certifiedHistoricalAdmin,economicRepairShape,economicRepairAnchor}=await import('../tools/ci-full-evidence.cjs');
 const base='b'.repeat(40),tree='c'.repeat(40),repo={full_name:'owner/repo'};
 const source={number:7,merged:true,merged_at:'2026-11-26T12:41:23Z',base:{ref:'main',sha:base},head:{sha,ref:'ci/repair',repo}};
 const identity={head_sha:sha,head_commit:{tree_id:tree},head_branch:'ci/repair',repository:repo,head_repository:repo,
  event:'pull_request',created_at:'2026-11-26T07:41:12Z',updated_at:'2026-11-26T09:26:44Z',
  status:'completed',conclusion:'success',run_attempt:1,pull_requests:[]};
 const receipt={...identity,id:11,path:'.github/workflows/admin-world-checks.yml'};
 const gate={...identity,id:12,path:'.github/workflows/ci-opt-03-full-gate.yml'};
 const proof=jobs('admin-world-checks.yml');
 proof.find(j=>j.name.startsWith('Final local operator')).steps.push(...['Execute isolated economic rehearsal',
  'Verify DEV operator runtime and PowerShell regressions before full rehearsal',
  'Verify operator bootstrap, recovery and local persistence across restart'].map(name=>({name,conclusion:'success'})));
 proof.push({id:21,run_id:11,name:'scope',conclusion:'success',steps:[{name:'Classify Admin impact on exact HEAD',conclusion:'success'}]});
 const gateJobs=[{id:22,run_id:12,name:'CI FULL exact-head evidence',conclusion:'success',steps:[
  {name:'Verify exact PR head and complete FULL workflow evidence',conclusion:'success'}]}];
 const stamp='2026-11-26T09:26:44.0000000Z ';
 const scopeLog=stamp+'  PR_BASE_SHA: '+base+'\n'+stamp+'test "$(git rev-parse HEAD)" = "'+sha+'"';
 const gateLog=stamp+'  PR_NUMBER: 7\n'+stamp+'  EXPECTED_HEAD: '+sha+'\n'+stamp+JSON.stringify({head:sha,rows:[
  {workflow:'landing-checks.yml',state:'PASS'},{workflow:'int24-browser-qa.yml',state:'PASS'},
  {workflow:'admin-world-checks.yml',state:'PASS',run:11,attempt:1}]});
 let logs={21:scopeLog,22:gateLog};
 const github={rest:{actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs',
  downloadJobLogsForWorkflowRun:async({job_id})=>({data:logs[job_id]})}},paginate:async method=>method==='runs'?[gate]:gateJobs};
 const check=(run=receipt)=>certifiedHistoricalAdmin({github,owner:'owner',repo:'repo',source,tree,baseSha:base,run,jobs:proof});
 assert.equal(await check(),true);
 assert.equal(await check({...receipt,head_repository:{full_name:'elsewhere/repo'}}),false);
 assert.equal(await check({...receipt,pull_requests:[{number:99,head:{sha},base:{ref:'main',sha:base}}]}),false);
 assert.equal(await check({...receipt,run_attempt:2}),false);
 logs[21]=scopeLog.replace(base,'d'.repeat(40));assert.equal(await check(),false);logs[21]=scopeLog;
 logs[22]=gateLog.replace('"run":11','"run":99');assert.equal(await check(),false);logs[22]=gateLog;
 logs[22]=undefined;assert.equal(await check(),false);logs[22]=gateLog;
 proof.find(j=>j.name.startsWith('Final local operator')).steps.find(s=>s.name==='Execute isolated economic rehearsal').conclusion='skipped';
 assert.equal(await check(),false);
 const files=['tools/ci-match-engine.cjs','tools/ci-full-evidence.cjs','tests/ci-opt-04-05.test.mjs',
  '.github/workflows/ci-opt-03-full-gate.yml','.github/workflows/admin-world-checks.yml'].map(filename=>({filename,status:'modified'}));
 assert.equal(economicRepairShape(economicRepairAnchor,files),true);
 assert.equal(economicRepairShape(base,files),false);
 assert.equal(economicRepairShape(economicRepairAnchor,[...files,{filename:'backend/src/economy.ts',status:'modified'}]),false);
 assert.equal(economicRepairShape(economicRepairAnchor,files.map((f,i)=>i?f:{...f,status:'renamed'})),false);
});


test('stacked policy transition is bounded to six reviewed files and exact workflow guard',async()=>{
 const {stackedRepairAnchor,stackedRepairShape,stackedRepairPatch}=await import('../tools/ci-full-evidence.cjs');
 const files=['tools/ci-match-engine.cjs','tools/ci-full-evidence.cjs','tests/ci-opt-04-05.test.mjs','tests/ci-opt-02-workflow-contract.test.mjs','.github/workflows/ci-opt-03-full-gate.yml','.github/workflows/admin-world-checks.yml'].map(filename=>({filename,status:'modified'}));
 assert.equal(stackedRepairShape(stackedRepairAnchor,files),true);
 assert.equal(stackedRepairShape('a'.repeat(40),files),false);
 assert.equal(stackedRepairShape(stackedRepairAnchor,[...files,{filename:'backend/src/economy.ts',status:'modified'}]),false);
 assert.equal(stackedRepairShape(stackedRepairAnchor,files.map((f,i)=>i?f:{...f,status:'renamed'})),false);
 const marker='$'+'{{';
 files.at(-1).patch=[
 '-        if: '+marker+" github.event.pull_request.base.ref == 'main' }}",
 '+        if: '+marker+' github.event.pull_request.head.repo.full_name == github.repository && github.event.pull_request.base.repo.full_name == github.repository }}',
 '+          if [ "$PR_HEAD_REF" = ci/stacked-economic-evidence ] && [ "'+marker+' steps.economic.outputs.mode }}" != economic-only ]; then',
 "+            echo 'BLOCKED: stacked policy transition lacks certified economic evidence.' >&2",'+            exit 1','+          fi'].join('\n');
 assert.equal(stackedRepairPatch(files),true);
 files.at(-1).patch+='\n+        run: echo unsafe';assert.equal(stackedRepairPatch(files),false);
});


test('crest-only inheritance proves canonical projections and rejects functional or mixed diffs',async()=>{
 const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join,dirname}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const {crestOnly,crestContextEquivalent,economicSource}=await import('../tools/ci-match-engine.cjs');
 const previous=process.cwd(),temp=mkdtempSync(join(tmpdir(),'fc-crest-ci-'));
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
 const put=(p,data)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,data);};
 const commit=title=>{git('add','.');git('commit','-qm',title);return git('rev-parse','HEAD');};
 const files=['clubs/_shared/manifest.json','clubs/_shared/identity.json','competitions/_shared/manifest.json','competitions/_shared/compact.json'];
 const ctx='assets/match-public-context.mjs',shell='matches/_shared/index.html';
 const crest=id=>'assets/clubs/IT/'+id+'/crest.svg';
 const svg='<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L1 1Z"/></svg>';
 const registry=(ids,extra=1,namespace='fc')=>{
  const keys=ids.map(id=>'IT-'+id).sort(),catalog=Object.fromEntries(keys.map(key=>[key,crest(key.slice(3))]));
  for(const file of files)put(file,JSON.stringify({clubCrests:catalog,unrelated:extra})+'\n');
  put(ctx,'const clubs={"IT-1":{"clubId":1}};\nconst publishedCrestIds='+JSON.stringify(keys)+';\nexport const value=1;\n');
  put(shell,'<script>window.'+namespace+'ClubCrests='+JSON.stringify(keys)+';</script>\n');
 };
 try{
  process.chdir(temp);git('init','-q');git('config','user.name','CI');git('config','user.email','ci@example.invalid');
  put(crest(1),svg);registry([1]);put('backend/src/economy.ts','export const balance=1;');
  const parent=commit('initial');
  put('backend/src/economy.ts','export const balance=2;');
  const base=commit('certified policy (#7)'),tree=git('rev-parse',base+'^{tree}');
  put(crest(3),svg);registry([1,3]);const head=commit('crest addition');
  assert.equal(crestOnly(base,head),true);assert.equal(crestContextEquivalent(base,head),true);
  const sourceSha='e'.repeat(40),identity={full_name:'owner/repo'};
  const pr={base:{ref:'main',sha:base},head:{sha:head,repo:identity}};
  const receipt=run({head_sha:sourceSha,pull_requests:[{number:7,head:{sha:sourceSha},base:{ref:'main',sha:parent}}]});
  const proof=jobs('admin-world-checks.yml');
  const operator=proof.find(j=>j.name.startsWith('Final local operator'));
  operator.steps.push(...['Execute isolated economic rehearsal','Verify DEV operator runtime and PowerShell regressions before full rehearsal',
    'Verify operator bootstrap, recovery and local persistence across restart'].map(name=>({name,conclusion:'success'})));
  const source={number:7,merged:true,merge_commit_sha:base,base:{ref:'main'},head:{sha:sourceSha,repo:identity}};
  const github={rest:{pulls:{get:async()=>({data:source})},git:{getCommit:async()=>({data:{tree:{sha:tree}}})},
   actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs'}},paginate:async method=>method==='runs'?[receipt]:proof};
  const check=()=>economicSource({github,owner:'owner',repo:'repo',pr});
  assert.equal((await check()).mode,'economic-only');
  operator.steps.at(-3).conclusion='skipped';assert.equal(await check(),null);operator.steps.at(-3).conclusion='success';
  // Repeated crest additions can use the original executed receipt.
  const nextBase=head;
  put(crest(4),svg);registry([1,3,4]);const nextHead=commit('another crest');
  assert.equal(crestOnly(nextBase,nextHead),true);assert.equal(crestContextEquivalent(base,nextHead),true);
  // An actual replacement without registry edits is also crest-only.
  put(crest(4),svg.replace('L1 1','L2 2'));assert.equal(crestOnly(nextHead,commit('replace crest')),true);
  const reject=async(title,change)=>{
   git('checkout','--detach',head);change();pr.head.sha=commit(title);
   assert.equal(crestOnly(base,pr.head.sha),false,title);
   assert.equal(await check(),null,title);
  };
  await reject('economic change',()=>put('backend/src/economy.ts','export const balance=3;'));
  await reject('mixed unrelated file',()=>put('assets/unrelated.js','export const value=2;'));
  await reject('changed manifest fields',()=>registry([1,3],2));
  await reject('forged crest registry',()=>registry([1,3,9]));
  await reject('changed context logic',()=>put(ctx,'const publishedCrestIds=["IT-1","IT-3"];\nexport const value=2;\n'));
  await reject('changed match shell',()=>put(shell,'<script>window.fcClubCrests=["IT-1","IT-3"];</script>\n<script>evil()</script>\n'));
  await reject('missing crest file',()=>rmSync(crest(3)));
  await reject('namespace changed with crest addition',()=>registry([1,3],1,'fa'));
  await reject('duplicate mixed namespace registry',()=>put(shell,
   '<script>window.fcClubCrests=["IT-1","IT-3"];</script>\n'+
   '<script>window.'+'fa'+'ClubCrests=["IT-1","IT-3"];</script>\n'));
  // Replaying pre-rebrand commits must still prove the exact old projection.
  git('checkout','--detach',base);registry([1],1,'fa');
  const legacyBase=commit('historical namespace');
  put(crest(3),svg);registry([1,3],1,'fa');
  const legacyHead=commit('historical crest addition');
  assert.equal(crestOnly(legacyBase,legacyHead),true);
  assert.equal(crestContextEquivalent(legacyBase,legacyHead),true);
  put(crest(4),svg);registry([1,3,4],1,'fc');
  assert.equal(crestOnly(legacyHead,commit('namespace migration mixed with crest addition')),false);
 }finally{process.chdir(previous);rmSync(temp,{recursive:true,force:true});}
});

test('trusted gate allows only explicit independently approved lifecycle exclusion',()=>{
 const wf='admin-world-checks.yml',proof=withPlan(wf,currentAdminProof());
 const scope=proof.find(j=>j.name==='scope');
 scope.steps.push({name:'Derive ongoing-world decision from trusted base',conclusion:'success'},{name:'Ongoing-world excluded by trusted dependency plan',conclusion:'success'});
 const step=proof[0].steps.find(s=>s.name==='Verify ongoing-world lifecycle without bootstrap');
 step.conclusion='skipped';
 const check=ongoingExcluded=>evaluateRun(run(),proof,sha,wf,{requireOngoing:true,requirePlan:true,ongoingExcluded});
 assert.equal(check(false).state,'MISSING');
 assert.equal(check(true).state,'PASS');assert.equal(check(true).ongoingExcluded,true);
 step.conclusion='failure';assert.equal(check(true).state,'MISSING');step.conclusion='skipped';
 scope.steps.at(-1).conclusion='skipped';assert.equal(check(true).state,'MISSING');scope.steps.at(-1).conclusion='success';
 scope.steps.at(-2).conclusion='skipped';assert.equal(check(true).state,'MISSING');scope.steps.at(-2).conclusion='success';
 proof[0].steps.find(s=>s.name==='Verify D1-compatible SQLite migration locally').conclusion='skipped';assert.equal(check(true).state,'MISSING');
});
test('gate rejects an independently derived plan whose base/head no longer matches',async()=>{
 await assert.rejects(verify({...fake(),decision:{base:'c'.repeat(40),head:sha,ongoing:'skip'}}),/trusted plan identity changed/);
});

test('live observer and post-merge reuse cannot accept old selected or inherited receipts',()=>{
 const source=readFileSync('tools/ci-full-evidence.cjs','utf8');
 const observe=source.slice(source.indexOf('async function observe('),source.indexOf('async function verify('));
 const verifySource=source.slice(source.indexOf('async function verify('),source.indexOf('async function findReusable('));
 const merged=source.slice(source.indexOf('async function mergedPublicSource('),source.indexOf('module.exports='));
 assert.doesNotMatch(observe,/selectedPublicEvidence\(|certifyEconomicRepair\(|certifyStackedRepair\(|inheritedAdmin\(/);
 assert.match(verifySource,/rows\.every\(r=>r\.state==='PASS'\)/);
 assert.doesNotMatch(verifySource,/ECONOMY_INHERITED|INHERITED|SELECTED/);
 assert.doesNotMatch(merged,/selectedPublicEvidence\(/);
 assert.match(merged,/requirePlan:true/);
});

test('trusted backend omission verifies skipped foundation steps and retains both account engines and operator integration',()=>{
 const wf='admin-world-checks.yml',proof=withPlan(wf,currentAdminProof()),foundation=proof[0],scope=proof.find(j=>j.name==='scope');
 const add=(job,name,conclusion='success')=>job.steps.push({name,conclusion});
 for(const name of ['Derive ongoing-world decision from trusted base','Ongoing-world excluded by trusted dependency plan','Backend foundation excluded by trusted dependency plan'])add(scope,name);
 for(const name of ['Check current Admin and public JavaScript syntax before expensive tests','Verify CI optimization safety contracts before dependency installation'])add(foundation,name);
 add(foundation,'Install pinned Worker toolchain without remote credentials','skipped');
 for(const name of ['Test password and world contracts (no remote services)','Verify D1-compatible SQLite migration locally','Typecheck backend with pinned TypeScript','Audit backend imports and cycles (read-only BE-01)','Execute smoke tests in actual local Worker runtime','Verify ongoing-world lifecycle without bootstrap'])foundation.steps.find(s=>s.name===name).conclusion='skipped';
 const check=(backendExcluded=true,ongoingExcluded=true)=>evaluateRun(run(),proof,sha,wf,{requireOngoing:true,requirePlan:true,backendExcluded,ongoingExcluded});
 assert.equal(check().state,'PASS');assert.equal(check().backendExcluded,true);
 assert.notEqual(check(false).state,'PASS');assert.notEqual(check(true,false).state,'PASS');
 const step=foundation.steps.find(s=>s.name==='Verify D1-compatible SQLite migration locally');
 step.conclusion='failure';assert.notEqual(check().state,'PASS');step.conclusion='skipped';
 scope.steps.at(-1).conclusion='skipped';assert.notEqual(check().state,'PASS');scope.steps.at(-1).conclusion='success';
 for(const name of ['Final local operator persistence, restart and browser lifecycle','Account UI (chromium)','Account UI (webkit)']){
  const job=proof.find(j=>j.name===name);job.conclusion='skipped';assert.notEqual(check().state,'PASS');job.conclusion='success';
 }
});

test('nightly FULL regression is self-contained and never PR evidence',()=>{
 const source=readFileSync('.github/workflows/ci-periodic-full.yml','utf8');
 assert.match(source,/schedule:/);assert.match(source,/workflow_dispatch:/);
 assert.doesNotMatch(source,/uses: \.\/\.github\/workflows\/|^  pull_request:|secrets: inherit|wrangler deploy|--remote|ci-economic-inputs/m);
 assert.match(source,/GITHUB_REF.*refs\/heads\/main/);
 for(const command of ['npm --prefix backend test -- tests/lineup-season56-e2e-runtime.test.ts','npm --prefix backend run test:operator','tests/admin-world-lifecycle-runner.mts','tests/int24-browser-qa.mjs','tests/fe-02-responsive-browser.mjs','match-engine/tests/action-labs-browser.test.mjs'])assert.ok(source.includes(command),command);
 const general=readFileSync('.github/workflows/ci-general.yml','utf8');
 for(const command of ['tools/ci-general.mjs site','npm --prefix backend run test:contracts','tools/ci-general.mjs runtime'])assert.ok(general.includes(command),command);
 for(const event of ['schedule','workflow_dispatch','workflow_call'])
  assert.equal(evaluateRun(run({event}),jobs('landing-checks.yml'),sha,'landing-checks.yml').state,'IGNORED');
});

test('reusable FULL workflows never share caller workflow concurrency keys',()=>{
 const prefixes=new Set();
 for(const file of ['landing-checks.yml','int24-browser-qa.yml','admin-world-checks.yml']){
  const source=readFileSync('docs/ci/legacy-workflow-fixtures/'+file+'.txt','utf8');
  const group=source.split('\n').find(line=>/^  group: /.test(line));
  assert.ok(group,file);assert.doesNotMatch(group,/github\.workflow/);
  const prefix=group.split('group: ')[1].split('$')[0];
  assert.ok(prefix&&!prefixes.has(prefix),file);prefixes.add(prefix);
 }
});

test('trusted final Guide Site evidence requires actual execution and never becomes reusable FULL',()=>{
 const wf='landing-checks.yml',base='b'.repeat(40),receipt=run({pull_requests:[{number:1,head:{sha},base:{sha:base}}]});
 const step=(name,conclusion='success')=>({name,conclusion});
 const proof=[{name:'head-exact',conclusion:'success',steps:[
  step('Record exact-head dependency impact plan'),step('Checkout trusted public policy'),
  step('Classify fast-safe changes'),step('Trusted final Site Guide selection')]},
  {name:'landing',conclusion:'success',steps:[step('Site final Guide contracts'),
   step('Site essential contracts (FAST and TARGETED)','skipped'),
   step('Site contracts (full)','skipped'),step('FULL coverage completed','skipped')]}];
 const check=(options={},r=receipt)=>evaluateRun(r,proof,sha,wf,{prNumber:1,baseSha:base,requirePlan:true,...options}).state;
 assert.equal(check({finalSite:'guide'}),'PASS');assert.equal(check(),'NARROW');
 assert.equal(check({finalSite:'guide',baseSha:undefined}),'NARROW');
 assert.equal(check({finalSite:'guide'},run({head_sha:base})),'STALE');
 assert.equal(check({finalSite:'guide'},{...receipt,status:'in_progress'}),'PENDING');
 assert.equal(check({finalSite:'guide'},{...receipt,conclusion:'failure'}),'FAIL');
 assert.equal(check({finalSite:'guide'},{...receipt,conclusion:'cancelled'}),'CANCELLED');
 for(const [job,name] of [[0,'Checkout trusted public policy'],[0,'Classify fast-safe changes'],[1,'Site final Guide contracts']]){
  const s=proof[job].steps.find(s=>s.name===name);s.conclusion='skipped';
  assert.equal(check({finalSite:'guide'}),'MISSING');s.conclusion='success';
 }
 for(const name of ['Site essential contracts (FAST and TARGETED)','Site contracts (full)','FULL coverage completed']){
  const s=proof[1].steps.find(s=>s.name===name);s.conclusion='success';
  assert.equal(check({finalSite:'guide'}),'MISSING');s.conclusion='skipped';
 }
 const marker=proof[0].steps.find(s=>s.name==='Trusted final Site Guide selection');marker.conclusion='skipped';
 assert.equal(check({finalSite:'guide'}),'NARROW');
});

test('current Admin proof requires each independent access lane, rejects missing execution and duplicate scheduling',()=>{
 const wf='admin-world-checks.yml',proof=withPlan(wf,currentAdminProof());
 const check=jobs=>evaluateRun(run(),jobs,sha,wf,{requireOngoing:true,requirePlan:true}).state;
 assert.equal(check(proof),'PASS');
 for(const engine of ['chromium','webkit']){
  const name='Admin access UI ('+engine+')';
  assert.equal(check(proof.filter(j=>j.name!==name)),'MISSING');
  const access=proof.find(j=>j.name===name);
  for(const label of ['Verify dedicated Admin access and Settings isolation','FULL Admin access coverage completed','Verify exact head']){
   const step=access.steps.find(s=>s.name===label);step.conclusion='skipped';
   assert.equal(check(proof),'MISSING');step.conclusion='success';
  }
  const account=proof.find(j=>j.name==='Account UI ('+engine+')');
  const duplicated=account.steps.find(s=>s.name==='Verify dedicated Admin access and Settings isolation');
  duplicated.conclusion='success';assert.equal(check(proof),'MISSING');duplicated.conclusion='skipped';
  const wrong=access.steps.find(s=>s.name==='Verify account matrix');
  wrong.conclusion='success';assert.equal(check(proof),'MISSING');wrong.conclusion='skipped';
 }
});

test('trusted final Browser Guide proof requires actual dual-engine lane and cannot be reused as FULL',()=>{
 const wf='int24-browser-qa.yml',base='b'.repeat(40),receipt=run({pull_requests:[{number:1,head:{sha},base:{sha:base}}]});
 const step=(name,conclusion='success')=>({name,conclusion});
 const proof=[{name:'scope',conclusion:'success',steps:[
  step('Record exact-head dependency impact plan'),step('Checkout trusted public policy'),step('Classify fast-safe changes'),
  step('Assert exact classification checkout'),step('Select browser lanes'),step('Trusted final Browser Guide selection'),
  step('CSS parity required','skipped'),step('Visual parity required','skipped')]},
  {name:'Browser lane (core)',conclusion:'success',steps:[step('Assert exact PR checkout'),
   step('Run loopback preview and browser checks'),step('Final Guide dual-engine execution completed')]},
  {name:'chromium',conclusion:'success',steps:[step('Verify browser lane results'),
   step('Run loopback preview and browser checks'),step('FULL coverage completed','skipped')]}];
 const check=(options={},r=receipt,rows=proof)=>evaluateRun(r,rows,sha,wf,{prNumber:1,baseSha:base,requirePlan:true,...options}).state;
 assert.equal(check({finalBrowser:'guide'}),'PASS');assert.equal(check(),'NARROW');
 assert.equal(check({finalBrowser:'guide',baseSha:undefined}),'NARROW');
 assert.equal(check({finalBrowser:'guide'},{...receipt,head_sha:base}),'STALE');
 assert.equal(check({finalBrowser:'guide'},{...receipt,status:'in_progress'}),'PENDING');
 assert.equal(check({finalBrowser:'guide'},{...receipt,conclusion:'failure'}),'FAIL');
 assert.equal(check({finalBrowser:'guide'},{...receipt,conclusion:'cancelled'}),'CANCELLED');
 for(const [idx,name] of [[0,'Checkout trusted public policy'],[0,'Select browser lanes'],[0,'Assert exact classification checkout'],
  [1,'Assert exact PR checkout'],[1,'Run loopback preview and browser checks'],[1,'Final Guide dual-engine execution completed'],
  [2,'Verify browser lane results'],[2,'Run loopback preview and browser checks']]){
  const s=proof[idx].steps.find(s=>s.name===name);s.conclusion='skipped';assert.equal(check({finalBrowser:'guide'}),'MISSING');s.conclusion='success';
 }
 assert.equal(check({finalBrowser:'guide'},receipt,proof.filter(j=>j.name!=='Browser lane (core)')),'MISSING');
 assert.equal(check({finalBrowser:'guide'},receipt,[...proof,{name:'Browser lane (webkit)',conclusion:'success',steps:[]}]),'MISSING');
 for(const name of ['CSS parity required','Visual parity required']){
  const s=proof[0].steps.find(s=>s.name===name);s.conclusion='success';assert.equal(check({finalBrowser:'guide'}),'MISSING');s.conclusion='skipped';
 }
});

function isolatedLifecycleProof(){
 const wf='admin-world-checks.yml',proof=withPlan(wf,currentAdminProof());
 proof[0].steps=proof[0].steps.filter(s=>s.name!=='Verify ongoing-world lifecycle without bootstrap');
 proof.find(j=>j.name==='scope').steps.push({name:'Ongoing-world runs in isolated job',conclusion:'success'});
 proof.push({name:'Isolated ongoing-world lifecycle (Node 22)',conclusion:'success',steps:[
  'Verify exact head','Discover test ownership before expensive checks','Install isolated pinned lifecycle Worker toolchain',
  'Verify ongoing-world lifecycle without bootstrap','Ongoing-world lane completed'].map(name=>({name,conclusion:'success'}))});
 return proof;
}
test('isolated lifecycle evidence rejects missing, duplicate, failed or unmarked execution',()=>{
 const wf='admin-world-checks.yml',proof=isolatedLifecycleProof(),lane=proof.at(-1),scope=proof.find(j=>j.name==='scope');
 const check=()=>evaluateRun(run(),proof,sha,wf,{requirePlan:true,requireOngoing:true}).state;
 assert.equal(check(),'PASS');
 assert.equal(evaluateRun(run(),proof,sha,wf,{requirePlan:true}).state,'PASS');
 for(const step of lane.steps){step.conclusion='skipped';assert.equal(check(),'MISSING',step.name);step.conclusion='success';}
 lane.conclusion='failure';assert.equal(check(),'MISSING');lane.conclusion='success';
 proof.push(JSON.parse(JSON.stringify(lane)));assert.equal(check(),'MISSING');proof.pop();
 proof[0].steps.push({name:'Verify ongoing-world lifecycle without bootstrap',conclusion:'success'});assert.equal(check(),'MISSING');proof[0].steps.pop();
 scope.steps.at(-1).conclusion='skipped';assert.equal(check(),'MISSING');scope.steps.at(-1).conclusion='success';
 proof.pop();assert.equal(check(),'MISSING');assert.equal(evaluateRun(run(),proof,sha,wf,{requirePlan:true}).state,'MISSING');
});
test('isolated lifecycle skip requires trusted exclusion and explicitly skipped install and execution',()=>{
 const wf='admin-world-checks.yml',proof=isolatedLifecycleProof(),lane=proof.at(-1),scope=proof.find(j=>j.name==='scope');
 const check=ongoingExcluded=>evaluateRun(run(),proof,sha,wf,{requirePlan:true,requireOngoing:true,ongoingExcluded});
 scope.steps.push({name:'Derive ongoing-world decision from trusted base',conclusion:'success'},{name:'Ongoing-world excluded by trusted dependency plan',conclusion:'success'});
 const execution=lane.steps.find(s=>s.name==='Verify ongoing-world lifecycle without bootstrap');
 const install=lane.steps.find(s=>s.name==='Install isolated pinned lifecycle Worker toolchain');
 execution.conclusion='skipped';assert.equal(check(true).state,'MISSING');
 install.conclusion='skipped';assert.equal(check(false).state,'MISSING');assert.equal(check(true).state,'PASS');assert.equal(check(true).ongoingExcluded,true);
 scope.steps.at(-1).conclusion='skipped';assert.equal(check(true).state,'MISSING');
 scope.steps.at(-1).conclusion='success';execution.conclusion='failure';assert.equal(check(true).state,'MISSING');
});
test('isolated lifecycle reuse-only execution cannot create independent FULL evidence',()=>{
 const wf='admin-world-checks.yml',proof=isolatedLifecycleProof();
 proof[0].steps.find(s=>s.name==='Execute smoke tests in actual local Worker runtime').conclusion='skipped';
 proof.at(-1).steps.find(s=>s.name==='Verify ongoing-world lifecycle without bootstrap').conclusion='skipped';
 assert.equal(evaluateRun(run(),proof,sha,wf,{requireOngoing:true,requirePlan:true}).state,'REUSED');
});

test('isolated lifecycle and backend omissions require independent trusted decisions and retained integration',()=>{
 const wf='admin-world-checks.yml',proof=isolatedLifecycleProof(),foundation=proof[0],lane=proof.at(-1),scope=proof.find(j=>j.name==='scope');
 const add=(job,name,conclusion='success')=>job.steps.push({name,conclusion});
 for(const name of ['Derive ongoing-world decision from trusted base','Ongoing-world excluded by trusted dependency plan','Backend foundation excluded by trusted dependency plan'])add(scope,name);
 for(const name of ['Check current Admin and public JavaScript syntax before expensive tests','Verify CI optimization safety contracts before dependency installation'])add(foundation,name);
 add(foundation,'Install pinned Worker toolchain without remote credentials','skipped');
 for(const name of ['Test password and world contracts (no remote services)','Verify D1-compatible SQLite migration locally','Typecheck backend with pinned TypeScript','Audit backend imports and cycles (read-only BE-01)','Execute smoke tests in actual local Worker runtime'])foundation.steps.find(s=>s.name===name).conclusion='skipped';
 for(const name of ['Install isolated pinned lifecycle Worker toolchain','Verify ongoing-world lifecycle without bootstrap'])lane.steps.find(s=>s.name===name).conclusion='skipped';
 const check=(backendExcluded=true,ongoingExcluded=true)=>evaluateRun(run(),proof,sha,wf,{requireOngoing:true,requirePlan:true,backendExcluded,ongoingExcluded});
 assert.equal(check().state,'PASS');assert.equal(check().backendExcluded,true);assert.equal(check().ongoingExcluded,true);
 assert.notEqual(check(false).state,'PASS');assert.notEqual(check(true,false).state,'PASS');
 for(const name of ['Final local operator persistence, restart and browser lifecycle','Account UI (chromium)','Account UI (webkit)','Admin access UI (chromium)','Admin access UI (webkit)']){
  const job=proof.find(j=>j.name===name);job.conclusion='skipped';assert.notEqual(check().state,'PASS',name);job.conclusion='success';
 }
 assert.notEqual(evaluateRun(run(),proof,sha,wf,{requireOngoing:true,requirePlan:true}).state,'PASS');
});

test('Ready transition recovers fully executed exact-head Admin evidence even when trusted plan permits exclusions',async()=>{
 const {observe}=await import('../tools/ci-full-evidence.cjs');
 const baseSha='b'.repeat(40),prNumber=847,association=[{number:prNumber,head:{sha},base:{sha:baseSha}}];
 const wf='admin-world-checks.yml';
 const completed=withPlan(wf,currentAdminProof());
 const reused=JSON.parse(JSON.stringify(completed));
 for(const [name,marker,execution] of requirements[wf]){
  const job=reused.find(j=>j.name===name);
  const step=job.steps.find(s=>s.name===(execution||marker));step.conclusion='skipped';
 }
 const scope=reused.find(j=>j.name==='scope');
 scope.steps.push({name:'Reuse completed exact-head FULL evidence',conclusion:'success'});
 const old=run({id:10,pull_requests:association}),ready=run({id:20,pull_requests:association});
 const options={prNumber,baseSha,requireOngoing:true,requirePlan:true,ongoingExcluded:true,backendExcluded:true};
 assert.equal(evaluateRun(old,completed,sha,wf,options).state,'PASS');
 assert.notEqual(evaluateRun(ready,reused,sha,wf,options).state,'PASS');
 const wfs=Object.keys(requirements);
 const github={rest:{actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs'}},paginate:async(method,o)=>{
  if(method==='runs')return o.workflow_id===wf?[ready,old]:[run({id:wfs.indexOf(o.workflow_id)+1,pull_requests:association})];
  if(o.run_id===20)return reused;if(o.run_id===10)return completed;
  const other=wfs[o.run_id-1];return withPlan(other,jobs(other));
 }};
 const args={github,owner:'owner',repo:'repo',sha,prNumber,baseSha,ongoingExcluded:true,backendExcluded:true};
 let rows=await observe(args);
 assert.equal(rows.find(r=>r.workflow===wf).run,10);assert.ok(rows.every(r=>r.state==='PASS'));
 ready.conclusion='failure';rows=await observe(args);assert.equal(rows.find(r=>r.workflow===wf).state,'FAIL');
 ready.conclusion='cancelled';rows=await observe(args);assert.equal(rows.find(r=>r.workflow===wf).state,'CANCELLED');
 ready.conclusion='success';old.pull_requests=[{number:prNumber,head:{sha},base:{sha:'c'.repeat(40)}}];
 rows=await observe(args);assert.equal(rows.find(r=>r.workflow===wf).state,'MISSING');
 old.pull_requests=association;
 const foundation=completed.find(j=>j.name==='Admin foundation contracts (Node 22)');
 foundation.steps.find(s=>s.name==='Verify ongoing-world lifecycle without bootstrap').conclusion='skipped';
 rows=await observe(args);assert.notEqual(rows.find(r=>r.workflow===wf).state,'PASS');
});

test('Admin scoped reuse requires current exact trusted plan and independent executed receipts',async()=>{
 const {findReusable,observe}=await import('../tools/ci-full-evidence.cjs');
 const wf='admin-world-checks.yml',baseSha='b'.repeat(40),prNumber=857,association=[{number:prNumber,head:{sha},base:{sha:baseSha}}];
 const proof=isolatedLifecycleProof(),foundation=proof[0],lane=proof.at(-1),scope=proof.find(j=>j.name==='scope');
 const add=(job,name,conclusion='success')=>job.steps.push({name,conclusion});
 for(const name of ['Derive ongoing-world decision from trusted base','Ongoing-world excluded by trusted dependency plan','Backend foundation excluded by trusted dependency plan'])add(scope,name);
 for(const name of ['Check current Admin and public JavaScript syntax before expensive tests','Verify CI optimization safety contracts before dependency installation'])add(foundation,name);
 add(foundation,'Install pinned Worker toolchain without remote credentials','skipped');
 for(const name of ['Test password and world contracts (no remote services)','Verify D1-compatible SQLite migration locally','Typecheck backend with pinned TypeScript','Audit backend imports and cycles (read-only BE-01)','Execute smoke tests in actual local Worker runtime'])foundation.steps.find(s=>s.name===name).conclusion='skipped';
 for(const name of ['Install isolated pinned lifecycle Worker toolchain','Verify ongoing-world lifecycle without bootstrap'])lane.steps.find(s=>s.name===name).conclusion='skipped';
 const old=run({id:10,pull_requests:association}),ready=run({id:20,pull_requests:association});
 const reused=JSON.parse(JSON.stringify(proof));
 reused[0].steps.find(s=>s.name==='Verify CI optimization safety contracts before dependency installation').conclusion='skipped';
 reused.find(j=>j.name==='scope').steps.push({name:'Reuse completed exact-head FULL evidence',conclusion:'success'});
 let runs=[old];
 const github={rest:{actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs'}},paginate:async(method,o)=>{
  if(method==='runs')return o.workflow_id===wf?runs:[];
  return o.run_id===20?reused:proof;
 }};
 const decision={base:baseSha,head:sha,ongoing:'skip',backend:'skip'};
 const args={github,owner:'owner',repo:'repo',sha,workflow:wf,currentRun:30,prNumber,baseSha,decision};
 assert.equal(await findReusable(args),10);
 for(const invalid of [null,{...decision,base:'c'.repeat(40)},{...decision,head:'c'.repeat(40)},{...decision,ongoing:'run'},{...decision,backend:'run'},{...decision,backend:'invalid'}])
  assert.equal(await findReusable({...args,decision:invalid}),null);
 assert.equal(await findReusable({...args,prNumber:858}),null);
 assert.equal(await findReusable({...args,baseSha:undefined}),null);
 assert.equal(await findReusable({...args,currentRun:10}),null);
 for(const name of ['Ongoing-world excluded by trusted dependency plan','Backend foundation excluded by trusted dependency plan']){
  const step=scope.steps.find(s=>s.name===name);step.conclusion='skipped';
  assert.equal(await findReusable(args),null);step.conclusion='success';
 }
 const retained=proof.find(j=>j.name==='Admin access UI (webkit)');
 retained.conclusion='failure';assert.equal(await findReusable(args),null);retained.conclusion='success';
 runs=[ready,old];assert.equal(await findReusable(args),10);
 const rows=await observe({...args,ongoingExcluded:true,backendExcluded:true});
 assert.equal(rows.find(row=>row.workflow===wf).run,10);
 runs=[ready];assert.equal(await findReusable(args),null);
 runs=[ready,old];
 for(const conclusion of ['failure','cancelled']){ready.conclusion=conclusion;assert.equal(await findReusable(args),null);}
 ready.conclusion=null;ready.status='in_progress';assert.equal(await findReusable(args),null);
});
test('Admin reuse passes only independently validated trusted plan outputs',()=>{
 const source=readFileSync('docs/ci/legacy-workflow-fixtures/admin-world-checks.yml.txt','utf8');
 assert.match(source,/TRUSTED_ONGOING: \$\{\{ steps\.active\.outputs\.ongoing \}\}/);
 assert.match(source,/TRUSTED_BACKEND: \$\{\{ steps\.active\.outputs\.backend \}\}/);
 assert.match(source,/ongoing:process\.env\.TRUSTED_ONGOING,backend:process\.env\.TRUSTED_BACKEND/);
 assert.ok(source.indexOf('id: active')<source.indexOf('id: reuse'));
});

test('ME-01 runs one complete outcome-independent suite and retains physical goal verification',()=>{
 const scripts=JSON.parse(readFileSync('match-engine/package.json','utf8')).scripts;
 assert.equal(scripts['test:locomotion'],undefined);
 assert.doesNotMatch(scripts.test,/--test-(skip|name)-pattern/);
 assert.match(scripts.test,/tests\/basic-match-referee-b05\.test\.mjs/);
 assert.match(scripts.test,/tests\/small-sided-lab\.test\.mjs/);
 const source=readFileSync('match-engine/tests/small-sided-lab.test.mjs','utf8');
 assert.doesNotMatch(source,/must independently observe an actual full-ball goal/);
 assert.match(source,/assert\.equal\(results\.length,8\)/);
 assert.match(source,/must independently observe a real touchline exit/);
 assert.match(source,/assert\.equal\(a\.provisionalScore\.home\+a\.provisionalScore\.away,boundary\.goal\?1:0\)/);
 assert.match(source,/ME_628_UME06_OUTCOMES/);
 assert.match(source,/assert\.deepEqual\(kinds,\['corner','goal-kick','kickoff','throw-in'\]\)/,'the real 11v11 must take a kickoff after a physical goal');
 assert.match(scripts.test,/tests\/basic-match-clock-score-b06\.test\.mjs/);
 const goals=readFileSync('match-engine/tests/basic-match-clock-score-b06.test.mjs','utf8');
 assert.match(goals,/UME-06D4A opposite physical goal belongs to correct reversed team on original Rapier flight and independent ledger/);
 const workflow=readFileSync('docs/ci/legacy-workflow-fixtures/match-engine-01.yml.txt','utf8');
 assert.match(workflow,/- name: Focused core and route security tests\n        run: npm --prefix match-engine test/);
 assert.doesNotMatch(workflow,/engine_scope|test:locomotion|continue-on-error|test-skip-pattern/);
});
test('ME-01 exact-head gate requires every full step and rejects retired scoped-only evidence',async()=>{
 const {engineEvidence}=await import('../tools/ci-full-evidence.cjs');
 const base='b'.repeat(40);
 const exact=run({pull_requests:[{number:914,head:{sha},base:{sha:base}}]});
 const steps=['Verify exact PR HEAD','Install pinned physics candidate','Focused core and route security tests',
 'Existing routing/preview regressions','Browser viewport fit (Chrome, Advanced settings open and closed)',
 'Five Action LABs clean-stack Chrome interaction','Measured local CPU / memory sample'].map(name=>({name,conclusion:'success'}));
 const github={rest:{actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs'}},paginate:async method=>method==='runs'?[exact]:[{name:'match-engine',conclusion:'success',steps}]};
 const check=()=>engineEvidence({github,owner:'owner',repo:'repo',sha,prNumber:914,baseSha:base});
 assert.equal((await check()).state,'PASS');
 for(const step of steps){
  step.conclusion='skipped';assert.equal((await check()).state,'MISSING');step.conclusion='success';
 }
 const legacy={name:'Locomotion core tests (integrated goal deferred #900)',conclusion:'success'};
 steps.push(legacy);
 steps.find(s=>s.name==='Focused core and route security tests').conclusion='skipped';
 assert.equal((await check()).state,'MISSING');
 steps.find(s=>s.name==='Focused core and route security tests').conclusion='success';
 assert.equal((await check()).state,'MISSING');
 legacy.conclusion='skipped';
 assert.equal((await check()).state,'PASS');
});

test('live gate recovers SHA-index omissions via bounded unfiltered repository listing, not inferred green',async()=>{
 const {observe}=await import('../tools/ci-full-evidence.cjs');
 const baseSha='b'.repeat(40),prNumber=914,headRef='feat/893-shared-carry-movement-intent';
 const association=[{number:prNumber,base:{ref:'main',sha:baseSha},head:{ref:headRef,sha}}];
 const wfs=[...Object.keys(requirements),'match-engine-01.yml'];
 const exact=wfs.map((wf,i)=>run({id:i+10,path:'.github/workflows/'+wf,head_branch:headRef,
  repository:{full_name:'owner/repo'},head_repository:{full_name:'owner/repo'},pull_requests:association}));
 const site=exact[0];
 const wrong=[
  {...site,id:99,head_sha:'c'.repeat(40)},
  {...site,id:98,event:'push'},
  {...site,id:97,repository:{full_name:'foreign/repo'}},
  {...site,id:96,head_repository:{full_name:'foreign/repo'}},
  {...site,id:95,head_branch:'wrong'},
  {...site,id:94,pull_requests:[{...association[0],number:999}]},
  {...site,id:93,pull_requests:[{...association[0],base:{ref:'main',sha:'c'.repeat(40)}}]},
  {...site,id:92,path:'.github/workflows/other.yml'},
  {...site,id:91,run_attempt:0}
 ];
 const engineSteps=['Verify exact PR HEAD','Install pinned physics candidate','Focused core and route security tests',
  'Existing routing/preview regressions','Browser viewport fit (Chrome, Advanced settings open and closed)',
  'Five Action LABs clean-stack Chrome interaction','Measured local CPU / memory sample'];
 const proof=Object.fromEntries(wfs.map((wf,i)=>[i+10,wf==='match-engine-01.yml'?
  [{name:'match-engine',conclusion:'success',steps:engineSteps.map(name=>({name,conclusion:'success'}))}]:
  withPlan(wf,wf==='admin-world-checks.yml'?currentAdminProof():jobs(wf))]));
 let pages=[],records=[...wrong,...exact],indexed=[],jobIds=[],directOverride=null,fullWindow=false;
 const github={rest:{actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs',listWorkflowRunsForRepo:async opts=>{
  assert.deepEqual(Object.keys(opts).sort(),['owner','page','per_page','repo']);pages.push(opts.page);
  return {data:{workflow_runs:opts.page===1||fullWindow?Array.from({length:100},(_,i)=>({...wrong[0],id:1000+i})):records}};
 },getWorkflowRun:async ({run_id})=>({data:directOverride?.id===run_id?directOverride:records.find(r=>r.id===run_id)??indexed.find(r=>r.id===run_id)})}},paginate:async(method,o)=>{if(method==='runs')return indexed.filter(r=>r.path==='.github/workflows/'+o.workflow_id);
  jobIds.push(o.run_id);return proof[o.run_id]??proof[10];}};
 const args={github,owner:'owner',repo:'repo',sha,baseSha,prNumber,headRef,files:[{filename:'match-engine/src/core.mjs'}]};
 let rows=await observe(args);
 assert.deepEqual(rows.map(r=>r.state),['PASS','PASS','PASS','PASS']);
 assert.deepEqual(pages,[1,2]);assert.deepEqual(jobIds,[10,11,12,13]);
 assert.ok(rows.every(r=>r.discovery==='recent-repository'));
 // Newest exact failure/pending blocks older successful evidence.
 records=[{...site,id:100,conclusion:'failure'},...records];
 rows=await observe(args);assert.equal(rows[0].state,'FAIL');assert.equal(rows[0].run,100);
 records[0]={...records[0],status:'in_progress',conclusion:null};
 rows=await observe(args);assert.equal(rows[0].state,'PENDING');
 records=[...wrong];rows=await observe(args);assert.ok(rows.every(r=>r.state==='MISSING'));
 // Partial indexing must not hide a newer pending/failed run.
 indexed=exact;records=[...exact,{...site,id:100,conclusion:'failure'}];pages=[];
 rows=await observe(args);assert.equal(rows[0].state,'FAIL');assert.equal(rows[0].run,100);assert.deepEqual(pages,[1,2]);
 records.at(-1).status='in_progress';records.at(-1).conclusion=null;
 rows=await observe(args);assert.equal(rows[0].state,'PENDING');
 records=exact;rows=await observe(args);assert.ok(rows.every(r=>r.state==='PASS'));assert.ok(rows.every(r=>r.discovery==='sha-index+recent-repository'));
 directOverride={...site,run_attempt:2,status:'in_progress',conclusion:null};
 rows=await observe(args);assert.equal(rows[0].state,'MISSING');assert.equal(rows[0].discovery,'direct-run-mismatch');directOverride=null;
 records=[...exact,{...site,conclusion:'failure'}];rows=await observe(args);assert.equal(rows[0].state,'MISSING');
 assert.equal(rows[0].discovery,'conflicting-run-listings');
 records=exact;fullWindow=true;pages=[];rows=await observe(args);assert.ok(rows.every(r=>r.state==='MISSING'));
 assert.deepEqual(pages,[1,2,3]);fullWindow=false;
 // Missing required execution remains MISSING even with correct run metadata.
 indexed=[];records=exact;proof[13][0].steps.at(-1).conclusion='skipped';
 rows=await observe(args);assert.equal(rows[3].state,'MISSING');
});
test('all-undiscovered evidence has a separate bounded deadline, never PASS',async()=>{
 await assert.rejects(verify({...fake({missing:true}),maxWaitMs:100,discoveryWaitMs:2}),/BLOCKED: no exact workflow runs discovered/);
});

test('gate retries a transient read and reobserves all required evidence',async()=>{
 const args=fake(),original=args.github.paginate;
 let failures=0;const messages=[];
 args.maxWaitMs=10;args.core.info=message=>messages.push(JSON.parse(message));
 args.github.paginate=async(method,opts)=>{
  if(method==='runs'&&opts.workflow_id==='int24-browser-qa.yml'&&failures++===0)throw Object.assign(Error('Server Error'),{status:500});
  return original(method,opts);
 };
 const rows=await verify(args);
 assert.equal(rows.length,3);assert.ok(rows.every(r=>r.state==='PASS'));
 assert.equal(messages.filter(m=>m.state==='UNAVAILABLE').length,1);
});
test('gate fails closed after four consecutive transient evidence errors',async()=>{
 const args=fake();let calls=0;args.maxWaitMs=100;
 args.github.paginate=async()=>{calls++;throw Object.assign(Error('unavailable'),{status:503});};
 await assert.rejects(verify(args),/BLOCKED: GitHub evidence API unavailable/);
 assert.equal(calls,4);
});
test('gate does not retry authentication or authorization errors',async()=>{
 for(const status of [401,403,404,422]){
  const args=fake();let calls=0;
  args.github.paginate=async()=>{calls++;throw Object.assign(Error('denied'),{status});};
  await assert.rejects(verify(args),/denied/);assert.equal(calls,1);
 }
});
test('transient evidence errors cannot extend the overall observation deadline',async()=>{
 const args=fake();let calls=0;args.maxWaitMs=1;
 args.github.paginate=async()=>{calls++;throw Object.assign(Error('reset'),{code:'ECONNRESET'});};
 await assert.rejects(verify(args),/BLOCKED: GitHub evidence API unavailable/);
 assert.equal(calls,2);
});
test('gate revalidates the live HEAD after transient failure, never accepts stale evidence',async()=>{
 const args=fake({stale:true});
 args.github.paginate=async()=>{throw Error('Server Error');};
 await assert.rejects(verify(args),/stale HEAD/);
});
test('gate cannot infer green from transient failure followed by absent evidence',async()=>{
 const args=fake({missing:true}),original=args.github.paginate;let calls=0;
 args.github.paginate=async(method,opts)=>{
  if(calls++===0)throw Object.assign(Error('timeout'),{code:'ETIMEDOUT'});
  return original(method,opts);
 };
 await assert.rejects(verify(args),/BLOCKED.*PENDING/);
});

test('completed Browser core metadata is repaired only by an exact direct job read',async()=>{
 const wf='int24-browser-qa.yml',base='b'.repeat(40),exact=run({id:42,pull_requests:[{number:1,base:{sha:base},head:{sha}}]});
 const proof=withPlan(wf,jobs(wf));
 proof[0].steps.push({name:'Verify browser lane results',conclusion:'success'});
 proof.find(j=>j.name==='scope').steps.push({name:'Select browser lanes',conclusion:'success'},...['CSS parity required','Visual parity required'].map(name=>({name,conclusion:'skipped'})));
 const exec='Run loopback preview and browser checks';
 const known={name:'Assert exact PR checkout',number:4,status:'completed',conclusion:'success'};
 const coreJob={id:99,run_id:42,run_attempt:1,head_sha:sha,name:'Browser lane (core)',status:'completed',conclusion:'success',steps:[known]};
 proof.push(coreJob,...['responsive','webkit'].map(lane=>({name:'Browser lane ('+lane+')',conclusion:'success',steps:[{name:exec,conclusion:'success'}]})));
 const full={...coreJob,steps:[known,{name:exec,number:8,status:'completed',conclusion:'success'}]};
 let direct=full,calls=0;
 const github={rest:{actions:{listWorkflowRuns:'runs',listJobsForWorkflowRun:'jobs',getJobForWorkflowRun:async ({job_id})=>{assert.equal(job_id,99);calls++;return {data:direct}}}},paginate:async(method,o)=>method==='runs'?(o.workflow_id===wf?[exact]:[]):proof};
 const {observe}=await import('../tools/ci-full-evidence.cjs');
 const read=async()=> (await observe({github,owner:'owner',repo:'repo',sha,prNumber:1,baseSha:base})).find(r=>r.workflow===wf);
 assert.equal(evaluateRun(exact,proof,sha,wf,{requirePlan:true}).state,'MISSING');
 assert.equal((await read()).state,'PASS');assert.equal(calls,1);
 for(const wrong of [{...full,head_sha:base},{...full,id:100},{...full,run_id:43},{...full,run_attempt:2},{...full,name:'other'},{...full,steps:[{...known,conclusion:'failure'},full.steps[1]]},{...full,steps:[full.steps[1]]},{...full,steps:[known,{...full.steps[1],conclusion:'skipped'}]},{...full,steps:[known,{...full.steps[1],status:'in_progress'}]},{...full,steps:[known,full.steps[1],full.steps[1]]}]){
  direct=wrong;const row=await read();assert.equal(row.state,'MISSING');assert.equal(row.completedEvidenceMissing,true);
 }
 direct=full;coreJob.steps.push({...full.steps[1],conclusion:'skipped'});const before=calls;
 assert.equal((await read()).state,'MISSING');assert.equal(calls,before,'never repair an explicit skip');
});
test('completed missing metadata is bounded per exact run and attempt',async()=>{
 const args=fake(),original=args.github.paginate;let calls=0;
 args.maxWaitMs=100;args.completedEvidenceWaitMs=2;
 args.github.paginate=async(method,opts)=>{if(method==='jobs'&&opts.run_id===2){calls++;return []}return original(method,opts)};
 await assert.rejects(verify(args),/BLOCKED: completed workflow missing mandatory execution metadata/);assert.equal(calls,3);
});
test('completed missing metadata can recover during grace, and genuinely pending runs keep waiting',async()=>{
 const args=fake(),original=args.github.paginate;let calls=0;
 args.maxWaitMs=100;args.completedEvidenceWaitMs=2;
 args.github.paginate=async(method,opts)=>method==='jobs'&&opts.run_id===2&&calls++===0?[]:original(method,opts);
 assert.ok((await verify(args)).every(r=>r.state==='PASS'));
 const pending=fake(),read=pending.github.paginate;let polls=0;
 pending.maxWaitMs=100;pending.completedEvidenceWaitMs=1;
 pending.github.paginate=async(method,opts)=>method==='runs'&&opts.workflow_id==='int24-browser-qa.yml'&&polls++<4?[run({id:2,status:'in_progress',conclusion:null})]:read(method,opts);
 assert.ok((await verify(pending)).every(r=>r.state==='PASS'));
});
