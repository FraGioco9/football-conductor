import {selectLabShotTarget,calculateCurrentLabShotCalibration} from '../src/lab-shot-calibration.mjs';
// #620 clean-stack action scenes: real same-world Rapier source only.
import test from 'node:test';
import {createCarryContactEpisodeAudit} from './carry-contact-episode-audit.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,BALL_RADIUS} from '../src/core.mjs';
import {nativeObservedActionAllowed} from '../src/native-fundamental-mask.mjs';
import {ACTION_LAB_SCENARIOS,getActionLabScenario,
 classifyActionLabEvidence} from '../src/action-lab-scenarios.mjs';
import {nativeReferenceCarryKinematics} from '../src/solo-carry-phases.mjs';
import {createNativeCarryContactObserver} from '../src/native-carry-contact-events.mjs';
import {accumulateExplicitCarryMovement,CARRY_MOVEMENT_LABS,carryMovementLabIntent,carryTurnLabIntent,CARRY_BRAKE_REQUEST_TICK,carryBrakeLabIntent,CARRY_PACE_LAB_STAGES,carryPaceLabIntent,observeExplicitCarryMovement,createControlledActionLab as createCurrentActionLab,resolveInlineActionLabOptions,projectPerformedLabActions,observeSolverCarryTouch,carryRunwayFinished} from '../src/action-labs.mjs';
 // Historical M/B evidence comparator only. Current gameplay uses the default.
 const createControlledActionLab=(R,id,options={})=>createCurrentActionLab(R,id,{
  ...options,historicalEvidenceBaseline:!['shot-solo','pass-pair','cross-pair','carry-solo','dribble-1v1','keeper-1v1','defender-1v1','overload-2v1','duel-2v2','duel-3v3'].includes(id)
 });


test('seventeen base-action LABs retain negative authorization boundaries',()=>{
 assert.deepEqual(ACTION_LAB_SCENARIOS.map(s=>s.id),
  ['pass','shot','cross','save','tackle','interception','challenge','control','trap','dribble','goal','touchline','goal-line-out','throw-in','corner','goal-kick','carry']);
 assert.equal(new Set(ACTION_LAB_SCENARIOS.map(s=>s.initial.seed)).size,17);
 for(const spec of ACTION_LAB_SCENARIOS){
  assert.ok(Object.isFrozen(spec)&&Object.isFrozen(spec.initial));
  assert.equal(spec.officialResult,false);
  assert.equal(getActionLabScenario(spec.id),spec);
  const zero=classifyActionLabEvidence(spec,{tick:0,starts:[]});
  assert.equal(zero.witnessed,false);
  assert.equal(zero.officialMatchAction,false);
  assert.equal(zero.officialPossession,false);
  assert.equal(zero.officialGoal,false);
  assert.equal(zero.tackleConfirmed,null);
  assert.equal(zero.dribbleConfirmed,null);
  assert.equal(zero.passCompleted,null);
 }
 assert.throws(()=>getActionLabScenario('official-goal'),RangeError);
 const pass=getActionLabScenario('pass'),action={
  action:'pass',tick:1,playerId:'home-10',
  appliedByRapier:true,actualPhysicsImpulseApplied:true,
  officialMatchAction:false
 };
 assert.equal(classifyActionLabEvidence(pass,{
  tick:1,starts:['home-10'],action
 }).verifiedShoeImpulse,true);
 for(const bad of [
  {tick:1,starts:[],action},
  {tick:1,starts:['home-10','away-10'],action},
  {tick:1,starts:['home-10'],action:{...action,appliedByRapier:false}},
  {tick:1,starts:['home-10'],action:{...action,tick:0}},
  {tick:1,starts:['home-10'],action:{...action,officialMatchAction:true}}
 ])assert.throws(()=>classifyActionLabEvidence(pass,bad),TypeError);
 const control=getActionLabScenario('control');
 const priorPass={tick:1,playerId:'home-10',recipientId:'home-9',team:'home'};
 assert.equal(classifyActionLabEvidence(control,{
  tick:2,starts:['away-10'],priorPass
 }).witnessed,false);
 assert.equal(classifyActionLabEvidence(control,{
  tick:2,starts:['home-10'],priorPass
 }).witnessed,false);
 assert.equal(classifyActionLabEvidence(control,{
  tick:2,starts:['home-9'],priorPass
 }).verifiedReceivingShoeContact,true);
 assert.equal(classifyActionLabEvidence(control,{
  tick:2,starts:['home-8'],priorPass
 }).witnessed,false);
 assert.equal(classifyActionLabEvidence(control,{
  tick:2,starts:['home-9'],priorPass,opponentEarlier:true
 }).witnessed,false);
 assert.equal(classifyActionLabEvidence(control,{
  tick:2,starts:['home-9','away-10'],priorPass
 }).witnessed,false);
 assert.throws(()=>classifyActionLabEvidence(control,{
  tick:1,starts:['home-9'],priorPass
 }),/prior genuine physical pass/);
 const challenge=getActionLabScenario('challenge');
 assert.equal(classifyActionLabEvidence(challenge,{
  tick:1,starts:['home-10']
 }).witnessed,false);
 assert.equal(classifyActionLabEvidence(challenge,{
  tick:1,starts:['away-10']
 }).observedOpponentShoeContact,true);
 assert.equal(classifyActionLabEvidence(challenge,{
  tick:1,starts:['home-10'],challengeSide:'home'
 }).observedOpponentShoeContact,true);
 assert.equal(classifyActionLabEvidence(challenge,{
  tick:1,starts:['home-10'],challengeSide:'away'
 }).witnessed,false);
 const ambiguous=classifyActionLabEvidence(challenge,{
  tick:1,starts:['home-10','away-10'],challengeSide:'away'
 });
 assert.equal(ambiguous.realContactObserved,true);
 assert.equal(ambiguous.witnessed,false);
 assert.equal(ambiguous.observedOpponentShoeContact,false);
 assert.throws(()=>classifyActionLabEvidence(challenge,{
  tick:1,starts:['away-10','away-10']
 }),/Invalid measured Action LAB frame/);
 assert.throws(()=>classifyActionLabEvidence(challenge,{
  tick:1,starts:['away-10'],challengeSide:'unknown'
 }),/contact side/);
 const html=readFileSync(new URL('../lab/index.html',import.meta.url),'utf8');
 const dev=readFileSync(new URL('../../tools/dev-standings-preview.mjs',import.meta.url),'utf8');
 const client=readFileSync(new URL('../src/action-labs.mjs',import.meta.url),'utf8');
 const unified=readFileSync(new URL('../src/lab.mjs',import.meta.url),'utf8');
 assert.match(unified,/renderedValues\.length!==expectedValues\.length/);
 assert.match(unified,/renderedValues\.some\(\(value,index\)=>value!==expectedValues\[index\]\)/);
 assert.match(unified,/new Set\(expectedValues\)\.size!==expectedValues\.length/);
 assert.doesNotMatch(unified,/count!==48/);
 for(const spec of ACTION_LAB_SCENARIOS)
  assert.match(html,new RegExp('<option value="'+spec.id+'">'));
 assert.match(html,/id="action-labs-dialog"/);
 assert.match(dev,/__fc_match_engine__\/action-labs\.mjs/);
 assert.match(dev,/__fc_match_engine__\/action-lab-scenarios\.mjs/);
 assert.doesNotMatch(client,/player-ball-universal-world|LocalAiPassReceive|LocalAiExchange/);
});

test('same-world clean Action LAB 22-player actual physics, PASS positive, no unearned outcomes',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 const results={};
 for(const spec of ACTION_LAB_SCENARIOS){
  const lab=createControlledActionLab(R,spec.id);
  try{
   const zero=lab.snapshot();
   assert.equal(zero.physicsTick,0);
   assert.equal(zero.players.length,22);
   assert.equal(zero.officialMatchPossession,false);
   assert.equal(zero.eventCount,0);
   let first=null,shoeStartCount=0;
   const horizon=spec.id==='pass'?1:spec.id==='challenge'?45:80;
   for(let tick=1;tick<=horizon;tick++){
    const f=lab.step();
    assert.equal(f.physicsTick,tick);
    assert.equal(f.players.length,22);
    assert.equal(f.officialMatchResult,null);
    assert.equal(f.officialMatchPossession,false);
    assert.equal(f.scoreChanged,false);
    assert.equal(f.evidence.officialGoal,false);
    assert.equal(f.evidence.tackleConfirmed,null);
    assert.equal(f.evidence.dribbleConfirmed,null);
    assert.equal(f.evidence.passCompleted,null);
    shoeStartCount+=f.starts.length;
    if(f.evidence.witnessed&&!first)
     first={tick,actor:f.action?.playerId??f.starts[0],kind:f.action?.action??spec.goal};
   }
   results[spec.id]={first,shoeStartCount};
   if(spec.id==='pass'){
    assert.deepEqual(first,{tick:1,actor:'home-10',kind:'pass'});
    assert.equal(shoeStartCount>=1,true);
   }
  }finally{lab.dispose();}
  assert.throws(()=>lab.step(),/disposed/);
 }
 process.stdout.write('ME_CLEAN_ACTION_LABS '+JSON.stringify(results)+'\n');
});


test('clean SHOT LAB: real mirrored HOME/AWAY shoe impulses and measured 3D flight',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 for(const side of ['home','away']){
  const a=createControlledActionLab(R,'shot',{shotSide:side});
  const b=createControlledActionLab(R,'shot',{shotSide:side});
  try{
   assert.equal(a.snapshot().physicsTick,0);
   assert.equal(a.snapshot().action,null);
   assert.deepEqual(a.snapshot().starts,[]);
   const actor=a.snapshot().players.find(p=>p.id===side+'-10');
   assert.ok(Math.abs(actor.x-(side==='home'?29.72:-29.72))<1e-6);
   let shot=null,flight=false,shotTick=null;
   for(let tick=1;tick<=90;tick++){
    const x=a.step(),y=b.step();
    assert.deepEqual(x.ball,y.ball,'deterministic same-world replay');
    assert.deepEqual(x.starts,y.starts);
    assert.deepEqual(x.action,y.action);
    assert.equal(x.officialMatchResult,null);
    assert.equal(x.evidence.officialGoal,false);
    if(x.action?.action==='shot'){
     assert.equal(x.action.playerId,side+'-10');
     assert.equal(x.action.team,side);
     assert.deepEqual(x.starts,[side+'-10']);
     assert.equal(x.evidence.verifiedShoeImpulse,true);
     assert.equal(x.action.shotTarget.physicsTick,tick);
     assert.ok(x.action.shotTarget.laneClearanceM>=2.4);
     assert.equal(x.action.shotTarget.targetX,side==='home'?52.5:-52.5);
     assert.ok(x.action.impulseNs.x*(side==='home'?1:-1)>0);
     assert.ok(x.action.impulseNs.z>0);
     if(!shot){shot=x.action;shotTick=tick;}
    }
    if(x.shotFlight?.observed3DFlight){
     flight=true;
     assert.ok(x.shotFlight.path3DM>0);
     assert.ok(x.shotFlight.maxCenterZM>x.shotFlight.origin.z+0.02);
     assert.equal(x.shotFlight.shooterId,side+'-10');
     assert.equal(x.shotFlight.team,side);
    }
   }
   assert.ok(shot,'original selector requires real SHOT for '+side);
   assert.ok(shotTick>=1&&shotTick<=90);
   assert.equal(flight,true,'physical post-impulse 3D flight must be observed');
   process.stdout.write('ME_SHOT_REAL_'+side.toUpperCase()+
    ' '+JSON.stringify({tick:shotTick,actor:shot.playerId,
     observedFlight:flight})+'\\n');
  }finally{a.dispose();b.dispose();}
 }
});

test('mirrored blocked SHOT: real shooter START but original goal lanes reject SHOT',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 for(const side of ['home','away']){
  const open=createControlledActionLab(R,'shot',{shotSide:side});
  const blocked=createControlledActionLab(R,'shot',{shotSide:side,shotLane:'blocked'});
  const replay=createControlledActionLab(R,'shot',{shotSide:side,shotLane:'blocked'});
  try{
   assert.equal(blocked.snapshot().physicsTick,0);
   assert.equal(blocked.snapshot().blockedShotObservation,null);
   assert.deepEqual(blocked.snapshot().starts,[]);
   const opponent=blocked.snapshot().players.find(p=>
    p.id===(side==='home'?'away':'home')+'-2');
   assert.ok(Math.abs(opponent.x-(side==='home'?41:-41))<1e-6);
   assert.ok(Math.abs(opponent.y-(side==='home'?0.5111111111:-0.5111111111))<1e-5);
   assert.equal(open.step().action?.action,'shot','open lane positive control');
   const f=blocked.step(),g=replay.step();
   assert.deepEqual(f.starts,[side+'-10']);
   assert.deepEqual(f.ball,g.ball);
   assert.deepEqual(f.action,g.action);
   assert.notEqual(f.action?.action,'shot');
   assert.equal(f.evidence.witnessed,false);
   assert.equal(f.shotFlight,null);
   assert.equal(f.eventCount,0);
   const witness=f.blockedShotObservation;
   assert.ok(witness,'original same-tick geometry must reject all 3 lanes');
   assert.equal(witness.tick,1);
   assert.equal(witness.playerId,side+'-10');
   assert.equal(witness.policyGeometry.shotRange,true);
   assert.equal(witness.policyGeometry.shotLaneFound,false);
   assert.equal(witness.policyGeometry.physicalActionExecuted,false);
   assert.equal(witness.realShoeStart,true);
   assert.equal(f.officialMatchResult,null);
   for(let t=2;t<=35;t++){
    const x=blocked.step(),y=replay.step();
    assert.deepEqual(x.ball,y.ball);
    assert.deepEqual(x.action,y.action);
    assert.equal(x.shotFlight,null);
    assert.equal(x.blockedShotObservation,witness);
    assert.equal(x.evidence.officialGoal,false);
    assert.equal(x.scoreChanged,false);
    assert.notEqual(x.action?.action,'shot');
   }
   process.stdout.write('ME_SHOT_BLOCKED_'+side.toUpperCase()+
    ' '+JSON.stringify({tick:witness.tick,action:witness.actionType})+'\\n');
  }finally{open.dispose();blocked.dispose();replay.dispose();}
 }
});

test('SHOT cannot be spoofed by ball coordinates or by ordinary engine settings',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 assert.throws(()=>createControlledActionLab(R,'shot',{shotSide:'referee'}),
  /bounded/);
 assert.throws(()=>createControlledActionLab(R,'pass',{shotSide:'away'}),
  /bounded/);
 assert.throws(()=>createControlledActionLab(R,'shot',{shotLane:'none'}),
  /bounded/);
 assert.throws(()=>createControlledActionLab(R,'pass',{shotLane:'blocked'}),
  /bounded/);
 const {createEngine}=await import('../src/core.mjs');
 const {createPlayerMovement}=await import('../src/player-movement.mjs');
 const ball={preset:'roll',seed:'shot-unstaged-counterfactual',
  x:30,y:1,z:0,vx:0,vy:0,vz:0};
 assert.throws(()=>createEngine(R,ball,{
  diagnosticResearchShotAttacker:'home'
 }),/genuine private source/);
 assert.throws(()=>createEngine(R,ball,{
  diagnosticResearchShotBlockedLane:true
 }),/Blocked lane requires/);
 assert.throws(()=>createEngine(R,ball,{
  diagnosticResearchShotBlockedLane:'true'
 }),/Blocked lane requires/);
 assert.throws(()=>createPlayerMovement({researchShotBlockedLane:true}),
  /paired bounded/);
 assert.throws(()=>createPlayerMovement({
  researchShotAttacker:'home',researchShotBall:{...ball,x:0}
 }),/attacking-third/);
 const engine=createEngine(R,ball,{
  diagnosticPlayerFootContactsEnabled:true,
  diagnosticAutonomousFixtureActionEnabled:true
 });
 const mover=createPlayerMovement();
 try{
  let starts=0,shots=0;
  for(let i=0;i<80;i++){
   const frame=mover.step(engine.snapshot().ball.position);
   const after=engine.step(frame);
   starts+=engine.footContactSnapshot().started.length;
   if(engine.uniformAutonomousActionSnapshot()?.action==='shot')shots++;
   assert.equal(after.tick,i+1);
  }
  assert.equal(starts,0,'ball alone cannot manufacture shoe START');
  assert.equal(shots,0,'attacking third does not automatically create SHOT');
 }finally{engine.dispose();}
});


test('CONTROL: genuine HOME #10 pass then intended HOME #9 shoe START at tick 30, deterministic',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 const a=createControlledActionLab(R,'control');
 const b=createControlledActionLab(R,'control');
 let pass=null,receive=null;
 try{
  const zero=a.snapshot();
  assert.equal(zero.physicsTick,0);
  assert.equal(zero.priorRealPass,null);
  assert.deepEqual(zero.starts,[]);
  const receiver=zero.players.find(p=>p.id==='home-9');
  assert.ok(receiver);
  assert.equal(receiver.x,-5);
  assert.equal(receiver.y,-3.2);
  for(let tick=1;tick<=90;tick++){
   const f=a.step(),g=b.step();
   assert.equal(f.physicsTick,tick);
   assert.deepEqual(f.ball,g.ball);
   assert.deepEqual(f.starts,g.starts);
   assert.deepEqual(f.action,g.action);
   assert.deepEqual(f.evidence,g.evidence);
   assert.equal(f.officialMatchResult,null);
   assert.equal(f.officialMatchPossession,false);
   assert.equal(f.scoreChanged,false);
   assert.equal(f.evidence.passCompleted,null);
   assert.equal(f.evidence.officialGoal,false);
   if(tick>=30){
    assert.equal(f.receivingContact?.tick,30);
    assert.equal(f.receivingContact?.recipientId,'home-9');
    assert.equal(f.receivingContact?.officialPossession,false);
    assert.equal(f.receivingContact?.passCompleted,false);
   }
   if(tick===1){
    assert.deepEqual(f.starts,['home-10']);
    assert.equal(f.action?.action,'pass');
    assert.equal(f.action.appliedByRapier,true);
    assert.equal(f.action.actualPhysicsImpulseApplied,true);
    assert.equal(f.action.passTarget?.recipientId,'home-9');
    assert.equal(f.evidence.witnessed,false);
    assert.equal(f.priorRealPass?.tick,1);
    assert.equal(f.priorRealPass?.recipientId,'home-9');
    pass=f.action;
   }
   if(f.evidence.verifiedReceivingShoeContact){
    if(!receive)receive={tick,contact:f.starts[0],action:f.action};
    assert.equal(f.starts.length,1);
    assert.equal(f.starts[0],'home-9');
    assert.ok(tick>pass.tick);
    assert.equal(f.evidence.verifiedShoeImpulse,false,
     'receiving contact is not a separate CONTROL impulse');
    assert.equal(f.eventCount,1);
   }
  }
  assert.equal(receive?.tick,30);
  assert.equal(receive.contact,pass.passTarget.recipientId);
  process.stdout.write('ME_CONTROL_REAL_RECEIVING_SHOE '+
   JSON.stringify({passTick:pass.tick,receiverTick:receive.tick,
    receiver:receive.contact,secondaryOriginalAction:receive.action?.action??null})+'\\n');
 }finally{a.dispose();b.dispose();}
 assert.throws(()=>a.step(),/disposed/);
});

test('CONTROL: authentic no-reception baseline and forbidden setup never award possession',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 const {createEngine}=await import('../src/core.mjs');
 const {createPlayerMovement}=await import('../src/player-movement.mjs');
 const {INITIAL_PLAYERS}=await import('../src/player-movement.mjs');
 const {initialResearchControlLineup}=await import('../src/research-control-initial-lineup.mjs');
 const ball={preset:'roll',seed:'me-control-negative',x:-4.96,y:0,z:0,vx:0.3,vy:0,vz:0};
 assert.throws(()=>createEngine(R,ball,{
  diagnosticResearchControlReceiver:true
 }),/sole private current-tick/);
 assert.throws(()=>createEngine(R,ball,{
  diagnosticPlayerFootContactsEnabled:true,
  diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticResearchControlReceiver:true,
  diagnosticAutonomousCarryEnabled:true
 }),/sole private current-tick/);
 assert.throws(()=>createPlayerMovement({
  researchControlReceiver:true,researchControlBall:{...ball,x:0}
 }),/Closed deterministic/);
 assert.throws(()=>initialResearchControlLineup(INITIAL_PLAYERS,{
  ...ball,x:30
 }),/Closed deterministic/);
 const engine=createEngine(R,ball,{
  diagnosticPlayerFootContactsEnabled:true,
  diagnosticAutonomousFixtureActionEnabled:true
 });
 const mover=createPlayerMovement();
 let initialPass=null,otherContacts=0;
 try{
  for(let tick=1;tick<=170;tick++){
   const frame=mover.step(engine.snapshot().ball.position);
   engine.step(frame);
   const action=engine.uniformAutonomousActionSnapshot();
   const starts=engine.footContactSnapshot().started;
   if(tick===1){
    assert.deepEqual(starts,['home-10']);
    assert.equal(action?.action,'pass');
    initialPass=action;
   }
   if(tick>1)otherContacts+=starts.length;
  }
  assert.equal(otherContacts,0,
   'without staged physical receiver, no reception can be claimed');
  assert.equal(initialPass.passTarget.recipientId,'home-9');
 }finally{engine.dispose();}
});


test('CARRY original selector: mirrored genuine Rapier shoe START, 0.42 Ns touch and ground motion',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 const {PROVISIONAL_PHYSICAL_CARRY_IMPULSE_NS}=await import(
  '../src/player-ball-uniform-autonomous-action.mjs');
 for(const side of ['home','away']){
  const a=createControlledActionLab(R,'carry',{carrySide:side});
  const b=createControlledActionLab(R,'carry',{carrySide:side});
  try{
   const zero=a.snapshot();
   assert.equal(zero.physicsTick,0);
   assert.equal(zero.players.length,22);
   assert.equal(zero.carryTrace,null);
   assert.deepEqual(zero.starts,[]);
   assert.equal(zero.carrySide,side);
   for(const no of [9,11]){
    const attacker=zero.players.find(p=>p.id===side+'-'+no);
    const marker=zero.players.find(p=>p.id===(side==='home'?'away':'home')+'-'+no);
    assert.ok(Math.abs(Math.hypot(
     marker.x-attacker.x,marker.y-attacker.y)-1.15)<1e-8,
     'actual opponent physically marks original possible pass receiver');
   }
   let first=null,moved=false;
   for(let tick=1;tick<=70;tick++){
    const x=a.step(),y=b.step();
    assert.equal(x.physicsTick,tick);
    assert.deepEqual(x.ball,y.ball);
    assert.deepEqual(x.starts,y.starts);
    assert.deepEqual(x.action,y.action);
    assert.deepEqual(x.carryTrace,y.carryTrace);
    assert.equal(x.officialMatchResult,null);
    assert.equal(x.officialMatchPossession,false);
    assert.equal(x.scoreChanged,false);
    assert.equal(x.evidence.dribbleConfirmed,null);
    assert.equal(x.evidence.passCompleted,null);
    assert.equal(x.evidence.officialGoal,false);
    if(x.action?.action==='carry'){
     assert.equal(tick,1,'original exclusive Rapier shoe must touch at tick 1');
     assert.deepEqual(x.starts,[side+'-10']);
     assert.equal(x.action.playerId,side+'-10');
     assert.equal(x.action.team,side);
     assert.equal(x.action.appliedByRapier,true);
     assert.equal(x.action.actualPhysicsImpulseApplied,true);
     assert.equal(x.evidence.verifiedShoeImpulse,true);
     assert.equal(x.action.carryTarget?.physicsTick,tick);
     assert.equal(x.action.carryTarget?.dribbleConfirmed,null);
     assert.equal(x.action.carryTarget?.shortGroundTouchOnly,true);
     const imp=x.action.impulseNs;
     assert.ok(Math.abs(Math.hypot(imp.x,imp.y,imp.z)-
      PROVISIONAL_PHYSICAL_CARRY_IMPULSE_NS)<1e-8);
     assert.ok(imp.x*(side==='home'?1:-1)>0);
     if(!first)first=x.action;
    }
    if(x.carryTrace?.observedGroundMotion){
     moved=true;
     assert.ok(x.carryTrace.path2DM>0.15);
     assert.ok(x.carryTrace.groundedSamples>=2);
     assert.equal(x.carryTrace.actorId,side+'-10');
     assert.equal(x.carryTrace.team,side);
     assert.equal(x.carryTrace.dribbleConfirmed,null);
     assert.equal(x.carryTrace.officialPossession,false);
    }
   }
   assert.ok(first,'genuine original physical CARRY impulse not observed');
   assert.equal(first.tick,1);
   assert.equal(a.snapshot().eventCount,1);
   assert.ok(moved,'post impulse same-world ground displacement not observed');
   const snap=a.snapshot();
   process.stdout.write('ME_CARRY_REAL_'+side.toUpperCase()+' '+
    JSON.stringify({tick:first.tick,actor:first.playerId,
     impulse:first.impulseNs,
     path2DM:+snap.carryTrace.path2DM.toFixed(3),
     grounded:snap.carryTrace.groundedSamples,
     endedByOtherAction:snap.carryTrace.endedByOtherAction})+'\\n');
  }finally{a.dispose();b.dispose();}
  assert.throws(()=>a.step(),/disposed/);
 }
});

