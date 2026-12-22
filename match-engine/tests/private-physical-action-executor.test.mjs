import {createNativeBallControlObserver} from '../src/isolated-dribble-touches.mjs';
// #480/#620: closed same-world Rapier source -> physical action impulse.
// Targeted tests are from real 22-actor Rapier shoes, not supplied START arrays.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,createEngine,BALL_RADIUS,canonicalSnapshot}
 from '../src/core.mjs';
import {INITIAL_PLAYERS,PLAYER_VERSION,PLAYER_DT,createPlayerMovement} from '../src/player-movement.mjs';
import {footProxyTransform} from '../src/player-foot-contact.mjs';
import {NATIVE_FUNDAMENTALS,createNativeFundamentalMask,nativeFundamentalAllowed,nativeLabFundamentalMask,nativeAerialSurfaceAllowed,createNativeDuelFundamentalMask,nativeDefensiveInterventionAllowed,nativePhysicalActionAllowed,nativeLabAerialSequence,nativeSequenceDeliveryAllowed,nativeSequenceAerialAllowed,nativeSequenceGroundMask,nativeFollowOnCarryAllowed,nativeKeeperSequenceDeliveryAllowed,nativeKeeperSequenceClaimAllowed,nativeKeeperSequenceInterrupted,selectNativeCrossProfile,nativeCrossTargetHeight,nativePendingDeliveryValid,nativeDeliveryFlight,nativeDeliveryGroundReceptionEligible} from '../src/native-fundamental-mask.mjs';
import {selectDefensiveIntervention} from '../src/defensive-intervention-selection.mjs';
import {planNativeCarryRollingTorque,createNativeActionRestriction,evaluateNativeActionRestriction,calculateNativeCrossImpulse,nativeOpenCarrySpacingAllowed,nativeExplicitCarryDirectionAllowed,nativeCarryBrakeContactAllowed,nativeCarryBrakeContactRejection,nativeGroundPassContactDirectionAllowed,nativeLoftedPassContactDirectionAllowed,createPrivatePhysicalActionExecutor} from '../src/private-physical-action-executor.mjs';

test('#900 native ground pass rejects a ray through the actual exclusive shoe, not backward passes in general',()=>{
 // Real HOME 1 pass at tick 210: next tick's same-shoe normal impulse
 // was 7.832287 Ns and reversed the requested ground delivery.
 for(const sign of [1,-1]){
  const id=sign===1?'away-4':'home-4';
  const ballPosition={x:sign*47.76232,y:sign*2.26599,z:.10805};
  const shoe={x:sign*47.58681869506836,y:sign*2.117241382598877,z:.09};
  const pair={actorId:id,independentColliders:2,exclusivePhysicalStart:true,
   started:['right'],active:['right'],exclusiveFootPosition:shoe};
  const contact={started:[id],active:[id],nativePairedFeet:{[id]:pair}};
  const choice={action:'pass',playerId:id,passTarget:{},impulseNs:{x:sign*-6.46325,y:sign*-4.57742,z:0}};
  const input={choice,contact,ballPosition,ballRadiusM:.11};
  const allowed=overrides=>nativeGroundPassContactDirectionAllowed({...input,...overrides});
  assert.equal(allowed({}),false);
  assert.equal(allowed({choice:{...choice,impulseNs:{x:sign*6.46325,y:sign*4.57742,z:0}}}),true);
  const opposite={...pair,exclusiveFootPosition:{x:2*ballPosition.x-shoe.x,y:2*ballPosition.y-shoe.y,z:shoe.z}};
  assert.equal(allowed({contact:{...contact,nativePairedFeet:{[id]:opposite}}}),true);
  assert.equal(allowed({choice:{...choice,impulseNs:{x:sign*4.57742,y:sign*-6.46325,z:0}}}),true);
  assert.equal(allowed({choice:{...choice,passTarget:{deliveryProfile:'lofted'}}}),true);
  for(const action of ['carry','shot','cross','clearance'])assert.equal(allowed({choice:{...choice,action}}),true);
  assert.equal(allowed({contact:{started:[id],active:[id]}}),true);
  assert.equal(allowed({contact:{...contact,active:[]}}),false);
  assert.equal(allowed({contact:{...contact,nativePairedFeet:{[id]:{...pair,exclusiveFootPosition:null}}}}),false);
  assert.equal(allowed({choice:{...choice,impulseNs:{x:0,y:0,z:0}}}),false);
 }
});

