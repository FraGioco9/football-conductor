import {observeSolverCarryTouch,observedCarryPhase,carryPhaseLabel} from './native-carry-contact-events.mjs';
export {observeSolverCarryTouch};
import {observeNativeAerialDuel} from './small-sided-native-body-guard.mjs';
import {createDribbleShieldObserver,planDribbleDefender,resolveDuelActors} from './isolated-dribble-touches.mjs';
import {observeNativeShotBlock} from './defensive-intervention-selection.mjs';
// #620 — controlled actions on the CLEAN canonical same-world Rapier core.
// No legacy universal match session, opponent-lane tactical simulator or fake
// action event. Exactly one core engine and one existing 22-player mover.
import {createEngine,FIXED_DT} from './core.mjs';
import {LAB_SHOT_PROFILES} from './lab-shot-calibration.mjs';
import {createKeeperShotObserver} from './goalkeeper-save-foundation-b02.mjs';
import {CURRENT_LAB_DYNAMICS_VERSION} from './physical-receiving-cushion-m25.mjs';
import {createPhysicalFootballDecisionObserver}
 from './physical-football-decision-evidence-m23.mjs';
import {createRealPostContactBallContinuity}
 from './real-post-contact-ball-continuity-m24.mjs';
import {createRealPressuredFirstTouchObserver}
 from './real-pressured-first-touch-m26.mjs';
import {createRealSecondTouchFollowThrough}
 from './real-second-touch-follow-through-m28.mjs';
import {createNativeControlEvidenceGateM29}
 from './native-control-evidence-gate-m29.mjs';
import {createRealBallReleaseAuditM30} from './real-ball-release-audit-m30.mjs';
import {createBasicMatchRefereeB05,nativeRefereeKeeperEvidence} from './basic-match-referee-b05.mjs';
import {createBasicMatchTimelineB06,basicMatchClockB06,B06_HALF_TICKS} from './basic-match-clock-score-b06.mjs';
import {createClockState,advanceClock,recordPeriodEnd,evaluateDiagnosticTerminal,createDiagnosticEndReceipt,projectDiagnosticSportingClock} from './period-clock-a3.mjs';
import {createBasicReceiveDribbleObserverB04}
 from './basic-receive-dribble-b04.mjs';
import {createRealOpponentBallContestAuditM31}
 from './real-opponent-ball-contest-m31.mjs';
import {createPlayerMovement,INITIAL_PLAYERS} from './player-movement.mjs';
import {SMALL_SIDED_LAB_SCENARIOS,AERIAL_LAB_SCENARIOS,smallSidedSetup,supportsNativeOpenPlay}
 from './small-sided-lab-scenarios.mjs';
import {SOLO_CARRY_PHASES,validateCarryMovementIntent} from './solo-carry-phases.mjs';
import {uniformSoloCarryAttributes,validateSoloCarryAttributes}
 from './solo-carry-attribute-calibration.mjs';
import {drawPitchMarkings} from './pitch-markings.mjs';
import {createIsolatedDribbleNativeAudit} from './isolated-dribble-native-audit.mjs';
import {inspectUniformPolicyGeometry} from './player-ball-uniform-autonomous-action.mjs';
import {ACTION_LAB_SCENARIOS,SHOT_LAB_STARTS,CROSS_LAB_STARTS,SAVE_LAB_STARTS,DEFENSE_LAB_STARTS,B05_LAB_STARTS,B05B_LAB_STARTS,CARRY_LAB_STARTS,
 CHALLENGE_LAB_STARTS,CONTROL_LAB_STARTS,
 getActionLabScenario,classifyActionLabEvidence} from './action-lab-scenarios.mjs';

// UME-06D: a private match lifecycle adapter, not another movement or
// action engine. Every live tick uses the same guarded full-field native
// policy. Existing B05/B06 independently observe the original ball.
// A dead ball or half-time closes the live gate until physical restart
// support is authenticated; this adapter never fabricates a restart.
export function createNativeFullFieldSession(RAPIER,{side='home',variantIndex=0,researchHalfTicks=B06_HALF_TICKS,nativeOpeningRequired=false,diagnosticPeriodClockPolicy=null,diagnosticPeriodAuthorityPolicy=null,groundLeadEnabled=false,groundControlMode='legacy'}={}){
 if(!RAPIER||typeof RAPIER.World!=='function'||!Number.isSafeInteger(researchHalfTicks)||
    researchHalfTicks<120||researchHalfTicks>B06_HALF_TICKS||typeof nativeOpeningRequired!=='boolean')
  throw new TypeError('Native full-field session requires Rapier and bounded physical half');
 // A3-P3a is an opt-in comparison clock, not the native phase authority.
 if(diagnosticPeriodClockPolicy!==null&&(!nativeOpeningRequired||!diagnosticPeriodClockPolicy||
    typeof diagnosticPeriodClockPolicy!=='object'||Array.isArray(diagnosticPeriodClockPolicy)||
    Object.keys(diagnosticPeriodClockPolicy).some(k=>!['policyVersion','ordinaryAllowanceTicks'].includes(k))))
  throw new TypeError('A3 diagnostic clock requires authenticated opening and explicit policy');
 const a=diagnosticPeriodAuthorityPolicy;
 // Explicit asymmetric lengths are bounded diagnostic fixtures only; the
 // legacy live-tick gates and all official period lengths remain unchanged.
 const secondPeriodTicks=a?.secondPeriodTicks??researchHalfTicks;
 if(a!==null&&(!nativeOpeningRequired||diagnosticPeriodClockPolicy!==null||!a||typeof a!=='object'||Array.isArray(a)||
    Object.keys(a).some(k=>!['policyVersion','ordinaryAllowanceTicks','physicalBudgetTicks','neutralEnvelope','maxContinuationTicks','secondPeriodTicks'].includes(k))||
    !Number.isSafeInteger(secondPeriodTicks)||secondPeriodTicks<120||secondPeriodTicks>B06_HALF_TICKS||
    !Number.isSafeInteger(a.physicalBudgetTicks)||a.physicalBudgetTicks<researchHalfTicks+secondPeriodTicks||
    !Number.isSafeInteger(a.maxContinuationTicks)||a.maxContinuationTicks<0||!a.neutralEnvelope||
    Object.keys(a.neutralEnvelope).length!==4||!['maxAbsX','maxAbsY','maxHeight','maxSpeed'].every(k=>Number.isFinite(a.neutralEnvelope[k])&&a.neutralEnvelope[k]>=0)))
  throw new TypeError('A3 authority requires exclusive bounded test policy and explicit neutral envelope');
 const authority=a===null?null:Object.freeze({physicalBudgetTicks:a.physicalBudgetTicks,maxContinuationTicks:a.maxContinuationTicks,neutralEnvelope:Object.freeze({...a.neutralEnvelope})});
 let comparisonClock=a!==null?createClockState({policyVersion:a.policyVersion,ordinaryAllowanceTicks:a.ordinaryAllowanceTicks,nominalPeriodTicks:[researchHalfTicks,secondPeriodTicks]}):diagnosticPeriodClockPolicy===null?null:createClockState({
  ...diagnosticPeriodClockPolicy,nominalPeriodTicks:[researchHalfTicks,researchHalfTicks]});
 let comparisonBlocked=null,endReceipt=null,continuation=null,stagedEnd=null;
 const authorityRead=authority?()=>Object.freeze({state:stagedEnd?.state??comparisonClock,blocked:comparisonBlocked,endReceipt:stagedEnd?.endReceipt??endReceipt,physicalBudgetTicks:authority.physicalBudgetTicks}):null;
 function comparisonSnapshot(){
  return Object.freeze({state:comparisonClock,projection:projectDiagnosticSportingClock(comparisonClock),blocked:comparisonBlocked,
   diagnosticOnly:true,controlsNativePhases:authority!==null,lawfulWhistleVerified:false,
   ...(authority?{endReceipt}:{} )});
 }
 const id='full-field-native',fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
 const engine=createEngine(RAPIER,fixture.ball,{
  diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,diagnosticSmallSidedVariantIndex:variantIndex,
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,
  diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,diagnosticGroundLeadEnabled:groundLeadEnabled,diagnosticGroundControlMode:groundControlMode,diagnosticNativeHalfTicks:researchHalfTicks,
  diagnosticNativeOpeningRequired:nativeOpeningRequired,diagnosticPeriodAuthority:authorityRead
 });
 try{
  const mover=createPlayerMovement({researchSmallSidedSituation:id,researchSmallSidedSide:side,
   researchSmallSidedVariantIndex:variantIndex,researchSmallSidedBodyFeedback:true,researchCollectiveApproaches:true,
   researchNativeFundamentals:engine.nativeFundamentalsSnapshot()});
  const ledger=createBasicMatchTimelineB06({b06bRealHalftimePause:true,nativeHalfTicks:researchHalfTicks,nativeOpeningRequired,diagnosticPeriodAuthority:authorityRead});
  let disposed=false,phase=nativeOpeningRequired?'opening-awaiting-native-placement':'first-half',playedTicks=0,secondHalfStarted=false,latest;
  function observeComparison(tick,timeline,evidence,restartTake,physics){
   if(!comparisonClock||comparisonBlocked||tick===0)return;
   const prior=comparisonClock;
   // Unknown native ownership or allowance stops this comparison only.
   const block=(reason,eventTick=null)=>{
    comparisonBlocked=Object.freeze({reason,sourcePhysicsTick:tick,eventTick,
     lastAcceptedClockTick:comparisonClock.physicalTick,lastAcceptedLiveTicks:comparisonClock.totalLiveTicks,
     observedNativeLiveTicks:playedTicks,originalBoundaryEvent:eventTick===evidence.lastEvent?.tick?evidence.lastEvent:null});
    if(authority)phase='diagnostic-clock-blocked';
   };
   let input;
   if(prior.phase==='awaiting-period'){
    if(restartTake){
     const opening=prior.periodIndex===-1;
     const expected=opening?'opening':'second-half';
     const verified=opening?timeline.nativeOpeningTake:timeline.nativeHalfTake;
     if(restartTake.periodRestart!==expected||verified!==restartTake)
      throw new Error('A3 period start requires original accepted ledger take');
     input={kind:'period-start',startSource:expected+':'+tick};
     continuation=null;
    }else input={kind:'outside'};
   }else if(playedTicks===latest.playedTicks+1){
    const event=evidence.lastEvent?.tick===tick?evidence.lastEvent:null;
    if(event){
     if(timeline.lastNativeBoundaryEvent!==event)
      throw new Error('A3 boundary requires accepted original B05/B06 event');
     if(!event.restart.ready||!Object.hasOwn(prior.policy.ordinaryAllowanceTicks,event.restart.type)){
      block('unclassified-native-boundary',event.tick);return;
     }
    }
    input={kind:'live',boundaryKind:event?.restart.type??null};
   }else{
    const episode=prior.episode;
    if(!episode||timeline.lastNativeBoundaryEvent?.tick!==episode.eventTick||
       timeline.lastPhysicalRestart?.sourceEventTick!==episode.eventTick||
       restartTake&&(timeline.lastPhysicalSetPiece!==restartTake||restartTake.sourceEventTick!==episode.eventTick))
     throw new Error('A3 dead-ball interval requires original accepted placement/take identity');
    input={kind:'dead-ball',episodeTick:episode.eventTick,take:restartTake!==null};
   }
   comparisonClock=advanceClock(prior,{tick,...input});
   if(comparisonClock.totalLiveTicks!==playedTicks)
    throw new Error('A3 comparison and original native live clocks disagree');
   if(authority){
    if(comparisonClock.phase==='period-active'){
     const fresh=evidence.lastEvent?.tick===tick?evidence.lastEvent:null;
     const ball=physics.ball,env=authority.neutralEnvelope;
     // Explicit test-only neutral envelope. No native threat/penalty law
     // source exists yet; outside this envelope the diagnostic fails closed.
     const neutral=!comparisonClock.episode&&Math.abs(ball.position.x)<=env.maxAbsX&&
      Math.abs(ball.position.y)<=env.maxAbsY&&ball.position.z<=env.maxHeight&&Math.hypot(...Object.values(ball.velocity))<=env.maxSpeed;
     // A verified take on the target interval is already executed, not a
     // newly entitled attack and not a cancelled restart. Count it once.
     const classification=fresh?'boundary':comparisonClock.lastInterval.kind==='dead-ball'?'dead-ball':neutral?'neutral':'unknown';
     const decision=evaluateDiagnosticTerminal(comparisonClock,{classification,continuation,maxContinuationTicks:authority.maxContinuationTicks});
     continuation=decision.continuation;
     if(decision.decision==='blocked'){block(decision.reason,fresh?.tick??null);return;}
     if(decision.decision==='end'){
      const cancelled=comparisonClock.episode?timeline.lastNativeBoundaryEvent:null;
      const terminal=createDiagnosticEndReceipt(comparisonClock,decision,cancelled);
      // Stage the same immutable receipt for validation by every consumer.
      // Do not publish a completed clock if either consumer rejects it.
      stagedEnd=terminal;
      try{
       engine.recordDiagnosticPeriodEnd(terminal.endReceipt,{validateOnly:true});
       ledger.recordDiagnosticPeriodEnd(terminal.endReceipt,{validateOnly:true});
      }catch(error){stagedEnd=null;block('shared-period-end-receipt-rejected',cancelled?.tick??null);return;}
      try{
       engine.recordDiagnosticPeriodEnd(terminal.endReceipt);ledger.recordDiagnosticPeriodEnd(terminal.endReceipt);
      }catch(error){stagedEnd=null;block('shared-period-end-commit-failed',cancelled?.tick??null);return;}
      comparisonClock=terminal.state;endReceipt=terminal.endReceipt;stagedEnd=null;
      phase=comparisonClock.phase==='complete'?'full-time':'half-time-awaiting-native-restart';
     }
    }
    if(tick>=authority.physicalBudgetTicks&&comparisonClock.phase!=='complete')block('diagnostic-physical-budget-exhausted');
    return;
   }
   if(phase==='half-time-awaiting-native-restart'||phase==='full-time'){
    // Legacy live-tick gates are unchanged. Only record their observed
    // diagnostic endpoint if the comparison minimum is satisfied.
    if(comparisonClock.minimumTargetTicks===null||
       comparisonClock.periodSportingTicks<comparisonClock.minimumTargetTicks){
     block('legacy-period-end-before-comparison-target');return;
    }
    comparisonClock=recordPeriodEnd(comparisonClock,{tick,decisionSource:'legacy-diagnostic-'+phase+':'+tick});
   }
  }
  function observe(physics,frame,restartTake=null){
   const placement=latest?.physicalRestart??null;
   const foot=engine.footContactSnapshot(),raw=engine.uniformAutonomousActionSnapshot();
   const action=raw?.tick===physics.tick&&physics.tick>0?raw:null;
   const keepers=engine.nativeKeeperSnapshots();
   const evidence=engine.nativeMatchRefereeSnapshot();
   let timeline=ledger.observe({physics,refereeEvidence:evidence});
   if(engine.nativePlayedTicksSnapshot()!==playedTicks||playedTicks>physics.tick||
      latest&&(physics.tick!==latest.tick+1||playedTicks<latest.playedTicks||playedTicks-latest.playedTicks>1))
    throw new Error('Native physical and session clocks disagree');
   if(restartTake){
    if(restartTake.periodRestart==='opening'){
     timeline=ledger.recordNativeOpeningTake({physicsTick:physics.tick,playedTicks,take:restartTake,foot,solver:engine.footContactSolverSnapshot()});
    }else if(restartTake.periodRestart==='second-half'){
     timeline=ledger.recordNativeHalfTake({physicsTick:physics.tick,playedTicks,take:restartTake,foot,solver:engine.footContactSolverSnapshot()});
     secondHalfStarted=true;
    }else timeline=ledger.recordSetPiece({physicsTick:physics.tick,take:restartTake});
    phase=secondHalfStarted?'second-half':'first-half';
   }
   if((phase==='dead-ball-placed-awaiting-native-take')!==(timeline.nativeRestartAwaitingTake||timeline.nativeHalfAwaitingTake||timeline.nativeOpeningAwaitingTake===true))
    throw new Error('Native session and ledger disagree on pending physical take');
   if(!authority&&playedTicks===2*researchHalfTicks&&secondHalfStarted){
    timeline=ledger.recordNativeFullTime({physicsTick:physics.tick,playedTicks});phase='full-time';
   }else if(timeline.outstandingDeadBall)phase='dead-ball-awaiting-native-restart';
   else if(!authority&&playedTicks===researchHalfTicks&&!secondHalfStarted&&phase!=='dead-ball-placed-awaiting-native-take')phase='half-time-awaiting-native-restart';
   observeComparison(physics.tick,timeline,evidence,restartTake,physics);
   if(authority&&endReceipt?.tick===physics.tick)timeline=ledger.snapshot();
   latest=Object.freeze({
    ...(comparisonClock?{a3ClockComparison:comparisonSnapshot()}:{}),
    tick:physics.tick,ball:physics.ball,players:frame.players,starts:foot.started,action,
    contactEvidence:physics.tick>0?Object.freeze({foot,solver:engine.footContactSolverSnapshot()}):null,
    nativeCarryContactEvents:engine.nativeCarryContactEventsSnapshot(),
    control:engine.collectiveControlSnapshot(),keepers,reception:engine.latestLabReceptionSnapshot(),
    body:engine.smallSidedBodyGuardSnapshot(),decisions:frame.smallSidedMovementDecisions,
    activeIds:fixture.activeIds,phase,playedTicks,
    allowedFundamentals:engine.nativeFundamentalsSnapshot(),
    movementFundamentals:mover.nativeFundamentalsSnapshot(),
    permittedAerialSurfaces:engine.nativeAerialSurfacesSnapshot(),
    clock:Object.freeze({...basicMatchClockB06(playedTicks),phase,
     originalPhysicsSourceTick:physics.tick,pausedPhysicsTicks:physics.tick-playedTicks,
     abbreviatedResearchRun:researchHalfTicks!==B06_HALF_TICKS,
     halfTimeRestartVerified:secondHalfStarted,completedMatchVerified:false}),
    referee:authority&&endReceipt?.tick===physics.tick?engine.nativeMatchRefereeSnapshot():evidence,timeline,provisionalScore:timeline.provisionalScore,
    pendingRestart:['full-time','half-time-awaiting-native-restart','diagnostic-clock-blocked'].includes(phase)?null:phase==='dead-ball-placed-awaiting-native-take'&&placement?.periodRestart?null:
     timeline.outstandingDeadBall||phase==='dead-ball-placed-awaiting-native-take'?evidence.lastEvent.restart:null,
    physicalRestart:authority&&endReceipt?.tick===physics.tick&&endReceipt.boundaryEvent?null:placement,restartTake:restartTake??latest?.restartTake??null,throwHands:engine.nativeThrowHandsSnapshot(),
    matchAuthority:false,officialMatchResult:null,officialPossession:false,
    completeFootballGameplayVerified:false,realFull90MinutesVerified:false,
    boundedTwoPeriodsVerified:phase==='full-time',attackPolarity:engine.nativeAttackPolaritySnapshot(),nativeHalfFormationPhase:frame.nativeHalfFormationPhase??null,
    directionSwitchVerified:secondHalfStarted&&engine.nativeAttackPolaritySnapshot()===-1
   });
   return latest;
  }
  observe(engine.snapshot(),mover.snapshot());
  function snapshot(){if(disposed)throw new Error('Native full-field session disposed');return latest;}
  function step(){
   if(disposed)throw new Error('Native full-field session disposed');
   if(!['first-half','second-half'].includes(phase))throw new Error('Native full-field live play paused pending authenticated restart or full-time');
   const prior=engine.snapshot(),control=engine.collectiveControlSnapshot();
   let frame=mover.step(prior.ball.position,null,null,prior.ball.velocity,null,false,false,null,null,null,control,null,engine.nativeAttackPolaritySnapshot(),null,null,null,engine.groundLeadDeliverySnapshot());
   const physics=engine.step(frame);
   mover.reconcileSmallSidedNativeBodyResponse(engine.smallSidedBodyGuardSnapshot());
   frame=mover.snapshot();engine.acknowledgeSmallSidedBodyFeedback(frame);
   if(physics.tick!==latest.tick+1||frame.tick!==physics.tick)throw new Error('Native match requires consecutive physical 60Hz ticks');
   playedTicks++;
   return observe(physics,frame);
  }
  function placeRestart(){
   if(disposed)throw new Error('Native full-field session disposed');
   if(phase!=='dead-ball-awaiting-native-restart'||!latest.pendingRestart?.ready)
    throw new Error('Native restart placement requires a verified ready boundary ticket');
   const event=latest.referee.lastEvent,placement=engine.applyBasicRestartAtBoundary(event);
   const referee=engine.nativeMatchRefereeSnapshot();
   const timeline=ledger.recordRestart({physicsTick:latest.tick,refereeEvidence:referee,physicalRestart:placement});
   phase='dead-ball-placed-awaiting-native-take';
   latest=Object.freeze({...latest,ball:engine.snapshot().ball,
    control:engine.collectiveControlSnapshot(),keepers:engine.nativeKeeperSnapshots(),
    action:null,starts:Object.freeze([]),contactEvidence:null,nativeCarryContactEvents:Object.freeze([]),reception:null,phase,
    clock:Object.freeze({...latest.clock,phase}),referee,timeline,
    provisionalScore:timeline.provisionalScore,physicalRestart:placement,
    pendingRestart:event.restart});
   return latest;
  }
  function placeOpening(){
   if(disposed)throw new Error('Native full-field session disposed');
   if(!nativeOpeningRequired||phase!=='opening-awaiting-native-placement')throw new Error('Native opening placement requires original tick zero');
   const placement=engine.placeNativeOpening(),timeline=ledger.recordNativeOpeningPlacement({physicsTick:latest.tick,playedTicks,placement});
   phase='dead-ball-placed-awaiting-native-take';
   latest=Object.freeze({...latest,ball:engine.snapshot().ball,
    control:engine.collectiveControlSnapshot(),keepers:engine.nativeKeeperSnapshots(),
    action:null,starts:Object.freeze([]),contactEvidence:null,nativeCarryContactEvents:Object.freeze([]),reception:null,phase,
    clock:Object.freeze({...latest.clock,phase}),referee:engine.nativeMatchRefereeSnapshot(),timeline,
    physicalRestart:placement,pendingRestart:null});
   return latest;
  }
  function placeSecondHalf(){
   if(disposed)throw new Error('Native full-field session disposed');
   if(phase!=='half-time-awaiting-native-restart')throw new Error('Native second-half placement requires exact half-time');
   const placement=engine.placeNativeSecondHalf(),timeline=ledger.recordNativeHalfPlacement({physicsTick:latest.tick,playedTicks,placement});
   phase='dead-ball-placed-awaiting-native-take';
   latest=Object.freeze({...latest,ball:engine.snapshot().ball,
    control:engine.collectiveControlSnapshot(),keepers:engine.nativeKeeperSnapshots(),
    action:null,starts:Object.freeze([]),contactEvidence:null,nativeCarryContactEvents:Object.freeze([]),reception:null,phase,
    clock:Object.freeze({...latest.clock,phase}),referee:engine.nativeMatchRefereeSnapshot(),timeline,
    physicalRestart:placement,pendingRestart:null,attackPolarity:engine.nativeAttackPolaritySnapshot()});
   return latest;
  }
  function advanceRestart(){
   if(disposed)throw new Error('Native full-field session disposed');
   if(phase!=='dead-ball-placed-awaiting-native-take'||!latest.physicalRestart)
    throw new Error('Native restart requires a placed ready ticket');
   const placement=latest.physicalRestart,prior=engine.snapshot(),control=engine.collectiveControlSnapshot();
   let frame=mover.step(prior.ball.position,null,null,prior.ball.velocity,null,false,false,null,null,null,control,placement,engine.nativeAttackPolaritySnapshot());
   const physics=engine.step(frame,placement);
   mover.reconcileSmallSidedNativeBodyResponse(engine.smallSidedBodyGuardSnapshot());
   frame=mover.snapshot();engine.acknowledgeSmallSidedBodyFeedback(frame);
   if(physics.tick!==latest.tick+1||frame.tick!==physics.tick)throw new Error('Native restart requires consecutive physical 60Hz ticks');
   const take=engine.nativeRestartTakeSnapshot();
   return observe(physics,frame,take?.tick===physics.tick?take:null);
  }
  function dispose(){if(!disposed){disposed=true;engine.dispose();}}
  return Object.freeze({snapshot,step,placeRestart,placeSecondHalf,advanceRestart,dispose,
   canonicalActionJournalSnapshot:engine.canonicalActionJournalSnapshot,
   canonicalActionJournalLatest:engine.canonicalActionJournalLatest,
   ...(nativeOpeningRequired?{placeOpening}:{})});
 }catch(error){engine.dispose();throw error;}
}

