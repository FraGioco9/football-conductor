// #628 solo Carry: evidence-only phase selection at fixed 60Hz.
// No timed script, fake collision, possession, teleport or ball speed clamp.
import {validateSoloCarryAttributes,uniformSoloCarryAttributes,
 calibrateSoloCarryKinematics,calibrateNativeCarryRunning,calibrateSoloCarryTouch} from './solo-carry-attribute-calibration.mjs';
import {attackDirection,goalwardCarryUnit,nativeOpenCarryUnit,nativeCarryPursuitTarget,inNativeGroundShotRange} from './match-directions.mjs';
import {planOpenCarryCycle,SHARED_CARRY_GEOMETRY,CONTROL_CARRY_BALL_LEAD_MPS,NATIVE_WITNESSED_CARRY_SPEED_MPS} from './native-open-carry-cycle.mjs';
import {referenceRunningCapacity,historicalRunningCapacity,REFERENCE_RUNNING_ACCELERATION_TAPER} from './running-capacity.mjs';
export const SOLO_CARRY_PHASES=Object.freeze(['control','moderate','sprint']);
// #893: a requested football movement, never a contact or possession grant.
// World-space heading is a unit vector, independent of the attacked goal.
// null retains the exact original autonomous/archived behavior.
// Resolve the actor using native participant/control evidence, not the LAB name.
export function resolveNativeCarryIntentActor({intent,activeIds,control,players,allowedFundamentals}){
 if(intent===null)return null;
 if(!Array.isArray(activeIds)||!Array.isArray(players)||!Array.isArray(allowedFundamentals)||
    !allowedFundamentals.includes('carry'))throw new TypeError('Canonical Carry requires active permitted participants');
 const id=activeIds.length===1?activeIds[0]:
  intent.stop===true&&control?.kind==='controlled'&&control.officialPossession===false?control.playerId:null;
 if(!id||!activeIds.includes(id)||!players.some(p=>p.id===id&&p.role!=='goalkeeper'))
  throw new TypeError('Canonical Carry requires the current permitted outfield actor');
 return id;
}
export function validateCarryMovementIntent(intent){
 if(intent===null)return null;
 if(!intent||!SOLO_CARRY_PHASES.includes(intent.phase)||
    typeof intent.stop!=='boolean'||![intent.heading?.x,intent.heading?.y].every(Number.isFinite)||
    Math.abs(Math.hypot(intent.heading.x,intent.heading.y)-1)>1e-6)
  throw new TypeError('Carry movement intent requires phase, unit heading and stop flag');
 return Object.freeze({phase:intent.phase,heading:Object.freeze({x:intent.heading.x,y:intent.heading.y}),stop:intent.stop});
}
// A ball rolling mostly across the requested heading is a turn, even when
// it also drifts backwards. Only a roll at least 30 degrees past crosswise
// (backward share above half its speed) is a reversal. Below .12 m/s the
// direction is not meaningful.
function opposesCarryHeading(forward,lateral){
 return forward< -Math.max(.12,.5*Math.hypot(forward,lateral));
}
// A direction command changes the next physical push, not the current
// rolling velocity. Follow the live rolling line only while it is a
// viable approach for the requested push. If the sphere is actually
// rolling against that request, the ordinary Carry cycle must acquire
// the requested rear quarter instead of repeatedly striking its old line.
// Reuse the existing .12 m/s near-rest tolerance; no contact timer.
export function directionalCarryContactBearing(heading,velocity){
 const speed=Math.hypot(velocity.x,velocity.y);
 const forward=velocity.x*heading.x+velocity.y*heading.y;
 const lateral=velocity.y*heading.x-velocity.x*heading.y;
 const opposed=opposesCarryHeading(forward,lateral);
 // Movement and contact proposal consume this same live bearing.
 return speed>.12&&!opposed&&(forward<=0||Math.abs(lateral)>.25)?
  Object.freeze({x:velocity.x/speed,y:velocity.y/speed}):heading;
}
// An exact reversal of the command uses the existing Brake without a
// timed dwell. Wait for observed joint rest in the existing reach envelope.
export function resolveDirectionalCarryRequest({requested,previous=null,pending=null,player,ball,velocity}={}){
 if(!requested||requested.stop)return Object.freeze({intent:requested,pending:null});
 const u=requested.heading;
 const same=(a,b)=>a&&b&&a.x*b.x+a.y*b.y>=1-1e-6;
 const opposite=(a,b)=>a&&b&&a.x*b.x+a.y*b.y<=-1+1e-6;
 const settled=Math.hypot(player.vx,player.vy)<=.12&&Math.hypot(velocity.x,velocity.y)<=.12&&
  Math.hypot(ball.x-player.x,ball.y-player.y)<=.85;
 let reversal=pending&&same(pending.to,u)?pending:null;
 if(!reversal&&!settled&&!same(previous?.heading,u)){
  let from=previous?.heading;
  if(!from){
   const speed=Math.hypot(velocity.x,velocity.y);
   if(speed>.12)from={x:velocity.x/speed,y:velocity.y/speed};
   else{
    const running=Math.hypot(player.vx,player.vy);
    if(running>.12)from={x:player.vx/running,y:player.vy/running};
   }
  }
  if(opposite(from,u))reversal=Object.freeze({from:Object.freeze({...from}),to:u});
 }
 if(!reversal||settled)return Object.freeze({intent:requested,pending:null});
 return Object.freeze({intent:validateCarryMovementIntent({phase:requested.phase,heading:reversal.from,stop:true}),pending:reversal});
}
const profiles=Object.freeze({
 control:Object.freeze({
  label:'Control',...historicalRunningCapacity('slow'),
  ballTargetOffsetM:-0.14,shoeFrequencyBaseHz:1.25,
  shoeFrequencySpeedHz:0.08,shoeForwardStrokeM:0.075
 }),
 moderate:Object.freeze({
  label:'Moderate',maxSpeedMps:4.0,accelerationMps2:6,brakingMps2:9,
  ballTargetOffsetM:-0.10,shoeFrequencyBaseHz:1.35,
  shoeFrequencySpeedHz:0.35,shoeForwardStrokeM:0.075
 }),
 sprint:Object.freeze({
  label:'Sprint',maxSpeedMps:4.5,accelerationMps2:8,brakingMps2:11,
  ballTargetOffsetM:-0.07,shoeFrequencyBaseHz:1.17,
  shoeFrequencySpeedHz:0.24,shoeForwardStrokeM:0.055
 })
});
export function soloCarryPhaseConfiguration(phase){
 if(!SOLO_CARRY_PHASES.includes(phase))
  throw new TypeError('Unknown solo Carry physical phase');
 return profiles[phase];
}
export function advanceSoloCarryPhase({previousPhase='control',tick,
 playerSpeedMps,ballSpeedMps,ballGapM,lockedPhase=null,playerAttributes=null,directionalAttributes=false,historicalKinematics=false,historicalFixedCarry=false,previousCycle=null}={}){
 if(typeof historicalKinematics!=='boolean'||typeof historicalFixedCarry!=='boolean'||!SOLO_CARRY_PHASES.includes(previousPhase)||
    (lockedPhase!==null&&!SOLO_CARRY_PHASES.includes(lockedPhase))||
    typeof directionalAttributes!=='boolean'||
    (directionalAttributes&&(lockedPhase!==null||playerAttributes===null||historicalKinematics||historicalFixedCarry))||
    (lockedPhase===null&&playerAttributes!==null&&!directionalAttributes)||
    !Number.isSafeInteger(tick)||tick<1||
    ![playerSpeedMps,ballSpeedMps,ballGapM].every(n=>
     typeof n==='number'&&Number.isFinite(n)&&n>=0))
  throw new TypeError('Solo Carry phase requires original nonnegative 60Hz speed/gap');
 // Locked research constrains the available pace; automatic movement shares
 // the same observed transition policy as continuing collective carry.
 const phase=lockedPhase??selectNativeOpenCarryPhase({previousPhase,playerSpeedMps,ballSpeedMps,ballGapM,previousCycle:historicalKinematics?null:previousCycle});
 const attributeInputs=lockedPhase===null&&!directionalAttributes?null:
  playerAttributes===null?uniformSoloCarryAttributes(50):
   validateSoloCarryAttributes(playerAttributes);
 const calibrated=historicalKinematics&&attributeInputs===null?profiles[phase]:nativeReferenceCarryKinematics(phase,attributeInputs??uniformSoloCarryAttributes(50),{historicalFixedCarry:historicalKinematics||historicalFixedCarry});
 return Object.freeze({
  tick,phase,previousPhase,changed:phase!==previousPhase,
  ...(lockedPhase!==null?{lockedPhase}:{}),
  playerSpeedMps,ballSpeedMps,ballGapM,...calibrated,
  ...(attributeInputs!==null?{carryPlayerAttributes:attributeInputs}:{}),
  originalCanonicalPlayer:true,originalRapierBall:true,
  nativeShoeEventCreated:false,ballImpulseCreated:false,
  officialPossession:false
 });
}

// The accepted reference pace profiles define intent, not a LAB identity.
const CARRY_TOUCH_PROFILES=Object.freeze({
 control:Object.freeze({targetSpeedMps:2.6,maxImpulseNs:1.10,
  spacingTicks:48}),
 moderate:Object.freeze({targetSpeedMps:3.55,maxImpulseNs:1.50,
  spacingTicks:32}),
 sprint:Object.freeze({targetSpeedMps:5.8,maxImpulseNs:2.55,
  spacingTicks:82})
});

