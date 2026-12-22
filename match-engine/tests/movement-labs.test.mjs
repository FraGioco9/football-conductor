import test from 'node:test';
import assert from 'node:assert/strict';
import * as wasm from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier} from '../src/core.mjs';
import {createControlledMovementLab} from '../src/movement-labs.mjs';

test('ME-886 LOC-02B ball-free visible sessions follow the canonical mirrored reference mover',async()=>{
 const RAPIER=await initializeRapier(wasm);
 const ids=['running-jog','running-run','running-sprint','running-brake','running-turn','running-pace'];
 for(const [index,id] of ids.entries()){
  const a=createControlledMovementLab(RAPIER,id,{side:'home'}),b=createControlledMovementLab(RAPIER,id,{side:'away'});
  try{
   assert.equal(a.snapshot().players.length,1);
   const start=a.snapshot(),bstart=b.snapshot();
   assert.equal(start.players[0].x,-bstart.players[0].x);
   for(let i=0;i<1200;i++){
    const f=a.step(),g=b.step(),p=f.players[0],q=g.players[0];
    assert.equal(f.tick,i+1);assert.equal(f.ballFree,true);
    assert.ok(Math.abs(p.x+q.x)<1e-8);assert.ok(Math.abs(p.y-q.y)<1e-8);
    assert.ok(Math.abs(p.vx+q.vx)<1e-8);assert.ok(Math.abs(p.vy-q.vy)<1e-8);
    assert.equal(f.verifiedFootContact,false);assert.equal(f.officialMatchAction,false);
    assert.equal(f.officialPossession,false);assert.equal(f.officialMatchResult,null);
   }
   const end=a.snapshot(),m=end.readout;
   assert.ok(Math.abs(m.maxSpeedMps-[3,4.7,8,8,8,8][index])<1e-8);
   assert.equal(m.stopped,true);
   assert.ok(m.pathM>0);
   if(id==='running-turn')assert.ok(m.totalTurnRad>1);
  }finally{a.dispose();b.dispose();}
 }
});
