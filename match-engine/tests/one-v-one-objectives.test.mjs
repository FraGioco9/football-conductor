import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier} from '../src/core.mjs';
import {CANONICAL_BEHAVIOR_PROFILE} from '../src/native-fundamental-mask.mjs';
import {createModernSessionFromSelection} from '../src/canonical-scenario.mjs';
import {createNativePlayerObjectives,nativePlayerObjective} from '../src/player-objectives.mjs';
import {resolveLabPlayerObjectives} from '../src/small-sided-lab-scenarios.mjs';
import {nativeLabFundamentalMask,createNativeDuelFundamentalMask} from '../src/native-fundamental-mask.mjs';
import {nativeOpposedCarryBearing,planNativeCarryTouch,planNativeOpposedCarryMotion} from '../src/isolated-dribble-touches.mjs';

const duel={canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE,collective:true,duelTackleProfile:'mixed'};

test('objectives are explicit, validated and absent by default',()=>{
 assert.equal(createNativePlayerObjectives(),null);
 assert.equal(nativePlayerObjective(null,'home-10'),null);
 const objectives=createNativePlayerObjectives({'home-10':'beat-and-shoot'});
 assert.equal(nativePlayerObjective(objectives,'home-10'),'beat-and-shoot');
 assert.equal(nativePlayerObjective(objectives,'away-2'),null);
 for(const invalid of [{},{'home-10':'win'},{'home-10':null}])
  assert.throws(()=>createNativePlayerObjectives(invalid),TypeError);
});

test('only the two canonical 1v1 duels assign objectives',()=>{
 for(const side of ['home','away'])for(const id of ['dribble-1v1','defender-1v1']){
  const fixture={id,side},other=side==='home'?'away':'home';
  assert.deepEqual(resolveLabPlayerObjectives(fixture,duel),{[side+'-10']:'beat-and-shoot',[other+'-2']:'clear'});
  assert.equal(resolveLabPlayerObjectives(fixture,{...duel,canonicalBehaviorProfile:null}),null);
  assert.equal(resolveLabPlayerObjectives(fixture,{...duel,collective:false}),null);
  for(const duelTackleProfile of ['standing','sliding','shoulder'])
   assert.equal(resolveLabPlayerObjectives(fixture,{...duel,duelTackleProfile}),null);
 }
 assert.equal(resolveLabPlayerObjectives({id:'pass-2v1',side:'home'},duel),null);
 assert.equal(resolveLabPlayerObjectives(null,duel),null);
});

test('the duel without keeper allows a shot only with the shooting objective',()=>{
 const mask=options=>nativeLabFundamentalMask({id:'dribble-1v1',collective:true,...options});
 assert.equal(mask({shootingObjective:true}).includes('shot'),true);
 assert.equal(mask({}).includes('shot'),false);
 for(const duelTackleProfile of ['standing','sliding','shoulder'])
  assert.deepEqual(mask({shootingObjective:true,commonRestrictedDuel:true,duelTackleProfile}),createNativeDuelFundamentalMask(duelTackleProfile));
});

test('a runner beating his opponent goes to the free side, then towards goal, both ways round',()=>{
 for(const dir of [1,-1]){
  const side=dir===1?'home':'away',other=dir===1?'away':'home';
  const defender={id:other+'-2',team:other,x:dir*32,y:.6,vx:0,vy:0},ball={x:dir*30,y:0,z:.11};
  const evading=nativeOpposedCarryBearing(ball,side,defender,1,{evade:true});
  assert.ok(evading.angle<0,'the defender stands on the positive side, so the free side is negative');
  const beaten=nativeOpposedCarryBearing(ball,side,{...defender,x:dir*29},1,{evade:true});
  assert.equal(beaten.threatening,false);
  assert.ok(Math.abs(beaten.angle)<.05);
  const attacker={id:side+'-10',team:side,role:'forward',x:dir*29.6,y:0,vx:dir*2,vy:0},velocity={x:dir*2,y:0,z:0};
  const touch=planNativeCarryTouch({attacker,attackingSide:side,defender,ballPosition:ball,ballVelocity:velocity,evade:true});
  const motion=planNativeOpposedCarryMotion({player:attacker,ball,velocity,opponent:defender,evade:true});
  assert.ok(touch,'a dribbling touch is available');
  assert.equal(motion.phase,'moderate');
 }
});

test('in both 1v1s the defender clears and never carries, the attacker shoots only after dribbling and never clears',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier),shots={};
 for(const selection of ['action:dribble-1v1','action:defender-1v1'])for(const side of ['home','away'])for(const variantIndex of [0,1,2,3]){
  const session=createModernSessionFromSelection(R,selection,{side,variantIndex}),attacker=side+'-10',defender=(side==='home'?'away':'home')+'-2';
  let carried=false;
  try{
   for(let i=0;i<900;i++){
    const {action}=session.step();
    if(!action)continue;
    if(action.playerId===defender)assert.ok(!['carry','shot','pass'].includes(action.action),'defender chose '+action.action);
    if(action.playerId!==attacker)continue;
    assert.notEqual(action.action,'clearance');
    if(action.action==='carry')carried=true;
    if(action.action==='shot'){assert.equal(carried,true,'shot before any dribble');shots[selection]=(shots[selection]??0)+1;}
   }
  }finally{session.dispose?.();}
 }
 for(const selection of ['action:dribble-1v1','action:defender-1v1'])assert.ok(shots[selection]>0,selection+' has no shot');
});
