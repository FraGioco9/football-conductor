import test from 'node:test';
import assert from 'node:assert/strict';
import {RUNNING_INTENSITIES,referenceRunningCapacity,referenceRunningLimits,resolveRunningKinematicLimits,createPlayerDutyKinematicResolver,REFERENCE_RUNNING_PHYSICS,REFERENCE_RUNNING_ARRIVAL_TOLERANCE_M,REFERENCE_RUNNING_ACCELERATION_TAPER} from '../src/running-capacity.mjs';
import {nativeReferenceCarryKinematics} from '../src/solo-carry-phases.mjs';
import {advanceFreePlayerKinematics,advancePlayerOrientation,advanceGoalkeeperBallOrientation,advanceContextPlayerOrientation,findActivePlayerBlocker,slideAlongPlayerContact,activePhysicalPair,resolvePlayerDestinationIntent,observeActiveMovementParticipants,selectLiveMovementDestination} from '../src/individual-kinematics.mjs';
import {smallSidedSetup,createIsolatedDeliveryIntentProvider,createDeliveryDestinationIntentProvider,resolveNativeKeeperDestinationIntent,resolveKeeperDuelAttackerIntent,keeperDuelAttackerTarget,keeperDuelReboundTarget,keeperDuelGoalkeeperTarget,keeperDuelCloseDownTarget,planNativeKeeperCloseDown,planNativeKeeperHighIntercept,createFallbackMovementIntentProvider,advanceMovingReceiverRelease,isMovingReceiverApproach,planNativeDescendingDeliveryTarget,createSmallSidedMovementSession,resolveSmallSidedMovementSession,resolveLabMovementPolicy,resolveLabMovementReceiptKind,resolveLabCarryReceiptPhase} from '../src/small-sided-lab-scenarios.mjs';
import {createNativeFundamentalMask,nativeLabFundamentalMask,nativePermittedAerialSurfaces,nativeLabAerialSequence,resolveNativeMovementPolicy} from '../src/native-fundamental-mask.mjs';
import {observePendingNativeGroundReception,planPendingNativeGroundLeadReception} from '../src/native-ground-lead-pass.mjs';
import {resolveNativeDuelPriorityIntent,resolveNativeDuelChaseIntent,planDuelRecoveryApproach,directedDribbleApproachTarget,planDribbleDefender} from '../src/isolated-dribble-touches.mjs';
import {createPlayerMovement,PLAYER_DT,PLAYER_PITCH,PLAYER_RADIUS_M,
 PLAYER_MIN_SEPARATION_M,PLAYER_MAX_SPEED_MPS,PLAYER_KINEMATIC_LIMITS,PLAYER_ACCEL_MPS2,
 PLAYER_BRAKE_MPS2,PLAYER_TURN_RAD_PER_S,INITIAL_PLAYERS} from '../src/player-movement.mjs';
import {SLIDE_MAX_SPEED_MPS,SLIDE_ACCEL_MPS2,SLIDE_BRAKE_MPS2} from '../src/sliding-tackle.mjs';
const limits=Object.freeze({
 dt:PLAYER_DT,maxSpeed:PLAYER_MAX_SPEED_MPS,
 acceleration:PLAYER_ACCEL_MPS2,braking:PLAYER_BRAKE_MPS2,
 turnRate:PLAYER_TURN_RAD_PER_S,
 maxX:PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M,
 maxY:PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M
});
const close=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<=eps,String(a)+' vs '+String(b));
const headingChange=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
test('ME-628 M1 mirrors HOME/AWAY free steps at 60 Hz without teleports',()=>{
 let home={x:-8,y:0,vx:0,vy:0},away={x:8,y:0,vx:0,vy:0};
 let homeFacing=0,awayFacing=Math.PI;
 let firstSpeed=0;
 for(let tick=0;tick<240;tick++){
  const oldHome=home,oldAway=away;
  home=advanceFreePlayerKinematics(home,{x:8,y:4},limits);
  away=advanceFreePlayerKinematics(away,{x:-8,y:4},limits);
  homeFacing=advancePlayerOrientation(homeFacing,home.vx,home.vy,limits);
  awayFacing=advancePlayerOrientation(awayFacing,away.vx,away.vy,limits);
  if(tick===0)firstSpeed=Math.hypot(home.vx,home.vy);
  close(home.x,-away.x);close(home.y,away.y);
  close(home.vx,-away.vx);close(home.vy,away.vy);
  assert.ok(Math.hypot(home.vx,home.vy)<=PLAYER_MAX_SPEED_MPS+1e-8);
  assert.ok(Math.hypot(home.x-oldHome.x,home.y-oldHome.y)<=
    PLAYER_MAX_SPEED_MPS*PLAYER_DT+1e-8);
  assert.ok(Math.hypot(home.vx-oldHome.vx,home.vy-oldHome.vy)<=
    PLAYER_BRAKE_MPS2*PLAYER_DT+1e-8);
  assert.ok(Object.isFrozen(home)&&Object.isFrozen(away));
  assert.ok(Math.hypot(away.vx-oldAway.vx,away.vy-oldAway.vy)<=
    PLAYER_BRAKE_MPS2*PLAYER_DT+1e-8);
 }
 close(firstSpeed,PLAYER_ACCEL_MPS2*PLAYER_DT);
 close(headingChange(homeFacing,Math.PI-awayFacing),0,1e-7);
});
test('ME-628 M1 brakes at target, stays inside pitch and keeps zero-speed facing',()=>{
 let p={x:0,y:0,vx:0,vy:0};
 for(let tick=0;tick<360;tick++)p=advanceFreePlayerKinematics(p,{x:2,y:0},limits);
 assert.ok(Math.abs(p.x-2)<0.04,'end x='+p.x);
 assert.ok(Math.hypot(p.vx,p.vy)<0.25);
 assert.equal(advancePlayerOrientation(-2,0,0,limits),-2);
 const edge=advanceFreePlayerKinematics({
  x:limits.maxX-0.001,y:limits.maxY-0.001,vx:7,vy:7
 },{x:limits.maxX+10,y:limits.maxY+10},limits);
 assert.equal(edge.x,limits.maxX);
 assert.equal(edge.y,limits.maxY);
 // M14: a clipped step still genuinely moved 1mm each axis. Velocity
 // must represent that measured displacement or the original Rapier
 // bridge would reject the 60Hz source (and could mistake it for a teleport).
 close(edge.vx,(edge.x-(limits.maxX-0.001))/PLAYER_DT,1e-10);
 close(edge.vy,(edge.y-(limits.maxY-0.001))/PLAYER_DT,1e-10);
 const halted=advanceFreePlayerKinematics(edge,
  {x:limits.maxX+10,y:limits.maxY+10},limits);
 assert.equal(halted.x,limits.maxX);
 assert.equal(halted.y,limits.maxY);
 assert.equal(halted.vx,0);assert.equal(halted.vy,0);
 assert.equal(advancePlayerOrientation(-2,halted.vx,halted.vy,limits),-2);
});
test('ME-628 M1 turn bound and stationary heading rely on actual velocity',()=>{
 let facing=0;
 for(let tick=0;tick<30;tick++){
  const next=advancePlayerOrientation(facing,0,2,limits);
  assert.ok(Math.abs(headingChange(next,facing))<=PLAYER_TURN_RAD_PER_S*PLAYER_DT+1e-12);
  facing=next;
 }
 assert.ok(facing>1.4);
 assert.equal(advancePlayerOrientation(facing,0,0,limits),facing);
});
test('ME-628 M1 rejects invalid current samples and nonfinite kinematic limits',()=>{
 const body={x:0,y:0,vx:0,vy:0},target={x:1,y:0};
 assert.throws(()=>advanceFreePlayerKinematics({...body,vx:NaN},target,limits),TypeError);
 assert.throws(()=>advanceFreePlayerKinematics(body,{x:Infinity,y:0},limits),TypeError);
 assert.throws(()=>advanceFreePlayerKinematics(body,target,{...limits,dt:0}),TypeError);
 assert.throws(()=>advancePlayerOrientation(NaN,1,0,limits),TypeError);
 assert.throws(()=>advancePlayerOrientation(0,0,1,{...limits,turnRate:-1}),TypeError);
});
test('ME-628 M1 canonical 22-player runner deterministic with 0.98 m separation',()=>{
 const a=createPlayerMovement(),b=createPlayerMovement();
 for(let tick=0;tick<180;tick++){
  const ball={x:10*Math.sin(tick/30),y:7*Math.cos(tick/25)};
  const one=a.step(ball),two=b.step(ball);
  assert.deepEqual(one,two);
  assert.equal(one.players.length,22);
  assert.equal(one.tick,tick+1);
  for(const p of one.players){
   assert.ok(Math.hypot(p.vx,p.vy)<=PLAYER_MAX_SPEED_MPS+1e-8);
   assert.ok(Math.abs(p.x)<=limits.maxX+1e-8);
   assert.ok(Math.abs(p.y)<=limits.maxY+1e-8);
  }
  for(let i=0;i<22;i++)for(let j=i+1;j<22;j++){
   const p=one.players[i],q=one.players[j];
   assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>=PLAYER_MIN_SEPARATION_M-1e-8);
  }
  assert.equal('officialPossession' in one,false);
  assert.equal('officialMatchAction' in one,false);
 }
 assert.deepEqual(a.reset().snapshot(),createPlayerMovement().snapshot());
});

