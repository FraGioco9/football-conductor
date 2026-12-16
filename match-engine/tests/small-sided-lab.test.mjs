import {hasExclusiveNativeShoeStart} from '../src/rapier-foot-contact-bridge.mjs';
import {resolveInlineActionLabOptions} from '../src/action-labs.mjs';
// #628 LAB-SMALL-01: real 2–7 selected shoe-collider mini situations.
// Genuine Rapier sample and uniform policy only; no 11v11 match or authority.
import test from 'node:test';
import {createCarryContactEpisodeAudit} from './carry-contact-episode-audit.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {createEngine,initializeRapier} from '../src/core.mjs';
import {createPlayerMovement,INITIAL_PLAYERS,goalkeeperPosition,planNativeThrowInClearance,planNativeRestartTakerApproach,PLAYER_MAX_SPEED_MPS} from '../src/player-movement.mjs';
import {SMALL_SIDED_LAB_SCENARIOS,smallSidedSetup,SMALL_SIDED_VARIANT_COUNT,
 keeperDuelAttackerTarget,keeperDuelGoalkeeperTarget,planCollectiveApproaches,planCollectiveSupport,planCollectiveDefense,planNativeFootballMovement,supportsNativeOpenPlay,planNativeKeeperCloseDown,planNativeKeeperHighIntercept,NATIVE_HIGH_HAND_MAX_Z,planNativeAerialContest}
 from '../src/small-sided-lab-scenarios.mjs';
import {createControlledActionLab,projectActiveLabDecisions,projectPerformedLabActions,createNativeFullFieldSession} from '../src/action-labs.mjs';
import {createCollectiveBallControlObserver,createNativeBallControlObserver,createDribbleTransitionObserver,chooseCollectiveDefensiveTouch,planNativeDefensiveIntervention,isNativeRecoveryLocked,applyNativeSlideRecovery} from '../src/isolated-dribble-touches.mjs';
import {observeNativeShotBlock,planNativeShotBlock} from '../src/defensive-intervention-selection.mjs';
import {selectUniformAutonomousContactAction,chooseRecipient,eligibleLiveKeeperSave,chooseNativeHeaderIntent,chooseNativeLoftedRecipient,chooseNativeVolleyIntent} from '../src/player-ball-uniform-autonomous-action.mjs';
import {planNativeCarryTouch,chooseNativePassInterceptionTouch,planNativeOpposedCarryMotion,directedDribbleApproachTarget} from '../src/isolated-dribble-touches.mjs';
import {planNativeKeeperDive,planNativeKeeperHighClaim,planNativeHighHandAction,planNativeKeeperChallenge,eligibleKeeperGrip,planNativeKeeperDistribution,createNativeAerialHead,planNativeAerialJump,aerialHeadHeight,AERIAL_JUMP_TICKS,planNativeAerialControl,planNativeAerialCushion,createNativeAerialControl,exclusiveNativeAerialStart,observeNativeAerialDuel} from '../src/small-sided-native-body-guard.mjs';
import {planSlidingTackle} from '../src/sliding-tackle.mjs';
import {detectFirstFullyOutBallB05} from '../src/basic-match-referee-b05.mjs';
import {createNativeFundamentalMask,nativeObservedActionAllowed,nativeLabFundamentalMask,NATIVE_FUNDAMENTALS} from '../src/native-fundamental-mask.mjs';
import {SOLO_CARRY_PHASES,advanceSoloCarryPhase,planNativeCarryPhaseImpulse,nativeLooseBallCarryIntent} from '../src/solo-carry-phases.mjs';
import {LAB_SHOT_PROFILES} from '../src/lab-shot-calibration.mjs';

if(process.env.FA_MATCH_ENGINE_DEEP_RESEARCH!==undefined)throw Error('Retired research setting; use FC_MATCH_ENGINE_DEEP_RESEARCH');

test('COL-01 both teams pursue the real ball without a shirt-number runner or inferred possession',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,other=side==='home'?'away':'home';
  const a={id:side+'-10',team:side,x:dir*26,y:-3};
  const b={id:side+'-9',team:side,x:dir*29,y:1};
  const d={id:other+'-2',team:other,x:dir*31,y:0};
  const ball={x:dir*30,y:1},velocity={x:dir,y:0};
  const plan=planCollectiveApproaches([a,b,d],ball,velocity);
  assert.deepEqual(plan,planCollectiveApproaches([d,b,a],ball,velocity));
  assert.equal(plan[b.id].kind,'approach-ball');assert.equal(plan[a.id].kind,'support-run');
  assert.ok(['press-ball','approach-ball'].includes(plan[d.id].kind));
  const moved={...a,x:dir*29.9,y:1};
  const switched=planCollectiveApproaches([moved,{...b,x:dir*25},d],ball,velocity);
  assert.equal(switched[a.id].kind,'approach-ball');assert.equal(switched[b.id].kind,'support-run');
  for(const entry of Object.values(switched)){assert.equal(entry.decisionOnly,true);assert.equal(entry.officialPossession,false);}
 }
});
test('COL-02 native control releases on pass and contest, never on intended recipient alone',()=>{
 for(const side of ['home','away']){
  const other=side==='home'?'away':'home',dir=side==='home'?1:-1;
  const a={id:side+'-10',team:side,x:dir*29.6,y:0},b={id:side+'-9',team:side,x:dir*27,y:2},d={id:other+'-2',team:other,x:dir*30.6,y:0};
  const players=[a,b,d],ids=players.map(p=>p.id),keeper=other+'-1';
  const obs=createCollectiveBallControlObserver([...ids,keeper],ids);
  const ball={position:{x:dir*30,y:0,z:0.11},velocity:{x:dir,y:0,z:0}};
  const action=(tick,playerId,kind)=>({tick,playerId,action:kind,appliedByRapier:true,actualPhysicsImpulseApplied:true});
  const step=(tick,starts=[],active=starts,act=null,bodyActive=[])=>obs.observe({tick,players,ball,starts,active,action:act,bodyActive});
  assert.equal(obs.snapshot().kind,'loose');
  assert.equal(step(1,[a.id]).kind,'loose');
  assert.equal(step(2,[a.id],[a.id],action(2,a.id,'carry')).playerId,a.id);
  const plan=planCollectiveApproaches(players,ball.position,ball.velocity,obs.snapshot());
  assert.equal(plan[a.id].kind,'carry-ball');assert.equal(plan[b.id].kind,'support-run');
  assert.equal(plan[d.id].kind,'press-ball');
  const released=step(3,[a.id],[a.id],{...action(3,a.id,'pass'),recipientId:b.id});
  assert.equal(released.kind,'loose');assert.equal(released.delivery.recipientId,b.id);
  assert.equal(step(4,[b.id]).kind,'loose');
  assert.equal(step(5,[d.id],[d.id],action(5,d.id,'carry')).playerId,d.id);
  assert.equal(step(6,[],[d.id],null,[keeper]).kind,'loose');
  assert.equal(step(7).kind,'loose');
 }
});
test('UME-05H keeper delivery requires prior confirmed grip and does not assign receiver control',()=>{
 for(const team of ['home','away']){
  const other=team==='home'?'away':'home',dir=team==='home'?1:-1;
  const k={id:team+'-1',team,role:'goalkeeper',x:-dir*48,y:0};
  const mate={id:team+'-4',team,role:'defender',x:-dir*36,y:3};
  const rival={id:other+'-7',team:other,role:'midfielder',x:-dir*44,y:0};
  const players=[k,mate,rival],ids=players.map(p=>p.id);
  const obs=createNativeBallControlObserver(ids,[mate.id,rival.id]);
  const ball={position:{x:-dir*46,y:0,z:0.11},velocity:{x:dir*2,y:0,z:0}};
  assert.ok(planNativeKeeperCloseDown(k,rival,ball.position,ball.velocity));
  assert.equal(planNativeKeeperCloseDown(k,mate,ball.position,ball.velocity),null);
  const grip={keeperId:k.id,tick:1,catchState:{active:true,confirmedTick:1}};
  const d={keeperId:k.id,team,recipientId:mate.id,kind:'pass',tick:2,confirmedGripTick:1,appliedByRapier:true,actualPhysicsImpulseApplied:true,nativeGripReleased:true};
  const state={keeperId:k.id,tick:2,distribution:d,catchState:{active:false,released:true}};
  const base={players,ball,starts:[],active:[],action:null};
  const invalid=createNativeBallControlObserver(ids,[mate.id,rival.id]);
  invalid.observe({...base,tick:1});
  assert.equal(invalid.observe({...base,tick:2,keeperStates:[state]}).delivery,null);
  assert.equal(obs.observe({...base,tick:1,keeperStates:[grip]}).keeperHold.keeperId,k.id);
  const released=obs.observe({...base,tick:2,keeperStates:[state]});
  assert.equal(released.keeperHold,null);assert.equal(released.kind,'loose');
  assert.equal(released.delivery.source,'native-keeper-grip-release');assert.equal(released.delivery.recipientId,mate.id);
  assert.equal(released.playerId,null);assert.equal(released.officialPossession,false);
  const received=obs.observe({...base,tick:3,starts:[mate.id],active:[mate.id]});
  assert.equal(received.delivery,null);assert.equal(received.kind,'loose');
 }
});
test('UME-01 identical native control lifecycle regardless of number of participants',()=>{
 assert.equal(createCollectiveBallControlObserver,createNativeBallControlObserver);
 for(const side of ['home','away']){
  const other=side==='home'?'away':'home',dir=side==='home'?1:-1;
  const a={id:side+'-10',team:side,x:dir*29.6,y:0};
  const d={id:other+'-2',team:other,x:dir*30.6,y:0};
  const teammate={id:side+'-9',team:side,x:dir*24,y:4};
  const ball={position:{x:dir*30,y:0,z:0.11},velocity:{x:dir,y:0,z:0}};
  const duel=createDribbleTransitionObserver(side);
  const pair=createNativeBallControlObserver([a.id,d.id],[a.id,d.id]);
  const group=createNativeBallControlObserver([a.id,d.id,teammate.id],[a.id,d.id,teammate.id]);
  const field=Array.from({length:22},(_,n)=>({id:(n<11?'home':'away')+'-'+(n%11+1),team:n<11?'home':'away',x:0,y:0})).map(p=>p.id===a.id?a:p.id===d.id?d:p.id===teammate.id?teammate:p);
  const full=createNativeBallControlObserver(field.map(p=>p.id),field.filter(p=>!p.id.endsWith('-1')).map(p=>p.id));
  const core=x=>({kind:x.kind,playerId:x.playerId,sourceTick:x.sourceTick,officialPossession:x.officialPossession});
  for(const [tick,contact,kind] of [[1,a.id,'carry'],[2,a.id,null],[3,d.id,'carry'],[4,d.id,'pass'],[5,a.id,null],[6,a.id,'carry']]){
   const action=kind?{tick,playerId:contact,action:kind,appliedByRapier:true,actualPhysicsImpulseApplied:true}:null;
   const sample={tick,ball,starts:[contact],active:[contact],bodyStarts:[],bodyActive:[],action};
   const x=pair.observe({...sample,players:[a,d]});
   assert.deepEqual(core(x),core(group.observe({...sample,players:[a,d,teammate]})));
   assert.deepEqual(core(x),core(full.observe({...sample,players:field})));
   assert.deepEqual(core(x),duel.observe({...sample,players:[a,d]}).ballControl);
   assert.equal(x.kind,kind==='carry'||tick===2?'controlled':'loose');
  }
  const sample={tick:7,ball,starts:[],active:[],action:null,players:[a,d],physicalChallengeReleased:true};
  assert.equal(pair.observe(sample).kind,'loose');
 }
});
test('COL-04 support opens a real passing lane and mirrors without shirt preference',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,other=side==='home'?'away':'home';
  const ball={x:dir*30,y:0};
  const player={id:side+'-9',team:side,x:dir*34,y:0};
  const opponents=[{id:other+'-2',team:other,x:dir*32,y:0},{id:other+'-1',team:other,x:dir*51,y:0}];
  const support=planCollectiveSupport({player,ball,opponents});
  assert.equal(support.safeLane,true);
  assert.ok(support.laneClearanceM>=1.9&&support.opponentGapM>=1.6);
  assert.ok(Math.abs(support.target.y)>0.1,'leave the blocked straight lane');
  assert.deepEqual(support,planCollectiveSupport({player:{...player,id:side+'-10'},ball,opponents:[...opponents].reverse()}));
  assert.equal(support.officialPossession,false);
  const boundary=planCollectiveSupport({player:{...player,y:32},ball:{...ball,y:33},opponents});
  assert.ok(Math.abs(boundary.target.y)<=33.49&&Math.abs(boundary.target.x)<=51.99);
 }
});
test('COL-05 defending team presses and covers without formation-role restriction',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,other=side==='home'?'away':'home';
  const owner={id:side+'-2',team:side,role:'defender',x:dir*30,y:0};
  const defender={id:other+'-10',team:other,role:'forward',x:dir*31.0,y:0.3};
  const cover={id:other+'-9',team:other,role:'forward',x:dir*34,y:3};
  const ball={x:dir*30.4,y:0,z:0.11},velocity={x:0.2*dir,y:0,z:0};
  const players=[owner,defender,cover],control={kind:'controlled',playerId:owner.id};
  const plan=planCollectiveApproaches(players,ball,velocity,control);
  assert.equal(plan[owner.id].kind,'carry-ball');
  assert.equal(plan[defender.id].kind,'press-ball');
  assert.equal(plan[cover.id].kind,'cover-pass');
  assert.ok(dir*(plan[defender.id].target.x-ball.x)>0);
  assert.ok(Math.hypot(plan[defender.id].target.x-plan[cover.id].target.x,plan[defender.id].target.y-plan[cover.id].target.y)>1);
  assert.equal(planCollectiveDefense({player:defender,ball,velocity,opponents:[owner],owner}).officialPossession,false);
  const touch=chooseCollectiveDefensiveTouch({player:defender,players,ballPosition:ball,ballVelocity:velocity,control,tick:5});
  assert.equal(touch?.kind,'tackle');assert.equal(touch.officialPossession,false);
  assert.equal(chooseCollectiveDefensiveTouch({player:defender,players,ballPosition:ball,ballVelocity:velocity,control:{kind:'loose'},tick:5}),null);
  const passer={...owner,x:dir*26};
  const incoming={x:dir*2,y:0,z:0};
  const recipient={id:side+'-8',team:side,x:dir*37,y:0};
  const pass={kind:'loose',delivery:{kind:'pass',team:side,playerId:passer.id,recipientId:recipient.id,tick:4}};
  const interception=chooseCollectiveDefensiveTouch({player:defender,players:[passer,recipient,defender,cover],ballPosition:ball,ballVelocity:incoming,control:pass,tick:5});
  assert.equal(interception?.kind,'interception');assert.equal(interception.officialPossession,false);
 }
});
test('UME-04 native defense uses shared eligibility and real delivery trajectories',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,other=side==='home'?'away':'home';
  const a={id:side+'-9',team:side,x:dir*30,y:0};
  const d={id:other+'-10',team:other,role:'forward',x:dir*31,y:0.3};
  const ballPosition={x:dir*30.4,y:0,z:0.11},ballVelocity={x:dir*0.2,y:0,z:0};
  const source={attacker:a,defender:d,ballPosition,ballVelocity};
  const standing=planNativeDefensiveIntervention(source);
  assert.equal(standing.decision.kind,'standing-tackle');
  assert.equal(standing.decision.physicalContactProven,false);
  assert.equal(planNativeDefensiveIntervention({...source,unavailable:true}).decision.kind,'none');
  assert.equal(planNativeDefensiveIntervention({...source,recovering:true}).decision.kind,'recover');
  assert.equal(planNativeDefensiveIntervention({...source,activeSlide:true}).decision.kind,'sliding-tackle');
  const shot={...source,attacker:{...a,x:dir*26},ballVelocity:{x:dir*10,y:0,z:0},context:'shot'};
  const block=planNativeDefensiveIntervention(shot);
  assert.equal(block.decision.kind,'block');assert.equal(block.decision.officialPossession,false);
  assert.equal(planNativeDefensiveIntervention({...shot,defender:{...d,y:8}}).decision.kind,'none');
  assert.equal(planNativeDefensiveIntervention({...shot,ballVelocity:{x:-dir*10,y:0,z:0}}).decision.kind,'none');
  assert.equal(planNativeDefensiveIntervention({...source,defender:{...d,role:'goalkeeper'}}),null);
 }
});
test('UME-04B native slide recovery is pair-scoped and needs a real impulse',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,other=side==='home'?'away':'home';
  const a={id:side+'-10',team:side,x:dir*29.6,y:0};
  const d={id:other+'-2',team:other,x:dir*30.6,y:0};
  const extra={id:side+'-9',team:side,x:dir*25,y:3};
  const players=[a,d,extra],ids=players.map(p=>p.id);
  const ball={position:{x:dir*30,y:0,z:0.11},velocity:{x:dir,y:0,z:0}};
  const observer=createNativeBallControlObserver(ids,ids);
  const action=(tick,playerId,kind,extra={})=>({tick,playerId,action:kind,appliedByRapier:true,actualPhysicsImpulseApplied:true,...extra});
  observer.observe({tick:1,players,ball,starts:[a.id],active:[a.id],action:action(1,a.id,'carry')});
  const fake=observer.observe({tick:2,players,ball,starts:[],active:[],action:action(2,d.id,'tackle',{defensiveTarget:{intervention:'sliding-tackle',opponentId:a.id}})});
  assert.deepEqual(fake.getUpUntil,{});
  const real=observer.observe({tick:3,players,ball,starts:[d.id],active:[d.id],action:action(3,d.id,'tackle',{defensiveTarget:{intervention:'sliding-tackle',opponentId:a.id}})});
  assert.equal(real.kind,'loose');assert.equal(real.playerId,null);
  assert.equal(real.getUpUntil[d.id],33);assert.equal(real.getUpUntil[a.id],39);
  assert.equal(isNativeRecoveryLocked(real,d.id,4),true);assert.equal(isNativeRecoveryLocked(real,a.id,4),true);
  assert.equal(isNativeRecoveryLocked(real,extra.id,4),false);assert.equal(isNativeRecoveryLocked(real,d.id,34),false);
  assert.deepEqual(applyNativeSlideRecovery({[extra.id]:20},{tick:3,actorId:d.id,opponentId:a.id,intervention:'sliding-tackle'}),{[extra.id]:20,[d.id]:33,[a.id]:39});
 }
});
test('UME-04C native block needs opposing contact, live shot provenance and physical velocity change',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,other=side==='home'?'away':'home';
  const shooter={id:side+'-10',team:side,x:dir*25,y:0};
  const defender={id:other+'-9',team:other,role:'forward',x:dir*30,y:0};
  const keeper={id:other+'-1',team:other,role:'goalkeeper',x:dir*50,y:0};
  const extra={id:side+'-9',team:side,x:dir*24,y:3};
  const players=[shooter,defender,keeper,extra],ids=players.map(p=>p.id);
  const before={x:dir*10,y:0,z:0},after={x:dir*2,y:3,z:0};
  const sample={tick:2,delivery:{kind:'shot',tick:1,team:side,playerId:shooter.id},players,starts:[defender.id],before,after};
  assert.equal(observeNativeShotBlock(sample).blocked,true);
  assert.equal(observeNativeShotBlock({...sample,starts:[],bodyStarts:[defender.id]}).contactSource,'native-leg-solver');
  assert.equal(observeNativeShotBlock({...sample,after:before}).blocked,false);
  for(const invalid of [{starts:[]},{starts:[shooter.id]},{starts:[keeper.id]},{starts:[defender.id,extra.id]},{delivery:{...sample.delivery,kind:'pass'}},{tick:1}])
   assert.equal(observeNativeShotBlock({...sample,...invalid}),null);
  const obs=createNativeBallControlObserver(ids,ids.filter(id=>id!==keeper.id));
  const ball={position:{x:dir*30,y:0,z:0.11},velocity:before};
  obs.observe({tick:1,players,ball,starts:[shooter.id],active:[shooter.id],action:{tick:1,playerId:shooter.id,action:'shot',appliedByRapier:true,actualPhysicsImpulseApplied:true}});
  const contact=obs.observe({tick:2,players,ball:{...ball,velocity:after},starts:[defender.id],active:[defender.id],beforeBallVelocity:before,afterSolverVelocity:after,action:null});
  assert.equal(contact.blockCount,1);assert.equal(contact.lastBlock.actorId,defender.id);
  assert.equal(contact.kind,'loose');assert.equal(contact.playerId,null);
  assert.equal(obs.observe({tick:3,players,ball,starts:[],active:[],action:null}).blockCount,1);
 }
});
test('UME-03 movement uses the same participant geometry for pair, groups and full field',()=>{
 assert.equal(planCollectiveApproaches,planNativeFootballMovement);
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,other=side==='home'?'away':'home';
  const owner={id:side+'-10',team:side,x:dir*29.6,y:0};
  const rival={id:other+'-2',team:other,x:dir*31.0,y:0.3};
  const ball={x:dir*30,y:0},velocity={x:dir*0.2,y:0};
  const control={kind:'controlled',playerId:owner.id};
  for(const n of [1,2,3,10]){
   const own=[owner,...Array.from({length:n-1},(_,j)=>({id:side+'-extra-'+j,team:side,x:dir*(20-j),y:5+j*2}))];
   const away=[rival,...Array.from({length:n-1},(_,j)=>({id:other+'-extra-'+j,team:other,x:dir*(35+j),y:-5-j*2}))];
   const players=[...own,...away];
   const plan=planNativeFootballMovement(players,ball,velocity,control);
   assert.deepEqual(plan,planNativeFootballMovement([...players].reverse(),ball,velocity,control));
   assert.equal(Object.keys(plan).length,2*n);
   assert.equal(plan[owner.id].kind,'carry-ball');
   assert.equal(plan[rival.id].kind,'press-ball');
   for(const p of own.slice(1))assert.equal(plan[p.id].kind,'support-run');
   for(const p of away.slice(1))assert.equal(plan[p.id].kind,'cover-pass');
   for(const entry of Object.values(plan))assert.ok(entry.decisionOnly&&!entry.officialPossession&&Math.abs(entry.target.x)<=51.99&&Math.abs(entry.target.y)<=33.49);
   if(n===3)for(const group of [own,away])for(let j=0;j<group.length;j++)for(let k=j+1;k<group.length;k++){
    const a=plan[group[j].id].target,b=plan[group[k].id].target;
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=1.8,'support/cover waypoints must not converge');
   }
  }
  assert.equal(planNativeFootballMovement([owner],ball,velocity,control)[owner.id].kind,'carry-ball');
 }
});
test('COL-01 opt-in guarded 2v1 advances with canonical movement',async()=>{
 let runningDutyCount=0;
 const R=await initializeRapier(rapier);
 for(const side of ['home','away']){
  const lab=createControlledActionLab(R,'overload-2v1',{shotSide:side,bodyGuardEnabled:true,collectiveApproaches:true});
  try{
   for(let k=0;k<120;k++){
    const f=lab.step();
    const decisions=f.smallSidedMovementDecisions;
    assert.equal(decisions.length,4);
    assert.equal(f.collectiveControl.tick,f.physicsTick);
    assert.equal(f.collectiveControl.officialPossession,false);
    if(f.collectiveControl.kind==='controlled')assert.ok(lab.focus.includes(f.collectiveControl.playerId));
    assert.ok(decisions.every(p=>p.originalCanonicalMover&&p.actionConfirmed===false));
    assert.ok(decisions.some(p=>p.kind==='goalkeeping'));
    for(const d of decisions){
     if(d.runningIntensity!==undefined){
      assert.ok(['slow','moderate','sprint'].includes(d.runningIntensity));
      assert.ok(['support-run','cover-pass','press-ball'].includes(d.kind));
      assert.equal(d.carryPhase,undefined);runningDutyCount++;
     }
     if(d.kind==='goalkeeping'||d.kind==='carry-ball')assert.equal(d.runningIntensity,undefined);
    }
    if(f.refereeEvidence?.lastEvent)break;
   }
  }finally{lab.dispose();}
 }
 assert.ok(runningDutyCount>0,'ordinary native off-ball movement must use reference running pace');
});
// UME-06: record observed evidence only; an unobserved outcome remains
// a coverage gap, never a successful action assigned by the fixture.
// An action is authenticated against its actual native surface, not
// a universal assumption that every redirect starts from a ground shoe.
function assertNativeReplayActionSource({tick,starts,action,body,keepers,contactEvidence,allowedFundamentals}){
 const {foot,solver}=contactEvidence;
 assert.equal(foot.tick,tick);assert.equal(solver.tick,tick);
 assert.deepEqual(starts,foot.started);
 assert.equal(nativeObservedActionAllowed(allowedFundamentals,action),true);
 assert.equal(action.appliedByRapier,true);assert.equal(action.actualPhysicsImpulseApplied,true);
 assert.equal(action.officialMatchAction,false);
 const competingHand=keepers.some(k=>k.contact||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick);
 assert.equal(competingHand,false);
 assert.equal(body.lowerLegBallContacts.length,0);
 if(action.nativeExclusiveHeadStart===true||action.nativeExclusiveAerialControlStart===true){
  assert.deepEqual(starts,[]);assert.deepEqual(foot.active,[]);
  const hit=exclusiveNativeAerialStart(body.aerial,foot.started,foot.active,competingHand||body.lowerLegBallContacts.length>0);
  assert.ok(hit);assert.equal(hit.tick,tick);assert.equal(hit.actorId,action.playerId);assert.equal(hit.team,action.team);
  assert.equal(action.actualNativeSolverContact,true);assert.equal(action.sameOriginalRapierWorld,true);
  if(action.nativeExclusiveHeadStart===true){
   assert.equal(hit.version,'me-628-native-aerial-head-v1');
   assert.deepEqual(body.headBallStarts,[action.playerId]);assert.deepEqual(body.headBallContacts,[action.playerId]);
   assert.deepEqual(body.aerialControlContacts??[],[]);
  }else{
   assert.equal(hit.version,'me-628-native-aerial-control-v1');assert.equal(hit.surface,action.surface);
   assert.deepEqual(body.aerialControlStarts,[action.playerId]);assert.deepEqual(body.aerialControlContacts,[action.playerId]);
   assert.deepEqual(body.headBallContacts??[],[]);
  }
 }else{
  assert.deepEqual(starts,[action.playerId]);assert.equal(hasExclusiveNativeShoeStart(foot,action.playerId),true);
  assert.deepEqual(body.headBallContacts??[],[]);assert.deepEqual(body.aerialControlContacts??[],[]);
  assert.ok(solver.pairs.some(p=>p.id===action.playerId&&p.beganThisTick&&p.collisionActive&&p.manifolds.some(m=>m.geometricContacts>0)));
 }
}

function nativeReplayAudit(active){
 const activeSet=new Set(active);
 let previous=null,contacts=0,controlled=0,holds=0,distributions=0,receptions=0,keeperReceptions=0,slides=0,shoulders=0,blocks=0,minSeparation=Infinity,peakSpeed=0;
 const actions={},keeperPasses=new Map();
 return {
  observe({tick,ball,players,starts,action,control,keepers,reception,body,contactEvidence,allowedFundamentals,nativeCarryContactEvents=[]}){
   assert.equal(control.tick,tick);
   assert.equal(control.officialPossession,false);
   assert.ok([...Object.values(ball.position),...Object.values(ball.velocity)].every(Number.isFinite));
   const actors=players.filter(p=>activeSet.has(p.id));
   assert.equal(actors.length,active.length);
   for(let i=0;i<actors.length;i++){
    const p=actors[i];
    assert.ok([p.x,p.y,p.vx,p.vy].every(Number.isFinite));
    peakSpeed=Math.max(peakSpeed,Math.hypot(p.vx,p.vy));
    assert.ok(Math.hypot(p.vx,p.vy)<=PLAYER_MAX_SPEED_MPS+1e-5,'canonical player speed bound');
    for(let j=i+1;j<actors.length;j++){
     const gap=Math.hypot(p.x-actors[j].x,p.y-actors[j].y);
     minSeparation=Math.min(minSeparation,gap);
     assert.ok(gap>=0.98-1e-5,'canonical player separation');
    }
   }
   assert.ok(starts.every(id=>activeSet.has(id)));contacts+=starts.length;
   if(action?.tick===tick){
    assert.ok(activeSet.has(action.playerId));
    assertNativeReplayActionSource({tick,starts,action,body,keepers,contactEvidence,allowedFundamentals});
    actions[action.action]=(actions[action.action]??0)+1;
   }
   if(control.kind==='controlled'){
    controlled++;
    assert.ok(activeSet.has(control.playerId));
    if(previous?.sourceTick!==control.sourceTick||previous?.playerId!==control.playerId){
     assert.ok(action?.action==='carry'&&action.playerId===control.playerId||nativeCarryContactEvents.some(e=>e.kind==='carry'&&e.source==='native-solver-contact'&&e.id===control.playerId&&e.tick===tick&&e.additionalImpulseApplied===false),'authenticated control source');assert.equal(control.sourceTick,tick);
    }
   }else assert.equal(control.playerId,null);
   assert.ok(keepers.every(k=>k.tick===tick&&activeSet.has(k.keeperId)&&k.officialSave===false));
   if(control.keeperHold){
    holds++;
    assert.ok(keepers.some(k=>k.keeperId===control.keeperHold.keeperId&&k.catchState?.active));
    assert.equal(control.kind,'loose');assert.equal(control.playerId,null);
   }
   const d=control.keeperDistribution;
   if(d?.tick===tick){
    distributions++;
    assert.equal(previous?.keeperHold?.keeperId,d.keeperId);
    assert.equal(previous.keeperHold.confirmedTick,d.confirmedGripTick);
    assert.equal(d.nativeGripReleased,true);assert.equal(d.actualPhysicsImpulseApplied,true);
    assert.equal(control.playerId,null);
    if(d.kind==='pass'){
     assert.ok(activeSet.has(d.recipientId));
     keeperPasses.set(tick,d);
    }
   }
   if(reception?.tick===tick){
    receptions++;
    assert.deepEqual(starts,[reception.actorId]);
    assert.equal(reception.actualPhysicsImpulseApplied,true);
    assert.equal(reception.nativeExclusiveShoeStart,true);
    assert.equal(reception.officialPossession,false);
    const source=keeperPasses.get(reception.originalPassTick);
    if(source){keeperReceptions++;assert.equal(reception.actorId,source.recipientId);assert.equal(reception.originalPassActorId,source.keeperId);}
   }
   slides+=Object.values(control.lastInterventions??{}).filter(x=>x.tick===tick&&x.intervention==='sliding-tackle').length;
   shoulders+=Object.values(control.shoulderByPlayer??{}).filter(x=>x.tick===tick&&x.successful).length;
   assert.ok(control.blockCount>=blocks);blocks=control.blockCount;
   previous=control;
  },
  report:()=>({contacts,actions,controlled,holds,distributions,receptions,keeperReceptions,slides,shoulders,blocks,minSeparation,peakSpeed})
 };
}

