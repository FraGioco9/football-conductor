// Physical shoe-contact extraction from #481: genuine Rapier 3D evidence.
// This is an isolated validation fixture, NOT a second gameplay runtime,
// shooter, pass completion, tackle decision or official possession source.
import test from 'node:test';
import {SOLE_BRAKE_RETRY_SPACING_TICKS,advanceNativeSoleBrakeTrial,proposeNativeSoleBrakeShoe,proposeNativeSoleBrakeBody} from '../src/native-sole-brake-policy.mjs';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,createEngine,canonicalSnapshot,
 BALL_RADIUS,BALL_MASS_KG,BALL_INERTIA_KG_M2,GRAVITY,nativeBallGroundContactProfile}
 from '../src/core.mjs';
import {INITIAL_PLAYERS,PLAYER_DT,PLAYER_VERSION,createPlayerMovement}
 from '../src/player-movement.mjs';
import {FOOT_CONTACT_VERSION,FOOT_CONTACT_HALF_LENGTH_M,
 FOOT_CONTACT_HALF_WIDTH_M,FOOT_CONTACT_HALF_HEIGHT_M,
 FOOT_CONTACT_ROUNDING_M,FOOT_CONTACT_CENTER_HEIGHT_M,FOOT_CONTACT_FRICTION,
 FOOT_CONTACT_RESTITUTION,initialFootPositions,footProxyTransform,
 validateFootContactFrame,boundNativeShoeCenterStep,boundNativeShoeElevationStep,
 NATIVE_SHOE_MAX_CENTER_HEIGHT_M,NATIVE_SHOE_MAX_VERTICAL_MPS} from '../src/player-foot-contact.mjs';
import {advanceFreePlayerKinematics,advancePlayerOrientation} from '../src/individual-kinematics.mjs';
import {referenceRunningLimits} from '../src/running-capacity.mjs';
import {createSmallSidedNativeBodyGuard} from '../src/small-sided-native-body-guard.mjs';
import {createPrivateRapierFootContactBridge,usesNativePairedShoeBridge,hasExclusiveNativeShoeStart,nativeNeutralShoePositions,nativeCarryStartsWithNeutralStance,nativeLowDeliveryShoeTarget,nativeLowDeliverySupportStance,nativeReceivingSupportRecovery,nativeWidenedReceivingSupport,planNativeFirstTimeFootRecovery,nativeFirstTimeRecoveryTarget,nativePassShoeRecoveryTarget,nativeShoeContactProfile,nativePairedCarryReadout} from '../src/rapier-foot-contact-bridge.mjs';
import {createFootContactTimeline,FOOT_CONTACT_TIMELINE_VERSION}
 from '../src/player-foot-contact-timeline.mjs';
import {summarizeFootSolverEvidence,FOOT_SOLVER_EVIDENCE_VERSION}
 from '../src/player-foot-contact-solver.mjs';

test('#900 post-pass shoe recovery removes only a closing inward step, mirrored and bounded',()=>{
 for(const sign of [1,-1]){
  const facingRad=sign===1?0:Math.PI;
  const previous={x:sign*0.2,y:0,facingRad};
  const from=footProxyTransform(previous);
  const ball={position:{x:from.x-sign*.23,y:0,z:.11},velocity:{x:sign*-1,y:0,z:0}};
  const closing={...previous,x:previous.x-sign*.09,y:.025};
  const recovered=nativePassShoeRecoveryTarget(closing,previous,ball);
  const after=footProxyTransform(recovered);
  assert.ok(Math.abs(after.x-from.x)<1e-10);
  assert.ok(Math.abs(after.y-from.y-.025)<1e-10);
  assert.ok(Math.hypot(after.x-from.x,after.y-from.y)<=7/60);
  assert.equal(recovered.facingRad,facingRad);
  assert.ok(Object.isFrozen(recovered));
  const away={...previous,x:previous.x+sign*.09};
  assert.equal(nativePassShoeRecoveryTarget(away,previous,ball),away);
  assert.equal(nativePassShoeRecoveryTarget(closing,previous,{...ball,velocity:{x:sign*-12,y:0,z:0}}),closing);
  assert.equal(nativePassShoeRecoveryTarget(closing,previous,null),closing);
  assert.equal(nativePassShoeRecoveryTarget(closing,previous,{...ball,position:from}),closing);
 }
});

const ordered=items=>Object.freeze(INITIAL_PLAYERS.filter(p=>
 items.has(p.id)).map(p=>p.id));

function realRapierFootStep(R,team){
 const actor=INITIAL_PLAYERS.find(p=>p.id===team+'-10');
 const facing=footProxyTransform(actor);
 const ballAt={
  x:facing.x+0.20*Math.cos(actor.facingRad),
  y:facing.y+0.20*Math.sin(actor.facingRad),z:BALL_RADIUS
 };
 const world=new R.World(GRAVITY);
 world.timestep=PLAYER_DT;
 const queue=new R.EventQueue(true);
 try{
  world.createCollider(R.ColliderDesc.cuboid(52.5,34,0.2)
   .setTranslation(0,0,-0.2).setFriction(0.65));
  const body=world.createRigidBody(R.RigidBodyDesc.dynamic()
   .setTranslation(ballAt.x,ballAt.y,ballAt.z)
   .setCcdEnabled(true));
  const ball=world.createCollider(R.ColliderDesc.ball(BALL_RADIUS)
   .setMassProperties(BALL_MASS_KG,{x:0,y:0,z:0},
    {x:BALL_INERTIA_KG_M2,y:BALL_INERTIA_KG_M2,z:BALL_INERTIA_KG_M2},
    {w:1,x:0,y:0,z:0})
   .setFriction(0.45).setRestitution(0.62),body);
  const shoes=new Map(),lookup=new Map();
  for(const p of INITIAL_PLAYERS){
   const pose=footProxyTransform(p);
   const foot=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(pose.x,pose.y,pose.z).setRotation(pose.rotation));
   const collider=world.createCollider(R.ColliderDesc.roundCuboid(
    FOOT_CONTACT_HALF_LENGTH_M,FOOT_CONTACT_HALF_WIDTH_M,
    FOOT_CONTACT_HALF_HEIGHT_M,FOOT_CONTACT_ROUNDING_M)
    .setFriction(FOOT_CONTACT_FRICTION)
    .setRestitution(FOOT_CONTACT_RESTITUTION)
    .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS|
     R.ActiveEvents.CONTACT_FORCE_EVENTS),foot);
   shoes.set(p.id,{body:foot,collider});
   lookup.set(collider.handle,p.id);
  }
  assert.equal(shoes.size,22);
  const mover=createPlayerMovement();
  const frame=mover.step({x:ballAt.x,y:ballAt.y});
  const feet=validateFootContactFrame(frame,1,initialFootPositions());
  for(let i=0;i<feet.length;i++){
   const pose=footProxyTransform(feet[i]),shoe=shoes.get(INITIAL_PLAYERS[i].id);
   shoe.body.setNextKinematicTranslation({x:pose.x,y:pose.y,z:pose.z});
   shoe.body.setNextKinematicRotation(pose.rotation);
  }
  const preBall={position:{...body.translation()},velocity:{...body.linvel()}};
  world.step(queue); // only Rapier, NOT distance-derived or invented contact
  const starts=new Set(),ends=new Set();
  queue.drainCollisionEvents((a,b,began)=>{
   const other=a===ball.handle?b:b===ball.handle?a:null;
   const id=lookup.get(other);
   if(!id)return; // reject shoe-shoe collisions and floor contacts
   if(began)starts.add(id);else ends.add(id);
  });
  const collision=Object.freeze({
   version:FOOT_CONTACT_VERSION,tick:1,
   started:ordered(starts),ended:ordered(ends),active:ordered(starts),
   onsetBallDeltaVelocityMps:starts.size?Math.hypot(
    body.linvel().x-preBall.velocity.x,
    body.linvel().y-preBall.velocity.y,
    body.linvel().z-preBall.velocity.z):null
  });
  const timeline=createFootContactTimeline();
  const evidence=timeline.observe(collision,preBall,feet);
  const forces=[];
  queue.drainContactForceEvents(event=>{
   const a=event.collider1(),b=event.collider2();
   const other=a===ball.handle?b:b===ball.handle?a:null;
   const id=lookup.get(other);
   if(!id)return;
   const f=event.totalForce(),max=event.maxForceDirection();
   forces.push({id,totalForceWorldN:{x:f.x,y:f.y,z:f.z},
    totalForceMagnitudeN:event.totalForceMagnitude(),
    maxContactForceMagnitudeN:event.maxForceMagnitude(),
    maxContactForceDirectionWorld:{x:max.x,y:max.y,z:max.z}});
  });
  const manifolds=[];
  for(const p of INITIAL_PLAYERS){
   const shoe=shoes.get(p.id);
   world.contactPair(ball,shoe.collider,(m,flipped)=>{
    if(!m.numContacts()&&!m.numSolverContacts())return;
    const n=m.normal();
    manifolds.push({id:p.id,flipped,normalWorld:{x:n.x,y:n.y,z:n.z},
     geometricContacts:m.numContacts(),solverContacts:m.numSolverContacts()});
   });
  }
  const solver=summarizeFootSolverEvidence(collision,forces,manifolds);
  return Object.freeze({collision,evidence,solver,
   postBall:{x:body.translation().x,y:body.translation().y,
    z:body.translation().z}});
 }finally{queue.free();world.free();}
}

test('genuine Rapier 60Hz shoe START, immutable timeline and solver for HOME/AWAY',
 {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const team of ['home','away']){
  const first=realRapierFootStep(R,team);
  assert.equal(first.collision.tick,1);
  assert.deepEqual(first.collision.started,[team+'-10'],
   team+' shoe START must come exclusively from the real Rapier event queue');
  assert.deepEqual(first.collision.active,[team+'-10']);
  assert.deepEqual(first.collision.ended,[]);
  assert.equal(first.evidence.version,FOOT_CONTACT_TIMELINE_VERSION);
  assert.equal(first.evidence.tick,1);
  assert.equal(first.evidence.onsets.length,1);
  assert.equal(first.evidence.onsets[0].id,team+'-10');
  assert.equal(first.evidence.ongoing[0].observedTicks,1);
  assert.equal(first.solver.version,FOOT_SOLVER_EVIDENCE_VERSION);
  assert.equal(first.solver.tick,1);
  assert.ok(first.solver.pairs.some(p=>p.id===team+'-10'));
  assert.ok(Object.isFrozen(first.collision));
  assert.ok(Object.isFrozen(first.evidence));
  assert.ok(Object.isFrozen(first.solver));
  assert.deepEqual(realRapierFootStep(R,team),first,
   'independent 22-foot Rapier source must replay deterministically');
 }
});

test('foot-contact frame refuses spoofed actor, time gap and impossible teleport',()=>{
 const mover=createPlayerMovement();
 const frame=mover.step({x:0,y:0}),previous=initialFootPositions();
 assert.equal(validateFootContactFrame(frame,1,previous).length,22);
 const spoof={...frame,players:frame.players.map((p,i)=>
  i===0?{...p,id:'forged-player'}:p)};
 assert.throws(()=>validateFootContactFrame(spoof,1,previous),TypeError);
 assert.throws(()=>validateFootContactFrame(frame,2,previous),TypeError);
 const teleport={...frame,players:frame.players.map((p,i)=>
  i===0?{...p,x:p.x+20}:p)};
 assert.throws(()=>validateFootContactFrame(teleport,1,previous),TypeError);
 const timeline=createFootContactTimeline();
 assert.throws(()=>timeline.observe({
  version:FOOT_CONTACT_VERSION,tick:1,
  started:['home-10'],active:[],ended:[]
 },{position:{x:0,y:0,z:BALL_RADIUS},
  velocity:{x:0,y:0,z:0}},previous),RangeError);
 // Shape validation is not authentication of an externally supplied list.
 // Only the private closed Rapier producer may provide true shoe authority.
});