test('ME-886 LOC-01 reference running capacities are immutable and shared with current Carry',()=>{
 const expected=[[3,2.5,3.5],[4.7,3.5,4.5],[8,4.8,5.5]];
 assert.deepEqual(RUNNING_INTENSITIES,['slow','moderate','sprint']);
 for(let i=0;i<RUNNING_INTENSITIES.length;i++){
  const capacity=referenceRunningCapacity(RUNNING_INTENSITIES[i]);
  assert.ok(Object.isFrozen(capacity));
  assert.deepEqual(Object.keys(capacity),['maxSpeedMps','accelerationMps2','brakingMps2']);
  assert.deepEqual(Object.values(capacity),expected[i]);
  const carry=nativeReferenceCarryKinematics(['control','moderate','sprint'][i]);
  for(const key of Object.keys(capacity))assert.equal(carry[key],capacity[key]);
 }
 for(const invalid of ['control','toString','__proto__',null,undefined])
  assert.throws(()=>referenceRunningCapacity(invalid),TypeError);
});
test('ME-886 LOC-01 canonical free mover attains each shared running capacity',()=>{
 for(const intensity of RUNNING_INTENSITIES){
  const c=referenceRunningCapacity(intensity);
  const local={...limits,maxSpeed:c.maxSpeedMps,acceleration:c.accelerationMps2,braking:c.brakingMps2};
  let home={x:-20,y:0,vx:0,vy:0},away={x:20,y:0,vx:0,vy:0};
  let peak=0,peakAcceleration=0,peakBrake=0;
  for(let tick=0;tick<1200;tick++){
   const prev=Math.hypot(home.vx,home.vy);
   home=advanceFreePlayerKinematics(home,{x:20,y:0},local);
   away=advanceFreePlayerKinematics(away,{x:-20,y:0},local);
   const speed=Math.hypot(home.vx,home.vy);
   peak=Math.max(peak,speed);
   peakAcceleration=Math.max(peakAcceleration,(speed-prev)/local.dt);
   peakBrake=Math.max(peakBrake,(prev-speed)/local.dt);
   close(home.x,-away.x);close(home.y,away.y);close(home.vx,-away.vx);close(home.vy,away.vy);
   assert.ok(speed<=local.maxSpeed+1e-8);
  }
  close(peak,local.maxSpeed);close(peakAcceleration,local.acceleration);close(peakBrake,local.braking);
  assert.ok(Math.abs(home.x-20)<.01);
 }
});

test('ME-886 LOC-02A reference running arrives at true rest without snapping',()=>{
 for(const intensity of RUNNING_INTENSITIES){
  const local=referenceRunningLimits(intensity,limits);
  for(const [x,y] of [[20,0],[0.01,0],[0.03,0],[3,4],[-20,15]]){
   let p={x:0,y:0,vx:0,vy:0},mirror={...p};
   for(let tick=0;tick<1200;tick++){
    const prev=p;
    p=advanceFreePlayerKinematics(p,{x,y},local);
    mirror=advanceFreePlayerKinematics(mirror,{x:-x,y},local);
    close(p.x,-mirror.x);close(p.y,mirror.y);
    close(p.vx,-mirror.vx);close(p.vy,mirror.vy);
    close(p.x-prev.x,p.vx*local.dt);close(p.y-prev.y,p.vy*local.dt);
    assert.ok(Math.hypot(p.vx,p.vy)<=local.maxSpeed+1e-8);
    assert.ok(Math.hypot(p.vx-prev.vx,p.vy-prev.vy)<=
     Math.max(local.acceleration,local.braking)*local.dt+1e-8);
   }
   assert.ok(Math.hypot(p.x-x,p.y-y)<=REFERENCE_RUNNING_ARRIVAL_TOLERANCE_M+1e-8);
   assert.equal(p.vx,0);assert.equal(p.vy,0);
   for(let tick=0;tick<60;tick++)assert.deepEqual(advanceFreePlayerKinematics(p,{x,y},local),p);
  }
 }
 for(const bad of [-1,NaN,Infinity,'0.02',null])
  assert.throws(()=>advanceFreePlayerKinematics({x:0,y:0,vx:0,vy:0},{x:1,y:0},
   {...limits,arrivalToleranceM:bad}),TypeError);
});
test('ME-886 LOC-02A intensity transitions and direction changes preserve inertia',()=>{
 let p={x:-20,y:0,vx:0,vy:0},mirror={x:20,y:0,vx:0,vy:0},heading=0,mirrorHeading=Math.PI;
 const sequence=[['sprint',20,0,180],['slow',20,0,120],['moderate',p.x,20,180],
  ['sprint',-20,0,360],['slow',-20,0,480]];
 for(const [intensity,x,y,ticks] of sequence){
  const local=referenceRunningLimits(intensity,limits);
  for(let tick=0;tick<ticks;tick++){
   const prev=p,oldHeading=heading;
   p=advanceFreePlayerKinematics(p,{x,y},local);
   mirror=advanceFreePlayerKinematics(mirror,{x:-x,y},local);
   heading=advancePlayerOrientation(heading,p.vx,p.vy,local);
   mirrorHeading=advancePlayerOrientation(mirrorHeading,mirror.vx,mirror.vy,local);
   close(p.x,-mirror.x);close(p.y,mirror.y);close(p.vx,-mirror.vx);close(p.vy,mirror.vy);
   close(headingChange(heading,Math.PI-mirrorHeading),0,1e-7);
   close(p.x-prev.x,p.vx*local.dt);close(p.y-prev.y,p.vy*local.dt);
   assert.ok(Math.hypot(p.vx,p.vy)<=Math.max(local.maxSpeed,Math.hypot(prev.vx,prev.vy))+1e-8);
   assert.ok(Math.hypot(p.vx-prev.vx,p.vy-prev.vy)<=Math.max(local.acceleration,local.braking)*local.dt+1e-8);
   assert.ok(Math.abs(headingChange(heading,oldHeading))<=local.turnRate*local.dt+1e-8);
  }
 }
 assert.ok(Math.hypot(p.x+20,p.y)<=REFERENCE_RUNNING_ARRIVAL_TOLERANCE_M+1e-8);
 assert.equal(p.vx,0);assert.equal(p.vy,0);
});

test('ME-886 LOC-03 ordinary duty intensity selection leaves action-specific duties alone',async()=>{
 const {ordinaryOffBallRunningIntensity:pace}=await import('../src/running-capacity.mjs');
 for(const kind of ['support-run','cover-pass','press-ball']){
  const jog=referenceRunningCapacity('slow');
  const k=REFERENCE_RUNNING_ACCELERATION_TAPER;
  const boundary=jog.maxSpeedMps**2/jog.accelerationMps2*(-Math.log1p(-k)-k)/k**2+jog.maxSpeedMps**2/(2*jog.brakingMps2);
  assert.equal(pace(kind,0),'slow');assert.equal(pace(kind,boundary),'slow');
  assert.equal(pace(kind,boundary+0.01),kind==='press-ball'?'sprint':'moderate');
  assert.equal(pace(kind,20),kind==='press-ball'?'sprint':'moderate');
 }
 for(const kind of ['carry-ball','approach-ball','goalkeeping','getting-up','shoulder-challenge','intercept-ball','block-shot','aerial-approach','hold-pass-target',undefined])
  assert.equal(pace(kind,20),null);
 for(const bad of [-1,NaN,Infinity,'3'])assert.throws(()=>pace('support-run',bad),TypeError);
});