test('#900 lofted launch must separate from the real contacting shoe manifold',()=>{
 // Measured away/0 tick 329 from exact 8e9e606: 5.9658 Ns at
 // the next tick, despite the horizontal recovery of the contacting foot.
 for(const sign of [1,-1]){
  const id=sign===1?'home-6':'away-6';
  const ballPosition={x:sign*-15.13522,y:sign*-25.29042,z:.10374};
  const shoe={x:sign*-15.033915519714355,y:sign*-25.082763671875,z:.09};
  const contact={tick:329,started:[id],active:[id],nativePairedFeet:{[id]:{
   actorId:id,independentColliders:2,exclusivePhysicalStart:true,started:['left'],active:['left'],exclusiveFootPosition:shoe}}};
  const n={x:sign*.3611787259578705,y:sign*.9324953556060791,z:-.0014872252941131592};
  const pair={id,beganThisTick:true,collisionActive:true,manifolds:[{normalWorld:n,geometricContacts:1,solverContacts:1}]};
  const solver={tick:329,pairs:[pair]};
  const choice={action:'pass',playerId:id,passTarget:{deliveryProfile:'lofted'}};
  const calibration={impulseNs:{x:sign*2.58512,y:sign*8.2998,z:5.30678}};
  const ballMassKg=.43,ballVelocity={x:sign*(3.78189-2.58512/.43),y:sign*(13.19889-8.2998/.43),z:11.92658-5.30678/.43};
  const input={choice,contact,solver,ballPosition,ballVelocity,ballMassKg,calibration};
  const allowed=overrides=>nativeLoftedPassContactDirectionAllowed({...input,...overrides});
  assert.equal(allowed({}),false);
  assert.equal(allowed({solver:{...solver,pairs:[{...pair,manifolds:[{...pair.manifolds[0],normalWorld:{x:-n.x,y:-n.y,z:-n.z}}]}]}}),false);
  assert.equal(allowed({ballVelocity:{x:0,y:0,z:0},calibration:{impulseNs:{x:-sign*2,y:-sign*3,z:4}}}),true);
  assert.equal(allowed({ballVelocity:{x:0,y:0,z:0},calibration:{impulseNs:{x:0,y:0,z:4}}}),true);
  assert.equal(allowed({solver:{...solver,tick:328}}),true);
  assert.equal(allowed({solver:{...solver,pairs:[{...pair,manifolds:[]}]}}),true);
  assert.equal(allowed({contact:{...contact,active:[]}}),false);
  assert.equal(allowed({choice:{...choice,passTarget:{}}}),true);
  for(const action of ['carry','shot','cross'])assert.equal(allowed({choice:{...choice,action}}),true);
 }
});

test('UME-05E isolated technical constraints filter the same native decision without creating actions',()=>{
 for(const [actor,receiver] of [['home-10','home-9'],['away-4','away-7'],['home-2','home-6']]){
  for(const [action,vertical,z] of [['pass','ground',0],['cross','lofted',1],['shot','any',0.4]]){
   const recipientId=action==='shot'?null:receiver;
   const limit=createNativeActionRestriction({action,actorId:actor,recipientId,vertical});
   const target=action==='pass'?{passTarget:{recipientId}}:action==='cross'?{crossTarget:{recipientId}}:{};
   const choice={action,playerId:actor,impulseNs:{x:1,y:0,z},...target};
   assert.equal(evaluateNativeActionRestriction(limit,choice,0),true);
   assert.equal(evaluateNativeActionRestriction(limit,null,0),false);
   assert.equal(evaluateNativeActionRestriction(limit,choice,1),false);
   assert.equal(evaluateNativeActionRestriction(limit,{...choice,action:'carry'},0),false);
   assert.equal(evaluateNativeActionRestriction(limit,{...choice,playerId:receiver},0),false);
   if(action!=='shot'){
    assert.equal(evaluateNativeActionRestriction(limit,{...choice,passTarget:{recipientId:actor},crossTarget:{recipientId:actor}},0),false);
    assert.equal(evaluateNativeActionRestriction(limit,{...choice,impulseNs:{x:1,y:0,z:action==='pass'?1:0}},0),false);
   }
   assert.equal(evaluateNativeActionRestriction(null,choice,1),true);
  }
 }
 assert.throws(()=>createNativeActionRestriction({action:'pass',actorId:'home-10'}),/Bounded/);
 assert.throws(()=>createNativeActionRestriction({action:'shot',actorId:'home-10',maxActions:2}),/Bounded/);
});
import {createPrivateRapierFootContactBridge,hasExclusiveNativeShoeStart} from '../src/rapier-foot-contact-bridge.mjs';
import {createNativeAerialHead} from '../src/small-sided-native-body-guard.mjs';

const mirrorScenario=team=>{
 const actor=INITIAL_PLAYERS.find(p=>p.id===team+'-10');
 const pose=footProxyTransform(actor);
 const x=pose.x+0.20*Math.cos(actor.facingRad);
 const y=pose.y+0.20*Math.sin(actor.facingRad);
 return Object.freeze({preset:'roll',seed:'action-source-'+team,
  x,y,z:0,vx:0,vy:0,vz:0});
};
const d3=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