test('opt-in production core reuses ONE genuine Rapier world for shoe events, default remains off',
 {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const team of ['home','away']){
  const actor=INITIAL_PLAYERS.find(p=>p.id===team+'-10');
  const pose=footProxyTransform(actor);
  const x=pose.x+0.20*Math.cos(actor.facingRad);
  const y=pose.y+0.20*Math.sin(actor.facingRad);
  const scenario={preset:'roll',seed:'contact-core-'+team,
   x,y,z:0,vx:0,vy:0,vz:0};
  const ordinary=createEngine(R,scenario);
  const withShoes=createEngine(R,scenario,{
   diagnosticPlayerFootContactsEnabled:true
  });
  const replay=createEngine(R,scenario,{
   diagnosticPlayerFootContactsEnabled:true
  });
  try{
   assert.equal('footContactSnapshot' in ordinary,false);
   assert.equal('footContactSnapshot' in withShoes,true);
   assert.equal(withShoes.footContactSnapshot().tick,0);
   assert.throws(()=>ordinary.step({
    version:'claimed-shoe-frame',tick:1
   }),TypeError,'ordinary accepted core rejects external shoe frames');
   const mover=createPlayerMovement();
   const moverReplay=createPlayerMovement();
   const one=mover.step({x,y});
   const two=moverReplay.step({x,y});
   const frame=withShoes.step(one);
   const echo=replay.step(two);
   const feed=withShoes.footContactSnapshot();
   assert.equal(frame.tick,1);
   assert.equal(feed.tick,1);
   assert.deepEqual(feed.started,[team+'-10'],
    'source MUST be current genuine internal Rapier collider START');
   assert.deepEqual(feed.active,[team+'-10']);
   assert.deepEqual(withShoes.footContactTimelineSnapshot().onsets
    .map(x=>x.id),[team+'-10']);
   assert.equal(withShoes.footContactSolverSnapshot().tick,1);
   assert.equal(withShoes.footContactSolverSnapshot().pairs
    .some(x=>x.id===team+'-10'),true);
   assert.equal(canonicalSnapshot(frame),canonicalSnapshot(echo));
   assert.deepEqual(feed,replay.footContactSnapshot());
   assert.throws(()=>withShoes.step({
    ...one,tick:3
   }),TypeError,'stale/forged next-tick frame must not advance Rapier');
   assert.equal(withShoes.snapshot().tick,1);
   assert.equal(ordinary.step().tick,1);
   assert.equal('footContactSnapshot' in ordinary,false);
   assert.equal(ordinary.snapshot().version,frame.version);
   const restarted=withShoes.reset();
   try{
    assert.equal(restarted.footContactSnapshot().tick,0);
    assert.equal(restarted.snapshot().tick,0);
   }finally{restarted.dispose();}
  }finally{
   ordinary.dispose();
   withShoes.dispose();
   replay.dispose();
  }
 }
});

test('ME-01-QA U-01E3: paired bridge eligibility and physical foot authorization',()=>{
 for(const team of ['home','away']){
  const id=team+'-10',ids=[id],pair={actorId:id,independentColliders:2,exclusivePhysicalStart:true,started:['right'],active:['right']};
  assert.equal(usesNativePairedShoeBridge({activePlayerIds:ids}),true);
  assert.equal(usesNativePairedShoeBridge({activePlayerIds:ids,soloCarryAdapter:true}),true);
  assert.equal(usesNativePairedShoeBridge({activePlayerIds:ids,firstTimeShot:true}),true);
  assert.equal(usesNativePairedShoeBridge({activePlayerIds:[]}),false);
  assert.equal(usesNativePairedShoeBridge({}),false);
  const c={started:ids,active:ids,nativePairedFeet:{[id]:pair}};
  assert.equal(hasExclusiveNativeShoeStart(c,id),true);
  for(const invalid of [{actorId:'other'},{independentColliders:1},{started:['other'],active:['other']},{started:null},{active:[]},{exclusivePhysicalStart:false}]){
   assert.equal(hasExclusiveNativeShoeStart({...c,nativePairedFeet:{[id]:{...pair,...invalid}}},id),false);
  }
  assert.equal(hasExclusiveNativeShoeStart({...c,nativePairedFeet:null},id),false);
 }
});

test('ME-01-QA U-01E3: selected native actors have exactly two physical shoe colliders each', {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const team of ['home','away']){
  for(const count of [1,2,7,22]){
   const active= count===22?INITIAL_PLAYERS.map(p=>p.id):INITIAL_PLAYERS.filter(p=>p.team===team).slice(0,count).map(p=>p.id);
   const world=new R.World(GRAVITY);
   let bridge;
   try{
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0,0,4));
    const ball=world.createCollider(R.ColliderDesc.ball(BALL_RADIUS),body);
    bridge=createPrivateRapierFootContactBridge(R,world,ball,INITIAL_PLAYERS,{activePlayerIds:active,nativeCarryStride:true,isolatedPhysicalBodies:count===22,fullFieldNative:count===22});
    assert.deepEqual(bridge.physicalColliderIds,INITIAL_PLAYERS.filter(p=>active.includes(p.id)).map(p=>p.id));
    assert.equal(bridge.physicalShoeColliderCount,2*count);
    assert.equal(world.colliders.len(),2*count+1);
   }finally{bridge?.dispose();world.free();}
  }
 }
});

test('ME-01-QA U-01E4: first-time recovery follows only the authenticated physical striking foot',()=>{
 for(const team of ['home','away'])for(const foot of ['left','right'])for(const direction of [-1,1]){
  const actorId=team+'-10',pose={x:team==='home'?30:-30,y:direction*.1,z:.09},ballPosition={x:pose.x,y:0,z:.11};
  const pair={actorId,independentColliders:2,exclusivePhysicalStart:true,started:[foot],active:[foot],exclusiveFootPosition:pose};
  const contact={started:[actorId],active:[actorId],nativePairedFeet:{[actorId]:pair}};
  const plan=planNativeFirstTimeFootRecovery({contact,actorId,ballPosition});
  assert.deepEqual(plan,{foot,direction});
  assert.equal(planNativeFirstTimeFootRecovery({contact:{...contact,nativePairedFeet:{[actorId]:{...pair,active:['left','right']}}},actorId,ballPosition}),null);
  assert.equal(planNativeFirstTimeFootRecovery({contact:{...contact,nativePairedFeet:{[actorId]:{...pair,exclusiveFootPosition:null}}},actorId,ballPosition}),null);
  let prev=pose;
  for(let age=1;age<=6;age++){
   const target=nativeFirstTimeRecoveryTarget(pose,foot,plan,age);
   assert.equal(target.x,pose.x);assert.equal(target.z,pose.z);
   assert.ok(Math.abs(target.y-prev.y)<=.100000001);
   assert.equal(nativeFirstTimeRecoveryTarget(pose,foot==='left'?'right':'left',plan,age),pose);
   prev=target;
  }
  assert.deepEqual(prev,pose);
  assert.equal(nativeFirstTimeRecoveryTarget(pose,foot,plan,7),pose);
 }
});

test('ME-01-QA U-01E5a: one common native ball, ground and shoe material',()=>{
 const normal=nativeBallGroundContactProfile();
 assert.deepEqual(normal,{groundRestitution:.62,ballRestitution:.62,groundFriction:.65,ballFriction:.45});
 assert.deepEqual(nativeShoeContactProfile(),{halfLengthM:.105,halfWidthM:.052,halfHeightM:.035,roundingM:.020,friction:.65,restitution:.12});
});

test('ME-01-QA U-01F7: paired carry diagnostic is a read-only projection of actual foot evidence',()=>{
 for(const team of ['home','away'])for(const foot of ['left','right']){
  const id=team+'-10',ids=[id];
  const pair=Object.freeze({actorId:id,independentColliders:2,started:[foot],active:[foot],ended:[],exclusivePhysicalStart:true});
  const readout=nativePairedCarryReadout(pair,{actorId:id,independentColliders:2,nativeObservedGaitFrequencyHz:2,exclusivePhysicalStart:false});
  assert.equal(readout.started,pair.started);assert.equal(readout.active,pair.active);
  assert.equal(readout.exclusivePhysicalStart,true);
  assert.equal(readout.source,'rapier-physical-collider-events');assert.ok(Object.isFrozen(readout));
  assert.equal(hasExclusiveNativeShoeStart({started:ids,active:ids,nativePairedFeet:{[id]:pair},nativeSoloFeet:readout},id),true);
  assert.equal(hasExclusiveNativeShoeStart({started:ids,active:ids,nativePairedFeet:{[id]:{...pair,active:['left','right']}},nativeSoloFeet:readout},id),false);
  assert.throws(()=>nativePairedCarryReadout(null,{actorId:id}),/Actual paired/);
 }
});

import {nativeActionCooldownTicks} from '../src/player-ball-uniform-autonomous-action.mjs';
import {nativeTimelineOnsetMotion} from '../src/player-foot-contact-timeline.mjs';

test('ME-01-QA U-01F7b: common paired cooldown and actual foot trajectory evidence',()=>{
 for(const situationId of ['carry-solo','dribble-1v1',null]){
  const isolatedDribbleContext=situationId?{situationId}:null;
  assert.equal(nativeActionCooldownTicks({pairedPhysicalSource:true,isolatedDribbleContext}),12);
  assert.equal(nativeActionCooldownTicks({pairedPhysicalSource:false,isolatedDribbleContext}),situationId?4:12);
 }
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,id=team+'-10';
  const ball={position:{x:dir,y:0},velocity:{x:0,y:0}};
  const before={x:0,y:0},after={x:dir*.1,y:0};
  const approaching=nativeTimelineOnsetMotion(ball,before,after,id);
  const separating=nativeTimelineOnsetMotion(ball,before,{x:-dir*.1,y:0},id);
  assert.ok(Math.abs(approaching.closingSpeedMps-6)<1e-9);
  assert.equal(approaching.separatingSpeedMps,0);
  assert.ok(Math.abs(separating.separatingSpeedMps-6)<1e-9);
  assert.equal(separating.closingSpeedMps,0);
  assert.equal(nativeTimelineOnsetMotion(ball,null,after,id).relativeSpeedMps,null);
  assert.equal(nativeTimelineOnsetMotion(ball,before,null,id).geometry,'ambiguous-native-feet');
 }
});

// Real paired contact liveness at the original elementary exercise start
// gaps. Reflection changes the leading anatomical foot, never the gate.
test('ME-01-QA U-03b: shared neutral stance produces exclusive real mirrored shoe START',{timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const team of ['home','away'])for(const gap of [.28,.30,.35]){
  const dir=team==='home'?1:-1,id=team+'-10';
  const actor=INITIAL_PLAYERS.find(p=>p.id===id);
  const neutral=nativeNeutralShoePositions(actor);
  assert.equal(neutral.leadFoot,dir===1?'right':'left');
  assert.deepEqual(footProxyTransform(neutral[neutral.leadFoot]),footProxyTransform(actor));
  const support=footProxyTransform(neutral[neutral.leadFoot==='left'?'right':'left']);
  const origin={x:actor.x+dir*gap,y:actor.y,z:BALL_RADIUS};
  assert.ok(Math.hypot(origin.x-support.x,origin.y-support.y)>BALL_RADIUS+Math.hypot(FOOT_CONTACT_HALF_LENGTH_M,FOOT_CONTACT_HALF_WIDTH_M)+FOOT_CONTACT_ROUNDING_M);
  const world=new R.World({x:0,y:0,z:0});world.timestep=PLAYER_DT;
  let bridge;
  try{
   const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(origin.x,origin.y,origin.z).setCcdEnabled(true));
   const collider=world.createCollider(R.ColliderDesc.ball(BALL_RADIUS).setMass(BALL_MASS_KG),body);
   bridge=createPrivateRapierFootContactBridge(R,world,collider,INITIAL_PLAYERS,{activePlayerIds:[id],nativeCarryStride:true,isolatedPhysicalBodies:true});
   const sample=()=>({position:{...body.translation()},velocity:{...body.linvel()}});
   const prior=sample();
   bridge.prepare({version:PLAYER_VERSION,tick:1,timeS:PLAYER_DT,players:INITIAL_PLAYERS},1,prior);
   world.step(bridge.eventQueue);
   const {collision,timeline,solver}=bridge.observe(1,prior,sample());
   assert.equal(bridge.physicalShoeColliderCount,2);
   assert.deepEqual(collision.started,[id]);assert.deepEqual(collision.active,[id]);
   assert.equal(hasExclusiveNativeShoeStart(collision,id),true);
   assert.deepEqual(collision.nativePairedFeet[id].started,[neutral.leadFoot]);
   assert.deepEqual(collision.nativePairedFeet[id].active,[neutral.leadFoot]);
   assert.equal(timeline.onsets[0].contactFoot,neutral.leadFoot);
   assert.ok(solver.pairs.some(p=>p.id===id&&p.beganThisTick&&p.manifolds.some(m=>m.solverContacts>0)));
  }finally{bridge?.dispose();world.free();}
 }
});