test('CARRY unavailable by original rules: genuine PASS takes priority, not fictitious CARRY',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 const {createEngine}=await import('../src/core.mjs');
 const {createPlayerMovement}=await import('../src/player-movement.mjs');
 const {CARRY_LAB_STARTS}=await import('../src/action-lab-scenarios.mjs');
 const {initialResearchCarryLineup}=await import('../src/research-carry-initial-lineup.mjs');
 const {INITIAL_PLAYERS}=await import('../src/player-movement.mjs');
 for(const side of ['home','away']){
  const ball=CARRY_LAB_STARTS[side];
  assert.throws(()=>createEngine(R,ball,{
   diagnosticResearchCarrySide:side
  }),/genuine private shoe source/);
  assert.throws(()=>createEngine(R,ball,{
   diagnosticPlayerFootContactsEnabled:true,
   diagnosticAutonomousFixtureActionEnabled:true,
   diagnosticResearchCarrySide:'unknown'
  }),/genuine private shoe source/);
  assert.throws(()=>createPlayerMovement({
   researchCarrySide:side,researchCarryBall:{...ball,x:0}
  }),/original central-ground ball/);
  assert.throws(()=>initialResearchCarryLineup(INITIAL_PLAYERS,side,
   {...ball,y:4}),/original central-ground ball/);
  const engine=createEngine(R,ball,{
   diagnosticPlayerFootContactsEnabled:true,
   diagnosticAutonomousFixtureActionEnabled:true,
   diagnosticAutonomousCarryEnabled:true
  });
  const mover=createPlayerMovement();
  try{
   const frame=mover.step(engine.snapshot().ball.position);
   const post=engine.step(frame);
   const action=engine.uniformAutonomousActionSnapshot();
   assert.equal(post.tick,1);
   assert.deepEqual(engine.footContactSnapshot().started,[side+'-10']);
   assert.equal(action?.playerId,side+'-10');
   assert.equal(action?.action,'pass',
    'original open recipient lanes must remain higher priority');
   assert.equal(action.appliedByRapier,true);
   assert.equal(action.carryTarget,null);
   assert.equal(action.passTarget.physicalPassAttemptOnly,true);
   assert.equal(action.passTarget.passCompleted,false);
   assert.equal(action.officialMatchPossession,false);
  }finally{engine.dispose();}
 }
 assert.throws(()=>createControlledActionLab(R,'carry',{carrySide:'neither'}),
  /bounded/);
 assert.throws(()=>createControlledActionLab(R,'pass',{carrySide:'away'}),
  /bounded/);
});


test('CONTROL: real AWAY #7 shoe START precedes HOME #9, never a receiving witness',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 const a=createControlledActionLab(R,'control',{controlScene:'opponent-first'});
 const b=createControlledActionLab(R,'control',{controlScene:'opponent-first'});
 let pass=null,opponent=null,laterReceiver=null;
 try{
  const zero=a.snapshot();
  assert.equal(zero.physicsTick,0);
  assert.equal(zero.controlScene,'opponent-first');
  assert.equal(zero.eventCount,0);
  assert.equal(zero.firstOpposingShoe,null);
  assert.equal(zero.receivingContact,null);
  assert.deepEqual(zero.starts,[]);
  const initial=Object.fromEntries(zero.players.map(p=>[p.id,p]));
  assert.deepEqual([initial['home-9'].x,initial['home-9'].y],[-5,-6.5]);
  assert.deepEqual([initial['home-11'].x,initial['home-11'].y],[-30,18]);
  assert.deepEqual([initial['away-7'].x,initial['away-7'].y],[-2.95,-2]);
  for(let tick=1;tick<=220;tick++){
   const f=a.step(),g=b.step();
   assert.equal(f.physicsTick,tick);
   assert.deepEqual(f.ball,g.ball);
   assert.deepEqual(f.action,g.action);
   assert.deepEqual(f.starts,g.starts);
   assert.deepEqual(f.evidence,g.evidence);
   assert.deepEqual(f.firstOpposingShoe,g.firstOpposingShoe);
   assert.equal(f.officialMatchResult,null);
   assert.equal(f.officialMatchPossession,false);
   assert.equal(f.evidence.officialPossession,false);
   assert.equal(f.scoreChanged,false);
   assert.equal(f.evidence.passCompleted,null);
   assert.equal(f.evidence.tackleConfirmed,null);
   assert.equal(f.evidence.officialGoal,false);
   assert.equal(f.eventCount,0,'no post-opponent original-pass reception');
   assert.equal(f.evidence.verifiedReceivingShoeContact,false);
   assert.equal(f.receivingContact,null);
   if(tick===1){
    assert.deepEqual(f.starts,['home-10']);
    assert.equal(f.action?.action,'pass');
    assert.equal(f.action.passTarget.recipientId,'home-9');
    assert.equal(f.action.appliedByRapier,true);
    assert.equal(f.action.actualPhysicsImpulseApplied,true);
    assert.equal(f.priorRealPass?.tick,1);
    pass=f.action;
   }
   if(tick===91){
    assert.deepEqual(f.starts,['away-7']);
    assert.equal(f.action?.action,'clearance',
     'the original physical action selector chooses opponent clearance');
    assert.equal(f.action.appliedByRapier,true);
    assert.equal(f.action.actualPhysicsImpulseApplied,true);
    assert.equal(f.firstOpposingShoe?.tick,91);
    assert.equal(f.firstOpposingShoe?.playerId,'away-7');
    assert.equal(f.firstOpposingShoe?.officialInterception,false);
    opponent=f.firstOpposingShoe;
   }
   if(tick>91)assert.strictEqual(f.firstOpposingShoe,opponent);
   if(tick===204){
    assert.deepEqual(f.starts,['home-9'],
     'the later genuine shoe touch cannot verify the interrupted pass');
    assert.equal(f.evidence.witnessed,false);
    laterReceiver=tick;
   }
  }
  assert.equal(pass.tick,1);
  assert.equal(opponent.tick,91);
  assert.equal(laterReceiver,204);
  process.stdout.write('ME_CONTROL_OPPONENT_FIRST '+JSON.stringify({
   passTick:pass.tick,recipient:pass.passTarget.recipientId,
   opponentTick:opponent.tick,opponentId:opponent.playerId,
   laterRecipientStartTick:laterReceiver,
   falseReceivingWitnesses:a.snapshot().eventCount
  })+'\\n');
 }finally{a.dispose();b.dispose();}
 assert.throws(()=>a.step(),/disposed/);
});

test('CONTROL opponent-first options do not spoof a Rapier PASS or expose unsafe setup',
 {timeout:45000},async()=>{
 const R=await initializeRapier(rapier);
 const {createEngine}=await import('../src/core.mjs');
 const {createPlayerMovement,INITIAL_PLAYERS}=await import('../src/player-movement.mjs');
 const {initialResearchControlLineup}=await import(
  '../src/research-control-initial-lineup.mjs');
 const ball={preset:'roll',seed:'me-action-pass-receive',
  x:-4.96,y:0,z:0,vx:0.3,vy:0,vz:0};
 assert.throws(()=>createControlledActionLab(R,'pass',{
  controlScene:'opponent-first'
 }),/bounded/);
 assert.throws(()=>createControlledActionLab(R,'control',{
  controlScene:'fabricated'
 }),/bounded/);
 assert.throws(()=>createEngine(R,ball,{
  diagnosticResearchControlOpponentFirst:true
 }),/genuine receiver scene/);
 assert.throws(()=>createEngine(R,ball,{
  diagnosticResearchControlReceiver:true,
  diagnosticResearchControlOpponentFirst:true
 }),/sole private current-tick/);
 assert.throws(()=>createEngine(R,ball,{
  diagnosticResearchControlReceiver:true,
  diagnosticResearchControlOpponentFirst:'true',
  diagnosticPlayerFootContactsEnabled:true,
  diagnosticAutonomousFixtureActionEnabled:true
 }),/genuine receiver scene/);
 assert.throws(()=>createPlayerMovement({researchControlOpponentFirst:true}),
  /paired bounded/);
 assert.throws(()=>createPlayerMovement({
  researchControlReceiver:true,researchControlBall:ball,
  researchControlOpponentFirst:'true'
 }),/paired bounded/);
 assert.throws(()=>initialResearchControlLineup(INITIAL_PLAYERS,ball,{
  opponentFirst:'true'
 }),/flag must be boolean/);
});

test('ME-01-QA U-02d1: visible action menu selects current shared paths and explicit restrictions',()=>{
 for(const id of ['dribble-1v1','defender-1v1','overload-2v1','duel-2v2','duel-3v3','header-pair','chest-control','aerial-foot-control','aerial-duel','lofted-pass','lofted-short','lofted-switch','volley-solo','keeper-high-cross','keeper-high-intercept']){
  const o=resolveInlineActionLabOptions(id);
  assert.equal(o.collectiveApproaches,true,id);
  assert.equal(o.bodyGuardEnabled,true,id);
  assert.equal(o.historicalCarryPhysics,false,id);
  assert.equal(o.historicalEvidenceBaseline,false,id);
 }
 for(const [id,profile] of [['dribble-1v1','standing'],['dribble-1v1','sliding'],['dribble-1v1','shoulder'],['defender-1v1','block'],['pass-pair','interception']]){
  const o=resolveInlineActionLabOptions(id,{duelTackleProfile:profile});
  assert.equal(o.collectiveApproaches,false);assert.equal(o.duelTackleProfile,profile);
  assert.equal(o.directedDribble,id==='dribble-1v1');
 }
 assert.equal(resolveInlineActionLabOptions('carry-solo').collectiveApproaches,true);
 assert.equal(resolveInlineActionLabOptions('carry-solo').bodyGuardEnabled,true);
 assert.equal(resolveInlineActionLabOptions('carry-solo',{archiveMode:true}).collectiveApproaches,false);
 assert.equal(resolveInlineActionLabOptions('carry-solo',{archiveMode:true}).bodyGuardEnabled,false);
 for(const id of ['pass-pair','cross-pair','shot-solo']){
  const o=resolveInlineActionLabOptions(id);
  assert.equal(o.collectiveApproaches,false);assert.equal(o.bodyGuardEnabled,false);assert.equal(o.historicalCarryPhysics,false);
 }
 assert.equal(resolveInlineActionLabOptions('keeper-1v1').keeperSingleShot,true);
 assert.equal(resolveInlineActionLabOptions('keeper-1v1',{archiveMode:true}).keeperSingleShot,false);
 assert.equal(resolveInlineActionLabOptions('duel-3v3',{archiveMode:true}).collectiveApproaches,false);
});


// The visible modern LAB configuration must reach the actual physical session,
// not merely return the right flags. These short mirrored smoke runs are
// negative authorization checks, not positive contact/outcome acceptance.
test('ME-01-QA U-02d2b: modern LAB sessions expose and respect bounded native capabilities',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const full=['carry','pass','cross','shot','save','tackle','interception','clearance','reception','aerial-control','header','volley','standing-tackle','sliding-tackle','shoulder-challenge','block','header-shot','header-pass','header-clearance'];
 const head=['header','header-shot','header-pass','header-clearance'];
 const cases=[
  ['carry-solo','mixed',['carry'],[]],
  ['pass-pair','mixed',['pass','reception'],[]],
  ['cross-pair','mixed',['cross','reception'],[]],
  ['shot-solo','mixed',['shot'],[]],
  ['keeper-1v1','mixed',['carry','shot','save'],[]],
  ['dribble-1v1','standing',['carry','clearance','tackle','standing-tackle'],[]],
  ['dribble-1v1','sliding',['carry','clearance','tackle','sliding-tackle'],[]],
  ['dribble-1v1','shoulder',['carry','clearance','shoulder-challenge'],[]],
  ['defender-1v1','block',['shot','save','block'],[]],
  ['pass-pair','interception',['pass','interception','carry','reception'],[]],
  ['header-pair','mixed',['cross',...head],['head']],
  ['chest-control','mixed',['cross','aerial-control'],['chest']],
  ['aerial-foot-control','mixed',['aerial-control'],['foot']],
  ['aerial-duel','mixed',head,['head']],
  ['volley-solo','mixed',['cross','volley'],['foot']],
  ...['lofted-pass','lofted-short','lofted-switch'].map(id=>[id,'mixed',['pass','reception','aerial-control'],['foot']]),
  ...['keeper-high-cross','keeper-high-intercept'].map(id=>[id,'mixed',['cross','save','pass','clearance'],[]]),
  ['dribble-1v1','mixed',['carry','tackle','interception','clearance','standing-tackle','sliding-tackle','shoulder-challenge'],[]],
  ...['defender-1v1','overload-2v1','duel-2v2','duel-3v3'].map(id=>[id,'mixed',full,['head','chest','foot']])
 ];
 const journalMatrix=[];
 for(const [id,profile,allowed,surfaces] of cases)for(const side of ['home','away']){
  const label=id+'/'+profile+'/'+side;
  const session=createCurrentActionLab(R,id,{shotSide:side,...resolveInlineActionLabOptions(id,{duelTackleProfile:profile})});
  try{
   const initial=session.snapshot();
   assert.equal(initial.physicsTick,0,label);
   assert.deepEqual([...initial.allowedFundamentals].sort(),[...allowed].sort(),label);
   assert.deepEqual(initial.permittedAerialSurfaces,surfaces,label);
   assert.deepEqual(initial.movementFundamentals,initial.allowedFundamentals,label);
   assert.ok(Object.isFrozen(initial.allowedFundamentals),label);
   assert.ok(Object.isFrozen(initial.permittedAerialSurfaces),label);
   assert.equal(initial.action,null,label);
   // F1-P: retain the original mask checks and extend the defended
   // exercises to observe the real recorder over a longer contact window.
   const horizon=['dribble-1v1','defender-1v1','duel-2v2','duel-3v3'].includes(id)?360:60;
   const history=new Map(),anchors=new Set(),counts={},sources={},unresolved={};
   const nativeKinds=new Set(['CARRY','PASS','CROSS','RECEPTION','SHOT','CLEARANCE','TACKLE','INTERCEPTION','BLOCK','SHOULDER_CHALLENGE','DIVE','HIGH_CLAIM','CATCH','PUNCH','KEEPER_DISTRIBUTION']);
   for(let tick=1;tick<=horizon;tick++){
    const f=session.step(),a=f.action;
    const delta=session.canonicalActionJournalLatest();
    const decisions=f.smallSidedMovementDecisions??[];
    for(const record of delta){
     assert.equal(record.recognitionTick,tick,label);assert.ok(record.occurrenceTick>0&&record.occurrenceTick<=tick,label);
     assert.ok(session.focus.includes(record.actorId),label+': nonparticipant journal actor');
     assert.ok(Object.isFrozen(record)&&!history.has(record.recordId),label+': repeated or mutable record');
     for(const link of [...(record.relatedIds??[]),record.contactId,record.shotId,record.actionId,record.episodeId,record.evidenceId].filter(Boolean))
      assert.ok(history.has(link),label+': missing or future causal link '+record.kind);
     if(record.kind==='action'){
      assert.ok(nativeKinds.has(record.type),label+': unsupported execution '+record.type);
      assert.ok(!anchors.has(record.executionAnchor),label+': duplicate execution anchor');anchors.add(record.executionAnchor);
      assert.ok(record.relatedIds.length>0&&record.relatedIds.every(link=>{const e=history.get(link);return e?.kind==='evidence'&&e.actorId===record.actorId&&e.occurrenceTick===record.occurrenceTick&&e.executionAnchor===record.executionAnchor;}),label+': action without matching execution evidence');
      counts[record.type]=(counts[record.type]??0)+1;sources[record.source]=(sources[record.source]??0)+1;
      if(record.source==='native-shoulder-challenge'){
       assert.ok(decisions.some(d=>d.id===record.actorId&&d.tick===tick&&d.kind==='shoulder-challenge'),label);
       assert.ok(f.smallSidedNativeBodyGuard?.nativeOpposingTorsoPairs.includes([record.actorId,record.targetId].sort().join('|')),label+': shoulder without native opposing manifold');
      }
      if(record.source==='native-shot-block'){
       assert.ok(decisions.some(d=>d.id===record.actorId&&d.tick===tick&&d.kind==='block-shot'),label);
       assert.equal(history.get(record.shotId)?.type,'SHOT',label);
       assert.equal(history.get(record.contactId)?.kind,'contact',label);
      }
     }
     if(record.kind==='evidence'&&record.source==='native-shielding-movement'){
      assert.ok(decisions.some(d=>d.id===record.actorId&&d.tick===tick&&d.shieldingWaypoint?.opponentId===record.opponentId&&d.shieldingWaypoint?.tick===tick),label+': missing selected movement witness');
      assert.equal(record.bodyBetweenObserved,true,label);
      sources[record.source]=(sources[record.source]??0)+1;
     }
     if(record.kind==='unresolved')unresolved[record.reason]=(unresolved[record.reason]??0)+1;
     history.set(record.recordId,record);
    }
    assert.equal(f.physicsTick,tick,label);
    assert.deepEqual(f.allowedFundamentals,initial.allowedFundamentals,label);
    assert.deepEqual(f.movementFundamentals,f.allowedFundamentals,label);
    assert.deepEqual(f.permittedAerialSurfaces,surfaces,label);
    assert.equal(f.officialMatchResult,null,label);
    if(a){
     const kind=a.nativeExclusiveHeadStart?'header-'+a.action:a.nativeVolley?'volley':a.action;
     assert.ok(nativeObservedActionAllowed(initial.allowedFundamentals,a),label+': unauthorized native evidence '+kind);
     assert.ok(allowed.includes(kind),label+': unauthorized '+kind);
     assert.equal(a.actualPhysicsImpulseApplied,true,label);
     if(a.nativeExclusiveHeadStart)assert.ok(allowed.includes('header'),label);
     if(a.action==='tackle'&&a.defensiveTarget?.intervention)assert.ok(allowed.includes(a.defensiveTarget.intervention),label);
    }
    if(f.latestOrientedReception?.tick===tick)assert.ok(allowed.includes('reception'),label);
   }
   const snapshot=session.canonicalActionJournalSnapshot();
   assert.equal(snapshot.asOfTick,horizon,label);assert.equal(snapshot.officialMatchAuthority,false,label);
   assert.deepEqual(snapshot.records,[...history.values()],label+': delta/snapshot disagreement');
   assert.equal(snapshot.actionCount,Object.values(counts).reduce((sum,n)=>sum+n,0),label+': non-counting record counted');
   assert.equal(new Set(snapshot.actions.map(r=>r.recordId)).size,snapshot.actionCount,label);
   const asOf=Math.floor(horizon/2);
   assert.deepEqual(session.canonicalActionJournalSnapshot(asOf).records,snapshot.records.filter(r=>r.recognitionTick<=asOf),label+': future leakage');
   for(const ep of snapshot.episodes){
    assert.equal(ep.counting,false,label);assert.ok(ep.actionIds.length||ep.evidenceIds.length,label);
    assert.ok(ep.actionIds.every(link=>history.get(link)?.type==='CARRY'),label);
    assert.ok(ep.evidenceIds.every(link=>history.get(link)?.source==='native-shielding-movement'),label);
   }
   journalMatrix.push({label,ticks:horizon,actions:counts,executionSources:sources,unresolved,episodes:snapshot.episodes.reduce((out,e)=>(out[e.type]=(out[e.type]??0)+1,out),{})});
  }finally{session.dispose();}
 }
 // An empty witness count is explicitly a coverage gap, not positive
 // mechanism acceptance. Keep the report for the exact-head CI review.
 console.log('F1_P_NATIVE_JOURNAL_MATRIX '+JSON.stringify(journalMatrix));
 assert.equal(journalMatrix.length,cases.length*2);
});


test('ME-02 Actions projection records every new native contact without inventing Carry impulses',()=>{
 const id='home-10',other='away-2',ids=[id,other],tick=20;
 const base={physicsTick:tick,starts:[],action:null,nativePairedFootEvidence:{}};
 const pair=(started,active=started)=>({started,active});
 const applied={action:'carry',playerId:id,tick,appliedByRapier:true,actualPhysicsImpulseApplied:true};
 const rows=f=>projectPerformedLabActions({...base,...f},ids).map(e=>[e.id,e.kind]);
 assert.deepEqual(rows({physicsTick:0}),[]);
 assert.deepEqual(rows({nativePairedFootEvidence:{[id]:pair(['left'])}}),[[id,'ball-contact']]);
 assert.deepEqual(rows({nativePairedFootEvidence:{[id]:pair(['right'],['left','right'])}}),[[id,'ball-contact']]);
 assert.deepEqual(rows({nativePairedFootEvidence:{[id]:pair([],['left','right'])}}),[]);
 assert.deepEqual(rows({action:applied,nativePairedFootEvidence:{[id]:pair(['left'])}}),[[id,'carry']]);
 assert.deepEqual(rows({action:{...applied,tick:tick-1},nativePairedFootEvidence:{[id]:pair(['right'])}}),[[id,'ball-contact']]);
 assert.deepEqual(rows({action:{...applied,actualPhysicsImpulseApplied:false},starts:[id]}),[[id,'ball-contact']]);
 assert.deepEqual(rows({nativePairedFootEvidence:{[id]:pair(['left','right']),[other]:pair(['left'])}}),[[id,'ball-contact'],[other,'ball-contact']]);
 assert.deepEqual(rows({smallSidedNativeBodyGuard:{lowerLegBallStarts:[other]}}),[[other,'ball-contact']]);
 assert.deepEqual(rows({latestOrientedReception:{actorId:id,tick,actualPhysicsImpulseApplied:true,nativeExclusiveShoeStart:true},starts:[id]}),[[id,'receiving-contact']]);
 assert.deepEqual(rows({latestOrientedReception:{actorId:id,tick:tick-1,actualPhysicsImpulseApplied:true,nativeExclusiveShoeStart:true}}),[]);
 assert.deepEqual(rows({blockAudit:{blocked:true,actorId:other,contactTick:tick},starts:[other]}),[[other,'block']]);
 assert.deepEqual(rows({nativeKeeperStates:[{keeperId:other,distribution:{keeperId:other,tick,kind:'pass',appliedByRapier:true,actualPhysicsImpulseApplied:true,nativeGripReleased:true}}]}),[[other,'keeper-pass']]);
});

test('ME-02 Carry runway finishes only at genuine referee boundary observation',()=>{
 for(const shotSide of ['home','away']){
  const dir=shotSide==='home'?1:-1,id=shotSide+'-10';
  const f=(ballX,actorX,event=null,scenarioId='carry-solo')=>({scenarioId,shotSide,physicsTick:600,ball:{position:{x:dir*ballX,y:0}},observedMovementPlayers:[{id,x:dir*actorX}],refereeEvidence:{lastEvent:event}});
  for(const x of [50.49,50.5,52.06,52.5,52.6])assert.equal(carryRunwayFinished(f(x,52.06)),false);
  assert.equal(carryRunwayFinished(f(52.62,52.06,{kind:'goal'})),true);
  assert.equal(carryRunwayFinished(f(52.62,52.06,{kind:'goal-line'})),true);
  assert.equal(carryRunwayFinished(f(52.62,52.06,{kind:'goal'},'keeper-1v1')),false);
 }
});
test('ME-02 full-length Carry must enter the goal on both sides in all fixed phases', {timeout:120000},async()=>{
 const R=await initializeRapier(rapier),failures=[];
 for(const shotSide of ['home','away'])for(const phase of ['control','moderate','sprint']){
  const lab=createCurrentActionLab(R,'carry-solo',{shotSide,variantIndex:0,carryRunwayStart:true,soloCarryLockedPhase:phase,...resolveInlineActionLabOptions('carry-solo')});
  try{
   let f=lab.snapshot(),touches=0,lastTouchTick=0,wrongPhases=0,maxBodyX=0,lastMovement=null;
   const nearGoal=[];
   const dir=shotSide==='home'?1:-1;
   for(let k=0;k<1800&&!carryRunwayFinished(f);k++){
    f=lab.step();
    const actor=f.observedMovementPlayers.find(p=>p.id===shotSide+'-10');
    const movement=f.smallSidedMovementDecisions?.find(d=>d.id===actor.id);
    maxBodyX=Math.max(maxBodyX,dir*actor.x);
    const events=projectPerformedLabActions(f,lab.focus).filter(e=>e.kind==='carry');
    const canonical=lab.canonicalActionJournalLatest().filter(r=>r.kind==='action'&&r.type==='CARRY');
    assert.deepEqual(canonical.map(r=>[r.actorId,r.occurrenceTick,r.carryPhase]),events.map(e=>[e.id,e.contactStartTick??f.physicsTick,e.carryPhase]),'same native Carry execution must retain approved phase and original occurrence');
    for(const e of events){if(e.carryPhase!==phase)wrongPhases++;touches++;lastTouchTick=e.contactStartTick??f.physicsTick;}
    lastMovement=movement;
    if(dir*f.ball.position.x>=49&&(events.length||k%60===0||carryRunwayFinished(f)))nearGoal.push({tick:f.physicsTick,ball:f.ball.position,velocity:f.ball.velocity,actor:{x:actor.x,y:actor.y,vx:actor.vx,vy:actor.vy},kind:movement?.kind,stage:movement?.carryCycle?.stage,target:movement?.target,bound:movement?.goalMouthBodyLimitM,starts:f.starts,touches:events.length});
   }
   const ball=f.ball.position,actor=f.observedMovementPlayers.find(p=>p.id===shotSide+'-10'),event=f.refereeEvidence?.lastEvent;
   const result={shotSide,phase,tick:f.physicsTick,ball,actor:{x:actor.x,y:actor.y},touches,lastTouchTick,wrongPhases,maxBodyX,lastMovement,event:event?.kind??null,nearGoal:nearGoal.slice(-8)};
   console.log('ME-02 U-20 complete runway '+JSON.stringify(result));
   if(!(touches>0&&wrongPhases===0&&event?.kind==='goal'&&dir*ball.x>52.61&&maxBodyX<=52.5+1e-8))
    failures.push({shotSide,phase,tick:f.physicsTick,ball,actor:result.actor,touches,wrongPhases,event:result.event});
  }finally{lab.dispose();}
 }
 assert.deepEqual(failures,[],'All six runs must physically score with genuine phase-specific carries');
});

