// Shared read-only carry episode evidence. No ball writes or action authority.
const empty=Object.freeze([]);
const phases=new Set(['control','moderate','sprint']);
export function observedCarryPhase(frame,id){
 const d=frame.smallSidedMovementDecisions?.find(d=>d.id===id&&d.tick===frame.physicsTick&&d.kind==='carry-ball'&&d.originalCanonicalMover===true&&d.readOnly===true);
 return phases.has(d?.carryPhase)?d.carryPhase:null;
}
export function carryPhaseLabel(phase){return phases.has(phase)?'Carry · '+phase[0].toUpperCase()+phase.slice(1):'Carry';}
function carryIntent(frame,id){
 return frame.smallSidedMovementDecisions?.some(d=>d.id===id&&d.tick===frame.physicsTick&&d.kind==='carry-ball'&&d.originalCanonicalMover===true&&d.readOnly===true);
}
// A dispatched sole arrest is not a forward Carry, even though its
// mover retains the shared carry-ball decision. Classify only the
// selected, genuinely vertical native contact at this completed tick.
function contactKind(frame,id,foot){
 if(!carryIntent(frame,id))return null;
 const trial=frame.smallSidedMovementDecisions?.find(d=>d.id===id&&d.tick===frame.physicsTick)?.soleBrakeTrial;
 if(trial?.dispatched!==true)return 'carry';
 const sample=frame.nativeSoleBrakeSample,observed=sample?.feet?.[foot];
 const support=sample?.feet?.[foot==='left'?'right':'left'];
 return trial.status==='active'&&['lower','brake'].includes(trial.stage)&&trial.selectedFoot===foot&&
  sample?.actorId===id&&sample.tick===frame.physicsTick&&observed?.active===true&&
  observed.verticalSolverContacts>0&&support?.active===false&&support.solverContacts===0?'brake':null;
}
function competing(frame,id){
 const body=frame.smallSidedNativeBodyGuard,solver=frame.nativeActionContactSolver;
 return !!(frame.blocked||Object.entries(frame.nativePairedFootEvidence??{}).some(([other,p])=>other!==id&&(p.started?.length||p.active?.length))||
 body?.lowerLegBallStarts?.length||body?.lowerLegBallContacts?.length||body?.headBallContacts?.length||body?.aerialControlContacts?.length||
 frame.action?.tick===frame.physicsTick&&frame.action.actualPhysicsImpulseApplied===true||
 solver?.pairs?.some(p=>p.id!==id&&(p.collisionActive||p.manifolds?.some(m=>m.solverContacts>0))));
}
function exclusiveStart(pair){
 return pair?.exclusivePhysicalStart===true&&pair.started?.length===1&&pair.active?.length===1&&pair.started[0]===pair.active[0];
}
function impulseEvidence(frame,id,foot,contactStartTick,carryPhase,kind='carry'){
 const source=frame.nativeActionContactSolver?.pairs?.find(p=>p.id===id);
 if(frame.nativeActionContactSolver?.tick!==frame.physicsTick||!source?.manifolds?.some(m=>m.solverContacts>0))return null;
 const eventEstimate=source.rapierForceReported===true&&Number.isFinite(source.derivedNetImpulseMagnitudeNs)&&source.derivedNetImpulseMagnitudeNs>0?source.derivedNetImpulseMagnitudeNs:null;
 const normalSum=source.manifolds.reduce((sum,m)=>sum+(m.solverContacts>0&&Number.isFinite(m.normalImpulseSumNs)&&m.normalImpulseSumNs>0?m.normalImpulseSumNs:0),0);
 if(eventEstimate===null&&normalSum<=0)return null;
 return Object.freeze({id,kind,label:kind==='brake'?'Brake · Sole contact':carryPhaseLabel(carryPhase),carryPhase:kind==='carry'?carryPhase:null,source:'native-solver-contact',foot,contactStartTick,tick:frame.physicsTick,solverImpulseEstimateNs:eventEstimate,manifoldNormalImpulseSumNs:normalSum>0?normalSum:null,solverImpulseEvidence:eventEstimate!==null?'pair-force-event':'native-manifold-normal-impulse',additionalImpulseApplied:false});
}
export function observeSolverCarryTouch(frame,id){
 const tick=frame.physicsTick,pair=frame.nativePairedFootEvidence?.[id];
 if(!Number.isSafeInteger(tick)||tick<=0||!exclusiveStart(pair)||competing(frame,id))return null;
 const kind=contactKind(frame,id,pair.started[0]);
 return kind?impulseEvidence(frame,id,pair.started[0],tick,observedCarryPhase(frame,id),kind):null;
}
// START opens a candidate; later solver force can confirm that same
// uninterrupted exclusive contact. Never count a second kick for ACTIVE.
export function createNativeCarryContactObserver(){
 const pending=new Map();let lastTick=0,events=empty;
 function observe(frame){
  const tick=frame.physicsTick;
  if(!Number.isSafeInteger(tick)||tick!==lastTick+1)throw new TypeError('Consecutive native carry contact ticks required');
  lastTick=tick;
  const next=[];
  for(const [id,pair] of Object.entries(frame.nativePairedFootEvidence??{})){
   let candidate=pending.get(id);
   if(candidate&&(contactKind(frame,id,candidate.foot)!==candidate.kind||competing(frame,id)||pair.active?.length!==1||pair.active[0]!==candidate.foot||pair.started?.length||pair.ended?.includes(candidate.foot))){
    pending.delete(id);candidate=null;
   }
   const kind=exclusiveStart(pair)?contactKind(frame,id,pair.started[0]):null;
   if(kind&&!competing(frame,id)){
    candidate={foot:pair.started[0],start:tick,carryPhase:observedCarryPhase(frame,id),kind};pending.set(id,candidate);
   }
   if(!candidate)continue;
   const event=impulseEvidence(frame,id,candidate.foot,candidate.start,candidate.carryPhase,candidate.kind);
   if(event){next.push(event);pending.delete(id);}
  }
  for(const id of pending.keys())if(!frame.nativePairedFootEvidence?.[id])pending.delete(id);
  events=Object.freeze(next);return events;
 }
 return Object.freeze({observe,snapshot:()=>events,clear:()=>{pending.clear();events=empty;},
  canonicalFutureStateSnapshot:()=>structuredClone({lastTick,events,pending:[...pending]})});
}

// Read the preceding authentic, applied Carry action as movement evidence.
// This grants no contact, impulse, possession or action authority.
export function nativeCarryActionWitnessTick(action,id,tick){
 const proposal=action?.decisionContext?.nativeCarryTouch;
 return Number.isSafeInteger(tick)&&tick>0&&typeof id==='string'&&
  action?.tick===tick&&action.playerId===id&&action.action==='carry'&&
  action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&
  action.nativeShoeContactVerified===true&&proposal?.actorId===id&&
  proposal.tick===tick&&phases.has(proposal.phaseProposal?.phase)?tick:null;
}