export function selectNativeOpenCarryPhase({playerSpeedMps,ballSpeedMps,ballGapM,previousPhase=null,previousCycle=null}={}){
 if(![playerSpeedMps,ballSpeedMps,ballGapM].every(n=>Number.isFinite(n)&&n>=0)||
    previousPhase!==null&&!SOLO_CARRY_PHASES.includes(previousPhase))throw new TypeError('Observed carry phase geometry required');
 // A witnessed close rolling ball need not first reach the old, style-
 // specific gap to permit the runner to choose a faster running intent.
 // This avoids a feedback loop: the slower style itself limits the speed
 // and separation required to select the faster style. Keep unwitnessed
 // acquisition and archived research on their original geometry gates.
 const continuing=previousPhase!==null&&previousCycle?.phase===previousPhase&&
  Number.isSafeInteger(previousCycle.witnessTick)&&previousCycle.witnessTick>0&&
  ['release','roll','intercept','strike'].includes(previousCycle.stage)&&ballGapM<=1.35;
 // Use the existing moderate drop floor as the common close-ball safety
 // guard for witnessed promotions; no target separation or timed switch.
 const closeRolling=continuing&&ballGapM>=0.31;
 const sprint=playerSpeedMps>=2.58&&ballSpeedMps>=2.20&&(ballGapM>=0.46||closeRolling);
 const moderate=playerSpeedMps>=1.45&&ballSpeedMps>=0.90&&(ballGapM>=0.40||closeRolling);
 // A newly selected carry may already be at speed; only consecutive
 // same-actor carry decisions inherit the preceding phase.
 if(previousPhase===null)return sprint?'sprint':moderate?'moderate':'control';
 // Within the same witnessed rolling episode, a momentarily close
 // ball at the strike/release boundary is not a reduction in running
 // pace. Retain the previous phase only while both live speeds remain
 // above the existing hysteresis floors and the ball remains reachable.

 if(continuing&&previousPhase==='sprint'&&playerSpeedMps>=2.45&&ballSpeedMps>=1.75)return 'sprint';
 if(continuing&&previousPhase==='moderate'&&playerSpeedMps>=1&&ballSpeedMps>=.55&&!sprint)return 'moderate';
 if(previousPhase==='control')return moderate?'moderate':'control';
 if(previousPhase==='moderate')return playerSpeedMps<1.0||ballSpeedMps<0.55||ballGapM<0.31?'control':sprint?'sprint':'moderate';
 return playerSpeedMps<2.45||ballSpeedMps<1.75||ballGapM<0.38?'moderate':'sprint';
}
// The previous phase is evidence, not a persistent entitlement to carry.
export function previousNativeCarryPhase(decisions,actorId,tick){
 const d=decisions?.find(d=>d.id===actorId&&d.tick===tick&&d.kind==='carry-ball');
 return SOLO_CARRY_PHASES.includes(d?.carryPhase)?d.carryPhase:null;
}
// Pure physical proposal. Caller must authenticate the exclusive contact;
// this helper neither applies an impulse nor certifies a shoe event.
// Current shared reference: a real strike should roll ahead of the runner.
// Archived fixed-pace A/B experiments explicitly keep their original inputs.
const SHARED_ROLLING_TOUCH_PROFILES=Object.freeze({
 control:Object.freeze({targetSpeedMps:3.35,maxImpulseNs:1.10,spacingTicks:48}),
 moderate:Object.freeze({targetSpeedMps:4.65,maxImpulseNs:1.50,spacingTicks:32}),
 sprint:Object.freeze({targetSpeedMps:7.20,maxImpulseNs:2.55,spacingTicks:82})
});
// A Control touch only rolls the ball just ahead of the runner; the other
// styles may use everything their impulse budget allows. With an opponent
// near the ball the carrier needs that whole budget to play it past them: a
// short touch there leaves both players standing over a dead ball.
// A lower limit on a real push, never extra force or a clamp on the live ball.
const carryBallLeadMps=(phase,available,opposed)=>phase==='control'&&!opposed?Math.min(available,CONTROL_CARRY_BALL_LEAD_MPS):available;
// A live open-space touch must remain recoverable with the runner's actual
// acceleration, not only the boot's impulse budget. Assume the released ball
// does NOT slow down; integrate relative gap until the runner reaches its
// speed under the shared acceleration taper. This is a conservative proposal,
// not an imposed ball velocity or guarantee of control. Preserve the existing
// 1.15m control envelope and reserve 0.10m for discrete/contact uncertainty.
// In a turn the runner also has momentum across the push. It must be braked
// while accelerating, so both share one catch-up time, and the drift moves
// the runner relative to the measured ball position.
export function recoverableCarryReleaseSpeed({configuration,runnerForwardMps,ballGapM,runnerAcrossMps=0,ballAcrossM=0}={}){
 if(![configuration?.maxSpeedMps,configuration?.accelerationMps2,runnerForwardMps,ballGapM,runnerAcrossMps,ballAcrossM].every(Number.isFinite)||
    configuration.maxSpeedMps<=0||configuration.accelerationMps2<=0||runnerForwardMps<0||ballGapM<0||Math.abs(ballAcrossM)>ballGapM+1e-9||
    runnerAcrossMps!==0&&!(configuration.brakingMps2>0))
  throw new TypeError('Actual carry release geometry and running capacity required');
 const runner=Math.min(configuration.maxSpeedMps,runnerForwardMps),envelope=1.15-.10;
 const brakeS=runnerAcrossMps===0?0:Math.abs(runnerAcrossMps)/configuration.brakingMps2;
 // Without sideways momentum the whole gap counts along the push.
 const share=runnerAcrossMps===0?0:Math.min(1,Math.abs(runnerAcrossMps)/Math.max(.25,Math.hypot(runner,runnerAcrossMps)));
 const across0=share*ballAcrossM,forward0=Math.sqrt(Math.max(0,ballGapM**2-across0**2));
 let lo=runner,hi=configuration.maxSpeedMps;
 // Lower-bound acceleration throughout the catch-up interval using its
 // value at the trial final speed. The relative displacement is at most
 // deltaV²/(2*aMin), without relying on unobserved ball deceleration.
 for(let i=0;i<32;i++){
  const mid=(lo+hi)/2,delta=mid-runner;
  const a=configuration.accelerationMps2*(1-REFERENCE_RUNNING_ACCELERATION_TAPER*mid/configuration.maxSpeedMps);
  const half=delta/a/2+brakeS,drift=brakeS/2;
  if(Math.hypot(forward0+delta*half,across0-runnerAcrossMps*drift)<=envelope)lo=mid;else hi=mid;
 }
 return lo;
}
// Sideways sway of an ordinary straight run (m/s): not turn momentum.
const NATURAL_SWAY_MPS=.35;
// Refine an already legal push so it also cancels as much of the old-line
// roll as this contact allows. A fast crosswise ball may need more than one
// touch. Actual shoe geometry constrains the proposal, never authorizes
// contact. Preserve forward impulse, reduce lateral roll and stay within
// the existing budget and separating cone. A true reversal is left alone.
export function refineDirectionalCarryPush({impulse,heading,ballForward,lateral,budget,ballPosition,contactShoe}={}){
 if(!impulse||![heading?.x,heading?.y,ballForward,lateral,budget,ballPosition?.x,ballPosition?.y,
  contactShoe?.x,contactShoe?.y].every(Number.isFinite)||Math.abs(lateral)<=.25)return impulse;
 if(opposesCarryHeading(ballForward,lateral))return impulse;
 const rx=ballPosition.x-contactShoe.x,ry=ballPosition.y-contactShoe.y,gap=Math.hypot(rx,ry);
 const legal=j=>{
  const m=Math.hypot(j.x,j.y);
  return gap>1e-8&&m>=.025&&m<=budget&&rx*j.x+ry*j.y>.1*gap*m;
 };
 if(!legal(impulse))return impulse;
 const candidate=f=>({x:impulse.x+heading.y*lateral*.43*f,
  y:impulse.y-heading.x*lateral*.43*f,z:0});
 // The impulse disk and separating cone are convex; start at the
 // legal original push and find the largest feasible correction.
 if(legal(candidate(1)))return Object.freeze(candidate(1));
 let lo=0,hi=1;
 for(let i=0;i<32;i++){
  const mid=(lo+hi)/2;
  if(legal(candidate(mid)))lo=mid;else hi=mid;
 }
 return lo>1e-8?Object.freeze(candidate(lo)):impulse;
}
export function planNativeCarryPhaseImpulse({phase,playerAttributes=uniformSoloCarryAttributes(50),player,attackingSide,ballVelocity,ballPosition=null,attackPolarity=1,nativeFixedSprintLongStride=false,historicalFixedCarry=false,compactCarry=false,unit=null,carryIntent=null,contactShoe=null,opposed=false}={}){
 if(!Object.hasOwn(CARRY_TOUCH_PROFILES,phase)||player?.team!==attackingSide||
    ![player.vx,player.vy,ballVelocity?.x,ballVelocity?.y].every(Number.isFinite)||
    typeof compactCarry!=='boolean'||typeof historicalFixedCarry!=='boolean'||typeof nativeFixedSprintLongStride!=='boolean'||nativeFixedSprintLongStride&&phase!=='sprint')throw new TypeError('Live carry phase state required');
 const shortTouch=historicalFixedCarry||compactCarry;
 const requested=validateCarryMovementIntent(carryIntent);
 if(requested&&(shortTouch||nativeFixedSprintLongStride||requested.phase!==phase))
  throw new TypeError('Explicit Carry intent requires the matching current rolling phase');
 const profile=shortTouch?CARRY_TOUCH_PROFILES[phase]:SHARED_ROLLING_TOUCH_PROFILES[phase];
 const attrs=validateSoloCarryAttributes(playerAttributes),config=calibrateSoloCarryTouch(profile,attrs);
 const forward=attackDirection(attackingSide,attackPolarity);
 const heading=requested?.heading??(shortTouch||unit===null?{x:forward,y:0}:unit);
 if(![heading.x,heading.y].every(Number.isFinite)||Math.abs(Math.hypot(heading.x,heading.y)-1)>1e-6||(!requested&&heading.x*forward<=0))throw new TypeError('Forward unit carry bearing required');
 const playerForward=Math.max(0,heading.x*player.vx+heading.y*player.vy),ballForward=heading.x*ballVelocity.x+heading.y*ballVelocity.y;
 const lateral=-heading.y*ballVelocity.x+heading.x*ballVelocity.y;
 const massKg=.43;
 let controlledTarget,impulseNs;
 if(requested?.stop){
  // A stop intent proposes only removal of existing horizontal momentum.
  // The actual executor must independently verify a suitable exclusive shoe
  // START and contact direction. A rear shoe cannot pull the ball backwards.
  // Never reverse the observed velocity or exceed the current touch budget.
  controlledTarget=0;
  const speed=Math.hypot(ballVelocity.x,ballVelocity.y);
  const reachable=ballPosition!==null&&
   [player.x,player.y,ballPosition.x,ballPosition.y].every(Number.isFinite)&&
   Math.hypot(ballPosition.x-player.x,ballPosition.y-player.y)<=.85;
  const scale=reachable&&speed>.12?Math.min(massKg,config.maxImpulseNs/speed):0;
  impulseNs=scale>0?Object.freeze({x:-ballVelocity.x*scale,y:-ballVelocity.y*scale,z:0}):null;
 }else if(requested){
  // Preserve the ordinary bounded forward push. A measured shoe may
  // support a bounded lateral refinement; no forced outgoing bearing.
  // A calibrated target may exceed the existing witnessed open-carry
  // eligibility ceiling. Bound the proposed directional release by both,
  // keeping the reference-50 margin and the real momentum law.
  // This is not a clamp on the live ball or a new contact entitlement.
  const budget=config.maxImpulseNs,planarCap=Math.min(config.targetSpeedMps,NATIVE_WITNESSED_CARRY_SPEED_MPS)*.98;
  const ceiling=Math.sqrt(Math.max(0,planarCap**2-lateral**2));
  const across=heading.x*player.vy-heading.y*player.vx;
  const reachable=ballPosition===null?Infinity:recoverableCarryReleaseSpeed({
   configuration:nativeReferenceCarryKinematics(phase,attrs),runnerForwardMps:playerForward,
   runnerAcrossMps:Math.sign(across)*Math.max(0,Math.abs(across)-NATURAL_SWAY_MPS),
   ballAcrossM:ballPosition===null?0:heading.x*(ballPosition.y-player.y)-heading.y*(ballPosition.x-player.x),
   ballGapM:Math.hypot(ballPosition.x-player.x,ballPosition.y-player.y)});
  controlledTarget=Math.min(ceiling,playerForward+carryBallLeadMps(phase,budget/massKg,opposed),reachable);
  const delta=controlledTarget-ballForward;
  const reversing=ballForward<-.12&&Math.abs(lateral)<=1e-6;
  const amount=!reversing&&Math.abs(lateral)<=planarCap&&delta>.12?
   Math.min(budget,massKg*delta):0;
  impulseNs=amount>0?Object.freeze({x:heading.x*amount,y:heading.y*amount,z:0}):null;
  impulseNs=refineDirectionalCarryPush({impulse:impulseNs,heading,ballForward,lateral,budget,ballPosition,contactShoe});
 }else if(shortTouch){
  // Preserve the explicit historical and compact comparison.
  const lead=phase==='sprint'?(nativeFixedSprintLongStride?1.40:1.05):phase==='moderate'?0.85:0.48;
  controlledTarget=Math.min(config.targetSpeedMps,Math.max(.8,playerForward+lead));
  const delta=controlledTarget-ballForward;
  impulseNs=delta<=.12?null:Object.freeze({x:forward*Math.min(config.maxImpulseNs,massKg*delta),y:0,z:0});
 }else{
  // One live touch law for all styles. The selected impulse budget is
  // converted to a possible velocity increment using the same ball mass.
  // The runner's actual velocity supplies the moving reference, and the
  // existing speed ceiling is a safety bound, not a demanded speed.
  // No launch fraction, per-style lead, timed cadence or special spin.
  const budget=config.maxImpulseNs;
  const correcting=Math.abs(lateral)>.25||Math.abs(heading.y)>1e-8;
  const planarCap=config.targetSpeedMps*.98;
  const ceiling=correcting?planarCap:Math.sqrt(Math.max(0,planarCap**2-lateral**2));
  const reachable=ballPosition===null?Infinity:recoverableCarryReleaseSpeed({
   configuration:nativeReferenceCarryKinematics(phase,attrs),runnerForwardMps:playerForward,
   ballGapM:Math.hypot(ballPosition.x-player.x,ballPosition.y-player.y)});
  controlledTarget=Math.min(ceiling,playerForward+carryBallLeadMps(phase,budget/massKg,opposed),reachable);
  const delta=controlledTarget-ballForward;
  const dx=heading.x*delta+(correcting?heading.y*lateral:0);
  const dy=heading.y*delta-(correcting?heading.x*lateral:0);
  const norm=Math.hypot(dx,dy);
  const scale=norm>.12&&(correcting||delta>.12)?Math.min(massKg,budget/norm):0;
  impulseNs=scale>0?Object.freeze({x:dx*scale,y:dy*scale,z:0}):null;
 }
 return Object.freeze({phase,attributes:attrs,nativeFixedSprintLongStride,playerForwardSpeedMps:playerForward,
  observedPreImpulseBallForwardMps:ballForward,calibratedTargetSpeedMps:config.targetSpeedMps,
  controlledTargetSpeedMps:controlledTarget,impulseNs});
}

