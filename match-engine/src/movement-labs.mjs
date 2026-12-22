// #628 Phase M2 — read-only evidence from the one canonical 22-player
// kinematic mover and the one accepted Rapier ball world. The movement
// runner explicitly disables foot colliders, physical action authority and
// official match mutations. Do not infer a tackle/touch from proximity.
import {createEngine,FIXED_DT} from './core.mjs';
import {createControlledActionLab} from './action-labs.mjs';
import {createCanonicalRuntime} from './canonical-runtime.mjs';
import {createPlayerMovement,PLAYER_MIN_SEPARATION_M} from './player-movement.mjs';
import {createNaturalMovementResearchLab}
 from './natural-movement-research-lab-m21.mjs';
import {movementLabScenario} from './movement-lab-scenarios.mjs';
import {runningLabIntent,RUNNING_LABELS} from './running-capacity.mjs';
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

export function createControlledMovementLab(RAPIER,id,{side='home',canonicalPhysicalProfile=null,modernAdmission=null}={}){
 if(!RAPIER||typeof RAPIER.World!=='function')
  throw new TypeError('Rapier required for movement LAB');
 const scene=movementLabScenario(id,side);
 if(scene.spec.ballFree)return createBallFreeMovementLab(RAPIER,scene,canonicalPhysicalProfile,modernAdmission);
 if(modernAdmission!==null)throw new TypeError('Modern admission cannot open historical movement');
 if(canonicalPhysicalProfile!==null)throw new TypeError('Historical movement is not canonical modern physics');
 if(scene.spec.naturalSource===true)
  return createNaturalMovementResearchLab(RAPIER,scene);
 const postPass=scene.spec.id==='post-pass';
 const physicalContest=scene.spec.id==='opponent-contact';
 const usesOriginalControl=postPass||physicalContest;
 // Both controlled options delegate to the exact original authentic
 // Rapier CONTROL world. No duplicate shoe bridge or autonomous policy.
 const actionSession=usesOriginalControl?
  createControlledActionLab(RAPIER,'control',{
   controlSide:side,
   // Archived M4/M5 measurement of the original pass, not current gameplay.
   historicalEvidenceBaseline:true,
   ...(physicalContest?{controlScene:'opponent-first'}:{})
  }):null;
 // M10 keeps the ordinary 22-player lineup and original autonomous
 // support/press assignments. No scripted player encounter or target.
 const pressureScene=scene.spec.id==='pressure-support'||
  scene.spec.id==='pressure-neutral';
 const opposingConvergence=scene.spec.id==='opposing-convergence';
 const opposingConvergenceOff=scene.spec.id==='opposing-convergence-off';
 const opposingConvergenceScene=opposingConvergence||opposingConvergenceOff;
 const opposingFeedback=scene.spec.id==='opposing-feedback';
 const opposingFeedbackOff=scene.spec.id==='opposing-feedback-off';
 const opposingFeedbackScene=opposingFeedback||opposingFeedbackOff;
 const sharedContacts=scene.spec.id==='shared-contacts'||
  pressureScene||opposingConvergenceScene||opposingFeedbackScene;
 const sharedOff=scene.spec.id==='shared-contacts-off';
 // M9 alone stages its controlled encounter; M10 only shares the
 // authentic event queue and NEVER opts into fixture player positions.
 const encounter=scene.spec.id==='body-encounter'||
  scene.spec.id==='body-encounter-off'||
  scene.spec.id==='shared-contacts'||sharedOff;
 const nativeBodies=scene.spec.id==='body-world'||
  scene.spec.id==='body-encounter'||sharedContacts;
 const engine=usesOriginalControl?null:createEngine(RAPIER,scene.initial,
  nativeBodies?{
   diagnosticPlayerBodyCollidersEnabled:true,
   ...(encounter?{diagnosticResearchBodyEncounter:true}:{}),
   ...(opposingFeedback?{diagnosticUnstagedBodyFeedbackEnabled:true}:{}),
   ...(sharedContacts?{
    diagnosticPlayerFootContactsEnabled:true,
    diagnosticSharedContactEventsEnabled:true
   }:{})
  }:{});
 const mover=usesOriginalControl?null:createPlayerMovement(
  encounter?{researchBodyEncounter:true}:
  opposingFeedback?{
   researchOpposingPressConvergence:true,
   researchUnstagedNativeBodyFeedback:true
  }:
  opposingConvergence||opposingFeedbackOff?
   {researchOpposingPressConvergence:true}:{}
 );
 let disposed=false,latest=null,origin=null,previous=null;
 let pathM=0,maxSpeedMps=0,maxBrakeMps2=0,totalTurnRad=0;
 let postPassDistanceM=0,goalSideTravelM=0;
 let measuredOpponentPathM=0,minContestedPlayerGapM=Infinity;
 let supportRunPathM=0,supportNetAdvanceM=0;
 let observedSharedFootStarts=0;
 let nearestNativeOpposingContestGapM=Infinity;
 let genuineOpposingConvergenceBodyStarts=0;
 let opposingPresserPathM=0,opposingPresserMovedTicks=0;
 let maxSupportClearanceReadoutErrorM=0;
 const contestedOpponentId=physicalContest?'away-7':null;
 const toPhysical=(f)=>Object.freeze({tick:f.physicsTick,ball:f.ball});
 const toMovement=(f)=>Object.freeze({
  tick:f.physicsTick,players:f.observedMovementPlayers,
  recoveries:Object.freeze({home:null,away:null}),
  screens:Object.freeze({home:null,away:null}),
  supports:Object.freeze({home:null,away:null})
 });
 function record(physics,frame,pass=null,receivingContact=null,
  opposingShoe=null,bodySample=null,sharedSample=null){
  if(sharedSample&&(
      !sharedContacts||!bodySample||
      sharedSample.tick!==physics.tick||
      sharedSample.oneNativeRapierWorld!==true||
      sharedSample.oneNativeEventQueue!==true||
      !Array.isArray(sharedSample.genuineFootStarts)||
      !Number.isSafeInteger(sharedSample.nativeCollisionEventsLastTick)||
      sharedSample.officialMatchAction!==false))
   throw new Error('Shared collision data must come from one original tick');
  if(sharedSample&&physics.tick>0)
   observedSharedFootStarts+=sharedSample.genuineFootStarts.length;
  if(bodySample&&(
      bodySample.tick!==physics.tick||
      bodySample.physicalActors.length!==22||
      bodySample.sameOriginalRapierBallWorld!==true||
      bodySample.physicalActors.some((p,i)=>p.id!==frame.players[i].id)))
   throw new Error('Only this-tick original 22-body Rapier event source accepted');
  if(physics.tick!==frame.tick)throw new Error('Canonical 60 Hz movement and Rapier tick mismatch');
  const actualPressContest=opposingConvergence?
   frame.originalOpposingPressConvergence:null;
  if(opposingConvergence&&physics.tick>0&&
     (!actualPressContest||typeof actualPressContest.active!=='boolean'))
   throw new Error('M12 requires the two actual source pressers');
  if(opposingConvergenceScene&&(
     !bodySample||!sharedSample?.oneNativeEventQueue||
     bodySample.controlledEncounter!==false||
     bodySample.collisionColliderRadiusM!==PLAYER_MIN_SEPARATION_M/2))
   throw new Error('M12 requires unstaged original 0.49m native bodies');
  if(opposingConvergence&&actualPressContest?.active){
   const ids=actualPressContest.playerIds;
   const a=bodySample.physicalActors.find(p=>p.id===ids[0]);
   const b=bodySample.physicalActors.find(p=>p.id===ids[1]);
   if(!a||!b||a.team===b.team)
    throw new Error('M12 true opposing identities missing from Rapier world');
   nearestNativeOpposingContestGapM=Math.min(
    nearestNativeOpposingContestGapM,
    Math.hypot(a.position.x-b.position.x,a.position.y-b.position.y));
   const pair=[...ids].sort().join('|');
   genuineOpposingConvergenceBodyStarts+=bodySample.events.filter(e=>
    e.tick===physics.tick&&e.type==='rapier-body-start'&&
    e.source==='native-rapier-collision-event'&&e.pair===pair).length;
  }
  const supportScene=scene.spec.id==='support-lane'||
   scene.spec.id==='support-neutral'||pressureScene;
  const support=supportScene?frame.supports?.[scene.side]??null:null;
  const p=frame.players.find(x=>x.id===(support?.playerId??scene.focusId));
  if(!p)throw new Error('Missing canonical movement focus');
  if(support&&(!frame.players.some(x=>x.id===support.playerId&&
      x.team===scene.side)||!support.target||
      !Number.isFinite(support.target.x)||
      !Number.isFinite(support.target.y)||
      !Number.isFinite(support.clearanceM)||
      !Number.isFinite(support.teammateClearanceM)))
   throw new Error('Original support assignment must come from real XY');
  const ball=physics.ball.position;
  // M10: independently sample the opponent's ACTUAL assigned presser and
  // all opposing current XY from the same original 22-player frame.
  // A press assignment is not a marking event, tackle or possession.
  const oppositeSide=scene.side==='home'?'away':'home';
  const pressId=pressureScene?frame.pressers?.[oppositeSide]??null:null;
  const presser=pressId?frame.players.find(other=>
   other.id===pressId&&other.team===oppositeSide&&
   other.role!=='goalkeeper'):null;
  if(pressId&&!presser)
   throw new Error('M10 opposing presser must be current original actor');
  const actualLaneClearanceM=support&&pressureScene?Math.min(
   ...frame.players.filter(other=>other.team===oppositeSide).map(other=>
    Math.hypot(other.x-support.target.x,other.y-support.target.y))):null;
  if(actualLaneClearanceM!==null){
   const error=Math.abs(actualLaneClearanceM-support.clearanceM);
   // The original lane scores the START-of-step positions; this
   // observation uses END-of-step positions, up to 7m/s * 1/60 apart.
   if(error>7*FIXED_DT+1e-5)
    throw new Error('M10 support clearance must derive from actual opponents');
   maxSupportClearanceReadoutErrorM=Math.max(
    maxSupportClearanceReadoutErrorM,error);
  }
  if(support&&presser&&previous?.pressId===presser.id&&
     previous.supportPlayerId===support.playerId&&
     previous.tick+1===physics.tick&&previous.pressXY){
   const moved=Math.hypot(
    presser.x-previous.pressXY.x,presser.y-previous.pressXY.y);
   opposingPresserPathM+=moved;
   if(moved>1e-6)opposingPresserMovedTicks++;
  }
  const pressToSupportM=presser&&support?
   Math.hypot(presser.x-p.x,presser.y-p.y):null;
  const pressToLaneM=presser&&support?
   Math.hypot(presser.x-support.target.x,
    presser.y-support.target.y):null;
  const gapM=Math.hypot(p.x-ball.x,p.y-ball.y);
  if(origin===null)origin=Object.freeze({x:p.x,y:p.y,gapM});
  const contestedOpponent=physicalContest?
   frame.players.find(other=>other.id===contestedOpponentId&&
    other.team!==scene.side):null;
  if(physicalContest&&!contestedOpponent)
   throw new Error('Actual canonical opposing player missing');
  if(physicalContest&&opposingShoe&&(
     opposingShoe.realShoeStart!==true||
     opposingShoe.playerId!==contestedOpponentId||
     opposingShoe.passingTick!==pass?.tick||
     !Number.isSafeInteger(opposingShoe.tick)||
     opposingShoe.tick<=pass.tick||
     opposingShoe.tick>physics.tick||
     opposingShoe.officialInterception!==false))
   throw new Error('Only original later authentic opponent Rapier shoe START is accepted');
  if(physicalContest&&previous?.opponentXY&&
     physics.tick===previous.tick+1&&pass&&
     physics.tick>pass.tick&&
     (!opposingShoe||physics.tick<=opposingShoe.tick)){
   measuredOpponentPathM+=Math.hypot(
    contestedOpponent.x-previous.opponentXY.x,
    contestedOpponent.y-previous.opponentXY.y);
  }
  const contestedGapM=contestedOpponent?
   Math.hypot(p.x-contestedOpponent.x,p.y-contestedOpponent.y):null;
  if(contestedGapM!==null)
   minContestedPlayerGapM=Math.min(minContestedPlayerGapM,contestedGapM);
  // Only continuous real XY of the SAME chosen player in the SAME lane
  // is measurable support progress. The current target alone is intent.
  if(support&&previous?.supportPlayerId===p.id&&
     previous.supportLane===support.lane&&
     previous.tick+1===physics.tick){
   const movement=Math.hypot(p.x-previous.x,p.y-previous.y);
   const priorDistance=Math.hypot(previous.x-support.target.x,
    previous.y-support.target.y);
   const currentDistance=Math.hypot(p.x-support.target.x,
    p.y-support.target.y);
   supportRunPathM+=movement;
   supportNetAdvanceM+=Math.max(0,priorDistance-currentDistance);
  }
  const speedMps=Math.hypot(p.vx,p.vy);
  if(pass&&(pass.physicalImpulseApplied!==true||
     pass.recipientId!==scene.focusId||pass.team!==scene.side||
     !Number.isSafeInteger(pass.tick)||pass.tick>=physics.tick+1))
   throw new Error('Only authenticated original physical PASS is admissible');
  if(previous&&postPass&&pass&&
     previous.tick>=pass.tick&&physics.tick>pass.tick)
   postPassDistanceM+=Math.hypot(p.x-previous.x,p.y-previous.y);
  if(previous){
   pathM+=Math.hypot(p.x-previous.x,p.y-previous.y);
   if(!p.blockedBy&&!previous.blockedBy)
    maxBrakeMps2=Math.max(maxBrakeMps2,
     (previous.speedMps-speedMps)/FIXED_DT);
   totalTurnRad+=Math.abs(delta(p.facingRad,previous.facingRad));
  }
  maxSpeedMps=Math.max(maxSpeedMps,speedMps);
  const pairs=frame.players;
  let minSpacingM=Infinity;
  for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++)
   minSpacingM=Math.min(minSpacingM,Math.hypot(
    pairs[i].x-pairs[j].x,pairs[i].y-pairs[j].y));
  if(minSpacingM<PLAYER_MIN_SEPARATION_M-1e-8)
   throw new Error('Canonical 0.98 m separation violated');
  // Recovery observation requires the ORIGINAL screen and recovery
  // assignment resulting from current actual opponent XY, never ball
  // territory or a guessed opponent.
  const recovery=frame.recoveries[scene.side];
  const screen=frame.screens[scene.side];
  const recoveryObserved=Boolean(screen&&recovery&&
    recovery.opponentId===screen.opponentId&&
    recovery.playerIds.length>0);
  const currentOpponent=recoveryObserved?
   frame.players.find(other=>other.id===screen.opponentId&&
    other.team!==scene.side&&other.role!=='goalkeeper'):null;
  const assigned=Boolean(currentOpponent&&recovery.playerIds.includes(p.id));
  // Count only consecutive, source-confirmed goalward movement of the
  // SAME assigned player against the SAME currently sampled opponent.
  if(assigned&&previous?.assignedOpponentId===currentOpponent.id&&
    physics.tick===previous.tick+1&&!p.blockedBy){
   const actualGoalSide=(p.x-previous.x)*(scene.side==='home'?-1:1);
   if(actualGoalSide>0)goalSideTravelM+=actualGoalSide;
  }
  const witnessed=scene.spec.id==='approach'?
   origin.gapM-gapM>0.25&&pathM>0.3:
   scene.spec.id==='brake'?
    !p.blockedBy&&maxSpeedMps>0.75&&
    maxSpeedMps-speedMps>0.35&&maxBrakeMps2>0:
   scene.spec.id==='turn'?totalTurnRad>0.4:
   scene.spec.id==='recovery'?recoveryObserved:
   scene.spec.id==='recovery-response'?assigned&&goalSideTravelM>0.15:
   scene.spec.id==='post-pass'?Boolean(pass&&postPassDistanceM>0.25):
   physicalContest?Boolean(pass&&opposingShoe&&
    measuredOpponentPathM>0.25):
   scene.spec.id==='support-lane'?Boolean(support&&
    supportRunPathM>0.5&&supportNetAdvanceM>0.35):
   pressureScene?Boolean(scene.spec.id==='pressure-support'&&support&&
    presser&&supportRunPathM>0.5&&supportNetAdvanceM>0.35&&
    opposingPresserPathM>0.25&&opposingPresserMovedTicks>0&&
    bodySample?.physicalActors.length===22&&
    sharedSample?.oneNativeEventQueue===true):
   opposingConvergenceScene?Boolean(opposingConvergence&&
    genuineOpposingConvergenceBodyStarts>0&&
    sharedSample?.oneNativeEventQueue===true):
   opposingFeedbackScene?Boolean(opposingFeedback&&
    bodySample?.actualNativeStarts>0&&
    bodySample?.appliedMoverResponses>0&&
    frame.actualNativeResponseCount>0&&
    sharedSample?.oneNativeEventQueue===true):
   nativeBodies?Boolean(bodySample&&bodySample.actualNativeStarts>0&&
    (!encounter||bodySample.appliedMoverResponses>0)&&
    (!sharedContacts||(sharedSample?.oneNativeEventQueue===true&&
     observedSharedFootStarts>0))):false;
  previous=Object.freeze({
   tick:physics.tick,x:p.x,y:p.y,speedMps,facingRad:p.facingRad,
   blockedBy:p.blockedBy,assignedOpponentId:assigned?currentOpponent.id:null,
   opponentXY:contestedOpponent?Object.freeze({
    x:contestedOpponent.x,y:contestedOpponent.y
   }):null,
   supportPlayerId:support?.playerId??null,
   supportLane:support?.lane??null,
   pressId:presser?.id??null,
   pressXY:presser?Object.freeze({x:presser.x,y:presser.y}):null
  });
  latest=Object.freeze({
   scenarioId:scene.spec.id,side:scene.side,focusId:p.id,
   tick:physics.tick,timeS:physics.tick*FIXED_DT,
   ball:physics.ball,
   players:frame.players,
   readout:Object.freeze({
    focusSpeedMps:speedMps,maxSpeedMps,pathM,
    distanceToBallM:gapM,distanceClosedM:origin.gapM-gapM,
    maxObservedBrakeMps2:maxBrakeMps2,totalTurnRad,
    minSpacingM,recoveryObserved,witnessed,
    observedOpponentId:currentOpponent?.id??null,
    assignedRecoveryPlayer:assigned,goalSideTravelM,
    postPassDistanceM,authenticPassTick:pass?.tick??null,
    observedReceivingShoeContact:Boolean(receivingContact),
    contestedOpponentId,measuredOpponentPathM,
    contestedPlayerGapM:contestedGapM,
    minContestedPlayerGapM:physicalContest?minContestedPlayerGapM:null,
    actualOpposingShoeTick:opposingShoe?.tick??null,
    verifiedRapierOpponentShoeStart:Boolean(opposingShoe),
    verifiedRapierPlayerBodyContact:false,
    supportPlayerId:support?.playerId??null,
    supportLane:support?.lane??null,
    supportTarget:support?.target??null,
    supportOppClearanceM:support?.clearanceM??null,
    supportTeammateClearanceM:support?.teammateClearanceM??null,
    supportRunPathM,supportNetAdvanceM,
    supportDistanceToTargetM:support?
     Math.hypot(p.x-support.target.x,p.y-support.target.y):null,
    actualOpposingPresserId:presser?.id??null,
    actualOpposingPresserSpeedMps:presser?
     Math.hypot(presser.vx,presser.vy):null,
    actualOpposingPresserPathM:opposingPresserPathM,
    actualOpposingPresserMovedTicks:opposingPresserMovedTicks,
    actualPressToRunnerM:pressToSupportM,
    actualPressToLaneM:pressToLaneM,
    actualSupportLaneOpponentClearanceM:actualLaneClearanceM,
    maxSupportClearanceReadoutErrorM,
    unstagedOriginalPlayers:pressureScene,
    authenticatedDynamicOpposition:pressureScene&&
     opposingPresserPathM>0.25&&opposingPresserMovedTicks>0,
    unstagedOpposingConvergence:opposingConvergenceScene,
    observedOpposingConvergenceActive:Boolean(actualPressContest?.active),
    observedOpposingConvergencePair:actualPressContest?.playerIds??null,
    observedOpposingConvergenceTicks:frame.actualContestActiveTicks??0,
    observedOpposingConvergenceStarts:frame.actualContestStarts??0,
    observedOpposingPresserGapM:actualPressContest?.opponentGapM??null,
    minimumNativeOpposingContestGapM:
     nearestNativeOpposingContestGapM===Infinity?
      null:nearestNativeOpposingContestGapM,
    genuineOpposingConvergenceBodyStarts,
    researchUnstagedFeedbackEnabled:opposingFeedback,
    observedOriginalFeedbackCount:frame.actualNativeResponseCount??0,
    observedOriginalFeedbackAccepted:
     frame.lastPhysicalReconciliation?.accepted===true,
    nativeBodyCount:bodySample?.physicalActors.length??0,
    nativeBodyStarts:bodySample?.actualNativeStarts??0,
    nativeBodyEnds:bodySample?.actualNativeEnds??0,
    nativeBodyLastStarts:bodySample?.currentTickStarts??0,
    nativeBodyMinPhysicalGapM:bodySample?.minPhysicalGapM??null,
    nativeBodyMaxMoverDriftM:bodySample?.maxCanonicalDriftM??null,
    nativeBodyEventSource:bodySample?
     'native-rapier-collision-event':null,
    nativeBodyPositionsFedBack:Boolean(bodySample?.physicalPositionsFedBackIntoMover),
    nativeBodyAcceptedResponses:bodySample?.appliedMoverResponses??0,
    nativeBodyActivePairs:bodySample?.activePairs??Object.freeze([]),
    nativeBodyControlledEncounter:Boolean(bodySample?.controlledEncounter),
    nativeBodyResearchColliderRadiusM:bodySample?.collisionColliderRadiusM??null,
    originalMoverResponseReason:frame.lastPhysicalReconciliation?.reason??null,
    nativeSharedOneQueue:Boolean(sharedSample?.oneNativeEventQueue),
    nativeSharedCollisionEventsLastTick:sharedSample?.nativeCollisionEventsLastTick??0,
    nativeSharedForceEventsLastTick:sharedSample?.nativeForceEventsLastTick??0,
    authenticSharedShoeStarts:observedSharedFootStarts,
    actualSharedShoeStartedIds:sharedSample?.genuineFootStarts??Object.freeze([]),
    // Foot contact is an authentic physical START but NOT an action,
    // awarded reception, a dribble or official match possession.
    verifiedSharedShoeBallStarts:observedSharedFootStarts>0,
    isCurrentCanonical22BodyWorld:Boolean(bodySample),
    // Even when a real research collider event occurs, there is no
    // authoritative player-body collision in an accepted football match.
    verifiedMatchBodyCollision:false
   }),
   readOnly:true,verifiedFootContact:Boolean(pass),
   officialMatchAction:false,officialPossession:false,
   officialMatchResult:null
  });
  return latest;
 }
 if(usesOriginalControl){
  const f=actionSession.snapshot();
  record(toPhysical(f),toMovement(f),f.priorRealPass,f.receivingContact,
   f.firstOpposingShoe);
 }else record(engine.snapshot(),mover.snapshot(),null,null,null,
  nativeBodies?engine.nativePlayerBodySnapshot():null,
  sharedContacts?engine.sharedNativeContactSnapshot():null);
 function snapshot(){if(disposed)throw new Error('Movement LAB disposed');return latest;}
 function step(){
  if(disposed)throw new Error('Movement LAB disposed');
  if(usesOriginalControl){
   const previousTick=latest.tick;
   const f=actionSession.step();
   if(f.physicsTick!==previousTick+1)
    throw new Error('Original CONTROL Rapier and mover ticks must align');
   return record(toPhysical(f),toMovement(f),f.priorRealPass,
    f.receivingContact,f.firstOpposingShoe);
  }
  const prior=engine.snapshot();
  const frame=mover.step(prior.ball.position);
  const after=nativeBodies?engine.step(frame):engine.step();
  if(after.tick!==prior.tick+1||frame.tick!==after.tick)
   throw new Error('Only current synchronized real physical ticks');
  if(opposingFeedback){
   const source=engine.nativePlayerBodySnapshot();
   mover.reconcileUnstagedNativeBodyResponse(source);
   const reconciled=mover.snapshot();
   const acknowledged=engine.acknowledgeNativePlayerResponse(reconciled);
   return record(after,reconciled,null,null,null,acknowledged,
    engine.sharedNativeContactSnapshot());
  }
  if(encounter&&nativeBodies){
   const physicalSource=engine.nativePlayerBodySnapshot();
   mover.reconcileNativeBodyResponse(physicalSource);
   const reconciled=mover.snapshot();
   const verified=engine.acknowledgeNativePlayerResponse(reconciled);
   return record(after,reconciled,null,null,null,verified,
    sharedContacts?engine.sharedNativeContactSnapshot():null);
  }
  return record(after,frame,null,null,null,
   nativeBodies?engine.nativePlayerBodySnapshot():null,
   sharedContacts?engine.sharedNativeContactSnapshot():null);
 }
 function dispose(){if(!disposed){
  disposed=true;engine?.dispose();actionSession?.dispose();
 }}
 const journalSource=actionSession??engine;
 return Object.freeze({scene,snapshot,step,dispose,
  canonicalActionJournalSnapshot:journalSource.canonicalActionJournalSnapshot,
  canonicalActionJournalLatest:journalSource.canonicalActionJournalLatest});
}

// The existing Rapier clock remains synchronized, with its unused ball hidden
// and no native shoe/body action enabled. Exactly one mover identity is active.
function createBallFreeMovementLab(RAPIER,scene,canonicalPhysicalProfile,modernAdmission){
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