test('ME-01-QA U-03c: first-time paired recovery chooses side of actual outgoing trajectory',()=>{
 for(const dir of [1,-1])for(const lateral of [1,-1]){
  const id=dir===1?'home-10':'away-10',foot=dir===1?'right':'left';
  const contact={started:[id],active:[id],nativePairedFeet:{[id]:{actorId:id,independentColliders:2,exclusivePhysicalStart:true,started:[foot],active:[foot],exclusiveFootPosition:{x:dir*.20,y:lateral*.02,z:.09}}}};
  const ballPosition={x:0,y:0,z:.11},ballVelocity={x:dir*20,y:lateral*8,z:0};
  const legacy=planNativeFirstTimeFootRecovery({contact,actorId:id,ballPosition});
  const plan=planNativeFirstTimeFootRecovery({contact,actorId:id,ballPosition,ballVelocity});
  assert.equal(legacy.direction,lateral);assert.equal(plan.direction,-lateral);assert.equal(plan.foot,foot);
  let prev={x:0,y:0};
  for(let age=1;age<=6;age++){
   const next=nativeFirstTimeRecoveryTarget({x:0,y:0},foot,plan,age);
   assert.ok(Math.hypot(next.x-prev.x,next.y-prev.y)<=.100000001);
   assert.equal(nativeFirstTimeRecoveryTarget({x:0,y:0},foot==='left'?'right':'left',plan,age).y,0);
   prev=next;
  }
  assert.deepEqual(prev,{x:0,y:0});
  assert.equal(planNativeFirstTimeFootRecovery({contact,actorId:id,ballPosition,ballVelocity:{x:NaN,y:0}}),null);
 }
});

test('ME-01-QA U-04b: neutral receiving shoe follows bounded actual low descending delivery',()=>{
 for(const dir of [1,-1])for(const lateral of [1,-1]){
  const actor={x:dir*40,y:4,facingRad:dir===1?0:Math.PI};
  const stance=nativeNeutralShoePositions(actor),pose=stance[stance.leadFoot];
  const velocity={x:dir*8,y:lateral*14,z:-5};
  const ball={position:{x:actor.x-dir*.3,y:actor.y-lateral*.5,z:.5},velocity};
  const target=nativeLowDeliveryShoeTarget(pose,actor,ball);
  assert.ok(Math.abs(Math.hypot(target.x-pose.x,target.y-pose.y)-.12)<1e-10);
  assert.ok((target.x-pose.x)*velocity.x+(target.y-pose.y)*velocity.y>0);
  assert.equal(target.facingRad,pose.facingRad);
  const shallow=nativeLowDeliveryShoeTarget(pose,actor,{...ball,velocity:{...velocity,z:-1}});
  assert.ok(Math.abs(Math.hypot(shallow.x-pose.x,shallow.y-pose.y)-.06)<1e-10);
  for(const patch of [{position:{...ball.position,z:.11}},{position:{...ball.position,z:1.35}},{velocity:{...velocity,z:2}},{velocity:{x:.1,y:.1,z:-1}},{position:{...ball.position,y:actor.y+3}}])
   assert.equal(nativeLowDeliveryShoeTarget(pose,actor,{...ball,...patch}),pose);
 }
});

test('ME-01 shared neutral stance clears a nearby planted shoe without altering the striking foot',()=>{
 const profile=nativeShoeContactProfile(),radius=.11;
 for(const dir of [1,-1]){
  const actor={x:dir*30,y:2,facingRad:dir===1?0:Math.PI};
  const original=nativeNeutralShoePositions(actor),other=original.leadFoot==='left'?'right':'left';
  const support=footProxyTransform(original[other]);
  const ball={x:support.x+dir*.13,y:support.y,z:.11};
  const revised=nativeNeutralShoePositions(actor,ball,profile,radius);
  assert.deepEqual(revised[original.leadFoot],original[original.leadFoot]);
  assert.equal(revised.leadFoot,original.leadFoot);
  const next=footProxyTransform(revised[other]);
  assert.ok((support.x-next.x)*dir>0);
  assert.ok(Math.hypot(next.x-support.x,next.y-support.y)<=.14+1e-9);
  assert.ok(Math.abs(ball.x-next.x)>profile.halfLengthM+radius+profile.roundingM);
  assert.deepEqual(nativeNeutralShoePositions(actor,{...ball,z:2},profile,radius),original);
 }
});

test('ME-01 shared carry begins from planted stance only for a close stationary ground-ball start',()=>{
 const initial={observedSpeedMps:.10,observedBallSpeedMps:0,observedAheadM:.2574839094560593,observedLateralM:.026334599917754532};
 assert.equal(nativeCarryStartsWithNeutralStance(initial),true);
 assert.equal(nativeCarryStartsWithNeutralStance({...initial,observedLateralM:-initial.observedLateralM}),true);
 for(const patch of [{observedAheadM:.51},{observedAheadM:-.01},{observedLateralM:.40},{observedSpeedMps:.36},{observedBallSpeedMps:.36},{observedBallSpeedMps:NaN}])
  assert.equal(nativeCarryStartsWithNeutralStance({...initial,...patch}),false);
 assert.equal(nativeCarryStartsWithNeutralStance(null),false);
});

test('ME-01 neutral support clears measured close-start geometry in both directions',()=>{
 const profile=nativeShoeContactProfile(),radius=.11;
 for(const dir of [1,-1]){
  const actor={x:dir*32.63944230173715,y:-.9901461902540177,facingRad:dir===1?0:Math.PI};
  const ball={x:dir*32.896926211193204,y:-.9638115903362632,z:.11};
  const neutral=nativeNeutralShoePositions(actor),support=neutral.leadFoot==='left'?'right':'left';
  const corrected=nativeNeutralShoePositions(actor,ball,profile,radius);
  assert.equal(corrected.leadFoot,neutral.leadFoot);
  assert.deepEqual(corrected[neutral.leadFoot],neutral[neutral.leadFoot]);
  const original=footProxyTransform(neutral[support]),next=footProxyTransform(corrected[support]);
  assert.ok((original.x-next.x)*dir>0);
  assert.ok(Math.hypot(next.x-original.x,next.y-original.y)<=.14+1e-9);
  assert.ok(Math.abs(ball.x-next.x)>=profile.halfLengthM+radius+profile.roundingM+.034);
  assert.deepEqual(nativeNeutralShoePositions(actor,{...ball,z:2},profile,radius),neutral);
 }
});

test('ME-01 fast descending reception widens only the support shoe in advance',()=>{
 for(const dir of [1,-1]){
  const actor={x:dir*42,y:4,facingRad:dir===1?2.1112158270654806:Math.PI-2.1112158270654806};
  const stance=nativeNeutralShoePositions(actor),other=stance.leadFoot==='left'?'right':'left';
  const v={x:dir*8.6,y:-14.2,z:-6.3},z=1.5,eta=(v.z+Math.sqrt(v.z*v.z+19.62*(z-.25)))/9.81;
  const ball={position:{x:actor.x-v.x*eta,y:actor.y-v.y*eta,z},velocity:v};
  const wide=nativeLowDeliverySupportStance(stance,actor,ball);
  assert.equal(wide[stance.leadFoot],stance[stance.leadFoot]);
  assert.ok(Math.abs(Math.hypot(wide[other].x-stance[other].x,wide[other].y-stance[other].y)-.24)<1e-9);
  assert.equal(wide[other].facingRad,stance[other].facingRad);
  assert.equal(nativeLowDeliverySupportStance(stance,actor,{...ball,velocity:{...v,z:2}}),stance);
  assert.equal(nativeLowDeliverySupportStance(stance,actor,{...ball,position:{...ball.position,x:ball.position.x+4}}),stance);
  assert.equal(nativeLowDeliverySupportStance(stance,actor,{...ball,position:{...ball.position,z:.11}}),stance);
 }
});

test('ME-01 receiving support recovers only while the outgoing low ball remains nearby',()=>{
 for(const dir of [1,-1]){
  const player={x:dir*42,y:4},ball={position:{x:player.x+dir*.4,y:4,z:.24}};
  const args={until:100,tick:80,player,ball};
  assert.equal(nativeReceivingSupportRecovery(args),true);
  assert.equal(nativeReceivingSupportRecovery({...args,tick:101}),false);
  assert.equal(nativeReceivingSupportRecovery({...args,ball:{position:{...ball.position,x:player.x+dir*.9}}}),false);
  assert.equal(nativeReceivingSupportRecovery({...args,ball:{position:{...ball.position,z:1.2}}}),false);
 }
});

test('ME-01 receiving recovery chooses a support step away from the outgoing path',()=>{
 for(const dir of [1,-1]){
  const p={x:dir*39.71042854199186,y:8.31368911638856,facingRad:dir===1?1.8678380217162316:Math.PI-1.8678380217162316};
  const stance=nativeNeutralShoePositions(p),other=stance.leadFoot==='left'?'right':'left';
  const wide=nativeWidenedReceivingSupport(stance,p),pose=footProxyTransform(wide[other]);
  const ball={position:{x:pose.x-dir*.15,y:pose.y-.07,z:.2},velocity:{x:dir*1.05,y:-.28,z:0}};
  const next=nativeWidenedReceivingSupport(stance,p,ball),q=footProxyTransform(next[other]);
  assert.equal(next[stance.leadFoot],stance[stance.leadFoot]);
  assert.ok(Math.abs(Math.hypot(q.x-pose.x,q.y-pose.y)-.18)<1e-9);
  const speed=Math.hypot(ball.velocity.x,ball.velocity.y),along=Math.max(0,Math.min(.5,((pose.x-ball.position.x)*ball.velocity.x+(pose.y-ball.position.y)*ball.velocity.y)/(speed*speed)));
  const tx=ball.position.x+ball.velocity.x*along,ty=ball.position.y+ball.velocity.y*along;
  assert.ok(Math.hypot(q.x-tx,q.y-ty)>Math.hypot(pose.x-tx,pose.y-ty));
  assert.deepEqual(nativeWidenedReceivingSupport(stance,p,{...ball,velocity:{x:dir*12,y:-10,z:-5}}),wide);
 }
});

test('#893 explicit anatomical stance rotates with the player and preserves the default comparator',()=>{
 const player={x:1.4,y:2.6,facingRad:.37};
 const rotated={x:-player.x,y:-player.y,facingRad:player.facingRad-Math.PI};
 for(const lead of ['left','right']){
  const a=nativeNeutralShoePositions(player,null,null,null,lead);
  const b=nativeNeutralShoePositions(rotated,null,null,null,lead);
  assert.equal(a.leadFoot,lead);assert.equal(b.leadFoot,lead);
  for(const foot of ['left','right']){
   assert.ok(Math.hypot(a[foot].x+b[foot].x,a[foot].y+b[foot].y)<1e-10);
   const p=footProxyTransform(a[foot]),q=footProxyTransform(b[foot]);
   assert.ok(Math.hypot(p.x+q.x,p.y+q.y,p.z-q.z)<1e-10);
  }
 }
 assert.equal(nativeNeutralShoePositions(player).leadFoot,'right');
 assert.equal(nativeNeutralShoePositions(rotated).leadFoot,'left');
 assert.throws(()=>nativeNeutralShoePositions(player,null,null,null,'invalid'),TypeError);
});

