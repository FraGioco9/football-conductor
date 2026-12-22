// #628 M16 — physical shoe and body can each travel <=7m/s per 60Hz.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAYER_DT,PLAYER_MAX_SPEED_MPS} from '../src/player-movement.mjs';
import {projectNativeShoeBodyStep,projectNativeShoeBodyFacing}
 from '../src/native-shoe-body-handoff.mjs';

const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const turn=a=>Math.atan2(Math.sin(a),Math.cos(a));
test('M16 bounded next step cannot teleport original shoe or canonical body',()=>{
 const prior={x:0.07,y:0},shoe={x:0,y:0};
 const proposed={x:0.186,y:0};
 const r=projectNativeShoeBodyStep(prior,shoe,proposed,{
  dt:PLAYER_DT,maxSpeed:PLAYER_MAX_SPEED_MPS
 });
 assert.ok(r.clippedM>0);
 assert.ok(gap(r,shoe)<=PLAYER_MAX_SPEED_MPS*PLAYER_DT+1e-10);
 assert.ok(gap(r,prior)<=PLAYER_MAX_SPEED_MPS*PLAYER_DT+1e-10);
 assert.ok(Math.abs(r.x-prior.x-r.vx*PLAYER_DT)<1e-12);
 assert.ok(Math.hypot(r.vx,r.vy)<=PLAYER_MAX_SPEED_MPS+1e-8);
 const untouched=projectNativeShoeBodyStep(
  {x:0,y:0},{x:0,y:0},{x:0.08,y:0.01},
  {dt:PLAYER_DT,maxSpeed:PLAYER_MAX_SPEED_MPS});
 assert.equal(untouched.clippedM,0);
 assert.throws(()=>projectNativeShoeBodyStep(
  {x:0.3,y:0},{x:0,y:0},{x:0.31,y:0},
  {dt:PLAYER_DT,maxSpeed:PLAYER_MAX_SPEED_MPS}),/prior shoe cannot reach/);
 assert.throws(()=>projectNativeShoeBodyStep(
  {x:0,y:0},{x:0,y:0},{x:5,y:0},
  {dt:PLAYER_DT,maxSpeed:PLAYER_MAX_SPEED_MPS}),/player speed bound/);
});
test('M16 source heading lies in BOTH body and original shoe turning intervals',()=>{
 const radius=6*PLAYER_DT;
 const a=projectNativeShoeBodyFacing(0.09,0,0.19,radius);
 assert.ok(a.clippedRad>0);
 assert.ok(Math.abs(turn(a.facingRad-0))<=radius+1e-10);
 assert.ok(Math.abs(turn(a.facingRad-0.09))<=radius+1e-10);
 assert.equal(projectNativeShoeBodyFacing(0,0,0.06,radius).clippedRad,0);
 assert.throws(()=>projectNativeShoeBodyFacing(0.4,0,0.5,radius),
  /heading not jointly reachable/);
});
