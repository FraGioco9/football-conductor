// Produces a temporary version-separated diagnostic copy, not a change to the canonical runtime.
import {cp,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {verifyEvidenceCheckout} from '../economy-v2-standalone/verify-evidence-checkout.mjs';
import {MODE,VERSION} from './diagnostic-feed.mjs';
import {instrument,instrumentedFiles} from './perf-probe.mjs';
import {optimize,optimizedFiles,progressionFiles} from './perf-optimized.mjs';
const toolsDir=fileURLToPath(new URL('../',import.meta.url));
const canonical=join(toolsDir,'economy-v2-standalone');
const workspace=join(toolsDir,'..'),diagnostics='tools/economy-v2-balancing';
const baseRevision='5cffc95eef1b4be4f569872b99ad52918dffa184';
const git=(...args)=>execFileSync('git',args,{cwd:workspace,encoding:'utf8'}).trim();
const sha=s=>createHash('sha256').update(s).digest('hex');
function exact(s,old,replacement){
 if(s.split(old).length!==2)throw Error('Missing/ambiguous diagnostic patch: '+old.slice(0,100));
 return s.replace(old,replacement);
}
export function patchRuntime(s){
 s="import {tagDiagnosticOutcome} from '../economy-v2-balancing/diagnostic-feed.mjs';\n"+s;
 return exact(s,"if(r.kind==='played-outcome-only')return {status:'BLOCKED',reason:'ordinary Sporting A3 deferred; outcome-only evidence is not integrated advancement'};",
 `if(r.kind==='played-outcome-only'){
  need(C.config.version==='${VERSION}','diagnostic version');
  const result=tagDiagnosticOutcome(f,r);
  return stamp(s,e,'fixture-result',{fixture:{id:f.id,scope,winnerXI:[],winnerBench:[],digest:seal.sealDigest},result,players:[],scheduled:f});
 }`);
}
export function patchLifecycle(s){
 s=exact(s,'need(s.scope===scope&&s.version===cfg.version&&cfg.historicalSeeds.concat(cfg.newSeeds).includes(s.seed),"synthetic authority");',
 `need(s.scope===scope&&s.version===cfg.version&&cfg.version==='${VERSION}'&&cfg.historicalSeeds.concat(cfg.newSeeds).includes(s.seed),"diagnostic authority");`);
 return exact(s,'if(r.kind==="played-outcome-only")return hold("ordinary Sporting A3 absent; no compliant integrated result advancement");',
 `if(r.kind==="played-outcome-only"){
   need(cfg.version==='${VERSION}'&&r.diagnosticMode==='${MODE}'&&r.ordinarySportingXP==='NOT_MODELLED'&&r.ordinarySporting?.status==='BLOCKED'&&r.administrative===false&&r.individualAppearances===null&&r.playedMinutes===null&&prepared.players.length===0,"diagnostic result only");
   s.results.push({...r,fixtureDigest:f.digest});break;
  }`);
}
export function patchKnockout(s){
 s="import {validateDiagnosticOutcome} from '../economy-v2-balancing/diagnostic-feed.mjs';\n"+s;
 s=exact(s,"const doubleForfeit=receipt.kind==='double-forfeit';",
 `if(receipt.kind==='played-outcome-only'){
  need(globalThis.ECOV2.config.version==='${VERSION}'&&fixture.mode==='regulation','diagnostic league mode');
  validateDiagnosticOutcome(fixture,receipt);
  return {homeGoals,awayGoals,doubleForfeit:false};
 }
 const doubleForfeit=receipt.kind==='double-forfeit';`);
 return exact(s,"need(receipt.kind==='home-forfeit'||receipt.kind==='away-forfeit','ordinary Sporting A3 remains deferred');",
 `if(receipt.kind==='played-outcome-only'){
     need(globalThis.ECOV2.config.version==='${VERSION}','diagnostic bracket mode');
     const result=validateDiagnosticOutcome(fixture,receipt);
     if(deciding){need(result.advance!==null,'diagnostic deciding winner');outcome={kind:'DECIDED',winner:result.advance};}
     else first=receipt;
     continue;
    }
    need(receipt.kind==='home-forfeit'||receipt.kind==='away-forfeit','ordinary Sporting A3 remains deferred');`);
}
export async function materializeDiagnosticShadow(expected){
 if(globalThis.ECOV2||globalThis.ECOV2_WORLD)throw Error('Fresh process required; do not load canonical and diagnostic runtimes together');
 const evidence=await verifyEvidenceCheckout(expected);
 if(git('diff','--name-only',baseRevision,expected,'--','tools/economy-v2-standalone')||
  git('status','--porcelain','--',diagnostics))throw Error('Require the frozen C1 runtime and clean diagnostics checkout');
 const variant=process.env.ECOV2_OPT_VARIANT??'reference';
 if(!['reference','optimized'].includes(variant))throw Error('Unknown diagnostic performance variant');
 const diagnosticSourceSha256={};
 for(const name of ['annual-quality.mjs','diagnostic-feed.mjs','diagnostic-shadow.mjs','run-diagnostic.mjs','perf-probe.mjs','perf-optimized.mjs','perf-opt01.mjs','perf-micro.mjs','perf-prefix.mjs']){
  const path=diagnostics+'/'+name;
  const bytes=await readFile(join(workspace,path));
  const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  if(blob!==git('rev-parse',expected+':'+path))throw Error('Diagnostic source byte mismatch: '+path);
  diagnosticSourceSha256[name]=sha(bytes);
 }
 if(evidence.manifest.version!=='ECOV2-CC-SYN-v2-C1')throw Error('Only validated C1 base is supported');
 const root=await mkdtemp(join(toolsDir,'.ecov2-diagnostic-'));
 try{
  await cp(canonical,root,{recursive:true});
  const manifest={...evidence.manifest,version:VERSION,candidate:MODE,status:'DIAGNOSTIC_ONLY/HOLD'};
  const json=JSON.stringify(manifest,null,2)+'\n';
  const patches={'manifest.json':json,'config.js':'globalThis.ECOV2_CONFIG_JSON = '+JSON.stringify(json)+';\n'};
  for(const [name,fn] of Object.entries({'runtime.mjs':patchRuntime,'lifecycle.js':patchLifecycle,'knockout-adapter.mjs':patchKnockout})){
   patches[name]=fn(await readFile(join(root,name),'utf8'));
  }
  if(variant==='optimized'){
   for(const name of optimizedFiles){
    const pinned=progressionFiles.includes(name);
    const path='backend/src/domain/progression/'+name;
    if(pinned&&!evidence.sources.has(path))throw Error('Missing frozen progression source '+name);
    const source=patches[name]??await readFile(pinned?join(workspace,path):join(root,name),'utf8');
    patches[name]=optimize(name,source);
   }
  }
  if(process.env.ECOV2_OPT01_MODE){
   if(!['baseline','profile'].includes(process.env.ECOV2_OPT01_MODE))throw Error('Invalid OPT-01 mode');
   for(const name of instrumentedFiles)patches[name]=instrument(name,patches[name]??await readFile(join(root,name),'utf8'));
  }
  const sources={};
  for(const [name,value] of Object.entries(patches)){
   await writeFile(join(root,name),value);
   sources[name]=sha(value);
  }
  const load=name=>import(pathToFileURL(join(root,name)).href);
  return {load,manifest,variant,revision:expected,tree:evidence.tree,baseRevision,diagnosticSourceSha256,patchedSourceSha256:sources,cleanup:()=>rm(root,{recursive:true,force:true})};
 }catch(e){await rm(root,{recursive:true,force:true});throw e;}
}
