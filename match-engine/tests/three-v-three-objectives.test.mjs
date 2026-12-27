import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,BALL_MASS_KG} from '../src/core.mjs';
import {CANONICAL_BEHAVIOR_PROFILE} from '../src/native-fundamental-mask.mjs';
import {createModernSessionFromSelection} from '../src/canonical-scenario.mjs';
import {createNativePlayerObjectives} from '../src/player-objectives.mjs';
import {isLabDuel,labDuelPlayerIds,resolveLabPlayerObjectives} from '../src/small-sided-lab-scenarios.mjs';
import {createDuelExerciseEnd,DUEL_SAVE_VIEW_TICKS} from '../src/lab-exercise-policy.mjs';
import {INITIAL_PLAYERS,PLAYER_VERSION} from '../src/player-movement.mjs';
import {nativeSupportRoles,planNativeFootballMovement,planNativeMarking,planNativeSupport} from '../src/native-team-movement.mjs';
import {selectUniformAutonomousContactAction} from '../src/player-ball-uniform-autonomous-action.mjs';

const PASS='objective-pass-to-better-placed-teammate',SHOT='objective-shot-past-opponent';
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

test('three attackers combine and three defenders clear, only in the canonical 3v3',()=>{
 const duel={canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE,collective:true,duelTackleProfile:'mixed'};
 assert.equal(isLabDuel('duel-3v3'),true);
 for(const side of ['home','away']){
  const fixture={id:'duel-3v3',side},{attackers,defenders}=labDuelPlayerIds('duel-3v3',side);
  assert.equal(attackers.length,3);assert.equal(defenders.length,3);
  assert.deepEqual(resolveLabPlayerObjectives(fixture,duel),
   Object.fromEntries([...attackers.map(id=>[id,'combine-and-shoot']),...defenders.map(id=>[id,'clear'])]));
  assert.equal(resolveLabPlayerObjectives(fixture,{...duel,canonicalBehaviorProfile:null}),null);
  assert.equal(resolveLabPlayerObjectives(fixture,{...duel,collective:false}),null);
 }
});

// The ball carrier (10) with teammates 9 and 11, attacking towards `dir`.
const choose=(dir,{ball,self,mates,rivals})=>{
 const side=dir===1?'home':'away',other=dir===1?'away':'home',id=side+'-10';
 const at=(playerId,[x,y])=>({id:playerId,x:dir*x,y,vx:0,vy:0});
 const mateIds=[side+'-9',side+'-11'].slice(0,mates.length);
 const placed=[at(id,self),...mates.map((p,i)=>at(mateIds[i],p)),...rivals.map((p,i)=>at(other+'-'+(i+2),p))];
 const choice=selectUniformAutonomousContactAction({
  tick:1,contactStarted:[id],contactActive:[id],activePlayerIds:placed.map(p=>p.id),allowPhysicalCarry:true,nativeActionPolicy:true,
  collectiveControl:Object.freeze({tick:0,officialPossession:false,kind:'loose'}),
  playerFrame:Object.freeze({version:PLAYER_VERSION,tick:1,players:Object.freeze(INITIAL_PLAYERS.map(p=>({...p,...placed.find(q=>q.id===p.id)})))}),
  ballPosition:{x:dir*ball[0],y:ball[1],z:.11},ballVelocity:{x:0,y:0,z:0},ballRadiusM:.11,
  playerObjectives:createNativePlayerObjectives(Object.fromEntries([id,...mateIds].map(p=>[p,'combine-and-shoot'])))});
 return {action:choice?.action,rule:choice?.decisionContext?.rule,
  leaves:choice&&{x:dir*choice.impulseNs.x/BALL_MASS_KG,y:choice.impulseNs.y/BALL_MASS_KG}};
};

test('the ball goes to whichever teammate is better placed, never to a marked one',()=>{
 for(const dir of [1,-1]){
  const set={ball:[26,0],self:[25.55,0]},presser=[28,-.8];
  const marks=y=>[27.8,y-Math.sign(y)*.7];
  for(const free of [1,-1]){
   const pass=choose(dir,{...set,mates:[[28,7],[28,-7]],rivals:[presser,marks(-7*free),[40,0]]});
   assert.equal(pass.rule,PASS);assert.equal(pass.action,'pass');
   assert.ok(free*pass.leaves.y>0,'towards the free teammate');
  }
  const closed=choose(dir,{...set,mates:[[28,7],[28,-7]],rivals:[presser,marks(7),marks(-7)]});
  assert.notEqual(closed.rule,PASS);assert.notEqual(closed.action,'clearance');
 }
});

test('in a group nobody hurries a shot from far out; close to goal or alone it is still taken',()=>{
 for(const dir of [1,-1]){
  const far={ball:[28,0],self:[27.55,0],rivals:[[33,6],[26,9.5],[26,-9.5]]};
  assert.notEqual(choose(dir,{...far,mates:[[25,9],[25,-9]]}).action,'shot');
  assert.equal(choose(dir,{...far,mates:[[25,9]]}).rule,SHOT,'the 2v2 choice is unchanged');
  const close={ball:[36,0],self:[35.55,0],mates:[[33,9],[33,-9]],rivals:[[41,6],[34,9.5],[34,-9.5]]};
  assert.equal(choose(dir,close).rule,SHOT);
 }
});