// Archived U-06e diagnostic helper (not used by current Carry physics).
// Provisional effective upper-foot rolling push, not a measured contact
// point. Native START and a real applied linear impulse remain mandatory
// at the executor. A bounded angular impulse represents a finite lever
// arm (at most 0.68 of the radius), never a velocity setter or grass override.
export function planNativeSprintRollingTorque({proposal,impulseNs,position,velocity,angularVelocity,principalInertia,ballRadiusM}={}){
 const blend=proposal?.rollingSprintPushBlend;
 if(proposal?.phase!=='sprint'||!Number.isFinite(blend)||blend<=0||blend>1||
    ![impulseNs?.x,impulseNs?.y,impulseNs?.z,position?.z,velocity?.x,velocity?.z,angularVelocity?.y,principalInertia?.y,ballRadiusM].every(Number.isFinite)||
    ballRadiusM<=0||principalInertia.y<=0||position.z<ballRadiusM-.02||position.z>ballRadiusM+.02||Math.abs(velocity.z)>.25||
    impulseNs.y!==0||impulseNs.z!==0||impulseNs.x===0)return null;
 const direction=Math.sign(impulseNs.x);
 if(direction*velocity.x<=0)return null;
 const slipRadS=Math.max(0,direction*(velocity.x/ballRadiusM-angularVelocity.y));
 const magnitude=Math.min(principalInertia.y*slipRadS,.68*ballRadiusM*Math.abs(impulseNs.x)*blend);
 if(magnitude<=1e-9)return null;
 return Object.freeze({source:'native-sprint-rolling-push-candidate',torqueImpulseNms:Object.freeze({x:0,y:direction*magnitude,z:0}),preTorqueForwardSlipMps:slipRadS*ballRadiusM,effectiveLeverArmM:magnitude/Math.abs(impulseNs.x)});
}

