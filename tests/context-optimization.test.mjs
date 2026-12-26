import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {PROFILES} from '../tools/dev-env.mjs';
import {
 extractDiagnostics,
 parseTestCounts,
 summarizeGhRun,
 summarizeRunResult
} from '../tools/compact-check.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=rel=>readFileSync(join(ROOT,rel),'utf8');

test('AGENTS.md defines dynamic context budget, progressive search, noise exclusions, and safe compaction',()=>{
 const agents=read('AGENTS.md');
 for(const level of ['`LIGHT`','`STANDARD`','`DEEP`']){
  assert.ok(agents.includes(level),`AGENTS.md missing context level ${level}`);
 }
 assert.match(agents,/expand autonomously/i,'Context budget must allow autonomous expansion');
 assert.match(agents,/no level may omit mandatory rules, authorizations, safety checks, or acceptance criteria/i);
 assert.match(agents,/Progressive search:/);
 assert.match(agents,/Contextual noise exclusions/);
 assert.match(agents,/inspect when directly required/i,'Noise exclusions must be contextual, not absolute');
 assert.match(agents,/Sessions & safe compaction:/);
 assert.match(agents,/never treat an AI summary as authoritative/i);
 assert.match(agents,/never add permanent checkpoint files/i);
 assert.match(agents,/Never treat truncated output as `PASS`/);
});

test('docs/local-environment.md and docs/ci/README.md document sessions, models, caching, metrics, and compact checks',()=>{
 const envDoc=read('docs/local-environment.md');
 const ciDoc=read('docs/ci/README.md');
 const claude=read('CLAUDE.md');

 // All 9 task types in model selection table
 for(const row of [
  'Documentation',
  'Small fixes',
  'Ordinary backend',
  'Complex backend',
  'Database & integrity',
  'Economy V2',
  'Match Engine',
  'CI diagnosis',
  'Frontend & QA'
 ]){
  assert.ok(envDoc.includes(`| ${row} |`),`docs/local-environment.md missing model profile row: ${row}`);
 }

 // Verified platform model guidance and guardrails
 assert.match(envDoc,/GPT-6\.2 Sol/);
 assert.match(envDoc,/GPT-6\.3 Astra/);
 assert.match(envDoc,/Gemini Helium/);
 assert.match(envDoc,/Gemini Neon/);
 assert.match(envDoc,/not empirical benchmarks/i);
 assert.match(envDoc,/New conversation != new environment/);
 assert.match(envDoc,/never switch models automatically/i);
 assert.match(envDoc,/Do not assume cached tokens map 1:1/i);
 assert.match(envDoc,/Never fabricate savings percentages/i);

 // Compaction preservation checklist items (Scenario F)
 for(const item of [
  'active issue and PR',
  'acceptance criteria',
  'explicit owner authorizations',
  'forbidden operations',
  'approved decisions',
  'HEAD SHA',
  'uncommitted edits',
  'exact-head CI evidence',
  'next concrete action'
 ]){
  assert.ok(envDoc.toLowerCase().includes(item.toLowerCase()),`Safe compaction missing item: ${item}`);
 }

 // Compact verification docs in docs/ci/README.md
 assert.match(ciDoc,/tools\/ci-discovery\.mjs --summary/);
 assert.match(ciDoc,/tools\/compact-check\.mjs/);
 assert.match(ciDoc,/Never treat truncated output as `PASS`/);

 // Claude-only adapter stays thin and mentions native cache/session commands
 assert.ok(claude.split(/\r?\n/).length<=40);
 assert.match(claude,/\/clear/);
 assert.match(claude,/\/compact/);
});