// #893 feasibility only: an isolated material/contact fixture, not a second
// gameplay controller. Start with a boot already raised above a rolling ball.
// This deliberately does NOT prove that a running player's real boot can reach
// that pose. Do not copy the prescribed trajectory into the shared engine.
function measureRaisedSoleBrake(R,dir,{liftM=0,initialSpeed=3.42,brakingMps2=4.5,holdTicks=24,prepareFromGround=false,withRunner=false,runnerStopMarginM=null,livePlan=false,liveProjectionReserveM=0,runnerEntryGapM=.6072160865736572,runnerEntrySpeedMps=4.088294649124121,liveFeedbackBrake=false,liveContactReserveM=0,liveLeadBandM=null,liveBodyBrakePolicy=null,liveSharedCandidate=false}={}){
 const world=new R.World(GRAVITY),queue=new R.EventQueue(true);
 world.timestep=PLAYER_DT;
 const material=nativeBallGroundContactProfile();
 try{
  world.createCollider(R.ColliderDesc.cuboid(52.5,34,.2)
   .setTranslation(0,0,-.2).setFriction(material.groundFriction)
   .setRestitution(material.groundRestitution));
  const body=world.createRigidBody(R.RigidBodyDesc.dynamic()
   .setTranslation(0,0,BALL_RADIUS).setLinvel(dir*initialSpeed,0,0)
   .setCcdEnabled(true));
  // Initial rolling condition only. No ball setters, impulses or damping
  // overrides after this initialization; the actual solver owns all motion.
  body.setAngvel({x:0,y:dir*initialSpeed/BALL_RADIUS,z:0},true);
  const ball=world.createCollider(R.ColliderDesc.ball(BALL_RADIUS)
   .setMassProperties(BALL_MASS_KG,{x:0,y:0,z:0},
    {x:BALL_INERTIA_KG_M2,y:BALL_INERTIA_KG_M2,z:BALL_INERTIA_KG_M2},
    {w:1,x:0,y:0,z:0})
   .setFriction(material.ballFriction).setRestitution(material.ballRestitution),body);
  const profile=nativeShoeContactProfile(),rotation=footProxyTransform({x:0,y:0,facingRad:dir===1?0:Math.PI}).rotation;
  const tangentHeight=2*BALL_RADIUS+profile.halfHeightM+profile.roundingM;
  const preparationTicks=prepareFromGround?24:0;
  // The new comparator starts with the existing ground shoe height and
  // a trailing centre, not with a shoe already over the rolling sphere.
  // An open-loop lift and triangular relative advance add .44m over
  // 24 ticks. No ball position feedback or contact-authority change.
  let x=dir*(prepareFromGround?-.38-(runnerEntryGapM-.6072160865736572):.06),
   z=prepareFromGround?FOOT_CONTACT_CENTER_HEIGHT_M+liftM:tangentHeight+.065+liftM,
   shoeSpeed=initialSpeed;
  const initialShoe={forwardX:dir*x,z};
  const shoe=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()
   .setTranslation(x,0,z).setRotation(rotation));
  const collider=world.createCollider(R.ColliderDesc.roundCuboid(
   profile.halfLengthM,profile.halfWidthM,profile.halfHeightM,profile.roundingM)
   .setFriction(profile.friction).setRestitution(profile.restitution)
   .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS|R.ActiveEvents.CONTACT_FORCE_EVENTS),shoe);
  let firstStart=null,firstEnd=null,active=false,activeTicks=0,verticalSolverTicks=0,forceTicks=0;
  let maxBallZ=BALL_RADIUS,minForwardSpeed=initialSpeed,maxShoeStepM=0,maxForceN=0;
  let lastEnd=null,startCount=0,endCount=0,preparationContactTicks=0,preparationForceTicks=0;
  let maxVerticalShoeSpeed=0,maxShoeZ=z,postReleaseRestTicks=0,firstRestTick=null;
  let preparationEnd=null;
  let liveStage='lift',lastVertical=false,liveRestTicks=0;
  const liveTransitions=[];
  const setStage=(stage,tick)=>{
   if(stage===liveStage)return;
   liveTransitions.push({tick,from:liveStage,to:stage});
   liveStage=stage;
  };
  const maxTicks=livePlan?180:90+preparationTicks;
  // Extend the isolated fixture with the *existing* free kinematic mover
  // and native body guard in the same Rapier world. No new gameplay
  // controller, ball authority or fixed game timing is introduced.
  let runner=null;
  if(withRunner){
   const actorId=dir===1?'home-10':'away-10';
   const initial=INITIAL_PLAYERS.map(p=>p.id===actorId?
    {...p,x:-dir*runnerEntryGapM,y:0,vx:dir*runnerEntrySpeedMps,vy:0,facingRad:dir===1?0:Math.PI}:
    {...p,vx:0,vy:0});
   const actor=initial.find(p=>p.id===actorId);
   const limits=referenceRunningLimits('moderate',{dt:PLAYER_DT,turnRate:6,maxX:52.06,maxY:33.56});
   const guard=createSmallSidedNativeBodyGuard(R,world,ball,initial,[actorId]);
   const supportAt={x:actor.x-dir*.05,y:dir*.22,z:FOOT_CONTACT_CENTER_HEIGHT_M};
   const support=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(supportAt.x,supportAt.y,supportAt.z).setRotation(rotation));
   const supportCollider=world.createCollider(R.ColliderDesc.roundCuboid(
    profile.halfLengthM,profile.halfWidthM,profile.halfHeightM,profile.roundingM)
    .setFriction(profile.friction).setRestitution(profile.restitution)
    .setCollisionGroups(0x00010001).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),support);
   // Match the native shoe/leg filters: both contact the real ball, but
   // neither shoe contacts the leg proxy. Keep the leg collider enabled.
   collider.setCollisionGroups(0x00010001);
   runner={actor,initial,limits,guard,support,supportCollider,supportAt,legTicks:0,
    supportTicks:0,supportStarts:0,concurrentTicks:0,bodyAheadTicks:0,minBodyBallGapM:Infinity,
    maxForwardReachM:0,maxRaisedReachM:0,maxSupportStepM:0,maxBodyDriftM:0,peakFacingErrorRad:0,
    firstConflictTick:null,trace:[],final:null,runnerStopMarginM};
  }
  const samples=[];
  const measure=()=>({forwardMps:dir*body.linvel().x,lateralMps:dir*body.linvel().y,
   z:body.translation().z,forwardSpinRadS:dir*body.angvel().y});
  for(let tick=1;tick<=maxTicks;tick++){
   // Fixed open-loop feasibility path: lower by at most .8 m/s, retain
   // briefly, then lift. Horizontal speed sheds at the reference order
   // of magnitude. No feedback from ball position controls the shoe.
   const localTick=tick-preparationTicks;
   let preparing=localTick<=0;
   let targetZ,verticalLimit,plannedEndpoint=null;
   if(liveSharedCandidate){
    const proposal=proposeNativeSoleBrakeShoe({stage:liveStage,shoeForwardM:dir*x,shoeZ:z,shoeSpeedMps:shoeSpeed,
     ballForwardM:dir*body.translation().x,ballSpeedMps:Math.max(0,dir*body.linvel().x),
     bodyForwardM:dir*runner.actor.x,bodySpeedMps:Math.hypot(runner.actor.vx,runner.actor.vy),
     active,vertical:lastVertical,restTicks:liveRestTicks,tangentHeightM:tangentHeight,
     groundHeightM:FOOT_CONTACT_CENTER_HEIGHT_M,withdrawalClearanceM:BALL_RADIUS+profile.halfLengthM+profile.roundingM+.035,
     brakingMps2,dt:PLAYER_DT});
    for(const stage of proposal.transitions)setStage(stage,tick);
    preparing=liveStage==='lift';
    ({shoeSpeedMps:shoeSpeed,plannedEndpoint,targetZ,verticalLimit}=proposal);
   }else if(livePlan){
    // Diagnostic causal controller. Only the current physical sample,
    // previous actual contact and the commanded shoe centre are read.
    // No access to future shoe commands or the successful replay trace.
    const ballX=dir*body.translation().x,ballSpeed=Math.max(0,dir*body.linvel().x);
    const lead=dir*x-ballX,leadError=.06-lead;
    const raise=tangentHeight+.065,sole=tangentHeight-.005;
    const relative=shoeSpeed-ballSpeed;
    if(liveStage==='lift'&&z>=raise-1e-8&&Math.abs(leadError)<=.025&&Math.abs(relative)<=.20)
     setStage('lower',tick);
    if(liveStage==='lower'&&active)setStage(lastVertical?'brake':'raise-release',tick);
    // The correction waits for both the body and ball to settle before
    // lifting the braking shoe. The original failing replay is retained.
    const readyToRelease=liveProjectionReserveM===0?
     liveRestTicks>=3&&Math.abs(shoeSpeed)<=.12:
     liveRestTicks>=3&&Math.abs(shoeSpeed)<=.02&&Math.hypot(runner.actor.vx,runner.actor.vy)<=.12;
    if(liveStage==='brake'&&(!active||readyToRelease))
     setStage('raise-release',tick);
    if(liveStage==='raise-release'&&!active&&z>=raise-1e-8&&Math.hypot(runner.actor.vx,runner.actor.vy)<=.12)
     setStage('retract',tick);
    const retreatX=dir*runner.actor.x-.03;
    if(liveStage==='retract'&&Math.abs(dir*x-retreatX)<=.002&&
       ballX-dir*x>=BALL_RADIUS+profile.halfLengthM+profile.roundingM+.035)
     setStage('return-ground',tick);
    if(liveStage==='return-ground'&&z<=FOOT_CONTACT_CENTER_HEIGHT_M+1e-8)setStage('done',tick);
    preparing=liveStage==='lift';
    if(liveStage==='lift'||liveStage==='lower'){
     const approach=liveStage==='lift'?Math.sign(leadError)*Math.min(2.2,Math.sqrt(22*Math.abs(leadError))):
      Math.max(-.25,Math.min(.25,4*leadError));
     const requested=ballSpeed+approach;
     shoeSpeed+=Math.max(-11*PLAYER_DT,Math.min(11*PLAYER_DT,requested-shoeSpeed));
     const alignEta=Math.max(0,Math.abs(leadError)/1.1+Math.abs(relative)/22);
     const liftEta=Math.max(0,raise-z)/1.5;
     const lowerEta=liveStage==='lift'?(raise-sole)/.8:Math.max(0,z-sole)/.8;
     // Prospective stopping position from current ball velocity and
     // remaining reach, not a prescribed endpoint or observed future.
     plannedEndpoint=ballX+ballSpeed*(Math.max(alignEta,liftEta)+lowerEta)+.06+
      ballSpeed**2/(2*brakingMps2)-liveProjectionReserveM;
     targetZ=liveStage==='lift'?raise:sole;
     verticalLimit=liveStage==='lift'?1.5:.8;
    }else if(liveStage==='brake'){
     const nominal=Math.max(0,shoeSpeed-brakingMps2*PLAYER_DT);
     if(liveFeedbackBrake){
      // A rolling sphere can outrun the shoe or slow faster than its
      // command. Keep the requested lead using only the actual sample;
      // this changes kinematic shoe intent, never ball velocity/forces.
      // Do not chase after END; the existing release path handles loss.
      const tracking=Math.max(0,ballSpeed+4*leadError);
      shoeSpeed=Math.max(nominal,Math.min(shoeSpeed+brakingMps2*PLAYER_DT,tracking));
      if(tracking<nominal)shoeSpeed=nominal;
     }else if(liveLeadBandM!==null){
      // A contact need not keep the sole centred over the sphere.
      // Permit nominal braking throughout a geometric lead band; only
      // request a correction when the predicted next relative position
      // leaves it. Unlike continuous tracking this preserves slip and
      // also allows faster shoe deceleration if it runs too far ahead.
      const predictedLead=lead+(nominal-ballSpeed)*PLAYER_DT;
      const desiredLead=Math.max(-liveLeadBandM,Math.min(liveLeadBandM,predictedLead));
      const requested=nominal+(desiredLead-predictedLead)/PLAYER_DT;
      shoeSpeed=Math.max(0,shoeSpeed+Math.max(-11*PLAYER_DT,Math.min(11*PLAYER_DT,requested-shoeSpeed)));
     }else shoeSpeed=nominal;
     plannedEndpoint=dir*x+shoeSpeed*PLAYER_DT+shoeSpeed**2/(2*brakingMps2)-liveContactReserveM;
     targetZ=sole;verticalLimit=.8;
    }else if(liveStage==='retract'){
     shoeSpeed=Math.max(-1.2,Math.min(1.2,(retreatX-dir*x)/PLAYER_DT));
     targetZ=raise;verticalLimit=.8;
    }else{
     shoeSpeed=0;
     targetZ=liveStage==='return-ground'||liveStage==='done'?FOOT_CONTACT_CENTER_HEIGHT_M:raise;
     verticalLimit=.8;
    }
   }else if(preparing){
    // Symmetric triangular speed increment: peak 2.2m/s relative to
    // entry speed, zero extra speed at the end of preparation.
    shoeSpeed=initialSpeed+2.2*Math.min(tick,preparationTicks-tick)/(preparationTicks/2);
   }else if(localTick>5)shoeSpeed=Math.max(0,shoeSpeed-brakingMps2*PLAYER_DT);
   if(!livePlan){
    targetZ=preparing||localTick>holdTicks?tangentHeight+.065+liftM:tangentHeight-.005+liftM;
    verticalLimit=preparing?1.5:.8;
   }
   const nextZ=z+Math.max(-verticalLimit*PLAYER_DT,Math.min(verticalLimit*PLAYER_DT,targetZ-z));
   const nextX=x+dir*shoeSpeed*PLAYER_DT;
   maxShoeStepM=Math.max(maxShoeStepM,Math.hypot(nextX-x,nextZ-z));
   maxVerticalShoeSpeed=Math.max(maxVerticalShoeSpeed,Math.abs(nextZ-z)/PLAYER_DT);
   maxShoeZ=Math.max(maxShoeZ,nextZ);
   // Exercise the common XYZ limiter using the same physical fixture
   // path. The certified trajectory is already within both bounds.
   const bounded=boundNativeShoeCenterStep({x,y:0,z},{x:nextX,y:0,z:nextZ},verticalLimit);
   shoe.setNextKinematicTranslation(bounded);
   x=bounded.x;z=bounded.z;
   const pre=measure();
   if(runner){
    // Diagnostic steering target derived from the planned shoe path.
    // The existing mover alone integrates the runner's velocity/position.
    // A provisional .30m centre-to-boot offset is NOT an anatomical bound.
    const delta=dir*(x-runner.actor.x)-.30;
    let stopSpeedLimit=Infinity;
    if(livePlan){
     stopSpeedLimit=plannedEndpoint===null?0:Math.sqrt(2*runner.limits.braking*
      Math.max(0,plannedEndpoint-runnerStopMarginM-dir*runner.actor.x));
    }else if(runnerStopMarginM!==null){
     // The diagnostic shoe has a known open-loop trajectory. Derive
     // its remaining travel from that command, not the future ball
     // trace. The body must be able to stop BEHIND the resulting sole
     // endpoint. Never teleport, increase braking capacity, or disable
     // the original lower-leg collider. Live carry will need a causal
     // estimate rather than this prescribed-trajectory comparator.
     let endpoint=dir*x,futureSpeed=shoeSpeed;
     for(let k=tick+1;k<=90+preparationTicks;k++){
      const local=k-preparationTicks;
      if(local<=0)futureSpeed=initialSpeed+2.2*Math.min(k,preparationTicks-k)/(preparationTicks/2);
      else if(local>5)futureSpeed=Math.max(0,futureSpeed-brakingMps2*PLAYER_DT);
      endpoint+=futureSpeed*PLAYER_DT;
     }
     const remaining=Math.max(0,endpoint-runnerStopMarginM-dir*runner.actor.x);
     stopSpeedLimit=Math.sqrt(2*runner.limits.braking*remaining);
    }
    let bodyPolicyLimit=Infinity;
    if(livePlan&&liveStage==='brake'&&liveBodyBrakePolicy!==null){
     // A stop intent must not accelerate the body to chase a moving
     // shoe. Optional conservative live ball stopping projection also
     // accounts for the much faster solver deceleration seen near rest.
     bodyPolicyLimit=Math.max(0,dir*runner.actor.vx);
     if(liveBodyBrakePolicy==='no-reaccel+ball-envelope'){
      const ballForward=dir*body.translation().x;
      const v=Math.max(0,dir*body.linvel().x);
      const remaining=Math.max(0,ballForward-dir*runner.actor.x-.30+v*v/(2*9));
      bodyPolicyLimit=Math.min(bodyPolicyLimit,Math.sqrt(2*runner.limits.braking*remaining));
     }
    }
    const requested=Math.max(0,Math.min(runner.limits.maxSpeed,shoeSpeed+4*delta,stopSpeedLimit,bodyPolicyLimit));
    const distance=liveSharedCandidate?proposeNativeSoleBrakeBody({stage:liveStage,shoeForwardM:dir*x,
     shoeSpeedMps:shoeSpeed,bodyForwardM:dir*runner.actor.x,bodyForwardSpeedMps:dir*runner.actor.vx,
     ballForwardM:dir*body.translation().x,ballSpeedMps:Math.max(0,dir*body.linvel().x),plannedEndpoint,
     brakingMps2:runner.limits.braking,maxSpeedMps:runner.limits.maxSpeed}).distanceM:
     requested**2/(2*runner.limits.braking);
    const target={x:runner.actor.x+dir*distance,y:runner.actor.y};
    const moved=advanceFreePlayerKinematics(runner.actor,target,runner.limits);
    runner.actor={...runner.actor,...moved,facingRad:advancePlayerOrientation(
     runner.actor.facingRad,moved.vx,moved.vy,runner.limits)};
    const frame={version:PLAYER_VERSION,tick,players:runner.initial.map(p=>p.id===runner.actor.id?runner.actor:p)};
    runner.guard.prepare(frame,tick);
    const supportTarget={x:runner.actor.x-dir*.05,y:dir*.22,z:FOOT_CONTACT_CENTER_HEIGHT_M};
    const supportNext=boundNativeShoeCenterStep(runner.supportAt,supportTarget);
    runner.maxSupportStepM=Math.max(runner.maxSupportStepM,Math.hypot(
     supportNext.x-runner.supportAt.x,supportNext.y-runner.supportAt.y,supportNext.z-runner.supportAt.z));
    runner.support.setNextKinematicTranslation(supportNext);
    runner.supportAt=supportNext;
   }
   world.step(queue);
   let began=false,ended=false;
   const isPair=(a,b)=>(a===ball.handle&&b===collider.handle)||(b===ball.handle&&a===collider.handle);
   queue.drainCollisionEvents((a,b,start)=>{
    if(runner&&start&&((a===ball.handle&&b===runner.supportCollider.handle)||
     (b===ball.handle&&a===runner.supportCollider.handle)))runner.supportStarts++;
    if(!isPair(a,b))return;
    if(start){began=true;active=true;startCount++;if(firstStart===null)firstStart=tick;}
    else{ended=true;active=false;endCount++;lastEnd=tick;if(firstEnd===null)firstEnd=tick;}
   });
   if(active)activeTicks++;
   if(preparing&&(active||began))preparationContactTicks++;
   let vertical=false,normalZ=0,solverContacts=0;
   world.contactPair(ball,collider,m=>{
    if(!m.numSolverContacts())return;
    solverContacts+=m.numSolverContacts();
    normalZ=Math.max(normalZ,Math.abs(m.normal().z));
    if(Math.abs(m.normal().z)>.7)vertical=true;
   });
   if(vertical)verticalSolverTicks++;
   lastVertical=vertical;
   let forceN=0;
   queue.drainContactForceEvents(e=>{
    if(isPair(e.collider1(),e.collider2()))forceN+=e.totalForceMagnitude();
   });
   if(forceN>0){forceTicks++;if(preparing)preparationForceTicks++;}
   maxForceN=Math.max(maxForceN,forceN);
   const post=measure();
   if(runner){
    const evidence=runner.guard.observe(tick),nativeBody=evidence.bodies[0];
    const pos=nativeBody.position,ballAt=body.translation(),shoeAt=shoe.translation();
    let supportContact=false;
    world.contactPair(ball,runner.supportCollider,m=>{
     if(m.numContacts()>0&&m.numSolverContacts()>0)supportContact=true;
    });
    const leg=evidence.lowerLegBallContacts.length>0;
    if(leg)runner.legTicks++;
    if(supportContact)runner.supportTicks++;
    if(active&&(leg||supportContact))runner.concurrentTicks++;
    if((leg||supportContact)&&runner.firstConflictTick===null)runner.firstConflictTick=tick;
    const gap=dir*(ballAt.x-pos.x),reach=dir*(shoeAt.x-pos.x);
    runner.minBodyBallGapM=Math.min(runner.minBodyBallGapM,gap);
    if(gap<0)runner.bodyAheadTicks++;
    runner.maxForwardReachM=Math.max(runner.maxForwardReachM,Math.abs(reach));
    runner.maxRaisedReachM=Math.max(runner.maxRaisedReachM,Math.hypot(
     shoeAt.x-pos.x,shoeAt.y-pos.y,shoeAt.z-FOOT_CONTACT_CENTER_HEIGHT_M));
    runner.maxBodyDriftM=Math.max(runner.maxBodyDriftM,nativeBody.originalCanonicalDriftM);
    const v=nativeBody.velocity,vm=Math.hypot(v.x,v.y);
    if(vm>.05)runner.peakFacingErrorRad=Math.max(runner.peakFacingErrorRad,Math.acos(Math.max(-1,Math.min(1,
     (Math.cos(runner.actor.facingRad)*v.x+Math.sin(runner.actor.facingRad)*v.y)/vm))));
    runner.final={bodySpeedMps:vm,bodyForwardX:dir*pos.x,ballGapM:gap,soleForwardReachM:reach,leg,supportContact};
    if(tick===1||tick%6===0||began||ended||evidence.lowerLegBallStarts.length)
     runner.trace.push({tick,...runner.final,ballMps:post.forwardMps,shoeZ:shoeAt.z,active,
      canonicalSpeedMps:Math.hypot(runner.actor.vx,runner.actor.vy)});
   }
   const spin=body.angvel(),linear=body.linvel();
   const rest=Math.hypot(linear.x,linear.y,linear.z)<=.12&&
    BALL_RADIUS*Math.hypot(spin.x,spin.y,spin.z)<=.12&&
    Math.abs(post.z-BALL_RADIUS)<=.04;
   liveRestTicks=rest?liveRestTicks+1:0;
   if(rest&&firstRestTick===null)firstRestTick=tick;
   postReleaseRestTicks=lastEnd!==null&&!active&&rest?postReleaseRestTicks+1:0;
   if(tick===preparationTicks)preparationEnd={tick,shoe:{forwardX:dir*x,z,forwardMps:shoeSpeed},
    ball:{forwardX:dir*body.translation().x,...post},relativeForwardM:dir*(x-body.translation().x)};
   maxBallZ=Math.max(maxBallZ,post.z);
   minForwardSpeed=Math.min(minForwardSpeed,post.forwardMps);
   if(began||ended||active||vertical||localTick===holdTicks||localTick===45||localTick===90||
      preparing&&(tick===1||tick%6===0))
    samples.push({tick,began,ended,active,normalZ,solverContacts,forceN,pre,post,
     shoe:{forwardX:dir*x,z,forwardMps:shoeSpeed}});
  }
  return {firstStart,firstEnd,activeTicks,verticalSolverTicks,forceTicks,maxForceN,maxBallZ,minForwardSpeed,
   maxShoeStepM,initialShoe,preparationTicks,preparationEnd,preparationContactTicks,preparationForceTicks,
   maxVerticalShoeSpeed,maxShoeZ,startCount,endCount,lastEnd,activeAtEnd:active,firstRestTick,postReleaseRestTicks,
   final:measure(),samples,...(livePlan?{livePlan:{stage:liveStage,transitions:liveTransitions,
    finalShoe:{x:dir*x,z,forwardMps:shoeSpeed},restTicks:liveRestTicks,liveProjectionReserveM}}:{}),...(runner?{runner:{
    legTicks:runner.legTicks,supportTicks:runner.supportTicks,supportStarts:runner.supportStarts,
    concurrentTicks:runner.concurrentTicks,bodyAheadTicks:runner.bodyAheadTicks,
    minBodyBallGapM:runner.minBodyBallGapM,maxForwardReachM:runner.maxForwardReachM,
    maxRaisedReachM:runner.maxRaisedReachM,maxSupportStepM:runner.maxSupportStepM,
    maxBodyDriftM:runner.maxBodyDriftM,peakFacingErrorRad:runner.peakFacingErrorRad,
    firstConflictTick:runner.firstConflictTick,runnerStopMarginM:runner.runnerStopMarginM,final:runner.final,trace:runner.trace}}:{})};
 }finally{queue.free();world.free();}
}