export function nativeReferenceCarryKinematics(phase,playerAttributes=uniformSoloCarryAttributes(50),{historicalFixedCarry=false}={}){
 if(typeof historicalFixedCarry!=='boolean'||!SOLO_CARRY_PHASES.includes(phase))throw new TypeError('Unknown native Carry phase');
 const capacity=historicalFixedCarry?historicalRunningCapacity:referenceRunningCapacity;
 const intensity=phase==='control'?'slow':phase;
 const override={...capacity(intensity),ballTargetOffsetM:phase==='moderate'?-0.30:phase==='sprint'?-0.62:profiles.control.ballTargetOffsetM};
 const tuned=Object.freeze({...profiles[phase],...override});
 const running=historicalFixedCarry?calibrateSoloCarryKinematics(tuned,playerAttributes):calibrateNativeCarryRunning(tuned,playerAttributes);
 return Object.freeze({...tuned,...running});
}
// Common conservative pressure boundary, candidate pending physical QA.
export const NATIVE_OPEN_CARRY_GAP_M=6;
export function hasNativeOpenCarrySpace(ball,opponent=null){
 if(![ball?.x,ball?.y].every(Number.isFinite)||opponent!==null&&![opponent.x,opponent.y].every(Number.isFinite))
  throw new TypeError('Live carry space geometry required');
 return opponent===null||Math.hypot(opponent.x-ball.x,opponent.y-ball.y)>NATIVE_OPEN_CARRY_GAP_M;
}
// The player who has just controlled the ball may keep it while the nearest
// opponent is at least one body separation further from it. With a smaller margin the ball is
// genuinely contested and ordinary pursuit applies to both players.
// Right after a control the player may already step into the low bounces.
const AFTER_CONTROL_MAX_HEIGHT_M=.45,AFTER_CONTROL_MAX_VERTICAL_MPS=2.5,AFTER_CONTROL_MIN_ROLL_MPS=.3;
// Movement eligibility only: open-space pace and impulses keep the 6 m rule.
export const NATIVE_LOOSE_BALL_PRECEDENCE_M=.90;
// True only for the player whose real reception or aerial control is the latest one on a ball
// that is now free. A proposal condition, never possession.
export const isNativeAfterControl=(player,control)=>typeof player?.id==='string'&&control?.kind==='loose'&&!control.delivery&&control.lastReception?.playerId===player.id;
// The early push on a low bounce is allowed once; afterwards the ball is only
// followed until the ordinary ground carry can start.
export const isNativeFirstPushOpen=(player,control)=>isNativeAfterControl(player,control)&&control.lastReception.pushed!==true;
export function hasNativeLooseBallPrecedence(player,ball,opponent=null){
 return hasNativeOpenCarrySpace(ball,opponent)||
  Math.hypot(opponent.x-ball.x,opponent.y-ball.y)-Math.hypot(player.x-ball.x,player.y-ball.y)>=NATIVE_LOOSE_BALL_PRECEDENCE_M;
}
// Both movement and contact policy use the same live, active participants.
// Sorting a copy preserves canonical actor ordering and deterministic ties.
export function nearestNativeCarryOpponent(player,ball,activePlayers){
 return activePlayers.filter(p=>p.team!==player.team).sort((a,b)=>
  Math.hypot(a.x-ball.x,a.y-ball.y)-Math.hypot(b.x-ball.x,b.y-ball.y)||a.id.localeCompare(b.id))[0]??null;
}
// A carry phase is a movement intent, not permission to override recovery,
// an already selected physical intervention, a delivery or a restart.
// Share the loose-ground-ball safety and priority gates between actual
// Carry acquisition and a movement-only recovery approach.
function nativeGroundCarryApproachGeometry({player,ball,velocity,opponent=null,control,attackPolarity=1,carryAllowed=false,shotAllowed=false,afterControl=false,hasObjective=false}){
 if(!carryAllowed||control?.kind!=='loose'||control.delivery||control.keeperHold||
    player?.role==='goalkeeper'||!['home','away'].includes(player?.team)||
    ![player?.x,player?.y,ball?.x,ball?.y,ball?.z,velocity?.x,velocity?.y,velocity?.z].every(Number.isFinite)||
    ball.z<.095||ball.z>(afterControl?AFTER_CONTROL_MAX_HEIGHT_M:.23)||
    Math.abs(velocity.z)>(afterControl?AFTER_CONTROL_MAX_VERTICAL_MPS:.8)||
    !(afterControl||hasObjective?hasNativeLooseBallPrecedence(player,ball,opponent):hasNativeOpenCarrySpace(ball,opponent)))return false;
 // Do not replace the ordinary loose-ball approach in the shared shot
 // envelope when shooting is permitted. Contact-time lane ranking still
 // decides whether a shot, pass or carry is actually appropriate.
 // A player with an objective still has to get a boot to the ball first:
 // the ordinary full-speed chase only pushes it along with the body.
 if(shotAllowed&&!hasObjective&&inNativeGroundShotRange(ball,player.team,attackPolarity))return false;
 return true;
}
function nativeGroundCarryApproachEligible(args){
 return nativeGroundCarryApproachGeometry(args)&&Math.hypot(args.velocity.x,args.velocity.y)<=(args.continuing?NATIVE_WITNESSED_CARRY_SPEED_MPS:4.5);
}
// Carry may temporarily be ineligible while a real separating ball
// exceeds the existing witnessed speed limit. Keep only the earlier
// movement witness across consecutive ordinary approaches; never emit
// a Carry cycle, strike readiness, a fresh witness or possession here.
// The caller must enforce ordinary movement priority on every step.
export function nativeLooseCarryContinuation({player,ball,velocity,opponent=null,control,attackPolarity=1,
 carryAllowed=false,shotAllowed=false,carryIntent=null,previousDecision=null,tick,movementKind}={}){
 const request=validateCarryMovementIntent(carryIntent);
 if(!request||request.stop||movementKind!=='approach-ball'||!Number.isSafeInteger(tick)||
  previousDecision?.tick!==tick||previousDecision.id!==player?.id||
  previousDecision.originalCanonicalMover!==true||previousDecision.readOnly!==true||
  !nativeGroundCarryApproachGeometry({player,ball,velocity,opponent,control,attackPolarity,carryAllowed,shotAllowed})||
  ![player.vx,player.vy].every(Number.isFinite))return null;
 const speed=Math.hypot(velocity.x,velocity.y),dx=ball.x-player.x,dy=ball.y-player.y;
 if(Math.hypot(dx,dy)>1.35||velocity.x*request.heading.x+velocity.y*request.heading.y<=0)return null;
 const prior=previousDecision.kind==='carry-ball'?previousDecision.carryIntent:
  previousDecision.kind==='approach-ball'?previousDecision.carryLooseContinuation:null;
 if(prior?.stop!==false||prior.phase!==request.phase||
  ![prior.heading?.x,prior.heading?.y].every(Number.isFinite)||
  prior.heading.x*request.heading.x+prior.heading.y*request.heading.y<1-1e-6)return null;
 const cycle=previousDecision.carryCycle;
 const witnessTick=previousDecision.kind==='carry-ball'?cycle?.witnessTick:prior.witnessTick;
 if(!Number.isSafeInteger(witnessTick)||witnessTick<=0||witnessTick>tick)return null;
 if(previousDecision.kind==='carry-ball'&&
  (cycle.phase!==request.phase||cycle.stage!=='strike'||cycle.strikeReady!==true||speed<=NATIVE_WITNESSED_CARRY_SPEED_MPS||
   dx*(velocity.x-player.vx)+dy*(velocity.y-player.vy)<=0))return null;
 // Only overspeed may keep the suspended record. At a legal speed the
 // caller may seed an ordinary fresh acquisition from this old witness.
 return Object.freeze({phase:request.phase,heading:request.heading,stop:false,witnessTick});
}
// Deliberate acquisition of a reachable loose ground ball is a carry
// movement intent, not an awarded possession or permission to kick.
// Use the same live open-space geometry for every participant count.
export function nativeLooseBallCarryIntent({player,ball,velocity,opponent=null,control,attackPolarity=1,carryAllowed=false,shotAllowed=false,previousCycle=null,carryIntent=null,hasObjective=false}={}){
 const requested=validateCarryMovementIntent(carryIntent);
 const afterControl=requested===null&&isNativeFirstPushOpen(player,control);
 // A previously witnessed open-space cycle may need to recover a rolling
 // ball after control is temporarily loose. This authorizes movement only.
 const continuing=hasObjective||Number.isSafeInteger(previousCycle?.witnessTick)&&
  (['release','roll','intercept','strike'].includes(previousCycle.stage)||
   !!requested&&previousCycle.stage==='acquire');
 if(!nativeGroundCarryApproachEligible({player,ball,velocity,opponent,control,attackPolarity,carryAllowed,shotAllowed,continuing,afterControl,hasObjective}))return false;
 const dir=attackDirection(player.team,attackPolarity),ahead=(ball.x-player.x)*dir,lateral=ball.y-player.y;
 const gap=Math.hypot(ahead,lateral);
 // Explicit stop/turn may legitimately put the sphere beside or behind
 // the original goalward line. Keep the existing bounded loose-ball
 // approach envelope, not the legacy goalward-only alignment predicate.
 // This is movement eligibility only: the cycle and native shoe executor
 // still decide the real strike. Outside reach, ordinary pursuit wins.
 if(requested)return gap<=(continuing?1.35:.90);
 // A slow ball alongside or underneath the runner is a recovery
 // problem, not a reason to run through it. Keep the open carry
 // controller in charge of reacquisition when there is no shot priority.
 // An unwitnessed ordinary approach may enter the rear-quarter
 // recovery only when virtually on top of a slow ball. Wider recovery
 // requires the previous authenticated rolling cycle or a real reception or aerial control
 // just made by this same player.
 const slow=Math.hypot(velocity.x,velocity.y)<=2.5;
 const inFront=ahead>=.15&&Math.abs(lateral)<=.40&&velocity.x*dir>=-.20;
 // After a control the ball often drops on the wrong side of the player.
 // Both regions share one boundary: a reachable slow ball is either in
 // front (acquire) or not (go round it), never neither.
 if(afterControl&&!inFront&&gap<=.85&&slow)return true;
 const recover=(continuing&&gap<=.85||!shotAllowed&&gap<=.30)&&ahead<.12&&slow;
 return recover||inFront&&gap<=(continuing?1.35:.90);
}
// A failed Brake may leave the ball beyond acquisition reach. Keep the
// ordinary approach duty (no carry cycle, contact or ownership grant),
// but prepare the same incoming-side recovery as the reachable Brake.
// First approach with lateral clearance; only then pass the ball.
// The canonical mover applies the requested limits; no added reach.
export function planExplicitCarryLooseApproach({player,ball,velocity,opponent=null,control,attackPolarity=1,carryAllowed=false,shotAllowed=false,carryIntent=null,playerAttributes=undefined}={}){
 const requested=validateCarryMovementIntent(carryIntent);
 if(!requested?.stop||!nativeGroundCarryApproachEligible({player,ball,velocity,opponent,control,attackPolarity,carryAllowed,shotAllowed}))return null;
 const dx=ball.x-player.x,dy=ball.y-player.y;
 const gap=Math.hypot(dx,dy);
 if(gap<=.90)return null;
 const speed=Math.hypot(velocity.x,velocity.y);
 // The reachable Brake uses the opposite of live ball velocity. Use
 // that bearing here too; reversing the reference at acquisition would
 // send the actor back into a detour from the opposite side.
 const unit=speed>.12?{x:-velocity.x/speed,y:-velocity.y/speed}:requested.heading;
 const ahead=dx*unit.x+dy*unit.y,lateral=-dx*unit.y+dy*unit.x;
 const side=Math.abs(lateral)>.035?-Math.sign(lateral):1;
 // Far behind the sphere, approach no closer than the trailing lane
 // margin until the lateral clearance is established. This permits
 // forward progress without pointing through the ball.
 const along=ahead<.12&&-side*lateral<.35?Math.min(-ahead,.75):-.42;
 const offset=ahead<.34?side*.48:0;
 const target=nativeCarryPursuitTarget({target:{x:ball.x+unit.x*along-unit.y*offset,
  y:ball.y+unit.y*along+unit.x*offset},player,ball,unit,team:player.team,polarity:attackPolarity});
 return Object.freeze({target,configuration:nativeReferenceCarryKinematics(requested.phase,playerAttributes)});
}
// A ball travelling away from the player who has just controlled it is followed
// until ordinary acquisition is legal. The ordinary approach aims beyond the
// ball, so without this bound a runner arriving after an aerial control keeps
// a body or boot against it and drives it above every carry speed limit.
// This is only a relative stopping-distance bound on the runner: no ball
// impulse, contact, possession or carry cycle is proposed here.
export const NATIVE_LOOSE_BALL_FOLLOW_GAP_M=.59;
export function planNativeLooseBallFollow({player,ball,velocity,opponent=null,control,attackPolarity=1,
 carryAllowed=false,shotAllowed=false,playerAttributes=undefined}={}){
 if(!carryAllowed||!isNativeAfterControl(player,control)||control.keeperHold||player?.role==='goalkeeper'||
  ![player?.x,player?.y,ball?.x,ball?.y,ball?.z,velocity?.x,velocity?.y].every(Number.isFinite)||
  !hasNativeLooseBallPrecedence(player,ball,opponent)||
  shotAllowed&&inNativeGroundShotRange(ball,player.team,attackPolarity))return null;
 const dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy);
 if(gap<=.05||gap>1.35)return null;
 const unit={x:dx/gap,y:dy/gap},away=velocity.x*unit.x+velocity.y*unit.y;
 if(away<=.35)return null;
 // Ordinary acquisition only opens on a ball in front. One rolling slowly
 // to the side would be escorted for ever, even over a line: go and get it.
 if((dx*attackDirection(player.team,attackPolarity)<.15||Math.abs(dy)>.40)&&
  ball.z<=.23&&Math.abs(velocity.z??0)<=.8&&Math.hypot(velocity.x,velocity.y)<=4.5)return null;
 // A ball escaping faster than the runner cannot be run into: chase it at
 // the ordinary full pace instead of the gentler following one.
 if(gap>NATIVE_LOOSE_BALL_FOLLOW_GAP_M&&away-(player.vx*unit.x+player.vy*unit.y)>.5)return null;
 const configuration=nativeReferenceCarryKinematics('sprint',playerAttributes);
 const speed=Math.min(configuration.maxSpeedMps,gap>=NATIVE_LOOSE_BALL_FOLLOW_GAP_M?
  away+Math.sqrt(2*configuration.brakingMps2*(gap-NATIVE_LOOSE_BALL_FOLLOW_GAP_M)):
  Math.max(0,away-(NATIVE_LOOSE_BALL_FOLLOW_GAP_M-gap)*3));
 const distance=speed**2/(2*configuration.brakingMps2);
 return Object.freeze({target:Object.freeze({x:player.x+unit.x*distance,y:player.y+unit.y*distance}),configuration});
}
export function nativeCarryMotionHasPriority({movementKind,restartPlacement=null,recoveryLocked=false,balance=null,slide=null,shoulder=null,deliveryPlan=null}={}){
 return movementKind==='carry-ball'&&!restartPlacement&&!recoveryLocked&&!balance&&!slide&&!shoulder&&!deliveryPlan;
}
// #893: when the requested line crosses the sphere, take a bounded
// rear-quarter waypoint rather than treating a reverse kick as a turn.
// Only movement intent: the ordinary 60Hz mover, collision handling and
// shoe bridge still own displacement, orientation and contact.
export function planExplicitCarryTurnRecovery({player,ball,velocity,unit,configuration,previous=null,trackRollingQuarter=false,trackIncomingLane=false,anticipateBrake=false}={}){
 const dx=ball.x-player.x,dy=ball.y-player.y;
 const gap=Math.hypot(dx,dy),ahead=dx*unit.x+dy*unit.y,lateral=-dx*unit.y+dy*unit.x;
 const continuing=previous?.turnRecovery===true||previous?.turnContactHandoff===true;
 // Match the existing witnessed loose-ball movement envelope. Without
 // an authenticated rolling episode, retain the previous outer bound.
 const witnessed=Number.isSafeInteger(previous?.witnessTick)&&previous.witnessTick>0;
 if(gap>(witnessed?1.35:1.15)||(!continuing&&ahead>=.12&&Math.abs(lateral)<=.26))return null;
 const slowIncomingLane=trackIncomingLane&&Math.hypot(velocity.x,velocity.y)<1;
 const runnerLateral=Math.abs(-player.vx*unit.y+player.vy*unit.x);
 if(continuing&&ahead>=.34&&Math.abs(lateral)<=.20&&
    !(slowIncomingLane&&runnerLateral>.65))return null;
 // Side is relative to the requested heading, so rotating all the
 // geometry by pi produces the exact mirrored recovery. Keep the chosen
 // side until the rear approach is reached, instead of oscillating.
 const sameBearing=!previous?.turnBearing||
  previous.turnBearing.x*unit.x+previous.turnBearing.y*unit.y>=.95;
 const side=continuing&&sameBearing&&[1,-1].includes(previous.turnSide)?previous.turnSide:
  Math.abs(lateral)>.035?-Math.sign(lateral):1;
 const radius=.48;
 let along,offset;
 if(ahead<.12&&-side*lateral<.35){
  // First establish clearance on the chosen side. Once that lane is
  // reached, advance along it even if the ball is still outside
  // immediate reach: holding the lateral waypoint would strand the
  // runner at an unchanged position. Signed clearance also prevents
  // moving through the ball from the wrong side of a retained lane.
  along=-ahead;offset=side*radius;
  // A controlled stop must prepare the receiving side while the ball
  // is still moving, not first stop the runner and then chase it. Follow
  // a short prediction of the trailing quarter of the rolling sphere
  // while establishing lateral clearance. The offset is measured in
  // the live ball frame; canonical acceleration, braking, turn rate and
  // the existing contact-side gate remain unchanged. No timed movement.
  const rollAway=-(velocity.x*unit.x+velocity.y*unit.y);
  const runnerAlong=-(player.vx*unit.x+player.vy*unit.y);
  if(anticipateBrake&&trackIncomingLane&&ahead<-.30&&rollAway>1&&runnerAlong>0){
   const closing=Math.max(0,runnerAlong-rollAway);
   const rearMargin=Math.max(.30,Math.min(.48,.30+closing**2/(2*configuration.brakingMps2)));
   const lead=Math.min(.85,rollAway*.25);
   along=rearMargin-lead;
  }else if(trackIncomingLane&&ahead<-.48&&rollAway>2.5&&rollAway>runnerAlong){
   const relativeLead=Math.min(.12,(rollAway-runnerAlong)*.20);
   along=Math.min(-ahead,Math.max(.30,.42-relativeLead));
  }
 }else if(ahead<.34){
  along=-.42;offset=side*radius;
  // Once lateral clearance is established, intercept the moving ball's
  // receiving quarter rather than following a waypoint at its speed.
  // The prediction is the same bounded horizon as the trailing stage.
  // Keep the side lane until the runner is actually ahead of the ball.
  if(anticipateBrake&&trackIncomingLane){
   const rollAway=Math.max(0,-(velocity.x*unit.x+velocity.y*unit.y));
   // With actual signed lateral clearance established, use the runner's
   // available closing capacity instead of merely matching ball speed.
   // Taper the extra intercept lead as the body enters the receiving
   // quarter so it can brake before contact rather than overshoot it.
   // Keep the original short lead before clearance and at handoff.
   const cleared=Math.max(0,Math.min(1,(-side*lateral-.35)/.10));
   const remaining=Math.max(0,Math.min(1,(.22-ahead)/.34));
   const headroom=Math.max(0,configuration.maxSpeedMps-rollAway);
   const extraLead=Math.min(.55,headroom*.30)*cleared*remaining;
   along-=Math.min(.85,rollAway*.25)+extraLead;
   if(ahead>=.22&&-side*lateral>=.20)offset=side*.12;
  }
 }else{
  along=-.42;offset=0;
  if(anticipateBrake&&trackIncomingLane){
   const rollAway=Math.max(0,-(velocity.x*unit.x+velocity.y*unit.y));
   along-=Math.min(.85,rollAway*.25);
   offset=side*.12;
  }
  // A slow incoming sphere needs a settled receiving boot, not a
  // sideways lunge. Brake lateral momentum at the inner quarter
  // before making the final physical approach; keep the same rear
  // margin and never widen the strike envelope.
  if(slowIncomingLane)offset=side*.12;
  // Once safely behind the sphere, track its live transverse roll
  // instead of repeatedly braking toward a point it has already left.
  // Limit prediction to the existing .20s projection horizon, a .25m
  // lead and the remaining lateral error. Stay at the rear quarter;
  // neither the contact envelope nor readiness is expanded.
  const transverse=-velocity.x*unit.y+velocity.y*unit.x;
  if(trackRollingQuarter&&witnessed&&-side*lateral>.35&&
     -side*transverse>.55){
   offset=-side*Math.min(.25,Math.abs(transverse)*.20,Math.abs(lateral)-.20);
  }
 }
 const target=Object.freeze({x:ball.x+unit.x*along-unit.y*offset,
  y:ball.y+unit.y*along+unit.x*offset});
 const distance=Math.hypot(target.x-player.x,target.y-player.y);
 return Object.freeze({target,turnSide:side,turnRecovery:true,turnBearing:Object.freeze({x:unit.x,y:unit.y}),
  requestedSpeedMps:Math.min(configuration.maxSpeedMps,
   Math.sqrt(2*configuration.brakingMps2*distance))});
}
// A fast opposed roll is a moving receiving-lane problem, not a chase
// toward the present ball centre. Only an already witnessed opposed
// acquisition may request this movement. No new strike or witness.
export function planFastOpposedCarryRecovery({player,ball,velocity,unit,configuration,cycle,previousCycle,witnessTick}={}){
 const speed=Math.hypot(velocity.x,velocity.y),forward=velocity.x*unit.x+velocity.y*unit.y;
 const priorWitness=previousCycle?.witnessTick;
 if(speed<=2.5||forward>=-Math.max(.12,.12*speed)||cycle.stage!=='acquire'||
  !Number.isSafeInteger(priorWitness)||priorWitness<=0||cycle.witnessTick!==priorWitness||
  witnessTick!=null&&witnessTick!==priorWitness)return null;
 const dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy);
 const ahead=dx*unit.x+dy*unit.y,lateral=-dx*unit.y+dy*unit.x;
 const continuing=previousCycle.fastOpposedRecovery===true&&
  previousCycle.turnBearing?.x*unit.x+previousCycle.turnBearing?.y*unit.y>=1-1e-6;
 if(gap>(continuing?1.35:.85)||gap<=1e-8||
  ahead>=.34&&Math.abs(lateral)<=.20||!continuing&&ahead>=.12)return null;
 const transverse=-velocity.x*unit.y+velocity.y*unit.x;
 const side=continuing&&[1,-1].includes(previousCycle.turnSide)?previousCycle.turnSide:
  Math.abs(lateral)>.035?-Math.sign(lateral):Math.abs(transverse)>.035?-Math.sign(transverse):1;
 const lane=planExplicitCarryTurnRecovery({player,ball,velocity,unit,configuration,
  previous:{witnessTick:priorWitness,turnRecovery:true,turnBearing:unit,turnSide:side}});
 if(!lane)return null;
 const braking=configuration.brakingMps2;
 const rx=lane.target.x-player.x,ry=lane.target.y-player.y,remaining=Math.hypot(rx,ry);
 const relativeSpeed=Math.sqrt(2*braking*remaining);
 let vx=remaining>1e-8?rx/remaining*relativeSpeed:0,vy=remaining>1e-8?ry/remaining*relativeSpeed:0;
 // Bound closing motion relative to the ball by the existing rear margin.
 const nx=dx/gap,ny=dy/gap,closing=vx*nx+vy*ny;
 const safeClosing=Math.sqrt(2*braking*Math.max(0,gap-.30));
 if(closing>safeClosing){vx-=nx*(closing-safeClosing);vy-=ny*(closing-safeClosing);}
 vx+=velocity.x;vy+=velocity.y;
 const desired=Math.hypot(vx,vy),bounded=Math.min(configuration.maxSpeedMps,desired);
 const distance=bounded**2/(2*braking);
 const moving={x:player.x+(desired>1e-8?vx/desired*distance:0),
  y:player.y+(desired>1e-8?vy/desired*distance:0)};
 // Continuous blend over the existing .55m/s separation scale.
 const w=Math.min(1,(speed-2.5)/.55);
 const target=Object.freeze({x:cycle.target.x+(moving.x-cycle.target.x)*w,
  y:cycle.target.y+(moving.y-cycle.target.y)*w});
 return Object.freeze({...lane,target,fastOpposedRecovery:true,stage:'acquire',
  strikeReady:false,rearRecovery:true,recoverySide:side,opposedRecoveryBearing:Object.freeze({...unit}),
  requestedSpeedMps:Math.min(configuration.maxSpeedMps,Math.sqrt(2*braking*Math.hypot(target.x-player.x,target.y-player.y)))});
}