test('ME-886 LOC-05 reference-50 sprint splits and stop envelope on real free mover',()=>{
 const local=referenceRunningLimits('sprint',limits);
 const target={x:45,y:0};
 let p={x:0,y:0,vx:0,vy:0},at={};
 for(let tick=1;tick<=600;tick++){
  p=advanceFreePlayerKinematics(p,target,local);
  if(at.cap===undefined&&p.vx>=local.maxSpeed-1e-8)at.cap=tick*local.dt;
  for(const d of [5,10,20,30])if(at[d]===undefined&&p.x>=d)at[d]=tick*local.dt;
 }
 // Broad candidate engineering bounds, not asserted human population percentiles.
 assert.ok(at.cap>=2.6&&at.cap<=2.8);
 assert.ok(at[5]>=1.5&&at[5]<=1.7);
 assert.ok(at[10]>=2.2&&at[10]<=2.5);
 assert.ok(at[20]>=3.4&&at[20]<=3.8);
 assert.ok(at[30]>=4.7&&at[30]<=5.1);
 let q={x:0,y:0,vx:local.maxSpeed,vy:0},ticks=0;
 while(q.vx!==0&&ticks<600){
  q=advanceFreePlayerKinematics(q,{x:q.x,y:q.y},local);ticks++;
 }
 assert.equal(q.vx,0);
 assert.ok(ticks*local.dt>=1.4&&ticks*local.dt<=1.6);
 assert.ok(q.x>=5.6&&q.x<=5.9);
});

test('ME-886 LOC-05 launch acceleration tapers and sharper turns shed more speed',()=>{
 const local=referenceRunningLimits('sprint',limits),target={x:45,y:0};
 let previous=Infinity;
 for(const speed of [0,2,4,6,7.5]){
  const p={x:0,y:0,vx:speed,vy:0};
  const next=advanceFreePlayerKinematics(p,target,local);
  const accel=(next.vx-speed)/local.dt;
  assert.ok(accel>0&&accel<previous);
  previous=accel;
 }
 const p={x:0,y:0,vx:8,vy:0};
 const speedAt=angle=>{
  let q=p;
  const destination={x:30*Math.cos(angle),y:30*Math.sin(angle)};
  for(let n=0;n<18;n++)q=advanceFreePlayerKinematics(q,destination,local);
  return Math.hypot(q.vx,q.vy);
 };
 assert.ok(speedAt(0)>speedAt(Math.PI/2));
 assert.ok(speedAt(Math.PI/2)>speedAt(Math.PI));
});

import {nativeGroundPassDistanceScale,planNativeGroundLeadPass,planNativeGroundReceiverApproach} from '../src/native-ground-lead-pass.mjs';

test('F1-B1 shared rolling lead predicts mirrored forward/lateral/diagonal running recipients, never a completed pass',()=>{
 const fixture={ball:{x:0,y:0},velocity:{x:0,y:0},spin:{x:0,y:0},
  limits,deceleration:0.8,maxTimeS:3,reachToleranceM:0.25,ballMassKg:0.43,
  ballRadiusM:0.11,ballInertiaKgM2:2/3*0.43*0.11**2,baseImpulseNs:2.4,isLegalTarget:()=>true};
 for(const [vx,vy] of [[1.8,0],[0,2],[1.4,1.4]]){
  const receiver={x:8,y:0,vx,vy};
  const a=planNativeGroundLeadPass({...fixture,receiver});
  const b=planNativeGroundLeadPass({...fixture,receiver:{x:-8,y:0,vx:-vx,vy}});
  assert.equal(a.status,'candidate');assert.equal(b.status,'candidate');
  close(a.target.x,-b.target.x);close(a.target.y,b.target.y);close(a.estimatedArrivalS,b.estimatedArrivalS);
  close(a.impulseNs.x,-b.impulseNs.x);close(a.impulseNs.y,b.impulseNs.y);
  assert.ok(Math.hypot(a.target.x-receiver.x,a.target.y-receiver.y)>0.1);
  assert.equal(a.officialPassCompleted,false);assert.equal(a.officialPossession,false);assert.equal(a.estimatedOnly,true);
  assert.ok(a.estimatedErrorM<=fixture.reachToleranceM);
  assert.deepEqual(planNativeGroundLeadPass({...fixture,receiver}),a);
 }
 assert.equal(planNativeGroundLeadPass({...fixture,receiver:{x:8,y:0,vx:0,vy:0}}).status,'stationary');
 assert.equal(planNativeGroundLeadPass({...fixture,receiver:{x:8,y:0,vx:2,vy:0},isLegalTarget:()=>false}).status,'unavailable');
 assert.equal(planNativeGroundLeadPass({...fixture,receiver:{x:8,y:0,vx:limits.maxSpeed+1,vy:0}}).status,'unavailable');
 assert.equal(planNativeGroundLeadPass({...fixture,receiver:{x:40,y:0,vx:2,vy:0}}).status,'unavailable');
 for(const [distance,scale] of [[6,1.85],[12,2.45],[20,3.25]])close(nativeGroundPassDistanceScale(distance),scale);
});
test('F1-B1 reactive receiving prediction follows measured rolling trajectory, rejects absent and unreachable paths',()=>{
 const sample={ball:{x:0,y:0},velocity:{x:8,y:0},receiver:{x:6,y:1,vx:0,vy:0},
  limits,deceleration:0.8,maxTimeS:3,reachToleranceM:0.25,isLegalTarget:()=>true};
 const a=planNativeGroundReceiverApproach(sample);
 assert.equal(a.status,'candidate');assert.ok(a.target.x>0);close(a.target.y,0);
 assert.equal(a.officialPossession,false);
 const b=planNativeGroundReceiverApproach({...sample,ball:{x:0,y:0},velocity:{x:-8,y:0},receiver:{x:-6,y:1,vx:0,vy:0}});
 assert.equal(b.status,'candidate');close(b.target.x,-a.target.x);close(b.target.y,a.target.y);
 assert.deepEqual(planNativeGroundReceiverApproach(sample),a);
 for(const overrides of [{velocity:{x:0,y:0}},{receiver:{x:6,y:30,vx:0,vy:0}},{isLegalTarget:()=>false},{maxTimeS:0.01}])
  assert.equal(planNativeGroundReceiverApproach({...sample,...overrides}).status,'unavailable');
});

test('F1-B3 live receiving approach requires current authenticated delivery provenance and measured grounded trajectory',()=>{
 const receiver={id:'home-9',team:'home',role:'forward',x:6,y:1,vx:0,vy:0};
 const delivery={source:'native-executor-pending-ground-lead',observationTick:24,tick:20,kind:'pass',lofted:false,airborne:false,
  actualPhysicsImpulseApplied:true,leadTarget:{estimatedOnly:true,x:12,y:5},actorId:'home-10',recipientId:receiver.id,team:'home',ballRadiusM:0.11,decelerationMps2:0.8};
 const input={delivery,tick:24,ball:{x:0,y:0,z:0.11},velocity:{x:8,y:0,z:0},receiver,limits,isLegalTarget:()=>true};
 const a=planPendingNativeGroundLeadReception(input);
 assert.equal(a.status,'candidate');assert.equal(a.deliveryTick,20);assert.equal(a.observationTick,24);assert.equal(a.actorId,'home-10');
 close(a.target.y,0);assert.notDeepEqual(a.target,{x:12,y:5});assert.equal(a.officialPossession,false);
 for(const d of [null,{...delivery,observationTick:23},{...delivery,actualPhysicsImpulseApplied:false},{...delivery,recipientId:'home-8'},{...delivery,airborne:true},{...delivery,lofted:true},{...delivery,leadTarget:null},{...delivery,tick:25}]){
  assert.equal(planPendingNativeGroundLeadReception({...input,delivery:d}).status,'unavailable');
 }
 assert.equal(planPendingNativeGroundLeadReception({...input,ball:{...input.ball,z:1}}).status,'unavailable');
 assert.equal(planPendingNativeGroundLeadReception({...input,velocity:{x:0,y:0,z:0}}).status,'unavailable');
});