test('one supporter stays near, the other goes away from the ball, and they do not crowd',()=>{
 for(const d of [1,-1]){
  const ball={x:d*24,y:0},at=(n,x,y)=>({id:'home-'+n,team:'home',x:d*x,y,vx:0,vy:0});
  const near=at(9,23,4),far=at(11,28,-5);
  assert.deepEqual({...nativeSupportRoles([near,far],ball,d)},{'home-9':'near','home-11':'far'});
  assert.deepEqual({...nativeSupportRoles([far,near],ball,d)},{'home-11':'far','home-9':'near'});
  const opponents=[{id:'away-2',team:'away',x:d*27,y:0},{id:'away-3',team:'away',x:d*30,y:6}];
  const plan=(player,role,reserved=[])=>planNativeSupport({player,ball,opponents,attackPolarity:d,reserved,role}).target;
  const nearTo=plan(near,'near'),farTo=plan(far,'far',[nearTo]);
  assert.ok(gap(nearTo,farTo)>=5,'apart '+gap(nearTo,farTo));
  assert.ok(gap(nearTo,ball)<gap(farTo,ball));
  const input={player:near,ball,opponents,attackPolarity:d};
  assert.deepEqual(planNativeSupport({...input,role:null}),planNativeSupport(input),'ordinary support is unchanged');
 }
});

test('defenders off the ball take one attacker each, goal side, only when their objective says so',()=>{
 for(const d of [1,-1]){
  const goal={x:d*52.5,y:0},ball={x:d*24,y:0};
  const opponents=[{id:'home-9',team:'home',x:d*28,y:8,vx:0,vy:0},{id:'home-11',team:'home',x:d*26,y:-8,vx:0,vy:0}];
  const markers=[{id:'away-2',team:'away',x:d*30,y:5,vx:0,vy:0},{id:'away-3',team:'away',x:d*30,y:-5,vx:0,vy:0}];
  const plans=planNativeMarking({markers,opponents,ball,attackPolarity:d});
  assert.equal(plans['away-2'].markedOpponentId,'home-9');assert.equal(plans['away-3'].markedOpponentId,'home-11');
  for(const marker of markers){
   const {target,markedOpponentId}=plans[marker.id],man=opponents.find(p=>p.id===markedOpponentId);
   assert.ok(gap(target,goal)<gap(man,goal),'goal side');assert.ok(gap(target,man)<=2.5,'close enough to challenge');
  }
  const players=[{id:'home-10',team:'home',x:d*23.5,y:0,vx:0,vy:0},...opponents,{id:'away-4',team:'away',x:d*26,y:0,vx:0,vy:0},...markers];
  const move=options=>planNativeFootballMovement(players,ball,{x:0,y:0},null,[],d,options);
  const marking=move({marksOpponents:['away-2','away-3','away-4']});
  const marked=['away-2','away-3','away-4'].map(id=>marking[id].markedOpponentId).filter(Boolean);
  assert.deepEqual([...marked].sort(),['home-11','home-9']);
  assert.deepEqual(move({}),move({marksOpponents:[]}));
  assert.notDeepEqual(move({}),marking,'ordinary cover is a different plan');
 }
});

test('the 3v3 ends on a clearance by any defender or after a save from any attacker',()=>{
 const frame=(physicsTick,playerId,action)=>({physicsTick,action:playerId?{playerId,action,appliedByRapier:true}:null,ball:{position:{x:0,y:0,z:.11}}});
 for(const side of ['home','away']){
  const {attackers,defenders}=labDuelPlayerIds('duel-3v3',side),keeper=(side==='home'?'away':'home')+'-1';
  for(const id of defenders){
   const end=createDuelExerciseEnd({fixtureId:'duel-3v3',side});
   assert.equal(end.observe(frame(10,id,'clearance')),null);
   assert.equal(end.observe(frame(200)),'cleared');
  }
  for(const id of attackers){
   const end=createDuelExerciseEnd({fixtureId:'duel-3v3',side});
   end.observe(frame(410,id,'shot'));
   end.observe(frame(430),[{kind:'contact',actorId:keeper,occurrenceTick:430}]);
   assert.equal(end.observe(frame(430+DUEL_SAVE_VIEW_TICKS)),'saved');
  }
 }
});

test('in the 3v3 attackers combine and shoot, defenders only clear, and every trial concludes',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier),variants={home:[4,7,10,13,17],away:[2,4,14,15,27]};
 let shots=0,arrived=0;
 for(const side of ['home','away'])for(const variantIndex of variants[side]){
  const session=createModernSessionFromSelection(R,'action:duel-3v3',{side,variantIndex});
  const {attackers,defenders}=labDuelPlayerIds('duel-3v3',side),end=createDuelExerciseEnd({fixtureId:'duel-3v3',side});
  let concluded=false,passer=null;
  try{
   for(let i=0;i<1800&&!concluded;i++){
    const frame=session.step(),{action}=frame,records=session.canonicalActionJournalLatest?.()??[];
    for(const r of records)if(r.kind==='contact'&&r.actorId&&passer&&r.actorId!==passer){
     if(attackers.includes(r.actorId))arrived++;
     passer=null;
    }
    if(action?.appliedByRapier){
     if(defenders.includes(action.playerId))assert.ok(!['carry','shot','pass'].includes(action.action),'defender chose '+action.action);
     if(attackers.includes(action.playerId)){
      assert.notEqual(action.action,'clearance');
      if(action.action==='pass')passer=action.playerId;
      if(action.action==='shot')shots++;
     }
    }
    concluded=Boolean(frame.refereeEvidence?.lastEvent?.kind??end.observe(frame,records));
   }
   assert.ok(concluded,`${side} ${variantIndex+1} never concludes`);
  }finally{session.dispose?.();}
 }
 assert.ok(shots>=8,'shots '+shots);assert.ok(arrived>=8,'passes arrived '+arrived);
});