async function runNativeFullFieldReplay(){
 const R=await initializeRapier(rapier),id='full-field-native',results=[],failures=[];
 for(const side of ['home','away'])for(const variantIndex of [0,1,2,3]){
  const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
  assert.equal(fixture.activeIds.length,22);
  if(variantIndex>0){
   const source=smallSidedSetup(['keeper-1v1','duel-3v3','defender-1v1'][variantIndex-1],side,INITIAL_PLAYERS);
   assert.deepEqual(fixture.staged,source.staged);
   assert.equal(fixture.ball.x,source.ball.x);assert.equal(fixture.ball.y,source.ball.y);
   assert.ok(Math.abs(fixture.ball.x)>20);
  }
  const options={diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,diagnosticSmallSidedVariantIndex:variantIndex,diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true};
  assert.throws(()=>createEngine(R,fixture.ball,{...options,diagnosticCollectiveActions:false}),/Full field requires/);
  const x=createNativeFullFieldSession(R,{side,variantIndex}),y=createNativeFullFieldSession(R,{side,variantIndex}),audit=nativeReplayAudit(fixture.activeIds);
  try{
   assert.deepEqual(x.snapshot().activeIds,fixture.activeIds);
   assert.deepEqual(x.snapshot().body.selectedColliderIds,fixture.activeIds);
   assert.equal(x.snapshot().playedTicks,0);
   assert.deepEqual(x.snapshot().allowedFundamentals,['carry','pass','cross','shot','save','tackle','interception','clearance','reception','aerial-control','header','volley','standing-tackle','sliding-tackle','shoulder-challenge','block','header-shot','header-pass','header-clearance']);
   assert.deepEqual(x.snapshot().permittedAerialSurfaces,['head','chest','foot']);
   assert.deepEqual(x.snapshot().movementFundamentals,x.snapshot().allowedFundamentals);
   assert.ok(Object.isFrozen(x.snapshot().movementFundamentals));
   assert.throws(()=>x.placeRestart(),/verified ready boundary ticket/);
   let prior=x.snapshot().ball.position,pathM=0,ticks=0,boundary=null;
   // #900: retain the original replay and assertions. Observe the actual
   // shot/redirect chain and near-goal geometry without changing any input.
   const goalTrace=[],round=n=>Number.isFinite(n)?Number(n.toFixed(5)):null;
   const vector=v=>v?{x:round(v.x),y:round(v.y),z:round(v.z)}:null;
   let lastKeeperState=null,lastContactIds=null;
   // #900: observe the entire one-second post-pass window, not only
   // event transitions. All evidence is from the existing native snapshot.
   const passReleaseTrace=[];let passRelease=null,priorVelocity=x.snapshot().ball.velocity;
   const carryEpisodes=new Set(),shoeStartTicks=new Set();let solverCarries=0;
   for(let k=1;k<=600;k++){
    const a=x.step(),b=y.step();
    assert.deepEqual(a.referee,b.referee);assert.deepEqual(a.timeline,b.timeline);
    assert.equal(a.playedTicks,k);assert.equal(a.clock.originalPhysicsSourceTick,k);
    assert.equal(a.officialMatchResult,null);assert.equal(a.matchAuthority,false);
    assert.equal(a.realFull90MinutesVerified,false);
    assert.equal(a.tick,k);assert.deepEqual(a.ball,b.ball);assert.deepEqual(a.players,b.players);
    assert.deepEqual(a.starts,b.starts);assert.deepEqual(a.action,b.action);
    assert.deepEqual(a.contactEvidence,b.contactEvidence);
    assert.deepEqual(a.nativeCarryContactEvents,b.nativeCarryContactEvents);
    // F1-P: both real 22-player sessions consume the same canonical
    // recorder; session identity is independent, execution keys replay.
    const deltaA=x.canonicalActionJournalLatest(),deltaB=y.canonicalActionJournalLatest();
    const comparable=rows=>rows.map(r=>[r.occurrenceId,r.type,r.actorId,r.occurrenceTick,r.recognitionTick,r.source]);
    const journalA=deltaA.filter(r=>r.kind==='action'),journalB=deltaB.filter(r=>r.kind==='action');
    // Include non-counting causal evidence, episode lifecycle and outcomes
    // in the actual replay parity, normalizing only session-local identity.
    const normalize=rows=>rows.map(r=>JSON.stringify(r).split(r.sessionId).join('action-session'));
    assert.deepEqual(normalize(deltaA),normalize(deltaB),'whole native journal replay parity');
    assert.deepEqual(comparable(journalA),comparable(journalB));
    assert.ok(journalA.every(r=>a.activeIds.includes(r.actorId)&&r.recognitionTick===k&&r.occurrenceTick<=k));
    if(journalA.length)assert.notEqual(journalA[0].sessionId,journalB[0].sessionId);
    if(a.action?.actualPhysicsImpulseApplied===true&&['carry','pass','cross','shot','clearance','tackle','interception'].includes(a.action.action))
     assert.equal(journalA.filter(r=>r.actorId===a.action.playerId&&r.type===a.action.action.toUpperCase()&&r.occurrenceTick===k).length,1);
    for(const e of a.nativeCarryContactEvents)if(e.kind==='carry')
     assert.equal(journalA.filter(r=>r.type==='CARRY'&&r.actorId===e.id&&r.occurrenceTick===e.contactStartTick).length,1);
    for(const [actor,pair] of Object.entries(a.contactEvidence.foot.nativePairedFeet??{}))if(pair.started?.length)shoeStartTicks.add(actor+'|'+a.tick);
    for(const event of a.nativeCarryContactEvents){
     const key=event.id+'|'+event.contactStartTick;
     assert.ok(shoeStartTicks.has(key)&&!carryEpisodes.has(key),'full field event must identify one witnessed shoe episode');
     assert.equal(event.tick,a.tick);assert.equal(event.kind,'carry');assert.equal(event.additionalImpulseApplied,false);
     assert.ok(a.activeIds.includes(event.id)&&event.contactStartTick<=a.tick);
     assert.ok(event.solverImpulseEstimateNs>0||event.manifoldNormalImpulseSumNs>0);
     assert.ok(a.decisions.some(d=>d.id===event.id&&d.tick===a.tick&&d.kind==='carry-ball'));
     assert.notEqual(a.action?.actualPhysicsImpulseApplied,true);
     carryEpisodes.add(key);solverCarries++;
    }
    assert.deepEqual(a.allowedFundamentals,b.allowedFundamentals);
    assert.deepEqual(a.movementFundamentals,a.allowedFundamentals);
    assert.deepEqual(b.movementFundamentals,b.allowedFundamentals);
    assert.deepEqual(a.permittedAerialSurfaces,['head','chest','foot']);
    assert.deepEqual(a.control,b.control);assert.deepEqual(a.keepers,b.keepers);assert.deepEqual(a.reception,b.reception);
    assert.deepEqual(a.body.selectedColliderIds,fixture.activeIds);assert.equal(a.body.bodies.length,22);
    assert.equal(a.body.oneOriginalRapierWorld,true);assert.equal(a.decisions.length,22);
    assert.equal(a.decisions.filter(d=>d.kind==='goalkeeping').length,2);
    assert.deepEqual(a.keepers.map(d=>d.keeperId),['home-1','away-1']);
    assert.ok(a.keepers.filter(d=>d.catchState?.active).length<=1);
    audit.observe(a);ticks=k;
    pathM+=Math.hypot(a.ball.position.x-prior.x,a.ball.position.y-prior.y);
    boundary=detectFirstFullyOutBallB05(prior,a.ball.position);
    const keeperState=a.keepers.map(p=>({id:p.keeperId,contact:!!p.contact,held:!!p.catchState?.active}));
    const contactIds=JSON.stringify(a.contactEvidence.foot.active??[]);
    const keeperKey=JSON.stringify(keeperState);
    const actualAction=a.action?.tick===a.tick?a.action:null;
    const event=!!actualAction||a.starts.length>0||keeperKey!==lastKeeperState||contactIds!==lastContactIds||!!boundary;
    if(actualAction?.action==='pass'&&actualAction.actualPhysicsImpulseApplied===true){
     passRelease={tick:k,actor:actualAction.playerId,impulse:vector(actualAction.impulseNs),
      passTarget:actualAction.passTarget??null,
      startedFeet:a.contactEvidence.foot.nativePairedFeet?.[actualAction.playerId]?.started??[]};
    }
    if(passRelease&&k-passRelease.tick<=60){
     const actor=a.players.find(p=>p.id===passRelease.actor);
     const decision=a.decisions.find(d=>d.id===passRelease.actor);
     const pair=a.contactEvidence.foot.nativePairedFeet?.[passRelease.actor]??null;
     // Solver pairs aggregate both shoes of an actor. Do not assign an
     // aggregate impulse to a particular shoe or claim causal attribution.
     passReleaseTrace.push({tick:k,passTick:passRelease.tick,actor:passRelease.actor,
      ...(k===passRelease.tick?{strike:passRelease}:{}),
      age:k-passRelease.tick,before:vector(prior),after:vector(a.ball.position),
      priorVelocity:vector(priorVelocity),velocity:vector(a.ball.velocity),
      actorState:actor?{x:round(actor.x),y:round(actor.y),vx:round(actor.vx),vy:round(actor.vy),
       facingRad:round(actor.facingRad),blockedBy:actor.blockedBy??null}:null,
      decision:decision?{kind:decision.kind,target:vector(decision.target),
       runningIntensity:decision.runningIntensity??null}:null,
      shoe:pair,allFootTransitions:{started:a.contactEvidence.foot.started,
       ended:a.contactEvidence.foot.ended,active:a.contactEvidence.foot.active},
      solverPairs:a.contactEvidence.solver.pairs,
      action:actualAction?{actor:actualAction.playerId,kind:actualAction.action,
       actualPhysicsImpulseApplied:actualAction.actualPhysicsImpulseApplied??null,
       impulse:vector(actualAction.impulseNs)}:null,keeperState,
      control:{kind:a.control.kind,actor:a.control.playerId??null}});
    }
    priorVelocity=a.ball.velocity;
    // Every actual native action/contact transition, plus a bounded regular
    // sample and finer sampling close to the goal line. Both ends mirrored.
    if(event||k%30===0||Math.abs(a.ball.position.x)>49&&k%5===0){
     const nearest=a.players.toSorted((p,q)=>Math.hypot(p.x-a.ball.position.x,p.y-a.ball.position.y)-
      Math.hypot(q.x-a.ball.position.x,q.y-a.ball.position.y)).slice(0,4);
     const actorIds=new Set([...nearest.map(p=>p.id),...a.keepers.map(p=>p.keeperId),...a.starts,
      ...(actualAction?[actualAction.playerId]:[])]);
     goalTrace.push({tick:k,prior:vector(prior),ball:vector(a.ball.position),velocity:vector(a.ball.velocity),
      action:actualAction?{actor:actualAction.playerId,kind:actualAction.action,team:actualAction.team,
       targetSelection:actualAction.targetSelection??null,aimY:actualAction.aimY??null,
       impulse:vector(actualAction.appliedImpulseNs)}:null,
      starts:a.starts,active:a.contactEvidence.foot.active??[],keeperState,
      control:{kind:a.control.kind,actor:a.control.playerId??null},boundary:boundary?{edge:boundary.edge,goal:boundary.goal,position:vector(boundary.position)}:null,
      actors:a.players.filter(p=>actorIds.has(p.id)).map(p=>{const d=a.decisions.find(q=>q.id===p.id);return {
       id:p.id,x:round(p.x),y:round(p.y),vx:round(p.vx),vy:round(p.vy),kind:d?.kind??null,
       intensity:d?.runningIntensity??null,target:vector(d?.target),blockedBy:p.blockedBy??null};})});
    }
    lastKeeperState=keeperKey;lastContactIds=contactIds;
    prior=a.ball.position;
    // Do not simulate an invented restart or a live action after dead ball.
    if(boundary){
     assert.equal(boundary.fullBallCrossed,true);
     assert.equal(a.referee.lastEvent.kind,boundary.edge);
     assert.equal(a.referee.lastEvent.tick,k);
     assert.equal(a.timeline.outstandingDeadBall,true);
     assert.equal(a.phase,'dead-ball-awaiting-native-restart');
     assert.deepEqual(a.pendingRestart,a.referee.lastEvent.restart);
     assert.equal(a.provisionalScore.home+a.provisionalScore.away,boundary.goal?1:0);
     assert.throws(()=>x.step(),/paused pending authenticated restart/);
     assert.equal(x.snapshot(),a);
     if(a.pendingRestart.ready){
      const placed=x.placeRestart(),replayed=y.placeRestart();
      assert.deepEqual(placed,replayed);
      assert.equal(placed.tick,k);assert.equal(placed.playedTicks,k);
      assert.equal(placed.phase,'dead-ball-placed-awaiting-native-take');
      assert.equal(placed.referee.restartApplied,true);
      assert.equal(placed.timeline.outstandingDeadBall,false);
      assert.equal(placed.timeline.nativeRestartAwaitingTake,true);
      assert.equal(placed.timeline.lastPhysicalRestart.originalRapierBallRepositioned,true);
      assert.equal(placed.physicalRestart.sameOriginalRapierWorld,true);
      assert.equal(placed.physicalRestart.realShoeContact,false);
      assert.equal(placed.physicalRestart.playerTeleports,false);
      assert.deepEqual(placed.players,a.players);
      for(const axis of ['x','y','z'])assert.ok(Math.abs(placed.ball.position[axis]-a.pendingRestart.spot[axis])<1e-5);
      assert.equal(Math.hypot(...Object.values(placed.ball.velocity)),0,'placed ball is exactly stationary (including IEEE signed zero)');
      assert.equal(placed.control.kind,'loose');assert.equal(placed.control.playerId,null);
      assert.equal(placed.control.delivery,null);assert.equal(placed.control.keeperHold,null);
      assert.deepEqual(placed.allowedFundamentals,a.allowedFundamentals);
      assert.deepEqual(placed.movementFundamentals,placed.allowedFundamentals);
      assert.ok(placed.keepers.every(p=>!p.catchState?.active));
      assert.equal(placed.action,null);assert.equal(placed.reception,null);assert.equal(placed.contactEvidence,null);assert.deepEqual(placed.nativeCarryContactEvents,[]);
      assert.throws(()=>x.placeRestart(),/verified ready boundary ticket/);
      assert.throws(()=>x.step(),/paused pending authenticated restart/);
      assert.equal(x.snapshot(),placed);
      {
       const throwIn=placed.physicalRestart.kind==='throw-in';
       let taken=null,sawGrip=false;
       for(let n=1;n<=1800;n++){
        const u=x.advanceRestart(),v=y.advanceRestart();
        assert.deepEqual(u,v);
        assert.equal(u.tick,k+n);assert.equal(u.playedTicks,k);
        assert.equal(u.clock.pausedPhysicsTicks,n);
        assert.equal(u.timeline.nativeRestartAwaitingTake,u.restartTake?.tick!==u.tick);
        assert.equal(u.action,null);
        assert.deepEqual(u.movementFundamentals,u.allowedFundamentals);
        if(u.restartTake?.tick===u.tick){taken=u;break;}
        assert.equal(u.phase,'dead-ball-placed-awaiting-native-take');
        if(throwIn&&u.throwHands?.active)sawGrip=true;
        else assert.equal(Math.hypot(...Object.values(u.ball.velocity)),0,'unheld dead ball is exactly stationary');
       }
       if(!taken){
        const f=x.snapshot(),p=f.players.find(p=>p.id===placed.physicalRestart.takerId);
        process.stdout.write('ME_628_UME06_RESTART_STALLED '+JSON.stringify({side,variantIndex,kind:placed.physicalRestart.kind,
         tick:f.tick,playedTicks:f.playedTicks,spot:placed.physicalRestart.spot,taker:p,ball:f.ball,starts:f.starts,throwHands:f.throwHands})+'\n');
       }
       assert.ok(taken,'the original restart taker must complete an authenticated physical take');
       assert.equal(taken.phase,'first-half');
       assert.equal(taken.restartTake.actorId,placed.physicalRestart.takerId);
       if(throwIn){
        assert.ok(sawGrip);assert.deepEqual(taken.starts,[]);
        assert.equal(taken.restartTake.nativeTwoHandSolverContact,true);
        assert.equal(taken.restartTake.nativeGripReleased,true);
        assert.equal(taken.restartTake.originalNativeShoeStart,false);
        assert.equal(taken.restartTake.legalThrowConfirmed,false);
        assert.ok(taken.restartTake.origin.z>=1.65);
        assert.equal(taken.referee.lastVerifiedTouch.nativeHandRelease,true);
       }else{
        assert.deepEqual(taken.starts,[taken.restartTake.actorId]);
        assert.equal(taken.restartTake.currentRapierContactManifold,true);
        assert.equal(hasExclusiveNativeShoeStart(taken.contactEvidence.foot,taken.restartTake.actorId),true);
        assert.equal(taken.contactEvidence.solver.tick,taken.tick);
        assert.ok(taken.contactEvidence.solver.pairs.some(p=>p.id===taken.restartTake.actorId&&p.beganThisTick&&p.collisionActive&&p.manifolds.some(m=>m.geometricContacts>0)));
       }
       assert.equal(taken.restartTake.physicalImpulseApplied,true);
       assert.equal(taken.timeline.lastPhysicalSetPiece.tick,taken.tick);
       assert.equal(taken.officialMatchResult,null);
       assert.throws(()=>x.advanceRestart(),/Native restart requires/);
       const resumed=x.step();assert.deepEqual(resumed,y.step());
       assert.equal(resumed.playedTicks,k+1);assert.equal(resumed.tick,taken.tick+1);
       process.stdout.write('ME_628_UME06_RESTART_TAKE '+JSON.stringify({side,variantIndex,kind:taken.restartTake.type,approachTicks:taken.tick-k,actorId:taken.restartTake.actorId})+'\n');
      }
      process.stdout.write('ME_628_UME06_RESTART_PLACEMENT '+JSON.stringify({side,variantIndex,tick:k,kind:placed.physicalRestart.kind,team:placed.physicalRestart.assignedTeam,clock:placed.clock.label})+'\n');
     }else{
      assert.throws(()=>x.placeRestart(),/verified ready boundary ticket/);
      assert.throws(()=>x.advanceRestart(),/Native restart requires/);
      assert.equal(a.timeline.nativeRestartAwaitingTake,false);
      assert.equal(x.snapshot(),a);
     }
     break;
    }
    assert.equal(a.phase,'first-half');assert.equal(a.pendingRestart,null);
    assert.equal(a.timeline.outstandingDeadBall,false);
   }
   const report=audit.report();
   assert.ok(report.contacts>0);assert.ok(Object.values(report.actions).some(n=>n>0));
   const result={side,variantIndex,players:22,ticks,pathM,boundary:boundary?.edge??null,deterministic:true,solverCarries,...report};
   results.push(result);
   process.stdout.write('ME_628_UME06_FULL '+JSON.stringify(result)+'\n');
   for(let n=0;n<goalTrace.length;n+=6)
    console.log('ME_900_GOAL_CHAIN '+JSON.stringify({side,variantIndex,samples:goalTrace.slice(n,n+6)}));
   for(let n=0;n<passReleaseTrace.length;n+=6)
    console.log('ME_900_PASS_RELEASE '+JSON.stringify({side,variantIndex,samples:passReleaseTrace.slice(n,n+6)}));
  }catch(error){
   failures.push(new Error('UME-06 full field '+side+' variant '+variantIndex+' failed: '+error.message,{cause:error}));
   process.stdout.write('ME_628_UME06_CASE_FAIL '+JSON.stringify({side,variantIndex,message:error.message,stack:error.stack})+'\n');
  }finally{x.dispose();y.dispose();}
 }
 if(failures.length)throw new AggregateError(failures,'Independent native full-field cases failed: '+failures.map(e=>e.message).join('; '));
 assert.equal(results.length,8);
 assert.ok(results.some(r=>r.boundary==='touchline'),'must independently observe a real touchline exit');
 return results;
}
let nativeFullFieldReplayPromise;
const nativeFullFieldReplay=()=>nativeFullFieldReplayPromise??=runNativeFullFieldReplay();
test('UME-06A/B full field native 22-player deterministic replay from midfield and final-third geometries',{timeout:180000},async()=>{
 const results=await nativeFullFieldReplay();
 // Autonomous score is evidence, not a required outcome. Real goal geometry,
 // scoring and restarts are verified by the retained replay and B05 tests.
 console.log('ME_628_UME06_OUTCOMES '+JSON.stringify({cases:results.length,goals:results.filter(r=>r.boundary==='goal').length}));
});
// #962 ME02-A1: use the already observed symmetric native variant 3
// exit (tick 538 on both sides), not a manufactured out-of-play frame.
test('ME02-A1 boundary on the last first-half live tick retains original restart before period placement',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const side of ['home','away']){
  const session=createNativeFullFieldSession(R,{side,variantIndex:3,researchHalfTicks:538});
  try{
   for(let n=1;n<538;n++){
    const f=session.step();assert.equal(f.playedTicks,n);assert.equal(f.phase,'first-half');
   }
   const out=session.step();
   assert.equal(out.playedTicks,538);assert.equal(out.tick,538);
   assert.equal(out.phase,'dead-ball-awaiting-native-restart');
   assert.equal(out.pendingRestart.type,'throw-in');assert.equal(out.pendingRestart.ready,true);
   assert.equal(out.timeline.outstandingDeadBall,true);
   assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
   assert.throws(()=>session.step(),/paused pending authenticated restart/);
   const placed=session.placeRestart();
   assert.equal(placed.timeline.nativeRestartAwaitingTake,true);
   assert.equal(placed.playedTicks,538);assert.equal(placed.tick,538);
   assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
   assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
   let taken=null;
   for(let n=1;n<=1800;n++){
    const f=session.advanceRestart();
    assert.equal(f.playedTicks,538);assert.equal(f.tick,538+n);
    assert.equal(f.clock.pausedPhysicsTicks,n);
    if(f.restartTake?.tick===f.tick){taken=f;break;}
    assert.equal(f.timeline.nativeRestartAwaitingTake,true);
    assert.equal(f.phase,'dead-ball-placed-awaiting-native-take');
   }
   assert.ok(taken,'actual native two-hand take must precede half-time placement');
   assert.equal(taken.restartTake.nativeTwoHandSolverContact,true);
   assert.equal(taken.timeline.lastPhysicalSetPiece,taken.restartTake);
   assert.equal(taken.timeline.nativeRestartAwaitingTake,false);
   assert.equal(taken.phase,'half-time-awaiting-native-restart');
   assert.throws(()=>session.step(),/paused pending authenticated restart/);
   assert.throws(()=>session.advanceRestart(),/Native restart requires/);
   const half=session.placeSecondHalf();
   assert.equal(half.tick,taken.tick);assert.equal(half.playedTicks,538);
   assert.equal(half.timeline.nativeHalfAwaitingTake,true);
   assert.equal(half.physicalRestart.periodRestart,'second-half');
   assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
   assert.equal(half.officialMatchResult,null);
   console.log('ME02_A1_PERIOD_BOUNDARY '+JSON.stringify({side,eventTick:out.tick,takeTick:taken.tick,playedTicks:half.playedTicks,pausedTicks:half.clock.pausedPhysicsTicks}));
  }finally{session.dispose();}
 }
});
// P7: observe the longer second half without manufacturing a final-tick
// crossing. If a real ready boundary occurs, use its original ticket only.
test('ME02-A1 P7 native second-half boundary observation and bounded terminal hold',{timeout:180000},async()=>{
 const R=await initializeRapier(rapier),reports=[];
 for(const side of ['home','away']){
  const halfTicks=538,session=createNativeFullFieldSession(R,{side,variantIndex:3,researchHalfTicks:halfTicks});
  const boundaries=[],takes=[];
  let paused=0,stop=null,halfTake=null,terminalCrossing=null;
  function gateHeld(f){
   assert.throws(()=>session.step(),/paused pending authenticated restart|full-time/);
   assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
   assert.equal(session.snapshot(),f);
  }
  function advancePlaced(placed,budget){
   assert.equal(placed.phase,'dead-ball-placed-awaiting-native-take');
   gateHeld(placed);
   assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
   for(let n=1;n<=budget;n++){
    const before=session.snapshot(),f=session.advanceRestart();paused++;
    assert.equal(f.tick,before.tick+1);
    assert.equal(f.playedTicks,placed.playedTicks);
    assert.equal(f.clock.pausedPhysicsTicks,paused);
    assert.equal(f.timeline.tick,f.tick);
    assert.equal(f.officialMatchResult,null);
    if(f.restartTake?.tick===f.tick){
     const t=f.restartTake;
     assert.equal(t.sameOriginalRapierWorld,true);
     assert.equal(t.physicalImpulseApplied,true);
     assert.equal(t.actorId,placed.physicalRestart.takerId);
     assert.equal(t.team,placed.physicalRestart.assignedTeam);
     assert.equal(t.type,placed.physicalRestart.kind);
     if(t.type==='throw-in'){
      assert.equal(t.nativeTwoHandSolverContact,true);
      assert.equal(t.nativeGripReleased,true);
     }else{
      assert.equal(hasExclusiveNativeShoeStart(f.contactEvidence.foot,t.actorId),true);
      assert.ok(f.contactEvidence.solver.pairs.some(q=>q.id===t.actorId&&q.beganThisTick&&q.collisionActive&&q.manifolds.some(m=>m.geometricContacts>0)));
     }
     assert.throws(()=>session.advanceRestart(),/Native restart requires/);
     return f;
    }
    assert.equal(f.phase,'dead-ball-placed-awaiting-native-take');
    assert.equal(f.timeline.nativeHalfAwaitingTake||f.timeline.nativeRestartAwaitingTake,true);
   }
   gateHeld(session.snapshot());
   return null;
  }
  try{
   for(let n=1;n<=halfTicks;n++){
    const f=session.step();assert.equal(f.playedTicks,n);
    if(n<halfTicks)assert.equal(f.phase,'first-half');
   }
   const first=session.snapshot(),e=first.referee.lastEvent;
   assert.equal(first.phase,'dead-ball-awaiting-native-restart');
   assert.equal(e.tick,halfTicks);
   assert.equal(e.restart.type,'throw-in');
   assert.equal(e.restart.ready,true);
   gateHeld(first);
   const firstTake=advancePlaced(session.placeRestart(),1800);
   assert.ok(firstTake,'previously measured first-half throw must remain live');
   assert.equal(firstTake.restartTake.sourceEventTick,e.tick);
   assert.equal(firstTake.phase,'half-time-awaiting-native-restart');
   const half=session.placeSecondHalf();
   assert.equal(half.playedTicks,halfTicks);
   assert.equal(half.attackPolarity,-1);
   assert.equal(half.timeline.nativeHalfAwaitingTake,true);
   halfTake=advancePlaced(half,3600);
   if(!halfTake){stop='half-take-budget';}
   else{
    assert.equal(halfTake.phase,'second-half');
    assert.equal(halfTake.restartTake.periodRestart,'second-half');
    assert.equal(halfTake.directionSwitchVerified,true);
    assert.equal(halfTake.timeline.nativeHalfTake.tick,halfTake.tick);
    while(session.snapshot().playedTicks<2*halfTicks){
     const before=session.snapshot(),f=session.step();
     assert.equal(f.tick,before.tick+1);
     assert.equal(f.playedTicks,before.playedTicks+1);
     assert.equal(f.clock.pausedPhysicsTicks,paused);
     assert.equal(f.timeline.tick,f.tick);
     assert.equal(f.attackPolarity,-1);
     assert.equal(f.officialMatchResult,null);
     const event=f.referee.lastEvent?.tick===f.tick?f.referee.lastEvent:null;
     if(event){
      const cross=detectFirstFullyOutBallB05(before.ball.position,f.ball.position);
      assert.ok(cross?.fullBallCrossed);
      assert.equal(cross.edge,event.kind);
      assert.equal(f.timeline.lastNativeBoundaryEvent,event);
      assert.equal(f.timeline.outstandingDeadBall,true);
      boundaries.push({tick:event.tick,playedTicks:f.playedTicks,kind:event.kind,restart:event.restart.type,team:event.restart.team,ready:event.restart.ready});
     }
     if(f.playedTicks===2*halfTicks){
      assert.equal(f.phase,'full-time');
      assert.equal(f.timeline.fullTimeVerified,true);
      assert.equal(f.timeline.nativeFullTime.tick,f.tick);
      assert.equal(f.timeline.nativeFullTime.playedTicks,f.playedTicks);
      assert.equal(f.timeline.nativeFullTime.boundaryPendingAtPeriodEnd,!!event);
      assert.equal(f.pendingRestart,null);
      assert.equal(f.timeline.nativeRestartAwaitingTake,false);
      assert.equal(f.timeline.nativeHalfAwaitingTake,false);
      assert.equal(f.boundedTwoPeriodsVerified,true);
      assert.equal(f.realFull90MinutesVerified,false);
      if(event){
       assert.equal(f.timeline.lastNativeBoundaryEvent,event);
       assert.equal(f.timeline.outstandingDeadBall,true);
       assert.ok(!f.timeline.matchEvents.some(x=>x.type==='restart-placement'&&x.tick===event.tick));
       terminalCrossing=boundaries.at(-1);
      }
      gateHeld(f);
      assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
      assert.throws(()=>session.advanceRestart(),/Native restart requires/);
      assert.equal(session.snapshot(),f);
      stop=event?'terminal-crossing':'terminal-no-crossing';
      break;
     }
     if(!event){assert.equal(f.phase,'second-half');continue;}
     assert.equal(f.phase,'dead-ball-awaiting-native-restart');
     gateHeld(f);
     if(!event.restart.ready){
      assert.equal(event.lastVerifiedTouch,null);
      assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
      assert.throws(()=>session.advanceRestart(),/Native restart requires/);
      assert.equal(session.snapshot(),f);
      stop='unresolved-owner';break;
     }
     const placed=session.placeRestart();
     assert.equal(placed.physicalRestart.sourceEventTick,event.tick);
     assert.equal(placed.playedTicks,f.playedTicks);
     assert.equal(placed.tick,f.tick);
     const taken=advancePlaced(placed,1800);
     if(!taken){stop='take-budget';break;}
     assert.equal(taken.restartTake.sourceEventTick,event.tick);
     assert.equal(taken.timeline.lastPhysicalSetPiece,taken.restartTake);
     assert.equal(taken.phase,'second-half');
     takes.push({sourceEventTick:event.tick,takeTick:taken.tick,kind:taken.restartTake.type,team:taken.restartTake.team});
    }
   }
   const end=session.snapshot();
   assert.ok(stop);
   assert.equal(end.tick-end.playedTicks,paused);
   assert.ok(end.timeline.matchEvents.every((x,i,a)=>i===0||x.tick>=a[i-1].tick));
   const report={side,stop,halfTicks,halfTakeTick:halfTake?.tick??null,playedTicks:end.playedTicks,physicsTicks:end.tick,pausedTicks:paused,boundaries,takes,terminalCrossing};
   reports.push(report);
   console.log('ME02_A1_P7_TERMINAL '+JSON.stringify(report));
  }finally{session.dispose();}
 }
 assert.equal(reports.length,2);
 console.log('ME02_A1_P7_SUMMARY '+JSON.stringify({cases:reports.length,
  completed:reports.filter(r=>r.stop.startsWith('terminal-')).length,
  finalTickCrossings:reports.filter(r=>r.stop==='terminal-crossing').length,
  unresolved:reports.filter(r=>r.stop==='unresolved-owner').length,
  blocked:reports.filter(r=>r.stop.endsWith('budget')).length}));
});
// P8: exercise the direct diagnostic core API, not merely the session
// facade. Reuse measured P7 HOME geometry; no fabricated boundary ticket.
test('ME02-A1 P8 direct native core closes restart placement at bounded full-time',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),side='home',variantIndex=3,halfTicks=538,id='full-field-native';
 const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
 const engine=createEngine(R,fixture.ball,{
  diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,diagnosticSmallSidedVariantIndex:variantIndex,
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,
  diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,diagnosticNativeHalfTicks:halfTicks
 });
 try{
  const mover=createPlayerMovement({researchSmallSidedSituation:id,researchSmallSidedSide:side,
   researchSmallSidedVariantIndex:variantIndex,researchSmallSidedBodyFeedback:true,researchCollectiveApproaches:true,
   researchNativeFundamentals:engine.nativeFundamentalsSnapshot()});
  const events=[];
  function step(placement=null){
   const before=engine.snapshot(),played=engine.nativePlayedTicksSnapshot();
   let frame=mover.step(before.ball.position,null,null,before.ball.velocity,null,false,false,null,null,null,
    engine.collectiveControlSnapshot(),placement,engine.nativeAttackPolaritySnapshot());
   const f=engine.step(frame,placement);
   mover.reconcileSmallSidedNativeBodyResponse(engine.smallSidedBodyGuardSnapshot());
   frame=mover.snapshot();engine.acknowledgeSmallSidedBodyFeedback(frame);
   assert.equal(f.tick,before.tick+1);
   assert.equal(engine.nativePlayedTicksSnapshot(),played+(placement?0:1));
   return f;
  }
  function take(placement,budget){
   for(let n=0;n<budget;n++){
    const f=step(placement),t=engine.nativeRestartTakeSnapshot();
    if(t?.tick===f.tick){
     assert.equal(t.actorId,placement.takerId);
     assert.equal(t.team,placement.assignedTeam);
     assert.equal(t.sameOriginalRapierWorld,true);
     assert.equal(t.physicalImpulseApplied,true);
     return t;
    }
   }
   assert.fail('measured native restart take not reproduced');
  }
  function boundary(before,f){
   const e=engine.nativeMatchRefereeSnapshot().lastEvent;
   if(e?.tick!==f.tick)return null;
   assert.ok(detectFirstFullyOutBallB05(before.ball.position,f.ball.position)?.fullBallCrossed);
   events.push(e);return e;
  }
  for(let n=1;n<=halfTicks;n++){
   const before=engine.snapshot(),f=step(),e=boundary(before,f);
   if(n<halfTicks)assert.equal(e,null);
   else{
    assert.equal(e?.restart.type,'throw-in');
    assert.equal(e.restart.ready,true);
    const t=take(engine.applyBasicRestartAtBoundary(e),1800);
    assert.equal(t.sourceEventTick,e.tick);
    assert.equal(t.nativeTwoHandSolverContact,true);
   }
  }
  const half=engine.placeNativeSecondHalf(),kick=take(half,3600);
  assert.equal(kick.periodRestart,'second-half');
  assert.equal(engine.nativeAttackPolaritySnapshot(),-1);
  while(engine.nativePlayedTicksSnapshot()<2*halfTicks){
   const before=engine.snapshot(),f=step(),e=boundary(before,f);
   if(e&&engine.nativePlayedTicksSnapshot()<2*halfTicks){
    assert.equal(e.restart.ready,true,'measured P7 HOME ready ticket');
    const t=take(engine.applyBasicRestartAtBoundary(e),1800);
    assert.equal(t.sourceEventTick,e.tick);
   }
  }
  assert.ok(events.length>=2,'measured P7 HOME first- and second-half exits retained');
  const end=engine.snapshot(),ref=engine.nativeMatchRefereeSnapshot(),takeBefore=engine.nativeRestartTakeSnapshot();
  assert.equal(engine.nativePlayedTicksSnapshot(),1076);
  assert.throws(()=>engine.step(mover.snapshot()),/Native regulation live gate closed/);
  assert.throws(()=>engine.placeNativeSecondHalf(),/exact completed first half/);
  for(const ticket of [null,...events]){
   assert.throws(()=>engine.applyBasicRestartAtBoundary(ticket),/Native regulation restart placement closed at full-time/);
   assert.deepEqual(engine.snapshot(),end);
   assert.deepEqual(engine.nativeMatchRefereeSnapshot(),ref);
   assert.equal(engine.nativeRestartTakeSnapshot(),takeBefore);
   assert.equal(engine.nativePlayedTicksSnapshot(),1076);
  }
  console.log('ME02_A1_P8_CORE_TERMINAL '+JSON.stringify({playedTicks:1076,physicsTicks:end.tick,
   genuineTickets:events.map(e=>({tick:e.tick,type:e.restart.type,team:e.restart.team})),
   finalTickCrossing:ref.lastEvent?.tick===end.tick,terminalRejections:events.length+1}));
 }finally{engine.dispose();}
});
// #962 ME02-A1: fixed bounded observation, not a match-outcome oracle.
// Reuse four baseline cases with verified first native takes; continue in
// the SAME session after those takes. P3 measured V2 two-take chains and
// P5 measured V3 two-take chains with genuine same-actor touch recovery.
// Preserve those measured positive fixtures, not arbitrary future exits.
test('ME02-A1 consecutive native restart observation keeps clocks and ticket provenance',{timeout:180000},async()=>{
 const R=await initializeRapier(rapier);
 const reports=[];
 for(const side of ['home','away'])for(const variantIndex of [2,3]){
  const session=createNativeFullFieldSession(R,{side,variantIndex,researchHalfTicks:1801});
  const chain=[],touchTransitions=[];
  function recordTouchTransition(before,after){
   if(before.referee.lastVerifiedTouch===after.referee.lastVerifiedTouch)return;
   const foot=after.contactEvidence?.foot;
   touchTransitions.push({tick:after.tick,phase:after.phase,
    previous:before.referee.lastVerifiedTouch??null,current:after.referee.lastVerifiedTouch??null,
    footStarts:foot?.started??[],footActive:foot?.active??[],
    bodyStarts:after.body?.lowerLegBallStarts??[],bodyActive:after.body?.lowerLegBallContacts??[],
    aerial:(after.body?.aerial??[]).filter(x=>x.contact||x.contactStarted).map(x=>({actorId:x.actorId,surface:x.surface??null,contact:x.contact,contactStarted:x.contactStarted})),
    keepers:after.keepers.map(k=>({keeperId:k.keeperId,contact:k.contact??false,contactStarted:k.contactStarted??false,held:k.catchState?.active??false})),
    ball:after.ball.position});
  }
  let paused=0,stop='live-budget',previousEventTick=0,blocked=null;
  try{
   while(session.snapshot().playedTicks<1800&&chain.length<2){
    const previous=session.snapshot(),f=session.step();
    recordTouchTransition(previous,f);
    assert.equal(f.tick,previous.tick+1);
    assert.equal(f.playedTicks,previous.playedTicks+1);
    assert.equal(f.clock.pausedPhysicsTicks,paused);
    assert.equal(f.timeline.tick,f.tick);
    assert.equal(f.officialMatchResult,null);
    assert.equal(f.timeline.nativeRestartAwaitingTake,false);
    if(f.phase==='first-half')continue;
    assert.equal(f.phase,'dead-ball-awaiting-native-restart');
    const event=f.referee.lastEvent;
    assert.equal(event.tick,f.tick);
    assert.ok(event.tick>previousEventTick);
    previousEventTick=event.tick;
    const crossing=detectFirstFullyOutBallB05(previous.ball.position,f.ball.position);
    assert.ok(crossing?.fullBallCrossed);
    assert.equal(crossing.edge,event.kind);
    assert.equal(f.timeline.lastNativeBoundaryEvent,event);
    assert.equal(f.timeline.outstandingDeadBall,true);
    if(variantIndex===3&&chain.length===1){
     const verified=event.lastVerifiedTouch;
     assert.ok(verified?.nativeSameActorMultiSurfaceContact,'P5 recovered native identity required: '+side);
     assert.deepEqual(verified.nativeContactSurfaces,['aerial-chest','lower-leg']);
     assert.deepEqual(verified.nativeContactStarts,['aerial-chest']);
     assert.equal(verified.nativeExclusiveShoeStart,undefined);
     assert.equal(verified.nativeAerialControlContact,undefined);
     const source=touchTransitions.find(t=>t.tick===verified.tick&&t.current===verified);
     assert.ok(source,'boundary must retain original verified native source');
     assert.ok(source.tick>chain[0].takeTick&&source.tick<event.tick);
     assert.deepEqual(source.bodyActive,[verified.playerId]);
     assert.ok(source.aerial.some(a=>a.actorId===verified.playerId&&a.surface==='chest'&&a.contact&&a.contactStarted));
     assert.equal(source.footActive.length,0);
     assert.ok(source.keepers.every(k=>!k.contact&&!k.contactStarted&&!k.held));
     const contested=touchTransitions.filter(t=>t.tick>chain[0].takeTick&&t.tick<source.tick&&
      new Set(t.aerial.filter(a=>a.contactStarted).map(a=>a.actorId.split('-')[0])).size>1);
     assert.ok(contested.length>0,'measured opposing starts must precede recovery');
     assert.ok(contested.every(t=>t.current===null),'opposing actors must never receive arbitrary attribution');
     assert.equal(verified.team,'away');
     assert.equal(event.restart.type,'throw-in');
     assert.equal(event.restart.team,'home');
     assert.equal(event.restart.ready,true);
     console.log('ME02_A1_P6_RECOVERY '+JSON.stringify({side,conflictTicks:contested.map(t=>t.tick),
      sourceTick:source.tick,playerId:verified.playerId,team:verified.team,eventTick:event.tick,assignedTeam:event.restart.team}));
    }
    assert.throws(()=>session.step(),/paused pending authenticated restart/);
    assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
    assert.equal(session.snapshot(),f);
    if(!f.pendingRestart?.ready){
     assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
     assert.throws(()=>session.advanceRestart(),/Native restart requires/);
     assert.equal(session.snapshot(),f);
     assert.equal(event.lastVerifiedTouch,null);
     assert.equal(event.restart.team,null);
     assert.equal(f.timeline.nativeRestartAwaitingTake,false);
     blocked={eventTick:event.tick,kind:event.restart.type,team:event.restart.team,
      ball:f.ball.position,priorTouch:previous.referee.lastVerifiedTouch??null};
     stop='unresolved-owner';break;
    }
    const placed=session.placeRestart(),ticket=placed.physicalRestart;
    recordTouchTransition(f,placed);
    assert.equal(ticket.sourceEventTick,event.tick);
    assert.equal(ticket.sameOriginalRapierWorld,true);
    assert.equal(ticket.playerTeleports,false);
    assert.equal(placed.tick,f.tick);
    assert.equal(placed.playedTicks,f.playedTicks);
    assert.equal(placed.timeline.nativeRestartAwaitingTake,true);
    assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
    assert.throws(()=>session.step(),/paused pending authenticated restart/);
    let taken=null;
    for(let n=1;n<=1800;n++){
     const before=session.snapshot(),x=session.advanceRestart();paused++;
     recordTouchTransition(before,x);
     assert.equal(x.tick,placed.tick+n);
     assert.equal(x.playedTicks,placed.playedTicks);
     assert.equal(x.clock.pausedPhysicsTicks,paused);
     assert.equal(x.timeline.tick,x.tick);
     assert.equal(x.timeline.lastNativeBoundaryEvent,event);
     if(x.restartTake?.tick===x.tick){taken=x;break;}
     assert.equal(x.phase,'dead-ball-placed-awaiting-native-take');
     assert.equal(x.timeline.nativeRestartAwaitingTake,true);
    }
    if(!taken){
     const x=session.snapshot();
     assert.throws(()=>session.step(),/paused pending authenticated restart/);
     assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
     assert.equal(session.snapshot(),x);
     blocked={eventTick:event.tick,kind:ticket.kind,team:ticket.assignedTeam,
      takerId:ticket.takerId,approachTicks:x.tick-ticket.tick,ball:x.ball.position,
      taker:x.players.find(p=>p.id===ticket.takerId),throwHands:x.throwHands};
     stop='take-budget';break;
    }
    const take=taken.restartTake;
    assert.equal(take.sourceEventTick,event.tick);
    assert.equal(take.actorId,ticket.takerId);
    assert.equal(take.team,ticket.assignedTeam);
    assert.equal(take.type,ticket.kind);
    assert.equal(take.sameOriginalRapierWorld,true);
    assert.equal(take.physicalImpulseApplied,true);
    assert.equal(taken.timeline.lastPhysicalSetPiece,take);
    assert.equal(taken.timeline.nativeRestartAwaitingTake,false);
    assert.equal(taken.phase,'first-half');
    if(take.type==='throw-in'){
     assert.equal(take.nativeTwoHandSolverContact,true);
     assert.equal(take.nativeGripReleased,true);
     assert.equal(take.legalThrowConfirmed,false);
    }else{
     assert.equal(hasExclusiveNativeShoeStart(taken.contactEvidence.foot,take.actorId),true);
     assert.ok(taken.contactEvidence.solver.pairs.some(p=>p.id===take.actorId&&p.beganThisTick&&p.collisionActive&&p.manifolds.some(m=>m.geometricContacts>0)));
    }
    assert.throws(()=>session.advanceRestart(),/Native restart requires/);
    chain.push({eventTick:event.tick,kind:ticket.kind,team:ticket.assignedTeam,takeTick:take.tick,
     playedTicks:taken.playedTicks,approachTicks:take.tick-event.tick,pausedTicks:paused});
    if(chain.length===2)stop='two-native-takes';
   }
   const final=session.snapshot();
   // Baseline first take is a proven positive fixture, not an incidental goal.
   assert.ok(chain.length>=1,'previously verified first native take must be retained');
   assert.equal(chain[0].kind,variantIndex===2?'goal-kick':'throw-in');
   assert.equal(final.tick-final.playedTicks,paused);
   const ledger=final.timeline.matchEvents;
   assert.ok(ledger.every((e,i)=>i===0||e.tick>=ledger[i-1].tick));
   for(const c of chain){
    assert.equal(ledger.filter(e=>e.type==='restart-placement'&&e.tick===c.eventTick).length,1);
    assert.equal(ledger.filter(e=>e.type==='set-piece-physical-attempt'&&e.tick===c.takeTick).length,1);
   }
   const report={side,variantIndex,stop,chain,blocked,playedTicks:final.playedTicks,physicsTicks:final.tick,pausedTicks:paused};
   if(variantIndex===3)console.log('ME02_A1_LAST_TOUCH '+JSON.stringify({side,variantIndex,stop,blocked,transitions:touchTransitions.slice(-40)}));
   reports.push(report);
   console.log('ME02_A1_CONSECUTIVE_NATIVE '+JSON.stringify(report));
  }finally{session.dispose();}
 }
 assert.equal(reports.length,4);
 // Preserve all four measured P3/P5 native positive chains.
 for(const r of reports){
  assert.equal(r.stop,'two-native-takes','consecutive physical takes must remain live: '+r.side+' V'+r.variantIndex);
  assert.equal(r.blocked,null);
  assert.deepEqual(r.chain.map(c=>c.kind),r.variantIndex===2?['goal-kick','corner']:['throw-in','throw-in']);
  if(r.variantIndex===3)assert.deepEqual(r.chain.map(c=>c.team),[r.side,'home']);
  assert.ok(r.chain[0].takeTick<r.chain[1].eventTick);
  assert.equal(r.pausedTicks,r.chain.reduce((n,c)=>n+c.approachTicks,0));
 }
 console.log('ME02_A1_CONSECUTIVE_SUMMARY '+JSON.stringify({cases:reports.length,
  twoNativeTakes:reports.filter(r=>r.stop==='two-native-takes').length,
  unresolved:reports.filter(r=>r.stop==='unresolved-owner').length,
  blocked:reports.filter(r=>r.stop==='take-budget').length,
  noSecondWithinBudget:reports.filter(r=>r.stop==='live-budget').length}));
});
test('UME-06D3 bounded native two halves with authentic second-half kickoff and terminal live gate',{timeout:180000},async()=>{
 const R=await initializeRapier(rapier);
 assert.throws(()=>createNativeFullFieldSession(R,{researchHalfTicks:119}),/bounded physical half/);
 for(const side of ['home','away']){
  const session=createNativeFullFieldSession(R,{side,researchHalfTicks:120});
  try{
   assert.equal(session.snapshot().phase,'first-half');
   assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
   for(let k=1;k<=120;k++)assert.equal(session.step().playedTicks,k);
   const stopped=session.snapshot();
   assert.equal(stopped.phase,'half-time-awaiting-native-restart');
   assert.equal(stopped.clock.label,'00:02');assert.equal(stopped.clock.abbreviatedResearchRun,true);
   assert.equal(stopped.pendingRestart,null);assert.equal(stopped.timeline.outstandingDeadBall,false);
   assert.equal(stopped.clock.halfTimeRestartVerified,false);
   assert.equal(stopped.realFull90MinutesVerified,false);
   assert.throws(()=>session.step(),/paused pending authenticated restart/);
   assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
   assert.equal(session.snapshot(),stopped);
   const placed=session.placeSecondHalf();
   assert.equal(placed.playedTicks,120);assert.equal(placed.tick,120);
   assert.equal(placed.physicalRestart.periodRestart,'second-half');
   assert.equal(placed.timeline.nativeHalfAwaitingTake,true);
   assert.equal(placed.clock.pausedPhysicsTicks,0);
   assert.equal(placed.attackPolarity,-1);assert.equal(placed.referee.attackPolarity,-1);assert.equal(placed.timeline.attackPolarity,-1);
   assert.equal(placed.physicalRestart.sameOriginalRapierWorld,true);
   assert.deepEqual(placed.players,stopped.players);
   assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
   let taken=null;
   const phases=new Set();
   let priorPlayers=placed.players;
   for(let n=1;n<=3600;n++){
    const f=session.advanceRestart();
    assert.equal(f.playedTicks,120);assert.equal(f.tick,120+n);
    assert.equal(f.clock.pausedPhysicsTicks,n);
    assert.equal(f.timeline.nativeHalfAwaitingTake,f.restartTake?.tick!==f.tick);
    phases.add(f.nativeHalfFormationPhase);
    for(let i=0;i<f.players.length;i++){
     const p=f.players[i],q=priorPlayers[i];
     assert.equal(p.id,q.id);assert.equal(p.team,q.team);
     assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<=7/60+1e-6,'bounded physical period movement');
     for(let k=0;k<i;k++)assert.ok(Math.hypot(p.x-f.players[k].x,p.y-f.players[k].y)>=0.98-1e-6,'native minimum player separation');
    }
    priorPlayers=f.players;
    if(f.restartTake?.tick===f.tick){taken=f;break;}
    assert.equal(f.phase,'dead-ball-placed-awaiting-native-take');
    assert.equal(Math.hypot(...Object.values(f.ball.velocity)),0);
   }
   if(!taken)process.stdout.write('ME_628_UME06_HALF_STALLED '+JSON.stringify({side,phases:[...phases],formationPhase:session.snapshot().nativeHalfFormationPhase,players:session.snapshot().players,ball:session.snapshot().ball,decisions:session.snapshot().decisions})+'\n');
   assert.ok(taken,'actual second-half kickoff required');
   assert.ok(phases.has('enter-lanes')&&phases.has('cross-field')&&phases.has('ready'));
   assert.equal(taken.phase,'second-half');assert.equal(taken.restartTake.actorId,'away-10');
   assert.equal(taken.directionSwitchVerified,true);assert.equal(taken.restartTake.formationReady,true);
   assert.ok(taken.restartTake.impulseNs.x>0);
   assert.ok(taken.players.every(p=>p.id==='away-10'||(p.team==='home'?p.x>=1:p.x<=-1)));
   assert.ok(taken.players.filter(p=>p.role==='goalkeeper').every(p=>Math.abs(p.x)>=36));
   assert.deepEqual(taken.starts,['away-10']);assert.equal(taken.clock.halfTimeRestartVerified,true);
   assert.equal(taken.timeline.nativeHalfTake.tick,taken.tick);
   for(let k=121;k<=240;k++)assert.equal(session.step().playedTicks,k);
   const end=session.snapshot();
   assert.equal(end.phase,'full-time');assert.equal(end.clock.label,'00:04');
   assert.equal(end.boundedTwoPeriodsVerified,true);assert.equal(end.timeline.fullTimeVerified,true);
   assert.equal(end.clock.pausedPhysicsTicks,end.tick-end.playedTicks);
   assert.equal(end.timeline.nativeFullTime.boundaryPendingAtPeriodEnd,false);
   assert.equal(end.directionSwitchVerified,true);assert.equal(end.realFull90MinutesVerified,false);
   assert.equal(end.officialMatchResult,null);
   assert.throws(()=>session.step(),/full-time/);
   assert.throws(()=>session.advanceRestart(),/Native restart requires/);
   assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
   assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
   assert.equal(session.snapshot(),end);
   assert.equal(end.pendingRestart,null);
   assert.equal(end.timeline.nativeRestartAwaitingTake,false);
   assert.equal(end.timeline.nativeHalfAwaitingTake,false);
   process.stdout.write('ME_628_UME06_TWO_PERIODS '+JSON.stringify({side,playedTicks:end.playedTicks,physicsTicks:end.tick,
    pausedTicks:end.tick-end.playedTicks,halfTakeTick:taken.tick,score:end.provisionalScore})+'\n');
  }finally{session.dispose();}
  assert.throws(()=>session.snapshot(),/disposed/);
 }
});
test('UME-06A same guarded native replay matrix for 1v1 through 3v3 plus goalkeeper',{timeout:180000},async()=>{
 const R=await initializeRapier(rapier),results=[];
 for(const [id,n] of [['dribble-1v1',2],['keeper-1v1',2],['defender-1v1',3],['overload-2v1',4],['duel-2v2',5],['duel-3v3',7]]){
  assert.equal(supportsNativeOpenPlay(id),true);
  for(const side of ['home','away'])for(const variantIndex of [0,9]){
   const options={shotSide:side,variantIndex,bodyGuardEnabled:true,collectiveApproaches:true};
   const lab=createControlledActionLab(R,id,options),replay=createControlledActionLab(R,id,options);
   try{
    const active=lab.focus,audit=nativeReplayAudit(active);
    assert.equal(active.length,n);
    assert.equal(lab.snapshot().collectiveControl.tick,0);
    const keeperIds=active.filter(id=>INITIAL_PLAYERS.find(p=>p.id===id).role==='goalkeeper');
    assert.deepEqual(lab.snapshot().nativeKeeperStates.map(x=>x.keeperId),keeperIds);
    let ticks=0,boundary=null;
    for(let k=1;k<=360;k++){
     const f=lab.step(),g=replay.step();ticks=k;
     assert.equal(f.physicsTick,k);assert.equal(f.genuinePhysicalPlayerCount,n);
     for(const key of ['ball','observedMovementPlayers','starts','action','collectiveControl','nativeKeeperStates','latestOrientedReception','refereeEvidence','contactEvidence'])assert.deepEqual(f[key],g[key],id+' '+side+' '+key+' tick '+k);
     assert.deepEqual(f.smallSidedNativeBodyGuard.selectedColliderIds,active);
     assert.equal(f.smallSidedNativeBodyGuard.oneOriginalRapierWorld,true);
     assert.deepEqual(f.nativeKeeperStates.map(x=>x.keeperId),keeperIds);
     assert.equal(projectActiveLabDecisions(f,active).length,n);
     assert.equal(f.officialMatchResult,null);assert.equal(f.officialMatchPossession,false);
     audit.observe({tick:k,ball:f.ball,players:f.observedMovementPlayers,starts:f.starts,action:f.action,control:f.collectiveControl,keepers:f.nativeKeeperStates,reception:f.latestOrientedReception,body:f.smallSidedNativeBodyGuard,contactEvidence:f.contactEvidence,allowedFundamentals:f.allowedFundamentals,nativeCarryContactEvents:f.nativeCarryContactEvents});
     if(f.refereeEvidence?.lastEvent){boundary=f.refereeEvidence.lastEvent.kind;break;}
    }
    const report=audit.report();assert.ok(report.contacts>0,'native contact must occur in each selected replay');
    results.push({id,side,variant:variantIndex+1,players:n,ticks,boundary,deterministic:true,...report});
   }finally{lab.dispose();replay.dispose();}
  }
 }
 assert.equal(results.length,24);
 process.stdout.write('ME_628_UME06_MATRIX '+JSON.stringify(results)+'\n');
 assert.equal(supportsNativeOpenPlay('carry-solo'),true);
 for(const id of ['pass-pair','cross-pair','shot-solo']){
  assert.equal(supportsNativeOpenPlay(id),false);
  assert.throws(()=>createControlledActionLab(R,id,{bodyGuardEnabled:true,collectiveApproaches:true}),/Native open play/);
 }
 assert.throws(()=>createControlledActionLab(R,'dribble-1v1',{bodyGuardEnabled:true,collectiveApproaches:true,directedDribble:true}),/Native open play/);
 assert.throws(()=>createControlledActionLab(R,'keeper-1v1',{bodyGuardEnabled:true,collectiveApproaches:true,keeperSingleShot:true}),/Native open play/);
 assert.throws(()=>createControlledActionLab(R,'defender-1v1',{bodyGuardEnabled:true,collectiveApproaches:true,duelTackleProfile:'block'}),/Native open play/);
});
test('UME-05B free duel observes only the shared control and action policy',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const results=[];
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const lab=createControlledActionLab(R,'dribble-1v1',{shotSide:side,variantIndex,bodyGuardEnabled:true,collectiveApproaches:true});
  try{
   let contacts=0,controlled=0,actions=0,path=0,prior=lab.snapshot().ball.position,slideStrikes=0,shoulders=0;
   for(let k=1;k<=360;k++){
    const f=lab.step(),control=f.collectiveControl;
    assert.equal(control.tick,f.physicsTick);
    assert.equal(f.duelTransition,undefined);assert.equal(f.nativeDribbleAudit,undefined);
    assert.equal(f.genuinePhysicalPlayerCount,2);
    assert.equal(control.officialPossession,false);
    assert.equal(projectActiveLabDecisions(f,lab.focus).length,2);
    contacts+=f.starts.length;
    if(control.kind==='controlled'){controlled++;assert.ok(lab.focus.includes(control.playerId));}
    if(f.action){actions++;assert.ok(nativeObservedActionAllowed(nativeLabFundamentalMask({id:'dribble-1v1',collective:true}),f.action));assert.ok(lab.focus.includes(f.action.playerId));assert.equal(f.action.appliedByRapier,true);assert.equal(f.action.actualPhysicsImpulseApplied,true);}
    slideStrikes+=Object.values(control.lastInterventions??{}).filter(x=>x.tick===k&&x.intervention==='sliding-tackle').length;
    shoulders+=Object.values(control.shoulderByPlayer??{}).filter(x=>x.tick===k&&x.successful).length;
    path+=Math.hypot(f.ball.position.x-prior.x,f.ball.position.y-prior.y);prior=f.ball.position;
    if(f.refereeEvidence?.lastEvent)break;
   }
   assert.ok(contacts>0,'free duel must reach a real contact');
   results.push({side,variant:variantIndex+1,contacts,controlled,actions,path,slideStrikes,shoulders});
  }finally{lab.dispose();}
 }
 process.stdout.write('ME_628_UME05B '+JSON.stringify(results)+'\n');
 assert.equal(results.length,60);
 for(const side of ['home','away']){
  const cases=results.filter(x=>x.side===side);
  assert.ok(cases.some(x=>x.controlled>0),'real carry control on each mirrored side');
  assert.ok(cases.some(x=>x.actions>0),'native impulses on each mirrored side');
 }
});
test('COL-06 all 60 guarded 2v1 variants preserve native actions and observed control',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const results=[];
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const lab=createControlledActionLab(R,'overload-2v1',{shotSide:side,variantIndex,bodyGuardEnabled:true,collectiveApproaches:true});
  try{
   const active=lab.focus,counts={carry:0,pass:0,shot:0,tackle:0,interception:0,save:0,other:0};
   let previous=lab.snapshot().collectiveControl,observedControl=0,starts=0,pathM=0,prior=lab.snapshot().ball.position;
   let slides=0,shoulders=0,blocks=0,solverCarry=0,effectiveCarry=0;
   for(let k=1;k<=360;k++){
    const f=lab.step(),control=f.collectiveControl;
    assert.equal(f.physicsTick,k);assert.equal(control.tick,k);
    assert.equal(f.genuinePhysicalPlayerCount,4);assert.equal(f.officialMatchPossession,false);assert.equal(f.officialMatchResult,null);
    assert.ok(f.starts.every(id=>active.includes(id)));starts+=f.starts.length;
    assert.equal(projectActiveLabDecisions(f,active).length,4);
    assert.equal(control.officialPossession,false);
    if(f.action){
     assert.ok(active.includes(f.action.playerId));assert.equal(f.action.appliedByRapier,true);assert.equal(f.action.actualPhysicsImpulseApplied,true);
     assert.equal(f.action.officialMatchAction,false);
     assert.deepEqual(f.starts,[f.action.playerId]);
     const kind=Object.hasOwn(counts,f.action.action)?f.action.action:'other';counts[kind]++;
    }
    assert.deepEqual(f.collectiveCounts,counts);
    solverCarry+=(f.nativeCarryContactEvents??[]).filter(e=>e.tick===k&&e.kind==='carry'&&e.source==='native-solver-contact').length;
    effectiveCarry+=projectPerformedLabActions(f,active).filter(e=>e.kind==='carry').length;
    assert.equal(f.collectiveSolverCarryTouches,solverCarry);
    assert.equal(f.collectiveEffectiveCarryTouches,counts.carry+solverCarry);
    assert.equal(f.collectiveEffectiveCarryTouches,effectiveCarry);
    if(control.kind==='controlled'){
     observedControl++;assert.ok(active.includes(control.playerId));
     if(previous.sourceTick!==control.sourceTick||previous.playerId!==control.playerId){
      assert.ok(f.action?.action==='carry'&&f.action.playerId===control.playerId||(f.nativeCarryContactEvents??[]).some(e=>e.kind==='carry'&&e.source==='native-solver-contact'&&e.id===control.playerId&&e.tick===k&&e.additionalImpulseApplied===false),'authenticated control source');assert.equal(control.sourceTick,k);
     }
    }else assert.equal(control.playerId,null);
    slides+=Object.values(control.lastInterventions??{}).filter(x=>x.tick===k&&x.intervention==='sliding-tackle').length;
    shoulders+=Object.values(control.shoulderByPlayer??{}).filter(x=>x.tick===k&&x.successful).length;
    assert.ok(control.blockCount>=blocks);blocks=control.blockCount;
    previous=control;
    pathM+=Math.hypot(f.ball.position.x-prior.x,f.ball.position.y-prior.y);prior=f.ball.position;
    if(f.refereeEvidence?.lastEvent)break;
   }
   assert.ok(starts>0,'variant must reach a real shoe contact');
   results.push({side,variant:variantIndex+1,counts,observedControl,starts,pathM,slides,shoulders,blocks});
  }finally{lab.dispose();}
 }
 process.stdout.write('ME_628_COL06 '+JSON.stringify(results)+'\n');
 assert.equal(results.length,60);
 for(const side of ['home','away']){
  const cases=results.filter(x=>x.side===side);
  assert.ok(cases.some(x=>x.observedControl>0),'observed control must occur on each mirrored side');
  assert.ok(cases.some(x=>x.counts.pass>0),'native pass must occur on each mirrored side');
  assert.ok(cases.some(x=>x.counts.shot>0),'native shot must occur on each mirrored side');
  assert.ok(cases.some(x=>x.counts.carry>0),'native carry must occur on each mirrored side');
 }
});
test('#628 small-sided catalog replaces only visible elementary exercise UI; archives remain for regression',()=>{
 const ids=SMALL_SIDED_LAB_SCENARIOS.map(s=>s.id);
 assert.deepEqual(ids,['dribble-1v1','keeper-1v1','defender-1v1','overload-2v1',
  'duel-2v2','duel-3v3','carry-solo','pass-pair','cross-pair','shot-solo']);
 assert.deepEqual(SMALL_SIDED_LAB_SCENARIOS.map(s=>s.focus.length),
  [2,2,3,4,5,7,1,2,2,1]);
 const html=readFileSync(new URL('../lab/index.html',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/lab.mjs',import.meta.url),'utf8');
 const archive=readFileSync(new URL('../src/archive-lab-ui.mjs',import.meta.url),'utf8');
 for(const id of ids)
  assert.match(html,new RegExp('<option value="'+id+'">'),
   'original research scene stays in hidden regression catalog');
 for(const id of ['keeper-1v1','overload-2v1','duel-3v3'])
  assert.match(archive,new RegExp("'action:"+id+"'"));
 assert.match(ui,/renderedValues\.length!==expectedValues\.length/);
 assert.match(ui,/renderedValues\.some\(\(value,index\)=>value!==expectedValues\[index\]\)/);
 assert.match(ui,/new Set\(expectedValues\)\.size!==expectedValues\.length/);
 assert.doesNotMatch(ui,/visibleMovement/);
 assert.match(ui,/ARCHIVE_LAB_GROUPS:MODERN_LAB_GROUPS/);
 assert.match(archive,/Carry phases/);
 assert.match(archive,/Small-sided situations/);
 for(const phase of SOLO_CARRY_PHASES)
  assert.match(archive,new RegExp("'action:carry-solo:"+phase+"'"));
 assert.doesNotMatch(ui,/\['action:carry-solo','Carry/);
 assert.match(html,/On-field decisions/);
 assert.match(html,/Original|Rapier/i);
 assert.match(html,/<option value="pass">/,'old scenes preserved as internal automated regression');
 for(const side of ['home','away'])for(const s of SMALL_SIDED_LAB_SCENARIOS){
  const scene=smallSidedSetup(s.id,side,INITIAL_PLAYERS);
  assert.ok(Object.isFrozen(scene)&&Object.isFrozen(scene.ball)&&
   Object.isFrozen(scene.staged));
  assert.equal(scene.genuinePhysicalPlayers,s.focus.length);
  assert.equal(scene.activeIds.length,s.focus.length);
  assert.equal(scene.ball.x,(side==='home'?1:-1)*(s.id==='pass-pair'?-12:30));
  assert.equal(scene.ball.vx,0);
  assert.equal(scene.ball.vy,0);
  assert.equal(scene.ball.vz,0);
  assert.equal(scene.staged.length,22);
  assert.equal(scene.staged.find(p=>p.id===side+'-10').role,'forward');
  assert.equal(scene.activeIds.includes((side==='home'?'away':'home')+'-1'),
    !['dribble-1v1','carry-solo','pass-pair','cross-pair','shot-solo'].includes(s.id));
  for(let i=0;i<scene.staged.length;i++)for(let j=i+1;j<scene.staged.length;j++)
   assert.ok(Math.hypot(scene.staged[i].x-scene.staged[j].x,
     scene.staged[i].y-scene.staged[j].y)>=0.98-1e-8);
 }
 assert.throws(()=>smallSidedSetup('not-a-scene','home',INITIAL_PLAYERS),RangeError);
 assert.throws(()=>smallSidedSetup('keeper-1v1','bad',INITIAL_PLAYERS),TypeError);
 assert.throws(()=>createPlayerMovement({
  researchSmallSidedSituation:'duel-2v2'
 }),TypeError);
 assert.throws(()=>createPlayerMovement({
  researchSmallSidedSituation:'duel-2v2',researchSmallSidedSide:'home',
  researchBodyEncounter:true
 }),TypeError);
});

test('F1-B moving receiver mover accepts only its bounded native pass-pair option',()=>{
 for(const side of ['home','away']){
  const options={researchSmallSidedSituation:'pass-pair',researchSmallSidedSide:side,researchMovingGroundReceiver:true};
  assert.doesNotThrow(()=>createPlayerMovement(options));
  for(const extra of [{researchMovingGroundReceiver:false},{researchSmallSidedSituation:'cross-pair'},{researchInterceptionStart:true},{researchCollectiveApproaches:true,researchSmallSidedBodyFeedback:true},{unexpectedOption:true}]){
   assert.throws(()=>createPlayerMovement({...options,...extra}),TypeError);
  }
 }
});

test('#628 five genuine small-sided scenes HOME/AWAY have only physical participants, deterministic native ball and source-only actions',
 {timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const s of SMALL_SIDED_LAB_SCENARIOS)for(const side of ['home','away']){
  const a=createControlledActionLab(R,s.id,{shotSide:side});
  const b=createControlledActionLab(R,s.id,{shotSide:side});
  try{
   const zero=a.snapshot(),expected=smallSidedSetup(s.id,side,INITIAL_PLAYERS);
   assert.equal(zero.physicsTick,0);
   assert.equal(zero.players.length,22);
   assert.equal(zero.genuinePhysicalPlayerCount,expected.activeIds.length);
   assert.equal(zero.activeCollisionSource,'native-colliders-only');
   assert.equal(zero.no11v11Authority,true);
   assert.deepEqual(zero.smallSidedParticipants,expected.activeIds);
   assert.deepEqual(a.focus,expected.activeIds);
   assert.equal(zero.ball.velocity.x,0);
   assert.equal(zero.officialMatchResult,null);
   assert.equal(zero.officialMatchPossession,false);
   assert.equal(zero.eventCount,0);
   let starts=0,actions=0,refereeEvent=null;
   for(let tick=1;tick<=100;tick++){
    const x=a.step(),y=b.step();
    assert.deepEqual(x.ball,y.ball,'same 60Hz Rapier seed and active shoe colliders');
    assert.deepEqual(x.starts,y.starts);
    assert.deepEqual(x.action,y.action);
    assert.equal(x.physicsTick,tick);
    assert.equal(x.no11v11Authority,true);
    assert.equal(x.genuinePhysicalPlayerCount,expected.activeIds.length);
    assert.equal(x.officialMatchResult,null);
    assert.equal(x.officialMatchPossession,false);
    assert.equal(x.scoreChanged,false);
    assert.equal(x.readOnlyEvidence,true);
    assert.ok(x.starts.every(id=>expected.activeIds.includes(id)),
      'inactive 22-member background cannot have physical shoe collision');
    for(const id of x.starts)starts++;
    if(x.action){
     actions++;
     assert.ok(expected.activeIds.includes(x.action.playerId));
     assert.equal(x.action.appliedByRapier,true);
     assert.equal(x.action.actualPhysicsImpulseApplied,true);
     assert.equal(x.action.officialMatchAction,false);
     assert.deepEqual(x.starts,[x.action.playerId]);
    }
    if(x.refereeEvidence.lastEvent?.tick===tick){
     refereeEvent=x.refereeEvidence.lastEvent;
     assert.equal(refereeEvent.originalRapierSource,true);
     assert.equal(refereeEvent.officialResult,false);
     assert.equal(x.matchTimeline.matchEvents.at(-1)?.originalRapierCrossing,true);
     break; // no fake restart after the real first boundary
    }
   }
   assert.ok(starts>=1,'one actual selected shoe must contact real ball '+s.id+' '+side);
   assert.ok(actions>=1,'original active actor must produce a physical attempt '+s.id+' '+side);
   process.stdout.write('ME_628_SMALL_SIDED_NATIVE '+
    JSON.stringify({scenario:s.id,side,activeShoes:expected.activeIds,
     nativeStarts:starts,originalActions:actions,
     firstBoundary:refereeEvent?.kind??null,officialResult:null})+'\\n');
  }finally{a.dispose();b.dispose();}
 }
});

test('#628 small-sided source must remain private and fail closed without real Rapier and canonical paired options',async()=>{
 const R=await initializeRapier(rapier);
 const ball={preset:'roll',seed:'small-negative',x:30,y:0,z:0,vx:0,vy:0,vz:0};
 assert.throws(()=>createEngine(R,ball,{
  diagnosticSmallSidedSituation:'keeper-1v1',
  diagnosticSmallSidedSide:'home'
 }),/Small-sided exercise exclusively/);
 assert.throws(()=>createEngine(R,ball,{
  diagnosticPlayerFootContactsEnabled:true,
  diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticSmallSidedSituation:'keeper-1v1',
  diagnosticSmallSidedSide:'home',
  diagnosticB06bHalftimeTick:1200
 }),/Small-sided exercise exclusively/);
 assert.throws(()=>createEngine(R,ball,{
  diagnosticPlayerFootContactsEnabled:true,
  diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticSmallSidedSituation:'keeper-1v1'
 }),/must be paired/);
 const plain=createEngine(R,ball);
 try{
  assert.equal(plain.originalSmallSidedPhysicalShoeIds,undefined);
 }finally{plain.dispose();}
});

test('#628 selected situations reuse main field/elevation and original transport without opening the modal',()=>{
 const html=readFileSync(new URL('../lab/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../src/lab.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../lab/lab.css',import.meta.url),'utf8');
 const browser=readFileSync(new URL('./action-labs-browser.test.mjs',import.meta.url),'utf8');
 const canonical=readFileSync(new URL('../src/canonical-scenario.mjs',import.meta.url),'utf8');
 const movement=readFileSync(new URL('../src/movement-labs.mjs',import.meta.url),'utf8');
 const runtime=readFileSync(new URL('../src/canonical-runtime.mjs',import.meta.url),'utf8');
 assert.match(html,/id="pitch"/);
 assert.match(html,/id="elevation"/);
 assert.match(html,/id="me-inline-side-control"/);
 assert.match(html,/id="me-inline-rating-control"/);
 assert.match(html,/data-me-dropdown="inline-rating"/);
 assert.match(canonical,/soloCarryPlayerAttributes:intent\.carryPhase|soloCarryPlayerAttributes:attributes/);
 assert.match(html,/id="me-inline-observation"/);
 assert.match(html,/id="play"/);
 assert.match(html,/id="pause"/);
 assert.match(html,/id="step"/);
 assert.match(html,/id="reset"/);
 assert.ok(js.includes('const next=!archiveMode?createCanonicalScenarioSession(rapier,')&&
  canonical.includes('return createControlledActionLab(RAPIER,fixtureId,{')&&
  canonical.includes('...resolveInlineActionLabOptions(fixtureId,{archiveMode:false,duelTackleProfile:')&&
  resolveInlineActionLabOptions('carry-solo').bodyGuardEnabled===true&&
  resolveInlineActionLabOptions('carry-solo').collectiveApproaches===true&&
  ['dribble-1v1','keeper-1v1','defender-1v1','overload-2v1','duel-2v2','duel-3v3'].every(id=>resolveInlineActionLabOptions(id).bodyGuardEnabled===true)&&
  !/nativeFixedCarryResearch|soloSprintActiveFootReleaseM|soloSprintPursuitLeadM/.test(canonical)&&
  canonical.includes("carryRunwayStart:fixtureId==='carry-solo'"),
  'Visible LAB uses shared shoe-authenticated Carry authority without research overrides and preserves native bodies in opposed scenes');
 assert.doesNotMatch(js,/me-inline-bodyguard|activeBodyGuardEnabled/);
 assert.doesNotMatch(html,/id="me-inline-bodyguard"/);
 // Preserve the exact canonical-only dispatch, now also proving that the
 // same fresh admission reaches the original ball-free runtime.
 assert.match(canonical,/assertFreshModernAdmission\(modernAdmission,descriptor\);\s*const \{kind,fixtureId,side,variantIndex,intent,attributes\}=descriptor;\s*if\(kind==='movement'\)return createControlledMovementLab\(RAPIER,fixtureId,\{side,canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,modernAdmission\}\);/,
  'Visible movement must use the shared canonical physical profile and fresh admission, not a legacy or research fallback');
 assert.match(movement,/if\(scene\.spec\.ballFree\)return createBallFreeMovementLab\(RAPIER,scene,canonicalPhysicalProfile,modernAdmission\);\s*if\(modernAdmission!==null\)throw new TypeError\('Modern admission cannot open historical movement'\);/);
 assert.match(movement,/const runtime=createCanonicalRuntime\(RAPIER,scene\.initial,\{canonicalPhysicalProfile\},\(\)=>\(\{researchRunningScenario:scene\.spec\.id,researchRunningSide:scene\.side\}\),modernAdmission\);/);
 assert.match(runtime,/const admission=admitRuntime\(modernAdmission,engineOptions\);/);
 assert.match(runtime,/if\(admission\?\.kind==='movement'&&\(movementOptions\.researchRunningScenario!==admission\.expected\.fixtureId\|\|\s*movementOptions\.researchRunningSide!==admission\.expected\.side\)\)/);
 assert.match(js,/activeScene=selected;/);
 assert.match(js,/describeArchiveInlineScene\(value\):describeModernInlineScene\(value\)/);
 assert.match(js,/carryMovementLabIntent\(activeScene\.carryMovementLab,byId\('me-inline-side'\)\.value,old\.physicsTick\)/);
 assert.match(js,/intent\?activeLab\.step\(intent\):activeLab\.step\(\)/);
 assert.match(js,/if\s*\(activeLab\)drawInlinePlayers/);
 assert.match(js,/if\s*\(\(engine\|\|activeLab\) && playing\)/);
 assert.match(js,/byId\('me-inline-side'\)\.addEventListener\('change'/);
 assert.doesNotMatch(js,/byId\(prefix\+'-open'\)\.click\(\)/,
  'A visible scenario MUST NOT launch any hidden modal runner');
 assert.match(css,/me-inline-side-control\[hidden\]/);
 assert.match(browser,/ME_628_INLINE_CHROME/);
 assert.match(browser,/ME_628_INLINE_MAIN_TRANSPORT/);
 assert.match(browser,/assert\.deepEqual\(actionNav,\{open:false/);
 assert.match(browser,/assert\.deepEqual\(visibleMovement,\[\],/);
});


test('#628 goalkeeper 1v1 real 60Hz running approach and mirrored seed intent',()=>{
 for(const side of ['home','away'])for(const index of [0,1,2,3,8,15,29]){
  const scene=smallSidedSetup('keeper-1v1',side,INITIAL_PLAYERS,{variantIndex:index});
  const actor=scene.staged.find(p=>p.id===side+'-10');
  const dir=side==='home'?1:-1;
  const runUp=keeperDuelAttackerTarget(side,index,actor,scene.ball);
  assert.ok(dir*(runUp.x-scene.ball.x)>1,'run-up target passes real ball');
  const base=goalkeeperPosition(side==='home'?'away':'home',scene.ball);
  const keeper=keeperDuelGoalkeeperTarget(side,index,actor,scene.ball,base);
  assert.ok(dir*(base.x-keeper.x)>=0,'keeper advances toward ball only');
  const other=side==='home'?'away':'home';
  const mirror=smallSidedSetup('keeper-1v1',other,INITIAL_PLAYERS,{variantIndex:index});
  const mirrored=keeperDuelAttackerTarget(other,index,
   mirror.staged.find(p=>p.id===other+'-10'),mirror.ball);
  assert.equal(runUp.x,-mirrored.x);assert.equal(runUp.y,mirrored.y);
  const mover=createPlayerMovement({researchSmallSidedSituation:'keeper-1v1',
   researchSmallSidedSide:side,...(index?{researchSmallSidedVariantIndex:index}:{})});
  let peak=0;
  for(let tick=0;tick<24;tick++){
   const frame=mover.step({x:scene.ball.x,y:scene.ball.y});
   const moving=frame.players.find(p=>p.id===side+'-10');
   peak=Math.max(peak,Math.hypot(moving.vx,moving.vy));
  }
  assert.ok(peak>2&&peak<=7+1e-8,'running pace through actual 60Hz movement');
 }
 assert.throws(()=>keeperDuelAttackerTarget('home',30,{},{}),TypeError);
});

test('#628 goalkeeper 1v1 V01 replay fixed, other styles differ and D-01 start unchanged',()=>{
 const positions=new Set();
 for(let index=0;index<30;index++){
  const s=smallSidedSetup('keeper-1v1','home',INITIAL_PLAYERS,{variantIndex:index});
  const actor=s.staged.find(p=>p.id==='home-10');
  const base=goalkeeperPosition('away',s.ball);
  const keeper=keeperDuelGoalkeeperTarget('home',index,actor,s.ball,base);
  if(index===0)assert.deepEqual([keeper.x,keeper.y],[base.x,base.y]);
  else positions.add((keeper.x-s.ball.x).toFixed(3)+'|'+keeper.y.toFixed(3));
  assert.ok(Math.hypot(actor.x-s.ball.x,actor.y-s.ball.y)<0.85);
 }
 assert.ok(positions.size>=20,'V02–V30 differ in actual goalie targets');
 assert.equal(smallSidedSetup('dribble-1v1','home',INITIAL_PLAYERS)
  .staged.find(p=>p.id==='home-10').x,29.45);
});

test('#628 LAB-VAR-01 thirty deterministic geometries per scene are physically separated, mirrored and seed-identical',()=>{
 assert.equal(SMALL_SIDED_VARIANT_COUNT,30);
 for(const scenario of SMALL_SIDED_LAB_SCENARIOS){
  const seen=new Set();
  for(let variantIndex=0;variantIndex<SMALL_SIDED_VARIANT_COUNT;variantIndex++){
   const options={variantIndex};
   const home=smallSidedSetup(scenario.id,'home',INITIAL_PLAYERS,options);
   const again=smallSidedSetup(scenario.id,'home',INITIAL_PLAYERS,options);
   const away=smallSidedSetup(scenario.id,'away',INITIAL_PLAYERS,options);
   assert.deepEqual(home,again,'same seed must produce identical canonical setup');
   assert.equal(home.variantIndex,variantIndex);
   assert.equal(away.variantIndex,variantIndex);
   assert.equal(home.ball.x,-away.ball.x);
   assert.equal(home.ball.y,away.ball.y);
   assert.equal(home.ball.vx,0);assert.equal(home.ball.vy,0);
   assert.equal(home.activeIds.length,scenario.focus.length);
   assert.equal(away.activeIds.length,scenario.focus.length);
   const homeMain=home.staged.find(p=>p.id==='home-10');
   assert.ok(Math.hypot(homeMain.x-home.ball.x,homeMain.y-home.ball.y)<0.85,
    'authentic actor must start within original physical contact eligibility');
   for(const source of [home,away]){
    assert.ok(source.staged.every(p=>Math.abs(p.x)<52&&Math.abs(p.y)<34));
    for(let i=0;i<22;i++)for(let j=i+1;j<22;j++){
     const a=source.staged[i],b=source.staged[j];
     assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=0.98-1e-8,
      scenario.id+' V'+(variantIndex+1)+' '+source.side+
      ': canonical 0.98m separation for all 22 IDs');
    }
   }
   for(const [number,team] of [
    ...scenario.attackers.map(n=>[n,'home']),
    ...scenario.defenders.map(n=>[n,'away']),[1,'away']
   ]){
    const from=home.staged.find(p=>p.id===team+'-'+number);
    const mirror=away.staged.find(p=>p.id===
     (team==='home'?'away':'home')+'-'+number);
    assert.equal(from.x,-mirror.x);
    assert.equal(from.y,mirror.y);
   }
   seen.add(home.ball.x.toFixed(6)+'|'+home.ball.y.toFixed(6));
  }
  assert.ok(seen.size>=25,scenario.id+' must have actual distinct starts');
 }
 for(const invalid of [-1,30,1.2,'1',Infinity,NaN])
  assert.throws(()=>smallSidedSetup('keeper-1v1','home',INITIAL_PLAYERS,
   {variantIndex:invalid}),RangeError);
});

test('#628 LAB-VAR-01 variants preserve real Rapier native shoes and original-action provenance', 
 {timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const s of SMALL_SIDED_LAB_SCENARIOS)
 for(const side of ['home','away'])
 for(const variantIndex of [1,9,21]){
  const a=createControlledActionLab(R,s.id,{shotSide:side,variantIndex});
  const b=createControlledActionLab(R,s.id,{shotSide:side,variantIndex});
  try{
   const setup=smallSidedSetup(s.id,side,INITIAL_PLAYERS,{variantIndex});
   const zero=a.snapshot();
   assert.equal(zero.smallSidedVariantIndex,variantIndex);
   assert.equal(zero.physicsTick,0);
   assert.ok(Math.abs(zero.ball.position.x-setup.ball.x)<1e-5,
    'Rapier float32 X must preserve the seeded physical ball start');
   assert.ok(Math.abs(zero.ball.position.y-setup.ball.y)<1e-5,
    'Rapier float32 Y must preserve the seeded physical ball start');
   assert.deepEqual(zero.smallSidedParticipants,setup.activeIds);
   let realStarts=0,realAttempts=0;const contactSamples=[];
   for(let i=1;i<=60;i++){
    const x=a.step(),y=b.step();
    assert.deepEqual(x.ball,y.ball,'deterministic native Rapier seed');
    assert.deepEqual(x.starts,y.starts);
    assert.deepEqual(x.action,y.action);
    assert.equal(x.physicsTick,i);
    assert.equal(x.officialMatchResult,null);
    assert.equal(x.officialMatchPossession,false);
    assert.ok(x.starts.every(id=>setup.activeIds.includes(id)));
    realStarts+=x.starts.length;
    if(x.starts.length)contactSamples.push({tick:i,starts:x.starts,ball:x.ball,decision:x.decisionEvidence,rejection:x.physicalRejectionAudit,feet:x.nativePairedFootEvidence,action:x.action?.action??null});
    if(x.action){
     realAttempts++;
     assert.equal(x.action.appliedByRapier,true);
     assert.equal(x.action.actualPhysicsImpulseApplied,true);
     assert.equal(x.action.officialMatchAction,false);
    }
    if(x.refereeEvidence?.lastEvent)break;
   }
   if(!realStarts||!realAttempts)process.stdout.write('ME_628_VARIANT_NATIVE_FAILURE '+JSON.stringify({id:s.id,side,variantIndex,realStarts,realAttempts,contactSamples})+'\n');
   assert.ok(realStarts>0,'variant must preserve a true physical shoe START');
   assert.ok(realAttempts>0,'variant must preserve an authentic action impulse');
  }finally{a.dispose();b.dispose();}
 }
});

test('#628 LAB-VAR-02 live small-sided choices vary across 29 seeds and still require real Rapier exclusive shoe impulses',
 {timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const sId of ['keeper-1v1','overload-2v1']){
  const observed=new Set(),counts={shot:0,pass:0,carry:0,other:0};
  for(const side of ['home','away'])for(let variantIndex=1;variantIndex<30;variantIndex++){
   // Source matrix for HOME, plus mirrored AWAY sample (VAR-04 covers
   // the exhaustive two-side distribution and longer real-play sequences).
   if(side==='away'&&![1,9,21].includes(variantIndex))continue;
   const scene=createControlledActionLab(R,sId,{shotSide:side,variantIndex});
   try{
    const zero=scene.snapshot();
    assert.equal(zero.smallSidedVariantIndex,variantIndex);
    let first=null;const contactSamples=[];
    for(let tick=1;tick<=90;tick++){
     const frame=scene.step();
     assert.ok(frame.starts.every(id=>frame.smallSidedParticipants.includes(id)),
      'Only existing small-sided native Rapier shoes can start a contact');
     if(frame.starts.length)contactSamples.push({tick,starts:frame.starts,ball:frame.ball,decision:frame.decisionEvidence,action:frame.action?.action??null});
     if(frame.action?.team===side){
      first=frame.action;
      assert.deepEqual(frame.starts,[first.playerId]);
      assert.equal(first.appliedByRapier,true);
      assert.equal(first.actualPhysicsImpulseApplied,true);
      assert.equal(first.physicalTrigger,'same-tick-real-rapier-shoe-start');
      assert.equal(first.decisionContext.smallSidedChoice?.selected,
       first.action,'applied impulse must correspond to live eligible choice');
      assert.equal(first.officialMatchAction,false);
      assert.equal(first.officialMatchPossession,false);
      assert.equal(frame.officialMatchResult,null);
      break;
     }
     if(frame.refereeEvidence?.lastEvent)break;
    }
    if(!first)process.stdout.write('ME_628_VARIANT_RANKING_FAILURE '+JSON.stringify({id:sId,side,variantIndex,contactSamples})+'\n');
    assert.ok(first,sId+' '+side+' V'+(variantIndex+1)+
     ' must produce an actual attacking Rapier shoe impulse');
    observed.add(first.action);
    counts[first.action in counts?first.action:'other']++;
   }finally{scene.dispose();}
  }
  if(sId==='keeper-1v1'){
   assert.ok(observed.has('shot'),'1v1 must actually shoot through an open live lane');
   assert.ok(observed.has('carry'),'1v1 can also make a native short touch');
  }else{
   // The lone real defender often blocks ALL shot lanes; never force a
   // false shot merely to fill a category. Passing and short carry remain.
   assert.ok(observed.has('pass'),'2v1 live safe recipient must be selectable');
   assert.ok(observed.has('carry'),'2v1 must also select an authentic short touch');
  }
  process.stdout.write('ME_628_LIVE_CONTEXT_VARIATION '+JSON.stringify({
   situationId:sId,counts,distinct:[...observed].sort(),
   requiresNativeRapier:true,officialResult:null
  })+'\\n');
 }
});

test('#628 LAB-VAR-02 local preview must serve actual seed-choice module before Chrome Ready',()=>{
 const server=readFileSync(new URL('../../tools/dev-standings-preview.mjs',
  import.meta.url),'utf8');
 assert.ok(server.includes("'/__fc_match_engine__/small-sided-context-choice.mjs':"),
  'new LAB module must be in the local preview server allowlist');
 const nodePolicy=readFileSync(new URL('../src/player-ball-uniform-autonomous-action.mjs',
  import.meta.url),'utf8');
 assert.ok(nodePolicy.includes("from './small-sided-context-choice.mjs'"));
});

test('#628 every actual on-field small-sided player has exactly one current mover decision',
 {timeout:60000},async()=>{
 const R=await initializeRapier(rapier);
 for(const [scene,count] of [['carry-solo',1],['dribble-1v1',2],['keeper-1v1',2],
  ['overload-2v1',4],['duel-3v3',7]])
 for(const side of ['home','away']){
  const lab=createControlledActionLab(R,scene,{shotSide:side,
   variantIndex:0,bodyGuardEnabled:true});
  try{
   let frame=lab.snapshot();
   assert.deepEqual(projectActiveLabDecisions(frame,lab.focus),[],
    'no fake decisions before original step');
   for(let i=0;i<15;i++){
    frame=lab.step();
    const decisions=projectActiveLabDecisions(frame,lab.focus);
    assert.equal(decisions.length,count);
    assert.deepEqual(decisions.map(d=>d.id),lab.focus);
    for(const d of decisions){
     assert.equal(d.tick,frame.physicsTick);
     assert.equal(d.originalCanonicalMover,true);
     assert.equal(d.readOnly,true);
     assert.equal(d.officialResult,false);
     assert.ok(Number.isFinite(d.target.x)&&Number.isFinite(d.target.y));
     assert.ok(Number.isFinite(d.speedMps));
     const original=frame.observedMovementPlayers.find(p=>p.id===d.id);
     assert.ok(Math.abs(d.speedMps-Math.hypot(original.vx,original.vy))<1e-9);
     if(d.actualAction!==null){
      assert.equal(frame.action?.playerId,d.id);
      assert.equal(frame.action?.appliedByRapier,true);
      assert.equal(frame.action?.actualPhysicsImpulseApplied,true);
     }
    }
   }
   assert.throws(()=>projectActiveLabDecisions(frame,['home-10','home-10']),TypeError);
   assert.throws(()=>projectActiveLabDecisions({...frame,
    smallSidedMovementDecisions:[]},lab.focus),TypeError);
  }finally{lab.dispose();}
 }
});

// The three visible QA variants reuse the same original Rapier ball/mover
// and genuinely differ ONLY by a DEV-local fixed movement profile.
test('#628 three fixed solo Carry LABs retain source physics and never alter automatic phase policy',
 {timeout:90000},async()=>{
 const auto=advanceSoloCarryPhase({
  previousPhase:'control',tick:1,playerSpeedMps:2,
  ballSpeedMps:1.5,ballGapM:0.5
 });
 assert.equal(auto.phase,'moderate');
 assert.equal(Object.hasOwn(auto,'lockedPhase'),false);
 for(const lockedPhase of SOLO_CARRY_PHASES){
  const forced=advanceSoloCarryPhase({previousPhase:lockedPhase,tick:1,
   playerSpeedMps:0,ballSpeedMps:0,ballGapM:0,lockedPhase});
  assert.equal(forced.phase,lockedPhase);
  assert.equal(forced.changed,false);
  assert.equal(forced.lockedPhase,lockedPhase);
  assert.throws(()=>advanceSoloCarryPhase({previousPhase:'control',tick:1,
   playerSpeedMps:0,ballSpeedMps:0,ballGapM:0,
   lockedPhase:'not-a-phase'}),TypeError);
 }
 assert.throws(()=>createPlayerMovement({
  researchSmallSidedSituation:'carry-solo',researchSmallSidedSide:'home',
  researchSoloCarryLockedPhase:'nope'
 }),TypeError);
 assert.throws(()=>createPlayerMovement({
  researchSmallSidedSituation:'keeper-1v1',researchSmallSidedSide:'home',
  researchSoloCarryLockedPhase:'control'
 }),TypeError);
 const R=await initializeRapier(rapier);
 assert.throws(()=>createControlledActionLab(R,'keeper-1v1',{
  intentDrivenSoloCarry:false,soloCarryLockedPhase:'moderate'
 }),TypeError);
 assert.throws(()=>createControlledActionLab(R,'carry-solo',{
  soloCarryLockedPhase:'sprint'
 }),TypeError);
 for(const lockedPhase of SOLO_CARRY_PHASES)for(const shotSide of ['home','away']){
  const lab=createControlledActionLab(R,'carry-solo',{
   shotSide,variantIndex:3,intentDrivenSoloCarry:true,
   soloCarryLockedPhase:lockedPhase
  });
  try{
   let impulses=0,first=null,latest=null;
   const startBallX=lab.snapshot().ball.position.x;
   let firstImpulseTick=null,peakBallSpeedMps=0,maxPlayerSpeedMps=0;
   assert.equal(lab.snapshot().soloCarryPhase,null);
   for(let tick=1;tick<=120;tick++){
    const f=lab.step();
    if(tick===1)first=f;
    latest=f;
    peakBallSpeedMps=Math.max(peakBallSpeedMps,
     Math.hypot(f.ball.velocity.x,f.ball.velocity.y));
    const runner=f.observedMovementPlayers.find(p=>p.id===shotSide+'-10');
    maxPlayerSpeedMps=Math.max(maxPlayerSpeedMps,
     Math.hypot(runner.vx,runner.vy));
    assert.equal(f.physicsTick,tick);
    assert.equal(f.soloCarryPhase.phase,lockedPhase);
    assert.equal(f.soloCarryPhase.lockedPhase,lockedPhase);
    assert.equal(f.soloCarryPhase.changed,false);
    assert.equal(f.soloCarryPhase.previousPhase,lockedPhase);
    assert.equal(f.soloCarryLockedPhase,lockedPhase);
    assert.equal(f.genuinePhysicalPlayerCount,1);
    assert.equal(f.intentDrivenCarry,true);
    assert.equal(f.nativeShoeContactClaimed,false);
    assert.equal(f.eventCount,0);
    assert.equal(f.officialMatchPossession,false);
    assert.ok(Number.isFinite(f.soloCarryPhase.playerSpeedMps));
    assert.ok(Number.isFinite(f.soloCarryPhase.ballSpeedMps));
    assert.ok(Number.isFinite(f.soloCarryPhase.ballGapM));
    assert.deepEqual(f.smallSidedParticipants,[shotSide+'-10']);
    if(f.action?.action==='carry'){
     assert.equal(f.action.appliedByRapier,true);
     assert.equal(f.action.actualPhysicsImpulseApplied,true);
     impulses++;
     firstImpulseTick??=tick;
    }
    assert.equal(f.intentCarryImpulseCount,impulses);
   }
   assert.equal(first.soloCarryPhase.phase,lockedPhase);
   assert.equal(latest.soloCarryPhase.phase,lockedPhase);
   // Rapier ball travels from its own original initial state, not an
   // assigned target or an invented dribble/reception result.
   assert.equal(latest.eventCount,0);
   const forwardDistanceM=(shotSide==='home'?1:-1)*
    (latest.ball.position.x-startBallX);
   process.stdout.write('ME_628_LOCKED_SOLO_CARRY '+
    JSON.stringify({lockedPhase,shotSide,ticks:120,impulses,
     firstImpulseTick,forwardDistanceM,peakBallSpeedMps,maxPlayerSpeedMps,
     ballX:latest.ball.position.x})+'\\n');
   if(lockedPhase!=='control'){
    assert.ok(firstImpulseTick!==null&&firstImpulseTick<=6,
     'Moderate and Sprint kick the stationary ball immediately');
    assert.ok(forwardDistanceM>2.5,
     'Moderate and Sprint move the real Rapier ball forward in two seconds');
    assert.ok(maxPlayerSpeedMps>2.5,
     'Fixed-phase runner must accelerate rather than stall over the ball');
    assert.ok(peakBallSpeedMps<=(lockedPhase==='sprint'?8.7:6.2),
     'Real Rapier ball speed remains bounded by phase-specific design envelope');
   }
  }finally{lab.dispose();}
 }
});

// Solo means one original player has native colliders, not a hidden defender.
// Keep historical D-01 guards below on their original physical comparator.
// Current shared reference uses the maximum configured phase target.
function nativeReferenceCarrySpeedLimit(){
 const actor=INITIAL_PLAYERS.find(p=>p.id==='home-10');
 return Math.max(...SOLO_CARRY_PHASES.map(phase=>planNativeCarryPhaseImpulse({phase,player:{...actor,vx:0,vy:0},attackingSide:'home',ballVelocity:{x:0,y:0,z:0}}).calibratedTargetSpeedMps));
}
test('#628 solo Carry has one Rapier actor and repeated genuine shoe actions, HOME/AWAY',
 {timeout:100000},async()=>{
 const R=await initializeRapier(rapier);
 for(const side of ['home','away'])for(const variantIndex of [0,3]){
  const setup=smallSidedSetup('carry-solo',side,INITIAL_PLAYERS,{variantIndex});
  assert.deepEqual(setup.activeIds,[side+'-10']);
  const lab=createControlledActionLab(R,'carry-solo',{
   shotSide:side,variantIndex,bodyGuardEnabled:true
  });
  try{
   let carries=0,releaseRecontacts=0,playerSpeedSum=0,maximumBallSpeed=0,
    minimumObservedSpeed=Infinity;
   const observedPhases=new Set(),phaseTransitions=[];
   // LOC-08: read-only per-tick evidence for a slow live Carry. Emit only
   // on speed failure, in bounded chunks so no single log line is huge.
   const motionTrace=[];
   const rounded=n=>Number.isFinite(n)?Number(n.toFixed(5)):null;
   let maxObservedActorSpeedMps=0,maxObservedGapM=0,maxObservedBallSpeedMps=0;
   let paceEligibleTicks=0,spaceEligibleTicks=0;
   for(let tick=1;tick<=180;tick++){
    const f=lab.step();
    assert.deepEqual(f.smallSidedParticipants,[side+'-10']);
    const actor=f.observedMovementPlayers.find(p=>p.id===side+'-10');
    const speed=Math.hypot(actor.vx,actor.vy);
    assert.equal(f.soloCarryPhase.tick,f.physicsTick);
    assert.equal(f.soloCarryPhase.originalCanonicalPlayer,true);
    assert.equal(f.soloCarryPhase.originalRapierBall,true);
    maxObservedActorSpeedMps=Math.max(maxObservedActorSpeedMps,f.soloCarryPhase.playerSpeedMps);
    maxObservedGapM=Math.max(maxObservedGapM,f.soloCarryPhase.ballGapM);
    maxObservedBallSpeedMps=Math.max(maxObservedBallSpeedMps,f.soloCarryPhase.ballSpeedMps);
    if(f.soloCarryPhase.playerSpeedMps>=2.85)paceEligibleTicks++;
    if(f.soloCarryPhase.ballGapM>=0.46)spaceEligibleTicks++;
    observedPhases.add(f.soloCarryPhase.phase);
    if(f.soloCarryPhase.changed)
     phaseTransitions.push({tick:f.physicsTick,to:f.soloCarryPhase.phase});
    playerSpeedSum+=speed;minimumObservedSpeed=Math.min(minimumObservedSpeed,speed);
    const motion=f.smallSidedMovementDecisions.find(d=>d.id===side+'-10');
    const cycle=motion?.carryCycle;
    motionTrace.push([
     f.physicsTick,f.soloCarryPhase.phase,cycle?.stage??null,cycle?.witnessTick??null,
     rounded(actor.x),rounded(actor.y),rounded(actor.vx),rounded(actor.vy),
     rounded(f.ball.position.x),rounded(f.ball.position.y),
     rounded(f.ball.velocity.x),rounded(f.ball.velocity.y),
     rounded(f.soloCarryPhase.ballGapM),rounded(cycle?.requestedSpeedMps),
     rounded(cycle?.aheadM),rounded(cycle?.relativeForwardMps),
     rounded(cycle?.target?.x),rounded(cycle?.target?.y),
     cycle?.strikeReady??null,cycle?.rearRecovery??false,
     motion?.kind??null,f.starts.includes(side+'-10'),f.action?.action??null,
     rounded(f.action?.decisionContext?.nativeCarryTouch?.phaseProposal?.controlledTargetSpeedMps),
     f.nativeDribbleAudit.independentRecontacts
    ]);
    maximumBallSpeed=Math.max(maximumBallSpeed,Math.hypot(f.ball.velocity.x,f.ball.velocity.y));
    assert.equal(f.genuinePhysicalPlayerCount,1);
    assert.deepEqual(f.smallSidedNativeBodyGuard.selectedColliderIds,[side+'-10']);
    assert.deepEqual(f.smallSidedNativeBodyGuard.nativeOpposingTorsoPairs,[]);
    assert.ok(f.starts.every(id=>id===side+'-10'));
    assert.equal(f.nativeDribbleAudit.soloCarry,true);
    assert.equal(f.nativeDribbleAudit.defenderShoeStarts,0);
    assert.equal(f.nativeDribbleAudit.minimumRealDefenderBallGapM,null);
    assert.equal(f.nativeDribbleAudit.measuredPressureTicks,null);
    assert.equal(f.nativeDribbleAudit.minimumCanonicalSeparationM,null,
     'No fake 22-player separation in a true one-body LAB');
    assert.equal(f.officialMatchPossession,false);
    const decisions=projectActiveLabDecisions(f,lab.focus);
    assert.equal(decisions.length,1);
    assert.equal(decisions[0].id,side+'-10');
    assert.equal(decisions[0].kind,'carry-ball');
    assert.equal(decisions[0].carryPhase,f.soloCarryPhase.phase);
    assert.equal(decisions[0].blockedBy,null,
     'No ghost keeper or defender from inactive 22-player identities');
    if(f.action){
     carries++;
     assert.equal(f.action.playerId,side+'-10');
     assert.equal(f.action.action,'carry');
     assert.equal(f.action.appliedByRapier,true);
     assert.equal(f.action.actualPhysicsImpulseApplied,true);
     const d=f.action.decisionContext.nativeCarryTouch;
     assert.equal(d?.version,'me-628-native-carry-geometry-v1');assert.equal(d.actorId,side+'-10');assert.equal(d.tick,f.physicsTick);
     assert.equal(d.fromLiveOpponent,false);assert.ok(d.phaseProposal?.impulseNs);
     assert.ok(Math.abs(f.action.impulseNs.x-d.phaseProposal.impulseNs.x)<1e-8);
     assert.ok(Math.abs(f.ball.velocity.x)<=d.phaseProposal.controlledTargetSpeedMps+1e-5,'actual applied impulse respects the live phase target');
    }
    releaseRecontacts=f.nativeDribbleAudit.independentRecontacts;
    if(f.refereeEvidence?.lastEvent)break;
   }
   assert.ok(carries>=2,'One actor must truly carry using repeated Rapier impulses');
   assert.ok(releaseRecontacts>=1,'One actor must release and recontact the ball');
   assert.ok(observedPhases.has('control')&&observedPhases.has('moderate')&&
    observedPhases.has('sprint'),
    'Every genuine 3s solo carry trial should reach Control, Moderate, Sprint');
   assert.ok(phaseTransitions.length>=2&&phaseTransitions.length<=12,
    'Physical phases must switch with bounded, hysteretic motion');
   process.stdout.write('ME_628_SOLO_CARRY_SPEED_GUARD '+JSON.stringify({
    side,variantIndex,maxBallSpeedMps:maximumBallSpeed,
    meanPlayerSpeedMps:playerSpeedSum/180,carries,releaseRecontacts,
    peakSpeedWitness:lab.snapshot().nativeDribbleAudit.peakBallSpeedWitness
   })+'\\n');
   assert.ok(maximumBallSpeed<=nativeReferenceCarrySpeedLimit()+1e-6,
    'Current paired ball speed must respect the common reference phase target');
   if(playerSpeedSum/180<2.35){
    const fields=['tick','phase','stage','witnessTick','actorX','actorY','actorVx','actorVy',
     'ballX','ballY','ballVx','ballVy','gapM','requestedSpeedMps','aheadM','relativeForwardMps',
     'targetX','targetY','strikeReady','rearRecovery','movementKind','nativeStart','action',
     'actionTargetSpeedMps','recontacts'];
    console.log('ME_886_LOC08_SLOW_CARRY_HEADER '+JSON.stringify({
     side,variantIndex,meanPlayerSpeedMps:playerSpeedSum/180,requiredMeanMps:2.35,
     observedTicks:motionTrace.length,fields
    }));
    for(let i=0;i<motionTrace.length;i+=15)
     console.log('ME_886_LOC08_SLOW_CARRY_TRACE '+JSON.stringify({
      side,variantIndex,samples:motionTrace.slice(i,i+15)
     }));
   }
   assert.ok(playerSpeedSum/180>=2.35,
    'Solo movement should no longer appear stalled at walking pace');
   process.stdout.write('ME_628_SOLO_CARRY_REAL '+JSON.stringify({
    side,variantIndex,activePhysicalPlayers:1,carries,releaseRecontacts,
    averagePlayerSpeedMps:playerSpeedSum/180,minimumObservedSpeed,
    maxBallSpeedMps:maximumBallSpeed,
    phases:[...observedPhases],phaseTransitions,
    maxObservedActorSpeedMps,maxObservedGapM,maxObservedBallSpeedMps,
    paceEligibleTicks,spaceEligibleTicks,
    realBallForwardM:lab.snapshot().nativeDribbleAudit.ballForwardDistanceM
   })+'\\n');
  }finally{lab.dispose();}
 }
});


test('#628 60 native solo Carry variants preserve real speed, contact and phase safety',
 {timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const samples=[],sprintContactRegressions=[];
 let witnessedCarryChecks=0;
 const weakMotionTraces=[];
 for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const side of ['home','away']){
  const lab=createControlledActionLab(R,'carry-solo',{shotSide:side,
   variantIndex,bodyGuardEnabled:true});
  try{
   let maxBallSpeedMps=0,carries=0,maxLiftM=0,blockedTicks=0;
   const phases=new Set();let transitions=0,latest=null;
   const contactAudit=createCarryContactEpisodeAudit(side);
   const motionTrace=[];
   for(let tick=1;tick<=180;tick++){
    const priorAction=latest?.action;
    const f=lab.step();latest=f;contactAudit.observe(f);
    if(priorAction?.action==='carry'&&priorAction.playerId===side+'-10'&&priorAction.nativeShoeContactVerified===true&&priorAction.appliedByRapier===true&&priorAction.actualPhysicsImpulseApplied===true&&priorAction.decisionContext?.nativeCarryTouch?.phaseProposal){
     const motion=f.smallSidedMovementDecisions.find(d=>d.id===side+'-10');
     assert.equal(motion?.carryCycle?.witnessTick,priorAction.tick,'verified previous action must reach common automatic carry cycle');
     witnessedCarryChecks++;
    }
    const actor=f.observedMovementPlayers.find(p=>p.id===side+'-10');
    if(actor.blockedBy!==null)blockedTicks++;
    const speed=Math.hypot(f.ball.velocity.x,f.ball.velocity.y);
    maxBallSpeedMps=Math.max(maxBallSpeedMps,speed);
    maxLiftM=Math.max(maxLiftM,f.nativeDribbleAudit.peakGroundClearanceM);
    phases.add(f.soloCarryPhase.phase);
    if(f.soloCarryPhase.changed)transitions++;
    assert.deepEqual(f.smallSidedParticipants,[side+'-10']);
    assert.deepEqual(f.smallSidedNativeBodyGuard.nativeOpposingTorsoPairs,[]);
    assert.ok(f.starts.every(x=>x===side+'-10'));
    if(f.action?.appliedByRapier===true&&f.action?.actualPhysicsImpulseApplied===true)
     carries++;
    if(tick===1||tick%15===0||f.starts.length||f.soloCarryPhase.changed){
     const motion=f.smallSidedMovementDecisions.find(d=>d.id===side+'-10');
     motionTrace.push({tick,ball:f.ball.position,velocity:f.ball.velocity,actor:{x:actor.x,y:actor.y,vx:actor.vx,vy:actor.vy},
      phase:f.soloCarryPhase.phase,kind:motion?.kind,cycle:motion?.carryCycle??null,starts:f.starts,
      action:f.action?.action??null,forwardM:f.nativeDribbleAudit.ballForwardDistanceM});
    }
   }
   if(carries<2||latest.nativeDribbleAudit.independentRecontacts<1||latest.nativeDribbleAudit.ballForwardDistanceM<4)
    weakMotionTraces.push({side,variantIndex,trace:motionTrace});
   const contactReport=contactAudit.report();assert.equal(contactReport.ticks,180);
   console.log('ME-02 U-06f automatic contact episodes '+JSON.stringify({side,variantIndex,...contactReport}));
   // U-06g exact-head regression ceiling, not a physiological norm:
   // no continuous episode involving Sprint may exceed the certified
   // automatic matrix maximum of six samples / three post-START force ticks.
   for(const e of contactReport.episodes)if(e.phases.includes('sprint')&&(e.ticks>6||e.postStartForceTicks>3))
    sprintContactRegressions.push({side,variantIndex,startTick:e.startTick,ticks:e.ticks,postStartForceTicks:e.postStartForceTicks});
   samples.push({side,variantIndex,carries,maxBallSpeedMps,maxLiftM,
    blockedTicks,transitions,phases:[...phases],
    recontacts:latest.nativeDribbleAudit.independentRecontacts,
    ballForwardM:latest.nativeDribbleAudit.ballForwardDistanceM,
    peakSpeedWitness:latest.nativeDribbleAudit.peakBallSpeedWitness,
    maxRealActorBallGapM:latest.nativeDribbleAudit.maximumRealAttackerBallGapM,
    bothFeetActiveTicks:latest.nativeDribbleAudit.nativeBothFeetActiveTicks,
    physicalStartsWithoutCarry:latest.nativeDribbleAudit.nativeShoeStartsWithoutCarryImpulse,
    nonActionWithForceEvents:latest.nativeDribbleAudit.nonActionStartsWithNativeForceEvents,
    nonActionWithSolverContacts:latest.nativeDribbleAudit.nonActionStartsWithSolverContacts,
    nonActionWithGeometricContacts:latest.nativeDribbleAudit.nonActionStartsWithGeometricContacts,
    peakUnconvertedWorldDelta:latest.nativeDribbleAudit.peakNonActionWorldStepBallDeltaMps,
    physicalFootStarts:latest.nativeDribbleAudit.nativeLeftFootStarts+
     latest.nativeDribbleAudit.nativeRightFootStarts,
    actionTicks:latest.nativeDribbleAudit.actionTicks,
    realActionFeet:latest.nativeDribbleAudit.realActionFeet});
  }finally{lab.dispose();}
 }
 const maxBallSpeedMps=Math.max(...samples.map(x=>x.maxBallSpeedMps));
 const maxGroundLiftM=Math.max(...samples.map(x=>x.maxLiftM));
 const sprintSamples=samples.filter(x=>x.phases.includes('sprint')).length;
 const maxTransitions=Math.max(...samples.map(x=>x.transitions));
 const blockedSamples=samples.filter(x=>x.blockedTicks>0).length;
 const meanCarries=samples.reduce((t,x)=>t+x.carries,0)/samples.length;
 const distinctTouchIntervals=new Set(samples.flatMap(x=>x.actionTicks.slice(1)
  .map((tick,j)=>tick-x.actionTicks[j])));
 const meanPhysicalFootStarts=samples.reduce((t,x)=>t+x.physicalFootStarts,0)/
  samples.length;
 const weakSamples=samples.filter(x=>x.carries<2||x.recontacts<1||
  x.ballForwardM<4).map(x=>({side:x.side,variantIndex:x.variantIndex,
   carries:x.carries,recontacts:x.recontacts,forward:x.ballForwardM}));
 process.stdout.write('ME_628_SOLO_CARRY_60_TRIAL_MATRIX '+
  JSON.stringify({trials:samples.length,maxBallSpeedMps,maxGroundLiftM,
   sprintSamples,maxTransitions,blockedSamples,weakSamples,
   minimumForwardM:Math.min(...samples.map(x=>x.ballForwardM)),
   meanCarries,meanPhysicalFootStarts,
   meanPhysicalStartsWithoutCarry:samples.reduce((t,x)=>t+
    x.physicalStartsWithoutCarry,0)/samples.length,
   meanUnconvertedWithForceEvents:samples.reduce((t,x)=>t+
    x.nonActionWithForceEvents,0)/samples.length,
   meanUnconvertedWithSolverContacts:samples.reduce((t,x)=>t+
    x.nonActionWithSolverContacts,0)/samples.length,
   meanUnconvertedWithGeometricContacts:samples.reduce((t,x)=>t+
    x.nonActionWithGeometricContacts,0)/samples.length,
   maxUnconvertedWorldStepBallDeltaMps:Math.max(...samples.map(x=>
    x.peakUnconvertedWorldDelta)),
   meanBothFeetActiveTicks:samples.reduce((t,x)=>t+x.bothFeetActiveTicks,0)/
    samples.length,
   maxRealActorBallGapM:Math.max(...samples.map(x=>x.maxRealActorBallGapM)),
   distinctTouchIntervals:distinctTouchIntervals.size,
   fastest:samples.toSorted((a,b)=>b.maxBallSpeedMps-a.maxBallSpeedMps).slice(0,5)})+'\\n');
 for(const trace of weakMotionTraces)console.log('ME-02 U-23 weak Carry motion trace '+JSON.stringify(trace));
 assert.equal(samples.length,60);
 assert.ok(witnessedCarryChecks>0,'Automatic matrix must exercise genuine prior action handoff');
 assert.deepEqual(sprintContactRegressions,[],'U-06g certified Sprint contact release must not regress');
 assert.equal(blockedSamples,0,'Inactive canonical identities must never block solo Carry');
 assert.ok(sprintSamples>=45,'Sprint must emerge from genuine speed/gap cues in most variants');
 assert.ok(maxTransitions<=12,'Solo Carry phases must not flicker uncontrollably');
 assert.ok(maxBallSpeedMps<=nativeReferenceCarrySpeedLimit()+1e-6,
  'All 60 current paired trials must respect the common reference phase target');
 assert.ok(maxGroundLiftM<=0.015+1e-6,
  'All 60 real Rapier trials must keep ground ball lift below 1.5cm');
 assert.equal(weakSamples.length,0,'Every variant should physically carry with recontacts');
 assert.ok(meanCarries<5,'Native open-running contacts must be meaningfully less frequent than the prior ~6.05 actions/3s');
 assert.ok(distinctTouchIntervals.size>=3,
  'Real ball distance/relative speed must vary inter-touch timing, not act like a metronome');
 assert.ok(samples.every(x=>x.physicalFootStarts>=x.carries&&
  x.physicalFootStarts-x.carries===x.physicalStartsWithoutCarry),
  'Audit must reconcile all real physical STARTs and actual applied actions');
 assert.ok(samples.every(x=>x.nonActionWithForceEvents>=0&&
  x.nonActionWithForceEvents<=x.physicalStartsWithoutCarry&&
  x.nonActionWithSolverContacts>=0&&
  x.nonActionWithSolverContacts<=x.physicalStartsWithoutCarry&&
  x.nonActionWithGeometricContacts>=0&&
  x.nonActionWithGeometricContacts<=x.physicalStartsWithoutCarry&&
  Number.isFinite(x.peakUnconvertedWorldDelta)),
  'Read-only per-foot solver and world-step witnesses must reconcile for all 60 variants');
});

test('#628 historical solo Carry has one Rapier actor and repeated genuine shoe actions, HOME/AWAY',
 {timeout:100000},async()=>{
 const R=await initializeRapier(rapier);
 for(const side of ['home','away'])for(const variantIndex of [0,3]){
  const setup=smallSidedSetup('carry-solo',side,INITIAL_PLAYERS,{variantIndex});
  assert.deepEqual(setup.activeIds,[side+'-10']);
  const lab=createControlledActionLab(R,'carry-solo',{
   shotSide:side,variantIndex,bodyGuardEnabled:true,historicalCarryPhysics:true
  });
  try{
   let carries=0,releaseRecontacts=0,playerSpeedSum=0,maximumBallSpeed=0,
    minimumObservedSpeed=Infinity;
   const observedPhases=new Set(),phaseTransitions=[];
   let maxObservedActorSpeedMps=0,maxObservedGapM=0,maxObservedBallSpeedMps=0;
   let paceEligibleTicks=0,spaceEligibleTicks=0;
   for(let tick=1;tick<=180;tick++){
    const f=lab.step();
    assert.deepEqual(f.smallSidedParticipants,[side+'-10']);
    const actor=f.observedMovementPlayers.find(p=>p.id===side+'-10');
    const speed=Math.hypot(actor.vx,actor.vy);
    assert.equal(f.soloCarryPhase.tick,f.physicsTick);
    assert.equal(f.soloCarryPhase.originalCanonicalPlayer,true);
    assert.equal(f.soloCarryPhase.originalRapierBall,true);
    maxObservedActorSpeedMps=Math.max(maxObservedActorSpeedMps,f.soloCarryPhase.playerSpeedMps);
    maxObservedGapM=Math.max(maxObservedGapM,f.soloCarryPhase.ballGapM);
    maxObservedBallSpeedMps=Math.max(maxObservedBallSpeedMps,f.soloCarryPhase.ballSpeedMps);
    if(f.soloCarryPhase.playerSpeedMps>=2.85)paceEligibleTicks++;
    if(f.soloCarryPhase.ballGapM>=0.46)spaceEligibleTicks++;
    observedPhases.add(f.soloCarryPhase.phase);
    if(f.soloCarryPhase.changed)
     phaseTransitions.push({tick:f.physicsTick,to:f.soloCarryPhase.phase});
    playerSpeedSum+=speed;minimumObservedSpeed=Math.min(minimumObservedSpeed,speed);
    maximumBallSpeed=Math.max(maximumBallSpeed,Math.hypot(f.ball.velocity.x,f.ball.velocity.y));
    assert.equal(f.genuinePhysicalPlayerCount,1);
    assert.deepEqual(f.smallSidedNativeBodyGuard.selectedColliderIds,[side+'-10']);
    assert.deepEqual(f.smallSidedNativeBodyGuard.nativeOpposingTorsoPairs,[]);
    assert.ok(f.starts.every(id=>id===side+'-10'));
    assert.equal(f.nativeDribbleAudit.soloCarry,true);
    assert.equal(f.nativeDribbleAudit.defenderShoeStarts,0);
    assert.equal(f.nativeDribbleAudit.minimumRealDefenderBallGapM,null);
    assert.equal(f.nativeDribbleAudit.measuredPressureTicks,null);
    assert.equal(f.nativeDribbleAudit.minimumCanonicalSeparationM,null,
     'No fake 22-player separation in a true one-body LAB');
    assert.equal(f.officialMatchPossession,false);
    const decisions=projectActiveLabDecisions(f,lab.focus);
    assert.equal(decisions.length,1);
    assert.equal(decisions[0].id,side+'-10');
    assert.equal(decisions[0].kind,'carry-ball');
    assert.equal(decisions[0].carryPhase,f.soloCarryPhase.phase);
    assert.equal(decisions[0].blockedBy,null,
     'No ghost keeper or defender from inactive 22-player identities');
    if(f.action){
     carries++;
     assert.equal(f.action.playerId,side+'-10');
     assert.equal(f.action.action,'carry');
     assert.equal(f.action.appliedByRapier,true);
     assert.equal(f.action.actualPhysicsImpulseApplied,true);
     assert.equal(f.action.decisionContext.isolatedDribbleTouch.soloCarry,true);
     assert.equal(f.action.decisionContext.isolatedDribbleTouch.fromLiveOpponent,false);
    }
    releaseRecontacts=f.nativeDribbleAudit.independentRecontacts;
    if(f.refereeEvidence?.lastEvent)break;
   }
   assert.ok(carries>=2,'One actor must truly carry using repeated Rapier impulses');
   assert.ok(releaseRecontacts>=1,'One actor must release and recontact the ball');
   assert.ok(observedPhases.has('control')&&observedPhases.has('moderate')&&
    observedPhases.has('sprint'),
    'Every genuine 3s solo carry trial should reach Control, Moderate, Sprint');
   assert.ok(phaseTransitions.length>=2&&phaseTransitions.length<=12,
    'Physical phases must switch with bounded, hysteretic motion');
   process.stdout.write('ME_628_SOLO_CARRY_SPEED_GUARD '+JSON.stringify({
    side,variantIndex,maxBallSpeedMps:maximumBallSpeed,
    meanPlayerSpeedMps:playerSpeedSum/180,carries,releaseRecontacts,
    peakSpeedWitness:lab.snapshot().nativeDribbleAudit.peakBallSpeedWitness
   })+'\\n');
   assert.ok(maximumBallSpeed<=3.5+1e-6,
    'Solo original Rapier ball must stay below established D-01 3.5m/s design guard');
   assert.ok(playerSpeedSum/180>=2.35,
    'Solo movement should no longer appear stalled at walking pace');
   process.stdout.write('ME_628_SOLO_CARRY_REAL '+JSON.stringify({
    side,variantIndex,activePhysicalPlayers:1,carries,releaseRecontacts,
    averagePlayerSpeedMps:playerSpeedSum/180,minimumObservedSpeed,
    maxBallSpeedMps:maximumBallSpeed,
    phases:[...observedPhases],phaseTransitions,
    maxObservedActorSpeedMps,maxObservedGapM,maxObservedBallSpeedMps,
    paceEligibleTicks,spaceEligibleTicks,
    realBallForwardM:lab.snapshot().nativeDribbleAudit.ballForwardDistanceM
   })+'\\n');
  }finally{lab.dispose();}
 }
});


test('#628 historical 60 native solo Carry variants preserve real speed, contact and phase safety',
 {timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const samples=[];
 for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const side of ['home','away']){
  const lab=createControlledActionLab(R,'carry-solo',{shotSide:side,
   variantIndex,bodyGuardEnabled:true,historicalCarryPhysics:true});
  try{
   let maxBallSpeedMps=0,carries=0,maxLiftM=0,blockedTicks=0;
   const phases=new Set();let transitions=0,latest=null;
   for(let tick=1;tick<=180;tick++){
    const f=lab.step();latest=f;
    const actor=f.observedMovementPlayers.find(p=>p.id===side+'-10');
    if(actor.blockedBy!==null)blockedTicks++;
    const speed=Math.hypot(f.ball.velocity.x,f.ball.velocity.y);
    maxBallSpeedMps=Math.max(maxBallSpeedMps,speed);
    maxLiftM=Math.max(maxLiftM,f.nativeDribbleAudit.peakGroundClearanceM);
    phases.add(f.soloCarryPhase.phase);
    if(f.soloCarryPhase.changed)transitions++;
    assert.deepEqual(f.smallSidedParticipants,[side+'-10']);
    assert.deepEqual(f.smallSidedNativeBodyGuard.nativeOpposingTorsoPairs,[]);
    assert.ok(f.starts.every(x=>x===side+'-10'));
    if(f.action?.appliedByRapier===true&&f.action?.actualPhysicsImpulseApplied===true)
     carries++;
   }
   samples.push({side,variantIndex,carries,maxBallSpeedMps,maxLiftM,
    blockedTicks,transitions,phases:[...phases],
    recontacts:latest.nativeDribbleAudit.independentRecontacts,
    ballForwardM:latest.nativeDribbleAudit.ballForwardDistanceM,
    peakSpeedWitness:latest.nativeDribbleAudit.peakBallSpeedWitness,
    maxRealActorBallGapM:latest.nativeDribbleAudit.maximumRealAttackerBallGapM,
    bothFeetActiveTicks:latest.nativeDribbleAudit.nativeBothFeetActiveTicks,
    physicalStartsWithoutCarry:latest.nativeDribbleAudit.nativeShoeStartsWithoutCarryImpulse,
    nonActionWithForceEvents:latest.nativeDribbleAudit.nonActionStartsWithNativeForceEvents,
    nonActionWithSolverContacts:latest.nativeDribbleAudit.nonActionStartsWithSolverContacts,
    nonActionWithGeometricContacts:latest.nativeDribbleAudit.nonActionStartsWithGeometricContacts,
    peakUnconvertedWorldDelta:latest.nativeDribbleAudit.peakNonActionWorldStepBallDeltaMps,
    physicalFootStarts:latest.nativeDribbleAudit.nativeLeftFootStarts+
     latest.nativeDribbleAudit.nativeRightFootStarts,
    actionTicks:latest.nativeDribbleAudit.actionTicks,
    realActionFeet:latest.nativeDribbleAudit.realActionFeet});
  }finally{lab.dispose();}
 }
 const maxBallSpeedMps=Math.max(...samples.map(x=>x.maxBallSpeedMps));
 const maxGroundLiftM=Math.max(...samples.map(x=>x.maxLiftM));
 const sprintSamples=samples.filter(x=>x.phases.includes('sprint')).length;
 const maxTransitions=Math.max(...samples.map(x=>x.transitions));
 const blockedSamples=samples.filter(x=>x.blockedTicks>0).length;
 const meanCarries=samples.reduce((t,x)=>t+x.carries,0)/samples.length;
 const distinctTouchIntervals=new Set(samples.flatMap(x=>x.actionTicks.slice(1)
  .map((tick,j)=>tick-x.actionTicks[j])));
 const meanPhysicalFootStarts=samples.reduce((t,x)=>t+x.physicalFootStarts,0)/
  samples.length;
 const weakSamples=samples.filter(x=>x.carries<2||x.recontacts<1||
  x.ballForwardM<4).map(x=>({side:x.side,variantIndex:x.variantIndex,
   carries:x.carries,recontacts:x.recontacts,forward:x.ballForwardM}));
 process.stdout.write('ME_628_SOLO_CARRY_60_TRIAL_MATRIX '+
  JSON.stringify({trials:samples.length,maxBallSpeedMps,maxGroundLiftM,
   sprintSamples,maxTransitions,blockedSamples,weakSamples,
   minimumForwardM:Math.min(...samples.map(x=>x.ballForwardM)),
   meanCarries,meanPhysicalFootStarts,
   meanPhysicalStartsWithoutCarry:samples.reduce((t,x)=>t+
    x.physicalStartsWithoutCarry,0)/samples.length,
   meanUnconvertedWithForceEvents:samples.reduce((t,x)=>t+
    x.nonActionWithForceEvents,0)/samples.length,
   meanUnconvertedWithSolverContacts:samples.reduce((t,x)=>t+
    x.nonActionWithSolverContacts,0)/samples.length,
   meanUnconvertedWithGeometricContacts:samples.reduce((t,x)=>t+
    x.nonActionWithGeometricContacts,0)/samples.length,
   maxUnconvertedWorldStepBallDeltaMps:Math.max(...samples.map(x=>
    x.peakUnconvertedWorldDelta)),
   meanBothFeetActiveTicks:samples.reduce((t,x)=>t+x.bothFeetActiveTicks,0)/
    samples.length,
   maxRealActorBallGapM:Math.max(...samples.map(x=>x.maxRealActorBallGapM)),
   distinctTouchIntervals:distinctTouchIntervals.size,
   fastest:samples.toSorted((a,b)=>b.maxBallSpeedMps-a.maxBallSpeedMps).slice(0,5)})+'\\n');
 assert.equal(samples.length,60);
 assert.equal(blockedSamples,0,'Inactive canonical identities must never block solo Carry');
 assert.ok(sprintSamples>=45,'Sprint must emerge from genuine speed/gap cues in most variants');
 assert.ok(maxTransitions<=12,'Solo Carry phases must not flicker uncontrollably');
 assert.ok(maxBallSpeedMps<=3.5+1e-6,
  'All 60 real Rapier trials must respect 3.5m/s ground Carry ball guard');
 assert.ok(maxGroundLiftM<=0.015+1e-6,
  'All 60 real Rapier trials must keep ground ball lift below 1.5cm');
 assert.equal(weakSamples.length,0,'Every variant should physically carry with recontacts');
 assert.ok(meanCarries<5,'Native open-running contacts must be meaningfully less frequent than the prior ~6.05 actions/3s');
 assert.ok(distinctTouchIntervals.size>=3,
  'Real ball distance/relative speed must vary inter-touch timing, not act like a metronome');
 assert.ok(samples.every(x=>x.physicalFootStarts>=x.carries&&
  x.physicalFootStarts-x.carries===x.physicalStartsWithoutCarry),
  'Audit must reconcile all real physical STARTs and actual applied actions');
 assert.ok(samples.every(x=>x.nonActionWithForceEvents>=0&&
  x.nonActionWithForceEvents<=x.physicalStartsWithoutCarry&&
  x.nonActionWithSolverContacts>=0&&
  x.nonActionWithSolverContacts<=x.physicalStartsWithoutCarry&&
  x.nonActionWithGeometricContacts>=0&&
  x.nonActionWithGeometricContacts<=x.physicalStartsWithoutCarry&&
  Number.isFinite(x.peakUnconvertedWorldDelta)),
  'Read-only per-foot solver and world-step witnesses must reconcile for all 60 variants');
});

test('#628 paired real Rapier worlds: combined toe-length and recovery controls', 
 {timeout:240000,
  skip:process.env.FC_MATCH_ENGINE_DEEP_RESEARCH!=='1'},async()=>{
 const R=await initializeRapier(rapier);
 // The original and the known one-weak long-toe experiment are anchors.
 // Each combined trial modifies TWO genuine physical sources at once;
 // no nonphysical START suppression, post-step velocity cap or fake impulse.
 const arms=Object.freeze([
  {id:'baseline',length:1,recovery:1},
  {id:'long-toe-anchor',length:1.1,recovery:1},
  {id:'long-toe-short-recovery',length:1.1,recovery:0.85},
  {id:'long-toe-mild-short-recovery',length:1.1,recovery:0.925},
  {id:'long-toe-long-recovery',length:1.1,recovery:1.15},
  {id:'medium-toe-mild-short-recovery',length:1.075,recovery:0.925},
  {id:'medium-toe-short-recovery',length:1.075,recovery:0.85},
  {id:'small-toe-short-recovery',length:1.05,recovery:0.85},
  {id:'small-toe-default-recovery',length:1.05,recovery:1},
  {id:'small-toe-long-recovery',length:1.05,recovery:1.15}
 ]);
 const stats=Object.fromEntries(arms.map(v=>[v.id,{
  trials:0,starts:0,nonAction:0,actions:0,solverNonAction:0,
  forceNonAction:0,bothFeetTicks:0,peakSpeed:0,peakLift:0,
  minForward:Infinity,weakCases:[],speedCases:[],liftCases:[],
  maxGap:0,changedEndpoints:0,totalEndpointDelta:0,
  maxShoeStarts:0,realRecontacts:0
 }]));
 // Pair by actual initial state (ball + canonical 22-player frame), not by
 // imagined 'same subsequent ball path': separate original Rapier worlds
 // are allowed to diverge via real shoe->ball->player feedback.
 for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const side of ['home','away']){
  let baselineInitial=null,baselineEndpoint=null;
  for(const arm of arms){
   const lab=createControlledActionLab(R,'carry-solo',{
    shotSide:side,variantIndex,bodyGuardEnabled:true,
    historicalCarryPhysics:true,soloShoeLengthScale:arm.length,
    soloRecoveryStepScale:arm.recovery
   });
   try{
    const initial=lab.snapshot(),s=stats[arm.id];
    if(baselineInitial===null)baselineInitial=initial;
    else{
     assert.deepEqual(initial.ball,baselineInitial.ball,
      'One original ball start for all paired Rapier arms');
     assert.deepEqual(initial.observedMovementPlayers,
      baselineInitial.observedMovementPlayers,
      'One original canonical player start for all Rapier arms');
    }
    let actions=0,peakSpeed=0,peakLift=0,last=null;
    for(let tick=1;tick<=180;tick++){
     const f=lab.step();last=f;
     assert.equal(f.physicsTick,tick);
     const shoe=f.soloNativeFeet,dyn=shoe?.dynamics;
     assert.equal(shoe.independentColliders,2);
     assert.equal(dyn.tick,tick);
     assert.equal(shoe.geometrySource,'native-rapier-collider-width');
     assert.ok(Math.abs(shoe.physicalColliderHalfLengthM-
      0.105*arm.length)<1e-12);
     assert.ok(Math.abs(shoe.physicalColliderHalfWidthM-0.052)<1e-12);
     assert.equal(shoe.recoveryStepScale,arm.recovery);
     assert.equal(f.genuinePhysicalPlayerCount,1);
     assert.deepEqual(f.smallSidedParticipants,[side+'-10']);
     assert.deepEqual(f.smallSidedNativeBodyGuard.nativeOpposingTorsoPairs,[]);
     const speed=Math.hypot(f.ball.velocity.x,f.ball.velocity.y);
     peakSpeed=Math.max(peakSpeed,speed);
     peakLift=Math.max(peakLift,f.nativeDribbleAudit.peakGroundClearanceM);
     if(f.action?.action==='carry'){
      assert.equal(shoe.exclusivePhysicalStart,true);
      assert.equal(f.action.appliedByRapier,true);
      assert.equal(f.action.actualPhysicsImpulseApplied,true);
      actions++;
     }
    }
    const a=last.nativeDribbleAudit,non=a.nativeShoeStartsWithoutCarryImpulse;
    assert.equal(a.appliedCarryActions,actions);
    assert.equal(a.nativePhysicalShoeStarts,actions+non);
    assert.ok(a.nonActionStartsWithSolverContacts<=non);
    assert.ok(a.nonActionStartsWithNativeForceEvents<=non);
    s.trials++;
    s.starts+=a.nativePhysicalShoeStarts;
    s.nonAction+=non;
    s.actions+=actions;
    s.solverNonAction+=a.nonActionStartsWithSolverContacts;
    s.forceNonAction+=a.nonActionStartsWithNativeForceEvents;
    s.bothFeetTicks+=a.nativeBothFeetActiveTicks;
    s.peakSpeed=Math.max(s.peakSpeed,peakSpeed);
    s.peakLift=Math.max(s.peakLift,peakLift);
    s.minForward=Math.min(s.minForward,a.ballForwardDistanceM);
    s.maxGap=Math.max(s.maxGap,a.maximumRealAttackerBallGapM);
    s.maxShoeStarts=Math.max(s.maxShoeStarts,a.nativePhysicalShoeStarts);
    s.realRecontacts+=a.independentRecontacts;
    const caseId={side,variantIndex,actualCarries:actions,
     independentRecontacts:a.independentRecontacts,
     realBallForwardM:a.ballForwardDistanceM,
     peakBallSpeedMps:peakSpeed};
    if(actions<2||a.independentRecontacts<1||a.ballForwardDistanceM<4)
     s.weakCases.push(caseId);
    if(peakSpeed>3.5+1e-6)s.speedCases.push(caseId);
    if(peakLift>0.015+1e-6)s.liftCases.push(caseId);
    if(arm.id==='baseline')baselineEndpoint=last.ball;
    else{
     const d=Math.hypot(
      last.ball.position.x-baselineEndpoint.position.x,
      last.ball.position.y-baselineEndpoint.position.y);
     s.totalEndpointDelta+=d;
     if(d>0.0001)s.changedEndpoints++;
    }
   }finally{lab.dispose();}
  }
 }
 const base=stats.baseline;
 const summary=Object.fromEntries(arms.map(arm=>{
  const s=stats[arm.id],n=s.trials;
  return [arm.id,{
   trials:n,realToeLengthScale:arm.length,realRecoveryScale:arm.recovery,
   meanPhysicalShoeStarts:s.starts/n,
   meanAppliedCarryImpulses:s.actions/n,
   meanShoeStartsWithoutCarry:s.nonAction/n,
   meanSolverNonActionStarts:s.solverNonAction/n,
   meanForceEventNonActionStarts:s.forceNonAction/n,
   meanBothShoesActiveTicks:s.bothFeetTicks/n,
   meanIndependentRecontacts:s.realRecontacts/n,
   maxNativeShoeStarts:s.maxShoeStarts,
   peakBallSpeedMps:s.peakSpeed,maxGroundBallLiftM:s.peakLift,
   minBallForwardM:s.minForward,maxActorBallGapM:s.maxGap,
   weakCases:s.weakCases,speedBreaches:s.speedCases.length,
   liftBreaches:s.liftCases.length,
   meanEndpointDeltaM:s.totalEndpointDelta/n,
   changedEndpointTrials:s.changedEndpoints,
   eligibleForVisualReview:
    s.weakCases.length===0&&s.speedCases.length===0&&
    s.liftCases.length===0&&s.starts<base.starts&&
    s.actions<base.actions&&s.nonAction<=base.nonAction
  }];
 }));
 process.stdout.write('ME_628_SOLO_COMBINED_TOE_RECOVERY_COUNTERFACTUAL '+
  JSON.stringify(summary)+'\n');
 assert.equal(summary.baseline.trials,60);
 assert.equal(summary.baseline.weakCases.length,0);
 assert.equal(summary.baseline.speedBreaches,0);
 assert.equal(summary.baseline.liftBreaches,0);
 assert.ok(Math.abs(summary.baseline.meanPhysicalShoeStarts-9.1)<0.05);
 assert.ok(Math.abs(summary.baseline.meanAppliedCarryImpulses-
  4.866666666666666)<0.05);
 assert.equal(summary['long-toe-anchor'].weakCases.length,1,
  'Single-variable toe-length failure must be reproducible');
 for(const arm of arms.slice(1)){
  const s=summary[arm.id],data=stats[arm.id];
  assert.equal(s.trials,60);
  assert.equal(data.starts,data.actions+data.nonAction);
  assert.ok(s.changedEndpointTrials>0,
   'Counterfactual original Rapier ball trajectory should differ');
  assert.ok(s.meanEndpointDeltaM>0);
  assert.ok(s.meanSolverNonActionStarts<=s.meanShoeStartsWithoutCarry);
  assert.ok(s.meanForceEventNonActionStarts<=s.meanShoeStartsWithoutCarry);
 }
});


test('#628 genuine Sprint cadence/lateral-track 6s counterfactuals preserve default LAB',
 {timeout:300000,
  skip:process.env.FC_MATCH_ENGINE_DEEP_RESEARCH!=='1'},async()=>{
 const R=await initializeRapier(rapier);
 // 7 independent Rapier worlds from the exact same canonical player/ball
 // source, per selected HOME/AWAY V01-V30. Only the Sprint-phase physical
 // gait changes; Control/Moderate, shoe shape, actual ball, original player
 // movement, single action source, collision/force solver all remain real.
 const arms=Object.freeze([
  {id:'baseline',cadence:1,track:1},
  {id:'cadence-90',cadence:0.9,track:1},
  {id:'cadence-110',cadence:1.1,track:1},
  {id:'track-90',cadence:1,track:0.9},
  {id:'track-110',cadence:1,track:1.1},
  {id:'slow-wide',cadence:0.9,track:1.1},
  {id:'fast-narrow',cadence:1.1,track:0.9}
 ]);
 const fresh=()=>({
  trials:0,earlyStarts:0,earlyActions:0,earlyUnconverted:0,
  lateStarts:0,lateActions:0,lateUnconverted:0,
  overlaps:0,peakSpeed:0,peakLift:0,minForward:Infinity,
  meanGapSum:0,maxGap:0,lateForwardSum:0,firstHalfWeak:[],
  secondHalfWeak:[],speedBreaches:[],liftBreaches:[],stalls:[],
  earlyPhases:new Set(),latePhases:new Set(),endpointDeltas:[],
  nativeForceStarts:0,solverStarts:0,alternations:0,
  startReasonTotals:{
   simultaneousFootStarts:0,otherFootAlreadyActive:0,
   exclusiveActorStartNoImpulse:0,unreleasedSingleFootStart:0
  },handoffTotals:{
   oppositeFootEndStartSameTick:0,sameFootEndRestartSameTick:0,
   multipleFootEndStartSameTick:0,startWithoutMatchingSameTickEnd:0
  },actorOnsetTotal:0,completeReleaseTotal:0,releaseGapTotal:0,
  maxActualObservedGaitFrequencyHz:0,sprintPhaseCount:0
 });
 const stats=Object.fromEntries(arms.map(arm=>[arm.id,fresh()]));
 for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const side of ['home','away']){
  let expectedInitial=null,baselineEnd=null;
  for(const arm of arms){
   const lab=createControlledActionLab(R,'carry-solo',{
    shotSide:side,variantIndex,bodyGuardEnabled:true,
    historicalCarryPhysics:true,soloSprintCadenceScale:arm.cadence,
    soloSprintLateralTrackScale:arm.track
   });
   try{
    const start=lab.snapshot();
    if(expectedInitial===null)expectedInitial=start;
    else{
     assert.deepEqual(start.ball,expectedInitial.ball,
      'Paired real Rapier worlds start at exact same ball state');
     assert.deepEqual(start.observedMovementPlayers,
      expectedInitial.observedMovementPlayers,
      'Paired canonical 22-player frames start identically');
    }
    const st=stats[arm.id];
    let first=null,end=null,last=null,peakSpeed=0,peakLift=0,
     maxGap=0,earlyPhases=new Set(),latePhases=new Set();
    for(let tick=1;tick<=360;tick++){
     const f=lab.step();
     last=f;
     assert.equal(f.physicsTick,tick);
     assert.equal(f.nativeDribbleAudit.tick,tick);
     const foot=f.soloNativeFeet;
     assert.equal(foot.source,'rapier-physical-collider-events');
     assert.equal(foot.dynamics.tick,tick);
     assert.equal(foot.independentColliders,2);
     assert.equal(foot.sprintCadenceScale,arm.cadence);
     assert.equal(foot.sprintLateralTrackScale,arm.track);
     assert.equal(foot.physicalColliderHalfLengthM,0.105);
     assert.equal(foot.physicalColliderHalfWidthM,0.052);
     assert.equal(foot.recoveryStepScale,1);
     assert.ok(Number.isFinite(foot.nativeObservedGaitFrequencyHz));
     assert.equal(f.genuinePhysicalPlayerCount,1);
     assert.deepEqual(f.smallSidedParticipants,[side+'-10']);
     assert.deepEqual(f.smallSidedNativeBodyGuard.nativeOpposingTorsoPairs,[]);
     const phase=f.soloCarryPhase.phase;
     (tick<=180?earlyPhases:latePhases).add(phase);
     if(phase==='sprint')st.sprintPhaseCount++;
     st.maxActualObservedGaitFrequencyHz=Math.max(
      st.maxActualObservedGaitFrequencyHz,
      foot.nativeObservedGaitFrequencyHz);
     if(f.action?.action==='carry'){
      assert.equal(f.action.appliedByRapier,true);
      assert.equal(f.action.actualPhysicsImpulseApplied,true);
      assert.equal(foot.exclusivePhysicalStart,true);
     }
     const ballV=f.ball.velocity,speed=Math.hypot(ballV.x,ballV.y);
     peakSpeed=Math.max(peakSpeed,speed);
     peakLift=Math.max(peakLift,
      f.nativeDribbleAudit.peakGroundClearanceM);
     maxGap=Math.max(maxGap,
      f.nativeDribbleAudit.maximumRealAttackerBallGapM);
     if(tick===180){
      const a=f.nativeDribbleAudit;
      first={
       starts:a.nativePhysicalShoeStarts,
       actions:a.appliedCarryActions,
       nonAction:a.nativeShoeStartsWithoutCarryImpulse,
       recontacts:a.independentRecontacts,
       forward:a.ballForwardDistanceM
      };
      assert.equal(first.starts,first.actions+first.nonAction);
     }
    }
    const a=last.nativeDribbleAudit;
    end={
     starts:a.nativePhysicalShoeStarts,
     actions:a.appliedCarryActions,
     nonAction:a.nativeShoeStartsWithoutCarryImpulse,
     recontacts:a.independentRecontacts,
     forward:a.ballForwardDistanceM
    };
    assert.equal(end.starts,end.actions+end.nonAction);
    assert.ok(a.nonActionStartsWithNativeForceEvents<=end.nonAction);
    assert.ok(a.nonActionStartsWithSolverContacts<=end.nonAction);
    // 360-tick source-level diagnosis must reconcile each physical shoe
    // START and each phase with the actual original action authority.
    assert.equal(Object.values(a.nonActionStartReasons)
     .reduce((sum,n)=>sum+n,0),end.nonAction);
    assert.equal(Object.values(a.unreleasedSingleFootEndStartKinds)
     .reduce((sum,n)=>sum+n,0),
     a.nonActionStartReasons.unreleasedSingleFootStart);
    for(const phase of ['control','moderate','sprint'])
     assert.equal(Object.values(a.unreleasedHandoffKindsByPhase[phase])
      .reduce((sum,n)=>sum+n,0),
      a.nonActionReasonsByPhase[phase].unreleasedSingleFootStart);
    assert.equal(a.nativeActorContactOnsets>=end.actions,true);
    assert.equal(a.nativeActorFullReleaseEvents<=
     a.nativeActorContactOnsets,true);
    assert.equal(a.nativeActorStartsAfterFullRelease<=
     a.nativeActorFullReleaseEvents,true);
    assert.equal(['control','moderate','sprint'].reduce((sum,phase)=>
     sum+a.nativeStartsByPhase[phase].nativeShoeStarts,0),end.starts);
    assert.equal(['control','moderate','sprint'].reduce((sum,phase)=>
     sum+a.nativeStartsByPhase[phase].appliedCarry,0),end.actions);
    const later={
     starts:end.starts-first.starts,
     actions:end.actions-first.actions,
     nonAction:end.nonAction-first.nonAction,
     recontacts:end.recontacts-first.recontacts,
     forward:end.forward-first.forward
    };
    assert.equal(later.starts,later.actions+later.nonAction);
    const witness={side,variantIndex,earlyActions:first.actions,
     lateActions:later.actions,earlyRecontacts:first.recontacts,
     lateRecontacts:later.recontacts,earlyForwardM:first.forward,
     lateForwardM:later.forward,peakSpeedMps:peakSpeed};
    if(first.actions<2||first.recontacts<1||first.forward<4)
     st.firstHalfWeak.push(witness);
    if(later.actions<2||later.recontacts<1||later.forward<4)
     st.secondHalfWeak.push(witness);
    if(peakSpeed>3.5+1e-6)st.speedBreaches.push(witness);
    if(peakLift>0.015+1e-6)st.liftBreaches.push(witness);
    if(later.forward<=0||later.actions===0)st.stalls.push(witness);
    st.trials++;
    st.earlyStarts+=first.starts;
    st.earlyActions+=first.actions;
    st.earlyUnconverted+=first.nonAction;
    st.lateStarts+=later.starts;
    st.lateActions+=later.actions;
    st.lateUnconverted+=later.nonAction;
    st.overlaps+=a.nativeBothFeetActiveTicks;
    st.peakSpeed=Math.max(st.peakSpeed,peakSpeed);
    st.peakLift=Math.max(st.peakLift,peakLift);
    st.maxGap=Math.max(st.maxGap,maxGap);
    st.meanGapSum+=a.averageRealAttackerBallGapM;
    st.minForward=Math.min(st.minForward,end.forward);
    st.lateForwardSum+=later.forward;
    st.nativeForceStarts+=a.nonActionStartsWithNativeForceEvents;
    st.solverStarts+=a.nonActionStartsWithSolverContacts;
    st.alternations+=a.verifiedFootAlternations;
    for(const reason of Object.keys(st.startReasonTotals))
     st.startReasonTotals[reason]+=a.nonActionStartReasons[reason];
    for(const kind of Object.keys(st.handoffTotals))
     st.handoffTotals[kind]+=a.unreleasedSingleFootEndStartKinds[kind];
    st.actorOnsetTotal+=a.nativeActorContactOnsets;
    st.completeReleaseTotal+=a.nativeActorFullReleaseEvents;
    st.releaseGapTotal+=a.nativeActorStartsAfterFullRelease;
    for(const x of earlyPhases)st.earlyPhases.add(x);
    for(const x of latePhases)st.latePhases.add(x);
    if(arm.id==='baseline')baselineEnd=last.ball;
    else st.endpointDeltas.push(Math.hypot(
     last.ball.position.x-baselineEnd.position.x,
     last.ball.position.y-baselineEnd.position.y));
   }finally{lab.dispose();}
  }
 }
 const baseline=stats.baseline;
 const summary=Object.fromEntries(arms.map(arm=>{
  const st=stats[arm.id],n=st.trials;
  const starts=st.earlyStarts+st.lateStarts;
  const actions=st.earlyActions+st.lateActions;
  const nonAction=st.earlyUnconverted+st.lateUnconverted;
  return [arm.id,{
   trials:n,durationS:6,sprintCadenceScale:arm.cadence,
   sprintLateralTrackScale:arm.track,
   meanNativeStarts6s:starts/n,meanCarryActions6s:actions/n,
   meanNonActionStarts6s:nonAction/n,
   meanNativeStartsFirst3s:st.earlyStarts/n,
   meanCarryActionsFirst3s:st.earlyActions/n,
   meanNativeStartsLast3s:st.lateStarts/n,
   meanCarryActionsLast3s:st.lateActions/n,
   meanNonActionStartsLast3s:st.lateUnconverted/n,
   meanBothShoesActiveTicks:st.overlaps/n,
   meanNonActionWithForceEvent:st.nativeForceStarts/n,
   meanNonActionWithSolverContacts:st.solverStarts/n,
   meanVerifiedFootAlternations:st.alternations/n,
   meanNonActionReasons:Object.fromEntries(
    Object.entries(st.startReasonTotals).map(([reason,total])=>[
     reason,total/n
    ])),
   meanUnreleasedSingleFootEndStartKinds:Object.fromEntries(
    Object.entries(st.handoffTotals).map(([kind,total])=>[
     kind,total/n
    ])),
   meanNativeActorContactOnsets:st.actorOnsetTotal/n,
   meanCompleteNativeReleases:st.completeReleaseTotal/n,
   meanActorStartsAfterCompleteRelease:st.releaseGapTotal/n,
   maxGaitFrequencyHz:st.maxActualObservedGaitFrequencyHz,
   min6sBallForwardM:st.minForward,
   meanLateBallForwardM:st.lateForwardSum/n,
   peakBallSpeedMps:st.peakSpeed,peakGroundLiftM:st.peakLift,
   maxActorBallGapM:st.maxGap,meanActorBallGapM:st.meanGapSum/n,
   earlyPhases:[...st.earlyPhases],latePhases:[...st.latePhases],
   firstHalfWeakCount:st.firstHalfWeak.length,
   secondHalfWeakCount:st.secondHalfWeak.length,
   speedBreachCount:st.speedBreaches.length,
   liftBreachCount:st.liftBreaches.length,
   stallCount:st.stalls.length,
   weakExamples:st.firstHalfWeak.concat(st.secondHalfWeak).slice(0,5),
   speedExamples:st.speedBreaches.slice(0,5),
   meanEndpointDeltaFromDefaultM:st.endpointDeltas.length?
    st.endpointDeltas.reduce((x,y)=>x+y,0)/n:0,
   eligibleForVisualQA:st.firstHalfWeak.length===0&&
    st.secondHalfWeak.length===0&&st.speedBreaches.length===0&&
    st.liftBreaches.length===0&&st.stalls.length===0&&
    starts<baseline.earlyStarts+baseline.lateStarts&&
    actions<baseline.earlyActions+baseline.lateActions&&
    nonAction<=baseline.earlyUnconverted+baseline.lateUnconverted
  }];
 }));
 process.stdout.write('ME_628_SOLO_SPRINT_CADENCE_TRACK_6S '+JSON.stringify(summary)+'\n');
 assert.equal(summary.baseline.trials,60);
 assert.equal(summary.baseline.firstHalfWeakCount,0);
 assert.equal(summary.baseline.secondHalfWeakCount,0);
 assert.equal(summary.baseline.speedBreachCount,0);
 assert.equal(summary.baseline.liftBreachCount,0);
 assert.equal(summary.baseline.stallCount,0);
 assert.ok(Math.abs(summary.baseline.meanNativeStarts6s-17.1)<0.05);
 assert.ok(Math.abs(summary.baseline.meanCarryActions6s-10.4)<0.05);
 assert.ok(Math.abs(summary.baseline.meanNativeStartsLast3s-8.0)<0.05);
 for(const arm of arms){
  const st=stats[arm.id],s=summary[arm.id];
  assert.equal(s.trials,60);
  assert.equal(st.earlyStarts+st.lateStarts,
   st.earlyActions+st.lateActions+
   st.earlyUnconverted+st.lateUnconverted);
  assert.ok(s.meanNonActionWithSolverContacts<=s.meanNonActionStarts6s);
  assert.ok(s.meanNonActionWithForceEvent<=s.meanNonActionStarts6s);
  assert.ok(Math.abs(Object.values(s.meanNonActionReasons)
   .reduce((sum,n)=>sum+n,0)-s.meanNonActionStarts6s)<1e-8);
  assert.ok(Math.abs(Object.values(s.meanUnreleasedSingleFootEndStartKinds)
   .reduce((sum,n)=>sum+n,0)-
   s.meanNonActionReasons.unreleasedSingleFootStart)<1e-8);
  assert.ok(s.meanNativeActorContactOnsets>=s.meanCarryActions6s);
  assert.ok(s.meanCompleteNativeReleases<=s.meanNativeActorContactOnsets);
  assert.ok(s.earlyPhases.includes('sprint'));
  assert.ok(s.latePhases.includes('sprint'));
  if(arm.id!=='baseline'){
   assert.ok(s.meanEndpointDeltaFromDefaultM>0,
    'Changed native Sprint gait should change an actual Rapier ball replay');
  }
 }
});

 test('#628 recovery state stays internal and both tackle profiles remain selectable',()=>{
  const ui=readFileSync(new URL('../src/lab.mjs',import.meta.url),'utf8');
  const catalog=readFileSync(new URL('../src/canonical-scenario.mjs',import.meta.url),'utf8');
  assert.match(ui,/ARCHIVE_LAB_GROUPS:MODERN_LAB_GROUPS;/);
  assert.match(catalog,/action:dribble-1v1:standing/);assert.match(catalog,/action:dribble-1v1:sliding/);assert.match(catalog,/action:dribble-1v1:shoulder/);assert.match(catalog,/action:pass-pair:interception/);assert.match(catalog,/action:defender-1v1:block/);
  assert.doesNotMatch(ui,/Getting up/i);assert.doesNotMatch(catalog,/Getting up/i);
 });

