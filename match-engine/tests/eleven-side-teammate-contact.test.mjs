import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import {createModernSessionFromSelection} from '../src/canonical-scenario.mjs';

await RAPIER.init();

// Both starts used to end with a player going to the ball and a supporting
// teammate standing against each other next to a free ball: for 75 s and 5 s.
for(const {side,variantIndex,ticks} of [
 {side:'away',variantIndex:1,ticks:3000},
 {side:'home',variantIndex:0,ticks:4200}
])test(`11v11 teammates in contact move past each other: ${side} start ${variantIndex}`,()=>{
 const session=createModernSessionFromSelection(RAPIER,'full-field-native',{side,variantIndex});
 try{
  let x=session.snapshot(),previous=null,resting=0,longestRest=0,longestPin=0;const pinned=new Map();
  while(x.tick<ticks){
   if(x.phase==='dead-ball-awaiting-native-restart')x=session.placeRestart();
   else if(x.phase==='dead-ball-placed-awaiting-native-take')x=session.advanceRestart();
   else x=session.step();
   const inPlay=x.phase==='first-half',v=x.ball.velocity;
   resting=inPlay&&Math.hypot(v.x,v.y,v.z)<.3?resting+1:0;
   longestRest=Math.max(longestRest,resting);
   const byId=new Map(x.players.map(p=>[p.id,p]));
   for(const p of x.players){
    // Real movement only: nobody jumps past a teammate.
    const before=previous?.get(p.id);
    if(before&&inPlay)assert.ok(Math.hypot(p.x-before.x,p.y-before.y)<.25,p.id+' jumped at tick '+x.tick);
    // Someone held still away from the ball by the bodies around him.
    const held=before&&inPlay&&p.role!=='goalkeeper'&&p.blockedBy&&Math.hypot(p.x-before.x,p.y-before.y)<.002&&
     Math.hypot(p.x-x.ball.position.x,p.y-x.ball.position.y)>1.2;
    pinned.set(p.id,held?(pinned.get(p.id)??0)+1:0);
    longestPin=Math.max(longestPin,pinned.get(p.id));
   }
   previous=inPlay?byId:null;
  }
  assert.ok(longestRest<=180,'free ball rested for '+(longestRest/60).toFixed(1)+' s');
  // Shut in between two bodies, a player steps back and goes round them.
  assert.ok(longestPin<=60,'a player was shut in for '+(longestPin/60).toFixed(1)+' s');
 }finally{session.dispose();}
});
