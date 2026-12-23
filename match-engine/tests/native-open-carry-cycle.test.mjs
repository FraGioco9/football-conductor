import {planNativeCarryRollingTorque} from '../src/private-physical-action-executor.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {CONTROL_CARRY_BALL_LEAD_MPS,NATIVE_WITNESSED_CARRY_SPEED_MPS,boundOpenCarryShoeStep,keepOpenCarryWithdrawal,DIRECTED_STRIKE_SPACING_TICKS,planOpenCarryCycle,planOpenCarryShoeTargets,opposedCarryStrideBodyStep} from '../src/native-open-carry-cycle.mjs';
import {slowDownWithBall,shouldAnticipateReversalBrake,planExplicitCarryLooseApproach,planExplicitCarryTurnRecovery,planFastOpposedCarryRecovery,planOpposedCarryFollowThrough,opposedCarryFollowThroughBearing,planWitnessedOpposedRecoveryTarget,planDirectionalCarryApproachTarget,directionalCarryContactBearing,resolveDirectionalCarryRequest,validateCarryMovementIntent,advanceSoloCarryPhase,nativeLooseBallCarryIntent,nativeLooseCarryContinuation,nativeReferenceCarryKinematics,planNativeOpenCarryMotion,selectNativeOpenCarryPhase,planNativeCarryPhaseImpulse,recoverableCarryReleaseSpeed,refineDirectionalCarryPush} from '../src/solo-carry-phases.mjs';
import {nativeOpenCarryUnit,nativeCarryPursuitTarget,nativeCarryBodyMaxX} from '../src/match-directions.mjs';
import {advanceFreePlayerKinematics} from '../src/individual-kinematics.mjs';
import {nativeCarryActionWitnessTick} from '../src/native-carry-contact-events.mjs';
import {uniformSoloCarryAttributes} from '../src/solo-carry-attribute-calibration.mjs';
import {nativeCarryActionGeometry} from '../src/player-ball-uniform-autonomous-action.mjs';
import {planNativeCarryTouch} from '../src/isolated-dribble-touches.mjs';

test('U-11 a witnessed carry releases, rolls and intercepts from live geometry in all mirrored phases',()=>{
 for(const phase of ['control','moderate','sprint'])for(const dir of [-1,1]){
  const configuration=nativeReferenceCarryKinematics(phase),unit={x:dir,y:0};
  const pace=configuration.maxSpeedMps*.88;
  const lead=.72; // common contact-clearance boundary, not a phase-specific gap
  const run=(ahead,runner,forward,previous=null,witnessTick=null)=>planOpenCarryCycle({phase,configuration,
   player:{x:dir*5,y:0,vx:dir*runner,vy:0},ball:{x:dir*(5+ahead),y:0},velocity:{x:dir*forward,y:0},unit,previous,witnessTick});
  const ready=run(.40,pace*.8,0);
  assert.equal(ready.stage,'strike');assert.equal(ready.witnessTick,null);
  const release=run(.45,pace,pace+.5,ready,7);
  assert.equal(release.stage,'release');assert.equal(release.strikeReady,false);
  assert.ok(release.requestedSpeedMps<pace+.5);
  const roll=run(lead+.015,pace,pace+.25,release,7);
  assert.equal(roll.stage,'roll');assert.equal(roll.strikeReady,false);
  const intercept=run(lead,pace,pace-.35,roll,7);
  assert.equal(intercept.stage,'intercept');assert.ok(intercept.requestedSpeedMps>pace-.35);
  const strike=run(.42,pace,pace-.35,intercept,7);
  assert.equal(strike.stage,'strike');assert.equal(strike.strikeReady,true);
  const repeat=run(.45,pace,pace+.5,strike,11);
  assert.equal(repeat.stage,'release');assert.equal(repeat.witnessTick,11);
  const escape=run(1.13,pace,pace+1,repeat,11);
  assert.equal(escape.stage,'intercept');assert.equal(escape.strikeReady,false);
  const lost=run(-.2,pace,-1,escape,null);
  assert.equal(lost.stage,'acquire');assert.equal(lost.strikeReady,false);
  for(const sample of [ready,release,roll,intercept,strike,repeat,escape,lost]){
   assert.ok(Number.isFinite(sample.target.x)&&Number.isFinite(sample.target.y));
   assert.ok(sample.requestedSpeedMps<=configuration.maxSpeedMps);
  }
 }
});

test('#893 a witnessed opposed rear recovery survives a temporary escape without granting contact',()=>{
 for(const dir of [-1,1]){
  const unit={x:dir,y:0},configuration={maxSpeedMps:3,brakingMps2:3.5};
  const run=(ahead,lateral,previous=null,extra={})=>planOpenCarryCycle({phase:'control',configuration,
   player:{x:dir*5,y:0,vx:dir*-.8,vy:dir*1.4},ball:{x:dir*(5+ahead),y:dir*lateral},
   velocity:{x:dir*-.7,y:dir*1.5},unit,previous,opposedRecovery:true,...extra});
  const initial=run(-.31,-.66,null,{witnessTick:272});
  assert.equal(initial.rearRecovery,true);assert.equal(initial.strikeReady,false);
  assert.deepEqual(initial.opposedRecoveryBearing,unit);
  const extended=run(-.14,-.856,initial);
  assert.equal(extended.rearRecovery,true);assert.equal(extended.stage,'acquire');
  assert.equal(extended.strikeReady,false);assert.equal(extended.witnessTick,272);
  assert.equal(extended.recoverySide,initial.recoverySide);
  assert.ok(Math.abs((extended.target.x-dir*(5-.14))*dir+.42)<1e-9);
  assert.ok(extended.requestedSpeedMps<=configuration.maxSpeedMps);
  for(const sample of [run(-.14,-.856,null,{witnessTick:272}),
   run(-.14,-.856,initial,{opposedRecovery:false}),
   run(-.14,-.856,{...initial,witnessTick:null}),
   run(-.14,-.856,{...initial,opposedRecoveryBearing:{x:-dir,y:0}}),
   run(-.14,-.856,initial,{witnessTick:273}),
   run(-.14,-1.36,initial),
   run(-.14,-.856,initial,{velocity:{x:dir*-1,y:dir*3}}),
   run(.9,.05,initial)]){
   assert.equal(sample.rearRecovery,undefined);assert.equal(sample.strikeReady,false);
   assert.equal(sample.opposedRecoveryBearing,undefined);
  }
  const aligned=run(.42,.05,extended);
  assert.equal(aligned.rearRecovery,undefined);
  assert.equal(aligned.opposedRecoveryBearing,undefined);
 }
});

test('U-11 rolling and withdrawal clear both shoe tracks; only selected strike boot approaches',()=>{
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad),player={x:2,y:3,facingRad};
  const at=(f,l)=>({...player,x:player.x+f*c-l*s,y:player.y+f*s+l*c});
  const stance={left:at(.03,.085),right:at(-.03,-.085)},profile={halfLengthM:.105,halfWidthM:.052,roundingM:.02};
  const args={player,ball:at(.49,.04),stance,profile,radiusM:.11,forwardOffsetM:.22};
  const side=f=>-(f.x-player.x)*s+(f.y-player.y)*c;
  const forward=f=>(f.x-player.x)*c+(f.y-player.y)*s;
  for(const stage of ['release','roll','intercept']){
   const free=planOpenCarryShoeTargets({...args,cycle:{stage,strikeReady:false}});
   assert.equal(free.selectedFoot,null);
   assert.ok(side(free.left)>.20&&side(free.right)<-.17);
  }
  const strike=planOpenCarryShoeTargets({...args,cycle:{stage:'strike',strikeReady:true},foot:'left'});
  assert.equal(strike.selectedFoot,'left');
  assert.ok(Math.abs(side(strike.left)-.04)<1e-9);
  assert.ok(side(strike.right)<-.17&&forward(strike.right)<=-.10+1e-9);
  const withdrawal=planOpenCarryShoeTargets({...args,cycle:{stage:'strike',strikeReady:true},foot:'left',withdrawing:true});
  assert.equal(withdrawal.selectedFoot,null);
  assert.ok(side(withdrawal.left)>.20&&side(withdrawal.right)<-.17);
  assert.ok(forward(withdrawal.left)<=-.08+1e-9&&forward(withdrawal.right)<=-.08+1e-9);
  const far=planOpenCarryShoeTargets({...args,ball:at(1.2,0),cycle:{stage:'roll',strikeReady:false}});
  assert.equal(far.left,stance.left);assert.equal(far.right,stance.right);
 }
});
test('#893 a crosswise push selects an existing separating boot before locking the strike',()=>{
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad);
  const player={x:3,y:2,facingRad};
  const at=(f,l)=>({x:player.x+f*c-l*s,y:player.y+f*s+l*c,facingRad});
  const ball=at(.50,0),stance={left:at(-.04,.10),right:at(.04,-.10)};
  const actualFeet={left:at(-.04,.10),right:at(.04,-.10)};
  const args={player,ball,stance,actualFeet,profile:{halfLengthM:.105,halfWidthM:.052,roundingM:.02},
   radiusM:.11,forwardOffsetM:.22,cycle:{stage:'strike',strikeReady:true}};
  const normal=planOpenCarryShoeTargets(args);
  assert.equal(normal.selectedFoot,'right');
  const positive={x:-s,y:c},negative={x:s,y:-c};
  // The chosen boot goes to the side the ball must be pushed from.
  const behindPush=(plan,push)=>{
   const boot=plan[plan.selectedFoot],x=ball.x-boot.x-.22*c,y=ball.y-boot.y-.22*s;
   assert.ok(x*push.x+y*push.y>.1*Math.hypot(x,y),'the boot starts behind the requested push');
  };
  const outside=planOpenCarryShoeTargets({...args,pushHeading:positive});
  assert.equal(outside.selectedFoot,'right');behindPush(outside,positive);
  const alternate=planOpenCarryShoeTargets({...args,pushHeading:negative});
  assert.equal(alternate.selectedFoot,'left');behindPush(alternate,negative);
  assert.deepEqual(planOpenCarryShoeTargets({...args,pushHeading:{x:c,y:s}}),normal);
  const locked=planOpenCarryShoeTargets({...args,pushHeading:negative,foot:'right'});
  assert.equal(locked.selectedFoot,'right','a locked strike does not change boot');
  assert.deepEqual(locked.left,normal.left);
  assert.deepEqual(planOpenCarryShoeTargets({...args,pushHeading:negative,withdrawing:true}),
   planOpenCarryShoeTargets({...args,withdrawing:true}));
  assert.deepEqual(planOpenCarryShoeTargets({...args,pushHeading:negative,cycle:{stage:'strike',strikeReady:true,brakeRequested:true}}),
   planOpenCarryShoeTargets({...args,cycle:{stage:'strike',strikeReady:true,brakeRequested:true}}));
 }
});

test('U-11 live shared movement uses cycle; historical fixed comparison has no new controller',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,player={team,x:dir*10,y:0,vx:dir*3,vy:0},ball={x:dir*10.6,y:0},velocity={x:dir*3.5,y:0};
  const live=planNativeOpenCarryMotion({phase:'moderate',player,ball,velocity,witnessTick:5});
  assert.equal(live.cycle.stage,'release');assert.equal(live.cycle.witnessTick,5);
  const historical=planNativeOpenCarryMotion({phase:'moderate',player,ball,velocity,historicalFixedCarry:true});
  assert.equal(historical.cycle,undefined);
 }
});


test('U-12 pace transitions preserve the witnessed physical cycle and do not replay a touch',()=>{
 for(const dir of [-1,1]){
  const run=(phase,ahead,runner,forward,previous,witnessTick)=>planOpenCarryCycle({phase,configuration:nativeReferenceCarryKinematics(phase),
   player:{x:dir*5,y:0,vx:dir*runner,vy:0},ball:{x:dir*(5+ahead),y:0},velocity:{x:dir*forward,y:0},unit:{x:dir,y:0},previous,witnessTick});
  const release=run('control',.45,2,3,null,17);
  const faster=run('moderate',.60,2.8,3.8,release,17);
  assert.equal(faster.stage,'release');assert.equal(faster.witnessTick,17);
  const missing=run('sprint',.65,4,5.4,faster,null);
  assert.equal(missing.stage,'release');assert.equal(missing.witnessTick,17);
  const roll=run('sprint',1.01,5.5,5.7,missing,17);
  assert.equal(roll.stage,'roll');
  const slower=run('moderate',.75,4,3.8,roll,17);
  assert.equal(slower.stage,'intercept');assert.equal(slower.strikeReady,false);
  const strike=run('moderate',.45,4,3,slower,17);
  assert.equal(strike.stage,'strike');
  const switchWhileStriking=run('sprint',.45,4,3,strike,17);
  assert.equal(switchWhileStriking.stage,'strike');
  assert.equal(run('sprint',.45,4,5,switchWhileStriking,31).stage,'release');
 }
});
test('U-12 carry withdrawal survives a ground approach interruption but not unrelated actions',()=>{
 const args={cycle:null,previousCycleActive:true,withdrawalPending:true,activeContact:false,movementKind:'approach-ball',grounded:true};
 assert.equal(keepOpenCarryWithdrawal(args),true);
 assert.equal(keepOpenCarryWithdrawal({...args,movementKind:'carry-ball'}),true);
 assert.equal(keepOpenCarryWithdrawal({...args,withdrawalPending:false,activeContact:true}),true);
 for(const kind of ['shot','pass-ball','press-ball','intercept-ball','getting-up','hold-pass-target',undefined])
  assert.equal(keepOpenCarryWithdrawal({...args,movementKind:kind}),false);
 assert.equal(keepOpenCarryWithdrawal({...args,grounded:false}),false);
 assert.equal(keepOpenCarryWithdrawal({...args,previousCycleActive:false}),false);
 assert.equal(keepOpenCarryWithdrawal({...args,withdrawalPending:false}),false);
 assert.equal(keepOpenCarryWithdrawal({...args,cycle:{stage:'release'}}),true);
});
test('U-12 withdrawal retreats the previous physical shoe instead of advancing with the runner',()=>{
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad),player={x:2,y:3,facingRad};
  const at=(f,l)=>({...player,x:player.x+f*c-l*s,y:player.y+f*s+l*c});
  const stance={left:at(.03,.085),right:at(-.03,-.085)},profile={halfLengthM:.105,halfWidthM:.052,roundingM:.02};
  const actualFeet={left:at(-.18,.05),right:at(-.20,-.08)};
  const forward=f=>(f.x-player.x)*c+(f.y-player.y)*s;
  const side=f=>-(f.x-player.x)*s+(f.y-player.y)*c;
  const target=planOpenCarryShoeTargets({player,ball:at(.40,.04),stance,profile,radiusM:.11,forwardOffsetM:.22,
   cycle:{stage:'strike',strikeReady:true},withdrawing:true,actualFeet});
  assert.equal(target.selectedFoot,null);
  // Both starting shoes in this fixture are already outside the
  // sphere envelope; their ordinary recovery can return to the lanes.
  assert.ok(forward(target.left)<=-.08+1e-9&&forward(target.right)<=-.08+1e-9);
  assert.ok(side(target.left)>.20&&side(target.right)<-.17);
 }
});
test('U-12 continuation pursues a loose rolling ball without granting possession or overriding a delivery',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  const args={player:{team,x:dir*10,y:0,role:'outfield'},ball:{x:dir*11.2,y:0,z:.11},velocity:{x:dir*5.5,y:0,z:0},
   control:{kind:'loose'},carryAllowed:true,previousCycle:{phase:'sprint',stage:'release',witnessTick:17}};
  assert.equal(nativeLooseBallCarryIntent(args),true);
  assert.equal(nativeLooseBallCarryIntent({...args,previousCycle:null}),false);
  assert.equal(nativeLooseBallCarryIntent({...args,control:{kind:'loose',delivery:{}}}),false);
  assert.equal(nativeLooseBallCarryIntent({...args,carryAllowed:false}),false);
  assert.equal(nativeLooseBallCarryIntent({...args,ball:{...args.ball,z:.5}}),false);
  assert.equal(nativeLooseBallCarryIntent({...args,opponent:{x:args.ball.x,y:0}}),false);
 }
});


test('U-13 withdrawal escapes radially even if the actual shoe is ahead of the ball',()=>{
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad),player={x:2,y:3,facingRad};
  const at=(f,l)=>({...player,x:player.x+f*c-l*s,y:player.y+f*s+l*c});
  const profile={halfLengthM:.105,halfWidthM:.052,roundingM:.02},ball=at(.30,0),stance={left:at(.03,.085),right:at(-.03,-.085)};
  for(const sign of [-1,1]){
   const actualFeet={left:at(.08+sign*.12,.02),right:at(.08+sign*.12,-.02)};
   const target=planOpenCarryShoeTargets({player,ball,stance,profile,radiusM:.11,forwardOffsetM:.22,cycle:{stage:'strike',strikeReady:true},withdrawing:true,actualFeet});
   const distance=f=>Math.hypot(f.x+.22*c-ball.x,f.y+.22*s-ball.y);
   for(const name of ['left','right'])assert.ok(distance(target[name])>distance(actualFeet[name])+.0799);
   assert.equal(target.selectedFoot,null);
  }
 }
});
test('U-13 non-strike swept shoe path cannot close on a nearby stationary ball',()=>{
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2])for(const direction of [-1,1]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad),previous={x:2,y:3,facingRad};
  const at=(f,l)=>({...previous,x:previous.x+f*c-l*s,y:previous.y+f*s+l*c});
  const profile={halfLengthM:.105,halfWidthM:.052,roundingM:.02};
  const ball=at(.22+direction*.22,0),desired=at(direction*.09,.02),args={previous,desired,ball,velocity:{x:0,y:0},profile,radiusM:.11,forwardOffsetM:.22};
  const forward=f=>((f.x-previous.x)*c+(f.y-previous.y)*s)*direction;
  const lateral=f=>-(f.x-previous.x)*s+(f.y-previous.y)*c;
  const safe=boundOpenCarryShoeStep(args);
  assert.ok(forward(safe)<=1e-9);assert.ok(lateral(safe)>.0199);
  const strike=boundOpenCarryShoeStep({...args,strike:true});
  assert.ok(forward(strike)<=2/60+1e-9&&forward(strike)>0);
  assert.ok(Math.hypot(strike.x-previous.x,strike.y-previous.y)<=7/60);
  const far=boundOpenCarryShoeStep({...args,ball:at(.22+direction*2,0)});assert.equal(far,desired);
 }
});
test('U-13 witnessed rolling phase does not flicker on close contact geometry',()=>{
 for(const phase of ['moderate','sprint']){
  const speed=phase==='sprint'?3:1.6,ballSpeedMps=phase==='sprint'?2:1.2;
  const input={previousPhase:phase,previousCycle:{phase,stage:'strike',witnessTick:17},playerSpeedMps:speed,ballSpeedMps,ballGapM:.29};
  assert.equal(selectNativeOpenCarryPhase(input),phase);
  assert.equal(advanceSoloCarryPhase({...input,tick:19}).phase,phase);
  assert.equal(selectNativeOpenCarryPhase({...input,previousCycle:null}),phase==='sprint'?'moderate':'control');
  assert.equal(selectNativeOpenCarryPhase({...input,playerSpeedMps:0,ballSpeedMps:0}),phase==='sprint'?'moderate':'control');
 }
});