test('UME-05M witnessed pass movement shares one direction-independent rolling interception planner',async()=>{
 const {planNativePassInterception,planDuelInterception}=await import('../src/isolated-dribble-touches.mjs');
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,other=team==='home'?'away':'home';
  const ballPosition={x:0,y:0,z:0.11};
  for(const [vx,vy] of [[dir*4,0],[-dir*4,0],[0,4],[0,-4]]){
   const ballVelocity={x:vx,y:vy,z:0};
   const passer={id:team+'-7',team,x:-vx,y:-vy};
   const recipient={id:team+'-9',team,x:vx*3,y:vy*3};
   const defender={id:other+'-8',team:other,x:vx*0.4,y:vy*0.4,vx:0,vy:0};
   const input={passer,recipient,defender,ballPosition,ballVelocity};
   const isolated=planNativePassInterception(input);
   const open=planNativeDefensiveIntervention({attacker:passer,recipient,defender,ballPosition,ballVelocity,context:'pass'});
   assert.ok(isolated?.reachable);
   assert.deepEqual(open.interception,isolated);
   assert.equal(open.decision.kind,'interception');
   assert.equal(open.decision.physicalContactProven,false);
   assert.ok(isolated.point.x*vx+isolated.point.y*vy>0);
   assert.ok(isolated.etaS>0&&isolated.etaS<=0.8);
   assert.equal(isolated.decisionOnly,true);
   assert.equal(planNativePassInterception({...input,recipient:null}),null);
   assert.equal(planNativePassInterception({...input,recipient:{...recipient,team:other}}),null);
   assert.equal(planNativePassInterception({...input,ballVelocity:{x:0,y:0,z:0}}),null);
   assert.equal(planNativePassInterception({...input,defender:{...defender,x:-vx,y:-vy}}),null);
   assert.equal(planNativeDefensiveIntervention({attacker:passer,defender,ballPosition,ballVelocity,context:'pass'}).decision.kind,'none');
   if(vx*dir<0.45)assert.equal(planDuelInterception({attackingSide:team,attacker:passer,defender,ballPosition,ballVelocity}),null);
  }
 }
});

