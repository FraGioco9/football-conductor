import {requireDiagnosticEndReceipt} from './period-clock-a3.mjs';
// #628 B06a — read-only match clock and provisional scoreboard.
// All events must come from the B05 original Rapier referee and its
// independently rechecked, sequential, live original-ball geometry.
// This observer NEVER awards an official match result, match possession,
// or permission to bypass the real half-time restart.
import {FIXED_DT,ENGINE_VERSION,BALL_RADIUS} from './core.mjs';
import {FOOT_SOLVER_EVIDENCE_VERSION} from './player-foot-contact-solver.mjs';
import {attackDirection,periodKickoffTeam,validateAttackPolarity,teamAttackingEnd,oppositeTeam} from './match-directions.mjs';
import {OFFENCE_RULES,UNDECIDED_TOUCH_SOURCE,directGoalCounts,indirectFreeKick,undecidedTouchTeam} from './rules-of-play.mjs';
import {FOOT_CONTACT_VERSION} from './player-foot-contact.mjs';
import {UNIFORM_AUTONOMOUS_ACTION_VERSION} from './player-ball-uniform-autonomous-action.mjs';
import {B05_REFEREE_VERSION,detectFirstFullyOutBallB05,verifiedSharedContactTeam}
 from './basic-match-referee-b05.mjs';