test('U-15 open goal-mouth virtual pursuit retains forward intent without moving the actual body boundary',()=>{
 for(const team of ['home','away'])for(const polarity of [-1,1]){
  const dir=(team==='home'?1:-1)*polarity,player={team,x:dir*51.8,y:0,vx:dir*4.5,vy:0},ball={x:dir*52.3,y:0},velocity={x:dir*5,y:0};
  const unit=nativeOpenCarryUnit(ball,team,polarity);
  assert.equal(unit.x,dir);assert.equal(unit.y,0);
  const target=nativeCarryPursuitTarget({target:{x:dir*53.2,y:0},player,ball,unit,team,polarity});
  assert.ok(dir*target.x>52.06&&dir*target.x<=53.5);
  const motion=planNativeOpenCarryMotion({phase:'sprint',player,ball,velocity,attackPolarity:polarity});
  assert.ok(dir*motion.target.x>=dir*ball.x);
  const wide={...ball,y:4},bearing=nativeOpenCarryUnit(wide,team,polarity);
  assert.ok(dir*bearing.x>0&&bearing.y<0);
  assert.equal(nativeCarryPursuitTarget({target:{x:dir*53.2,y:4},player,ball:wide,unit:bearing,team,polarity}).x,dir*52.06);
  const behind={...ball,x:dir*51.7};
  assert.equal(nativeCarryPursuitTarget({target:{x:dir*53.2,y:0},player,ball:behind,unit,team,polarity}).x,dir*52.06);
 }
});

test('U-16 actual goal-mouth player step can pass the old centre inset without bypassing speed or goal line',()=>{
 const limits={dt:1/60,maxSpeed:7,acceleration:9,braking:12,turnRate:6,maxX:52.06,maxY:33.56};
 for(const team of ['home','away'])for(const polarity of [-1,1]){
  const dir=(team==='home'?1:-1)*polarity;
  let player={team,x:dir*52.06,y:0,vx:dir*4.5,vy:0};
  const ball={x:dir*52.52,y:0},target={x:dir*53.2,y:0};
  const args={player,ball,target,polarity,carryActive:true};
  assert.equal(nativeCarryBodyMaxX(args),52.5);
  assert.equal(nativeCarryBodyMaxX({...args,carryActive:false}),52.06);
  assert.equal(nativeCarryBodyMaxX({...args,ball:{...ball,y:4}}),52.06);
  assert.equal(nativeCarryBodyMaxX({...args,player:{...player,y:3.3}}),52.06);
  assert.equal(nativeCarryBodyMaxX({...args,target:{x:dir*52,y:0}}),52.06);
  const old=advanceFreePlayerKinematics(player,target,limits);
  assert.equal(dir*old.x,52.06);
  for(let k=0;k<8;k++){
   const maxX=nativeCarryBodyMaxX({...args,player});
   const next=advanceFreePlayerKinematics(player,target,{...limits,maxX});
   assert.ok(Math.hypot(next.x-player.x,next.y-player.y)<=limits.maxSpeed*limits.dt+1e-8);
   assert.ok(dir*next.x<=52.5+1e-8);
   player={...player,...next};
  }
  assert.ok(dir*player.x>52.06);
  const retained=nativeCarryBodyMaxX({...args,player,carryActive:false});
  assert.equal(retained,Math.abs(player.x));
  const leave=advanceFreePlayerKinematics({...player,vx:0,vy:0},{x:dir*51,y:0},{...limits,maxX:retained});
  assert.ok(dir*leave.x<dir*player.x);
  assert.ok(Math.abs(leave.x-player.x)<=limits.maxSpeed*limits.dt);
 }
});

test('U-17 open carry corrects measured sideways velocity within the existing impulse budget',()=>{
 for(const team of ['home','away'])for(const polarity of [-1,1])for(const phase of ['control','moderate','sprint']){
  const dir=(team==='home'?1:-1)*polarity;
  const player={team,vx:dir*2,vy:0},ball={x:dir*30,y:0};
  const unit=nativeOpenCarryUnit(ball,team,polarity);
  for(const side of [-1,1]){
   const velocity={x:dir*2,y:side*2},args={phase,player,attackingSide:team,attackPolarity:polarity,ballVelocity:velocity,unit};
   const proposal=planNativeCarryPhaseImpulse(args);
   assert.ok(proposal.impulseNs&&proposal.impulseNs.y*side<0);
   assert.ok(Math.abs(velocity.y+proposal.impulseNs.y/.43)<Math.abs(velocity.y));
   assert.ok(Math.hypot(proposal.impulseNs.x,proposal.impulseNs.y)<=({"control":1.1,"moderate":1.5,"sprint":2.55}[phase])+1e-8);
   const historical=planNativeCarryPhaseImpulse({...args,historicalFixedCarry:true});
   assert.ok(historical.impulseNs===null||historical.impulseNs.y===0);
   const wide=nativeOpenCarryUnit({...ball,y:side*8},team,polarity);
   assert.ok(wide.x*dir>0&&wide.y*side<0);
  }
  const straight={phase,player,attackingSide:team,attackPolarity:polarity,ballVelocity:{x:dir*2,y:0}};
  const legacy=planNativeCarryPhaseImpulse(straight),current=planNativeCarryPhaseImpulse({...straight,unit});
  assert.equal(current.impulseNs?.x,legacy.impulseNs?.x);
  assert.equal(current.impulseNs?.y,legacy.impulseNs?.y);
 }
});

test('U-18 live carry retains a legal action affordance up to actual goal-line crossing',()=>{
 for(const team of ['home','away'])for(const polarity of [-1,1]){
  const attack=(team==='home'?1:-1)*polarity,id=team+'-10',tick=100;
  const movement={id,tick,kind:'carry-ball',originalCanonicalMover:true,readOnly:true};
  const args={ball:{x:attack*52.3,y:0},velocity:{x:attack,y:0},attack,liveRanking:true,playerId:id,tick,movement};
  assert.equal(nativeCarryActionGeometry(args),true);
  assert.equal(nativeCarryActionGeometry({...args,movement:null}),false);
  assert.equal(nativeCarryActionGeometry({...args,movement:null,shotAllowed:false}),true);
  assert.equal(nativeCarryActionGeometry({...args,movement:{...movement,tick:99}}),false);
  assert.equal(nativeCarryActionGeometry({...args,ball:{x:attack*52.7,y:0}}),false);
  assert.equal(nativeCarryActionGeometry({...args,velocity:{x:attack*9,y:0}}),false);
  assert.equal(nativeCarryActionGeometry({...args,liveRanking:false}),false);
 }
});
test('U-18 close loose ball reacquisition restores a genuine rear strike approach',()=>{
 for(const team of ['home','away'])for(const polarity of [-1,1])for(const phase of ['control','moderate','sprint']){
  const dir=(team==='home'?1:-1)*polarity,player={team,role:'outfield',x:dir*44.001,y:0,vx:0,vy:0};
  const ball={x:dir*44,y:0,z:.11},velocity={x:0,y:0,z:0};
  const args={player,ball,velocity,control:{kind:'loose'},carryAllowed:true,shotAllowed:false,attackPolarity:polarity};
  assert.equal(nativeLooseBallCarryIntent(args),true);
  assert.equal(nativeLooseBallCarryIntent({...args,shotAllowed:true}),false);
  assert.equal(nativeLooseBallCarryIntent({...args,control:{kind:'loose',delivery:{}}}),false);
  assert.equal(nativeLooseBallCarryIntent({...args,opponent:{x:ball.x,y:.5}}),false);
  const motion=planNativeOpenCarryMotion({phase,player,ball,velocity,attackPolarity:polarity});
  assert.equal(motion.cycle.stage,'acquire');
  assert.equal(motion.cycle.strikeReady,false);
  assert.ok(dir*(ball.x-motion.target.x)>=.4);
  assert.ok(Math.hypot(motion.target.x-ball.x,motion.target.y-ball.y)>.4);
  const aligned=planNativeOpenCarryMotion({phase,player:{...player,x:ball.x-dir*.42},ball,velocity,attackPolarity:polarity,previousCycle:motion.cycle});
  assert.equal(aligned.cycle.stage,'strike');
  assert.equal(aligned.cycle.strikeReady,true);
 }
});

// ME01-F step 3 (#1112): in open space Control keeps the ball closer than the
// other two styles; with an opponent near all three share one geometry.
test('U-19 identical live geometry and running capacity produce identical carry recovery in all shared-geometry styles',()=>{
 for(const team of ['home','away'])for(const polarity of [-1,1]){
  const dir=(team==='home'?1:-1)*polarity;
  const configuration=nativeReferenceCarryKinematics('moderate');
  for(const [ahead,lateral,runner,forward] of [[.42,0,2,0],[.45,0,3,4],[.8,0,3,3.8],[1.2,.15,3,3.6],[-.05,.03,0,0]]){
   const run=(phase,opposed=false)=>planOpenCarryCycle({phase,configuration,player:{x:dir*5,y:0,vx:dir*runner,vy:0},ball:{x:dir*(5+ahead),y:lateral},velocity:{x:dir*forward,y:0},unit:{x:dir,y:0},previous:{phase,stage:'release',witnessTick:17},witnessTick:17,opposed});
   const base=run('moderate');
   assert.ok(run('control').releaseGapM<base.releaseGapM);
   for(const [phase,opposed] of [['sprint',false],['control',true],['moderate',true],['sprint',true]]){
    const actual=run(phase,opposed);
    for(const key of ['stage','strikeReady','requestedSpeedMps','releaseGapM','aheadM','relativeForwardMps','witnessTick'])assert.equal(actual[key],base[key]);
    assert.equal(actual.target.x,base.target.x);assert.equal(actual.target.y,base.target.y);
   }
  }
  const limits=['control','moderate','sprint'].map(phase=>nativeReferenceCarryKinematics(phase));
  assert.ok(limits[0].maxSpeedMps<limits[1].maxSpeedMps&&limits[1].maxSpeedMps<limits[2].maxSpeedMps);
 }
});
test('U-19 unowned recovery does not preempt normal approach outside near-overlap',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,player={team,role:'forward',x:0,y:0};
  const args={player,ball:{x:dir*.55,y:0,z:.11},velocity:{x:0,y:0,z:0},control:{kind:'loose'},carryAllowed:true};
  assert.equal(nativeLooseBallCarryIntent(args),true);
  for(const change of [{ball:{...args.ball,x:dir*1.2}},{ball:{...args.ball,x:-dir*.55}},{ball:{...args.ball,y:.5}},{velocity:{...args.velocity,x:-dir}}])
   assert.equal(nativeLooseBallCarryIntent({...args,...change}),false);
  assert.equal(nativeLooseBallCarryIntent({...args,ball:{...args.ball,x:0},shotAllowed:false}),true);
  assert.equal(nativeLooseBallCarryIntent({...args,ball:{...args.ball,x:-dir*.55},previousCycle:{phase:'control',stage:'strike',witnessTick:17}}),true);
 }
});

// The open-space Control push is shorter by choice; near an opponent the whole
// Control push stays available.
test('U-20 fixed style changes only available linear push at identical stationary state',()=>{
 for(const team of ['home','away'])for(const polarity of [-1,1]){
  const dir=(team==='home'?1:-1)*polarity,player={team,vx:0,vy:0},ballVelocity={x:0,y:0};
  const plan=(phase,opposed)=>planNativeCarryPhaseImpulse({phase,player,attackingSide:team,attackPolarity:polarity,ballVelocity,opposed});
  const results=[...['control','moderate','sprint'].map(phase=>plan(phase,false)),plan('control',true)];
  for(const [j,budget] of [CONTROL_CARRY_BALL_LEAD_MPS*.43,1.50,2.55,1.10].entries()){
   const p=results[j];
   assert.ok(Math.abs(dir*p.impulseNs.x-budget)<1e-9);
   assert.ok(Math.abs(p.controlledTargetSpeedMps-budget/.43)<1e-9);
   assert.equal(p.impulseNs.y,0);assert.equal(p.impulseNs.z,0);
   assert.equal(p.rollingSprintPushBlend,undefined);
  }
 }
});

test('U-21 witnessed rolling carry can choose a faster style without first opening a style-specific gap',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [-1,1]){
  const dir=(team==='home'?1:-1)*attackPolarity;
  for(const [previousPhase,phase,playerSpeedMps,ballSpeedMps] of [
   ['control','moderate',1.8,1.3],['moderate','sprint',2.8,2.4]]){
   const ballGapM=.34,previousCycle={phase:previousPhase,stage:'intercept',witnessTick:17};
   const input={previousPhase,previousCycle,playerSpeedMps,ballSpeedMps,ballGapM};
   assert.equal(selectNativeOpenCarryPhase(input),phase);
   assert.equal(advanceSoloCarryPhase({...input,tick:20}).phase,phase);
   assert.equal(advanceSoloCarryPhase({...input,tick:20,historicalKinematics:true}).phase,previousPhase==='control'?'control':'moderate');
   const player={team,x:dir*5,y:0,vx:dir*playerSpeedMps,vy:0};
   const ball={x:player.x+dir*ballGapM,y:0,z:.11};
   const velocity={x:dir*ballSpeedMps,y:0,z:0};
   const motion=planNativeOpenCarryMotion({player,ball,velocity,attackPolarity,previousPhase,previousCycle});
   assert.equal(motion.phase,phase);
   assert.equal(motion.cycle.witnessTick,17);
   assert.deepEqual(motion.configuration,nativeReferenceCarryKinematics(phase));
   for(const witness of [null,0,-1]){
    assert.notEqual(selectNativeOpenCarryPhase({...input,previousCycle:{...previousCycle,witnessTick:witness}}),phase);
   }
   assert.notEqual(selectNativeOpenCarryPhase({...input,previousCycle:null}),phase);
   assert.notEqual(selectNativeOpenCarryPhase({...input,ballGapM:.15}),phase);
   assert.notEqual(selectNativeOpenCarryPhase({...input,ballSpeedMps:0}),phase);
   assert.equal(advanceSoloCarryPhase({...input,tick:20,lockedPhase:previousPhase}).phase,previousPhase);
  }
 }
});

test('U-22 the same physical carry cycle receives the preceding verified action without collective control',()=>{
 for(const team of ['home','away'])for(const attackPolarity of [-1,1]){
  const dir=(team==='home'?1:-1)*attackPolarity,id=team+'-10',tick=17;
  const proposal={actorId:id,tick,phaseProposal:{phase:'control'}};
  const action={tick,playerId:id,action:'carry',appliedByRapier:true,actualPhysicsImpulseApplied:true,nativeShoeContactVerified:true,decisionContext:{nativeCarryTouch:proposal}};
  const witness=nativeCarryActionWitnessTick(action,id,tick);
  assert.equal(witness,tick);
  for(const wrong of [{tick:16},{playerId:'other'},{action:'shot'},{appliedByRapier:false},{actualPhysicsImpulseApplied:false},{nativeShoeContactVerified:false},{decisionContext:{nativeCarryTouch:{...proposal,tick:16}}},{decisionContext:{nativeCarryTouch:{...proposal,actorId:'other'}}},{decisionContext:{nativeCarryTouch:{...proposal,phaseProposal:{phase:'other'}}}}])
   assert.equal(nativeCarryActionWitnessTick({...action,...wrong},id,tick),null);
  assert.equal(nativeCarryActionWitnessTick(null,id,tick),null);
  const player={id,team,x:dir*5,y:0,vx:dir*1.8,vy:0},ball={x:dir*5.34,y:0,z:.11},velocity={x:dir*1.3,y:0,z:0};
  const initial=planNativeOpenCarryMotion({player,ball,velocity,attackPolarity,phase:'control'});
  const rolling=planNativeOpenCarryMotion({player,ball,velocity,attackPolarity,phase:'control',previousCycle:initial.cycle,witnessTick:witness});
  assert.equal(rolling.cycle.witnessTick,tick);
  const automatic=planNativeOpenCarryMotion({player,ball,velocity,attackPolarity,previousPhase:'control',previousCycle:rolling.cycle});
  assert.equal(automatic.phase,'moderate');
  assert.equal(automatic.cycle.witnessTick,tick);
 }
});

test('U-22 shared running capacity preserves frozen archived research; live reference-50 uses LOC-04',()=>{
 const base=uniformSoloCarryAttributes(50);
 for(const phase of ['control','moderate','sprint']){
  const live=(a)=>nativeReferenceCarryKinematics(phase,a);
  const archived=(a)=>nativeReferenceCarryKinematics(phase,a,{historicalFixedCarry:true});
  const archive50=archived(base),current=live(base);
  assert.deepEqual([archive50.maxSpeedMps,archive50.accelerationMps2,archive50.brakingMps2],({control:[3,6,10],moderate:[4.7,9,11],sprint:[7,14,14]})[phase]);
  assert.equal(current.maxSpeedMps,phase==='sprint'?8:archive50.maxSpeedMps);
  assert.ok(current.accelerationMps2<archive50.accelerationMps2&&current.brakingMps2<archive50.brakingMps2);
  for(const key of Object.keys(archive50).filter(k=>!['maxSpeedMps','accelerationMps2','brakingMps2'].includes(k)))assert.equal(current[key],archive50[key]);
  const slow=live({...base,speed:25}),fast=live({...base,speed:75});
  const low=live({...base,dribbling:25}),high=live({...base,dribbling:75});
  assert.ok(slow.maxSpeedMps<fast.maxSpeedMps&&slow.accelerationMps2<fast.accelerationMps2);
  assert.ok(low.maxSpeedMps<high.maxSpeedMps&&low.accelerationMps2<high.accelerationMps2&&low.brakingMps2<high.brakingMps2);
  assert.deepEqual(live({...base,agility:75,technique:75}),live(base));
  assert.equal(low.ballTargetOffsetM,high.ballTargetOffsetM);
  assert.ok(fast.maxSpeedMps<=8&&high.maxSpeedMps<=8);
  const attrs=uniformSoloCarryAttributes(75);
  const observed={previousPhase:phase,lockedPhase:phase,tick:1,playerSpeedMps:0,ballSpeedMps:0,ballGapM:.4,playerAttributes:attrs};
  const fixed=advanceSoloCarryPhase(observed),old=advanceSoloCarryPhase({...observed,historicalFixedCarry:true});
  for(const k of Object.keys(live(attrs))){
   assert.equal(fixed[k],live(attrs)[k]);assert.equal(old[k],archived(attrs)[k]);
  }
  for(const team of ['home','away'])for(const attackPolarity of [-1,1]){
   const dir=(team==='home'?1:-1)*attackPolarity,player={team,x:dir*5,y:0,vx:dir*2,vy:0},ball={x:dir*5.4,y:0,z:.11},velocity={x:dir*2,y:0,z:0};
   assert.deepEqual(planNativeOpenCarryMotion({player,ball,velocity,attackPolarity,phase,playerAttributes:attrs}).configuration,live(attrs));
   assert.deepEqual(planNativeOpenCarryMotion({player,ball,velocity,attackPolarity,phase,playerAttributes:attrs,historicalFixedCarry:true}).configuration,archived(attrs));
  }
 }
});


