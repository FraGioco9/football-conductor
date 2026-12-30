import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,BALL_MASS_KG} from '../src/core.mjs';
import {CANONICAL_BEHAVIOR_PROFILE} from '../src/native-fundamental-mask.mjs';
import {createModernSessionFromSelection} from '../src/canonical-scenario.mjs';
import {createNativePlayerObjectives,objectiveTakesOpponentOn} from '../src/player-objectives.mjs';
import {isLabDuel,labDuelPlayerIds,resolveLabPlayerObjectives} from '../src/small-sided-lab-scenarios.mjs';
import {createDuelExerciseEnd,DUEL_SAVE_VIEW_TICKS} from '../src/lab-exercise-policy.mjs';
import {INITIAL_PLAYERS,PLAYER_VERSION} from '../src/player-movement.mjs';
import {planNativeSupport} from '../src/native-team-movement.mjs';
import {selectUniformAutonomousContactAction} from '../src/player-ball-uniform-autonomous-action.mjs';

const PASS='objective-pass-to-better-placed-teammate',SHOT='objective-shot-past-opponent';

test('both attackers combine and both defenders clear, only in the canonical 2v2',()=>{
 const duel={canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE,collective:true,duelTackleProfile:'mixed'};
 for(const side of ['home','away']){
  const fixture={id:'duel-2v2',side},{attackers,defenders}=labDuelPlayerIds('duel-2v2',side);
  assert.equal(attackers.length,2);assert.equal(defenders.length,2);
  assert.ok(attackers.every(id=>id.startsWith(side))&&defenders.every(id=>!id.startsWith(side)));
  assert.deepEqual(resolveLabPlayerObjectives(fixture,duel),
   Object.fromEntries([...attackers.map(id=>[id,'combine-and-shoot']),...defenders.map(id=>[id,'clear'])]));
  assert.equal(resolveLabPlayerObjectives(fixture,{...duel,canonicalBehaviorProfile:null}),null);
  assert.equal(resolveLabPlayerObjectives(fixture,{...duel,collective:false}),null);
 }
 assert.deepEqual(['dribble-1v1','defender-1v1','duel-2v2','pass-2v1','keeper-1v1'].map(isLabDuel),[true,true,true,false,false]);
 assert.deepEqual(['beat-and-shoot','combine-and-shoot','clear',null].map(objectiveTakesOpponentOn),[true,true,false,false]);
});

const choose=(dir,objective,{ball,self,mate,mateVx=0,rivals,velocity={x:0,y:0}})=>{
 const side=dir===1?'home':'away',other=dir===1?'away':'home',id=side+'-10';
 const at=(playerId,[x,y],vx=0)=>({id:playerId,x:dir*x,y,vx:dir*vx,vy:0});
 const placed=[at(id,self),at(side+'-9',mate,mateVx),...rivals.map((p,i)=>at(other+'-'+(i+2),p))];
 const roll={x:dir*velocity.x,y:velocity.y,z:0};
 const choice=selectUniformAutonomousContactAction({
  tick:1,contactStarted:[id],contactActive:[id],activePlayerIds:placed.map(p=>p.id),allowPhysicalCarry:true,nativeActionPolicy:true,
  collectiveControl:Object.freeze({tick:0,officialPossession:false,kind:'loose'}),
  playerFrame:Object.freeze({version:PLAYER_VERSION,tick:1,players:Object.freeze(INITIAL_PLAYERS.map(p=>({...p,...placed.find(q=>q.id===p.id)})))}),
  ballPosition:{x:dir*ball[0],y:ball[1],z:.11},ballVelocity:roll,ballRadiusM:.11,
  playerObjectives:createNativePlayerObjectives({[id]:objective})});
 const leaves=choice&&{x:dir*(roll.x+choice.impulseNs.x/BALL_MASS_KG),y:roll.y+choice.impulseNs.y/BALL_MASS_KG};
 return {action:choice?.action,rule:choice?.decisionContext?.rule,leaves};
};

test('the attacker on the ball shoots with room, passes to a better placed teammate, otherwise dribbles',()=>{
 for(const dir of [1,-1]){
  const near={ball:[32,0],self:[31.55,0]};
  const pressed={...near,rivals:[[34,-.8],[40,-8]]};
  const pass=choose(dir,'combine-and-shoot',{...pressed,mate:[35,7]});
  assert.equal(pass.action,'pass');assert.equal(pass.rule,PASS);
  assert.ok(pass.leaves.y>0,'towards the teammate');
  // Same opponents, teammate marked and behind the ball: nothing to gain.
  const marked=choose(dir,'combine-and-shoot',{...pressed,mate:[30,7],rivals:[[34,-.8],[30.5,6]]});
  assert.notEqual(marked.rule,PASS);assert.notEqual(marked.action,'clearance');
  // The 1v1 objective never looks for the teammate.
  assert.notEqual(choose(dir,'beat-and-shoot',{...pressed,mate:[35,7]}).rule,PASS);
  const open={ball:[36,0],self:[35.55,0],mate:[33,8],rivals:[[39,4],[33.5,7]]};
  assert.equal(choose(dir,'combine-and-shoot',open).rule,SHOT);
  assert.notEqual(choose(dir,'beat-and-shoot',open).rule,SHOT,'the 1v1 attacker still has him to beat');
  const far=choose(dir,'combine-and-shoot',{ball:[5,0],self:[4.55,0],mate:[3,8],rivals:[[8,1],[3.5,7]]});
  assert.equal(far.action,'carry');
 }
});