test('ME-02 performed Carry labels reflect verified action phase and delayed START phase',()=>{
 const id='home-10',tick=20;
 const base={physicsTick:tick,starts:[],action:null,nativePairedFootEvidence:{},smallSidedMovementDecisions:[{id,tick,kind:'carry-ball',carryPhase:'sprint',originalCanonicalMover:true,readOnly:true}]};
 for(const phase of ['control','moderate','sprint']){
  const action={action:'carry',playerId:id,tick,appliedByRapier:true,actualPhysicsImpulseApplied:true,decisionContext:{nativeCarryTouch:{phaseProposal:{phase}}}};
  const rows=projectPerformedLabActions({...base,action},[id]);
  assert.equal(rows[0].carryPhase,phase);assert.equal(rows[0].label,'Carry · '+phase[0].toUpperCase()+phase.slice(1));
 }
 const delayed={id,kind:'carry',label:'Carry · Control',carryPhase:'control',tick,contactStartTick:tick-1,source:'native-solver-contact'};
 const row=projectPerformedLabActions({...base,nativeCarryContactEvents:[delayed]},[id])[0];
 assert.equal(row.carryPhase,'control');assert.equal(row.label,'Carry · Control');assert.equal(row.contactStartTick,tick-1);
});

test('ME-02 solver-only Carry requires current intent, exclusive START and measured force',()=>{
 const id='home-10',other='away-2',tick=20;
 const pair={started:['left'],active:['left'],exclusivePhysicalStart:true};
 const source={id,rapierForceReported:true,derivedNetImpulseMagnitudeNs:.12,manifolds:[{solverContacts:1}]};
 const intent={id,tick,kind:'carry-ball',originalCanonicalMover:true,readOnly:true};
 const base={physicsTick:tick,action:null,nativePairedFootEvidence:{[id]:pair},
  nativeActionContactSolver:{tick,pairs:[source]},smallSidedMovementDecisions:[intent]};
 const rows=f=>projectPerformedLabActions({...base,...f},[id,other]);
 assert.equal(rows({})[0].kind,'carry');
 assert.equal(rows({})[0].source,'native-solver-contact');
 assert.equal(rows({})[0].additionalImpulseApplied,false);
 assert.equal(rows({})[0].solverImpulseEstimateNs,.12);
 const direct={...source,rapierForceReported:false,derivedNetImpulseMagnitudeNs:null,manifolds:[{solverContacts:1,normalImpulseSumNs:.08}]};
 const directRow=rows({nativeActionContactSolver:{tick,pairs:[direct]}})[0];
 assert.equal(directRow.kind,'carry');
 assert.equal(directRow.solverImpulseEstimateNs,null);
 assert.equal(directRow.manifoldNormalImpulseSumNs,.08);
 assert.equal(directRow.solverImpulseEvidence,'native-manifold-normal-impulse');
 const both=rows({nativeActionContactSolver:{tick,pairs:[{...source,manifolds:direct.manifolds}]}})[0];
 assert.equal(both.solverImpulseEstimateNs,.12);
 assert.equal(both.manifoldNormalImpulseSumNs,.08);
 assert.equal(both.solverImpulseEvidence,'pair-force-event');
 assert.equal(observeSolverCarryTouch({...base,nativeActionContactSolver:{tick,pairs:[{...direct,manifolds:[{solverContacts:0,normalImpulseSumNs:.08}]}]}},id),null);
 assert.equal(observeSolverCarryTouch({...base,nativeActionContactSolver:{tick,pairs:[{...direct,manifolds:[{solverContacts:1,normalImpulseSumNs:0}]}]}},id),null);
 for(const f of [
  {smallSidedMovementDecisions:[{...intent,kind:'approach-ball'}]},
  {smallSidedMovementDecisions:[{...intent,tick:tick-1}]},
  {nativeActionContactSolver:{tick:tick-1,pairs:[source]}},
  {nativeActionContactSolver:{tick,pairs:[{...source,rapierForceReported:false}]}},
  {nativeActionContactSolver:{tick,pairs:[{...source,derivedNetImpulseMagnitudeNs:0}]}},
  {nativeActionContactSolver:{tick,pairs:[{...source,manifolds:[{solverContacts:0}]}]}},
  {nativePairedFootEvidence:{[id]:{...pair,exclusivePhysicalStart:false}}},
  {nativePairedFootEvidence:{[id]:pair,[other]:pair}},
  {smallSidedNativeBodyGuard:{lowerLegBallStarts:[other]}},
  {smallSidedNativeBodyGuard:{lowerLegBallContacts:[other]}},
  {smallSidedNativeBodyGuard:{headBallContacts:[other]}},
  {smallSidedNativeBodyGuard:{aerialControlContacts:[other]}},
  {nativeActionContactSolver:{tick,pairs:[source,{id:other,collisionActive:true}]}}
 ])assert.equal(observeSolverCarryTouch({...base,...f},id),null);
 assert.deepEqual(rows({nativePairedFootEvidence:{[id]:{...pair,started:[]}}}),[]);
 const applied=rows({action:{action:'carry',playerId:id,tick,appliedByRapier:true,actualPhysicsImpulseApplied:true}});
 assert.equal(applied.length,1);assert.equal(applied[0].kind,'carry');
 assert.notEqual(applied[0].source,'native-solver-contact');
});

test('#893 solver sole contact is Brake only with exact selected vertical evidence',()=>{
 const id='home-10',tick=1,foot='left';
 const decision={id,tick,kind:'carry-ball',carryPhase:'moderate',originalCanonicalMover:true,readOnly:true,
  soleBrakeTrial:{dispatched:true,status:'active',stage:'lower',selectedFoot:foot}};
 const sample={actorId:id,tick,feet:{left:{active:true,verticalSolverContacts:1},right:{active:false,solverContacts:0}}};
 const frame={physicsTick:tick,action:null,smallSidedMovementDecisions:[decision],nativeSoleBrakeSample:sample,
  nativePairedFootEvidence:{[id]:{started:[foot],active:[foot],exclusivePhysicalStart:true}},
  nativeActionContactSolver:{tick,pairs:[{id,rapierForceReported:true,derivedNetImpulseMagnitudeNs:.12,manifolds:[{solverContacts:1}]}]}};
 const event=createNativeCarryContactObserver().observe(frame)[0];
 assert.equal(event.kind,'brake');assert.equal(event.label,'Brake · Sole contact');
 assert.equal(event.carryPhase,null);assert.equal(event.contactStartTick,tick);
 assert.equal(event.additionalImpulseApplied,false);
 assert.equal(observeSolverCarryTouch(frame,id).kind,'brake');
 for(const bad of [null,{...sample,tick:0},{...sample,feet:{...sample.feet,left:{active:true,verticalSolverContacts:0}}},
  {...sample,feet:{...sample.feet,right:{active:true,solverContacts:1}}}]){
  const invalid={...frame,nativeSoleBrakeSample:bad};
  assert.deepEqual(createNativeCarryContactObserver().observe(invalid),[]);
  assert.equal(observeSolverCarryTouch(invalid,id),null);
 }
 const ordinary={...frame,smallSidedMovementDecisions:[{...decision,soleBrakeTrial:null}]};
 assert.equal(createNativeCarryContactObserver().observe(ordinary)[0].kind,'carry');
});

test('ME-02 actual Carry LAB reconciles native STARTs, effective touches and additional impulses', {timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 let contacts=0,carries=0,passive=0;
 for(const mode of ['collective','shared','research'])for(const shotSide of ['home','away'])for(const soloCarryLockedPhase of ['control','moderate','sprint']){
  const lab=createCurrentActionLab(R,'carry-solo',{shotSide,variantIndex:0,carryRunwayStart:true,soloCarryLockedPhase,...(mode==='collective'?resolveInlineActionLabOptions('carry-solo'):{}),...(mode==='research'?{nativeFixedCarryResearch:true,...(soloCarryLockedPhase==='sprint'?{soloSprintActiveFootReleaseM:.06,soloSprintPursuitLeadM:.25}:{})}:{})});
  try{
   const id=shotSide+'-10';
   let count=0,solverOnly=0,starts=0,passiveStarts=0,solverSum=0,manifoldOnlySum=0,manifoldOnlyCount=0,additionalSum=0,previousTouch=null,gapSum=0,distanceSum=0,intervals=0;
   const contactTrace=[],sprintTransitions=[],pendingStarts=new Set();let lastStart=null,lastApplied=null,lastSprintState=null;
   assert.equal(lab.snapshot().sharedLockedCarry===true,mode!=='research');
   if(mode==='collective'){
    assert.ok(lab.snapshot().collectiveControl);assert.ok(lab.snapshot().smallSidedNativeBodyGuard);
    assert.equal(lab.snapshot().nativeDribbleAudit,undefined);
   }
   assert.equal(lab.snapshot().nativeFixedCarryResearch===true,mode==='research');
   for(let i=0;i<180;i++){
    const f=lab.step(),rows=projectPerformedLabActions(f,lab.focus);
    const applied=f.action?.action==='carry'&&f.action.tick===f.physicsTick&&f.action.appliedByRapier===true&&f.action.actualPhysicsImpulseApplied===true;
    const start=(f.nativePairedFootEvidence?.[id]?.started?.length??0)>0;
    const effective=rows.filter(e=>e.kind==='carry'),solver=effective.filter(e=>e.source==='native-solver-contact');
    assert.equal(effective.length,applied||solver.length?1:0);
    // A real native lower-leg START is also a passive ball contact;
    // keep the shoe episode accounting below independent of it.
    const legStart=f.smallSidedNativeBodyGuard?.lowerLegBallStarts?.includes(id)===true;
    assert.equal(rows.filter(e=>e.kind==='ball-contact').length,(start||legStart)&&!effective.some(e=>e.contactStartTick===undefined||e.contactStartTick===f.physicsTick)?1:0);
    if(start)pendingStarts.add(f.physicsTick);
    if(solver.length){const s=solver[0];assert.ok(!applied&&pendingStarts.delete(s.contactStartTick)&&(s.solverImpulseEstimateNs>0||s.manifoldNormalImpulseSumNs>0));assert.equal(s.tick,f.physicsTick);if(s.solverImpulseEstimateNs!==null)solverSum+=s.solverImpulseEstimateNs;else{manifoldOnlySum+=s.manifoldNormalImpulseSumNs;manifoldOnlyCount++;}solverOnly++;}
    if(applied){
     additionalSum+=Math.hypot(...Object.values(f.action.impulseNs));
     if(mode!=='research'){
      assert.equal(f.action.nativeShoeContactVerified,true);
      assert.equal(f.action.nativeFixedPhaseCalibration,undefined);
      assert.equal(f.action.actionSource,'internal-uniform-22-player-ai');
      if(lastApplied!==null)assert.ok(f.physicsTick-lastApplied>=18,'shared extra-impulse cadence');
     }
     lastApplied=f.physicsTick;
    }
    const pair=f.nativePairedFootEvidence?.[id];
    if(start)lastStart=f.physicsTick;
    if(soloCarryLockedPhase==='control'&&(start||pair?.active?.length&&lastStart!==null&&f.physicsTick-lastStart<=3)){
     const source=f.nativeActionContactSolver?.pairs?.find(p=>p.id===id);
     const movement=f.smallSidedMovementDecisions?.find(d=>d.id===id);
     contactTrace.push({tick:f.physicsTick,age:lastStart===null?null:f.physicsTick-lastStart,started:pair?.started,active:pair?.active,exclusive:pair?.exclusivePhysicalStart,decision:movement?.kind,applied,shown:rows.map(e=>e.kind),forceReported:source?.rapierForceReported,forceEstimateNs:source?.derivedNetImpulseMagnitudeNs,manifolds:source?.manifolds?.map(m=>({solver:m.solverContacts,normalNs:m.normalImpulseSumNs})),velocity:f.ball.velocity});
    }
    if(mode==='collective'&&soloCarryLockedPhase==='sprint'){
     const decision=f.smallSidedMovementDecisions?.find(x=>x.id===id),actor=f.observedMovementPlayers.find(x=>x.id===id),control=f.collectiveControl;
     const speed=Math.hypot(f.ball.velocity.x,f.ball.velocity.y),gap=Math.hypot(f.ball.position.x-actor.x,f.ball.position.y-actor.y);
     const state=[decision?.kind,decision?.carryPhase,control?.kind,control?.playerId,speed>5,gap>1.15].join('|');
     if(state!==lastSprintState||start||effective.length){sprintTransitions.push({tick:f.physicsTick,decision:decision?.kind,phase:decision?.carryPhase,control:control?.kind,sourceTick:control?.sourceTick,ballSpeedMps:speed,gapM:gap,playerSpeedMps:Math.hypot(actor.vx,actor.vy),start,applied,solverOnly:solver.length>0,bodyContact:f.smallSidedNativeBodyGuard?.lowerLegBallContacts});lastSprintState=state;}
    }
    if(effective.length){
     const p=f.ball.position;
     if(previousTouch){gapSum+=(f.physicsTick-previousTouch.tick)/60;distanceSum+=Math.hypot(p.x-previousTouch.x,p.y-previousTouch.y);intervals++;}
     previousTouch={tick:f.physicsTick,x:p.x,y:p.y};
    }
    if(applied)assert.ok(pendingStarts.delete(f.physicsTick));
    count+=applied?1:0;starts+=start?1:0;
   }
   passiveStarts=pendingStarts.size;
   const m=lab.snapshot().soloCarryMeasurements;
   assert.equal(count,mode==='collective'?lab.snapshot().collectiveCounts.carry:lab.snapshot().nativeDribbleAudit.appliedCarryActions);
   assert.equal(starts,count+solverOnly+passiveStarts);
   assert.equal(m.effectiveCarryTouches,count+solverOnly);
   assert.equal(m.solverOnlyCarryTouches,solverOnly);
   if(mode==='collective'){
    assert.equal(lab.snapshot().collectiveEffectiveCarryTouches,count+solverOnly);
    assert.equal(lab.snapshot().collectiveSolverCarryTouches,solverOnly);
   }
   if(intervals)assert.ok(Math.abs(m.meanEffectiveTouchGapS-gapSum/intervals)<1e-9);else assert.equal(m.meanEffectiveTouchGapS,null);
   if(mode==='collective')assert.ok(count+solverOnly>0,'current guarded collective Carry must actually produce a verified touch: '+shotSide+' '+soloCarryLockedPhase);
   contacts+=starts;carries+=count;passive+=passiveStarts;
   if(contactTrace.length)console.log('ME-02 Control contact trace '+JSON.stringify({mode,shotSide,contactTrace}));
   if(sprintTransitions.length)console.log('ME-02 collective Sprint transitions '+JSON.stringify({shotSide,sprintTransitions}));
   console.log('ME-02 Carry cadence '+JSON.stringify({mode,shotSide,phase:soloCarryLockedPhase,seconds:3,starts,additionalImpulses:count,solverOnly,passiveStarts,effectiveTouches:count+solverOnly,meanIntervalS:intervals?gapSum/intervals:null,meanTouchDisplacementM:intervals?distanceSum/intervals:null,meanGapM:m?.meanGapM,peakBallSpeedMps:m?.peakBallSpeedMps,solverOnlyEstimatedImpulseSumNs:solverSum,manifoldOnlyCount,manifoldOnlyNormalImpulseSumNs:manifoldOnlySum,additionalImpulseSumNs:additionalSum}));
  }finally{lab.dispose();}
 }
 assert.ok(contacts>0&&carries>0);
 assert.ok(passive>=0);
});

test('ME-02 shared contact episodes confirm delayed impulse exactly once and reject ambiguity',()=>{
 const id='home-10',other='away-2';
 const make=(tick,{start=false,active=['left'],force=0,kind='carry-ball',conflict=false,action=null,blocked=false}={})=>({physicsTick:tick,nativePairedFootEvidence:{[id]:{started:start?['left']:[],active,exclusivePhysicalStart:start&&active.length===1},...(conflict?{[other]:{started:['right'],active:['right']}}:{})},nativeActionContactSolver:{tick,pairs:[{id,rapierForceReported:force>0,derivedNetImpulseMagnitudeNs:force,manifolds:[{solverContacts:1,normalImpulseSumNs:force}]}]},smallSidedMovementDecisions:[{id,tick,kind,originalCanonicalMover:true,readOnly:true}],action,blocked});
 let o=createNativeCarryContactObserver();
 assert.deepEqual(o.observe(make(1,{start:true})),[]);
 assert.deepEqual(o.observe(make(2)),[]);
 const [event]=o.observe(make(3,{force:.22}));
 assert.equal(event.contactStartTick,1);assert.equal(event.tick,3);assert.equal(event.kind,'carry');
 assert.deepEqual(o.observe(make(4,{force:.33})),[]);
 for(const invalid of [{active:[]},{active:['left','right']},{conflict:true},{kind:'press-ball'},{blocked:true},{action:{tick:2,actualPhysicsImpulseApplied:true}}]){
  o=createNativeCarryContactObserver();o.observe(make(1,{start:true}));assert.deepEqual(o.observe(make(2,invalid)),[]);
  assert.deepEqual(o.observe(make(3,{force:.4})),[]);
 }
 o=createNativeCarryContactObserver();o.observe(make(1,{start:true}));o.clear();assert.deepEqual(o.observe(make(2,{force:.2})),[]);
 o=createNativeCarryContactObserver();assert.equal(o.observe(make(1,{start:true,force:.2})).length,1);
});

