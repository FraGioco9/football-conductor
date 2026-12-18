// Explicit bounded OPT diagnostic prefix. Never a completed season or admission.
import {mkdir,writeFile,rename} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {materializeDiagnosticShadow} from './diagnostic-shadow.mjs';
import {startProbe} from './perf-probe.mjs';
import {seeds} from './perf-opt01.mjs';
const [flag,seedText,revision,daysText,output]=process.argv.slice(2);
const seed=Number(seedText),days=Number(daysText),mode=process.env.ECOV2_OPT01_MODE;
if(flag!=='--owner-authorized-opt01-prefix'||!seeds.includes(seed)||!(/^[a-f0-9]{40}$/).test(revision)||!Number.isInteger(days)||days<1||days>7||!output||!['baseline','profile'].includes(mode))throw Error('Unauthorized/invalid bounded prefix');
const dir=resolve(output);await mkdir(dir);
const probe=startProbe(mode,join(dir,'probe.json')),start=performance.now();
let shadow,report={schema:'ecov2-opt-prefix-v1',status:'RUNNING',official:false,certification:'NOT_CERTIFIED',ordinarySportingXP:'NOT_MODELLED',seed,revision,requestedDays:days,completedDays:0,completedSeasons:0,rows:[]};
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
async function save(){
 const tmp=join(dir,'prefix.tmp');await writeFile(tmp,JSON.stringify({...report,reportSha256:sha(report)},null,2));await rename(tmp,join(dir,'prefix.json'));
}
try{
 await save();shadow=await materializeDiagnosticShadow(revision);
 Object.assign(report,{tree:shadow.tree,variant:shadow.variant,scenario:shadow.manifest.candidate,version:shadow.manifest.version,baseRevision:shadow.baseRevision,diagnosticSourceSha256:shadow.diagnosticSourceSha256,patchedSourceSha256:shadow.patchedSourceSha256});
 await save();
 const genesis=await shadow.load('genesis.mjs'),runtime=await shadow.load('runtime.mjs'),policy=await shadow.load('policy.mjs');
 const scope='synthetic-CC-only',players=[];
 const inventory={scope,kind:'synthetic-retained-inventory',complete:true,players,inventoryDigest:await genesis.digest(players)};
 const opening=await genesis.prepareGenesis(seed,inventory,{scope,slotIds:[]});
 if(opening.status!=='SYNTHETIC_ADMISSION_ARITHMETIC_OK')throw Error('S0 HOLD: '+opening.reason);
 let state=await runtime.openGenesis(opening,{humanShare:0});
 report.genesisDigest=await genesis.digest(state);report.genesisMs=performance.now()-start;
 await probe.witness('genesis',state);await save();
 const C=globalThis.ECOV2;
 for(let day=1;day<=days;day++){
  if(state.day!==day||state.season!==1)throw Error('Prefix continuity');
  const begin=performance.now();console.log('OPT01_DAY_START '+JSON.stringify({mode,day}));
  const result=await policy.runManagedDay(state,{reviewAt:C.instant(1,day,9*3600000),resultAt:C.instant(1,day,18*3600000),bilateral:[]});
  if(result.status!=='COMPLETE')throw Error('HOLD prefix: '+result.reason);
  state=result.state;await probe.witness('day',state);
  report.rows.push({day,revision:state.revision,digest:await genesis.digest(state),ms:performance.now()-begin});report.completedDays=day;await save();
 }
 report.status='PREFIX_COMPLETE';
}catch(e){report.status='ERROR';report.reason=String(e);process.exitCode=2;}
finally{try{await save();await probe.finish(sha(report));}finally{await shadow?.cleanup();}}