// Visible exercise configuration is independent of the action engine.
export function resolveInlineActionLabOptions(id,{archiveMode=false,duelTackleProfile='mixed'}={}){
 if(typeof archiveMode!=='boolean')throw new TypeError('Known LAB surface mode required');
 const aerial=AERIAL_LAB_SCENARIOS.some(s=>s.id===id);
 const collectiveApproaches=aerial||(!archiveMode&&supportsNativeOpenPlay(id)&&id!=='keeper-1v1'&&duelTackleProfile==='mixed');
 return Object.freeze({
  bodyGuardEnabled:collectiveApproaches||!['carry-solo','pass-pair','cross-pair','shot-solo'].includes(id),
  collectiveApproaches,
  keeperSingleShot:!archiveMode&&id==='keeper-1v1',
  directedDribble:!archiveMode&&id==='dribble-1v1'&&!collectiveApproaches,
  duelTackleProfile,
  historicalCarryPhysics:false,
  historicalEvidenceBaseline:false
 });
}

// #893: LAB inputs only. The five 3s stages request pace changes,
// never schedule a shoe strike, ball impulse, or guaranteed speed.
// Brake exercise requests a normal Moderate run for 3s and then holds
// the stop intent. Recovery remains a shared engine decision, not a LAB event.
export const CARRY_BRAKE_REQUEST_TICK=180;
export function carryBrakeLabIntent(side,tick){
 if(!['home','away'].includes(side)||!Number.isSafeInteger(tick)||tick<0)
  throw new TypeError('Known Carry LAB side and nonnegative tick required');
 return validateCarryMovementIntent({phase:'moderate',
  heading:{x:side==='home'?1:-1,y:0},stop:tick>=CARRY_BRAKE_REQUEST_TICK});
}
export const CARRY_PACE_LAB_STAGES=Object.freeze(['control','moderate','sprint','moderate','control']);
export function carryPaceLabIntent(side,tick){
 if(!['home','away'].includes(side)||!Number.isSafeInteger(tick)||tick<0)
  throw new TypeError('Known Carry LAB side and nonnegative tick required');
 return validateCarryMovementIntent({phase:CARRY_PACE_LAB_STAGES[Math.min(4,Math.floor(tick/180))],
  heading:{x:side==='home'?1:-1,y:0},stop:false});
}
export const CARRY_MOVEMENT_LABS=Object.freeze([
 Object.freeze({id:'brake',title:'Brake',durationTicks:540}),
 Object.freeze({id:'turn',title:'Turn · Control',phase:'control',durationTicks:420}),
 Object.freeze({id:'turn-moderate',title:'Turn · Moderate',phase:'moderate',durationTicks:420}),
 Object.freeze({id:'turn-sprint',title:'Turn · Sprint',phase:'sprint',durationTicks:420}),
 Object.freeze({id:'change-pace',title:'Change pace',durationTicks:900})
]);
export function isCarryTurnLab(id){
 return CARRY_MOVEMENT_LABS.some(s=>s.id===id&&s.phase!==undefined);
}
export function carryTurnLabIntent(side,tick,phase='control'){
 if(!['home','away'].includes(side)||!Number.isSafeInteger(tick)||tick<0||!SOLO_CARRY_PHASES.includes(phase))
  throw new TypeError('Known Carry LAB side, pace and nonnegative tick required');
 const dir=side==='home'?1:-1;
 return validateCarryMovementIntent({phase,
  heading:tick<120?{x:dir,y:0}:tick<300?{x:0,y:dir}:{x:-dir,y:0},stop:false});
}
export function carryMovementLabIntent(id,side,tick){
 if(id==='brake')return carryBrakeLabIntent(side,tick);
 if(id==='change-pace')return carryPaceLabIntent(side,tick);
 const exercise=CARRY_MOVEMENT_LABS.find(s=>s.id===id&&s.phase!==undefined);
 if(exercise)return carryTurnLabIntent(side,tick,exercise.phase);
 throw new TypeError('Known Carry movement LAB required');
}
// Current request, canonical accepted movement and independently measured
// physical results are different evidence. A missed acquisition is visible
// as accepted=false, not a fictional phase transition or controlled ball.
export function observeExplicitCarryMovement({tick,requested,actor,decision,ball,priorActor=null,priorBallVelocity=null,priorBallPosition=null,action=null,contactEvents=[]}={}){
 const intent=validateCarryMovementIntent(requested);
 if(!intent||!Number.isSafeInteger(tick)||tick<1||!actor?.id||
    ![actor.x,actor.y,actor.vx,actor.vy,ball?.position?.x,ball?.position?.y,
     ball?.velocity?.x,ball?.velocity?.y].every(Number.isFinite))
  throw new TypeError('Same-tick observed Carry movement sample required');
 const applied=decision?.id===actor.id&&decision.tick===tick&&decision.kind==='carry-ball'&&
  decision.originalCanonicalMover===true&&decision.readOnly===true&&
  decision.carryIntent?.phase===intent.phase&&decision.carryIntent.stop===intent.stop&&
  decision.carryIntent.heading?.x===intent.heading.x&&decision.carryIntent.heading?.y===intent.heading.y&&
  decision.carryPhase===intent.phase;
 const playerSpeedMps=Math.hypot(actor.vx,actor.vy),ballSpeedMps=Math.hypot(ball.velocity.x,ball.velocity.y);
 const priorSpeed=[priorActor?.vx,priorActor?.vy].every(Number.isFinite)?Math.hypot(priorActor.vx,priorActor.vy):null;
 const priorBallSpeed=[priorBallVelocity?.x,priorBallVelocity?.y].every(Number.isFinite)?Math.hypot(priorBallVelocity.x,priorBallVelocity.y):null;
 const executed=action?.tick===tick&&action.playerId===actor.id&&action.action==='carry'&&
  action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&action.nativeShoeContactVerified===true;
 const solver=contactEvents.filter(e=>e.id===actor.id&&e.tick===tick&&e.kind==='carry'&&
  e.source==='native-solver-contact'&&e.additionalImpulseApplied===false);
 return Object.freeze({tick,actorId:actor.id,requested:intent,accepted:applied,
  appliedPhase:applied?decision.carryPhase:null,
  cycleStage:applied?decision.carryCycle?.stage??null:null,
  witnessTick:applied?decision.carryCycle?.witnessTick??null:null,
  playerSpeedMps,ballSpeedMps,gapM:Math.hypot(actor.x-ball.position.x,actor.y-ball.position.y),
  playerSpeedChangeMps:priorSpeed===null?null:playerSpeedMps-priorSpeed,
  ballSpeedChangeMps:priorBallSpeed===null?null:ballSpeedMps-priorBallSpeed,
  playerStepM:[priorActor?.x,priorActor?.y].every(Number.isFinite)?Math.hypot(actor.x-priorActor.x,actor.y-priorActor.y):null,
  ballStepM:[priorBallPosition?.x,priorBallPosition?.y].every(Number.isFinite)?Math.hypot(ball.position.x-priorBallPosition.x,ball.position.y-priorBallPosition.y):null,
  bodyTurnRad:[actor.facingRad,priorActor?.facingRad].every(Number.isFinite)?
   Math.abs(Math.atan2(Math.sin(actor.facingRad-priorActor.facingRad),Math.cos(actor.facingRad-priorActor.facingRad))):null,
  appliedCarryAction:executed,executedPhase:executed?action.decisionContext?.nativeCarryTouch?.phaseProposal?.phase??null:null,
  solverCarryTouches:solver.length,officialPossession:false});
}
// Accumulate only consecutive observed ticks. No extra physics step, no
// touch inferred from proximity and no possession inferred from joint rest.
export function accumulateExplicitCarryMovement(previous,o){
 if(!o||!Number.isSafeInteger(o.tick)||o.tick<1||
    (previous&&(previous.lastTick+1!==o.tick||previous.actorId!==o.actorId)))
  throw new TypeError('Consecutive observed Carry ticks required');
 const p=previous??{};
 const effective=o.appliedCarryAction||o.solverCarryTouches>0;
 const touches=(p.effectiveTouches??0)+Number(effective);
 const firstTouchTick=p.firstTouchTick??(effective?o.tick:null);
 const lastTouchTick=effective?o.tick:p.lastTouchTick??null;
 const jointRest=o.requested.stop&&o.playerSpeedMps<=.12&&o.ballSpeedMps<=.12&&o.gapM<=.85;
 const jointRestTicks=jointRest?(p.jointRestTicks??0)+1:0;
 const dv=o.playerSpeedChangeMps??0;
 return Object.freeze({actorId:o.actorId,lastTick:o.tick,samples:(p.samples??0)+1,
  acceptedTicks:(p.acceptedTicks??0)+Number(o.accepted),
  playerPathM:(p.playerPathM??0)+(o.playerStepM??0),ballPathM:(p.ballPathM??0)+(o.ballStepM??0),
  totalBodyTurnRad:(p.totalBodyTurnRad??0)+(o.bodyTurnRad??0),
  peakPlayerMps:Math.max(p.peakPlayerMps??0,o.playerSpeedMps),peakBallMps:Math.max(p.peakBallMps??0,o.ballSpeedMps),
  peakGapM:Math.max(p.peakGapM??0,o.gapM),
  peakAccelerationMps2:Math.max(p.peakAccelerationMps2??0,dv/FIXED_DT),
  peakDecelerationMps2:Math.max(p.peakDecelerationMps2??0,-dv/FIXED_DT),
  appliedTouches:(p.appliedTouches??0)+Number(o.appliedCarryAction),
  solverTouches:(p.solverTouches??0)+o.solverCarryTouches,effectiveTouches:touches,
  firstTouchTick,lastTouchTick,meanTouchGapS:touches>1?(lastTouchTick-firstTouchTick)*FIXED_DT/(touches-1):null,
  jointRestTicks,longestJointRestTicks:Math.max(p.longestJointRestTicks??0,jointRestTicks),
  officialPossession:false});
}
// Read-only directional episode evidence. A heading request is not a turn
// completed: measure old-line overrun and real observed body/ball directions.
// Zero velocity has no direction. A genuine applied touch is distinct from
// sustained travel in the new direction, and neither proves possession.
export function observeCarryTurnEpisode(previous,{priorIntent,observation,actor,ball,priorActor,priorBallPosition}){
 const requested=observation?.requested,old=priorIntent?.heading;
 if(!requested||requested.stop||!old||priorIntent.stop)return null;
 const u=requested.heading;
 const changed=old.x*u.x+old.y*u.y<1-1e-6;
 if(!changed&&!previous)return null;
 if(![actor?.x,actor?.y,actor?.vx,actor?.vy,actor?.facingRad,ball?.position?.x,ball?.position?.y,
   ball?.velocity?.x,ball?.velocity?.y,priorActor?.x,priorActor?.y,priorBallPosition?.x,priorBallPosition?.y].every(Number.isFinite))
  throw new TypeError('Observed Carry Turn body and sphere samples required');
 const entrySpeed=[priorActor?.vx,priorActor?.vy].every(Number.isFinite)?Math.hypot(priorActor.vx,priorActor.vy):null;
 const fresh=changed?{requestTick:observation.tick,heading:u,oldHeading:old,
  entryPlayerSpeedMps:entrySpeed,minPlayerSpeedMps:entrySpeed,peakOldLinePlayerM:0,
  originPlayer:Object.freeze({x:priorActor.x,y:priorActor.y}),originBall:Object.freeze({x:priorBallPosition.x,y:priorBallPosition.y}),
  playerPathM:0,ballPathM:0,peakGapM:0,peakOldLineBallM:0,firstTouchTick:null,firstRedirectTick:null,
  alignedMovingTicks:0}:previous;
 if(!changed&&fresh.lastTick+1!==observation.tick)throw new TypeError('Consecutive Turn observations required');
 const angle=(x,y)=>Math.hypot(x,y)>.12?Math.abs(Math.atan2(u.x*y-u.y*x,u.x*x+u.y*y))*180/Math.PI:null;
 const facingErrorDeg=angle(Math.cos(actor.facingRad),Math.sin(actor.facingRad));
 const playerErrorDeg=angle(actor.vx,actor.vy),ballErrorDeg=angle(ball.velocity.x,ball.velocity.y);
 const touched=observation.appliedCarryAction===true;
 const firstTouchTick=fresh.firstTouchTick??(touched?observation.tick:null);
 const firstRedirectTick=fresh.firstRedirectTick??(touched&&ballErrorDeg!==null&&ballErrorDeg<=45?observation.tick:null);
 const aligned=firstRedirectTick!==null&&[facingErrorDeg,playerErrorDeg,ballErrorDeg].every(x=>x!==null&&x<=45);
 const drift=(ball.position.x-fresh.originBall.x)*fresh.oldHeading.x+(ball.position.y-fresh.originBall.y)*fresh.oldHeading.y;
 const playerDrift=(actor.x-fresh.originPlayer.x)*fresh.oldHeading.x+(actor.y-fresh.originPlayer.y)*fresh.oldHeading.y;
 const playerSpeed=Math.hypot(actor.vx,actor.vy);
 return Object.freeze({...fresh,lastTick:observation.tick,facingErrorDeg,playerErrorDeg,ballErrorDeg,
  minPlayerSpeedMps:Math.min(fresh.minPlayerSpeedMps??playerSpeed,playerSpeed),
  peakOldLinePlayerM:Math.max(fresh.peakOldLinePlayerM,playerDrift),
  playerPathM:fresh.playerPathM+(observation.playerStepM??0),ballPathM:fresh.ballPathM+(observation.ballStepM??0),
  peakGapM:Math.max(fresh.peakGapM,observation.gapM),peakOldLineBallM:Math.max(fresh.peakOldLineBallM,drift),
  firstTouchTick,firstRedirectTick,alignedMovingTicks:aligned?fresh.alignedMovingTicks+1:0,
  officialPossession:false});
}