test('ME-02 U-05i shared Carry sustained native cadence across phases and mirrored variants',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),results=[],failures=[];
 for(const phase of ['control','moderate','sprint'])for(const shotSide of ['home','away'])for(const variantIndex of [0,1,2]){
  const lab=createCurrentActionLab(R,'carry-solo',{shotSide,variantIndex,carryRunwayStart:true,soloCarryLockedPhase:phase,...resolveInlineActionLabOptions('carry-solo')});
  try{
   const id=shotSide+'-10',dir=shotSide==='home'?1:-1,starts=new Set(),confirmed=new Set(),touchTicks=[],touchDistances=[];
   const appliedMagnitudes=[],solverForceEstimates=[],solverManifoldOnly=[],forwardSpeedChanges=[];
   let priorVelocity=lab.snapshot().ball.velocity,looseRun=0,maxLooseRun=0,latePeakGap=0,lastState=null;
   const controlTrace=[],lateGaps=[],earlyGaps=[];
   let earlyStarts=0,earlyTouches=0,lateBodyContactTicks=0,firstTouchTick=null,secondTouchTick=null,firstTouchGapM=null,firstTouchBallSpeedMps=null,betweenFirstTouchesPeakGapM=0;
   let lateStarts=0,lateApplied=0,lateSolver=0,lateControlled=0,lateSpeed=0,lateGap=0,latePeak=0,latePath=0,lastBall=null,previous=null;
   for(let k=1;k<=360;k++){
    const f=lab.step(),actor=f.observedMovementPlayers.find(p=>p.id===id),ball=f.ball.position;
    const start=f.nativePairedFootEvidence?.[id]?.started?.length>0;
    if(start){starts.add(k);if(k>60)lateStarts++;else earlyStarts++;}
    const gap=Math.hypot(actor.x-ball.x,actor.y-ball.y);
    if(firstTouchTick!==null&&secondTouchTick===null)betweenFirstTouchesPeakGapM=Math.max(betweenFirstTouchesPeakGapM,gap);
    if(k>60){lateGaps.push(gap);if(f.smallSidedNativeBodyGuard?.lowerLegBallContacts?.includes(id))lateBodyContactTicks++;}
    else earlyGaps.push(gap);
    const events=projectPerformedLabActions(f,lab.focus).filter(e=>e.id===id&&e.kind==='carry');
    const decision=f.smallSidedMovementDecisions?.find(d=>d.id===id);
    const state=[decision?.kind,f.collectiveControl?.kind,f.collectiveControl?.sourceTick].join('|');
    if(state!==lastState||start||events.length){
     controlTrace.push({tick:k,decision:decision?.kind,phase:decision?.carryPhase,control:f.collectiveControl?.kind,sourceTick:f.collectiveControl?.sourceTick,starts:f.nativePairedFootEvidence?.[id]?.started,active:f.nativePairedFootEvidence?.[id]?.active,events:events.map(e=>({source:e.source??'applied',start:e.contactStartTick??k})),action:f.action?.tick===k?f.action.action:null,ballZ:ball.z,ballSpeed:Math.hypot(f.ball.velocity.x,f.ball.velocity.y),playerSpeed:Math.hypot(actor.vx,actor.vy),gap:Math.hypot(actor.x-ball.x,actor.y-ball.y),ahead:dir*(ball.x-actor.x),lateral:ball.y-actor.y,body:f.smallSidedNativeBodyGuard?.lowerLegBallContacts});lastState=state;
    }
    for(const event of events){
     const key=event.contactStartTick??k;
     assert.ok(starts.has(key)&&!confirmed.has(key),'one authenticated event per real START');confirmed.add(key);
     if(firstTouchTick===null){firstTouchTick=k;firstTouchGapM=gap;firstTouchBallSpeedMps=Math.hypot(f.ball.velocity.x,f.ball.velocity.y);betweenFirstTouchesPeakGapM=gap;}
     else if(secondTouchTick===null)secondTouchTick=k;
     if(k<=60)earlyTouches++;
     if(k>60){
      touchTicks.push(k);
      // Net forward speed change is observational (includes all same-tick
      // physics), not an attributed force or a sum of incompatible impulses.
      forwardSpeedChanges.push(dir*(f.ball.velocity.x-priorVelocity.x));
      if(event.source==='native-solver-contact'){
       lateSolver++;
       if(Number.isFinite(event.solverImpulseEstimateNs))solverForceEstimates.push(event.solverImpulseEstimateNs);
       else{assert.ok(event.manifoldNormalImpulseSumNs>0);solverManifoldOnly.push(event.manifoldNormalImpulseSumNs);}
      }else{
       lateApplied++;
       assert.equal(f.action?.playerId,id);assert.equal(f.action?.actualPhysicsImpulseApplied,true);
       appliedMagnitudes.push(Math.hypot(f.action.impulseNs.x,f.action.impulseNs.y,f.action.impulseNs.z));
      }
      if(previous)touchDistances.push(Math.hypot(ball.x-previous.x,ball.y-previous.y));
      previous=ball;
     }
    }
    if(k>60){
     const controlled=f.collectiveControl?.playerId===id;
     lateControlled+=controlled?1:0;
     looseRun=controlled?0:looseRun+1;maxLooseRun=Math.max(maxLooseRun,looseRun);
     latePeakGap=Math.max(latePeakGap,Math.hypot(actor.x-ball.x,actor.y-ball.y));
     lateSpeed+=Math.hypot(actor.vx,actor.vy);lateGap+=Math.hypot(actor.x-ball.x,actor.y-ball.y);
     latePeak=Math.max(latePeak,Math.hypot(f.ball.velocity.x,f.ball.velocity.y));
     if(lastBall)latePath+=Math.hypot(ball.x-lastBall.x,ball.y-lastBall.y);
    }
    lastBall=ball;priorVelocity=f.ball.velocity;
   }
   assert.equal(lab.snapshot().soloCarryMeasurements.effectiveCarryTouches,confirmed.size);
   assert.equal(lab.snapshot().collectiveEffectiveCarryTouches,confirmed.size);
   if(phase==='moderate'&&lateControlled<298)console.log('ME-02 U-06j Moderate failed control trace '+JSON.stringify({phase,shotSide,variantIndex,controlTrace}));
   if(!touchTicks.length||!lateControlled){
    failures.push({phase,shotSide,variantIndex,lateTouches:touchTicks.length,lateControlled});
    console.log('ME-02 U-05i failed Carry control trace '+JSON.stringify({phase,shotSide,variantIndex,controlTrace}));
   }
   assert.equal(appliedMagnitudes.length,lateApplied);
   assert.equal(solverForceEstimates.length+solverManifoldOnly.length,lateSolver);
   assert.equal(forwardSpeedChanges.length,touchTicks.length);
   const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
   const sortedGaps=[...lateGaps].sort((a,b)=>a-b);
   assert.equal(sortedGaps.length,300);assert.equal(earlyGaps.length,60);
   results.push({phase,shotSide,variantIndex,seconds:5,earlyStarts,earlyTouches,firstTouchTick,secondTouchTick,firstTouchGapM,firstTouchBallSpeedMps,betweenFirstTouchesPeakGapM,earlyMinGapM:Math.min(...earlyGaps),lateMinGapM:sortedGaps[0],lateP10GapM:sortedGaps[29],lateMedianGapM:sortedGaps[149],lateBodyContactTicks,lateGapBelow45cmTicks:lateGaps.filter(g=>g<.45).length,lateStarts,lateTouches:touchTicks.length,lateApplied,lateSolver,lateControlledTicks:lateControlled,lateMaxLooseRunTicks:maxLooseRun,lateMeanPlayerSpeedMps:lateSpeed/300,lateMeanGapM:lateGap/300,latePeakGapM:latePeakGap,latePeakBallSpeedMps:latePeak,lateBallPathM:latePath,lateMeanTouchGapS:touchTicks.length>1?(touchTicks.at(-1)-touchTicks[0])/(60*(touchTicks.length-1)):null,lateMeanTouchDistanceM:mean(touchDistances),lateMeanAdditionalImpulseNs:mean(appliedMagnitudes),lateMeanSolverForceEstimateNs:mean(solverForceEstimates),lateMeanSolverManifoldOnlyNs:mean(solverManifoldOnly),lateSolverManifoldOnlyCount:solverManifoldOnly.length,lateMeanForwardSpeedChangeMps:mean(forwardSpeedChanges),latePositiveForwardSpeedChanges:forwardSpeedChanges.filter(v=>v>0).length});
  }finally{lab.dispose();}
 }
 for(const phase of ['control','moderate','sprint']){
  const cases=results.filter(r=>r.phase===phase);
  assert.equal(cases.length,6);
  console.log('ME-02 U-05i sustained '+phase+' '+JSON.stringify(cases));
 }
 assert.equal(results.length,18);
 // Realism is reported separately from functional acceptance: these are
 // provisional owner-review targets, not a reason to hide measured failures
 // or skip browser/replay evidence on an otherwise working candidate.
 const goals={control:{speed:[8/3.6,12/3.6],touches:[7,12],earlyMax:3},moderate:{speed:[12/3.6,17/3.6],touches:[4,7],earlyMax:3},sprint:{speed:[19/3.6,24/3.6],touches:[3,5],earlyMax:3}};
 const realism=results.map(r=>{
  const g=goals[r.phase],within=(n,range)=>n>=range[0]&&n<=range[1];
  return {phase:r.phase,side:r.shotSide,variantIndex:r.variantIndex,speedMps:r.lateMeanPlayerSpeedMps,touches:r.lateTouches,earlyTouches:r.earlyTouches,gapM:r.lateMeanGapM,peakGapM:r.latePeakGapM,controlTicks:r.lateControlledTicks,checks:{pace:within(r.lateMeanPlayerSpeedMps,g.speed),cadence:within(r.lateTouches,g.touches),opening:r.earlyTouches<=g.earlyMax,control:r.lateControlledTicks>=298}};
 });
 console.log('ME-02 U-07 realism acceptance review '+JSON.stringify(realism));
 // Keep the original two acceptance requirements for EVERY case. Report
 // all cases before failing so the next correction targets real evidence.
 assert.deepEqual(failures,[],'Every sustained Carry case requires real touches and observed control');
 // Control continuity was 300/300 in all six Moderate variants before
 // U-06h. Allow two boundary samples, not the 80-tick loose chase.
 assert.deepEqual(results.filter(r=>r.phase==='moderate'&&r.lateControlledTicks<298).map(r=>({shotSide:r.shotSide,variantIndex:r.variantIndex,controlled:r.lateControlledTicks,maxLoose:r.lateMaxLooseRunTicks})),[],'Moderate must restore sustained controlled Carry');
});

 
// U-06d: observe complete rolling cycles on the current shared engine,
// not historical fixed-carry research. All readings are test-only.
test('ME-02 U-06d current Carry ten-second rolling-cycle trace',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),results=[],sprintContactRegressions=[];
 for(const phase of ['control','moderate','sprint'])for(const shotSide of ['home','away'])for(const variantIndex of [0,1,2]){
  const lab=createCurrentActionLab(R,'carry-solo',{shotSide,variantIndex,carryRunwayStart:true,soloCarryLockedPhase:phase,...resolveInlineActionLabOptions('carry-solo')});
  try{
   const id=shotSide+'-10',dir=shotSide==='home'?1:-1;
   const limits=nativeReferenceCarryKinematics(phase);
   const samples=[],cycles=[],touches=[],starts=new Set(),confirmed=new Set(),cycleStages={};
   const contactAudit=createCarryContactEpisodeAudit(shotSide);
   let pre=lab.snapshot(),preSpin=lab.angularVelocity(),cycle=null,previousControl=null,windowSpeed=0,windowGap=0,windowTicks=0,windowTouches=0;
   const rollingEvidence=[];let rollingMoments=0;
   for(let k=1;k<=600;k++){
    const before=pre.observedMovementPlayers.find(p=>p.id===id),f=lab.step(),actor=f.observedMovementPlayers.find(p=>p.id===id);
    contactAudit.observe(f);
    const ball=f.ball.position,v=f.ball.velocity,decision=f.smallSidedMovementDecisions?.find(d=>d.id===id);
    const speed=Math.hypot(actor.vx,actor.vy),gap=Math.hypot(ball.x-actor.x,ball.y-actor.y);
    const ahead=dir*(ball.x-actor.x),ballForward=dir*v.x,control=f.collectiveControl?.playerId===id;
    const start=f.nativePairedFootEvidence?.[id]?.started?.length>0;
    if(start)starts.add(k);
    const stage=decision?.carryCycle?.stage??'other';
    const spin=lab.angularVelocity(),forwardSpinSpeed=dir*spin.y*BALL_RADIUS;
    const forwardSlip=ballForward-forwardSpinSpeed;
    const activeShoeCount=f.nativePairedFootEvidence?.[id]?.active?.length??0;
    assert.ok([spin.x,spin.y,spin.z,forwardSpinSpeed,forwardSlip].every(Number.isFinite));
    cycleStages[stage]=(cycleStages[stage]??0)+1;
    const events=projectPerformedLabActions(f,lab.focus).filter(e=>e.id===id&&e.kind==='carry');
    // Reconstruct the free-space speed request from the recorded target and
    // preceding actor coordinates, under the reference phase limits.
    // This is not a measured internal speed or a claim that every tick
    // used those limits; the actual post-step speed is recorded separately.
    const targetDistance=decision?.target&&before?Math.hypot(decision.target.x-before.x,decision.target.y-before.y):null;
    const requested=decision?.kind==='carry-ball'&&decision.carryPhase===phase&&Number.isFinite(targetDistance)?
     Math.min(limits.maxSpeedMps,Math.sqrt(2*limits.brakingMps2*targetDistance)):null;
    const netForwardDelta=dir*(v.x-pre.ball.velocity.x);
    assert.ok([speed,gap,ahead,ballForward,netForwardDelta].every(Number.isFinite));
    if(k>60){windowSpeed+=speed;windowGap+=gap;windowTicks++;windowTouches+=events.length;}
    if(cycle){cycle.samples++;cycle.playerSpeedSum+=speed;cycle.minPlayerSpeed=Math.min(cycle.minPlayerSpeed,speed);cycle.maxPlayerSpeed=Math.max(cycle.maxPlayerSpeed,speed);cycle.minBallForward=Math.min(cycle.minBallForward,ballForward);cycle.maxGap=Math.max(cycle.maxGap,gap);cycle.minAheadM=Math.min(cycle.minAheadM,ahead);cycle.maxAheadM=Math.max(cycle.maxAheadM,ahead);cycle.freeRollTicks+=(f.nativePairedFootEvidence?.[id]?.active?.length??0)===0?1:0;cycle.separatingTicks+=ballForward-dir*actor.vx>.25?1:0;cycle.closingTicks+=dir*actor.vx-ballForward>.25?1:0;cycle.looseTicks+=control?0:1;if(requested!==null){cycle.requestedSum+=requested;cycle.requestedSamples++;}}
    for(const e of events){
     const key=e.contactStartTick??k;
     assert.ok(starts.has(key)&&!confirmed.has(key),'rolling trace must reconcile to genuine unique shoe START');
     confirmed.add(key);
     const impulse=e.source==='native-solver-contact'?null:f.action?.impulseNs;
     const touch={tick:k,startTick:key,source:e.source??'applied',ballForwardBefore:dir*pre.ball.velocity.x,ballForwardAfter:ballForward,playerSpeed:speed,gap,ahead,netForwardDelta,addedImpulseNs:impulse?Math.hypot(impulse.x,impulse.y,impulse.z):null,rollingSpin:f.action?.tick===k?f.action.nativeCarrySpin??null:null};
     if(touch.rollingSpin){
      const spinEvidence=touch.rollingSpin;
      assert.equal(f.action.nativeShoeContactVerified,true);assert.equal(f.action.actualPhysicsImpulseApplied,true);
      assert.equal(spinEvidence.nativeContactOnly,true);assert.ok(spinEvidence.effectiveLeverArmM<=.5*BALL_RADIUS+1e-10);
      assert.ok(Math.hypot(spinEvidence.torqueImpulseNms.x,spinEvidence.torqueImpulseNms.y)<=.5*BALL_RADIUS*touch.addedImpulseNs+1e-10);
      assert.deepEqual(spin,spinEvidence.realPostAngularVelocity);rollingMoments++;
     }
     touches.push({...touch,forwardSpinSpeedBeforeMps:dir*preSpin.y*BALL_RADIUS,forwardSpinSpeedAfterMps:forwardSpinSpeed,forwardSlipBeforeMps:dir*(pre.ball.velocity.x-preSpin.y*BALL_RADIUS),forwardSlipAfterMps:forwardSlip});
     if(cycle){
      cycles.push({...cycle,endTick:k,intervalS:(k-cycle.startTick)/60,forwardTravelM:dir*(ball.x-cycle.startBallX),meanPlayerSpeed:cycle.playerSpeedSum/cycle.samples,meanReferenceRequest:cycle.requestedSamples?cycle.requestedSum/cycle.requestedSamples:null,forwardGapExcursionM:cycle.maxAheadM-cycle.minAheadM});
     }
     cycle={startTick:k,startBallX:ball.x,samples:0,playerSpeedSum:0,minPlayerSpeed:speed,maxPlayerSpeed:speed,minBallForward:ballForward,maxGap:gap,minAheadM:ahead,maxAheadM:ahead,freeRollTicks:0,separatingTicks:0,closingTicks:0,looseTicks:0,requestedSum:0,requestedSamples:0};
    }
    // Compact 10Hz trace plus every contact and control transition;
    // cycle extrema/means above use all actual 60Hz observations.
    if(k%6===0||start||events.length||previousControl!==control){
     const round=x=>x===null?null:Math.round(x*10000)/10000;
     samples.push([k,round(speed),round(ballForward),round(gap),round(ahead),round(targetDistance),round(requested),control?1:0,decision?.kind??null,decision?.carryPhase??null,start?1:0,events.length,round(netForwardDelta)]);
    }
    // Read every tick of the original ball's forward surface speed and
    // linear/angular mismatch. Slip is kinematic evidence, not attributed
    // friction or proof of a ground contact. No intervention or new trial.
    const q=n=>Math.round(n*10000)/10000;
    rollingEvidence.push([k,stage,q(speed),q(ballForward),q(forwardSpinSpeed),q(forwardSlip),q(ball.z),q(v.z),activeShoeCount,control?1:0,events.length]);
    previousControl=control;pre=f;preSpin=spin;
   }
   assert.equal(rollingEvidence.length,600);
   assert.ok(rollingMoments>0,'current native rolling Carry must exercise the same-contact angular moment');
   console.log('ME-02 U-26 actual rolling evidence '+JSON.stringify({phase,shotSide,variantIndex,columns:['tick','stage','playerSpeedMps','ballForwardMps','forwardSpinSurfaceMps','forwardSlipMps','ballCentreZ','ballVerticalMps','activeShoes','controlled','confirmedTouches'],rows:rollingEvidence}));
   assert.equal(pre.soloCarryMeasurements.effectiveCarryTouches,confirmed.size);
   assert.equal(pre.collectiveEffectiveCarryTouches,confirmed.size);
   assert.equal(windowTicks,540);
   const contactReport=contactAudit.report();assert.equal(contactReport.ticks,600);
   console.log('ME-02 U-06f locked contact episodes '+JSON.stringify({phase,shotSide,variantIndex,...contactReport}));
   if(phase==='sprint'&&(contactReport.maxActorContactTicks>2||contactReport.postStartForceTicks>0))
    sprintContactRegressions.push({shotSide,variantIndex,maxActorContactTicks:contactReport.maxActorContactTicks,postStartForceTicks:contactReport.postStartForceTicks});
   results.push({phase,shotSide,variantIndex,ticks:600,windowMeanSpeedMps:windowSpeed/windowTicks,windowMeanGapM:windowGap/windowTicks,windowTouches,finalBallX:pre.ball.position.x,completedCycles:cycles.length,cycleStages});
   console.log('ME-02 U-06d rolling cycles '+JSON.stringify({phase,shotSide,variantIndex,touches,cycles,sampleColumns:['tick','playerSpeedMps','ballForwardMps','gapM','aheadM','recordedTargetDistanceM','referenceFreeSpeedRequestMps','controlled','decision','phase','shoeStart','confirmedTouches','netBallForwardDeltaMps'],samples}));
  }finally{lab.dispose();}
 }
 assert.equal(results.length,18);
 console.log('ME-02 U-06d ten-second summary '+JSON.stringify(results));
 assert.deepEqual(sprintContactRegressions,[],'U-06g fixed Sprint contact evidence must not regress');
});

test('ME-02 U-06f episode audit separates duration, ongoing force and applied carry',()=>{
 const audit=createCarryContactEpisodeAudit('home');
 const row=(active,force)=>({nativeForceEventCount:force?1:0,totalReportedForceMagnitudeN:force?6:0,solverContacts:active?1:0});
 for(let k=1;k<=5;k++){
  const active=k<4?['left']:k===4?['right']:[];
  audit.observe({physicsTick:k,ball:{position:{x:k*.1}},soloCarryPhase:{phase:'sprint'},nativePairedFootEvidence:{'home-10':{active,started:k===1?['left']:k===4?['right']:[]}},soloNativeFeet:{dynamics:{tick:k,worldStepBallVelocityDeltaMps:{x:.1},feet:{left:row(k<4,k<3),right:row(k===4,k===4)}}},action:k===1?{tick:k,playerId:'home-10',action:'carry',actualPhysicsImpulseApplied:true}:null});
 }
 const report=audit.report();
 assert.equal(report.shoeEpisodes,2);assert.equal(report.actorEpisodes,1);
 assert.equal(report.maxShoeContactTicks,3);assert.equal(report.maxActorContactTicks,4);
 assert.equal(report.maxConsecutiveForceTicks,2);
 assert.equal(report.postStartForceTicks,2);assert.equal(report.postStartSolverTicks,3);
 assert.ok(Math.abs(report.postStartForceEstimateNs-.2)<1e-12);
 assert.equal(report.episodes[0].appliedCarryTicks,1);
});

// Read-only breakdown for the actual native trace; distinguish lack of
// reachable strike, lack of START and rejection of an actual START.
function carryContactDiagnostic(){
 return {samples:0,strikeReadyTicks:0,bodyRecoveryTicks:0,alignedTicks:0,shoeStartTicks:0,
  exclusiveStartTicks:0,exclusiveWithoutImpulse:0,recoveryApproachTicks:0,reasons:{},brakeContacts:[],peakBrake:null};
}
function observeCarryContactDiagnostic(out,frame,prior,actor,priorActor,intent){
 const d=frame.smallSidedMovementDecisions?.find(x=>x.id===actor.id);
 const pair=frame.nativePairedFootEvidence?.[actor.id];
 const started=(pair?.started?.length??0)>0;
 const exclusive=pair?.exclusivePhysicalStart===true;
 const a=frame.action;
 const applied=a?.tick===frame.physicsTick&&a.playerId===actor.id&&a.action==='carry'&&a.actualPhysicsImpulseApplied===true;
 const facing=Math.cos(actor.facingRad)*intent.heading.x+Math.sin(actor.facingRad)*intent.heading.y;
 const audit=frame.physicalRejectionAudit;
 out.samples++;out.strikeReadyTicks+=Number(d?.carryCycle?.strikeReady===true);
 if(d?.carryRecoveryApproach){out.recoveryApproachTicks++;assert.equal(d.kind,'approach-ball');assert.equal(d.carryCycle,undefined);assert.equal(d.carryIntent,undefined);}
 out.bodyRecoveryTicks+=Number(d?.carryCycle?.rearRecovery===true);
 out.alignedTicks+=Number(facing>=Math.SQRT1_2);
 out.shoeStartTicks+=Number(started);out.exclusiveStartTicks+=Number(exclusive);
 if(exclusive&&intent.stop){
  const sample=audit?.carryBrakeContactEvidence??null;
  out.brakeContacts.push({tick:frame.physicsTick,stage:d?.carryCycle?.stage??null,
   strikeReady:d?.carryCycle?.strikeReady===true,applied,
   foot:pair.started[0],player:{x:actor.x,y:actor.y,facingRad:actor.facingRad,vx:actor.vx,vy:actor.vy},
   priorBallVelocity:prior.ball.velocity,sample});
 }
 if(exclusive&&!applied){
  out.exclusiveWithoutImpulse++;
  const reason=typeof audit?.noActionReason==='string'?audit.noActionReason:'reason-unavailable';
  out.reasons[reason]=(out.reasons[reason]??0)+1;
 }
 const previousSpeed=Math.hypot(priorActor.vx,priorActor.vy),speed=Math.hypot(actor.vx,actor.vy);
 const brake=Math.max(0,60*(previousSpeed-speed));
 if(!out.peakBrake||brake>out.peakBrake.mps2){
  const before=prior.smallSidedMovementDecisions?.find(x=>x.id===actor.id);
  out.peakBrake={tick:frame.physicsTick,mps2:brake,beforeSpeed:previousSpeed,speed,
   beforeKind:before?.kind??null,kind:d?.kind??null,stage:d?.carryCycle?.stage??null,
   accepted:!!d?.carryIntent,blockedBy:d?.blockedBy??null,
   gap:Math.hypot(actor.x-frame.ball.position.x,actor.y-frame.ball.position.y),
   shoeStart:started,exclusiveStart:exclusive,
   lowerLegStart:frame.smallSidedNativeBodyGuard?.lowerLegBallStarts?.includes(actor.id)??false,
   lowerLegActive:frame.smallSidedNativeBodyGuard?.lowerLegBallContacts?.includes(actor.id)??false,
   bodyFeedback:frame.smallSidedPhysicalFeedback??null,
   recoveryApproach:d?.carryRecoveryApproach===true};
 }
}
test('#893 real solo LAB accepts per-tick shared Carry intent without replacing Rapier',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const shotSide of ['home','away']){
  const dir=shotSide==='home'?1:-1;
  const opts={shotSide,variantIndex:0,carryRunwayStart:true,bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')};
  const live=createCurrentActionLab(R,'carry-solo',opts),replay=createCurrentActionLab(R,'carry-solo',opts);
  try{
   assert.throws(()=>live.step({phase:'run',heading:{x:dir,y:0},stop:false}));
   assert.equal(live.snapshot().physicsTick,0);
   let observed=0;
   for(let i=0;i<180;i++){
    const intent={phase:i<60?'control':i<120?'moderate':'sprint',heading:{x:dir,y:0},stop:false};
    const f=live.step(intent),g=replay.step(intent);
    assert.deepEqual(f,g,'same Rapier source and intent must replay deterministically');
    assert.equal(f.physicsTick,i+1);
    const d=f.smallSidedMovementDecisions.find(x=>x.id===shotSide+'-10');
    if(d?.carryIntent){
     observed++;
     assert.deepEqual(d.carryIntent,intent);
     assert.equal(d.carryPhase,intent.phase);
     assert.equal(d.originalCanonicalMover,true);
     assert.equal(d.actionConfirmed,false);
    }
    const touch=f.action?.decisionContext?.nativeCarryTouch;
    if(touch?.carryIntent){
     assert.deepEqual(touch.carryIntent,intent);
     assert.equal(touch.genuineRapierShoeStartRequired,true);
    }
    assert.equal(f.officialMatchPossession,false);
   }
   assert.ok(observed>0,'explicit intent reached the common mover');
  }finally{live.dispose();replay.dispose();}
 }
});