test('UME-06D4B collective targets and goalkeeper geometry reflect X without swapping team or player identity',()=>{
 const players=[
  {id:'home-10',team:'home',role:'forward',x:27,y:1},
  {id:'home-9',team:'home',role:'forward',x:24,y:6},
  {id:'away-2',team:'away',role:'defender',x:31,y:2},
  {id:'away-3',team:'away',role:'defender',x:34,y:-4}];
 const keepers=[{id:'away-1',team:'away',role:'goalkeeper',x:48,y:1}];
 const mirror=p=>({...p,x:-p.x}),ball={x:28,y:1},v={x:2,y:0.4};
 for(const control of [null,{kind:'controlled',playerId:'home-10'},{kind:'controlled',playerId:'away-2'}]){
  const a=planNativeFootballMovement(players,ball,v,control,keepers);
  const b=planNativeFootballMovement(players.map(mirror),mirror(ball),mirror(v),control,keepers.map(mirror),-1);
  assert.deepEqual(Object.keys(a),Object.keys(b));
  for(const id of Object.keys(a)){
   assert.equal(a[id].kind,b[id].kind);
   assert.ok(Math.abs(a[id].target.x+b[id].target.x)<1e-8);
   assert.ok(Math.abs(a[id].target.y-b[id].target.y)<1e-8);
   assert.equal(a[id].coveredReceiverId,b[id].coveredReceiverId);
   assert.equal(b[id].officialPossession,false);
  }
 }
 for(const team of ['home','away']){
  const a=goalkeeperPosition(team,ball),b=goalkeeperPosition(team,mirror(ball),-1);
  assert.equal(a.x,-b.x);assert.equal(a.y,b.y);assert.equal(a.depthM,b.depthM);
 }
 const keeper={id:'away-1',team:'away',x:47,y:1},actor={id:'home-10',team:'home',x:45,y:1};
 const p={x:45.5,y:1,z:0.11},vel={x:1,y:0,z:0};
 const a=planNativeKeeperCloseDown(keeper,actor,p,vel),b=planNativeKeeperCloseDown(mirror(keeper),mirror(actor),mirror(p),mirror(vel),-1);
 assert.ok(a&&b);assert.equal(a.x,-b.x);assert.equal(a.y,b.y);
 assert.throws(()=>planNativeFootballMovement(players,ball,v,null,keepers,0),/polarity/);
});
test('UME-06D4B original mover reversed formation preparation is bounded and identity preserving; normal engine is not switched',()=>{
 const options={researchSmallSidedSituation:'full-field-native',researchSmallSidedSide:'home',researchCollectiveApproaches:true,researchSmallSidedBodyFeedback:true};
 const mover=createPlayerMovement(options);
 const before=mover.snapshot(),control={tick:0,kind:'loose',officialPossession:false};
 const placement={kind:'kickoff',assignedTeam:'away',takerId:'away-10',tick:0,spot:{x:0,y:0,z:0.11},deadBallPlacementOnly:true};
 const ball={x:0,y:0,z:0.11},v={x:0,y:0,z:0};
 const frame=mover.step(ball,null,null,v,null,false,false,null,null,null,control,placement,-1);
 assert.equal(frame.tick,1);
 for(const [i,p] of frame.players.entries()){
  assert.equal(p.id,before.players[i].id);assert.equal(p.team,before.players[i].team);
  assert.ok(Math.hypot(p.x-before.players[i].x,p.y-before.players[i].y)<=7/60+1e-7);
  const target=frame.smallSidedMovementDecisions.find(d=>d.id===p.id).target;
  const base=INITIAL_PLAYERS.find(q=>q.id===p.id);
  assert.ok(Math.abs(target.x-(p.id==='away-10'?0.10:-base.x))<1e-9);
  assert.equal(target.y,p.id==='away-10'?0:base.y);
 }
 assert.throws(()=>createPlayerMovement(options).step(ball,null,null,v,null,false,false,null,null,null,{tick:0,kind:'controlled',playerId:'home-10',officialPossession:false},null,-1),/Reversed movement/);
 assert.throws(()=>mover.step(ball,null,null,v,null,false,false,null,null,null,{tick:1,kind:'loose',officialPossession:false},placement,-1),/prior tick acknowledgment/);
});