test('closed original selector kicks real Rapier ball only after an exclusive HOME/AWAY shoe START', {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const team of ['home','away']){
  const scenario=mirrorScenario(team);
  const physical=createEngine(R,scenario,{
   diagnosticPlayerFootContactsEnabled:true,
   diagnosticAutonomousFixtureActionEnabled:true
  });
  const physicsOnly=createEngine(R,scenario,{
   diagnosticPlayerFootContactsEnabled:true
  });
  const replay=createEngine(R,scenario,{
   diagnosticPlayerFootContactsEnabled:true,
   diagnosticAutonomousFixtureActionEnabled:true
  });
  try{
   const playerFrame=createPlayerMovement().step(scenario);
   const peerFrame=createPlayerMovement().step(scenario);
   const duplicateFrame=createPlayerMovement().step(scenario);
   assert.equal(physical.uniformAutonomousActionSnapshot(),null);
   assert.equal(physical.physicalRejectionAuditSnapshot(),null);
   const after=physical.step(playerFrame);
   const noImpulse=physicsOnly.step(peerFrame);
   const again=replay.step(duplicateFrame);
   const contacts=physical.footContactSnapshot();
   const a=physical.uniformAutonomousActionSnapshot();
   const audit=physical.physicalRejectionAuditSnapshot();
   assert.deepEqual(contacts.started,[team+'-10'],
    'the real current Rapier collider, never supplied geometry, must fire START');
   assert.deepEqual(contacts.active,[team+'-10']);
   assert.equal(a?.tick,1);
   assert.equal(a?.playerId,team+'-10');
   assert.equal(a?.action,'pass','existing uniform original policy chose a real pass');
   assert.equal(a?.physicalTrigger,'same-tick-real-rapier-shoe-start');
   assert.equal(a?.actionSource,'internal-uniform-22-player-ai');
   assert.equal(a?.actualPhysicsImpulseApplied,true);
   assert.equal(a?.appliedByRapier,true);
   assert.equal(a?.officialMatchAction,false);
   assert.equal(a?.officialMatchPossession,false);
   assert.equal(a?.officialMatchResult,null);
   assert.equal(a?.passTarget?.physicalPassAttemptOnly,true);
   assert.equal(a?.passTarget?.passCompleted,false);
   assert.equal(a?.physicalPrerequisites?.exclusiveShoeStart,true);
   assert.equal(a?.physicalPrerequisites?.originalPhysicalGuardsPassed,true);
   assert.equal(audit.actionSelected,true);
   assert.equal(audit.passedInputGates,true);
   assert.equal(audit.actorId,team+'-10');
   assert.ok(Object.isFrozen(a)&&Object.isFrozen(audit));
   assert.ok(d3(after.ball.velocity,noImpulse.ball.velocity)>1,
    'a real 2.4 Ns post-collision impulse must change genuine Rapier ball velocity');
   assert.equal(canonicalSnapshot(after),canonicalSnapshot(again));
   assert.deepEqual(a,replay.uniformAutonomousActionSnapshot());
   assert.equal(physicsOnly.uniformAutonomousActionSnapshot,undefined);
   assert.equal(noImpulse.tick,1);
   assert.throws(()=>physical.step({...playerFrame,tick:3}),TypeError);
   assert.equal(physical.snapshot().tick,1,
    'rejected stale frame must not mutate the original real physical state');
   const reset=physical.reset();
   try{
    assert.equal(reset.uniformAutonomousActionSnapshot(),null);
    assert.equal(reset.footContactSnapshot().tick,0);
   }finally{reset.dispose();}
  }finally{
   physical.dispose();physicsOnly.dispose();replay.dispose();
  }
 }
});

test('actions are explicit opt-in, cannot be enabled without genuine shoe source or official result',async()=>{
 const R=await initializeRapier(rapier);
 const s=mirrorScenario('home');
 assert.throws(()=>createEngine(R,s,{
  diagnosticAutonomousFixtureActionEnabled:true
 }),TypeError);
 assert.throws(()=>createEngine(R,s,{
  diagnosticAutonomousCarryEnabled:true,
  diagnosticPlayerFootContactsEnabled:true
 }),TypeError);
 assert.throws(()=>createEngine(R,s,{
  diagnosticPlayerFootContactsEnabled:true,
  diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticAutonomousCarryEnabled:'true'
 }),TypeError);
 const normal=createEngine(R,s);
 try{
  assert.equal(normal.footContactSnapshot,undefined);
  assert.equal(normal.uniformAutonomousActionSnapshot,undefined);
  assert.equal(normal.physicalRejectionAuditSnapshot,undefined);
  assert.equal(normal.step().tick,1);
 }finally{normal.dispose();}
});

test('ME-01-QA U-01F1: explicit fundamental masks never grant an action or mutate capabilities',()=>{
 const cases=[
  [{id:'pass-pair'},['pass','reception']],
  [{id:'pass-pair',movingReceiver:true},['pass','reception','carry']],
  [{id:'cross-pair'},['cross','reception']],
  [{id:'shot-solo'},['shot']],
  [{id:'carry-solo'},['carry']],
  [{id:'dribble-1v1'},['carry']],
  [{id:'dribble-1v1',directedDribble:true},['carry','tackle','interception','clearance','standing-tackle','sliding-tackle','shoulder-challenge']],
  [{id:'pass-pair',interceptionStart:true},['pass','interception','carry','reception']],
  [{id:'defender-1v1',blockStart:true},['shot','save','block']],
  [{id:'keeper-1v1',keeperSingleShot:true},['carry','shot','save']],
  [{id:'full-field-native',collective:true},NATIVE_FUNDAMENTALS],
  [{id:'dribble-1v1',collective:true},['carry','tackle','interception','clearance','standing-tackle','sliding-tackle','shoulder-challenge']],
  [{id:'header-pair',collective:true},['cross','header','header-shot','header-pass','header-clearance']],
  [{id:'chest-control',collective:true},['cross','aerial-control','carry']],
  [{id:'aerial-foot-control',collective:true},['aerial-control','carry']],
  [{id:'aerial-duel',collective:true},['header','header-shot','header-pass','header-clearance','carry']],
  [{id:'volley-solo',collective:true},['cross','volley']],
  ...['lofted-pass','lofted-short','lofted-switch'].map(id=>[{id,collective:true},['pass','reception','aerial-control','carry']]),
  ...['keeper-high-cross','keeper-high-intercept'].map(id=>[{id,collective:true},['cross','save','pass','clearance']]),
  [{},NATIVE_FUNDAMENTALS]
 ];
 for(const [config,expected] of cases){
  const mask=nativeLabFundamentalMask(config);
  assert.ok(Object.isFrozen(mask));
  assert.deepEqual(mask,NATIVE_FUNDAMENTALS.filter(a=>expected.includes(a)));
  for(const kind of NATIVE_FUNDAMENTALS)assert.equal(nativeFundamentalAllowed(mask,kind),expected.includes(kind));
  assert.equal(nativeFundamentalAllowed(mask,'invented-contact'),false);
  assert.equal(nativeFundamentalAllowed(mask,null),false);
 }
 const empty=createNativeFundamentalMask([]);
 for(const kind of NATIVE_FUNDAMENTALS)assert.equal(nativeFundamentalAllowed(empty,kind),false);
 const input=['pass'];const mask=createNativeFundamentalMask(input);input.push('shot');
 assert.deepEqual(mask,['pass']);
 assert.throws(()=>createNativeFundamentalMask(['pass','pass']),/Unique/);
 assert.throws(()=>createNativeFundamentalMask(['unknown']),/Unique/);
 assert.throws(()=>createNativeFundamentalMask('pass'),/Unique/);
});

