// #628 ACTIONS-B02: native goalkeeper parry + canonical lateral dive approach.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {INITIAL_PLAYERS,PLAYER_VERSION,PLAYER_MIN_SEPARATION_M,PLAYER_TURN_RAD_PER_S}
 from '../src/player-movement.mjs';
import {STAGED_BALLS,stageGoalkeeperSave} from './fixtures/staged-lineups.mjs';
import {chooseBasicGoalkeeperDiveTarget,createKeeperShotObserver,observeKeeperDeflection}
 from '../src/goalkeeper-save-foundation-b02.mjs';
import {eligibleLiveKeeperSave,selectUniformAutonomousContactAction,chooseKeeperDuelAttackIntent}
 from '../src/player-ball-uniform-autonomous-action.mjs';
import {initializeRapier,FIXED_DT} from '../src/core.mjs';
import {advanceGoalkeeperBallOrientation} from '../src/individual-kinematics.mjs';
import {keeperDuelReboundTarget,keeperDuelCloseDownTarget} from '../src/small-sided-lab-scenarios.mjs';
import {planNativeKeeperDive,planNativeKeeperChallenge,createNativeKeeperDive,eligibleKeeperGrip,createNativeKeeperGrip,planNativeHighHandAction,planNativeKeeperDistribution,NATIVE_KEEPER_DISTRIBUTION_DELAY_TICKS,NATIVE_KEEPER_MAX_HOLD_TICKS,nativeKeeperHoldReleaseDue} from '../src/small-sided-native-body-guard.mjs';
import {createControlledActionLab} from '../src/action-labs.mjs';
import {nativeKeeperCompetingContact,nativeKeeperExclusiveGripStart} from '../src/small-sided-native-body-guard.mjs';

