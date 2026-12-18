import {mkdir,writeFile,rename} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {materializeDiagnosticShadow} from './diagnostic-shadow.mjs';
import {calculatePositionSuitability} from '../../backend/src/players-generator-core.mjs';
// B01 uses actual frozen S0, not synthetic substitutes or a campaign.
export async function micro(seed,revision,output){
 if(process.env.ECOV2_OPT01_MODE)throw Error('Fresh uninstrumented micro process required');
 const dir=resolve(output);await mkdir(dir);
 const shadow=await materializeDiagnosticShadow(revision);
 const rows=[];let stateDigest=null,aiStateDigest=null;
 const save=async(status,reason=null)=>{const tmp=join(dir,'micro.tmp');await writeFile(tmp,JSON.stringify({status,reason,seed,revision,tree:shadow.tree,stateDigest,aiStateDigest,node:process.version,rows},null,2));await rename(tmp,join(dir,'micro.json'));};
 try{
  const genesis=await shadow.load('genesis.mjs'),runtime=await shadow.load('runtime.mjs');
  const scope='synthetic-CC-only',players=[];
  const inventory={scope,kind:'synthetic-retained-inventory',complete:true,players,inventoryDigest:await genesis.digest(players)};
  const opening=await genesis.prepareGenesis(seed,inventory,{scope,slotIds:[]});
  if(opening.status!=='SYNTHETIC_ADMISSION_ARITHMETIC_OK')throw Error('S0 HOLD: '+opening.reason);
  const state=await runtime.openGenesis(opening,{humanShare:0});
  const E=globalThis.ECOV2_EXT,W=globalThis.ECOV2_WORLD;
  W.verifyState(state);
  stateDigest=await genesis.digest(state);await save('B01_RUNNING');
  const operations={
   clone:()=>structuredClone(state),
   serialize:()=>E.serialize(state),
   digest:()=>genesis.digest(state),
   suitability:()=>state.players.map(p=>calculatePositionSuitability(p.attributes,p.primaryRole,'70-30')),
   invariant:()=>W.verifyState(state)
  };
  async function measure(name,fn){
   const reference=await genesis.digest(await fn());
   const ms=[];
   for(let i=0;i<5;i++){
    const start=performance.now(),value=await fn();ms.push(performance.now()-start);
    if(await genesis.digest(value)!==reference)throw Error('B01 output mismatch '+name);
   }
   rows.push({name,ms,medianMs:[...ms].sort((a,b)=>a-b)[2],outputDigest:reference});await save('B01_RUNNING');
  }
  for(const [name,fn] of Object.entries(operations))await measure(name,fn);
  const at=globalThis.ECOV2.instant(1,1,9*3600000);
  const drained=await runtime.drainDueSynthetic(state,at);
  if(drained.status!=='DRAINED'||drained.state.rights.some(r=>r.season===1&&r.kind==='participation'&&r.irrevocable&&!r.credited))throw Error('B01 mandatory opening participation HOLD');
  const aiState=drained.state;W.verifyState(aiState);aiStateDigest=await genesis.digest(aiState);await save('B01_RUNNING');
  await measure('aiAlternatives',()=>{const r=runtime.prepareManagementAlternatives(aiState,aiState.clubs.find(c=>c.active).id,at,aiState.lastOrder+1);return {...r,commands:[...r.commands]};});
  if(await genesis.digest(state)!==stateDigest||await genesis.digest(aiState)!==aiStateDigest)throw Error('B01 state mutated');
  await save('B01_COMPLETE');
 }catch(e){await save('B01_ERROR',String(e));throw e;}finally{await shadow.cleanup();}
}