test('U-24 close strike approach brakes using live relative stopping distance in every style',()=>{
 for(const team of ['home','away'])for(const polarity of [-1,1])for(const phase of ['control','moderate','sprint']){
  const dir=(team==='home'?1:-1)*polarity,configuration=nativeReferenceCarryKinematics(phase),unit={x:dir,y:0};
  const run=ahead=>planOpenCarryCycle({phase,configuration,player:{x:dir*5,y:0,vx:dir*3.4,vy:0},
   ball:{x:dir*(5+ahead),y:0},velocity:{x:dir*1.58,y:0},unit,previous:{phase,stage:'strike',witnessTick:15}});
  const far=run(.58),near=run(.38),close=run(.30);
  assert.equal(near.stage,'strike');assert.equal(near.strikeReady,true);
  assert.ok(near.requestedSpeedMps<=1.58+Math.sqrt(2*configuration.brakingMps2*.08)+1e-9);
  assert.ok(close.requestedSpeedMps<=1.58+1e-9);
  assert.ok(near.requestedSpeedMps<=far.requestedSpeedMps);
  assert.equal(close.witnessTick,15);
 }
});
test('U-24 rear recovery persists across pace and near-side changes until real rear alignment',()=>{
 for(const team of ['home','away'])for(const polarity of [-1,1]){
  const dir=(team==='home'?1:-1)*polarity,ball={x:dir*5,y:0},velocity={x:dir*.2,y:0},unit={x:dir,y:0};
  const run=(phase,ahead,lateral,previous)=>planOpenCarryCycle({phase,configuration:nativeReferenceCarryKinematics(phase),
   player:{x:ball.x-dir*ahead,y:-dir*lateral,vx:0,vy:0},ball,velocity,unit,previous});
  const overlap=run('control',.04,.01,{phase:'control',stage:'strike',witnessTick:15});
  assert.equal(overlap.rearRecovery,true);assert.equal(overlap.strikeReady,false);
  const side=overlap.recoverySide;
  const changed=run('moderate',.08,-.06,overlap);
  assert.equal(changed.recoverySide,side);
  const behind=run('moderate',.20,.12,changed);
  assert.equal(behind.rearRecovery,true);assert.equal(behind.strikeReady,false);
  assert.ok(Math.abs(behind.target.y-ball.y)<1e-9);
  assert.ok(Math.abs(dir*(ball.x-behind.target.x)-.42)<1e-9);
  const aligned=run('control',.42,0,behind);
  assert.equal(aligned.rearRecovery,undefined);assert.equal(aligned.stage,'strike');
  assert.equal(aligned.witnessTick,15);
 }
});

test('U-25 release preserves live forward separation instead of imposing a cruise-speed floor',()=>{
 for(const team of ['home','away'])for(const polarity of [-1,1])for(const phase of ['control','moderate','sprint']){
  const dir=(team==='home'?1:-1)*polarity,configuration=nativeReferenceCarryKinematics(phase),unit={x:dir,y:0};
  const pace=configuration.maxSpeedMps*.88,separation=phase==='control'?.30:.55;
  const run=(ahead,runner,forward,previous,witnessTick)=>planOpenCarryCycle({phase,configuration,player:{x:dir*5,y:0,vx:dir*runner,vy:0},
   ball:{x:dir*(5+ahead),y:0},velocity:{x:dir*forward,y:0},unit,previous,witnessTick});
  const quick=run(.45,pace*.90,pace+1,null,17);
  assert.equal(quick.stage,'release');
  assert.ok(quick.requestedSpeedMps<=pace*.90+1e-9);
  assert.ok(quick.requestedSpeedMps<=pace+1-separation+1e-9);
  const slow=run(.45,pace*.9,1.1,null,18);
  assert.equal(slow.stage,'release');
  assert.ok(slow.requestedSpeedMps<=1.1-separation+1e-9);
  assert.equal(slow.strikeReady,false);
  // Keep the same sub-threshold projected gap at the higher reference cap.
  const roll=run(.76,pace*.72,Math.min(pace*.95,pace*.72+1.5),{phase,stage:'roll',witnessTick:17},null);
  assert.equal(roll.stage,'roll');
  assert.equal(roll.witnessTick,17);
  assert.equal(roll.strikeReady,false);
  const intercept=run(.76,pace*.9,pace*.8,roll,null);
  assert.equal(intercept.stage,'intercept');
  const escaping=run(1.12,pace*.72,pace*.95,roll,null);
  assert.equal(escaping.stage,'intercept');
  assert.equal(escaping.strikeReady,false);
 }
});

test('U-27 same-impulse rolling moment has a common bound for all bearings and strengths',()=>{
 const radius=.11,mass=.43,inertia=2/3*mass*radius**2;
 const base={position:{z:radius},principalInertia:{x:inertia,y:inertia,z:inertia},ballRadiusM:radius};
 for(const j of [.25,1.10,1.50,2.55])for(const angle of [0,Math.PI,Math.PI/2,-Math.PI/2,.7,-2.1]){
  const ux=Math.cos(angle),uy=Math.sin(angle);
  const a={...base,impulseNs:{x:j*ux,y:j*uy,z:0},velocity:{x:5*ux,y:5*uy,z:0},angularVelocity:{x:-uy/radius,y:ux/radius,z:0}};
  const p=planNativeCarryRollingTorque(a);
  assert.ok(p&&p.effectiveLeverArmM<=.5*radius+1e-12);
  const t=p.torqueImpulseNms,post={x:a.angularVelocity.x+t.x/inertia,y:a.angularVelocity.y+t.y/inertia};
  const slip=5-radius*(ux*post.y-uy*post.x);
  assert.ok(slip>=-1e-10&&slip<4);
  assert.ok(Math.abs(t.x*ux+t.y*uy)<1e-10);
  assert.equal(t.z,0);
  assert.equal(planNativeCarryRollingTorque({...a,position:{z:radius+.1}}),null);
  assert.equal(planNativeCarryRollingTorque({...a,velocity:{...a.velocity,z:1}}),null);
  assert.equal(planNativeCarryRollingTorque({...a,impulseNs:{...a.impulseNs,z:.1}}),null);
  assert.equal(planNativeCarryRollingTorque({...a,angularVelocity:{x:-uy*6/radius,y:ux*6/radius,z:0}}),null);
  assert.equal(planNativeCarryRollingTorque({...a,velocity:{x:-ux,y:-uy,z:0}}),null);
  assert.equal(planNativeCarryRollingTorque({...a,impulseNs:{x:0,y:0,z:0}}),null);
  const near=planNativeCarryRollingTorque({...a,angularVelocity:{x:-uy*4.99/radius,y:ux*4.99/radius,z:0}});
  assert.ok(near&&near.effectiveLeverArmM<p.effectiveLeverArmM);
  assert.ok(Math.abs(Math.hypot(near.torqueImpulseNms.x,near.torqueImpulseNms.y)*radius/inertia-.01)<1e-10);
 }
});

test('LOC-06 real release geometry bounds first touch by shared tapered catch-up capacity',()=>{
 for(const phase of ['control','moderate','sprint'])for(const dir of [-1,1]){
  const team=dir===1?'home':'away',configuration=nativeReferenceCarryKinematics(phase);
  for(const runner of [0,.23,1,2.5])for(const gap of [.35,.55,.75]){
   const player={team,x:dir*5,y:0,vx:dir*runner,vy:0};
   const ballPosition={x:dir*(5+gap),y:0},ballVelocity={x:0,y:0};
   const p=planNativeCarryPhaseImpulse({phase,player,attackingSide:team,ballVelocity,ballPosition});
   const release=recoverableCarryReleaseSpeed({configuration,runnerForwardMps:runner,ballGapM:gap});
   assert.ok(p.controlledTargetSpeedMps<=release+1e-8);
   assert.ok(Math.hypot(p.impulseNs?.x??0,p.impulseNs?.y??0)<=2.55+1e-8);
   const v=Math.max(0,p.controlledTargetSpeedMps-runner);
   const a=configuration.accelerationMps2*(1-.65*p.controlledTargetSpeedMps/configuration.maxSpeedMps);
   assert.ok(gap+v*v/(2*a)<=1.05+1e-8);
   if(p.impulseNs)assert.ok(dir*p.impulseNs.x>0);
  }
  const slow=recoverableCarryReleaseSpeed({configuration,runnerForwardMps:.23,ballGapM:.55});
  const faster=recoverableCarryReleaseSpeed({configuration,runnerForwardMps:2.5,ballGapM:.55});
  assert.ok(faster>slow);
 }
});

test('LOC-07 a witnessed slow rolling release is intercepted instead of passively following it',()=>{
 for(const phase of ['control','moderate','sprint'])for(const dir of [-1,1]){
  const configuration=nativeReferenceCarryKinematics(phase),pace=configuration.maxSpeedMps*.88;
  const state={phase,configuration,player:{x:dir*5,y:0,vx:dir*.25*pace,vy:0},ball:{x:dir*5.82,y:0},velocity:{x:dir*.50*pace,y:0},unit:{x:dir,y:0}};
  const previous={phase,stage:'roll',witnessTick:17};
  const slow=planOpenCarryCycle({...state,previous});
  assert.equal(slow.stage,'intercept');assert.equal(slow.witnessTick,17);
  assert.ok(slow.requestedSpeedMps>.5*pace);assert.equal(slow.strikeReady,false);
  const quick=planOpenCarryCycle({...state,player:{...state.player,vx:dir*.8*pace},velocity:{x:dir*.95*pace,y:0},previous});
  assert.equal(quick.stage,'roll');assert.equal(quick.strikeReady,false);
 }
});

test('LOC-08 witnessed slow release outside strike reach may recover before nominal roll gap',()=>{
 // Rounded live Rapier HOME 0 observations at LOC-08A ticks 11, 71, 136.
 const samples=[
  ['control',.64312,.43819,1.02279],
  ['moderate',.62255,1.44719,1.98853],
  ['sprint',.62125,2.87618,3.41634]
 ];
 // The Control sample was observed in the shared geometry, which it now keeps
 // only near an opponent; in open space that gap is already past its release.
 for(const [phase,ahead,runner,forward] of samples)for(const dir of [-1,1]){
  const configuration=nativeReferenceCarryKinematics(phase),pace=configuration.maxSpeedMps*.88;
  const previous={phase,stage:'release',witnessTick:4};
  const run=(gap,speed,prior=previous,witnessTick=null)=>planOpenCarryCycle({phase,configuration,
   player:{x:dir*5,y:0,vx:dir*runner,vy:0},ball:{x:dir*(5+gap),y:0},
   velocity:{x:dir*speed,y:0},unit:{x:dir,y:0},previous:prior,witnessTick,opposed:phase==='control'});
  const recovery=run(ahead,forward);
  assert.equal(recovery.stage,'intercept');assert.equal(recovery.witnessTick,4);
  assert.equal(recovery.strikeReady,false);
  assert.ok(recovery.requestedSpeedMps>runner);
  assert.ok(recovery.requestedSpeedMps<=configuration.maxSpeedMps);
  assert.ok(recovery.requestedSpeedMps<=forward+Math.sqrt(2*configuration.brakingMps2*(ahead-.30))+1e-9);
  // Close ball, faster roll and absent witness must not gain the early path.
  for(const sample of [run(.55,forward),run(ahead,pace*.61),
    run(ahead,forward,{phase,stage:'release',witnessTick:null}),
    run(ahead,forward,previous,18)]){
   assert.equal(sample.stage,'release');assert.equal(sample.strikeReady,false);
  }
  assert.equal(run(.74,forward).stage,'roll');
 }
});

test('#893 generic Carry intent is immutable, mirrored and leaves defaults unchanged',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  const player={team,x:dir*5,y:0,vx:dir*2,vy:0};
  const ball={x:dir*5.45,y:0},velocity={x:dir*2.5,y:0};
  const args={player,ball,velocity,phase:'moderate'};
  assert.deepEqual(planNativeOpenCarryMotion(args),planNativeOpenCarryMotion({...args,carryIntent:null}));
  const first=planNativeOpenCarryMotion({...args,witnessTick:7});
  for(const phase of ['control','moderate','sprint']){
   const carryIntent={phase,heading:{x:dir,y:0},stop:false};
   const motion=planNativeOpenCarryMotion({...args,previousCycle:first.cycle,carryIntent});
   assert.equal(motion.phase,phase);
   assert.equal(motion.cycle.witnessTick,7);
   assert.deepEqual(motion.configuration,nativeReferenceCarryKinematics(phase));
   assert.ok(Object.isFrozen(motion.carryIntent)&&Object.isFrozen(motion.carryIntent.heading));
  }
  for(const heading of [{x:0,y:dir},{x:-dir,y:0}]){
   const carryIntent={phase:'control',heading,stop:false};
   const turned=planNativeOpenCarryMotion({...args,carryIntent,previousCycle:first.cycle});
   assert.equal(turned.cycle.witnessTick,7);
   assert.deepEqual(turned.carryIntent.heading,heading);
   assert.ok(Number.isFinite(turned.target.x)&&Number.isFinite(turned.target.y));
   const proposal=planNativeCarryPhaseImpulse({phase:'control',player,attackingSide:team,
    ballVelocity:velocity,ballPosition:ball,carryIntent});
   assert.ok(proposal.impulseNs===null||Number.isFinite(Math.hypot(proposal.impulseNs.x,proposal.impulseNs.y)));
  }
  const stop={phase:'control',heading:{x:dir,y:0},stop:true};
  const braking=planNativeOpenCarryMotion({...args,carryIntent:stop,previousCycle:first.cycle});
  assert.deepEqual(braking.target,{x:player.x,y:player.y});
  assert.equal(braking.cycle.requestedSpeedMps,0);
  assert.equal(braking.cycle.strikeReady,false);
  assert.equal(braking.cycle.witnessTick,7);
  const impulseArgs={phase:'control',player,attackingSide:team,ballVelocity:velocity,ballPosition:ball};
  assert.deepEqual(planNativeCarryPhaseImpulse(impulseArgs),planNativeCarryPhaseImpulse({...impulseArgs,carryIntent:null}));
  const coast=planNativeCarryPhaseImpulse({...impulseArgs,carryIntent:stop});
  assert.ok(coast.impulseNs.x*dir<0);
  assert.ok(Math.abs(coast.impulseNs.x)<=.43*2.5+1e-9);
  assert.equal(planNativeCarryPhaseImpulse({...impulseArgs,ballPosition:null,carryIntent:stop}).impulseNs,null);
  assert.deepEqual(velocity,{x:dir*2.5,y:0},'stop intent never edits real ball velocity');
  assert.throws(()=>planNativeOpenCarryMotion({...args,carryIntent:stop,historicalFixedCarry:true}));
  assert.throws(()=>planNativeCarryPhaseImpulse({...impulseArgs,carryIntent:stop,historicalFixedCarry:true}));
  assert.throws(()=>planNativeCarryPhaseImpulse({...impulseArgs,carryIntent:{...stop,phase:'sprint'}}));
 }
 for(const bad of [undefined,{}, {phase:'run',heading:{x:1,y:0},stop:false},
  {phase:'control',heading:{x:0,y:0},stop:false},{phase:'control',heading:{x:Infinity,y:0},stop:false},
  {phase:'control',heading:{x:1,y:0},stop:'yes'}])assert.throws(()=>validateCarryMovementIntent(bad));
});

test('#893 a directional Carry push follows its request without cancelling live transverse momentum',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  for(const phase of ['control','moderate','sprint']){
   const attacker={team,x:dir*5,y:0,vx:dir,vy:0,facingRad:dir===1?0:Math.PI};
   const ballPosition={x:dir*5.45,y:0},ballVelocity={x:dir,y:0};
   const args={attacker,attackingSide:team,ballPosition,ballVelocity,phase};
   assert.deepEqual(planNativeCarryTouch(args),planNativeCarryTouch({...args,carryIntent:null}));
   for(const degrees of [15,45,90,-15,-45,-90]){
    const a=degrees*Math.PI/180,heading={x:dir*Math.cos(a),y:dir*Math.sin(a)};
    const carryIntent={phase,heading,stop:false};
    const touch=planNativeCarryTouch({...args,carryIntent});
    assert.ok(touch&&touch.magnitudeNs>0);
    assert.ok(Math.abs(touch.dx*heading.y-touch.dy*heading.x)<1e-9);
    assert.ok(touch.dx*heading.x+touch.dy*heading.y>0);
    assert.ok(Math.abs(touch.desiredVelocity.x-ballVelocity.x-touch.dx/.43)<1e-9);
    assert.ok(Math.abs(touch.desiredVelocity.y-ballVelocity.y-touch.dy/.43)<1e-9);
    assert.equal(touch.genuineRapierShoeStartRequired,true);
    assert.equal(touch.officialPossession,false);
    assert.equal(planNativeCarryTouch({...args,attacker:{...attacker,facingRad:attacker.facingRad+Math.PI},carryIntent}),null);
    assert.equal(planNativeCarryTouch({...args,carryIntent,defender:{team:team==='home'?'away':'home',x:ballPosition.x,y:.6}}),null);
   }
   const reverse={phase,heading:{x:-dir,y:0},stop:false};
   assert.ok((planNativeCarryTouch({...args,carryIntent:reverse})?.magnitudeNs??0)===0);
   const stop={phase,heading:{x:dir,y:0},stop:true};
   assert.ok(planNativeCarryTouch({...args,carryIntent:stop}).dx*dir<0);
  }
 }
});

test('#893 braking proposal removes only bounded momentum and distinguishes escaped ball',()=>{
 for(const team of ['home','away'])for(const phase of ['control','moderate','sprint']){
  const dir=team==='home'?1:-1,player={team,x:dir*5,y:0,vx:dir*2,vy:0,facingRad:dir===1?0:Math.PI};
  const intent={phase,heading:{x:dir,y:0},stop:true};
  const ball={x:dir*5.45,y:0};
  for(const speed of [0,.1,.5,2,7]){
   const velocity={x:dir*speed,y:speed*.1};
   const p=planNativeCarryPhaseImpulse({phase,player,attackingSide:team,ballVelocity:velocity,ballPosition:ball,carryIntent:intent});
   if(speed<=.1)assert.equal(p.impulseNs,null);
   else{
    const j=p.impulseNs,after={x:velocity.x+j.x/.43,y:velocity.y+j.y/.43};
    assert.ok(Math.hypot(after.x,after.y)<Math.hypot(velocity.x,velocity.y));
    assert.ok(after.x*velocity.x+after.y*velocity.y>=-1e-8);
    assert.ok(Math.hypot(j.x,j.y)<=.43*Math.hypot(velocity.x,velocity.y)+1e-9);
   }
  }
  const motion=v=>planNativeOpenCarryMotion({player,ball,velocity:v,carryIntent:intent,witnessTick:7});
  assert.equal(motion({x:dir*2,y:0}).cycle.strikeReady,false);
  assert.equal(motion({x:-dir*2,y:0}).cycle.strikeReady,true);
  const far={x:dir*7,y:0};
  const recovery=planNativeOpenCarryMotion({player,ball:far,velocity:{x:dir*2,y:0},carryIntent:intent,witnessTick:7});
  assert.equal(recovery.cycle.stage,'intercept');assert.equal(recovery.cycle.strikeReady,false);
  assert.equal(recovery.cycle.witnessTick,7);
  assert.equal(planNativeCarryPhaseImpulse({phase,player,attackingSide:team,ballVelocity:{x:dir*2,y:0},ballPosition:far,carryIntent:intent}).impulseNs,null);
 }
});

test('#893 a curve uses the normal live rolling cycle, not a bespoke Turn recovery',()=>{
 for(const dir of [-1,1]){
  const team=dir===1?'home':'away',ball={x:dir*5.45,y:0};
  const player={team,x:dir*5,y:0,vx:dir*2,vy:0,facingRad:dir===1?0:Math.PI};
  const velocity={x:dir*2.5,y:0},phase='control',configuration=nativeReferenceCarryKinematics(phase);
  for(const degrees of [15,45,90,-15,-45,-90]){
   const a=degrees*Math.PI/180,heading={x:dir*Math.cos(a),y:dir*Math.sin(a)};
   const carryIntent={phase,heading,stop:false},witnessTick=9;
   const unit=directionalCarryContactBearing(heading,velocity);
   const cycle=planOpenCarryCycle({phase,configuration,player,ball,velocity,unit,witnessTick,directed:heading});
   const motion=planNativeOpenCarryMotion({player,ball,velocity,carryIntent,witnessTick});
   assert.deepEqual(motion.cycle,cycle);
   assert.deepEqual(motion.carryIntent.heading,heading);
   assert.equal(motion.cycle.witnessTick,9);
   assert.notEqual(motion.cycle.turnRecovery,true);
   assert.notEqual(motion.cycle.turnContactHandoff,true);
  }
 }
});