function candidate(side,players,ball,active=[side+'-1'],started=active){
 return selectUniformAutonomousContactAction({
  tick:1,contactStarted:started,contactActive:active,
  playerFrame:{version:PLAYER_VERSION,tick:1,players},
  ballPosition:{x:ball.x,y:ball.y,z:0.11},
  ballVelocity:{x:ball.vx,y:ball.vy,z:ball.vz},
  ballRadiusM:0.11
 });
}
test('ACTIONS-B02 live original keeper computes grounded lateral approach, not automatic save',()=>{
 for(const side of ['home','away']){
  const ball=STAGED_BALLS.save[side];
  const players=stageGoalkeeperSave(side,ball);
  assert.equal(players.length,22);
  assert.deepEqual(players.map(p=>p.id),INITIAL_PLAYERS.map(p=>p.id));
  for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++)
   assert.ok(Math.hypot(players[i].x-players[j].x,
    players[i].y-players[j].y)>=PLAYER_MIN_SEPARATION_M-1e-8);
  const keeper=players.find(p=>p.id===side+'-1');
  const target=chooseBasicGoalkeeperDiveTarget({
   keeper,ballPosition:{...ball,z:0.11},
   ballVelocity:{x:ball.vx,y:ball.vy,z:0}
  });
  assert.ok(target,'live inbound ball must produce a goalkeeper movement target');
  assert.equal(target.attemptOnly,true);
  assert.equal(target.officialSave,false);
  assert.ok((target.y-keeper.y)*(side==='home'?1:-1)>0,
   'goalkeeper should actually change lateral heading toward predicted arrival');
  assert.equal(eligibleLiveKeeperSave(keeper,
   {x:ball.x,y:ball.y,z:0.11},
   {x:ball.vx,y:ball.vy,z:0}),true);
  const pick=candidate(side,players,ball);
  assert.equal(pick.action,'save');
  assert.equal(pick.playerId,keeper.id);
  assert.equal(pick.recipientId,null);
  assert.equal(pick.saveTarget.nativeExclusiveShoeRequired,true);
  assert.equal(pick.saveTarget.saveConfirmed,false);
  assert.equal(pick.saveTarget.officialSave,false);
  assert.equal(pick.officialMatchAction,false);
  assert.ok(pick.impulseNs.x*(side==='home'?1:-1)>0);
  assert.ok(pick.impulseNs.z>0);
 }
});
test('ACTIONS-B02 no fake save without real exclusive START or inbound goalkeeper threat',()=>{
 const side='home',ball=STAGED_BALLS.save[side];
 const p=stageGoalkeeperSave(side,ball);
 assert.equal(candidate(side,p,ball,['home-1','away-1']),null);
 assert.equal(candidate(side,p,{...ball,vx:3})?.action==='save',false);
 assert.equal(candidate(side,p,{...ball,y:14})?.action==='save',false);
 assert.equal(candidate(side,p,ball,['home-10'],['home-10'])?.action==='save',false);
 assert.equal(chooseBasicGoalkeeperDiveTarget({
  keeper:p[0],ballPosition:{x:ball.x,y:ball.y,z:0.11},
  ballVelocity:{x:3,y:0,z:0}
 }),null);
 assert.throws(()=>chooseBasicGoalkeeperDiveTarget({
  keeper:p[0],ballPosition:{x:NaN,y:0,z:0.11},
  ballVelocity:{x:-2,y:0,z:0}
 }),/original goalkeeper/);
});

 test('SHOT-06 witness does not award saves for contact or parry, and records actual full-ball crossing only',()=>{
  const witness=createKeeperShotObserver('home'),ball={velocity:{x:20,y:0,z:0}};
  const real=(tick,playerId,action)=>({tick,playerId,action,appliedByRapier:true,actualPhysicsImpulseApplied:true});
  const step=(tick,starts=[],action=null,event=null)=>witness.observe({tick,ball,starts,action,event});
  assert.equal(step(1,[],real(1,'home-10','shot')).shots,0);
  assert.equal(step(2,['home-10'],real(2,'home-10','shot')).shots,1);
  assert.equal(step(3,['away-1']).keeperContactTick,3);
  assert.equal(step(4,['away-1'],real(4,'away-1','save')).parryTick,4);
  assert.equal(step(5,[],null,{tick:5,kind:'goal',crossing:{fullBallCrossed:false}}).crossing,null);
  const goal=step(6,[],null,{tick:6,kind:'goal',scoringTeam:'home',crossing:{fullBallCrossed:true}});
  assert.equal(goal.crossing.kind,'goal');assert.equal(goal.officialSave,false);
  assert.equal(goal.officialGoal,false);
 });
 test('SHOT-06 real keeper duel baseline across 30 mirrored variants', {timeout:240000},async()=>{
  const R=await initializeRapier(rapier),counts={shots:0,contacts:0,parries:0,goals:0,otherExit:0,unresolved:0,noShot:0,diveAttempts:0,limitedDives:0,gloveContacts:0,catches:0,deflections:0,rebounds:0,secondShots:0};
  const bySide={home:{dives:0,contacts:0},away:{dives:0,contacts:0}};
  for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
   const scene=createControlledActionLab(R,'keeper-1v1',{shotSide:side,variantIndex,bodyGuardEnabled:true});
   try{
    let f=scene.snapshot();assert.equal(f.keeperShotAudit.shots,0);
    const shots=new Set(),contacts=new Set(),parries=new Set();
    let previousFacing=f.observedMovementPlayers.find(p=>p.id===f.keeperShotAudit.keeperId).facingRad;
    for(let n=0;n<600;n++){
     f=scene.step();const audit=f.keeperShotAudit;
     if(f.keeperDive?.started){counts.diveAttempts++;bySide[side].dives++;if(f.keeperDive.plan?.limited)counts.limitedDives++;}
     if(f.keeperDive?.contactStarted){counts.gloveContacts++;bySide[side].contacts++;}
     if(f.keeperDive?.catchState?.confirmedTick===f.physicsTick)counts.catches++;
     if(audit.deflection?.tick===f.physicsTick)counts.deflections++;
     if(audit.reboundTick===f.physicsTick)counts.rebounds++;
     if(audit.secondShotTick===f.physicsTick)counts.secondShots++;
     const keeper=f.observedMovementPlayers.find(p=>p.id===audit.keeperId);
     const change=Math.atan2(Math.sin(keeper.facingRad-previousFacing),Math.cos(keeper.facingRad-previousFacing));
     assert.ok(Math.abs(change)<=PLAYER_TURN_RAD_PER_S*FIXED_DT+1e-8,'one capped keeper turn per tick');
     assert.ok(Math.cos(keeper.facingRad)*(side==='home'?-1:1)>=-1e-8,'keeper faces the field, not its own goal');
     previousFacing=keeper.facingRad;
     if(f.action?.action==='shot'&&f.action.team===side&&f.action.actualPhysicsImpulseApplied)shots.add(f.physicsTick);
     if(f.starts.includes(audit.keeperId)||f.keeperDive?.contactStarted)contacts.add(f.physicsTick);
     if(f.action?.playerId===audit.keeperId&&f.action.action==='save'&&f.action.actualPhysicsImpulseApplied)parries.add(f.physicsTick);
     assert.equal(audit.officialSave,false);assert.equal(audit.officialGoal,false);
     assert.equal(f.officialMatchResult,null);
     if(f.refereeEvidence?.lastEvent)break;
    }
    const audit=f.keeperShotAudit;assert.equal(audit.shots,shots.size);
    if(audit.shots===0)counts.noShot++;
    else{
     counts.shots+=audit.shots;assert.ok(shots.has(audit.shotTick));
     if(audit.keeperContactTick!==null){assert.ok(contacts.has(audit.keeperContactTick));counts.contacts++;}
     if(audit.parryTick!==null){assert.ok(parries.has(audit.parryTick));counts.parries++;}
     if(audit.crossing){assert.equal(f.refereeEvidence.lastEvent.crossing.fullBallCrossed,true);
      assert.equal(audit.crossing.tick,f.refereeEvidence.lastEvent.tick);
      counts[audit.crossing.kind==='goal'?'goals':'otherExit']++;
     }else counts.unresolved++;
    }
   }finally{scene.dispose();}
  }
  assert.ok(counts.shots>0,'existing live context must generate genuine shots');
  process.stdout.write('ME_628_SHOT_06_BASELINE '+JSON.stringify({...counts,bySide})+'\n');
  // GK-07 is a functional integration gate, NOT a calibrated save rate.
  for(const side of ['home','away']){
   assert.ok(bySide[side].dives>0,side+' integrated shooter must provoke a real dive');
   assert.ok(bySide[side].contacts>0,side+' integrated dive must physically contact the original ball at least once');
  }
 });

 test('GK-01 keeper watches the ball instead of spinning with lateral or backward velocity',()=>{
  const limits={dt:FIXED_DT,maxSpeed:7,acceleration:8,braking:8,turnRate:PLAYER_TURN_RAD_PER_S,maxX:51.99,maxY:33.49};
  const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
  for(const team of ['home','away']){
   const dir=team==='home'?1:-1;
   const keeper={team,x:-dir*48,y:0,facingRad:team==='home'?0:Math.PI,vx:-dir,vy:2};
   const target={x:keeper.x+dir*15,y:4};
   const ideal=Math.atan2(4,dir*15);
   for(let tick=0;tick<60;tick++){
    const prior=keeper.facingRad;
    keeper.facingRad=advanceGoalkeeperBallOrientation(keeper,target,limits);
    assert.ok(Math.abs(delta(keeper.facingRad,prior))<=PLAYER_TURN_RAD_PER_S*FIXED_DT+1e-9);
   }
   assert.ok(Math.abs(delta(keeper.facingRad,ideal))<1e-9);
   // Ball passing behind the keeper must not cause a 180-degree reversal.
   for(let tick=0;tick<60;tick++){
    const prior=keeper.facingRad;
    keeper.facingRad=advanceGoalkeeperBallOrientation(keeper,{x:keeper.x-dir,y:0},limits);
    assert.ok(Math.abs(delta(keeper.facingRad,prior))<=PLAYER_TURN_RAD_PER_S*FIXED_DT+1e-9);
    assert.ok(Math.cos(keeper.facingRad)*dir>=-1e-9);
   }
  }
 });

 test('GK-03 dive uses mirrored inbound shot trajectory and rejects unreachable or outbound balls',()=>{
  for(const team of ['home','away']){
   const dir=team==='home'?1:-1,keeper={id:team+'-1',team,x:-dir*48,y:0};
   const ball={position:{x:keeper.x+dir*6,y:1.2,z:0.11},velocity:{x:-dir*18,y:0,z:0}};
   const plan=planNativeKeeperDive(keeper,ball);assert.ok(plan);
   assert.ok(plan.target.y>keeper.y);assert.ok(plan.eta>0);
   assert.equal(planNativeKeeperDive(keeper,{...ball,velocity:{x:dir*18,y:0,z:0}}),null);
   assert.equal(planNativeKeeperDive(keeper,{...ball,position:{...ball.position,y:9}}),null);
  }
 });
 test('GK-03 real Rapier glove reaches and deflects a live shot; no synthetic save', {timeout:120000},async()=>{
  const R=await initializeRapier(rapier);
  for(const team of ['home','away']){
   const dir=team==='home'?1:-1,keeper={id:team+'-1',team,x:-dir*48,y:0};
   const world=new R.World({x:0,y:0,z:0});world.timestep=FIXED_DT;
   const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(keeper.x+dir*6,1.2,0.21)
    .setLinvel(-dir*18,0,0).setCcdEnabled(true));
   const ballCollider=world.createCollider(R.ColliderDesc.ball(0.11).setMass(0.43),body);
   const dive=createNativeKeeperDive(R,world,ballCollider,keeper);
   let started=0,hit=0,changed=false;
   try{
    for(let tick=1;tick<=90;tick++){
     const prior={position:body.translation(),velocity:body.linvel()};
     dive.prepare({players:[keeper]},tick,prior,tick===1?{tick:0,action:'shot',team:team==='home'?'away':'home',appliedByRapier:true,actualPhysicsImpulseApplied:true}:null);
     world.step();const snap=dive.observe(tick,body.linvel());
     if(snap.contact)assert.deepEqual(snap.contactMotion.after,{...body.linvel()});
     if(snap.started)started++;
     if(snap.contactStarted)hit++;
     if(Math.abs(body.linvel().x+dir*18)>0.1||Math.abs(body.linvel().y)>0.1)changed=true;
     assert.equal(snap.officialSave,false);
    }
    assert.equal(started,1);assert.ok(hit>0,'actual glove solver contact required');
    assert.ok(changed,'native ball velocity must change');
    assert.equal(dive.snapshot().phase,'ready');
   }finally{world.free();}
  }
 });

 test('GK-04 measures only real contact response and leaves the second ball live',()=>{
  for(const side of ['home','away']){
   const dir=side==='home'?1:-1,keeperId=(side==='home'?'away':'home')+'-1';
   const witness=createKeeperShotObserver(side),ball={position:{x:dir*48,y:0,z:0.11},velocity:{x:dir*18,y:0,z:0}};
   const real=(tick)=>({tick,playerId:side+'-10',action:'shot',appliedByRapier:true,actualPhysicsImpulseApplied:true});
   const contact={tick:2,keeperId,contact:true,contactStarted:true,source:'native-rapier-solver-manifold',
    contactMotion:{before:{x:dir*18,y:0,z:0},after:{x:-dir*6,y:2,z:0}}};
   assert.equal(observeKeeperDeflection(side,{...contact,contact:false}),null);
   assert.equal(observeKeeperDeflection(side,{...contact,contactMotion:{before:contact.contactMotion.before,
    after:{x:dir*17.99,y:0.01,z:0}}}),null);
   assert.equal(observeKeeperDeflection(side,contact).kind,'reversed');
   const sample=(tick,velocity,extra={})=>witness.observe({tick,ball:{...ball,velocity},starts:[],action:null,event:null,...extra});
   sample(1,ball.velocity,{starts:[side+'-10'],action:real(1)});
   const deflected=sample(2,contact.contactMotion.after,{keeperDive:contact});
   assert.equal(deflected.deflection.kind,'reversed');assert.equal(deflected.reboundTick,null);
   const live=sample(3,contact.contactMotion.after);
   assert.equal(live.reboundTick,3);assert.equal(live.crossing,null);assert.equal(live.officialSave,false);
   const follow=sample(4,ball.velocity,{starts:[side+'-10'],action:real(4)});
   assert.equal(follow.shots,2);assert.equal(follow.secondShots,1);
   assert.equal(follow.reboundTick,null);assert.equal(follow.deflection,null);
  }
 });
 test('GK-04 a glove deflection can still result in a goal or a boundary exit',()=>{
  for(const kind of ['goal','goal-line','touchline']){
   const w=createKeeperShotObserver('home'),ball={position:{x:52,y:0,z:0.11},velocity:{x:18,y:0,z:0}};
   w.observe({tick:1,ball,starts:['home-10'],action:{tick:1,playerId:'home-10',action:'shot',appliedByRapier:true,actualPhysicsImpulseApplied:true}});
   const result=w.observe({tick:2,ball,starts:[],action:null,keeperDive:{
    tick:2,keeperId:'away-1',contact:true,contactStarted:true,source:'native-rapier-solver-manifold',
    contactMotion:{before:{x:18,y:0,z:0},after:{x:15,y:2,z:0}}},
    event:{tick:2,kind,crossing:{fullBallCrossed:true},scoringTeam:kind==='goal'?'home':null}});
   assert.equal(result.deflection.kind,'redirected');assert.equal(result.crossing.kind,kind);
   assert.equal(result.reboundTick,null);assert.equal(result.officialSave,false);
  }
 });

 test('GK-05 grip requires real contact, reachable slow ball and own penalty area',()=>{
  for(const team of ['home','away']){
   const dir=team==='home'?1:-1;
   const e={team,contact:true,ballPosition:{x:-dir*48,y:0,z:1},glovePosition:{x:-dir*48,y:0.30,z:1},
    before:{x:-dir*5,y:0,z:0},after:{x:-dir*0.5,y:0,z:0},gloveVelocity:{x:0,y:0,z:0}};
   assert.equal(eligibleKeeperGrip(e),true);
   assert.equal(eligibleKeeperGrip({...e,contact:false}),false);
   assert.equal(eligibleKeeperGrip({...e,before:{x:-dir*22,y:0,z:0}}),false);
   assert.equal(eligibleKeeperGrip({...e,after:{x:-dir*9,y:0,z:0}}),false);
   assert.equal(eligibleKeeperGrip({...e,ballPosition:{...e.ballPosition,x:-dir*30},glovePosition:{...e.glovePosition,x:-dir*30}}),false);
  }
 });
 test('GK-05 original dynamic ball stays constrained after native glove contact; release restores free flight',{timeout:120000},async()=>{
  const R=await initializeRapier(rapier);
  for(const team of ['home','away']){
   const dir=team==='home'?1:-1,world=new R.World({x:0,y:0,z:0});world.timestep=FIXED_DT;
   const hand=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(-dir*48,0,1));
   const glove=world.createCollider(R.ColliderDesc.ball(0.21).setRestitution(0),hand);
   const ball=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-dir*47.5,0,1).setLinvel(-dir*3,0,0).setCcdEnabled(true));
   const collider=world.createCollider(R.ColliderDesc.ball(0.11).setMass(0.43).setRestitution(0),ball);
   const grip=createNativeKeeperGrip(R,world,hand,ball,team);
   try{
    let started=null,confirmed=null;
    for(let tick=1;tick<=40;tick++){
     const before={...ball.linvel()};world.step();
     let contact=false;world.contactPair(collider,glove,m=>{if(m.numContacts()>0&&m.numSolverContacts()>0)contact=true;});
     if(started===null&&contact&&grip.tryGrip(tick,{contact,ballPosition:ball.translation(),before,after:ball.linvel(),glovePosition:hand.translation(),gloveVelocity:hand.linvel()}))started=tick;
     const state=grip.observe(tick);
     assert.equal(state.officialPossession,false);assert.equal(state.officialSave,false);
     if(state.confirmedTick!==null){confirmed=state.confirmedTick;break;}
    }
    assert.ok(started!==null,'requires a real native contact');assert.ok(confirmed>=started+6);
    const before={...ball.translation()};
    for(let n=1;n<=10;n++){hand.setNextKinematicTranslation({x:-dir*48,y:n*0.02,z:1});world.step();assert.equal(grip.observe(confirmed+n).active,true);}
    assert.ok(ball.translation().y-before.y>0.10);
    grip.release();assert.equal(grip.active(),false);
    const released={...ball.translation()};
    hand.setNextKinematicTranslation({x:-dir*48,y:0.8,z:1});world.step();
    assert.ok(Math.abs(ball.translation().y-released.y)<0.1);
   }finally{world.free();}
  }
 });

 // Component-level isolation only: no claim of a cross launch or of a
 // full-field keeper decision. The original cross journey remains a
 // separate mandatory gate in small-sided-lab.test.mjs.
 test('AERIAL-07D real descending high hand contact can confirm grip without pressure and punch under pressure',{timeout:120000},async()=>{
  const R=await initializeRapier(rapier);
  for(const team of ['home','away'])for(const pressured of [false,true]){
   const dir=team==='home'?1:-1,world=new R.World({x:0,y:0,z:-9.81});world.timestep=FIXED_DT;
   const keeper={id:team+'-1',team,role:'goalkeeper',x:-dir*48,y:0};
   const rival={id:(team==='home'?'away':'home')+'-9',team:team==='home'?'away':'home',role:'forward',x:-dir*48,y:0.8};
   const players=pressured?[keeper,rival]:[keeper];
   const hand=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(-dir*48,0,2.05));
   const glove=world.createCollider(R.ColliderDesc.ball(0.21).setRestitution(0),hand);
   const ball=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-dir*48+dir*0.42,0,2.45)
    .setLinvel(-dir*3,0,-3).setCcdEnabled(true));
   const collider=world.createCollider(R.ColliderDesc.ball(0.11).setMass(0.43).setRestitution(0),ball);
   const grip=createNativeKeeperGrip(R,world,hand,ball,team);
   let started=null,confirmed=null,decision=null;
   try{
    for(let tick=1;tick<=40;tick++){
     const incoming={...ball.linvel()};world.step();
     let contact=false;world.contactPair(collider,glove,m=>{if(m.numContacts()>0&&m.numSolverContacts()>0)contact=true;});
     if(started===null&&contact){
      started=tick;
      const evidence={keeper,players,contact,ballPosition:ball.translation(),incoming,velocity:ball.linvel(),
       handPosition:hand.translation(),handVelocity:hand.linvel(),massKg:ball.mass()};
      const plan=planNativeHighHandAction(evidence);
      assert.ok(plan,JSON.stringify({team,pressured,tick,evidence}));
      decision=plan.kind;assert.equal(decision,pressured?'punch':'catch');
      assert.ok(Math.hypot(...Object.values(plan.impulseNs))<=(pressured?8:6)+1e-8);
      ball.applyImpulse(plan.impulseNs,true);
      if(pressured){
       assert.ok(dir*ball.linvel().x>0);assert.equal(grip.active(),false);
      }else{
       assert.equal(grip.tryGrip(tick,{contact,ballPosition:ball.translation(),before:incoming,after:ball.linvel(),
        glovePosition:hand.translation(),gloveVelocity:hand.linvel(),highClaim:true}),true);
      }
     }
     const state=grip.observe(tick);
     assert.equal(state.officialPossession,false);assert.equal(state.officialSave,false);
     if(state.confirmedTick!==null){confirmed=state.confirmedTick;break;}
     if(pressured&&started!==null)break;
    }
    assert.notEqual(started,null,'actual high solver contact required');
    if(pressured){assert.equal(decision,'punch');assert.equal(confirmed,null);}
    else{assert.equal(decision,'catch');assert.ok(confirmed!==null&&confirmed>=started+6,'six-tick physical grip confirmation required');}
   }finally{world.free();}
  }
 });

 test('UME-05G confirmed native grip releases one real distribution, mirrored',{timeout:120000},async()=>{
  const R=await initializeRapier(rapier);
  for(const team of ['home','away'])for(const kind of ['pass','clearance']){
   const dir=team==='home'?1:-1,world=new R.World({x:0,y:0,z:0});world.timestep=FIXED_DT;
   const hand=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(-dir*48,0,1));
   const glove=world.createCollider(R.ColliderDesc.ball(0.21).setRestitution(0),hand);
   const ball=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-dir*47.5,0,1).setLinvel(-dir*3,0,0).setCcdEnabled(true));
   const collider=world.createCollider(R.ColliderDesc.ball(0.11).setMass(0.43).setRestitution(0),ball);
   const grip=createNativeKeeperGrip(R,world,hand,ball,team,['save',kind]);
   const keeper={id:team+'-1',team,role:'goalkeeper',x:-dir*48,y:0};
   const mate={id:team+'-4',team,role:'defender',x:-dir*35,y:3};
   const actors=[keeper,mate];
   try{
    assert.equal(grip.distribute(1,keeper,actors),null);
    let confirmed=null,released=null,starts=0;
    for(let tick=1;tick<=200;tick++){
     const before={...ball.linvel()};world.step();
     let contact=false;world.contactPair(collider,glove,m=>{if(m.numContacts()>0&&m.numSolverContacts()>0)contact=true;});
     if(!starts&&contact&&grip.tryGrip(tick,{contact,ballPosition:ball.translation(),before,after:ball.linvel(),glovePosition:hand.translation(),gloveVelocity:hand.linvel()}))starts++;
     const state=grip.observe(tick);
     if(state.confirmedTick!==null)confirmed=state.confirmedTick;
     const origin={...ball.translation()};
     released=grip.distribute(tick,keeper,actors);
     if(!released){if(confirmed!==null)assert.ok(tick-confirmed<NATIVE_KEEPER_DISTRIBUTION_DELAY_TICKS);continue;}
     assert.equal(tick,confirmed+NATIVE_KEEPER_DISTRIBUTION_DELAY_TICKS);
     assert.equal(released.recipientId,kind==='pass'?mate.id:null);assert.equal(released.kind,kind);
     assert.equal(released.nativeGripReleased,true);assert.equal(released.actualPhysicsImpulseApplied,true);
     assert.equal(released.confirmedGripTick,confirmed);assert.equal(released.appliedByRapier,true);
     assert.deepEqual({...ball.translation()},origin);assert.ok(dir*ball.linvel().x>4);
     assert.ok(Math.hypot(...Object.values(released.impulseNs))<=6+1e-9);
     assert.equal(released.officialPossession,false);assert.equal(grip.active(),false);
     assert.equal(grip.distribute(tick,keeper,actors),null);
     world.step();assert.ok(dir*(ball.translation().x-origin.x)>0.05);
     break;
    }
    assert.ok(confirmed!==null&&released,'actual joint must confirm and release');
    assert.equal(planNativeKeeperDistribution(keeper,{x:-dir*48,y:0,z:1},[keeper]).kind,'clearance');
    assert.equal(planNativeKeeperDistribution(keeper,{x:0,y:0,z:1},actors),null);
   }finally{world.free();}
  }
 });
 test('GK-06 actual loose-ball pursuit is mirrored, leads lateral rebounds and remains in field',()=>{
  for(const side of ['home','away']){
   const dir=side==='home'?1:-1,attacker={id:side+'-10',x:dir*42,y:0};
   const ball={x:dir*46,y:2},velocity={x:-dir*5,y:3};
   const target=keeperDuelReboundTarget(side,0,attacker,ball,velocity);
   assert.ok(target.x*dir<ball.x*dir);
   assert.ok(target.y>ball.y);
   const edge=keeperDuelReboundTarget(side,0,attacker,{x:dir*51.9,y:33.4},{x:dir*20,y:20});
   assert.ok(Math.abs(edge.x)<=51.99&&Math.abs(edge.y)<=33.49);
  }
 });
 test('GK-06 sideways loose ball, authentic recovery, follow-up shot and held-ball negatives',()=>{
  for(const side of ['home','away']){
   const dir=side==='home'?1:-1,keeperId=(side==='home'?'away':'home')+'-1',shooterId=side+'-10';
   const w=createKeeperShotObserver(side),position={x:dir*48,y:0,z:0.11};
   const real=tick=>({tick,playerId:shooterId,action:'shot',appliedByRapier:true,actualPhysicsImpulseApplied:true});
   const sample=(tick,velocity,extra={})=>w.observe({tick,ball:{position,velocity},starts:[],action:null,event:null,...extra});
   const launch={x:dir*18,y:0,z:0},lateral={x:dir*1,y:4,z:0};
   sample(1,launch,{starts:[shooterId],action:real(1)});
   const glove={tick:2,keeperId,contact:true,contactStarted:true,source:'native-rapier-solver-manifold',contactMotion:{before:launch,after:lateral}};
   sample(2,lateral,{keeperDive:glove});
   assert.equal(sample(3,lateral,{keeperDive:{tick:3,keeperId,catchState:{active:true,confirmedTick:null}}}).reboundTick,null);
   assert.equal(sample(4,lateral,{keeperDive:{tick:4,keeperId,catchState:{active:false,released:true}}}).reboundTick,null);
   assert.equal(sample(5,lateral).reboundTick,5);
   assert.equal(sample(6,lateral,{starts:[shooterId,keeperId]}).reboundRecoveryTick,null);
   assert.equal(sample(7,lateral,{starts:[shooterId]}).reboundRecoveryTick,7);
   assert.equal(sample(8,launch,{action:real(8)}).secondShots,0);
   const shot=sample(9,launch,{starts:[shooterId],action:real(9)});
   assert.equal(shot.secondShots,1);assert.equal(shot.secondShotTick,9);
   assert.equal(shot.officialGoal,false);assert.equal(shot.officialSave,false);
  }
 });

 test('GK-07 corner shots trigger bounded full-body extension or a genuine limited attempt',()=>{
  for(const team of ['home','away']){
   const dir=team==='home'?1:-1,keeper={id:team+'-1',team,x:-dir*48,y:0};
   const make=(y,dist,speed)=>({position:{x:keeper.x+dir*dist,y,z:0.11},velocity:{x:-dir*speed,y:0,z:0}});
   const corner=planNativeKeeperDive(keeper,make(2.4,6,9));assert.ok(corner);
   assert.ok(Math.hypot(corner.target.y-corner.start.y,corner.target.z-corner.start.z)>1.85);
   const fast=planNativeKeeperDive(keeper,make(3.1,4,24));assert.ok(fast?.limited);
   const travel=Math.hypot(fast.target.y-fast.start.y,fast.target.z-fast.start.z);
   assert.ok(travel<=2.65+1e-8);assert.ok(travel/(fast.reachTicks*FIXED_DT)<=8.5+1e-8);
   assert.equal(planNativeKeeperDive(keeper,make(9,6,9)),null);
  }
 });

 test('GK-07 close keeper challenge needs real nearby attacker and reachable ball in penalty area',()=>{
  for(const team of ['home','away']){
   const dir=team==='home'?1:-1,keeper={id:team+'-1',team,x:-dir*48,y:0};
   const attacker={id:(team==='home'?'away':'home')+'-10',team:team==='home'?'away':'home',x:keeper.x+dir*1.5,y:0};
   const ball={position:{x:keeper.x+dir*0.8,y:0,z:0.11},velocity:{x:0,y:0,z:0}};
   assert.ok(planNativeKeeperChallenge(keeper,attacker,ball));
   assert.equal(planNativeKeeperChallenge(keeper,{...attacker,y:6},ball),null);
   assert.equal(planNativeKeeperChallenge(keeper,attacker,{...ball,velocity:{x:-dir*18,y:0,z:0}}),null);
   assert.equal(planNativeKeeperChallenge({...keeper,x:-dir*30},attacker,ball),null);
  }
 });
 test('GK-07 native pre-shot keeper challenge makes physical contact without a shot',{timeout:120000},async()=>{
  const R=await initializeRapier(rapier);
  for(const team of ['home','away']){
   const dir=team==='home'?1:-1,keeper={id:team+'-1',team,x:-dir*48,y:0};
   const attacker={id:(team==='home'?'away':'home')+'-10',team:team==='home'?'away':'home',x:keeper.x+dir*1.5,y:0};
   const world=new R.World({x:0,y:0,z:0});world.timestep=FIXED_DT;
   const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(keeper.x+dir*0.8,0,0.21).setCcdEnabled(true));
   const collider=world.createCollider(R.ColliderDesc.ball(0.11).setMass(0.43),body);
   const dive=createNativeKeeperDive(R,world,collider,keeper,null,{closeChallengeEnabled:true});
   let attempt=false,contact=false;
   try{
    for(let tick=1;tick<=40;tick++){
     dive.prepare({players:[keeper,attacker]},tick,{position:body.translation(),velocity:body.linvel()},null);
     world.step();const f=dive.observe(tick,body.linvel());
     if(f.started){assert.equal(f.plan.kind,'challenge');attempt=true;}
     if(f.contactStarted)contact=true;
     assert.equal(f.officialSave,false);
    }
    assert.ok(attempt);assert.ok(contact,'real solver contact without prior shot');
   }finally{world.free();}
  }
 });
 test('GK-07 active single-shot duel never executes a second attacking shot',{timeout:120000},async()=>{
  const R=await initializeRapier(rapier);
  for(const side of ['home','away']){
   let observedShots=0;
   for(const variantIndex of [0,4,11,19]){
    const scene=createControlledActionLab(R,'keeper-1v1',{shotSide:side,variantIndex,bodyGuardEnabled:true,keeperSingleShot:true});
    try{
     let shotTick=null;
     for(let n=0;n<600;n++){
      const f=scene.step();
      if(f.action?.action==='shot'&&f.action.playerId===side+'-10'){
       assert.equal(shotTick,null,'only one authentic attacking strike');shotTick=f.physicsTick;observedShots++;
      }
      assert.ok(f.keeperShotAudit.shots<=1);
      if(f.refereeEvidence?.lastEvent||f.keeperDive?.catchState?.confirmedTick!=null)break;
     }
    }finally{scene.dispose();}
   }
   assert.ok(observedShots>0,side+' active duel must preserve authentic shots');
  }
 });

 test('GK-07 close-down reaches within the glove envelope instead of stalling at stand-off distance',()=>{
  for(const side of ['home','away']){
   const dir=side==='home'?1:-1,keeper={id:(side==='home'?'away':'home')+'-1',x:dir*47,y:0};
   const attacker={id:side+'-10',x:dir*42.5,y:0.4};
   const ball={x:dir*43,y:0.4,z:0.11},velocity={x:dir*0.5,y:0,z:0};
   const target=keeperDuelCloseDownTarget(side,keeper,attacker,ball,velocity);
   assert.ok(target);
   assert.ok(Math.hypot(target.x-ball.x,target.y-ball.y)<1.0);
   assert.equal(keeperDuelCloseDownTarget(side,keeper,attacker,ball,{x:dir*12,y:0,z:0}),null);
   assert.equal(keeperDuelCloseDownTarget(side,keeper,attacker,{...ball,x:dir*30},velocity),null);
  }
 });
 test('GK-07 visible variations 03, 06 and 27 resolve an attacking threat on both sides', {timeout:120000},async()=>{
  const R=await initializeRapier(rapier);
  for(const side of ['home','away'])for(const variantIndex of [2,5,26]){
   const scene=createControlledActionLab(R,'keeper-1v1',{shotSide:side,variantIndex,bodyGuardEnabled:true,keeperSingleShot:true});
   let shots=0,attempts=0,contacts=0,catches=0,nearest=Infinity,bodyContacts=0,footContacts=0,exit=null;const actionTrace=[];let lastFrame=null;
   try{
    for(let n=0;n<900;n++){
     const f=scene.step(),audit=f.keeperShotAudit,keeper=f.observedMovementPlayers.find(p=>p.id===audit.keeperId);
     nearest=Math.min(nearest,Math.hypot(keeper.x-f.ball.position.x,keeper.y-f.ball.position.y));
     shots=audit.shots;
     lastFrame=f;
     if(f.action||f.starts.length)actionTrace.push({tick:f.physicsTick,ball:f.ball,starts:f.starts,action:f.action,decision:f.decisionEvidence});
     if(f.keeperDive?.started&&f.keeperDive.plan?.kind==='challenge')attempts++;
     if(f.keeperDive?.contactStarted&&f.keeperDive.plan?.kind==='challenge')contacts++;
     if(f.keeperDive?.catchState?.confirmedTick===f.physicsTick)catches++;
     if(f.smallSidedNativeBodyGuard?.lowerLegBallStarts?.includes(audit.keeperId))bodyContacts++;
     if(f.starts.includes(audit.keeperId))footContacts++;
     assert.ok(shots<=1);
     exit=f.refereeEvidence?.lastEvent?.kind??null;
     if(exit||catches||shots>0)break;
    }
    process.stdout.write('ME_628_GK_REPORTED_VARIANTS '+JSON.stringify({side,variant:variantIndex+1,shots,attempts,contacts,catches,nearest,bodyContacts,footContacts,exit,...(shots===0&&contacts===0&&bodyContacts===0&&footContacts===0?{actionTrace,terminalBall:lastFrame?.ball,terminalPlayers:lastFrame?.observedMovementPlayers.filter(p=>scene.focus.includes(p.id)),terminalKeeper:lastFrame?.keeperDive}:{})})+'\n');
    assert.ok(shots===1||contacts>0||bodyContacts>0||footContacts>0,
     'Reported variant must reach a real shot or keeper intervention');
    assert.ok(!(exit==='goal'&&shots===0&&contacts===0&&bodyContacts===0&&footContacts===0),'No unchallenged carry into goal');
   }finally{scene.dispose();}
  }
 });

 test('GK-07 directed 1v1 prioritises a real shooting lane and bounds carry corrections',()=>{
  for(const side of ['home','away']){
   const dir=side==='home'?1:-1,keeper={id:(side==='home'?'away':'home')+'-1',team:side==='home'?'away':'home',x:dir*48,y:0};
   const shot=chooseKeeperDuelAttackIntent({x:dir*30,y:1},{x:0,y:0},side,keeper);
   assert.equal(shot.action,'shot');assert.ok(shot.lane.clearance>=shot.minimum);
   const carry=chooseKeeperDuelAttackIntent({x:dir*25,y:5},{x:-dir*1,y:2},side,keeper);
   assert.equal(carry.action,'carry');assert.ok(dir*carry.dx>0);assert.ok(carry.dy<0);assert.ok(carry.magnitude<=0.42);
   const near=chooseKeeperDuelAttackIntent({x:dir*48,y:0},{x:0,y:0},side,{...keeper,x:dir*49});
   assert.equal(near.action,'shot');
  }
 });

