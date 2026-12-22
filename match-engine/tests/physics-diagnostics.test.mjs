import test from 'node:test';
import assert from 'node:assert/strict';
import * as wasm from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,createEngine,canonicalSnapshot,ENGINE_VERSION,BALL_RADIUS} from '../src/core.mjs';

const RAPIER=await initializeRapier(wasm);

test('ME-PHYS-04 diagnostic spin is isolated, correctly signed and resettable without changing default physics',()=>{
 assert.equal(ENGINE_VERSION,'me-01-physics-v4','no retuning or physics version bump');
 for(const bad of [-0.1,1.01,Infinity,NaN,'0.5'])
   assert.throws(()=>createEngine(RAPIER,{preset:'roll'},{diagnosticInitialRollFraction:bad}),
     /Invalid diagnostic initial roll fraction/);
 assert.throws(()=>createEngine(RAPIER,{preset:'drop'},{diagnosticInitialRollFraction:1}),
   /grounded roll diagnostics/);
 const engines=[0,0.5,1].map(f=>createEngine(RAPIER,{
   preset:'roll',seed:'spin-signed',vx:4,vy:0,vz:0,z:0
 },{diagnosticInitialRollFraction:f}));
 try{
   const [none,half,matched]=engines;
   const angular=engines.map(e=>e.angularVelocity());
   for(const [i,f] of [0,0.5,1].entries()){
     assert.ok(Math.abs(angular[i].y-4/BALL_RADIUS*f)<1e-3);
     assert.ok(Math.abs(angular[i].x)<1e-8&&Math.abs(angular[i].z)<1e-8);
   }
   assert.ok(Math.abs(4-BALL_RADIUS*angular[0].y-4)<1e-6);
   assert.ok(Math.abs(4-BALL_RADIUS*angular[1].y-2)<1e-3);
   assert.ok(Math.abs(4-BALL_RADIUS*angular[2].y)<1e-3,
     'rolling-compatible +Y spin must cancel bottom contact-point slip');
   assert.equal(canonicalSnapshot(none.snapshot()),canonicalSnapshot(matched.snapshot()),
     'initial world position/translation unchanged by experimental spin');
   for(const e of engines)e.step();
   assert.notEqual(canonicalSnapshot(none.snapshot()),canonicalSnapshot(matched.snapshot()),
     'spin changes the trajectory after contact, not physics constants');
   const reset=matched.reset();
   try{
     assert.ok(Math.abs(reset.angularVelocity().y-4/BALL_RADIUS)<1e-3,
       'reset must preserve diagnostic initial angular velocity');
   }finally{reset.dispose();}
 }finally{for(const e of engines)e.dispose();}
});