test('#893 a nearly perpendicular rolling ball is followed from the rear side of either turn',()=>{
 // Real V5 at first curve request, initial roll 5.35 degrees off
 // the old command. Its signed projection is +/- .256m/s, not a U-turn.
 for(const dir of [-1,1]){
  const team=dir===1?'home':'away',phase='control';
  const player={team,x:dir*2.3751845195586854,y:dir*.3680304590772638,
   vx:dir*2.1217326214545285,vy:dir*.33343892279027676,
   facingRad:.15587914672352624+(dir===1?0:Math.PI)};
  const ball={x:dir*2.9061927795410156,y:dir*.4568597078323364};
  const velocity={x:dir*2.7349650859832764,y:dir*.25597769021987915};
  const previousCycle={phase,stage:'release',witnessTick:115};
  const motions=[-1,1].map(side=>planNativeOpenCarryMotion({player,ball,velocity,
   previousCycle,witnessTick:115,carryIntent:{phase,heading:{x:0,y:side*dir},stop:false}}));
  for(const motion of motions){
   assert.ok(motion.cycle.besideRoll>0);
   assert.equal(motion.cycle.stage,'release');
   assert.equal(motion.cycle.strikeReady,false);
   assert.equal(motion.cycle.witnessTick,115);
  }
  // Each runner settles behind the ball as seen from its own new heading.
  assert.ok(dir*(motions[1].target.y-motions[0].target.y)<0);
  // A genuinely opposed roll and a true reversal retain the old bearing.
  const heading={x:-dir,y:0};
  assert.deepEqual(directionalCarryContactBearing(heading,{x:dir*.80,y:dir*1.20}),heading);
  assert.deepEqual(directionalCarryContactBearing(heading,{x:dir*2,y:0}),heading);
  // Mostly crosswise with some backward drift is still a turn.
  assert.notDeepEqual(directionalCarryContactBearing(heading,{x:dir*.56,y:dir*1.33}),heading);
  // No change to scalar impulse: the two proposals remain perpendicular
  // to old X and cannot cancel its transverse rolling component.
  for(const side of [-1,1]){
   const carryIntent={phase,heading:{x:0,y:side*dir},stop:false};
   const proposal=planNativeCarryPhaseImpulse({phase,player,attackingSide:team,
    ballPosition:ball,ballVelocity:velocity,carryIntent});
   assert.ok(proposal.impulseNs);
   assert.equal(proposal.impulseNs.x,0);
   assert.ok(proposal.impulseNs.y*side*dir>0);
  }
 }
});

test('#893 a request against the live roll reacquires before striking the wrong side',()=>{
 // V1 Home tick 350 position (mirrored by pi for Away), when the
 // previous contact bearing followed the ball into a rejected START.
 for(const dir of [-1,1]){
  const team=dir===1?'home':'away',phase='control';
  const player={team,x:dir*8.244451060288116,y:dir*4.083720801608336,
   vx:dir*.8324684968946272,vy:dir*2.0269073613976474,
   facingRad:1.1810925309432776+(dir===1?0:Math.PI)};
  const ball={x:dir*8.429065704345703,y:dir*4.5362162590026855};
  // Same place and speed, with the roll 37 degrees past crosswise. The
  // measured 23 degree drift is a turn since the boot can meet it.
  const velocity={x:dir*.868,y:dir*1.157};
  const heading={x:-dir,y:0},carryIntent={phase,heading,stop:false};
  const previousCycle={phase,stage:'strike',witnessTick:272};
  const config=nativeReferenceCarryKinematics(phase);
  const oldUnit={x:velocity.x/Math.hypot(velocity.x,velocity.y),y:velocity.y/Math.hypot(velocity.x,velocity.y)};
  const oldCycle=planOpenCarryCycle({phase,configuration:config,player,ball,velocity,unit:oldUnit,previous:previousCycle,witnessTick:272});
  assert.equal(oldCycle.strikeReady,true);
  assert.deepEqual(directionalCarryContactBearing(heading,velocity),heading);
  const motion=planNativeOpenCarryMotion({player,ball,velocity,carryIntent,previousCycle,witnessTick:272});
  assert.equal(motion.cycle.strikeReady,false);
  assert.equal(motion.cycle.rearRecovery,true);
  assert.equal(motion.cycle.witnessTick,272);
  assert.notEqual(motion.cycle.turnRecovery,true);
  assert.equal(planNativeCarryTouch({attacker:player,attackingSide:team,ballPosition:ball,
   ballVelocity:velocity,phase,carryIntent}),null);
  const perpendicular={x:0,y:dir};
  assert.deepEqual(directionalCarryContactBearing(perpendicular,{x:dir,y:0}),{x:dir,y:0});
  assert.deepEqual(directionalCarryContactBearing({x:dir,y:0},{x:dir,y:0}),{x:dir,y:0});
 }
});

test('#893 opposed-roll acquisition keeps eyes on the real ball through strike preparation',()=>{
 // Real V2 tick412 body/ball geometry with a roll of the same speed that
 // truly opposes the request (backward share .6):
 // lateral body momentum must not undo the recovered contact orientation.
 for(const dir of [-1,1]){
  const team=dir===1?'home':'away',phase='control';
  const player={team,x:dir*9.196278766314528,y:dir*5.371044199219623,
   vx:dir*.18981076995814306,vy:dir*1.0901430531298217,
   facingRad:2.2695413702412246+(dir===1?0:Math.PI)};
  const ball={x:dir*8.850516319274902,y:dir*5.545053482055664};
  const velocity={x:dir*.381,y:dir*.508};
  const heading={x:-dir,y:0},carryIntent={phase,heading,stop:false};
  const previousCycle={phase,stage:'strike',witnessTick:272};
  const plan=p=>planNativeOpenCarryMotion({player:p,ball,velocity,carryIntent,previousCycle,witnessTick:272});
  const misaligned=plan(player).cycle;
  assert.equal(misaligned.stage,'strike');
  assert.equal(misaligned.faceBall,true);
  assert.equal(misaligned.strikeReady,false);
  const aligned={...player,facingRad:Math.atan2(ball.y-player.y,ball.x-player.x)};
  const ready=plan(aligned).cycle;
  assert.equal(ready.faceBall,true);
  assert.equal(ready.strikeReady,true);
  assert.equal(ready.witnessTick,272);
  assert.notEqual(ready.turnRecovery,true);
  const straight={...aligned,x:0,y:0,vx:dir,vy:0,facingRad:dir===1?0:Math.PI};
  const normal=planNativeOpenCarryMotion({player:straight,ball:{x:dir*.42,y:0},velocity:{x:dir*.5,y:0},
   carryIntent:{phase,heading:{x:dir,y:0},stop:false}}).cycle;
  assert.equal(normal.strikeReady,true);
  assert.notEqual(normal.faceBall,true);
 }
});

test('#893 a redirected rolling ball needs no redundant explicit push after solver contact',()=>{
 // Real V3 HOME tick 411; the mirrored inputs are rotated by pi.
 // These are proposal checks, NOT a new carry witness or a replacement
 // for the actual mirrored physical trajectory acceptance test.
 for(const dir of [-1,1]){
  const team=dir===1?'home':'away',phase='control';
  const player={team,x:dir*9.193115253481892,y:dir*5.352875148334126,
   vx:dir*.24579993072297412,vy:dir*1.1065135037842388,
   facingRad:2.728978974547488+(dir===1?0:Math.PI)};
  const ballPosition={x:dir*8.828402519226074,y:dir*5.508544921875};
  const carryIntent={phase,heading:{x:-dir,y:0},stop:false};
  const plan=(x,y)=>planNativeCarryPhaseImpulse({phase,player,attackingSide:team,
   ballPosition,ballVelocity:{x:dir*x,y:dir*y},carryIntent});
  const prior=plan(.25076955556869507,.5984800457954407);
  assert.ok(prior.impulseNs.x*(-dir)>0);
  assert.equal(prior.impulseNs.y,0);
  const postSolver=plan(-1.4922633171081543,-.1758667528629303);
  assert.equal(postSolver.impulseNs,null);
  assert.equal(plan(-1.479021668434143,-.17430618405342102).impulseNs,null);
  // A slower, otherwise identical roll still permits an ordinary
  // requested-direction push; this is not a contact cooldown.
  const slow=plan(-.5,-.1758667528629303);
  assert.ok(slow.impulseNs.x*(-dir)>0);
  assert.equal(slow.impulseNs.y,0);
 }
});

test('#893 pace transitions preserve actual rolling witness without synthesizing a strike',()=>{
 for(const dir of [-1,1]){
  const team=dir===1?'home':'away',player={team,x:dir*5,y:0,vx:dir*2,vy:0,facingRad:dir===1?0:Math.PI};
  const ball={x:dir*5.74,y:0},velocity={x:dir*3,y:0},heading={x:dir,y:0};
  let previous={phase:'control',stage:'roll',witnessTick:7};
  for(const phase of ['control','moderate','sprint','moderate','control']){
   const motion=planNativeOpenCarryMotion({player,ball,velocity,carryIntent:{phase,heading,stop:false},previousCycle:previous});
   assert.equal(motion.phase,phase);assert.equal(motion.cycle.witnessTick,7);
   assert.equal(motion.cycle.strikeReady,false);
   assert.ok(motion.cycle.requestedSpeedMps<=motion.configuration.maxSpeedMps);
   previous=motion.cycle;
  }
 }
});

test('#893 explicit loose-ball reacquisition preserves bounded mirrored turn and stop requests',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  const player={team,role:'forward',x:0,y:0};
  const turn={phase:'control',heading:{x:0,y:dir},stop:false};
  const stop={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const args={player,ball:{x:-dir*.5,y:dir*.65,z:.11},velocity:{x:0,y:dir*1.5,z:0},
   control:{kind:'loose'},carryAllowed:true};
  assert.equal(nativeLooseBallCarryIntent(args),false,'legacy goalward path unchanged');
  for(const carryIntent of [turn,stop]){
   const explicit={...args,carryIntent};
   assert.equal(nativeLooseBallCarryIntent(explicit),true);
   const farther={...explicit,ball:{x:0,y:dir*1.2,z:.11}};
   assert.equal(nativeLooseBallCarryIntent(farther),false,'unwitnessed reach unchanged');
   const witnessed={...farther,previousCycle:{phase:'control',stage:'acquire',witnessTick:17}};
   assert.equal(nativeLooseBallCarryIntent(witnessed),true);
   assert.equal(nativeLooseBallCarryIntent({...witnessed,carryIntent:null}),false,'legacy acquire is unchanged');
   for(const changed of [
    {ball:{...farther.ball,y:dir*1.36}},{ball:{...farther.ball,z:.5}},
    {velocity:{x:0,y:dir*7.3,z:0}},{velocity:{x:0,y:0,z:1}},
    {control:{kind:'loose',delivery:{}}},{control:{kind:'loose',keeperHold:{}}},
    {control:{kind:'controlled'}},{carryAllowed:false},{opponent:{x:0,y:dir*1.2}}
   ])assert.equal(nativeLooseBallCarryIntent({...witnessed,...changed}),false);
   assert.equal(nativeLooseBallCarryIntent({...explicit,player:{...player,x:dir*40},
    ball:{x:dir*40,y:dir*.5,z:.11},shotAllowed:true}),false);
  }
 }
});

test('#893 braking after escape uses shared incoming-side recovery without forced contact',()=>{
 for(const team of ['home','away'])for(const phase of ['control','moderate','sprint']){
  const dir=team==='home'?1:-1;
  const player={team,x:dir*5,y:0,vx:dir*2,vy:0,facingRad:dir===1?0:Math.PI};
  const ball={x:dir*5.45,y:0},velocity={x:dir*1.5,y:0};
  const carryIntent={phase,heading:{x:dir,y:0},stop:true};
  const args={player,ball,velocity,carryIntent,witnessTick:7};
  const first=planNativeOpenCarryMotion(args);
  assert.deepEqual(first.target,{x:player.x,y:player.y},'first stop brakes the runner');
  assert.equal(first.cycle.brakeRequested,true);
  assert.equal(first.cycle.strikeReady,false);
  const escaped=planNativeOpenCarryMotion({...args,ball:{x:dir*6.2,y:0},previousCycle:first.cycle});
  assert.equal(escaped.cycle.stage,'intercept');
  assert.equal(escaped.cycle.brakeRecovery,true);
  assert.equal(escaped.cycle.strikeReady,false);
  assert.ok(Math.abs(escaped.target.y)>=.47,'catch up outside the rolling sphere lane');
  assert.ok(Math.abs(escaped.target.x-player.x)<1e-8,'establish clearance before advancing');
  const escapedSide=planNativeOpenCarryMotion({...args,player:{...player,...escaped.target},
   ball:{x:dir*6.2,y:0},previousCycle:escaped.cycle});
  assert.ok(dir*(escapedSide.target.x-escaped.target.x)>0,'advance after reaching the side lane');
  assert.equal(escapedSide.cycle.strikeReady,false);
  const recovered=planNativeOpenCarryMotion({...args,previousCycle:escaped.cycle});
  assert.equal(recovered.cycle.brakeRecovery,true);
  assert.equal(recovered.cycle.rearRecovery,true);
  assert.equal(recovered.cycle.strikeReady,false);
  assert.equal(recovered.cycle.witnessTick,7);
  assert.equal(recovered.target.x,player.x);
  assert.ok(Math.abs(recovered.target.y)>=.47);
  assert.ok(recovered.cycle.requestedSpeedMps<=recovered.configuration.maxSpeedMps);
  const next=planNativeOpenCarryMotion({...args,player:{...player,...recovered.target},previousCycle:recovered.cycle});
  assert.equal(next.cycle.brakeRecovery,true);
  assert.equal(next.cycle.turnSide,recovered.cycle.turnSide);
  assert.ok(dir*(next.target.x-ball.x)>=.34);
  assert.equal(next.cycle.strikeReady,false);
  const aligned={...player,x:ball.x+dir*.42,y:0,facingRad:dir===1?Math.PI:0};
  const incoming=planNativeOpenCarryMotion({...args,player:aligned,previousCycle:next.cycle});
  assert.equal(incoming.cycle.strikeReady,true,'incoming physical geometry may request a cushioning contact');
  assert.equal(incoming.cycle.rearRecovery,true,'keep facing the ball during the physical braking attempt');
  assert.equal(incoming.cycle.brakeRecovery,true,'a contact attempt is not a completed stop');
  assert.deepEqual(incoming.target,{x:aligned.x,y:aligned.y});
  const rest=planNativeOpenCarryMotion({...args,velocity:{x:0,y:0},previousCycle:next.cycle});
  assert.deepEqual(rest.target,{x:player.x,y:player.y});
  assert.equal(rest.cycle.strikeReady,false);
  assert.equal(rest.cycle.brakeRecovery,undefined);
  assert.deepEqual(velocity,{x:dir*1.5,y:0});
 }
});

test('#893 witnessed turn recovery uses full movement envelope without increasing strike reach',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,unit={x:-dir,y:0};
  const player={team,x:dir*5,y:0,vx:dir*2,vy:0,facingRad:dir===1?0:Math.PI};
  const ball={x:dir*6.23,y:0},velocity={x:dir*2,y:0},configuration=nativeReferenceCarryKinematics('control');
  const args={player,ball,velocity,unit,configuration};
  assert.equal(planExplicitCarryTurnRecovery(args),null,'unwitnessed bound preserved');
  const previous={phase:'control',stage:'intercept',witnessTick:7,turnRecovery:true,turnSide:1,turnBearing:unit};
  const recovered=planExplicitCarryTurnRecovery({...args,previous});
  assert.ok(recovered);
  assert.equal(recovered.turnSide,1);
  assert.equal(recovered.target.x,player.x,'move sideways before crossing');
  assert.ok(Math.abs(recovered.target.y)>=.47);
  assert.equal(planExplicitCarryTurnRecovery({...args,ball:{...ball,x:dir*6.36},previous}),null);
  const carryIntent={phase:'control',heading:unit,stop:false};
  const motion=planNativeOpenCarryMotion({player,ball,velocity,carryIntent,previousCycle:previous});
  assert.equal(motion.cycle.strikeReady,false);
  assert.equal(motion.cycle.witnessTick,7);
  assert.notEqual(motion.cycle.turnRecovery,true);
  const turn={x:0,y:dir};
  const moved={...player,x:ball.x+dir*.4,y:0};
  const rotated=planExplicitCarryTurnRecovery({...args,player:moved,unit:turn,
   previous:{...previous,turnSide:1}});
  assert.equal(rotated.turnSide,-1,'changed bearing chooses side from live geometry');
  assert.deepEqual(rotated.turnBearing,turn);
 }
});

test('#893 a witnessed distant turn advances after reaching its side lane',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,unit={x:-dir,y:0};
  const ball={x:dir*6.05,y:0},velocity={x:dir*.1,y:0};
  const configuration=nativeReferenceCarryKinematics('control');
  const previous={phase:'control',stage:'acquire',witnessTick:7,turnRecovery:true,turnSide:1,turnBearing:unit};
  const player={team,x:dir*5.05,y:-dir*.48,vx:0,vy:0,facingRad:dir===1?0:Math.PI};
  const args={player,ball,velocity,unit,configuration,previous};
  const motion=planExplicitCarryTurnRecovery(args);
  assert.ok(motion);
  assert.ok(dir*(motion.target.x-player.x)>1,'side-lane arrival must advance to rear quarter');
  assert.equal(motion.target.y,player.y,'retain lateral clearance while passing the ball');
  assert.ok(motion.requestedSpeedMps>0);
  assert.ok(motion.requestedSpeedMps<=configuration.maxSpeedMps);
  const wrongSide={...player,y:dir*.48};
  const clearance=planExplicitCarryTurnRecovery({...args,player:wrongSide});
  assert.equal(clearance.target.x,wrongSide.x,'do not advance across the ball on the wrong side');
  assert.ok(dir*clearance.target.y<0);
  const planned=planNativeOpenCarryMotion({player,ball,velocity,carryIntent:{phase:'control',heading:unit,stop:false},previousCycle:previous});
  assert.notEqual(planned.cycle.turnRecovery,true);
  assert.equal(planned.cycle.witnessTick,7);
 }
});

test('#893 a close overrun risk triggers lateral braking recovery without a strike',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,player={team,x:dir*5,y:0,vx:dir*4,vy:0,facingRad:dir===1?0:Math.PI};
  const ball={x:dir*5.35,y:0},velocity={x:dir*.5,y:0};
  const carryIntent={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const args={player,ball,velocity,carryIntent,witnessTick:7};
  const motion=planNativeOpenCarryMotion(args);
  assert.equal(motion.cycle.brakeRecovery,true);
  assert.equal(motion.cycle.strikeReady,false);
  assert.equal(motion.cycle.witnessTick,7);
  assert.ok(Math.abs(motion.target.x-player.x)<1e-8);
  assert.ok(Math.abs(motion.target.y)>=.47);
  assert.ok(motion.cycle.requestedSpeedMps<=motion.configuration.maxSpeedMps);
  const slower=planNativeOpenCarryMotion({...args,player:{...player,vx:dir*.6}});
  assert.equal(slower.cycle.brakeRecovery,undefined);
  assert.deepEqual(slower.target,{x:player.x,y:player.y});
  assert.deepEqual(velocity,{x:dir*.5,y:0});
 }
});