export function createControlledActionLab(RAPIER,id,{
 shotSide='home',shotLane='open',carrySide='home',controlScene='receive',
 controlSide='home',controlDecisionEnabled=true,
 challengeSide='away',challengeScene='contact',variantIndex=0,
 bodyGuardEnabled=false,collectiveApproaches=false,keeperSingleShot=false,directedDribble=false,duelTackleProfile='mixed',soloShoeWidthScale=1,
 soloShoeLengthScale=1,soloRecoveryStepScale=1,
 soloSprintCadenceScale=1,soloSprintLateralTrackScale=1,
 soloSprintActiveFootReleaseM=0,intentDrivenSoloCarry=false,soloCarryLockedPhase=null,
 carryRunwayStart=false,nativeFixedCarryResearch=false,bodyRelativeCarryStance=false,nativeSoleBrakeTrial=false,
 nativeFixedSprintLongStride=false,soloSprintPursuitLeadM=0,
 soloCarryPlayerAttributes=null,historicalEvidenceBaseline=false,historicalCarryPhysics=false,shotProfile='power',firstTimeShot=false,groundLeadEnabled=false,movingGroundReceiver=false,groundControlMode='legacy'
}={}){
 if(!RAPIER||typeof RAPIER.World!=='function')
  throw new TypeError('Rapier required for real Action LAB');
 const aerialLab=['header-pair','chest-control','aerial-foot-control','aerial-duel','lofted-pass','volley-solo','keeper-high-cross','keeper-high-intercept','lofted-short','lofted-switch'].includes(id);
 if(aerialLab){bodyGuardEnabled=true;collectiveApproaches=true;}
 if(typeof collectiveApproaches!=='boolean'||(collectiveApproaches&&(!supportsNativeOpenPlay(id)||!bodyGuardEnabled||keeperSingleShot||directedDribble||duelTackleProfile!=='mixed')))
  throw new TypeError('Native open play requires guarded participants without isolated overrides');
 if(typeof nativeSoleBrakeTrial!=='boolean'||nativeSoleBrakeTrial&&
    (id!=='carry-solo'||!bodyGuardEnabled||!collectiveApproaches||!carryRunwayStart||
     !bodyRelativeCarryStance||soloCarryLockedPhase!==null||nativeFixedCarryResearch||
     intentDrivenSoloCarry||historicalEvidenceBaseline||historicalCarryPhysics))
  throw new TypeError('Live sole Brake trial requires current isolated paired Carry');
 if(typeof carryRunwayStart!=='boolean'||
    (carryRunwayStart&&id!=='carry-solo'))
  throw new TypeError('Long-running pre-kickoff runway only for Solo Carry');
 if(typeof bodyRelativeCarryStance!=='boolean'||bodyRelativeCarryStance&&
    (!(id==='carry-solo'&&carryRunwayStart)||soloCarryLockedPhase!==null||
     nativeFixedCarryResearch||intentDrivenSoloCarry||historicalEvidenceBaseline||historicalCarryPhysics))
  throw new TypeError('Body-relative stance is restricted to current Carry movement exercises');
 if(![0,0.06,0.1].includes(soloSprintActiveFootReleaseM)||
    (soloSprintActiveFootReleaseM!==0&&(
     !nativeFixedCarryResearch||soloCarryLockedPhase!=='sprint'||
     id!=='carry-solo'||nativeFixedSprintLongStride||bodyGuardEnabled||
     soloSprintCadenceScale!==1||soloSprintLateralTrackScale!==1||
     soloShoeWidthScale!==1||soloShoeLengthScale!==1||
     soloRecoveryStepScale!==1)))
  throw new TypeError('Native active-foot release is Sprint research only');
 if(![0,0.25].includes(soloSprintPursuitLeadM)||
    (soloSprintPursuitLeadM!==0&&(
     id!=='carry-solo'||!nativeFixedCarryResearch||
     soloCarryLockedPhase!=='sprint'||
     soloSprintActiveFootReleaseM!==0.06||
     nativeFixedSprintLongStride||bodyGuardEnabled||
     soloSprintCadenceScale!==1||soloSprintLateralTrackScale!==1)))
  throw new TypeError('Adaptive pursuit only for source-authenticated native Sprint');
 if(typeof nativeFixedSprintLongStride!=='boolean'||
    (nativeFixedSprintLongStride&&(
     !nativeFixedCarryResearch||soloCarryLockedPhase!=='sprint'||
     soloSprintCadenceScale!==1||soloSprintLateralTrackScale!==1)))
  throw new TypeError('Long-stride trial only for isolated native fixed Sprint');
 if(typeof nativeFixedCarryResearch!=='boolean'||
    (nativeFixedCarryResearch&&(
     id!=='carry-solo'||intentDrivenSoloCarry||
     soloCarryLockedPhase===null||bodyGuardEnabled||!carryRunwayStart)))
  throw new TypeError('Native fixed Carry requires an isolated 10s research runway');
 if(typeof intentDrivenSoloCarry!=='boolean'||
    (intentDrivenSoloCarry&&(id!=='carry-solo'||bodyGuardEnabled||
     soloShoeWidthScale!==1||soloShoeLengthScale!==1||
     soloRecoveryStepScale!==1||soloSprintCadenceScale!==1||
     soloSprintLateralTrackScale!==1)))
  throw new TypeError('Intent mode is only available in simple Solo Carry');
 if((soloCarryLockedPhase!==null&&(
    !SOLO_CARRY_PHASES.includes(soloCarryLockedPhase)||
    id!=='carry-solo'||
    !(intentDrivenSoloCarry||nativeFixedCarryResearch||carryRunwayStart&&!historicalCarryPhysics)))||
    (soloCarryPlayerAttributes!==null&&soloCarryLockedPhase===null&&
      !(id==='carry-solo'&&carryRunwayStart&&bodyRelativeCarryStance&&bodyGuardEnabled&&collectiveApproaches&&!nativeSoleBrakeTrial)))
  throw new TypeError('Fixed Carry phase is available only in intentional solo DEV LAB');
 const sharedLockedCarry=soloCarryLockedPhase!==null&&!intentDrivenSoloCarry&&!nativeFixedCarryResearch;
 const selectedCarryAttributes=soloCarryLockedPhase===null&&soloCarryPlayerAttributes===null?null:
  soloCarryPlayerAttributes===null?uniformSoloCarryAttributes(50):
   validateSoloCarryAttributes(soloCarryPlayerAttributes);
 const spec=getActionLabScenario(id);
 if(typeof firstTimeShot!=='boolean'||(firstTimeShot&&id!=='shot-solo'))
  throw new TypeError('First-time start requires isolated shooter');
 if(!LAB_SHOT_PROFILES.includes(shotProfile)||(shotProfile!=='power'&&id!=='shot-solo'))
  throw new TypeError('Shot profile requires isolated shooter');
 if(typeof directedDribble!=='boolean'||(directedDribble&&(id!=='dribble-1v1'||!bodyGuardEnabled)))
  throw new TypeError('Directed dribble requires native 1v1');
 if(!['mixed','standing','sliding','shoulder','interception','block'].includes(duelTackleProfile)||(duelTackleProfile==='block'?(id!=='defender-1v1'||!bodyGuardEnabled||directedDribble):duelTackleProfile==='interception'?(id!=='pass-pair'||directedDribble):duelTackleProfile!=='mixed'&&!directedDribble))
  throw new TypeError('Tackle profile requires original guarded directed duel');
 if(typeof keeperSingleShot!=='boolean'||(keeperSingleShot&&(id!=='keeper-1v1'||!bodyGuardEnabled)))
  throw new TypeError('Single-shot exercise requires native keeper duel');
 if(typeof bodyGuardEnabled!=='boolean'||
    (bodyGuardEnabled&&(spec.mode!=='situation'||['pass-pair','cross-pair','shot-solo'].includes(id))))
  throw new TypeError('Native body-contact exercise only in a small-sided situation');
 if(spec.mode!=='situation'&&variantIndex!==0)
  throw new TypeError('Variations require a selected small-sided exercise');
 if(![0.9,1,1.1].includes(soloShoeWidthScale)||
    (id!=='carry-solo'&&soloShoeWidthScale!==1)||
    (soloShoeWidthScale!==1&&!bodyGuardEnabled))
  throw new TypeError('Counterfactual widths require solo Carry with native body guard');
 if(![0.9,1,1.05,1.075,1.1].includes(soloShoeLengthScale)||
    ![0.85,0.925,1,1.15].includes(soloRecoveryStepScale)||
    ((soloShoeLengthScale!==1||soloRecoveryStepScale!==1)&&
     (id!=='carry-solo'||!bodyGuardEnabled)))
  throw new TypeError('Longitudinal native shoe study requires guarded solo Carry');
 if(![0.9,1,1.1].includes(soloSprintCadenceScale)||
    ![0.9,1,1.1].includes(soloSprintLateralTrackScale)||
    ((soloSprintCadenceScale!==1||soloSprintLateralTrackScale!==1)&&
     (id!=='carry-solo'||!bodyGuardEnabled)))
  throw new TypeError('Sprint cadence and lateral-tracking research require guarded solo Carry');
 if(typeof movingGroundReceiver!=='boolean'||movingGroundReceiver&&(id!=='pass-pair'||duelTackleProfile!=='mixed'||collectiveApproaches||historicalEvidenceBaseline))throw new TypeError('Moving ground receiver requires current isolated pass pair');
 groundLeadEnabled=groundLeadEnabled||movingGroundReceiver;
 const smallSided=spec.mode==='situation'?
  smallSidedSetup(id,shotSide,INITIAL_PLAYERS,{
   variantIndex,carryRunwayStart,tapInStart:shotProfile==='tap-in',firstTimeShot,shoulderStart:duelTackleProfile==='shoulder',interceptionStart:duelTackleProfile==='interception',blockStart:duelTackleProfile==='block',movingGroundReceiver
  }):null;
 const refereeMode=spec.mode==='referee';
 if(typeof historicalEvidenceBaseline!=='boolean'||(historicalEvidenceBaseline&&smallSided))
  throw new TypeError('Historical evidence only for original archived action fixtures');
 if(typeof historicalCarryPhysics!=='boolean'||historicalCarryPhysics&&(!['carry-solo','dribble-1v1'].includes(id)||collectiveApproaches))throw new TypeError('Historical carry physics requires isolated research');
 const currentDynamics=!refereeMode&&!historicalEvidenceBaseline;
 const sourceRestart=['throw-in','corner','goal-kick'].includes(id);
 const basicFootwork=['trap','dribble'].includes(id);
 const effectiveControlScene=id==='trap'?'receive-cushion':
  id==='dribble'?'receive-release':controlScene;
 if(!['home','away'].includes(shotSide)||
    !['home','away'].includes(carrySide)||
    !['open','blocked'].includes(shotLane)||
    !['receive','receive-cushion','receive-pressure','receive-decide','receive-pressure-decide','receive-release','receive-contest','receive-challenge','opponent-first'].includes(controlScene)||
    !['home','away'].includes(controlSide)||
    typeof controlDecisionEnabled!=='boolean'||
    (!controlDecisionEnabled&&controlScene!=='receive-decide')||
    (id!=='control'&&controlSide!=='home')||
    (controlScene==='opponent-first'&&controlSide!=='home')||
    !['home','away'].includes(challengeSide)||
    !['contact','no-contact'].includes(challengeScene)||
    (id!=='challenge'&&(challengeSide!=='away'||challengeScene!=='contact'))||
    (!['shot','cross','save','tackle','interception','trap','dribble','goal','touchline','goal-line-out','throw-in','corner','goal-kick'].includes(id)&&!smallSided&&(shotSide!=='home'||shotLane!=='open'))||
     (['cross','save','tackle','interception','trap','dribble','goal','touchline','goal-line-out','throw-in','corner','goal-kick'].includes(id)&&shotLane!=='open')||
    (id!=='carry'&&carrySide!=='home')||
    (id!=='control'&&controlScene!=='receive')||
    (basicFootwork&&!controlDecisionEnabled))
  throw new TypeError('Only bounded SHOT, CARRY or CONTROL scenes supported');
 const selectedControlSide=spec.mode==='control'?
  (basicFootwork?shotSide:controlSide):null;
 const selectedShotSide=smallSided||['shot','cross','save','tackle','interception','goal','touchline','goal-line-out','throw-in','corner','goal-kick'].includes(id)?shotSide:null;
 const defenseExperiment=['tackle','interception'].includes(id);
  const goalkeeperSave=id==='save';
  const wideCross=id==='cross';
 const selectedCarrySide=id==='carry'?carrySide:null;
 const selectedChallengeSide=id==='challenge'?challengeSide:null;
 const initial=smallSided?smallSided.ball:
  sourceRestart?
    B05B_LAB_STARTS[id==='throw-in'?'throwIn':id==='goal-kick'?'goalKick':id][selectedShotSide]:
  refereeMode?
   B05_LAB_STARTS[id==='goal-line-out'?'goalLine':id][selectedShotSide]:
  defenseExperiment?DEFENSE_LAB_STARTS[id][selectedShotSide]:
   goalkeeperSave?SAVE_LAB_STARTS[selectedShotSide]:
   wideCross?CROSS_LAB_STARTS[selectedShotSide]:
   selectedShotSide?SHOT_LAB_STARTS[selectedShotSide]:
  selectedCarrySide?CARRY_LAB_STARTS[selectedCarrySide]:
  selectedControlSide?(basicFootwork&&selectedControlSide==='home'?
   spec.initial:CONTROL_LAB_STARTS[selectedControlSide]):
  selectedChallengeSide?(challengeScene==='no-contact'?
   CHALLENGE_LAB_STARTS.noContact:CHALLENGE_LAB_STARTS[selectedChallengeSide]):
   spec.initial;
 const blocked=selectedShotSide!==null&&shotLane==='blocked';
 const opposingControl=spec.mode==='control'&&effectiveControlScene==='opponent-first';
 const firstTouchCushion=spec.mode==='control'&&
  ['receive-cushion','receive-pressure','receive-decide',
   'receive-pressure-decide','receive-release','receive-contest','receive-challenge'].includes(effectiveControlScene);
 const closePressure=spec.mode==='control'&&
  ['receive-pressure','receive-pressure-decide'].includes(effectiveControlScene);
 const moderatePressure=spec.mode==='control'&&
   ['receive-decide','receive-release'].includes(effectiveControlScene);
 const reachExperiment=spec.mode==='control'&&effectiveControlScene==='receive-challenge';
 const contestExperiment=spec.mode==='control'&&
  ['receive-contest','receive-challenge'].includes(effectiveControlScene);
 const tapExperiment=spec.mode==='control'&&
  ['receive-release','receive-contest','receive-challenge'].includes(effectiveControlScene);
 const adaptiveDecision=spec.mode==='control'&&controlDecisionEnabled&&
  ['receive-decide','receive-pressure-decide','receive-release','receive-contest','receive-challenge'].includes(effectiveControlScene);
 const focus=smallSided?smallSided.activeIds:
  sourceRestart?
   Object.freeze((id==='corner'?
    [(selectedShotSide==='home'?'away':'home')+'-10',selectedShotSide+'-9']:
    [selectedShotSide+'-10',(selectedShotSide==='home'?'away':'home')+'-9'])
    .concat([(selectedShotSide==='home'?'away':'home')+'-1'])):
   refereeMode&&selectedShotSide==='away'?
   Object.freeze(['home-1','away-10','home-10']):
  defenseExperiment?
   Object.freeze(selectedShotSide==='home'?
    ['home-7','away-10','home-10']:['away-7','home-10','away-10']):
   goalkeeperSave?
   Object.freeze(selectedShotSide==='home'?
    ['home-1','away-10','away-1']:
    ['away-1','home-10','home-1']):
   opposingControl?
  Object.freeze(['home-10','home-9','away-7']):
  (closePressure||moderatePressure||contestExperiment)?Object.freeze(selectedControlSide==='home'?
   ['home-10','home-9','away-7']:['away-10','away-9','home-7']):
  selectedControlSide==='away'?
   Object.freeze(['away-10','away-9','home-10']):
  selectedChallengeSide==='home'?
   Object.freeze(['home-10','home-9','away-10']):
  selectedChallengeSide==='away'?
   Object.freeze(['away-10','away-9','home-10']):
  blocked?Object.freeze(selectedShotSide==='home'?
  ['home-10','away-2','away-1']:['away-10','home-2','home-1']):
  selectedShotSide==='away'?
   Object.freeze(['away-10','home-1','home-10']):
  selectedCarrySide==='away'?
   Object.freeze(['away-10','away-9','away-11','home-9','home-11']):
   spec.focus;
 // The same physical authority produces shoe START and applies the original
 // action impulse; diagnostic flags remain explicit and DEV-local.
 const engine=createEngine(RAPIER,initial,{
  diagnosticPlayerFootContactsEnabled:true,
  diagnosticAutonomousFixtureActionEnabled:!refereeMode,
  diagnosticLatestLabDynamics:currentDynamics,diagnosticGroundLeadEnabled:groundLeadEnabled,diagnosticGroundControlMode:groundControlMode,diagnosticMovingGroundReceiver:movingGroundReceiver,
  diagnosticIsolatedShotProfile:shotProfile,diagnosticFirstTimeShot:firstTimeShot,
   ...(firstTimeShot?{diagnosticInitialRollFraction:1}:{}),
  ...(smallSided?{
   diagnosticSmallSidedSituation:id,
   diagnosticSmallSidedSide:shotSide,
   diagnosticSmallSidedVariantIndex:variantIndex,
   diagnosticCarryRunwayStart:carryRunwayStart,diagnosticHistoricalCarryPhysics:historicalCarryPhysics,
   diagnosticBodyRelativeCarryStance:bodyRelativeCarryStance,
   ...(id==='carry-solo'?{
    diagnosticSoloShoeWidthScale:soloShoeWidthScale,
    diagnosticSoloShoeLengthScale:soloShoeLengthScale,
    diagnosticSoloRecoveryStepScale:soloRecoveryStepScale,
    diagnosticSoloSprintCadenceScale:nativeFixedSprintLongStride?0.9:soloSprintCadenceScale,
    diagnosticSoloSprintLateralTrackScale:soloSprintLateralTrackScale,
    diagnosticSoloSprintActiveFootReleaseM:soloSprintActiveFootReleaseM,
    diagnosticIntentDrivenSoloCarryEnabled:intentDrivenSoloCarry,
   diagnosticNativeFixedCarryResearchEnabled:nativeFixedCarryResearch,
    diagnosticNativeFixedSprintLongStrideEnabled:nativeFixedSprintLongStride
   }:{}),
   diagnosticSmallSidedBodyGuardEnabled:bodyGuardEnabled,
   diagnosticCollectiveActions:collectiveApproaches,diagnosticNativeAerialEnabled:aerialLab,
   diagnosticKeeperSingleShot:keeperSingleShot,diagnosticDirectedDribble:directedDribble,diagnosticDuelTackleProfile:duelTackleProfile,
    diagnosticSmallSidedBodyFeedbackEnabled:bodyGuardEnabled
  }:{}),
  ...(refereeMode?{diagnosticBasicRestartEnabled:true}:{}),
  ...(sourceRestart?{
   diagnosticBasicRestartSource:id,
   diagnosticBasicRestartAttackSide:selectedShotSide
  }:{}),
  ...(defenseExperiment?{
    diagnosticResearchDefensiveSide:selectedShotSide,
    diagnosticResearchDefensiveKind:id
   }:goalkeeperSave?{diagnosticResearchGoalkeeperSaveSide:selectedShotSide}:
    refereeMode?{}:
    selectedShotSide&&!smallSided?{diagnosticResearchShotAttacker:selectedShotSide}:{}),
  ...(blocked?{diagnosticResearchShotBlockedLane:true}:{}),
   ...(wideCross?{diagnosticResearchShotWideCross:true}:{}),
  ...(spec.mode==='control'?{
   diagnosticResearchControlReceiver:true,
   diagnosticResearchControlSide:selectedControlSide,
   ...(firstTouchCushion?{diagnosticResearchReceivingCushionEnabled:true}:{}),
   ...(adaptiveDecision?{diagnosticResearchReceivingDecisionEnabled:true}:{}),
   ...(tapExperiment?{diagnosticResearchReceiverTapEnabled:true}:{}),
   ...(closePressure?{diagnosticResearchControlCloseDefender:true}:{}),
   ...(moderatePressure?{diagnosticResearchControlSpaceDefender:true}:{}),
   ...(contestExperiment?{diagnosticResearchControlContestDefender:true}:{})
  }:{}),
  ...(opposingControl?{diagnosticResearchControlOpponentFirst:true}:{}),
  ...(selectedCarrySide?{diagnosticResearchCarrySide:selectedCarrySide}:{}),
  ...(spec.mode==='carry'?{diagnosticAutonomousCarryEnabled:true}:{})
 });
 const mover=createPlayerMovement(smallSided?{
   researchSmallSidedSituation:id,researchSmallSidedSide:shotSide,
   researchNativeFundamentals:engine.nativeFundamentalsSnapshot(),
   ...(duelTackleProfile==='shoulder'?{researchShoulderStart:true}:{}),
   ...(duelTackleProfile==='interception'?{researchInterceptionStart:true}:{}),
   ...(duelTackleProfile==='block'?{researchBlockStart:true}:{}),
   ...(movingGroundReceiver?{researchMovingGroundReceiver:true}:{}),
   ...(shotProfile==='tap-in'?{researchTapInStart:true}:{}),
   ...(firstTimeShot?{researchFirstTimeShot:true}:{}),
   ...(variantIndex>0?{researchSmallSidedVariantIndex:variantIndex}:{}),
   ...(carryRunwayStart?{researchCarryRunwayStart:true}:{}),
   ...(nativeSoleBrakeTrial?{researchNativeSoleBrakeTrial:true}:{}),
   ...(nativeFixedCarryResearch?{researchNativeFixedCarry:true}:{}),
   ...(id==='carry-solo'&&(historicalCarryPhysics||intentDrivenSoloCarry)?{researchHistoricalCarryMotion:true}:{}),
   ...(soloSprintPursuitLeadM!==0?{
    researchSoloSprintPursuitLeadM:soloSprintPursuitLeadM}:{}),
   ...(soloCarryLockedPhase!==null?{
    researchSoloCarryLockedPhase:soloCarryLockedPhase}:{}),
    ...(selectedCarryAttributes!==null?{researchSoloCarryPlayerAttributes:selectedCarryAttributes}:{}),
   ...(collectiveApproaches?{researchCollectiveApproaches:true}:{}),
   ...(bodyGuardEnabled?{researchSmallSidedBodyFeedback:true}:{})
  }:sourceRestart?{
   researchBasicRestartSource:id,
   researchBasicRestartAttackSide:selectedShotSide,
   researchBasicRestartBall:initial
  }:refereeMode?{}:defenseExperiment?{
   researchDefensiveSide:selectedShotSide,
   researchDefensiveKind:id,
   researchDefensiveBall:initial
  }:goalkeeperSave?{
   researchGoalkeeperSaveSide:selectedShotSide,
   researchGoalkeeperSaveBall:initial
  }:selectedShotSide?{
  researchShotAttacker:selectedShotSide,researchShotBall:initial,
  ...(blocked?{researchShotBlockedLane:true}:{}),
   ...(wideCross?{researchShotWideCross:true}:{})
 }:spec.mode==='control'?{
  researchControlReceiver:true,researchControlBall:initial,
  researchControlSide:selectedControlSide,
  ...(opposingControl?{researchControlOpponentFirst:true}:{}),
  ...(closePressure?{researchControlCloseDefender:true}:{}),
  ...(moderatePressure?{researchControlSpaceDefender:true}:{}),
   ...(contestExperiment?{researchControlContestDefender:true}:{}),
   ...(reachExperiment?{researchControlChallengerReach:true}:{})
 }:selectedCarrySide?{
  researchCarrySide:selectedCarrySide,researchCarryBall:initial
 }:{});
 let firstPhysicalPassAction=null;
 let disposed=false,firstRealPass=null,count=0,history=Object.freeze([]);
 let intentCarryImpulseCount=0;
 const soloReadout=soloCarryLockedPhase===null?null:{
  // Read-only authenticated native action timeline; NOT solver collision forces.
  nativeTouchTicks:[],nativeAddedImpulseSumNs:0,effectiveTouchTicks:[],solverOnlyTouches:0,
  ballStartX:engine.snapshot().ball.position.x,playerPrev:null,playerPrevV:null,
  playerPathM:0,ballPathM:0,lastBall:null,speedSum:0,gapSum:0,
  peakPlayerSpeedMps:0,peakBallSpeedMps:0,peakAccelerationMps2:0,
  samples:0,lateSpeedSum:0,lateSpeedSampleTicks:0,
  peakGapM:0,outOfReachTicks:0,realRecoveryEpisodes:0,outOfReach:false
 };
 let shotTrace=null,blockedShotObservation=null,receivingContact=null;
 let blockAudit=duelTackleProfile==='block'?Object.freeze({phase:'ready',shotTick:null,contactTick:null,blocked:false}):null;
 let previousBlockBall=null;
 let interceptionAudit=duelTackleProfile==='interception'?Object.freeze({phase:'ready',passTick:null,interceptionTick:null,carryTick:null,recipientTick:null}):null;
 let passPairAudit=id==='pass-pair'&&!interceptionAudit?Object.freeze({
  attempted:false,passTick:null,receiverTick:null,targetDistanceM:null,
  ...(movingGroundReceiver?{movingReceiver:smallSided.movingGroundReceiver.kind,leadTarget:null,closestLiveReceiverGapM:null}:{}),
  launchSpeedMps:null,peakBallSpeedMps:0,closestTargetGapM:null,
  peakGroundClearanceM:0,flightTimeS:null,
  receivingContact:null,receiverFollowThrough:null,
  officialPassCompleted:false,officialReception:false
 }):null;
 let previousPassBall=null;
 let crossPairAudit=id==='cross-pair'?Object.freeze({attempted:false,tick:null,
  airborne:false,peakClearanceM:0,arrival:null,firstLowSample:null,
  firstDescendingHalfMetre:null,firstGroundContact:null,
  firstReceivingShoeStart:null,receivingCushion:null,receiverFollowThrough:null,
  officialCrossCompleted:false,
  officialReception:false}):null;
 let previousCrossBall=null;
 let shotSoloAudit=id==='shot-solo'?Object.freeze({profile:shotProfile,firstTimeShot,attempted:false,launchTick:null,peakClearanceM:0,maxLateralBendM:0,crossing:null,officialGoal:false}):null;
 let firstOpposingShoe=null,carryTrace=null,physicalRestart=null,b05bOutKick=null,b05bTake=null;
 // One read-only observer of the original closed Rapier shoe/ball source.
 const decisionObserver=createPhysicalFootballDecisionObserver();
 const continuityObserver=createRealPostContactBallContinuity();
 const pressureObserver=firstTouchCushion?
  createRealPressuredFirstTouchObserver():null;
 const followThroughObserver=adaptiveDecision&&!tapExperiment?
  createRealSecondTouchFollowThrough():null;
 const controlGateObserver=adaptiveDecision&&!tapExperiment?
  createNativeControlEvidenceGateM29():null;
 const releaseObserver=tapExperiment?createRealBallReleaseAuditM30():null;
 const contestObserver=tapExperiment?createRealOpponentBallContestAuditM31():null;
 if(smallSided&&JSON.stringify(engine.originalSmallSidedPhysicalShoeIds())!==
   JSON.stringify(smallSided.activeIds))
  throw new Error('Small-sided participants differ from physical Rapier shoe colliders');
 const keeperShotObserver=id==='keeper-1v1'?createKeeperShotObserver(shotSide):null;
 const shieldObserver=directedDribble?createDribbleShieldObserver(shotSide):null;
 const effectiveAerialSurfaces=smallSided?engine.nativeAerialSurfacesSnapshot():Object.freeze([]);
 const refereeObserver=(refereeMode||smallSided)?
  createBasicMatchRefereeB05({allowedFundamentals:smallSided?engine.nativeFundamentalsSnapshot():null}):null;
 const matchTimelineObserver=(refereeMode||smallSided)?
  createBasicMatchTimelineB06():null;
 const isolatedDribbleAudit=(!collectiveApproaches&&!intentDrivenSoloCarry&&
  ['dribble-1v1','carry-solo'].includes(id))?
  createIsolatedDribbleNativeAudit({side:shotSide,variantIndex,solo:id==='carry-solo',directed:directedDribble}):null;
 const baseFootworkObserver=basicFootwork?
  createBasicReceiveDribbleObserverB04({side:selectedControlSide,kind:id}):null;
 const collectiveCounts=collectiveApproaches?{carry:0,pass:0,shot:0,tackle:0,interception:0,save:0,other:0}:null;
 // Keep applied action counts separate from effective native touches.
 let collectiveSolverCarryTouches=0;
 let headerAudit=null,headerCrossAudit=null,aerialControlAudit=null,aerialDuelAudit=null,loftedPassAudit=null,volleyAudit=null,highClaimAudit=null;
 let priorRecordedBallVelocity=null,carryMovementMeasurements=null,carryTurnEpisode=null,priorCarryIntent=null;
 function record(physics,playerFrame,requestedCarry=null,priorActor=null,priorBallPosition=null){
  const incomingVelocity=priorRecordedBallVelocity;
  priorRecordedBallVelocity=Object.freeze({...physics.ball.velocity});
  const foot=engine.footContactSnapshot();
  const starts=Object.freeze([...foot.started]);
  if(foot.tick!==physics.tick||playerFrame.tick!==physics.tick)
   throw new Error('Only genuine same-tick Rapier and canonical mover allowed');
  const raw=engine.uniformAutonomousActionSnapshot?.()??null;
  const action=raw?.tick===physics.tick?raw:null;
  const collectiveControl=collectiveApproaches?engine.collectiveControlSnapshot():null;
  if(collectiveCounts&&action?.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&action.tick===physics.tick){
   const kind=Object.hasOwn(collectiveCounts,action.action)?action.action:'other';collectiveCounts[kind]++;
  }
  if(blockAudit){
   const ball=physics.ball,defender=(shotSide==='home'?'away':'home')+'-2';
   const body=engine.smallSidedBodyGuardSnapshot();
   if(action?.action==='shot'&&blockAudit.phase==='ready')blockAudit=Object.freeze({...blockAudit,phase:'flight',shotTick:physics.tick,shotSpeedMps:Math.hypot(ball.velocity.x,ball.velocity.y,ball.velocity.z)});
   else if(blockAudit.phase==='flight'&&previousBlockBall&&physics.tick>blockAudit.shotTick&&(starts.includes(defender)||body.lowerLegBallStarts.includes(defender))){
    const observed=observeNativeShotBlock({tick:physics.tick,delivery:{kind:'shot',tick:blockAudit.shotTick,team:shotSide},players:playerFrame.players,starts,bodyStarts:body.lowerLegBallStarts,before:previousBlockBall.velocity,after:ball.velocity});
    if(observed?.actorId===defender)blockAudit=Object.freeze({...blockAudit,...observed,phase:observed.blocked?'blocked':'flight'});
   }
   previousBlockBall=ball;
  }
  if(interceptionAudit){
   if(action?.action==='pass'&&interceptionAudit.phase==='ready')interceptionAudit=Object.freeze({...interceptionAudit,phase:'flight',passTick:physics.tick,passDistanceM:action.passTarget.distanceM});
   else if(action?.action==='interception'&&interceptionAudit.phase==='flight')interceptionAudit=Object.freeze({...interceptionAudit,phase:'intercepted',interceptionTick:physics.tick,actorId:action.playerId});
   else if(action?.action==='carry'&&interceptionAudit.phase==='intercepted')interceptionAudit=Object.freeze({...interceptionAudit,phase:'collected',carryTick:physics.tick});
   else if(interceptionAudit.phase==='flight'&&starts.includes(shotSide+'-9'))interceptionAudit=Object.freeze({...interceptionAudit,phase:'received',recipientTick:physics.tick});
  }
  if((intentDrivenSoloCarry||nativeFixedCarryResearch||sharedLockedCarry)&&
     action?.action==='carry'&&
     action.actualPhysicsImpulseApplied===true){
   intentCarryImpulseCount++;
   if((nativeFixedCarryResearch||sharedLockedCarry)&&action.nativeShoeContactVerified===true&&
      foot.nativeSoloFeet?.exclusivePhysicalStart===true){
    soloReadout.nativeTouchTicks.push(physics.tick);
    soloReadout.nativeAddedImpulseSumNs+=Math.hypot(
     action.impulseNs.x,action.impulseNs.y,action.impulseNs.z);
   }
  }
  const nativeActionContactSolver=physics.tick>0?engine.footContactSolverSnapshot():null;
  const nativeCarryContactEvents=engine.nativeCarryContactEventsSnapshot?.()??null;
  if(collectiveCounts&&physics.tick>0)
   collectiveSolverCarryTouches+=(nativeCarryContactEvents??[]).filter(e=>e.tick===physics.tick&&e.kind==='carry'&&e.source==='native-solver-contact'&&e.additionalImpulseApplied===false).length;
  if(soloReadout&&physics.tick>0){
   const id=shotSide+'-10';
   const solverTouch=nativeCarryContactEvents?.find(e=>e.id===id&&e.kind==='carry')??null;
   if(solverTouch)soloReadout.solverOnlyTouches++;
   if(solverTouch||action?.playerId===id&&action.action==='carry'&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true)
    soloReadout.effectiveTouchTicks.push(physics.tick);
   const actor=playerFrame.players.find(p=>p.id===shotSide+'-10');
   const position=physics.ball.position,velocity=physics.ball.velocity;
   const speed=Math.hypot(actor.vx,actor.vy);
   const gap=Math.hypot(position.x-actor.x,position.y-actor.y);
   if(soloReadout.playerPrev)
    soloReadout.playerPathM+=Math.hypot(actor.x-soloReadout.playerPrev.x,
     actor.y-soloReadout.playerPrev.y);
   if(soloReadout.lastBall)
    soloReadout.ballPathM+=Math.hypot(position.x-soloReadout.lastBall.x,
     position.y-soloReadout.lastBall.y);
   if(soloReadout.playerPrevV)
    soloReadout.peakAccelerationMps2=Math.max(
     soloReadout.peakAccelerationMps2,60*Math.hypot(
      actor.vx-soloReadout.playerPrevV.x,
      actor.vy-soloReadout.playerPrevV.y));
   soloReadout.playerPrev={x:actor.x,y:actor.y};
   soloReadout.playerPrevV={x:actor.vx,y:actor.vy};
   soloReadout.lastBall={x:position.x,y:position.y};
   soloReadout.samples++;
   soloReadout.speedSum+=speed;
   soloReadout.gapSum+=gap;
   soloReadout.peakGapM=Math.max(soloReadout.peakGapM,gap);
   // Explicit observational proxy only; no invented possession or take-on.
   // The 1.5m loss threshold is the existing canonical lost-ball chase gate.
   const outOfReach=gap>1.5;
   if(outOfReach)soloReadout.outOfReachTicks++;
   if(!outOfReach&&soloReadout.outOfReach)
    soloReadout.realRecoveryEpisodes++;
   soloReadout.outOfReach=outOfReach;
   soloReadout.peakPlayerSpeedMps=Math.max(soloReadout.peakPlayerSpeedMps,speed);
   soloReadout.peakBallSpeedMps=Math.max(soloReadout.peakBallSpeedMps,
    Math.hypot(velocity.x,velocity.y));
   if(physics.tick>=121&&physics.tick<=180){
    soloReadout.lateSpeedSampleTicks++;
    soloReadout.lateSpeedSum+=speed;
   }
  }
  const soloCarryMeasurements=soloReadout?Object.freeze({
   samples:soloReadout.samples,
   ballForwardM:(shotSide==='home'?1:-1)*
    (physics.ball.position.x-soloReadout.ballStartX),
   ballPathM:soloReadout.ballPathM,
   playerPathM:soloReadout.playerPathM,
   peakPlayerSpeedMps:soloReadout.peakPlayerSpeedMps,
   peakBallSpeedMps:soloReadout.peakBallSpeedMps,
   peakAccelerationMps2:soloReadout.peakAccelerationMps2,
   meanPlayerSpeedMps:soloReadout.samples?
    soloReadout.speedSum/soloReadout.samples:0,
   meanGapM:soloReadout.samples?
    soloReadout.gapSum/soloReadout.samples:0,
   peakGapM:soloReadout.peakGapM,
   observedOutOfReachTicks:soloReadout.outOfReachTicks,
   observedRealRecoveryEpisodes:soloReadout.realRecoveryEpisodes,
   outOfReachNow:soloReadout.outOfReach,
   lateSpeedSampleTicks:soloReadout.lateSpeedSampleTicks,
   lateMeanSpeedMps:soloReadout.lateSpeedSampleTicks?
    soloReadout.lateSpeedSum/soloReadout.lateSpeedSampleTicks:0,
   appliedCarryImpulses:intentCarryImpulseCount,
   effectiveCarryTouches:soloReadout.effectiveTouchTicks.length,
   solverOnlyCarryTouches:soloReadout.solverOnlyTouches,
   meanEffectiveTouchGapS:soloReadout.effectiveTouchTicks.length>1?
    (soloReadout.effectiveTouchTicks.at(-1)-soloReadout.effectiveTouchTicks[0])/(60*(soloReadout.effectiveTouchTicks.length-1)):null,
   // Isolate recent native impulse cadence from the cumulative source count.
   // N·s reflects only the additional action, not all Rapier solver forces.
   nativeConfirmedImpulseCount:soloReadout.nativeTouchTicks.length,
   nativeRecent2sImpulseCount:soloReadout.nativeTouchTicks.filter(
    t=>t>physics.tick-120).length,
   nativeMeanImpulseGapS:soloReadout.nativeTouchTicks.length>1?
    (soloReadout.nativeTouchTicks.at(-1)-soloReadout.nativeTouchTicks[0])/
     (60*(soloReadout.nativeTouchTicks.length-1)):null,
   nativeMeanAddedImpulseNs:soloReadout.nativeTouchTicks.length?
    soloReadout.nativeAddedImpulseSumNs/soloReadout.nativeTouchTicks.length:null
  }):null;
  // Only a genuine post-pass Rapier opponent shoe START is negative evidence.
  // Neither nearby player positions nor a guessed interception suffice.
  const opposingStart=spec.mode==='control'&&firstRealPass?
   starts.find(id=>id.startsWith(
    selectedControlSide==='home'?'away-':'home-')):null;
  if(opposingStart&&!firstOpposingShoe)
   firstOpposingShoe=Object.freeze({
    tick:physics.tick,playerId:opposingStart,
    passingTick:firstRealPass.tick,realShoeStart:true,
    officialInterception:false,tackleConfirmed:null
   });
  // A gameplay-proximity impulse is NOT native shoe evidence. Keep the
  // actual Rapier ball action visible, but do not feed it to any observer
  // whose proofs require a genuine shoe START.
  const nativeAction=intentDrivenSoloCarry||action?.nativeExclusiveHeadStart===true||action?.nativeExclusiveAerialControlStart===true?null:action;
  if(id==='volley-solo'&&!volleyAudit&&headerCrossAudit&&action?.nativeVolley===true&&action.nativeExclusiveAerialControlStart===true&&action.actualPhysicsImpulseApplied===true&&
     action.playerId===headerCrossAudit.recipientId&&action.tick>headerCrossAudit.tick)
   volleyAudit=Object.freeze({cross:headerCrossAudit,launch:action,crossing:null});
  if(['lofted-pass','lofted-short','lofted-switch'].includes(id)){
   if(!loftedPassAudit&&action?.action==='pass'&&action.passTarget?.deliveryProfile==='lofted'&&action.actualPhysicsImpulseApplied===true&&starts.length===1&&starts[0]===action.playerId)
    loftedPassAudit=Object.freeze({launch:action,peakZM:physics.ball.position.z,receiverContact:null});
   if(loftedPassAudit&&!loftedPassAudit.receiverContact){
    const launch=loftedPassAudit.launch,body=engine.smallSidedBodyGuardSnapshot();
    const receiver=launch.recipientId;
    const receivingSurface=body.aerial?.find(s=>s.actorId===receiver&&s.surface==='foot'&&s.contactStarted&&s.actualNativeSolverContact);
    // The solver may reverse vertical velocity at the very contact being
    // measured. Use real incoming velocity and exclusive contact evidence.
    const sole=starts.length===1&&starts[0]===receiver&&foot.active.length===1&&foot.active[0]===receiver&&!body.aerialControlContacts?.length&&!body.lowerLegBallContacts.length;
    const raised=receivingSurface&&body.aerialControlStarts.length===1&&body.aerialControlContacts.length===1&&!foot.active.length&&!body.lowerLegBallContacts.length;
    const hit=physics.tick>launch.tick&&((sole&&incomingVelocity?.z<0)||(raised&&receivingSurface.incomingVelocity.z<0));
    loftedPassAudit=Object.freeze({...loftedPassAudit,peakZM:Math.max(loftedPassAudit.peakZM,physics.ball.position.z),
     receiverContact:hit?Object.freeze({tick:physics.tick,actorId:launch.recipientId,officialPossession:false}):null});
   }
  }
  if(id==='aerial-duel'&&physics.tick>0&&!aerialDuelAudit)aerialDuelAudit=observeNativeAerialDuel({tick:physics.tick,evidence:engine.smallSidedBodyGuardSnapshot().aerial,players:playerFrame.players.filter(p=>focus.includes(p.id)),action});
  if(aerialLab&&action?.action==='aerial-control'&&action.nativeExclusiveAerialControlStart===true&&!aerialControlAudit&&
     (id==='aerial-foot-control'||headerCrossAudit&&action.playerId===headerCrossAudit.recipientId&&action.tick>headerCrossAudit.tick))aerialControlAudit=action;
  if(aerialLab&&action?.action==='cross'&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&
     starts.length===1&&starts[0]===action.playerId&&!headerCrossAudit)headerCrossAudit=action;
  if(['keeper-high-cross','keeper-high-intercept'].includes(id)&&headerCrossAudit){
   const k=engine.nativeKeeperSnapshots().find(k=>k.keeperId===smallSided.opponent+'-1');
   if(k?.plan?.kind==='high-claim'&&k.started&&!highClaimAudit)highClaimAudit=Object.freeze({cross:headerCrossAudit,attemptTick:k.tick,keeperId:k.keeperId,contactTick:null,confirmedTick:null,punchTick:null,gripReleased:false});
   if(highClaimAudit&&k){
    const contactTick=highClaimAudit.contactTick??(k.contactStarted&&k.plan?.kind==='high-claim'?k.tick:null);
    highClaimAudit=Object.freeze({...highClaimAudit,contactTick,confirmedTick:highClaimAudit.confirmedTick??(contactTick!==null?k.catchState?.confirmedTick??null:null),punchTick:highClaimAudit.punchTick??(contactTick!==null&&k.highHandAction?.kind==='punch'&&k.highHandAction.actualPhysicsImpulseApplied===true?k.tick:null),gripReleased:highClaimAudit.gripReleased||k.catchState?.released===true});
   }
  }
  if(aerialLab&&action?.nativeExclusiveHeadStart===true&&headerCrossAudit&&
     action.tick>headerCrossAudit.tick&&action.playerId===headerCrossAudit.recipientId&&!headerAudit)headerAudit=action;
  const evidence=classifyActionLabEvidence(spec,{
   tick:physics.tick,action:nativeAction,starts,priorPass:firstRealPass,
   opponentEarlier:firstOpposingShoe!==null,
   challengeSide:selectedChallengeSide??'away'
  });
  // Observe the original unmodified three-lane geometry ONLY after
  // the real single Rapier shooter START on this exact physics tick.
  if(blocked&&starts.length===1&&
     starts[0]===selectedShotSide+'-10'&&physics.tick>0){
   const geometry=inspectUniformPolicyGeometry({
    tick:physics.tick,playerId:starts[0],
    ballPosition:physics.ball.position,
    physicalPlayerPositions:Object.freeze(playerFrame.players.map(p=>
     Object.freeze({engineId:p.id,team:p.team,role:p.role,x:p.x,y:p.y})))
   });
   if(geometry.shotRange&&!geometry.shotLaneFound&&
      action?.action!=='shot')
    blockedShotObservation=Object.freeze({
     tick:physics.tick,playerId:starts[0],
     policyGeometry:geometry,actionType:action?.action??null,
     realShoeStart:true,officialGoal:false
    });
  }
  if(spec.mode==='control'&&evidence.verifiedReceivingShoeContact&&
     receivingContact===null)
   receivingContact=Object.freeze({
    tick:physics.tick,recipientId:starts[0],
    passingPlayerId:firstRealPass.playerId,
    passingTick:firstRealPass.tick,
    realShoeStart:true,officialPossession:false,passCompleted:false
   });
  if(evidence.witnessed){
   count++;
   history=Object.freeze([...history,Object.freeze({
    tick:physics.tick,kind:spec.goal,
    actorId:action?.playerId??starts[0]??null
   })].slice(-12));
  }
  // Post-impulse ball centres from the single Rapier engine, not a
  // predicted trajectory or inferred official goal.
  const p=physics.ball.position;
  if(['shot','cross','save','tackle','interception'].includes(action?.action)&&evidence.verifiedShoeImpulse){
   shotTrace=Object.freeze({
    shooterId:action.playerId,team:action.team,tick:physics.tick,
     actionType:action.action,
    origin:Object.freeze({...p}),last:Object.freeze({...p}),
    samples:1,path3DM:0,maxCenterZM:p.z,observed3DFlight:false
   });
  }else if(shotTrace){
   const prev=shotTrace.last;
   const travelled=Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z);
   const maxZ=Math.max(shotTrace.maxCenterZM,p.z);
   shotTrace=Object.freeze({
    ...shotTrace,last:Object.freeze({...p}),
    samples:shotTrace.samples+1,path3DM:shotTrace.path3DM+travelled,
    maxCenterZM:maxZ,
    observed3DFlight:maxZ>shotTrace.origin.z+0.02
   });
  }
  // Carry is a single observed Rapier impulse plus ball motion after it,
  // not a trap, multi-touch success or virtual dribble.
  if(action?.action==='carry'&&
     (evidence.verifiedShoeImpulse||intentDrivenSoloCarry)&&!carryTrace){
   carryTrace=Object.freeze({
    tick:physics.tick,actorId:action.playerId,team:action.team,
    origin:Object.freeze({...p}),last:Object.freeze({...p}),
    path2DM:0,samples:1,groundedSamples:p.z<=0.15?1:0,
    observedGroundMotion:false,endedByOtherAction:false,
    officialPossession:false,dribbleConfirmed:null
   });
  }else if(carryTrace&&!carryTrace.endedByOtherAction){
   if(action&&physics.tick!==carryTrace.tick){
    carryTrace=Object.freeze({...carryTrace,endedByOtherAction:true});
   }else{
    const travelled=Math.hypot(p.x-carryTrace.last.x,
     p.y-carryTrace.last.y);
    const distance=carryTrace.path2DM+travelled;
    const grounded=carryTrace.groundedSamples+(p.z<=0.15?1:0);
    carryTrace=Object.freeze({
     ...carryTrace,last:Object.freeze({...p}),
     path2DM:distance,samples:carryTrace.samples+1,
     groundedSamples:grounded,
     observedGroundMotion:distance>0.15&&grounded>=2
    });
   }
  }
  if(action?.action==='pass'&&!firstRealPass&&
     starts.length===1&&starts[0]===action.playerId&&
     action.appliedByRapier===true&&
     action.actualPhysicsImpulseApplied===true&&
     (spec.mode!=='control'||(
      action.playerId===selectedControlSide+'-10'&&
      action.team===selectedControlSide&&
      action.passTarget?.recipientId===selectedControlSide+'-9'))){
   firstRealPass=Object.freeze({
    tick:physics.tick,playerId:action.playerId,
    team:action.team,recipientId:action.passTarget?.recipientId??null,
    physicalImpulseApplied:true
   });
   firstPhysicalPassAction=action;
  }
  // Only the closed one-World Action LAB supplies these same-tick samples.
  // No new impulse, tackle, reception or possession is authorized.
  const decisionEvidence=decisionObserver.observe({
   physics,playerFrame,foot,action:nativeAction
  });
  // Read-only original Rapier evidence. A later exclusive receiving
  // shoe START is observed; it does not establish completed reception.
  if(passPairAudit){
   if(nativeAction?.action==='pass'&&!passPairAudit.attempted){
    const target=nativeAction.passTarget;
    passPairAudit=Object.freeze({...passPairAudit,attempted:true,
     passTick:physics.tick,targetDistanceM:target.distanceM,
     targetX:target.leadTarget?.x??target.recipientX,targetY:target.leadTarget?.y??target.recipientY,
     ...(movingGroundReceiver?{leadTarget:target.leadTarget??null,recipientMotion:target.recipientMotion??null,recipientAtLaunch:Object.freeze({x:target.recipientX,y:target.recipientY})}:{}),
     launchSpeedMps:Math.hypot(physics.ball.velocity.x,physics.ball.velocity.y),
     appliedImpulseNs:Math.hypot(nativeAction.impulseNs.x,nativeAction.impulseNs.y),
     calibrationScale:nativeAction.isolatedGroundPassCalibration?.scale??1});
   }
   if(passPairAudit.attempted&&passPairAudit.receiverTick===null){
    const pos=physics.ball.position,vel=physics.ball.velocity;
    const gap=Math.hypot(pos.x-passPairAudit.targetX,pos.y-passPairAudit.targetY);
    const liveReceiver=playerFrame.players.find(p=>p.id===shotSide+'-9');
    const liveGap=Math.hypot(pos.x-liveReceiver.x,pos.y-liveReceiver.y);
    const receive=decisionEvidence.firstPossibleReception;
    const cushion=receive?engine.researchReceivingCushionSnapshot():null;
    if(cushion&&(cushion.tick!==physics.tick||cushion.actorId!==receive.playerId))
     throw new Error('PASS-02 requires the same genuine receiving START');
    // The preceding 60Hz sample is before the receiving collision tick.
    // When a cushion occurs, distinguish original solver output from the
    // additional real damping impulse; no exact sub-tick speed is inferred.
    if(receive&&(receive.tick!==physics.tick||
       previousPassBall?.tick!==physics.tick-1))
     throw new Error('PASS-01 receiving observation requires consecutive native samples');
    passPairAudit=Object.freeze({...passPairAudit,
     peakBallSpeedMps:Math.max(passPairAudit.peakBallSpeedMps,Math.hypot(vel.x,vel.y)),
     closestTargetGapM:Math.min(passPairAudit.closestTargetGapM??Infinity,gap),
     ...(movingGroundReceiver?{closestLiveReceiverGapM:Math.min(passPairAudit.closestLiveReceiverGapM??Infinity,liveGap)}:{}),
     peakGroundClearanceM:Math.max(passPairAudit.peakGroundClearanceM,Math.max(0,pos.z-0.11)),
     receiverTick:receive?.tick??null,
     flightTimeS:receive?(receive.tick-passPairAudit.passTick)*FIXED_DT:null,
     receivingContact:receive?Object.freeze({
      receiverId:receive.playerId,
      priorSampleTick:previousPassBall.tick,contactTick:physics.tick,
      priorSampleSpeedMps:Math.hypot(previousPassBall.velocity.x,previousPassBall.velocity.y),
      postSolverSpeedMps:cushion?Math.hypot(cushion.realPreBallVelocity.x,cushion.realPreBallVelocity.y):
       Math.hypot(vel.x,vel.y),
      postContactSpeedMps:Math.hypot(vel.x,vel.y),
      cushion,mode:cushion?'active-cushion':'passive-contact',
      targetGapM:gap,...(movingGroundReceiver?{liveReceiverGapM:liveGap}:{}),position:Object.freeze({...pos}),realRapierShoeStart:true,readOnly:true,
      officialReception:false
     }):null});
   }
   // Observe one second after the first contact (and optional one-time
   // cushion). No later assisted trap, target movement or extra impulse.
   if(passPairAudit.receiverTick!==null){
    const elapsed=physics.tick-passPairAudit.receiverTick;
    if(elapsed>=0&&elapsed<=120){
     const pos=physics.ball.position,vel=physics.ball.velocity;
     const contact=passPairAudit.receivingContact,dir=contact.cushion?.controlDirection;
     const dx=pos.x-contact.position.x,dy=pos.y-contact.position.y;
     const sample=Object.freeze({tick:physics.tick,
      directedTravelM:dir?dx*dir.x+dy*dir.y:null,
      crossTrackM:dir?Math.abs(dx*dir.y-dy*dir.x):null,
      gapM:movingGroundReceiver?Math.hypot(pos.x-playerFrame.players.find(p=>p.id===shotSide+'-9').x,pos.y-playerFrame.players.find(p=>p.id===shotSide+'-9').y):Math.hypot(pos.x-passPairAudit.targetX,pos.y-passPairAudit.targetY),
      speedMps:Math.hypot(vel.x,vel.y)});
     const prior=passPairAudit.receiverFollowThrough;
     passPairAudit=Object.freeze({...passPairAudit,
      receiverFollowThrough:Object.freeze({
       samples:(prior?.samples??0)+1,
       maxGapM:Math.max(prior?.maxGapM??0,sample.gapM),
       maxHorizontalSpeedMps:Math.max(prior?.maxHorizontalSpeedMps??0,sample.speedMps),
       minDirectedTravelM:Math.min(prior?.minDirectedTravelM??0,sample.directedTravelM??0),
       maxCrossTrackM:Math.max(prior?.maxCrossTrackM??0,sample.crossTrackM??0),
       atQuarterSecond:elapsed===15?sample:prior?.atQuarterSecond??null,
       atHalfSecond:elapsed===30?sample:prior?.atHalfSecond??null,
       atOneSecond:elapsed===60?sample:prior?.atOneSecond??null,
       atTwoSeconds:elapsed===120?sample:null,
       completed:elapsed===120,readOnly:true,officialReception:false
      })});
    }
   }
   previousPassBall=Object.freeze({tick:physics.tick,
    velocity:Object.freeze({...physics.ball.velocity})});
  }
  if(crossPairAudit){
   const pos=physics.ball.position,vel=physics.ball.velocity;
   if(nativeAction?.action==='cross'&&!crossPairAudit.attempted){
    const target=nativeAction.crossTarget;
    crossPairAudit=Object.freeze({...crossPairAudit,attempted:true,tick:physics.tick,
     originX:target.originX,originY:target.originY,
     targetX:target.targetX,targetY:target.targetY,targetDistanceM:target.distanceM,
     recipientId:target.recipientId,launchSpeedMps:Math.hypot(vel.x,vel.y,vel.z)});
   }
   if(crossPairAudit.attempted){
    const prior=crossPairAudit;
    const clearance=Math.max(0,pos.z-0.11);
    const airborne=prior.airborne||clearance>0.20;
    const descending=prior.descending===true||vel.z<0;
    const sample=()=>Object.freeze({
     tick:physics.tick,timeS:(physics.tick-prior.tick)*FIXED_DT,
     position:Object.freeze({...pos}),
     velocity:Object.freeze({...vel}),
     targetGapM:Math.hypot(pos.x-prior.targetX,pos.y-prior.targetY),
     clearanceM:clearance,readOnly:true
    });
    const eligible=prior.airborne&&physics.tick>prior.tick;
    const ground=eligible?engine.crossGroundContactSnapshot():null;
    if(ground&&ground.tick!==physics.tick)
     throw new Error('CROSS-01 ground contact must be same-tick native evidence');
    const firstGroundContact=prior.firstGroundContact??(
     eligible&&ground.nativeGroundPair?Object.freeze({...sample(),
      source:'native-ground-solver-pair',ground}):null);
    const cushion=engine.researchReceivingCushionSnapshot();
     if(cushion&&cushion.version!==CURRENT_LAB_DYNAMICS_VERSION)
      throw new Error('CROSS-02 requires isolated low-cross first touch');
     const firstReceivingShoeStart=prior.firstReceivingShoeStart??(
     eligible&&starts.length===1&&starts[0]===prior.recipientId&&
      foot.active.length===1&&foot.active[0]===prior.recipientId?
      Object.freeze({...sample(),source:'native-receiving-shoe-start',
       recipientId:prior.recipientId,realRapierShoeStart:true}):null);
    const firstDescendingHalfMetre=prior.firstDescendingHalfMetre??(
     eligible&&previousCrossBall&&previousCrossBall.velocity.z<0&&
      previousCrossBall.position.z-0.11>0.50&&clearance<=0.50?
      Object.freeze({...sample(),source:'observed-descending-half-metre'}):null);
    // Preserve v1's low sample independently, even when a native contact
    // already occurred. It can belong to a later rebound, not delivery.
    const firstLowSample=prior.firstLowSample??(
     airborne&&clearance<=0.10&&descending?Object.freeze({...sample(),
      source:'observed-low-sample'}):null);
    // Only real same-world contact can establish the first physical
    // arrival. A later low sample is not allowed to overwrite it.
    const arrival=prior.arrival??firstReceivingShoeStart??firstGroundContact;
     if(cushion&&(!firstReceivingShoeStart||cushion.tick!==firstReceivingShoeStart.tick||
        cushion.actorId!==prior.recipientId||cushion.originalCrossTick!==prior.tick))
      throw new Error('CROSS-02 cushion requires original first receiving START');
     let follow=prior.receiverFollowThrough;
     if(firstReceivingShoeStart&&!follow?.completed){
      const elapsed=physics.tick-firstReceivingShoeStart.tick;
      const receiver=playerFrame.players.find(p=>p.id===prior.recipientId);
      const dx=pos.x-firstReceivingShoeStart.position.x,dy=pos.y-firstReceivingShoeStart.position.y;
      const dir=cushion?.controlDirection;
      const current=Object.freeze({tick:physics.tick,elapsedTicks:elapsed,
       position:Object.freeze({...pos}),velocity:Object.freeze({...vel}),
       directedTravelM:dir?dx*dir.x+dy*dir.y:null,
       crossTrackM:dir?Math.abs(dx*dir.y-dy*dir.x):null,
       gapM:Math.hypot(pos.x-receiver.x,pos.y-receiver.y),
       speedMps:Math.hypot(vel.x,vel.y,vel.z),
       horizontalSpeedMps:Math.hypot(vel.x,vel.y),verticalSpeedMps:vel.z,
       angularSpeedRadS:Math.hypot(...Object.values(engine.angularVelocity())),
       clearanceM:clearance});
      follow=Object.freeze({samples:(follow?.samples??0)+1,
       maxGapM:Math.max(follow?.maxGapM??0,current.gapM),
       maxClearanceM:Math.max(follow?.maxClearanceM??0,clearance),
       maxHorizontalSpeedMps:Math.max(follow?.maxHorizontalSpeedMps??0,current.horizontalSpeedMps),
       maxSpeedMps:Math.max(follow?.maxSpeedMps??0,current.speedMps),
       ticksAboveOneMps:(follow?.ticksAboveOneMps??0)+(current.horizontalSpeedMps>1?1:0),
       minDirectedTravelM:Math.min(follow?.minDirectedTravelM??0,current.directedTravelM??0),
       maxCrossTrackM:Math.max(follow?.maxCrossTrackM??0,current.crossTrackM??0),
       atQuarterSecond:elapsed===15?current:follow?.atQuarterSecond??null,
       atHalfSecond:elapsed===30?current:follow?.atHalfSecond??null,
       atOneSecond:elapsed===60?current:follow?.atOneSecond??null,
       atTwoSeconds:elapsed===120?current:null,completed:elapsed===120,readOnly:true});
     }
    crossPairAudit=Object.freeze({...prior,airborne,descending,
     peakClearanceM:prior.arrival?prior.peakClearanceM:
      Math.max(prior.peakClearanceM,clearance),
     arrival,firstLowSample,firstDescendingHalfMetre,
     firstGroundContact,firstReceivingShoeStart,receivingCushion:cushion,
      receiverFollowThrough:follow});
   }
   previousCrossBall=physics.ball;
  }
  const physicalFirstTouch=engine.researchReceivingCushionSnapshot?.()??null;
  const physicalReceiverChoice=engine.researchReceiverChoiceSnapshot?.()??null;
  const physicalReceiverTap=engine.researchReceiverTapSnapshot?.()??null;
  const postDeferContinuity=followThroughObserver?.observe({
   physics,playerFrame,foot,physicalFirstTouch,physicalReceiverChoice,
   action:nativeAction
  })??null;
  const realReleaseSequence=releaseObserver?.observe({
   physics,playerFrame,foot,
   solver:engine.footContactSolverSnapshot(),
   choice:physicalReceiverChoice,tap:physicalReceiverTap,
   action:nativeAction
  })??null;
  const realOpponentContest=contestObserver?.observe({
   physics,playerFrame,foot,
   solver:engine.footContactSolverSnapshot(),
   tap:physicalReceiverTap,m30:realReleaseSequence,
   action:nativeAction
  })??null;
  const physicalControlEvidence=controlGateObserver?.observe({
   physics,playerFrame,foot,
   solver:engine.footContactSolverSnapshot(),m28:postDeferContinuity,
   action:nativeAction
  })??null;
  const pressureEvidence=pressureObserver?.observe({
   physics,playerFrame,foot,physicalFirstTouch,action:nativeAction
  })??null;
  const baseFootworkAudit=baseFootworkObserver?.observe({
   physics,playerFrame,foot,
   solver:engine.footContactSolverSnapshot(),
   action:nativeAction,priorPass:firstRealPass,
   cushion:physicalFirstTouch,tap:physicalReceiverTap,
   releaseSequence:realReleaseSequence
  })??null;
  if(baseFootworkAudit?.attemptTick===physics.tick){
   count++;
   history=Object.freeze([...history,Object.freeze({
    tick:physics.tick,kind:id,actorId:baseFootworkAudit.actorId
   })].slice(-12));
  }
  const keeperDive=engine.keeperDiveSnapshot?.()??(['keeper-high-cross','keeper-high-intercept'].includes(id)?engine.nativeKeeperSnapshots()[0]??null:null);
  const refereeKeeperStates=collectiveApproaches?engine.nativeKeeperSnapshots():keeperDive?[keeperDive]:[];
  const refereeEvidence=refereeObserver?.observe({
   physics,playerFrame,foot,solver:engine.footContactSolverSnapshot(),
   action:effectiveAerialSurfaces.length?action:nativeAction,...nativeRefereeKeeperEvidence(refereeKeeperStates),
   ...(bodyGuardEnabled&&physics.tick>0?{bodyEvidence:engine.smallSidedBodyGuardSnapshot()}:{}),
   ...(effectiveAerialSurfaces.length&&physics.tick>0?{aerialEvidence:engine.smallSidedBodyGuardSnapshot().aerial,
    aerialConflict:engine.smallSidedBodyGuardSnapshot().lowerLegBallContacts.length>0||
     refereeKeeperStates.some(k=>k.contact||k.catchState?.active||k.distribution?.tick===physics.tick||k.boundedRelease?.tick===physics.tick)}:{})
  })??null;
  if(refereeEvidence?.lastEvent?.tick===physics.tick){
   count++;
   history=Object.freeze([...history,Object.freeze({
    tick:physics.tick,kind:refereeEvidence.lastEvent.kind,
    actorId:refereeEvidence.lastVerifiedTouch?.playerId??null
   })].slice(-12));
  }
  if(shotSoloAudit){
   if(nativeAction?.action==='shot'&&!shotSoloAudit.attempted){
    const c=nativeAction.labShotCalibration;
    shotSoloAudit=Object.freeze({...shotSoloAudit,attempted:true,launchTick:physics.tick,
     shooterId:nativeAction.playerId,distanceM:c.distanceM,aimY:c.targetY,
      targetSelection:c.targetSelection,
       ...(nativeAction.firstTimeShotEvidence?{firstTimeEvidence:nativeAction.firstTimeShotEvidence,
         postStrikeSamples:Object.freeze([])}:{}),
      launchPosition:Object.freeze({...physics.ball.position}),launchVelocity:Object.freeze({...physics.ball.velocity}),
      launchSpinRadS:Math.hypot(...Object.values(engine.angularVelocity())),
     aimCentreZM:c.targetCentreZM,launchSpeedMps:Math.hypot(...Object.values(physics.ball.velocity))});
   }
   if(shotSoloAudit.attempted&&!shotSoloAudit.crossing){
    const e=refereeEvidence?.lastEvent;
    const postStrikeSamples=firstTimeShot&&physics.tick>shotSoloAudit.launchTick&&
     physics.tick<=shotSoloAudit.launchTick+6?Object.freeze([...shotSoloAudit.postStrikeSamples,
     Object.freeze({tick:physics.tick,ballVelocity:Object.freeze({...physics.ball.velocity}),
      active:foot.active,ended:foot.ended,
      solverPair:engine.footContactSolverSnapshot()?.pairs.find(p=>p.id===shotSoloAudit.shooterId)??null,
      nativeShotRelease:foot.nativeShotRelease??null})]):shotSoloAudit.postStrikeSamples;
    const crossing=e&&e.tick>=shotSoloAudit.launchTick?Object.freeze({
     tick:e.tick,timeS:(e.tick-shotSoloAudit.launchTick)*FIXED_DT,
     kind:e.kind,position:e.crossing.intersection,goal:e.kind==='goal',
     scoringTeam:e.scoringTeam,fullBallCrossed:e.crossing.fullBallCrossed,
     lateralErrorM:Math.abs(e.crossing.intersection.y-shotSoloAudit.aimY),
     heightErrorM:Math.abs(e.crossing.intersection.z-shotSoloAudit.aimCentreZM),
     originalRapierSource:true,officialGoal:false}):null;
    shotSoloAudit=Object.freeze({...shotSoloAudit,
     ...(firstTimeShot?{postStrikeSamples}:{}),
     peakClearanceM:Math.max(shotSoloAudit.peakClearanceM,Math.max(0,physics.ball.position.z-0.11)),
      maxLateralBendM:Math.max(shotSoloAudit.maxLateralBendM,Math.abs(
       (physics.ball.position.y-shotSoloAudit.launchPosition.y)*shotSoloAudit.launchVelocity.x-
       (physics.ball.position.x-shotSoloAudit.launchPosition.x)*shotSoloAudit.launchVelocity.y)/
       Math.max(1e-8,Math.hypot(shotSoloAudit.launchVelocity.x,shotSoloAudit.launchVelocity.y))),crossing});
   }
  }
  const matchTimeline=matchTimelineObserver?.observe({
   physics,refereeEvidence
  })??null;
  const nativeDribbleAudit=isolatedDribbleAudit?.observe({
   physics,playerFrame,foot,action,
   physicalBodies:bodyGuardEnabled?engine.smallSidedBodyGuardSnapshot():null
  })??null;
  const transition=directedDribble?engine.duelTransitionSnapshot():null;
  const shieldAudit=shieldObserver?.observe({tick:physics.tick,players:playerFrame.players,ball:physics.ball,
   starts,bodyStarts:engine.smallSidedBodyGuardSnapshot()?.lowerLegBallStarts??[],action,carrierId:transition?.carrierId})??null;
  const duelActors=directedDribble?resolveDuelActors(playerFrame.players,shotSide,transition):null;
  const defensivePositioning=duelActors?planDribbleDefender({...duelActors,
   ballPosition:physics.ball.position,ballVelocity:physics.ball.velocity}):null;
  const contactContinuity=continuityObserver.observe({
   physics,playerFrame,foot,decisionEvidence
  });
  const carryMovementObservation=requestedCarry?observeExplicitCarryMovement({
   tick:physics.tick,requested:requestedCarry,actor:playerFrame.players.find(p=>p.id===shotSide+'-10'),
   decision:playerFrame.smallSidedMovementDecisions?.find(d=>d.id===shotSide+'-10'),
   ball:physics.ball,priorActor,priorBallVelocity:incomingVelocity,priorBallPosition,action,
   contactEvents:nativeCarryContactEvents??[]}):null;
  carryMovementMeasurements=carryMovementObservation?accumulateExplicitCarryMovement(carryMovementMeasurements,carryMovementObservation):null;
  carryTurnEpisode=carryMovementObservation?observeCarryTurnEpisode(carryTurnEpisode,{
   priorIntent:priorCarryIntent,observation:carryMovementObservation,actor:playerFrame.players.find(p=>p.id===shotSide+'-10'),
   ball:physics.ball,priorActor,priorBallPosition}):null;
  priorCarryIntent=requestedCarry;
  return Object.freeze({
   ...(carryMovementObservation?{carryMovementObservation,carryMovementMeasurements}:{}),
   ...(carryTurnEpisode?{carryTurnEpisode}:{}),
   scenarioId:id,shotSide:selectedShotSide,shotLane:selectedShotSide?shotLane:null,
   challengeSide:selectedChallengeSide,
   challengeScene:selectedChallengeSide?challengeScene:null,
   physicsTick:physics.tick,timeS:physics.tick*FIXED_DT,
   ball:physics.ball,
   players:Object.freeze(playerFrame.players.map(p=>Object.freeze({
    id:p.id,team:p.team,x:p.x,y:p.y
   }))),
   // M3 read-only canonical motion samples: no second mover or guessed
   // velocity and no authority outside the existing closed Action LAB.
   observedMovementPlayers:playerFrame.players,
   starts,action,evidence,decisionEvidence,contactContinuity,
   physicalRejectionAudit:engine.physicalRejectionAuditSnapshot?.()??null,
   nativePairedFootEvidence:foot.nativePairedFeet??null,
   nativeActionContactSolver,nativeCarryContactEvents,
   ...(collectiveControl?{contactEvidence:physics.tick>0?Object.freeze({foot,solver:engine.footContactSolverSnapshot()}):null}:{}),
   ...(aerialLab?{headerAudit,headerCrossAudit,aerialControlAudit,aerialDuelAudit,loftedPassAudit,volleyAudit,highClaimAudit}:{}),
   ...(collectiveControl?{collectiveControl,collectiveCounts:Object.freeze({...collectiveCounts}),collectiveEffectiveCarryTouches:collectiveCounts.carry+collectiveSolverCarryTouches,collectiveSolverCarryTouches,nativeKeeperStates:engine.nativeKeeperSnapshots()}:{}),
    labDynamicsVersion:currentDynamics?CURRENT_LAB_DYNAMICS_VERSION:null,
    latestOrientedReception:currentDynamics?(engine.latestLabReceptionSnapshot?.()??null):null,
   ...(passPairAudit?{passPairAudit}:{}),
   ...(interceptionAudit?{interceptionAudit,interceptionApproach:playerFrame.duelInterception??null}:{}),
   ...(blockAudit?{blockAudit,blockApproach:playerFrame.blockApproach??null}:{}),
   ...(playerFrame.defensiveDecision?{defensiveDecision:playerFrame.defensiveDecision}:{}),
   ...(crossPairAudit?{crossPairAudit}:{}),
    ...(shotSoloAudit?{shotSoloAudit}:{}),
   ...(keeperDive?{keeperDive}:{}),
   ...(keeperShotObserver?{keeperShotAudit:keeperShotObserver.observe({tick:physics.tick,
    ball:physics.ball,starts,action:nativeAction,event:refereeEvidence?.lastEvent,keeperDive})}:{}),
   ...(firstTouchCushion?{physicalFirstTouch,pressureEvidence}:{}),
   ...(adaptiveDecision?{physicalReceiverChoice,postDeferContinuity,
    physicalControlEvidence}:{}),
    ...(tapExperiment?{physicalReceiverTap,realReleaseSequence,
     realOpponentContest}:{}),
    ...(reachExperiment?{realBallReachM32:playerFrame.realBallReachM32}:{}),
    ...(basicFootwork?{baseFootworkAudit}:{}),
    ...(refereeMode||smallSided?{refereeEvidence,physicalRestart,b05bOutKick,b05bTake,
     matchTimeline}:{}),
    ...(nativeDribbleAudit?{nativeDribbleAudit}:{}),
    ...(shieldAudit?{shieldAudit}:{}),
    ...(defensivePositioning?{defensivePositioning}:{}),
    ...(directedDribble?{duelTackleProfile,duelTransition:transition,defensiveSlide:playerFrame.duelSlide??null,shoulderApproach:playerFrame.duelShoulder??null,interceptionApproach:playerFrame.duelInterception??null}:{}),
    ...(sharedLockedCarry?{sharedLockedCarry:true,soloCarryLockedPhase,soloCarryPlayerAttributes:selectedCarryAttributes,soloCarryMeasurements}:{}),
    ...(nativeFixedCarryResearch?{
      nativeFixedCarryResearch:true,
      nativeFixedSprintLongStride,
      soloSprintActiveFootReleaseM,soloSprintPursuitLeadM,
      ...(soloCarryMeasurements?{soloCarryMeasurements}:{}),
      soloCarryLockedPhase,
      soloCarryPlayerAttributes:selectedCarryAttributes,
      nativeRealShoeStartThisTick:
       action?.action==='carry'&&
       foot.nativeSoloFeet?.exclusivePhysicalStart===true,
      nativeShoeContactClaimed:
       action?.action==='carry'&&
       action?.nativeShoeContactVerified===true
    }:{}),
    ...(intentDrivenSoloCarry?{
     intentDrivenCarry:true,
     intentCarryImpulseCount,
     ...(soloCarryMeasurements?{soloCarryMeasurements}:{}),
     ...(soloCarryLockedPhase!==null?{
      soloCarryLockedPhase,
      soloCarryPlayerAttributes:selectedCarryAttributes}:{}),
     intentCarryImpulseThisTick:action?.action==='carry'&&
      action?.decisionContext?.intentDrivenSoloCarry===true,
     nativeShoeContactClaimed:false
    }:{}),
    ...(smallSided?{smallSidedParticipants:smallSided.activeIds,
     physicalShoeColliderCount:engine.originalSmallSidedPhysicalShoeColliderCount(),
     allowedFundamentals:engine.nativeFundamentalsSnapshot(),
     movementFundamentals:mover.nativeFundamentalsSnapshot(),
     permittedAerialSurfaces:effectiveAerialSurfaces,
     nativeContactMaterial:engine.nativeContactMaterialSnapshot(),
     smallSidedMovementDecisions:playerFrame.smallSidedMovementDecisions,
     ...(id==='carry-solo'?{
      soloCarryPhase:playerFrame.soloCarryPhase,
      soloNativeFeet:foot.nativeSoloFeet??null
     }:{}),
     smallSidedNativeBodyGuard:bodyGuardEnabled?
       engine.smallSidedBodyGuardSnapshot():null,
      smallSidedPhysicalFeedback:bodyGuardEnabled?
       playerFrame.smallSidedPhysicalFeedback:null,
     smallSidedVariantIndex:smallSided.variantIndex,
     genuinePhysicalPlayerCount:smallSided.genuinePhysicalPlayers,
     activeCollisionSource:'native-colliders-only',
     no11v11Authority:true}:{}),
    ...(goalkeeperSave?{
      goalkeeperDiveIntent:playerFrame.goalkeeperDiveIntent,
      goalkeeperDiveIntentTicks:playerFrame.goalkeeperDiveIntentTicks
    }:{}),
   eventCount:count,events:history,
   shotFlight:shotTrace,blockedShotObservation,
   carryTrace,carrySide:selectedCarrySide,
   priorRealPass:firstRealPass,receivingContact,
   firstOpposingShoe,controlScene:spec.mode==='control'?effectiveControlScene:null,
   controlSide:selectedControlSide,
   officialMatchResult:null,officialMatchPossession:false,
   scoreChanged:false,readOnlyEvidence:true
  });
 }
 let latest=record(engine.snapshot(),mover.snapshot());
 function snapshot(){if(disposed)throw new Error('Action LAB disposed');return latest;}
 function step(carryMovementIntent=null){
  if(disposed)throw new Error('Action LAB disposed');
  const requestedCarry=validateCarryMovementIntent(carryMovementIntent);
   if(selectedCarryAttributes!==null&&soloCarryLockedPhase===null&&!requestedCarry)
    throw new TypeError('Directional Carry profile requires explicit movement input');
   if(requestedCarry&&(id!=='carry-solo'||
     intentDrivenSoloCarry||nativeFixedCarryResearch||
     historicalCarryPhysics||historicalEvidenceBaseline||soloCarryLockedPhase!==null))
   throw new TypeError('Explicit Carry movement requires current unlocked solo LAB');
  const prior=engine.snapshot();
  let frame=mover.step(prior.ball.position,
   spec.mode==='control'?firstPhysicalPassAction:null,
   reachExperiment?engine.researchReceiverTapSnapshot():null,
   (groundLeadEnabled||goalkeeperSave||id==='carry-solo'||id==='dribble-1v1'||id==='keeper-1v1'||directedDribble||collectiveApproaches||interceptionAudit||blockAudit)?prior.ball.velocity:null,
   id==='keeper-1v1'&&!keeperSingleShot&&bodyGuardEnabled&&latest.keeperShotAudit?.reboundTick!=null&&
    !latest.keeperShotAudit.crossing&&!latest.keeperDive?.catchState?.active?
     {tick:prior.tick,reboundTick:latest.keeperShotAudit.reboundTick}:null,
   keeperSingleShot&&latest.keeperShotAudit?.shots===0&&!latest.keeperDive?.catchState?.active,directedDribble,
   latest.duelTransition??null,latest.interceptionAudit??null,latest.blockAudit??null,latest.collectiveControl??null,
   null,1,latest.action??null,requestedCarry,
   (requestedCarry?.stop&&(nativeSoleBrakeTrial||latest.carryMovementObservation?.requested.stop!==true)||
    nativeSoleBrakeTrial&&latest.smallSidedMovementDecisions?.some(d=>d.soleBrakeTrial?.dispatched))?
    engine.nativeSoleBrakeObservation?.(shotSide+'-10')??null:null,
   engine.groundLeadDeliverySnapshot?.()??null);
  const initialAfter=engine.step(frame);
   if(smallSided&&bodyGuardEnabled){
    // Only post-step original native manifolds feed the canonical mover.
    // The real shoe impulse in this tick has already been decided.
    mover.reconcileSmallSidedNativeBodyResponse(
     engine.smallSidedBodyGuardSnapshot());
    frame=mover.snapshot();
    engine.acknowledgeSmallSidedBodyFeedback(frame);
   }
  if(sourceRestart&&!b05bOutKick){
   b05bOutKick=engine.attemptB05bNativeOutboundKick(frame);
  }
  const after=sourceRestart?engine.snapshot():initialAfter;
  if(after.tick!==prior.tick+1||frame.tick!==after.tick)
   throw new Error('Action LAB must preserve real canonical 60Hz ticks');
  latest=record(after,frame,requestedCarry,requestedCarry?
   latest.observedMovementPlayers.find(p=>p.id===shotSide+'-10'):null,requestedCarry?prior.ball.position:null);
  if(refereeMode&&latest.refereeEvidence.lastEvent?.tick===after.tick&&
     latest.refereeEvidence.lastEvent.restart.ready){
   const ticket=latest.refereeEvidence.lastEvent.restart;
   physicalRestart=engine.applyBasicRestartAtBoundary(
    latest.refereeEvidence.lastEvent);
   refereeObserver.acknowledgeRestart(ticket);
   const matchTimeline=matchTimelineObserver.recordRestart({
    physicsTick:after.tick,refereeEvidence:refereeObserver.snapshot(),physicalRestart
   });
   latest=Object.freeze({...latest,
    refereeEvidence:refereeObserver.snapshot(),physicalRestart,matchTimeline});
  }
  if(sourceRestart&&physicalRestart&&after.tick>physicalRestart.tick&&!b05bTake){
   const take=engine.attemptB05bOriginalSetPiece(
    frame,latest.refereeEvidence.lastEvent.restart);
   if(take){
    b05bTake=take;
    count++;
    history=Object.freeze([...history,Object.freeze({
     tick:after.tick,kind:take.type+'-physical-attempt',
     actorId:take.actorId
    })].slice(-12));
    const matchTimeline=matchTimelineObserver.recordSetPiece({
     physicsTick:after.tick,take
    });
    latest=Object.freeze({...latest,
     ball:engine.snapshot().ball,b05bTake,matchTimeline,
     eventCount:count,events:history});
   }
  }
  return latest;
 }
 function dispose(){if(!disposed){disposed=true;engine.dispose();}}
 return Object.freeze({spec,focus,shotSide:selectedShotSide,
  shotLane:selectedShotSide?shotLane:null,
  carrySide:selectedCarrySide,
  controlScene:spec.mode==='control'?effectiveControlScene:null,
  controlSide:selectedControlSide,
  challengeSide:selectedChallengeSide,
  challengeScene:selectedChallengeSide?challengeScene:null,
  // Read-only access to the same Rapier body, for native cycle diagnostics.
  angularVelocity:()=>engine.angularVelocity(),snapshot,step,dispose,
  canonicalActionJournalSnapshot:engine.canonicalActionJournalSnapshot,
  canonicalActionJournalLatest:engine.canonicalActionJournalLatest});
}
const label=id=>id.replace('home-','Home #').replace('away-','Away #');
const number=n=>Number(n).toFixed(2);