test('fc-dev-environment skill references only real tools/dev-env.mjs profiles',()=>{
 const skill=read('.agents/skills/fc-dev-environment/SKILL.md');
 const match=skill.match(/right profile \(([^)]+)\)/);
 assert.ok(match,'Expected profile list in fc-dev-environment/SKILL.md');
 const listed=match[1].replace(/`/g,'').split(',').map(s=>s.trim()).filter(Boolean);
 const valid=new Set(['auto',...Object.keys(PROFILES)]);
 for(const name of listed){
  assert.ok(valid.has(name),`Invalid dev-env profile in fc-dev-environment skill: ${name}`);
 }
});

test('tools/ci-discovery.mjs --summary returns compact valid JSON much smaller than default output',()=>{
 const full=spawnSync(process.execPath,[join(ROOT,'tools/ci-discovery.mjs')],{encoding:'utf8'});
 assert.equal(full.status,0,full.stderr);
 const compact=spawnSync(process.execPath,[join(ROOT,'tools/ci-discovery.mjs'),'--summary'],{encoding:'utf8'});
 assert.equal(compact.status,0,compact.stderr);
 const parsed=JSON.parse(compact.stdout);
 assert.equal(parsed.status,'PASS');
 assert.ok(Number.isInteger(parsed.total)&&parsed.total>0);
 assert.ok(parsed.owners&&typeof parsed.owners==='object');
 assert.ok(parsed.generalScope&&parsed.generalScope.site&&parsed.generalScope.runtime);
 assert.ok(compact.stdout.length*10<full.stdout.length,'--summary should shrink output by at least 10x');
});

test('compact-check parses test counts across node:test, vitest, and python unittest',()=>{
 const nodeSample=`
✔ ok test (1.2ms)
✖ bad test (2.1ms)
ℹ tests 5
ℹ suites 0
ℹ pass 3
ℹ fail 1
ℹ cancelled 0
ℹ skipped 1
`;
 assert.deepEqual(parseTestCounts(nodeSample),{runner:'node:test',executed:5,passed:3,failed:1,skipped:1});

 const vitestSample=' Tests  12 passed | 2 failed | 1 skipped (15)\n';
 assert.deepEqual(parseTestCounts(vitestSample),{runner:'vitest',executed:15,passed:12,failed:2,skipped:1});

 const pyPass='......\n----------------------------------------------------------------------\nRan 6 tests in 0.421s\n\nOK (skipped=1)\n';
 assert.deepEqual(parseTestCounts(pyPass),{runner:'unittest',executed:6,passed:5,failed:0,skipped:1});

 const pyFail='..FE\nRan 4 tests in 0.200s\n\nFAILED (failures=1, errors=1)\n';
 assert.deepEqual(parseTestCounts(pyFail),{runner:'unittest',executed:4,passed:2,failed:2,skipped:0});
});

test('compact-check distinguishes pass, test_failure, execution_error, and timeout without hiding failures',()=>{
 const pass=summarizeRunResult({
  commandLabel:'node --test ok.test.mjs',
  exitCode:0,
  rawOutput:'ℹ tests 2\nℹ pass 2\nℹ fail 0\nℹ skipped 0\n',
  durationMs:120
 });
 assert.equal(pass.status,'PASS');
 assert.equal(pass.kind,'pass');
 assert.equal(pass.exitCode,0);

 const testFail=summarizeRunResult({
  commandLabel:'node --test bad.test.mjs',
  exitCode:1,
  rawOutput:'✖ fails cleanly\nAssertionError [ERR_ASSERTION]: 1 !== 2\nℹ tests 2\nℹ pass 1\nℹ fail 1\nℹ skipped 0\n',
  durationMs:150,
  logPath:'/tmp/example.log'
 });
 assert.equal(testFail.status,'FAIL');
 assert.equal(testFail.kind,'test_failure');
 assert.equal(testFail.exitCode,1);
 assert.match(testFail.text,/Failed tests:/);
 assert.match(testFail.text,/AssertionError/);
 assert.match(testFail.text,/Full log \(\d+ lines, \d+ bytes\): \/tmp\/example\.log/);

 // Even if a tool exited 0 while reporting failed tests, never report PASS
 const lyingZero=summarizeRunResult({
  commandLabel:'buggy-runner',
  exitCode:0,
  rawOutput:'ℹ tests 2\nℹ pass 1\nℹ fail 1\nℹ skipped 0\n',
  durationMs:50
 });
 assert.equal(lyingZero.status,'FAIL');
 assert.notEqual(lyingZero.exitCode,0);

 // Non-zero exit without test counts is execution_error
 const execErr=summarizeRunResult({
  commandLabel:'node broken.mjs',
  exitCode:2,
  rawOutput:'SyntaxError: Unexpected token',
  durationMs:40
 });
 assert.equal(execErr.status,'FAIL');
 assert.equal(execErr.kind,'execution_error');
 assert.equal(execErr.exitCode,2);

 // Timeout must be UNKNOWN + non-zero exit
 const timeoutRes=summarizeRunResult({
  commandLabel:'node hang.mjs',
  exitCode:null,
  signal:'SIGTERM',
  timedOut:true,
  rawOutput:'partial output',
  durationMs:100
 });
 assert.equal(timeoutRes.status,'UNKNOWN');
 assert.equal(timeoutRes.kind,'execution_error');
 assert.notEqual(timeoutRes.exitCode,0);
 assert.match(timeoutRes.text,/timed_out=true/);
});

test('compact-check summarizes GitHub Actions runs truthfully across PASS, FAIL, PENDING, UNKNOWN',()=>{
 const pass=summarizeGhRun({
  databaseId:100,status:'completed',conclusion:'success',headSha:'a'.repeat(40),
  jobs:[{databaseId:1,name:'CI Result',status:'completed',conclusion:'success',steps:[]}]
 });
 assert.equal(pass.status,'PASS');
 assert.equal(pass.exitCode,0);

 const fail=summarizeGhRun({
  databaseId:101,status:'completed',conclusion:'failure',headSha:'b'.repeat(40),
  jobs:[
   {databaseId:10,name:'General source (1/4)',status:'completed',conclusion:'success',steps:[]},
   {databaseId:11,name:'General backend',status:'completed',conclusion:'failure',steps:[{name:'Run contracts',conclusion:'failure'}]}
  ]
 });
 assert.equal(fail.status,'FAIL');
 assert.equal(fail.exitCode,1);
 assert.match(fail.text,/General backend/);
 assert.match(fail.text,/Run contracts/);
 assert.match(fail.text,/gh run view 101 --job 11 --log-failed/);

 const pending=summarizeGhRun({
  databaseId:102,status:'in_progress',conclusion:null,headSha:'c'.repeat(40),
  jobs:[{databaseId:12,name:'General site',status:'in_progress',conclusion:null,steps:[]}]
 });
 assert.equal(pending.status,'PENDING');
 assert.equal(pending.exitCode,1);
});

test('compact-check CLI preserves exit codes, saves full logs on failure, and enforces timeouts',()=>{
 const temp=mkdtempSync(join(tmpdir(),'fc-compact-test-'));
 try{
  const okRun=spawnSync(process.execPath,[
   join(ROOT,'tools/compact-check.mjs'),'--',process.execPath,'-e','console.log("hello")'
  ],{encoding:'utf8'});
  assert.equal(okRun.status,0,okRun.stderr);
  assert.match(okRun.stdout,/STATUS: PASS \| kind=pass \| exit=0/);

  const logFile=join(temp,'fail.log');
  const failRun=spawnSync(process.execPath,[
   join(ROOT,'tools/compact-check.mjs'),'--log',logFile,'--',process.execPath,'-e','console.error("Error: boom"); process.exit(7);'
  ],{encoding:'utf8'});
  assert.equal(failRun.status,7,'Original non-zero exit code must be preserved');
  assert.match(failRun.stdout,/STATUS: FAIL \| kind=execution_error \| exit=7/);
  assert.equal(existsSync(logFile),true,'Full log file must be written on failure');
  assert.match(readFileSync(logFile,'utf8'),/Error: boom/);

  const timeoutRun=spawnSync(process.execPath,[
   join(ROOT,'tools/compact-check.mjs'),'--timeout-ms','150','--',process.execPath,'-e','setTimeout(()=>{}, 5000);'
  ],{encoding:'utf8'});
  assert.notEqual(timeoutRun.status,0,'Timed-out run must exit non-zero');
  assert.match(timeoutRun.stdout,/STATUS: UNKNOWN.*timed_out=true/);

  const diag=extractDiagnostics('line1\nWARNING: slow query\nError: broken\n');
  assert.equal(diag.errorLines.length,1);
  assert.equal(diag.warningLines.length,1);
 }finally{
  rmSync(temp,{recursive:true,force:true});
 }
});