// Prepare a transverse push using only the ordinary witnessed rolling
// approach. Rotate the existing waypoint around the runner (same stopping
// distance); make space on the incoming side, then close toward the ball.
// No new stage, timer, reach, strike permission, impulse or velocity write.
export function planDirectionalCarryApproachTarget({player,ball,velocity,unit,requested,cycle}){
 const target=cycle.target;
 if(!requested||requested.stop||unit===requested.heading||
  !Number.isSafeInteger(cycle.witnessTick)||cycle.witnessTick<=0||cycle.rearRecovery||
  !['roll','intercept','strike'].includes(cycle.stage))return target;
 const along=unit.x*requested.heading.x+unit.y*requested.heading.y;
 const across=-unit.y*requested.heading.x+unit.x*requested.heading.y;
 if(along>=Math.SQRT1_2||along<-.12||Math.abs(across)<Math.SQRT1_2)return target;
 const dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy);
 const lateral=-dx*unit.y+dy*unit.x;
 if(gap<.34||gap>.85||dx*unit.x+dy*unit.y<.34||Math.abs(lateral)>.22||
  velocity.x*unit.x+velocity.y*unit.y<=.55)return target;
 const tx=target.x-player.x,ty=target.y-player.y,distance=Math.hypot(tx,ty);
 if(distance<=1e-8||tx*unit.x+ty*unit.y<=0)return target;
 // Keep the normal release entirely unchanged. While rolling or still
 // outside the normal release gap, open the approaching quarter by 8cm.
 // Within that gap turn the waypoint toward the requested push by 24cm
 // (the existing lateral strike tolerance); preserve the target radius.
 const shift=(cycle.stage==='roll'||cycle.stage==='intercept'&&gap>cycle.releaseGapM?-.08:.24)*Math.sign(across)*
  // The cycle already runs beside a ball crossing the requested heading.
  (1-(cycle.besideRoll??0));
 const side=Math.max(-distance*.9,Math.min(distance*.9,-tx*unit.y+ty*unit.x+shift));
 const forward=Math.sqrt(Math.max(0,distance**2-side**2));
 return Object.freeze({x:player.x+unit.x*forward-unit.y*side,y:player.y+unit.y*forward+unit.x*side});
}