test('UME-06D4C1 native action and defensive touch direction preserves actor and mirrored geometry',()=>{
 const mirror=p=>({...p,x:-p.x,...(Number.isFinite(p.vx)?{vx:-p.vx}:{})});
 const actor={id:'home-10',team:'home',role:'forward',x:29.6,y:0,vx:0,vy:0};
 const receiver={id:'home-9',team:'home',role:'forward',x:38,y:5,vx:0,vy:0};
 const rival={id:'away-2',team:'away',role:'defender',x:34,y:9,vx:0,vy:0};
 const ball={x:30,y:0,z:0.11},v={x:1,y:0,z:0};
 const actors=[actor,receiver,rival];
 const pass=chooseRecipient(actor,ball,actors),rev=chooseRecipient(mirror(actor),mirror(ball),actors.map(mirror),-1);
 assert.ok(pass&&rev);assert.equal(pass.player.id,rev.player.id);assert.equal(pass.forward,rev.forward);
 const a=planNativeCarryTouch({attacker:actor,attackingSide:'home',defender:rival,ballPosition:ball,ballVelocity:v});
 const b=planNativeCarryTouch({attacker:mirror(actor),attackingSide:'home',defender:mirror(rival),ballPosition:mirror(ball),ballVelocity:mirror(v),attackPolarity:-1});
 assert.ok(Math.abs(a.dx+b.dx)<1e-9);assert.ok(Math.abs(a.dy-b.dy)<1e-9);assert.equal(a.magnitudeNs,b.magnitudeNs);
 const keeper={id:'away-1',team:'away',role:'goalkeeper',x:48,y:0};
 const incoming={x:46,y:0,z:0.11},shot={x:10,y:0,z:0};
 assert.equal(eligibleLiveKeeperSave(keeper,incoming,shot),true);
 assert.equal(eligibleLiveKeeperSave(mirror(keeper),mirror(incoming),mirror(shot),-1),true);
 const blocker={...rival,x:32,y:0};
 const block=planNativeShotBlock({player:blocker,ball,velocity:shot}),reverseBlock=planNativeShotBlock({player:mirror(blocker),ball:mirror(ball),velocity:mirror(shot),attackPolarity:-1});
 assert.ok(block&&reverseBlock);assert.equal(block.actorId,reverseBlock.actorId);assert.equal(block.target.x,-reverseBlock.target.x);
 const defender={...rival,x:30.3,y:0.2},passer={...actor,x:25},recipient={...receiver,x:36};
 const touch=chooseNativePassInterceptionTouch({passer,recipient,defender,ballPosition:ball,ballVelocity:shot});
 const reverseTouch=chooseNativePassInterceptionTouch({passer:mirror(passer),recipient:mirror(recipient),defender:mirror(defender),ballPosition:mirror(ball),ballVelocity:mirror(shot),attackPolarity:-1});
 assert.ok(touch&&reverseTouch);assert.equal(touch.actorId,reverseTouch.actorId);
 assert.ok(Math.abs(touch.dx+reverseTouch.dx)<1e-9);assert.ok(Math.abs(touch.dy-reverseTouch.dy)<1e-9);
 // Pure selector inputs, NOT physical contact evidence.
 const players=INITIAL_PLAYERS.map(p=>p.id===actor.id?{...p,...actor}:p.id===receiver.id?{...p,...receiver}:{...p,x:p.team==='home'?-20:10,y:p.y});
 const frame=createPlayerMovement().snapshot();
 const select=(polarity,contacts=[actor.id])=>selectUniformAutonomousContactAction({tick:1,contactStarted:contacts,contactActive:contacts,
  playerFrame:{...frame,tick:1,players:polarity===1?players:players.map(mirror)},ballPosition:polarity===1?ball:mirror(ball),
  ballVelocity:polarity===1?v:mirror(v),ballRadiusM:0.11,allowPhysicalCarry:true,
  activePlayerIds:players.map(p=>p.id),nativeActionPolicy:true,collectiveControl:{tick:0,kind:'loose',officialPossession:false},
  attackPolarity:polarity});
 const normal=select(1),reversed=select(-1);
 assert.ok(normal&&reversed);assert.equal(normal.playerId,reversed.playerId);assert.equal(normal.action,reversed.action);
 assert.ok(Math.abs(normal.impulseNs.x+reversed.impulseNs.x)<1e-9);
 assert.ok(Math.abs(normal.impulseNs.y-reversed.impulseNs.y)<1e-9);
 assert.equal(normal.impulseNs.z,reversed.impulseNs.z);
 assert.equal(select(-1,[]),null);assert.equal(select(-1,[actor.id,receiver.id]),null);
});

