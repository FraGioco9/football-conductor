import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 assertLocalIsolation,
 buildBackendDependencyGraph,
 checkEnvironment,
 classifyFailureCause,
 evaluateSelfCorrectionLoop,
 executeStep,
 formatHandoffSnippet,
 loadOwnershipManifest,
 parseCliArgs,
 redactSecrets,
 runBackendCheck,
 selectBackendValidation
} from '../tools/backend-check.mjs';

const ROOT=resolve(fileURLToPath(new URL('../',import.meta.url)));

test('Scenario 1: modifying a backend endpoint selects targeted API contract and runtime tests',async()=>{
 const manifest=loadOwnershipManifest(ROOT);
 const graph=await buildBackendDependencyGraph(ROOT);

 const coeffPlan=selectBackendValidation({
  mode:'affected',
  changedEntries:[{path:'backend/src/http-public-coefficients.ts',status:'M',oldPath:null,sources:['unstaged']}],
  manifest,
  graph
 });
 assert.equal(coeffPlan.conservativeFallback,false);
 assert.equal(coeffPlan.checks.typecheck,true);
 assert.equal(coeffPlan.checks.importGraph,true);
 assert.ok(coeffPlan.checks.contracts.includes('backend/tests/public-coefficients-http.test.ts'));
 assert.ok(coeffPlan.checks.runtimes.includes('backend/tests/http-public-runtime.test.ts'));
 assert.ok(coeffPlan.checks.runtimes.includes('backend/tests/worker-runtime.test.ts'));
 assert.ok(coeffPlan.checks.runtimes.length<10,'Endpoint edit should select targeted API tests, not all 104 runtimes');

 const inventoryPlan=selectBackendValidation({
  mode:'affected',
  changedEntries:[{path:'backend/src/api-route-inventory.mjs',status:'M',oldPath:null,sources:['unstaged']}],
  manifest,
  graph
 });
 assert.ok(inventoryPlan.checks.contracts.includes('backend/tests/api-route-inventory-alignment.test.ts'));
 assert.ok(inventoryPlan.checks.runtimes.includes('backend/tests/http-public-runtime.test.ts'));
 assert.ok(inventoryPlan.checks.runtimes.includes('backend/tests/auth-boundaries-runtime.test.ts'));
});

test('Scenario 2: TypeScript type error in isolated fixture is caught as FAIL with application cause',()=>{
 const tscBin=join(ROOT,'backend','node_modules','typescript','bin','tsc');
 if(existsSync(tscBin)){
  const dir=mkdtempSync(join(tmpdir(),'fc-ts-error-'));
  try{
   writeFileSync(join(dir,'tsconfig.json'),JSON.stringify({compilerOptions:{strict:true,noEmit:true,target:'ES2022',module:'NodeNext',moduleResolution:'NodeNext'}},null,2));
   writeFileSync(join(dir,'broken.ts'),'export const value: number = "not-a-number";\n');
   const step=executeStep({
    name:'typecheck-negative-fixture',
    cmd:process.execPath,
    args:[tscBin,'--noEmit','-p',join(dir,'tsconfig.json')],
    cwd:dir,
    expectTests:false,
    repro:'tsc --noEmit'
   });
   assert.equal(step.status,'FAIL');
   assert.equal(step.cause,'application');
   assert.notEqual(step.exitCode,0);
   assert.ok(step.errorLines.some(l=>/TS2322/.test(l)),'Expected TS2322 diagnostic');
  }finally{
   rmSync(dir,{recursive:true,force:true});
  }
 }else{
  // Site-only CI jobs run without backend/node_modules; verify TS2322 diagnostic classification
  // directly here while backend/tests/api-route-inventory-alignment.test.ts runs real tsc in backend CI.
  const step=executeStep({
   name:'typecheck-diagnostic-fixture',
   cmd:process.execPath,
   args:['-e','console.error("broken.ts(1,14): error TS2322: Type \'string\' is not assignable to type \'number\'."); process.exit(2);'],
   cwd:ROOT,
   expectTests:false,
   repro:'tsc --noEmit'
  });
  assert.equal(step.status,'FAIL');
  assert.equal(step.cause,'application');
  assert.equal(step.exitCode,2);
  assert.ok(step.errorLines.some(l=>/TS2322/.test(l)));
 }
});