test('SE-04A same physical running intent resolves identical capacity and free trace',()=>{
 const duty={...limits,maxSpeed:4,acceleration:6,braking:9};
 for(const intensity of RUNNING_INTENSITIES){
  const a=resolveRunningKinematicLimits({baseLimits:limits,selectedLimits:limits,runningIntensity:intensity});
  const b=resolveRunningKinematicLimits({baseLimits:limits,selectedLimits:limits,ordinaryIntensity:intensity});
  assert.deepEqual(a,referenceRunningLimits(intensity,limits));
  assert.deepEqual(a,b);
  let p={x:-8,y:0,vx:0,vy:0},q={...p};
  for(let t=0;t<240;t++){
   p=advanceFreePlayerKinematics(p,{x:8,y:4},a);
   q=advanceFreePlayerKinematics(q,{x:8,y:4},b);
   assert.deepEqual(p,q);
  }
 }
 assert.equal(resolveRunningKinematicLimits({baseLimits:limits,selectedLimits:duty}),duty);
 assert.equal(resolveRunningKinematicLimits({baseLimits:limits,selectedLimits:duty,restart:true,ordinaryIntensity:'sprint'}),limits);
 assert.deepEqual(resolveRunningKinematicLimits({baseLimits:limits,selectedLimits:duty,receivingApproach:true}),referenceRunningLimits('slow',duty));
});
test('SE-04A facing modes share original capped orientation without fixture metadata',()=>{
 for(const team of ['home','away']){
  const p={id:team+'-1',team,x:team==='home'?-2:2,y:1,vx:0.3,vy:-0.8,facingRad:team==='home'?0:Math.PI};
  const ball={x:0,y:3};
  assert.equal(advanceContextPlayerOrientation(p,ball,limits,'velocity'),advancePlayerOrientation(p.facingRad,p.vx,p.vy,limits));
  assert.equal(advanceContextPlayerOrientation(p,ball,limits,'ball'),advancePlayerOrientation(p.facingRad,ball.x-p.x,ball.y-p.y,limits));
  assert.equal(advanceContextPlayerOrientation(p,ball,limits,'keeper-ball'),advanceGoalkeeperBallOrientation(p,ball,limits));
  assert.throws(()=>advanceContextPlayerOrientation(p,ball,limits,'lab'),TypeError);
 }
});
test('SE-04A inactive IDs and ordering cannot block active displacement or feedback pair',()=>{
 const p={id:'home-10',x:0,y:0},real={id:'away-2',x:1.9,y:0},ghost={id:'home-3',x:0.9,y:0},ghost2={id:'away-9',x:1,y:0};
 const active=new Set([p.id,real.id]),alone=new Set([p.id]);
 const candidate={x:1,y:0};
 for(const order of [[p,ghost,ghost2,real],[ghost2,real,ghost,p],[ghost,p,real,ghost2]]){
  assert.equal(findActivePlayerBlocker(p,candidate,order,active,PLAYER_MIN_SEPARATION_M),real);
  assert.equal(findActivePlayerBlocker(p,candidate,order,alone,PLAYER_MIN_SEPARATION_M),undefined);
  assert.equal(activePhysicalPair(p,ghost,active),false);
  assert.equal(activePhysicalPair(p,real,active),true);
 }
 assert.equal(findActivePlayerBlocker(p,candidate,[p,ghost,real],null,PLAYER_MIN_SEPARATION_M),ghost);
 assert.equal(activePhysicalPair(p,ghost,null),true);
});

test('SE-04A all physical duty envelopes preserve original priority, parameters and integration',()=>{
 const base=PLAYER_KINEMATIC_LIMITS;
 const slideBounds={maxSpeed:SLIDE_MAX_SPEED_MPS,acceleration:SLIDE_ACCEL_MPS2,braking:SLIDE_BRAKE_MPS2};
 const resolve=createPlayerDutyKinematicResolver(base,slideBounds);
 // Independently reproduce the former mover envelopes and order.
 const closeBounds={...base,maxSpeed:4,acceleration:6,braking:9};
 const chase={...closeBounds,maxSpeed:6,acceleration:9,braking:12};
 const recovery={...chase,maxSpeed:6.5,acceleration:15,braking:15};
 const slide={...closeBounds,...slideBounds};
 assert.equal(base.maxSpeed,7);
 assert.deepEqual(RUNNING_INTENSITIES.map(p=>referenceRunningCapacity(p).maxSpeedMps),[3,4.7,8]);
 const phase={maxSpeedMps:5.2,accelerationMps2:4.1,brakingMps2:5.4};
 let cases=0,steps=0;
 for(let mask=0;mask<256;mask++)for(const carry of [null,{configuration:phase,runningPhysics:false},{configuration:phase,runningPhysics:true}]){
  const flags=Array.from({length:8},(_,bit)=>Boolean(mask&(1<<bit)));
  const [gettingUp,balanced,collecting,sliding,recovering,chasing,looseBallChase,closeControl]=flags;
  const balance=balanced?{maxSpeed:2.1}:null;
  const expected=gettingUp?{...closeBounds,braking:15}:balance?{...closeBounds,maxSpeed:balance.maxSpeed,acceleration:12,braking:32}:
   collecting?recovery:sliding?slide:recovering?recovery:chasing?chase:carry?
    {...closeBounds,maxSpeed:phase.maxSpeedMps,acceleration:phase.accelerationMps2,braking:phase.brakingMps2,
     ...(carry.runningPhysics?REFERENCE_RUNNING_PHYSICS:{})}:looseBallChase?chase:closeControl?closeBounds:base;
  const observed=resolve({gettingUp,balance,collecting,sliding,recovering,chasing,carry,looseBallChase,closeControl});
  assert.deepEqual(observed,expected);
  if(expected===base)assert.equal(observed,base,'Keep reference identity for ordinary/restart dispatch');
  for(const sign of [-1,1]){
   let a={x:-8*sign,y:1,vx:sign*0.9,vy:0},b={...a};
   for(let tick=0;tick<12;tick++){
    a=advanceFreePlayerKinematics(a,{x:8*sign,y:4},observed);
    b=advanceFreePlayerKinematics(b,{x:8*sign,y:4},expected);
    assert.deepEqual(a,b);steps++;
   }
  }
  cases++;
 }
 assert.equal(cases,768);assert.equal(steps,18432);
 console.log('SE_04A_DUTY_CAPACITY_TOTALS '+JSON.stringify({cases,steps,status:'PASS'}));
});