test('ME-01-QA U-01F3a: aerial surface capabilities are independent from ground shot',()=>{
 for(let bits=0;bits<16;bits++){
  const kinds=['header','volley','shot','aerial-control'];
  const mask=createNativeFundamentalMask(kinds.filter((_,i)=>bits&(1<<i)));
  assert.equal(nativeAerialSurfaceAllowed(mask,'head'),!!(bits&1));
  assert.equal(nativeAerialSurfaceAllowed(mask,'chest'),!!(bits&8));
  assert.equal(nativeAerialSurfaceAllowed(mask,'foot'),!!(bits&8)||!!(bits&2));
  assert.equal(nativeAerialSurfaceAllowed(mask,'unknown'),false);
 }
});

test('ME-01-QA U-01F3b: defense permissions precede selection, never grant evidence',()=>{
 const kinds=['standing-tackle','sliding-tackle','shoulder-challenge','interception','block'];
 for(const [profile,allowed] of [['standing',['standing-tackle']],['sliding',['sliding-tackle']],['shoulder',['shoulder-challenge']],['interception',['interception']],['mixed',kinds.slice(0,4)]]){
  const mask=createNativeDuelFundamentalMask(profile);
  for(const kind of kinds)assert.equal(nativeDefensiveInterventionAllowed(mask,kind),allowed.includes(kind));
  for(const kind of kinds.slice(0,2))assert.equal(nativePhysicalActionAllowed(mask,{action:'tackle',defensiveTarget:{intervention:kind}}),allowed.includes(kind));
  const input={actorId:'home-2',shoulder:{sideOn:true,parallel:true},standing:{kind:'tackle'},sliding:{},interception:{reachable:true},ballGapM:.5,allowedFundamentals:mask};
  const picked=selectDefensiveIntervention(input);
  assert.ok(allowed.includes(picked.kind));assert.equal(picked.physicalContactProven,false);
  assert.equal(selectDefensiveIntervention({...input,unavailable:true}).kind,'none');
  assert.equal(selectDefensiveIntervention({...input,activeSlide:true}).kind,allowed.includes('sliding-tackle')?'sliding-tackle':'none');
  assert.equal(selectDefensiveIntervention({...input,context:'pass'}).kind,allowed.includes('interception')?'interception':'none');
  assert.equal(selectDefensiveIntervention({...input,context:'shot',block:{}}).kind,'none');
 }
 const blockMask=nativeLabFundamentalMask({id:'defender-1v1',blockStart:true});
 assert.equal(selectDefensiveIntervention({actorId:'away-2',context:'shot',block:{},allowedFundamentals:blockMask}).kind,'block');
 assert.equal(selectDefensiveIntervention({actorId:'away-2',context:'shot',allowedFundamentals:blockMask}).kind,'none');
 assert.equal(nativePhysicalActionAllowed(createNativeFundamentalMask(['tackle']),{action:'tackle'}),false);
 assert.throws(()=>createNativeDuelFundamentalMask('invalid'),/Known/);
});

