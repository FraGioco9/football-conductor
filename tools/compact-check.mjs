#!/usr/bin/env node
// Compact diagnostic wrapper for local verification and GitHub Actions run inspection.
// Preserves original exit codes, PASS/FAIL/PENDING/UNKNOWN statuses, test counts,
// failure diagnostics, execution-vs-test error distinction, and full raw log recovery.
import {mkdirSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ANSI_RE=/\x1B\[[0-9;]*[A-Za-z]/g;
const stripAnsi=text=>String(text||'').replace(ANSI_RE,'');

export function parseTestCounts(rawOutput){
 const text=stripAnsi(rawOutput);

 // Node built-in test runner (spec/tap/dot): `# tests N` or `ℹ tests N`
 const nodeTests=/^[#ℹ]\s+tests\s+(\d+)\s*$/m.exec(text);
 const nodePass=/^[#ℹ]\s+pass\s+(\d+)\s*$/m.exec(text);
 const nodeFail=/^[#ℹ]\s+fail\s+(\d+)\s*$/m.exec(text);
 const nodeSkip=/^[#ℹ]\s+skipped\s+(\d+)\s*$/m.exec(text);
 const nodeCancel=/^[#ℹ]\s+cancelled\s+(\d+)\s*$/m.exec(text);
 if(nodeTests&&(nodePass||nodeFail)){
  return {
   runner:'node:test',
   executed:Number(nodeTests[1]),
   passed:nodePass?Number(nodePass[1]):0,
   failed:(nodeFail?Number(nodeFail[1]):0)+(nodeCancel?Number(nodeCancel[1]):0),
   skipped:nodeSkip?Number(nodeSkip[1]):0
  };
 }

 // Vitest summary: `Tests  12 passed | 1 failed | 2 skipped (15)`
 const vitestLine=/^\s*Tests\s+(.+?)\((\d+)\)\s*$/m.exec(text);
 if(vitestLine){
  const body=vitestLine[1];
  const passed=Number(/(\d+)\s+passed/.exec(body)?.[1]||0);
  const failed=Number(/(\d+)\s+failed/.exec(body)?.[1]||0);
  const skipped=Number(/(\d+)\s+(?:skipped|todo)/.exec(body)?.[1]||0);
  return {runner:'vitest',executed:Number(vitestLine[2]),passed,failed,skipped};
 }

 // Python unittest: `Ran N tests in 0.123s` + `OK` / `FAILED (failures=1, errors=2, skipped=1)`
 const pyRan=/^Ran\s+(\d+)\s+tests?\s+in\s+/m.exec(text);
 if(pyRan){
  const executed=Number(pyRan[1]);
  const failedLine=/^FAILED\s*\(([^)]+)\)/m.exec(text);
  const okLine=/^OK(?:\s*\(([^)]+)\))?$/m.exec(text);
  if(failedLine){
   const details=failedLine[1];
   const failures=Number(/failures=(\d+)/.exec(details)?.[1]||0);
   const errors=Number(/errors=(\d+)/.exec(details)?.[1]||0);
   const skipped=Number(/skipped=(\d+)/.exec(details)?.[1]||0);
   const failed=failures+errors;
   return {runner:'unittest',executed,passed:Math.max(0,executed-failed-skipped),failed,skipped};
  }
  if(okLine){
   const skipped=Number(/skipped=(\d+)/.exec(okLine[1]||'')?.[1]||0);
   return {runner:'unittest',executed,passed:Math.max(0,executed-skipped),failed:0,skipped};
  }
 }

 return null;
}

export function extractDiagnostics(rawOutput,{maxLines=40}={}){
 const lines=stripAnsi(rawOutput).split(/\r?\n/);
 const failingTests=[];
 const errorLines=[];
 const warningLines=[];

 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  const trimmed=line.trim();
  if(!trimmed)continue;

  if(/^(?:✖|not ok \d+|FAIL\s+|FAIL:|ERROR:)/.test(trimmed)){
   failingTests.push(trimmed);
  }
  if(/\b(?:AssertionError|TypeError|ReferenceError|SyntaxError|Error:|ERR_[A-Z0-9_]+|FAILED|Traceback \(most recent call last\)|TS\d{4}:)/.test(trimmed)||/^(?:✖|not ok \d+|FAIL\s+|FAIL:|ERROR:)/.test(trimmed)){
   errorLines.push(trimmed);
  }else if(/\b(?:WARN(?:ING)?|DeprecationWarning)\b/i.test(trimmed)){
   warningLines.push(trimmed);
  }
 }

 const dedup=(arr,limit)=>[...new Set(arr)].slice(0,limit);
 return {
  totalLines:lines.length,
  failingTests:dedup(failingTests,Math.min(20,maxLines)),
  errorLines:dedup(errorLines,maxLines),
  warningLines:dedup(warningLines,10),
  tailLines:lines.filter(l=>l.trim()).slice(-Math.min(15,maxLines))
 };
}

export function summarizeRunResult({
 commandLabel,
 exitCode,
 signal=null,
 timedOut=false,
 spawnError=null,
 rawOutput='',
 durationMs=0,
 logPath=null,
 maxLines=40
}){
 const counts=parseTestCounts(rawOutput);
 const diag=extractDiagnostics(rawOutput,{maxLines});

 let status='FAIL';
 let kind='execution_error';
 let effectiveExitCode=Number.isInteger(exitCode)?exitCode:1;

 if(timedOut){
  status='UNKNOWN';
  kind='execution_error';
  effectiveExitCode=effectiveExitCode||124;
 }else if(spawnError||signal){
  status='UNKNOWN';
  kind='execution_error';
  effectiveExitCode=effectiveExitCode||1;
 }else if(effectiveExitCode===0&&(!counts||counts.failed===0)){
  status='PASS';
  kind='pass';
 }else if(counts&&counts.failed>0){
  status='FAIL';
  kind='test_failure';
  if(effectiveExitCode===0)effectiveExitCode=1;
 }else{
  status='FAIL';
  kind='execution_error';
  if(effectiveExitCode===0)effectiveExitCode=1;
 }

 const out=[];
 const parts=[
  `STATUS: ${status}`,
  `kind=${kind}`,
  `exit=${effectiveExitCode}`
 ];
 if(signal)parts.push(`signal=${signal}`);
 if(timedOut)parts.push('timed_out=true');
 parts.push(`duration=${(durationMs/1000).toFixed(2)}s`);
 if(counts){
  parts.push(`tests=${counts.executed} pass=${counts.passed} fail=${counts.failed} skip=${counts.skipped}`);
 }
 out.push(parts.join(' | '));
 out.push(`Command: ${commandLabel}`);

 if(spawnError){
  out.push(`Execution error: ${spawnError}`);
 }
 if(status!=='PASS'){
  if(diag.failingTests.length){
   out.push('Failed tests:');
   for(const item of diag.failingTests)out.push(`  - ${item}`);
  }
  const highlights=diag.errorLines.length?diag.errorLines:diag.tailLines;
  if(highlights.length){
   out.push('Diagnostics:');
   for(const line of highlights.slice(0,maxLines))out.push(`  ${line}`);
  }
 }else if(diag.warningLines.length){
  out.push(`Warnings (${diag.warningLines.length}):`);
  for(const line of diag.warningLines.slice(0,5))out.push(`  ${line}`);
 }

 if(logPath){
  out.push(`Full log (${diag.totalLines} lines, ${Buffer.byteLength(rawOutput,'utf8')} bytes): ${logPath}`);
 }

 return {
  status,
  kind,
  exitCode:effectiveExitCode,
  counts,
  diagnostics:diag,
  text:out.join('\n')
 };
}

export function summarizeGhRun(runJson){
 if(!runJson||typeof runJson!=='object'){
  return {status:'UNKNOWN',exitCode:1,text:'STATUS: UNKNOWN | kind=execution_error | Invalid GitHub Actions run payload'};
 }
 const rawStatus=String(runJson.status||'').toLowerCase();
 const rawConclusion=String(runJson.conclusion||'').toLowerCase();
 let status='UNKNOWN';
 if(rawStatus&&rawStatus!=='completed'){
  status='PENDING';
 }else if(rawConclusion==='success'){
  status='PASS';
 }else if(rawConclusion){
  status='FAIL';
 }

 const jobs=Array.isArray(runJson.jobs)?runJson.jobs:[];
 const passed=jobs.filter(j=>String(j.conclusion||'').toLowerCase()==='success').length;
 const skipped=jobs.filter(j=>String(j.conclusion||'').toLowerCase()==='skipped').length;
 const failedJobs=jobs.filter(j=>{
  const c=String(j.conclusion||'').toLowerCase();
  const s=String(j.status||'').toLowerCase();
  return (s==='completed'&&c&&c!=='success'&&c!=='skipped')||(s&&s!=='completed');
 });

 const lines=[
  `STATUS: ${status} | run=${runJson.databaseId??'unknown'} | head=${runJson.headSha??'unknown'} | jobs=${jobs.length} pass=${passed} fail=${failedJobs.length} skip=${skipped}`
 ];
 if(runJson.url)lines.push(`URL: ${runJson.url}`);
 if(failedJobs.length){
  lines.push('Non-passing jobs:');
  for(const job of failedJobs){
   const failedSteps=(Array.isArray(job.steps)?job.steps:[])
    .filter(s=>s.conclusion&&s.conclusion!=='success'&&s.conclusion!=='skipped')
    .map(s=>s.name);
   const stepSuffix=failedSteps.length?` [steps: ${failedSteps.join(', ')}]`:'';
   lines.push(`  - ${job.name} (${job.status}/${job.conclusion||'pending'})${stepSuffix}`);
   if(job.databaseId&&runJson.databaseId){
    lines.push(`    Inspect: gh run view ${runJson.databaseId} --job ${job.databaseId} --log-failed`);
   }
  }
 }
 const exitCode=status==='PASS'?0:1;
 return {status,exitCode,jobsTotal:jobs.length,passed,failed:failedJobs.length,skipped,text:lines.join('\n')};
}

function saveFullLog(rawOutput,explicitLogPath){
 if(explicitLogPath){
  writeFileSync(explicitLogPath,rawOutput,'utf8');
  return explicitLogPath;
 }
 const dir=join(tmpdir(),'fc-compact-check');
 mkdirSync(dir,{recursive:true});
 const stamp=`${Date.now()}-${process.pid}`;
 const path=join(dir,`run-${stamp}.log`);
 writeFileSync(path,rawOutput,'utf8');
 return path;
}

function parseCliArgs(argv){
 const opts={maxLines:40,logPath:null,timeoutMs:0,ghRun:null,command:[]};
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==='--'){
   opts.command=argv.slice(i+1);
   break;
  }
  if(arg==='--max-lines'){
   opts.maxLines=Math.max(5,Number(argv[++i])||40);
  }else if(arg==='--log'){
   opts.logPath=argv[++i]||null;
  }else if(arg==='--timeout-ms'){
   opts.timeoutMs=Math.max(0,Number(argv[++i])||0);
  }else if(arg==='--gh-run'){
   opts.ghRun=argv[++i]||null;
  }else if(arg==='--help'||arg==='-h'){
   opts.help=true;
  }else{
   opts.command=argv.slice(i);
   break;
  }
 }
 return opts;
}

function usage(){
 console.log([
  'Usage:',
  '  node tools/compact-check.mjs [--max-lines N] [--log <path>] [--timeout-ms N] -- <command> [args...]',
  '  node tools/compact-check.mjs --gh-run <run-id>'
 ].join('\n'));
}

const isMain=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(isMain){
 const opts=parseCliArgs(process.argv.slice(2));
 if(opts.help||(!opts.ghRun&&opts.command.length===0)){
  usage();
  process.exit(opts.help?0:2);
 }

 if(opts.ghRun){
  const res=spawnSync('gh',[
   'run','view',opts.ghRun,
   '--json','databaseId,status,conclusion,headSha,url,jobs'
  ],{encoding:'utf8'});
  if(res.error||res.status!==0){
   console.error(`STATUS: UNKNOWN | kind=execution_error | exit=${res.status??1}`);
   console.error(res.error?res.error.message:(res.stderr||res.stdout||'gh run view failed').trim());
   process.exit(res.status||1);
  }
  const summary=summarizeGhRun(JSON.parse(res.stdout));
  console.log(summary.text);
  process.exit(summary.exitCode);
 }

 const [cmd,...args]=opts.command;
 const started=Date.now();
 const result=spawnSync(cmd,args,{
  encoding:'utf8',
  maxBuffer:32*1024*1024,
  timeout:opts.timeoutMs||undefined
 });
 const durationMs=Date.now()-started;
 const rawOutput=[result.stdout||'',result.stderr||''].filter(Boolean).join('\n');
 const timedOut=Boolean(result.error&&result.error.code==='ETIMEDOUT');
 const spawnError=result.error&&!timedOut?result.error.message:null;
 const needsLog=Boolean(opts.logPath||result.status!==0||result.signal||timedOut||spawnError||rawOutput.split(/\r?\n/).length>opts.maxLines);
 const logPath=needsLog?saveFullLog(rawOutput,opts.logPath):null;

 const summary=summarizeRunResult({
  commandLabel:[cmd,...args].join(' '),
  exitCode:result.status,
  signal:result.signal,
  timedOut,
  spawnError,
  rawOutput,
  durationMs,
  logPath,
  maxLines:opts.maxLines
 });
 console.log(summary.text);
 process.exit(summary.exitCode);
}