test('Scenario 12: detects non-deterministic output divergence vs deterministic seeded replay',()=>{
 let counter=0;
 const nondeterministic=()=>({value:++counter});
 const a=nondeterministic(),b=nondeterministic();
 assert.notDeepEqual(a,b,'Non-deterministic function produces divergent runs');

 const seededRun=seed=>{
  let s=(seed>>>0)||1;
  s=(s+0x6D2B79F5)>>>0;
  return {seed,value:Math.imul(s^(s>>>15),1|s)>>>0};
 };
 assert.deepEqual(seededRun(4242),seededRun(4242));
 const parsed=parseCliArgs(['--repro','backend/tests/backend-invariants-property.test.ts','--seed','4242']);
 assert.equal(parsed.seed,'4242');
 assert.equal(parsed.suite,'backend/tests/backend-invariants-property.test.ts');
});

test('Scenario 13: unknown paths, critical shared files, and missing Git base trigger conservative fallback',async()=>{
 const manifest=loadOwnershipManifest(ROOT);
 const graph=await buildBackendDependencyGraph(ROOT);

 const unknownPlan=selectBackendValidation({
  mode:'affected',
  changedEntries:[{path:'unknown/new-area.bin',status:'A',oldPath:null,sources:['untracked']}],
  manifest,
  graph
 });
 assert.equal(unknownPlan.conservativeFallback,true);
 assert.ok(unknownPlan.fallbackReasons.some(r=>r.startsWith('unknown-path:')));
 assert.ok(unknownPlan.checks.contracts.length>=50);
 assert.ok(unknownPlan.checks.runtimes.length>=90);

 const repoPlan=selectBackendValidation({
  mode:'affected',
  changedEntries:[{path:'backend/src/world-repository.ts',status:'M',oldPath:null,sources:['unstaged']}],
  manifest,
  graph
 });
 assert.equal(repoPlan.conservativeFallback,true);
 assert.equal(repoPlan.checks.integrity,true);
 assert.ok(repoPlan.checks.migrations.length>0);

 const noBasePlan=selectBackendValidation({
  mode:'affected',
  changedEntries:[],
  gitBase:{ok:false,baseRef:null,mergeBase:null,head:null,reason:'git-base-unavailable'},
  manifest,
  graph
 });
 assert.equal(noBasePlan.conservativeFallback,true);
 assert.ok(noBasePlan.fallbackReasons.some(r=>r.includes('git-base-unavailable')));
});

test('Scenario 14: incomplete environment fails preflight with UNKNOWN/environment and never produces false PASS',()=>{
 const emptyDir=mkdtempSync(join(tmpdir(),'fc-empty-env-'));
 try{
  mkdirSync(join(emptyDir,'backend'),{recursive:true});
  const preflight=checkEnvironment({
   plan:{checks:{typecheck:true,importGraph:true,runtimes:['backend/tests/d1-integration.test.ts'],migrations:[]}},
   root:emptyDir,
   nodeVersion:'v20.11.0'
  });
  assert.equal(preflight.ok,false);
  assert.ok(preflight.issues.some(i=>i.tool==='node'));
  assert.ok(preflight.issues.some(i=>i.tool==='backend/node_modules'));
  assert.ok(preflight.issues.some(i=>i.tool==='typescript'));
  assert.ok(preflight.issues.some(i=>i.tool==='vitest'));
 }finally{
  rmSync(emptyDir,{recursive:true,force:true});
 }
});

