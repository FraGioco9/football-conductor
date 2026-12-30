import test from 'node:test';
import assert from 'node:assert/strict';
import {uniformSoloCarryAttributes} from '../src/solo-carry-attribute-calibration.mjs';
import {nativeSprintShoeApproachTarget,nativeCarryShoesOutsideBallLane,nativeCarryShoesClearOfBall,nativeCarryContactReleaseTargets,advanceD01LiveShoeGait,soloCarryTwoFootPositions,selectNativeCarryStridePhase,nativeShoeContactProfile,summarizeNativeFootTransition,hasExclusiveNativeShoeStart} from '../src/rapier-foot-contact-bridge.mjs';
import {planNativeCarryTouch,nativeOpposedCarryBearing} from '../src/isolated-dribble-touches.mjs';
import {CONTROL_CARRY_BALL_LEAD_MPS} from '../src/native-open-carry-cycle.mjs';
import {planNativeSprintRollingTorque,planNativeCarryPhaseImpulse,advanceSoloCarryPhase,nativeReferenceCarryKinematics,nativeCarryPursuitOffset,planNativeOpenCarryMotion,hasNativeOpenCarrySpace,nearestNativeCarryOpponent,nativeCarryMotionHasPriority,selectNativeOpenCarryPhase,previousNativeCarryPhase} from '../src/solo-carry-phases.mjs';

test('ME-01-QA U-01C: distant opposition shares reference movement and selected carry impulse',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1])for(const [phase,speed,rolling,gap] of [['control',0.6,0.2,0.30],['moderate',2,1.2,0.42],['sprint',4,2.4,0.60]]){
  const dir=(team==='home'?1:-1)*attackPolarity,player={id:team+'-10',team,x:dir*10,y:0,vx:dir*speed,vy:0};
  const ball={x:player.x+dir*gap,y:0,z:0.11},velocity={x:dir*rolling,y:0,z:0};
  const opponent={id:'rival',team:team==='home'?'away':'home',x:ball.x+dir*10,y:0};
  const motion=planNativeOpenCarryMotion({player,ball,velocity,opponent,attackPolarity});
  assert.equal(motion.phase,phase);
  assert.deepEqual(motion.configuration,nativeReferenceCarryKinematics(phase));
  const locked=advanceSoloCarryPhase({previousPhase:phase,lockedPhase:phase,tick:1,playerSpeedMps:speed,ballSpeedMps:rolling,ballGapM:gap});
  for(const key of Object.keys(motion.configuration))assert.equal(motion.configuration[key],locked[key]);
  assert.deepEqual(motion,planNativeOpenCarryMotion({player,ball,velocity,attackPolarity}));
  const action=planNativeCarryTouch({attacker:player,attackingSide:team,defender:opponent,ballPosition:ball,ballVelocity:velocity,phase:motion.phase,attackPolarity});
  assert.deepEqual(action.phaseProposal,planNativeCarryPhaseImpulse({phase,player,attackingSide:team,ballVelocity:velocity,ballPosition:ball,attackPolarity}));
  assert.equal(action.genuineRapierShoeStartRequired,true);
  const near={...opponent,x:ball.x+dir*3};
  assert.equal(hasNativeOpenCarrySpace(ball,near),false);
  assert.equal(planNativeOpenCarryMotion({player,ball,velocity,opponent:near,attackPolarity}),null);
  // A near opponent changes the bearing and gives Control its whole push back
  // (ME01-F step 3, #1112); the rolling-touch law stays the same.
  const opposed=planNativeCarryTouch({attacker:player,attackingSide:team,defender:near,ballPosition:ball,ballVelocity:velocity,phase,attackPolarity});
  const {angle,threatening}=nativeOpposedCarryBearing(ball,team,near,attackPolarity);
  assert.equal(threatening,true);assert.notEqual(angle,0);
  assert.deepEqual(opposed.phaseProposal,planNativeCarryPhaseImpulse({phase,player,attackingSide:team,ballVelocity:velocity,ballPosition:ball,attackPolarity,opposed:true,unit:{x:dir*Math.cos(angle),y:Math.sin(angle)}}));
 }
});

test('ME-01-QA U-01C-R2: shared active-opponent context and higher-priority motion exclusion',()=>{
 for(const team of ['home','away'])for(const polarity of [1,-1]){
  const rival=team==='home'?'away':'home',dir=(team==='home'?1:-1)*polarity;
  const ball={x:dir*12,y:0},player={id:team+'-10',team,x:ball.x-dir*0.5,y:0};
  const mate={id:team+'-9',team,x:ball.x,y:0};
  const a={id:rival+'-2',team:rival,x:ball.x+dir*4,y:0};
  const b={id:rival+'-3',team:rival,x:ball.x-dir*4,y:0};
  const keeper={id:rival+'-1',team:rival,x:ball.x+dir*8,y:0,role:'goalkeeper'};
  const actors=[b,mate,keeper,player,a],snapshot=[...actors];
  assert.equal(nearestNativeCarryOpponent(player,ball,actors),a);
  assert.equal(nearestNativeCarryOpponent(player,ball,[...actors].reverse()),a);
  assert.deepEqual(actors,snapshot);
  assert.equal(nearestNativeCarryOpponent(player,ball,[player,mate,keeper]),keeper);
  assert.equal(nearestNativeCarryOpponent(player,ball,[player,mate]),null);
  const eligible={movementKind:'carry-ball'};
  assert.equal(nativeCarryMotionHasPriority(eligible),true);
  for(const kind of ['approach-ball','press-ball','support-run','goalkeeping','aerial-approach','getting-up'])
   assert.equal(nativeCarryMotionHasPriority({movementKind:kind}),false);
  for(const blocked of [{restartPlacement:{}},{recoveryLocked:true},{balance:{}},{slide:{phase:'slide'}},{slide:{phase:'recovery'}},{shoulder:{}},{deliveryPlan:{kind:'aerial-approach'}}])
   assert.equal(nativeCarryMotionHasPriority({...eligible,...blocked}),false);
 }
});

