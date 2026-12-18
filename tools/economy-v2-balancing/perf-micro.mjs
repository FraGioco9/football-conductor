import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {materializeDiagnosticShadow} from './diagnostic-shadow.mjs';
import {calculatePositionSuitability} from '../../backend/src/players-generator-core.mjs';
// B01 uses actual frozen S0, not synthetic substitutes or a campaign.
export async function micro(seed,revision,output){
 if(process.env.ECOV2_OPT01_MODE)throw Error('Fresh uninstrumented micro process required');
 const dir=resolve(output);await mkdir(dir);
 const shadow=await materializeDiagnosticShadow(revision);
 const rows=[];
 try{
  const genesis=await shadow.load('genesis.mjs'),runtime=await shadow.load('runtime.mjs');
  const scope='synthetic-CC-only',players=[];
  const inventory={scope,kind:'synthetic-retained-inventory',complete:true,players,inventoryDigest:await genesis.digest(players)};
  const opening=await genesis.prepareGenesis(seed,inventory,{scope,slotIds:[]});
  if(opening.status!=='SYNTHETIC_ADMISSION_ARITHMETIC_OK')throw Error('S0 HOLD: '+opening.reason);
  const state=await runtime.openGenesis(opening,{humanShare:0});
  const E=globalThis.ECOV2_EXT,W=globalThis.ECOV2_WORLD;
  W.verifyState(state);
  const stateDigest=await genesis.digest(state);
  const operations={
   clone:()=>structuredClone(state),
   serialize:()=>E.serialize(state),
   digest:()=>genesis.digest(state),
   suitability:()=>state.players.map(p=>calculatePositionSuitability(p.attributes,p.primaryRole,'70-30')),
   invariant:()=>W.verifyState(state),
   aiAlternatives:()=>{const r=runtime.prepareManagementAlternatives(state,state.clubs.find(c=>c.active).id,globalThis.ECOV2.instant(1,1,9*3600000),state.lastOrder+1);return {...r,commands:[...r.commands]};}
  };
  for(const [name,fn] of Object.entries(operations)){
   const reference=await genesis.digest(await fn());
   const ms=[];
   for(let i=0;i<5;i++){
    const start=performance.now(),value=await fn();ms.push(performance.now()-start);
    if(await genesis.digest(value)!==reference)throw Error('B01 output mismatch '+name);
   }
   rows.push({name,ms,medianMs:[...ms].sort((a,b)=>a-b)[2],outputDigest:reference});
  }
  if(await genesis.digest(state)!==stateDigest)throw Error('B01 state mutated');
  await writeFile(join(dir,'micro.json'),JSON.stringify({status:'B01_COMPLETE',seed,revision,tree:shadow.tree,stateDigest,node:process.version,rows},null,2));
 }finally{await shadow.cleanup();}
}