// The UI is mounted once, no duplicated buttons or AI panels per action.
export function mountControlledActionLabs({getRapier,onOpen,onClose}){
 const by=id=>document.getElementById(id);
 const dialog=by('action-labs-dialog'),select=by('action-labs-choice');
 const shotSide=by('action-labs-shot-side'),
  shotSideLabel=by('action-labs-shot-side-label'),
  shotLaneChoice=by('action-labs-shot-lane'),
  shotLaneLabel=by('action-labs-shot-lane-label'),
  controlSceneChoice=by('action-labs-control-scene'),
  controlSceneLabel=by('action-labs-control-scene-label'),
  challengeSceneChoice=by('action-labs-challenge-scene'),
  challengeSceneLabel=by('action-labs-challenge-scene-label');
 const canvas=by('action-labs-pitch'),status=by('action-labs-status');
 const summary=by('action-labs-readout'),description=by('action-labs-description');
 const go=by('action-labs-play'),pause=by('action-labs-pause');
 const step=by('action-labs-step'),reset=by('action-labs-reset');
 if(!dialog||!select||!shotSide||!shotSideLabel||!shotLaneChoice||
    !shotLaneLabel||!controlSceneChoice||!controlSceneLabel||
    !challengeSceneChoice||!challengeSceneLabel||
    !canvas||!status||!summary||!description||
    !go||!pause||!step||!reset||
    !by('action-labs-open')||!by('action-labs-close'))
  throw new Error('Action LAB controls are missing');
 const all=[...ACTION_LAB_SCENARIOS,...SMALL_SIDED_LAB_SCENARIOS,...AERIAL_LAB_SCENARIOS];
 if(select.options.length!==all.length||
    all.some((s,i)=>select.options[i].value!==s.id))
  throw new Error('Action LAB menu must match the single scenario catalog');
 let session=null,playing=false,lastTime=0,accumulator=0;
 let trail=[];
 function stop(){playing=false;go.disabled=false;pause.disabled=true;}
 function draw(frame){
  const ctx=canvas.getContext('2d');
  const {X,Y}=drawPitchMarkings(ctx,canvas.width,canvas.height);
  ctx.beginPath();
  for(let i=0;i<trail.length;i++){
   const p=trail[i];
   if(!i)ctx.moveTo(X(p.x),Y(p.y));else ctx.lineTo(X(p.x),Y(p.y));
  }
  ctx.lineWidth=2.2;ctx.strokeStyle='#ffdf88';ctx.stroke();
  const selected=new Set(session.focus);
  for(const p of frame.players){
   if(!selected.has(p.id))continue; // keep the controlled scenario compact
   ctx.beginPath();ctx.arc(X(p.x),Y(p.y),8,0,Math.PI*2);
   ctx.fillStyle=p.team==='home'?'#a8dfff':'#ffb39a';
   ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle='#173b33';ctx.stroke();
   ctx.fillStyle='#102d2e';ctx.textAlign='center';
   ctx.textBaseline='middle';ctx.font='bold 9px system-ui';
   ctx.fillText(p.id.split('-')[1],X(p.x),Y(p.y));
  }
  const p=frame.ball.position;
  ctx.beginPath();ctx.arc(X(p.x),Y(p.y),7.5,0,Math.PI*2);
  ctx.fillStyle='#ffffff';ctx.fill();ctx.strokeStyle='#142b2a';
  ctx.lineWidth=2;ctx.stroke();
 }
 function render(){
  if(!session)return;
  const snap=session.snapshot();
  const ball=snap.ball.position;
  draw(snap);
  summary.textContent='Tick '+snap.physicsTick+' · '+
   number(snap.timeS)+' s · Ball ('+[ball.x,ball.y,ball.z].map(number).join(', ')+
   ') m · Real shoe STARTs '+snap.starts.length+' · Witnesses '+snap.eventCount+
   (snap.matchTimeline?
    ' · B06 '+snap.matchTimeline.clock.label+
    ' · LAB '+snap.matchTimeline.provisionalScore.home+
    '–'+snap.matchTimeline.provisionalScore.away+
    ' · match events '+snap.matchTimeline.matchEventCount+
    (snap.matchTimeline.outstandingDeadBall?' · dead ball pending':'')+
    ' · unofficial':'')+
   (snap.decisionEvidence.current.kind!=='none'?
    ' · Physical candidate '+snap.decisionEvidence.current.kind:'')+
   (snap.physicalFirstTouch?
    ' · Real first-touch cushion '+number(Math.hypot(
     snap.physicalFirstTouch.impulseNs.x,
     snap.physicalFirstTouch.impulseNs.y))+' Ns'+
    ' · pressure '+number(snap.physicalFirstTouch.measuredNearestOpponentM)+' m':'')+
   (snap.physicalReceiverChoice?
    ' · Native choice '+(snap.physicalReceiverChoice.physicalImpulseAllowed?
     'release existing clearance':'hold / no new impulse')+
    ' · defender '+number(snap.physicalReceiverChoice.nearestRealDefenderM)+' m':'')+
   (snap.postDeferContinuity?.active?
    ' · M28 physical follow-through '+snap.postDeferContinuity.active.observedTicks+
    '/120 ticks · ball gap '+
    number(snap.postDeferContinuity.active.lastActualBallGapM)+' m':
    snap.postDeferContinuity?.latestCompleted?
    ' · M28 measured '+snap.postDeferContinuity.latestCompleted.observedTicks+
    ' native ticks · no official possession':'')+
   (snap.physicalControlEvidence?.active?
    ' · M29 native pair '+snap.physicalControlEvidence.active.realActivePairTicks+
    ' ticks · recontacts '+
    snap.physicalControlEvidence.active.genuineReleaseThenRecontact:
    snap.physicalControlEvidence?.latestCompleted?
    ' · M29 '+snap.physicalControlEvidence.latestCompleted.physicalSequenceClassification+
    ' · official control unconfirmed':'')+
   (snap.realReleaseSequence?.active?
     ' · M30 real shoe release '+(snap.realReleaseSequence.active.genuineNativeReleaseObserved?
       'observed':'pending')+' · recontact '+
       (snap.realReleaseSequence.active.genuineNativeRecontactAfterRelease?'yes':'no'):
     snap.realReleaseSequence?.latestCompleted?
      ' · M30 '+snap.realReleaseSequence.latestCompleted.endReason+
      ' · official control unconfirmed':'')+
   (snap.goalkeeperDiveIntentTicks?
    ' · Keeper lateral dive approach '+snap.goalkeeperDiveIntentTicks+
    ' original 60Hz ticks · no confirmed save':'')+
   (snap.baseFootworkAudit?.trap?
    ' · B04 native TRAP tick '+snap.baseFootworkAudit.trap.tick:
    '')+
   (snap.baseFootworkAudit?.dribbleAttempt?
    ' · B04 physical DRIBBLE push tick '+
     snap.baseFootworkAudit.dribbleAttempt.tick:'')+
   (snap.baseFootworkAudit?.release?
    ' · actual shoe release '+snap.baseFootworkAudit.release.actualShoeEndTick+
    ' and independent recontact '+
     snap.baseFootworkAudit.release.actualShoeRecontactTick:'')+
   (snap.b05bTake?
    ' · B05b '+snap.b05bTake.type.toUpperCase()+
    ' physical attempt by '+snap.b05bTake.actorId+
    ' tick '+snap.b05bTake.tick+
    (snap.b05bTake.originalNativeShoeStart?
     ' · real set-piece native shoe START':
     ' · provisional unmodelled hand release'):'')+
   (snap.b05bOutKick?
    ' · native outbound shoe kick '+snap.b05bOutKick.actorId+
    ' tick '+snap.b05bOutKick.tick:'')+
   (snap.refereeEvidence?.lastEvent?
    ' · B05 '+snap.refereeEvidence.lastEvent.kind.toUpperCase()+
    (snap.refereeEvidence.lastEvent.scoringTeam?
     ' scoring '+snap.refereeEvidence.lastEvent.scoringTeam.toUpperCase():'')+
    ' · '+snap.refereeEvidence.lastEvent.restart.type.toUpperCase()+
    (snap.physicalRestart?' · same Rapier ball physically restarted':
     ' · no invented last touch'):'')+
   (snap.realBallReachM32?.activeTicks?
    ' · M32 real challenger direct-ball pursuit '+
    snap.realBallReachM32.activeTicks+' native ticks':
    '')+
   (snap.realOpponentContest?.active?
    ' · M31 real opponent shoe '+(snap.realOpponentContest.active.opposingShoeContactIsNative?
     'START tick '+snap.realOpponentContest.active.firstOpposingNativeShoeStartTick:
     'not observed')+
    ' · defender-ball '+number(snap.realOpponentContest.active.minimumRealOpponentToBallGapM)+' m':
   snap.realOpponentContest?.latestCompleted?
    ' · M31 '+snap.realOpponentContest.latestCompleted.classification+
    ' · NO official possession':'')+
   (snap.pressureEvidence?.active?
    ' · Live defender '+number(snap.pressureEvidence.active.lastRealOpponentGapM)+
    ' m · ball gap '+number(snap.pressureEvidence.active.finalBallGapM)+
    ' m · genuine recontacts '+
    snap.pressureEvidence.active.genuineSameReceiverRecontacts:
    snap.pressureEvidence?.completed?
    ' · Defended observation '+snap.pressureEvidence.completed.observedTicks+
    ' ticks · closest opponent '+
    number(snap.pressureEvidence.completed.minimumRealOpponentGapM)+' m'+
    ' · genuine recontacts '+
    snap.pressureEvidence.completed.genuineSameReceiverRecontacts+
    (snap.pressureEvidence.completed.subsequentPhysicalAction?
     ' · next action '+snap.pressureEvidence.completed.subsequentPhysicalAction.action:
     ''):'')+
   (snap.contactContinuity.active?
    ' · Post-contact '+snap.contactContinuity.active.observedTicks+
    '/60 actual ticks · ball travel '+
    number(snap.contactContinuity.active.cumulativeBallTravelXYM)+' m':
    snap.contactContinuity.latestCompleted?
    ' · Last post-contact: '+
    snap.contactContinuity.latestCompleted.observedTicks+
    ' measured ticks · no proven control':'')+
   (snap.shotFlight?' · '+(snap.shotFlight.actionType??'shot').toUpperCase()+' '+snap.shotFlight.team.toUpperCase()+
    ' · 3D path '+number(snap.shotFlight.path3DM)+' m'+
    ' · peak centre Z '+number(snap.shotFlight.maxCenterZM)+' m':'')+
   (snap.blockedShotObservation?' · All three SHOT lanes blocked':'')+
   (session.spec.goal==='control'&&snap.priorRealPass?
    ' · Physical PASS tick '+snap.priorRealPass.tick+
    ' → intended '+label(snap.priorRealPass.recipientId):'')+
   (snap.receivingContact?' · Real receiving shoe START tick '+
    snap.receivingContact.tick:'')+
   (snap.firstOpposingShoe?' · Opposing shoe START tick '+
    snap.firstOpposingShoe.tick+' · no verified reception':'')+
   (snap.carryTrace?' · CARRY '+snap.carryTrace.team.toUpperCase()+
    ' · observed ground path '+number(snap.carryTrace.path2DM)+' m':'');
  if(session.spec.mode==='situation'&&snap.refereeEvidence?.lastEvent){
   const event=snap.refereeEvidence.lastEvent;
   status.textContent='Real '+event.kind.toUpperCase()+
    ' from original Rapier ball at tick '+event.tick+
    ' · provisional '+snap.matchTimeline.provisionalScore.home+
    '–'+snap.matchTimeline.provisionalScore.away+
    ' · no official match result or unverified possession.';
  }else if(session.spec.mode==='situation'&&snap.action){
   status.textContent='Observed '+snap.action.team.toUpperCase()+' '+
    snap.action.action.toUpperCase()+' · genuine original Rapier shoe START '+
    'and impulse. No guaranteed pass, tackle, save or goal.';
  }else if(session.spec.mode==='referee'&&snap.b05bTake){
   const t=snap.b05bTake;
   status.textContent=t.originalNativeShoeStart?
    'B05b physical '+t.type.toUpperCase()+
    ' attempt: genuine independent original #9 Rapier shoe START and applied same-ball kick. No official result or possession.':
    'B05b provisional THROW-IN: current original #9 near the verified spot, physical same-ball launch. No native hand collider or legally confirmed throw.';
  }else if(session.spec.mode==='referee'&&snap.refereeEvidence?.lastEvent){
   const e=snap.refereeEvidence.lastEvent;
   status.textContent=e.provisionalGoalScored?
    'Observed genuine full-ball GOAL crossing ('+
      e.scoringTeam.toUpperCase()+
      '); original Rapier ball restarted with KICKOFF. No official match result.':
    e.restart.ready?
    'Observed genuine full-ball '+e.kind+' exit. Physical '+
     e.restart.type+' for '+e.restart.team+
     ' on the same Rapier ball.':
    'Observed genuine full-ball '+e.kind+
     ' exit. Last shoe touch unknown: '+e.restart.type+
     '; do not invent THROW-IN, CORNER or GOAL KICK ownership.';
  }else if(session.spec.id==='trap'&&snap.baseFootworkAudit?.trap){
   status.textContent='Verified '+snap.controlSide.toUpperCase()+' TRAP physical attempt: genuine separate receiving shoe START + Rapier cushioning impulse. No official control or possession.';
  }else if(session.spec.id==='dribble'&&snap.baseFootworkAudit?.release){
   status.textContent='Verified DRIBBLE physical sequence: original trap, second native shoe START with Rapier ball push, shoe END and independent recontact. No completed dribble or possession.';
  }else if(session.spec.id==='dribble'&&snap.baseFootworkAudit?.dribbleAttempt){
   status.textContent='Verified DRIBBLE physical attempt: original receiver cushioning and new native shoe START + real ball push; release/recontact pending. No possession.';
  }else if(snap.realOpponentContest?.latestCompleted?.opposingShoeContactIsNative){
   const e=snap.realOpponentContest.latestCompleted;
   status.textContent='M31: genuine opponent '+e.firstOpposingNativeShoeStartPlayerId+
    ' shoe-ball START tick '+e.firstOpposingNativeShoeStartTick+
    ' verified by native Rapier; NOT a proven tackle/interception/possession.';
  }else if(snap.realReleaseSequence?.latestCompleted?.sourceVerifiedSequence){
   const seq=snap.realReleaseSequence.latestCompleted;
   status.textContent='M30 observed: real shoe END tick '+seq.firstTrueShoeEndTick+
    ' and independent exclusive START tick '+seq.firstTrueSubsequentShoeStartTick+
    '; original action '+(seq.actualActionAfterTap?.action??'none')+
    '. No official dribble, control or possession.';
  }else if(snap.physicalReceiverTap){
   status.textContent='M30: real bounded second-shoe Rapier tap; watch native END/START. No possession awarded.';
  }else if(snap.physicalReceiverChoice){
   status.textContent='Research: genuine second shoe START → '+
    (snap.physicalReceiverChoice.physicalImpulseAllowed?
     'original clearance applied under observed pressure.':
     'clearance deferred without any new impulse.')+
    ' No official control or possession.';
  }else if(snap.physicalFirstTouch){
   status.textContent='Research: real receiving shoe START → bounded physical first-touch impulse; ball control and possession NOT confirmed.';
  }else if(snap.shotFlight?.observed3DFlight){
   status.textContent='Verified '+snap.shotFlight.team.toUpperCase()+
    ' '+(snap.shotFlight.actionType??'shot').toUpperCase()+
    ': exclusive shoe START + real Rapier impulse; observed 3D flight ('+
    snap.shotFlight.samples+' physical samples). '+
    (['tackle','interception'].includes(snap.shotFlight.actionType)?
     'No recovery, tackle win or interception confirmed.':
     'No goal awarded.');
  }else if(snap.carryTrace?.observedGroundMotion){
   status.textContent='Verified '+snap.carryTrace.team.toUpperCase()+
    ' CARRY: exclusive real Rapier shoe START and original ground-touch impulse; observed '+
    number(snap.carryTrace.path2DM)+' m ball motion. Dribble and possession unconfirmed.';
  }else if(snap.blockedShotObservation){
   status.textContent='Observed: genuine '+snap.shotSide.toUpperCase()+
    ' shoe START; original policy finds no open SHOT lane. No shot or goal awarded.';
  }else if(snap.evidence.witnessed){
   const kind=session.spec.goal;
   status.textContent=['tackle','interception'].includes(kind)?
    'Verified: original defender real Rapier shoe START + '+kind.toUpperCase()+
    ' impulse; no possession or recovery confirmed.':
    kind==='save'?
    'Verified: genuine Rapier keeper shoe START + SAVE parry impulse; not a confirmed save.':
    kind==='cross'?
    'Verified: genuine Rapier shoe START + lofted CROSS impulse; no completed cross or goal.':
    kind==='shot'?
    'Verified: genuine Rapier shoe START + SHOT impulse. No goal awarded.':
    kind==='pass'?
     'Verified: genuine Rapier shoe START + PASS impulse. Reception not assumed.':
    kind==='carry'?
     'Verified: genuine Rapier shoe START + CARRY impulse. Dribble unconfirmed.':
    kind==='control'?
     'Observed: separate teammate shoe-ball contact after real pass. No official possession.':
     'Observed: actual '+snap.challengeSide.toUpperCase()+
      ' shoe-ball START; no successful tackle or interception claimed.';
  }else if(session.spec.goal==='control'&&snap.receivingContact){
   status.textContent='Observed: separate teammate shoe-ball contact after real pass. No official possession.';
  }else if(session.spec.goal==='control'&&snap.firstOpposingShoe){
   status.textContent='Observed: genuine '+label(snap.firstOpposingShoe.playerId)+
    ' shoe-ball START before intended '+label(snap.priorRealPass.recipientId)+
    '. No verified reception, tackle or interception.';
  }else if(session.spec.goal==='control'&&snap.priorRealPass){
   status.textContent='Observed: genuine '+label(snap.priorRealPass.playerId)+
    ' PASS; awaiting authentic '+label(snap.priorRealPass.recipientId)+
    ' shoe-ball START. No possession awarded.';
  }else if(snap.eventCount===0&&snap.physicsTick>0){
   status.textContent='No '+session.spec.goal+
    ' witness yet · physical tick '+snap.physicsTick+
    '. No outcome is granted without genuine Rapier evidence.';
  }
 }
 function advance(){
  // A dead-ball state with unknown legal restart owner is NOT live play.
  // Leave the last genuine full-ball crossing on screen; otherwise Rapier
  // continues falling past the finite grass after play has stopped.
  if((session.spec.mode==='referee'||session.spec.mode==='situation')&&
     session.snapshot().refereeEvidence?.lastEvent&&
     !session.snapshot().refereeEvidence?.restartApplied)return;
  const f=session.step();const p=f.ball.position;
  trail.push({x:p.x,y:p.y});
  if(trail.length>450)trail.shift();
  render();
  if((session.spec.mode==='referee'||session.spec.mode==='situation')&&
     f.refereeEvidence?.lastEvent&&!f.refereeEvidence.restartApplied){
   stop();go.disabled=true;step.disabled=true;
  }
 }
 function resetSession(){
  stop();step.disabled=false;if(session)session.dispose();
  shotSideLabel.hidden=!(['shot','cross','save','tackle','interception','trap','dribble','goal','touchline','goal-line-out','throw-in','corner','goal-kick','carry','challenge'].includes(select.value)||
    [...SMALL_SIDED_LAB_SCENARIOS,...AERIAL_LAB_SCENARIOS].some(x=>x.id===select.value));
  shotLaneLabel.hidden=select.value!=='shot';
  controlSceneLabel.hidden=select.value!=='control';
  challengeSceneLabel.hidden=select.value!=='challenge';
  by('action-labs-title').textContent=select.selectedOptions[0].textContent.trim();
  session=createControlledActionLab(getRapier(),select.value,{
   // Hidden original research comparator, not a selectable gameplay LAB.
   historicalEvidenceBaseline:![...SMALL_SIDED_LAB_SCENARIOS,...AERIAL_LAB_SCENARIOS].some(x=>x.id===select.value),
   shotSide:(['shot','cross','save','tackle','interception','trap','dribble','goal','touchline','goal-line-out','throw-in','corner','goal-kick'].includes(select.value)||
    [...SMALL_SIDED_LAB_SCENARIOS,...AERIAL_LAB_SCENARIOS].some(x=>x.id===select.value))?shotSide.value:'home',
   shotLane:select.value==='shot'?shotLaneChoice.value:'open',
   carrySide:select.value==='carry'?shotSide.value:'home',
   controlScene:select.value==='control'?controlSceneChoice.value:'receive',
   challengeSide:select.value==='challenge'?shotSide.value:'away',
   challengeScene:select.value==='challenge'?challengeSceneChoice.value:'contact'
  });
  trail=[{x:session.snapshot().ball.position.x,
   y:session.snapshot().ball.position.y}];
  description.textContent=session.spec.mode==='situation'?
   session.spec.description+' Only selected participants have real Rapier shoe colliders; the other canonical identities remain for motion validation. No 11v11 match or official result.':
   ['throw-in','corner','goal-kick'].includes(select.value)?
    'B05b original native outbound shoe START, real full-ball exit and assigned restart. CORNER/GOAL KICK require a second genuine #9 shoe START to kick; THROW-IN uses an explicitly provisional same-ball hand-release proxy without simulated hands. No official result or possession.':
    session.spec.mode==='referee'?
    'B05 native 105×68m field referee: actual consecutive Rapier ball crossing, genuine last-shoe attribution or unresolved ownership; original same-world KICKOFF on a scored goal. No official competition result.':
    ['trap','dribble'].includes(select.value)?
    'B04 basic physical '+select.value.toUpperCase()+
    ': original pass and native receiving shoe cushion'+
    (select.value==='dribble'?
    ', second independent shoe START and real ball tap / physical recontact':
    '')+'. Attempts only, no completed reception, dribble or possession.':
    ['tackle','interception'].includes(select.value)?
    'B03 defensive attempt: the original #7 meets a real nearby opponent and an observed live ball. Only a genuine exclusive Rapier shoe START allows a deflection. No official recovery, possession, completed interception or successful tackle.':
    select.value==='save'?
    'B02 basic goalkeeper approach: the canonical keeper moves laterally from the actual incoming ball velocity; only a real exclusive native shoe START can produce a single Rapier parry impulse. No airborne dive, catch or successful save is assumed.':
    session.shotLane==='blocked'?
   'An opposing defender obstructs all goal-mouth lanes before tick zero. Observe real contact, never a fabricated SHOT.':
   session.controlScene==='receive-challenge'?
    'M32 research: original defender #7 uses the current REAL ball as its pursuit target only after authenticated M30 tap; same canonical 60Hz acceleration, turning, player separation and Rapier shoe collision apply; never infer a tackle or possession.':
    session.controlScene==='receive-contest'?
    'M31 research: original pre-start defender closer to the REAL receiver; native shoe-ball START required to claim a direct challenge. No tackle or possession awarded.':
    session.controlScene==='receive-release'?
    'M30 research: after genuine second shoe START, apply one bounded real Rapier tap and measure physical release/recontact; no dribble or possession awarded.':
    session.controlScene==='receive-pressure-decide'?
   'M27 research: the actual nearby defender affects the original receiver second-touch decision; real clearance or hold only, no automatic possession.':
   session.controlScene==='receive-decide'?
   'M27 research: real second-touch original clearance can be deferred if the original ball remains nearby and no defender is close. No automatic possession.':
   session.controlScene==='receive-pressure'?
   'M26 research: one pre-start real opposing midfielder presses the original receiver. Every shoe START, ball gap, and defender distance is measured from autonomous Rapier play. No fake control or possession.':
   session.controlScene==='receive-cushion'?
   'M25 genuine first-touch: compare original receiving contact with a single bounded Rapier cushioning impulse. Only native shoe START authorizes the attempt; no possession is awarded.':
   session.controlScene==='opponent-first'?
   'A true long PASS targets HOME #9. AWAY #7 approaches only after that physical PASS; observe the opposing shoe first, without awarding an interception, tackle or reception.':
   session.challengeScene==='no-contact'?
   'Ball starts far from all 22 canonical shoes. Observe a physically empty contact timeline; do not manufacture action, interception or possession.':
   session.spec.description;
  status.textContent='Ready · '+session.spec.title+
   ' · Play to observe genuine Rapier events; no result is pre-awarded.';
  accumulator=0;lastTime=0;render();
 }
 function loop(now){
  if(!dialog.open)return;
  if(playing&&session){
   if(lastTime){
    accumulator+=Math.min((now-lastTime)/1000,0.08);
    let iterations=0;
    while(accumulator>=FIXED_DT&&iterations<12){
     advance();accumulator-=FIXED_DT;iterations++;
    }
    if(iterations===12)accumulator=0;
   }
  }
  lastTime=now;requestAnimationFrame(loop);
 }
 const open=by('action-labs-open'),close=by('action-labs-close');
 open.addEventListener('click',()=>{
  if(!getRapier())return;
  onOpen();dialog.showModal();
  try{resetSession();requestAnimationFrame(loop);}
  catch(e){status.textContent='Cannot start: '+e.message;stop();}
 });
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
  stop();if(session){session.dispose();session=null;}
  trail=[];onClose();
 });
 shotSide.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 shotLaneChoice.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 controlSceneChoice.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 challengeSceneChoice.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 select.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 go.addEventListener('click',()=>{playing=true;go.disabled=true;pause.disabled=false;});
 pause.addEventListener('click',stop);
 step.addEventListener('click',()=>{stop();try{advance();}
  catch(e){status.textContent=e.message;}});
 reset.addEventListener('click',()=>{try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 stop();
 return Object.freeze({isOpen:()=>dialog.open});
}


/**
 * Compact read-only view of every actual small-sided field participant.
 * Each row is the canonical mover's SAME-tick chosen destination, not an
 * invented pass, possession, successful carry, or other match outcome.
 */
export function projectActiveLabDecisions(frame,focus){
 const ids=Array.isArray(focus)?focus:null;
 if(!frame||!Number.isSafeInteger(frame.physicsTick)||frame.physicsTick<0||
    !ids||ids.length<1||ids.length>7||
    new Set(ids).size!==ids.length||
    ids.some(id=>typeof id!=='string'||!/^(home|away)-(?:[1-9]|10|11)$/.test(id))||
    !Array.isArray(frame.smallSidedMovementDecisions))
  throw new TypeError('Only the original current small-sided decision source is permitted');
 if(frame.physicsTick===0&&frame.smallSidedMovementDecisions.length===0)
  return Object.freeze([]);
 const byId=new Map();
 for(const decision of frame.smallSidedMovementDecisions){
  if(!ids.includes(decision.id)||byId.has(decision.id)||
     decision.tick!==frame.physicsTick||decision.originalCanonicalMover!==true||
     decision.readOnly!==true||decision.actionConfirmed!==false||
     !['goalkeeping','press-ball','cover-pass','carry-ball','approach-ball','support-run','hold-pass-target','getting-up','shoulder-challenge','intercept-ball','block-shot','aerial-approach'].includes(decision.kind)||
     ![decision.target?.x,decision.target?.y,decision.speedMps].every(Number.isFinite))
   throw new TypeError('Invalid current authoritative mover intent');
  byId.set(decision.id,decision);
 }
 if(byId.size!==ids.length)
  throw new TypeError('Every on-field player must have one real chosen target');
 const action=frame.action?.appliedByRapier===true&&
  frame.action.actualPhysicsImpulseApplied===true&&
  frame.action.tick===frame.physicsTick?frame.action:null;
 return Object.freeze(ids.map(id=>{
  const d=byId.get(id);
  return Object.freeze({
   ...d,actualAction:action?.playerId===id?action.action:null,
   actualActionTick:action?.playerId===id?frame.physicsTick:null,
   contextualChoice:action?.playerId===id?
    action.decisionContext?.smallSidedChoice?.selected??null:null,
   officialResult:false
  });
 }));
}

const performedActionLabels=Object.freeze({
 carry:'Carry',pass:'Pass',cross:'Cross',shot:'Shot',shoot:'Shot',
 clearance:'Clearance',clear:'Clearance',tackle:'Tackle',intercept:'Interception',
 save:'Save',receive:'Reception',control:'Control'
});

// A real solver-only Carry is not a second kick. Require a current intentional
// mover decision and an exclusive new shoe contact with measured pair force.
// Never assign actor-specific impulse from whole-ball velocity changes.


// The Carry runway ends only on the common referee's genuine full-ball
// boundary event. Near-goal player/ball coordinates are never completion.
export function carryRunwayFinished(frame){
 return frame?.scenarioId==='carry-solo'&&!!frame.refereeEvidence?.lastEvent;
}

// Presentation-only aliases of the shared engine journal. No inference,
// deduplication by player/tick, or scene-specific classification here.
export function projectCanonicalLabActions(records,ids){
 const labels={carry:'Carry',pass:'Pass',cross:'Cross',reception:'First touch',shot:'Shot',clearance:'Clearance',
  tackle:'Tackle',interception:'Interception',block:'Block','shoulder-challenge':'Shoulder challenge',
  dive:'Dive','high-claim':'High claim',catch:'Catch',punch:'Punch',parry:'Parry','keeper-distribution':'Keeper distribution',feint:'Feint'};
 return Object.freeze(records.filter(r=>ids.includes(r.actorId)&&(r.kind==='action'||r.kind==='evidence'&&r.source==='native-sole-brake')).map(r=>{
  // Preserve the already accepted Brake diagnostic row, explicitly not a
  // counted canonical action. The journal and all action counters exclude it.
  let kind=r.kind==='evidence'?'brake':r.type.toLowerCase().replaceAll('_','-'),label=labels[kind]??kind;
  if(kind==='brake')label='Brake · Sole contact';
  else if(kind==='carry')label=carryPhaseLabel(r.carryPhase);
  else if(r.technique==='header'){label='Header · '+label;kind='header-'+kind;}
  else if(r.technique==='volley'){label='Volley';kind='volley';}
  else if(kind==='pass'&&r.deliveryProfile==='lofted'){
   kind='lofted-pass';label=r.loftedProfile==='switch'?'Switch of play':r.loftedProfile==='short'?'Short lofted pass':'Lofted pass';
  }else if(kind==='reception'){
   if(r.technique==='chest'||r.technique==='foot'){
    kind=r.technique+'-control';label=r.technique==='chest'?'Chest control':'Aerial foot control';
   }else kind='receiving-contact';
  }else if(kind==='keeper-distribution'){
   kind=r.releaseKind==='clearance'?'keeper-clearance':'keeper-pass';
   label=r.releaseKind==='clearance'?'Keeper clearance':'Keeper distribution';
  }else if(kind==='tackle'&&r.technique==='sliding-tackle')label='Sliding tackle contact';
  return Object.freeze({id:r.actorId,kind,label,recordId:r.recordId,recordKind:r.kind,canonicalType:r.type??null,
   occurrenceId:r.occurrenceId,occurrenceTick:r.occurrenceTick,recognitionTick:r.recognitionTick});
 }));
}

// Historical diagnostic projection retained for existing research comparators.
// It is not the canonical Actions table or a canonical count authority.
export function projectPerformedLabActions(frame,ids){
 const tick=frame.physicsTick,events=[];
 if(!Number.isSafeInteger(tick)||tick<=0)return Object.freeze([]);
 const action=frame.action;
 if(action?.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&
    action.tick===tick&&ids.includes(action.playerId))
  events.push({id:action.playerId,kind:action.nativeVolley===true?'volley':action.passTarget?.deliveryProfile==='lofted'?'lofted-pass':action.nativeExclusiveHeadStart===true?'header-'+action.action:action.nativeExclusiveAerialControlStart===true?action.surface+'-control':action.action,
   ...(action.action==='carry'?{carryPhase:action.decisionContext?.nativeCarryTouch?.phaseProposal?.phase??action.decisionContext?.nativeCarryTouch?.carryPhase??observedCarryPhase(frame,action.playerId)}:{}),
   label:action.nativeVolley===true?'Volley':action.passTarget?.deliveryProfile==='lofted'?(action.passTarget.loftedProfile==='switch'?'Switch of play':action.passTarget.loftedProfile==='short'?'Short lofted pass':'Lofted pass'):action.nativeExclusiveHeadStart===true?'Header · '+(performedActionLabels[action.action]??action.action):
    action.nativeExclusiveAerialControlStart===true?(action.surface==='chest'?'Chest control':'Aerial foot control'):performedActionLabels[action.action]??action.action});
 // First receiving contacts are actual native observations, not inferred
 // completed passes or successful possession. They have their own actor.
 const dives=frame.nativeKeeperStates?.length?frame.nativeKeeperStates:frame.keeperDive?[frame.keeperDive]:[];
 for(const dive of dives){
 if(dive?.tick===tick&&dive.started)events.push({id:dive.keeperId,kind:dive.plan?.kind==='high-claim'?'high-claim':dive.plan?.kind==='challenge'?'challenge':'dive',label:dive.plan?.kind==='high-claim'?'High claim':dive.plan?.kind==='challenge'?'Challenge':'Dive'});
 if(dive?.tick===tick&&dive.contactStarted)events.push({id:dive.keeperId,kind:'glove-contact',label:'Glove contact'});
 if(dive?.highHandAction?.tick===tick&&dive.highHandAction.kind==='punch'&&dive.highHandAction.actualPhysicsImpulseApplied===true)events.push({id:dive.keeperId,kind:'punch',label:'Punch'});
 if(dive?.catchState?.confirmedTick===tick)events.push({id:dive.keeperId,kind:'catch',label:'Catch'});
 if(dive?.tick===tick&&dive.catchState?.released)events.push({id:dive.keeperId,kind:'grip-lost',label:'Grip lost'});
 const distribution=dive?.distribution;
 if(distribution?.tick===tick&&distribution.appliedByRapier===true&&distribution.actualPhysicsImpulseApplied===true&&distribution.nativeGripReleased===true&&['pass','clearance'].includes(distribution.kind))
  events.push({id:distribution.keeperId,kind:'keeper-'+distribution.kind,label:distribution.kind==='pass'?'Keeper distribution':'Keeper clearance'});
 }
 const keeper=frame.keeperShotAudit;
 if(keeper?.deflection?.tick===tick)events.push({id:keeper.keeperId,kind:'deflection',label:'Deflection'});
 if(keeper?.secondShotTick===tick){
  const shot=events.find(e=>e.id===keeper.shooterId&&e.kind==='shot');
  if(shot)shot.label='Rebound shot';
 }
 if(keeper?.reboundRecoveryTick===tick)events.push({id:keeper.shooterId,kind:'rebound-contact',label:'Rebound contact'});
 // Actual actions are attributed to the acting player, not the starting role.
 if(frame.nativeDribbleAudit&&!frame.nativeDribbleAudit.soloCarry){
  for(const id of ids){
   const observed=events.find(e=>e.id===id&&['tackle','interception','carry'].includes(e.kind));
   if(observed?.kind==='tackle')observed.label=action.defensiveTarget?.intervention==='sliding-tackle'?'Sliding tackle contact':'Standing tackle attempt';
   else if(observed?.kind==='interception')observed.label='Interception contact';
   else if(observed?.kind==='carry')observed.label=carryPhaseLabel(observed.carryPhase);
   // Passive contacts are projected once, for every LAB, below.
  }
  if(frame.defensiveSlide?.started&&frame.defensiveSlide.tick===tick)events.push({id:frame.defensiveSlide.actorId,kind:'sliding-tackle',label:'Sliding tackle attempt'});
  if(frame.duelTransition?.lastShoulder?.tick===tick)events.push({id:frame.duelTransition.lastShoulder.actorId,kind:'shoulder-challenge',label:'Shoulder challenge'});
  if(frame.shieldAudit?.retained)events.push({id:frame.shieldAudit.actorId,kind:'retained-touch',label:'Retained touch'});
  if(action?.tick===tick&&action?.decisionContext?.isolatedDribbleTouch?.shieldingIntent){
   const carry=events.find(e=>e.kind==='carry'&&e.id===action.playerId);if(carry)carry.label='Carry · Shielding';
  }
 }
 const pass=frame.passPairAudit?.receivingContact;
 if(pass?.realRapierShoeStart===true&&pass.contactTick===tick)
  events.push({id:pass.receiverId,kind:'receiving-contact',
   label:pass.cushion?'First touch':'Receiving contact'});
 const cross=frame.crossPairAudit?.firstReceivingShoeStart;
 if(cross?.realRapierShoeStart===true&&cross.tick===tick)
  events.push({id:cross.recipientId,kind:'receiving-contact',
   label:frame.crossPairAudit.receivingCushion?'First touch':'Receiving contact'});
 // Common receiving impulse can exist without frame.action (e.g. collective play).
 const reception=frame.latestOrientedReception;
 if(reception?.tick===tick&&reception.actualPhysicsImpulseApplied===true&&reception.nativeExclusiveShoeStart===true&&!events.some(e=>e.id===reception.actorId&&e.kind==='receiving-contact'))
  events.push({id:reception.actorId,kind:'receiving-contact',label:'First touch'});
 const block=frame.blockAudit;
 if(block?.blocked===true&&block.contactTick===tick&&ids.includes(block.actorId))
  events.push({id:block.actorId,kind:'block',label:'Block'});
 // Rapier paired-foot START is per shoe, including a new foot entering
 // while the actor's other shoe remains active. Never infer a new Carry
 // impulse from movement intent, an active contact, or a speed change.
 // If a named physical action already accounts for the actor's contact,
 // keep its single row. Simultaneous feet otherwise share one tick row.
 for(const id of ids){
  const pair=frame.nativePairedFootEvidence?.[id];
  const shoeStart=pair?pair.started?.length>0:frame.starts?.includes(id);
  const legStart=frame.smallSidedNativeBodyGuard?.lowerLegBallStarts?.includes(id);
  if(!shoeStart&&!legStart)continue;
  const represented=events.some(e=>e.id===id&&(
   (action?.tick===tick&&action.playerId===id&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true)||
   ['receiving-contact','rebound-contact','block','ball-contact'].includes(e.kind)));
  if(!represented){
   const carry=shoeStart&&!legStart?(Array.isArray(frame.nativeCarryContactEvents)?frame.nativeCarryContactEvents.find(e=>e.id===id&&e.tick===tick):observeSolverCarryTouch(frame,id)):null;
   events.push(carry??{id,kind:'ball-contact',label:'Ball contact'});
  }
 }
 for(const touch of frame.nativeCarryContactEvents??[]){
  if(touch.tick===tick&&!events.some(e=>e.id===touch.id&&e.kind===touch.kind))events.push(touch);
 }
 // A delayed solver event retains its original START phase.
 for(let i=0;i<events.length;i++){
  const e=events[i];if(e.kind!=='carry')continue;
  const phase=SOLO_CARRY_PHASES.includes(e.carryPhase)?e.carryPhase:null;
  const shielding=e.label==='Carry · Shielding';
  events[i]={...e,carryPhase:phase,label:carryPhaseLabel(phase)+(shielding?' · Shielding':'')};
 }
 const keys=new Set();
 return Object.freeze(events.filter(event=>{
  if(!ids.includes(event.id)||typeof event.kind!=='string')return false;
  const key=event.id+'|'+event.kind;
  if(keys.has(key))return false;
  keys.add(key);return true;
 }).map(event=>Object.freeze(event)));
}