test('#893 a lost Brake approaches from the trailing quarter without expanding Carry acquisition',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,player={team,role:'forward',x:dir*5,y:0};
  const carryIntent={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const ball={x:dir*6.6,y:0,z:.11},velocity={x:dir*2,y:0,z:0};
  const args={player,ball,velocity,carryIntent,control:{kind:'loose'},carryAllowed:true};
  assert.equal(nativeLooseBallCarryIntent(args),false);
  const approach=planExplicitCarryLooseApproach(args);
  assert.ok(approach);
  assert.ok(dir*(approach.target.x-ball.x)<0,'approach stays behind live rolling ball');
  assert.ok(Math.abs(approach.target.y)>=.47);
  assert.deepEqual(approach.configuration,nativeReferenceCarryKinematics('moderate'));
  assert.equal(approach.cycle,undefined);
  assert.equal(approach.carryIntent,undefined);
  const lane={...player,y:-dir*.48};
  const side=planExplicitCarryLooseApproach({...args,player:lane});
  assert.ok(dir*(side.target.x-ball.x)>.34,'advance in the cleared incoming-side lane');
  assert.equal(side.target.y,lane.y);
  const ahead={...player,x:dir*7.7};
  const front=planExplicitCarryLooseApproach({...args,player:ahead});
  assert.ok(dir*(front.target.x-ball.x)>.34,'approach already on incoming side without crossing');
  assert.equal(front.target.y,0);
  for(const changed of [{carryIntent:null},{carryIntent:{...carryIntent,stop:false}},
    {ball:{...ball,x:dir*5.8}},{ball:{...ball,z:.5}},{velocity:{...velocity,z:1}},
    {velocity:{...velocity,x:dir*4.6}},{opponent:{x:ball.x,y:.5}},
    {control:{kind:'loose',delivery:{}}},{control:{kind:'controlled'}},{carryAllowed:false},
    {shotAllowed:true,player:{...player,x:dir*39},ball:{...ball,x:dir*41}}])
   assert.equal(planExplicitCarryLooseApproach({...args,...changed}),null);
 }
});

test('#893 braking reacquisition resumes incoming-side alignment without inventing a witness',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  const player={team,role:'forward',x:dir*5,y:-dir*.48,vx:0,vy:0,facingRad:dir===1?0:Math.PI};
  const ball={x:dir*5.65,y:0,z:.11},velocity={x:dir*.5,y:0,z:0};
  const carryIntent={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const args={player,ball,velocity,carryIntent};
  const initial=planNativeOpenCarryMotion(args);
  assert.deepEqual(initial.target,{x:player.x,y:player.y});
  const resumed=planNativeOpenCarryMotion({...args,priorBrakeApproach:true});
  assert.equal(resumed.cycle.brakeRecovery,true);
  assert.equal(resumed.cycle.strikeReady,false);
  assert.equal(resumed.cycle.witnessTick,null);
  assert.ok(dir*(resumed.target.x-ball.x)>.34);
  assert.equal(resumed.target.y,player.y);
  assert.ok(resumed.cycle.requestedSpeedMps<=resumed.configuration.maxSpeedMps);
  assert.deepEqual(planNativeOpenCarryMotion({...args,carryIntent:null,priorBrakeApproach:true}),
   planNativeOpenCarryMotion({...args,carryIntent:null}));
 }
});

test('#893 a slow incoming Brake closes only the remaining contact distance and retains recovery',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  const player={team,x:dir*5,y:0,vx:0,vy:0,facingRad:dir===1?0:Math.PI};
  const ball={x:dir*5.68,y:0},velocity={x:-dir*.25,y:0};
  const carryIntent={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const args={player,ball,velocity,carryIntent,witnessTick:7};
  const slow=planNativeOpenCarryMotion(args);
  assert.equal(slow.cycle.strikeReady,true);
  assert.equal(slow.cycle.brakeRecovery,true);
  assert.equal(slow.cycle.witnessTick,7);
  assert.ok(dir*(slow.target.x-player.x)>0);
  assert.ok(dir*(slow.target.x-player.x)<.13);
  assert.equal(slow.target.y,player.y);
  assert.ok(slow.cycle.requestedSpeedMps<=slow.configuration.maxSpeedMps);
  const fast=planNativeOpenCarryMotion({...args,velocity:{x:-dir*2,y:0}});
  assert.equal(fast.cycle.strikeReady,true);
  assert.deepEqual(fast.target,{x:player.x,y:player.y});
  const missed=planNativeOpenCarryMotion({...args,velocity:{x:-dir*.2,y:dir*1},previousCycle:slow.cycle});
  assert.equal(missed.cycle.strikeReady,false,'a tangential trajectory is not an incoming cushioning attempt');
  assert.equal(missed.cycle.brakeRecovery,true,'continue alignment after a missed attempt');
  assert.equal(missed.cycle.witnessTick,7);
  const rest=planNativeOpenCarryMotion({...args,velocity:{x:0,y:0},previousCycle:slow.cycle});
  assert.equal(rest.cycle.strikeReady,false);
  assert.equal(rest.cycle.brakeRecovery,undefined);
  assert.deepEqual(rest.target,{x:player.x,y:player.y});
 }
});

test('#893 braking must leave the side lane before proposing an incoming contact',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  const ball={x:dir*5,y:0},velocity={x:dir*.65,y:0};
  const carryIntent={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const previousCycle={phase:'moderate',stage:'acquire',witnessTick:7,
   brakeRequested:true,brakeRecovery:true,turnRecovery:true,turnSide:1,turnBearing:{x:-dir,y:0}};
  const player={team,x:dir*5.30,y:-dir*.48,vx:dir*.65,vy:0,
   facingRad:Math.atan2(dir*.48,-dir*.30)};
  const args={player,ball,velocity,carryIntent,previousCycle};
  // This is the observed failure geometry: the player faces the ball,
  // but remains in the lateral lane, so a side shoe would meet it.
  const side=planNativeOpenCarryMotion(args);
  assert.equal(side.cycle.strikeReady,false);
  assert.equal(side.cycle.brakeRecovery,true);
  assert.ok(dir*(side.target.x-ball.x)>=.34);
  assert.ok(Math.abs(side.target.y-player.y)<1e-8);
  const quarter={...player,x:dir*5.42};
  const centre=planNativeOpenCarryMotion({...args,player:quarter,previousCycle:side.cycle});
  assert.equal(centre.cycle.strikeReady,false);
  assert.ok(Math.abs(centre.target.y+dir*.12)<1e-8,'settle at inner quarter before completing lateral alignment');
  const aligned={...quarter,y:0,vx:0,facingRad:dir===1?Math.PI:0};
  const ready=planNativeOpenCarryMotion({...args,player:aligned,previousCycle:centre.cycle});
  assert.equal(ready.cycle.strikeReady,true);
  assert.equal(ready.cycle.witnessTick,7);
  const angled={...aligned,facingRad:dir===1?Math.PI/2:-Math.PI/2};
  const notFacing=planNativeOpenCarryMotion({...args,player:angled,previousCycle:centre.cycle});
  assert.equal(notFacing.cycle.strikeReady,false);
  assert.equal(notFacing.cycle.brakeRecovery,true);
  assert.deepEqual(velocity,{x:dir*.65,y:0});
 }
});

test('#893 an opposite request latches existing Brake until real joint rest and then restarts immediately',()=>{
 for(const dir of [-1,1])for(const phase of ['control','moderate','sprint']){
  const previous={phase,heading:{x:dir,y:0},stop:false},requested={phase,heading:{x:-dir,y:0},stop:false};
  const player={x:0,y:0,vx:dir*2,vy:0},ball={x:dir*.45,y:0},velocity={x:dir*2,y:0};
  const args={requested,previous,player,ball,velocity};
  const first=resolveDirectionalCarryRequest(args);
  assert.equal(first.intent.stop,true);assert.deepEqual(first.intent.heading,previous.heading);
  for(const change of [{player:{...player,vx:0}},{velocity:{x:0,y:0}},
   {player:{...player,vx:0},velocity:{x:0,y:0},ball:{x:dir,y:0}}]){
   const next=resolveDirectionalCarryRequest({...args,previous:requested,pending:first.pending,...change});
   assert.equal(next.intent.stop,true);assert.deepEqual(next.pending,first.pending);
  }
  const settled=resolveDirectionalCarryRequest({...args,previous:requested,pending:first.pending,
   player:{...player,vx:0},velocity:{x:0,y:0}});
  assert.equal(settled.intent,requested);assert.equal(settled.pending,null);
  const continued=resolveDirectionalCarryRequest({...args,previous:requested,pending:null});
  assert.equal(continued.intent,requested);
  const curve={...requested,heading:{x:0,y:dir}};
  assert.equal(resolveDirectionalCarryRequest({...args,requested:curve,pending:first.pending}).intent,curve);
  const brake={...requested,stop:true};
  assert.equal(resolveDirectionalCarryRequest({...args,requested:brake,pending:first.pending}).intent,brake);
 }
});

test('#893 a witnessed rolling turn tracks a bounded moving rear quarter without expanding reach',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,unit={x:0,y:dir};
  const ball={x:dir*5,y:dir*.48},velocity={x:dir*2,y:0};
  const player={team,x:dir*4,y:0,vx:dir*1.6,vy:0,facingRad:dir*Math.PI/2};
  const configuration=nativeReferenceCarryKinematics('control');
  const previous={phase:'control',stage:'acquire',witnessTick:7,turnRecovery:true,turnSide:1,turnBearing:unit};
  const args={player,ball,velocity,unit,configuration,previous};
  const stationary=planExplicitCarryTurnRecovery(args);
  const tracking=planExplicitCarryTurnRecovery({...args,trackRollingQuarter:true});
  assert.ok(Math.abs(tracking.target.x-stationary.target.x-dir*.25)<1e-8);
  assert.equal(tracking.target.y,stationary.target.y);
  assert.ok(Math.abs((ball.y-tracking.target.y)*dir-.42)<1e-8);
  assert.ok(tracking.requestedSpeedMps>=stationary.requestedSpeedMps);
  assert.ok(tracking.requestedSpeedMps<=configuration.maxSpeedMps);
  const motion=planNativeOpenCarryMotion({player,ball,velocity,previousCycle:previous,
   carryIntent:{phase:'control',heading:unit,stop:false}});
  assert.notEqual(motion.cycle.turnRecovery,true);
  assert.equal(motion.cycle.strikeReady,false);
  assert.equal(motion.cycle.witnessTick,7);
  for(const changed of [{previous:{...previous,witnessTick:null}},
    {velocity:{x:-dir*2,y:0}},{velocity:{x:dir*.2,y:0}},
    {player:{...player,y:dir*.4}},{player:{...player,x:dir*5.7}}]){
   const input={...args,...changed};
   assert.deepEqual(planExplicitCarryTurnRecovery({...input,trackRollingQuarter:true}),
    planExplicitCarryTurnRecovery(input),'no lead without live rolling-away rear-quarter geometry');
  }
  assert.equal(planExplicitCarryTurnRecovery({...args,trackRollingQuarter:true,player:{...player,x:dir*3}}),null);
  assert.deepEqual(velocity,{x:dir*2,y:0});
 }
});

test('#893 a fast escaping Brake tracks the trailing quarter while establishing clearance',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,unit={x:-dir,y:0};
  const player={team,x:dir*5,y:0,vx:dir*2.08,vy:0,facingRad:dir===1?0:Math.PI};
  const ball={x:dir*5.70,y:0},velocity={x:dir*3.07,y:0};
  const configuration=nativeReferenceCarryKinematics('moderate');
  const previous={phase:'moderate',stage:'acquire',witnessTick:7,brakeRequested:true,
   brakeRecovery:true,turnRecovery:true,turnSide:1,turnBearing:unit};
  const args={player,ball,velocity,unit,configuration,previous};
  const original=planExplicitCarryTurnRecovery(args);
  const tracked=planExplicitCarryTurnRecovery({...args,trackIncomingLane:true});
  assert.ok(dir*(tracked.target.x-player.x)>.25,'maintain forward progress in moving side lane');
  assert.ok(dir*(ball.x-tracked.target.x)>=.30-1e-8,'never aim through the live ball');
  assert.equal(tracked.target.y,original.target.y);
  assert.ok(tracked.requestedSpeedMps>original.requestedSpeedMps);
  assert.ok(tracked.requestedSpeedMps<=configuration.maxSpeedMps);
  const motion=planNativeOpenCarryMotion({player,ball,velocity,previousCycle:previous,
   carryIntent:{phase:'moderate',heading:{x:dir,y:0},stop:true}});
  assert.deepEqual(motion.target,tracked.target);
  assert.equal(motion.cycle.strikeReady,false);
  assert.equal(motion.cycle.brakeRecovery,true);
  assert.equal(motion.cycle.witnessTick,7);
  for(const changed of [{velocity:{x:dir*2,y:0}},{player:{...player,vx:dir*3.2}},
    {player:{...player,x:dir*5.3}},{player:{...player,y:-dir*.48}},
    {velocity:{x:-dir*3.07,y:0}}]){
   const input={...args,...changed};
   assert.deepEqual(planExplicitCarryTurnRecovery({...input,trackIncomingLane:true}),
    planExplicitCarryTurnRecovery(input),'retain existing recovery when not chasing fast separating roll');
  }
  assert.deepEqual(velocity,{x:dir*3.07,y:0});
 }
});

test('#893 a slow incoming Brake must settle transverse momentum before striking',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  const ball={x:dir*5,y:0},velocity={x:dir*.25,y:0};
  const carryIntent={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const previousCycle={phase:'moderate',stage:'acquire',witnessTick:7,
   brakeRequested:true,brakeRecovery:true,turnRecovery:true,turnSide:1,turnBearing:{x:-dir,y:0}};
  const player={team,x:dir*5.42,y:-dir*.13,vx:dir*.23,vy:dir*1.01,
   facingRad:Math.atan2(dir*.13,-dir*.42)};
  const args={player,ball,velocity,carryIntent,previousCycle};
  const fast=planNativeOpenCarryMotion(args);
  assert.equal(fast.cycle.strikeReady,false);
  assert.equal(fast.cycle.brakeRecovery,true);
  assert.equal(fast.cycle.witnessTick,7);
  assert.ok(Math.abs(fast.target.y+dir*.12)<1e-8);
  assert.ok(Math.abs(fast.target.x-dir*5.42)<1e-8);
  const settled=planNativeOpenCarryMotion({...args,player:{...player,vy:dir*.4}});
  assert.equal(settled.cycle.strikeReady,true);
  assert.equal(settled.cycle.witnessTick,7);
  const fastBall=planNativeOpenCarryMotion({...args,velocity:{x:dir*1.5,y:0}});
  assert.equal(fastBall.cycle.strikeReady,true);
  assert.deepEqual(velocity,{x:dir*.25,y:0});
 }
});

test('#893 a slow incoming Brake shoe yields along the live ball ray instead of kicking into it',()=>{
 for(const dir of [-1,1]){
  const facingRad=dir===1?0:Math.PI;
  const previous={x:dir*5,y:0,facingRad};
  const desired={...previous,x:dir*5.055,y:dir*.02};
  const ball={x:dir*5.45,y:0},velocity={x:-dir*.25,y:0};
  const profile={halfLengthM:.105,halfWidthM:.052,roundingM:.02};
  const args={previous,desired,ball,velocity,profile,radiusM:.11,forwardOffsetM:.22,strike:true};
  const ordinary=boundOpenCarryShoeStep(args);
  const receiving=boundOpenCarryShoeStep({...args,brake:true});
  assert.ok(dir*(ordinary.x-previous.x)>0);
  assert.ok(dir*(receiving.x-previous.x)<=-.15/60+1e-8,'cushion by yielding to the incoming roll');
  assert.ok(Math.abs(receiving.y-previous.y)<=.15/60+1e-8);
  const approach=boundOpenCarryShoeStep({...args,brake:true,ball:{x:dir*5.48,y:0}});
  assert.ok(dir*(approach.x-previous.x)>0,'close remaining free space before cushioning');
  assert.ok(dir*(approach.x-previous.x)<=.65/60+1e-8,'bounded relative approach before contact');
  const intermediate=boundOpenCarryShoeStep({...args,brake:true,ball:{x:dir*5.46,y:0}});
  assert.ok(dir*(intermediate.x-previous.x)<dir*(approach.x-previous.x));
  assert.ok(Math.hypot(receiving.x-previous.x,receiving.y-previous.y)<=7/60);
  assert.equal(receiving.facingRad,facingRad);
  for(const changed of [{velocity:{x:dir*.25,y:0}},{velocity:{x:-dir*1.5,y:0}},
    {ball:{x:dir*7,y:0}},{strike:false}]){
   const input={...args,...changed};
   assert.deepEqual(boundOpenCarryShoeStep({...input,brake:true}),boundOpenCarryShoeStep(input));
  }
  assert.deepEqual(velocity,{x:-dir*.25,y:0});
 }
});


test('#893 a close witnessed fast Brake prepares the receiving lane without changing the escaped recovery',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  const player={team,x:dir*5,y:0,vx:dir*4.08,vy:0,facingRad:dir===1?0:Math.PI};
  const ball={x:dir*5.60,y:0},velocity={x:dir*3.42,y:0};
  const carryIntent={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const result=planNativeOpenCarryMotion({player,ball,velocity,carryIntent,witnessTick:7});
  assert.equal(result.cycle.brakeAnticipation,true);
  assert.equal(result.cycle.strikeReady,false);
  assert.ok(Math.abs(result.target.y)>=.47);
  assert.equal(result.cycle.witnessTick,7);
  const escaped=planNativeOpenCarryMotion({player,ball:{x:dir*6.2,y:0},velocity,carryIntent,witnessTick:7});
  assert.notEqual(escaped.cycle.brakeAnticipation,true);
  assert.deepEqual(velocity,{x:dir*3.42,y:0});
 }
});


test('#893 a completed rolling Brake settles the body within receiving reach without another strike',()=>{
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1;
  const player={team,x:dir*5.56,y:0,vx:dir*1.1,vy:0,facingRad:dir===1?Math.PI:0};
  const ball={x:dir*5,y:0},velocity={x:0,y:0};
  const carryIntent={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const previousCycle={phase:'moderate',stage:'strike',witnessTick:7,brakeRequested:true,brakeAnticipation:true};
  const result=planNativeOpenCarryMotion({player,ball,velocity,carryIntent,previousCycle});
  assert.equal(result.cycle.brakeSettling,true);
  assert.equal(result.cycle.strikeReady,false);
  assert.equal(result.cycle.witnessTick,7);
  assert.ok(Math.abs(result.target.x-dir*5.44)<1e-8);
  assert.ok(result.cycle.requestedSpeedMps<=result.configuration.maxSpeedMps);
  const rested=planNativeOpenCarryMotion({player:{...player,x:dir*5.43,vx:0},ball,velocity,carryIntent,previousCycle:result.cycle});
  assert.equal(rested.cycle.strikeReady,false);
  assert.deepEqual(rested.target,{x:dir*5.43,y:0});
  assert.deepEqual(velocity,{x:0,y:0});
 }
});


