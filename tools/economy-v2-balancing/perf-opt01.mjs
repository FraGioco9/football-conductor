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
 }else if(mode==='baseline'||mode==='profile'){
  const [seed,revision,years,output,...prior]=args;await run({seed:Number(seed),revision,years:Number(years),output,profile:mode==='profile',prior});
 }else if(mode==='micro'){
  const [seed,revision,output]=args;
  need(args.length===3&&seeds.includes(Number(seed))&&hex(revision,40),'Invalid micro input');
  const {micro}=await import('./perf-micro.mjs');await micro(Number(seed),revision,output);
 }else throw Error('Unknown mode');
}