test('#893 mirrored real Carry Turn trace keeps native movement/contact provenance',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),results=[];
 // Test-only trace: preserve exact recorded before/after inputs through
 // the first authenticated contact. Matched straight carry distinguishes
 // ordinary release/recapture timing from a directional shoe approach.
 const firstApproachRow=(frame,previous,id,heading)=>{
  const p=frame.observedMovementPlayers.find(p=>p.id===id);
  const q=previous.observedMovementPlayers.find(p=>p.id===id);
  const body=v=>({x:v.x,y:v.y,vx:v.vx,vy:v.vy,facingRad:v.facingRad});
  const d=frame.smallSidedMovementDecisions.find(d=>d.id===id);
  const pair=frame.nativePairedFootEvidence?.[id];
  const c=d?.carryCycle;
  return {tick:frame.physicsTick,heading,beforePlayer:body(q),afterPlayer:body(p),
   beforeBall:{position:previous.ball.position,velocity:previous.ball.velocity},
   afterBall:{position:frame.ball.position,velocity:frame.ball.velocity},
   postSolverVelocity:frame.soloNativeFeet?.dynamics?.postStepBallVelocityMps??null,
   kind:d?.kind??null,target:d?.target??null,cycle:c??null,
   shoes:pair?.locomotionTrace??null,starts:pair?.started??[],ends:pair?.ended??[],active:pair?.active??[],
   exclusiveStart:pair?.exclusivePhysicalStart===true,exclusiveFootPosition:pair?.exclusiveFootPosition??null,
   applied:frame.carryMovementObservation.appliedCarryAction,
   impulse:frame.carryMovementObservation.appliedCarryAction?frame.action?.impulseNs??null:null,
   rejection:frame.physicalRejectionAudit?.noActionReason??null};
 };
 for(const shotSide of ['home','away']){
  const dir=shotSide==='home'?1:-1,id=shotSide+'-10';
  const options={shotSide,variantIndex:0,carryRunwayStart:true,bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')};
  const lab=createCurrentActionLab(R,'carry-solo',options);
  try{
   let prior=lab.snapshot(),turnRequests=0,recoveryTicks=0,touches=0,turnTouches=0,peakGap=0,peakLateral=0;
   const origin=prior.ball.position,contactDiagnostic=carryContactDiagnostic();
   const contactRows=[],cycleRows=[],firstTurnApproach=[],firstStraightApproach=[];
   let firstTurnContact=false;
   const turnSamples=[],turnStages=[{ticks:0,appliedTouches:0,peakGapM:0,firstRedirectTick:null},{ticks:0,appliedTouches:0,peakGapM:0,firstRedirectTick:null}];
   for(let i=0;i<420;i++){
    const intent=carryTurnLabIntent(shotSide,i),heading=intent.heading;
    const f=lab.step(intent),p=f.observedMovementPlayers.find(p=>p.id===id);
    const before=prior.observedMovementPlayers.find(p=>p.id===id);
    assert.ok([p.x,p.y,p.vx,p.vy,p.facingRad,f.ball.position.x,f.ball.position.y].every(Number.isFinite));
    assert.ok(Math.hypot(p.x-before.x,p.y-before.y)<=8/60+1e-5,'no player teleport');
    const d=f.smallSidedMovementDecisions.find(d=>d.id===id);
    const prevDecision=prior.smallSidedMovementDecisions?.find(d=>d.id===id);
    const c=d?.carryCycle,pc=prevDecision?.carryCycle;
    const pair=f.nativePairedFootEvidence?.[id];
    const starts=pair?.started??[],active=pair?.active??[];
    const applied=f.carryMovementObservation.appliedCarryAction;
    const stepVelocityDelta=Math.hypot(f.ball.velocity.x-prior.ball.velocity.x,f.ball.velocity.y-prior.ball.velocity.y);
    if(starts.length||applied||stepVelocityDelta>.15){
     contactRows.push({tick:f.physicsTick,stage:c?.stage??null,ready:c?.strikeReady===true,
      priorStage:pc?.stage??null,witness:c?.witnessTick??null,starts,active,
      exclusive:pair?.exclusivePhysicalStart===true,applied,solverTouches:f.carryMovementObservation.solverCarryTouches,
      rejection:f.physicalRejectionAudit?.noActionReason??null,
      gap:Math.hypot(p.x-f.ball.position.x,p.y-f.ball.position.y),
      beforeVelocity:prior.ball.velocity,afterVelocity:f.ball.velocity,
      solverVelocity:f.soloNativeFeet?.dynamics?.postStepBallVelocityMps??null,
      impulse:applied?f.action?.impulseNs??null:null});
    }
    if(c?.stage!==pc?.stage||c?.strikeReady!==pc?.strikeReady||c?.witnessTick!==pc?.witnessTick){
     cycleRows.push({tick:f.physicsTick,from:pc?.stage??null,to:c?.stage??null,
      witness:c?.witnessTick??null,ready:c?.strikeReady===true,
      gap:Math.hypot(p.x-f.ball.position.x,p.y-f.ball.position.y)});
    }
    if(i>=120&&i<300&&!firstTurnContact){
     firstTurnApproach.push(firstApproachRow(f,prior,id,heading));
     firstTurnContact=applied;
    }
    if(i>=120){
     observeCarryContactDiagnostic(contactDiagnostic,f,prior,p,before,intent);
     const stage=turnStages[i<300?0:1],dx=f.ball.position.x-p.x,dy=f.ball.position.y-p.y;
     stage.ticks++;stage.peakGapM=Math.max(stage.peakGapM,Math.hypot(dx,dy));
     if(f.carryMovementObservation.appliedCarryAction)stage.appliedTouches++;
     if(f.carryTurnEpisode?.firstRedirectTick!=null)stage.firstRedirectTick=f.carryTurnEpisode.firstRedirectTick;
     if(i===120||i===300||i%30===29||f.nativePairedFootEvidence?.[id]?.exclusivePhysicalStart){
      const c=d?.carryCycle;
      turnSamples.push({tick:f.physicsTick,heading,player:{x:p.x,y:p.y,vx:p.vx,vy:p.vy,facingRad:p.facingRad},
       ball:{position:f.ball.position,velocity:f.ball.velocity},kind:d?.kind??null,
       target:d?.target??null,cycleStage:c?.stage??null,witnessTick:c?.witnessTick??null,
       turnSide:c?.turnSide??null,turnRecovery:c?.turnRecovery===true,
       turnContactHandoff:c?.turnContactHandoff===true,strikeReady:c?.strikeReady===true,
       aheadM:dx*heading.x+dy*heading.y,lateralM:-dx*heading.y+dy*heading.x,
       bodyAlignment:Math.cos(p.facingRad)*heading.x+Math.sin(p.facingRad)*heading.y,
       exclusiveStart:f.nativePairedFootEvidence?.[id]?.exclusiveFootPosition??null,
       applied:f.carryMovementObservation.appliedCarryAction,
       rejection:f.physicalRejectionAudit?.noActionReason??null});
     }
    }
    if(i>=120&&d?.carryIntent){turnRequests++;assert.deepEqual(d.carryIntent.heading,heading);}
    if(d?.carryCycle?.turnRecovery){recoveryTicks++;assert.equal(d.carryCycle.strikeReady,false);}
    if(d?.carryCycle?.turnContactHandoff){
     assert.equal(d.carryCycle.strikeReady,true);
     assert.notEqual(d.carryCycle.turnRecovery,true);
     assert.notEqual(d.carryCycle.rearRecovery,true);
    }
    const action=f.action?.tick===f.physicsTick?f.action:null;
    if(action?.action==='carry'&&action.decisionContext?.nativeCarryTouch?.carryIntent){
     touches++;if(i>=120)turnTouches++;
     assert.equal(action.nativeShoeContactVerified,true);
     assert.equal(action.actualPhysicsImpulseApplied,true);
     assert.equal(f.nativePairedFootEvidence[id].exclusivePhysicalStart,true);
    }
    peakGap=Math.max(peakGap,Math.hypot(p.x-f.ball.position.x,p.y-f.ball.position.y));
    peakLateral=Math.max(peakLateral,Math.abs(f.ball.position.y-origin.y));
    assert.equal(f.officialMatchPossession,false);
    prior=f;
   }
   const straight=createCurrentActionLab(R,'carry-solo',options);
   const straightStarts=[],straightApplied=[],straightSolver=[];
   try{
    let straightPrior=straight.snapshot(),firstStraightContact=false;
    const straightHeading={x:dir,y:0};
    for(let i=0;i<420;i++){
     const g=straight.step({phase:'control',heading:straightHeading,stop:false});
     if(i>=120&&i<300&&!firstStraightContact){
      firstStraightApproach.push(firstApproachRow(g,straightPrior,id,straightHeading));
      firstStraightContact=g.carryMovementObservation.appliedCarryAction;
     }
     straightPrior=g;
     if(g.nativePairedFootEvidence?.[id]?.started?.length)straightStarts.push(g.physicsTick);
     if(g.carryMovementObservation.appliedCarryAction)straightApplied.push(g.physicsTick);
     if(g.carryMovementObservation.solverCarryTouches)straightSolver.push(g.physicsTick);
    }
   }finally{straight.dispose();}
   const series=ticks=>({ticks,intervals:ticks.slice(1).map((tick,i)=>tick-ticks[i])});
   console.log('ME-893 CONTACT CADENCE '+JSON.stringify({shotSide,
    straight:{starts:series(straightStarts),applied:series(straightApplied),solver:series(straightSolver)},
    turn:{starts:series(contactRows.filter(x=>x.starts.length).map(x=>x.tick)),
     applied:series(contactRows.filter(x=>x.applied).map(x=>x.tick)),
     solver:series(contactRows.filter(x=>x.solverTouches>0).map(x=>x.tick))}}));
   for(const [scenario,rows] of [['turn',firstTurnApproach],['straight',firstStraightApproach]])
    for(const row of rows)console.log('ME-893 FIRST APPROACH '+JSON.stringify({shotSide,scenario,...row}));
   for(const row of contactRows)console.log('ME-893 CONTACT TICK '+JSON.stringify({shotSide,...row}));
   for(const row of cycleRows)console.log('ME-893 CYCLE TRANSITION '+JSON.stringify({shotSide,...row}));
   console.log('ME-893 TURN SUMMARY '+JSON.stringify({shotSide,turnRequests,recoveryTicks,touches,turnTouches,peakGap,peakLateral,contactDiagnostic,turnStages}));
   for(const row of turnSamples)console.log('ME-893 TURN SAMPLE '+JSON.stringify({shotSide,...row}));
   results.push({turnRequests,contactDiagnostic,turnStages});
   const straightIntervals=series(straightStarts).intervals;
   const turnIntervals=series(contactRows.filter(x=>x.starts.length).map(x=>x.tick)).intervals;
   const minStraightInterval=Math.min(...straightIntervals);
   results[results.length-1].cadence={minStraightInterval,minTurnInterval:Math.min(...turnIntervals)};


  }finally{lab.dispose();}
 }
 for(const {turnRequests,contactDiagnostic,turnStages,cadence} of results){
   assert.ok(cadence.minTurnInterval>=cadence.minStraightInterval,'no repeated Turn contact sooner than the matched straight Carry minimum');
   assert.ok(turnRequests>0,'direction requests reached native movement');
   assert.equal(contactDiagnostic.samples,300);
   assert.deepEqual(turnStages.map(s=>s.ticks),[180,120]);
   assert.ok(turnStages.every(s=>s.appliedTouches>0),'both requested turns require an independently verified physical carry action');
   assert.ok(turnStages.every(s=>s.peakGapM<=1.35),'stay inside witnessed recovery envelope');
   assert.ok(turnStages.every(s=>s.firstRedirectTick!==null),'both turns must physically redirect the ball');
   assert.ok(turnStages[0].firstRedirectTick<=240,'retain the previous 120-step first-redirection gate');
   assert.ok(turnStages[0].peakGapM<=.80,'retain the previous first-turn gap gate');
 }

});

// Diagnostic only. Do not equate the 90-degree episode's 45-degree
// classification with evidence of a smaller turn. Measure actual angles,
// contact events and movement without changing the existing quality gates.
test('#893 samples real directional Carry across single angles and extended successive requests',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const shotSide of ['home','away']){
  const dir=shotSide==='home'?1:-1,id=shotSide+'-10';
  for(const degrees of [0,15,-15,45,-45,90,-90,'successive']){
   const lab=createCurrentActionLab(R,'carry-solo',{shotSide,variantIndex:0,
    carryRunwayStart:true,bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')});
   try{
    let prior=lab.snapshot(),summary=null;
    const finish=()=>{if(summary)console.log('ME-893 ANGLE SUMMARY '+JSON.stringify(summary));};
    const horizon=degrees==='successive'?600:420;
    for(let i=0;i<horizon;i++){
     const a=i<120?0:degrees==='successive'?(i<300?90:180):degrees;
     const heading={x:dir*Math.cos(a*Math.PI/180),y:dir*Math.sin(a*Math.PI/180)};
     // Preserve the exact axis inputs of the existing two-turn test.
     if(a===0||a===180){heading.x=a===0?dir:-dir;heading.y=0;}
     if(a===90||a===-90){heading.x=0;heading.y=a===90?dir:-dir;}
     const intent={phase:'control',heading,stop:false};
     if(i===120||degrees==='successive'&&i===300){
      finish();
      summary={shotSide,scenario:degrees,angleDeg:a,requestTick:i+1,
       starts:[],applied:[],solver:[],acceptedTicks:0,peakGapM:0};
     }
     const f=lab.step(intent),p=f.observedMovementPlayers.find(p=>p.id===id);
     const before=prior.observedMovementPlayers.find(p=>p.id===id);
     assert.ok([p.x,p.y,p.vx,p.vy,f.ball.position.x,f.ball.position.y,
      f.ball.velocity.x,f.ball.velocity.y].every(Number.isFinite));
     assert.ok(Math.hypot(p.x-before.x,p.y-before.y)<=8/60+1e-5);
     assert.equal(f.officialMatchPossession,false);
     const pair=f.nativePairedFootEvidence?.[id],o=f.carryMovementObservation;
     const solver=(f.nativeCarryContactEvents??[]).filter(e=>e.id===id&&e.tick===f.physicsTick&&e.kind==='carry');
     if(o.appliedCarryAction){
      assert.equal(pair.exclusivePhysicalStart,true);
      assert.equal(f.action.nativeShoeContactVerified,true);
      assert.equal(f.action.actualPhysicsImpulseApplied,true);
     }
     for(const e of solver){
      assert.equal(e.source,'native-solver-contact');
      assert.equal(e.additionalImpulseApplied,false);
      assert.ok(e.contactStartTick<=e.tick);
     }
     if(summary){
      const error=(x,y)=>Math.hypot(x,y)>.12?
       Math.atan2(heading.x*y-heading.y*x,heading.x*x+heading.y*y)*180/Math.PI:null;
      const sample={shotSide,scenario:degrees,angleDeg:a,tick:f.physicsTick,
       bodyErrorDeg:error(Math.cos(p.facingRad),Math.sin(p.facingRad)),
       playerErrorDeg:error(p.vx,p.vy),ballErrorDeg:error(f.ball.velocity.x,f.ball.velocity.y),
       gapM:o.gapM,ballSpeedMps:o.ballSpeedMps};
      summary.peakGapM=Math.max(summary.peakGapM,o.gapM);
      if(o.accepted)summary.acceptedTicks++;
      if(pair?.started?.length)summary.starts.push(f.physicsTick);
      if(o.appliedCarryAction)summary.applied.push(f.physicsTick);
      // Diagnostic only: compare the first authenticated contact and its
      // immediate physical release for straight and both transverse turns.
      // No extra simulation, readiness condition or cadence assertion.
      const firstContact=summary.applied[0];
      if([0,90,-90].includes(degrees)&&firstContact!=null&&f.physicsTick-firstContact<=42){
       const body=q=>({x:q.x,y:q.y,vx:q.vx,vy:q.vy,facingRad:q.facingRad});
       const decision=f.smallSidedMovementDecisions.find(d=>d.id===id);
       const priorDecision=prior.smallSidedMovementDecisions?.find(d=>d.id===id);
       console.log('ME-893 RELEASE APPROACH '+JSON.stringify({shotSide,scenario:degrees,
        tick:f.physicsTick,firstContact,heading,beforePlayer:body(before),afterPlayer:body(p),
        beforeBall:{position:prior.ball.position,velocity:prior.ball.velocity},
        afterBall:{position:f.ball.position,velocity:f.ball.velocity},
        postSolverVelocity:f.soloNativeFeet?.dynamics?.postStepBallVelocityMps??null,
        priorCycle:priorDecision?.carryCycle??null,cycle:decision?.carryCycle??null,
        target:decision?.target??null,starts:pair?.started??[],ends:pair?.ended??[],active:pair?.active??[],
        exclusiveStart:pair?.exclusivePhysicalStart===true,exclusiveFootPosition:pair?.exclusiveFootPosition??null,
        applied:o.appliedCarryAction,impulse:o.appliedCarryAction?f.action?.impulseNs??null:null,
        rejection:f.physicalRejectionAudit?.noActionReason??null}));
      }
      if(solver.length)summary.solver.push(...solver.map(e=>({tick:e.tick,start:e.contactStartTick})));
      if(pair?.started?.length||o.appliedCarryAction||solver.length)
       console.log('ME-893 ANGLE CONTACT '+JSON.stringify({...sample,
        priorBallErrorDeg:error(prior.ball.velocity.x,prior.ball.velocity.y),
        exclusive:pair?.exclusivePhysicalStart===true,applied:o.appliedCarryAction,
        impulse:o.appliedCarryAction?f.action.impulseNs:null,
        solver:solver.length,rejection:f.physicalRejectionAudit?.noActionReason??null}));
      if(i===120||i===300||(i+1-summary.requestTick)%30===0||i===horizon-1)
       console.log('ME-893 ANGLE SAMPLE '+JSON.stringify(sample));
     }
     prior=f;
    }
    finish();
   }finally{lab.dispose();}
  }
 }
});

test('#893 a real reversal brakes both bodies before the first opposite Carry push',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const shotSide of ['home','away']){
  const dir=shotSide==='home'?1:-1,id=shotSide+'-10';
  const lab=createCurrentActionLab(R,'carry-solo',{shotSide,variantIndex:0,carryRunwayStart:true,bodyRelativeCarryStance:true,
   ...resolveInlineActionLabOptions('carry-solo')});
  try{
   let stopped=null,restart=null,brakeTicks=0;
   for(let i=0;i<900;i++){
    const heading={x:i<180?dir:-dir,y:0},intent={phase:'moderate',heading,stop:false};
    const f=lab.step(intent);
    const p=f.observedMovementPlayers.find(p=>p.id===id);
    const d=f.smallSidedMovementDecisions.find(x=>x.id===id);
    if(i<180)continue;
    if(d?.carryIntent?.stop)brakeTicks++;
    if(stopped===null&&Math.hypot(p.vx,p.vy)<=.12&&Math.hypot(f.ball.velocity.x,f.ball.velocity.y)<=.12&&
       Math.hypot(p.x-f.ball.position.x,p.y-f.ball.position.y)<=.85)stopped=f.physicsTick;
    const action=f.action?.tick===f.physicsTick?f.action:null;
    if(action?.action==='carry'&&action.decisionContext?.nativeCarryTouch?.carryIntent?.stop===false&&
       action.decisionContext.nativeCarryTouch.carryIntent.heading.x===-dir){
     assert.ok(stopped!==null&&stopped<f.physicsTick,'no reverse push before observed joint rest');
     assert.equal(action.nativeShoeContactVerified,true);assert.equal(action.actualPhysicsImpulseApplied,true);
     assert.equal(f.nativePairedFootEvidence[id].exclusivePhysicalStart,true);
     restart??=f.physicsTick;
    }
    assert.equal(f.officialMatchPossession,false);
   }
   console.log('ME-893 DIRECTIONAL REVERSAL '+JSON.stringify({shotSide,brakeTicks,stopped,restart}));
   assert.ok(brakeTicks>0&&stopped!==null&&restart!==null,'real brake then opposite Carry restart');
  }finally{lab.dispose();}
 }
});
test('#893 Change pace requests five stages without creating a contact or a measured phase',()=>{
 assert.deepEqual(CARRY_PACE_LAB_STAGES,['control','moderate','sprint','moderate','control']);
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,id=side+'-10';
  for(let i=0;i<5;i++){
   for(const tick of [i*180,i*180+179]){
    const intent=carryPaceLabIntent(side,tick);
    assert.deepEqual(intent,{phase:CARRY_PACE_LAB_STAGES[i],heading:{x:dir,y:0},stop:false});
   }
  }
  assert.equal(carryPaceLabIntent(side,1200).phase,'control');
  const requested=carryPaceLabIntent(side,360);
  const actor={id,x:0,y:0,vx:dir,vy:0};
  const ball={position:{x:dir*.5,y:0},velocity:{x:dir*2,y:0}};
  const data={tick:361,requested,actor,ball};
  const absent=observeExplicitCarryMovement(data);
  assert.equal(absent.accepted,false);assert.equal(absent.appliedPhase,null);
  assert.equal(absent.playerSpeedMps,1);assert.equal(absent.ballSpeedMps,2);
  assert.equal(absent.appliedCarryAction,false);
  const decision={id,tick:361,kind:'carry-ball',carryIntent:requested,carryPhase:'sprint',
   originalCanonicalMover:true,readOnly:true,carryCycle:{stage:'roll',witnessTick:330}};
  const observed=observeExplicitCarryMovement({...data,decision,priorActor:{vx:dir*2,vy:0},priorBallVelocity:{x:dir,y:0}});
  assert.equal(observed.accepted,true);assert.equal(observed.appliedPhase,'sprint');
  assert.equal(observed.playerSpeedMps,1,'requested sprint is not measured sprint speed');
  assert.equal(observed.playerSpeedChangeMps,-1);
  assert.equal(observed.ballSpeedChangeMps,1);
  assert.equal(observed.witnessTick,330);assert.equal(observed.executedPhase,null);
  assert.equal(observed.officialPossession,false);
  assert.equal(observeExplicitCarryMovement({...data,decision:{...decision,tick:360}}).accepted,false);
 }
 assert.throws(()=>carryPaceLabIntent('none',0));
 assert.throws(()=>carryPaceLabIntent('home',-1));
});

test('#893 real Change pace five-stage mirrored observations preserve provenance',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const shotSide of ['home','away']){
  const id=shotSide+'-10',opts={shotSide,variantIndex:0,carryRunwayStart:true,bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')};
  const lab=createCurrentActionLab(R,'carry-solo',opts);
  try{
   const stages=CARRY_PACE_LAB_STAGES.map(phase=>({phase,requestedTicks:0,acceptedTicks:0,appliedTouches:0,
    solverTouches:0,missingCycleTicks:0,overspeedTicks:0,firstWitnessTick:null,lastWitnessTick:null,peakPlayerMps:0,peakBallMps:0,peakGapM:0,playerSpeedSum:0,ballSpeedSum:0,
    peakAccelerationMps2:0,peakDecelerationMps2:0}));
   let previous=lab.snapshot(),playerPath=0,ballPath=0,effectiveTouches=0;
   for(let i=0;i<900;i++){
    const intent=carryMovementLabIntent('change-pace',shotSide,i),stage=stages[Math.floor(i/180)];
    const frame=lab.step(intent),o=frame.carryMovementObservation;
    assert.equal(o.tick,i+1);assert.equal(o.actorId,id);assert.deepEqual(o.requested,intent);
    assert.equal(o.officialPossession,false);
    const p=frame.observedMovementPlayers.find(x=>x.id===id),q=previous.observedMovementPlayers.find(x=>x.id===id);
    assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<=8/60+1e-5);
    assert.equal(o.playerSpeedMps,Math.hypot(p.vx,p.vy));
    assert.equal(o.ballSpeedMps,Math.hypot(frame.ball.velocity.x,frame.ball.velocity.y));
    assert.equal(o.gapM,Math.hypot(p.x-frame.ball.position.x,p.y-frame.ball.position.y));
    playerPath+=Math.hypot(p.x-q.x,p.y-q.y);
    ballPath+=Math.hypot(frame.ball.position.x-previous.ball.position.x,frame.ball.position.y-previous.ball.position.y);
    effectiveTouches+=Number(o.appliedCarryAction||o.solverCarryTouches>0);
    const m=frame.carryMovementMeasurements;
    assert.equal(m.samples,i+1);assert.equal(m.lastTick,i+1);
    assert.ok(Math.abs(m.playerPathM-playerPath)<1e-8);
    assert.ok(Math.abs(m.ballPathM-ballPath)<1e-8);
    assert.equal(m.effectiveTouches,effectiveTouches);assert.equal(m.officialPossession,false);
    stage.requestedTicks++;stage.acceptedTicks+=Number(o.accepted);
    if(o.accepted)assert.equal(o.appliedPhase,stage.phase);
    else assert.equal(o.appliedPhase,null);
    if(o.appliedCarryAction){
     assert.equal(frame.action.nativeShoeContactVerified,true);
     assert.equal(frame.nativePairedFootEvidence[id].exclusivePhysicalStart,true);
     stage.appliedTouches++;
    }
    stage.solverTouches+=o.solverCarryTouches;
    const cycle=frame.smallSidedMovementDecisions.find(d=>d.id===id)?.carryCycle;
    stage.missingCycleTicks+=Number(!cycle);
    stage.overspeedTicks+=Number(o.ballSpeedMps>7.2);
    if(cycle?.witnessTick!=null){stage.firstWitnessTick??=cycle.witnessTick;stage.lastWitnessTick=cycle.witnessTick;}
    stage.peakPlayerMps=Math.max(stage.peakPlayerMps,o.playerSpeedMps);
    stage.peakBallMps=Math.max(stage.peakBallMps,o.ballSpeedMps);
    stage.peakGapM=Math.max(stage.peakGapM,o.gapM);
    stage.playerSpeedSum+=o.playerSpeedMps;stage.ballSpeedSum+=o.ballSpeedMps;
    stage.peakAccelerationMps2=Math.max(stage.peakAccelerationMps2,60*Math.max(0,o.playerSpeedChangeMps??0));
    stage.peakDecelerationMps2=Math.max(stage.peakDecelerationMps2,60*Math.max(0,-(o.playerSpeedChangeMps??0)));
    previous=frame;
   }
   // Lock the measured five-stage solo baseline, not a demanded speed.
   // Inertia across stage boundaries is retained; no speed reset or
   // prescribed touch count/timing is required.
   for(const stage of stages){
    assert.equal(stage.requestedTicks,180);
    assert.equal(stage.acceptedTicks,180,'same explicit request stays active throughout the stage');
    assert.ok(stage.appliedTouches>0,'every stage needs a real authorized shoe impulse');
    const config=nativeReferenceCarryKinematics(stage.phase);
    assert.ok(stage.peakAccelerationMps2<=config.accelerationMps2+1e-6);
    assert.ok(stage.peakDecelerationMps2<=config.brakingMps2+1e-6);
    assert.ok(stage.peakGapM<=1.35,'within the observed recovery envelope, not proof of possession');
   }
   for(const key of ['playerSpeedSum','ballSpeedSum']){
    assert.ok(stages[0][key]<stages[1][key]&&stages[1][key]<stages[2][key],
     'actual average speed rises during acceleration stages');
    assert.ok(stages[2][key]>stages[3][key]&&stages[3][key]>stages[4][key],
     'actual average speed falls during deceleration stages');
   }
   console.log('ME-893 PACE OBSERVATION '+JSON.stringify({shotSide,stages:stages.map(({playerSpeedSum,ballSpeedSum,...stage})=>({...stage,meanPlayerMps:playerSpeedSum/180,meanBallMps:ballSpeedSum/180}))}));
   // P1 native evidence: every measured phase retained the rolling cycle
   // and the authenticated witness across all four request boundaries.
   for(const stage of stages){
    assert.equal(stage.missingCycleTicks,0,'P1 continuous Carry regression');
    assert.equal(stage.overspeedTicks,0,'P1 measured pace exceeded existing witnessed speed eligibility');
    assert.ok(stage.firstWitnessTick!==null&&stage.lastWitnessTick!==null,'phase requires an observed contact witness');
   }
   for(let i=1;i<stages.length;i++)
    assert.equal(stages[i].firstWitnessTick,stages[i-1].lastWitnessTick,'P1 witness continuity at pace boundary');
  }finally{lab.dispose();}
 }
});

test('#893 Brake requests a stop without scheduling an impulse',()=>{
 assert.equal(CARRY_BRAKE_REQUEST_TICK,180);
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1;
  for(const tick of [0,179,180,181,539,1000]){
   assert.deepEqual(carryBrakeLabIntent(side,tick),
    {phase:'moderate',heading:{x:dir,y:0},stop:tick>=180});
  }
 }
 assert.throws(()=>carryBrakeLabIntent('none',0));
 assert.throws(()=>carryBrakeLabIntent('home',-1));
});