// Follow the moving rear quarter during an already witnessed opposed
// approach. Predict only a short bounded translation of the existing
// waypoint; maintain the rear lane relative to the predicted sphere.
// This is movement intent, not strike readiness or a contact witness.
export function planWitnessedOpposedRecoveryTarget({player,ball,velocity,unit,cycle,previousCycle,witnessTick}){
 const target=cycle.target;
 if(!cycle.rearRecovery||cycle.stage!=='acquire'||!cycle.opposedRecoveryBearing||
  cycle.opposedRecoveryBearing.x*unit.x+cycle.opposedRecoveryBearing.y*unit.y<1-1e-6||
  !Number.isSafeInteger(witnessTick)||witnessTick<=0||cycle.witnessTick!==witnessTick||
  previousCycle?.witnessTick!==witnessTick||previousCycle.phase!==cycle.phase)return target;
 const dx=ball.x-player.x,dy=ball.y-player.y,ahead=dx*unit.x+dy*unit.y;
 const lateral=-dx*unit.y+dy*unit.x,transverse=-velocity.x*unit.y+velocity.y*unit.x;
 const forward=velocity.x*unit.x+velocity.y*unit.y;
 // Track a departing transverse roll only on the already selected side.
 // Preserve ordinary pursuit on escape, near alignment or a changed lane.
 if(Math.hypot(dx,dy)>1.35||Math.abs(lateral)<=.20||
  lateral*transverse<=0||Math.sign(lateral)===cycle.recoverySide||
  forward>=-Math.max(.12,.12*Math.hypot(velocity.x,velocity.y)))return target;
 const rearLead=Math.min(.25,-forward*.20);
 const sideLead=ahead>=-.30?Math.sign(lateral)*Math.min(.25,Math.abs(transverse)*.20,Math.abs(lateral)-.20):0;
 return Object.freeze({x:target.x-unit.x*rearLead-unit.y*sideLead,
  y:target.y-unit.y*rearLead+unit.x*sideLead});
}

// After a witnessed opposed push, intercept the actual rolling line
// if separation would consume the normal release envelope. This only
// changes a non-strike movement waypoint; physical contact remains
// exclusively owned by the native shoe bridge and action executor.
// A real opposed touch can initially be too close for the movement
// correction. Retain its bearing independently from activation, for
// the same witness only. Stop on a new strike, changed heading/pace,
// non-forward roll or escape from the existing control envelope.
export function opposedCarryFollowThroughBearing({player,ball,velocity,cycle,previousCycle,witnessTick,heading}={}){
 const same=b=>b&&b.x*heading.x+b.y*heading.y>=1-1e-6;
 const fresh=Number.isSafeInteger(witnessTick)&&witnessTick>0&&witnessTick!==previousCycle?.witnessTick;
 const continuing=Number.isSafeInteger(witnessTick)&&witnessTick>0&&witnessTick===previousCycle?.witnessTick&&same(previousCycle?.opposedFollowThrough);
 if(!previousCycle||previousCycle.phase!==cycle.phase||cycle.witnessTick!==witnessTick||
  !(fresh&&previousCycle.stage==='strike'&&previousCycle.strikeReady&&previousCycle.faceBall&&same(previousCycle.opposedStrikeHeading)||continuing)||
  cycle.strikeReady||!['release','roll','intercept','acquire'].includes(cycle.stage))return null;
 const speed=Math.hypot(velocity.x,velocity.y),gap=Math.hypot(ball.x-player.x,ball.y-player.y);
 if(speed<=.55||velocity.x*heading.x+velocity.y*heading.y<=.12||gap>1.15)return null;
 return Object.freeze({...heading});
}
export function planOpposedCarryFollowThrough({player,ball,velocity,configuration,cycle,previousCycle,witnessTick,heading}={}){
 const bearing=opposedCarryFollowThroughBearing({player,ball,velocity,cycle,previousCycle,witnessTick,heading});
 if(!bearing)return null;
 const speed=Math.hypot(velocity.x,velocity.y),dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy);
 if(gap<.30)return null;
 const ux=velocity.x/speed,uy=velocity.y/speed,nx=dx/gap,ny=dy/gap;
 if(dx*ux+dy*uy<=.12)return null;
 const separation=(velocity.x-player.vx)*nx+(velocity.y-player.vy)*ny;
 const projected=gap+Math.max(0,separation)*.20;
 if(separation<=.12||projected<=cycle.releaseGapM)return null;
 const braking=configuration.brakingMps2;
 // Predict the existing rear margin in the live rolling frame. Encode
 // a speed proposal as stopping distance for the ordinary free mover.
 const tx=dx+ux*(speed*.20-.30),ty=dy+uy*(speed*.20-.30),length=Math.hypot(tx,ty);
 if(length<=1e-8)return null;
 const pace=Math.min(configuration.maxSpeedMps,speed+Math.sqrt(2*braking*Math.max(0,gap-cycle.releaseGapM)));
 let vx=tx/length*pace,vy=ty/length*pace;
 const limit=velocity.x*nx+velocity.y*ny+Math.sqrt(2*braking*Math.max(0,gap-.30));
 const excess=Math.max(0,vx*nx+vy*ny-limit);
 vx-=nx*excess;vy-=ny*excess;
 const desired=Math.hypot(vx,vy),bounded=Math.min(configuration.maxSpeedMps,desired);
 if(desired<=1e-8)return null;
 const distance=bounded**2/(2*braking),weight=Math.min(1,(projected-cycle.releaseGapM)/(.85-cycle.releaseGapM));
 const target=Object.freeze({x:cycle.target.x+(player.x+vx/desired*distance-cycle.target.x)*weight,
  y:cycle.target.y+(player.y+vy/desired*distance-cycle.target.y)*weight});
 return Object.freeze({target,opposedFollowThrough:bearing,opposedFollowThroughActive:true,
  requestedSpeedMps:Math.min(configuration.maxSpeedMps,Math.sqrt(2*braking*Math.hypot(target.x-player.x,target.y-player.y)))});
}