test('ME-01-QA U-01D: common carry gait and same-tick native phase eligibility',()=>{
 for(const team of ['home','away'])for(const polarity of [1,-1])for(const phase of ['control','moderate','sprint']){
  const dir=(team==='home'?1:-1)*polarity;
  const player={id:team+'-10',team,role:'forward',x:0,y:0,vx:dir*3,vy:0,facingRad:dir===1?0:Math.PI};
  const ball={position:{x:dir*.55,y:.05,z:.11},velocity:{x:dir*2,y:0,z:0}};
  let a=0,b=0;
  for(let tick=1;tick<=120;tick++){
   const solo=advanceD01LiveShoeGait({phaseRad:a,player,ball,tick,solo:true,carryPhase:phase});
   const native=advanceD01LiveShoeGait({phaseRad:b,player,ball,tick,carryPhase:phase});
   assert.deepEqual(native,solo);
   assert.equal(native.nativeShoeEventCreated,false);
   assert.equal(native.ballImpulseCreated,false);
   a=solo.phaseRad;b=native.phaseRad;
  }
  const active=new Set([player.id]),d={id:player.id,tick:4,kind:'carry-ball',carryPhase:phase};
  assert.equal(selectNativeCarryStridePhase(player,[d],4,active),phase);
  assert.equal(selectNativeCarryStridePhase(player,[d],5,active),null);
  assert.equal(selectNativeCarryStridePhase(player,[{...d,kind:'getting-up'}],4,active),null);
  assert.equal(selectNativeCarryStridePhase(player,[{...d,carryPhase:'invalid'}],4,active),null);
  assert.equal(selectNativeCarryStridePhase(player,[d],4,new Set()),null);
  assert.equal(selectNativeCarryStridePhase({...player,role:'goalkeeper'},[d],4,active),null);
 }
});

test('ME-01-QA U-01E1: shared native shoe geometry and exclusive contact reduction',()=>{
 const standard=nativeShoeContactProfile();
 assert.deepEqual(standard,{halfLengthM:.105,halfWidthM:.052,halfHeightM:.035,roundingM:.020,friction:.65,restitution:.12});
 const masks=[[],['left'],['right'],['left','right']];
 for(const prev of masks)for(const next of masks)for(const starts of masks){
  const p=new Set(prev),n=new Set(next),s=new Set(starts);
  const observed=summarizeNativeFootTransition(p,n,s);
  assert.equal(observed.actorStarted,prev.length===0&&next.length>0);
  assert.equal(observed.actorEnded,prev.length>0&&next.length===0);
  assert.equal(observed.exclusivePhysicalStart,starts.length===1&&next.length===1&&starts[0]===next[0]);
  assert.deepEqual([...p],prev);assert.deepEqual([...n],next);assert.deepEqual([...s],starts);
 }
 assert.throws(()=>summarizeNativeFootTransition(new Set(['other']),new Set(),new Set()),/foot sets/);
});

test('ME-01-QA U-01E2: paired physical contact authorization never equates two shoes to one exclusive foot',()=>{
 for(const team of ['home','away']){
  const id=team+'-10',other=(team==='home'?'away':'home')+'-2';
  const masks=[[],['left'],['right'],['left','right']];
  for(const started of masks)for(const active of masks)for(const exclusivePhysicalStart of [false,true]){
   const pair={actorId:id,independentColliders:2,started,active,exclusivePhysicalStart};
   const c={started:[id],active:[id],nativePairedFeet:{[id]:pair}};
   const expected=exclusivePhysicalStart&&started.length===1&&active.length===1&&started[0]===active[0];
   assert.equal(hasExclusiveNativeShoeStart(c,id),expected);
   assert.equal(hasExclusiveNativeShoeStart({...c,active:[id,other]},id),false);
   assert.equal(hasExclusiveNativeShoeStart({...c,started:[]},id),false);
   assert.equal(hasExclusiveNativeShoeStart({...c,nativePairedFeet:{}},id),false);
   assert.equal(hasExclusiveNativeShoeStart({started:[id],active:[id],nativeSoloFeet:{...pair,actorId:id}},id),expected);
  }
  assert.equal(hasExclusiveNativeShoeStart({started:[id],active:[id]},id),true);
  assert.equal(hasExclusiveNativeShoeStart({started:[id],active:[other]},id),false);
 }
});

test('ME-01-QA U-04c: shared automatic carry transitions preserve same-tick actor history',()=>{
 const samples=[[0,0,.2],[1.45,.9,.4],[2.58,2.2,.46],[2.5,1.9,.42],[2.44,1.9,.42],[.99,.54,.30]];
 for(const previousPhase of ['control','moderate','sprint'])for(const [playerSpeedMps,ballSpeedMps,ballGapM] of samples){
  const input={previousPhase,playerSpeedMps,ballSpeedMps,ballGapM};
  assert.equal(advanceSoloCarryPhase({...input,tick:8}).phase,selectNativeOpenCarryPhase(input));
  for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
   const dir=(team==='home'?1:-1)*attackPolarity;
   const player={id:team+'-10',team,x:0,y:0,vx:dir*playerSpeedMps,vy:0};
   const motion=planNativeOpenCarryMotion({player,ball:{x:dir*ballGapM,y:0},velocity:{x:dir*ballSpeedMps,y:0},attackPolarity,previousPhase});
   assert.equal(motion.phase,selectNativeOpenCarryPhase(input));
  }
 }
 const decision={id:'home-10',tick:7,kind:'carry-ball',carryPhase:'sprint'};
 assert.equal(previousNativeCarryPhase([decision],'home-10',7),'sprint');
 assert.equal(previousNativeCarryPhase([decision],'away-10',7),null);
 assert.equal(previousNativeCarryPhase([decision],'home-10',8),null);
 assert.equal(previousNativeCarryPhase([{...decision,kind:'press-ball'}],'home-10',7),null);
 assert.equal(previousNativeCarryPhase([{...decision,carryPhase:'invalid'}],'home-10',7),null);
 assert.equal(selectNativeOpenCarryPhase({previousPhase:'sprint',playerSpeedMps:2.5,ballSpeedMps:1.9,ballGapM:.42}),'sprint');
 assert.equal(selectNativeOpenCarryPhase({previousPhase:null,playerSpeedMps:2.5,ballSpeedMps:1.9,ballGapM:.42}),'moderate');
});