test('#893 a witnessed Brake uses available closing capacity only after signed side clearance',()=>{
 for(const dir of [-1,1]){
  const unit={x:-dir,y:0},team=dir===1?'home':'away';
  const configuration=nativeReferenceCarryKinematics('moderate');
  const ball={x:dir*5,y:0},velocity={x:dir*2.7,y:0};
  const player={team,x:dir*4.85,y:-dir*.48,vx:dir*3.1,vy:0,facingRad:dir===1?0:Math.PI};
  const previous={phase:'moderate',stage:'acquire',witnessTick:7,turnRecovery:true,turnSide:1,turnBearing:unit,brakeAnticipation:true};
  const args={player,ball,velocity,unit,configuration,previous,trackIncomingLane:true,anticipateBrake:true};
  const intercepted=planExplicitCarryTurnRecovery(args);
  assert.ok(dir*(intercepted.target.x-ball.x)>.42+2.7*.25,'use bounded extra forward lead once clear');
  assert.ok(dir*(intercepted.target.x-ball.x)<=.42+.85+.55+1e-8);
  assert.ok(Math.abs(intercepted.target.y+dir*.48)<1e-8,'keep physical side clearance');
  assert.ok(intercepted.requestedSpeedMps<=configuration.maxSpeedMps);
  const handoff=planExplicitCarryTurnRecovery({...args,player:{...player,x:dir*5.25}});
  assert.ok(Math.abs(handoff.target.x-dir*(5+.42+2.7*.25))<1e-8,'remove extra lead at receiving handoff');
  assert.ok(Math.abs(handoff.target.y+dir*.12)<1e-8);
  assert.deepEqual(velocity,{x:dir*2.7,y:0});
 }
});

test('#893 a witnessed transverse push prepares an ordinary bounded approach without new contact authority',()=>{
 for(const dir of [-1,1])for(const side of [-1,1]){
  const team=dir===1?'home':'away',phase='moderate',configuration=nativeReferenceCarryKinematics(phase);
  const player={team,x:dir*5,y:0,vx:dir*2.4,vy:0,facingRad:dir===1?0:Math.PI};
  const velocity={x:dir*2,y:0},heading={x:0,y:side*dir},requested={phase,heading,stop:false};
  const unit=directionalCarryContactBearing(heading,velocity);
  for(const [stage,gap,sign] of [['roll',.76,-1],['intercept',.76,-1],['intercept',.64,1],['strike',.52,1]]){
   const ball={x:player.x+dir*gap,y:0};
   const cycle={phase,stage,witnessTick:115,strikeReady:stage==='strike',releaseGapM:.72,
    requestedSpeedMps:2.5,target:{x:player.x+dir*.9,y:0}};
   const args={player,ball,velocity,unit,requested,cycle};
   const target=planDirectionalCarryApproachTarget(args);
   assert.ok(target.y*heading.y*sign>0);
   assert.ok(Math.abs(Math.hypot(target.x-player.x,target.y-player.y)-.9)<1e-9);
   assert.ok(Math.abs(target.y)<=.24+1e-9);
   assert.equal(cycle.target.y,0);
   for(const changed of [{cycle:{...cycle,stage:'release'}},{cycle:{...cycle,stage:'acquire'}},
    {cycle:{...cycle,witnessTick:null}},{cycle:{...cycle,rearRecovery:true}},
    {requested:null},{requested:{...requested,stop:true}},
    {requested:{...requested,heading:{x:dir,y:0}}},
    {unit:heading},{ball:{x:player.x+dir*.86,y:0}},
    {ball:{x:player.x+dir*.30,y:0}},{ball:{...ball,y:dir*.23}},
    {velocity:{x:dir*.50,y:0}},
    {cycle:{...cycle,target:{x:player.x-dir*.9,y:0}}}]){
    const sample={...args,...changed};
    assert.equal(planDirectionalCarryApproachTarget(sample),sample.cycle.target);
   }
  }
  const ball={x:dir*5.64,y:0},previousCycle={phase,stage:'intercept',witnessTick:115};
  // A fast crosswise roll is followed from beside it: the waypoint of the
  // cycle is used as it is, without this second lateral shift.
  const fast=planNativeOpenCarryMotion({player,ball,velocity,carryIntent:requested,previousCycle,witnessTick:115});
  assert.equal(fast.cycle.besideRoll,1);
  assert.deepEqual(fast.target,planOpenCarryCycle({phase,configuration,player,ball,velocity,unit,
   previous:previousCycle,witnessTick:115,directed:heading}).target);
  // A slower one keeps the ordinary bounded approach.
  const slow={x:dir*.95,y:0};
  const normal=planOpenCarryCycle({phase,configuration,player,ball,velocity:slow,unit,previous:previousCycle,witnessTick:115});
  const motion=planNativeOpenCarryMotion({player,ball,velocity:slow,carryIntent:requested,previousCycle,witnessTick:115});
  assert.equal(motion.cycle.besideRoll,undefined);
  assert.equal(motion.cycle.stage,normal.stage);
  assert.equal(motion.cycle.strikeReady,normal.strikeReady);
  assert.equal(motion.cycle.witnessTick,normal.witnessTick);
  assert.equal(motion.cycle.requestedSpeedMps,normal.requestedSpeedMps);
  assert.deepEqual(motion.target,motion.cycle.target);
  assert.ok(motion.target.y*heading.y>0);
 }
});

test('#893 a prepared transverse contact aligns at release speed before ordinary release resumes',()=>{
 for(const dir of [-1,1])for(const side of [-1,1]){
  const team=dir===1?'home':'away',phase='control';
  const heading={x:0,y:dir*side},carryIntent={phase,heading,stop:false};
  const rotate=(x,y)=>({x:dir*x,y:dir*side*y});
  // Rounded first-approach and post-contact geometry from the real
  // directional trace, not a synthetic physical contact or impulse.
  const before={team,...rotate(5.064,.679),vx:dir*2.307,vy:dir*side*.873,
   facingRad:Math.atan2(dir*side*.873,dir*2.307)};
  const prior={phase,stage:'strike',strikeReady:true,witnessTick:115};
  const prepared=planNativeOpenCarryMotion({player:before,ball:rotate(5.535,.705),
   velocity:rotate(1.795,.168),carryIntent,previousCycle:prior,witnessTick:115});
  // The measured .53m reach only grazes the ball: the cut waits.
  assert.equal(planNativeOpenCarryMotion({player:before,ball:rotate(5.595,.708),
   velocity:rotate(1.795,.168),carryIntent,previousCycle:prior,witnessTick:115}).cycle.strikeReady,false);
  assert.equal(prepared.cycle.strikeReady,true);
  assert.deepEqual(prepared.cycle.directionalPreparation,heading);
  const player={...before,...rotate(5.103,.693),vx:dir*2.303,vy:dir*side*.845};
  const velocity=rotate(1.782,2.055),ball=rotate(5.625,.711);
  const args={player,ball,velocity,carryIntent,previousCycle:prepared.cycle,witnessTick:193};
  const motion=planNativeOpenCarryMotion(args);
  assert.equal(motion.cycle.stage,'intercept');
  assert.equal(motion.cycle.strikeReady,false);
  assert.equal(motion.cycle.witnessTick,193);
  assert.deepEqual(motion.cycle.directionalReleaseAlignment,heading);
  assert.ok(motion.cycle.requestedSpeedMps<2.2);
  assert.deepEqual(motion.target,motion.cycle.target);
  const normal=planNativeOpenCarryMotion({...args,previousCycle:prior});
  assert.equal(normal.cycle.stage,'intercept');
  assert.equal(normal.cycle.directionalReleaseAlignment,undefined);
  assert.ok(normal.cycle.requestedSpeedMps>motion.cycle.requestedSpeedMps);
  // A measured move into the ordinary release envelope, with the same
  // witness and request, restores release instead of an immediate strike.
  const next={...args,previousCycle:motion.cycle,player:{...player,...rotate(5.140,.716)}};
  const resumed=planNativeOpenCarryMotion(next);
  assert.equal(resumed.cycle.stage,'release');
  assert.equal(resumed.cycle.strikeReady,false);
  assert.equal(resumed.cycle.witnessTick,193);
  assert.equal(resumed.cycle.directionalReleaseAlignment,undefined);
  for(const changed of [{previousCycle:prior},{witnessTick:115},{witnessTick:null},
   {carryIntent:{...carryIntent,stop:true}},
   {carryIntent:{...carryIntent,phase:'moderate'}},
   {carryIntent:{...carryIntent,heading:{x:0,y:-heading.y}}},
   {ball:rotate(7,.711)},{ball:rotate(4.9,.711)},
   {player:{...player,vx:velocity.x,vy:velocity.y}}]){
   const result=planNativeOpenCarryMotion({...args,...changed});
   assert.equal(result.cycle.directionalReleaseAlignment,undefined);
  }
  for(const changed of [{witnessTick:null},{witnessTick:194},
   {carryIntent:{...carryIntent,heading:{x:0,y:-heading.y}}},
   {carryIntent:{...carryIntent,phase:'moderate'}},
   {ball:rotate(7,.711)}]){
   const result=planNativeOpenCarryMotion({...next,...changed});
   assert.equal(result.cycle.directionalReleaseAlignment,undefined);
  }
 }
});

test('#893 a witnessed opposed turn anticipates a departing rear quarter without expanding contact reach',()=>{
 for(const dir of [-1,1])for(const side of [-1,1]){
  const team=dir===1?'home':'away',phase='control',unit={x:-dir,y:0};
  const rotate=(x,y)=>({x:dir*x,y:dir*side*y});
  const player={team,...rotate(7.634,3.029),vx:dir*.859,vy:dir*side*1.645,
   facingRad:Math.atan2(dir*side*1.645,dir*.859)};
  const ball=rotate(7.951,3.695),velocity=rotate(.898,2.176);
  const witnessTick=275,previousCycle={phase,stage:'roll',witnessTick};
  const configuration=nativeReferenceCarryKinematics(phase);
  const args={player,ball,velocity,unit,previousCycle,witnessTick};
  const cycle=planOpenCarryCycle({player,ball,velocity,unit,configuration,phase,
   previous:previousCycle,witnessTick,opposedRecovery:true});
  assert.equal(cycle.rearRecovery,true);
  const target=planWitnessedOpposedRecoveryTarget({...args,cycle});
  assert.ok(dir*(target.x-cycle.target.x)>.17);
  assert.ok(dir*(target.x-cycle.target.x)<=.25);
  assert.equal(target.y,cycle.target.y,'establish the rear lane first');
  // The movement plan uses it for a roll that truly opposes the request.
  const opposed=rotate(1.40,1.92);
  const opposedCycle=planOpenCarryCycle({player,ball,velocity:opposed,unit,configuration,phase,
   previous:previousCycle,witnessTick,opposedRecovery:true});
  const prepared=planNativeOpenCarryMotion({player,ball,velocity:opposed,previousCycle,witnessTick,
   carryIntent:{phase,heading:unit,stop:false}});
  assert.deepEqual(prepared.target,planWitnessedOpposedRecoveryTarget({...args,velocity:opposed,cycle:opposedCycle}));
  assert.equal(prepared.cycle.stage,'acquire');
  assert.equal(prepared.cycle.strikeReady,false);
  assert.equal(prepared.cycle.witnessTick,witnessTick);
  const nextPlayer={...player,...rotate(8.86,4.69)};
  const nextBall=rotate(8.70,5.51),nextVelocity=rotate(.594,1.440);
  const nextCycle=planOpenCarryCycle({player:nextPlayer,ball:nextBall,velocity:nextVelocity,unit,
   configuration,phase,previous:cycle,witnessTick,opposedRecovery:true});
  const next={player:nextPlayer,ball:nextBall,velocity:nextVelocity,unit,cycle:nextCycle,previousCycle:cycle,witnessTick};
  const tracked=planWitnessedOpposedRecoveryTarget(next);
  assert.ok(dir*(tracked.x-nextCycle.target.x)>0);
  assert.ok(dir*side*(tracked.y-nextCycle.target.y)>0);
  assert.ok(dir*side*(tracked.y-nextCycle.target.y)<=.25);
  assert.equal(nextCycle.strikeReady,false);
  for(const changed of [{witnessTick:null},{witnessTick:276},{previousCycle:null},
   {previousCycle:{...cycle,witnessTick:274}},{previousCycle:{...cycle,phase:'moderate'}},
   {cycle:{...nextCycle,rearRecovery:false}},{cycle:{...nextCycle,stage:'strike'}},
   {cycle:{...nextCycle,opposedRecoveryBearing:{x:dir,y:0}}},
   {cycle:{...nextCycle,recoverySide:-nextCycle.recoverySide}},
   {velocity:rotate(.594,-1.440)},{velocity:rotate(-.594,1.440)},
   {ball:rotate(8.70,6.20)},{ball:rotate(8.70,4.80)}]){
   const input={...next,...changed};
   assert.equal(planWitnessedOpposedRecoveryTarget(input),input.cycle.target);
  }
  assert.deepEqual(ball,rotate(7.951,3.695));
  assert.deepEqual(velocity,rotate(.898,2.176));
 }
});

// A refined push keeps its forward part, only reduces the sideways roll, and
// stays inside the impulse budget and the cone the real boot can push in.
function assertLegalRefinement(sample){
 const {impulse,heading,lateral,budget,ballPosition,contactShoe}=sample,j=refineDirectionalCarryPush(sample);
 const forward=v=>v.x*heading.x+v.y*heading.y,across=v=>v.y*heading.x-v.x*heading.y;
 const corrected=-Math.sign(lateral)*across(j)/.43;
 assert.ok(corrected>0&&corrected<=Math.abs(lateral)+1e-9,'reduces the sideways roll without reversing it');
 assert.ok(Math.abs(forward(j)-forward(impulse))<1e-12);
 assert.ok(Math.hypot(j.x,j.y)<=budget+1e-12);
 const rx=ballPosition.x-contactShoe.x,ry=ballPosition.y-contactShoe.y;
 assert.ok(rx*j.x+ry*j.y>.1*Math.hypot(rx,ry)*Math.hypot(j.x,j.y));
 return corrected;
}

test('#893 a legal forward carry touch corrects only feasible residual lateral roll',()=>{
 for(const dir of [-1,1]){
  const heading={x:0,y:dir},impulse=Object.freeze({x:0,y:dir*.680205761633127,z:0});
  const ballPosition={x:dir*5,y:dir*2};
  const base={impulse,heading,ballForward:1.07,lateral:-1.0266785621643066,budget:1.10,ballPosition};
  const shoe=(x,y)=>({x:ballPosition.x-dir*x,y:ballPosition.y-dir*y});
  const full=refineDirectionalCarryPush({...base,contactShoe:shoe(.4855,.8742)});
  assert.ok(Math.abs(full.x+dir*1.0266785621643066*.43)<1e-12);
  assert.equal(full.y,impulse.y);
  assert.ok(Math.hypot(full.x,full.y)<=base.budget);
  assert.ok(Math.abs(1.0266785621643066+dir*full.x/.43)<1e-12);
  const partial=refineDirectionalCarryPush({...base,contactShoe:shoe(.98,.20)});
  assert.ok(partial.x*dir<0&&partial.x*dir>full.x*dir);
  assert.equal(partial.y,impulse.y);
  assert.ok(dir*(.98*partial.x+.20*partial.y)>.1*Math.hypot(.98,.20)*Math.hypot(partial.x,partial.y));
  const limited=refineDirectionalCarryPush({...base,budget:.70,contactShoe:shoe(.4855,.8742)});
  assert.ok(Math.hypot(limited.x,limited.y)<=.70);
  assert.ok(limited.x*dir<0&&limited.x*dir>full.x*dir);
  for(const extra of [{contactShoe:null},{contactShoe:shoe(.98,.01)},{contactShoe:shoe(0,-1)},
   {contactShoe:shoe(.4855,.8742),lateral:-.1},
   {contactShoe:shoe(.4855,.8742),ballForward:-1},{contactShoe:ballPosition}]){
   assert.equal(refineDirectionalCarryPush({...base,...extra}),impulse);
  }
  assert.ok(assertLegalRefinement({...base,contactShoe:shoe(.4855,.8742),ballForward:.5,lateral:-3})<3);
  assert.equal(refineDirectionalCarryPush({...base,impulse:null,contactShoe:shoe(.4855,.8742)}),null);
 }
});

test('#893 refinement follows feasible outgoing bearing rather than incoming angle',()=>{
 // Real V17 tick 281 post-solver velocity and exclusive shoe position,
 // mirrored through pi. The original push is legal, but incoming roll
 // is 47.74 degrees off the command. No change to forward release speed.
 for(const dir of [-1,1]){
  const heading={x:0,y:dir},ballForward=.8305741548538208,lateral=-.9141101837158203;
  const impulse=Object.freeze({x:0,y:dir*.76655849206183,z:0});
  const ballPosition={x:dir*7.576861381530762,y:dir*1.417769193649292};
  const contactShoe={x:dir*7.468784332275391,y:dir*1.1949964761734009};
  const base={impulse,heading,ballForward,lateral,budget:1.10,ballPosition,contactShoe};
  const j=refineDirectionalCarryPush(base);
  assert.ok(Math.abs(j.x-dir*.43*lateral)<1e-12);
  assert.equal(j.y,impulse.y);
  assert.ok(Math.hypot(j.x,j.y)<=base.budget);
  const rx=ballPosition.x-contactShoe.x,ry=ballPosition.y-contactShoe.y;
  assert.ok(rx*j.x+ry*j.y>.1*Math.hypot(rx,ry)*Math.hypot(j.x,j.y));
  assert.ok(Math.hypot(-dir*lateral+j.x/.43,dir*ballForward+j.y/.43)<
   Math.hypot(lateral,ballForward+impulse.y*dir/.43));
  // Crosswise contacts are refined within the same limits.
  for(const sample of [{ballForward:-.07829644531011581,lateral:-1.7636590003967285},
   {ballForward:0},{ballForward:.1,lateral:-3}])assertLegalRefinement({...base,...sample});
  // A true reversal, or a push without a real boot, is not.
  for(const sample of [{ballForward:-.70,lateral:.7973325848579407},{contactShoe:null}]){
   assert.equal(refineDirectionalCarryPush({...base,...sample}),impulse);
  }
  const straight={...base,heading:{x:dir,y:0},impulse:{x:dir*.5259873639975077,y:0,z:0},ballForward:1.7900937795639038,lateral:-.07947011291980743};
  assert.equal(refineDirectionalCarryPush(straight),straight.impulse);
 }
});

test('#893 refinement also turns nearly crosswise initial contacts on both turn sides',()=>{
 // V18 tick195 post-solver velocity and real -90 shoe/ball geometry.
 // The forward push is retained and the same touch starts the turn.
 for(const dir of [-1,1]){
  const heading={x:0,y:-dir},ballForward=.07829644531011581,lateral=1.7636590003967285;
  const impulse=Object.freeze({x:0,y:-dir*.8011568858492975,z:0});
  const ballPosition={x:dir*5.668334007263184,y:dir*(-.31851285696029663)};
  const contactShoe={x:dir*5.445959091186523,y:dir*(-.19612732529640198)};
  const base={impulse,heading,ballForward,lateral,budget:1.10,ballPosition,contactShoe};
  for(const speed of [-.12,-.07829644531011581,0,.07829644531011581,.12]){
   assert.ok(assertLegalRefinement({...base,ballForward:speed})<lateral);
  }
 }
});