test('ME-01-QA U-01F4: aerial sequence permissions require real delivery provenance',()=>{
 for(const side of ['home','away'])for(const id of ['header-pair','chest-control','volley-solo','lofted-pass','lofted-short','lofted-switch']){
  const seq=nativeLabAerialSequence({id,side}),mask=nativeLabFundamentalMask({id,collective:true});
  const choice={playerId:seq.actorId,team:side,action:seq.kind,[seq.kind==='pass'?'passTarget':'crossTarget']:{recipientId:seq.recipientId,deliveryProfile:'lofted',loftedProfile:seq.profile}};
  const delivery={kind:seq.kind,actorId:seq.actorId,recipientId:seq.recipientId,team:side,profile:seq.profile,tick:3,airborne:true,actualPhysicsImpulseApplied:true};
  const contact={actorId:seq.recipientId,team:side,surface:seq.surface,contactStarted:true,actualNativeSolverContact:true,sameOriginalRapierWorld:true,incomingVelocity:{z:-1}};
  assert.equal(nativeSequenceDeliveryAllowed(seq,choice),true);
  assert.equal(nativeSequenceDeliveryAllowed(seq,{...choice,playerId:seq.recipientId}),false);
  assert.equal(nativeSequenceAerialAllowed(seq,delivery,contact,12),true);
  for(const patch of [{actualPhysicsImpulseApplied:false},{airborne:false},{actorId:seq.recipientId},{recipientId:seq.actorId},{tick:12},{tick:-200}])
   assert.equal(nativeSequenceAerialAllowed(seq,{...delivery,...patch},contact,12),false);
  for(const patch of [{actorId:seq.actorId},{contactStarted:false},{actualNativeSolverContact:false},{sameOriginalRapierWorld:false},{surface:'other'},{incomingVelocity:{z:1}}])
   assert.equal(nativeSequenceAerialAllowed(seq,delivery,{...contact,...patch},12),false);
  assert.equal(nativeSequenceAerialAllowed(seq,null,contact,12),false);
  assert.deepEqual(nativeSequenceGroundMask(mask,seq,seq.actorId,false),[seq.kind]);
  assert.deepEqual(nativeSequenceGroundMask(mask,seq,seq.recipientId,false),[]);
  assert.deepEqual(nativeSequenceGroundMask(mask,seq,seq.actorId,true),[]);
  // ME01-F step 1: after the real delivery only the addressed recipient
  // may act on the ground, and only by the carry its own mask permits.
  const followOn=mask.includes('carry')?['carry']:[];
  assert.deepEqual(nativeSequenceGroundMask(mask,seq,seq.recipientId,true),followOn);
  assert.equal(nativeFollowOnCarryAllowed(mask,seq,{playerId:seq.recipientId,action:'carry'}),followOn.length===1);
  assert.equal(nativeFollowOnCarryAllowed(mask,seq,{playerId:seq.actorId,action:'carry'}),false);
  assert.equal(nativeFollowOnCarryAllowed(mask,seq,{...choice,playerId:seq.recipientId}),false);
  assert.equal(nativeFollowOnCarryAllowed(mask,null,{playerId:seq.recipientId,action:'carry'}),false);
  if(seq.profile)assert.equal(nativeSequenceDeliveryAllowed(seq,{...choice,passTarget:{...choice.passTarget,loftedProfile:'wrong'}}),false);
  assert.equal(nativeFundamentalAllowed(mask,'shot'),false);
 }
 assert.equal(nativeLabAerialSequence({id:'aerial-duel'}),null);
 assert.equal(nativeSequenceAerialAllowed(null,null,null,0),true);
});

test('ME-01-QA U-01F4b: high hand sequence requires the authorized actual cross',()=>{
 for(const side of ['home','away'])for(const id of ['keeper-high-cross','keeper-high-intercept']){
  const seq=nativeLabAerialSequence({id,side}),mask=nativeLabFundamentalMask({id,collective:true});
  const cross={tick:3,action:'cross',team:side,playerId:seq.actorId,crossTarget:{recipientId:seq.recipientId},appliedByRapier:true,actualPhysicsImpulseApplied:true};
  const delivery={tick:3,airborne:true};
  assert.equal(seq.keeperId,(side==='home'?'away':'home')+'-1');
  assert.deepEqual(nativeSequenceGroundMask(mask,seq,seq.actorId,false),['cross']);
  assert.deepEqual(nativeSequenceGroundMask(mask,seq,seq.recipientId,false),[]);
  assert.deepEqual(nativeSequenceGroundMask(mask,seq,seq.actorId,true),[]);
  assert.equal(nativeKeeperSequenceDeliveryAllowed(seq,cross,4),true);
  for(const patch of [{tick:2},{playerId:seq.recipientId},{team:'other'},{actualPhysicsImpulseApplied:false},{appliedByRapier:false},{crossTarget:{recipientId:seq.actorId}}])
   assert.equal(nativeKeeperSequenceDeliveryAllowed(seq,{...cross,...patch},4),false);
  assert.equal(nativeKeeperSequenceClaimAllowed(seq,seq.keeperId,delivery,5),true);
  assert.equal(nativeKeeperSequenceClaimAllowed(seq,seq.actorId,delivery,5),false);
  assert.equal(nativeKeeperSequenceClaimAllowed(seq,seq.keeperId,{...delivery,airborne:false},5),false);
  assert.equal(nativeKeeperSequenceClaimAllowed(seq,seq.keeperId,null,5),false);
  assert.equal(nativeKeeperSequenceClaimAllowed(seq,seq.keeperId,delivery,3),false);
  assert.equal(nativeKeeperSequenceClaimAllowed(seq,seq.keeperId,delivery,184),false);
  assert.equal(nativeKeeperSequenceClaimAllowed(seq,seq.keeperId,delivery,5,{conflict:true}),false);
  assert.equal(nativeKeeperSequenceInterrupted(seq,[],[seq.actorId],[]),false);
  assert.equal(nativeKeeperSequenceInterrupted(seq,[seq.actorId],[seq.actorId],[]),true);
  assert.equal(nativeKeeperSequenceInterrupted(seq,[],[seq.recipientId],[]),true);
  assert.equal(nativeKeeperSequenceInterrupted(seq,[],[],[seq.recipientId]),true);
 }
 assert.equal(nativeKeeperSequenceClaimAllowed(null,'home-1',null,0),true);
 assert.equal(nativeKeeperSequenceInterrupted(null,['home-2'],['home-2'],['home-2']),false);
});