test('#893 real Brake trace separates player stop, rolling ball and recovery',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const shotSide of ['home','away']){
  const id=shotSide+'-10',opts={shotSide,variantIndex:0,carryRunwayStart:true,bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')};
  const lab=createCurrentActionLab(R,'carry-solo',opts);
  try{
   let previous=lab.snapshot(),beforeStop=null,final=null;
   let runAccepted=0,stopAccepted=0,brakeImpulses=0,solverTouches=0,escapeTicks=0,recoveryTicks=0;
   let soleEntrySamples=0;
   let peakRunPlayerMps=0,peakRunBallMps=0,peakStopGapM=0,peakPlayerDecelerationMps2=0;
   let jointRestTicks=0,longestJointRestTicks=0,runnerOnlyRestTicks=0;
   let firstJointRestTick=null,firstBrakeImpulseTick=null,firstRecoveryTick=null,stopPlayerPathM=0,stopBallPathM=0,peakLateralDisplacementM=0,peakShoeBodyGapM=0;
   const contactDiagnostic=carryContactDiagnostic(),brakeSamples=[];
   let priorBrakeKind=null,priorBrakeRecovery=null,priorEscaped=false,peakEscapeSample=null;
   let firstStrikeReadyTick=null,firstSideClearanceTick=null,firstReceivingQuarterTick=null;
   // Read-only visual-realism measurements; never used to authorize a
   // strike, alter a trajectory or count a recovery as a controlled stop.
   const beforeContact={ticks:0,backwardFacingTicks:0,sidewaysFacingTicks:0,
    peakFacingTravelErrorRad:0,playerPathM:0,ballPathM:0,firstAheadOfBallTick:null};
   const afterContact={playerPathM:0,ballPathM:0,peakGapM:0};
   for(let i=0;i<540;i++){
    const intent=carryBrakeLabIntent(shotSide,i),frame=lab.step(intent),o=frame.carryMovementObservation;
    const p=frame.observedMovementPlayers.find(x=>x.id===id),q=previous.observedMovementPlayers.find(x=>x.id===id);
    assert.equal(o.tick,i+1);assert.deepEqual(o.requested,intent);assert.equal(o.actorId,id);
    assert.equal(o.officialPossession,false);
    assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<=8/60+1e-5,'no player teleport');
    assert.equal(o.playerSpeedMps,Math.hypot(p.vx,p.vy));
    assert.equal(o.ballSpeedMps,Math.hypot(frame.ball.velocity.x,frame.ball.velocity.y));
    assert.equal(o.gapM,Math.hypot(p.x-frame.ball.position.x,p.y-frame.ball.position.y));
    const entry=frame.smallSidedMovementDecisions?.find(d=>d.id===id)?.soleBrakeEntry;
    if(entry){
     soleEntrySamples++;assert.equal(i,CARRY_BRAKE_REQUEST_TICK);assert.equal(entry.tick,previous.physicsTick);
     assert.equal(entry.dispatched,false);
     if(entry.proposalAvailable){
      const trace=previous.nativePairedFootEvidence[id].locomotionTrace;
      assert.deepEqual(entry.shoePosition,trace.after[entry.selectedFoot]);
      assert.equal(entry.actorId,id);
      assert.ok(Math.abs(entry.ballSpeedMps-(previous.ball.velocity.x*intent.heading.x+previous.ball.velocity.y*intent.heading.y))<1e-9);
      assert.ok(Number.isFinite(entry.shoe.shoeSpeedMps)&&Number.isFinite(entry.body.distanceM));
     }else assert.ok(typeof entry.reason==='string'&&entry.reason.length>0);
     console.log('ME-893 LIVE SOLE ENTRY '+JSON.stringify({shotSide,entry}));
    }
    if(!intent.stop){
     runAccepted+=Number(o.accepted);
     peakRunPlayerMps=Math.max(peakRunPlayerMps,o.playerSpeedMps);
     peakRunBallMps=Math.max(peakRunBallMps,o.ballSpeedMps);
     beforeStop=o;
    }else{
     observeCarryContactDiagnostic(contactDiagnostic,frame,previous,p,q,intent);
     const playerStepM=Math.hypot(p.x-q.x,p.y-q.y);
     const ballStepM=Math.hypot(frame.ball.position.x-previous.ball.position.x,frame.ball.position.y-previous.ball.position.y);
     stopPlayerPathM+=playerStepM;
     stopBallPathM+=ballStepM;
     if(firstBrakeImpulseTick===null){
      beforeContact.ticks++;
      beforeContact.playerPathM+=playerStepM;
      beforeContact.ballPathM+=ballStepM;
      // Use observed body travel, not the desired heading or waypoint.
      if(o.playerSpeedMps>.12){
       const cosine=Math.max(-1,Math.min(1,(p.vx*Math.cos(p.facingRad)+p.vy*Math.sin(p.facingRad))/o.playerSpeedMps));
       const angle=Math.acos(cosine);
       beforeContact.peakFacingTravelErrorRad=Math.max(beforeContact.peakFacingTravelErrorRad,angle);
       beforeContact.backwardFacingTicks+=Number(cosine<0);
       beforeContact.sidewaysFacingTicks+=Number(cosine>=0&&cosine<Math.SQRT1_2);
      }
      const dx=p.x-frame.ball.position.x,dy=p.y-frame.ball.position.y;
      if(beforeContact.firstAheadOfBallTick===null&&dx*intent.heading.x+dy*intent.heading.y>0)
       beforeContact.firstAheadOfBallTick=frame.physicsTick;
     }else{
      afterContact.playerPathM+=playerStepM;
      afterContact.ballPathM+=ballStepM;
      afterContact.peakGapM=Math.max(afterContact.peakGapM,o.gapM);
     }
     peakLateralDisplacementM=Math.max(peakLateralDisplacementM,Math.abs(p.y));
     const shoeTrace=frame.nativePairedFootEvidence?.[id]?.locomotionTrace;
     for(const foot of ['left','right'])if(shoeTrace?.after?.[foot]){
      const shoe=shoeTrace.after[foot];
      peakShoeBodyGapM=Math.max(peakShoeBodyGapM,Math.hypot(shoe.x-p.x,shoe.y-p.y));
     }
     stopAccepted+=Number(o.accepted);
     const d=frame.smallSidedMovementDecisions.find(d=>d.id===id);
     const cycle=d?.carryCycle;
     const dx=frame.ball.position.x-p.x,dy=frame.ball.position.y-p.y;
     const bearing=cycle?.turnBearing;
     if(cycle?.strikeReady&&firstStrikeReadyTick===null)firstStrikeReadyTick=frame.physicsTick;
     if(bearing&&cycle?.brakeAnticipation){
      const along=dx*bearing.x+dy*bearing.y,lateral=-dx*bearing.y+dy*bearing.x;
      if(firstSideClearanceTick===null&&-cycle.turnSide*lateral>=.35)firstSideClearanceTick=frame.physicsTick;
      if(firstReceivingQuarterTick===null&&along>=.22)firstReceivingQuarterTick=frame.physicsTick;
     }
     const separating=o.gapM>1e-8?(dx*(frame.ball.velocity.x-p.vx)+dy*(frame.ball.velocity.y-p.vy))/o.gapM:0;
     const sample={tick:frame.physicsTick,kind:d?.kind??null,stage:cycle?.stage??null,
      target:d?.target??null,player:{x:p.x,y:p.y,vx:p.vx,vy:p.vy,facingRad:p.facingRad},
      ball:{position:frame.ball.position,velocity:frame.ball.velocity},
      gapM:o.gapM,separatingMps:separating,requestedSpeedMps:cycle?.requestedSpeedMps??null,
      brakeRecovery:cycle?.brakeRecovery===true,recoveryApproach:d?.carryRecoveryApproach===true,
      strikeReady:cycle?.strikeReady===true,applied:o.appliedCarryAction,
      ...(cycle?.strikeReady?{actualShoes:frame.nativePairedFootEvidence?.[id]?.locomotionTrace??null,
       preStepBall:previous.ball,postSolverVelocity:frame.soloNativeFeet?.dynamics?.postStepBallVelocityMps??null,
       starts:frame.nativePairedFootEvidence?.[id]?.started??[]}: {})};
     if(i===CARRY_BRAKE_REQUEST_TICK||i%15===0||sample.kind!==priorBrakeKind||
        sample.brakeRecovery!==priorBrakeRecovery||(o.gapM>.85)!==priorEscaped||sample.applied||sample.strikeReady)
      brakeSamples.push(sample);
     priorBrakeKind=sample.kind;priorBrakeRecovery=sample.brakeRecovery;priorEscaped=o.gapM>.85;
     if(sample.brakeRecovery&&firstRecoveryTick===null)firstRecoveryTick=frame.physicsTick;
     if(o.gapM>peakStopGapM)peakEscapeSample=sample;
     peakStopGapM=Math.max(peakStopGapM,o.gapM);
     peakPlayerDecelerationMps2=Math.max(peakPlayerDecelerationMps2,60*Math.max(0,-(o.playerSpeedChangeMps??0)));
     escapeTicks+=Number(o.gapM>.85);
     recoveryTicks+=Number(o.accepted&&o.cycleStage==='intercept');
     solverTouches+=o.solverCarryTouches;
     if(o.appliedCarryAction&&frame.action.decisionContext?.nativeCarryTouch?.carryIntent?.stop===true){
      assert.equal(frame.action.nativeShoeContactVerified,true);
      assert.equal(frame.nativePairedFootEvidence[id].exclusivePhysicalStart,true);
      const sample=frame.physicalRejectionAudit?.carryBrakeContactEvidence;
      assert.ok(sample,'original post-solver/pre-impulse physical sample required');
      assert.equal(sample.reason,null);
      assert.equal(sample.playerId,id);
      const speedBefore=Math.hypot(sample.ballVelocity.x,sample.ballVelocity.y);
      assert.ok(o.ballSpeedMps<speedBefore,'real braking action reduces measured ball speed');
      assert.ok(frame.ball.velocity.x*sample.ballVelocity.x+frame.ball.velocity.y*sample.ballVelocity.y>=-1e-7,
       'braking action does not reverse the real rolling ball');
      console.log('ME-893 BRAKE CONTACT SPIN '+JSON.stringify({shotSide,tick:frame.physicsTick,spin:frame.action.nativeCarrySpin??null}));
      brakeImpulses++;
      if(firstBrakeImpulseTick===null)firstBrakeImpulseTick=frame.physicsTick;
     }
     // Diagnostic only: a runner at rest is not proof of ball retention.
     // Use the existing brake reach/speed bounds, not a new possession rule.
     const runnerRest=o.playerSpeedMps<=.12,ballRest=o.ballSpeedMps<=.12;
     const jointRest=runnerRest&&ballRest&&o.gapM<=.85;
     runnerOnlyRestTicks+=Number(runnerRest&&!jointRest);
     jointRestTicks=jointRest?jointRestTicks+1:0;
     if(jointRestTicks===30&&firstJointRestTick===null)firstJointRestTick=frame.physicsTick-29;
     longestJointRestTicks=Math.max(longestJointRestTicks,jointRestTicks);
     final=o;
    }
    previous=frame;
   }
   assert.ok(runAccepted>0,'run intent reached canonical mover');
   assert.ok(stopAccepted>0,'stop intent reached canonical mover');
   assert.ok(beforeStop&&final&&final.requested.stop);
   assert.equal(contactDiagnostic.samples,360);
   assert.ok(Math.abs(beforeContact.playerPathM+afterContact.playerPathM-stopPlayerPathM)<1e-8);
   assert.ok(Math.abs(beforeContact.ballPathM+afterContact.ballPathM-stopBallPathM)<1e-8);
   assert.ok(beforeContact.backwardFacingTicks+beforeContact.sidewaysFacingTicks<=beforeContact.ticks);
   console.log('ME-893 BRAKE OBSERVATION '+JSON.stringify({shotSide,runAccepted,stopAccepted,brakeImpulses,solverTouches,contactDiagnostic,
    escapeTicks,recoveryTicks,peakRunPlayerMps,peakRunBallMps,peakStopGapM,peakPlayerDecelerationMps2,
    longestJointRestTicks,runnerOnlyRestTicks,firstJointRestTick,firstBrakeImpulseTick,firstRecoveryTick,firstStrikeReadyTick,firstSideClearanceTick,firstReceivingQuarterTick,stopPlayerPathM,stopBallPathM,peakLateralDisplacementM,peakShoeBodyGapM,peakEscapeSample,brakeSamples,
    beforeContact,afterContact,beforeStop:{playerMps:beforeStop.playerSpeedMps,ballMps:beforeStop.ballSpeedMps,gapM:beforeStop.gapM},
    final:{playerMps:final.playerSpeedMps,ballMps:final.ballSpeedMps,gapM:final.gapM}}));
   // Regression envelope from the real HOME/AWAY successful replay.
   // A stationary runner alone is insufficient; require the independent
   // physical braking action and a sustained joint rest within reach.
   assert.equal(soleEntrySamples,1,'exactly one real prior-step sole entry sample');
   assert.ok(brakeImpulses>0,'at least one verified physical braking impulse');
   assert.ok(final.playerSpeedMps<=.12&&final.ballSpeedMps<=.12);
   assert.ok(final.gapM<=.85,'stationary ball remains physically reachable');
   assert.ok(jointRestTicks>=90,'preserve at least 1.5s of sustained reachable joint rest');
   // The current real mirrored replay peaks at 1.164m, spends 63 ticks
   // outside .85m and ends at .411m. Freeze a conservative regression
   // envelope, not a possession claim or universal football rule.
   assert.ok(peakStopGapM<=1.20,'do not regress to the original 1.93m escape');
   assert.ok(escapeTicks<=70,'bound the measured transient loss of reach');
   assert.ok(final.gapM<=.50,'retain the measured reachable final stop');
   assert.equal(brakeImpulses,1,'controlled reference Brake requires one effective braking touch');
   assert.equal(contactDiagnostic.exclusiveWithoutImpulse,0,'no failed exclusive brake strike in this replay');
   assert.ok(peakPlayerDecelerationMps2<=nativeReferenceCarryKinematics('moderate').brakingMps2+1e-6);
  }finally{lab.dispose();}
 }
});


test('#893 sole Brake mover opt-in is restricted to current guarded solo Carry',async()=>{
 const {createPlayerMovement}=await import('../src/player-movement.mjs');
 const valid={researchSmallSidedSituation:'carry-solo',researchSmallSidedSide:'home',
  researchCarryRunwayStart:true,researchCollectiveApproaches:true,researchSmallSidedBodyFeedback:true,
  researchNativeSoleBrakeTrial:true};
 assert.doesNotThrow(()=>createPlayerMovement(valid));
 for(const invalid of [
  {...valid,researchNativeSoleBrakeTrial:false},
  {...valid,researchSmallSidedSituation:'dribble-1v1'},
  {...valid,researchCarryRunwayStart:false},
  {...valid,researchCollectiveApproaches:false},
  {...valid,researchSmallSidedBodyFeedback:false},
  {...valid,researchHistoricalCarryMotion:true},
  {...valid,researchSoloCarryLockedPhase:'moderate'},
  {...valid,researchNativeFixedCarry:true,researchSoloCarryLockedPhase:'moderate'},
  {...valid,unrecognizedBrakeOption:true},
  {researchNativeSoleBrakeTrial:true}
 ])assert.throws(()=>createPlayerMovement(invalid),TypeError);
});

test('#893 sole landing budget rejects an unsafe relative stopping distance',async()=>{
 const {nativeSoleBrakeLandingBudget}=await import('../src/native-sole-brake-policy.mjs');
 const unsafe=nativeSoleBrakeLandingBudget({gapM:.411,bodySpeedMps:3.1569,ballSpeedMps:3.0437,
  brakingMps2:4.5,descentTimeS:.07});
 assert.equal(unsafe.allowed,false);
 assert.ok(unsafe.speedLimitMps<3.1569);
 const safe=nativeSoleBrakeLandingBudget({gapM:.43,bodySpeedMps:2.2,ballSpeedMps:2.6,
  brakingMps2:4.5,descentTimeS:.07});
 assert.equal(safe.allowed,true);
 assert.ok(safe.finalGapM>=.30);
 assert.throws(()=>nativeSoleBrakeLandingBudget({gapM:.4,bodySpeedMps:3,ballSpeedMps:3,brakingMps2:0,descentTimeS:.07}),TypeError);
});

test('#893 sole preparation keeps the reachable trailing pad through deceleration',async()=>{
 const {nativeSoleBrakePreparation}=await import('../src/native-sole-brake-policy.mjs');
 const base={gapM:.42,leadM:-.06,relativeMps:-.25,descentTimeS:.07,halfLengthM:.105,
  lateralAligned:true,raised:true,previouslyPreparing:false};
 const result=nativeSoleBrakePreparation(base);
 assert.equal(result.preparing,true);
 assert.equal(result.aligned,true);
 assert.equal(result.projectedTrailingAlignment,true);
 assert.equal(nativeSoleBrakePreparation({...base,gapM:.48}).preparing,false);
 assert.equal(nativeSoleBrakePreparation({...base,gapM:.46}).preparing,false);
 assert.equal(nativeSoleBrakePreparation({...base,gapM:.46,previouslyPreparing:true}).preparing,true);
 assert.equal(nativeSoleBrakePreparation({...base,gapM:.48,previouslyPreparing:true}).preparing,false);
 assert.equal(nativeSoleBrakePreparation({...base,relativeMps:-.6}).projectedTrailingAlignment,false);
 assert.equal(nativeSoleBrakePreparation({...base,lateralAligned:false}).projectedTrailingAlignment,false);
 assert.equal(nativeSoleBrakePreparation({...base,raised:false}).projectedTrailingAlignment,false);
});

test('#893 landing must retain usable sole reach after the body decelerates',async()=>{
 const {nativeSoleBrakeRetentionBudget}=await import('../src/native-sole-brake-policy.mjs');
 const base={gapM:.435,bodySpeedMps:2.5569,ballSpeedMps:2.9382,brakingMps2:4.5,descentTimeS:.07,halfLengthM:.105};
 const escaping=nativeSoleBrakeRetentionBudget(base);
 assert.equal(escaping.allowed,false);
 assert.ok(escaping.responseGapM>escaping.usableReachM);
 const retained=nativeSoleBrakeRetentionBudget({...base,gapM:.43,bodySpeedMps:2.0,ballSpeedMps:1.9});
 assert.equal(retained.allowed,true);
 assert.ok(retained.projectedGapM<=retained.usableReachM);
 assert.equal(nativeSoleBrakeRetentionBudget({...base,gapM:.51}).allowed,false);
 assert.throws(()=>nativeSoleBrakeRetentionBudget({...base,descentTimeS:-1}),TypeError);
});

test('#893 body preparation speed is inside both measured landing constraints',async()=>{
 const {nativeSoleBrakePreparationSpeed,nativeSoleBrakeLandingBudget,nativeSoleBrakeRetentionBudget}=await import('../src/native-sole-brake-policy.mjs');
 const base={gapM:.42,ballSpeedMps:2.5,brakingMps2:4.5,descentTimeS:.07,halfLengthM:.105,maxSpeedMps:4.7};
 const window=nativeSoleBrakePreparationSpeed(base);
 assert.equal(window.feasible,true);
 assert.ok(window.targetMps>=window.lowerMps&&window.targetMps<=window.upperMps);
 assert.equal(nativeSoleBrakeLandingBudget({...base,bodySpeedMps:window.targetMps}).allowed,true);
 assert.equal(nativeSoleBrakeRetentionBudget({...base,bodySpeedMps:window.targetMps}).allowed,true);
 const impossible=nativeSoleBrakePreparationSpeed({...base,gapM:.48,ballSpeedMps:3.0});
 assert.equal(impossible.feasible,false);assert.equal(impossible.targetMps,null);
 assert.throws(()=>nativeSoleBrakePreparationSpeed({...base,maxSpeedMps:0}),TypeError);
});

test('#893 sole approach closes inside the reachable corridor before committing',async()=>{
 const {nativeSoleBrakeApproach}=await import('../src/native-sole-brake-policy.mjs');
 const base={gapM:.45,bodySpeedMps:3.1,ballSpeedMps:2.8,brakingMps2:4.5,
  descentTimeS:.07,halfLengthM:.105,maxSpeedMps:4.7,aligned:true,previouslyCommitted:false};
 const closing=nativeSoleBrakeApproach(base);
 assert.equal(closing.committed,false);
 assert.ok(closing.targetMps>base.ballSpeedMps&&closing.targetMps<=base.maxSpeedMps);
 const interior=nativeSoleBrakeApproach({...base,gapM:.35});
 assert.equal(interior.committed,true);
 assert.ok(interior.targetMps<=interior.safeUpperMps);
 assert.equal(nativeSoleBrakeApproach({...base,gapM:.35,aligned:false}).committed,false);
 assert.equal(nativeSoleBrakeApproach({...base,gapM:.60,previouslyCommitted:true}).committed,false);
 assert.ok(nativeSoleBrakeApproach({...base,gapM:.29,aligned:false}).targetMps<base.ballSpeedMps);
});

test('#893 grounded release overlaps only a witnessed clear backward withdrawal',async()=>{
 const {nativeSoleBrakeGroundReturn}=await import('../src/native-sole-brake-policy.mjs');
 const base={stage:'retract',shoeForwardM:.10,bodyForwardM:0,ballForwardM:.40,
  bodySpeedMps:0,ballSpeedMps:0,active:false,jointStopObserved:true,withdrawalClearanceM:.27,dt:1/60};
 const clear=nativeSoleBrakeGroundReturn(base);
 assert.equal(clear.eligible,true);assert.equal(clear.canDescend,true);
 assert.ok(clear.forwardSpeedMps<=0&&clear.forwardSpeedMps>=-2.2);
 const near=nativeSoleBrakeGroundReturn({...base,shoeForwardM:.20});
 assert.equal(near.eligible,true);assert.equal(near.canDescend,false);
 for(const invalid of [{active:true},{jointStopObserved:false},{ballSpeedMps:.1},{bodySpeedMps:.1},
  {stage:'brake'},{shoeForwardM:-.04}]){
  const result=nativeSoleBrakeGroundReturn({...base,...invalid});
  assert.equal(result.eligible,false);assert.equal(result.canDescend,false);
 }
});

test('#893 live sole Brake trial dispatches bounded real paired shoe motion without a second impulse',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),results=[];
 for(const shotSide of ['home','away']){
  const id=shotSide+'-10',opts={shotSide,variantIndex:0,carryRunwayStart:true,bodyRelativeCarryStance:true,
   nativeSoleBrakeTrial:true,...resolveInlineActionLabOptions('carry-solo')};
  const lab=createCurrentActionLab(R,'carry-solo',opts);
  try{
   let dispatched=0,maxHeight=0,maxStep=0,priorStatus=null,terminal=null,maxReach=0;
   let minGap=Infinity,bodyContactTicks=0,supportContactTicks=0,firstReleasedRestTick=null,jointStopWitnessTick=null;
   let exactRestTick=null,groundedTick=null;
   const transitions=[],alignmentSamples=[],brakeContacts=[];
   for(let i=0;i<540;i++){
    const frame=lab.step(carryBrakeLabIntent(shotSide,i));
    const d=frame.smallSidedMovementDecisions.find(x=>x.id===id),trial=d?.soleBrakeTrial;
    if(!trial)continue;
    const foot=frame.nativePairedFootEvidence[id]?.locomotionTrace;
    if(trial.status!==priorStatus||transitions.at(-1)?.stage!==(trial.stage??null)){
     transitions.push({tick:frame.physicsTick,status:trial.status,stage:trial.stage??null,reason:trial.reason,
      ballMps:frame.carryMovementObservation.ballSpeedMps,bodyMps:frame.carryMovementObservation.playerSpeedMps,
      gap:frame.carryMovementObservation.gapM,verticalWitnessTick:trial.verticalWitnessTick??null});
     priorStatus=trial.status;
    }
    if(!trial.dispatched){terminal=trial.status;continue;}
    dispatched++;
    jointStopWitnessTick=trial.jointStopWitnessTick??jointStopWitnessTick;
    if(jointStopWitnessTick!==null&&exactRestTick===null&&frame.carryMovementObservation.playerSpeedMps<=1e-5&&frame.carryMovementObservation.ballSpeedMps<=1e-5)exactRestTick=frame.physicsTick;
    if(groundedTick===null&&['released-pending','rest-observed'].includes(trial.status))groundedTick=frame.physicsTick;
    minGap=Math.min(minGap,frame.carryMovementObservation.gapM);
    bodyContactTicks+=Number((frame.smallSidedNativeBodyGuard?.lowerLegBallContacts??[]).includes(id));
    const support=trial.selectedFoot==='left'?'right':'left';
    supportContactTicks+=Number(frame.nativePairedFootEvidence[id]?.active?.includes(support)===true);
    assert.ok(foot,'real paired trajectory is required');
    const before=foot.before[trial.selectedFoot],after=foot.after[trial.selectedFoot];
    const step=Math.hypot(after.x-before.x,after.y-before.y,after.z-before.z);
    maxHeight=Math.max(maxHeight,after.z);maxStep=Math.max(maxStep,step);
    const p=frame.observedMovementPlayers.find(x=>x.id===id);
    maxReach=Math.max(maxReach,Math.hypot(after.x-p.x,after.y-p.y));
    if(i%10===0||trial.stage!==transitions.at(-1)?.stage){
     const u=trial.heading,ball=frame.ball.position,v=frame.ball.velocity;
     alignmentSamples.push({tick:frame.physicsTick,stage:trial.stage,
      leadM:(after.x-ball.x)*u.x+(after.y-ball.y)*u.y,
      lateralM:-(after.x-ball.x)*u.y+(after.y-ball.y)*u.x,
      z:after.z,relativeForwardMps:60*((after.x-before.x)*u.x+(after.y-before.y)*u.y)-(v.x*u.x+v.y*u.y),
      bodyGapM:frame.carryMovementObservation.gapM,landingBudget:trial.landingBudget??null,retentionBudget:trial.retentionBudget??null,landingPreparation:trial.landingPreparation??null,groundReturn:trial.groundReturn??null});
    }
    assert.ok(step<=7/60+1e-5);
    assert.ok(Math.abs(after.z-before.z)<=1.5/60+1e-5);
    assert.ok(after.z<=.34+1e-5);
    assert.ok(!frame.action?.actualPhysicsImpulseApplied,'sole stage cannot execute a horizontal kick');
    const performed=projectPerformedLabActions(frame,lab.focus);
    assert.ok(!performed.some(e=>e.kind==='carry'),'a dispatched sole arrest is never a forward Carry');
    assert.equal(frame.carryMovementObservation.solverCarryTouches,0);
    for(const e of performed.filter(e=>e.kind==='brake')){
     assert.equal(e.source,'native-solver-contact');assert.equal(e.foot,trial.selectedFoot);
     assert.equal(e.additionalImpulseApplied,false);assert.equal(e.label,'Brake · Sole contact');
     brakeContacts.push(e.contactStartTick);
    }
    if(trial.status==='rest-observed'){
     terminal=trial.status;
     if(firstReleasedRestTick===null)firstReleasedRestTick=frame.physicsTick;
     assert.ok(trial.verticalWitnessTick!==null&&trial.jointStopWitnessTick!==null&&trial.releasedRestTicks>=30);
     assert.ok(after.z<=.09+1e-5,'released rest requires actual grounded boot');
     assert.ok(frame.carryMovementObservation.ballSpeedMps<=.12&&frame.carryMovementObservation.playerSpeedMps<=.12);
    }
   }
   const elapsed=t=>t===null?null:t-180;
   const timing={contactTicks:elapsed(brakeContacts[0]??null),exactRestTicks:elapsed(exactRestTick),groundedTicks:elapsed(groundedTick)};
   const result={shotSide,dispatched,maxHeight,maxStep,maxReach,minGap,bodyContactTicks,supportContactTicks,jointStopWitnessTick,firstReleasedRestTick,terminal,transitions,alignmentSamples,brakeContacts,timing};
   results.push(result);
   console.log('ME-893 LIVE SOLE TRIAL '+JSON.stringify(result));
   assert.ok(dispatched>0,'candidate must actually dispatch through the paired bridge');
   assert.ok(maxHeight>.11,'candidate must actually lift the real collider');
   assert.ok(terminal==='fallback'||terminal==='rest-observed','trial must resolve, not hang with a raised foot');
  }finally{lab.dispose();}
 }
 // A safe fallback is not the successful reference Brake. Keep both
 // mirrored traces in the log before enforcing the actual acceptance gate.
 for(const result of results){
  assert.equal(result.terminal,'rest-observed',result.shotSide+' requires a controlled stop, not recovery');
  assert.deepEqual(result.brakeContacts,[result.transitions.find(t=>t.verticalWitnessTick!==null).verticalWitnessTick],'one authentic sole Brake row, at its original START');
  assert.equal(result.bodyContactTicks,0,'no competing lower-leg contact');
  assert.equal(result.supportContactTicks,0,'no competing support-foot contact');
  assert.ok(result.maxReach<=.38+1e-4,'the actual selected sole must remain in the certified reach envelope');
  assert.ok(result.jointStopWitnessTick>180&&result.jointStopWitnessTick<=360,'genuine joint rest under vertical contact within original arrest deadline');
  assert.ok(result.firstReleasedRestTick>result.jointStopWitnessTick&&result.firstReleasedRestTick-result.jointStopWitnessTick<=90+1,'bounded grounded release and sustained rest');
  // Do not exchange the planned .30m clearance for small time gains.
  assert.ok(result.minGap>=.30-1e-5,'measured body-ball clearance must respect the planning margin');
  // Preserve the newly observed 42/72-tick arrest, then improve only
  // the 110-tick ground return toward the 96-tick design objective.
  assert.ok(result.timing.contactTicks!==null&&result.timing.contactTicks<=42,'sole contact must retain the 0.70s objective');
  assert.ok(result.timing.exactRestTicks!==null&&result.timing.exactRestTicks<=72,'exact arrest must retain the 1.20s objective');
  assert.ok(result.timing.groundedTicks!==null&&result.timing.groundedTicks<110,'grounded release must improve on 1.83s');
 }
});