test('ME-01-QA U-04c2: current automatic Carry uses common pursuit and kinematics, archive stays explicit',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1])
 for(const phase of ['control','moderate','sprint']){
  const dir=(team==='home'?1:-1)*attackPolarity;
  for(const [speed,rolling,gap] of [[0,0,.3],[2,1.5,.42],[4,3,.65],[5,4,1.6]]){
   const player={id:team+'-10',team,x:dir*10,y:0,vx:dir*speed,vy:0};
   const ball={x:player.x+dir*gap,y:.2,z:.11},velocity={x:dir*rolling,y:0,z:0};
   const observed={previousPhase:phase,tick:8,playerSpeedMps:speed,ballSpeedMps:rolling,ballGapM:Math.hypot(ball.x-player.x,ball.y-player.y)};
   const current=advanceSoloCarryPhase(observed);
   const motion=planNativeOpenCarryMotion({player,ball,velocity,attackPolarity,phase:current.phase});
   const collective=planNativeOpenCarryMotion({player,ball,velocity,attackPolarity,previousPhase:phase});
   assert.deepEqual(motion,collective);
   for(const key of Object.keys(motion.configuration))assert.equal(current[key],motion.configuration[key]);
   const archive=advanceSoloCarryPhase({...observed,historicalKinematics:true});
   assert.equal(archive.phase,current.phase);
   assert.equal(archive.maxSpeedMps,{control:3,moderate:4,sprint:4.5}[archive.phase]);
   assert.equal(Object.hasOwn(current,'carryPlayerAttributes'),false);
   const attrs=uniformSoloCarryAttributes(75);
   const locked=advanceSoloCarryPhase({...observed,lockedPhase:phase,playerAttributes:attrs});
   const research=planNativeOpenCarryMotion({player,ball,velocity,phase,attackPolarity,playerAttributes:attrs,sprintLeadM:0});
   for(const key of Object.keys(research.configuration))assert.equal(locked[key],research.configuration[key]);
  }
 }
 assert.throws(()=>advanceSoloCarryPhase({tick:1,playerSpeedMps:0,ballSpeedMps:0,ballGapM:0,historicalKinematics:'true'}),TypeError);
});

test('ME-02 open dribble pursuit and impulse share the same goalward direction after beating a rival',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1])for(const y of [-9,9]){
  const dir=(team==='home'?1:-1)*attackPolarity,player={team,x:dir*29.6,y,vx:dir*2,vy:0};
  const ball={x:dir*30,y},velocity={x:dir*.8,y:0};
  const opponent={team:team==='home'?'away':'home',x:dir*20,y};
  const motion=planNativeOpenCarryMotion({player,ball,velocity,opponent,phase:'moderate',attackPolarity});
  const action=planNativeCarryTouch({attacker:player,attackingSide:team,defender:opponent,ballPosition:ball,ballVelocity:velocity,phase:motion.phase,attackPolarity});
  const unit={x:action.desiredVelocity.x/action.phaseProposal.controlledTargetSpeedMps,y:action.desiredVelocity.y/action.phaseProposal.controlledTargetSpeedMps};
  const expected=planNativeCarryPhaseImpulse({phase:motion.phase,player,attackingSide:team,ballVelocity:velocity,ballPosition:ball,attackPolarity,unit});
  assert.ok(action.dy*y<0&&action.dx*dir>0);
  assert.ok(Math.abs(action.magnitudeNs-Math.hypot(expected.impulseNs.x,expected.impulseNs.y))<1e-9);
  assert.ok(Math.abs(action.dx-expected.impulseNs.x)<1e-9&&Math.abs(action.dy-expected.impulseNs.y)<1e-9);
  assert.ok(action.magnitudeNs<=1.50+1e-9);
  const post={x:velocity.x+action.dx/.43,y:velocity.y+action.dy/.43};
  assert.ok(Math.abs(-unit.y*post.x+unit.x*post.y)<Math.abs(-unit.y*velocity.x+unit.x*velocity.y));
  assert.ok(Math.abs((motion.target.x-ball.x)*unit.y-(motion.target.y-ball.y)*unit.x)<1e-9);
  const solo=planNativeOpenCarryMotion({player,ball,velocity,phase:'moderate',attackPolarity});
  assert.deepEqual(solo.target,motion.target);
 }
});

test('ME-02 Moderate rolling-ball release uses common mirrored pursuit, not a touch timer',()=>{
 const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,actual+' != '+expected);
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity;
  for(const phase of ['control','moderate','sprint']){
   const configuration=nativeReferenceCarryKinematics(phase);
   const player={id:team+'-10',team,x:dir*10,y:0,vx:dir*3,vy:0};
   const sample=(ahead,forward)=>nativeCarryPursuitOffset({phase,configuration,player,ball:{x:player.x+dir*ahead,y:0},velocity:{x:dir*forward,y:0},attackPolarity});
   if(phase==='moderate'){
    close(sample(.65,2.5),-.14);close(sample(.52,2.5),-.10);
    close(sample(.30,2.5),-.06);close(sample(.65,.8),-.06);
    close(sample(.65,-2),-.06);close(sample(.60,1.4),-.10);
   }else if(phase==='control'){
    close(sample(.65,2.5),configuration.ballTargetOffsetM);
    close(sample(.30,0),configuration.ballTargetOffsetM);
   }else{
    // The slower ball now uses the .50m recovery reference, not the .85m fast lead.
    const matched=(2.5+2.4*(.65-.50))**2/(2*configuration.brakingMps2)-.65;
    close(sample(.65,2.5),.33+(Math.max(-.50,matched)-.33)*(2/3));
    close(sample(.30,2.5),.08);close(sample(.65,0),-.18);
   }
   const ball={x:player.x+dir*.65,y:0},velocity={x:dir*2.5,y:0};
   const shared=planNativeOpenCarryMotion({phase,player,ball,velocity,attackPolarity});
   assert.equal(shared.cycle.phase,phase);close(shared.target.y,ball.y);
   const archive=planNativeOpenCarryMotion({phase,player,ball,velocity,attackPolarity,historicalFixedCarry:true});
   const archiveOffset=nativeCarryPursuitOffset({phase,configuration,player,ball,velocity,attackPolarity,historicalFixedCarry:true});
   close(archive.target.x-ball.x,dir*archiveOffset);
  }
 }
});