test('#893 fast transverse momentum may be reduced gradually only by a legal real-shoe push',()=>{
 for(const dir of [-1,1])for(const side of [-1,1]){
  const heading={x:0,y:dir*side},impulse=Object.freeze({x:0,y:dir*side*.8,z:0});
  const ballPosition={x:dir*5,y:dir*side*2};
  const shoe=(x,y)=>({x:ballPosition.x-dir*x,y:ballPosition.y-dir*side*y});
  const base={impulse,heading,ballForward:.05,budget:1.50,ballPosition,contactShoe:shoe(.10,.24)};
  for(const speed of [0,.1,.25]){
   assert.equal(refineDirectionalCarryPush({...base,lateral:-side*speed}),impulse);
  }
  let previous=0;
  for(const speed of [.8,1.76,3,4,5]){
   const corrected=assertLegalRefinement({...base,lateral:-side*speed});
   assert.ok(corrected>=previous-1e-9,'a faster roll is never corrected less');
   previous=corrected;
  }
  assert.ok(previous<4,'not an instantaneous 90-degree turn');
  for(const extra of [{ballForward:-3},{contactShoe:null},{contactShoe:ballPosition},{contactShoe:shoe(1,.01)}]){
   assert.equal(refineDirectionalCarryPush({...base,lateral:-side*4,...extra}),impulse);
  }
  assert.equal(refineDirectionalCarryPush({...base,lateral:-side*4,impulse:null}),null);
 }
});

test('#893 a witnessed opposed receiving stride uses actual body translation without widening contact',()=>{
 for(const phase of ['control','moderate','sprint'])for(const dir of [-1,1])for(const side of [-1,1]){
  const at=(x,y)=>({x:dir*x,y:dir*side*y});
  const player={...at(0,0),vx:dir*3,vy:dir*side*2.7};
  const cycle={phase,stage:'acquire',witnessTick:268,strikeReady:false};
  const intent={phase,heading:at(-1,0),stop:false},velocity=at(3,2);
  const args={player,cycle,intent,velocity};
  const step=opposedCarryStrideBodyStep(args);
  assert.deepEqual(step,at(3/60,2.7/60));
  assert.ok(Object.isFrozen(step));
  assert.deepEqual(opposedCarryStrideBodyStep({...args,cycle:{...cycle,stage:'strike'}}),step);
  for(const changed of [{intent:null},{intent:{...intent,stop:true}},{cycle:null},
   {cycle:{...cycle,witnessTick:null}},{cycle:{...cycle,witnessTick:0}},
   {cycle:{...cycle,stage:'release'}},{cycle:{...cycle,stage:'intercept'}},
   {velocity:at(-3,2)},{velocity:at(0,3)},{velocity:at(.1,0)},{player:{...player,vx:NaN}}]){
   assert.equal(opposedCarryStrideBodyStep({...args,...changed}),null);
  }
  assert.equal(cycle.strikeReady,false);
 }
});

test('#893 a witnessed fast opposed acquisition tracks a moving receiving lane without new contact authority',()=>{
 for(const phase of ['control','moderate','sprint'])for(const dir of [-1,1])for(const side of [-1,1]){
  const transform=(x,y)=>({x:dir*x,y:dir*side*y});
  const team=dir===1?'home':'away',configuration=nativeReferenceCarryKinematics(phase);
  const player={team,...transform(0,0),vx:dir*3.93,vy:0,facingRad:dir===1?0:Math.PI};
  const ball=transform(.50,.08),velocity=transform(4.0,1.4),unit=transform(-1,0);
  const witnessTick=268,previousCycle={phase,stage:'release',witnessTick};
  const cycle=planOpenCarryCycle({phase,configuration,player,ball,velocity,unit,previous:previousCycle,witnessTick,opposedRecovery:true});
  assert.equal(cycle.stage,'acquire');
  const args={player,ball,velocity,unit,configuration,cycle,previousCycle,witnessTick};
  const recovered=planFastOpposedCarryRecovery(args);
  assert.ok(recovered?.fastOpposedRecovery);
  assert.equal(recovered.strikeReady,false);
  assert.equal(recovered.stage,'acquire');
  assert.equal(recovered.rearRecovery,true);
  assert.ok(recovered.requestedSpeedMps<=configuration.maxSpeedMps);
  assert.ok(dir*recovered.target.x>0,'follow the departing ball');
  assert.ok(dir*side*recovered.target.y<0,'open the receiving-side lane away from the sphere');
  const actual=planNativeOpenCarryMotion({player,ball,velocity,previousCycle,witnessTick,carryIntent:{phase,heading:unit,stop:false}});
  assert.equal(actual.cycle.fastOpposedRecovery,true);
  assert.equal(actual.cycle.witnessTick,witnessTick);
  assert.equal(actual.cycle.strikeReady,false);
  assert.deepEqual(actual.target,recovered.target);
  const extendedBall=transform(.98,.30);
  const extendedCycle={...cycle,target:extendedBall};
  const next=planFastOpposedCarryRecovery({...args,ball:extendedBall,cycle:extendedCycle,previousCycle:{...actual.cycle,witnessTick}});
  assert.ok(next?.fastOpposedRecovery);
  assert.equal(next.turnSide,recovered.turnSide);
  for(const changed of [{previousCycle:null},{witnessTick:269},{cycle:{...cycle,witnessTick:269}},
   {cycle:{...cycle,stage:'strike'}},{velocity:transform(2,0)},{velocity:transform(-4,0)},
   {ball:extendedBall},{ball:transform(1.40,0)},{ball:transform(-.4,.05)}]){
   assert.equal(planFastOpposedCarryRecovery({...args,...changed}),null);
  }
  assert.deepEqual(ball,transform(.50,.08));
 }
});

test('#893 a witnessed opposed push can intercept the departing live roll without expanding strike authority',()=>{
 for(const phase of ['control','moderate','sprint'])for(const angle of [0,.37,Math.PI/2,Math.PI])for(const reflection of [-1,1]){
  const configuration=nativeReferenceCarryKinematics(phase);
  const rot=(x,y)=>({x:x*Math.cos(angle)-reflection*y*Math.sin(angle),y:x*Math.sin(angle)+reflection*y*Math.cos(angle)});
  const heading=rot(1,0),player={...rot(0,0),vx:0,vy:0},ball=rot(.45,.10),velocity=rot(3,0);
  const cycle={phase,stage:'release',strikeReady:false,witnessTick:409,releaseGapM:.72,target:rot(.30,.10)};
  const previousCycle={phase,stage:'strike',strikeReady:true,witnessTick:268,faceBall:true,opposedStrikeHeading:heading};
  const args={player,ball,velocity,configuration,cycle,previousCycle,witnessTick:409,heading};
  const proposal=planOpposedCarryFollowThrough(args);
  assert.ok(proposal);
  assert.deepEqual(proposal.opposedFollowThrough,heading);
  assert.ok(proposal.requestedSpeedMps<=configuration.maxSpeedMps);
  assert.equal(proposal.strikeReady,undefined);
  assert.equal(proposal.witnessTick,undefined);
  assert.ok(planOpposedCarryFollowThrough({...args,previousCycle:{...cycle,opposedFollowThrough:heading}}));
  for(const changed of [{previousCycle:null},{witnessTick:null},{witnessTick:268},
   {previousCycle:{...previousCycle,faceBall:false}},{previousCycle:{...previousCycle,opposedStrikeHeading:rot(-1,0)}},
   {cycle:{...cycle,strikeReady:true}},{cycle:{...cycle,stage:'strike'}},
   {ball:rot(1.20,.10)},{ball:rot(.1,0)},{velocity:rot(-3,0)},
   {player:{...player,vx:velocity.x,vy:velocity.y}},
   {previousCycle:{...cycle,opposedFollowThrough:rot(-1,0)}}]){
   assert.equal(planOpposedCarryFollowThrough({...args,...changed}),null);
  }
  assert.deepEqual(cycle.target,rot(.30,.10));
 }
});

test('#893 a close authenticated opposed release retains its witness until separation calls for interception',()=>{
 for(const phase of ['control','moderate','sprint'])for(const angle of [0,.37,Math.PI/2,Math.PI])for(const reflection of [-1,1]){
  const configuration=nativeReferenceCarryKinematics(phase);
  const rot=(x,y)=>({x:x*Math.cos(angle)-reflection*y*Math.sin(angle),y:x*Math.sin(angle)+reflection*y*Math.cos(angle)});
  const heading=rot(1,0),player={...rot(0,0),vx:0,vy:0},velocity=rot(3,0);
  const cycle={phase,stage:'release',strikeReady:false,witnessTick:409,releaseGapM:.72,target:rot(.30,.10)};
  const previousCycle={phase,stage:'strike',strikeReady:true,witnessTick:268,faceBall:true,opposedStrikeHeading:heading};
  const args={player,ball:rot(.26,.08),velocity,configuration,cycle,previousCycle,witnessTick:409,heading};
  const bearing=opposedCarryFollowThroughBearing(args);
  assert.deepEqual(bearing,heading);
  assert.equal(planOpposedCarryFollowThrough(args),null);
  const next={...args,ball:rot(.45,.10),previousCycle:{...cycle,opposedFollowThrough:bearing}};
  const proposal=planOpposedCarryFollowThrough(next);
  assert.ok(proposal?.opposedFollowThroughActive);
  assert.deepEqual(proposal.opposedFollowThrough,heading);
  for(const changed of [{witnessTick:410,cycle:{...cycle,witnessTick:410}},
   {heading:rot(-1,0)},{cycle:{...cycle,stage:'strike',strikeReady:true}},
   {cycle:{...cycle,phase:phase==='control'?'moderate':'control'}},
   {velocity:rot(-3,0)},{ball:rot(1.20,.10)}]){
   assert.equal(opposedCarryFollowThroughBearing({...next,...changed}),null);
  }
  assert.deepEqual(opposedCarryFollowThroughBearing({...next,player:{...player,vx:velocity.x,vy:velocity.y}}),heading);
  assert.equal(planOpposedCarryFollowThrough({...next,player:{...player,vx:velocity.x,vy:velocity.y}}),null);
 }
});


test('#893 a displaced withdrawal shoe returns via the rear of the rolling sphere',()=>{
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2,.35446]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad),player={x:3,y:2,facingRad};
  const at=(f,l)=>({x:player.x+f*c-l*s,y:player.y+f*s+l*c,facingRad});
  const profile={halfLengthM:.105,halfWidthM:.052,roundingM:.02};
  const radiusM=.11,forwardOffsetM=.22,ahead=.269,ball=at(ahead,0);
  const envelope=radiusM+Math.hypot(profile.halfLengthM,profile.halfWidthM)+profile.roundingM+.035;
  const centre=(f,l)=>at(ahead+f-forwardOffsetM,l);
  const relative=f=>({
   forward:(f.x-ball.x)*c+(f.y-ball.y)*s+forwardOffsetM,
   side:-(f.x-ball.x)*s+(f.y-ball.y)*c});
  const stance={left:at(.03,.085),right:at(-.03,-.085)};
  for(const sign of [-1,1]){
   const wrong=sign===1?'left':'right',other=sign===1?'right':'left';
   const actualFeet={left:centre(-.13,-sign*.34),right:centre(-.13,-sign*.35)};
   const args={player,ball,stance,profile,radiusM,forwardOffsetM,actualFeet,
    cycle:{stage:'strike',strikeReady:true,witnessTick:165},withdrawing:true,
    pushHeading:{x:c*Math.cos(.43)-s*Math.sin(.43),y:s*Math.cos(.43)+c*Math.sin(.43)}};
   const normal=planOpenCarryShoeTargets({...args,pushHeading:null});
   const first=planOpenCarryShoeTargets(args),q=relative(first[wrong]);
   assert.equal(first.selectedFoot,null);
   assert.equal(first.stage,'withdrawal');
   assert.ok(q.forward<=-envelope+1e-9);
   assert.ok(sign*q.side<0,'stay on actual side before reaching rear clearance');
   assert.deepEqual(first[other],normal[other]);
   const second=planOpenCarryShoeTargets({...args,actualFeet:{...actualFeet,[wrong]:centre(-envelope,-sign*.34)}});
   const r=relative(second[wrong]);
   assert.ok(r.forward<=-envelope+1e-9);
   assert.ok(sign*r.side>radiusM+profile.halfWidthM+profile.roundingM);
   assert.equal(second.selectedFoot,null);
   const clearFeet={left:centre(-.13,.34),right:centre(-.13,-.34)};
   const clear={...args,actualFeet:clearFeet};
   assert.deepEqual(planOpenCarryShoeTargets(clear),planOpenCarryShoeTargets({...clear,pushHeading:null}));
   const brake={...args,cycle:{...args.cycle,brakeRequested:true}};
   assert.deepEqual(planOpenCarryShoeTargets(brake),planOpenCarryShoeTargets({...brake,pushHeading:null}));
   const closeFeet={...actualFeet,[wrong]:centre(-.02,-sign*.05)};
   const close={...args,actualFeet:closeFeet};
   assert.deepEqual(planOpenCarryShoeTargets(close),planOpenCarryShoeTargets({...close,pushHeading:null}));
  }
 }
});

// V42: the measured reversal entries have a witnessed sphere already
// separating along its rolling line. Ordinary explicit Brake is untouched.
test('#893 a pending reversal anticipates a separating witnessed roll before reach is lost',()=>{
 for(const phase of ['control','moderate','sprint']){
  const entry={control:[2.169,2.749,.516],moderate:[3.306,4.218,.485],sprint:[4.239,4.776,.665]}[phase];
  for(const dir of [-1,1]){
   const [runner,speed,gap]=entry;
   const player={team:dir===1?'home':'away',x:dir*5,y:0,vx:dir*runner,vy:0,facingRad:dir===1?0:Math.PI};
   const ball={x:dir*(5+gap),y:0},velocity={x:dir*speed,y:0};
   const args={player,ball,velocity,witnessTick:7,pendingReversal:true};
   assert.equal(shouldAnticipateReversalBrake(args),true);
   for(const changed of [{pendingReversal:false},{witnessTick:null},{witnessTick:0},
    {ball:{x:dir*6,y:0}},{ball:{x:dir*4.5,y:0}},{ball:{x:dir*5,y:.6}},
    {velocity:{x:dir*2.5,y:0}},{player:{...player,vx:0}},{player:{...player,vx:dir*speed}},
    {player:{...player,facingRad:NaN}}])assert.equal(shouldAnticipateReversalBrake({...args,...changed}),false);
  }
 }
});
test('#893 a separating pending reversal uses the existing receiving lane, not stationary braking',()=>{
 for(const phase of ['control','moderate','sprint']){
  const [runner,speed,gap]={control:[2.169,2.749,.516],moderate:[3.306,4.218,.485],sprint:[4.239,4.776,.665]}[phase];
  for(const dir of [-1,1]){
   const player={team:dir===1?'home':'away',x:dir*5,y:0,vx:dir*runner,vy:0,facingRad:dir===1?0:Math.PI};
   const ball={x:dir*(5+gap),y:0},velocity={x:dir*speed,y:0};
   const carryIntent={phase,heading:{x:dir,y:0},stop:true};
   const args={player,ball,velocity,carryIntent,witnessTick:7};
   const ordinary=planNativeOpenCarryMotion(args);
   assert.notEqual(ordinary.cycle.brakeAnticipation,true);
   const result=planNativeOpenCarryMotion({...args,pendingReversal:true});
   assert.equal(result.cycle.brakeAnticipation,true);
   assert.equal(result.cycle.strikeReady,false);
   assert.equal(result.cycle.witnessTick,7);
   assert.ok(Math.abs(result.target.y)>=.47);
   assert.ok(dir*(result.target.x-player.x)>0);
   assert.ok(result.cycle.requestedSpeedMps<=result.configuration.maxSpeedMps);
   assert.deepEqual(planNativeOpenCarryMotion({...args,witnessTick:null,pendingReversal:true}),planNativeOpenCarryMotion({...args,witnessTick:null}));
  }
 }
});

test('U-12 explicit overspeed suspends only movement provenance until legal loose reacquisition',()=>{
 for(const team of ['home','away'])for(const angle of [0,Math.PI*.75]){
  const dir=team==='home'?1:-1,heading={x:dir*Math.cos(angle),y:dir*Math.sin(angle)};
  const intent={phase:'sprint',heading,stop:false};
  const player={id:team+'-10',team,role:'outfield',x:0,y:0,vx:heading.x*5.8,vy:heading.y*5.8};
  const ball={x:heading.x*.34,y:heading.y*.34,z:.11};
  const velocityAt=v=>({x:heading.x*v,y:heading.y*v,z:0});
  const canonical={id:player.id,originalCanonicalMover:true,readOnly:true};
  const previousDecision={...canonical,tick:523,kind:'carry-ball',carryIntent:intent,
   carryCycle:{phase:'sprint',stage:'strike',strikeReady:true,witnessTick:311}};
  const args={player,ball,velocity:velocityAt(7.52),control:{kind:'loose'},carryAllowed:true,
   carryIntent:intent,previousDecision,tick:523,movementKind:'approach-ball'};
  let record=nativeLooseCarryContinuation(args);
  assert.deepEqual(record,{...intent,witnessTick:311});
  assert.equal(record.stage,undefined);assert.equal(record.strikeReady,undefined);
  assert.equal(nativeLooseBallCarryIntent({...args,previousCycle:previousDecision.carryCycle}),false);
  assert.equal(nativeLooseCarryContinuation({...args,velocity:velocityAt(7.2)}),null);
  assert.equal(nativeLooseCarryContinuation({...args,player:{...player,vx:heading.x*8,vy:heading.y*8}}),null);
  assert.equal(nativeLooseCarryContinuation({...args,previousDecision:{...previousDecision,carryCycle:{...previousDecision.carryCycle,witnessTick:null}}}),null);
  assert.equal(nativeLooseCarryContinuation({...args,previousDecision:{...previousDecision,carryCycle:{...previousDecision.carryCycle,strikeReady:false}}}),null);
  for(const [i,speed] of [7.4,7.3,7.2,6.1].entries()){
   const tick=524+i,prior={...canonical,tick,kind:'approach-ball',carryLooseContinuation:record};
   const next={...args,tick,previousDecision:prior,velocity:velocityAt(speed)};
   record=nativeLooseCarryContinuation(next);
   assert.equal(record?.witnessTick,311);
   const seed={phase:record.phase,stage:'acquire',witnessTick:record.witnessTick};
   assert.equal(nativeLooseBallCarryIntent({...next,previousCycle:seed}),speed<=7.2);
   assert.equal(nativeLooseBallCarryIntent({...next,previousCycle:null}),false);
   if(speed<=7.2){
    const motion=planNativeOpenCarryMotion({...next,previousCycle:seed});
    assert.equal(motion.cycle.witnessTick,311);
    assert.ok(motion.cycle.requestedSpeedMps<=motion.configuration.maxSpeedMps);
   }
   for(const change of [
    {tick:tick+1},{movementKind:'carry-ball'},{carryAllowed:false},
    {carryIntent:{...intent,stop:true}},{carryIntent:{...intent,phase:'moderate'}},
    {carryIntent:{...intent,heading:{x:-heading.x,y:-heading.y}}},
    {control:{kind:'loose',delivery:{}}},{control:{kind:'loose',keeperHold:{}}},
    {control:{kind:'controlled'}},{ball:{...ball,z:.5}},
    {ball:{...ball,x:heading.x*1.36,y:heading.y*1.36}},{opponent:{x:ball.x,y:ball.y}},
    {previousDecision:{...prior,id:'different'}},{previousDecision:{...prior,readOnly:false}}
   ])assert.equal(nativeLooseCarryContinuation({...next,...change}),null);
  }
 }
});