test('#893 raised sole material feasibility measures real top contact and a no-contact control',
 {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const dir of [1,-1]){
  const contact=measureRaisedSoleBrake(R,dir);
  const control=measureRaisedSoleBrake(R,dir,{liftM:.30});
  const result={dir,contact,control,
   // These are diagnostic criteria for deciding whether this physical
   // primitive is worth integrating, not a passing gameplay Brake.
   observedSlowing:contact.final.forwardMps<control.final.forwardMps-.1,
   stoppedWithoutReversal:Math.abs(contact.final.forwardMps)<=.12&&contact.minForwardSpeed>=-.12,
   retainedGroundHeight:contact.maxBallZ<=BALL_RADIUS+.04};
  console.log('ME-893 SOLE FEASIBILITY '+JSON.stringify(result));
  assert.equal(control.firstStart,null,'identical high-clearance shoe must not create START');
  assert.equal(control.activeTicks,0);
  assert.equal(control.verticalSolverTicks,0);
  assert.equal(control.forceTicks,0);
  assert.ok(contact.firstStart!==null,'the lowered real shoe must physically contact the ball');
  assert.ok(contact.verticalSolverTicks>0,'measure a predominantly vertical solver manifold, not proximity');
  assert.ok(contact.forceTicks>0,'measure an actual shoe/ball force event');
  assert.ok(contact.maxShoeStepM<=7*PLAYER_DT+1e-8);
  assert.deepEqual(measureRaisedSoleBrake(R,dir),contact,'deterministic isolated physical replay');
 }
});

