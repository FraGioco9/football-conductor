// Explicit opt-in local execution; no automatic workflow or deployment.
import {writeFile,mkdir,readFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {materializeDiagnosticShadow} from './diagnostic-shadow.mjs';
import {summarizeAnnualRosters} from './annual-quality.mjs';
import {MODE,VERSION} from './diagnostic-feed.mjs';
import {startProbe} from './perf-probe.mjs';
const [flag,seedText,expected,yearsText,output,...prior]=process.argv.slice(2);
const seed=Number(seedText),years=Number(yearsText);
if(flag!=='--diagnostic-no-ordinary-xp'||!['1','5','50'].includes(yearsText)||!/^\d+$/.test(seedText??'')||! /^[a-f0-9]{40}$/.test(expected??'')||!output||prior.length!==(years===1?0:years===5?1:2))throw Error('Usage: node --experimental-strip-types run-diagnostic.mjs --diagnostic-no-ordinary-xp <seed> <exact HEAD> <1|5|50> <new output directory> [successful 1-season report] [successful 5-season report]');
// A 5/50-season launch must consume actual completed short diagnostic proofs
// from this exact revision, seed, scenario and mode, not a skipped/HOLD run.
const hash=body=>createHash('sha256').update(JSON.stringify(body)).digest('hex');
for(const [i,path] of prior.entries()){
 const {reportSha256,...body}=JSON.parse(await readFile(path,'utf8')),n=[1,5][i];
 if(reportSha256!==hash(body)||body.schema!=='ecov2-diagnostic-campaign-v1'||body.mode!==MODE||
  body.version!==VERSION||body.certification!=='NOT_CERTIFIED'||body.official!==false||body.seed!==seed||
  body.revision!==expected||body.variant!==(process.env.ECOV2_OPT_VARIANT??'reference')||body.status!=='DIAGNOSTIC_COMPLETE'||body.completedSeasons!==n||
  body.requestedSeasons!==n||body.annual.length!==n+1||!body.annual.every((row,j)=>row.year===j&&/^[a-f0-9]{64}$/.test(row.stateDigest)))throw Error('Short-run diagnostic proof required: '+n);
}
const dir=resolve(output);
await mkdir(dir,{recursive:false}); // refuse to overwrite a run
const shadow=await materializeDiagnosticShadow(expected);
let state=null,report={schema:'ecov2-diagnostic-campaign-v1',mode:MODE,version:VERSION,certification:'NOT_CERTIFIED',official:false,seed,requestedSeasons:years,completedSeasons:0,revision:shadow.revision,tree:shadow.tree,baseRevision:shadow.baseRevision,variant:shadow.variant,diagnosticSourceSha256:shadow.diagnosticSourceSha256,patchedSourceSha256:shadow.patchedSourceSha256,ordinarySportingXP:'NOT_MODELLED',humanShare:0,parameters:shadow.manifest.economy,status:'PREPARING',annual:[]};
let digest,E,C,W;
const probe=process.env.ECOV2_OPT01_MODE?startProbe(process.env.ECOV2_OPT01_MODE,process.env.ECOV2_OPT01_OUTPUT):null;
const save=async()=>{
 const tmp=join(dir,'report.tmp');
 await writeFile(tmp,JSON.stringify({...report,reportSha256:hash(report)},null,2)+'\n');
 await rename(tmp,join(dir,'report.json'));
};
try{
 if(!shadow.manifest.newSeeds.includes(seed))throw Error('Unapproved seed');
 const genesis=await shadow.load('genesis.mjs');
 const runtime=await shadow.load('runtime.mjs');
 const policy=await shadow.load('policy.mjs');
 digest=genesis.digest;E=globalThis.ECOV2_EXT;C=globalThis.ECOV2;W=globalThis.ECOV2_WORLD;
 const scope='synthetic-CC-only',players=[];
 const inventory={scope,kind:'synthetic-retained-inventory',complete:true,players,inventoryDigest:await digest(players)};
 const opening=await genesis.prepareGenesis(seed,inventory,{scope,slotIds:[]});
 report.genesisStatus=opening.status;
 if(opening.status!=='SYNTHETIC_ADMISSION_ARITHMETIC_OK')throw Error('S0 HOLD: '+opening.reason);
 report.genesisManifestDigest=opening.manifestDigest;
 state=await runtime.openGenesis(opening,{humanShare:0});
 async function snapshot(year){
  W.verifyState(state);
  if(state.version!==VERSION||year>0&&!(state.day===56&&state.accountingClosed&&state.resultsComplete&&state.rewardsComplete))throw Error('Unsettled diagnostic snapshot');
  const cash=state.clubs.reduce((s,c)=>s+c.cash,0n),held=state.clubs.reduce((s,c)=>s+c.held,0n),debt=state.clubs.reduce((s,c)=>s+c.debt,0n);
  const receipts=state.results.filter(r=>r.fixtureId.startsWith('season:'+state.season+':'));
  return {year,revision:state.revision,stateDigest:await digest(state),cash:String(cash),held:String(held),debt:String(debt),fixtureReceipts:year?receipts.length:0,
   ordinarySyntheticReceipts:year?receipts.filter(r=>r.diagnosticMode===MODE).length:0,quality:summarizeAnnualRosters(state)};
 }
 await probe?.witness('genesis',state);
 report.annual.push(await snapshot(0));report.status='RUNNING';await save();
 for(let season=1;season<=years;season++){
  for(let day=1;day<=55;day++){
   if(state.season!==season||state.day!==day)throw Error('Day continuity');
   const result=await policy.runManagedDay(state,{reviewAt:C.instant(season,day,9*3600000),resultAt:C.instant(season,day,18*3600000),bilateral:[]});
   state=result.state;
   if(result.status!=='COMPLETE')throw Error('HOLD '+season+'/'+day+': '+result.reason);
   await probe?.witness('day',state);
   console.log('DIAGNOSTIC_DAY '+JSON.stringify({seed,season,day,revision:state.revision}));
  }
  const e={id:'managed-transition:'+season+':SETTLE_ANNUAL',scope,seed,actor:'SYSTEM',kind:'SETTLE_ANNUAL',at:C.instant(season,56),order:state.lastOrder+1,expectedRevision:state.revision};
  const settled=await runtime.dispatchSynthetic(state,e);
  state=settled.state;if(settled.status!=='APPLIED')throw Error('HOLD annual settlement: '+settled.reason);
  await probe?.witness('settlement',state);
  report.annual.push(await snapshot(season));report.completedSeasons=season;
  await save();
  if(season===years)break;
  const opened=await runtime.runManagedTransition(state);
  state=opened.state;if(opened.status!=='COMPLETE')throw Error('HOLD rollover: '+opened.reason);
  await probe?.witness('rollover',state);
 }
 report.status='DIAGNOSTIC_COMPLETE';
}catch(e){
 report.reason=String(e);
 report.status=/^(?:Error: )?(?:HOLD |S0 HOLD:)/.test(report.reason)?'HOLD':'ERROR';
 if(state){report.lastCommitted={season:state.season,day:state.day,revision:state.revision,stateDigest:await digest(state)};}
 process.exitCode=2;
}finally{
 try{await save();await probe?.finish(hash(report));}finally{await shadow.cleanup();}
}