test('UME-06D4C2 mirrored keeper hand geometry, distribution, slide and observed block preserve original team',()=>{
 const mirror=p=>({...p,x:-p.x,...(Number.isFinite(p.vx)?{vx:-p.vx}:{})});
 const keeper={id:'away-1',team:'away',role:'goalkeeper',x:48,y:0};
 const shot={position:{x:43,y:1,z:0.8},velocity:{x:18,y:0,z:3}};
 const reverseBall=b=>({position:mirror(b.position),velocity:mirror(b.velocity)});
 const a=planNativeKeeperDive(keeper,shot),b=planNativeKeeperDive(mirror(keeper),reverseBall(shot),-1);
 assert.ok(a&&b);assert.equal(a.target.x,-b.target.x);assert.equal(a.target.y,b.target.y);assert.equal(a.target.z,b.target.z);
 const attacker={id:'home-10',team:'home',role:'forward',x:47,y:0.2};
 const loose={position:{x:47.2,y:0.2,z:0.11},velocity:{x:1,y:0,z:0}};
 const q=planNativeKeeperChallenge(keeper,attacker,loose),s=planNativeKeeperChallenge(mirror(keeper),mirror(attacker),reverseBall(loose),-1);
 assert.ok(q&&s);assert.equal(q.target.x,-s.target.x);assert.equal(q.target.y,s.target.y);
 const evidence={team:'away',contact:true,ballPosition:{x:47.5,y:0,z:0.8},before:{x:2,y:0,z:0},after:{x:0.2,y:0,z:0},glovePosition:{x:47.5,y:0,z:0.8},gloveVelocity:{x:0,y:0,z:0}};
 const reversed={...evidence,...Object.fromEntries(['ballPosition','before','after','glovePosition','gloveVelocity'].map(k=>[k,mirror(evidence[k])])),attackPolarity:-1};
 assert.equal(eligibleKeeperGrip(evidence),true);assert.equal(eligibleKeeperGrip(reversed),true);
 assert.equal(eligibleKeeperGrip({...reversed,attackPolarity:1}),false);
 const dist=planNativeKeeperDistribution(keeper,evidence.ballPosition,[keeper]),rev=planNativeKeeperDistribution(mirror(keeper),reversed.ballPosition,[mirror(keeper)],-1);
 assert.equal(dist.kind,'clearance');assert.equal(rev.kind,'clearance');
 assert.equal(dist.desiredVelocity.x,-rev.desiredVelocity.x);assert.equal(dist.desiredVelocity.z,rev.desiredVelocity.z);
 const player={id:'away-2',team:'away',role:'defender',x:31,y:0.4,vx:-2,vy:-0.8,facingRad:Math.atan2(-0.8,-2)};
 const carrier={id:'home-10',team:'home',x:29.6,y:0};
 const ball={x:30,y:0,z:0.11},velocity={x:1,y:0,z:0};
 const slide=planSlidingTackle({attackingSide:'home',attacker:carrier,defender:player,ball,velocity});
 const reverseSlide=planSlidingTackle({attackingSide:'home',attacker:mirror(carrier),defender:{...mirror(player),facingRad:Math.atan2(player.vy,-player.vx)},ball:mirror(ball),velocity:mirror(velocity),attackPolarity:-1});
 assert.ok(slide&&reverseSlide);assert.equal(slide.actorId,reverseSlide.actorId);assert.equal(slide.target.x,-reverseSlide.target.x);
 const delivery={tick:1,kind:'shot',team:'home',playerId:carrier.id},pre={x:12,y:0,z:0},post={x:2,y:1,z:0};
 const block=observeNativeShotBlock({tick:2,delivery,players:[player],starts:[player.id],before:pre,after:post});
 const reverseBlock=observeNativeShotBlock({tick:2,delivery,players:[mirror(player)],starts:[player.id],before:mirror(pre),after:mirror(post),attackPolarity:-1});
 assert.ok(block?.blocked);assert.deepEqual(reverseBlock,block);
 assert.equal(observeNativeShotBlock({tick:2,delivery,players:[mirror(player)],starts:[],before:mirror(pre),after:mirror(post),attackPolarity:-1}),null);
});

test('AERIAL-01 bounded native head reach: actual same-world descending ball solver contact, no invented heading',async()=>{
 const R=await initializeRapier(rapier);
 const actor={id:'home-10',team:'home',role:'forward',x:0,y:0,vx:0,vy:0};
 assert.equal(planNativeAerialJump(actor,{position:{x:0,y:0,z:0.11},velocity:{x:0,y:0,z:0}}),null);
 assert.equal(planNativeAerialJump(actor,{position:{x:8,y:0,z:3},velocity:{x:0,y:0,z:-2}}),null);
 assert.equal(aerialHeadHeight(0),aerialHeadHeight(AERIAL_JUMP_TICKS));
 assert.ok(Math.abs(aerialHeadHeight(21)-2.27)<1e-9);
 function run(side,deadBall=false){
  const world=new R.World({x:0,y:0,z:-9.81});world.timestep=1/60;
  try{
   const p={...actor,id:side+'-10',team:side};
   const ball=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0,0,3).setLinvel(0,0,-2).setCcdEnabled(true));
   const collider=world.createCollider(R.ColliderDesc.ball(0.11).setMass(0.43),ball);
   const head=createNativeAerialHead(R,world,collider,p),samples=[];
   let contact=null;
   for(let t=1;t<=60;t++){
    head.prepare(p,t,{position:ball.translation(),velocity:ball.linvel()},deadBall);
    world.step();
    const state=head.observe(t);samples.push(state);
    assert.equal(state.physicalHeaderActionApplied,false);assert.equal(state.officialPossession,false);
    assert.ok(state.headPosition.z>=1.72-1e-6&&state.headPosition.z<=2.27+1e-6);
    if(state.contactStarted&&!contact)contact=state;
   }
   if(deadBall){assert.ok(samples.every(s=>!s.jumping&&!s.contact));return null;}
   assert.ok(contact?.actualNativeSolverContact,'actual original Rapier head solver contact required');
   assert.equal(contact.actorId,p.id);assert.ok(samples.some(s=>s.jumpStarted));
   assert.ok(samples.some(s=>s.tick>42&&!s.jumping));
   return contact.tick;
  }finally{world.free();}
 }
 const home=run('home'),away=run('away');assert.equal(home,away);assert.equal(run('home',true),null);
 process.stdout.write('ME_628_AERIAL01_HEAD '+JSON.stringify({homeContactTick:home,awayContactTick:away})+'\n');
});
test('AERIAL-01 core integration enables native heads only on guarded collective research; grounded replay stays grounded',async()=>{
 const R=await initializeRapier(rapier),id='full-field-native',side='home';
 const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS);
 assert.throws(()=>createEngine(R,fixture.ball,{diagnosticNativeAerialEnabled:true}),/guarded collective/);
 const engine=createEngine(R,fixture.ball,{diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,diagnosticSmallSidedBodyGuardEnabled:true,
  diagnosticSmallSidedBodyFeedbackEnabled:true,diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,diagnosticNativeAerialEnabled:true});
 try{
  const mover=createPlayerMovement({researchSmallSidedSituation:id,researchSmallSidedSide:side,researchSmallSidedBodyFeedback:true,researchCollectiveApproaches:true});
  const initial=engine.snapshot(),frame=mover.step(initial.ball.position,null,null,initial.ball.velocity,null,false,false,null,null,null,engine.collectiveControlSnapshot());
  engine.step(frame);
  const body=engine.smallSidedBodyGuardSnapshot();
  assert.equal(body.aerial.length,60);
  const head=body.aerial.filter(s=>s.version==='me-628-native-aerial-head-v1');
  assert.equal(head.length,20);
  for(const surface of ['chest','foot']){
   const samples=body.aerial.filter(s=>s.surface===surface);
   assert.equal(samples.length,20);
   assert.deepEqual(new Set(samples.map(s=>s.actorId)),new Set(head.map(s=>s.actorId)));
  }
  assert.deepEqual(body.headBallContacts??[],[]);assert.deepEqual(body.headBallStarts,[]);
  assert.deepEqual(body.aerialControlContacts??[],[]);assert.deepEqual(body.aerialControlStarts,[]);
  assert.ok(body.aerial.every(s=>s.tick===1&&!s.jumping&&!s.contact&&s.sameOriginalRapierWorld));
  mover.reconcileSmallSidedNativeBodyResponse(body);engine.acknowledgeSmallSidedBodyFeedback(mover.snapshot());
 }finally{engine.dispose();}
});

test('AERIAL-02 common header decision uses live goal/pass/clearance geometry and mirrored ends',()=>{
 const ball={x:45,y:0,z:2.1},v={x:0,y:0,z:-2};
 const actor={id:'home-10',team:'home',role:'forward',x:45,y:0};
 const shot=chooseNativeHeaderIntent(actor,ball,v,[actor]);
 assert.equal(shot.action,'shot');assert.equal(shot.target.x,52.5);assert.ok(shot.desiredVelocity.x>0);
 const mate={id:'home-9',team:'home',role:'forward',x:14,y:5};
 const mid={...actor,x:0},pass=chooseNativeHeaderIntent(mid,{...ball,x:0},v,[mid,mate]);
 assert.equal(pass.action,'pass');assert.equal(pass.recipientId,mate.id);
 const defender={...actor,x:-42},rival={id:'away-10',team:'away',role:'forward',x:-41,y:2};
 const clear=chooseNativeHeaderIntent(defender,{...ball,x:-42},v,[defender,rival]);
 assert.equal(clear.action,'clearance');assert.ok(clear.desiredVelocity.x>0);
 const mirror=p=>({...p,x:-p.x});
 const reversed=chooseNativeHeaderIntent(mirror(actor),mirror(ball),mirror(v),[mirror(actor)],-1);
 assert.equal(reversed.action,'shot');assert.equal(reversed.target.x,-shot.target.x);assert.equal(reversed.desiredVelocity.x,-shot.desiredVelocity.x);
 assert.equal(chooseNativeHeaderIntent(actor,{...ball,z:0.11},v,[actor]),null);
});
test('AERIAL-02 original full-field core consumes a descending ball head START with one bounded native redirect',async()=>{
 const R=await initializeRapier(rapier),id='full-field-native',side='home';
 const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS),actor=fixture.staged.find(p=>p.id==='home-10');
 const engine=createEngine(R,{preset:'drop',seed:'aerial02-native',x:actor.x,y:actor.y,z:2.89,vx:0,vy:0,vz:-2},{
  diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,diagnosticSmallSidedBodyGuardEnabled:true,
  diagnosticSmallSidedBodyFeedbackEnabled:true,diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,diagnosticNativeAerialEnabled:true});
 try{
  const mover=createPlayerMovement({researchSmallSidedSituation:id,researchSmallSidedSide:side,researchSmallSidedBodyFeedback:true,researchCollectiveApproaches:true});
  let hit=null;
  for(let tick=1;tick<=90;tick++){
   const prior=engine.snapshot(),frame=mover.step(prior.ball.position,null,null,prior.ball.velocity,null,false,false,null,null,null,engine.collectiveControlSnapshot());
   const physics=engine.step(frame),body=engine.smallSidedBodyGuardSnapshot(),action=engine.uniformAutonomousActionSnapshot();
   mover.reconcileSmallSidedNativeBodyResponse(body);engine.acknowledgeSmallSidedBodyFeedback(mover.snapshot());
   if(action?.nativeExclusiveHeadStart){
    assert.deepEqual(body.headBallStarts,[action.playerId]);assert.deepEqual(body.headBallContacts,[action.playerId]);
    assert.deepEqual(engine.footContactSnapshot().active,[]);
    assert.equal(action.tick,tick);assert.equal(action.actualPhysicsImpulseApplied,true);
    assert.ok(Math.hypot(...Object.values(action.impulseNs))<=5+1e-8);
    assert.ok(Math.hypot(action.after.x-action.before.x,action.after.y-action.before.y,action.after.z-action.before.z)>0.01);
    assert.deepEqual(physics.ball.velocity,action.after);
    assert.equal(engine.nativeMatchRefereeSnapshot().lastVerifiedTouch?.playerId??engine.nativeMatchRefereeSnapshot().lastTouch?.playerId,action.playerId);
    hit=action;break;
   }
  }
  assert.ok(hit,'genuine full-field head redirect required');
  process.stdout.write('ME_628_AERIAL02_HEADER '+JSON.stringify({tick:hit.tick,actor:hit.playerId,action:hit.action,impulse:hit.impulseNs})+'\n');
 }finally{engine.dispose();}
});

test('AERIAL-02C empty opposing team has finite open lanes, not invalid affordances',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1;
  const ids=[side+'-10',side+'-9'];
  const players=INITIAL_PLAYERS.map(p=>p.id===ids[0]?{...p,x:dir*27,y:28}:p.id===ids[1]?{...p,x:dir*45,y:4}:p);
  const mover=createPlayerMovement();
  const frame={...mover.snapshot(),tick:1,players};
  const input={tick:1,contactStarted:[ids[0]],contactActive:[ids[0]],playerFrame:frame,
   ballPosition:{x:dir*27,y:28,z:0.11},ballVelocity:{x:0,y:0,z:0},ballRadiusM:0.11,
   allowPhysicalCarry:true,nativeActionPolicy:true,activePlayerIds:ids,
   collectiveControl:{tick:0,kind:'loose',officialPossession:false}};
  const cross=selectUniformAutonomousContactAction(input);
  assert.equal(cross.action,'cross');assert.equal(cross.recipientId,ids[1]);
  assert.equal(cross.crossTarget.laneClearanceM,150);
  assert.equal(selectUniformAutonomousContactAction({...input,contactStarted:[],contactActive:[]}),null);
  assert.equal(selectUniformAutonomousContactAction({...input,contactStarted:ids,contactActive:ids}),null);
  const blockedPlayers=players.map(q=>q.id===(side==='home'?'away-2':'home-2')?{...q,x:dir*36,y:16}:q);
  const blocked=selectUniformAutonomousContactAction({...input,playerFrame:{...frame,players:blockedPlayers},activePlayerIds:[...ids,side==='home'?'away-2':'home-2']});
  assert.notEqual(blocked?.action,'cross','real opposing obstruction must remain effective');
 }
});
test('AERIAL-02 LAB all 30 mirrored starts require a genuine cross before the recipient head redirect', {timeout:120000},async()=>{
 const R=await initializeRapier(rapier),counts={cross:0,header:0,shot:0,pass:0,clearance:0},misses=[];
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const fixture=smallSidedSetup('header-pair',side,INITIAL_PLAYERS,{variantIndex});
  const lab=createControlledActionLab(R,'header-pair',{shotSide:side,variantIndex});
  const replay=createControlledActionLab(R,'header-pair',{shotSide:side,variantIndex});
  try{
   assert.equal(lab.snapshot().genuinePhysicalPlayerCount,2);assert.deepEqual(lab.focus,fixture.activeIds);
   assert.equal(fixture.ball.z,0);assert.equal(lab.snapshot().ball.velocity.z,0);
   const target=fixture.staged.find(p=>p.id===side+'-9'),dir=side==='home'?1:-1;
   assert.ok(dir*(target.x-fixture.ball.x)>=17,'deeper goalward delivery');
   assert.ok(target.y*fixture.ball.y<0,'cross towards opposite side of goal');
   assert.ok(Math.hypot(target.x-fixture.ball.x,target.y-fixture.ball.y)>=33);
   let cross=null,header=null,airborne=false,descending=false;
   for(let tick=1;tick<=240;tick++){
    const a=lab.step(),b=replay.step();assert.deepEqual(a.ball,b.ball);assert.deepEqual(a.action,b.action);
    assert.equal(a.officialMatchResult,null);
    if(a.action?.action==='cross'&&!cross){
     assert.equal(a.action.playerId,side+'-10');assert.equal(a.action.recipientId,side+'-9');
     assert.deepEqual(a.starts,[a.action.playerId]);assert.equal(a.action.actualPhysicsImpulseApplied,true);
     assert.equal(a.action.isolatedCrossCalibration.targetZ,1.95);
     cross=a.action;counts.cross++;
    }
    if(cross&&a.ball.position.z>1.55)airborne=true;
    if(airborne&&a.ball.velocity.z<0)descending=true;
    if(a.headerAudit){
     assert.ok(cross&&airborne&&descending);assert.ok(a.headerAudit.tick>cross.tick);
     assert.equal(a.action.playerId,side+'-9');assert.equal(a.starts.length,0);
     assert.deepEqual(a.smallSidedNativeBodyGuard.headBallStarts,[a.action.playerId]);
     assert.equal(a.action.actualPhysicsImpulseApplied,true);header=a.action;counts.header++;counts[header.action]++;break;
    }
   }
   if(!cross||!header)misses.push({side,variantIndex,cross:cross?.tick??null,airborne,descending});
  }finally{lab.dispose();replay.dispose();}
 }
 process.stdout.write('ME_628_HEADER_FROM_CROSS '+JSON.stringify({counts,misses})+'\n');
 assert.deepEqual(misses,[],'all original cross-to-header sequences required');
});

// AERIAL-03: decision evidence, native surface contact and one bounded cushion.
test('AERIAL-03 shared chest and raised foot reject unreachable, ascending and dead-ball contacts',async()=>{
 const R=await initializeRapier(rapier);
 for(const surface of ['chest','foot']){
  const z=surface==='chest'?1.35:0.85,actor={id:'home-10',team:'home',role:'forward',x:0,y:0,vx:0,vy:0};
  const sample={position:{x:0.12,y:0,z:z+0.25},velocity:{x:0,y:0,z:-2}};
  assert.ok(planNativeAerialControl(actor,sample,surface));
  assert.equal(planNativeAerialControl(actor,{...sample,position:{...sample.position,x:10}},surface),null);
  assert.equal(planNativeAerialControl(actor,{...sample,velocity:{...sample.velocity,z:2}},surface),null);
  const cushion=planNativeAerialCushion({surface,incoming:sample.velocity,velocity:{x:3,y:0,z:-2},massKg:0.43,actor});
  assert.ok(cushion);assert.ok(Math.hypot(...Object.values(cushion.impulseNs))<=5+1e-8);assert.equal(cushion.officialPossession,false);
  assert.equal(planNativeAerialCushion({surface,incoming:{x:0,y:0,z:2},velocity:{x:3,y:0,z:-2},massKg:0.43,actor}),null);
 }
});
test('AERIAL-08C slow descending foot reach adapts height within the original 3D extension budget',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,actor={id:side+'-10',team:side,role:'forward',x:0,y:0,vx:dir*2.55,vy:0};
  const ball={position:{x:dir*0.546,y:0,z:1.193},velocity:{x:dir*2.898,y:0,z:-1.463}};
  const plan=planNativeAerialControl(actor,ball,'foot');
  assert.ok(plan);assert.ok(plan.targetZ>0.92&&plan.targetZ<=0.97+1e-8);
  assert.ok(Math.hypot(plan.dx,plan.dy,plan.targetZ-0.85)<=0.62+1e-8);
  assert.ok(dir*plan.dx>0);
  // Same instantaneous ball position but a fast delivery and similarly
  // moving receiver: retain the normal raised-foot contact height.
  const fast=planNativeAerialControl({...actor,vx:dir*12},{...ball,velocity:{x:dir*12,y:0,z:-1.463}},'foot');
  assert.ok(fast);assert.equal(fast.targetZ,0.85);
  assert.equal(planNativeAerialControl(actor,{...ball,velocity:{...ball.velocity,z:1}},'foot'),null);
 }
});
test('AERIAL-03 LABs use actual mirrored cross/chest and descending foot contacts, no granted possession',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 for(const id of ['chest-control','aerial-foot-control'])for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const lab=createControlledActionLab(R,id,{shotSide:side,variantIndex});
  try{
   if(id==='aerial-foot-control'){
    const setup=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
    const dir=side==='home'?1:-1;
    assert.ok(Math.hypot(dir*52.5-setup.ball.x,setup.ball.y)>30,'isolated reception starts outside shooting range');
   }
   let hit=null;
   const trace={reachTicks:0,solverStarts:0,ambiguousStarts:0,exclusiveWithoutImpulse:0,firstStart:null,closestPlanned:null,closestDescending:null,firstCompetingContact:null};
   for(let tick=1;tick<=300;tick++){
    const a=lab.step(),body=a.smallSidedNativeBodyGuard;
    const actorId=side+(id==='chest-control'?'-9':'-10');
    const sample=body.aerial.find(s=>s.actorId===actorId&&s.surface===(id==='chest-control'?'chest':'foot'));
    if(sample){
     assert.ok(Number.isFinite(sample.centreGapM)&&sample.centreGapM>=0);
     const detail=()=>({tick,gapM:sample.centreGapM,planned:sample.reachPlanned,preBall:sample.incomingPosition,
      incoming:sample.incomingVelocity,surface:sample.surfacePosition,ball:sample.ballCentre,
      actor:a.observedMovementPlayers.find(p=>p.id===actorId),shoeStarts:a.starts,lowerLegContacts:body.lowerLegBallContacts,
      action:a.action?.action??null});
     if(sample.reachPlanned){
      trace.reachTicks++;
      if(!trace.closestPlanned||sample.centreGapM<trace.closestPlanned.gapM)trace.closestPlanned=detail();
     }
     if(sample.incomingVelocity.z<-0.15&&Math.abs(sample.incomingPosition.z-(id==='chest-control'?1.35:0.85))<=0.4){
      if(!trace.closestDescending||sample.centreGapM<trace.closestDescending.gapM)trace.closestDescending=detail();
      if(!trace.firstCompetingContact&&(a.starts.length||body.lowerLegBallContacts.length))trace.firstCompetingContact=detail();
     }
    }
    if(sample?.contactStarted){
     trace.solverStarts++;
     const ambiguous=body.aerial.filter(s=>s.contact).length!==1||a.starts.length>0||body.lowerLegBallContacts.length>0;
     if(ambiguous)trace.ambiguousStarts++;
     else if(!a.action?.nativeExclusiveAerialControlStart)trace.exclusiveWithoutImpulse++;
     if(!trace.firstStart)trace.firstStart={tick,incoming:sample.incomingVelocity,ball:a.ball.position,velocity:a.ball.velocity,ambiguous,action:a.action?.action??null};
    }
    if(a.aerialControlAudit){
     hit=a.aerialControlAudit;
     assert.equal(hit.surface,id==='chest-control'?'chest':'foot');
     assert.equal(hit.playerId,side+(id==='chest-control'?'-9':'-10'));
     assert.equal(hit.nativeExclusiveAerialControlStart,true);assert.equal(hit.actualNativeSolverContact,true);
     assert.equal(hit.actualPhysicsImpulseApplied,true);assert.equal(hit.officialPossession,false);
     assert.equal(a.collectiveControl.kind,'loose');assert.deepEqual(a.starts,[]);
     assert.ok(Math.hypot(...Object.values(hit.impulseNs))<=5+1e-8);
     if(id==='chest-control')assert.ok(a.headerCrossAudit&&a.headerCrossAudit.tick<hit.tick);
     break;
    }
   }
   rows.push({id,side,variantIndex,tick:hit?.tick??null,...(hit?{}:{trace})});
  }finally{lab.dispose();}
 }
 process.stdout.write('ME_628_AERIAL_CONTROL '+JSON.stringify(rows)+'\\n');
 assert.ok(rows.every(r=>r.tick!==null),JSON.stringify(rows.filter(r=>r.tick===null)));
});

test('AERIAL-04 pursuit and exclusive contact arbitration are independent of team and input order',()=>{
 const players=[{id:'home-10',team:'home',role:'forward',x:-0.7,y:0,vx:0,vy:0},{id:'away-2',team:'away',role:'defender',x:1.2,y:0,vx:0,vy:0}];
 const p={x:0,y:0,z:3.8},v={x:0,y:0,z:-0.4};
 const plans=planNativeAerialContest(players,p,v);
 assert.deepEqual(plans,planNativeAerialContest([...players].reverse(),p,v));
 assert.equal(Object.keys(plans).length,2);
 assert.deepEqual(plans['home-10'].target,plans['away-2'].target);
 const hit=id=>({version:'me-628-native-aerial-head-v1',actorId:id,team:id.split('-')[0],tick:10,contact:true,contactStarted:true,actualNativeSolverContact:true,sameOriginalRapierWorld:true});
 const a=hit('home-10'),b=hit('away-2');
 assert.equal(exclusiveNativeAerialStart([a]),a);
 assert.equal(exclusiveNativeAerialStart([a,b]),null);
 assert.equal(exclusiveNativeAerialStart([a],['away-2'],['away-2']),null);
 assert.equal(exclusiveNativeAerialStart([a],[],[],true),null);
 const close=[players[0],{...players[1],x:0.7}];
 const action={tick:10,playerId:a.actorId,nativeExclusiveHeadStart:true,appliedByRapier:true,actualPhysicsImpulseApplied:true};
 assert.equal(observeNativeAerialDuel({tick:10,evidence:[a],players:close,action}).actorId,a.actorId);
 assert.equal(observeNativeAerialDuel({tick:10,evidence:[a,b],players:close,action}).actorId,null);
 assert.equal(observeNativeAerialDuel({tick:10,evidence:[a],players:close,action:null}).actorId,null);
});
test('AERIAL-04 mirrored native duel variants never award an unobserved winner',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const lab=createControlledActionLab(R,'aerial-duel',{shotSide:side,variantIndex});
  try{
   assert.equal(lab.snapshot().genuinePhysicalPlayerCount,2);
   assert.deepEqual(new Set(lab.focus),new Set([side+'-10',(side==='home'?'away':'home')+'-2']));
   let observed=null,attempts=new Set();
   for(let tick=1;tick<=120;tick++){
    const frame=lab.step(),body=frame.smallSidedNativeBodyGuard;
    for(const sample of body.aerial)if(sample.jumpStarted)attempts.add(sample.actorId);
    if(frame.action?.nativeExclusiveHeadStart){
     assert.deepEqual(body.headBallStarts,[frame.action.playerId]);
     assert.deepEqual(body.headBallContacts,[frame.action.playerId]);
     assert.deepEqual(frame.starts,[]);
    }
    if(frame.aerialDuelAudit){
     observed=frame.aerialDuelAudit;
     assert.equal(observed.officialPossession,false);
     assert.equal(observed.officialMatchResult,null);
     if(observed.actorId)assert.equal(frame.action.playerId,observed.actorId);
     break;
    }
   }
   rows.push({side,variantIndex,attempts:[...attempts],observed});
  }finally{lab.dispose();}
 }
 process.stdout.write('ME_628_AERIAL_DUEL '+JSON.stringify(rows)+'\\n');
 assert.ok(rows.some(r=>r.observed?.kind==='exclusive-header'&&r.observed.team==='home'));
 assert.ok(rows.some(r=>r.observed?.kind==='exclusive-header'&&r.observed.team==='away'));
});

test('AERIAL-05 long aerial pass recipient uses live forward geometry and safe receiving space',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,actor={id:side+'-10',team:side,role:'forward',x:dir*-20,y:0};
  const receiver={id:side+'-9',team:side,role:'forward',x:dir*17,y:3};
  const ball={x:actor.x,y:0,z:0.11};
  assert.equal(chooseNativeLoftedRecipient(actor,ball,[actor,receiver]).player.id,receiver.id);
  assert.equal(chooseNativeLoftedRecipient(actor,ball,[actor,{...receiver,x:dir*-10}]),null);
  assert.equal(chooseNativeLoftedRecipient(actor,ball,[actor,receiver,{...receiver,id:(side==='home'?'away':'home')+'-2',team:side==='home'?'away':'home',x:receiver.x+0.5}]),null);
 }
});
test('AERIAL-05 physical mirrored long pass journeys launch once from a real shoe, then observe receipt',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const lab=createControlledActionLab(R,'lofted-pass',{shotSide:side,variantIndex});
  try{
   let audit=null;
   for(let i=0;i<300;i++){
    const frame=lab.step();audit=frame.loftedPassAudit;
    if(frame.action?.passTarget?.deliveryProfile==='lofted'){
     assert.equal(frame.action.action,'pass');assert.equal(frame.action.actualPhysicsImpulseApplied,true);
     assert.deepEqual(frame.starts,[frame.action.playerId]);
     assert.ok(frame.action.impulseNs.z>0);assert.ok(Math.hypot(...Object.values(frame.action.impulseNs))<=12+1e-8);
     assert.ok(frame.action.nativeLoftedPassCalibration.distanceM>=26);
    }
    if(audit?.receiverContact)break;
   }
   rows.push({side,variantIndex,launch:!!audit,peak:audit?.peakZM??0,receipt:!!audit?.receiverContact});
  }finally{lab.dispose();}
 }
 process.stdout.write('ME_628_LOFTED_PASS '+JSON.stringify(rows)+'\\n');
 assert.ok(rows.every(r=>r.launch&&r.peak>2&&r.receipt),JSON.stringify(rows.filter(r=>!r.receipt)));
});

test('AERIAL-06 live volley intent is mirrored and rejects rising, low, distant and blocked balls',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,actor={id:side+'-10',team:side,role:'forward',x:dir*39.7,y:0};
  const ball={x:dir*40,y:0,z:0.85},v={x:0,y:0,z:-3};
  const plan=chooseNativeVolleyIntent(actor,ball,v,[actor]);
  assert.ok(plan);assert.equal(plan.action,'shot');assert.equal(plan.target.x,dir*52.5);assert.ok(dir*plan.desiredVelocity.x>0);
  assert.equal(chooseNativeVolleyIntent(actor,ball,{...v,z:1},[actor]),null);
  assert.equal(chooseNativeVolleyIntent(actor,{...ball,z:0.11},v,[actor]),null);
  assert.equal(chooseNativeVolleyIntent(actor,{...ball,x:0},v,[actor]),null);
  const defender={id:(side==='home'?'away':'home')+'-2',team:side==='home'?'away':'home',role:'defender',x:dir*40.5,y:0};
  assert.equal(chooseNativeVolleyIntent(actor,ball,v,[actor,defender]),null);
 }
});
test('AERIAL-06 mirrored physical volley LAB requires a real cross before exclusive raised foot strike',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const lab=createControlledActionLab(R,'volley-solo',{shotSide:side,variantIndex});
  try{
   assert.equal(lab.snapshot().genuinePhysicalPlayerCount,2);
   assert.deepEqual(new Set(lab.focus),new Set([side+'-10',side+'-9']));
   const fixture=smallSidedSetup('volley-solo',side,INITIAL_PLAYERS,{variantIndex});
   assert.equal(fixture.ball.z,0);assert.equal(fixture.ball.vz,0);
   let hit=null,cross=null,airborne=false;
   for(let tick=1;tick<=300;tick++){
    const frame=lab.step();
    if(frame.action?.action==='cross'&&!cross){
     cross=frame.action;assert.equal(cross.playerId,side+'-10');assert.equal(cross.recipientId,side+'-9');
     assert.deepEqual(frame.starts,[cross.playerId]);assert.equal(cross.actualPhysicsImpulseApplied,true);
    }
    if(cross&&frame.ball.position.z>1.15)airborne=true;
    if(frame.volleyAudit){
     hit=frame.volleyAudit.launch;
     assert.equal(hit.action,'shot');assert.equal(hit.nativeVolley,true);
     assert.ok(cross&&airborne&&cross.tick<hit.tick);assert.equal(frame.volleyAudit.cross.tick,cross.tick);
     assert.equal(hit.playerId,side+'-9');assert.equal(hit.surface,'foot');assert.ok(hit.incomingVelocity.z<0);
     assert.equal(hit.actualPhysicsImpulseApplied,true);assert.equal(hit.officialPossession,false);
     assert.deepEqual(frame.starts,[]);
     assert.deepEqual(frame.smallSidedNativeBodyGuard.aerialControlStarts,[hit.playerId]);
     assert.ok(Math.hypot(...Object.values(hit.impulseNs))<=12+1e-8);
     assert.ok((side==='home'?1:-1)*hit.after.x>0);
     break;
    }
   }
   rows.push({side,variantIndex,tick:hit?.tick??null});
  }finally{lab.dispose();}
 }
 process.stdout.write('ME_628_VOLLEY '+JSON.stringify(rows)+'\\n');
 assert.ok(rows.every(r=>r.tick!==null),JSON.stringify(rows.filter(r=>r.tick===null)));
});

test('AERIAL-07 high claim prediction is mirrored and rejects unreachable or outside-box balls',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,keeper={id:team+'-1',team,role:'goalkeeper',x:-dir*46,y:0,vx:0,vy:0};
  const ball={position:{x:-dir*45.65,y:0.2,z:3.0},velocity:{x:0,y:0,z:-2}};
  const plan=planNativeKeeperHighClaim(keeper,ball);
  assert.ok(plan);assert.equal(plan.kind,'high-claim');assert.ok(plan.target.z<=NATIVE_HIGH_HAND_MAX_Z+1e-8);
  const early={position:{...ball.position,z:4},velocity:{x:0,y:0,z:-1}};
  const earlyPlan=planNativeKeeperHighClaim(keeper,early);
  assert.ok(earlyPlan);assert.ok(earlyPlan.target.z>2.05);assert.ok(earlyPlan.target.z<=NATIVE_HIGH_HAND_MAX_Z+1e-8);
  const lower=planNativeKeeperHighClaim(keeper,{position:{...ball.position,z:2.3},velocity:{x:0,y:0,z:-0.5}});
  assert.ok(lower);assert.ok(lower.target.z<=2.05+1e-8);
  assert.equal(planNativeKeeperHighClaim(keeper,{...ball,position:{...ball.position,x:0}}),null);
  assert.equal(planNativeKeeperHighClaim(keeper,{...ball,position:{...ball.position,y:21}}),null);
 }
});
test('AERIAL-07 real cross precedes native high-claim attempts and observed hand contacts',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 for(const id of ['keeper-high-cross','keeper-high-intercept'])for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const lab=createControlledActionLab(R,id,{shotSide:side,variantIndex});
  try{
   const keeper=(side==='home'?'away':'home')+'-1';
   assert.equal(lab.snapshot().genuinePhysicalPlayerCount,3);
   assert.ok(lab.focus.includes(keeper));
   let cross=null,audit=null,handDiagnostic=null,catchAttempt=null,gripFailure=null;
   const flight={peakZM:0,forecastTicks:0,reachTicks:0,actualHighStarts:0,firstForecast:null,firstReach:null};
   for(let tick=1;tick<=300;tick++){
    const frame=lab.step(),k=frame.nativeKeeperStates.find(x=>x.keeperId===keeper);
    if(k.highHandDiagnostic&&!handDiagnostic)handDiagnostic=k.highHandDiagnostic;
    if(k.highHandAction?.kind==='catch-attempt')catchAttempt=k.tick;
    if(catchAttempt!==null&&k.catchState?.released&&k.catchState.confirmedTick===null&&!gripFailure)gripFailure={tick:k.tick,errorM:k.catchState.errorM,relativeSpeedMps:k.catchState.relativeSpeedMps};
    if(frame.action?.action==='cross'&&!cross){cross=frame.action;assert.deepEqual(frame.starts,[cross.playerId]);assert.equal(cross.actualPhysicsImpulseApplied,true);}
    if(cross){
     const actor=frame.observedMovementPlayers.find(p=>p.id===keeper);
     const ball=frame.ball;
     flight.peakZM=Math.max(flight.peakZM,ball.position.z);
     const forecast=planNativeKeeperHighIntercept(actor,ball.position,ball.velocity);
     const reach=planNativeKeeperHighClaim(actor,ball);
     if(forecast){flight.forecastTicks++;if(!flight.firstForecast)flight.firstForecast={tick,point:forecast.point,eta:forecast.eta,actor:{x:actor.x,y:actor.y}};}
     if(reach){flight.reachTicks++;if(!flight.firstReach)flight.firstReach={tick,target:reach.target,eta:reach.eta,actor:{x:actor.x,y:actor.y}};}
     if(k.started&&k.plan?.kind==='high-claim')flight.actualHighStarts++;
    }
    if(frame.highClaimAudit){
     audit=frame.highClaimAudit;assert.ok(cross&&cross.tick<audit.attemptTick);
     if(audit.contactTick===tick){assert.equal(k.contactStarted,true);assert.equal(k.source,'native-rapier-solver-manifold');}
     if(audit.confirmedTick===tick){assert.equal(k.catchState.active,true);assert.equal(k.catchState.confirmedTick,tick);}
     if(audit.punchTick===tick){assert.equal(k.contactStarted,true);assert.equal(k.highHandAction.kind,'punch');assert.equal(k.highHandAction.actualPhysicsImpulseApplied,true);assert.equal(k.highHandAction.officialPossession,false);assert.ok(Math.hypot(...Object.values(k.highHandAction.impulseNs))<=8+1e-8);}
    }
    if(audit?.confirmedTick!=null)break;
   }
   rows.push({id,side,variantIndex,cross:!!cross,attempt:!!audit,contact:audit?.contactTick??null,confirmed:audit?.confirmedTick??null,punch:audit?.punchTick??null,catchAttempt,gripFailure,handDiagnostic,flight});
  }finally{lab.dispose();}
 }
 for(const id of ['keeper-high-cross','keeper-high-intercept'])for(const side of ['home','away'])
 process.stdout.write('ME_628_HIGH_CLAIM '+JSON.stringify(rows.filter(r=>r.id===id&&r.side===side))+'\\n');
 for(const side of ['home','away']){
  const group=rows.filter(r=>r.side===side);
  assert.ok(group.every(r=>r.cross),JSON.stringify(group));
  assert.ok(group.some(r=>r.attempt&&r.contact!==null),JSON.stringify(group));
  const contested=group.filter(r=>r.id==='keeper-high-cross'),intercept=group.filter(r=>r.id==='keeper-high-intercept');
  assert.equal(contested.length,30);assert.equal(intercept.length,30);
  assert.ok(contested.some(r=>r.punch!==null), 'Observed punch must occur in original cross on '+side);
  assert.ok(intercept.some(r=>r.contact!==null&&r.handDiagnostic?.nearestOpponentM>=1.5),'Measured unpressured native hand contact required on '+side);
  assert.ok(intercept.some(r=>r.confirmed!==null&&r.catchAttempt!==null), 'Observed high grip from real interception cross must confirm on '+side);
 }
});