test('U-13 witnessed directional roll reserves shoe closing headroom without changing ball or contact authority',()=>{
 for(const angle of [0,Math.PI,Math.PI/2,-Math.PI/2,Math.PI*.75]){
  const c=Math.cos(angle),s=Math.sin(angle),at=d=>({x:d*c,y:d*s,facingRad:angle});
  const profile={halfLengthM:.105,halfWidthM:.052,roundingM:.02};
  const previous=at(0),desired=at(.115),ball=at(.22+.25);
  for(const speed of [0,2.5,3.2,5.2,7.2,7.5]){
   const velocity={x:speed*c,y:speed*s};
   const args={previous,desired,ball,velocity,profile,radiusM:.11,forwardOffsetM:.22,strike:true};
   const before=boundOpenCarryShoeStep(args),after=boundOpenCarryShoeStep({...args,directionalRoll:true});
   const along=p=>p.x*c+p.y*s;
   assert.ok(along(after)<=along(before)+1e-9);
   assert.ok(along(after)<=Math.min(.115,(speed+Math.min(2,Math.max(0,NATIVE_WITNESSED_CARRY_SPEED_MPS-speed)/2))/60)+1e-9);
   assert.ok(Math.hypot(after.x,after.y)<=7/60);
   if(speed===5.2)assert.ok(along(after)<along(before)-.005);
   if(speed<=3.2)assert.deepEqual(after,before);
   for(const variant of [{strike:false},{brake:true},{velocity:{x:-velocity.x,y:-velocity.y}},{ball:at(2)}])
    assert.deepEqual(boundOpenCarryShoeStep({...args,...variant,directionalRoll:true}),boundOpenCarryShoeStep({...args,...variant}));
  }
 }
});

test('#893 directional Carry profile matrix preserves shared planner configuration and proposal provenance',()=>{
 // Synthetic research profiles, not player benchmarks. Exercise the
 // existing helpers directly: this is not a native trajectory or a
 // claim that the unlocked LAB already propagates these attributes.
 const profiles=[
  {speed:25,agility:25,dribbling:25,technique:25},
  {speed:90,agility:75,dribbling:25,technique:25},
  {speed:25,agility:75,dribbling:90,technique:90},
  {speed:90,agility:90,dribbling:90,technique:90}
 ];
 for(const playerAttributes of profiles)for(const phase of ['control','moderate','sprint']){
  const configuration=nativeReferenceCarryKinematics(phase,playerAttributes);
  for(const team of ['home','away'])for(const attackPolarity of [-1,1]){
   const dir=(team==='home'?1:-1)*attackPolarity;
   const player={team,x:dir*5,y:0,vx:dir*2,vy:0,facingRad:dir===1?0:Math.PI};
   const ball={x:dir*5.45,y:0,z:.11},velocity={x:dir*1.5,y:0,z:0};
   const before=JSON.stringify({player,ball,velocity,playerAttributes});
   for(const degrees of [-90,-45,45,90,135,180]){
    const a=degrees*Math.PI/180,heading=degrees===180?{x:-dir,y:0}:{x:dir*Math.cos(a),y:dir*Math.sin(a)};
    const carryIntent={phase,heading,stop:false};
    const motion=planNativeOpenCarryMotion({player,ball,velocity,attackPolarity,playerAttributes,carryIntent,witnessTick:7});
    assert.equal(motion.phase,phase);
    assert.deepEqual(motion.configuration,configuration);
    assert.equal(motion.cycle.witnessTick,7);
    assert.ok([motion.target.x,motion.target.y,motion.cycle.requestedSpeedMps].every(Number.isFinite));
    const proposal=planNativeCarryPhaseImpulse({phase,playerAttributes,player,attackingSide:team,attackPolarity,
     ballVelocity:velocity,ballPosition:ball,carryIntent});
    assert.deepEqual(proposal.attributes,playerAttributes);
    assert.ok(Number.isFinite(proposal.controlledTargetSpeedMps));
    if(proposal.impulseNs){
     const {x,y,z}=proposal.impulseNs;
     assert.ok([x,y,z].every(Number.isFinite));
     assert.equal(z,0);
     assert.ok(x*heading.x+y*heading.y>0);
     assert.ok(Math.abs(x*heading.y-y*heading.x)<1e-9);
    }
    assert.equal(JSON.stringify({player,ball,velocity,playerAttributes}),before);
   }
  }
 }
});

test('#893 directional release respects existing witnessed eligibility across calibrated profiles',()=>{
 const profiles=[
  {speed:25,agility:25,dribbling:25,technique:25},
  {speed:90,agility:75,dribbling:25,technique:25},
  {speed:25,agility:75,dribbling:90,technique:90},
  {speed:90,agility:90,dribbling:90,technique:90},
  {speed:50,agility:50,dribbling:50,technique:50}
 ];
 let count=0;
 for(const attrs of profiles)for(const phase of ['control','moderate','sprint'])
  for(const team of ['home','away'])for(const sign of [-1,1])
   for(const lateral of [0,.5,2])for(const forward of [0,4.9,6.8,7.3]){
    const heading={x:sign*Math.SQRT1_2,y:sign*Math.SQRT1_2};
    const ballVelocity={x:heading.x*forward-heading.y*lateral,y:heading.y*forward+heading.x*lateral};
    const player={team,x:0,y:0,vx:heading.x*7.7,vy:heading.y*7.7};
    const ballPosition={x:heading.x*.4,y:heading.y*.4},contactShoe={x:heading.x*.25,y:heading.y*.25};
    const p=planNativeCarryPhaseImpulse({phase,playerAttributes:attrs,player,attackingSide:team,
     ballVelocity,ballPosition,contactShoe,carryIntent:{phase,heading,stop:false}});
    assert.deepEqual(p.attributes,attrs);
    if(!p.impulseNs)continue;
    const cap=Math.min(p.calibratedTargetSpeedMps,NATIVE_WITNESSED_CARRY_SPEED_MPS)*.98;
    assert.ok(Math.hypot(ballVelocity.x+p.impulseNs.x/.43,ballVelocity.y+p.impulseNs.y/.43)<=cap+1e-8);
    count++;
   }
 assert.ok(count>0);
 const attrs=profiles[3],heading={x:1,y:0},player={team:'home',x:0,y:0,vx:7.7,vy:0};
 const args={phase:'sprint',playerAttributes:attrs,player,attackingSide:'home',ballVelocity:{x:4.9,y:0},ballPosition:{x:.4,y:0}};
 const p=planNativeCarryPhaseImpulse({...args,carryIntent:{phase:'sprint',heading,stop:false}});
 assert.ok(p.impulseNs);
 assert.ok(p.calibratedTargetSpeedMps>NATIVE_WITNESSED_CARRY_SPEED_MPS);
 assert.ok(Math.abs(p.controlledTargetSpeedMps-NATIVE_WITNESSED_CARRY_SPEED_MPS*.98)<1e-9);
 const autonomous=planNativeCarryPhaseImpulse(args);
 assert.ok(autonomous.controlledTargetSpeedMps>p.controlledTargetSpeedMps,'unrelated autonomous proposal stays unchanged');
});

test('ME01-F step 1: a loose ball belongs to the clearly nearer runner and is followed without a push',async()=>{
 const {hasNativeLooseBallPrecedence,planNativeLooseBallFollow,NATIVE_LOOSE_BALL_PRECEDENCE_M,NATIVE_LOOSE_BALL_FOLLOW_GAP_M}=await import('../src/solo-carry-phases.mjs');
 for(const team of ['home','away']){
  const dir=team==='home'?1:-1,player={id:team+'-10',team,x:0,y:0,vx:dir*3,vy:0};
  const ball={x:dir*.8,y:0,z:.11},velocity={x:dir*3,y:0,z:0},control={kind:'loose',lastReception:{playerId:player.id,tick:5}};
  const rival=extra=>({x:ball.x+dir*(.8+extra),y:0});
  assert.equal(hasNativeLooseBallPrecedence(player,ball,null),true);
  assert.equal(hasNativeLooseBallPrecedence(player,ball,rival(NATIVE_LOOSE_BALL_PRECEDENCE_M+.01)),true);
  assert.equal(hasNativeLooseBallPrecedence(player,ball,rival(NATIVE_LOOSE_BALL_PRECEDENCE_M-.01)),false);
  assert.equal(hasNativeLooseBallPrecedence(player,ball,rival(0)),false,'a level contest stays contested');
  const base={player,ball,velocity,control,carryAllowed:true};
  const speedOf=plan=>Math.sqrt(2*plan.configuration.brakingMps2*Math.hypot(plan.target.x-player.x,plan.target.y-player.y));
  const chasing=planNativeLooseBallFollow(base);
  assert.ok(chasing&&speedOf(chasing)>3,'a runner behind the ball still closes on it');
  assert.ok((chasing.target.x-player.x)*dir>0&&Object.isFrozen(chasing));
  const near={...ball,x:dir*(NATIVE_LOOSE_BALL_FOLLOW_GAP_M-.1)};
  assert.ok(speedOf(planNativeLooseBallFollow({...base,ball:near}))<3,'a runner already on the ball lets it roll clear');
  for(const rejected of [{carryAllowed:false},{control:{...control,kind:'controlled'}},{control:{...control,delivery:{tick:1}}},
   {control:{...control,keeperHold:{}}},{control:{kind:'loose'}},{control:{...control,lastReception:{playerId:'other',tick:5}}},{player:{...player,role:'goalkeeper'}},{velocity:{x:0,y:0,z:0}},
   {ball:{...ball,x:dir*2}},{opponent:rival(0)}])
   assert.equal(planNativeLooseBallFollow({...base,...rejected}),null,JSON.stringify(rejected));
 }
});

test('ME01-F step 1: a ball resting on the body is given room and other flights are untouched',async()=>{
 const {planNativeBodyDrop,NATIVE_BODY_DROP_CLEARANCE_M}=await import('../src/native-aerial-movement.mjs');
 const player={id:'home-9',team:'home',x:4,y:2,vx:.2,vy:0,facing:0},ball={x:4.2,y:2,z:1.55},velocity={x:.2,y:0,z:0};
 const plan=planNativeBodyDrop(player,ball,velocity);
 assert.ok(Math.abs(Math.hypot(ball.x-plan.target.x,ball.y-plan.target.y)-NATIVE_BODY_DROP_CLEARANCE_M)<1e-9);
 assert.ok(plan.target.x<player.x,'the player gives way behind the ball');
 assert.equal(plan.decisionOnly,true);assert.equal(plan.officialPossession,false);
 assert.ok(planNativeBodyDrop(player,{...ball,x:player.x},velocity),'a centred ball uses the facing direction');
 for(const [p,b,v] of [[player,{...ball,z:.11},velocity],[player,{...ball,z:2.4},velocity],[player,{...ball,x:5},velocity],
  [player,ball,{x:.2,y:0,z:-4}],[player,ball,{x:8,y:0,z:0}],[{...player,role:'goalkeeper'},ball,velocity],[null,ball,velocity]])
  assert.equal(planNativeBodyDrop(p,b,v),null);
});

test('ME01-F step 1: control becomes carrying in the real world, from the air and on the run',{timeout:120000},async()=>{
 const R=(await import('@dimforge/rapier3d-deterministic-compat')).default;await R.init();
 const {createModernSessionFromSelection}=await import('../src/canonical-scenario.mjs');
 for(const selection of ['action:chest-control','action:aerial-foot-control','action:lofted-pass','action:pass-pair:moving'])
  for(const side of ['home','away']){
   const label=selection+' '+side,session=createModernSessionFromSelection(R,selection,{side,variantIndex:0});
   try{
    let resting=0,longestRest=0,pushed=0,longestPush=0,carried=0;
    for(let tick=1;tick<=480;tick++){
     const frame=session.step(),ball=frame.ball.position??frame.ball,velocity=frame.ball.velocity;
     const players=frame.observedMovementPlayers.filter(p=>session.focus.includes(p.id));
     const gap=Math.min(...players.map(p=>Math.hypot(p.x-ball.x,p.y-ball.y)));
     const kind=(frame.nativeControl??frame.collectiveControl)?.kind;
     resting=ball.z>1.2&&gap<.6&&Math.abs(velocity.z)<1?resting+1:0;longestRest=Math.max(longestRest,resting);
     pushed=kind==='loose'&&gap>.35&&gap<.6&&Math.hypot(velocity.x,velocity.y)>4?pushed+1:0;longestPush=Math.max(longestPush,pushed);
     if(frame.action?.action==='carry'||frame.lastAction?.action==='carry')carried++;
    }
    assert.ok(longestRest<60,label+': ball balanced on the body for '+longestRest+' ticks');
    assert.ok(longestPush<60,label+': ball pushed blindly for '+longestPush+' ticks');
    assert.ok(carried>0,label+': control never became a genuine carry');
   }finally{session.dispose?.();}
  }
});

test('#1112 a turning runner does not start a swing the action executor would refuse',()=>{
 for(const side of [-1,1]){
  const phase='control',configuration=nativeReferenceCarryKinematics(phase);
  const args={phase,configuration,player:{x:0,y:0,vx:2,vy:0,facingRad:0},ball:{x:.45,y:0},
   velocity:{x:1.8,y:0},unit:{x:1,y:0},previous:{phase,stage:'strike',witnessTick:100},witnessTick:100};
  const directed={x:0,y:side};
  for(const tick of [101,118,99+DIRECTED_STRIKE_SPACING_TICKS])
   assert.equal(planOpenCarryCycle({...args,directed,tick}).strikeReady,false);
  assert.equal(planOpenCarryCycle({...args,directed,tick:100+DIRECTED_STRIKE_SPACING_TICKS}).strikeReady,true);
  // Ordinary carrying without a requested heading is unchanged.
  assert.deepEqual(planOpenCarryCycle({...args,tick:101}),planOpenCarryCycle(args));
  assert.equal(planOpenCarryCycle({...args,tick:101}).strikeReady,true);
 }
 assert.ok(DIRECTED_STRIKE_SPACING_TICKS>=18);
});

test('#1112 the free boot gives way to a ball rolling onto it, except in front of the body',()=>{
 for(const side of [-1,1]){
  const foot={x:-.22,y:side*.30,facingRad:0},ball={x:0,y:side*.55};
  const args={desired:foot,previous:foot,ball,velocity:{x:0,y:-side*1},radiusM:.11,forwardOffsetM:.22,
   profile:{halfLengthM:.105,halfWidthM:.052,roundingM:.02}};
  const away={x:-1,y:0,vx:0,vy:0};
  const ordinary=boundOpenCarryShoeStep(args),yields=boundOpenCarryShoeStep({...args,body:away});
  assert.deepEqual(ordinary,foot,'without a requested heading the boot stays');
  assert.ok(side*(yields.y-foot.y)<0,'moves off together with the ball');
  assert.ok(Math.hypot(yields.x-foot.x,yields.y-foot.y)<=1/60+1e-9,'never faster than the ball');
  // The ball would reach the trunk: the boot stays in between.
  assert.deepEqual(boundOpenCarryShoeStep({...args,body:{x:0,y:0,vx:0,vy:0}}),foot);
 }
});

test('#1112 a boot left on the far side of the ball steps around it towards the body',()=>{
 for(const side of [-1,1]){
  const previous={x:-.22,y:side*.80,facingRad:0},ball={x:.05,y:side*.55};
  const args={desired:{x:-.22,y:side*.10,facingRad:0},previous,ball,velocity:{x:0,y:0},radiusM:.11,forwardOffsetM:.22,
   profile:{halfLengthM:.105,halfWidthM:.052,roundingM:.02},body:{x:0,y:0,vx:0,vy:0}};
  const step=boundOpenCarryShoeStep(args);
  const gap=f=>Math.hypot(f.x+.22-ball.x,f.y-ball.y);
  assert.ok(gap(step)>=gap(previous)-1e-9,'never through the ball');
  assert.ok(Math.hypot(step.x-previous.x,step.y-previous.y)>=2/60-1e-9,'keeps moving around it');
 }
});

test('#1112 natural straight-run sway does not reduce the carry push, real turn momentum does',()=>{
 const phase='moderate',heading={x:1,y:0};
 const push=vy=>planNativeCarryPhaseImpulse({phase,player:{team:'home',x:0,y:0,vx:3.4,vy},attackingSide:'home',
  ballPosition:{x:.55,y:0},ballVelocity:{x:3,y:0},carryIntent:{phase,heading,stop:false}}).impulseNs.x;
 for(const sway of [-.30,.30])assert.ok(Math.abs(push(sway)-push(0))<1e-9);
 for(const momentum of [-2.5,2.5])assert.ok(push(momentum)<push(0));
});

test('#1112 a runner asked to slow down settles behind the rolling ball instead of losing it',()=>{
 const configuration=nativeReferenceCarryKinematics('control');
 for(const dir of [-1,1]){
  const unit={x:dir,y:0};
  const run=(ahead,runner,forward,side=0)=>slowDownWithBall({configuration,unit,
   player:{x:dir*5,y:0,vx:dir*runner,vy:0},ball:{x:dir*(5+ahead),y:side},velocity:{x:dir*forward,y:0}});
  // Far enough to close in, near enough to ease off, never above catch-up.
  assert.ok(run(.70,4.4,4).maxSpeedMps>4);assert.ok(run(.70,4.4,4).maxSpeedMps<=4.65);
  assert.ok(run(.35,4.4,4).maxSpeedMps<4);assert.ok(run(.35,4.4,4).maxSpeedMps>=configuration.maxSpeedMps);
  // Never an invitation to sprint, and no other running capability changes.
  assert.ok(run(.70,3.2,6).maxSpeedMps<=3.2/.88+1e-12);
  assert.deepEqual({...run(.70,4.4,4),maxSpeedMps:configuration.maxSpeedMps},{...configuration});
  // Already at the new pace, slow, returning, passed or lost ball: plain braking.
  for(const plain of [run(.6,2.9,4),run(.6,4.4,1),run(.6,4.4,-1),run(-.2,4.4,4),run(.9,4.4,4),run(.6,4.4,4,.7)])
   assert.equal(plain,configuration);
 }
});

test('#1112 slowing down with the ball belongs to a requested pace, not to a stop or automatic Carry',()=>{
 const args={player:{team:'home',x:5,y:0,vx:4.4,vy:0},ball:{x:5.65,y:0},velocity:{x:4,y:0},phase:'control'};
 const pace=nativeReferenceCarryKinematics('control'),intent={phase:'control',heading:{x:1,y:0},stop:false};
 assert.ok(planNativeOpenCarryMotion({...args,carryIntent:intent}).configuration.maxSpeedMps>pace.maxSpeedMps);
 assert.deepEqual(planNativeOpenCarryMotion({...args,carryIntent:{...intent,stop:true}}).configuration,pace);
 assert.deepEqual(planNativeOpenCarryMotion(args).configuration,pace);
});

test('ME01-F Control in open space touches sooner and softer than the faster styles, but not near an opponent',()=>{
 for(const dir of [-1,1]){
  const configuration=nativeReferenceCarryKinematics('control'),team=dir===1?'home':'away';
  const cycle=(phase,opposed)=>planOpenCarryCycle({phase,configuration,player:{x:dir*5,y:0,vx:dir*2,vy:0},
   ball:{x:dir*5.65,y:0},velocity:{x:dir*2.2,y:0},unit:{x:dir,y:0},
   previous:{phase,stage:'release',witnessTick:17},witnessTick:17,opposed});
  // The same witnessed gap already ends the release for Control only.
  assert.notEqual(cycle('control',false).stage,'release');
  assert.equal(cycle('moderate',false).stage,'release');
  assert.equal(cycle('control',true).stage,'release');
  const push=opposed=>planNativeCarryPhaseImpulse({phase:'control',player:{team,vx:dir*2,vy:0},attackingSide:team,
   ballVelocity:{x:dir*1.5,y:0},opposed});
  assert.ok(Math.abs(push(false).controlledTargetSpeedMps-(2+CONTROL_CARRY_BALL_LEAD_MPS))<1e-9);
  assert.ok(push(true).controlledTargetSpeedMps>push(false).controlledTargetSpeedMps);
 }
});
