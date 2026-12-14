// Keep RF04's actual execution on its pinned source; run S1 without source patches.
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,mkdirSync,existsSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {root,R1,identity,preflight,requireClean,withR1,run,writeEvidence,hash} from './rf05-profile-sources.mjs';
export function parseSelection(args,all){
 const selectors=[],exclusions=[],options=[];
 for(let i=0;i<args.length;i++){
  const a=args[i];
  if(a==='--exclude'||a==='-t'||a==='--testNamePattern'){
   const value=args[++i];assert.ok(value&&!value.startsWith('-'),'Missing test selector value');
   if(a==='--exclude')exclusions.push(value);else options.push(a,value);
  }else if(a.startsWith('--exclude='))exclusions.push(a.slice(10));
  else if(a.startsWith('--testNamePattern='))options.push(a);
  else if(a.startsWith('-'))throw Error('Unsupported runtime profile argument: '+a);
  else selectors.push(a);
 }
 const normalize=p=>p.replaceAll('\\','/').replace(/^\.\//,'').replace(/^backend\//,'');
 const include=selectors.map(normalize),exclude=exclusions.map(normalize);
 for(const p of [...include,...exclude])assert.ok(all.includes(p),'Unknown exact runtime file: '+p);
 const files=all.filter(p=>(!include.length||include.includes(p))&&!exclude.includes(p));
 assert.ok(files.length,'Empty runtime inventory');return {files,options};
}
const inventory=cwd=>readdirSync(join(cwd,'backend/tests')).filter(p=>/(?:runtime\.test\.ts|^d1-integration\.test\.ts)$/.test(p)).map(p=>'tests/'+p).sort();
function execute(){
 const s1=preflight(),args=process.argv.slice(2),all=inventory(root),{files,options}=parseSelection(args,all);
 const evidenceDir=join(root,'rf05-runtime-evidence');mkdirSync(evidenceDir,{recursive:true});
 const key=hash(JSON.stringify({files,options})).slice(0,16),jsonPath=join(evidenceDir,'vitest-'+key+'.json');
 assert.ok(!existsSync(jsonPath),'Stale S1 runtime evidence');
 const report=withR1(({r1,lockSha256})=>{
  const historical=inventory(r1);assert.ok(historical.every(p=>all.includes(p)),'Runtime file removed');
  const selected=files.filter(p=>historical.includes(p));
  // Original runner preserves RF04 R1/V0 split, including its original per-file assertions.
  let historicalEvidence=null;
  if(selected.length){
   const result=run(join(r1,'backend'),['tools/run-rf04-runtime-profiles.mjs',...selected,...options],{head:R1.head,stdio:'pipe'});
   process.stdout.write(result.stdout);process.stderr.write(result.stderr);
   const phases=result.stdout.split('\n').filter(l=>l.startsWith('RF04_RUNTIME_PROFILE ')).map(l=>JSON.parse(l.slice('RF04_RUNTIME_PROFILE '.length)));
   assert.ok(phases.length);
   const positive=new Set(['tests/players-generation-runtime.test.ts','tests/player-portrait-runtime.test.ts']);
   for(const p of phases){assert.equal(p.head,R1.head);assert.equal(p.tree,R1.tree);assert.equal(p.localOnly,true);assert.equal(p.publicationAuthorized,false);assert.ok(['R1_FROZEN','V0_GATED_TEST_ONLY'].includes(p.profile));assert.deepEqual(p.files,selected.filter(f=>positive.has(f)===(p.profile==='V0_GATED_TEST_ONLY')));}
   assert.deepEqual(phases.flatMap(p=>p.files).sort(),[...selected].sort());
   if(selected.some(f=>positive.has(f)))assert.ok(result.stdout.includes('RF04_ISOLATED_REGRESSION_PASS'));
   const logName='historical-'+key+'.log',log=result.stdout+'\n--- STDERR ---\n'+result.stderr;
   writeFileSync(join(evidenceDir,logName),log);historicalEvidence={log:logName,sha256:hash(log),phases};
  }
  const cwd=join(root,'backend');
  run(cwd,['node_modules/vitest/vitest.mjs','run',...files,...options,'--reporter=default','--reporter=json','--outputFile.json='+jsonPath],{head:s1.head});
  const nativeBytes=readFileSync(jsonPath),native=JSON.parse(nativeBytes.toString());
  assert.equal(native.success,true);assert.equal(native.numFailedTests,0);assert.ok(native.numPassedTests>0);
  assert.ok(Array.isArray(native.testResults)&&native.testResults.length>0);
  assert.deepEqual(native.testResults.map(t=>resolve(cwd,t.name)).sort(),files.map(f=>resolve(cwd,f)).sort(),'Incomplete native suite inventory');
  assert.ok(native.testResults.every(t=>t.status==='passed'&&Array.isArray(t.assertionResults)&&t.assertionResults.some(a=>a.status==='passed')),'Missing successful native assertions');
  return {version:1,head:s1.head,tree:s1.tree,r1:{head:R1.head,tree:R1.tree},historical:selected,historicalEvidence,native:files,options,lockSha256,localOnly:true,publicationAuthorized:false,exitStatus:0,nativeReportSha256:hash(nativeBytes),nativeCounts:{total:native.numTotalTests,passed:native.numPassedTests,failed:native.numFailedTests,pending:native.numPendingTests},nativeReport:'vitest-'+key+'.json'};
 });
 requireClean(root);assert.deepEqual(identity(root),s1);
 writeEvidence('rf05-runtime-evidence','runtime-'+key+'.json',report);
 console.log('RF05_RUNTIME_PROFILES '+JSON.stringify(report));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)execute();
