// #628 M24: actual one-second post-contact trace, never a fake control.
import test from 'node:test';
import assert from 'node:assert/strict';
 // Historical M/B evidence comparator only. Current gameplay uses the default.
 
import {createRealPostContactBallContinuity,M24_OBSERVATION_TICKS}
 from '../src/real-post-contact-ball-continuity-m24.mjs';

test('M24 is a fail-closed observer, not a physical or possession authority',()=>{
 assert.equal(M24_OBSERVATION_TICKS,60);
 const o=createRealPostContactBallContinuity();
 assert.throws(()=>o.snapshot(),TypeError);
 assert.throws(()=>o.observe({}),TypeError);
 assert.throws(()=>o.observe({
  physics:{tick:0,ball:{position:{x:0,y:0,z:0},velocity:{x:0,y:0,z:0}}},
  playerFrame:{tick:0,players:[]},foot:{tick:0,started:[],ended:[],active:[]},
  decisionEvidence:{tick:0,nativeSourceObserverOnly:true,readOnly:true,
   matchAuthority:false,officialPossession:false}
 }),TypeError);
});

