// #628 B06a — 90-minute match clock boundary and source-gated
// provisional goals / restart / set-piece event ledger.
// Does NOT simulate 90 minutes, half-time kickoff or a final official result.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,createEngine,ENGINE_VERSION,FIXED_DT,BALL_RADIUS} from '../src/core.mjs';
import {FOOT_SOLVER_EVIDENCE_VERSION} from '../src/player-foot-contact-solver.mjs';
import {createPlayerMovement} from '../src/player-movement.mjs';
import {createBasicMatchRefereeB05,resolveB05BoundaryRestart,detectFirstFullyOutBallB05,B05_REFEREE_VERSION} from '../src/basic-match-referee-b05.mjs';
import {attackDirection,teamAttackingEnd} from '../src/match-directions.mjs';
import {createBasicMatchTimelineB06,basicMatchClockB06,B06_HALF_TICKS,B06_FULL_TICKS,B06_MAX_RESTART_WAIT_TICKS} from '../src/basic-match-clock-score-b06.mjs';

test('B06 clock counts only exact original 60Hz ticks; 45/90-minute boundaries are projections, not completed play',()=>{
 assert.equal(FIXED_DT,1/60);
 assert.equal(B06_HALF_TICKS,162000);
 assert.equal(B06_FULL_TICKS,324000);
 for(const [ticks,label,phase] of [
  [0,'00:00','first-half'],
  [60,'00:01','first-half'],
  [3600,'01:00','first-half'],
  [161999,'44:59','first-half'],
  [162000,'45:00','half-time-boundary'],
  [162001,'45:00','second-half-clock-projection'],
  [180000,'50:00','second-half-clock-projection'],
  [323999,'89:59','second-half-clock-projection'],
  [324000,'90:00','full-time-clock-boundary'],
  [324001,'90:00','full-time-clock-boundary']
 ]){
  const c=basicMatchClockB06(ticks);
  assert.equal(c.label,label);
  assert.equal(c.phase,phase);
  assert.equal(c.sourceTick,ticks);
  assert.equal(c.halfTimeRestartVerified,false);
  assert.equal(c.completedMatchVerified,false);
  assert.equal(c.readOnlyClock,true);
 }
 for(const input of [-1,1.2,NaN,Infinity,null,undefined,'60'])
  assert.throws(()=>basicMatchClockB06(input),TypeError);
});

test('UME-06D4A goal-end ownership, corner and goal-kick reverse without changing identity (geometry contract)',()=>{
 for(const polarity of [1,-1])for(const end of [1,-1]){
  const attacker=end===polarity?'home':'away',defender=attacker==='home'?'away':'home';
  assert.equal(attackDirection(attacker,polarity),end);
  assert.equal(teamAttackingEnd(end,polarity),attacker);
  const intersection={x:end*52.61,y:7,z:0.11};
  const award=(edge,lastTouchTeam)=>resolveB05BoundaryRestart({edge,side:end,intersection,lastTouchTeam,attackPolarity:polarity});
  assert.equal(award('goal',null).team,defender);
  assert.equal(award('goal-line',defender).type,'corner');
  assert.equal(award('goal-line',defender).team,attacker);
  assert.equal(award('goal-line',attacker).type,'goal-kick');
  assert.equal(award('goal-line',attacker).team,defender);
  assert.equal(award('goal-line',null).ready,false);
  assert.equal(award('touchline','home').team,'away');
  assert.equal(award('touchline','away').team,'home');
 }
});

test('UME-06D4A opposite physical goal belongs to correct reversed team on original Rapier flight and independent ledger',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const end of [1,-1]){
  const engine=createEngine(R,{preset:'roll',seed:'ume06-d4a-'+end,x:end*47.8,y:end*2.8,z:0,vx:end*25,vy:0,vz:0},
   {diagnosticPlayerFootContactsEnabled:true});
  const mover=createPlayerMovement(),referee=createBasicMatchRefereeB05({attackPolarity:-1}),
   ledger=createBasicMatchTimelineB06({attackPolarity:-1}),wrong=createBasicMatchTimelineB06();
  try{
   let physics=engine.snapshot(),frame=mover.snapshot(),verified=null;
   for(let k=0;k<=60;k++){
    const evidence=referee.observe({physics,playerFrame:frame,foot:engine.footContactSnapshot(),
     solver:k===0?null:engine.footContactSolverSnapshot()});
    if(k===0)assert.throws(()=>wrong.observe({physics,refereeEvidence:evidence}),/next exact/);
    const timeline=ledger.observe({physics,refereeEvidence:evidence});
    if(evidence.lastEvent){
     const expected=end===1?'away':'home';
     assert.equal(evidence.lastEvent.kind,'goal');
     assert.equal(evidence.lastEvent.scoringTeam,expected);
     assert.equal(evidence.provisionalGoals[expected],1);
     assert.equal(timeline.provisionalScore[expected],1);
     assert.equal(timeline.provisionalScore[expected==='home'?'away':'home'],0);
     assert.equal(timeline.officialMatchResult,null);
     verified={end,team:expected,tick:k};break;
    }
    frame=mover.step(physics.ball.position,null,null,physics.ball.velocity);
    physics=engine.step(frame);
   }
   assert.ok(verified,'actual reversed-end full-ball goal crossing required');
   process.stdout.write('ME_628_UME06_REVERSED_GOAL '+JSON.stringify(verified)+'\n');
  }finally{engine.dispose();}
 }
});

