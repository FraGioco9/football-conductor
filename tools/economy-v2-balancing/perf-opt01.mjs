// OPT-01 diagnostic-only; deliberately no workflow integration.
import {spawn,execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import os from 'node:os';
export const seeds=[52841542,3943702941,1268400334,1100082976];
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hex=(x,n)=>typeof x==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(x);
const need=(v,msg)=>{if(!v)throw Error(msg);};
const read=async p=>JSON.parse(await readFile(p,'utf8'));
export function verify(a,b,am,bm){
 for(const r of [a,b]){
  const {reportSha256,...body}=r;
  need(sha(body)===reportSha256&&r.schema==='ecov2-diagnostic-campaign-v1'&&r.status==='DIAGNOSTIC_COMPLETE'&&r.official===false&&r.certification==='NOT_CERTIFIED'&&r.ordinarySportingXP==='NOT_MODELLED'&&r.humanShare===0&&seeds.includes(r.seed)&&hex(r.revision,40)&&hex(r.tree,40)&&[1,5,50].includes(r.requestedSeasons)&&r.completedSeasons===r.requestedSeasons&&r.annual.length===r.completedSeasons+1&&r.annual.every((row,i)=>row.year===i&&hex(row.stateDigest,64)),'Invalid completed proof');
 }
 need(sha(a)===sha(b),'Report mismatch');
 need((a.variant??'reference')===(am?.variant??'reference')&&(b.variant??'reference')===(bm?.variant??'reference'),'Variant mismatch');
 need(am?.status!=='PARTIAL'&&bm?.status!=='PARTIAL','Incomplete probe');
 need(am?.mode==='baseline'&&bm?.mode==='profile','Missing baseline/profile witness');
 const n=a.completedSeasons;
 const expected=[['genesis',1,1]];
 for(let season=1;season<=n;season++){
  for(let day=1;day<=55;day++)expected.push(['day',season,day+1]);
  expected.push(['settlement',season,56]);
  if(season<n)expected.push(['rollover',season+1,1]);
 }
 const keys=['rng','state','clubs','players','fixtures','results','receipts','rights','market','finance','flags','clock'];
 for(const m of [am,bm]){
  need(m.reportSha256===a.reportSha256&&m.rows?.length===expected.length,'Incomplete or unbound day/transition witnesses');
  need(Number.isFinite(m.wallMs)&&m.wallMs>0,'Missing wall timing');
  // Day state is post-advance; canonical report stores annual post-settlement digest.
  for(const [i,row] of m.rows.entries()){
   const [stage,season,day]=expected[i];
   need(row.stage===stage&&row.season===season&&row.day===day&&Number.isSafeInteger(row.revision)&&keys.every(k=>hex(row[k],64)),'Invalid witness position '+i);
   if(i>0)need(row.revision>=m.rows[i-1].revision,'Nonmonotonic revision');
   if(stage==='genesis'||stage==='settlement')need(row.state===a.annual[stage==='genesis'?0:season].stateDigest,'Annual witness mismatch');
  }
  need(Number.isFinite(m.heapPeakObservedBytes)&&m.heapPeakObservedBytes>0&&Number.isFinite(m.maxRssBytes)&&m.maxRssBytes>0,'Missing peak memory');
 }
 need(sha(am.rows)===sha(bm.rows),'Daily equivalence mismatch');
 need(am.counters===null&&bm.counters&&Object.values(bm.counters).every(x=>Number.isSafeInteger(x)&&x>=0),'Missing direct counts');
 for(const k of ['rng','digest','serialize','clone','dispatch','lifecycleInvariant','progression','suitability','aiAlternatives'])need(bm.counters[k]>0,'Missing counter '+k);
 return {status:'EQUIVALENT',witnesses:expected.length,reportSha256:a.reportSha256,observedOverheadPct:100*(bm.wallMs/am.wallMs-1),targetUnderFivePct:bm.wallMs/am.wallMs<1.05};
}
// Separate variant comparison: each pair must independently pass the existing EQ gate.
export function verifyVariants(reference,optimized,referenceBaseline,referenceProfile,optimizedBaseline,optimizedProfile){
 const a=verify(reference,reference,referenceBaseline,referenceProfile);
 const b=verify(optimized,optimized,optimizedBaseline,optimizedProfile);
 need(reference.variant==='reference'&&optimized.variant==='optimized','Expected reference and optimized variants');
 const comparable=r=>{const {variant,patchedSourceSha256,reportSha256,...body}=r;return body;};
 need(sha(comparable(reference))===sha(comparable(optimized)),'Cross-variant report mismatch');
 need(sha(referenceBaseline.rows)===sha(optimizedBaseline.rows),'Cross-variant chronological witness mismatch');
 return {status:'VARIANTS_EQUIVALENT',reference:a,optimized:b};
}
export function verifyPrefixes(a,b,am,bm){
 for(const [r,m] of [[a,am],[b,bm]]){
  const {reportSha256,...body}=r;
  need(sha(body)===reportSha256&&r.schema==='ecov2-opt-prefix-v1'&&r.status==='PREFIX_COMPLETE'&&r.official===false&&r.certification==='NOT_CERTIFIED'&&r.ordinarySportingXP==='NOT_MODELLED'&&r.completedSeasons===0&&Number.isInteger(r.requestedDays)&&r.requestedDays>=1&&r.requestedDays<=7&&r.completedDays===r.requestedDays&&r.rows?.length===r.completedDays&&seeds.includes(r.seed)&&hex(r.revision,40)&&hex(r.tree,40)&&hex(r.genesisDigest,64),'Invalid complete prefix');
  need(m?.status==='FINISHED'&&m.reportSha256===reportSha256&&m.variant===r.variant&&m.rows?.length===r.completedDays+1&&Number.isFinite(m.heapPeakObservedBytes)&&m.heapPeakObservedBytes>0&&Number.isFinite(m.maxRssBytes)&&m.maxRssBytes>0,'Missing bound prefix probe');
  need(['reference','optimized'].includes(r.variant)&&['baseline','profile'].includes(m.mode),'Invalid variant/mode');
  if(m.mode==='profile')need(m.counters&&Object.values(m.counters).every(x=>Number.isSafeInteger(x)&&x>=0)&&m.counters.rng>0&&m.counters.dispatch>0,'Missing prefix profile counters');
  else need(m.counters===null,'Unexpected baseline counters');
  const keys=['rng','state','clubs','players','fixtures','results','receipts','rights','market','finance','flags','clock'];
  for(const [i,w] of m.rows.entries()){
   need(w.stage===(i?'day':'genesis')&&w.season===1&&w.day===i+1&&keys.every(k=>hex(w[k],64))&&Number.isSafeInteger(w.revision),'Invalid prefix witness');
   if(i)need(r.rows[i-1].day===i&&r.rows[i-1].revision===w.revision&&r.rows[i-1].digest===w.state,'Unbound day witness');
   else need(w.state===r.genesisDigest,'Unbound genesis witness');
  }
 }
 need(a.seed===b.seed&&a.revision===b.revision&&a.tree===b.tree&&a.scenario===b.scenario&&a.version===b.version&&a.baseRevision===b.baseRevision&&a.requestedDays===b.requestedDays&&sha(a.diagnosticSourceSha256)===sha(b.diagnosticSourceSha256)&&a.genesisDigest===b.genesisDigest&&sha(am.rows)===sha(bm.rows),'Prefix mismatch');
 return {status:'PREFIX_EQUIVALENT_NOT_SEASON_CERTIFIED',days:a.completedDays};
}
export async function runPrefix({seed,revision,days,output,profile}){
 need(seeds.includes(seed)&&hex(revision,40)&&Number.isInteger(days)&&days>=1&&days<=7,'Invalid bounded prefix');
 need(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()===revision,'Exact HEAD required');
 const dir=resolve(output);await mkdir(dir);
 const mode=profile?'profile':'baseline';
 const args=['--experimental-strip-types',...(profile?['--cpu-prof','--cpu-prof-dir='+dir]:[]),'tools/economy-v2-balancing/perf-prefix.mjs','--owner-authorized-opt01-prefix',String(seed),revision,String(days),join(dir,'prefix')];
 const child=spawn(process.execPath,args,{stdio:'inherit',env:{...process.env,ECOV2_OPT01_MODE:mode}});
 let timedOut=false,killTimer;
 const timer=setTimeout(()=>{timedOut=true;child.kill('SIGINT');killTimer=setTimeout(()=>child.kill('SIGKILL'),20000);},13*60000+40000);
 const start=performance.now();let result;
 try{result=await new Promise((ok,fail)=>{child.once('error',fail);child.once('close',(code,signal)=>ok({code,signal}));});}
 finally{clearTimeout(timer);clearTimeout(killTimer);}
 await writeFile(join(dir,'metrics.json'),JSON.stringify({seed,revision,days,mode,variant:process.env.ECOV2_OPT_VARIANT??'reference',wallMs:performance.now()-start,timedOut,...result},null,2));
 need(!timedOut&&result.code===0,'Prefix failed or timed out; partial evidence retained');
 return read(join(dir,'prefix','prefix.json'));
}
export async function run({seed,revision,years,output,profile,prior=[]}){
 need(seeds.includes(seed)&&[1,5,50].includes(years)&&hex(revision,40)&&prior.length===(years===1?0:years===5?1:2),'Invalid benchmark inputs');
 need(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()===revision,'Exact HEAD required');
 const dir=resolve(output);await mkdir(dir);
 const args=['--experimental-strip-types',...(profile?['--cpu-prof','--cpu-prof-dir='+dir]:[]),'tools/economy-v2-balancing/run-diagnostic.mjs','--diagnostic-no-ordinary-xp',String(seed),revision,String(years),join(dir,'campaign'),...prior];
 const start=performance.now(),days=[];let last=start;
 const mode=profile?'profile':'baseline';
 const child=spawn(process.execPath,args,{stdio:['ignore','pipe','inherit'],env:{...process.env,ECOV2_OPT01_MODE:mode,ECOV2_OPT01_OUTPUT:join(dir,'probe.json')}});
 const done=new Promise((ok,fail)=>{child.once('error',fail);child.once('close',(code,signal)=>ok({code,signal}));});
 const lines=createInterface({input:child.stdout});
 let parseError=null;
 lines.on('line',line=>{console.log(line);if(line.startsWith('DIAGNOSTIC_DAY ')){try{const now=performance.now();days.push({...JSON.parse(line.slice(15)),elapsedMs:now-start,intervalMs:now-last});last=now;}catch(e){parseError=String(e);}}});
 const result=await done;
 await writeFile(join(dir,'metrics.json'),JSON.stringify({seed,revision,years,mode,node:process.version,platform:process.platform,arch:process.arch,cpuModel:os.cpus()[0]?.model,cpus:os.availableParallelism(),wallMs:performance.now()-start,days,parseError,...result},null,2));
 need(result.code===0&&!parseError,'Diagnostic failed; preserve partial evidence');
 return read(join(dir,'campaign','report.json'));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [flag,mode,...args]=process.argv.slice(2);
 need(flag==='--owner-authorized-opt01','Explicit owner authorization required');
 if(mode==='verify'){
  need(args.length===4,'Two reports and two probe files required');
  console.log(JSON.stringify(verify(...await Promise.all(args.map(read)))));
 }else if(mode==='verify-variants'){
  need(args.length===6,'Two reports and four probes required');
  console.log(JSON.stringify(verifyVariants(...await Promise.all(args.map(read)))));
 }else if(mode==='verify-prefix'){
  need(args.length===4,'Two prefix reports and two probes required');
  console.log(JSON.stringify(verifyPrefixes(...await Promise.all(args.map(read)))));
 }else if(mode==='prefix-baseline'||mode==='prefix-profile'){
  const [seed,revision,days,output]=args;
  need(args.length===4,'Expected seed revision days output');
  await runPrefix({seed:Number(seed),revision,days:Number(days),output,profile:mode==='prefix-profile'});
 }else if(mode==='baseline'||mode==='profile'){
  const [seed,revision,years,output,...prior]=args;await run({seed:Number(seed),revision,years:Number(years),output,profile:mode==='profile',prior});
 }else if(mode==='micro'){
  const [seed,revision,output]=args;
  need(args.length===3&&seeds.includes(Number(seed))&&hex(revision,40),'Invalid micro input');
  const {micro}=await import('./perf-micro.mjs');await micro(Number(seed),revision,output);
 }else throw Error('Unknown mode');
}