test('ME-01-QA U-02c1: shared cross profile and range formula',()=>{
 const full=createNativeFundamentalMask(),ground=nativeLabFundamentalMask({id:'cross-pair'});
 assert.equal(selectNativeCrossProfile(full),'head');
 assert.equal(selectNativeCrossProfile(ground),'landing');
 assert.equal(selectNativeCrossProfile(ground,'head'),null);
 for(const [id,surface,profile,height] of [['header-pair','head','head',1.95],['chest-control','chest','chest',1.35],['volley-solo','foot','foot',.85],['keeper-high-cross','glove','head',1.95]]){
  const mask=nativeLabFundamentalMask({id,collective:true});
  assert.equal(selectNativeCrossProfile(mask,surface),profile);
  assert.equal(nativeCrossTargetHeight(profile,.11),height);
 }
 for(const direction of [1,-1])for(const distanceM of [8,20,40]){
  const args={origin:{z:.11},massKg:.43,target:{distanceM},originalImpulseNs:{x:direction*2,y:1,z:1.5}};
  const result=['landing','foot','chest','head'].map(profile=>calculateNativeCrossImpulse({...args,profile}));
  for(const [i,p] of result.entries()){
   assert.ok(p.scale>=1&&p.scale<=3.8);
   assert.equal(p.targetZ,[.11,.85,1.35,1.95][i]);
   assert.ok(Math.abs(p.contactTargetZ-[.155,.85,1.35,1.95][i])<1e-10);
   assert.equal(p.originalImpulseNs,args.originalImpulseNs);
   assert.equal(p.officialMatchAction,false);
   if(i)assert.ok(p.scale>=result[i-1].scale);
  }
  assert.equal(calculateNativeCrossImpulse({...args,profile:null}),null);
  assert.equal(calculateNativeCrossImpulse({...args,profile:'head',originalImpulseNs:{x:0,y:0,z:1}}),null);
 }
});

test('ME-01-QA U-02d5: pending delivery expires and cannot survive competing contact',()=>{
 for(const actorId of ['home-10','away-10']){
  const recipientId=actorId.replace('-10','-9'),delivery={tick:20,actorId,recipientId};
  for(const offset of [-1,0,1,179,180,181]){
   const valid=offset>0&&offset<=180;
   assert.equal(nativePendingDeliveryValid(delivery,20+offset),valid);
   assert.equal(nativePendingDeliveryValid(delivery,20+offset,{shoeActive:[actorId]}),valid);
   assert.equal(nativePendingDeliveryValid(delivery,20+offset,{shoeActive:[recipientId]}),false);
   assert.equal(nativePendingDeliveryValid(delivery,20+offset,{shoeStarts:[recipientId],shoeActive:[recipientId]}),valid);
   assert.equal(nativePendingDeliveryValid(delivery,20+offset,{shoeStarts:[recipientId],shoeActive:[recipientId],conflict:true}),false);
  }
 }
 assert.equal(nativePendingDeliveryValid(null,21),false);
});

// Component acceptance only: stationary canonical actors, one real Rapier
// world, native paired shoes and head controller, actual shared executor.
// No fabricated START arrays, policy result or manually applied test impulse.
test('ME-01-QA U-02e2: mirrored physical header subtypes and ground clearance require genuine exclusive sources',{timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const team of ['home','away'])for(const kind of ['header-shot','header-pass','header-clearance','clearance'])for(const permitted of [true,false]){
  const dir=team==='home'?1:-1,actorId=team+'-10',mateId=team+'-9',ground=kind==='clearance';
  const x=dir*(kind==='header-shot'?45:kind==='header-pass'?0:-42);
  const activeIds=kind==='header-pass'?[actorId,mateId]:[actorId];
  const players=INITIAL_PLAYERS.map(p=>p.id===actorId?{...p,x,y:0,vx:0,vy:0,facingRad:dir===1?0:Math.PI}:p.id===mateId&&kind==='header-pass'?{...p,x:x+dir*14,y:5,vx:0,vy:0}:p);
  const actor=players.find(p=>p.id===actorId);
  const world=new R.World({x:0,y:0,z:ground?0:-9.81});world.timestep=PLAYER_DT;
  const origin=ground?{x:x+dir*.30,y:0,z:BALL_RADIUS}:{x,y:0,z:3};
  const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(origin.x,origin.y,origin.z).setLinvel(0,0,ground?0:-2).setCcdEnabled(true));
  const collider=world.createCollider(R.ColliderDesc.ball(BALL_RADIUS).setMass(.43).setRestitution(0),body);
  const bridge=createPrivateRapierFootContactBridge(R,world,collider,players,{activePlayerIds:activeIds,isolatedPhysicalBodies:true,nativeCarryStride:true});
  const head=ground?null:createNativeAerialHead(R,world,collider,actor);
  const mask=permitted?(ground?['clearance']:['header',kind]):[];
  const executor=createPrivatePhysicalActionExecutor({ballBody:body,shoeBridge:bridge,ballRadiusM:BALL_RADIUS,activePlayerIds:activeIds,allowPhysicalCarry:true,physicalBodyGuardEnabled:true,nativeActionPolicy:true,latestLabDynamics:true,allowedFundamentals:mask});
  const sample=()=>({position:{...body.translation()},velocity:{...body.linvel()}});
  const control=createNativeBallControlObserver(activeIds,activeIds,mask);
  try{
   let observed=false;
   for(let tick=1;tick<=60;tick++){
    const frame={version:PLAYER_VERSION,tick,timeS:tick*PLAYER_DT,players},prior=sample();
    bridge.prepare(frame,tick,prior);
    head?.prepare(actor,tick,prior);
    world.step(bridge.eventQueue);
    const post=sample(),shoe=bridge.observe(tick,prior,post).collision,headState=head?.observe(tick)??null;
    const result=executor.apply(tick,frame,{collectiveControl:control.snapshot(),priorNativeBall:prior,...(head?{aerialEvidence:[headState],suppressPhysicalBodyContact:headState.contact}:{})});
    const headActive=headState?.contact?[actorId]:[],headStarts=headState?.contactStarted?[actorId]:[];
    control.observe({tick,players,ball:sample(),starts:shoe.started,active:shoe.active,bodyStarts:headStarts,bodyActive:headActive,headStarts,headActive,exclusiveShoeStart:hasExclusiveNativeShoeStart(shoe,shoe.started[0]),action:result.action});
    const start=ground?hasExclusiveNativeShoeStart(shoe,actorId):headState.contactStarted&&headState.actualNativeSolverContact&&!shoe.active.length;
    if(!start){assert.equal(result.action,null);continue;}
    observed=true;
    const a=result.action;
    if(!permitted){assert.equal(a,null);assert.deepEqual(sample().velocity,post.velocity);break;}
    assert.equal(a?.action,ground?'clearance':kind.slice(7));
    assert.equal(a.playerId,actorId);assert.equal(a.tick,tick);
    assert.equal(a.actualPhysicsImpulseApplied,true);assert.equal(a.appliedByRapier,true);
    assert.equal(a.officialMatchAction,false);
    if(!ground){assert.equal(a.nativeExclusiveHeadStart,true);assert.equal(a.actualNativeSolverContact,true);assert.ok(Math.hypot(...Object.values(a.impulseNs))<=5+1e-8);}
    if(kind==='header-pass')assert.equal(a.recipientId,mateId);
    const actual=sample().velocity;
    assert.ok(dir*actual.x>0,'actual ball exits in the authorized attacking direction');
    assert.ok(d3(actual,post.velocity)>.01);
    if(!ground)assert.deepEqual(actual,a.after);
    else for(const axis of ['x','y','z'])assert.ok(Math.abs((actual[axis]-post.velocity[axis])*body.mass()-a.impulseNs[axis])<1e-5,'ground impulse must match the measured velocity change');
    break;
   }
   assert.ok(observed,team+'/'+kind+'/'+permitted+' requires actual native START');
  }finally{executor.dispose();bridge.dispose();world.free();}
 }
});