test('ME-02 U-05g shared Sprint rolling clearance follows real geometry, not a contact timer',()=>{
 const profile=nativeShoeContactProfile(),clearance=.11+profile.halfWidthM+profile.roundingM+.01;
 for(const dir of [1,-1]){
  const player={x:0,y:0,facingRad:dir===1?0:Math.PI};
  const gait={phaseRad:0,carryPhase:'sprint',observedAheadM:.55,observedLateralM:0,observedPlayerForwardMps:3.7,observedBallForwardMps:4.4,observedBallSpeedMps:4.4,forwardM:-.055,sideM:0};
  const lateral=feet=>Math.abs(feet.left.y-feet.right.y);
  const rolling=soloCarryTwoFootPositions(player,gait,{rollingClearanceM:clearance});
  assert.ok(lateral(rolling)>lateral(soloCarryTwoFootPositions(player,gait)));
  assert.ok(Math.abs(lateral(rolling)-2*clearance)<1e-9);
  for(const change of [{observedAheadM:.29},{observedBallForwardMps:0,observedBallSpeedMps:0},{observedBallForwardMps:-2,observedBallSpeedMps:2},{carryPhase:'moderate'}]){
   const changed={...gait,...change};
   assert.deepEqual(soloCarryTwoFootPositions(player,changed,{rollingClearanceM:clearance}),soloCarryTwoFootPositions(player,changed));
  }
  const control={...gait,carryPhase:'control'};
  assert.ok(lateral(soloCarryTwoFootPositions(player,control,{rollingClearanceM:clearance}))>lateral(soloCarryTwoFootPositions(player,control)));
  const catchup={...gait,observedAheadM:.45,observedPlayerForwardMps:5};
  assert.ok(lateral(soloCarryTwoFootPositions(player,catchup,{rollingClearanceM:clearance}))<lateral(rolling));
 }
 assert.throws(()=>soloCarryTwoFootPositions({x:0,y:0,facingRad:0},null,{rollingClearanceM:-1}),TypeError);
});

test('ME-02 U-06b shared physical launch and rolling lead exceed archived fixed inputs without new contact authority',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1])for(const phase of ['control','moderate','sprint']){
  const dir=(team==='home'?1:-1)*attackPolarity,actor={id:team+'-10',team,x:0,y:0,vx:dir*.6,vy:0};
  const args={phase,player:actor,attackingSide:team,attackPolarity,ballVelocity:{x:0,y:0}};
  const current=planNativeCarryPhaseImpulse(args),historical=planNativeCarryPhaseImpulse({...args,historicalFixedCarry:true});
  assert.ok(current.controlledTargetSpeedMps>historical.controlledTargetSpeedMps);
  assert.ok(dir*current.impulseNs.x>dir*historical.impulseNs.x);
  assert.ok(current.controlledTargetSpeedMps<=current.calibratedTargetSpeedMps);
  assert.equal(current.impulseNs.y,0);assert.equal(current.impulseNs.z,0);
  const rolling=planNativeCarryPhaseImpulse({...args,ballVelocity:{x:dir*current.calibratedTargetSpeedMps,y:0}});
  assert.equal(rolling.impulseNs,null);
  const expectedOld=phase==='control'?2.6:phase==='moderate'?3.55:5.8;
  assert.equal(historical.calibratedTargetSpeedMps,expectedOld);
 }
});

test('ME-02 U-06c shared Sprint lets rolling ball lead and catches up without a timed gate',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity,player={team,x:dir*10,y:0,vx:dir*4.5,vy:0},configuration=nativeReferenceCarryKinematics('sprint');
  const args=(gap,v)=>({phase:'sprint',configuration,player,ball:{x:player.x+dir*gap,y:0},velocity:{x:dir*v,y:0},attackPolarity});
  const close=args(.54,4.5),wide=args(.90,4.5),rolling=nativeCarryPursuitOffset(close),old=nativeCarryPursuitOffset({...close,historicalFixedCarry:true});
  assert.ok(Number.isFinite(rolling),'live pursuit is finite');assert.ok(rolling>=-.50);assert.ok(nativeCarryPursuitOffset(wide)+.90>rolling+.54);
  for(const [gap,v] of [[.30,4.5],[.65,0],[.65,-2]])assert.equal(nativeCarryPursuitOffset(args(gap,v)),nativeCarryPursuitOffset({...args(gap,v),historicalFixedCarry:true}));
  const compact=planNativeCarryPhaseImpulse({phase:'sprint',player,attackingSide:team,attackPolarity,ballVelocity:{x:dir*2,y:0},compactCarry:true});
  const historical=planNativeCarryPhaseImpulse({phase:'sprint',player,attackingSide:team,attackPolarity,ballVelocity:{x:dir*2,y:0},historicalFixedCarry:true});
  assert.deepEqual(compact,historical);
 }
});

