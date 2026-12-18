// OPT-01 only: explicit local opt-in, no runtime changes.
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
export const seeds=[52841542,3943702941,1268400334,1100082976];
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function verify(a,b){
 for(const r of [a,b]){
  const {reportSha256,...body}=r;
  if(sha(body)!==reportSha256||r.status!=='DIAGNOSTIC_COMPLETE'||r.official!==false||r.certification!=='NOT_CERTIFIED'||r.completedSeasons!==r.requestedSeasons||r.annual.length!==r.completedSeasons+1)throw Error('Invalid completed proof');
 }
 const {reportSha256:ah,...aa}=a,{reportSha256:bh,...bb}=b;
 if(sha(aa)!==sha(bb))throw Error('Report mismatch');
 return true;
}
export async function run({seed,revision,years,output,profile,prior=[]}){
 if(!seeds.includes(seed)||![1,5,50].includes(years)||! /^[a-f0-9]{40}$/.test(revision)||prior.length!==(years===1?0:years===5?1:2))throw Error('Invalid benchmark inputs');
 if(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()!==revision)throw Error('Exact HEAD required');
 const dir=resolve(output);await mkdir(dir);
 const args=['--experimental-strip-types',...(profile?['--cpu-prof','--cpu-prof-dir='+dir,'--trace-gc']:[]),'tools/economy-v2-balancing/run-diagnostic.mjs','--diagnostic-no-ordinary-xp',String(seed),revision,String(years),join(dir,'campaign'),...prior];
 const start=performance.now(),days=[],gc=[];let last=start;
 const child=spawn(process.execPath,args,{stdio:['ignore','pipe','pipe']});
 const done=new Promise((ok,fail)=>{child.once('error',fail);child.once('close',(code,signal)=>ok({code,signal}));});
 const lines=createInterface({input:child.stdout});
 lines.on('line',line=>{console.log(line);const now=performance.now();if(line.startsWith('DIAGNOSTIC_DAY ')){try{days.push({...JSON.parse(line.slice(15)),elapsedMs:now-start,intervalMs:now-last});last=now;}catch{}}else if(profile&&/Scavenge|Mark-Compact|Mark-sweep/.test(line))gc.push(line);});
 child.stderr.pipe(process.stderr);
 const result=await done;
 await writeFile(join(dir,'metrics.json'),JSON.stringify({seed,revision,years,profile,node:process.version,wallMs:performance.now()-start,days,gc,...result},null,2));
 if(result.code!==0)throw Error('Diagnostic failed; preserve partial evidence');
 return JSON.parse(await readFile(join(dir,'campaign','report.json'),'utf8'));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [flag,mode,...args]=process.argv.slice(2);
 if(flag!=='--owner-authorized-opt01')throw Error('Explicit owner authorization required');
 if(mode==='verify'){if(args.length!==2)throw Error('Two reports required');verify(...await Promise.all(args.map(async p=>JSON.parse(await readFile(p,'utf8')))));console.log('PASS');}
 else if(mode==='baseline'||mode==='profile'){const [seed,revision,years,output,...prior]=args;await run({seed:Number(seed),revision,years:Number(years),output,profile:mode==='profile',prior});}
 else throw Error('Unknown mode');
}