test('Scenario 15: timed-out, signalled, or zero-executed tests never produce a PASS',()=>{
 const timedOut=executeStep({
  name:'timeout-fixture',
  cmd:process.execPath,
  args:['-e','setTimeout(()=>{}, 5000)'],
  cwd:ROOT,
  expectTests:true,
  repro:'node -e "setTimeout(()=>{},5000)"'
 },{timeoutMs:80});
 assert.equal(timedOut.status,'UNKNOWN');
 assert.equal(timedOut.cause,'timeout');
 assert.notEqual(timedOut.exitCode,0);

 const signalled=executeStep({
  name:'signal-fixture',
  cmd:process.execPath,
  args:['-e','process.kill(process.pid, "SIGTERM")'],
  cwd:ROOT,
  expectTests:true,
  repro:'node -e "process.kill(process.pid, \'SIGTERM\')"'
 });
 assert.equal(signalled.status,'UNKNOWN');
 assert.equal(signalled.cause,'infrastructure');
 assert.notEqual(signalled.exitCode,0);

 const zeroTests=executeStep({
  name:'zero-tests-fixture',
  cmd:process.execPath,
  args:['-e','console.log("# tests 0\\n# pass 0\\n# fail 0")'],
  cwd:ROOT,
  expectTests:true,
  repro:'zero-tests'
 });
 assert.equal(zeroTests.status,'FAIL');
 assert.equal(zeroTests.cause,'configuration');
 assert.notEqual(zeroTests.exitCode,0);
});

test('Scenario 16: truncated output preserves full raw log recovery and redacts secrets',()=>{
 const noisy=executeStep({
  name:'noisy-output-fixture',
  cmd:process.execPath,
  args:['-e','for(let i=1;i<=80;i++)console.log("line-"+i+" Authorization: Bearer supersecret123");'],
  cwd:ROOT,
  expectTests:false,
  repro:'noisy-output'
 },{maxLines:15});
 assert.equal(noisy.status,'PASS');
 assert.equal(noisy.truncated,true);
 assert.ok(noisy.logPath,'Truncated output must persist full log path');
 const saved=readFileSync(noisy.logPath,'utf8');
 assert.ok(saved.includes('line-1'));
 assert.ok(saved.includes('line-80'));
 assert.equal(saved.includes('supersecret123'),false,'Secrets must be redacted from saved logs');
 const redacted=redactSecrets('Cookie: fc_player_local=abc123; CLOUDFLARE_API_TOKEN=xyz; CLOUDFLARE_PREVIEW_API_TOKEN=prev99; CHEAPESTIMAGEN_API_KEY=img77');
 assert.equal(redacted.includes('abc123'),false);
 assert.equal(redacted.includes('xyz'),false);
 assert.equal(redacted.includes('prev99'),false);
 assert.equal(redacted.includes('img77'),false);
 assert.ok(redacted.includes('[REDACTED]'));
 rmSync(noisy.logPath,{force:true});
});

test('Scenario 17: self-correction circuit breaker stops at 3rd identical failure while allowing distinct bugs',()=>{
 const first=evaluateSelfCorrectionLoop([{status:'FAIL',signature:'aaa111',cause:'assertion'}]);
 assert.equal(first.action,'DIAGNOSE_AND_FIX');
 assert.equal(first.blocked,false);

 const second=evaluateSelfCorrectionLoop([
  {status:'FAIL',signature:'aaa111',cause:'assertion'},
  {status:'FAIL',signature:'aaa111',cause:'assertion'}
 ]);
 assert.equal(second.action,'REEXAMINE_HYPOTHESES');
 assert.equal(second.blocked,false);

 const third=evaluateSelfCorrectionLoop([
  {status:'FAIL',signature:'aaa111',cause:'assertion'},
  {status:'FAIL',signature:'aaa111',cause:'assertion'},
  {status:'FAIL',signature:'aaa111',cause:'assertion'}
 ]);
 assert.equal(third.action,'STOP_AND_REPORT_BLOCKER');
 assert.equal(third.blocked,true);
 assert.equal(third.consecutiveIdentical,3);

 // Fixing multiple distinct bugs does NOT trip the identical-failure breaker
 const distinct=evaluateSelfCorrectionLoop([
  {status:'FAIL',signature:'bug-1',cause:'assertion'},
  {status:'FAIL',signature:'bug-2',cause:'application'},
  {status:'FAIL',signature:'bug-3',cause:'assertion'},
  {status:'FAIL',signature:'bug-4',cause:'assertion'}
 ]);
 assert.equal(distinct.action,'DIAGNOSE_AND_FIX');
 assert.equal(distinct.blocked,false);
 assert.equal(distinct.consecutiveIdentical,1);
 assert.equal(distinct.distinctSignatures,4);
});