// Compare speed and contact duration without changing the existing ball or
// shoe material, normal target height, vertical rate or solver. These are
// independent fixed shoe paths, not gameplay decisions or fitted trajectories.
test('#893 raised sole sensitivity compares slower approaches and longer contact at unchanged material',
 {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 const cases=[
  {initialSpeed:3.42,brakingMps2:4.5,holdTicks:60},
  {initialSpeed:3.42,brakingMps2:3.0,holdTicks:60},
  {initialSpeed:3.42,brakingMps2:2.0,holdTicks:60},
  {initialSpeed:2.0,brakingMps2:3.0,holdTicks:60},
  {initialSpeed:2.0,brakingMps2:2.0,holdTicks:60},
  {initialSpeed:1.0,brakingMps2:3.0,holdTicks:60},
  {initialSpeed:1.0,brakingMps2:2.0,holdTicks:60}
 ];
 const summary=(r,initialSpeed)=>({
  firstStart:r.firstStart,firstEnd:r.firstEnd,activeTicks:r.activeTicks,
  verticalSolverTicks:r.verticalSolverTicks,forceTicks:r.forceTicks,maxForceN:r.maxForceN,
  maxBallZ:r.maxBallZ,minForwardSpeed:r.minForwardSpeed,maxShoeStepM:r.maxShoeStepM,
  final:r.final,
  remainingEnergyFraction:(r.final.forwardMps**2+r.final.lateralMps**2+
   BALL_INERTIA_KG_M2/BALL_MASS_KG*r.final.forwardSpinRadS**2)/
   (initialSpeed**2+BALL_INERTIA_KG_M2/BALL_MASS_KG*(initialSpeed/BALL_RADIUS)**2),
  stoppedAfterRelease:r.lastEnd!==null&&!r.activeAtEnd&&r.postReleaseRestTicks>=15&&r.activeTicks>0&&
   Math.hypot(r.final.forwardMps,r.final.lateralMps)<=.12&&
   Math.abs(r.final.forwardSpinRadS)*BALL_RADIUS<=.12&&r.minForwardSpeed>=-.12&&
   r.maxBallZ<=BALL_RADIUS+.04
 });
 for(const args of cases){
  const home=measureRaisedSoleBrake(R,1,args),away=measureRaisedSoleBrake(R,-1,args);
  const control=measureRaisedSoleBrake(R,1,{...args,liftM:.30});
  const result={args,home:summary(home,args.initialSpeed),away:summary(away,args.initialSpeed),
   control:summary(control,args.initialSpeed)};
  console.log('ME-893 SOLE SENSITIVITY '+JSON.stringify(result));
  assert.equal(control.firstStart,null);
  assert.equal(control.verticalSolverTicks,0);
  assert.equal(control.forceTicks,0);
  for(const sample of [home,away]){
   assert.ok(sample.firstStart!==null,'actual lowered shoe START');
   assert.ok(sample.verticalSolverTicks>0);
   assert.ok(sample.forceTicks>0);
   assert.ok(sample.maxShoeStepM<=7*PLAYER_DT+1e-8);
   assert.ok(Number.isFinite(sample.final.forwardMps)&&Number.isFinite(sample.final.forwardSpinRadS));
  }
  assert.ok(Math.abs(home.final.forwardMps-away.final.forwardMps)<.005,'mirrored longitudinal speed');
  assert.ok(Math.abs(home.final.forwardSpinRadS-away.final.forwardSpinRadS)<.05,'mirrored rolling spin');
  assert.deepEqual(measureRaisedSoleBrake(R,1,args),home,'deterministic replay');
  if(args.initialSpeed===3.42&&args.brakingMps2===4.5)
   for(const sample of [home,away]){
    assert.equal(sample.activeAtEnd,false,'successful reference must physically release');
    assert.ok(sample.postReleaseRestTicks>=15,'reference stop must survive physical release');
    assert.ok(sample.minForwardSpeed>=-.12);
    assert.ok(sample.maxBallZ<=BALL_RADIUS+.04);
   }
 }
});

// This still isolates a shoe and ball. The player's body, second shoe and
// actual gait are NOT simulated by this fixture and must be tested separately.
// Keep the measured successful raised reference and extend it with a real
// continuous 3D preparation from the original ground shoe centre.
test('#893 ground-to-sole preparation measures continuous lift and actual released rest',
 {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 const args={initialSpeed:3.42,brakingMps2:4.5,holdTicks:60,prepareFromGround:true};
 for(const dir of [1,-1]){
  const contact=measureRaisedSoleBrake(R,dir,args);
  const control=measureRaisedSoleBrake(R,dir,{...args,liftM:.30});
  const result={dir,contact,control:{firstStart:control.firstStart,forceTicks:control.forceTicks,
   preparationContactTicks:control.preparationContactTicks,final:control.final},
   clearPreparation:contact.preparationContactTicks===0&&contact.preparationForceTicks===0,
   stoppedAfterRelease:contact.lastEnd!==null&&!contact.activeAtEnd&&contact.postReleaseRestTicks>=15&&
    contact.minForwardSpeed>=-.12&&contact.maxBallZ<=BALL_RADIUS+.04};
  console.log('ME-893 SOLE GROUND PREPARATION '+JSON.stringify(result));
  assert.equal(contact.initialShoe.z,FOOT_CONTACT_CENTER_HEIGHT_M);
  assert.equal(contact.preparationTicks,24);
  assert.ok(Number.isFinite(contact.preparationEnd.relativeForwardM));
  assert.ok(contact.maxShoeStepM<=7*PLAYER_DT+1e-8);
  assert.ok(contact.maxVerticalShoeSpeed<=1.5+1e-8);
  assert.equal(control.firstStart,null);
  assert.equal(control.forceTicks,0);
  assert.ok(result.clearPreparation,'no incidental contact during real ground lift');
  assert.ok(result.stoppedAfterRelease,'measured full rest must survive last physical END');
  assert.equal(contact.startCount,1);
  assert.equal(contact.endCount,1);
  assert.ok(Number.isFinite(contact.final.forwardMps));
  assert.deepEqual(measureRaisedSoleBrake(R,dir,args),contact,'deterministic physical replay');
 }
});

// Pure shared pose limits, independent of any Brake decision or LAB.
test('#893 optional paired shoe elevation is continuous, mirrored and preserves ordinary ground poses',()=>{
 for(const dir of [1,-1]){
  const ground=Object.freeze({x:dir*5,y:dir*2,facingRad:dir===1?0:Math.PI});
  const ordinary=Object.freeze({...ground,x:ground.x+dir*.06});
  assert.equal(boundNativeShoeElevationStep(ordinary,ground),ordinary);
  assert.equal(footProxyTransform(ground).z,FOOT_CONTACT_CENTER_HEIGHT_M);
  assert.throws(()=>footProxyTransform({...ground,nativeShoeCenterHeightM:.35}),RangeError);
  assert.throws(()=>footProxyTransform({...ground,nativeShoeCenterHeightM:NaN}),RangeError);
  assert.throws(()=>footProxyTransform({...ground,nativeShoeCenterHeightM:.08}),RangeError);
  const target={...ground,x:ground.x+dir*.2,y:ground.y+dir*.1,nativeShoeCenterHeightM:NATIVE_SHOE_MAX_CENTER_HEIGHT_M};
  const first=boundNativeShoeElevationStep(target,ground),before=footProxyTransform(ground),after=footProxyTransform(first);
  assert.ok(Math.abs(after.z-before.z-NATIVE_SHOE_MAX_VERTICAL_MPS*PLAYER_DT)<1e-10);
  assert.ok(Math.hypot(after.x-before.x,after.y-before.y,after.z-before.z)<=7*PLAYER_DT);
  assert.ok(dir*(after.x-before.x)>0&&dir*(after.y-before.y)>0);
  assert.ok(Math.abs((after.x-before.x)-2*(after.y-before.y))<1e-9);
  let pose=first;
  for(let i=0;i<20;i++)pose=boundNativeShoeElevationStep(target,pose);
  assert.ok(Math.abs(footProxyTransform(pose).z-.34)<1e-10);
  const lowered={x:pose.x,y:pose.y,facingRad:pose.facingRad};
  for(let i=0;i<11;i++){
   const prior=footProxyTransform(pose);
   pose=boundNativeShoeElevationStep(lowered,pose);
   const next=footProxyTransform(pose);
   assert.ok(prior.z-next.z<=1.5*PLAYER_DT+1e-10);
   assert.ok(next.z>=FOOT_CONTACT_CENTER_HEIGHT_M);
  }
  assert.equal(pose.nativeShoeCenterHeightM,undefined);
  assert.equal(footProxyTransform(pose).z,FOOT_CONTACT_CENTER_HEIGHT_M);
  assert.equal(boundNativeShoeElevationStep(lowered,pose),lowered);
  assert.throws(()=>boundNativeShoeCenterStep(before,after,1.6),TypeError);
 }
});

// A coordinated physical feasibility measurement: actual native body guard,
// original moving player kinematics, a second real shoe and a sole in ONE
// isolated Rapier world. Diagnostic trajectory only, no activation of the
// direct Brake cycle. Report failure if the body/sole geometry is unsuitable.
test('#893 moving runner and support shoe expose direct sole brake coordination limits',
 {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 const args={initialSpeed:3.42,brakingMps2:4.5,holdTicks:60,prepareFromGround:true,withRunner:true};
 for(const dir of [1,-1]){
  const trial=measureRaisedSoleBrake(R,dir,args),r=trial.runner;
  const result={dir,trial:{...trial,samples:undefined},
   physicallyStopped:trial.postReleaseRestTicks>=15&&trial.minForwardSpeed>=-.12&&trial.maxBallZ<=BALL_RADIUS+.04,
   exclusiveSole:r.legTicks===0&&r.supportTicks===0&&r.supportStarts===0,
   noOvertake:r.bodyAheadTicks===0,
   bothStopped:trial.postReleaseRestTicks>=15&&r.final.bodySpeedMps<=.12};
  console.log('ME-893 SOLE RUNNER COORDINATION '+JSON.stringify(result));
  assert.ok(trial.maxShoeStepM<=7*PLAYER_DT+1e-8);
  assert.ok(r.maxSupportStepM<=7*PLAYER_DT+1e-8);
  assert.ok([r.minBodyBallGapM,r.maxForwardReachM,r.maxRaisedReachM,r.maxBodyDriftM,
   r.peakFacingErrorRad,r.final.bodySpeedMps].every(Number.isFinite));
  assert.ok(r.trace.length>10);
  assert.deepEqual(measureRaisedSoleBrake(R,dir,args),trial,'deterministic body/feet/ball replay');
 }
});

// Preserve the previous conflicting body/sole comparator; compare two
// provisional body stopping margins using the same mover and shoe path.
// These are fixture geometries, not accepted anatomical or gameplay limits.
test('#893 projected body stop envelope compares exclusive sole arrest without overtake',
 {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const runnerStopMarginM of [.42,.44]){
  const args={initialSpeed:3.42,brakingMps2:4.5,holdTicks:60,prepareFromGround:true,withRunner:true,runnerStopMarginM};
  for(const dir of [1,-1]){
   const trial=measureRaisedSoleBrake(R,dir,args),r=trial.runner;
   const result={dir,runnerStopMarginM,trial:{...trial,samples:undefined},
    physicallyStopped:trial.postReleaseRestTicks>=15&&trial.minForwardSpeed>=-.12&&trial.maxBallZ<=BALL_RADIUS+.04,
    exclusiveSole:trial.startCount===1&&trial.endCount===1&&trial.verticalSolverTicks>0&&trial.forceTicks>0&&
     r.legTicks===0&&r.supportTicks===0&&r.supportStarts===0,
    noOvertake:r.bodyAheadTicks===0,
    bothStopped:trial.postReleaseRestTicks>=15&&r.final.bodySpeedMps<=.12};
   console.log('ME-893 SOLE BODY STOP ENVELOPE '+JSON.stringify(result));
   assert.ok(trial.maxShoeStepM<=7*PLAYER_DT+1e-8);
   assert.ok(r.maxSupportStepM<=7*PLAYER_DT+1e-8);
   assert.ok([r.minBodyBallGapM,r.maxForwardReachM,r.maxRaisedReachM,r.maxBodyDriftM,
    r.peakFacingErrorRad,r.final.bodySpeedMps].every(Number.isFinite));
   assert.equal(trial.preparationTicks,24);
   assert.ok(result.physicallyStopped&&result.exclusiveSole&&result.noOvertake&&result.bothStopped,
    'certified open-loop body and sole reference remains successful');
   assert.ok(r.maxBodyDriftM<1e-4);
   assert.deepEqual(measureRaisedSoleBrake(R,dir,args),trial,'deterministic native body/feet replay');
  }
 }
});

