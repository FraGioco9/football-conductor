// #628 M23: real one-World Rapier action source, no false football awards.
import test from 'node:test';
import assert from 'node:assert/strict';
 // Historical M/B evidence comparator only. Current gameplay uses the default.
 
import {createPhysicalFootballDecisionObserver}
 from '../src/physical-football-decision-evidence-m23.mjs';

test('M23 cannot mint a contact or award a football decision from arbitrary data',()=>{
 const observer=createPhysicalFootballDecisionObserver();
 assert.throws(()=>observer.snapshot(),TypeError);
 assert.throws(()=>observer.observe({}),TypeError);
 assert.throws(()=>observer.observe({
  physics:{tick:1},playerFrame:{tick:1,players:[]},
  foot:{tick:1,started:['home-10'],active:['home-10'],ended:[]}
 }),TypeError);
});