test('SE-04B.1 isolated delivery requests preserve former destination priority for every mirrored variant',()=>{
 let cases=0;
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const [id,extra] of [['pass-pair',{}],['pass-pair',{movingGroundReceiver:true}],['cross-pair',{}],['shot-solo',{}],['shot-solo',{firstTimeShot:true}]]){
  const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra});
  const provider=createIsolatedDeliveryIntentProvider(fixture);
  for(const initial of fixture.staged.filter(p=>fixture.activeIds.includes(p.id))){
   const p={...initial,x:initial.x+0.07,y:initial.y-0.09};
   const liveTarget=Object.freeze({x:p.x+2,y:p.y+1});
   for(const released of [false,true])for(const liveDelivery of [null,{kind:'aerial-approach',plan:{target:liveTarget}},{kind:'ground-receive-approach',plan:{target:liveTarget}}]){
    const expected=fixture.firstTimeShot?{x:p.baseX,y:p.baseY}:
     id==='pass-pair'&&liveDelivery?.kind==='ground-receive-approach'?liveTarget:
     p.id===fixture.movingGroundReceiver?.receiverId?(released?{x:p.x,y:p.y}:fixture.movingGroundReceiver.target):
     p.id===side+'-10'?{x:fixture.ball.x+(side==='home'?0.10:-0.10),y:fixture.ball.y}:{x:p.baseX,y:p.baseY};
    const before={...p};
    const actual=resolvePlayerDestinationIntent(p,provider(p,{released,liveDelivery}));
    assert.deepEqual(actual,expected);
    if(expected===liveTarget)assert.equal(actual,liveTarget);
    assert.deepEqual(p,before);cases++;
   }
  }
 }
 assert.equal(cases,2880);
 for(const side of ['home','away']){
  const f=smallSidedSetup('pass-pair',side,INITIAL_PLAYERS,{interceptionStart:true});
  assert.equal(createIsolatedDeliveryIntentProvider(f)(f.staged[0]),null);
 }
 assert.equal(createIsolatedDeliveryIntentProvider(null)({}),null);
 assert.equal(resolvePlayerDestinationIntent({},null),null);
 assert.throws(()=>resolvePlayerDestinationIntent({},{kind:'unknown'}),TypeError);
 assert.throws(()=>resolvePlayerDestinationIntent({},{kind:'destination',target:{x:NaN,y:0}}),TypeError);
 console.log('SE_04B_ISOLATED_DESTINATION_TOTALS '+JSON.stringify({cases,status:'PASS'}));
});

test('SE-04B.2 contested delivery destination requests preserve live intervention and lazy recovery precedence',()=>{
 let cases=0,recoveries=0;
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const [id,extra,phases] of [
  ['defender-1v1',{blockStart:true},[undefined,'ready','flight','blocked']],
  ['pass-pair',{interceptionStart:true},[undefined,'ready','flight','intercepted','collected','received']]
 ]){
  const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra});
  const provider=createDeliveryDestinationIntentProvider(fixture);
  const initiator=side+'-10',defender=fixture.opponent+'-2';
  for(const initial of fixture.staged.filter(p=>fixture.activeIds.includes(p.id))){
   const p={...initial,x:initial.x+0.07,y:initial.y-0.09};
   const before={...p},live=Object.freeze({x:p.x+2,y:p.y+1}),recovery=Object.freeze({x:p.x-1,y:p.y+2});
   const base={x:p.baseX,y:p.baseY},hold={x:p.x,y:p.y},start={x:fixture.ball.x+(side==='home'?0.10:-0.10),y:fixture.ball.y};
   for(const phase of phases)for(const defensiveKind of [undefined,'block','interception'])for(const target of [undefined,live]){
    let expected=null,expectedCalls=0,calls=0;
    const recover=()=>{calls++;return recovery;};
    if(extra.blockStart){
     if(p.id===initiator)expected=phase==='ready'?start:hold;
     if(p.id===defender){
      expected=(defensiveKind==='block'?target:null)??(phase==='blocked'?(expectedCalls++,recovery):hold);
     }
    }else if(p.id===defender){
     if(['intercepted','collected'].includes(phase)){expectedCalls++;expected=recovery;}
     else if(phase==='flight')expected=(defensiveKind==='interception'?target:null)??(expectedCalls++,recovery);
     else expected=base;
    }else expected=p.id===initiator&&phase==='ready'?start:base;
    const actual=resolvePlayerDestinationIntent(p,provider(p,{
     blockPhase:extra.blockStart?phase:undefined,interceptionPhase:extra.interceptionStart?phase:undefined,
     defensiveKind,blockTarget:target,interceptionTarget:target,recover}));
    assert.deepEqual(actual,expected);
    if(expected===live||expected===recovery)assert.equal(actual,expected);
    assert.equal(calls,expectedCalls);
    assert.deepEqual(p,before);
    recoveries+=calls;cases++;
   }
  }
 }
 assert.equal(cases,10800);
 assert.equal(recoveries,1320);
 // Ordinary isolated delivery goes through exactly the prior provider.
 const ordinary=smallSidedSetup('pass-pair','home',INITIAL_PLAYERS,{movingGroundReceiver:true});
 const a=createDeliveryDestinationIntentProvider(ordinary),b=createIsolatedDeliveryIntentProvider(ordinary);
 for(const p of ordinary.staged)assert.deepEqual(a(p),b(p));
 assert.equal(createDeliveryDestinationIntentProvider(null)({}),null);
 console.log('SE_04B_CONTESTED_DESTINATION_TOTALS '+JSON.stringify({cases,recoveries,status:'PASS'}));
});

