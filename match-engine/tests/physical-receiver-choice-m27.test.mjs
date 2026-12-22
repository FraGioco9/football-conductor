// #628 M27 — real shoe START → measured tactical choice; no false possession.
import test from 'node:test';
import assert from 'node:assert/strict';
 // Historical M/B evidence comparator only. Current gameplay uses the default.
 
import {choosePhysicalReceiverSecondTouch}
 from '../src/physical-receiver-choice-m27.mjs';
const fixtures=(defenderX)=>({
 tick:63,actorId:'home-9',
 originalChoice:{action:'clearance',playerId:'home-9',team:'home'},
 realNativeStarts:['home-9'],realNativeActive:['home-9'],
 ballPosition:{x:-5,y:-3.2,z:0.12},
 ballVelocity:{x:1,y:0,z:0},
 receiver:{id:'home-9',team:'home',x:-5,y:-3.2,vx:0,vy:0},
 realOpponents:Array.from({length:11},(_,i)=>({
  id:'away-'+(i+1),team:'away',
  x:defenderX+(i===0?0:i+15),y:-3.2
 })),
 verifiedEarlierCushion:{actorId:'home-9',tick:30,
  actualPhysicsImpulseApplied:true,nativeExclusiveShoeStart:true}
});
test('M27 pure second-touch policy never invents action or possession',()=>{
 const open=choosePhysicalReceiverSecondTouch(fixtures(4));
 const close=choosePhysicalReceiverSecondTouch(fixtures(-3.1));
 assert.equal(open.decision,'defer-clearance-to-keep-ball-near');
 assert.equal(open.physicalImpulseAllowed,false);
 assert.equal(open.officialPossession,false);
 assert.equal(close.decision,'release-original-clearance');
 assert.equal(close.physicalImpulseAllowed,true);
 assert.equal(close.verifiedControl,false);
 const bad=fixtures(4);bad.realNativeStarts=[];
 assert.throws(()=>choosePhysicalReceiverSecondTouch(bad),TypeError);
 const bad2=fixtures(4);bad2.verifiedEarlierCushion=null;
 assert.throws(()=>choosePhysicalReceiverSecondTouch(bad2),TypeError);
 const far=fixtures(4);far.ballPosition={x:0,y:0,z:0.12};
 assert.equal(choosePhysicalReceiverSecondTouch(far).decision,
  'release-original-clearance');
});