test('ME-01-QA U-01F5: native grip hold has a finite fallback without unauthorized distribution',()=>{
 for(const mask of [[],['save'],['save','pass'],['save','clearance'],null])for(const enabled of [true,false]){
  const canDistribute=enabled&&(mask===null||mask.includes('pass')||mask.includes('clearance'));
  const limit=canDistribute?NATIVE_KEEPER_MAX_HOLD_TICKS:NATIVE_KEEPER_DISTRIBUTION_DELAY_TICKS;
  for(const confirmedTick of [1,7,120]){
   const input={confirmedTick,distributionEnabled:enabled,allowedFundamentals:mask};
   assert.equal(nativeKeeperHoldReleaseDue({...input,tick:confirmedTick-1}),false);
   assert.equal(nativeKeeperHoldReleaseDue({...input,tick:confirmedTick+limit-1}),false);
   assert.equal(nativeKeeperHoldReleaseDue({...input,tick:confirmedTick+limit}),true);
   assert.equal(nativeKeeperHoldReleaseDue({...input,tick:confirmedTick+limit+1}),true);
  }
 }
 assert.equal(nativeKeeperHoldReleaseDue({tick:300,confirmedTick:null,distributionEnabled:true}),false);
 assert.equal(nativeKeeperHoldReleaseDue({tick:300,confirmedTick:1,distributionEnabled:'true'}),false);
});

 test('ME-01-QA U-02d4: competing keeper contacts and holds never confer an exclusive grip START',()=>{
  for(const outfield of [false,true])for(const aHit of [false,true])for(const bHit of [false,true])for(const aHold of [false,true])for(const bHold of [false,true]){
   const samples=[{hit:aHit,holding:aHold},{hit:bHit,holding:bHold}];
   assert.equal(nativeKeeperCompetingContact(outfield,samples,0),outfield||bHit||bHold);
   assert.equal(nativeKeeperCompetingContact(outfield,samples,1),outfield||aHit||aHold);
   assert.equal(nativeKeeperCompetingContact(outfield,[samples[1],samples[0]],1),outfield||bHit||bHold);
   for(const prior of [false,true]){
    assert.equal(nativeKeeperExclusiveGripStart(aHit,prior,nativeKeeperCompetingContact(outfield,samples,0)),aHit&&!prior&&!outfield&&!bHit&&!bHold);
    assert.equal(nativeKeeperExclusiveGripStart(bHit,prior,nativeKeeperCompetingContact(outfield,samples,1)),bHit&&!prior&&!outfield&&!aHit&&!aHold);
   }
  }
 });
