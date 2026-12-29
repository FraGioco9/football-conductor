import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,createEngine,BALL_MASS_KG,BALL_RADIUS,BALL_INERTIA_KG_M2,CANONICAL_PHYSICS_PROFILE,FIXED_DT,GRASS_ROLL_DECELERATION} from '../src/core.mjs';
import {GROUND_BALL_SKID,GROUND_PASS_PACE,GROUND_RECEPTION,WEIGHTED_GROUND_PASS_SOURCE,groundLaunchSpeed,groundSpeedAfter,planWeightedGroundPass,planWeightedGroundReception} from '../src/native-ground-lead-pass.mjs';
import {planNativeRollingPassTorque} from '../src/private-physical-action-executor.mjs';
import {selectUniformAutonomousContactAction} from '../src/player-ball-uniform-autonomous-action.mjs';
import {INITIAL_PLAYERS,PLAYER_VERSION} from '../src/player-movement.mjs';

const RAPIER=await initializeRapier(rapier),still={x:0,y:0};
const limits=Object.freeze({dt:FIXED_DT,maxSpeed:7,acceleration:6,braking:8,turnRate:6,maxX:52,maxY:33.5});
const deceleration=GRASS_ROLL_DECELERATION;
const plan=(over={})=>planWeightedGroundPass({ball:{x:0,y:0},velocity:still,receiver:{x:12,y:0,vx:0,vy:0},limits,deceleration,
 ballMassKg:BALL_MASS_KG,isLegalTarget:()=>true,...over});
const close=(a,b,tolerance,label)=>assert.ok(Math.abs(a-b)<=tolerance,`${label}: ${a} vs ${b}`);

test('the braking model matches the real ball on the real grass',()=>{
 for(const launch of [3.5,5,7,9]){
  const engine=createEngine(RAPIER,{preset:'roll',vx:launch},{canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,diagnosticInitialRollFraction:1});
  let state=engine.snapshot();const from=state.ball.position.x;
  for(const distance of [2,4]){
   while(state.ball.position.x-from<distance)state=engine.step();
   const real=Math.hypot(state.ball.velocity.x,state.ball.velocity.y);
   // Within a tenth: the engine brakes in steps of a sixtieth of a second.
   close(real,groundSpeedAfter(launch,deceleration,state.ball.position.x-from),.1*real,`${launch} m/s after ${distance} m`);
  }
 }
});

test('launch speed and arrival speed are inverse, below and above the rolling limit',()=>{
 for(const arrival of [2,4,5.2,6])for(const distance of [3,8,15,25])
  close(groundSpeedAfter(groundLaunchSpeed(arrival,deceleration,distance),deceleration,distance),arrival,1e-9,`${arrival} over ${distance}`);
 assert.ok(GROUND_BALL_SKID.rollingMps>5&&GROUND_BALL_SKID.rollingMps<5.3);
});

test('a longer pass is struck harder and always arrives at a pace a player can take',()=>{
 let previous=0;
 for(const distance of [4,8,12,16,20]){
  const pass=plan({receiver:{x:distance,y:0,vx:0,vy:0}});
  assert.equal(pass.status,'candidate');assert.equal(pass.source,WEIGHTED_GROUND_PASS_SOURCE);
  assert.ok(pass.estimatedRollingSpeedMps>previous,'harder for '+distance);previous=pass.estimatedRollingSpeedMps;
  const arrival=groundSpeedAfter(pass.estimatedRollingSpeedMps,deceleration,distance);
  assert.ok(arrival>=GROUND_PASS_PACE.minimumArrivalMps&&arrival<=GROUND_PASS_PACE.maxArrivalMps+1e-9,`${distance} m: ${arrival}`);
  assert.ok(Math.hypot(pass.impulseNs.x,pass.impulseNs.y)<=GROUND_PASS_PACE.maxImpulseNs+1e-9);
  assert.equal(pass.officialPassCompleted,false);
 }
});