test('Scenario 18: local isolation guard blocks remote D1 flags, preview pools, and remote wrangler.toml',async()=>{
 assert.equal(assertLocalIsolation({env:{},argv:['--remote']}).ok,false);
 assert.equal(assertLocalIsolation({env:{},argv:['--config','backend/wrangler.shared-dev.toml']}).ok,false);
 assert.equal(assertLocalIsolation({env:{FC_ADMIN_API_POOL:'dev-preview'},argv:[]}).ok,false);
 assert.equal(assertLocalIsolation({env:{FC_ADMIN_API_TARGET:'https://app.preview.footballconductor.com'},argv:[]}).ok,false);

 const dir=mkdtempSync(join(tmpdir(),'fc-remote-guard-'));
 try{
  const toml=join(dir,'wrangler.toml');
  writeFileSync(toml,'[[d1_databases]]\nremote = true\n');
  assert.equal(assertLocalIsolation({env:{},wranglerTomlPath:toml,argv:[]}).ok,false);
 }finally{
  rmSync(dir,{recursive:true,force:true});
 }

 const blocked=await runBackendCheck(['--plan','--remote']);
 assert.equal(blocked.status,'FAIL');
 assert.equal(blocked.certificationLevel,'BLOCKED_REMOTE_GUARD');
 assert.notEqual(blocked.exitCode,0);
});

test('Scenario 19: handoff snippet exposes profile, HEAD, failures, seed, and exact reproduction command for another agent',()=>{
 const snippet=formatHandoffSnippet({
  mode:'affected',
  certificationLevel:'LOCAL_AFFECTED',
  status:'FAIL',
  cause:'assertion',
  gitBase:{baseRef:'origin/main',head:'a15b48aceb0edfff4512065db01b1c3b0e5cc715'},
  steps:[
   {name:'typecheck',status:'PASS',cause:null},
   {
    name:'backend-contracts (1)',
    status:'FAIL',
    cause:'assertion',
    logPath:'/tmp/fc-backend-check/sample.log',
    details:{
     file:'backend/tests/backend-invariants-property.test.ts',
     line:180,
     seed:'20260707',
     reproduceCommand:'FC_PROPERTY_SEED=20260707 node --experimental-strip-types --test backend/tests/backend-invariants-property.test.ts'
    }
   }
  ]
 });
 assert.match(snippet,/Profile: affected \(LOCAL_AFFECTED\)/);
 assert.match(snippet,/Verified HEAD: a15b48aceb0edfff4512065db01b1c3b0e5cc715/);
 assert.match(snippet,/Seed: 20260707/);
 assert.match(snippet,/Reproduce: `FC_PROPERTY_SEED=20260707/);
 assert.match(snippet,/Diagnosis: assertion at backend\/tests\/backend-invariants-property\.test\.ts:180/);
});

test('Scenario 20: LOCAL QUICK and LOCAL FULL clearly distinguish themselves from GitHub Actions FULL certification',async()=>{
 const manifest=loadOwnershipManifest(ROOT);
 const fullPlan=selectBackendValidation({mode:'full',manifest});
 assert.equal(fullPlan.certificationLevel,'LOCAL_FULL_NOT_GITHUB_FULL');
 const quickPlan=selectBackendValidation({mode:'quick',changedEntries:[{path:'backend/src/payroll-plan.mjs',status:'M',oldPath:null,sources:['unstaged']}],manifest});
 assert.equal(quickPlan.certificationLevel,'LOCAL_QUICK_NOT_FULL');

 assert.equal(classifyFailureCause({status:'PASS',exitCode:0}),null);
 assert.equal(classifyFailureCause({status:'FAIL',exitCode:1,rawOutput:'AssertionError: expected 1'}),'assertion');
 assert.equal(classifyFailureCause({status:'UNKNOWN',exitCode:124,timedOut:true}),'timeout');
});