test('SE-04B.3 duel intervention destination priority preserves explicit directed and collective order',()=>{
 let cases=0;
 const pts=Array.from({length:5},(_,i)=>Object.freeze({x:i+1,y:i+2}));
 for(const side of ['home','away'])for(const balanceFirst of [false,true])for(let mask=0;mask<32;mask++)
 for(const slide of [null,{phase:'slide',plan:{target:pts[3]}},{phase:'recovery',canPursueDuringRecovery:false},{phase:'recovery',canPursueDuringRecovery:true}]){
  const [gettingUp,balanced,collecting,releasing,shouldering]=Array.from({length:5},(_,i)=>Boolean(mask&(1<<i)));
  const p={id:side+'-10',x:side==='home'?2:-2,y:1};const before={...p},hold={x:p.x,y:p.y};
  let calls=0,expectedCalls=0;
  const expected=balanceFirst&&balanced?pts[0]:gettingUp?hold:balanced?pts[0]:
   collecting?(expectedCalls++,pts[1]):releasing?(expectedCalls++,pts[2]):slide?.phase==='slide'?pts[3]:
   slide?.phase==='recovery'&&!slide.canPursueDuringRecovery?hold:shouldering?pts[4]:null;
  const actual=resolvePlayerDestinationIntent(p,resolveNativeDuelPriorityIntent({gettingUp,balanceFirst,
   balance:balanced?{target:pts[0]}:null,collect:collecting?()=>{calls++;return pts[1];}:null,
   release:releasing?()=>{calls++;return pts[2];}:null,slide,shoulder:shouldering?{target:pts[4]}:null}));
  assert.deepEqual(actual,expected);if(pts.includes(expected))assert.equal(actual,expected);
  assert.equal(calls,expectedCalls);assert.deepEqual(p,before);cases++;
 }
 assert.equal(cases,512);
 console.log('SE_04B_DUEL_PRIORITY_TOTALS '+JSON.stringify({cases,status:'PASS'}));
});
test('SE-04B.3 duel pursuit preserves live planner and selected target identity',()=>{
 let cases=0;
 const targets=Array.from({length:4},(_,i)=>Object.freeze({x:i+2,y:i+3}));
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const fixture=smallSidedSetup('dribble-1v1',side,INITIAL_PLAYERS,{variantIndex});
  const attacker=fixture.staged.find(p=>p.id===side+'-10'),defender=fixture.staged.find(p=>p.id===fixture.opponent+'-2');
  const ball=fixture.ball,velocity={x:side==='home'?1:-1,y:0.2};
  for(const p of [attacker,defender])for(const candidateId of [null,attacker.id])for(let mask=0;mask<16;mask++){
   const shoulder=mask&1?{actorId:p.id,target:targets[0]}:null,interception=mask&2?{actorId:p.id,target:targets[1]}:null;
   const alignment=mask&4?{[p.id]:{target:targets[2]}}:null,looseApproaches=mask&8?{[p.id]:{target:targets[3]}}:null;
   const before={...p};
   const expected=shoulder?.target??interception?.target??alignment?.[p.id].target??looseApproaches?.[p.id].target??
    (p.id===attacker.id?(candidateId===p.id?planDuelRecoveryApproach(p,ball,velocity):
     directedDribbleApproachTarget(p,ball,velocity,side,defender)):
     planDribbleDefender({attackingSide:side,attacker,defender,ballPosition:ball,ballVelocity:velocity}).target);
   const actual=resolvePlayerDestinationIntent(p,resolveNativeDuelChaseIntent(p,{actors:{attacker,defender,attackingSide:side,candidateId},shoulder,interception,alignment,looseApproaches,ball,velocity}));
   assert.deepEqual(actual,expected);if(targets.includes(expected))assert.equal(actual,expected);
   assert.deepEqual(p,before);cases++;
  }
 }
 assert.equal(cases,3840);
 assert.equal(resolveNativeDuelChaseIntent({},{}),null);
 console.log('SE_04B_DUEL_CHASE_TOTALS '+JSON.stringify({cases,status:'PASS'}));
});
test('SE-04B.3 keeper destination preserves isolated variants and collective live priorities',()=>{
 let isolated=0,collective=0;
 const base=(team,ball,polarity=1)=>Object.freeze({x:(team==='home'?-1:1)*polarity*49,y:ball.y*0.2});
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const fixture=smallSidedSetup('keeper-1v1',side,INITIAL_PLAYERS,{variantIndex});
  const players=fixture.staged,activeIds=new Set(fixture.activeIds);
  const attacker=players.find(p=>p.id===side+'-10'),keeper=players.find(p=>p.id===fixture.opponent+'-1');
  const dir=side==='home'?1:-1;
  for(const ball of [fixture.ball,{x:dir*44,y:1,z:0.1},{x:dir*47,y:0,z:3}])
  for(const closeDown of [false,true])for(const rebound of [false,true]){
   const velocity={x:dir*1,y:0,z:-1},b=base(keeper.team,ball);
   const expected=(closeDown?keeperDuelCloseDownTarget(side,keeper,attacker,ball,velocity):null)??keeperDuelGoalkeeperTarget(side,variantIndex,attacker,ball,b);
   const actual=resolvePlayerDestinationIntent(keeper,resolveNativeKeeperDestinationIntent(keeper,{fixture,collective:false,players,activeIds,ball,ballPosition:ball,velocity,closeDown,baseline:base}));
   assert.deepEqual(actual,expected);
   assert.deepEqual(resolvePlayerDestinationIntent(attacker,resolveKeeperDuelAttackerIntent(fixture,attacker,{rebound,ball,velocity})),
    rebound?keeperDuelReboundTarget(side,variantIndex,attacker,ball,velocity):keeperDuelAttackerTarget(side,variantIndex,attacker,ball));
   isolated+=2;
  }
 }
 for(const team of ['home','away'])for(const attackPolarity of [-1,1]){
  const dir=(team==='home'?-1:1)*attackPolarity,opponent=team==='home'?'away':'home';
  const keeper={id:team+'-1',team,role:'goalkeeper',x:dir*47,y:0,vx:0,vy:0};
  const rival={id:opponent+'-10',team:opponent,x:dir*45,y:0};
  const ghost={id:opponent+'-9',team:opponent,x:dir*46,y:0};
  const players=[ghost,rival,keeper],activeIds=new Set([keeper.id,rival.id]);
  for(const held of [false,true])for(const delivery of [null,{team:opponent,kind:'cross'},{team:opponent,kind:'shot'},{team:opponent,kind:'pass',lofted:true},{team,kind:'cross'}])
  for(const [ball,velocity] of [[{x:dir*45,y:0,z:0.1},{x:0,y:0,z:0}],[{x:dir*47,y:0,z:3},{x:0,y:0,z:-2}],[{x:0,y:0,z:0.1},{x:0,y:0,z:0}]]){
   const control={delivery,keeperHold:held?{keeperId:keeper.id}:null};
   const high=!held&&delivery?.team!==team&&(delivery?.kind==='cross'||delivery?.lofted===true)?planNativeKeeperHighIntercept(keeper,ball,velocity,attackPolarity):null;
   const close=!held&&!high&&delivery?.kind!=='shot'?planNativeKeeperCloseDown(keeper,rival,ball,velocity,attackPolarity):null;
   const expected=held?{x:keeper.x,y:keeper.y}:high?.target??close??base(team,ball,attackPolarity);
   const before={...keeper};
   assert.deepEqual(resolvePlayerDestinationIntent(keeper,resolveNativeKeeperDestinationIntent(keeper,{collective:true,control,players,activeIds,ball,ballPosition:ball,velocity,attackPolarity,baseline:base})),expected);
   assert.deepEqual(keeper,before);collective++;
  }
 }
 assert.equal(isolated,1440);assert.equal(collective,120);
 console.log('SE_04B_KEEPER_DESTINATION_TOTALS '+JSON.stringify({isolated,collective,status:'PASS'}));
});

test('SE-04B.4 active perception preserves original actor order and excludes inactive slots',()=>{
 let cases=0;
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const id of ['carry-solo','dribble-1v1','keeper-1v1','overload-2v1','duel-3v3','full-field-native']){
  const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
  const activeIds=new Set(fixture.activeIds);
  for(const players of [fixture.staged,[...fixture.staged].reverse()]){
   const observed=observeActiveMovementParticipants(players,activeIds);
   const expected=players.filter(p=>activeIds.has(p.id));
   assert.deepEqual(observed.active,expected);
   assert.deepEqual(observed.outfield,players.filter(p=>activeIds.has(p.id)&&p.role!=='goalkeeper'));
   assert.deepEqual(observed.goalkeepers,players.filter(p=>activeIds.has(p.id)&&p.role==='goalkeeper'));
   for(const p of players){
    assert.equal(observed.find(p.id,p.team),activeIds.has(p.id)?p:undefined);
    assert.equal(observed.find(p.id,p.team==='home'?'away':'home'),undefined);
   }
   cases++;
  }
 }
 assert.equal(cases,720);
 console.log('SE_04B_ACTIVE_PERCEPTION_TOTALS '+JSON.stringify({cases,status:'PASS'}));
});
test('SE-04B.4 live destination priority preserves selected proposal identity',()=>{
 let cases=0;
 for(const sign of [-1,1])for(let mask=0;mask<32;mask++){
  const pts=Array.from({length:5},(_,i)=>Object.freeze({x:sign*(i+1),y:i+2}));
  const plans=pts.map((target,i)=>mask&(1<<i)?{target}:null);
  const [delivery,openCarry,opposedCarry,looseRecovery,collective]=plans;
  const expected=delivery?.target??openCarry?.target??opposedCarry?.target??looseRecovery?.target??collective?.target??null;
  assert.equal(selectLiveMovementDestination({delivery:delivery?{plan:delivery}:null,openCarry,opposedCarry,looseRecovery,collective}),expected);
  cases++;
 }
 assert.equal(cases,64);
 assert.equal(selectLiveMovementDestination({delivery:{plan:{}},collective:{target:limits}}),limits);
 console.log('SE_04B_LIVE_DESTINATION_TOTALS '+JSON.stringify({cases,status:'PASS'}));
});
test('SE-04B.4 descending arrival reuses original height, timing and foot offset',()=>{
 let cases=0,reachable=0;
 const bound=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 for(const sign of [-1,1])for(const height of [0.85,1.95,2.4,0.2])for(const z of [0,0.85,1.6,3,9])
 for(const vz of [-3,-1,0,2,8])for(const vx of [0,0.15,0.16,4]){
  const ball={x:sign*50.8,y:32.9},ballPosition={...ball,z},velocity={x:sign*vx,y:0,z:vz};
  const disc=vz*vz+19.62*(z-height);let expected=null;
  if(disc>=0){const t=(vz+Math.sqrt(disc))/9.81;if(t>0&&t<=3){
   const px=ball.x+velocity.x*t,py=ball.y+velocity.y*t,speed=Math.hypot(velocity.x,velocity.y);
   const offset=height===0.85&&speed>0.15?0.42/speed:0;
   expected={x:bound(px+velocity.x*offset,-51.99,51.99),y:bound(py+velocity.y*offset,-33.49,33.49)};reachable++;
  }}
  assert.deepEqual(planNativeDescendingDeliveryTarget(ball,ballPosition,velocity,height),expected);cases++;
 }
 assert.equal(cases,800);assert.ok(reachable>0&&reachable<cases);
 assert.equal(planNativeDescendingDeliveryTarget({x:0,y:0},{z:NaN},{x:0,y:0,z:0},0.85),null);
 console.log('SE_04B_DESCENDING_ARRIVAL_TOTALS '+JSON.stringify({cases,reachable,status:'PASS'}));
});
test('SE-04B.4 fixture fallback and moving receiver release preserve former requests',()=>{
 let fallback=0,releases=0;
 const bound=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const id of ['carry-solo','dribble-1v1','keeper-1v1','overload-2v1','duel-3v3']){
  const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
  const provider=createFallbackMovementIntentProvider(fixture,PLAYER_KINEMATIC_LIMITS);
  const attack=side==='home'?1:-1,ball=fixture.ball,velocity={x:attack*1,y:0.2};
  for(const p of fixture.staged.filter(p=>fixture.activeIds.includes(p.id)))for(const rebound of [false,true]){
   const carryOffset=rebound?0.42:-0.31;let expected;
   if(p.team===side){
    if(p.id===side+'-10')expected=id==='keeper-1v1'?(rebound?keeperDuelReboundTarget(side,variantIndex,p,ball,velocity):keeperDuelAttackerTarget(side,variantIndex,p,ball)):
     {x:ball.x+attack*(id==='carry-solo'?carryOffset:id==='dribble-1v1'?-0.40:-0.08),y:ball.y};
    else expected={x:bound(ball.x-attack*3,-PLAYER_KINEMATIC_LIMITS.maxX,PLAYER_KINEMATIC_LIMITS.maxX),y:bound(ball.y+(p.id.endsWith('-9')?-1:1)*5,-PLAYER_KINEMATIC_LIMITS.maxY,PLAYER_KINEMATIC_LIMITS.maxY)};
   }else expected={x:bound(ball.x+attack*1.2,-PLAYER_KINEMATIC_LIMITS.maxX,PLAYER_KINEMATIC_LIMITS.maxX),y:bound(ball.y+(p.id.endsWith('-3')?-3:p.id.endsWith('-4')?4:0),-PLAYER_KINEMATIC_LIMITS.maxY,PLAYER_KINEMATIC_LIMITS.maxY)};
   assert.deepEqual(resolvePlayerDestinationIntent(p,provider(p,{ball,velocity,rebound,carryOffset})),expected);fallback++;
  }
 }
 for(const side of ['home','away'])for(const movingGroundReceiver of [false,true])for(const released of [false,true])for(let mask=0;mask<32;mask++){
  const fixture=smallSidedSetup('pass-pair',side,INITIAL_PLAYERS,{movingGroundReceiver});
  const tick=5,action={tick:mask&1?tick:tick-1,action:mask&2?'pass':'shot',playerId:mask&4?side+'-10':side+'-9',appliedByRapier:!!(mask&8),actualPhysicsImpulseApplied:!!(mask&16)};
  const expected=released||movingGroundReceiver&&mask===31;
  assert.equal(advanceMovingReceiverRelease(fixture,released,action,tick),expected);
  assert.equal(isMovingReceiverApproach(fixture,side+'-9',expected),movingGroundReceiver&&!expected);
  assert.equal(isMovingReceiverApproach(fixture,side+'-10',expected),false);releases++;
 }
 assert.equal(fallback,1920);assert.equal(releases,256);
 console.log('SE_04B_FIXTURE_REQUEST_TOTALS '+JSON.stringify({fallback,releases,status:'PASS'}));
});

