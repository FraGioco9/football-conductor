// #628 M30: one real same-world bounded tap; all collision events are Rapier.
import test from 'node:test';
import assert from 'node:assert/strict';
 // Historical M/B evidence comparator only. Current gameplay uses the default.
 
import {calculatePhysicalReceiverReleaseTap,M30_TAP_MAX_IMPULSE_NS}
 from '../src/physical-receiver-tap-m30.mjs';

const fixture=()=>({
 choice:{tick:63,actorId:'home-9',team:'home',
  previousRealCushionTick:30,
  decision:'defer-clearance-to-keep-ball-near',
  physicalImpulseAllowed:false,genuineNativeSecondShoeStart:true,
  matchAuthority:false,officialPossession:false},
 earlierCushion:{actorId:'home-9',tick:30,
  nativeExclusiveShoeStart:true,actualPhysicsImpulseApplied:true},
 nativeStarts:['home-9'],nativeActive:['home-9'],
 ballPosition:{x:-5.3,y:-3.2,z:0.11},
 ballVelocity:{x:3,y:0.1,z:0},
 receiver:{id:'home-9',team:'home',x:-5,y:-3.2,
  vx:2.8,vy:0,facingRad:0},
 opponents:Array.from({length:11},(_,i)=>({
  id:'away-'+(i+1),team:'away',x:3+i,y:-3
 })),ballRadiusM:0.11
});
test('M30 pure candidate is bounded, fail closed and not a contact authenticator',()=>{
 const good=fixture(),candidate=calculatePhysicalReceiverReleaseTap(good);
 assert.ok(candidate);
 assert.ok(Math.abs(Math.hypot(candidate.impulseNs.x,
  candidate.impulseNs.y)-M30_TAP_MAX_IMPULSE_NS)<1e-9);
 assert.equal(candidate.officialPossession,false);
 assert.equal(candidate.matchAuthority,false);
 assert.equal(candidate.originalRapierBallBody,true);
 for(const bad of [
  {...good,nativeStarts:[]},
  {...good,nativeActive:['away-7']},
  {...good,earlierCushion:null},
  {...good,choice:{...good.choice,physicalImpulseAllowed:true}},
  {...good,receiver:{...good.receiver,id:'away-9'}}
 ])assert.throws(()=>calculatePhysicalReceiverReleaseTap(bad),TypeError);
 assert.equal(calculatePhysicalReceiverReleaseTap({...good,
  opponents:good.opponents.map((p,i)=>i===0?{...p,x:-4,y:-3.2}:p)}),null,
  'a nearby genuine defender must block the optional tap');
});