// ME02-A1: deliberately synthetic ledger contract fixtures. These exercise
// ordering/rejection in the observer only, NOT physical Rapier provenance.
// Real HOME/AWAY native restart and period evidence is tested in UME-06.
const a1Point=(x,y=0)=>({x,y,z:BALL_RADIUS});
const a1Ball=position=>({position,velocity:{x:0,y:0,z:0}});
function a1Observation(tick,position,lastEvent=null,goals={home:0,away:0},polarity=1,restartApplied=false){
 return {physics:{version:ENGINE_VERSION,tick,ball:a1Ball(position)},refereeEvidence:{
  version:B05_REFEREE_VERSION,tick,attackPolarity:polarity,lastEvent,restartApplied,
  original22Source:true,readOnlyObservation:true,matchAuthority:false,
  officialMatchResult:null,officialPossession:false,provisionalGoals:goals}};
}
function a1Event(tick,prior,position,team,polarity=1){
 const crossing=detectFirstFullyOutBallB05(prior,position);
 assert.ok(crossing);
 const scorer=crossing.goal?teamAttackingEnd(crossing.side,polarity):null;
 return Object.freeze({tick,gameClockS:tick*FIXED_DT,kind:crossing.edge,crossing,
  scoringTeam:scorer,lastVerifiedTouch:team?{team,playerId:team+'-10'}:null,
  restart:resolveB05BoundaryRestart({edge:crossing.edge,side:crossing.side,
   intersection:crossing.intersection,lastTouchTeam:team,attackPolarity:polarity}),
  provisionalGoalScored:crossing.goal,goalCountedOnlyInDevLab:crossing.goal,
  originalRapierSource:true,officialResult:false,officialMatchPossession:false});
}
function a1Placement(event){
 const team=event.restart.team;
 return {tick:event.tick,sourceEventTick:event.tick,kind:event.restart.type,
  assignedTeam:team,takerId:team+'-10',ball:a1Ball(event.restart.spot),
  originalRapierBallRepositioned:true,realShoeContact:false,sameOriginalRapierWorld:true,
  deadBallPlacementOnly:true,playerTeleports:false,officialMatchResult:null};
}
function a1Take(event,tick){
 return {tick,sourceEventTick:event.tick,type:event.restart.type,team:event.restart.team,
  actorId:event.restart.team+'-10',singleOriginalRapierBall:true,sameOriginalRapierWorld:true,
  physicalImpulseApplied:true,originalNativeShoeStart:true,currentRapierContactManifold:true,
  provisionalHandReleaseWithoutHandCollider:false,officialMatchAction:false,
  officialPossession:false,officialMatchResult:null};
}
function a1Ledger(){
 return createBasicMatchTimelineB06({b06bRealHalftimePause:true,nativeHalfTicks:120});
}
test('ME05 ledger: waiting for restarts does not use up the length of the match, but a restart nobody takes fails',()=>{
 const ledger=a1Ledger(),before=a1Point(52.4,7),outside=a1Point(52.8,7);
 ledger.observe(a1Observation(0,before));
 let tick=0,position=before;
 // The physical allowance used to end at 331200 whatever the ball was doing.
 while(tick<=B06_FULL_TICKS+7200){
  const event=a1Event(++tick,position,outside,'away');
  ledger.observe(a1Observation(tick,outside,event));
  ledger.recordRestart({physicsTick:tick,physicalRestart:a1Placement(event),
   refereeEvidence:a1Observation(tick,outside,event,undefined,1,true).refereeEvidence});
  position=event.restart.spot;
  for(let i=0;i<B06_MAX_RESTART_WAIT_TICKS;i++)ledger.observe(a1Observation(++tick,position,event,undefined,1,true));
  if(tick>B06_FULL_TICKS+7200){
   const waiting=ledger.snapshot();
   assert.throws(()=>ledger.observe(a1Observation(tick+1,position,event,undefined,1,true)),/never taken/);
   assert.deepEqual(ledger.snapshot(),waiting);
  }
  ledger.recordSetPiece({physicsTick:tick,take:a1Take(event,tick)});
 }
 assert.equal(ledger.snapshot().nativeRestartAwaitingTake,false);
});
test('ME02-A1 ledger contract: consecutive boundary tickets require distinct authenticated takes; invalid input is non-consuming',()=>{
 for(const end of [1,-1]){
  const ledger=a1Ledger(),attacker=teamAttackingEnd(end,1);
  const defender=attacker==='home'?'away':'home';
  const before=a1Point(end*52.4,7),outside=a1Point(end*52.8,7);
  ledger.observe(a1Observation(0,before));
  const first=a1Event(1,before,outside,defender);
  assert.equal(first.restart.type,'corner');
  ledger.observe(a1Observation(1,outside,first));
  const placement=a1Placement(first),receipt={physicsTick:1,
   refereeEvidence:a1Observation(1,outside,first,undefined,1,true).refereeEvidence,physicalRestart:placement};
  ledger.recordRestart(receipt);
  assert.equal(ledger.snapshot().nativeRestartAwaitingTake,true);
  const placed=ledger.snapshot();
  assert.throws(()=>ledger.recordRestart(receipt),/exact-tick/);
  const premature=a1Event(2,first.restart.spot,outside,attacker);
  assert.throws(()=>ledger.observe(a1Observation(2,outside,premature)),/authenticated prior restart/);
  assert.deepEqual(ledger.snapshot(),placed);
  assert.throws(()=>ledger.observe(a1Observation(2,first.restart.spot)),/swapped\/stale/);
  assert.deepEqual(ledger.snapshot(),placed);
  ledger.observe(a1Observation(2,first.restart.spot,first,undefined,1,true));
  const waiting=ledger.snapshot(),take=a1Take(first,2);
  assert.throws(()=>ledger.recordSetPiece({physicsTick:2,take:{...take,actorId:attacker+'-9'}}),/genuine original shoe/);
  assert.throws(()=>ledger.recordSetPiece({physicsTick:2,take:{...take,sourceEventTick:0}}),/genuine original shoe/);
  assert.throws(()=>ledger.recordSetPiece({physicsTick:2,take:{...take,currentRapierContactManifold:false}}),/genuine original shoe/);
  assert.deepEqual(ledger.snapshot(),waiting);
  ledger.recordSetPiece({physicsTick:2,take});
  assert.equal(ledger.snapshot().nativeRestartAwaitingTake,false);
  assert.throws(()=>ledger.recordSetPiece({physicsTick:2,take}),/genuine original shoe/);
  const second=a1Event(3,first.restart.spot,outside,attacker);
  assert.equal(second.restart.type,'goal-kick');
  const settled=ledger.snapshot();
  assert.throws(()=>ledger.observe(a1Observation(3,outside,second,{home:1,away:0})),/B06 score/);
  assert.deepEqual(ledger.snapshot(),settled);
  ledger.observe(a1Observation(3,outside,second));
  ledger.recordRestart({physicsTick:3,refereeEvidence:a1Observation(3,outside,second,undefined,1,true).refereeEvidence,
   physicalRestart:a1Placement(second)});
  ledger.observe(a1Observation(4,second.restart.spot,second,undefined,1,true));
  ledger.recordSetPiece({physicsTick:4,take:a1Take(second,4)});
  const final=ledger.snapshot();
  assert.equal(final.nativeRestartAwaitingTake,false);
  assert.deepEqual(final.matchEvents.map(e=>[e.type,e.tick]),[
   ['goal-line',1],['restart-placement',1],['set-piece-physical-attempt',2],
   ['goal-line',3],['restart-placement',3],['set-piece-physical-attempt',4]]);
  assert.equal(final.officialMatchResult,null);
 }
});
test('ME02-A1 ledger contract: unresolved boundary never grants a restart; terminal boundary is retained without choosing A3 rules',()=>{
 for(const end of [1,-1]){
  const before=a1Point(end*52.4,7),outside=a1Point(end*52.8,7);
  const unresolved=a1Ledger(),event=a1Event(1,before,outside,null);
  unresolved.observe(a1Observation(0,before));
  unresolved.observe(a1Observation(1,outside,event));
  const held=unresolved.snapshot();
  assert.equal(held.outstandingDeadBall,true);assert.equal(event.restart.ready,false);
  assert.throws(()=>unresolved.recordRestart({physicsTick:1,
   refereeEvidence:a1Observation(1,outside,event,undefined,1,true).refereeEvidence,
   physicalRestart:{}}),/exact-tick/);
  assert.deepEqual(unresolved.snapshot(),held);

  const ledger=a1Ledger(),centre=a1Point(0);
  for(let n=0;n<=120;n++)ledger.observe(a1Observation(n,centre));
  const half={tick:120,playedTicks:120,periodRestart:'second-half',kind:'kickoff',
   assignedTeam:'away',takerId:'away-10',attackPolarity:-1,originalRapierBallRepositioned:true,
   sameOriginalRapierWorld:true,realShoeContact:false,playerTeleports:false,
   officialMatchResult:null,sourceEventTick:null,ball:a1Ball(centre)};
  ledger.recordNativeHalfPlacement({physicsTick:120,playedTicks:120,placement:half});
  ledger.observe(a1Observation(121,centre,null,undefined,-1));
  assert.equal(ledger.snapshot().nativeHalfAwaitingTake,true);
  const take={tick:121,playedTicks:120,periodRestart:'second-half',sourceEventTick:null,
   type:'kickoff',actorId:'away-10',team:'away',attackPolarity:-1,formationReady:true,
   impulseNs:{x:1,y:0,z:0},originalNativeShoeStart:true,currentRapierContactManifold:true,
   physicalImpulseApplied:true,sameOriginalRapierWorld:true,officialMatchResult:null,officialPossession:false};
  const foot={tick:121,started:['away-10'],active:['away-10']};
  const solver={version:FOOT_SOLVER_EVIDENCE_VERSION,tick:121,
   pairs:[{id:'away-10',beganThisTick:true,collisionActive:true,manifolds:[{geometricContacts:1}]}]};
  ledger.recordNativeHalfTake({physicsTick:121,playedTicks:120,take,foot,solver});
  for(let n=122;n<=240;n++)ledger.observe(a1Observation(n,n===240?before:centre,null,undefined,-1));
  const terminal=a1Event(241,before,outside,teamAttackingEnd(end,-1),-1);
  ledger.observe(a1Observation(241,outside,terminal,undefined,-1));
  const full=ledger.recordNativeFullTime({physicsTick:241,playedTicks:240});
  assert.equal(full.nativeFullTime.boundaryPendingAtPeriodEnd,true);
  assert.equal(full.outstandingDeadBall,true);
  assert.equal(full.fullTimeVerified,true);assert.equal(full.officialMatchResult,null);
  assert.throws(()=>ledger.observe(a1Observation(242,outside,terminal,undefined,-1)),/terminal/);
  assert.throws(()=>ledger.recordRestart({physicsTick:241,refereeEvidence:{},physicalRestart:{}}),/exact-tick/);
  assert.deepEqual(ledger.snapshot(),full);
 }
});

 // ME02-A2 P1: synthetic ledger contract, not a physical kickoff witness.