test('ME-01-QA U-03c: real pre-solver descent survives receiving collision; no fake delivery',()=>{
 for(const team of ['home','away'])for(const kind of ['pass','cross']){
  const launch={kind,team,tick:3,actorId:team+'-10',recipientId:team+'-9',lofted:true,airborne:false,descending:false,actualPhysicsImpulseApplied:true};
  const rising=nativeDeliveryFlight(launch,{position:{z:.85},velocity:{z:2}},.11);
  assert.equal(rising.airborne,true);assert.equal(rising.descending,false);
  assert.equal(nativeDeliveryGroundReceptionEligible(rising),false);
  const descending=nativeDeliveryFlight(rising,{position:{z:.35},velocity:{z:-2}},.11);
  assert.equal(nativeDeliveryGroundReceptionEligible(descending),true);
  const after=nativeDeliveryFlight(descending,{position:{z:.14},velocity:{z:2}},.11);
  assert.equal(nativeDeliveryGroundReceptionEligible(after),true);
  assert.equal(nativeDeliveryGroundReceptionEligible({...after,actualPhysicsImpulseApplied:false}),false);
  assert.equal(nativeDeliveryGroundReceptionEligible({...launch,lofted:false}),kind==='pass');
  assert.equal(nativeDeliveryFlight(launch,{position:{z:NaN},velocity:{z:-2}},.11),launch);
  assert.equal(launch.airborne,false);
 }
 assert.equal(nativeDeliveryGroundReceptionEligible(null),false);
});


test('ME-01 shared open Carry spacing does not block different actors or other actions',()=>{
 const choice={action:'carry',playerId:'home-10',decisionContext:{nativeCarryTouch:{phaseProposal:{phase:'sprint'}}}};
 const lastCarry={actorId:'home-10',tick:50};
 for(const tick of [62,67,68,69])assert.equal(nativeOpenCarrySpacingAllowed({choice,lastCarry,lastActionTick:50,tick}),tick>=68);
 assert.equal(nativeOpenCarrySpacingAllowed({choice:{...choice,playerId:'away-10'},lastCarry,lastActionTick:50,tick:62}),true);
 assert.equal(nativeOpenCarrySpacingAllowed({choice:{...choice,action:'pass'},lastCarry,lastActionTick:50,tick:62}),true);
 assert.equal(nativeOpenCarrySpacingAllowed({choice,lastCarry,lastActionTick:55,tick:62}),true);
 assert.equal(nativeOpenCarrySpacingAllowed({choice:{...choice,decisionContext:{}},lastCarry,lastActionTick:50,tick:62}),true);
});

test('#893 brake rejects rear, ambiguous or energy-increasing native shoe contacts',()=>{
 for(const dir of [-1,1]){
  const id=dir===1?'home-10':'away-10';
  const ballPosition={x:0,y:0,z:.11},ballVelocity={x:dir*2,y:0,z:0};
  const pair={actorId:id,independentColliders:2,exclusivePhysicalStart:true,
   started:['left'],active:['left'],exclusiveFootPosition:{x:dir*.22,y:0,z:.09}};
  const contact={started:[id],active:[id],nativePairedFeet:{[id]:pair}};
  const choice={action:'carry',playerId:id,impulseNs:{x:-dir*.43,y:0,z:0},
   decisionContext:{nativeCarryTouch:{carryIntent:{stop:true}}}};
  const input={choice,contact,ballPosition,ballVelocity,ballMassKg:.43,ballRadiusM:.11};
  const allowed=overrides=>nativeCarryBrakeContactAllowed({...input,...overrides});
  assert.equal(allowed({}),true);
  assert.equal(allowed({contact:{...contact,nativePairedFeet:{[id]:{...pair,exclusiveFootPosition:{x:-dir*.22,y:0,z:.09}}}}}),false);
  assert.equal(allowed({contact:{...contact,nativePairedFeet:{[id]:{...pair,exclusiveFootPosition:{x:0,y:.22,z:.09}}}}}),false);
  assert.equal(allowed({contact:{...contact,active:[]}}),false);
  assert.equal(allowed({choice:{...choice,impulseNs:{x:dir*.43,y:0,z:0}}}),false);
  assert.equal(allowed({choice:{...choice,impulseNs:{x:-dir*1.1,y:0,z:0}}}),false);
  assert.equal(allowed({ballPosition:{...ballPosition,z:.3}}),false);
  assert.equal(allowed({choice:{...choice,decisionContext:{}}}),true);
 }
});

