import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,BALL_MASS_KG} from '../src/core.mjs';
import {CANONICAL_BEHAVIOR_PROFILE} from '../src/native-fundamental-mask.mjs';
import {createModernSessionFromSelection} from '../src/canonical-scenario.mjs';
import {createNativePlayerObjectives,nativePlayerObjective} from '../src/player-objectives.mjs';
import {resolveLabPlayerObjectives} from '../src/small-sided-lab-scenarios.mjs';
import {nativeLabFundamentalMask,createNativeDuelFundamentalMask} from '../src/native-fundamental-mask.mjs';
import {createDuelExerciseEnd,DUEL_SAVE_VIEW_TICKS} from '../src/lab-exercise-policy.mjs';
import {INITIAL_PLAYERS,PLAYER_VERSION} from '../src/player-movement.mjs';
import {selectUniformAutonomousContactAction} from '../src/player-ball-uniform-autonomous-action.mjs';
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

test('only the canonical 1v1 and 2v2 duels assign objectives',()=>{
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

const person=(id,x,y)=>({id,x,y});
const touch=(id,placed,ball,velocity,objectives)=>selectUniformAutonomousContactAction({
 tick:1,contactStarted:[id],contactActive:[id],activePlayerIds:placed.map(p=>p.id),allowPhysicalCarry:true,
 playerFrame:Object.freeze({version:PLAYER_VERSION,tick:1,players:Object.freeze(INITIAL_PLAYERS.map(p=>({...p,...placed.find(q=>q.id===p.id)})))}),
 ballPosition:{...ball,z:.11},ballVelocity:velocity,ballRadiusM:.11,playerObjectives:createNativePlayerObjectives(objectives)});
// Launch velocity the strike asks for, including the ball's own roll.
const launch=(choice,velocity)=>['x','y','z'].map(axis=>velocity[axis]+choice.impulseNs[axis]/BALL_MASS_KG);

test('an objective clearance is a high, long strike that absorbs the roll and avoids both bodies',()=>{
 for(const dir of [1,-1]){
  const side=dir===1?'home':'away',other=dir===1?'away':'home',id=side+'-2',objectives={[id]:'clear'},ball={x:-dir*30,y:0};
  const clear=(self,rival,velocity)=>{
   const choice=touch(id,[person(id,...self),person(other+'-10',...rival)],ball,velocity,objectives);
   assert.equal(choice?.action,'clearance');
   const [vx,vy,vz]=launch(choice,velocity);
   assert.ok(Math.abs(Math.hypot(vx,vy,vz)-28)<.5,'full strike');
   assert.ok(vz>16,'high');
   return {forward:vx*dir,sideways:vy};
  };
  const behind=[ball.x-dir*.45,0],far=[ball.x+dir*9,6];
  for(const roll of [{x:0,y:0,z:0},{x:-dir*4,y:3,z:0}]){
   const free=clear(behind,far,roll);
   assert.ok(free.forward>20&&Math.abs(free.sideways)<.5,'straight away from the own goal whatever the roll');
  }
  const blocked=clear(behind,[ball.x+dir*1.2,0],{x:0,y:0,z:0});
  assert.ok(Math.abs(blocked.sideways)>5&&blocked.forward>0,'round the opponent in front');
  const turned=clear([ball.x+dir*.45,0],far,{x:0,y:0,z:0});
  assert.ok(Math.abs(turned.sideways)>10,'never through the kicker\'s own body');
 }
});

test('the duel ends when a clearance lands or shortly after a save, only in the canonical duels',()=>{
 for(const fixtureId of ['pass-2v1','keeper-1v1','shot'])assert.equal(createDuelExerciseEnd({fixtureId,side:'home'}),null);
 for(const duelTackleProfile of ['standing','sliding','shoulder'])
  assert.equal(createDuelExerciseEnd({fixtureId:'dribble-1v1',duelTackleProfile,side:'home'}),null);
 assert.throws(()=>createDuelExerciseEnd({fixtureId:'dribble-1v1',side:'left'}),TypeError);
 const frame=(physicsTick,z=.11,action=null)=>Object.freeze({physicsTick,action,ball:Object.freeze({position:Object.freeze({x:0,y:0,z})})});
 const kick=(playerId,action,appliedByRapier=true)=>Object.freeze({playerId,action,appliedByRapier});
 for(const side of ['home','away']){
  const other=side==='home'?'away':'home',start=()=>createDuelExerciseEnd({fixtureId:'defender-1v1',side});
  const cleared=start();
  assert.equal(cleared.observe(frame(1,.11,kick(other+'-2','clearance',false))),null);
  assert.equal(cleared.observe(frame(200)),null,'a kick that was never applied decides nothing');
  cleared.observe(frame(201,.11,kick(other+'-2','clearance')));
  assert.equal(cleared.observe(frame(202)),null,'just struck');
  assert.equal(cleared.observe(frame(260,9)),null,'still in the air');
  assert.equal(cleared.observe(frame(400,.2)),'cleared');
  assert.equal(cleared.outcome(),'cleared');
  const saved=start(),hands=t=>[{kind:'contact',actorId:other+'-1',occurrenceTick:t}];
  assert.equal(saved.observe(frame(90),hands(90)),null,'a keeper touch before any shot is not a save');
  saved.observe(frame(100,.11,kick(side+'-10','shot')));
  assert.equal(saved.observe(frame(130),hands(130)),null);
  assert.equal(saved.observe(frame(129+DUEL_SAVE_VIEW_TICKS)),null,'a few more instants are shown');
  assert.equal(saved.observe(frame(130+DUEL_SAVE_VIEW_TICKS)),'saved');
 }
});

test('in both 1v1s the defender clears and never carries, the attacker shoots only after dribbling and never clears',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier),shots={};
 for(const selection of ['action:dribble-1v1','action:defender-1v1'])for(const side of ['home','away'])for(const variantIndex of [0,1,2,3,9]){
  const session=createModernSessionFromSelection(R,selection,{side,variantIndex}),attacker=side+'-10',defender=(side==='home'?'away':'home')+'-2',end=createDuelExerciseEnd({fixtureId:selection.slice(7),side});
  let carried=false,decided=false,clearedTick=null,peakM=0;
  try{
   for(let i=0;i<900;i++){
    const frame=session.step(),{action,ball}=frame,ended=end.observe(frame)!==null;
    if(clearedTick!==null&&!ended)peakM=Math.max(peakM,ball.position.z);
    if(!action)continue;
    if(action.appliedByRapier&&['shot','clearance'].includes(action.action)){
     if(!decided&&action.action==='clearance')clearedTick=frame.physicsTick;
     decided=true;
    }
    if(action.playerId===defender)assert.ok(!['carry','shot','pass'].includes(action.action),'defender chose '+action.action);
    if(action.playerId!==attacker)continue;
    assert.notEqual(action.action,'clearance');
    if(action.action==='carry')carried=true;
    if(action.action==='shot'){assert.equal(carried,true,'shot before any dribble');shots[selection]=(shots[selection]??0)+1;}
   }
   assert.equal(decided,true,`${selection} ${side} ${variantIndex+1} ends without a shot or a clearance`);
   if(clearedTick!==null)assert.ok(peakM>8,`${selection} ${side} ${variantIndex+1} clearance rose only ${peakM.toFixed(1)} m`);
  }finally{session.dispose?.();}
 }
 for(const selection of ['action:dribble-1v1','action:defender-1v1'])assert.ok(shots[selection]>0,selection+' has no shot');
});