test('AERIAL-07B high hand decision catches reachable unpressured deliveries or punches under pressure; no ambiguous or illegal contact',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,keeper={id:team+'-1',team,role:'goalkeeper',x:-dir*45,y:0,vx:0,vy:0};
  const ballPosition={x:-dir*44.8,y:0,z:2.05},handPosition={...ballPosition};
  const input={keeper,players:[keeper],ballPosition,handPosition,incoming:{x:-dir*12,y:1,z:-5},velocity:{x:-dir*8,y:1,z:-3},handVelocity:{x:0,y:0,z:0},massKg:0.43,contact:true};
  const caught=planNativeHighHandAction(input);
  assert.equal(caught.kind,'catch');assert.ok(Math.hypot(...Object.values(caught.impulseNs))<=6+1e-8);
  const rival={id:(team==='home'?'away':'home')+'-10',team:team==='home'?'away':'home',x:ballPosition.x,y:0.8};
  const punch=planNativeHighHandAction({...input,players:[keeper,rival]});
  assert.equal(punch.kind,'punch');assert.ok(Math.hypot(...Object.values(punch.impulseNs))<=8+1e-8);
  assert.ok(dir*(input.velocity.x+punch.impulseNs.x/input.massKg)>0);
  assert.equal(planNativeHighHandAction({...input,contact:false}),null);
  assert.equal(planNativeHighHandAction({...input,conflict:true}),null);
  assert.equal(planNativeHighHandAction({...input,ballPosition:{...ballPosition,x:0},handPosition:{...handPosition,x:0}}),null);
  const gripEvidence={team,contact:true,ballPosition,before:input.incoming,after:{x:0,y:0,z:0},glovePosition:handPosition,gloveVelocity:input.handVelocity};
  assert.equal(eligibleKeeperGrip(gripEvidence),false);
  assert.equal(eligibleKeeperGrip({...gripEvidence,highClaim:true}),true);
  const highCentre={...ballPosition,z:2.29};
  assert.equal(eligibleKeeperGrip({...gripEvidence,ballPosition:highCentre,highClaim:true}),true);
  const extended={...ballPosition,z:NATIVE_HIGH_HAND_MAX_Z+0.20},extendedHand={...handPosition,z:NATIVE_HIGH_HAND_MAX_Z};
  assert.equal(eligibleKeeperGrip({...gripEvidence,ballPosition:extended,glovePosition:extendedHand,highClaim:true}),true);
  assert.equal(eligibleKeeperGrip({...gripEvidence,ballPosition:{...extended,z:NATIVE_HIGH_HAND_MAX_Z+0.33},glovePosition:extendedHand,highClaim:true}),false);
  assert.equal(planNativeHighHandAction({...input,ballPosition:highCentre}).kind,'catch');
  assert.equal(eligibleKeeperGrip({...gripEvidence,highClaim:true,after:{x:5,y:0,z:0}}),false);
 }
});

test('AERIAL-05B short loft requires middle-lane obstruction; switch selects opposite flank',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,actor={id:side+'-10',team:side,role:'forward',x:dir*-20,y:0};
  const receiver={id:side+'-9',team:side,role:'forward',x:dir*-4,y:0},ball={x:actor.x,y:0,z:0.11};
  const blocker={id:(side==='home'?'away':'home')+'-2',team:side==='home'?'away':'home',x:dir*-12,y:0};
  assert.equal(chooseNativeLoftedRecipient(actor,ball,[actor,receiver]),null);
  assert.equal(chooseNativeLoftedRecipient(actor,ball,[actor,receiver,blocker]).profile,'short');
  assert.equal(chooseNativeLoftedRecipient(actor,ball,[actor,receiver,{...blocker,x:dir*-5}]),null);
  const wide={...actor,y:19},far={...receiver,x:dir*-17,y:-19};
  assert.equal(chooseNativeLoftedRecipient(wide,{...ball,y:19},[wide,far]).profile,'switch');
 }
});
test('AERIAL-05B mirrored short loft and switch require genuine same-world launch and receipt',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 for(const [id,profile] of [['lofted-short','short'],['lofted-switch','switch']])for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
  const lab=createControlledActionLab(R,id,{shotSide:side,variantIndex});
  try{
   let audit=null,nearest=null,firstInterruption=null;
   for(let tick=1;tick<=300;tick++){
    const frame=lab.step();audit=frame.loftedPassAudit;
    if(audit&&tick>audit.launch.tick){
     const recipient=side+'-9',e=frame.smallSidedNativeBodyGuard?.aerial?.find(s=>s.actorId===recipient&&s.surface==='foot');
     if(e&&e.incomingVelocity.z<0&&(!nearest||e.centreGapM<nearest.centreGapM))
      nearest={tick,centreGapM:e.centreGapM,reachPlanned:e.reachPlanned,contact:e.contact,contactStarted:e.contactStarted,incoming:e.incomingPosition,velocity:e.incomingVelocity,surface:e.surfacePosition,ball:e.ballCentre,receiver:frame.observedMovementPlayers.find(p=>p.id===recipient),movement:frame.smallSidedMovementDecisions.find(d=>d.id===recipient)};
     if(!firstInterruption&&(frame.starts.length||frame.smallSidedNativeBodyGuard?.lowerLegBallStarts?.length||frame.smallSidedNativeBodyGuard?.aerialControlStarts?.length))
      firstInterruption={tick,shoeStarts:frame.starts,legStarts:frame.smallSidedNativeBodyGuard?.lowerLegBallStarts,aerialStarts:frame.smallSidedNativeBodyGuard?.aerialControlStarts,action:frame.action?.action??null,delivery:frame.collectiveControl?.delivery??null};
    }
    if(frame.action?.passTarget?.loftedProfile===profile){
     assert.equal(frame.action.action,'pass');assert.equal(frame.action.actualPhysicsImpulseApplied,true);
     assert.deepEqual(frame.starts,[frame.action.playerId]);assert.ok(frame.action.impulseNs.z>0);
     assert.equal(frame.action.nativeLoftedPassCalibration.profile,profile);
    }
    if(audit?.receiverContact)break;
   }
   rows.push({id,side,variantIndex,profile:audit?.launch.passTarget.loftedProfile??null,receipt:!!audit?.receiverContact,peak:audit?.peakZM??0,...(!audit?.receiverContact?{nearest,firstInterruption}:{})});
  }finally{lab.dispose();}
 }
 process.stdout.write('ME_628_LOFTED_VARIANTS '+JSON.stringify(rows)+'\\n');
 assert.ok(rows.every(r=>r.profile===(r.id==='lofted-short'?'short':'switch')&&r.receipt&&r.peak>2),JSON.stringify(rows.filter(r=>!r.receipt)));
});

test('ME-01-QA U-01C-R1: a real throw-in blocker yields without changing the taker or contact authority',()=>{
 for(const sign of [-1,1])for(const lateral of [-1,1]){
  const taker={id:'home-8',x:sign*10.606741437789038,y:lateral*32.06366156229924,blockedBy:'away-8'};
  const blocker={id:'away-8',x:taker.x,y:taker.y+lateral*0.98,blockedBy:taker.id};
  const base={x:sign*20,y:lateral*16},target=planNativeThrowInClearance(blocker,taker,base);
  assert.ok(Math.abs(target.x-taker.x)>=1.8-1e-9);
  assert.equal(target.y,blocker.y);
  assert.ok(Math.hypot(target.x-taker.x,target.y-taker.y)>0.98);
  assert.deepEqual(planNativeThrowInClearance({...blocker,x:sign*30},taker,base),base);
  assert.deepEqual(planNativeThrowInClearance(taker,taker,base),base);
  const nearEnd={...taker,x:sign*51};
  const endBlocker={...blocker,x:nearEnd.x};
  const endTarget=planNativeThrowInClearance(endBlocker,nearEnd,{x:sign*52,y:base.y});
  assert.ok(Math.abs(endTarget.x)<Math.abs(nearEnd.x));
 }
});

// Synthetic observer inputs test rejection logic, not physical contact claims.
test('ME-01-QA U-02d3: capability gate also protects native control and delivery observers',()=>{
 for(const side of ['home','away']){
  const other=side==='home'?'away':'home',dir=side==='home'?1:-1;
  const a={id:side+'-10',team:side,x:dir*29.6,y:0},b={id:side+'-9',team:side,x:dir*27,y:2},k={id:side+'-1',team:side,role:'goalkeeper',x:0,y:0};
  const players=[a,b,k],ids=players.map(p=>p.id),ball={position:{x:dir*30,y:0,z:.11},velocity:{x:dir,y:0,z:0}};
  const observe=(obs,tick,action=null,extra={})=>obs.observe({tick,players,ball,starts:action?[a.id]:[],active:action?[a.id]:[],action:action?{tick,playerId:a.id,team:side,appliedByRapier:true,actualPhysicsImpulseApplied:true,...action}:null,...extra});
  const make=mask=>createNativeBallControlObserver(ids,[a.id,b.id],mask);
  const onlyPass=make(['pass']);
  assert.equal(observe(onlyPass,1,{action:'carry'}).kind,'loose');
  assert.equal(observe(onlyPass,2,{action:'shot'}).delivery,null);
  assert.equal(observe(onlyPass,3,{action:'pass',recipientId:b.id}).delivery.recipientId,b.id);
  assert.equal(observe(onlyPass,4,{action:'carry'}).delivery,null);
  const onlyCarry=make(['carry']);
  assert.equal(observe(onlyCarry,1,{action:'carry'}).playerId,a.id);
  assert.equal(observe(onlyCarry,2,{action:'shot'}).kind,'loose');
  const head={action:'pass',recipientId:b.id,nativeExclusiveHeadStart:true,actualNativeSolverContact:true};
  const aerial={starts:[],active:[],bodyStarts:[a.id],bodyActive:[a.id],headStarts:[a.id],headActive:[a.id]};
  assert.equal(observe(make(['pass']),1,head,aerial).delivery,null);
  assert.equal(observe(make(['header','header-pass']),1,head,aerial).delivery.recipientId,b.id);
  const volley={action:'shot',surface:'foot',nativeVolley:true,nativeExclusiveAerialControlStart:true,actualNativeSolverContact:true};
  const foot={starts:[],active:[],bodyStarts:[a.id],bodyActive:[a.id],aerialControlStarts:[a.id],aerialControlActive:[a.id]};
  assert.equal(observe(make(['shot']),1,volley,foot).delivery,null);
  assert.equal(observe(make(['volley']),1,volley,foot).delivery.kind,'shot');
  const grip={tick:1,keeperId:k.id,catchState:{active:true,confirmedTick:1}};
  const release={tick:2,keeperId:k.id,catchState:{active:false,released:true},distribution:{tick:2,keeperId:k.id,team:side,kind:'pass',recipientId:b.id,confirmedGripTick:1,nativeGripReleased:true,appliedByRapier:true,actualPhysicsImpulseApplied:true}};
  for(const [mask,hold,pass] of [[[],false,false],[['pass'],false,false],[['save'],true,false],[['save','pass'],true,true]]){
   const obs=make(mask);
   assert.equal(!!observe(obs,1,null,{keeperStates:[grip]}).keeperHold,hold);
   assert.equal(!!observe(obs,2,null,{keeperStates:[release]}).keeperDistribution,pass);
  }
 }
});
test('ME-01-QA U-02d3: observed aerial kind is distinct from ground permission',()=>{
 const head={action:'shot',nativeExclusiveHeadStart:true};
 const volley={action:'shot',nativeExclusiveAerialControlStart:true,nativeVolley:true,surface:'foot'};
 const control={action:'aerial-control',nativeExclusiveAerialControlStart:true,surface:'chest'};
 for(const [action,allowed] of [[head,['header','header-shot']],[volley,['volley']],[control,['aerial-control']],[{action:'shot'},['shot']]]){
  assert.equal(nativeObservedActionAllowed(createNativeFundamentalMask(allowed),action),true);
  assert.equal(nativeObservedActionAllowed([],action),false);
 }
 assert.equal(nativeObservedActionAllowed(['shot'],head),false);
 assert.equal(nativeObservedActionAllowed(['header-shot'],head),false);
 assert.equal(nativeObservedActionAllowed(['shot'],volley),false);
 assert.equal(nativeObservedActionAllowed(['aerial-control'],{action:'aerial-control'}),false);
 assert.equal(nativeObservedActionAllowed(['volley'],{...volley,surface:'chest'}),false);
 assert.equal(nativeObservedActionAllowed(['header','header-shot'],{...head,nativeVolley:true}),false);
 assert.equal(nativeObservedActionAllowed(['shot'],{}),false);
});

test('ME-01-QA U-02d5: simultaneous surfaces of one actor cannot authorize control or delivery',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,a={id:side+'-10',team:side,x:dir*29.6,y:0},b={id:side+'-9',team:side,x:dir*27,y:2};
  const ids=[a.id,b.id],players=[a,b],ball={position:{x:dir*30,y:0,z:.11},velocity:{x:dir,y:0,z:0}};
  const make=()=>createNativeBallControlObserver(ids,ids);
  const base={tick:1,players,ball,starts:[a.id],active:[a.id],action:{tick:1,playerId:a.id,team:side,action:'carry',appliedByRapier:true,actualPhysicsImpulseApplied:true}};
  assert.equal(make().observe(base).playerId,a.id);
  for(const extra of [{bodyStarts:[a.id],bodyActive:[a.id]},{otherSurfaceContact:true},{exclusiveShoeStart:false}])assert.equal(make().observe({...base,...extra}).kind,'loose');
  const head={...base,starts:[],active:[],bodyStarts:[a.id],bodyActive:[a.id],headStarts:[a.id],headActive:[a.id],action:{...base.action,action:'pass',recipientId:b.id,nativeExclusiveHeadStart:true,actualNativeSolverContact:true}};
  assert.equal(make().observe(head).delivery.recipientId,b.id);
  for(const extra of [{aerialControlStarts:[a.id],aerialControlActive:[a.id]},{otherSurfaceContact:true},{starts:[a.id],active:[a.id]}])assert.equal(make().observe({...head,...extra}).delivery,null);
  const obs=make(),pass={...base,action:{...base.action,action:'pass',recipientId:b.id}};
  assert.equal(obs.observe(pass).delivery.recipientId,b.id);
  assert.equal(obs.observe({...base,tick:2,starts:[],active:[a.id],action:null}).delivery.recipientId,b.id);
  assert.equal(obs.observe({...base,tick:3,action:null}).delivery,null);
 }
});

test('ME-01-QA U-03d competing shoe or hand invalidates confirmed goalkeeper release witness',()=>{
 for(const side of ['home','away']){
  const other=side==='home'?'away':'home',k={id:side+'-1',team:side,role:'goalkeeper',x:0,y:0},r={id:side+'-9',team:side,role:'forward',x:10,y:0},q={id:other+'-1',team:other,role:'goalkeeper',x:30,y:0};
  const players=[k,r,q],ids=players.map(p=>p.id),ball={position:{x:0,y:0,z:1},velocity:{x:0,y:0,z:0}};
  const grip={tick:1,keeperId:k.id,catchState:{active:true,confirmedTick:1}};
  const release={tick:2,keeperId:k.id,catchState:{active:false,released:true},distribution:{tick:2,keeperId:k.id,team:side,kind:'pass',recipientId:r.id,confirmedGripTick:1,nativeGripReleased:true,appliedByRapier:true,actualPhysicsImpulseApplied:true}};
  const sample={tick:2,players,ball,starts:[],active:[],keeperStates:[release]};
  for(const extra of [{},{starts:[r.id],active:[r.id]},{bodyActive:[r.id]},{keeperStates:[release,{tick:2,keeperId:q.id,contact:true}]},{headActive:[r.id]}]){
   const obs=createNativeBallControlObserver(ids,[r.id],['save','pass']);
   assert.equal(obs.observe({...sample,tick:1,keeperStates:[grip]}).keeperHold.keeperId,k.id);
   const result=obs.observe({...sample,...extra});
   assert.equal(!!result.keeperDistribution,Object.keys(extra).length===0);
  }
 }
});

// Synthetic evidence checks test the observer contract only, not physical liveness.
test('ME-01-QA U-03e full-field audit distinguishes genuine surface evidence and rejects conflicting sources',()=>{
 for(const team of ['home','away']){
  const id=team+'-9',tick=12,foot={tick,started:[id],active:[id],nativePairedFeet:{[id]:{actorId:id,independentColliders:2,exclusivePhysicalStart:true,started:['left'],active:['left']}}};
  const solver={tick,pairs:[{id,beganThisTick:true,collisionActive:true,manifolds:[{geometricContacts:1}]}]};
  const emptyBody={lowerLegBallContacts:[],headBallStarts:[],headBallContacts:[],aerialControlStarts:[],aerialControlContacts:[],aerial:[]};
  const action={tick,playerId:id,team,action:'shot',appliedByRapier:true,actualPhysicsImpulseApplied:true,officialMatchAction:false};
  const base={tick,starts:[id],action,body:emptyBody,keepers:[],contactEvidence:{foot,solver},allowedFundamentals:createNativeFundamentalMask()};
  assert.doesNotThrow(()=>assertNativeReplayActionSource(base));
  assert.throws(()=>assertNativeReplayActionSource({...base,contactEvidence:{foot,solver:{tick,pairs:[]}}}));
  const noShoes={foot:{tick,started:[],active:[],nativePairedFeet:{}},solver:{tick,pairs:[]}};
  for(const [surface,kind] of [['head','shot'],['chest','aerial-control'],['foot','shot']]){
   const isHead=surface==='head',hit={tick,actorId:id,team,version:isHead?'me-628-native-aerial-head-v1':'me-628-native-aerial-control-v1',surface,contact:true,contactStarted:true,actualNativeSolverContact:true,sameOriginalRapierWorld:true};
   const aerial={...base,starts:[],contactEvidence:noShoes,action:{...action,action:kind,actualNativeSolverContact:true,sameOriginalRapierWorld:true,...(isHead?{nativeExclusiveHeadStart:true}:{nativeExclusiveAerialControlStart:true,surface,...(surface==='foot'?{nativeVolley:true}:{})})},body:{...emptyBody,aerial:[hit],...(isHead?{headBallStarts:[id],headBallContacts:[id]}:{aerialControlStarts:[id],aerialControlContacts:[id]})}};
   assert.doesNotThrow(()=>assertNativeReplayActionSource(aerial));
   assert.throws(()=>assertNativeReplayActionSource({...aerial,body:{...aerial.body,aerial:[{...hit,contactStarted:false}]}}));
   assert.throws(()=>assertNativeReplayActionSource({...aerial,starts:[id],contactEvidence:{foot,solver}}));
   assert.throws(()=>assertNativeReplayActionSource({...aerial,keepers:[{contact:true}]}));
   assert.throws(()=>assertNativeReplayActionSource({...aerial,allowedFundamentals:[]}));
  }
 }
});

test('ME-01 structural scope: visible action LAB permissions are bounded independently of the common engine',()=>{
 const cases=[
  ['carry-solo','mixed',['carry']],
  ['pass-pair','mixed',['pass','reception']],
  ['cross-pair','mixed',['cross','reception']],
  ['lofted-short','mixed',['pass','reception','aerial-control']],
  ['lofted-pass','mixed',['pass','reception','aerial-control']],
  ['lofted-switch','mixed',['pass','reception','aerial-control']],
  ['chest-control','mixed',['cross','aerial-control']],
  ['aerial-foot-control','mixed',['aerial-control']],
  ['shot-solo','mixed',['shot']],
  ['header-pair','mixed',['cross','header','header-shot','header-pass','header-clearance']],
  ['volley-solo','mixed',['cross','volley']],
  ['keeper-1v1','mixed',['carry','shot','save']],
  ['keeper-high-cross','mixed',['cross','save','pass','clearance']],
  ['keeper-high-intercept','mixed',['cross','save','pass','clearance']],
  ['dribble-1v1','mixed',['carry','clearance','tackle','standing-tackle','sliding-tackle','shoulder-challenge','interception']],
  ['dribble-1v1','standing',['carry','clearance','tackle','standing-tackle']],
  ['dribble-1v1','sliding',['carry','clearance','tackle','sliding-tackle']],
  ['dribble-1v1','shoulder',['carry','clearance','shoulder-challenge']],
  ['aerial-duel','mixed',['header','header-shot','header-pass','header-clearance']],
  ['pass-pair','interception',['pass','interception','carry','reception']],
  ['defender-1v1','block',['shot','save','block']],
  ...['defender-1v1','overload-2v1','duel-2v2','duel-3v3'].map(id=>[id,'mixed',NATIVE_FUNDAMENTALS])
 ];
 for(const [id,profile,expected] of cases){
  const options=resolveInlineActionLabOptions(id,{duelTackleProfile:profile});
  const actual=nativeLabFundamentalMask({id,collective:options.collectiveApproaches,
   keeperSingleShot:options.keeperSingleShot,directedDribble:options.directedDribble,
   duelTackleProfile:profile,interceptionStart:profile==='interception',blockStart:profile==='block'});
  assert.deepEqual(actual,createNativeFundamentalMask(expected),id+' '+profile);
  assert.ok(Object.isFrozen(actual));
 }
 assert.equal(resolveInlineActionLabOptions('dribble-1v1').collectiveApproaches,true);
 assert.deepEqual(nativeLabFundamentalMask({id:'full-field-native',collective:true}),NATIVE_FUNDAMENTALS);
});

test('ME-01 structural gate: every visible fundamental LAB constructs the current paired world and common capability mask',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const entries=[
  ...SOLO_CARRY_PHASES.map(phase=>({id:'carry-solo',extra:{carryRunwayStart:true,soloCarryLockedPhase:phase}})),
  ...['pass-pair','cross-pair','lofted-short','lofted-pass','lofted-switch','chest-control','aerial-foot-control'].map(id=>({id})),
  ...LAB_SHOT_PROFILES.flatMap(shotProfile=>[false,true].map(firstTimeShot=>({id:'shot-solo',extra:{shotProfile,firstTimeShot}}))),
  ...['header-pair','volley-solo','keeper-1v1','keeper-high-cross','keeper-high-intercept','dribble-1v1','aerial-duel','defender-1v1','overload-2v1','duel-2v2','duel-3v3'].map(id=>({id})),
  ...['standing','sliding','shoulder'].map(profile=>({id:'dribble-1v1',profile})),
  {id:'pass-pair',profile:'interception'},{id:'defender-1v1',profile:'block'}
 ];
 assert.equal(entries.length,38);
 let sessions=0;
 for(const side of ['home','away'])for(const {id,profile='mixed',extra={}} of entries){
  const options=resolveInlineActionLabOptions(id,{duelTackleProfile:profile});
  const mask=nativeLabFundamentalMask({id,collective:options.collectiveApproaches,keeperSingleShot:options.keeperSingleShot,
   directedDribble:options.directedDribble,duelTackleProfile:profile,interceptionStart:profile==='interception',blockStart:profile==='block'});
  const lab=createControlledActionLab(R,id,{shotSide:side,...options,...extra});
  try{
   const zero=lab.snapshot();
   assert.equal(zero.physicsTick,0,id+' '+profile);
   assert.equal(zero.nativeContactMaterial.historicalCarryPhysics,false,id);
   assert.equal(zero.physicalShoeColliderCount,2*zero.genuinePhysicalPlayerCount,id);
   assert.deepEqual(zero.allowedFundamentals,mask,id);
   assert.deepEqual(zero.movementFundamentals,mask,id);
   const one=lab.step();
   assert.equal(one.physicsTick,1,id);
   assert.deepEqual(one.allowedFundamentals,mask,id);
   assert.deepEqual(one.movementFundamentals,mask,id);
   assert.equal(one.physicalShoeColliderCount,zero.physicalShoeColliderCount,id);
   assert.ok(one.starts.every(actor=>zero.smallSidedParticipants.includes(actor)),id);
   sessions++;
  }finally{lab.dispose();}
 }
 assert.equal(sessions,76);
 process.stdout.write('ME_628_VISIBLE_LAB_STRUCTURAL_GATE '+JSON.stringify({entries:entries.length,sessions,paired:true,commonMask:true})+'\n');
});

test('ME-01-QA U-04e: opposed native carry follows shared dribble approach in live mirrored geometry',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity,other=team==='home'?'away':'home';
  for(const [ahead,lateral,rolling] of [[2,.1,0],[2,.3,2],[-.5,1.2,1],[-.5,-1.2,1],[5.5,0,3]]){
   const player={id:team+'-10',team,x:dir*29.6,y:0,vx:dir*2,vy:0};
   const ball={x:dir*30,y:0},velocity={x:dir*rolling,y:0};
   const opponent={id:other+'-2',team:other,x:ball.x+dir*ahead,y:lateral};
   const proposal=planNativeOpposedCarryMotion({player,ball,velocity,opponent,attackPolarity});
   assert.deepEqual(proposal.target,directedDribbleApproachTarget(player,ball,velocity,team,opponent,attackPolarity));
   assert.ok(['control','moderate','sprint'].includes(proposal.phase));
   assert.ok(Math.abs(proposal.target.x)<=51.99&&Math.abs(proposal.target.y)<=33.49);
   const mirror=p=>({...p,x:-p.x,...(p.vx!==undefined?{vx:-p.vx}:{})});
   const reflected=planNativeOpposedCarryMotion({player:mirror(player),ball:mirror(ball),velocity:mirror(velocity),opponent:mirror(opponent),attackPolarity:-attackPolarity});
   assert.equal(reflected.phase,proposal.phase);
   assert.equal(reflected.target.x,-proposal.target.x);assert.equal(reflected.target.y,proposal.target.y);
   assert.equal(planNativeOpposedCarryMotion({player,ball,velocity,opponent:{...opponent,x:ball.x+dir*7},attackPolarity}),null);
   assert.equal(planNativeOpposedCarryMotion({player,ball,velocity,opponent:null,attackPolarity}),null);
  }
 }
});


test('ME-01 shared raised foot trades horizontal reach for height on fast descending delivery',()=>{
 for(const dir of [1,-1]){
  const actor={id:dir===1?'home-9':'away-9',team:dir===1?'home':'away',role:'forward',x:dir*10,y:0,vx:0,vy:0};
  const ball={position:{x:actor.x-dir*.55,y:0,z:1.26},velocity:{x:dir*12,y:0,z:-9}};
  const reach=planNativeAerialControl(actor,ball,'foot');
  assert.ok(reach?.targetZ>.85);
  assert.ok(Math.hypot(reach.dx,reach.dy,reach.targetZ-.85)<=.62+1e-10);
  assert.equal(planNativeAerialControl(actor,{...ball,velocity:{...ball.velocity,z:1}},'foot'),null);
 }
});

test('ME-02 U-05d equivalent permitted Carry proposals across one, two, four and 22 active participants',()=>{
 for(const side of ['home','away']){
  const dir=side==='home'?1:-1,actorId=side+'-10';
  const base=createPlayerMovement().snapshot();
  const players=base.players.map((p,i)=>p.id===actorId?{...p,x:-dir*.5,y:0,vx:dir*2,vy:0}:{...p,x:-dir*(22+i*.8),y:12+i*.5,vx:0,vy:0});
  const others=players.filter(p=>p.id!==actorId).map(p=>p.id);
  const ballPosition={x:0,y:0,z:.11},ballVelocity={x:dir*.6,y:0,z:0};
  for(const phase of SOLO_CARRY_PHASES){
   const playerFrame={...base,tick:30,players,smallSidedMovementDecisions:[{id:actorId,tick:30,kind:'carry-ball',carryPhase:phase,originalCanonicalMover:true,readOnly:true}]};
   const input={tick:30,contactStarted:[actorId],contactActive:[actorId],playerFrame,ballPosition,ballVelocity,ballRadiusM:.11,allowPhysicalCarry:true,nativeActionPolicy:true,pairedPhysicalSource:true,collectiveControl:{tick:29,kind:'controlled',playerId:actorId,officialPossession:false},allowedFundamentals:createNativeFundamentalMask(['carry'])};
   const solo=selectUniformAutonomousContactAction({...input,activePlayerIds:[actorId]});
   assert.equal(solo?.action,'carry',side+' '+phase);assert.equal(solo.playerId,actorId);
   for(const count of [2,4,22]){
    const current=selectUniformAutonomousContactAction({...input,activePlayerIds:[actorId,...others.slice(0,count-1)]});
    assert.equal(current?.action,'carry',side+' '+phase+' '+count);
    assert.equal(current.playerId,actorId);
    for(const axis of ['x','y','z'])assert.ok(Math.abs(current.impulseNs[axis]-solo.impulseNs[axis])<1e-9,axis+' '+side+' '+phase+' '+count);
   }
  }
 }
});

test('ME-02 shared loose-ball acquisition requests carry without granting control',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity;
  const player={team,role:'forward',x:0,y:0},ball={x:dir*.55,y:0,z:.11},velocity={x:0,y:0,z:0};
  const control={kind:'loose',officialPossession:false};
  const input={player,ball,velocity,control,attackPolarity,carryAllowed:true};
  assert.equal(nativeLooseBallCarryIntent(input),true);
  for(const change of [{carryAllowed:false},{control:{kind:'controlled'}},{control:{...control,delivery:{kind:'pass'}}},{control:{...control,keeperHold:{}}},{ball:{...ball,z:.7}},{ball:{...ball,x:dir*1.2}},{ball:{...ball,x:-dir*.55}},{ball:{...ball,y:.5}},{velocity:{...velocity,x:-dir}},{velocity:{...velocity,x:dir*6}},{opponent:{x:ball.x+dir*3,y:0}},{player:{...player,role:'goalkeeper'}}])
   assert.equal(nativeLooseBallCarryIntent({...input,...change}),false);
  assert.equal(nativeLooseBallCarryIntent({...input,opponent:{x:ball.x+dir*10,y:0}}),true);
  assert.equal(control.kind,'loose');
 }
});

test('ME-02 loose-ball carry acquisition preserves permitted shooting approach envelope',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity;
  const player={team,role:'forward',x:dir*29.45,y:0};
  const input={player,ball:{x:dir*30,y:0,z:.11},velocity:{x:0,y:0,z:0},control:{kind:'loose',officialPossession:false},attackPolarity,carryAllowed:true};
  assert.equal(nativeLooseBallCarryIntent({...input,shotAllowed:true}),false);
  assert.equal(nativeLooseBallCarryIntent({...input,shotAllowed:false}),true);
  assert.equal(nativeLooseBallCarryIntent({...input,shotAllowed:true,player:{...player,x:0},ball:{...input.ball,x:dir*.55}}),true);
  assert.equal(nativeLooseBallCarryIntent({...input,shotAllowed:true,player:{...player,y:24},ball:{...input.ball,y:24}}),true);
 }
});

test('ME-02 authenticated Sprint witness retains reachable fast ground ball, not loose or contested ball',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,other=team==='home'?'away':'home';
  const actor={id:team+'-10',team,x:0,y:0,vx:dir*4.8,vy:0};
  const opponent={id:other+'-2',team:other,x:dir*12,y:0,vx:0,vy:0};
  const ids=[actor.id,opponent.id],players=[actor,opponent];
  const ball={position:{x:dir*.65,y:0,z:.11},velocity:{x:dir*5.6,y:0,z:0}};
  const source={tick:1,playerId:actor.id,action:'carry',appliedByRapier:true,actualPhysicsImpulseApplied:true,decisionContext:{nativeCarryTouch:{phaseProposal:{phase:'sprint',controlledTargetSpeedMps:5.8,calibratedTargetSpeedMps:5.8}}}};
  const observe=(o,tick,change={})=>o.observe({tick,players,ball,starts:tick===1?[actor.id]:[],active:tick===1?[actor.id]:[],action:tick===1?source:null,...change});
  const fresh=()=>createNativeBallControlObserver(ids,ids);
  let o=fresh();assert.equal(observe(o,1).kind,'controlled');
  assert.equal(observe(o,2).sourceTick,1);
  // Replay the observed low-speed first touch and subsequent native
  // acceleration above 5m/s without inventing a second applied action.
  const early={...source,decisionContext:{nativeCarryTouch:{phaseProposal:{phase:'sprint',controlledTargetSpeedMps:2.45,calibratedTargetSpeedMps:5.8}}}};
  const trace=fresh();
  assert.equal(observe(trace,1,{action:early,players:[{...actor,vx:dir*1.4},opponent],ball:{...ball,position:{...ball.position,x:dir*.4703},velocity:{...ball.velocity,x:dir*2.551638}}}).kind,'controlled');
  const fast={...ball,position:{...ball.position,x:dir*.471586},velocity:{...ball.velocity,x:dir*5.051737}};
  assert.equal(observe(trace,2,{players:[{...actor,vx:dir*3.944198},opponent],ball:fast}).sourceTick,1);
  assert.equal(observe(trace,3,{players:[{...actor,vx:dir*3.944198},opponent],ball:{...fast,position:{...fast.position,x:dir*1.1}}}).kind,'loose');
  assert.equal(observe(o,3,{ball:{...ball,velocity:{x:dir*6,y:0,z:0}}}).kind,'loose');
  assert.equal(observe(o,4).kind,'loose');
  for(const invalid of [
   {action:null},{action:{...source,actualPhysicsImpulseApplied:false}},
   {action:{...source,decisionContext:undefined}},
   {action:{...source,decisionContext:{nativeCarryTouch:{phaseProposal:{phase:'moderate',controlledTargetSpeedMps:5.8,calibratedTargetSpeedMps:5.8}}}}},
   {ball:{...ball,position:{...ball.position,x:dir*1.2}}},
   {ball:{...ball,position:{...ball.position,y:.5}}},
   {ball:{...ball,velocity:{x:-dir*5.6,y:0,z:0}}},
   {ball:{...ball,position:{...ball.position,z:.5}}},
   {players:[{...actor,vx:dir*3},opponent]},
   {players:[actor,{...opponent,x:dir*3}]},
   {bodyActive:[opponent.id]},
   {starts:[actor.id,opponent.id],active:[actor.id,opponent.id]}
  ])assert.equal(observe(fresh(),1,invalid).kind,'loose');
  o=fresh();observe(o,1);assert.equal(observe(o,2,{active:[opponent.id]}).kind,'loose');
  o=fresh();observe(o,1);o.clearForDeadBall(1);assert.equal(observe(o,2).kind,'loose');
 }
});


test('ME-02 U-05k confirmed solver-only Carry can establish control without another impulse',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,id=team+'-10',other=(team==='home'?'away':'home')+'-2';
  const actor={id,team,x:0,y:0,vx:dir*2.685569,vy:0},rival={id:other,team:team==='home'?'away':'home',x:dir*12,y:0,vx:0,vy:0};
  const players=[actor,rival],ids=[id,other],ball={position:{x:dir*.50339,y:-.037,z:.10718},velocity:{x:dir*3.325,y:0,z:0}};
  const event={id,kind:'carry',source:'native-solver-contact',foot:'left',contactStartTick:1,tick:2,solverImpulseEstimateNs:.2,additionalImpulseApplied:false};
  const begin=(mask=null)=>{const o=createNativeBallControlObserver(ids,ids,mask);assert.equal(o.observe({tick:1,players,ball,starts:[id],active:[id],action:null}).kind,'loose');return o;};
  const observe=(o,change={})=>o.observe({tick:2,players,ball,starts:[],active:[id],action:null,nativeCarryContactEvents:[event],nativePairedFeet:{[id]:{active:['left']}},...change});
  let o=begin();const acquired=observe(o);assert.equal(acquired.kind,'controlled');assert.equal(acquired.playerId,id);assert.equal(acquired.sourceTick,2);assert.equal(acquired.officialPossession,false);
  assert.equal(o.observe({tick:3,players,ball,starts:[],active:[],action:null}).sourceTick,2);
  assert.equal(o.observe({tick:4,players,ball,starts:[other],active:[other],action:null}).kind,'loose');
  for(const change of [{nativeCarryContactEvents:[]},{nativeCarryContactEvents:[{...event,tick:1}]},{nativeCarryContactEvents:[{...event,contactStartTick:3}]},{nativeCarryContactEvents:[{...event,solverImpulseEstimateNs:0}]},{nativeCarryContactEvents:[{...event,additionalImpulseApplied:true}]},{nativePairedFeet:{[id]:{active:['left','right']}}},{active:[id,other]},{bodyActive:[id]},{otherSurfaceContact:true},{players:[actor,{...rival,x:dir*3}]},{ball:{...ball,position:{...ball.position,z:.5}}},{ball:{...ball,velocity:{x:dir*5.5,y:0,z:0}}},{action:{tick:2,action:'pass'}}]){
   assert.equal(observe(begin(),change).kind,'loose');
  }
  assert.equal(observe(begin(['pass'])).kind,'loose');
 }
});