export const B06_TIMELINE_VERSION='me-628-b06-native-match-timeline-v1';
export const B06_HALF_TICKS=45*60*60;
export const B06_FULL_TICKS=90*60*60;
// Two minutes: far beyond any real restart, so a taker who never kicks fails loudly.
export const B06_MAX_RESTART_WAIT_TICKS=2*60*60;
const freeze=Object.freeze;
const validTeam=x=>x==='home'||x==='away';
const positiveInteger=n=>Number.isSafeInteger(n)&&n>=0;
const ballXYZ=b=>b&&['x','y','z'].every(k=>Number.isFinite(b[k]));
export function basicMatchClockB06(tick){
 if(!positiveInteger(tick))throw new TypeError('B06 requires a nonnegative original integer 60Hz tick');
 const capped=Math.min(tick,B06_FULL_TICKS);
 const fullSeconds=Math.floor(capped/60);
 const min=Math.floor(fullSeconds/60),sec=fullSeconds%60;
 const label=String(min).padStart(2,'0')+':'+String(sec).padStart(2,'0');
 return freeze({
  sourceTick:tick,source:'original-fixed-60hz-rapier-tick',
  elapsedS:capped*FIXED_DT,
  label,minute:min,second:sec,
  halfTimeReached:tick>=B06_HALF_TICKS,
  regulation90Reached:tick>=B06_FULL_TICKS,
  phase:tick<B06_HALF_TICKS?'first-half':
   tick===B06_HALF_TICKS?'half-time-boundary':
   tick<B06_FULL_TICKS?'second-half-clock-projection':'full-time-clock-boundary',
  halfTimeRestartVerified:false,
  completedMatchVerified:false,
  readOnlyClock:true
 });
}
export function createBasicMatchTimelineB06({b06bRealHalftimePause=false,nativeHalfTicks=null,attackPolarity=1,nativeOpeningRequired=false,nativeOpeningTeam='home',diagnosticPeriodAuthority=null,rulesOfPlay=false}={}){
 const openingTeam=periodKickoffTeam(nativeOpeningTeam,'opening'),secondHalfTeam=periodKickoffTeam(nativeOpeningTeam,'second-half');
 if(typeof rulesOfPlay!=='boolean')throw new TypeError('B06 rules of play must be explicit');
 validateAttackPolarity(attackPolarity);
 if(typeof nativeOpeningRequired!=='boolean'||nativeOpeningRequired&&(nativeHalfTicks===null||attackPolarity!==1))
  throw new TypeError('B06 native opening requires original first-half period ledger');
 if(diagnosticPeriodAuthority!==null&&(typeof diagnosticPeriodAuthority!=='function'||!nativeOpeningRequired))
  throw new TypeError('B06 A3 authority requires original opening');
 if(nativeHalfTicks!==null&&(!b06bRealHalftimePause||!positiveInteger(nativeHalfTicks)||nativeHalfTicks<120||nativeHalfTicks>B06_HALF_TICKS))
  throw new TypeError('B06 native period ledger requires bounded real physical half');
 if(typeof b06bRealHalftimePause!=='boolean')
  throw new TypeError('B06b half-time pause is exclusively boolean');
 // Dead-ball waiting is real physical time but never played time, so it must
 // not use up the physical allowance of a complete native match.
 let deadBallTicks=0,restartWaitTicks=0;
 let tick=-1,lastBall=null,lastEvent=null,lastRestart=null,
  lastSetPiece=null,lastGoalKickoff=null,lastNativeShot=null,
  nativeOpeningPlacement=null,nativeOpeningTake=null,nativeHalfPlacement=null,nativeHalfTake=null,nativeFullTime=null,
  diagnosticFirstEnd=null,diagnosticEnd=null,cancelledEventTick=null,
  events=freeze([]),
  score=freeze({home:0,away:0});
 const eventTicks=new Set();
 // A placement is not a take. Only the modern native period ledger uses
 // this stricter distinction; historical DEV comparators retain their contract.
 const nativeRestartAwaitingTake=()=>nativeHalfTicks!==null&&lastRestart!==null&&lastSetPiece===null&&lastRestart.sourceEventTick!==cancelledEventTick;
 const outstanding=()=>lastEvent!==null&&lastRestart?.sourceEventTick!==lastEvent.tick&&cancelledEventTick!==lastEvent.tick;
 const nativeOpeningAwaitingTake=()=>nativeOpeningRequired&&nativeOpeningPlacement!==null&&nativeOpeningTake===null;
 const nativeHalfAwaitingTake=()=>nativeHalfTicks!==null&&nativeHalfPlacement!==null&&nativeHalfTake===null;
 function snapshot(){
  const clock=basicMatchClockB06(Math.max(0,tick));
  const deadBall=outstanding();
  return freeze({
   version:B06_TIMELINE_VERSION,tick,
   clock,provisionalScore:score,
   ...(attackPolarity!==1?{attackPolarity}:{}),
   matchEvents:events,matchEventCount:events.length,
   ...(diagnosticPeriodAuthority?{diagnosticPeriodEnd:diagnosticEnd}:{}),
   lastNativeBoundaryEvent:lastEvent,
   lastPhysicalRestart:lastRestart,lastPhysicalSetPiece:lastSetPiece,
   lastPhysicalGoalKickoff:lastGoalKickoff,
   lastOriginalNativeShot:lastNativeShot,
   phase:deadBall?'dead-ball-awaiting-source-verified-restart':
    clock.phase,
   outstandingDeadBall:deadBall,
   scoreSource:'original-full-ball-rapier-crossing-only',
   halfTimeRestartVerified:nativeHalfTake!==null,fullTimeVerified:nativeFullTime!==null,
   ...(nativeHalfTicks!==null?{nativeHalfPlacement,nativeHalfTake,nativeFullTime,
    nativeRestartAwaitingTake:nativeRestartAwaitingTake(),
    nativeHalfAwaitingTake:nativeHalfAwaitingTake()}:{}),
   ...(nativeOpeningRequired?{nativeOpeningPlacement,nativeOpeningTake,nativeOpeningAwaitingTake:nativeOpeningAwaitingTake(),openingKickoffVerified:nativeOpeningTake!==null}:{}),
   officialMatchScore:null,officialMatchResult:null,
   officialPossession:false,matchAuthority:false,readOnly:true
  });
 }
 function add(event){
  const key=event.type+':'+event.tick;
  if(eventTicks.has(key))
   throw new TypeError('B06 refuses duplicate same-tick original match evidence');
  eventTicks.add(key);
  // A 90-minute match can have >1000 real events; bounded UI history only.
  events=freeze([...events,event].slice(-2048));
 }
 function observe({physics,refereeEvidence}={}){
  if(nativeFullTime||diagnosticPeriodAuthority&&(diagnosticPeriodAuthority().blocked||diagnosticFirstEnd&&!nativeHalfPlacement))throw new TypeError('B06 native period ledger is terminal');
  const n=physics?.tick,b=physics?.ball?.position;
  if(!positiveInteger(n)||n!==tick+1||
    n-deadBallTicks>(diagnosticPeriodAuthority?diagnosticPeriodAuthority().physicalBudgetTicks:(b06bRealHalftimePause?B06_FULL_TICKS+7200:B06_FULL_TICKS))||
    physics?.version!==ENGINE_VERSION||!ballXYZ(b)||
    refereeEvidence?.version!==B05_REFEREE_VERSION||
    refereeEvidence.tick!==n||
    (refereeEvidence.attackPolarity??1)!==attackPolarity||
    refereeEvidence.original22Source!==true||
    refereeEvidence.readOnlyObservation!==true||
    refereeEvidence.matchAuthority!==false||
    refereeEvidence.officialMatchResult!==null||
    refereeEvidence.officialPossession!==false||
    !positiveInteger(refereeEvidence.provisionalGoals?.home)||
    !positiveInteger(refereeEvidence.provisionalGoals?.away))
   throw new TypeError('B06 requires the next exact original Rapier/B05 referee tick');
  const waiting=!diagnosticPeriodAuthority&&nativeRestartAwaitingTake();
  if(waiting&&restartWaitTicks>=B06_MAX_RESTART_WAIT_TICKS)throw new TypeError('B06 native restart was never taken');
  if(nativeOpeningRequired&&n>0&&!nativeOpeningPlacement)
   throw new TypeError('B06 native opening placement required before physical preparation');
  const latest=refereeEvidence.lastEvent;
  if(latest!==null&&(
    !positiveInteger(latest.tick)||latest.tick>n||
    latest.originalRapierSource!==true||
    latest.officialResult!==false||
    latest.officialMatchPossession!==false))
   throw new TypeError('B06 rejects untrusted native boundary event');
  if(latest?.tick===n&&latest.kind==='offence')observeOffence(n,b,latest);
  else if(latest?.tick===n){
   const crossing=lastBall?detectFirstFullyOutBallB05(lastBall,b):null;
   const disallowed=latest.disallowedGoal?verifiedDisallowedGoal(latest,crossing):null;
   if(!crossing||(disallowed?latest.kind!=='goal-line':crossing.edge!==latest.kind)||
      latest.crossing?.source!=='real-consecutive-rapier-centres'||
      latest.crossing.fullBallCrossed!==true||
      crossing.axis!==latest.crossing.axis||
      crossing.side!==latest.crossing.side||
      !ballXYZ(latest.crossing.intersection)||
      ['x','y','z'].some(k=>Math.abs(
       crossing.intersection[k]-latest.crossing.intersection[k])>1e-6)||
      !Number.isFinite(latest.gameClockS)||
      Math.abs(latest.gameClockS-n*FIXED_DT)>1e-7)
    throw new TypeError('B06 must independently re-observe true fully crossed original Rapier ball');
   const goal=latest.kind==='goal';
   const scorer=goal?teamAttackingEnd(crossing.side,attackPolarity):null;
   const seenTeam=latest.lastVerifiedTouch?.team??verifiedSharedContactTeam(latest.sharedContact,n);
   const undecided=rulesOfPlay&&!goal&&!disallowed&&seenTeam===null;
   if((latest.undecidedLastTouch===true)!==undecided||undecided&&latest.restart?.source!==UNDECIDED_TOUCH_SOURCE)
    throw new TypeError('B06 rejects an unverified undecided last touch');
   const lastTeam=disallowed?.team??(undecided?undecidedTouchTeam(crossing,attackPolarity):seenTeam);
   const attacking= crossing.axis==='x'?teamAttackingEnd(crossing.side,attackPolarity):null;
   const expectedKind=goal?'kickoff':crossing.edge==='touchline'?
    lastTeam===null?'unresolved-throw-in':'throw-in':
    lastTeam===null?'unresolved-goal-line':lastTeam===attacking?'goal-kick':'corner';
   const expectedTeam=goal?oppositeTeam(scorer):lastTeam===null?null:
    crossing.edge==='touchline'?oppositeTeam(lastTeam):
    expectedKind==='corner'?attacking:oppositeTeam(attacking);
   const restart=latest.restart;
   if(!restart||typeof restart.type!=='string'||
      (lastTeam!==null&&!validTeam(lastTeam))||
      restart.type!==expectedKind||restart.team!==expectedTeam||restart.ready!==(expectedTeam!==null)||
      latest.provisionalGoalScored!==goal||
      latest.goalCountedOnlyInDevLab!==goal||
      latest.scoringTeam!==scorer||
      (goal&&(restart.type!=='kickoff'||restart.ready!==true||
       restart.team!==(scorer==='home'?'away':'home')))||
      (!goal&&!['touchline','goal-line'].includes(latest.kind))||
      (!goal&&(restart.type==='kickoff'||!['throw-in','corner','goal-kick',
       'unresolved-throw-in','unresolved-goal-line'].includes(restart.type)))||
      (restart.ready===false&&(restart.team!==null||
       !restart.type.startsWith('unresolved-'))))
    throw new TypeError('B06 rejects forged goal, team or restart ownership');
   if(outstanding()||
      nativeRestartAwaitingTake()||nativeHalfAwaitingTake()||nativeOpeningRequired&&!nativeOpeningTake)
    throw new TypeError('B06 rejects a new event before an authenticated prior restart');
   const nextScore=goal?freeze({...score,[scorer]:score[scorer]+1}):score;
   // Validate the prospective scoreboard before committing any event state.
   if(nextScore.home!==refereeEvidence.provisionalGoals.home||nextScore.away!==refereeEvidence.provisionalGoals.away)
    throw new TypeError('B06 score must match independently verified original B05 goals');
   score=nextScore;
   lastEvent=latest;lastRestart=null;lastSetPiece=null;
   lastGoalKickoff=null;
   add(freeze({
    type:goal?'goal':latest.kind,tick:n,
    elapsedS:n*FIXED_DT,scoringTeam:scorer,
    lastTouchId:latest.lastVerifiedTouch?.playerId??null,
    awardedRestart:restart.type,
    awardedTeam:restart.team,
    originalRapierCrossing:true,
    officialMatchEvent:false
   }));
  }else if(lastEvent!==latest&&(latest!==null||nativeHalfTicks!==null)){
   throw new TypeError('B06 rejects a swapped/stale B05 event without a new crossing');
  }
  if(score.home!==refereeEvidence.provisionalGoals.home||
     score.away!==refereeEvidence.provisionalGoals.away)
   throw new TypeError('B06 score must match independently verified original B05 goals');
  restartWaitTicks=waiting?restartWaitTicks+1:0;if(waiting)deadBallTicks++;
  tick=n;lastBall=freeze({...b});
  return snapshot();
 }
 // Every ruling is checked against this ledger's own record of the last take.
 function latestTake(){
  return [lastSetPiece,nativeHalfTake,nativeOpeningTake].filter(Boolean).sort((p,q)=>q.tick-p.tick)[0]??null;
 }
 function verifiedDisallowedGoal(latest,crossing){
  const phase=latest.disallowedGoal,take=latestTake();
  if(!rulesOfPlay||crossing?.edge!=='goal'||!take||phase.takeTick!==take.tick||phase.takerId!==take.actorId||phase.team!==take.team||
    (take.type!==undefined&&phase.kind!==take.type)||directGoalCounts(phase,teamAttackingEnd(crossing.side,attackPolarity)))
   throw new TypeError('B06 rejects an unverified disallowed goal');
  return phase;
 }
 function observeOffence(n,ball,latest){
  const o=latest.offence,touch=latest.lastVerifiedTouch,take=latestTake(),expected=rulesOfPlay&&validTeam(o?.team)?indirectFreeKick(ball,o.team,attackPolarity):null;
  const same=expected&&['type','team','ready','source'].every(k=>latest.restart?.[k]===expected[k])&&
   ['x','y','z'].every(k=>Math.abs(latest.restart.spot?.[k]-expected.spot[k])<=1e-6);
  if(!same||latest.crossing!==null||latest.scoringTeam!==null||latest.provisionalGoalScored!==false||latest.goalCountedOnlyInDevLab!==false||
    !OFFENCE_RULES.includes(o.rule)||touch?.tick!==n||touch.playerId!==o.playerId||touch.team!==o.team||!o.playerId.startsWith(o.team+'-')||
    Math.abs(latest.gameClockS-n*FIXED_DT)>1e-7||
    (o.rule==='second-touch'?!take||o.restartTakeTick!==take.tick||o.playerId!==take.actorId:
     o.rule==='keeper-second-handling'?!positiveInteger(o.releaseTick)||o.releaseTick>=n:
     typeof o.passerId!=='string'||!o.passerId.startsWith(o.team+'-')||o.passerId===o.playerId||!positiveInteger(o.passTick)||o.passTick>=n))
   throw new TypeError('B06 rejects an unverified offence');
  if(outstanding()||nativeRestartAwaitingTake()||nativeHalfAwaitingTake()||nativeOpeningRequired&&!nativeOpeningTake)
   throw new TypeError('B06 rejects a new event before an authenticated prior restart');
  lastEvent=latest;lastRestart=null;lastSetPiece=null;lastGoalKickoff=null;
  add(freeze({type:'offence',tick:n,elapsedS:n*FIXED_DT,rule:o.rule,scoringTeam:null,lastTouchId:o.playerId,
   awardedRestart:latest.restart.type,awardedTeam:latest.restart.team,originalRapierCrossing:false,officialMatchEvent:false}));
 }

 function recordRestart({physicsTick,refereeEvidence,physicalRestart}={}){
  if(nativeFullTime||tick<1||physicsTick!==tick||!lastEvent||
    lastEvent.tick!==tick||lastRestart!==null||cancelledEventTick===lastEvent.tick||
    refereeEvidence?.lastEvent!==lastEvent||
    refereeEvidence.restartApplied!==true||
    !lastEvent.restart.ready||
    !physicalRestart||physicalRestart.tick!==tick||
    physicalRestart.sourceEventTick!==lastEvent.tick||
    physicalRestart.originalRapierBallRepositioned!==true||
    physicalRestart.realShoeContact!==false||
    physicalRestart.officialMatchResult!==null||
    physicalRestart.kind!==lastEvent.restart.type||
    physicalRestart.assignedTeam!==lastEvent.restart.team||
    nativeHalfTicks!==null&&(physicalRestart.sameOriginalRapierWorld!==true||
     physicalRestart.deadBallPlacementOnly!==true||physicalRestart.playerTeleports!==false||
     typeof physicalRestart.takerId!=='string'||!physicalRestart.takerId.startsWith(physicalRestart.assignedTeam+'-')||
     !ballXYZ(physicalRestart.ball?.position)||!ballXYZ(physicalRestart.ball?.velocity)||
     Math.hypot(...Object.values(physicalRestart.ball.velocity))!==0))
   throw new TypeError('B06 cannot invent a restart without original exact-tick Rapier placement');
  lastRestart=physicalRestart;
  if(nativeHalfTicks!==null)lastBall=freeze({...physicalRestart.ball.position});
  add(freeze({
   type:'restart-placement',tick,kind:physicalRestart.kind,
   team:physicalRestart.assignedTeam,
   originalGoalOrOutTick:lastEvent.tick,
   sameOriginalRapierBall:true,deadBallPlacementOnly:true,
   officialMatchEvent:false
  }));
  return snapshot();
 }

 // H2b2b1: observe the same ORIGINAL uniform policy, Rapier shoe and solver
 // used in the Action LAB, but now under the regulated 60Hz match clock.
 // A SHOT is an attempt; ball crossing is observed separately by B05/B06.
 function recordNativeLiveShot({
  physicsTick,playedTicks,physics,action,foot,solver,refereeEvidence
 }={}){
  const n=physicsTick,side=action?.team,actor=action?.playerId;
  const target=action?.shotTarget;
  if(n!==tick||n<1||!Number.isSafeInteger(playedTicks)||
     playedTicks<1||playedTicks>B06_FULL_TICKS||
     physics?.version!==ENGINE_VERSION||physics.tick!==n||
     !ballXYZ(physics.ball?.position)||
     !ballXYZ(physics.ball?.velocity)||
     !['home','away'].includes(side)||actor!==side+'-10'||
     action?.tick!==n||action?.version!==UNIFORM_AUTONOMOUS_ACTION_VERSION||
     action.action!=='shot'||action.appliedByRapier!==true||
     action.actualPhysicsImpulseApplied!==true||
     action.actionSource!=='internal-uniform-22-player-ai'||
     action.physicalTrigger!=='same-tick-real-rapier-shoe-start'||
     action.physicalPrerequisites?.physicsTick!==n||
     action.physicalPrerequisites?.actorId!==actor||
     action.physicalPrerequisites?.originalPhysicalGuardsPassed!==true||
     action.physicalPrerequisites?.exclusiveShoeStart!==true||
     action.decisionContext?.shotRange!==true||
     action.officialMatchAction!==false||
     action.officialMatchPossession!==false||
     action.officialGoalEvidence!==false||
     action.officialMatchResult!==null||
     target?.source!=='same-tick-closed-goal-lane-from-live-22-players'||
     target.physicsTick!==n||target.shooterId!==actor||
     target.team!==side||target.attemptOnly!==true||
     target.shotOnTarget!==null||target.goalScored!==null||
     !Number.isFinite(target.originX)||!Number.isFinite(target.originY)||
     !Number.isFinite(target.targetY)||!Number.isFinite(target.laneClearanceM)||
     target.laneClearanceM<2.4||
     target.targetX!==(side==='home'?52.5:-52.5)||
     Math.abs(target.targetY)>3.55||
     Math.hypot(physics.ball.position.x-target.originX,
       physics.ball.position.y-target.originY)>0.02||
     !Number.isFinite(action.impulseNs?.x)||
     !Number.isFinite(action.impulseNs?.y)||
     !Number.isFinite(action.impulseNs?.z)||
     (side==='home'?action.impulseNs.x<=0:action.impulseNs.x>=0)||
     action.impulseNs.z<=0||
     foot?.version!==FOOT_CONTACT_VERSION||
     foot.tick!==n||foot.started?.length!==1||
     foot.active?.length!==1||
     foot.started[0]!==actor||foot.active[0]!==actor||
     solver?.version!==FOOT_SOLVER_EVIDENCE_VERSION||
     solver.tick!==n||!Array.isArray(solver.pairs)||
     !solver.pairs.some(p=>p.id===actor&&p.beganThisTick&&
       p.collisionActive&&p.manifolds?.some(m=>m.geometricContacts>0))||
     refereeEvidence?.version!==B05_REFEREE_VERSION||
     refereeEvidence.tick!==n||refereeEvidence.lastVerifiedTouch?.tick!==n||
     refereeEvidence.lastVerifiedTouch.playerId!==actor||
     refereeEvidence.lastVerifiedTouch.team!==side||
     refereeEvidence.lastVerifiedTouch.nativeExclusiveShoeStart!==true||
     refereeEvidence.officialMatchResult!==null||
     lastNativeShot?.tick===n||
     (lastEvent!==null&&lastRestart?.sourceEventTick!==lastEvent.tick))
   throw new TypeError('B06 refuses native live SHOT without same-tick original policy, Rapier sole and solver');
  lastNativeShot=action;
  add(freeze({
   type:'native-shot-physical-attempt',tick:n,
   playedTicks,playedTime:basicMatchClockB06(playedTicks).label,
   team:side,actorId:actor,
   originalPolicyActionSource:true,
   originalRapierShoeStart:true,
   originalRapierSolverManifold:true,
   actualOriginalBallImpulse:true,
   originalShotTarget:target,
   observedBallCentre:freeze({...physics.ball.position}),
   verifiedGoalScored:null,
   noScoringConclusionFromShot:true,
   officialMatchEvent:false
  }));
  return snapshot();
 }
 // H2b2a: an actual native kickoff is NOT equivalent to ball placement.
 // Keep the independent original B05/B06 goal reference, the only same-world
 // native START/manifold, the physical impulse and PLAYED vs physics clocks.
 function recordGoalKickoff({
  physicsTick,playedTicks,refereeEvidence,physicalKickoff,foot,solver
 }={}){
  const take=physicalKickoff,playerId=take?.actorId;
  if(!Number.isSafeInteger(physicsTick)||physicsTick!==tick||
     !Number.isSafeInteger(playedTicks)||playedTicks<0||
     playedTicks>B06_FULL_TICKS||
     !lastEvent||lastEvent.kind!=='goal'||!lastRestart||
     lastGoalKickoff!==null||lastRestart.kind!=='kickoff'||
     lastRestart.sourceEventTick!==lastEvent.tick||
     lastRestart.originalRapierBallRepositioned!==true||
     lastRestart.realShoeContact!==false||
     refereeEvidence?.version!==B05_REFEREE_VERSION||
     refereeEvidence.tick!==tick||
     refereeEvidence.lastEvent!==lastEvent||
     refereeEvidence.restartApplied!==true||
     refereeEvidence.officialMatchResult!==null||
     !take||take.tick!==tick||
     take.sourceEventTick!==lastEvent.tick||
     tick<=lastRestart.tick||!validTeam(take.team)||
     take.team!==lastRestart.assignedTeam||
     take.team!==lastEvent.restart.team||
     playerId!==take.team+'-10'||
     take.genuineExclusiveOriginalShoeStart!==true||
     take.currentRapierContactManifold!==true||
     take.original22PlayerFrame!==true||
     take.originalBallImpulseApplied!==true||
     take.sameOriginalRapierWorld!==true||
     take.officiallyAwardedPossession!==false||
     take.officialMatchResult!==null||
     !Number.isFinite(take.impulseNs?.x)||
     !Number.isFinite(take.impulseNs?.y)||
     !Number.isFinite(take.impulseNs?.z)||
     (take.team==='home'?take.impulseNs.x<=0:take.impulseNs.x>=0)||
     !ballXYZ(take.ball?.position)||
     Math.hypot(take.ball.position.x,take.ball.position.y)>0.65||
     Math.abs(take.ball.position.z-BALL_RADIUS)>0.3||
     foot?.tick!==tick||!Array.isArray(foot.started)||
     !Array.isArray(foot.active)||
     foot.started.length!==1||foot.active.length!==1||
     foot.started[0]!==playerId||foot.active[0]!==playerId||
     solver?.version!==FOOT_SOLVER_EVIDENCE_VERSION||
     solver.tick!==tick||!Array.isArray(solver.pairs)||
     !solver.pairs.some(p=>p.id===playerId&&p.beganThisTick&&
       p.collisionActive&&p.manifolds?.some(m=>m.geometricContacts>0)))
   throw new TypeError('B06 refuses kickoff without original current-tick native shoe, goal ticket and physical ball');
  lastGoalKickoff=take;
  add(freeze({
   type:'kickoff-physical-attempt',tick,playedTicks,
   playedTime:basicMatchClockB06(playedTicks).label,
   sourceGoalTick:lastEvent.tick,
   team:take.team,actorId:playerId,
   genuineOriginalRapierShoeStart:true,
   actualOriginalBallImpulse:true,
   playResumedWithoutAwardedPossession:true,
   officialMatchEvent:false
  }));
  return snapshot();
 }
 function recordSetPiece({physicsTick,take}={}){
  if(nativeFullTime||physicsTick!==tick||!lastEvent||!lastRestart||cancelledEventTick===lastEvent.tick||
    !take||take.tick!==tick||tick<=lastRestart.tick||
    lastSetPiece!==null||
    take.type!==lastRestart.kind||
    take.team!==lastRestart.assignedTeam||
    typeof take.actorId!=='string'||
    !take.actorId.startsWith(take.team+'-')||
    take.singleOriginalRapierBall!==true||
    take.physicalImpulseApplied!==true||
    take.officialMatchAction!==false||
    take.officialPossession!==false||
    take.officialMatchResult!==null||
    nativeHalfTicks!==null&&(take.sourceEventTick!==lastEvent.tick||
     take.actorId!==lastRestart.takerId||take.sameOriginalRapierWorld!==true||
     (take.type!=='throw-in'&&take.currentRapierContactManifold!==true)||
     (take.type==='throw-in'&&take.originalNativeHandContact!==true))||
    !(take.originalNativeShoeStart===true&&
      take.provisionalHandReleaseWithoutHandCollider===false&&
      take.type!=='throw-in'||
      take.type==='throw-in'&&
      take.originalNativeShoeStart===false&&
      take.provisionalHandReleaseWithoutHandCollider===true&&
      take.legalThrowConfirmed===false||
      take.type==='throw-in'&&take.originalNativeShoeStart===false&&
      take.provisionalHandReleaseWithoutHandCollider===false&&take.originalNativeHandContact===true&&
      take.nativeTwoHandSolverContact===true&&take.nativeGripReleased===true&&
      take.sameOriginalRapierWorld===true&&take.sourceEventTick===lastEvent.tick&&
      Number.isSafeInteger(take.gripTick)&&take.gripTick>lastRestart.tick&&take.tick-take.gripTick>=30&&
      take.confirmedTicks>=6&&take.legalThrowConfirmed===false))
   throw new TypeError('B06 physical restart must use current genuine original shoe or authenticated hand source');
  lastSetPiece=take;
  add(freeze({
   type:'set-piece-physical-attempt',tick,kind:take.type,
   team:take.team,actorId:take.actorId,
   originalNativeShoeStart:take.originalNativeShoeStart,
   unmodelledHandRelease:take.provisionalHandReleaseWithoutHandCollider,
   ...(take.originalNativeHandContact===true?{nativeHandRelease:true,legalThrowConfirmed:false}:{}),
   sameOriginalRapierBall:true,officialMatchEvent:false
  }));
  return snapshot();
 }
 // Opening is a period ticket, not a goal or boundary. The session/core
 // will own physical placement and live-clock gating; this ledger only
 // accepts exact-source evidence, never grants official authority.
 function recordNativeOpeningPlacement({physicsTick,playedTicks,placement}={}){
  if(!nativeOpeningRequired||nativeOpeningPlacement||tick!==0||physicsTick!==tick||playedTicks!==0||lastEvent!==null||
     placement?.tick!==tick||placement.playedTicks!==0||placement.periodRestart!=='opening'||
     placement.kind!=='kickoff'||placement.assignedTeam!==openingTeam||placement.takerId!==openingTeam+'-10'||
     placement.attackPolarity!==1||placement.sourceEventTick!==null||
     placement.originalRapierBallRepositioned!==true||placement.sameOriginalRapierWorld!==true||
     placement.deadBallPlacementOnly!==true||placement.realShoeContact!==false||placement.playerTeleports!==false||
     placement.officialMatchResult!==null||!ballXYZ(placement.ball?.position)||
     Math.hypot(placement.ball.position.x,placement.ball.position.y)>1e-6||
     Math.abs(placement.ball.position.z-BALL_RADIUS)>1e-6||
     !ballXYZ(placement.ball?.velocity)||Math.hypot(...Object.values(placement.ball.velocity))!==0)
   throw new TypeError('B06 refuses opening placement without exact native period source');
  nativeOpeningPlacement=placement;lastBall=freeze({...placement.ball.position});
  add(freeze({type:'opening-placement',tick,playedTicks:0,team:openingTeam,sameOriginalRapierBall:true,officialMatchEvent:false}));
  return snapshot();
 }
 function recordNativeOpeningTake({physicsTick,playedTicks,take,foot,solver}={}){
  if(!nativeOpeningRequired||!nativeOpeningPlacement||nativeOpeningTake||physicsTick!==tick||tick<=nativeOpeningPlacement.tick||
     playedTicks!==0||take?.tick!==tick||take.playedTicks!==0||take.periodRestart!=='opening'||take.sourceEventTick!==null||
     take.type!=='kickoff'||take.actorId!==openingTeam+'-10'||take.team!==openingTeam||take.attackPolarity!==1||take.formationReady!==true||
     !ballXYZ(take.impulseNs)||!rulesOfPlay&&take.impulseNs.x*attackDirection(openingTeam,1)<=0||
     take.originalNativeShoeStart!==true||take.currentRapierContactManifold!==true||
     take.physicalImpulseApplied!==true||take.sameOriginalRapierWorld!==true||
     take.officialMatchResult!==null||take.officialPossession!==false||
     foot?.tick!==tick||foot.started?.length!==1||foot.active?.length!==1||
     foot.started[0]!==take.actorId||foot.active[0]!==take.actorId||
     solver?.version!==FOOT_SOLVER_EVIDENCE_VERSION||solver.tick!==tick||
     !solver.pairs?.some(p=>p.id===take.actorId&&p.beganThisTick===true&&p.collisionActive===true&&p.manifolds?.some(m=>m.geometricContacts>0)))
   throw new TypeError('B06 refuses opening kickoff without exact native shoe/solver evidence');
  nativeOpeningTake=take;
  add(freeze({type:'opening-physical-kickoff',tick,playedTicks:0,actorId:take.actorId,team:take.team,officialMatchEvent:false}));
  return snapshot();
 }
 function recordNativeHalfPlacement({physicsTick,playedTicks,placement}={}){
  if(nativeHalfTicks===null||nativeOpeningRequired&&!nativeOpeningTake||nativeHalfPlacement||physicsTick!==tick||
     (diagnosticPeriodAuthority?(!diagnosticFirstEnd||diagnosticPeriodAuthority().endReceipt!==diagnosticFirstEnd||playedTicks!==diagnosticFirstEnd.playedTicks):playedTicks!==nativeHalfTicks)||
     outstanding()||nativeRestartAwaitingTake()||nativeFullTime||
     placement?.tick!==tick||placement.playedTicks!==playedTicks||placement.periodRestart!=='second-half'||
     placement.kind!=='kickoff'||placement.assignedTeam!==secondHalfTeam||placement.takerId!==secondHalfTeam+'-10'||
     attackPolarity!==1||placement.attackPolarity!==-1||
     placement.originalRapierBallRepositioned!==true||placement.sameOriginalRapierWorld!==true||
     placement.realShoeContact!==false||placement.playerTeleports!==false||
     placement.officialMatchResult!==null||placement.sourceEventTick!==null||
     !ballXYZ(placement.ball?.position)||Math.hypot(placement.ball.position.x,placement.ball.position.y)>1e-6||
     Math.abs(placement.ball.position.z-BALL_RADIUS)>1e-6||
     !ballXYZ(placement.ball?.velocity)||Math.hypot(...Object.values(placement.ball.velocity))!==0)
   throw new TypeError('B06 refuses second-half placement without exact native period source');
  nativeHalfPlacement=placement;attackPolarity=-1;lastBall=freeze({...placement.ball.position});
  add(freeze({type:'half-time-placement',tick,playedTicks,team:secondHalfTeam,sameOriginalRapierBall:true,officialMatchEvent:false}));
  return snapshot();
 }
 function recordNativeHalfTake({physicsTick,playedTicks,take,foot,solver}={}){
  if(nativeHalfTicks===null||!nativeHalfPlacement||nativeHalfTake||physicsTick!==tick||
     playedTicks!==(diagnosticPeriodAuthority?diagnosticFirstEnd?.playedTicks:nativeHalfTicks)||take?.tick!==tick||tick<=nativeHalfPlacement.tick||
     take.periodRestart!=='second-half'||take.playedTicks!==playedTicks||take.sourceEventTick!==null||
     take.type!=='kickoff'||take.actorId!==secondHalfTeam+'-10'||take.team!==secondHalfTeam||
     attackPolarity!==-1||take.attackPolarity!==-1||take.formationReady!==true||!rulesOfPlay&&!(take.impulseNs?.x*attackDirection(secondHalfTeam,-1)>0)||
     take.originalNativeShoeStart!==true||take.currentRapierContactManifold!==true||
     take.physicalImpulseApplied!==true||take.sameOriginalRapierWorld!==true||
     take.officialMatchResult!==null||take.officialPossession!==false||
     foot?.tick!==tick||foot.started?.length!==1||foot.active?.length!==1||
     foot.started[0]!==take.actorId||foot.active[0]!==take.actorId||
     solver?.version!==FOOT_SOLVER_EVIDENCE_VERSION||solver.tick!==tick||
     !solver.pairs?.some(p=>p.id===take.actorId&&p.beganThisTick&&p.collisionActive&&p.manifolds?.some(m=>m.geometricContacts>0)))
   throw new TypeError('B06 refuses second-half kickoff without exact native shoe/solver evidence');
  nativeHalfTake=take;
  add(freeze({type:'second-half-physical-kickoff',tick,playedTicks,actorId:take.actorId,team:take.team,officialMatchEvent:false}));
  return snapshot();
 }
 function recordDiagnosticPeriodEnd(receipt,{validateOnly=false}={}){
  if(!diagnosticPeriodAuthority||nativeFullTime||!nativeOpeningTake)throw new TypeError('B06 A3 end gate unavailable');
  const index=nativeHalfTake?1:0;
  requireDiagnosticEndReceipt(diagnosticPeriodAuthority,receipt,tick,receipt.playedTicks,index,lastEvent);
  if((index===0&&diagnosticFirstEnd)||index===1&&!diagnosticFirstEnd||
     Boolean(receipt.boundaryEvent)!==Boolean(outstanding()||nativeRestartAwaitingTake())||
     receipt.boundaryEvent?.restart.type==='penalty')throw new TypeError('B06 A3 inconsistent end/cancellation');
  if(validateOnly)return receipt;
  if(receipt.boundaryEvent){
   cancelledEventTick=receipt.boundaryEvent.tick;
   add(freeze({type:'period-end-restart-cancelled',tick,originalEventTick:cancelledEventTick,kind:receipt.boundaryEvent.restart.type,officialMatchEvent:false}));
  }
  diagnosticEnd=receipt;
  if(index===0)diagnosticFirstEnd=receipt;
  else nativeFullTime=freeze({tick,playedTicks:receipt.playedTicks,abbreviatedResearchRun:true,boundaryPendingAtPeriodEnd:false,matchAuthority:false,officialMatchResult:null});
  add(freeze({type:index===0?'diagnostic-half-time':'full-time',tick,officialMatchEvent:false}));
  return receipt;
 }
 function recordNativeFullTime({physicsTick,playedTicks}={}){
  if(diagnosticPeriodAuthority||nativeHalfTicks===null||!nativeHalfTake||nativeFullTime||nativeRestartAwaitingTake()||physicsTick!==tick||playedTicks!==2*nativeHalfTicks)
   throw new TypeError('B06 requires two completed native physical periods');
  nativeFullTime=freeze({tick,playedTicks,abbreviatedResearchRun:nativeHalfTicks!==B06_HALF_TICKS,
   // Preserve the current bounded terminal gate; A3 will decide the law
   // for boundary events coinciding with the final live tick.
   boundaryPendingAtPeriodEnd:lastEvent!==null&&lastRestart?.sourceEventTick!==lastEvent.tick,
   matchAuthority:false,officialMatchResult:null});
  add(freeze({type:'full-time',tick,playedTicks,officialMatchEvent:false}));
  return snapshot();
 }
 return freeze({observe,recordRestart,recordNativeLiveShot,
  canonicalFutureStateSnapshot:()=>structuredClone({attackPolarity,tick,lastBall,lastEvent,lastRestart,lastSetPiece,lastGoalKickoff,
   lastNativeShot,nativeOpeningPlacement,nativeOpeningTake,nativeHalfPlacement,nativeHalfTake,nativeFullTime,
   diagnosticFirstEnd,diagnosticEnd,cancelledEventTick,events,score,eventTicks:[...eventTicks]}),
  recordGoalKickoff,recordSetPiece,recordNativeHalfPlacement,recordNativeHalfTake,recordNativeFullTime,
  ...(nativeOpeningRequired?{recordNativeOpeningPlacement,recordNativeOpeningTake}:{}),
  ...(diagnosticPeriodAuthority?{recordDiagnosticPeriodEnd}:{}),snapshot});
}