// Pending reversal is a stop-and-restart intent, not an instruction to
// abandon a separating sphere. Start the already implemented receiving
// lane before the ordinary stationary Brake target loses its reach.
// This is movement-only eligibility for an existing witnessed roll.
export function shouldAnticipateReversalBrake({pendingReversal=false,player,ball,velocity,witnessTick}={}){
 if(pendingReversal!==true||!Number.isSafeInteger(witnessTick)||witnessTick<=0||
  ![player?.x,player?.y,player?.vx,player?.vy,player?.facingRad,ball?.x,ball?.y,velocity?.x,velocity?.y].every(Number.isFinite))return false;
 const dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy),speed=Math.hypot(velocity.x,velocity.y);
 const runnerAlong=player.vx*velocity.x+player.vy*velocity.y;
 return speed>2.5&&gap<=.85&&dx*velocity.x+dy*velocity.y>.5*gap*speed&&runnerAlong>0&&runnerAlong<speed*speed;
}
// Middle of the .30-.72m window in which the next touch can be struck.
const SLOWDOWN_BALL_GAP_M=.50;
// A runner asked for a slower pace just after a touch would otherwise brake
// behind a ball still rolling at the old pace and lose it. Settle one playable
// step behind that ball and slow down with the next touch: close in when it is
// further away, ease off when it is nearer. This only raises the speed limit of
// a runner already above the new pace; it never touches the ball.
export function slowDownWithBall({configuration,player,ball,velocity,unit}){
 const runner=player.vx*unit.x+player.vy*unit.y,forward=velocity.x*unit.x+velocity.y*unit.y;
 const dx=ball.x-player.x,dy=ball.y-player.y,ahead=dx*unit.x+dy*unit.y;
 if(runner<=configuration.maxSpeedMps||forward<=0||ahead<=0||Math.hypot(dx,dy)>.85)return configuration;
 const room=ahead-SLOWDOWN_BALL_GAP_M;
 const closing=Math.sign(room)*Math.min(SHARED_CARRY_GEOMETRY.catchup,Math.sqrt(2*configuration.brakingMps2*Math.abs(room)));
 const maxSpeedMps=Math.max(configuration.maxSpeedMps,Math.min(forward+closing,runner/SHARED_CARRY_GEOMETRY.cruiseFraction));
 return maxSpeedMps===configuration.maxSpeedMps?configuration:Object.freeze({...configuration,maxSpeedMps});
}
// Full match only. The pace of a carry says how fast its owner wants to run,
// not how quickly he can turn or start: he keeps his whole acceleration and
// braking at every pace. When the ball rolls out of reach he runs with it and
// closes in. Movement intent only; the ball is never touched here.
const KEEP_UP=Object.freeze({gapM:.5,farM:.85,settleM:.4,ballMaximumMps:9});
// A ball that keeps rolling just ahead of him, untouched for a while, is played
// again: he quickens his stride to reach it. Level with it there is no room for
// the boot, so he eases off until the ball is in front of his foot, stepping in
// behind it when it rolls along beside him.
const NEXT_TOUCH=Object.freeze({afterTicks:30,minimumRollMps:1,reachM:1.2,strandedTicks:60,levelTicks:40,levelGapM:.42,easeMps:1,besideM:.25});
const onPitch=({x,y})=>Object.freeze({x:Math.min(51.99,Math.max(-51.99,x)),y:Math.min(33.49,Math.max(-33.49,y))});
export function keepUpWithCarriedBall(motion,{player,ball,velocity,tick=null,previousCycle=null,witnessTick=null}={}){
 if(!motion?.configuration||!motion.target||!player||!ball||!velocity)return motion;
 const roll=Math.hypot(velocity.x,velocity.y),lastTouch=witnessTick??previousCycle?.witnessTick??null;
 const untouched=lastTouch===null||tick===null?null:tick-lastTouch;
 if((motion.cycle||untouched>=NEXT_TOUCH.strandedTicks)&&tick!==null&&roll>NEXT_TOUCH.minimumRollMps&&
    Math.hypot(ball.x-player.x,ball.y-player.y)<NEXT_TOUCH.reachM&&(untouched===null||untouched>=NEXT_TOUCH.afterTicks)){
  const unit={x:velocity.x/roll,y:velocity.y/roll},configuration=Object.freeze({...motion.configuration,...referenceRunningCapacity('sprint')});
  const cycle=planOpenCarryCycle({phase:motion.phase,configuration,player,ball,velocity,unit,previous:previousCycle,witnessTick,opposed:true,tick});
  const dx=ball.x-player.x,dy=ball.y-player.y,beside=dy*unit.x-dx*unit.y;
  const level=untouched>=NEXT_TOUCH.levelTicks&&dx*unit.x+dy*unit.y<NEXT_TOUCH.levelGapM;
  const eased=Math.max(0,roll-NEXT_TOUCH.easeMps),stride=eased*eased/(2*configuration.brakingMps2);
  const across=Math.abs(beside)>NEXT_TOUCH.besideM?beside:0;
  return Object.freeze({...motion,configuration,cycle:untouched>=NEXT_TOUCH.levelTicks?Object.freeze({...cycle,rollMps:velocity}):cycle,target:onPitch(level?
   {x:player.x+unit.x*stride-unit.y*across,y:player.y+unit.y*stride+unit.x*across}:cycle.target)});
 }
 const quick=referenceRunningCapacity('sprint'),pace=motion.configuration;
 const configuration={...pace,accelerationMps2:Math.max(pace.accelerationMps2,quick.accelerationMps2),
  brakingMps2:Math.max(pace.brakingMps2,quick.brakingMps2)};
 const dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy);
 const ux=gap>1e-6?dx/gap:0,uy=gap>1e-6?dy/gap:0;
 const escaping=(velocity.x-player.vx)*ux+(velocity.y-player.vy)*uy;
 if(gap>KEEP_UP.gapM&&(escaping>0||gap>KEEP_UP.farM)&&Math.hypot(velocity.x,velocity.y)<=KEEP_UP.ballMaximumMps){
  const closing=Math.sqrt(2*configuration.brakingMps2*Math.max(0,gap-KEEP_UP.settleM));
  const wx=velocity.x+ux*closing,wy=velocity.y+uy*closing,speed=Math.min(quick.maxSpeedMps,Math.hypot(wx,wy));
  const heading=Math.atan2(wy,wx),distance=speed**2/(2*configuration.brakingMps2);
  return Object.freeze({...motion,configuration:Object.freeze({...configuration,maxSpeedMps:Math.max(pace.maxSpeedMps,quick.maxSpeedMps)}),
   target:Object.freeze({x:Math.min(51.99,Math.max(-51.99,player.x+Math.cos(heading)*distance)),y:Math.min(33.49,Math.max(-33.49,player.y+Math.sin(heading)*distance))})});
 }
 // Same requested speed under the stopping-distance law of the free mover.
 const scale=pace.brakingMps2/configuration.brakingMps2;
 return Object.freeze({...motion,configuration:Object.freeze(configuration),
  target:Object.freeze({x:player.x+(motion.target.x-player.x)*scale,y:player.y+(motion.target.y-player.y)*scale})});
}
export function planNativeOpenCarryMotion({player,ball,velocity,tick=null,opponent=null,phase=null,previousPhase=null,attackPolarity=1,playerAttributes=uniformSoloCarryAttributes(50),sprintLeadM=0.25,historicalFixedCarry=false,previousCycle=null,witnessTick=null,carryIntent=null,priorBrakeApproach=false,pendingReversal=false,runWithPassingBall=false,afterControl=false}={}){
 const requested=validateCarryMovementIntent(carryIntent);
 if(requested&&historicalFixedCarry)throw new TypeError('Explicit Carry intent is current physics only');
 if(!player||!hasNativeOpenCarrySpace(ball,opponent))return null;
 const selected=requested?.phase??phase??selectNativeOpenCarryPhase({previousPhase,previousCycle:historicalFixedCarry?null:previousCycle,playerSpeedMps:Math.hypot(player.vx,player.vy),
  ballSpeedMps:Math.hypot(velocity.x,velocity.y),ballGapM:Math.hypot(player.x-ball.x,player.y-ball.y)});
 const paceConfiguration=nativeReferenceCarryKinematics(selected,playerAttributes,{historicalFixedCarry});
 const dir=attackDirection(player.team,attackPolarity);
 // The first touch after a control continues the ball's own travel; the
 // goalward bearing returns with the next touch.
 const rollMps=Math.hypot(velocity.x,velocity.y);
 const firstTouch=afterControl&&!requested&&previousCycle?.witnessTick==null&&rollMps>AFTER_CONTROL_MIN_ROLL_MPS;
 const unit=firstTouch?{x:velocity.x/rollMps,y:velocity.y/rollMps}:
  requested?(requested.stop?requested.heading:directionalCarryContactBearing(requested.heading,velocity)):
  (opponent===null?(historicalFixedCarry?{x:dir,y:0}:nativeOpenCarryUnit(ball,player.team,attackPolarity)):goalwardCarryUnit(ball,player.team,attackPolarity));
 const configuration=historicalFixedCarry||!requested||requested.stop?paceConfiguration:
  slowDownWithBall({configuration:paceConfiguration,player,ball,velocity,unit});
 // Archived fixed research retains its original pursuit. All current
 // open-space movement now uses the same physical carry cycle.
 if(!historicalFixedCarry){
  const opposedRecovery=!!requested&&!requested.stop&&unit===requested.heading&&
   velocity.x*unit.x+velocity.y*unit.y< -Math.max(.12,.12*Math.hypot(velocity.x,velocity.y));
  // Only an authenticated new contact from an actual prepared strike
  // (or its same-witness alignment) can use the directional release path.
  const sameHeading=heading=>heading&&requested&&
   heading.x*requested.heading.x+heading.y*requested.heading.y>=1-1e-6;
  const freshWitness=Number.isSafeInteger(witnessTick)&&witnessTick>0&&witnessTick!==previousCycle?.witnessTick;
  const continuingAlignment=Number.isSafeInteger(witnessTick)&&witnessTick>0&&witnessTick===previousCycle?.witnessTick&&
   sameHeading(previousCycle?.directionalReleaseAlignment);
  const directionalReleaseHeading=requested&&!requested.stop&&!opposedRecovery&&
   previousCycle?.phase===selected&&(
    freshWitness&&previousCycle.stage==='strike'&&previousCycle.strikeReady&&sameHeading(previousCycle.directionalPreparation)||
    continuingAlignment)?requested.heading:null;
  const cycle=planOpenCarryCycle({phase:selected,configuration,player,ball,velocity,unit,previous:previousCycle,witnessTick,tick,opposedRecovery,directionalReleaseHeading,runWithPassingBall,
   directed:requested&&!requested.stop?requested.heading:null});
  if(requested?.stop){
   const dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy);
   // If the rolling ball escaped reach, recover via the same pursuit
   // cycle; do not claim retention or keep chasing a synthetic target.
   // Within reach, brake the runner and allow a cushioning attempt only
   // when the live sphere is actually coming toward a front-facing shoe.
   const recover=gap>.85;
   const c=Math.cos(player.facingRad),sn=Math.sin(player.facingRad);
   const speed=Math.hypot(velocity.x,velocity.y);
   // A diagonal body-to-ball line can satisfy the incoming cone while
   // the actual shoe meets the side of the rolling sphere. Complete the
   // same rear-quarter lane alignment before proposing a strike.
   // Keep the existing independent post-solver shoe direction gate.
   const lateralRunnerMps=speed>.12?Math.abs(player.vx*velocity.y-player.vy*velocity.x)/speed:0;
   const incoming=Number.isFinite(player.facingRad)&&
    (speed>=1||lateralRunnerMps<=.65)&&
    dx*c+dy*sn>=.12&&dx*c+dy*sn<=.69&&Math.abs(-dx*sn+dy*c)<=.26&&
    gap<=.85&&speed>.12&&dx*velocity.x+dy*velocity.y<=-.5*gap*speed&&
    Math.abs(dx*velocity.y-dy*velocity.x)<=.20*speed&&
    -(c*velocity.x+sn*velocity.y)>=Math.SQRT1_2*speed;
   // First brake the runner. After an actual escape and pursuit, merely
   // stopping behind a still-rolling ball cannot cushion it. Reuse the
   // shared rear-quarter recovery on the live incoming bearing (opposite
   // ball velocity), with no change to physical reach or impulse authority.
   const separating=gap>1e-8?(dx*(velocity.x-player.vx)+dy*(velocity.y-player.vy))/gap:0;
   // A runner closing too quickly cannot simply stop at the current
   // centre: relative stopping distance would consume the rear margin.
   // Begin a lateral recovery before running underneath the sphere.
   const closing=Math.max(0,-separating);
   const closingDistance=closing**2/(2*configuration.brakingMps2);
   const overrunRisk=closingDistance>Math.max(0,gap-.30);
   // The preceding ordinary recovery approach is movement evidence
   // only; it resumes geometric recovery, not an authenticated touch.
   // Prepare a legal receiving-side contact immediately when the runner
   // is following a fast rolling ball. Waiting for an escape before
   // establishing the side lane creates an avoidable stop-and-chase.
   const trailingRoll=speed>2.5&&gap<=.65&&Number.isFinite(player.facingRad)&&
    Number.isSafeInteger(cycle.witnessTick)&&cycle.witnessTick>0&&
    dx*velocity.x+dy*velocity.y>.5*gap*speed&&
    player.vx*velocity.x+player.vy*velocity.y>=speed*speed;
   const reversalAnticipation=shouldAnticipateReversalBrake({pendingReversal,player,ball,velocity,witnessTick:cycle.witnessTick});
   const anticipateBrake=trailingRoll||reversalAnticipation||previousCycle?.brakeAnticipation===true;
   // When the actual rolling ball has stopped, complete the body's
   // deceleration relative to it. A moving receiver still has inertia:
   // targeting its own position lets it coast away from the contact.
   // Preserve the same .42m receiving quarter, with a small tolerance,
   // and keep both feet in withdrawal/acquire rather than striking.
   // This is a geometric settling intent, not evidence of possession
   // or proof that an authenticated braking impulse has occurred.
   if(anticipateBrake&&speed<=.12&&gap>=.44&&gap<=.85){
    const distance=gap-.44;
    const target=nativeCarryPursuitTarget({target:{x:player.x+dx/gap*distance,y:player.y+dy/gap*distance},
     player,ball,unit,team:player.team,polarity:attackPolarity});
    return Object.freeze({phase:selected,configuration,carryIntent:requested,target,
     cycle:Object.freeze({...cycle,brakeRequested:true,brakeAnticipation:true,brakeSettling:true,
      rearRecovery:true,stage:'acquire',strikeReady:false,target,
      requestedSpeedMps:Math.min(configuration.maxSpeedMps,Math.sqrt(2*configuration.brakingMps2*distance))})});
   }
   const recoveringStop=trailingRoll||reversalAnticipation||overrunRisk||priorBrakeApproach===true||previousCycle?.brakeRequested===true&&
    (recover||previousCycle.stage==='intercept'||previousCycle.brakeRecovery===true||
     gap+Math.max(0,separating)*.20>.85);
   // Stay in the witnessed loose-ball recovery envelope; outside it
   // ordinary pursuit remains available. Do not wait until a central
   // chase has already brought the runner underneath the sphere.
   if(!incoming&&recoveringStop&&speed>.12&&gap<=1.35){
    const incomingUnit={x:-velocity.x/speed,y:-velocity.y/speed};
    const alignment=planExplicitCarryTurnRecovery({player,ball,velocity,unit:incomingUnit,configuration,
     previous:previousCycle?.brakeRecovery===true?previousCycle:
      Number.isSafeInteger(cycle.witnessTick)&&cycle.witnessTick>0?{witnessTick:cycle.witnessTick}:null,
     trackIncomingLane:true,anticipateBrake});
    const ahead=dx*incomingUnit.x+dy*incomingUnit.y;
    const lateral=-dx*incomingUnit.y+dy*incomingUnit.x;
    const side=alignment?.turnSide??(previousCycle?.brakeRecovery===true&&[1,-1].includes(previousCycle.turnSide)?
     previousCycle.turnSide:Math.abs(lateral)>.035?-Math.sign(lateral):1);
    // Use the same signed side-lane progression as a turn. In the
    // unwitnessed outer band, still establish lateral clearance before
    // advancing. Neither route crosses the sphere to reach its front.
    const along=ahead<.12&&-side*lateral<.35?-ahead:-.42;
    const offset=ahead<.34?side*.48:0;
    const waypoint=alignment?.target??{x:ball.x+incomingUnit.x*along-incomingUnit.y*offset,
     y:ball.y+incomingUnit.y*along+incomingUnit.x*offset};
    const target=nativeCarryPursuitTarget({target:waypoint,player,ball,unit:incomingUnit,team:player.team,polarity:attackPolarity});
    const distance=Math.hypot(target.x-player.x,target.y-player.y);
    return Object.freeze({phase:selected,configuration,carryIntent:requested,target,
     cycle:Object.freeze({...cycle,...alignment,target,brakeRequested:true,brakeRecovery:true,...(anticipateBrake?{brakeAnticipation:true}:{}),turnSide:side,
      turnRecovery:true,turnBearing:Object.freeze(incomingUnit),rearRecovery:true,stage:recover?'intercept':'acquire',strikeReady:false,
      requestedSpeedMps:Math.min(configuration.maxSpeedMps,Math.sqrt(2*configuration.brakingMps2*distance))})});
   }
   // A slow incoming ball can stop before it reaches the shoe. Close
   // only the remaining rear-contact distance after a short prediction
   // of its live motion; fast arrivals can meet a stationary runner.
   // Preserve the alignment episode across a failed/missed strike.
   const close=incoming?Math.max(0,gap-.55-Math.max(0,-(dx*velocity.x+dy*velocity.y)/gap)*.18):0;
   const target=recover?nativeCarryPursuitTarget({target:cycle.target,player,ball,unit,team:player.team,polarity:attackPolarity}):
    close>0?nativeCarryPursuitTarget({target:{x:player.x+dx/gap*close,y:player.y+dy/gap*close},
     player,ball,unit,team:player.team,polarity:attackPolarity}):Object.freeze({x:player.x,y:player.y});
   return Object.freeze({phase:selected,configuration,carryIntent:requested,target,
    cycle:Object.freeze({...cycle,brakeRequested:true,...(anticipateBrake&&speed>.12?{brakeAnticipation:true}:{}),stage:recover?'intercept':incoming?'strike':'acquire',
     ...(incoming?{rearRecovery:true,brakeRecovery:true,turnRecovery:true,
      turnBearing:Object.freeze({x:-velocity.x/speed,y:-velocity.y/speed}),
      ...(previousCycle?.brakeRecovery===true&&[1,-1].includes(previousCycle.turnSide)?{turnSide:previousCycle.turnSide}:{})}:{}),
     strikeReady:!recover&&incoming,requestedSpeedMps:recover?cycle.requestedSpeedMps:
      Math.min(configuration.maxSpeedMps,Math.sqrt(2*configuration.brakingMps2*close)),target}),target});
  }
  if(requested){
   const fastRecovery=opposedRecovery?planFastOpposedCarryRecovery({player,ball,velocity,unit,configuration,cycle,previousCycle,witnessTick}):null;
   if(fastRecovery){
    const target=nativeCarryPursuitTarget({target:fastRecovery.target,player,ball,unit,team:player.team,polarity:attackPolarity});
    return Object.freeze({phase:selected,configuration,carryIntent:requested,target,
     cycle:Object.freeze({...cycle,...fastRecovery,target})});
   }
   const followArgs={player,ball,velocity,configuration,cycle,previousCycle,witnessTick,heading:requested.heading};
   const followBearing=!opposedRecovery?opposedCarryFollowThroughBearing(followArgs):null;
   const followThrough=followBearing?planOpposedCarryFollowThrough(followArgs):null;
   if(followThrough){
    const target=nativeCarryPursuitTarget({target:followThrough.target,player,ball,unit,team:player.team,polarity:attackPolarity});
    return Object.freeze({phase:selected,configuration,carryIntent:requested,target,
     cycle:Object.freeze({...cycle,...followThrough,target})});
   }
   // Ordinary carry acquisition/release/interception. When acquiring
   // against a live roll, keep facing the sphere through strike preparation
   // instead of switching back to lateral running orientation at handoff.
   // This is a geometric orientation intent, not a new turn state.
   const recovery=planWitnessedOpposedRecoveryTarget({player,ball,velocity,unit,cycle,previousCycle,witnessTick});
   const approach=recovery!==cycle.target?recovery:
    cycle.directionalReleaseAlignment?cycle.target:planDirectionalCarryApproachTarget({player,ball,velocity,unit,requested,cycle});
   const target=nativeCarryPursuitTarget({target:approach,player,ball,unit,team:player.team,polarity:attackPolarity});
   const approachCycle=approach===cycle.target?cycle:Object.freeze({...cycle,target,
    ...(cycle.stage==='strike'&&cycle.strikeReady?{directionalPreparation:requested.heading}:{})});
   const facing=Number.isFinite(player.facingRad)?
    Math.cos(player.facingRad)*unit.x+Math.sin(player.facingRad)*unit.y:0;
   const faceBall=cycle.stage==='strike'&&unit===requested.heading&&
    velocity.x*requested.heading.x+velocity.y*requested.heading.y<-.12;
   const nextCycle=facing<Math.SQRT1_2||faceBall?Object.freeze({...approachCycle,
    strikeReady:cycle.strikeReady&&facing>=Math.SQRT1_2,...(faceBall?{faceBall:true,opposedStrikeHeading:requested.heading}:{})}):approachCycle;
   return Object.freeze({phase:selected,configuration,carryIntent:requested,target,cycle:followBearing?Object.freeze({...nextCycle,opposedFollowThrough:followBearing}):nextCycle});
  }
  return Object.freeze({phase:selected,configuration,cycle,
   target:nativeCarryPursuitTarget({target:cycle.target,player,ball,unit,team:player.team,polarity:attackPolarity})});
 }
 const offset=nativeCarryPursuitOffset({phase:selected,configuration,player,ball,velocity,attackPolarity,sprintLeadM,historicalFixedCarry});
 return Object.freeze({phase:selected,configuration,target:Object.freeze({x:Math.max(-52.06,Math.min(52.06,ball.x+unit.x*offset)),y:Math.max(-33.56,Math.min(33.56,ball.y+unit.y*offset))})});
}
export function nativeCarryPursuitOffset({phase,configuration,player,ball,velocity,attackPolarity=1,sprintLeadM=0.25,historicalFixedCarry=false}={}){
 if(typeof historicalFixedCarry!=='boolean'||!SOLO_CARRY_PHASES.includes(phase)||![configuration?.ballTargetOffsetM,player?.x,ball?.x,velocity?.x,velocity?.y,sprintLeadM].every(Number.isFinite)||sprintLeadM<0||sprintLeadM>0.25)throw new TypeError('Live carry pursuit geometry required');
 const direction=attackDirection(player.team,attackPolarity);
 const ahead=(ball.x-player.x)*direction;
 const scale=Math.max(0,Math.min(1,(ahead-0.44)/0.16));
 // Leave room for a forward rolling ball; restore the original approach
 // as the gap closes or ball slows. Steering only, no touch suppression.
 const rolling=Math.max(0,Math.min(1,(velocity.x*direction-0.8)/1.2));
 const moderateOffset=-0.06-0.08*scale*rolling;
 if(phase==='control')return configuration.ballTargetOffsetM;
 if(phase==='moderate'){
  if(historicalFixedCarry)return moderateOffset;
  const forward=velocity.x*direction;
  // Moderate runs with a moving ball, rather than braking to a static
  // nearby point. Preserve acquisition and the historical comparator.
  const blend=Math.max(0,Math.min(1,(forward-2.5)/1.0))*scale;
  const speed=Math.min(configuration.maxSpeedMps,Math.max(0,forward+.35+2*(ahead-.65)));
  const target=Math.max(-.14,Math.min(.35,speed**2/(2*configuration.brakingMps2)-ahead));
  return moderateOffset+(target-moderateOffset)*blend;
 }
 const originalOffset=Math.hypot(velocity.x,velocity.y)<0.45?-0.18:0.08+sprintLeadM*scale;
 if(historicalFixedCarry)return originalOffset;
 // Running toward a moving ball is not the same as braking to a point.
 // Use the same canonical stopping-distance law to request a speed that
 // tracks the rolling ball at a larger lead, restoring catchup naturally.
 const forward=velocity.x*direction;
 const rollingWeight=Math.max(0,Math.min(1,(forward-1.5)/1.5));
 const reachWeight=Math.max(0,Math.min(1,(ahead-.35)/.15));
 const blend=rollingWeight*reachWeight;
 // A fast rolling ball can lead the runner. As it slows, close the
 // gap sooner rather than tracking a slow ball at a fixed distance.
 // This adjusts pursuit only; native contact still authorizes every touch.
 const speedBlend=Math.max(0,Math.min(1,(forward-3.5)/1.5));
 const desiredGapM=.50+.35*speedBlend;
 // Recover while the ball still has useful running speed instead of
 // following its entire deceleration cycle. At fast rolling speeds the
 // established free-roll lead remains unchanged. This is pursuit intent
 // only; the two real shoes and contact authority remain untouched.
 const decelerationRecovery=.80*Math.max(0,Math.min(1,(5.2-forward)/1.7))*Math.max(0,Math.min(1,(forward-2.5)/.8));
 const baseSpeed=Math.max(0,Math.min(configuration.maxSpeedMps,forward+2.4*(ahead-desiredGapM)+decelerationRecovery));
 // Do not chase each new high-speed push immediately. In established
 // Sprint, pace the release, then intercept the decelerating ball.
 // Relative geometry, not elapsed time, sets the transition.
 const runner=Math.max(0,(player.vx??0)*direction);
 const running=Math.max(0,Math.min(1,(runner-3.2)/1.2))*Math.max(0,Math.min(1,(forward-3.6)/1.0));
 const fast=Math.max(0,Math.min(1,(forward-4.9)/.8));
 const releaseSpeed=Math.max(4.6,Math.min(5.85,5.25+2.0*(ahead-.72)));
 const interceptSpeed=Math.min(6.1,Math.max(0,forward+.40+2.0*(ahead-.66)));
 // If the witnessed forward gap is about to leave reach, intercept
 // sooner. Preserve the existing reach observer; do not extend it.
 const projectedGap=ahead+Math.max(0,forward-runner)*.20;
 const reachRecovery=Math.max(0,Math.min(1,(projectedGap-.98)/.15));
 const pace=releaseSpeed*fast+interceptSpeed*(1-fast);
 const cycleSpeed=Math.min(configuration.maxSpeedMps,pace+reachRecovery*Math.max(0,forward+.35-pace));
 const desiredSpeed=baseSpeed+(cycleSpeed-baseSpeed)*running;
 const stoppingDistance=desiredSpeed**2/(2*configuration.brakingMps2);
 const matchedOffset=Math.max(-.50,Math.min(.50+.45*running,stoppingDistance-ahead));
 return originalOffset+(matchedOffset-originalOffset)*blend;
}