test('#893 visible Carry movement catalog selects the same shared tick requests',()=>{
 assert.deepEqual(CARRY_MOVEMENT_LABS.map(s=>[s.id,s.durationTicks,s.phase??null]),[['brake',540,null],['turn',420,'control'],['turn-moderate',420,'moderate'],['turn-sprint',420,'sprint'],['change-pace',900,null]]);
 for(const side of ['home','away']){
  assert.deepEqual(carryMovementLabIntent('brake',side,180),carryBrakeLabIntent(side,180));
  assert.deepEqual(carryMovementLabIntent('turn',side,120),carryTurnLabIntent(side,120));
  for(const [id,phase] of [['turn','control'],['turn-moderate','moderate'],['turn-sprint','sprint']]){
   for(const tick of [0,119,120,299,300,419]){
    const intent=carryMovementLabIntent(id,side,tick);
    assert.equal(intent.phase,phase);
    assert.deepEqual(intent.heading,carryTurnLabIntent(side,tick).heading);
    assert.equal(intent.stop,false);
   }
  }
  assert.throws(()=>carryTurnLabIntent(side,120,'fast'),TypeError);
  for(const tick of [0,179,180,359,360,539,540,719,720,899,900])
   assert.deepEqual(carryMovementLabIntent('change-pace',side,tick),carryPaceLabIntent(side,tick));
 }
 assert.throws(()=>carryMovementLabIntent('invalid','home',0));
});

test('#893 cumulative observation counts real consecutive ticks and never invents touches',()=>{
 const actorId='home-10',requested={phase:'moderate',heading:{x:1,y:0},stop:true};
 const base={actorId,requested,accepted:true,playerSpeedMps:2,ballSpeedMps:3,gapM:.5,
  playerStepM:.04,ballStepM:.05,bodyTurnRad:.1,playerSpeedChangeMps:.05,solverCarryTouches:0,appliedCarryAction:false};
 const first=accumulateExplicitCarryMovement(null,{...base,tick:1,appliedCarryAction:true,solverCarryTouches:1});
 assert.equal(first.effectiveTouches,1);assert.equal(first.appliedTouches,1);assert.equal(first.solverTouches,1);
 assert.equal(first.jointRestTicks,0);assert.equal(first.meanTouchGapS,null);
 const second=accumulateExplicitCarryMovement(first,{...base,tick:2,accepted:false,playerSpeedChangeMps:-.1});
 assert.equal(second.effectiveTouches,1);assert.equal(second.acceptedTicks,1);
 assert.ok(Math.abs(second.peakDecelerationMps2-6)<1e-9);
 const third=accumulateExplicitCarryMovement(second,{...base,tick:3,playerSpeedMps:0,ballSpeedMps:0,
  playerStepM:0,ballStepM:0,bodyTurnRad:0,playerSpeedChangeMps:0,solverCarryTouches:1});
 assert.equal(third.effectiveTouches,2);assert.equal(third.jointRestTicks,1);assert.equal(third.officialPossession,false);
 assert.ok(Math.abs(third.meanTouchGapS-2/60)<1e-9);
 assert.equal(third.playerPathM,.08);assert.equal(third.ballPathM,.1);
 assert.equal(third.totalBodyTurnRad,.2);assert.equal(first.samples,1);
 assert.throws(()=>accumulateExplicitCarryMovement(third,{...base,tick:3}));
 assert.throws(()=>accumulateExplicitCarryMovement(third,{...base,tick:5}));
 assert.throws(()=>accumulateExplicitCarryMovement(third,{...base,tick:4,actorId:'away-10'}));
});

test('#893 certifies mirrored Brake recovery trajectory and real paired evidence',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 function capture(shotSide,exercise){
  const id=shotSide+'-10';
  const lab=createCurrentActionLab(R,'carry-solo',{shotSide,variantIndex:0,carryRunwayStart:true,bodyRelativeCarryStance:true,
   ...resolveInlineActionLabOptions('carry-solo')});
  try{
   const frames=[];
   function read(f){
    const p=f.observedMovementPlayers.find(p=>p.id===id);
    const d=f.smallSidedMovementDecisions.find(d=>d.id===id);
    const e=f.nativePairedFootEvidence?.[id],trace=e?.locomotionTrace;
    if(trace){
     assert.equal(trace.tick,f.physicsTick);assert.equal(trace.readOnly,true);
     assert.ok(Object.isFrozen(trace)&&Object.isFrozen(trace.after));
     for(const sample of [trace.before,trace.after])for(const foot of ['left','right'])
      assert.ok([sample[foot].x,sample[foot].y,sample[foot].z].every(Number.isFinite));
    }
    const a=f.action?.tick===f.physicsTick&&f.action?.action==='carry'&&
     f.action?.actualPhysicsImpulseApplied===true&&f.action?.nativeShoeContactVerified===true;
    return {tick:f.physicsTick,player:{x:p.x,y:p.y,vx:p.vx,vy:p.vy,facingRad:p.facingRad},
     ball:f.ball,target:d?.target??null,stage:d?.carryCycle?.stage??null,
     ready:d?.carryCycle?.strikeReady===true,trace:trace??null,
     started:e?.started??[],active:e?.active??[],applied:!!a,
     solverBallVelocity:f.soloNativeFeet?.dynamics?.postStepBallVelocityMps??null};
   }
   frames.push(read(lab.snapshot()));
   for(let i=0;i<exercise.durationTicks;i++)frames.push(read(lab.step(carryMovementLabIntent(exercise.id,shotSide,i))));
   return frames;
  }finally{lab.dispose();}
 }
 for(const exercise of CARRY_MOVEMENT_LABS){
 const home=capture('home',exercise),away=capture('away',exercise);
 assert.deepEqual(capture('home',exercise),home,'same-side reset must reproduce the evidence exactly');
 assert.equal(home.length,exercise.durationTicks+1);assert.equal(away.length,home.length);
 const delta=(a,b,reflectY)=>Math.hypot(a.x+b.x,a.y+reflectY*b.y,(a.z??0)-(b.z??0));
 const facing=(a,b,reflectY)=>Math.hypot(Math.cos(a)+Math.cos(b),Math.sin(a)+reflectY*Math.sin(b));
 for(const y of [1,-1]){
  assert.ok(delta(home[0].player,away[0].player,y)<1e-6);
  assert.ok(delta(home[0].ball.position,away[0].ball.position,y)<1e-6);
  assert.ok(delta(home[0].ball.velocity,away[0].ball.velocity,y)<1e-6);
  assert.ok(facing(home[0].player.facingRad,away[0].player.facingRad,y)<1e-6);
 }
 assert.ok(home.some(f=>f.trace)&&away.some(f=>f.trace),'real shoe trajectories are required');
 const hFirst=home.find(f=>f.trace),aFirst=away.find(f=>f.trace);
 assert.equal(hFirst.tick,1);assert.equal(aFirst.tick,1);
 for(const foot of ['left','right'])
  assert.ok(delta(hFirst.trace.before[foot],aFirst.trace.before[foot],1)<1e-6,
   'same anatomical shoe has rotated initial geometry');
 for(const [name,y] of [['rotation-180',1],['reflection-x',-1]]){
  const first={},maxDelta={},eps=.001,footMap=foot=>y===1?foot:foot==='left'?'right':'left';
  const remember=(key,value,h,a,threshold=eps)=>{
   maxDelta[key]=Math.max(maxDelta[key]??0,value);
   if(value>threshold&&first[key]===undefined)first[key]={tick:h.tick,delta:value,home:h,away:a};
  };
  for(let i=0;i<home.length;i++){
   const h=home[i],a=away[i];assert.equal(h.tick,a.tick);
   remember('playerPosition',delta(h.player,a.player,y),h,a);
   remember('playerVelocity',delta({x:h.player.vx,y:h.player.vy},{x:a.player.vx,y:a.player.vy},y),h,a);
   remember('facing',facing(h.player.facingRad,a.player.facingRad,y),h,a);
   remember('ballPosition',delta(h.ball.position,a.ball.position,y),h,a);
   remember('ballVelocity',delta(h.ball.velocity,a.ball.velocity,y),h,a);
   if(h.target&&a.target)remember('movementTarget',delta(h.target,a.target,y),h,a);
   remember('targetPresence',!!h.target===!!a.target?0:1,h,a);
   remember('tracePresence',!!h.trace===!!a.trace?0:1,h,a);
   remember('cycleStage',h.stage===a.stage?0:1,h,a);
   remember('strikeReady',h.ready===a.ready?0:1,h,a);
   if(h.trace&&a.trace){
    for(const phase of ['before','after'])for(const foot of ['left','right'])
     remember('shoe-'+phase+'-'+foot,delta(h.trace[phase][foot],a.trace[phase][footMap(foot)],y),h,a);
    if(h.trace.phaseRad!==null&&a.trace.phaseRad!==null)
     remember('gaitPhase',Math.abs(Math.atan2(Math.sin(h.trace.phaseRad-a.trace.phaseRad),Math.cos(h.trace.phaseRad-a.trace.phaseRad))),h,a);
   }
   if(h.solverBallVelocity&&a.solverBallVelocity)
    remember('preActionBallVelocity',delta(h.solverBallVelocity,a.solverBallVelocity,y),h,a);
   for(const event of ['started','active'])
    remember(event,JSON.stringify([...h[event]].sort())===JSON.stringify(a[event].map(footMap).sort())?0:1,h,a);
   remember('carryImpulse',h.applied===a.applied?0:1,h,a);
  }
  const appliedHome=home.filter(f=>f.applied).map(f=>f.tick);
  const appliedAway=away.filter(f=>f.applied).map(f=>f.tick);
  console.log('ME-893 SYMMETRY OBSERVATION '+JSON.stringify({exercise:exercise.id,name,eps,maxDelta,
   first:Object.fromEntries(Object.entries(first).map(([k,v])=>[k,{tick:v.tick,delta:v.delta}])),
   firstHomeStart:home.find(f=>f.started.length)?.tick??null,
   firstAwayStart:away.find(f=>f.started.length)?.tick??null,appliedHome,appliedAway}));
  if(name==='rotation-180'){
   for(const [key,value] of Object.entries(first)){
    const compact=f=>({tick:f.tick,player:f.player,ball:f.ball,target:f.target,stage:f.stage,ready:f.ready,
     started:f.started,active:f.active,applied:f.applied,solverBallVelocity:f.solverBallVelocity,
     shoes:f.trace?.after??null});
    console.log('ME-893 FIRST ROTATION DIVERGENCE '+JSON.stringify({exercise:exercise.id,key,delta:value.delta,
     home:compact(value.home),away:compact(value.away)}));
   }
   assert.deepEqual(Object.keys(first),[],
    'full certified exercise must remain rotationally equivalent within .001');
   assert.deepEqual(appliedHome,appliedAway,'verified carry actions must occur at identical ticks');
   assert.ok(appliedHome.length>0);
  }
 }
 }
});

test('#893 explicit movement and rotated diagnostic remain outside the existing 1v1 LAB',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const shotSide of ['home','away']){
  const opts={shotSide,...resolveInlineActionLabOptions('dribble-1v1')};
  assert.throws(()=>createCurrentActionLab(R,'dribble-1v1',{...opts,bodyRelativeCarryStance:true}),TypeError);
  const lab=createCurrentActionLab(R,'dribble-1v1',opts);
  try{
   assert.throws(()=>lab.step(carryBrakeLabIntent(shotSide,0)),TypeError);
   assert.equal(lab.snapshot().physicsTick,0);
  }finally{lab.dispose();}
 }
});

test('#893 three requested paces expose measured turn approach, braking and ball overrun',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const phase of ['control','moderate','sprint']){
  const rows=[];
  for(const shotSide of ['home','away']){
   const lab=createCurrentActionLab(R,'carry-solo',{shotSide,variantIndex:0,carryRunwayStart:true,bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')});
   try{
    let previous=lab.snapshot(),episode=null,first=null;
    const contacts=[],trajectory=[];
    let priorStage=null;
    // Keep the original request windows, then hold the same final
    // heading long enough to observe 120 ticks after even a late redirect.
    for(let i=0;i<540;i++){
     const f=lab.step(carryTurnLabIntent(shotSide,i,phase)),o=f.carryMovementObservation;
     const actor=f.observedMovementPlayers.find(p=>p.id===shotSide+'-10');
     const prior=previous.observedMovementPlayers.find(p=>p.id===shotSide+'-10');
     assert.equal(o.requested.phase,phase);
     assert.ok(Math.hypot(actor.x-prior.x,actor.y-prior.y)<=8/60+1e-5,'no player teleport');
     if(i>=120){
      const cycle=f.smallSidedMovementDecisions?.find(d=>d.id===actor.id)?.carryCycle;
      const stage=cycle?.stage??null;
      const ballSpeed=Math.hypot(f.ball.velocity.x,f.ball.velocity.y);
      const runnerSpeed=Math.hypot(actor.vx,actor.vy);
      const dx=f.ball.position.x-actor.x,dy=f.ball.position.y-actor.y;
      // Negative rolling-frame lead means the runner is ahead of the ball.
      // Near-rest has no meaningful bearing. These are observations only.
      const lead=ballSpeed>.12?(dx*f.ball.velocity.x+dy*f.ball.velocity.y)/ballSpeed:null;
      // Positive closing speed consumes the rolling-frame lead. Keep
      // radial closing separate: a lateral bypass can have different signs.
      const relativeRollingClosingMps=ballSpeed>.12?
       ((actor.vx-f.ball.velocity.x)*f.ball.velocity.x+(actor.vy-f.ball.velocity.y)*f.ball.velocity.y)/ballSpeed:null;
      const gap=Math.hypot(dx,dy);
      const relativeRadialClosingMps=gap>1e-8?
       ((actor.vx-f.ball.velocity.x)*dx+(actor.vy-f.ball.velocity.y)*dy)/gap:null;
      const heading=o.requested.heading;
      const error=(x,y,n)=>n>.12?Math.atan2(Math.abs(x*heading.y-y*heading.x),x*heading.x+y*heading.y)*180/Math.PI:null;
      trajectory.push({tick:f.physicsTick,stage,ready:cycle?.strikeReady===true,
       gap,lead,runnerSpeed,ballSpeed,relativeRollingClosingMps,relativeRadialClosingMps,
       applied:o.appliedCarryAction===true,
       followThroughArmed:cycle?.opposedFollowThrough!=null,
       followThroughActive:cycle?.opposedFollowThroughActive===true,
       fastRecovery:cycle?.fastOpposedRecovery===true,
       shoeBodyGapM:(()=>{
        const shoes=f.nativePairedFootEvidence?.[shotSide+'-10']?.locomotionTrace?.after;
        return shoes?Math.max(...['left','right'].map(k=>Math.hypot(shoes[k].x-actor.x,shoes[k].y-actor.y))):null;
       })(),
       bodyFacingErrorDeg:error(Math.cos(actor.facingRad),Math.sin(actor.facingRad),1),
       bodyErrorDeg:error(actor.vx,actor.vy,runnerSpeed),
       ballErrorDeg:error(f.ball.velocity.x,f.ball.velocity.y,ballSpeed),
       sample:i===120||i===300||i===299||i===419||i===539||i%15===0||stage!==priorStage||o.appliedCarryAction===true});
      priorStage=stage;
     }
     if(i>=120&&i<420&&(o.appliedCarryAction||f.nativePairedFootEvidence?.[shotSide+'-10']?.exclusivePhysicalStart)){
      const e=f.nativePairedFootEvidence?.[shotSide+'-10'];
      contacts.push({tick:f.physicsTick,heading:o.requested.heading,playerVelocity:{x:actor.vx,y:actor.vy},
       incoming:f.soloNativeFeet?.dynamics?.postStepBallVelocityMps??null,outgoing:f.ball.velocity,
       shoe:e?.exclusiveFootPosition??null,ballPosition:f.ball.position,playerPosition:{x:actor.x,y:actor.y},
       cycle:f.smallSidedMovementDecisions?.find(d=>d.id===actor.id)?.carryCycle??null,
       applied:o.appliedCarryAction,impulse:o.appliedCarryAction?f.action?.impulseNs??null:null,
       rejection:f.physicalRejectionAudit?.noActionReason??null});
     }
     if(i===299)first=f.carryTurnEpisode;
     if(i===419)episode=f.carryTurnEpisode;
     previous=f;
    }
    const report=e=>{
     assert.ok(e&&[e.entryPlayerSpeedMps,e.minPlayerSpeedMps,e.peakOldLinePlayerM,e.peakOldLineBallM,e.peakGapM].every(Number.isFinite));
     assert.ok(e.minPlayerSpeedMps<=e.entryPlayerSpeedMps+1e-9);
     assert.ok(e.peakOldLinePlayerM>=0&&e.peakOldLineBallM>=0);
     return {entryMps:e.entryPlayerSpeedMps,minMps:e.minPlayerSpeedMps,bodyDriftM:e.peakOldLinePlayerM,ballDriftM:e.peakOldLineBallM,peakGapM:e.peakGapM,redirectS:e.firstRedirectTick===null?null:(e.firstRedirectTick-e.requestTick+1)/60};
    };
    const diagnose=(from,to,redirectTick)=>{
     const ticks=trajectory.filter(x=>x.tick>=from&&x.tick<=to);
     const behind=ticks.filter(x=>x.lead!==null&&x.lead<0);
     const stalled=ticks.filter(x=>x.runnerSpeed<=.12);
     const stages={};
     for(const x of ticks)stages[x.stage??'none']=(stages[x.stage??'none']??0)+1;
     const last=ticks.at(-1);
     assert.equal(ticks.length,to-from+1);
     assert.ok(ticks.every(x=>Number.isFinite(x.gap)&&Number.isFinite(x.runnerSpeed)&&Number.isFinite(x.ballSpeed)));
     const beforeRedirect=redirectTick==null?ticks:ticks.filter(x=>x.tick<redirectTick);
     const firstOverrunIndex=ticks.findIndex(x=>x.lead!==null&&x.lead<0);
     const precedingOverrun=firstOverrunIndex>0?ticks[firstOverrunIndex-1]:null;
     return {firstOverrunTick:behind[0]?.tick??null,overrunTicks:behind.length,
      overrunTicksBeforeRedirect:beforeRedirect.filter(x=>x.lead!==null&&x.lead<0).length,
      maxRollingClosingBeforeRedirectMps:Math.max(0,...beforeRedirect.map(x=>x.relativeRollingClosingMps??0)),
      maxRadialClosingBeforeRedirectMps:Math.max(0,...beforeRedirect.map(x=>x.relativeRadialClosingMps??0)),
      precedingOverrun:precedingOverrun?{tick:precedingOverrun.tick,lead:precedingOverrun.lead,
       rollingClosingMps:precedingOverrun.relativeRollingClosingMps,
       radialClosingMps:precedingOverrun.relativeRadialClosingMps}:null,
      maxRearDistanceM:Math.max(0,...behind.map(x=>-x.lead)),nearRestRunnerTicks:stalled.length,
      firstNearRestTick:stalled[0]?.tick??null,stageTicks:stages,
      fastRecoveryTicks:ticks.filter(x=>x.fastRecovery).length,
      maxShoeBodyGapM:Math.max(0,...ticks.map(x=>x.shoeBodyGapM??0)),
      shoeBodyGapOverOneMeterTicks:ticks.filter(x=>x.shoeBodyGapM!==null&&x.shoeBodyGapM>1).length,
      finalBodyFacingErrorDeg:last.bodyFacingErrorDeg,
      finalBodyErrorDeg:last.bodyErrorDeg,finalBallErrorDeg:last.ballErrorDeg,
      finalGapM:last.gap,samples:ticks.filter(x=>x.sample).map(({sample,...x})=>x)};
    };
    const firstTrajectory=diagnose(121,300,first?.firstRedirectTick),
     secondTrajectory=diagnose(301,420,episode?.firstRedirectTick);
    // V31 exact-head evidence: no shoe/body gap exceeded one metre.
    // This is a regression sentinel for the stride reference, not a
    // calibrated contact reach or an owner-accepted visual threshold.
    for(const diagnostic of [firstTrajectory,secondTrajectory]){
     assert.equal(diagnostic.shoeBodyGapOverOneMeterTicks,0,phase+' '+shotSide+' shoe/body separation regression');
    }
    for(const [episode,diagnostic] of [['first',firstTrajectory],['second',secondTrajectory]]){
     const {samples,...summary}=diagnostic;
     console.log('ME-893 TURN EPISODE '+JSON.stringify({phase,shotSide,episode,...summary}));
     // One line per sample avoids hosted log truncation of late contacts.
     for(const sample of samples)console.log('ME-893 TURN SAMPLE '+JSON.stringify({phase,shotSide,episode,...sample}));
    }
    // A redirect near tick 420 formerly had only a few observed
    // follow-through ticks. Measure the same physical time after the
    // first authenticated second-turn redirect at every pace. Do not
    // treat a missing stage or gap beyond reach as successful possession.
    const redirect=episode?.firstRedirectTick;
    if(Number.isSafeInteger(redirect)){
     const follow=trajectory.filter(x=>x.tick>redirect&&x.tick<=redirect+120);
     assert.equal(follow.length,120,'complete two-second follow-through observation');
     assert.ok(follow.every(x=>Number.isFinite(x.gap)&&Number.isFinite(x.runnerSpeed)&&Number.isFinite(x.ballSpeed)));
     const firstLost=follow.find(x=>x.stage===null||x.gap>1.35);
     const firstAligned=follow.find(x=>x.bodyErrorDeg!==null&&x.bodyErrorDeg<=45&&x.ballErrorDeg!==null&&x.ballErrorDeg<=45);
     const last=follow.at(-1);
     console.log('ME-893 TURN FOLLOW THROUGH '+JSON.stringify({phase,shotSide,redirectTick:redirect,
      observedTicks:follow.length,peakGapM:Math.max(...follow.map(x=>x.gap)),
      finalGapM:last.gap,missingCarryStageTicks:follow.filter(x=>x.stage===null).length,
      outsideRecoveryTicks:follow.filter(x=>x.gap>1.35).length,
      followThroughArmedTicks:follow.filter(x=>x.followThroughArmed).length,
      followThroughActiveTicks:follow.filter(x=>x.followThroughActive).length,
      firstFollowThroughActiveTick:follow.find(x=>x.followThroughActive)?.tick??null,
      firstLostTick:firstLost?.tick??null,firstJointAlignmentTick:firstAligned?.tick??null,
      appliedTicks:follow.filter(x=>x.applied).map(x=>x.tick),
      finalBodyErrorDeg:last.bodyErrorDeg,finalBallErrorDeg:last.ballErrorDeg}));
     for(const sample of follow.filter(x=>x.sample||x.tick===redirect+1||x.tick===redirect+120)){
      const {sample:_,...evidence}=sample;
      console.log('ME-893 TURN FOLLOW SAMPLE '+JSON.stringify({phase,shotSide,redirectTick:redirect,...evidence}));
     }
     // V36–V38 measured zero losses in every equal post-contact horizon.
     // Preserve that observed baseline, independently of redirect timing.
     assert.equal(firstLost,undefined,phase+' '+shotSide+' retained follow-through regression');
    }
    rows.push({shotSide,first:report(first),second:report(episode),contacts,
     missingCarryStageTicks:[firstTrajectory.stageTicks.none??0,secondTrajectory.stageTicks.none??0]});
   }finally{lab.dispose();}
  }
  console.log('ME-893 TURN PACE COMPARISON '+JSON.stringify({phase,rows}));
  // V31 established both authenticated redirections at every pace on
  // both rotations. Keep this baseline while improving relative braking.
  for(const row of rows){
   assert.ok(row.first.redirectS!==null&&row.second.redirectS!==null,phase+' must retain both observed redirections');
   assert.ok(row.contacts.some(c=>c.tick>=121&&c.tick<=300&&c.applied===true),phase+' first request needs a real carry action');
   assert.ok(row.contacts.some(c=>c.tick>=301&&c.tick<=420&&c.applied===true),phase+' second request needs a real carry action');
   // V33 redirected earlier but left the witnessed loose-ball movement
   // envelope and lost the Carry cycle. A successful touch is not
   // sufficient evidence of a retained turn. Use the existing 1.35m
   // recovery envelope as a coarse regression sentinel, not a new
   // physical limit or an owner-approved quality threshold.
   assert.ok(row.first.peakGapM<=1.35&&row.second.peakGapM<=1.35,
    phase+' must remain within the existing recovery envelope');
   assert.deepEqual(row.missingCarryStageTicks,[0,0],
    phase+' must retain a Carry movement stage throughout both episodes');
  }
 }
});