test('ME02-A2 opening ledger requires distinct zero-played-tick placement and authenticated take',()=>{
 const centre=a1Point(0),ledger=createBasicMatchTimelineB06({b06bRealHalftimePause:true,nativeHalfTicks:120,nativeOpeningRequired:true});
 assert.throws(()=>createBasicMatchTimelineB06({nativeOpeningRequired:true}),/opening requires/);
 assert.equal(a1Ledger().recordNativeOpeningPlacement,undefined);
 ledger.observe(a1Observation(0,centre));
 const before=ledger.snapshot();
 assert.throws(()=>ledger.observe(a1Observation(1,centre)),/opening placement required/);
 assert.deepEqual(ledger.snapshot(),before);
 const placement=Object.freeze({tick:0,playedTicks:0,periodRestart:'opening',kind:'kickoff',assignedTeam:'home',takerId:'home-10',
  sourceEventTick:null,attackPolarity:1,originalRapierBallRepositioned:true,sameOriginalRapierWorld:true,deadBallPlacementOnly:true,
  realShoeContact:false,playerTeleports:false,officialMatchResult:null,ball:a1Ball(centre)});
 for(const invalid of [{playedTicks:1},{physicsTick:1},{placement:{...placement,assignedTeam:'away'}},
  {placement:{...placement,sourceEventTick:0}},{placement:{...placement,playerTeleports:true}},
  {placement:{...placement,ball:a1Ball(a1Point(1))}}]){
  assert.throws(()=>ledger.recordNativeOpeningPlacement({physicsTick:0,playedTicks:0,placement,...invalid}),/opening placement/);
  assert.deepEqual(ledger.snapshot(),before);
 }
 const placed=ledger.recordNativeOpeningPlacement({physicsTick:0,playedTicks:0,placement});
 assert.equal(placed.nativeOpeningPlacement,placement);assert.equal(placed.nativeOpeningAwaitingTake,true);
 assert.equal(placed.openingKickoffVerified,false);assert.equal(placed.lastNativeBoundaryEvent,null);
 assert.throws(()=>ledger.recordNativeOpeningPlacement({physicsTick:0,playedTicks:0,placement}),/opening placement/);
 ledger.observe(a1Observation(1,centre));
 const pending=ledger.snapshot();
 const take=Object.freeze({tick:1,playedTicks:0,periodRestart:'opening',sourceEventTick:null,type:'kickoff',actorId:'home-10',team:'home',
  attackPolarity:1,formationReady:true,impulseNs:{x:.65,y:0,z:.04},originalNativeShoeStart:true,currentRapierContactManifold:true,
  physicalImpulseApplied:true,sameOriginalRapierWorld:true,officialMatchResult:null,officialPossession:false});
 const foot={tick:1,started:['home-10'],active:['home-10']};
 const solver={version:FOOT_SOLVER_EVIDENCE_VERSION,tick:1,pairs:[{id:'home-10',beganThisTick:true,collisionActive:true,manifolds:[{geometricContacts:1}]}]};
 for(const invalid of [{playedTicks:1},{physicsTick:0},{take:{...take,formationReady:false}},{take:{...take,sourceEventTick:0}},
  {take:{...take,impulseNs:{x:-1,y:0,z:0}}},{take:{...take,actorId:'away-10'}},{take:{...take,physicalImpulseApplied:false}},
  {foot:{...foot,started:['home-10','away-10']}},{solver:{...solver,tick:0}},{solver:{...solver,pairs:[]}}]){
  assert.throws(()=>ledger.recordNativeOpeningTake({physicsTick:1,playedTicks:0,take,foot,solver,...invalid}),/opening kickoff/);
  assert.deepEqual(ledger.snapshot(),pending);
 }
 const taken=ledger.recordNativeOpeningTake({physicsTick:1,playedTicks:0,take,foot,solver});
 assert.equal(taken.nativeOpeningTake,take);assert.equal(taken.nativeOpeningAwaitingTake,false);assert.equal(taken.openingKickoffVerified,true);
 assert.deepEqual(taken.matchEvents.map(x=>[x.type,x.tick,x.playedTicks]),[['opening-placement',0,0],['opening-physical-kickoff',1,0]]);
 assert.deepEqual(taken.provisionalScore,{home:0,away:0});assert.equal(taken.officialMatchResult,null);
 assert.throws(()=>ledger.recordNativeOpeningTake({physicsTick:1,playedTicks:0,take,foot,solver}),/opening kickoff/);
 assert.deepEqual(ledger.snapshot(),taken);
 ledger.observe(a1Observation(2,centre));
 assert.equal(ledger.snapshot().openingKickoffVerified,true);
});