test('ME-02 U-06d candidate closes on decelerating Sprint ball while preserving fast rolling lead',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity;
  const player={team,x:dir*10,y:0,vx:dir*4.5,vy:0};
  const configuration=nativeReferenceCarryKinematics('sprint');
  const args=(ahead,forward)=>({phase:'sprint',configuration,player,ball:{x:player.x+dir*ahead,y:0},velocity:{x:dir*forward,y:0},attackPolarity});
  const offset=(ahead,forward)=>nativeCarryPursuitOffset(args(ahead,forward));
  const fixedGapOffset=(ahead,forward)=>Math.max(-.50,Math.min(.50,Math.max(0,Math.min(configuration.maxSpeedMps,forward+2.4*(ahead-.85)))**2/(2*configuration.brakingMps2)-ahead));
  for(const ahead of [.55,.70,.85]){
   assert.ok(offset(ahead,3.5)>fixedGapOffset(ahead,3.5),'close earlier when the ball slows');
   assert.ok(offset(ahead,5.2)+ahead>0,'fast rolling lead retains a forward pursuit target');
   assert.ok(offset(ahead,4.5)>=fixedGapOffset(ahead,4.5),'smooth intermediate recovery');
   for(const forward of [0,-2])assert.equal(offset(ahead,forward),nativeCarryPursuitOffset({...args(ahead,forward),historicalFixedCarry:true}));
  }
  assert.equal(offset(.30,4.5),nativeCarryPursuitOffset({...args(.30,4.5),historicalFixedCarry:true}));
 }
});

test('ME-02 U-20 all open styles share impulse-derived launch, running reference and planar ceiling',()=>{
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity;
  for(const [phase,budget,cap] of [['control',1.10,3.35],['moderate',1.50,4.65],['sprint',2.55,7.20]]){
   const plan=(runner,ball,extra={})=>planNativeCarryPhaseImpulse({phase,player:{team,vx:dir*runner,vy:0},attackingSide:team,attackPolarity,ballVelocity:{x:dir*ball,y:0},...extra});
   for(const [runner,ball] of [[0,0],[.6,0],[1.4,0],[2.7,2.8],[3.2,2],[5,4],[3.2,-1]]){
    const proposal=plan(runner,ball),target=Math.min(cap*.98,runner+(phase==='control'?CONTROL_CARRY_BALL_LEAD_MPS:budget/.43));
    near(proposal.controlledTargetSpeedMps,target);
    const delta=target-ball;
    if(delta>.12){
     near(dir*proposal.impulseNs.x,Math.min(budget,.43*delta));
     assert.equal(proposal.impulseNs.y,0);assert.equal(proposal.impulseNs.z,0);
    }else assert.equal(proposal.impulseNs,null);
   }
   assert.equal(plan(3.2,cap).impulseNs,null);
  }
  const old=planNativeCarryPhaseImpulse({phase:'sprint',player:{team,vx:dir*3.2,vy:0},attackingSide:team,attackPolarity,ballVelocity:{x:dir*2.8,y:0},historicalFixedCarry:true});
  near(old.controlledTargetSpeedMps,4.25);
 }
});
test('ME-02 U-20 bounded vector correction uses the same planar safety budget for every style',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1])for(const [phase,budget,limit] of [['control',1.10,3.35],['moderate',1.50,4.65],['sprint',2.55,7.20]])for(const lateral of [0,.2,.7,-1.5,3,7]){
  const dir=(team==='home'?1:-1)*attackPolarity,cap=limit*.98,velocity={x:dir*2.8,y:lateral};
  const plan=planNativeCarryPhaseImpulse({phase,player:{team,vx:dir*5,vy:0},attackingSide:team,attackPolarity,ballVelocity:velocity});
  assert.ok(plan.controlledTargetSpeedMps<=cap+1e-9);
  if(plan.impulseNs){
   assert.ok(Math.hypot(plan.impulseNs.x,plan.impulseNs.y)<=budget+1e-9);
   assert.equal(plan.impulseNs.z,0);
   const after={x:velocity.x+plan.impulseNs.x/.43,y:lateral+plan.impulseNs.y/.43};
   assert.ok(Math.hypot(after.x,after.y)<=Math.max(cap,Math.hypot(velocity.x,lateral))+1e-9);
   if(Math.abs(lateral)>.25)assert.ok(Math.abs(after.y)<Math.abs(lateral));
   else assert.equal(plan.impulseNs.y,0);
  }
 }
});

test('ME-02 archived U-06e rolling torque diagnostic remains bounded; no current style requests it',()=>{
 const radius=.11,mass=.43,inertia=(2/3)*mass*radius**2;
 for(const dir of [1,-1]){
  const args={proposal:{phase:'sprint',rollingSprintPushBlend:1},impulseNs:{x:dir*1.2,y:0,z:0},position:{z:radius},velocity:{x:dir*5.922,z:0},angularVelocity:{y:dir*15},principalInertia:{y:inertia},ballRadiusM:radius};
  const torque=planNativeSprintRollingTorque(args);
  assert.ok(torque);assert.ok(dir*torque.torqueImpulseNms.y>0);
  assert.ok(Math.abs(torque.torqueImpulseNms.y)<=.68*radius*1.2+1e-12);
  assert.equal(torque.torqueImpulseNms.x,0);assert.equal(torque.torqueImpulseNms.z,0);
  const after=dir*(args.angularVelocity.y+torque.torqueImpulseNms.y/inertia);
  assert.ok(after<=5.922/radius+1e-9);assert.ok(after>15);
  const partial=planNativeSprintRollingTorque({...args,proposal:{phase:'sprint',rollingSprintPushBlend:.25}});
  assert.ok(Math.abs(partial.torqueImpulseNms.y)<Math.abs(torque.torqueImpulseNms.y));
  for(const invalid of [{proposal:{phase:'control',rollingSprintPushBlend:1}},{proposal:{phase:'sprint'}},{position:{z:radius+.05}},{velocity:{x:dir*5.922,z:.4}},{velocity:{x:-dir*5.922,z:0}},{angularVelocity:{y:dir*60}},{impulseNs:{x:dir*1.2,y:.1,z:0}}])
   assert.equal(planNativeSprintRollingTorque({...args,...invalid}),null);
 }
 for(const phase of ['control','moderate','sprint']){
  const args={phase,player:{team:'home',vx:3.2,vy:0},attackingSide:'home',ballVelocity:{x:2.8,y:0}};
  assert.equal(planNativeCarryPhaseImpulse({...args,compactCarry:true}).rollingSprintPushBlend,undefined);
  assert.equal(planNativeCarryPhaseImpulse({...args,historicalFixedCarry:true}).rollingSprintPushBlend,undefined);
  assert.equal(planNativeCarryPhaseImpulse({...args,ballVelocity:{x:0,y:0}}).rollingSprintPushBlend,undefined);
  assert.equal(planNativeCarryPhaseImpulse(args).rollingSprintPushBlend,undefined);
 }
});