// Causal research only: remove preset shoe/contact timing and the
// known future endpoint. The original engine has not yet been switched
// to this candidate. Failure is reported rather than silently rescued.
test('#893 causal sole lift approach release and grounded withdrawal feasibility',
 {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 const args={initialSpeed:3.42,brakingMps2:4.5,holdTicks:60,prepareFromGround:true,
  withRunner:true,runnerStopMarginM:.42,livePlan:true};
 for(const dir of [1,-1]){
  const trial=measureRaisedSoleBrake(R,dir,args),r=trial.runner;
  const result={dir,trial:{...trial,samples:undefined},
   physicallyStopped:trial.postReleaseRestTicks>=15&&trial.minForwardSpeed>=-.12&&trial.maxBallZ<=BALL_RADIUS+.04,
   exclusiveSole:trial.startCount===1&&trial.endCount===1&&trial.verticalSolverTicks>0&&trial.forceTicks>0&&
    r.legTicks===0&&r.supportTicks===0&&r.supportStarts===0,
   noOvertake:r.bodyAheadTicks===0,
   bothStopped:trial.postReleaseRestTicks>=15&&r.final.bodySpeedMps<=.12,
   groundedWithdrawal:trial.livePlan.stage==='done'&&Math.abs(trial.livePlan.finalShoe.z-FOOT_CONTACT_CENTER_HEIGHT_M)<1e-8};
  console.log('ME-893 SOLE CAUSAL PLAN '+JSON.stringify(result));
  assert.ok(trial.maxShoeStepM<=7*PLAYER_DT+1e-8);
  assert.ok(trial.maxVerticalShoeSpeed<=1.5+1e-8);
  assert.ok(r.maxSupportStepM<=7*PLAYER_DT+1e-8);
  assert.ok([r.minBodyBallGapM,r.maxForwardReachM,r.maxRaisedReachM,r.maxBodyDriftM,
   r.peakFacingErrorRad,r.final.bodySpeedMps].every(Number.isFinite));
  assert.deepEqual(measureRaisedSoleBrake(R,dir,args),trial,'deterministic causal native body/feet replay');
 }
});

// A conservative pre-contact projection anticipates the observed earlier
// START and subsequent endpoint contraction. Compare two provisional
// reserves without changing shoe motion, materials, actual contacts or
// canonical braking capacity. The original failing candidate remains.
test('#893 causal body braking reserve and complete sole withdrawal comparison',
 {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const liveProjectionReserveM of [.10,.16]){
  const args={initialSpeed:3.42,brakingMps2:4.5,holdTicks:60,prepareFromGround:true,
   withRunner:true,runnerStopMarginM:.42,livePlan:true,liveProjectionReserveM};
  for(const dir of [1,-1]){
   const trial=measureRaisedSoleBrake(R,dir,args),r=trial.runner;
   const result={dir,liveProjectionReserveM,trial:{...trial,samples:undefined},
    physicallyStopped:trial.postReleaseRestTicks>=15&&trial.minForwardSpeed>=-.12&&trial.maxBallZ<=BALL_RADIUS+.04,
    exclusiveSole:trial.startCount===1&&trial.endCount===1&&trial.verticalSolverTicks>0&&trial.forceTicks>0&&
     r.legTicks===0&&r.supportTicks===0&&r.supportStarts===0,
    noOvertake:r.bodyAheadTicks===0,
    bothStopped:trial.postReleaseRestTicks>=15&&r.final.bodySpeedMps<=.12,
    groundedWithdrawal:trial.livePlan.stage==='done'&&Math.abs(trial.livePlan.finalShoe.z-FOOT_CONTACT_CENTER_HEIGHT_M)<1e-8};
   console.log('ME-893 SOLE CAUSAL RESERVE '+JSON.stringify(result));
   assert.ok(trial.maxShoeStepM<=7*PLAYER_DT+1e-8);
   assert.ok(trial.maxVerticalShoeSpeed<=1.5+1e-8);
   assert.ok(r.maxSupportStepM<=7*PLAYER_DT+1e-8);
   assert.ok([r.minBodyBallGapM,r.maxForwardReachM,r.maxRaisedReachM,r.maxBodyDriftM,
    r.peakFacingErrorRad,r.final.bodySpeedMps].every(Number.isFinite));
   assert.ok(result.physicallyStopped&&result.exclusiveSole&&result.noOvertake&&result.bothStopped&&result.groundedWithdrawal,
    'certified causal reference must preserve exclusive physical stop and full withdrawal');
   assert.equal(trial.preparationContactTicks,0);
   assert.equal(trial.preparationForceTicks,0);
   assert.equal(trial.activeAtEnd,false);
   assert.ok(trial.firstRestTick!==null&&trial.firstRestTick<=75,'reference ball rest within 1.25s');
   assert.ok(trial.lastEnd!==null&&trial.lastEnd<=81,'reference sole release within 1.35s');
   assert.ok(trial.postReleaseRestTicks>=60,'at least one second of sustained released rest');
   assert.ok(trial.livePlan.transitions.at(-1).tick<=125,'reference return to ground within 2.084s');
   assert.equal(r.concurrentTicks,0);
   assert.ok(r.maxBodyDriftM<1e-4);
   assert.deepEqual(measureRaisedSoleBrake(R,dir,args),trial,'deterministic corrected causal replay');
  }
 }
});

// Sensitivity screening before extracting the live policy. Each case changes
// only an observed entry condition, not any collision filter, authority,
// physical capacity or timing. Preserve starting shoe reach relative to
// the runner when varying the initial gap. These are exploratory conditions,
// not an acceptance claim or a new anatomical reach calibration.
test('#893 causal sole brake entry speed and gap sensitivity', {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 const variations=[
  ['ball-slower',{initialSpeed:3.22}],['ball-faster',{initialSpeed:3.62}],
  ['runner-slower',{runnerEntrySpeedMps:3.888294649124121}],
  ['runner-faster',{runnerEntrySpeedMps:4.288294649124121}],
  ['gap-shorter',{runnerEntryGapM:.5572160865736572}],
  ['gap-longer',{runnerEntryGapM:.6572160865736572}]
 ];
 for(const liveProjectionReserveM of [.10,.16])for(const [name,variation] of variations)for(const dir of [1,-1]){
  const args={initialSpeed:3.42,brakingMps2:4.5,holdTicks:60,prepareFromGround:true,
   withRunner:true,runnerStopMarginM:.42,livePlan:true,liveProjectionReserveM,...variation};
  const t=measureRaisedSoleBrake(R,dir,args),r=t.runner;
  const exclusive=t.startCount===1&&t.endCount===1&&t.verticalSolverTicks>0&&t.forceTicks>0&&
   r.legTicks===0&&r.supportTicks===0&&r.supportStarts===0&&r.concurrentTicks===0;
  const success=exclusive&&r.bodyAheadTicks===0&&t.postReleaseRestTicks>=15&&
   t.minForwardSpeed>=-.12&&t.maxBallZ<=BALL_RADIUS+.04&&r.final.bodySpeedMps<=.12&&
   t.livePlan.stage==='done'&&Math.abs(t.livePlan.finalShoe.z-FOOT_CONTACT_CENTER_HEIGHT_M)<1e-8;
  console.log('ME-893 SOLE ENTRY SENSITIVITY '+JSON.stringify({name,dir,liveProjectionReserveM,variation,
   success,exclusive,firstStart:t.firstStart,lastEnd:t.lastEnd,firstRestTick:t.firstRestTick,
   postReleaseRestTicks:t.postReleaseRestTicks,minForwardSpeed:t.minForwardSpeed,maxBallZ:t.maxBallZ,
   startCount:t.startCount,endCount:t.endCount,verticalSolverTicks:t.verticalSolverTicks,forceTicks:t.forceTicks,
   maxForceN:t.maxForceN,final:t.final,livePlan:t.livePlan,
   runner:{...r,trace:undefined}}));
  assert.ok(t.maxShoeStepM<=7*PLAYER_DT+1e-8);
  assert.ok(t.maxVerticalShoeSpeed<=1.5+1e-8);
  assert.ok(r.maxSupportStepM<=7*PLAYER_DT+1e-8);
  assert.ok([r.minBodyBallGapM,r.maxForwardReachM,r.maxRaisedReachM,r.maxBodyDriftM,
   r.final.bodySpeedMps,t.final.forwardMps,t.final.forwardSpinRadS].every(Number.isFinite));
  assert.deepEqual(measureRaisedSoleBrake(R,dir,args),t,'deterministic sensitivity replay');
 }
});

// Follow-up to the certified entry matrix. The ball speed extremes
// exposed leg interference and premature sole END. Test a live lead
// feedback request and conservative stopping reserve in isolation.
// These are experimental commands, not a second gameplay mover.
test('#893 causal sole contact feedback and earlier body brake screening', {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const [name,liveFeedbackBrake,liveContactReserveM,liveProjectionReserveM] of [
  ['earlier-body-only',false,.10,.26],['lead-feedback-only',true,0,.16],
  ['combined',true,.10,.26]
 ])for(const initialSpeed of [3.22,3.42,3.62])for(const dir of [1,-1]){
  const args={initialSpeed,brakingMps2:4.5,holdTicks:60,prepareFromGround:true,
   withRunner:true,runnerStopMarginM:.42,livePlan:true,liveProjectionReserveM,liveFeedbackBrake,liveContactReserveM};
  const t=measureRaisedSoleBrake(R,dir,args),r=t.runner;
  const exclusive=t.startCount===1&&t.endCount===1&&t.verticalSolverTicks>0&&t.forceTicks>0&&
   r.legTicks===0&&r.supportTicks===0&&r.supportStarts===0&&r.concurrentTicks===0;
  const success=exclusive&&r.bodyAheadTicks===0&&t.postReleaseRestTicks>=15&&
   t.minForwardSpeed>=-.12&&t.maxBallZ<=BALL_RADIUS+.04&&r.final.bodySpeedMps<=.12&&
   t.livePlan.stage==='done'&&Math.abs(t.livePlan.finalShoe.z-FOOT_CONTACT_CENTER_HEIGHT_M)<1e-8;
  if(name==='earlier-body-only'&&initialSpeed<=3.42){
   assert.ok(success,'certified earlier-body-only reference must stop without competing contact');
   assert.equal(t.preparationContactTicks,0);
   assert.equal(t.activeAtEnd,false);
   assert.ok(t.postReleaseRestTicks>=60);
   assert.ok(r.maxBodyDriftM<1e-4);
  }
  console.log('ME-893 SOLE FEEDBACK SCREEN '+JSON.stringify({name,dir,initialSpeed,liveContactReserveM,liveProjectionReserveM,
   success,exclusive,firstStart:t.firstStart,lastEnd:t.lastEnd,firstRestTick:t.firstRestTick,
   postReleaseRestTicks:t.postReleaseRestTicks,minForwardSpeed:t.minForwardSpeed,maxBallZ:t.maxBallZ,
   startCount:t.startCount,endCount:t.endCount,verticalSolverTicks:t.verticalSolverTicks,forceTicks:t.forceTicks,
   maxForceN:t.maxForceN,final:t.final,livePlan:t.livePlan,runner:r,samples:t.samples}));
  assert.ok(t.maxShoeStepM<=7*PLAYER_DT+1e-8);
  assert.ok(t.maxVerticalShoeSpeed<=1.5+1e-8);
  assert.ok(r.maxSupportStepM<=7*PLAYER_DT+1e-8);
  assert.ok([r.minBodyBallGapM,r.maxForwardReachM,r.maxBodyDriftM,r.final.bodySpeedMps,
   t.final.forwardMps,t.final.forwardSpinRadS].every(Number.isFinite));
  assert.deepEqual(measureRaisedSoleBrake(R,dir,args),t,'deterministic feedback screening replay');
 }
});