test('LOC-07 corner taker routes around a nearby opposing keeper without changing the destination',()=>{
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const taker={id:'home-10',x:sx*48.94,y:sy*4.31,blockedBy:'away-1'},keeper={id:'away-1',x:sx*49.05,y:sy*5.28};
  const destination={x:sx*52.06,y:sy*33.45};
  const target=planNativeRestartTakerApproach(taker,destination,[taker,keeper]);
  assert.notDeepEqual(target,destination);assert.ok(Math.abs(target.x)<=52.06&&Math.abs(target.y)<=33.56);
  assert.ok(Math.hypot(target.x-keeper.x,target.y-keeper.y)>=1.0);
  assert.deepEqual(planNativeRestartTakerApproach(taker,destination,[taker,{...keeper,y:-sy*20}]),destination);
 }
});

 // ME02-A2 P2: physical opening through the common native session.
test('ME02-A2 native opening placement and genuine kickoff close the live gate',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const session=createNativeFullFieldSession(R,{side:'home',variantIndex:0,researchHalfTicks:120,nativeOpeningRequired:true});
 try{
  const start=session.snapshot();
  assert.equal(start.phase,'opening-awaiting-native-placement');
  assert.equal(start.tick,0);assert.equal(start.playedTicks,0);
  assert.throws(()=>session.step(),/paused pending authenticated restart/);
  assert.throws(()=>session.advanceRestart(),/placed ready ticket/);
  assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
  assert.equal(session.snapshot(),start);
  const placed=session.placeOpening();
  assert.equal(placed.tick,0);assert.equal(placed.playedTicks,0);
  assert.equal(placed.physicalRestart.periodRestart,'opening');
  assert.equal(placed.physicalRestart.takerId,'home-10');
  assert.equal(placed.physicalRestart.sourceEventTick,null);
  assert.equal(placed.timeline.nativeOpeningAwaitingTake,true);
  assert.equal(placed.pendingRestart,null);
  assert.deepEqual(placed.players,start.players);
  assert.equal(Math.hypot(placed.ball.position.x,placed.ball.position.y),0);
  assert.equal(Math.hypot(...Object.values(placed.ball.velocity)),0);
  assert.throws(()=>session.placeOpening(),/original tick zero/);
  assert.throws(()=>session.step(),/paused pending authenticated restart/);
  assert.equal(session.snapshot(),placed);
  let taken=null,prior=placed;
  for(let n=1;n<=1800;n++){
   const f=session.advanceRestart();
   assert.equal(f.tick,n);assert.equal(f.playedTicks,0);
   assert.equal(f.clock.pausedPhysicsTicks,n);
   assert.equal(f.referee.lastEvent,null);
   assert.deepEqual(f.provisionalScore,{home:0,away:0});
   for(let i=0;i<f.players.length;i++){
    const p=f.players[i],q=prior.players[i];
    assert.equal(p.id,q.id);assert.equal(p.team,q.team);
    assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<=7/60+1e-6);
   }
   if(f.restartTake?.tick===f.tick){taken=f;break;}
   assert.equal(f.phase,'dead-ball-placed-awaiting-native-take');
   assert.equal(Math.hypot(...Object.values(f.ball.velocity)),0);
   assert.equal(f.timeline.nativeOpeningAwaitingTake,true);
   prior=f;
  }
  if(!taken)process.stdout.write('ME02_A2_OPENING_STALLED '+JSON.stringify({tick:session.snapshot().tick,players:session.snapshot().players,ball:session.snapshot().ball})+'\n');
  assert.ok(taken,'actual original opening kickoff required');
  assert.equal(taken.phase,'first-half');
  assert.equal(taken.restartTake.periodRestart,'opening');
  assert.equal(taken.restartTake.actorId,'home-10');
  assert.equal(taken.restartTake.attackPolarity,1);
  assert.equal(taken.restartTake.formationReady,true);
  assert.ok(taken.restartTake.impulseNs.x>0);
  assert.deepEqual(taken.starts,['home-10']);
  assert.equal(taken.timeline.nativeOpeningTake,taken.restartTake);
  assert.equal(taken.timeline.openingKickoffVerified,true);
  assert.equal(taken.officialMatchResult,null);
  assert.throws(()=>session.advanceRestart(),/placed ready ticket/);
  assert.equal(session.step().playedTicks,1);
  process.stdout.write('ME02_A2_OPENING '+JSON.stringify({tick:taken.tick,playedTicks:taken.playedTicks,actor:taken.restartTake.actorId,impulse:taken.restartTake.impulseNs})+'\n');
 }finally{session.dispose();}
});

 test('ME02-A2 staged opening taker can route around the measured stationary opponent',()=>{
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const taker={id:'home-10',x:sx*20.979843293074826,y:sy*(-0.0001388884508420325),blockedBy:'away-7'};
  const blocker={id:'away-7',x:sx*19.999107059090115,y:sy*1.209002621550204e-7};
  const destination={x:sx*0.1,y:0};
  const target=planNativeRestartTakerApproach(taker,destination,[taker,blocker]);
  assert.notDeepEqual(target,destination);
  assert.ok(Math.hypot(target.x-blocker.x,target.y-blocker.y)>=1.0);
  assert.ok(Math.abs(target.y)>0.5);
  assert.deepEqual(planNativeRestartTakerApproach(taker,destination,[taker,{...blocker,y:sy*5}]),destination);
 }
});

// ME02-A2 P3: original opening and two periods in a single native world
 // per replay. Never inject a goal, exit, contact or restart assignment.
test('ME02-A2 deterministic authenticated-opening lifecycle and bounded native restart observation',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier),reports=[];
 const fixtureAllowances=Object.freeze({'throw-in':120,corner:180,'goal-kick':120,kickoff:120});
 const diagnosticPeriodClockPolicy={policyVersion:'a3-comparison-test-only',ordinaryAllowanceTicks:fixtureAllowances};
 assert.throws(()=>createNativeFullFieldSession(R,{diagnosticPeriodClockPolicy}),/requires authenticated opening/);
 for(const config of [{side:'home',variantIndex:0,researchHalfTicks:120,requireComplete:true},
  {side:'away',variantIndex:0,researchHalfTicks:120,requireComplete:true},
  {side:'home',variantIndex:0,researchHalfTicks:600,requireComplete:true,requireObservedThrow:true},
  // Lock measured positive replay chains without injecting any physical
  // input. The original fixture geometry remains unchanged.
  {side:'away',variantIndex:0,researchHalfTicks:1200,requireComplete:true,requireObservedCorner:true},
  {side:'home',variantIndex:2,researchHalfTicks:1200,requireComplete:true,requireOpening:true}]){
  const {requireComplete,requireObservedThrow=false,requireObservedCorner=false,requireOpening=false,...options}=config;
  const a=createNativeFullFieldSession(R,{...options,nativeOpeningRequired:true,diagnosticPeriodClockPolicy});
  const b=createNativeFullFieldSession(R,{...options,nativeOpeningRequired:true});
  let paused=0,opening=null,half=null,stop=null;
  const takes=[],boundaries=[],openingDiagnostics=[];
  function compare(x,y){
   for(const field of ['tick','phase','playedTicks','ball','players','starts','action','contactEvidence',
    'nativeCarryContactEvents','control','keepers','reception','clock','referee','timeline','provisionalScore',
    'pendingRestart','physicalRestart','restartTake','throwHands','attackPolarity','nativeHalfFormationPhase',
    'directionSwitchVerified','boundedTwoPeriodsVerified'])
    assert.deepEqual(x[field],y[field],'deterministic '+field+' at tick '+x.tick);
   assert.equal(x.clock.pausedPhysicsTicks,paused);
   assert.equal(y.a3ClockComparison,undefined,'legacy replay must stay opt-out');
   const comparison=x.a3ClockComparison,c=comparison.state;
   assert.equal(comparison.blocked,null);
   assert.equal(comparison.diagnosticOnly,true);
   assert.equal(comparison.controlsNativePhases,false);
   assert.equal(comparison.lawfulWhistleVerified,false);
   assert.equal(c.physicalTick,x.tick);
   assert.equal(c.totalLiveTicks,x.playedTicks);
   assert.equal(c.officialMatchAuthority,false);
   assert.equal(x.timeline.tick,x.tick);
   assert.equal(x.matchAuthority,false);assert.equal(x.officialMatchResult,null);
   assert.equal(x.realFull90MinutesVerified,false);
   return x;
  }
  function both(method){
   const before=a.snapshot(),x=a[method](),y=b[method]();
   const dt=method==='step'||method==='advanceRestart'?1:0;
   assert.equal(x.tick,before.tick+dt);
   assert.equal(x.playedTicks,before.playedTicks+(method==='step'?1:0));
   if(method==='advanceRestart')paused++;
   if(dt===0){assert.deepEqual(x.players,before.players,'no placement teleport');assert.equal(x.a3ClockComparison,before.a3ClockComparison,'placement consumes no interval');}
   else for(let i=0;i<x.players.length;i++){
    const p=x.players[i],q=before.players[i];
    assert.equal(p.id,q.id);assert.equal(p.team,q.team);
    // The restart approach retains the legacy 7 m/s duty; ordinary
    // open play may use the approved reference sprint (8 m/s).
    const speedCeiling=method==='step'?PLAYER_MAX_SPEED_MPS:7;
    const displacement=Math.hypot(p.x-q.x,p.y-q.y);
    assert.ok(displacement<=speedCeiling/60+1e-6,
     JSON.stringify({method,tick:x.tick,player:p.id,displacement,speedCeiling}));
    assert.ok(Math.hypot(p.vx,p.vy)<=speedCeiling+1e-5,
     JSON.stringify({method,tick:x.tick,player:p.id,vx:p.vx,vy:p.vy,speedCeiling}));
   }
   return compare(x,y);
  }
  function reject(method,pattern){
   for(const s of [a,b]){
    const before=s.snapshot();
    assert.throws(()=>s[method](),pattern);
    assert.equal(s.snapshot(),before);
   }
  }
  function observeOpening(x){
   const blockers=x.players.filter(p=>p.id!=='home-10'&&
    ((p.team==='home'?p.x:-p.x)>-1||
     p.role==='goalkeeper'&&(Math.abs(p.x)<36||Math.abs(p.y)>20.16)));
   const actor=x.players.find(p=>p.id==='home-10');
   const describe=p=>({id:p.id,team:p.team,role:p.role,x:p.x,y:p.y,vx:p.vx,vy:p.vy,
    facingRad:p.facingRad,blockedBy:p.blockedBy??null,
    target:x.decisions?.find(d=>d.id===p.id)?.target??null});
   const foot=x.contactEvidence?.foot;
   openingDiagnostics.push({tick:x.tick,playedTicks:x.playedTicks,
    blockers:blockers.map(describe),actor:describe(actor),ball:x.ball.position,
    foot:{started:foot?.started??[],active:foot?.active??[],
     actorFeet:foot?.nativePairedFeet?.['home-10']??null},
    solver:(x.contactEvidence?.solver?.pairs??[]).filter(p=>p.id==='home-10'),
    opposingTorso:x.body?.nativeOpposingTorsoPairs??[],
    lowerLeg:x.body?.lowerLegBallContacts??[],
    playerCount:x.players.length,
    nearby:x.players.filter(p=>p.id!=='home-10'&&Math.hypot(p.x-actor.x,p.y-actor.y)<3).map(describe)});
  }
  function takePlaced(placement){
   reject('step',/paused pending authenticated restart/);
   reject('placeOpening',/original tick zero/);
   reject('placeRestart',/verified ready boundary ticket/);
   reject('placeSecondHalf',/exact half-time/);
   const openingProbe=placement.physicalRestart.periodRestart==='opening'&&options.variantIndex!==0;
   if(openingProbe)observeOpening(placement);
   for(let n=1;n<=3600;n++){
    const x=both('advanceRestart');
    if(openingProbe&&(n===1||n%120===0||x.restartTake?.tick===x.tick))observeOpening(x);
    const take=x.restartTake;
    if(take?.tick===x.tick){
     const t=placement.physicalRestart;
     assert.equal(take.type,t.kind);assert.equal(take.team,t.assignedTeam);
     assert.equal(take.actorId,t.takerId);assert.equal(take.sourceEventTick,t.sourceEventTick);
     assert.equal(take.sameOriginalRapierWorld,true);
     assert.equal(take.physicalImpulseApplied,true);
     assert.equal(take.officialMatchResult,null);
     if(take.type==='throw-in'){
      assert.equal(take.nativeTwoHandSolverContact,true);
      assert.equal(take.nativeGripReleased,true);
      assert.equal(take.legalThrowConfirmed,false);
     }else{
      assert.equal(hasExclusiveNativeShoeStart(x.contactEvidence.foot,take.actorId),true);
      assert.ok(x.contactEvidence.solver.pairs.some(p=>p.id===take.actorId&&p.beganThisTick&&p.collisionActive&&p.manifolds.some(m=>m.geometricContacts>0)));
     }
     if(t.periodRestart==='opening'){
      assert.equal(x.playedTicks,0);assert.equal(x.phase,'first-half');
      assert.equal(take.actorId,'home-10');assert.equal(take.attackPolarity,1);
      assert.equal(take.formationReady,true);assert.ok(take.impulseNs.x>0);
      assert.equal(x.timeline.nativeOpeningTake,take);
      assert.equal(x.timeline.openingKickoffVerified,true);
      assert.equal(x.timeline.nativeOpeningAwaitingTake,false);
     }else if(t.periodRestart==='second-half'){
      assert.equal(x.playedTicks,options.researchHalfTicks);
      assert.equal(x.phase,'second-half');assert.equal(take.actorId,'away-10');
      assert.equal(take.attackPolarity,-1);assert.equal(take.formationReady,true);
      assert.ok(take.impulseNs.x>0);assert.equal(x.directionSwitchVerified,true);
      assert.equal(x.timeline.nativeHalfTake,take);
      assert.equal(x.timeline.nativeHalfAwaitingTake,false);
     }else{
      assert.equal(x.timeline.lastPhysicalSetPiece,take);
      assert.equal(x.timeline.nativeRestartAwaitingTake,false);
     }
     reject('advanceRestart',/Native restart requires/);
     return {kind:take.type,period:t.periodRestart??null,eventTick:take.sourceEventTick,
      placementTick:t.tick,takeTick:take.tick,playedTicks:x.playedTicks,team:take.team,
      actor:take.actorId,pausedTicks:paused};
    }
    assert.equal(x.phase,'dead-ball-placed-awaiting-native-take');
    if(placement.physicalRestart.kind!=='throw-in')assert.equal(Math.hypot(...Object.values(x.ball.velocity)),0);
   }
   reject('step',/paused pending authenticated restart/);
   if(openingProbe){
    const x=a.snapshot();
    assert.equal(x.playedTicks,0);assert.equal(x.timeline.openingKickoffVerified,false);
    assert.equal(x.timeline.nativeOpeningAwaitingTake,true);
    assert.equal(x.referee.lastEvent,null);
    assert.deepEqual(x.provisionalScore,{home:0,away:0});
    assert.equal(x.restartTake,null);
    reject('placeOpening',/original tick zero/);
    reject('placeSecondHalf',/exact half-time/);
    reject('placeRestart',/verified ready boundary ticket/);
   }
   return null;
  }
  try{
   compare(a.snapshot(),b.snapshot());
   reject('step',/paused pending authenticated restart/);
   reject('advanceRestart',/placed ready ticket/);
   const p=both('placeOpening');
   assert.equal(p.tick,0);assert.equal(p.playedTicks,0);
   assert.equal(p.timeline.nativeOpeningAwaitingTake,true);
   opening=takePlaced(p);
   if(!opening)stop='opening-take-budget';
   while(!stop){
    const before=a.snapshot();
    if(before.phase==='full-time'){
     assert.equal(before.playedTicks,2*options.researchHalfTicks);
     assert.equal(before.timeline.fullTimeVerified,true);
     assert.equal(before.timeline.openingKickoffVerified,true);
     assert.equal(before.timeline.halfTimeRestartVerified,true);
     assert.equal(before.directionSwitchVerified,true);
     assert.ok(opening&&half&&opening.takeTick<half.takeTick);
     reject('step',/full-time/);reject('advanceRestart',/Native restart requires/);
     reject('placeOpening',/original tick zero/);reject('placeSecondHalf',/exact half-time/);
     reject('placeRestart',/verified ready boundary ticket/);
     stop='full-time';break;
    }
    if(before.phase==='half-time-awaiting-native-restart'){
     assert.equal(before.playedTicks,options.researchHalfTicks);
     const p=both('placeSecondHalf');
     assert.equal(p.attackPolarity,-1);assert.equal(p.timeline.nativeHalfAwaitingTake,true);
     half=takePlaced(p);
     if(!half)stop='half-take-budget';
     continue;
    }
    if(before.phase==='dead-ball-awaiting-native-restart'){
     const event=before.referee.lastEvent;
     reject('step',/paused pending authenticated restart/);
     if(!before.pendingRestart?.ready){
      assert.equal(event.restart.team,null);
      reject('placeRestart',/verified ready boundary ticket/);
      reject('advanceRestart',/Native restart requires/);
      stop='unresolved-owner';break;
     }
     const p=both('placeRestart');
     assert.equal(p.physicalRestart.sourceEventTick,event.tick);
     assert.equal(p.timeline.nativeRestartAwaitingTake,true);
     const t=takePlaced(p);
     if(!t){stop='boundary-take-budget';break;}
     takes.push(t);continue;
    }
    assert.ok(['first-half','second-half'].includes(before.phase));
    const x=both('step');
    assert.equal(x.timeline.openingKickoffVerified,true);
    const event=x.referee.lastEvent;
    if(event?.tick===x.tick){
     const crossing=detectFirstFullyOutBallB05(before.ball.position,x.ball.position);
     assert.ok(crossing?.fullBallCrossed);assert.equal(crossing.edge,event.kind);
     assert.equal(x.timeline.lastNativeBoundaryEvent,event);
     boundaries.push({tick:event.tick,playedTicks:x.playedTicks,kind:event.kind,
      restart:event.restart.type,team:event.restart.team,ready:event.restart.ready});
    }
   }
   const end=a.snapshot();
   // Verify cumulative pause accounting across every authentic take,
   // without requiring a boundary to occur at a predetermined tick.
   const chronological=[opening,half,...takes].filter(Boolean).sort((a,b)=>a.takeTick-b.takeTick);
   let accounted=0,previousTake=0;
   for(const t of chronological){
    assert.ok(t.placementTick>=previousTake&&t.takeTick>t.placementTick);
    accounted+=t.takeTick-t.placementTick;
    assert.equal(t.pausedTicks,accounted);
    assert.equal(t.takeTick-t.playedTicks,accounted);
    previousTake=t.takeTick;
   }
   if(stop==='full-time')assert.equal(paused,accounted);
   else assert.ok(paused>=accounted);
   assert.equal(end.tick,end.playedTicks+paused);
   const c=end.a3ClockComparison.state;
   assert.equal(c.phase,'complete');
   assert.equal(c.periodReceipts.length,2);
   assert.equal(c.totalSportingTicks,end.playedTicks+takes.reduce((sum,t)=>sum+t.takeTick-t.eventTick,0));
   assert.equal(c.totalSportingTicks,end.tick-opening.takeTick-(half.takeTick-half.placementTick));
   for(const [i,receipt] of c.periodReceipts.entries()){
    const periodTakes=takes.filter(t=>(t.takeTick<half.takeTick)===(i===0));
    const ordinary=periodTakes.reduce((sum,t)=>sum+Math.max(0,t.takeTick-t.eventTick-fixtureAllowances[t.kind]),0);
    assert.equal(receipt.ordinaryExcessTicks,ordinary);
    assert.equal(receipt.qualifyingLossTicks,ordinary);
    assert.equal(receipt.extraordinaryLossTicks,0);
    assert.equal(receipt.liveTicks,options.researchHalfTicks);
    assert.equal(receipt.sportingTicks,receipt.liveTicks+periodTakes.reduce((sum,t)=>sum+t.takeTick-t.eventTick,0));
    assert.equal(receipt.initialAnnouncedMinutes,0);
    assert.equal(receipt.initialRecoveryTicks,0);
    assert.equal(receipt.minimumTargetTicks,receipt.nominalTicks+receipt.additionalRecoveryLossTicks);
   }
   process.stdout.write('ME02_A3_P3A_COMPARISON '+JSON.stringify({side:options.side,variantIndex:options.variantIndex,
    researchHalfTicks:options.researchHalfTicks,physicsTicks:c.physicalTick,liveTicks:c.totalLiveTicks,
    sportingTicks:c.totalSportingTicks,receipts:c.periodReceipts,officialMatchAuthority:c.officialMatchAuthority})+'\n');
   const report={...options,stop,opening,half,takes,boundaries,playedTicks:end.playedTicks,
    physicsTicks:end.tick,pausedTicks:paused,score:end.provisionalScore};
   reports.push(report);
   process.stdout.write('ME02_A2_P7_LIFECYCLE '+JSON.stringify(report)+'\n');
   for(const sample of openingDiagnostics)
    process.stdout.write('ME02_A2_P7_OPENING_PROBE '+JSON.stringify({side:options.side,variantIndex:options.variantIndex,...sample})+'\n');
   if(requireOpening){
    assert.ok(opening,'measured staged obstruction must recover to genuine original opening take');
    assert.equal(opening.playedTicks,0);assert.equal(opening.actor,'home-10');
    assert.ok(opening.takeTick>1);
    // P6 observed this complete chain after recovering the real blocker.
    // Require actual authenticated take identity and order, not exact ticks.
    assert.deepEqual(takes.map(t=>[t.kind,t.team,t.actor]),[
     ['throw-in','away','away-10'],['goal-kick','home','home-3'],
     ['throw-in','away','away-10'],['goal-kick','home','home-4'],
     ['corner','away','away-10'],['throw-in','home','home-5'],
     ['goal-kick','home','home-6']]);
    assert.equal(boundaries.length,takes.length);
    for(const t of takes){
     const event=boundaries.find(e=>e.tick===t.eventTick);
     assert.ok(event&&event.ready);
     assert.equal(event.restart,t.kind);assert.equal(event.team,t.team);
     assert.equal(event.kind,t.kind==='throw-in'?'touchline':'goal-line');
     assert.equal(event.playedTicks,t.playedTicks);
     assert.equal(t.placementTick,t.eventTick);
     assert.ok(t.takeTick>t.placementTick&&end.tick>t.takeTick);
    }
    assert.ok(takes.slice(0,6).every(t=>t.takeTick<half.takeTick));
    assert.ok(takes[6].eventTick>half.takeTick);
   }
   if(requireComplete)assert.equal(stop,'full-time','bounded baseline must physically complete both periods');
   if(requireObservedCorner){
    const t=takes.find(t=>t.kind==='corner'&&t.team==='away'&&t.actor==='away-8');
    assert.ok(t,'measured extended native corner must remain authenticated');
    const event=boundaries.find(e=>e.tick===t.eventTick);
    assert.ok(event&&event.kind==='goal-line'&&event.restart==='corner'&&event.ready);
    assert.equal(event.team,t.team);assert.equal(event.playedTicks,t.playedTicks);
    assert.ok(t.playedTicks>options.researchHalfTicks);
    assert.ok(takes.filter(t=>t.kind==='throw-in').length>=4);
    assert.ok(takes.some(next=>next.kind==='throw-in'&&next.eventTick>t.takeTick));
   }
   if(requireObservedThrow){
    // Lock the measured P3 extended lifecycle, including the original
    // boundary-to-hand-release chain and its paused clock accounting.
    const t=takes.find(t=>t.kind==='throw-in'&&t.team==='away'&&t.actor==='away-10');
    assert.ok(t,'measured extended native throw must remain authenticated');
    const event=boundaries.find(e=>e.tick===t.eventTick);
    assert.ok(event&&event.kind==='touchline'&&event.restart==='throw-in'&&event.ready);
    assert.equal(event.team,t.team);assert.equal(event.playedTicks,t.playedTicks);
    assert.ok(t.playedTicks>options.researchHalfTicks);
    assert.equal(t.placementTick,t.eventTick);
    assert.ok(t.takeTick>t.placementTick&&end.tick>t.takeTick);
    assert.equal(t.pausedTicks,t.takeTick-t.playedTicks);
    assert.equal(end.tick-end.playedTicks,paused);
   }
  }finally{a.dispose();b.dispose();}
 }
 const kinds=[...new Set(reports.flatMap(r=>[r.opening,r.half,...r.takes].filter(Boolean).map(t=>t.kind)))].sort();
 assert.equal(reports.filter(r=>r.stop==='full-time').length,5);
 assert.deepEqual(kinds,['corner','goal-kick','kickoff','throw-in']);
 process.stdout.write('ME02_A2_P7_SUMMARY '+JSON.stringify({cases:reports.length,
  completed:reports.filter(r=>r.stop==='full-time').length,observedKinds:kinds,
  missingKinds:['kickoff','throw-in','corner','goal-kick'].filter(k=>!kinds.includes(k)),
  postGoalKickoffs:reports.flatMap(r=>r.takes).filter(t=>t.kind==='kickoff').length,
  stops:reports.map(r=>r.stop)})+'\n');
});

test('ME02-A3-P3b explicit native clock authority: period boundary, placed cancellation and authentic next kickoff',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier);
 const policy=Object.freeze({policyVersion:'p3b-test-only',ordinaryAllowanceTicks:Object.freeze({'throw-in':120,corner:180,'goal-kick':120,kickoff:120}),
  physicalBudgetTicks:9000,maxContinuationTicks:0,neutralEnvelope:Object.freeze({maxAbsX:52,maxAbsY:33,maxHeight:10,maxSpeed:80})});
 for(const config of [{side:'away',researchHalfTicks:261,expectedBoundary:true,expectedPlaced:false},
  {side:'away',researchHalfTicks:300,expectedBoundary:true,expectedPlaced:true},
  {side:'home',researchHalfTicks:120,expectedBoundary:false,expectedPlaced:false}]){
  const {expectedBoundary,expectedPlaced,...options}=config;
  const session=createNativeFullFieldSession(R,{...options,nativeOpeningRequired:true,diagnosticPeriodAuthorityPolicy:policy});
  const mirror=createNativeFullFieldSession(R,{...options,nativeOpeningRequired:true,diagnosticPeriodAuthorityPolicy:policy});
  function both(method){
   const before=session.snapshot(),x=session[method](),y=mirror[method]();
   assert.deepEqual(x,y,'A3 deterministic native authority '+method+' '+x.tick);
   assert.equal(x.a3ClockComparison.state.physicalTick,x.tick);
   assert.equal(x.a3ClockComparison.state.totalLiveTicks,x.playedTicks);
   assert.equal(x.a3ClockComparison.controlsNativePhases,true);assert.equal(x.a3ClockComparison.lawfulWhistleVerified,false);
   assert.equal(x.officialMatchResult,null);assert.equal(x.matchAuthority,false);
   if(method.startsWith('place'))assert.equal(x.tick,before.tick);
   return x;
  }
  function take(){
   for(let i=0;i<3600;i++){
    const x=both('advanceRestart');
    if(x.phase!=='dead-ball-placed-awaiting-native-take')return x;
   }
   assert.fail('native take budget exceeded');
  }
  try{
   both('placeOpening');assert.equal(take().phase,'first-half');
   let observedPlacement=false;
   for(let i=0;i<3600&&session.snapshot().phase!=='half-time-awaiting-native-restart';i++){
    const x=session.snapshot();
    if(x.phase==='dead-ball-awaiting-native-restart'){both('placeRestart');observedPlacement=true;}
    else if(x.phase==='dead-ball-placed-awaiting-native-take')both('advanceRestart');
    else{assert.equal(x.phase,'first-half');both('step');}
   }
   const half=session.snapshot(),r=half.a3ClockComparison.endReceipt,c=half.a3ClockComparison.state;
   assert.equal(half.phase,'half-time-awaiting-native-restart');assert.equal(c.periodSportingTicks,options.researchHalfTicks);
   assert.equal(half.timeline.diagnosticPeriodEnd,r);assert.equal(r.tick,half.tick);assert.equal(half.pendingRestart,null);
   assert.equal(Boolean(r.boundaryEvent),expectedBoundary);assert.equal(observedPlacement,expectedPlaced);
   if(expectedBoundary){
    assert.equal(r.boundaryEvent,half.referee.lastEvent);assert.equal(r.boundaryEvent,half.timeline.lastNativeBoundaryEvent);
    assert.equal(r.boundaryEvent.restart.type,'throw-in');assert.equal(half.referee.periodEndCancelledEventTick,r.boundaryEvent.tick);
    assert.equal(half.timeline.outstandingDeadBall,false);assert.equal(half.timeline.nativeRestartAwaitingTake,false);
    assert.equal(half.timeline.matchEvents.filter(e=>e.type==='period-end-restart-cancelled').length,1);
    assert.equal(half.timeline.lastPhysicalSetPiece,null);
    assert.equal(half.playedTicks,261);
   }
   assert.throws(()=>session.step());assert.throws(()=>session.placeRestart());assert.throws(()=>session.advanceRestart());assert.equal(session.snapshot(),half);
   both('placeSecondHalf');const next=take();assert.equal(next.phase,'second-half');assert.equal(next.directionSwitchVerified,true);
   assert.equal(next.a3ClockComparison.state.periodSportingTicks,0);assert.equal(next.a3ClockComparison.state.totalLiveTicks,half.playedTicks);
   if(!expectedBoundary){
    for(let i=0;i<3600&&session.snapshot().phase!=='full-time';i++){
     const x=session.snapshot();
     if(x.phase==='dead-ball-awaiting-native-restart')both('placeRestart');
     else if(x.phase==='dead-ball-placed-awaiting-native-take')both('advanceRestart');
     else{assert.equal(x.phase,'second-half');both('step');}
    }
    const end=session.snapshot();assert.equal(end.phase,'full-time');assert.equal(end.timeline.fullTimeVerified,true);
    assert.equal(end.a3ClockComparison.state.periodReceipts.length,2);
    assert.throws(()=>session.step());assert.throws(()=>session.placeRestart());assert.throws(()=>session.advanceRestart());assert.throws(()=>session.placeSecondHalf());
    assert.equal(session.snapshot(),end);
   }
   process.stdout.write('ME02_A3_P3B_NATIVE '+JSON.stringify({side:options.side,nominal:options.researchHalfTicks,halfTick:half.tick,live:half.playedTicks,sporting:c.periodSportingTicks,cancelled:r.boundaryEvent?.tick??null,placed:observedPlacement,secondHalfTake:next.tick,terminal:session.snapshot().phase})+'\n');
  }finally{session.dispose();mirror.dispose();}
 }
});

test('ME02-A3-P4 native terminal and blocked evidence matrix',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier);
 const policy={policyVersion:'p4-test-only',ordinaryAllowanceTicks:{'throw-in':120,corner:180,'goal-kick':120,kickoff:120},
  physicalBudgetTicks:9000,maxContinuationTicks:0,neutralEnvelope:{maxAbsX:53,maxAbsY:35,maxHeight:100,maxSpeed:1000}};
 const cases=[
  {id:'take-at-target',side:'away',half:457,second:120},
  {id:'final-boundary',side:'home',half:600,second:425},
  {id:'later-crossing',side:'away',half:261,second:1200},
  {id:'missing-allowance',side:'away',half:261,second:261,overrides:{ordinaryAllowanceTicks:{}}},
  {id:'unknown-neutral',side:'home',half:120,second:120,overrides:{neutralEnvelope:{maxAbsX:0,maxAbsY:0,maxHeight:0,maxSpeed:0}}},
  {id:'budget',side:'home',half:120,second:120,overrides:{physicalBudgetTicks:240}}
 ];
 for(const c of cases){
  const options={side:c.side,researchHalfTicks:c.half,nativeOpeningRequired:true,diagnosticPeriodAuthorityPolicy:{...policy,secondPeriodTicks:c.second,...c.overrides}};
  const a=createNativeFullFieldSession(R,options),b=createNativeFullFieldSession(R,options);
  const receipts=[],boundaries=new Set();let half=null;
  try{
   for(let i=0;i<10000;i++){
    const prev=a.snapshot(),phase=prev.phase;
    if(['full-time','diagnostic-clock-blocked'].includes(phase))break;
    const method=phase==='opening-awaiting-native-placement'?'placeOpening':phase==='half-time-awaiting-native-restart'?'placeSecondHalf':
     phase==='dead-ball-awaiting-native-restart'?'placeRestart':phase==='dead-ball-placed-awaiting-native-take'?'advanceRestart':'step';
    if(method==='placeSecondHalf')half=prev;
    const x=a[method](),y=b[method]();
    assert.deepEqual(x,y,'P4 replay '+c.id+' '+method+' '+x.tick);
    const cc=x.a3ClockComparison,proj=cc.projection;
    assert.equal(proj.totalSportingTicks,cc.state.totalSportingTicks);assert.equal(proj.totalLiveTicks,cc.state.totalLiveTicks);
    assert.equal(proj.officialMatchAuthority,false);assert.equal(x.officialMatchResult,null);
    if(!cc.blocked){assert.equal(proj.physicalTick,x.tick);assert.equal(proj.totalLiveTicks,x.playedTicks);}
    if(method.startsWith('place')){assert.equal(x.tick,prev.tick);assert.equal(cc.state,prev.a3ClockComparison.state);}
    const event=x.referee.lastEvent;if(event)boundaries.add(event.tick);
    if(cc.endReceipt&&receipts.at(-1)!==cc.endReceipt)receipts.push(cc.endReceipt);
   }
   const end=a.snapshot(),cc=end.a3ClockComparison;
   assert.ok(['full-time','diagnostic-clock-blocked'].includes(end.phase),'native bounded matrix must end or block');
   for(const method of ['step','placeRestart','advanceRestart','placeSecondHalf','placeOpening'])assert.throws(()=>a[method]());
   assert.equal(a.snapshot(),end);
   if(c.id==='take-at-target'){
    assert.ok(half);const r=half.a3ClockComparison.endReceipt;
    assert.equal(half.tick,547);assert.equal(half.playedTicks,261);assert.equal(r.clockReceipt.sportingTicks,457);
    assert.equal(r.boundaryEvent,null);assert.equal(r.clockReceipt.cancelledEpisode,null);
    assert.equal(half.timeline.lastPhysicalSetPiece.tick,547);assert.equal(half.timeline.lastPhysicalSetPiece.sourceEventTick,351);
    assert.equal(r.clockReceipt.qualifyingLossTicks,76);assert.equal(half.a3ClockComparison.state.lastClosedEpisode.closure,'authenticated-take');
    assert.equal(end.phase,'full-time');
   }else if(c.id==='final-boundary'){
    assert.ok(half);assert.equal(half.tick,601);assert.equal(end.phase,'full-time');
    assert.equal(cc.endReceipt.boundaryEvent.tick,2157);assert.equal(cc.endReceipt.clockReceipt.sportingTicks,425);
    assert.equal(end.referee.lastEvent,cc.endReceipt.boundaryEvent);assert.equal(end.timeline.lastNativeBoundaryEvent,end.referee.lastEvent);
    assert.equal(end.timeline.lastPhysicalSetPiece,null);assert.equal(end.pendingRestart,null);assert.equal(end.timeline.outstandingDeadBall,false);
   }else if(c.id==='later-crossing'){
    assert.ok(half);assert.equal(half.a3ClockComparison.endReceipt.boundaryEvent.tick,351);
    assert.equal(half.timeline.lastPhysicalSetPiece,null);assert.equal(half.timeline.outstandingDeadBall,false);
    // Later natural events are observations, not injected prerequisites.
    if(boundaries.size>1)assert.ok(end.timeline.matchEvents.some(e=>e.originalRapierCrossing&&e.tick>351));
   }else{
    assert.equal(end.phase,'diagnostic-clock-blocked');assert.equal(end.timeline.fullTimeVerified,false);
    assert.equal(cc.blocked.reason,{'missing-allowance':'unclassified-native-boundary','unknown-neutral':'terminal-classification-missing',budget:'diagnostic-physical-budget-exhausted'}[c.id]);
    assert.equal(cc.blocked.sourcePhysicsTick,end.tick);assert.equal(cc.blocked.lastAcceptedClockTick,cc.state.physicalTick);
    if(c.id==='missing-allowance'){assert.equal(cc.blocked.originalBoundaryEvent,end.referee.lastEvent);assert.equal(cc.state.physicalTick+1,end.tick);assert.equal(cc.state.totalLiveTicks+1,end.playedTicks);}
   }
   process.stdout.write('ME02_A3_P4_NATIVE '+JSON.stringify({id:c.id,phase:end.phase,tick:end.tick,blocked:cc.blocked?.reason??null,boundaries:[...boundaries],receipts:receipts.map(r=>({index:r.periodIndex,tick:r.tick,live:r.clockReceipt.liveTicks,sporting:r.clockReceipt.sportingTicks,loss:r.clockReceipt.qualifyingLossTicks,additional:r.clockReceipt.additionalRecoveryLossTicks,cancelled:r.boundaryEvent?.tick??null})),officialMatchAuthority:false})+'\n');
  }finally{a.dispose();b.dispose();}
 }
});


test('UNI-02 directed recovery projection consumes the same native control observer only once',()=>{
 for(const side of ['home','away']){
  const sign=side==='home'?1:-1,other=side==='home'?'away':'home';
  const a={id:side+'-10',team:side,x:sign*29.6,y:0},d={id:other+'-2',team:other,x:sign*30.6,y:0};
  const players=[a,d],ids=players.map(p=>p.id),mask=nativeLabFundamentalMask({id:'dribble-1v1',directedDribble:true,duelTackleProfile:'sliding'});
  const native=createNativeBallControlObserver(ids,ids,mask);
  const directed=createDribbleTransitionObserver(side,'sliding',native);
  const ball={position:{x:sign*30,y:0,z:.11},velocity:{x:sign,y:0,z:0}};
  const sample=(tick,actor,action)=>({tick,players,ball,starts:[actor.id],active:[actor.id],bodyStarts:[],bodyActive:[],action,exclusiveShoeStart:true});
  const carry={tick:1,playerId:a.id,action:'carry',appliedByRapier:true,actualPhysicsImpulseApplied:true};
  const first=sample(1,a,carry);
  assert.throws(()=>createDribbleTransitionObserver(side,'sliding',{}),TypeError);
  assert.throws(()=>createDribbleTransitionObserver(side,'sliding',createNativeBallControlObserver(ids,ids,[])),TypeError);
  const stale=createDribbleTransitionObserver(side,'sliding',native);
  assert.throws(()=>stale.observe(first),TypeError);
  const witness=native.observe(first);
  assert.equal(directed.observe(first).ballControl.playerId,witness.playerId);
  assert.equal(native.snapshot(),witness);
  const tackle={tick:2,playerId:d.id,action:'tackle',defensiveTarget:{intervention:'sliding-tackle',opponentId:a.id},appliedByRapier:true,actualPhysicsImpulseApplied:true};
  const second=sample(2,d,tackle),recovery=native.observe(second),projected=directed.observe(second);
  assert.equal(projected.ballControl.playerId,null);
  assert.deepEqual(projected.getUpUntil,recovery.getUpUntil);
  assert.equal(projected.officialPossession,false);
  assert.equal(native.snapshot(),recovery);
  assert.throws(()=>native.observe(second),TypeError);
 }
});
