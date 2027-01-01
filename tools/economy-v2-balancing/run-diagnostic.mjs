// Explicit opt-in local execution; no automatic workflow or deployment.
import {writeFile,mkdir,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {materializeDiagnosticShadow} from './diagnostic-shadow.mjs';
import {LINEUP_XP_MODE,LINEUP_XP_POLICY,LINEUP_XP_VERSION} from './diagnostic-feed.mjs';
const [flag,seedText,expected,duration,output,...extra]=process.argv.slice(2);
const seed=Number(seedText);
if(flag!=='--diagnostic-lineup-xp'||duration!=='1'||!/^\d+$/.test(seedText??'')||
 !/^[a-f0-9]{40}$/.test(expected??'')||!output||extra.length)throw Error(
 'Usage: node --experimental-strip-types run-diagnostic.mjs --diagnostic-lineup-xp <seed> <exact HEAD> 1 <new output directory>');
const hash=body=>createHash('sha256').update(JSON.stringify(body)).digest('hex');
const dir=resolve(output);
await mkdir(dir,{recursive:false}); // refuse to overwrite a run
const shadow=await materializeDiagnosticShadow(expected);
let state=null,report={schema:'ecov2-diagnostic-campaign-v1',mode:LINEUP_XP_MODE,version:LINEUP_XP_VERSION,certification:'NOT_CERTIFIED',official:false,seed,requestedSeasons:1,completedSeasons:0,revision:shadow.revision,tree:shadow.tree,baseRevision:shadow.baseRevision,diagnosticSourceSha256:shadow.diagnosticSourceSha256,patchedSourceSha256:shadow.patchedSourceSha256,ordinarySportingXP:LINEUP_XP_POLICY,humanShare:0,parameters:shadow.manifest.economy,status:'PREPARING',annual:[]};
let digest,C,W;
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
 digest=genesis.digest;C=globalThis.ECOV2;W=globalThis.ECOV2_WORLD;
 const scope='synthetic-CC-only',players=[];
 const inventory={scope,kind:'synthetic-retained-inventory',complete:true,players,inventoryDigest:await digest(players)};
 const opening=await genesis.prepareGenesis(seed,inventory,{scope,slotIds:[]});
 report.genesisStatus=opening.status;
 if(opening.status!=='SYNTHETIC_ADMISSION_ARITHMETIC_OK')throw Error('S0 HOLD: '+opening.reason);
 report.genesisManifestDigest=opening.manifestDigest;
 state=await runtime.openGenesis(opening,{humanShare:0});
 async function snapshot(year){
  W.verifyState(state);
  if(state.version!==LINEUP_XP_VERSION||year>0&&!(state.day===56&&state.accountingClosed&&state.resultsComplete&&state.rewardsComplete))throw Error('Unsettled diagnostic snapshot');
  const cash=state.clubs.reduce((s,c)=>s+c.cash,0n),held=state.clubs.reduce((s,c)=>s+c.held,0n),debt=state.clubs.reduce((s,c)=>s+c.debt,0n);
  const receipts=state.results.filter(r=>r.fixtureId.startsWith('season:'+state.season+':'));
  return {year,revision:state.revision,stateDigest:await digest(state),cash:String(cash),held:String(held),debt:String(debt),fixtureReceipts:year?receipts.length:0,
   ordinarySyntheticReceipts:year?receipts.filter(r=>r.diagnosticMode===LINEUP_XP_MODE).length:0};
 }
 report.annual.push(await snapshot(0));report.status='RUNNING';await save();
 const season=1;
 for(let day=1;day<=55;day++){
  if(state.season!==season||state.day!==day)throw Error('Day continuity');
  const result=await policy.runManagedDay(state,{reviewAt:C.instant(season,day,9*3600000),resultAt:C.instant(season,day,18*3600000),bilateral:[]});
  state=result.state;
  if(result.status!=='COMPLETE')throw Error('HOLD '+season+'/'+day+': '+result.reason);
  console.log('DIAGNOSTIC_DAY '+JSON.stringify({seed,season,day,revision:state.revision}));
 }
 const e={id:'managed-transition:'+season+':SETTLE_ANNUAL',scope,seed,actor:'SYSTEM',kind:'SETTLE_ANNUAL',at:C.instant(season,56),order:state.lastOrder+1,expectedRevision:state.revision};
 const settled=await runtime.dispatchSynthetic(state,e);
 state=settled.state;if(settled.status!=='APPLIED')throw Error('HOLD annual settlement: '+settled.reason);
 report.annual.push(await snapshot(season));report.completedSeasons=season;
 report.status='DIAGNOSTIC_COMPLETE';
}catch(e){
 report.reason=String(e);
 report.status=/^(?:Error: )?(?:HOLD |S0 HOLD:)/.test(report.reason)?'HOLD':'ERROR';
 if(state){report.lastCommitted={season:state.season,day:state.day,revision:state.revision,stateDigest:await digest(state)};}
 process.exitCode=2;
}finally{
 await save();await shadow.cleanup();
}