test('SE-04B.5 session-owned requests match direct compatibility mover and reset',()=>{
 let pairs=0,states=0;
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const [id,extra] of [['pass-pair',{}],['pass-pair',{researchMovingGroundReceiver:true}],['cross-pair',{}],['shot-solo',{}],['shot-solo',{researchFirstTimeShot:true}],['keeper-1v1',{}]]){
  const options={researchSmallSidedSituation:id,researchSmallSidedSide:side,researchSmallSidedVariantIndex:variantIndex,...extra};
  const binding=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
  const a=createPlayerMovement(options,binding),b=createPlayerMovement(options);
  assert.deepEqual(a.snapshot(),b.snapshot());states++;
  for(let tick=0;tick<4;tick++){
   const velocity={x:side==='home'?1:-1,y:0.1,z:0};
   assert.deepEqual(a.step(binding.fixture.ball,null,null,velocity),b.step(binding.fixture.ball,null,null,velocity));states++;
  }
  assert.deepEqual(a.reset().snapshot(),b.reset().snapshot());states++;pairs++;
  assert.equal(resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),binding);
 }
 assert.equal(pairs,360);assert.equal(states,2160);
 const options={researchSmallSidedSituation:'pass-pair',researchSmallSidedSide:'home'};
 const binding=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
 assert.throws(()=>createPlayerMovement({...options,researchSmallSidedSide:'away'},binding),TypeError);
 assert.throws(()=>createPlayerMovement(options,{...binding}),TypeError);
 assert.throws(()=>createPlayerMovement(options,null),TypeError);
 assert.throws(()=>createPlayerMovement({},binding),TypeError);
 assert.equal(createSmallSidedMovementSession({},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS),null);
 assert.deepEqual(createPlayerMovement({},null).snapshot(),createPlayerMovement().snapshot());
 console.log('SE_04B_SESSION_BINDING_TOTALS '+JSON.stringify({pairs,states,status:'PASS'}));
});
test('SE-04B.5 shared ground observation matches original gates across active roster contexts',()=>{
 let cases=0,candidates=0,facingOnly=0,excluded=0;
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,sourceId=side+'-10',receiverId=side+'-9';
  const players=INITIAL_PLAYERS.map(p=>p.id===receiverId?{...p,x:dir*3,y:0,vx:0,vy:0}:p.id===sourceId?{...p,x:0,y:0,vx:0,vy:0}:p);
  const receiver=players.find(p=>p.id===receiverId),extras=players.filter(p=>![receiverId,sourceId].includes(p.id));
  const tick=5,delivery={source:'native-executor-pending-ground-lead',observationTick:tick,tick:4,kind:'pass',lofted:false,airborne:false,
   actualPhysicsImpulseApplied:true,leadTarget:{estimatedOnly:true},recipientId:receiverId,actorId:sourceId,team:side,ballRadiusM:0.11,decelerationMps2:1.2};
  for(const size of [2,4,6,22])for(let mask=0;mask<32;mask++)for(const speed of [0.03,0.2,4]){
   const [sourceActive,receiverActive,matched,locked,restart]=Array.from({length:5},(_,i)=>Boolean(mask&(1<<i)));
   const activeIds=new Set(extras.slice(0,size-2).map(p=>p.id));
   if(sourceActive)activeIds.add(sourceId);if(receiverActive)activeIds.add(receiverId);
   const perception=observeActiveMovementParticipants(players,activeIds),collective=size!==2;
   const control=collective?{kind:'loose',delivery:{tick:matched?4:3,recipientId:receiverId}}:null;
   const ball={x:0,y:0,z:0.11},velocity={x:dir*speed,y:0,z:0};
   const actual=observePendingNativeGroundReception({delivery,tick,ball,velocity,perception,collective,control,restart,
    limits:PLAYER_KINEMATIC_LIMITS,isRecoveryLocked:id=>locked&&id===receiverId});
   let expected=null;
   if(sourceActive&&receiverActive&&(!collective||matched)&&!locked&&!restart){
    const plan=planPendingNativeGroundLeadReception({delivery,tick,ball,velocity,receiver,limits:PLAYER_KINEMATIC_LIMITS,isLegalTarget:()=>true});
    if(plan.status==='candidate'||plan.reason==='no-reachable-live-rolling-point')
     expected={receiverId,plan:plan.status==='candidate'?{kind:'ground-receive-approach',plan}:null,
      facing:{deliveryTick:4,actorId:sourceId,recipientId:receiverId,observationTick:tick}};
   }
   assert.deepEqual(actual,expected);
   if(actual?.plan)candidates++;else if(actual?.facing)facingOnly++;else excluded++;cases++;
  }
 }
 assert.equal(cases,768);assert.ok(candidates>0&&facingOnly>0&&excluded>0);
 console.log('SE_04B_GROUND_CONTEXT_TOTALS '+JSON.stringify({cases,candidates,facingOnly,excluded,status:'PASS'}));
});