// V39: expand native observation beyond two quarter-turns. These are
// diagnostic baselines, not new physical acceptance thresholds. At 45
// degrees the canonical <=45-degree redirect classification alone can
// include the old line, so report an independent tighter bearing sample.
test('#893 native directional carry angle matrix records turn and reversal evidence',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const phase of ['control','moderate','sprint']){
  for(const angleDeg of [45,135,180]){
   for(const shotSide of ['home','away']){
    const dir=shotSide==='home'?1:-1,rad=angleDeg*Math.PI/180;
    const heading=angleDeg===180?{x:-dir,y:0}:{x:dir*Math.cos(rad),y:dir*Math.sin(rad)};
    const lab=createCurrentActionLab(R,'carry-solo',{shotSide,variantIndex:0,carryRunwayStart:true,bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')});
    try{
     let previous=lab.snapshot(),episode=null,entryBallSpeedMps=null;
     const samples=[];
     for(let i=0;i<540;i++){
      const intent=i<120?carryTurnLabIntent(shotSide,i,phase):{phase,heading,stop:false};
      const f=lab.step(intent),o=f.carryMovementObservation;
      const actor=f.observedMovementPlayers.find(p=>p.id===shotSide+'-10');
      const prior=previous.observedMovementPlayers.find(p=>p.id===actor.id);
      assert.equal(o.requested.phase,phase);
      assert.ok(Math.hypot(actor.x-prior.x,actor.y-prior.y)<=8/60+1e-5,'no player teleport');
      if(i>=120){
       if(i===120)entryBallSpeedMps=Math.hypot(previous.ball.velocity.x,previous.ball.velocity.y);
       episode=f.carryTurnEpisode;
       assert.equal(episode?.requestTick,121,'stable single turn request');
       assert.equal(episode.lastTick,f.physicsTick);
       const decision=f.smallSidedMovementDecisions?.find(d=>d.id===actor.id);
       const cycle=decision?.carryCycle;
       const feet=f.nativePairedFootEvidence?.[actor.id];
       const gap=Math.hypot(f.ball.position.x-actor.x,f.ball.position.y-actor.y);
       const runnerSpeed=Math.hypot(actor.vx,actor.vy),ballSpeed=Math.hypot(f.ball.velocity.x,f.ball.velocity.y);
       assert.ok([gap,runnerSpeed,ballSpeed,episode.peakOldLineBallM].every(Number.isFinite));
       samples.push({tick:f.physicsTick,gap,runnerSpeed,ballSpeed,stage:cycle?.stage??null,
        applied:o.appliedCarryAction===true,bodyErrorDeg:episode.playerErrorDeg,ballErrorDeg:episode.ballErrorDeg,
        facingErrorDeg:episode.facingErrorDeg,
        movementKind:decision?.kind??null,accepted:o.accepted,brakeRequested:cycle?.brakeRequested===true,
        strikeReady:cycle?.strikeReady===true,witnessTick:cycle?.witnessTick??null,
        looseContinuation:decision?.carryLooseContinuation??null,
        aheadM:cycle?.aheadM??null,relativeForwardMps:cycle?.relativeForwardMps??null,
        requestedSpeedMps:cycle?.requestedSpeedMps??null,target:cycle?.target??null,
        rearRecovery:cycle?.rearRecovery===true,fastOpposedRecovery:cycle?.fastOpposedRecovery===true,
        started:feet?.started??[],active:feet?.active??[],ended:feet?.ended??[],
        exclusiveStart:feet?.exclusivePhysicalStart===true,shoe:feet?.exclusiveFootPosition??null,
        solverTouches:o.solverCarryTouches,rejection:f.physicalRejectionAudit?.noActionReason??null,
        player:{x:actor.x,y:actor.y,vx:actor.vx,vy:actor.vy,facingRad:actor.facingRad},
        ball:f.ball.position,velocity:f.ball.velocity,
        // Distinguish the native world step from any later added action.
        preWorldStepVelocity:f.soloNativeFeet?.dynamics?.preStepBallVelocityMps??null,
        postWorldStepVelocity:f.soloNativeFeet?.dynamics?.postStepBallVelocityMps??null,
        worldStepVelocityDelta:f.soloNativeFeet?.dynamics?.worldStepBallVelocityDeltaMps??null,
        impulse:o.appliedCarryAction?f.action?.impulseNs??null:null,
        shoePoses:feet?.locomotionTrace?.after??null,
        withdrawalPending:feet?.locomotionTrace?.cycleWithdrawalPending??null,
        selectedCarryFoot:feet?.locomotionTrace?.selectedCarryFoot??null,
        oldLineBallM:episode.peakOldLineBallM,oldLinePlayerM:episode.peakOldLinePlayerM});
      }
      previous=f;
     }
     assert.equal(samples.length,420);
     const last=samples.at(-1),firstTightTouch=samples.find(s=>s.applied&&s.ballErrorDeg!==null&&s.ballErrorDeg<=15);
     const firstJoint=samples.find(s=>[s.bodyErrorDeg,s.ballErrorDeg,s.facingErrorDeg].every(e=>e!==null&&e<=15));
     const firstJointRest=samples.find(s=>s.runnerSpeed<=.12&&s.ballSpeed<=.12);
     const firstOutside=samples.find(s=>s.gap>1.35);
     // V41 demonstrated the shallow Sprint turn on both rotations.
     // Preserve authenticated directional progress and retained Carry;
     // this is a measured regression sentinel, not a possession claim.
     if(phase==='sprint'&&angleDeg===45){
      assert.ok(firstTightTouch&&firstJoint,'Sprint 45-degree turn must recover authenticated direction and joint alignment');
      assert.ok(samples.filter(s=>s.applied).length>=2,'Sprint 45-degree turn must regain a subsequent physical touch');
      assert.equal(firstOutside,undefined,'Sprint 45-degree turn left the recovery envelope');
      assert.ok(samples.every(s=>s.stage!==null),'Sprint 45-degree turn lost its Carry stage');
     }
     // Whole-window projection includes lawful progress after a 45°
     // turn. Separate pre-redirection drift and actual contact failure.
     const firstCanonical=samples.find(s=>s.tick===episode.firstRedirectTick);
     const beforeTight=firstTightTouch??last;
     const ready=samples.filter(s=>s.strikeReady),exclusive=samples.filter(s=>s.exclusiveStart);
     const rejected=exclusive.filter(s=>!s.applied);
     const rejectionCounts={};
     for(const s of rejected)rejectionCounts[s.rejection??'unreported']=(rejectionCounts[s.rejection??'unreported']??0)+1;
     const stages={};
     for(const s of samples)stages[s.stage??'none']=(stages[s.stage??'none']??0)+1;
     console.log('ME-893 TURN ANGLE MATRIX '+JSON.stringify({phase,angleDeg,shotSide,requestTick:121,
      observedTicks:samples.length,entryBallSpeedMps,entryPlayerSpeedMps:episode.entryPlayerSpeedMps,
      minPlayerSpeedMps:episode.minPlayerSpeedMps,firstTouchTick:episode.firstTouchTick,
      canonicalRedirectTick:episode.firstRedirectTick,firstTightTouchTick:firstTightTouch?.tick??null,
      firstJointAlignment15DegTick:firstJoint?.tick??null,firstJointRestTick:firstJointRest?.tick??null,
      firstOutsideRecoveryTick:firstOutside?.tick??null,outsideRecoveryTicks:samples.filter(s=>s.gap>1.35).length,
      peakGapM:episode.peakGapM,peakOldLineBallM:episode.peakOldLineBallM,peakOldLinePlayerM:episode.peakOldLinePlayerM,
      appliedTicks:samples.filter(s=>s.applied).map(s=>s.tick),stages,
      suspendedTicks:samples.filter(s=>s.looseContinuation!==null).map(s=>s.tick),
      peakNativeWorldStepSpeedMps:Math.max(...samples.map(s=>s.postWorldStepVelocity?Math.hypot(s.postWorldStepVelocity.x,s.postWorldStepVelocity.y):0)),
      solverOnlyOverspeedTicks:samples.filter(s=>s.solverTouches>0&&!s.applied&&s.ballSpeed>7.2).map(s=>s.tick),
      final:last}));
     console.log('ME-893 TURN ANGLE CONTACT '+JSON.stringify({phase,angleDeg,shotSide,
      acceptedTicks:samples.filter(s=>s.accepted).length,brakeTicks:samples.filter(s=>s.brakeRequested).length,
      strikeReadyTicks:ready.length,readyWithoutExclusiveStartTicks:ready.filter(s=>!s.exclusiveStart).length,
      withdrawalPendingTicks:samples.filter(s=>s.withdrawalPending===true).length,
      readyWithWithdrawalPendingTicks:ready.filter(s=>s.withdrawalPending===true).length,
      readyWithSelectedFootTicks:ready.filter(s=>s.selectedCarryFoot!==null).length,
      exclusiveStartTicks:exclusive.map(s=>s.tick),rejectedExclusiveStartTicks:rejected.map(s=>s.tick),
      rejectionCounts,activeContactTicks:samples.filter(s=>s.active.length>0).length,
      solverTouchTicks:samples.filter(s=>s.solverTouches>0).map(s=>s.tick),
      firstReadyTick:ready[0]?.tick??null,
      oldLineBallAtCanonicalRedirectM:firstCanonical?.oldLineBallM??null,
      oldLineBallAtTightOrEndM:beforeTight.oldLineBallM,
      oldLinePlayerAtTightOrEndM:beforeTight.oldLinePlayerM,
      tightDriftCensored:firstTightTouch===undefined}));
     // Focus detailed trace on the observed failures, with both rotations.
     // Emit one compact row at each transition/contact and every 15 ticks,
     // rather than a single log entry that could be truncated.
     if(angleDeg===180||phase==='sprint'){
      for(const [j,s] of samples.entries()){
       const p=samples[j-1];
       if(j===0||j===samples.length-1||s.tick%15===0||s.applied||s.started.length||s.ended.length||
        !p||p.stage!==s.stage||p.strikeReady!==s.strikeReady||p.brakeRequested!==s.brakeRequested||
        p.withdrawalPending!==s.withdrawalPending||p.selectedCarryFoot!==s.selectedCarryFoot||
        (p.gap>1.35)!==(s.gap>1.35)||
        (phase==='sprint'&&angleDeg===135&&[p?.ballSpeed,s.ballSpeed,samples[j+1]?.ballSpeed].some(speed=>speed>7.2))){
        console.log('ME-893 TURN ANGLE CONTACT SAMPLE '+JSON.stringify({phase,angleDeg,shotSide,...s}));
       }
      }
     }
     // A temporary overspeed remains ordinary pursuit. Recover the old
     // witness only when live eligibility returns; no fabricated Carry.
     if(phase==='sprint'&&angleDeg===135){
      assert.ok(firstTightTouch&&firstJoint,'Sprint 135-degree turn must retain directional progress');
      assert.equal(firstOutside,undefined,'Sprint 135-degree turn left recovery envelope');
      for(const [j,s] of samples.entries()){
       if(s.stage===null){
        const p=samples[j-1];
        assert.ok(p&&p.ballSpeed>7.2,'missing Carry after the ball returned within speed eligibility');
        assert.equal(s.movementKind,'approach-ball');
        assert.ok(s.looseContinuation?.witnessTick>0,'overspeed must retain old movement provenance');
        assert.equal(s.applied,false);assert.equal(s.strikeReady,false);assert.equal(s.witnessTick,null);
       }
       if(j>0&&samples[j-1].looseContinuation&&s.stage!==null){
        assert.equal(s.witnessTick,samples[j-1].looseContinuation.witnessTick);
        assert.equal(s.looseContinuation,null);
       }
      }
      assert.notEqual(last.stage,null,'Sprint 135-degree turn did not regain a Carry cycle');
      // V45 measured both rotations without a solver-only overspeed or
      // suspended Carry. Keep this scenario sentinel separate from the
      // general overspeed fallback above; no global ball-speed cap.
      assert.ok(samples.every(s=>s.postWorldStepVelocity&&
       [s.postWorldStepVelocity.x,s.postWorldStepVelocity.y].every(Number.isFinite)),
       'Sprint 135-degree turn requires actual native world-step velocity evidence');
      assert.ok(samples.every(s=>s.stage!==null&&s.looseContinuation===null),
       'Sprint 135-degree turn must retain continuous Carry on the V45 reference scenario');
      assert.ok(samples.every(s=>!(s.solverTouches>0&&!s.applied&&
       (Math.hypot(s.postWorldStepVelocity.x,s.postWorldStepVelocity.y)>7.2||s.ballSpeed>7.2))),
       'Sprint 135-degree turn must not reproduce solver-only overspeed');
      assert.ok(samples.some(s=>s.applied&&s.tick>firstJoint.tick),
       'Sprint 135-degree turn must regain authenticated contact after joint alignment');
     }
     // V42 native evidence: an actual stop-and-restart reversal at every
     // pace, with retained recovery and a subsequent authenticated touch.
     // Preserve the existing envelope; no new physical limits or authority.
     if(angleDeg===180){
      assert.ok(firstJointRest&&firstCanonical&&firstTightTouch&&firstJoint,'reversal must arrest and recover direction');
      assert.ok(firstJointRest.tick<firstCanonical.tick&&firstJointRest.tick<firstTightTouch.tick,'reversal must redirect after joint rest');
      assert.ok(samples.filter(s=>s.applied&&s.tick>firstJointRest.tick).length>=2,'reversal must regain subsequent authenticated contact');
      assert.equal(firstOutside,undefined,'reversal left the recovery envelope');
      assert.ok(samples.every(s=>s.stage!==null),'reversal lost its Carry stage');
     }
    }finally{lab.dispose();}
   }
  }
 }
});

test('#893 scoped directional Carry LAB routes custom attributes through real native actions',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const profiles=[
  {speed:25,agility:25,dribbling:25,technique:25},
  {speed:90,agility:75,dribbling:25,technique:25},
  {speed:25,agility:75,dribbling:90,technique:90},
  {speed:90,agility:90,dribbling:90,technique:90}
 ];
 const opts={carryRunwayStart:true,bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')};
 assert.throws(()=>createCurrentActionLab(R,'carry-solo',{...opts,bodyRelativeCarryStance:false,soloCarryPlayerAttributes:profiles[0]}),TypeError);
 assert.throws(()=>createCurrentActionLab(R,'carry-solo',{...opts,nativeSoleBrakeTrial:true,soloCarryPlayerAttributes:profiles[0]}),TypeError);
 assert.throws(()=>createCurrentActionLab(R,'carry-solo',{...opts,soloCarryPlayerAttributes:{...profiles[0],speed:100}}),RangeError);
 const profileContacts=new Map(profiles.map(attrs=>[attrs,0]));
 for(const shotSide of ['home','away'])for(const phase of ['control','moderate','sprint']){
  const dir=shotSide==='home'?1:-1;
  for(const attrs of profiles)for(const angle of phase==='sprint'?[135,180]:[135]){
   const rad=angle*Math.PI/180;
   const heading=angle===180?{x:-dir,y:0}:{x:dir*Math.cos(rad),y:dir*Math.sin(rad)};
   const lab=createCurrentActionLab(R,'carry-solo',{...opts,shotSide,soloCarryPlayerAttributes:attrs});
   try{
    assert.throws(()=>lab.step(),TypeError);
    let touches=0,afterTurn=0,peakGap=0,missing=0;
    const samples=[];
    for(let i=0;i<540;i++){
     const f=lab.step(i<120?carryTurnLabIntent(shotSide,i,phase):{phase,heading,stop:false});
     const o=f.carryMovementObservation;
     assert.equal(f.physicsTick,i+1);
     assert.deepEqual(f.soloCarryPhase.carryPlayerAttributes,attrs);
     assert.equal(f.soloCarryPhase.lockedPhase,undefined);
     assert.ok([o.playerSpeedMps,o.ballSpeedMps,o.gapM].every(Number.isFinite));
     assert.ok(o.playerStepM===null||o.playerStepM<=8/60+1e-5);
     if(o.appliedCarryAction){
      assert.deepEqual(f.action.decisionContext?.nativeCarryTouch?.phaseProposal?.attributes,attrs);
      assert.equal(f.action.nativeShoeContactVerified,true);touches++;if(i>=120)afterTurn++;
     }
     if(i>=120){
      peakGap=Math.max(peakGap,o.gapM);
      const decision=f.smallSidedMovementDecisions.find(d=>d.id===o.actorId),cycle=decision?.carryCycle;
       const dynamics=f.soloNativeFeet?.dynamics,feet=f.nativePairedFootEvidence?.[o.actorId];
       const pre=dynamics?.preStepBallVelocityMps,post=dynamics?.postStepBallVelocityMps;
       assert.ok([pre?.x,pre?.y,post?.x,post?.y].every(Number.isFinite),'profile trace requires native world-step velocity');
       if(!cycle)missing++;
       samples.push({tick:f.physicsTick,stage:cycle?.stage??null,kind:decision?.kind??null,
        witness:cycle?.witnessTick??null,loose:decision?.carryLooseContinuation??null,
        gap:o.gapM,runner:o.playerSpeedMps,pre:Math.hypot(pre.x,pre.y),post:Math.hypot(post.x,post.y),final:o.ballSpeedMps,
        applied:o.appliedCarryAction,solver:o.solverCarryTouches,starts:feet?.started??[],active:feet?.active??[],
        exclusive:feet?.exclusivePhysicalStart===true,rejection:f.physicalRejectionAudit?.noActionReason??null,
        impulse:o.appliedCarryAction?f.action?.impulseNs??null:null,
        proposalTarget:o.appliedCarryAction?f.action?.decisionContext?.nativeCarryTouch?.phaseProposal?.calibratedTargetSpeedMps??null:null});
     }
    }
    profileContacts.set(attrs,profileContacts.get(attrs)+touches);
    assert.equal(samples.length,420);
    assert.ok(afterTurn>0,'every measured profile scenario regained an authenticated action in V49');
    assert.ok(peakGap<=1.35,'profile scenario exceeded the existing recovery envelope');
    const missingIndices=samples.map((s,i)=>s.stage===null?i:-1).filter(i=>i>=0);
    const overspeed=samples.filter(s=>s.post>7.2||s.final>7.2);
    const episode=lab.snapshot().carryTurnEpisode;
    console.log('ME-893 TURN PROFILE '+JSON.stringify({shotSide,phase,angle,attrs,touches,afterTurn,peakGap,missing,
     firstRedirectTick:episode?.firstRedirectTick??null,alignedMovingTicks:episode?.alignedMovingTicks??null,
     peakNativeSpeed:Math.max(...samples.map(s=>s.post)),peakFinalSpeed:Math.max(...samples.map(s=>s.final)),
     solverOnlyOverspeedTicks:overspeed.filter(s=>s.solver>0&&!s.applied).map(s=>s.tick),
     overspeedTicks:overspeed.map(s=>s.tick),missingTicks:missingIndices.map(i=>samples[i].tick)}));
    // Detailed bounded windows distinguish a solver speed spike, an added
    // impulse, and normal suspension/recovery. No new physical threshold.
    const windows=new Set();
    for(const i of missingIndices)for(let k=Math.max(0,i-2);k<=Math.min(samples.length-1,i+2);k++)windows.add(k);
    for(const s of overspeed){const i=s.tick-samples[0].tick;for(let k=Math.max(0,i-1);k<=Math.min(samples.length-1,i+1);k++)windows.add(k);}
    for(const i of [...windows].sort((a,b)=>a-b))
     console.log('ME-893 TURN PROFILE WINDOW '+JSON.stringify({shotSide,phase,angle,speed:attrs.speed,dribbling:attrs.dribbling,...samples[i]}));
    // V51 native matrix observed continuous Carry and no eligibility overspeed.
    // Keep diagnostic windows above these assertions for any future failure.
    assert.equal(missing,0,'V51 continuous Carry regression across measured profiles');
    assert.deepEqual(overspeed.map(s=>s.tick),[],'V51 measured profile exceeded existing witnessed speed eligibility');
   }finally{lab.dispose();}
  }
 }
 for(const [attrs,touches] of profileContacts)assert.ok(touches>0,'No authenticated profile action: '+JSON.stringify(attrs));
});

test('#893 explicit reference-50 profile preserves the default native Turn trajectory',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const attrs={speed:50,agility:50,dribbling:50,technique:50};
 for(const shotSide of ['home','away']){
  const dir=shotSide==='home'?1:-1,phase='sprint';
  const opts={shotSide,carryRunwayStart:true,bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')};
  const baseline=createCurrentActionLab(R,'carry-solo',opts);
  let explicit;
  try{
   explicit=createCurrentActionLab(R,'carry-solo',{...opts,soloCarryPlayerAttributes:attrs});
   for(let i=0;i<540;i++){
    const intent=i<120?carryTurnLabIntent(shotSide,i,phase):{phase,heading:{x:-dir*Math.SQRT1_2,y:dir*Math.SQRT1_2},stop:false};
    const a=baseline.step(intent),b=explicit.step(intent);
    assert.deepEqual(b.ball,a.ball);
    assert.deepEqual(b.observedMovementPlayers,a.observedMovementPlayers);
    assert.deepEqual(b.carryMovementObservation,a.carryMovementObservation);
    assert.deepEqual(b.carryTurnEpisode,a.carryTurnEpisode);
   }
  }finally{explicit?.dispose();baseline.dispose();}
 }
});

test('UNI-02 existing contested low shot aim retains all actual opponents and ordinary power gates',()=>{
 for(const sign of [1,-1])for(const y of [-2.65,2.65]){
  const target={targetX:sign*52.5,targetY:y},position={x:sign*37,y:0,z:.11};
  const defender={role:'defender',x:sign*42,y:y*5/15.5};
  const keeper={role:'goalkeeper',x:sign*50,y:0};
  const input={target,position,profile:'low',ballRadiusM:.11,opponents:[defender,keeper]};
  const constrained=selectLabShotTarget({...input,requestedTargetY:y});
  assert.ok(constrained);assert.equal(constrained.opponentCount,2);
  assert.equal(constrained.targetY,y);assert.equal(constrained.candidateCount,1);
  assert.ok(constrained.laneClearanceM<1e-8);
  assert.equal(constrained.officialGoal,false);
  const c=calculateCurrentLabShotCalibration({...input,requestedTargetY:y,velocity:{x:0,y:0,z:0},massKg:.43,originalImpulseNs:{x:sign*4,y:0,z:0}});
  assert.equal(c.targetSelection.opponentCount,2);assert.equal(c.targetY,y);assert.equal(c.officialMatchAction,false);
  assert.throws(()=>selectLabShotTarget({...input,profile:'power',requestedTargetY:y}),TypeError);
  assert.throws(()=>selectLabShotTarget({...input,requestedTargetY:-y}),TypeError);
  assert.throws(()=>selectLabShotTarget({...input,target:{...target,targetY:3.5},requestedTargetY:3.5}),TypeError);
  // An ordinary request retains its full candidate set.
  assert.ok(selectLabShotTarget(input).candidateCount>1);
 }
});