test('ME-02 U-06g Sprint contact recovery opens both shoe tracks only after observed persistence',()=>{
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const p={x:2,y:3,facingRad},c=Math.cos(facingRad),s=Math.sin(facingRad);
  const at=(forward,side)=>({...p,x:p.x+forward*c-side*s,y:p.y+forward*s+side*c});
  const stance={left:at(.05,.09),right:at(-.03,-.09)},ball=at(.45,.06);
  const localSide=f=>-(f.x-p.x)*s+(f.y-p.y)*c;
  const localForward=f=>(f.x-p.x)*c+(f.y-p.y)*s;
  assert.equal(nativeCarryContactReleaseTargets(stance,p,ball,.19,0,'sprint'),stance);
  assert.equal(nativeCarryContactReleaseTargets(stance,p,ball,.19,1,'sprint'),stance);
  const release=nativeCarryContactReleaseTargets(stance,p,ball,.19,2,'sprint');
  assert.ok(localSide(release.left)-localSide(ball)>=.225-1e-9);
  assert.ok(localSide(ball)-localSide(release.right)>=.225-1e-9);
  assert.ok(Math.abs(localForward(release.left)-localForward(stance.left)+.08)<1e-9);
  assert.ok(Math.abs(localForward(release.right)-localForward(stance.right)+.08)<1e-9);
  assert.deepEqual(nativeCarryContactReleaseTargets(stance,p,ball,.19,8,'sprint'),release);
  assert.equal(nativeCarryContactReleaseTargets(stance,p,ball,.19,0,'sprint'),stance);
 }
});

test('ME-02 U-06h slower Carry phases permit initial touch but recover both tracks on persistent contact',()=>{
 for(const phase of ['control','moderate'])for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const p={x:2,y:3,facingRad},c=Math.cos(facingRad),s=Math.sin(facingRad);
  const at=(forward,side)=>({...p,x:p.x+forward*c-side*s,y:p.y+forward*s+side*c});
  const stance={left:at(.05,.09),right:at(-.03,-.09)},ball=at(.45,.06);
  for(const ticks of [0,1,2,3])assert.equal(nativeCarryContactReleaseTargets(stance,p,ball,.19,ticks,phase),stance);
  const release=nativeCarryContactReleaseTargets(stance,p,ball,.19,4,phase);
  assert.deepEqual(release,nativeCarryContactReleaseTargets(stance,p,ball,.19,2,'sprint'));
  assert.equal(nativeCarryContactReleaseTargets(stance,p,ball,.19,10,null),stance);
  assert.equal(nativeCarryContactReleaseTargets(stance,p,ball,.19,0,phase),stance);
 }
});

test('ME-02 U-06i Moderate recovery requires both real shoe envelopes to clear the ball',()=>{
 const profile={halfLengthM:.105,halfWidthM:.052,roundingM:.020},radius=.11;
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad);
  const ball={x:2,y:3};
  const shoe=(forward,side)=>({x:ball.x+(forward-.22)*c-side*s,y:ball.y+(forward-.22)*s+side*c,facingRad});
  const clear=shoe(0,.217),near=shoe(0,.184),otherClear=shoe(0,-.217),otherNear=shoe(0,-.184);
  assert.equal(nativeCarryShoesClearOfBall([clear,otherClear],ball,profile,radius),true);
  assert.equal(nativeCarryShoesClearOfBall([near,otherClear],ball,profile,radius),false);
  assert.equal(nativeCarryShoesClearOfBall([clear,otherNear],ball,profile,radius),false);
  assert.equal(nativeCarryShoesClearOfBall([shoe(-.28,.01),shoe(-.29,-.01)],ball,profile,radius),true);
  assert.equal(nativeCarryShoesClearOfBall([clear],ball,profile,radius),false);
 }
});

test('ME-02 U-06j Moderate release completes lateral withdrawal before re-entry',()=>{
 const profile={halfLengthM:.105,halfWidthM:.052,roundingM:.020},radius=.11;
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad),ball={x:2,y:3},player={facingRad};
  const shoe=(forward,side)=>({x:ball.x+(forward-.22)*c-side*s,y:ball.y+(forward-.22)*s+side*c,facingRad});
  const clear=[shoe(0,.217),shoe(0,-.217)];
  const rear=[shoe(-.28,.01),shoe(-.29,-.01)];
  assert.equal(nativeCarryShoesClearOfBall(rear,ball,profile,radius),true);
  assert.equal(nativeCarryShoesOutsideBallLane(rear,player,ball,profile,radius),false);
  assert.equal(nativeCarryShoesOutsideBallLane(clear,player,ball,profile,radius),true);
  assert.equal(nativeCarryShoesOutsideBallLane([clear[0],shoe(-.3,-.08)],player,ball,profile,radius),false);
  assert.equal(nativeCarryShoesOutsideBallLane([clear[1],clear[0]],player,ball,profile,radius),false);
  assert.equal(nativeCarryShoesOutsideBallLane(clear,null,ball,profile,radius),false);
 }
});

