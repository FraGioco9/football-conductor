// Ball-free running LABs on the one canonical mover and Rapier clock.
import {FIXED_DT} from './core.mjs';
import {createCanonicalRuntime} from './canonical-runtime.mjs';
import {movementLabScenario} from './movement-lab-scenarios.mjs';
import {runningLabIntent,RUNNING_LABELS} from './running-capacity.mjs';
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

// The existing Rapier clock remains synchronized, with its unused ball hidden
// and no native shoe/body action enabled. Exactly one mover identity is active.
export function createControlledMovementLab(RAPIER,id,{side='home',canonicalPhysicalProfile=null,modernAdmission=null}={}){
 if(!RAPIER||typeof RAPIER.World!=='function')throw new TypeError('Rapier required for Movement LAB');
 const scene=movementLabScenario(id,side);
 const runtime=createCanonicalRuntime(RAPIER,scene.initial,{canonicalPhysicalProfile},()=>({researchRunningScenario:scene.spec.id,researchRunningSide:scene.side}),modernAdmission);
 const {engine,mover}=runtime;
 let latest,disposed=false,prev=null,pathM=0,maxSpeedMps=0,maxObservedBrakeMps2=0,maxAccelerationMps2=0,totalTurnRad=0;
 function record(physical,frame){
  const p=frame.players.find(p=>p.id===scene.focusId),speed=Math.hypot(p.vx,p.vy);
  const intent=runningLabIntent(scene.spec.id,scene.side,Math.max(0,frame.tick-1));
  if(prev){
   pathM+=Math.hypot(p.x-prev.x,p.y-prev.y);
   const change=(speed-Math.hypot(prev.vx,prev.vy))/FIXED_DT;
   maxAccelerationMps2=Math.max(maxAccelerationMps2,change);
   maxObservedBrakeMps2=Math.max(maxObservedBrakeMps2,-change);
   totalTurnRad+=Math.abs(delta(p.facingRad,prev.facingRad));
  }
  prev=p;maxSpeedMps=Math.max(maxSpeedMps,speed);
  const targetGapM=Math.hypot(p.x-intent.target.x,p.y-intent.target.y);
  latest=Object.freeze({scenarioId:scene.spec.id,side:scene.side,focusId:p.id,ballFree:true,
   tick:frame.tick,timeS:frame.tick*FIXED_DT,ball:physical.ball,players:Object.freeze([p]),
   readout:Object.freeze({intensity:RUNNING_LABELS[intent.intensity],focusSpeedMps:speed,maxSpeedMps,pathM,
    maxAccelerationMps2,maxObservedBrakeMps2,totalTurnRad,targetGapM,
    stopped:frame.tick>0&&speed===0&&targetGapM<=0.02+1e-8,witnessed:pathM>0}),
   readOnly:true,verifiedFootContact:false,officialMatchAction:false,officialPossession:false,officialMatchResult:null});
  return latest;
 }
 record(engine.snapshot(),mover.snapshot());
 return runtime.bindSession({scene,canonicalActionJournalSnapshot:engine.canonicalActionJournalSnapshot,
  canonicalActionJournalLatest:engine.canonicalActionJournalLatest,
  ...(engine.canonicalPhysicalTopologySnapshot?{canonicalPhysicalTopologySnapshot:engine.canonicalPhysicalTopologySnapshot}:{}),
  snapshot(){if(disposed)throw Error('Movement LAB disposed');return latest;},
  step(){if(disposed)throw Error('Movement LAB disposed');
   const prior=engine.snapshot();
    const request={actorId:scene.focusId,...runningLabIntent(scene.spec.id,scene.side,prior.tick)};
    const {frame,physics:physical}=runtime.step(prior,{physicalFrame:false,context:{runningDestinationIntent:request}});
   if(frame.tick!==physical.tick)throw Error('Movement clock mismatch');
   return record(physical,frame);
  },dispose(){if(!disposed){disposed=true;runtime.dispose();}}},()=>({prev,pathM,maxSpeedMps,maxObservedBrakeMps2,maxAccelerationMps2,totalTurnRad}));
}
