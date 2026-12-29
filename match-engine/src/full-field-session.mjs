// SE-03D: private full-field lifecycle only. Same construction and tick
// runtime as the modern LABs. Clock/restart/official-authority gates stay here.
import {createCanonicalRuntime} from './canonical-runtime.mjs';
import {INITIAL_PLAYERS} from './player-movement.mjs';
import {advanceDangerousAttack} from './match-clock-policy.mjs';
import {smallSidedSetup} from './small-sided-lab-scenarios.mjs';
import {createBasicMatchTimelineB06,basicMatchClockB06,B06_HALF_TICKS} from './basic-match-clock-score-b06.mjs';
import {createClockState,advanceClock,recordPeriodEnd,evaluateDiagnosticTerminal,createDiagnosticEndReceipt,projectDiagnosticSportingClock} from './period-clock-a3.mjs';

// UME-06D: a private match lifecycle adapter, not another movement or
// action engine. Every live tick uses the same guarded full-field native
// policy. Existing B05/B06 independently observe the original ball.
// A dead ball or half-time closes the live gate until physical restart
// support is authenticated; this adapter never fabricates a restart.
export function createNativeFullFieldSession(RAPIER,{side='home',variantIndex=0,teamFormations=null,researchHalfTicks=B06_HALF_TICKS,nativeOpeningRequired=false,openingTeam='home',diagnosticPeriodClockPolicy=null,diagnosticPeriodAuthorityPolicy=null,groundLeadEnabled=false,groundControlMode='legacy',canonicalPhysicalProfile=null,canonicalBehaviorProfile=null,modernAdmission=null}={}){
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
    Object.keys(a).some(k=>!['policyVersion','ordinaryAllowanceTicks','physicalBudgetTicks','neutralEnvelope','dangerousAttack','maxContinuationTicks','secondPeriodTicks'].includes(k))||
    !Number.isSafeInteger(secondPeriodTicks)||secondPeriodTicks<120||secondPeriodTicks>B06_HALF_TICKS||
    !Number.isSafeInteger(a.physicalBudgetTicks)||a.physicalBudgetTicks<researchHalfTicks+secondPeriodTicks||
    !Number.isSafeInteger(a.maxContinuationTicks)||a.maxContinuationTicks<0||
    (Object.hasOwn(a,'dangerousAttack')?a.dangerousAttack!==true||Object.hasOwn(a,'neutralEnvelope'):!a.neutralEnvelope||
    Object.keys(a.neutralEnvelope).length!==4||!['maxAbsX','maxAbsY','maxHeight','maxSpeed'].every(k=>Number.isFinite(a.neutralEnvelope[k])&&a.neutralEnvelope[k]>=0))))
  throw new TypeError('A3 authority requires exclusive bounded test policy and explicit neutral envelope');
 const authority=a===null?null:Object.freeze({physicalBudgetTicks:a.physicalBudgetTicks,maxContinuationTicks:a.maxContinuationTicks,neutralEnvelope:a.neutralEnvelope?Object.freeze({...a.neutralEnvelope}):null});
 let comparisonClock=a!==null?createClockState({policyVersion:a.policyVersion,ordinaryAllowanceTicks:a.ordinaryAllowanceTicks,nominalPeriodTicks:[researchHalfTicks,secondPeriodTicks]}):diagnosticPeriodClockPolicy===null?null:createClockState({
  ...diagnosticPeriodClockPolicy,nominalPeriodTicks:[researchHalfTicks,researchHalfTicks]});
 let comparisonBlocked=null,endReceipt=null,continuation=null,stagedEnd=null,attack=null;
 const authorityRead=authority?()=>Object.freeze({state:stagedEnd?.state??comparisonClock,blocked:comparisonBlocked,endReceipt:stagedEnd?.endReceipt??endReceipt,physicalBudgetTicks:authority.physicalBudgetTicks}):null;
 function comparisonSnapshot(){
  return Object.freeze({state:comparisonClock,projection:projectDiagnosticSportingClock(comparisonClock),blocked:comparisonBlocked,
   diagnosticOnly:true,controlsNativePhases:authority!==null,lawfulWhistleVerified:false,
   ...(authority?{endReceipt}:{} )});
 }
 const id='full-field-native',fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
 const runtime=createCanonicalRuntime(RAPIER,fixture.ball,{
  canonicalPhysicalProfile,canonicalBehaviorProfile,
  diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,diagnosticSmallSidedVariantIndex:variantIndex,
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,
  diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,diagnosticGroundLeadEnabled:groundLeadEnabled,diagnosticGroundControlMode:groundControlMode,diagnosticNativeHalfTicks:researchHalfTicks,
  diagnosticNativeOpeningRequired:nativeOpeningRequired,nativeOpeningTeam:openingTeam,nativeTeamFormations:teamFormations,diagnosticPeriodAuthority:authorityRead
 },engine=>({researchSmallSidedSituation:id,researchSmallSidedSide:side,
   researchSmallSidedVariantIndex:variantIndex,researchSmallSidedBodyFeedback:true,researchCollectiveApproaches:true,...(teamFormations===null?{}:{teamFormations}),
   researchNativeFundamentals:engine.nativeFundamentalsSnapshot()}),modernAdmission);
 const {engine,mover}=runtime;
 try{
  const ledger=createBasicMatchTimelineB06({b06bRealHalftimePause:true,nativeHalfTicks:researchHalfTicks,nativeOpeningRequired,nativeOpeningTeam:openingTeam,diagnosticPeriodAuthority:authorityRead,rulesOfPlay:modernAdmission!==null});
  let disposed=false,phase=nativeOpeningRequired?'opening-awaiting-native-placement':'first-half',playedTicks=0,secondHalfStarted=false,latest;
  function observeComparison(tick,timeline,evidence,restartTake,physics,players){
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
     // The match follows the attack in progress. Diagnostic runs keep their
     // explicit neutral envelope and fail closed outside it.
     attack=env||fresh||comparisonClock.episode?null:advanceDangerousAttack(attack,{tick,players,
      control:engine.collectiveControlSnapshot(),ball,attackPolarity:engine.nativeAttackPolaritySnapshot()});
     const neutral=env===null?!attack?.threat:!comparisonClock.episode&&Math.abs(ball.position.x)<=env.maxAbsX&&
      Math.abs(ball.position.y)<=env.maxAbsY&&ball.position.z<=env.maxHeight&&Math.hypot(...Object.values(ball.velocity))<=env.maxSpeed;
     // A verified take on the target interval is already executed, not a
     // newly entitled attack and not a cancelled restart. Count it once.
     const classification=fresh?'boundary':comparisonClock.lastInterval.kind==='dead-ball'?'dead-ball':neutral?'neutral':env===null?'threat':'unknown';
     const decision=evaluateDiagnosticTerminal(comparisonClock,{classification,threat:attack?.threat??null,continuation,maxContinuationTicks:authority.maxContinuationTicks});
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
   observeComparison(physics.tick,timeline,evidence,restartTake,physics,frame.players);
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
  function step(carryMovementIntent=null){
   if(disposed)throw new Error('Native full-field session disposed');
   if(!['first-half','second-half'].includes(phase))throw new Error('Native full-field live play paused pending authenticated restart or full-time');
   if(carryMovementIntent!==null&&(modernAdmission===null||carryMovementIntent.stop!==true))throw new TypeError('Private admitted full-field accepts only a native carrier stop intent');
   const prior=engine.snapshot(),control=engine.collectiveControlSnapshot();
   const {physics,frame}=runtime.step(prior,{
    reconcileBody:true,context:{realBallVelocity:prior.ball.velocity,collectiveControl:control,
     attackPolarity:engine.nativeAttackPolaritySnapshot(),carryMovementIntent,
     priorGroundLeadDelivery:engine.groundLeadDeliverySnapshot(),
     restartTakerId:engine.nativeRestartTakerSnapshot(),offsideIds:engine.nativeOffsideIdsSnapshot()}
   });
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
   const {physics,frame}=runtime.step(prior,{
    reconcileBody:true,context:{realBallVelocity:prior.ball.velocity,collectiveControl:control,
     restartPlacement:placement,attackPolarity:engine.nativeAttackPolaritySnapshot()}
   });
   if(physics.tick!==latest.tick+1||frame.tick!==physics.tick)throw new Error('Native restart requires consecutive physical 60Hz ticks');
   const take=engine.nativeRestartTakeSnapshot();
   return observe(physics,frame,take?.tick===physics.tick?take:null);
  }
  function dispose(){if(!disposed){disposed=true;runtime.dispose();}}
  return runtime.bindSession({snapshot,step,placeRestart,placeSecondHalf,advanceRestart,dispose,
   groundLeadDeliverySnapshot:engine.groundLeadDeliverySnapshot,
   ...(engine.canonicalPhysicalTopologySnapshot?{canonicalPhysicalTopologySnapshot:engine.canonicalPhysicalTopologySnapshot}:{}),
   canonicalActionJournalSnapshot:engine.canonicalActionJournalSnapshot,
   canonicalActionJournalLatest:engine.canonicalActionJournalLatest,
   ...(nativeOpeningRequired?{placeOpening}:{})},()=>({phase,playedTicks,secondHalfStarted,comparisonClock,
    comparisonBlocked,endReceipt,continuation,stagedEnd,...(attack===null?{}:{attack}),ledger:ledger.canonicalFutureStateSnapshot()}));
 }catch(error){runtime.dispose();throw error;}
}