test('#893 explicit turn contact rejects pulling the sphere through a rear or side shoe',()=>{
 for(const dir of [-1,1]){
  const id=dir===1?'home-10':'away-10';
  const ballPosition={x:0,y:0,z:.11};
  const pair={actorId:id,independentColliders:2,exclusivePhysicalStart:true,
   started:['left'],active:['left'],exclusiveFootPosition:{x:0,y:-dir*.22,z:.09}};
  const contact={started:[id],active:[id],nativePairedFeet:{[id]:pair}};
  const choice={action:'carry',playerId:id,impulseNs:{x:0,y:dir*.4,z:0},
   decisionContext:{nativeCarryTouch:{carryIntent:{phase:'control',heading:{x:0,y:dir},stop:false}}}};
  const args={choice,contact,ballPosition,ballRadiusM:.11};
  assert.equal(nativeExplicitCarryDirectionAllowed(args),true);
  assert.equal(nativeExplicitCarryDirectionAllowed({...args,choice:{...choice,impulseNs:{x:0,y:-dir*.4,z:0}}}),false);
  assert.equal(nativeExplicitCarryDirectionAllowed({...args,choice:{...choice,impulseNs:{x:dir*.4,y:0,z:0}}}),false);
  assert.equal(nativeExplicitCarryDirectionAllowed({...args,contact:{...contact,active:[]}}),false);
  assert.equal(nativeExplicitCarryDirectionAllowed({...args,ballPosition:{...ballPosition,z:.3}}),false);
  assert.equal(nativeExplicitCarryDirectionAllowed({...args,choice:{...choice,decisionContext:{}}}),true);
 }
});

test('#893 braking rejection evidence distinguishes physical causes without changing permission',()=>{
 for(const dir of [-1,1]){
  const id=dir===1?'home-10':'away-10';
  const ballPosition={x:0,y:0,z:.11},ballVelocity={x:dir*2,y:0,z:0};
  const pair={actorId:id,independentColliders:2,exclusivePhysicalStart:true,
   started:['left'],active:['left'],exclusiveFootPosition:{x:dir*.22,y:0,z:.09}};
  const contact={started:[id],active:[id],nativePairedFeet:{[id]:pair}};
  const choice={action:'carry',playerId:id,impulseNs:{x:-dir*.43,y:0,z:0},
   decisionContext:{nativeCarryTouch:{carryIntent:{stop:true}}}};
  const input={choice,contact,ballPosition,ballVelocity,ballMassKg:.43,ballRadiusM:.11};
  const cases=[
   [{},null],
   [{contact:{...contact,active:[]}},'no-exclusive-start'],
   [{ballVelocity:{...ballVelocity,x:dir*.1}},'ball-already-slow'],
   [{ballVelocity:{...ballVelocity,z:.3}},'not-grounded-horizontal'],
   [{contact:{...contact,nativePairedFeet:{[id]:{...pair,exclusiveFootPosition:{x:-dir*.22,y:0,z:.09}}}}},'shoe-not-on-incoming-side'],
   [{choice:{...choice,impulseNs:{x:dir*.43,y:0,z:0}}},'impulse-not-separating'],
   [{choice:{...choice,impulseNs:{x:-dir*1.1,y:0,z:0}}},'would-reverse-ball'],
   [{choice:{...choice,impulseNs:{x:-dir*.01,y:0,z:0}}},'impulse-too-small']
  ];
  for(const [changes,reason] of cases){
   const sample={...input,...changes};
   assert.equal(nativeCarryBrakeContactRejection(sample),reason);
   assert.equal(nativeCarryBrakeContactAllowed(sample),reason===null);
  }
  assert.equal(nativeCarryBrakeContactRejection({...input,choice:{...choice,decisionContext:{}}}),null);
 }
});


test('#893 a genuine braking contact can remove rolling spin after linear arrest',()=>{
 for(const dir of [-1,1]){
  const radius=.11,mass=.43,speed=1.44,inertia=2/3*mass*radius**2;
  const args={impulseNs:{x:-dir*mass*speed,y:0,z:0},position:{z:radius},velocity:{x:0,y:0,z:0},
   angularVelocity:{x:0,y:dir*speed/radius,z:0},principalInertia:{x:inertia,y:inertia,z:inertia},ballRadiusM:radius};
  assert.equal(planNativeCarryRollingTorque(args),null,'legacy propulsion-only path unchanged');
  const result=planNativeCarryRollingTorque({...args,brake:true});
  assert.ok(result);
  assert.ok(Math.abs(args.angularVelocity.y+result.torqueImpulseNms.y/inertia)<1e-8,'remove residual rolling slip without reverse spin');
  assert.ok(result.effectiveLeverArmM<=.75*radius+1e-9);
  assert.equal(planNativeCarryRollingTorque({...args,brake:true,angularVelocity:{x:0,y:0,z:0}}),null);
 }
});