test('ME-02 U-06k Sprint pursues a decelerating rolling ball before jogging pace',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity,player={team,x:dir*10,y:0,vx:dir*4.5,vy:0};
  const configuration=nativeReferenceCarryKinematics('sprint');
  const args=(ahead,forward)=>({phase:'sprint',configuration,player,ball:{x:player.x+dir*ahead,y:0},velocity:{x:dir*forward,y:0},attackPolarity});
  const baseline=(ahead,forward)=>{
   const scale=Math.max(0,Math.min(1,(ahead-.44)/.16));
   const original=Math.abs(forward)<.45?-.18:.08+.25*scale;
   const blend=Math.max(0,Math.min(1,(forward-1.5)/1.5))*Math.max(0,Math.min(1,(ahead-.35)/.15));
   const gap=.50+.35*Math.max(0,Math.min(1,(forward-3.5)/1.5));
   const speed=Math.max(0,Math.min(configuration.maxSpeedMps,forward+2.4*(ahead-gap)));
   const matched=Math.max(-.50,Math.min(.50,speed**2/(2*configuration.brakingMps2)-ahead));
   return original+(matched-original)*blend;
  };
  for(const ahead of [.55,.65,.75,.85])for(const forward of [3.5,4,4.5,4.9]){
   const offset=nativeCarryPursuitOffset(args(ahead,forward));
   assert.ok(offset+ahead>0,'forward pursuit remains reachable');
   assert.ok(offset<=.95&&offset>=-.50);
  }
  for(const [ahead,forward] of [[.3,4.5],[.65,0],[.65,-2]])
   assert.ok(Math.abs(nativeCarryPursuitOffset(args(ahead,forward))-baseline(ahead,forward))<1e-10);
  assert.ok(Math.abs(nativeCarryPursuitOffset({...args(.65,4.5),historicalFixedCarry:true})-.33)<1e-10);
 }
});

test('ME-02 U-06l Control rolling clearance is live, mirrored and restores a reachable stride',()=>{
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const player={x:2,y:3,facingRad},c=Math.cos(facingRad),s=Math.sin(facingRad);
  const gait={carryPhase:'control',phaseRad:1.2,forwardM:.04,sideM:0,observedAheadM:.58,observedLateralM:0,
   observedPlayerForwardMps:2.5,observedBallForwardMps:3,observedBallSpeedMps:3};
  const options={rollingClearanceM:.19};
  const spread=stance=>Math.abs(-(stance.left.x-stance.right.x)*s+(stance.left.y-stance.right.y)*c)/2;
  const old=soloCarryTwoFootPositions(player,gait);
  const rolling=soloCarryTwoFootPositions(player,gait,options);
  assert.ok(Math.abs(spread(old)-.085)<1e-10);
  assert.ok(Math.abs(spread(rolling)-.19)<1e-10);
  const close={...gait,observedAheadM:.36,observedBallForwardMps:2,observedPlayerForwardMps:3,observedBallSpeedMps:2};
  assert.deepEqual(soloCarryTwoFootPositions(player,close,options),soloCarryTwoFootPositions(player,close));
  const stopped={...gait,observedBallForwardMps:0,observedBallSpeedMps:0};
  assert.deepEqual(soloCarryTwoFootPositions(player,stopped,options),soloCarryTwoFootPositions(player,stopped));
  const reverse={...gait,observedBallForwardMps:-2,observedBallSpeedMps:2};
  assert.deepEqual(soloCarryTwoFootPositions(player,reverse,options),soloCarryTwoFootPositions(player,reverse));
  const intermediate={...gait,observedAheadM:.50,observedBallForwardMps:2.2,observedBallSpeedMps:2.2,observedPlayerForwardMps:2.5};
  const mid=spread(soloCarryTwoFootPositions(player,intermediate,options));
  assert.ok(mid>.085&&mid<.19);
  const moderate={...gait,carryPhase:'moderate'};
  assert.deepEqual(soloCarryTwoFootPositions(player,moderate,options),soloCarryTwoFootPositions(player,moderate));
  assert.deepEqual(soloCarryTwoFootPositions(player,null,options),soloCarryTwoFootPositions(player,null));
 }
});

test('ME-02 U-07 shared Moderate rolling pursuit and launch preserve acquisition',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity,player={team,x:dir*10,y:0,vx:dir*3.2,vy:0};
  const configuration=nativeReferenceCarryKinematics('moderate');
  const args=(ahead,forward)=>({phase:'moderate',configuration,player,ball:{x:player.x+dir*ahead,y:0},velocity:{x:dir*forward,y:0},attackPolarity});
  const old=a=>nativeCarryPursuitOffset({...a,historicalFixedCarry:true});
  for(const [gap,forward] of [[.30,4],[.65,0],[.65,-2],[.65,2.5]])
   assert.equal(nativeCarryPursuitOffset(args(gap,forward)),old(args(gap,forward)));
  assert.ok(nativeCarryPursuitOffset(args(.65,3.8))>old(args(.65,3.8)));
  const launch=planNativeCarryPhaseImpulse({phase:'moderate',player:{...player,vx:0},attackingSide:team,attackPolarity,ballVelocity:{x:0,y:0}});
  assert.ok(Math.abs(launch.controlledTargetSpeedMps-1.50/.43)<1e-10);
  assert.equal(launch.calibratedTargetSpeedMps,4.65);
 }
});
test('ME-02 U-07 shared Sprint physical shoe approach preserves ordinary steps and limits near closing',()=>{
 const profile={halfLengthM:.105,halfWidthM:.052,roundingM:.020},radius=.11;
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad);
  const previous={x:2,y:3,facingRad};
  const at=d=>({...previous,x:previous.x+d*c,y:previous.y+d*s});
  const ball=(gap,speed)=>({position:{x:previous.x+(.22+gap)*c,y:previous.y+(.22+gap)*s,z:radius},velocity:{x:speed*c,y:speed*s,z:0}});
  const desired=at(.115);
  const corrected=nativeSprintShoeApproachTarget(desired,previous,ball(.25,3),profile,radius);
  assert.ok(Math.abs(Math.hypot(corrected.x-previous.x,corrected.y-previous.y)-5/60)<1e-9);
  assert.equal(nativeSprintShoeApproachTarget(desired,previous,ball(.8,3),profile,radius),desired);
  assert.equal(nativeSprintShoeApproachTarget(desired,previous,ball(.25,0),profile,radius),desired);
  const away=at(-.08);
  assert.equal(nativeSprintShoeApproachTarget(away,previous,ball(.25,3),profile,radius),away);
  const normal=at(.06);
  assert.equal(nativeSprintShoeApproachTarget(normal,previous,ball(.25,3),profile,radius),normal);
 }
});

