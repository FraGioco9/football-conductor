// #628 M25: physical first-touch A/B in original Rapier world only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {BALL_RADIUS} from '../src/core.mjs';
 // Historical M/B evidence comparator only. Current gameplay uses the default.
 
import {calculateRealReceivingCushion,M25_CUSHION_MAX_IMPULSE_NS}
 from '../src/physical-receiving-cushion-m25.mjs';
const planar=v=>Math.hypot(v.x,v.y);
test('M25 pure impulse candidate is bounded; cannot self-authenticate contact',()=>{
 const c=calculateRealReceivingCushion({
  ballVelocity:{x:10,y:0,z:0},playerVelocity:{x:0,y:0},
  ballCentreZ:BALL_RADIUS,ballRadiusM:BALL_RADIUS,
  realBallPlayerGapM:0.3,nearestOpponentM:1.7
 });
 assert.ok(c);
 assert.ok(planar(c.impulseNs)<=M25_CUSHION_MAX_IMPULSE_NS+1e-9);
 assert.equal(c.impulseNs.z,0);
 assert.ok(c.impulseNs.x<0);
 assert.equal(c.underImmediatePressure,true);
 assert.equal(c.officialPossession,false);
 assert.equal(c.researchOnly,true);
 assert.equal(calculateRealReceivingCushion({
  ballVelocity:{x:11,y:0,z:0},playerVelocity:{x:0,y:0},
  ballCentreZ:BALL_RADIUS,ballRadiusM:BALL_RADIUS,
  realBallPlayerGapM:1.1,nearestOpponentM:2
 }),null);
 assert.throws(()=>calculateRealReceivingCushion({
  ballVelocity:{x:NaN,y:0,z:0},playerVelocity:{x:0,y:0},
  ballCentreZ:BALL_RADIUS,ballRadiusM:BALL_RADIUS,
  realBallPlayerGapM:0.2,nearestOpponentM:2
 }),TypeError);
});