test('the strike cancels the ball motion, leads a runner and respects the legal targets',()=>{
 const velocity={x:1.5,y:-2},pass=plan({velocity}),after={x:velocity.x+pass.impulseNs.x/BALL_MASS_KG,y:velocity.y+pass.impulseNs.y/BALL_MASS_KG};
 close(after.y,0,1e-9,'straight to the receiver');close(after.x,pass.estimatedRollingSpeedMps,1e-9,'pace');
 const lead=plan({receiver:{x:12,y:0,vx:0,vy:4}});
 assert.ok(lead.target.y>1,'in front of the runner');
 assert.equal(plan({isLegalTarget:()=>false}).status==='candidate',false);
 assert.equal(plan({receiver:{x:1,y:0,vx:0,vy:0}}).status==='candidate',false,'too short');
 assert.equal(plan({receiver:{x:40,y:0,vx:0,vy:0}}).status==='candidate',false,'too long');
});

test('the receiver waits on the line of the ball instead of chasing it',()=>{
 const meet=(receiver,ball={x:0,y:0},speed=6)=>planWeightedGroundReception({ball,velocity:{x:speed,y:0},receiver:{vx:0,vy:0,...receiver},limits,deceleration,tick:12});
 const near=meet({x:1.5,y:.3});
 close(near.target.x,1.5,1e-9,'stays level');close(near.target.y,0,1e-9,'on the line');
 const aside=meet({x:9,y:3});
 assert.equal(aside.status,'candidate');close(aside.target.y,0,1e-9,'on the line');
 assert.ok(aside.estimatedArrivalS>GROUND_RECEPTION.earlyS&&aside.target.x>0);
 assert.notEqual(meet({x:5,y:0},{x:0,y:0},0).status,'candidate');
});

test('the foot rolls the ball off within the lever of one strike, never setting the spin',()=>{
 const inertia={x:BALL_INERTIA_KG_M2,y:BALL_INERTIA_KG_M2},ballRadiusM=BALL_RADIUS;
 const spin=(impulseNs,velocity)=>planNativeRollingPassTorque({impulseNs,velocity,angularVelocity:{x:0,y:0},principalInertia:inertia,ballRadiusM});
 const full=spin({x:3,y:0},{x:4,y:0});
 close(full.torqueImpulseNms.y/BALL_INERTIA_KG_M2*BALL_RADIUS,4,1e-9,'rolls');
 const weak=spin({x:.2,y:0},{x:8,y:0});
 close(Math.hypot(weak.torqueImpulseNms.x,weak.torqueImpulseNms.y),.75*BALL_RADIUS*.2,1e-9,'bounded');
 assert.equal(planNativeRollingPassTorque({}),null);
});

// The carrier (home-6) has a free team-mate far ahead and an opponent at `rival`.
const choose=(groundFirst,rival,guard)=>{
 const id='home-6',placed={[id]:[-.35,0],'home-9':[26,3],'away-4':rival,'away-5':guard};
 return selectUniformAutonomousContactAction({tick:1,contactStarted:[id],contactActive:[id],activePlayerIds:Object.keys(placed),
  allowPhysicalCarry:true,nativeActionPolicy:true,groundFirst,collectiveControl:Object.freeze({tick:0,officialPossession:false,kind:'loose'}),
  playerFrame:Object.freeze({version:PLAYER_VERSION,tick:1,players:Object.freeze(INITIAL_PLAYERS.map(p=>placed[p.id]?{...p,x:placed[p.id][0],y:placed[p.id][1],vx:0,vy:0}:{...p}))}),
  ballPosition:{x:0,y:0,z:BALL_RADIUS},ballVelocity:{x:0,y:0,z:0},ballRadiusM:BALL_RADIUS});
};
const lofted=choice=>/lofted-pass$/.test(choice?.decisionContext?.rule??'');
test('a full team plays long only with time on the ball and a team-mate in space',()=>{
 const crowded=[1.9,1],alone=[8,1],marked=[27,4],away=[45,25];
 assert.equal(lofted(choose(true,crowded,away)),false,'an opponent too close');
 assert.equal(lofted(choose(true,alone,marked)),false,'the team-mate is marked');
 assert.equal(lofted(choose(true,alone,away)),true,'time and space');
 for(const rival of [crowded,alone])assert.equal(lofted(choose(false,rival,away)),true,'the reduced games keep their choice');
});