test('the passer who keeps running gets the ball back at a pace he can control',()=>{
 for(const dir of [1,-1]){
  const set={ball:[34,0],self:[33.55,0],mate:[32.5,-8],rivals:[[36.5,.8],[32,-10.9]],velocity:{x:0,y:4}};
  assert.notEqual(choose(dir,'combine-and-shoot',set).rule,PASS,'standing marked behind the ball');
  const back=choose(dir,'combine-and-shoot',{...set,mateVx:4});
  assert.equal(back.rule,PASS);
  const pace=Math.hypot(back.leaves.x,back.leaves.y);
  assert.ok(pace>=6&&pace<=12.01,'pace '+pace);
  assert.ok(back.leaves.y<0,'towards the teammate, whatever way the ball was rolling');
  const angle=Math.atan2(back.leaves.x,-back.leaves.y),still=Math.atan2(-1.5,8);
  assert.ok(angle>still,'ahead of his run');
 }
});

test('the attacker without the ball runs beyond it, ordinary support is unchanged',()=>{
 for(const attackPolarity of [1,-1]){
  const d=attackPolarity,player={id:'home-9',team:'home',x:d*28,y:7,vx:0,vy:0},ball={x:d*30,y:0};
  const opponents=[{id:'away-2',team:'away',x:d*33,y:0},{id:'away-3',team:'away',x:d*38,y:-6}];
  const input={player,ball,opponents,attackPolarity},ahead=plan=>d*(plan.target.x-ball.x);
  const ordinary=planNativeSupport(input),beyond=planNativeSupport({...input,runBeyond:true});
  assert.deepEqual(planNativeSupport({...input,runBeyond:false}),ordinary);
  assert.ok(ahead(beyond)>0&&ahead(beyond)>ahead(ordinary),`${ahead(beyond)} vs ${ahead(ordinary)}`);
 }
});

test('the 2v2 ends on a clearance by either defender or after a save from either attacker',()=>{
 const frame=(physicsTick,playerId,action,z=.11)=>({physicsTick,action:playerId?{playerId,action,appliedByRapier:true}:null,ball:{position:{x:0,y:0,z}}});
 for(const side of ['home','away']){
  const {attackers,defenders}=labDuelPlayerIds('duel-2v2',side),keeper=(side==='home'?'away':'home')+'-1';
  for(const id of defenders){
   const end=createDuelExerciseEnd({fixtureId:'duel-2v2',side});
   assert.equal(end.observe(frame(10,id,'clearance')),null);
   assert.equal(end.observe(frame(200)),'cleared');
  }
  for(const id of attackers){
   const end=createDuelExerciseEnd({fixtureId:'duel-2v2',side});
   end.observe(frame(5,id,'clearance'));
   assert.equal(end.observe(frame(400)),null,'an attacker ends nothing by clearing');
   end.observe(frame(410,id,'shot'));
   end.observe(frame(430),[{kind:'contact',actorId:keeper,occurrenceTick:430}]);
   assert.equal(end.observe(frame(430+DUEL_SAVE_VIEW_TICKS)),'saved');
  }
 }
});

test('in the 2v2 attackers combine and shoot, defenders only clear, and every trial concludes',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier),variants={home:[2,10,14,16,19],away:[1,2,14,16,26]};
 let shots=0,arrived=0,oneTwos=0;
 for(const side of ['home','away'])for(const variantIndex of variants[side]){
  const session=createModernSessionFromSelection(R,'action:duel-2v2',{side,variantIndex});
  const {attackers,defenders}=labDuelPlayerIds('duel-2v2',side),end=createDuelExerciseEnd({fixtureId:'duel-2v2',side});
  let concluded=false,passer=null,returned=null;
  try{
   for(let i=0;i<1800&&!concluded;i++){
    const frame=session.step(),{action}=frame,records=session.canonicalActionJournalLatest?.()??[];
    for(const r of records)if(r.kind==='contact'&&r.actorId){
     if(passer&&attackers.includes(r.actorId)&&r.actorId!==passer){arrived++;if(returned===passer)oneTwos++;returned=r.actorId;passer=null;}
     else if(passer&&r.actorId!==passer){passer=null;returned=null;}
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
 assert.ok(shots>=5,'shots '+shots);assert.ok(arrived>=12,'passes arrived '+arrived);assert.ok(oneTwos>=5,'one-twos '+oneTwos);
});