test('ME-02 U-20 Sprint launch and established run use the common impulse budget, preserving historic research',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity;
  const plan=(runner,ball,extra={})=>planNativeCarryPhaseImpulse({phase:'sprint',player:{team,vx:dir*runner,vy:0},attackingSide:team,attackPolarity,ballVelocity:{x:dir*ball,y:0},...extra});
  assert.ok(Math.abs(plan(1.4,0).controlledTargetSpeedMps-7.2*.98)<1e-9);
  assert.ok(plan(5,4).controlledTargetSpeedMps>=6.7);
  assert.ok(plan(5,4).controlledTargetSpeedMps<=7.2*.98);
  assert.ok(dir*plan(5,4).impulseNs.x>0);
  assert.equal(plan(5,7.2).impulseNs,null);
  assert.equal(plan(5,4,{historicalFixedCarry:true}).calibratedTargetSpeedMps,5.8);
 }
});
test('ME-02 U-08 archived offset Sprint release and intercept intent depend on actual rolling speed and gap',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity,player={team,x:dir*10,y:0,vx:dir*5.2,vy:0};
  // The metre-offset comparator is historical; preserve its original physical inputs.
  const configuration=nativeReferenceCarryKinematics('sprint',undefined,{historicalFixedCarry:true});
  const args=(ahead,forward)=>({phase:'sprint',configuration,player,ball:{x:player.x+dir*ahead,y:0},velocity:{x:dir*forward,y:0},attackPolarity});
  const speed=(ahead,forward)=>Math.min(configuration.maxSpeedMps,Math.sqrt(2*configuration.brakingMps2*(ahead+nativeCarryPursuitOffset(args(ahead,forward)))));
  assert.ok(speed(.52,6.7)<6.7,'ball moves ahead of the runner');
  assert.ok(speed(.88,6.7)>speed(.52,6.7),'runner closes a wider gap');
  assert.ok(speed(.7,4.9)>4.9,'runner closes on the slowing ball');
  assert.ok(speed(.7,4.9)>=5.2,'recover before jogging speed');
  assert.ok(Math.abs(nativeCarryPursuitOffset({...args(.65,4.9),historicalFixedCarry:true})-.33)<1e-9);
 }
});

test('ME-02 U-10 restores stable Moderate and Control stride instead of U-09 all-phase widening',()=>{
 for(const phase of ['control','moderate'])for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const player={x:2,y:3,facingRad},c=Math.cos(facingRad),s=Math.sin(facingRad),clearance=.19;
  const gait={carryPhase:phase,phaseRad:1.2,forwardM:.04,sideM:0,observedAheadM:.58,observedLateralM:0,observedPlayerForwardMps:2.4,observedBallForwardMps:3.3,observedBallSpeedMps:3.3};
  const spread=f=>Math.abs(-(f.left.x-f.right.x)*s+(f.left.y-f.right.y)*c)/2;
  const open=soloCarryTwoFootPositions(player,gait,{rollingClearanceM:clearance});
  assert.ok(Math.abs(spread(open)-(phase==='control'?.19:.11))<1e-9);
 }
});
test('ME-02 U-10 archived offset Sprint paces free release, intercepts slowdown and respects reach',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity,player={team,x:dir*10,y:0,vx:dir*5.5,vy:0};
  // The metre-offset comparator is historical; preserve its original physical inputs.
  const configuration=nativeReferenceCarryKinematics('sprint',undefined,{historicalFixedCarry:true});
  const speed=(ahead,forward)=>Math.min(configuration.maxSpeedMps,Math.sqrt(2*configuration.brakingMps2*(ahead+nativeCarryPursuitOffset({phase:'sprint',configuration,player,ball:{x:player.x+dir*ahead,y:0},velocity:{x:dir*forward,y:0},attackPolarity}))));
  assert.ok(speed(.55,6.7)<5.4,'avoid immediate chase of newly released ball');
  assert.ok(speed(.85,6.7)>speed(.55,6.7),'wider gap increases pursuit');
  assert.ok(speed(.70,4.7)>4.7,'intercept slowing ball');
  assert.ok(speed(.95,6.7)>speed(.75,6.7),'projected reach increases pursuit');
 }
});

test('LOC-06 current Sprint release/intercept respects live gap and slower ball under reference-50 braking',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [1,-1]){
  const dir=(team==='home'?1:-1)*attackPolarity,player={team,x:dir*10,y:0,vx:dir*5.2,vy:0};
  const run=(ahead,forward,stage='roll')=>planNativeOpenCarryMotion({phase:'sprint',player,
   ball:{x:player.x+dir*ahead,y:0},velocity:{x:dir*forward,y:0},attackPolarity,
   previousCycle:{phase:'sprint',stage,witnessTick:17}}).cycle;
  const release=run(.52,6.7,'release');
  assert.equal(release.stage,'release');
  assert.ok(release.requestedSpeedMps<=6.7-.55+1e-8);
  const close=run(.52,6.7),wide=run(.88,6.7);
  assert.equal(close.stage,'roll');assert.equal(wide.stage,'intercept');
  assert.ok(wide.requestedSpeedMps>close.requestedSpeedMps);
  for(const speed of [4.7,4.9]){
   const recovering=run(.7,speed);
   assert.equal(recovering.stage,'intercept');
   assert.ok(recovering.requestedSpeedMps>speed&&recovering.requestedSpeedMps>=5.2);
  }
  assert.equal(run(1.12,6.7).stage,'intercept');
 }
});