// The previous continuous lead controller followed the ball too closely
// and subsequently outran its rapidly dropping speed. Compare a bounded
// geometric deadband without modifying sole height, friction, collider,
// body capacity, or the successful earlier-body-only references.
test('#893 causal sole contact geometric lead band screening', {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const liveLeadBandM of [.06,.09,.12])for(const initialSpeed of [3.22,3.42,3.62])for(const dir of [1,-1]){
  const args={initialSpeed,brakingMps2:4.5,holdTicks:60,prepareFromGround:true,
   withRunner:true,runnerStopMarginM:.42,livePlan:true,liveProjectionReserveM:.26,liveContactReserveM:.10,liveLeadBandM};
  const t=measureRaisedSoleBrake(R,dir,args),r=t.runner;
  const exclusive=t.startCount===1&&t.endCount===1&&t.verticalSolverTicks>0&&t.forceTicks>0&&
   r.legTicks===0&&r.supportTicks===0&&r.supportStarts===0&&r.concurrentTicks===0;
  const success=exclusive&&r.bodyAheadTicks===0&&t.postReleaseRestTicks>=15&&
   t.minForwardSpeed>=-.12&&t.maxBallZ<=BALL_RADIUS+.04&&r.final.bodySpeedMps<=.12&&
   t.livePlan.stage==='done'&&Math.abs(t.livePlan.finalShoe.z-FOOT_CONTACT_CENTER_HEIGHT_M)<1e-8;
  if(initialSpeed===3.22||initialSpeed===3.42&&liveLeadBandM>=.09){
   assert.ok(success,'certified lead-band reference must remain exclusive');
   assert.ok(t.postReleaseRestTicks>=60);
   assert.equal(t.preparationContactTicks,0);
  }
  console.log('ME-893 SOLE LEAD BAND '+JSON.stringify({dir,initialSpeed,liveLeadBandM,success,exclusive,
   firstStart:t.firstStart,lastEnd:t.lastEnd,firstRestTick:t.firstRestTick,postReleaseRestTicks:t.postReleaseRestTicks,
   minForwardSpeed:t.minForwardSpeed,maxBallZ:t.maxBallZ,startCount:t.startCount,endCount:t.endCount,
   verticalSolverTicks:t.verticalSolverTicks,forceTicks:t.forceTicks,maxForceN:t.maxForceN,final:t.final,
   livePlan:t.livePlan,runner:r,samples:t.samples}));
  assert.ok(t.maxShoeStepM<=7*PLAYER_DT+1e-8);
  assert.ok(t.maxVerticalShoeSpeed<=1.5+1e-8);
  assert.ok(r.maxSupportStepM<=7*PLAYER_DT+1e-8);
  assert.ok([r.minBodyBallGapM,r.maxForwardReachM,r.maxBodyDriftM,r.final.bodySpeedMps,
   t.final.forwardMps,t.final.forwardSpinRadS].every(Number.isFinite));
  assert.deepEqual(measureRaisedSoleBrake(R,dir,args),t,'deterministic lead band replay');
 }
});

// Previous native traces show the runner reaccelerating after START
// to follow the selected shoe, then colliding as the sphere slows.
// Compare a monotonic braking request with an additional pessimistic
// ball stopping projection. The 9m/s² value and .30m gap are diagnostic
// hypotheses, not a normative human or ball limit. All body motion is
// still integrated by the existing mover at its unchanged limits.
test('#893 causal sole body no-reacceleration and live stop envelope screening', {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const liveBodyBrakePolicy of ['no-reaccel','no-reaccel+ball-envelope'])
 for(const initialSpeed of [3.22,3.42,3.62])for(const dir of [1,-1]){
  const args={initialSpeed,brakingMps2:4.5,holdTicks:60,prepareFromGround:true,
   withRunner:true,runnerStopMarginM:.42,livePlan:true,liveProjectionReserveM:.26,liveContactReserveM:.10,
   liveLeadBandM:.09,liveBodyBrakePolicy};
  const t=measureRaisedSoleBrake(R,dir,args),r=t.runner;
  const exclusive=t.startCount===1&&t.endCount===1&&t.verticalSolverTicks>0&&t.forceTicks>0&&
   r.legTicks===0&&r.supportTicks===0&&r.supportStarts===0&&r.concurrentTicks===0;
  const success=exclusive&&r.bodyAheadTicks===0&&t.postReleaseRestTicks>=15&&
   t.minForwardSpeed>=-.12&&t.maxBallZ<=BALL_RADIUS+.04&&r.final.bodySpeedMps<=.12&&
   t.livePlan.stage==='done'&&Math.abs(t.livePlan.finalShoe.z-FOOT_CONTACT_CENTER_HEIGHT_M)<1e-8;
  if(liveBodyBrakePolicy==='no-reaccel+ball-envelope'||initialSpeed<=3.42){
   assert.ok(success,'certified monotonic Brake reference must remain exclusive');
   assert.ok(t.postReleaseRestTicks>=60);
   assert.equal(t.preparationContactTicks,0);
   assert.ok(r.maxBodyDriftM<1e-4);
  }
  console.log('ME-893 SOLE BODY MONOTONIC '+JSON.stringify({dir,initialSpeed,liveBodyBrakePolicy,success,exclusive,
   firstStart:t.firstStart,lastEnd:t.lastEnd,firstRestTick:t.firstRestTick,postReleaseRestTicks:t.postReleaseRestTicks,
   minForwardSpeed:t.minForwardSpeed,maxBallZ:t.maxBallZ,startCount:t.startCount,endCount:t.endCount,
   verticalSolverTicks:t.verticalSolverTicks,forceTicks:t.forceTicks,maxForceN:t.maxForceN,final:t.final,
   livePlan:t.livePlan,runner:r,samples:t.samples}));
  assert.ok(t.maxShoeStepM<=7*PLAYER_DT+1e-8);
  assert.ok(t.maxVerticalShoeSpeed<=1.5+1e-8);
  assert.ok(r.maxSupportStepM<=7*PLAYER_DT+1e-8);
  assert.ok([r.minBodyBallGapM,r.maxForwardReachM,r.maxBodyDriftM,r.final.bodySpeedMps,
   t.final.forwardMps,t.final.forwardSpinRadS].every(Number.isFinite));
  assert.deepEqual(measureRaisedSoleBrake(R,dir,args),t,'deterministic monotonic braking replay');
 }
});

// The production-source proposal is deliberately not yet wired to live
// Carry. Require full deterministic native solver trace equivalence to the
// retained isolated comparator, not just matching final ball speed.
test('#893 shared sole Brake proposal preserves certified native traces', {timeout:30000},async()=>{
 const R=await initializeRapier(rapier);
 for(const initialSpeed of [3.22,3.42,3.62])for(const dir of [1,-1]){
  const args={initialSpeed,brakingMps2:4.5,holdTicks:60,prepareFromGround:true,withRunner:true,
   runnerStopMarginM:.42,livePlan:true,liveProjectionReserveM:.26,liveContactReserveM:.10,
   liveLeadBandM:.09,liveBodyBrakePolicy:'no-reaccel+ball-envelope'};
  const reference=measureRaisedSoleBrake(R,dir,args);
  const shared=measureRaisedSoleBrake(R,dir,{...args,liveSharedCandidate:true});
  assert.deepEqual(shared,reference,'shared proposal preserves complete native trace');
  assert.equal(shared.startCount,1);assert.equal(shared.endCount,1);
  assert.equal(shared.runner.legTicks,0);assert.equal(shared.runner.supportTicks,0);
  assert.equal(shared.runner.supportStarts,0);assert.equal(shared.runner.concurrentTicks,0);
  assert.equal(shared.runner.bodyAheadTicks,0);assert.equal(shared.activeAtEnd,false);
  assert.ok(shared.postReleaseRestTicks>=60);assert.equal(shared.livePlan.stage,'done');
  console.log('ME-893 SHARED SOLE PROPOSAL '+JSON.stringify({dir,initialSpeed,firstRestTick:shared.firstRestTick,
   lastEnd:shared.lastEnd,postReleaseRestTicks:shared.postReleaseRestTicks,maxForwardReachM:shared.runner.maxForwardReachM,
   maxRaisedReachM:shared.runner.maxRaisedReachM,stage:shared.livePlan.stage}));
 }
});

// #893 failed sole brakes: pure policy rules, no solver authority.
function liftedSoleSample({tick,ballX=.60,ballY=.22,ballSpeed=3.2,footX=.30,footZ=.30}){
 const foot=(x,y,z,vx)=>({position:{x,y,z},velocity:{x:vx,y:0,z:0},active:false,started:false,
  verticalSolverContacts:0,solverContacts:0});
 return {tick,actorId:'runner',ballRadiusM:.11,shoeHalfLengthM:.13,shoeHalfHeightM:.035,shoeRoundingM:.01,
  ball:{position:{x:ballX,y:ballY,z:.11},velocity:{x:ballSpeed,y:0,z:0}},
  feet:{left:foot(footX,.22,footZ,3.2),right:foot(0,-.22,.09,0)},
  bodyConflict:false,otherContact:false,exclusivePhysicalStart:false};
}
const soleRunner={id:'runner',x:0,y:0,vx:2.2,vy:0,facingRad:0};
const soleConfiguration={maxSpeedMps:4,accelerationMps2:6,brakingMps2:9};
const stopIntent={phase:'moderate',heading:{x:1,y:0},stop:true};
const soleEntry={proposalAvailable:true,selectedFoot:'left'};

test('#893 a failed sole brake may be attempted again only after ordinary action spacing',()=>{
 const failed=Object.freeze({status:'fallback',reason:'reach-envelope',failedTick:100,dispatched:false});
 const at=(tick,extra={})=>advanceNativeSoleBrakeTrial({previous:failed,entry:soleEntry,tick,player:soleRunner,
  intent:stopIntent,configuration:soleConfiguration,sample:liftedSoleSample({tick,footZ:.09}),...extra});
 assert.equal(at(100+SOLE_BRAKE_RETRY_SPACING_TICKS-1),failed);
 assert.equal(at(100+SOLE_BRAKE_RETRY_SPACING_TICKS,{entry:null}),failed);
 const retry=at(100+SOLE_BRAKE_RETRY_SPACING_TICKS);
 assert.equal(retry.stage,'lift');assert.equal(retry.dispatched,true);
 assert.equal(retry.verticalWitnessTick,null,'no contact is inherited from the failed attempt');
 assert.equal(retry.jointStopWitnessTick,null);
 assert.equal(at(200,{intent:{...stopIntent,stop:false}}),null);
});

test('#893 a lifted sole waits inside its body reach for a faster ball',()=>{
 let previous=advanceNativeSoleBrakeTrial({entry:soleEntry,tick:1,player:soleRunner,intent:stopIntent,
  configuration:soleConfiguration,sample:liftedSoleSample({tick:1})});
 for(let tick=2;tick<=20;tick++){
  const sample=liftedSoleSample({tick,footX:previous.target.x-soleRunner.vx/60});
  previous=advanceNativeSoleBrakeTrial({previous,tick,player:soleRunner,intent:stopIntent,
   configuration:soleConfiguration,sample});
  assert.equal(previous.status,'active');assert.equal(previous.stage,'lift');
  assert.ok(previous.target.x-soleRunner.vx/60<=.38+1e-9);
 }
});

test('#893 a lifted sole gives up a ball that rolled out of its lane',()=>{
 for(const mirror of [1,-1]){
  const run=ballY=>{
   const previous=advanceNativeSoleBrakeTrial({entry:soleEntry,tick:1,player:soleRunner,intent:stopIntent,
    configuration:soleConfiguration,sample:liftedSoleSample({tick:1})});
   return advanceNativeSoleBrakeTrial({previous,tick:2,player:soleRunner,intent:stopIntent,
    configuration:soleConfiguration,sample:liftedSoleSample({tick:2,ballY:ballY*mirror})});
  };
  assert.equal(run(.36).status,'active');
  const gone=run(.38);
  assert.equal(gone.status,'withdrawing-failed');assert.equal(gone.reason,'ball-out-of-lane');
 }
});