test('Ledger accepts a line exit whose last team comes from a verified shared contact, and rejects a relabelled one',()=>{
 for(const [edge,before,outside] of [['goal-line',a1Point(52.4,7),a1Point(52.8,7)],['touchline',a1Point(3,33.8),a1Point(3,34.4)]])for(const team of ['home','away']){
  const rival=team==='home'?'away':'home';
  const receipt=Object.freeze({tick:0,team,basis:'single-team-new-contact',
   touchingIds:Object.freeze(['away-2','home-10']),startedIds:Object.freeze([team==='home'?'home-10':'away-2'])});
  const event=Object.freeze({...a1Event(1,before,outside,team),lastVerifiedTouch:null,sharedContact:receipt});
  assert.equal(event.kind,edge);assert.equal(event.restart.ready,true);
  const open=()=>{const ledger=a1Ledger();ledger.observe(a1Observation(0,before));return ledger;};
  const accepted=open();accepted.observe(a1Observation(1,outside,event));
  assert.equal(accepted.snapshot().outstandingDeadBall,true);
  for(const sharedContact of [undefined,{...receipt,team:rival},{...receipt,startedIds:['away-2','home-10']},{...receipt,tick:2}])
   assert.throws(()=>open().observe(a1Observation(1,outside,{...event,sharedContact})),Error,JSON.stringify(sharedContact));
 }
});