test('SE-04B.6 LAB capability and surface translation preserves prior movement policy',()=>{
 let cases=0,boundCases=0,nativeCases=0;
 const ids=['pass-pair','cross-pair','shot-solo','carry-solo','dribble-1v1','defender-1v1','keeper-1v1','header-pair','chest-control','aerial-foot-control','aerial-duel','volley-solo','lofted-pass','lofted-short','lofted-switch','keeper-high-cross','keeper-high-intercept','overload-2v1','duel-2v2','duel-3v3','full-field-native',null];
 for(const id of ids)for(const side of ['home','away']){
  const f=id===null?null:smallSidedSetup(id,side,INITIAL_PLAYERS);
  const binding=id===null?null:createSmallSidedMovementSession({researchSmallSidedSituation:id,researchSmallSidedSide:side},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
  for(const collective of [false,true])for(const directedDribble of [false,true])
   for(const duelTackleProfile of ['mixed','standing','sliding','shoulder','interception'])
    for(const boundNativeFundamentals of [null,createNativeFundamentalMask(['pass','reception']),createNativeFundamentalMask(['cross','header','aerial-control','volley'])]){
     const mask=boundNativeFundamentals??nativeLabFundamentalMask({id:f?.id,collective,interceptionStart:f?.interceptionStart,blockStart:f?.blockStart,directedDribble,duelTackleProfile});
     const actual=resolveLabMovementPolicy(f,{boundNativeFundamentals,collective,directedDribble,duelTackleProfile});
     assert.equal(actual.defensiveMask,boundNativeFundamentals??actual.defensiveMask);
     assert.deepEqual(actual.defensiveMask,mask);
     assert.deepEqual(actual.aerialSurfaces,nativePermittedAerialSurfaces(mask,f?.aerialSurface??'all',collective));
     const sequence=nativeLabAerialSequence(f??{},{collective});
     // The collective cross only picks its landing trajectory; the isolated one stays unselected.
     const crossSurface=collective&&f?.id==='cross-pair'?'landing':sequence?.surface??null;
     assert.equal(actual.crossSurface,crossSurface);
     assert.ok(Object.isFrozen(actual));cases++;
     const native=resolveNativeMovementPolicy({defensiveMask:mask,collective,aerialRestriction:f?.aerialSurface??'all',crossSurface});
     assert.deepEqual(native,actual);assert.equal(native.defensiveMask,mask);nativeCases++;
     if(binding){assert.deepEqual(binding.movementPolicy({boundNativeFundamentals,collective,directedDribble,duelTackleProfile}),actual);boundCases++;}
    }
 }
 assert.equal(cases,2640);assert.equal(boundCases,2520);assert.equal(nativeCases,2640);
 console.log('SE_04B13_POLICY_BOUNDARY '+JSON.stringify({boundCases,nativeCases,fixtureFreeCases:nativeCases-boundCases,status:'PASS'}));
 console.log('SE_04B_LAB_POLICY_TOTALS '+JSON.stringify({cases,status:'PASS'}));
});

test('SE-04B.6 residual receipt role routing preserves the prior independent classification',()=>{
 let cases=0;
 for(const side of ['home','away']){
  const opponent=side==='home'?'away':'home';
  const profiles=[['pass-pair',{}],['pass-pair',{movingGroundReceiver:true}],['pass-pair',{interceptionStart:true}],['defender-1v1',{blockStart:true}],['cross-pair',{}],['shot-solo',{}],['carry-solo',{}],['dribble-1v1',{}],['duel-3v3',{}],['full-field-native',{}]];
  for(const [id,setup] of profiles){
   const f=smallSidedSetup(id,side,INITIAL_PLAYERS,setup);
   for(const p of f.staged.filter(p=>f.activeIds.includes(p.id)))
    for(const blockPhase of ['ready','flight','blocked'])for(const interceptionPhase of ['ready','flight','intercepted','collected'])
     for(const carrying of [false,true])for(const receivingApproach of [false,true])
      for(const duelMode of ['none','attack','loose','getting-up','shoulder','interception']){
       const duelActors=duelMode==='none'?null:{attacker:{id:side+'-10'}};
       const gettingUp=duelMode==='getting-up',duelShoulder=duelMode==='shoulder'?{actorId:p.id,sideOn:true}:null,
        duelInterception=duelMode==='interception'?{actorId:p.id}:null,duelProfile='mixed',duelBallKind=duelMode==='loose'?'loose':'controlled';
       const old=f.blockStart&&p.id===opponent+'-2'?(blockPhase==='blocked'?'press-ball':'block-shot'):
        f.interceptionStart&&p.id===opponent+'-2'?(interceptionPhase==='flight'?'intercept-ball':['intercepted','collected'].includes(interceptionPhase)?'carry-ball':'press-ball'):
        duelActors?(gettingUp?'getting-up':duelShoulder?.actorId===p.id&&duelShoulder.sideOn?'shoulder-challenge':duelInterception?.actorId===p.id?'intercept-ball':duelProfile==='mixed'&&duelBallKind==='loose'?'press-ball':p.id===duelActors.attacker.id?'carry-ball':'press-ball'):
        p.id===opponent+'-1'?'goalkeeping':p.team!==side?'press-ball':p.id===side+'-10'?
         ((id==='dribble-1v1'||id==='carry-solo'||carrying)?'carry-ball':'approach-ball'):
         receivingApproach?'support-run':['pass-pair','cross-pair','shot-solo'].includes(id)?'hold-pass-target':'support-run';
       assert.equal(resolveLabMovementReceiptKind(f,p,{blockPhase,interceptionPhase,duelActors,gettingUp,duelShoulder,duelInterception,duelProfile,duelBallKind,carrying,receivingApproach}),old);
       cases++;
      }
  }
 }
 assert.ok(cases>0);
 console.log('SE_04B_LAB_RECEIPT_TOTALS '+JSON.stringify({cases,status:'PASS'}));
});

test('SE-04B.7 legacy carry receipt phase preserves priority and evaluates measured fallback lazily',()=>{
 let cases=0;
 for(const id of ['carry-solo','dribble-1v1','pass-pair','full-field-native'])
  for(const collective of [false,true])for(const openCarry of [null,{phase:'moderate'},{phase:'sprint',carryIntent:{phase:'sprint'}}])
   for(const opposedCarry of [null,{phase:'control'}])for(const observed of [null,'moderate']){
    let calls=0;
    const expected=openCarry?.carryIntent?{carryPhase:openCarry.phase}:!collective&&id==='carry-solo'?{carryPhase:'control'}:openCarry?{carryPhase:openCarry.phase}:opposedCarry?{carryPhase:opposedCarry.phase}:!collective&&id==='dribble-1v1'&&observed!==null?{carryPhase:observed}:{};
    assert.deepEqual(resolveLabCarryReceiptPhase({id},{collective,openCarry,opposedCarry,soloPhase:'control',observeDribblePhase:()=>{calls++;return observed;}}),expected);
    assert.equal(calls,!collective&&id==='dribble-1v1'&&!openCarry&&!opposedCarry?1:0);
    cases++;
   }
 assert.equal(cases,96);
 console.log('SE_04B_CARRY_RECEIPT_TOTALS '+JSON.stringify({cases,status:'PASS'}));
});

// ME01-F step 2 (#1112): body contact stops only the motion into the other body.
test('ME01-F touching players slide along each other without closing or gaining speed',()=>{
 const player={x:0,y:0},blocker={x:0.82,y:0};
 let slid=0;
 for(let a=0;a<360;a+=15){
  const vx=5*Math.cos(a*Math.PI/180),vy=5*Math.sin(a*Math.PI/180);
  const step=slideAlongPlayerContact(player,{vx,vy},blocker,limits);
  if(!step){assert.ok(vx>0&&Math.abs(vy)<1e-6,'only a head-on step has nothing left');continue;}
  slid++;
  assert.ok(Math.hypot(step.vx,step.vy)<=5+1e-9);
  assert.ok(step.vx<=1e-9,'never into the other body');
  assert.ok(Math.abs(step.vy-vy)<=1e-9,'the motion along the contact survives');
  assert.ok(Math.hypot(step.x-blocker.x,step.y-blocker.y)>=0.82-1e-9);
 }
 assert.equal(slid,23);
 assert.equal(slideAlongPlayerContact(player,{vx:1,vy:1},{x:0,y:0},limits),null);
 assert.throws(()=>slideAlongPlayerContact(player,{vx:NaN,vy:0},blocker,limits),/Finite player contact/);
});
