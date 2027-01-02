import {validateAttackPolarity} from './match-directions.mjs';
import {PLAYER_KINEMATIC_LIMITS} from './player-movement.mjs';
import {nativeGroundPassDistanceScale,WEIGHTED_GROUND_PASS_SOURCE} from './native-ground-lead-pass.mjs';
import {planNativeAerialCushion,NATIVE_AERIAL_CONTROL_VERSION,exclusiveNativeAerialStart} from './small-sided-native-body-guard.mjs';
// Extracted #481 A4.2b.1 physical impulse boundary.
// A private, opt-in adapter for the SAME Rapier ball body and canonical
// 22-shoe event source. No world, policy/mover override or official results.
import {withoutOffsideMates} from './offside.mjs';
import {inspectPhysicalActionRejection,selectUniformAutonomousContactAction,chooseNativeHeaderIntent,chooseNativeVolleyIntent,
 UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS,refineNativeGroundPassTarget}
 from './player-ball-uniform-autonomous-action.mjs';
import {FOOT_CONTACT_VERSION,FOOT_CONTACT_CENTER_HEIGHT_M,footProxyTransform} from './player-foot-contact.mjs';
import {hasExclusiveNativeShoeStart} from './rapier-foot-contact-bridge.mjs';
import {CANONICAL_BEHAVIOR_PROFILE,createNativeContestRequest,createNativeCarryRequest,createNativeTerminalActionBudget,createNativeActionRestriction,evaluateNativeActionRestriction,createNativeFundamentalMask,nativeFundamentalAllowed,nativePhysicalActionAllowed,nativeSequenceDeliveryAllowed,nativeSequenceAerialAllowed,nativeSequenceGroundMask,nativeFollowOnCarryMask,nativeFollowOnCarryAllowed,selectNativeCrossProfile,nativeCrossTargetHeight,nativePendingDeliveryValid,nativeDeliveryFlight,nativeDeliveryGroundReceptionEligible,nativeKeeperDistributionAllowed} from './native-fundamental-mask.mjs';
import {nativePlayerObjective} from './player-objectives.mjs';
import {chooseReceivingDirection} from './oriented-first-touch.mjs';
import {calculateNativeDeliveryFirstTouch,calculateLowCrossSpinCushion,inspectGroundReceivingOrientation,CURRENT_LAB_DYNAMICS_VERSION} from './physical-receiving-cushion-m25.mjs';
import {calculateCurrentLabShotCalibration,LAB_SHOT_PROFILES} from './lab-shot-calibration.mjs';
import {choosePhysicalReceiverSecondTouch}
 from './physical-receiver-choice-m27.mjs';
import {calculatePhysicalReceiverReleaseTap} from './physical-receiver-tap-m30.mjs';

// Choices a combining attacker may make on an arriving ball without a trap.
const FIRST_TIME_RULES=Object.freeze(['objective-shot-past-opponent','objective-pass-to-better-placed-teammate']);

// The moment of the same authenticated linear impulse, not a second kick.
// Half-radius effective upper-foot lever is a provisional common contact
// model, capped by actual post-linear-impulse slip. No phase coefficients.
export function planNativeCarryRollingTorque({impulseNs,position,velocity,angularVelocity,principalInertia,ballRadiusM,brake=false}={}){
 if(![impulseNs?.x,impulseNs?.y,impulseNs?.z,position?.z,velocity?.x,velocity?.y,velocity?.z,
  angularVelocity?.x,angularVelocity?.y,principalInertia?.x,principalInertia?.y,ballRadiusM].every(Number.isFinite)||
  ballRadiusM<=0||principalInertia.x<=0||principalInertia.y<=0||
  Math.abs(position.z-ballRadiusM)>.02||Math.abs(velocity.z)>.25||Math.abs(impulseNs.z)>1e-8)return null;
 const j=Math.hypot(impulseNs.x,impulseNs.y);
 if(j<=1e-8)return null;
 const ux=impulseNs.x/j,uy=impulseNs.y/j;
 const forward=ux*velocity.x+uy*velocity.y;
 // A genuine braking impulse points opposite the existing roll. Its
 // post-linear velocity can be zero: the old propulsion-only guard
 // then omitted angular deceleration, letting ground friction restore
 // translation from residual spin. Bound the same contact moment by
 // observed slip and a physical upper-foot lever, never set spin.
 if(!brake&&forward<=0)return null;
 const slip=forward-ballRadiusM*(ux*angularVelocity.y-uy*angularVelocity.x);
 if(slip<=1e-8)return null;
 const inverseInertia=uy*uy/principalInertia.x+ux*ux/principalInertia.y;
 const magnitude=Math.min((brake?.75:.5)*ballRadiusM*j,slip/(ballRadiusM*inverseInertia));
 if(!Number.isFinite(magnitude)||magnitude<=1e-9)return null;
 return Object.freeze({source:brake?'shared-native-carry-braking-contact-candidate':'shared-native-carry-rolling-contact-candidate',
  torqueImpulseNms:Object.freeze({x:-uy*magnitude,y:ux*magnitude,z:0}),
  preTorqueForwardSlipMps:slip,effectiveLeverArmM:magnitude/j});
}

// The moment of the same single pass strike: the foot rolls through the ball, so
// it leaves rolling instead of skidding. Bounded by the largest contact lever
// already used for a braking touch; it never sets the spin directly.
export function planNativeRollingPassTorque({impulseNs,velocity,angularVelocity,principalInertia,ballRadiusM}={}){
 if(![impulseNs?.x,impulseNs?.y,velocity?.x,velocity?.y,angularVelocity?.x,angularVelocity?.y,
  principalInertia?.x,principalInertia?.y,ballRadiusM].every(Number.isFinite)||ballRadiusM<=0)return null;
 const x=(-velocity.y/ballRadiusM-angularVelocity.x)*principalInertia.x,
  y=(velocity.x/ballRadiusM-angularVelocity.y)*principalInertia.y;
 const wanted=Math.hypot(x,y),limit=.75*ballRadiusM*Math.hypot(impulseNs.x,impulseNs.y);
 if(wanted<=1e-9||limit<=1e-9)return null;
 const scale=Math.min(1,limit/wanted);
 return Object.freeze({source:'shared-native-pass-rolling-contact',
  torqueImpulseNms:Object.freeze({x:x*scale,y:y*scale,z:0}),fullRoll:scale===1});
}

// A ball still hopping over the grass can be passed along the ground too.
// Nearest opponent to the ball that still leaves time to settle it first.
const LOOSE_TOUCH_ROOM_M=1.8;
const WEIGHTED_PASS_BOUNCE=Object.freeze({heightM:.45,verticalMps:2.5});
// Ballistic initial impulse only. No steering, teleport or arrival guarantee.
// Range, height and maximum impulse are bounded provisional physics values.
export function calculateNativeLoftedPassImpulse({origin,velocity,target,massKg}={}){
 if(![origin?.x,origin?.y,origin?.z,velocity?.x,velocity?.y,velocity?.z,target?.recipientX,target?.recipientY,massKg].every(Number.isFinite)||massKg<=0)return null;
 const dx=target.recipientX-origin.x,dy=target.recipientY-origin.y,d=Math.hypot(dx,dy);
 const profile=target.loftedProfile??'long';
 if(!['short','long','switch'].includes(profile)||d<(profile==='short'?8:26)-1e-6||d>(profile==='short'?25:48)+1e-6)return null;
 const flightS=profile==='short'?Math.max(1.42,Math.min(2.05,Math.sqrt(d/5.8))):Math.max(2.0,Math.min(2.85,Math.sqrt(d/5.8)));
 const targetZ=0.85;
 const desired={x:dx/flightS,y:dy/flightS,z:(targetZ-origin.z)/flightS+4.905*flightS};
 const raw={x:massKg*(desired.x-velocity.x),y:massKg*(desired.y-velocity.y),z:massKg*(desired.z-velocity.z)};
 const magnitude=Math.hypot(raw.x,raw.y,raw.z),scale=Math.min(1,12/Math.max(magnitude,1e-9));
 if(magnitude<0.025||raw.z<=0)return null;
 return Object.freeze({source:'native-lofted-pass-range-v1',profile,distanceM:d,flightS,targetZ,
  impulseNs:Object.freeze({x:raw.x*scale,y:raw.y*scale,z:raw.z*scale}),officialMatchAction:false});
}
export function calculateNativeCrossImpulse({origin,massKg,target,originalImpulseNs,profile}={}){
 const i=originalImpulseNs,distanceM=target?.distanceM;
 if(![origin?.z,massKg,distanceM,i?.x,i?.y,i?.z].every(Number.isFinite)||massKg<=0||distanceM<=0||i.z<=0||profile===null)return null;
 const horizontal=Math.hypot(i.x,i.y);
 if(horizontal<=1e-8)return null;
 const loft=i.z/horizontal,targetZ=nativeCrossTargetHeight(profile,origin.z);
 // A landing delivery crosses the lower part of the receiving shoe's
 // vertical contact envelope. Half the shoe centre offset balances the
 // observed early/late contact displacement without steering the ball.
 const contactTargetZ=profile==='landing'?targetZ+FOOT_CONTACT_CENTER_HEIGHT_M*.5:targetZ;
 const rise=Math.max(0,contactTargetZ-origin.z);
 const desiredHorizontal=Math.sqrt(9.81*distanceM*distanceM/(2*Math.max(loft*distanceM-rise,loft*distanceM*0.5)));
 return Object.freeze({source:'isolated-cross-range-candidate-v1',profile,distanceM,targetZ,contactTargetZ,originalImpulseNs:i,
  scale:Math.max(1,Math.min(3.8,massKg*desiredHorizontal/horizontal)),officialMatchAction:false});
}
// An exclusive shoe START still authorizes only a proposed impulse. At
// open-running pace, do not turn closely spaced physical recontacts
// into repeated deliberate pushes by the same player.
export function nativeOpenCarrySpacingAllowed({choice,lastCarry,lastActionTick,tick}={}){
 if(choice?.action!=='carry'||!choice.decisionContext?.nativeCarryTouch?.phaseProposal||
    lastCarry?.actorId!==choice.playerId||lastCarry.tick!==lastActionTick)return true;
 return tick-lastCarry.tick>=18;
}
// #900: decline ground passes directed through the centre of the still
// contacting shoe. Use a conservative ball-radius core of the actual shoe,
// never the actor's heading or attacking direction. This only declines an
// existing impulse; a physically suitable backward pass remains possible.
export function nativeGroundPassContactDirectionAllowed({choice,contact,ballPosition,ballRadiusM}={}){
 if(choice?.action!=='pass'||choice.passTarget?.deliveryProfile==='lofted'||
    contact?.nativePairedFeet===undefined)return true;
 if(!hasExclusiveNativeShoeStart(contact,choice.playerId))return false;
 const shoe=contact.nativePairedFeet[choice.playerId].exclusiveFootPosition;
 const dx=choice.impulseNs?.x,dy=choice.impulseNs?.y;
 if(![shoe?.x,shoe?.y,ballPosition?.x,ballPosition?.y,dx,dy,ballRadiusM].every(Number.isFinite)||
    ballRadiusM<=0)return false;
 const length=Math.hypot(dx,dy);
 if(length<=1e-8)return false;
 const x=shoe.x-ballPosition.x,y=shoe.y-ballPosition.y;
 const ahead=(x*dx+y*dy)/length;
 const cross=Math.abs(x*dy-y*dx)/length;
 return ahead<=0||cross>=ballRadiusM;
}
// A ground pass must also get past the kicker's own feet: neither the shoe he
// kicks with nor the standing one may be in the way of the ball's first metre.
// The real shoe shapes are used; a shoe the ball only moves away from is fine.
export function groundPassClearsShoes({choice,shoes,shoe,ballPosition,ballRadiusM}={}){
 if(choice?.action!=='pass'||choice.passTarget?.deliveryProfile==='lofted'||!shoes?.length)return true;
 const length=Math.hypot(choice.impulseNs?.x,choice.impulseNs?.y);
 if(!(length>1e-8))return true;
 const direction={x:choice.impulseNs.x/length,y:choice.impulseNs.y/length};
 const halfLength=shoe.halfLengthM+shoe.roundingM,halfWidth=shoe.halfWidthM+shoe.roundingM;
 return shoes.every(({x,y,yaw})=>{
  const gap=along=>{
   const dx=ballPosition.x+direction.x*along-x,dy=ballPosition.y+direction.y*along-y;
   const lengthwise=Math.abs(dx*Math.cos(yaw)+dy*Math.sin(yaw)),sideways=Math.abs(dy*Math.cos(yaw)-dx*Math.sin(yaw));
   return Math.hypot(Math.max(0,lengthwise-halfLength),Math.max(0,sideways-halfWidth));
  };
  const allowed=Math.min(ballRadiusM,gap(0))-OWN_SHOE_CLEARANCE_M;
  for(let along=.02;along<=1;along+=.02)if(gap(along)<allowed)return false;
  return true;
 });
}
// Every pass must also get past the bodies standing right there: the kicker's
// own, and anyone else within his reach. Bodies keep running meanwhile.
export function passClearsBodies({velocity,players,ballPosition,ballRadiusM}={}){
 if(![velocity?.x,velocity?.y,velocity?.z].every(Number.isFinite))return true;
 return players.every(player=>PASS_BODY_SPHERES.every(({centreZM,radiusM})=>{
  const gap=time=>Math.hypot(ballPosition.x+(velocity.x-player.vx)*time-player.x,
   ballPosition.y+(velocity.y-player.vy)*time-player.y,ballPosition.z+velocity.z*time-centreZM)-radiusM;
  const allowed=Math.min(ballRadiusM,gap(0))-OWN_SHOE_CLEARANCE_M;
  for(let tick=1;tick<=PASS_BODY_TICKS;tick++)if(gap(tick/60)<allowed||gap((tick-.5)/60)<allowed)return false;
  return true;
 }));
}
// #900: an upward launch can still press into the side of its contacting
// shoe. Evaluate the calibrated outgoing 3D velocity against the current
// real solver manifold, oriented toward the shoe by measured geometry.
// A separating launch (including over the top of a shoe) stays eligible.
// Missing or ambiguous manifold orientation is not a predicted collision.
export function nativeLoftedPassContactDirectionAllowed({choice,contact,solver,ballPosition,ballVelocity,ballMassKg,calibration}={}){
 if(choice?.action!=='pass'||choice.passTarget?.deliveryProfile!=='lofted'||
    contact?.nativePairedFeet===undefined)return true;
 if(!hasExclusiveNativeShoeStart(contact,choice.playerId))return false;
 if(solver?.tick!==contact.tick||!Array.isArray(solver.pairs)||!calibration)return true;
 const shoe=contact.nativePairedFeet[choice.playerId].exclusiveFootPosition;
 const j=calibration.impulseNs;
 if(![shoe?.x,shoe?.y,shoe?.z,ballPosition?.x,ballPosition?.y,ballPosition?.z,
    ballVelocity?.x,ballVelocity?.y,ballVelocity?.z,j?.x,j?.y,j?.z,ballMassKg].every(Number.isFinite)||
    ballMassKg<=0)return false;
 const delta={x:shoe.x-ballPosition.x,y:shoe.y-ballPosition.y,z:shoe.z-ballPosition.z};
 const v={x:ballVelocity.x+j.x/ballMassKg,y:ballVelocity.y+j.y/ballMassKg,z:ballVelocity.z+j.z/ballMassKg};
 const pair=solver.pairs.find(p=>p.id===choice.playerId&&p.beganThisTick&&p.collisionActive);
 for(const m of pair?.manifolds??[]){
  const n=m.normalWorld;
  if(m.geometricContacts<=0||m.solverContacts<=0||![n?.x,n?.y,n?.z].every(Number.isFinite))continue;
  const toward=n.x*delta.x+n.y*delta.y+n.z*delta.z;
  if(Math.abs(toward)<=1e-8)continue;
  const inward=Math.sign(toward)*(n.x*v.x+n.y*v.y+n.z*v.z);
  if(inward>1e-6)return false;
 }
 return true;
}
// #893: a braking touch can only remove momentum through a genuinely
// contacting shoe on the incoming side of the ball. Use the actual
// Rapier contact, not a requested heading or an invented foot pose.
// Null means the existing gate permits the candidate. A non-null
// reason explains why it cannot be executed; no new action authority.
export function nativeCarryBrakeContactRejection({choice,contact,ballPosition,ballVelocity,ballMassKg,ballRadiusM}={}){
 if(choice?.action!=='carry'||choice.decisionContext?.nativeCarryTouch?.carryIntent?.stop!==true)return null;
 if(!hasExclusiveNativeShoeStart(contact,choice.playerId))return 'no-exclusive-start';
 const shoe=contact.nativePairedFeet?.[choice.playerId]?.exclusiveFootPosition,j=choice.impulseNs;
 if(![shoe?.x,shoe?.y,ballPosition?.x,ballPosition?.y,ballPosition?.z,
  ballVelocity?.x,ballVelocity?.y,ballVelocity?.z,j?.x,j?.y,j?.z,ballMassKg,ballRadiusM].every(Number.isFinite)||
  ballMassKg<=0||ballRadiusM<=0)return 'invalid-physical-sample';
 if(Math.abs(ballPosition.z-ballRadiusM)>.04||
  Math.abs(ballVelocity.z)>.25||Math.abs(j.z)>1e-8)return 'not-grounded-horizontal';
 const dx=shoe.x-ballPosition.x,dy=shoe.y-ballPosition.y,gap=Math.hypot(dx,dy);
 const speed=Math.hypot(ballVelocity.x,ballVelocity.y),magnitude=Math.hypot(j.x,j.y);
 if(gap<=1e-8)return 'coincident-shoe-centre';
 if(speed<=.12)return 'ball-already-slow';
 if(magnitude<.025)return 'impulse-too-small';
 // Preserve the actual incoming side and separating impulse tests.
 if(dx*ballVelocity.x+dy*ballVelocity.y<.5*gap*speed)return 'shoe-not-on-incoming-side';
 if(dx*j.x+dy*j.y>-.5*gap*magnitude)return 'impulse-not-separating';
 const vx=ballVelocity.x+j.x/ballMassKg,vy=ballVelocity.y+j.y/ballMassKg;
 if(vx*ballVelocity.x+vy*ballVelocity.y< -1e-8)return 'would-reverse-ball';
 if(Math.hypot(vx,vy)>=speed||j.x*ballVelocity.x+j.y*ballVelocity.y>=0)return 'would-not-reduce-momentum';
 return null;
}
export function nativeCarryBrakeContactAllowed(input={}){
 return nativeCarryBrakeContactRejection(input)===null;
}
// Explicit turns/pace commands may request a new bearing; they cannot
// apply a pull through the actual shoe. Require a separating horizontal
// impulse from the same exclusive START, not a fictional contact point.
export function nativeExplicitCarryDirectionAllowed({choice,contact,ballPosition,ballRadiusM}={}){
 const intent=choice?.decisionContext?.nativeCarryTouch?.carryIntent;
 if(choice?.action!=='carry'||!intent||intent.stop===true)return true;
 if(!hasExclusiveNativeShoeStart(contact,choice.playerId))return false;
 const shoe=contact.nativePairedFeet?.[choice.playerId]?.exclusiveFootPosition,j=choice.impulseNs;
 if(![shoe?.x,shoe?.y,ballPosition?.x,ballPosition?.y,ballPosition?.z,
  j?.x,j?.y,j?.z,ballRadiusM].every(Number.isFinite)||ballRadiusM<=0||
  Math.abs(ballPosition.z-ballRadiusM)>.04||Math.abs(j.z)>1e-8)return false;
 const dx=ballPosition.x-shoe.x,dy=ballPosition.y-shoe.y;
 const gap=Math.hypot(dx,dy),magnitude=Math.hypot(j.x,j.y);
 return gap>1e-8&&magnitude>=.025&&dx*j.x+dy*j.y>.1*gap*magnitude;
}

// Preserve original research imports; one generic restriction owner.
export {createNativeActionRestriction,evaluateNativeActionRestriction} from './native-fundamental-mask.mjs';
// Other options a player in a full match considers on one contact.
const PASS_SECOND_LOOKS=8;
const OWN_SHOE_CLEARANCE_M=.01;
// The lower leg and torso the ball really meets, and how soon it matters.
const PASS_BODY_SPHERES=Object.freeze([Object.freeze({centreZM:.43,radiusM:.28}),Object.freeze({centreZM:.8,radiusM:.51})]);
const PASS_BODY_TICKS=6,PASS_BODY_NEAR_M=2;
// Longest time between two touches that still belong to one spell on the ball.
const BALL_SPELL_GAP_TICKS=270;
// It is still the same spell for this long when nobody else has touched it.
const BALL_SPELL_ALONE_TICKS=600;
// After this long on the ball he no longer cushions it as if it were new.
const LOOSE_TOUCH_FRESH_TICKS=60;
// True while the ball still belongs to the spell of the one who touched it last.
export function ballSpellContinues(spells,id,tick){
 const spell=spells?.[id];if(!spell)return false;
 const gap=tick-spell.lastTick,alone=!Object.entries(spells).some(([other,item])=>other!==id&&item.lastTick>spell.lastTick);
 return gap<=(alone?BALL_SPELL_ALONE_TICKS:BALL_SPELL_GAP_TICKS);
}
export function createPrivatePhysicalActionExecutor({
 ballBody,shoeBridge,ballRadiusM,allowPhysicalCarry=false,
 activePlayerIds=null,
 smallSidedDecisionContext=null,isolatedDribbleContext=null,isolatedPassSide=null,interceptionPassSide=null,isolatedCrossSide=null,isolatedShotSide=null,isolatedShotProfile='power',firstTimeShot=false,
 physicalBodyGuardEnabled=false,canonicalBodyContacts=false,keeperSingleShotSide=null,blockShotSide=null,
 latestLabDynamics=false,nativeActionPolicy=false,allowedFundamentals=null,aerialSequence=null,
 groundLeadDecelerationMps2=null,groundControlMode='legacy',canonicalBehaviorProfile=null,canonicalGroundLeadDecelerationMps2=null,playerObjectives=null,
 weightedGroundPasses=false
}={}){
 if(typeof weightedGroundPasses!=='boolean')throw new TypeError('Weighted ground passes must be boolean');
 const fundamentalMask=createNativeFundamentalMask(allowedFundamentals);
 const permits=kind=>nativeFundamentalAllowed(fundamentalMask,kind);
 const calibrateLofted=choice=>choice?.action==='pass'&&choice.passTarget?.deliveryProfile==='lofted'?
  calculateNativeLoftedPassImpulse({origin:ballBody.translation(),velocity:ballBody.linvel(),target:choice.passTarget,massKg:ballBody.mass()}):null;
 // Whether the touching shoe can really send this pass on its way.
 const passLeavesShoe=(choice,contact,players)=>{
  const calibration=calibrateLofted(choice),ball=ballBody.translation(),moving=ballBody.linvel();
  const impulse=calibration?.impulseNs??choice.impulseNs;
  return nativeGroundPassContactDirectionAllowed({choice,contact,ballPosition:ballBody.translation(),ballRadiusM})&&
   groundPassClearsShoes({choice,shoes:shoeBridge.shoePoses?.(choice.playerId),shoe:shoeBridge.contactMaterialProfile,
    ballPosition:ball,ballRadiusM})&&
   passClearsBodies({velocity:impulse&&{x:moving.x+impulse.x/ballBody.mass(),y:moving.y+impulse.y/ballBody.mass(),z:moving.z+(impulse.z??0)/ballBody.mass()},
    players:players.filter(p=>Math.hypot(p.x-ball.x,p.y-ball.y)<=PASS_BODY_NEAR_M),ballPosition:ball,ballRadiusM})&&
   nativeLoftedPassContactDirectionAllowed({choice,contact,solver:calibration?shoeBridge.solver?.():null,
    ballPosition:ballBody.translation(),ballVelocity:ballBody.linvel(),ballMassKg:ballBody.mass(),calibration});
 };
 if(typeof canonicalBodyContacts!=='boolean'||canonicalBodyContacts&&
    (!physicalBodyGuardEnabled||!Array.isArray(activePlayerIds)||!activePlayerIds.length||
     !Array.isArray(shoeBridge?.physicalColliderIds)||
     shoeBridge.physicalColliderIds.length!==activePlayerIds.length||
     activePlayerIds.some(id=>!shoeBridge.physicalColliderIds.includes(id))||
     shoeBridge.physicalShoeColliderCount!==2*activePlayerIds.length))
  throw new TypeError('Canonical action contacts require the actual paired native participant source');
 if(typeof nativeActionPolicy!=='boolean'||(nativeActionPolicy&&(!allowPhysicalCarry||!physicalBodyGuardEnabled||!Array.isArray(activePlayerIds)||smallSidedDecisionContext!==null||isolatedDribbleContext!==null||isolatedPassSide!==null||isolatedCrossSide!==null||isolatedShotSide!==null||keeperSingleShotSide!==null||blockShotSide!==null||interceptionPassSide!==null)))throw new TypeError('Native action policy requires guarded physical participants without isolated overrides');
 if(activePlayerIds!==null&&(!Array.isArray(activePlayerIds)||
    activePlayerIds.length<1||(activePlayerIds.length>7&&!(nativeActionPolicy&&activePlayerIds.length===22))||
    new Set(activePlayerIds).size!==activePlayerIds.length))
  throw new TypeError('Small-sided active physical shoe set is invalid');
 if(interceptionPassSide!==null&&(!['home','away'].includes(interceptionPassSide)||activePlayerIds?.length!==3||
   !activePlayerIds.includes(interceptionPassSide+'-10')||!activePlayerIds.includes(interceptionPassSide+'-9')||
   !activePlayerIds.includes((interceptionPassSide==='home'?'away':'home')+'-2')||isolatedPassSide!==null||isolatedCrossSide!==null||isolatedShotSide!==null||isolatedDribbleContext!==null||smallSidedDecisionContext!==null||allowPhysicalCarry||(physicalBodyGuardEnabled&&!canonicalBodyContacts)))throw new TypeError('Interception pass requires exactly two teammates and one opponent');
 if(isolatedPassSide!==null&&(
    !['home','away'].includes(isolatedPassSide)||
    activePlayerIds?.length!==2||
    !activePlayerIds.includes(isolatedPassSide+'-10')||
    !activePlayerIds.includes(isolatedPassSide+'-9')||
    allowPhysicalCarry||smallSidedDecisionContext!==null||
    isolatedDribbleContext!==null))
  throw new TypeError('Isolated pass requires exactly two original teammates');
 if(typeof firstTimeShot!=='boolean'||(firstTimeShot&&isolatedShotSide===null))
  throw new TypeError('First-time shot requires native isolated shooter');
 if(!LAB_SHOT_PROFILES.includes(isolatedShotProfile)||(isolatedShotProfile!=='power'&&isolatedShotSide===null))
  throw new TypeError('Locked shot profile requires isolated native shooter');
 if(isolatedShotSide!==null&&(
    !['home','away'].includes(isolatedShotSide)||activePlayerIds?.length!==1||
    !activePlayerIds.includes(isolatedShotSide+'-10')||isolatedPassSide!==null||
    isolatedCrossSide!==null||allowPhysicalCarry||smallSidedDecisionContext!==null||
    isolatedDribbleContext!==null||(physicalBodyGuardEnabled&&!canonicalBodyContacts)))
  throw new TypeError('Isolated shot requires one original shooter and no opponents');
 if(isolatedCrossSide!==null&&(
    !['home','away'].includes(isolatedCrossSide)||activePlayerIds?.length!==2||
    !activePlayerIds.includes(isolatedCrossSide+'-10')||
    !activePlayerIds.includes(isolatedCrossSide+'-9')||
    isolatedPassSide!==null||allowPhysicalCarry||smallSidedDecisionContext!==null||
    isolatedDribbleContext!==null||
    (physicalBodyGuardEnabled&&!canonicalBodyContacts)))
  throw new TypeError('Isolated cross requires exactly two original teammates');
 if(blockShotSide!==null&&(!['home','away'].includes(blockShotSide)||!physicalBodyGuardEnabled||activePlayerIds?.length!==3||!activePlayerIds.includes(blockShotSide+'-10')||!activePlayerIds.includes((blockShotSide==='home'?'away':'home')+'-2')||!activePlayerIds.includes((blockShotSide==='home'?'away':'home')+'-1')||keeperSingleShotSide!==null||isolatedPassSide!==null||interceptionPassSide!==null||isolatedDribbleContext!==null||smallSidedDecisionContext!==null||isolatedShotSide!==null||isolatedCrossSide!==null))throw new TypeError('Block exercise requires original guarded shooter, defender and keeper');
 if(keeperSingleShotSide!==null&&(!['home','away'].includes(keeperSingleShotSide)||
    !physicalBodyGuardEnabled||activePlayerIds?.length!==2||!activePlayerIds.includes(keeperSingleShotSide+'-10')||
    !activePlayerIds.includes((keeperSingleShotSide==='home'?'away':'home')+'-1')))
  throw new TypeError('Directed keeper duel requires original guarded 1v1 actors');
 if(typeof physicalBodyGuardEnabled!=='boolean'||
    (physicalBodyGuardEnabled&&activePlayerIds===null))
  throw new TypeError('Native body contact requires genuine small-sided shoe source');
 if(smallSidedDecisionContext!==null&&(
    activePlayerIds===null||allowPhysicalCarry!==true||
    typeof smallSidedDecisionContext!=='object'||
    !['home','away'].includes(smallSidedDecisionContext.attackingSide)||
    typeof smallSidedDecisionContext.situationId!=='string'||
    !Number.isSafeInteger(smallSidedDecisionContext.variantIndex)||
    smallSidedDecisionContext.variantIndex<1||smallSidedDecisionContext.collective!==undefined||
    smallSidedDecisionContext.variantIndex>29))
  throw new TypeError('Seeded contextual LAB choice needs an active real physical shoe set');
 if(isolatedDribbleContext!==null&&(
    !['home','away'].includes(isolatedDribbleContext?.attackingSide)||
    !['dribble-1v1','carry-solo'].includes(isolatedDribbleContext?.situationId)||
    !Number.isSafeInteger(isolatedDribbleContext?.variantIndex)||
    isolatedDribbleContext.variantIndex<0||isolatedDribbleContext.variantIndex>29||
    activePlayerIds===null||activePlayerIds.length!==(isolatedDribbleContext.situationId==='carry-solo'?1:2)||
    !activePlayerIds.includes(isolatedDribbleContext.attackingSide+'-10')||
    (isolatedDribbleContext.situationId==='dribble-1v1'&&!activePlayerIds.includes((isolatedDribbleContext.attackingSide==='home'?'away':'home')+'-2'))||
    allowPhysicalCarry!==true))
  throw new TypeError('Isolated dribble requires paired genuine Rapier shoes');
 if(!ballBody||typeof ballBody.translation!=='function'||
    typeof ballBody.linvel!=='function'||
    typeof ballBody.applyImpulse!=='function'||
    !shoeBridge||typeof shoeBridge.snapshot!=='function'||
    typeof ballRadiusM!=='number'||!Number.isFinite(ballRadiusM)||
    ballRadiusM<0.05||ballRadiusM>0.2||
    typeof allowPhysicalCarry!=='boolean')
  throw new TypeError('Private Rapier body and live shoe source required');
 // Legacy fixture options are validated above and translated once into
 // a common constraint. Calibration, receiving cushion, and the original
 // exclusive physical impulse gate remain shared and unchanged.
 const restriction=isolatedPassSide!==null?createNativeActionRestriction({action:'pass',actorId:isolatedPassSide+'-10',recipientId:isolatedPassSide+'-9',vertical:'ground'}):
  isolatedCrossSide!==null?createNativeActionRestriction({action:'cross',actorId:isolatedCrossSide+'-10',recipientId:isolatedCrossSide+'-9',vertical:'lofted'}):
  isolatedShotSide!==null?createNativeActionRestriction({action:'shot',actorId:isolatedShotSide+'-10'}):null;
 let tick=0,lastActionTick=-UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS;
 let action=null,audit=null,closed=false,lastSharedCarry=null,ballSpells=null;
 let firstCushion=null;
 if(typeof latestLabDynamics!=='boolean')throw new TypeError('Boolean current LAB dynamics required');
 const sharedDynamics=latestLabDynamics||interceptionPassSide!==null||isolatedPassSide!==null||isolatedCrossSide!==null||isolatedShotSide!==null;
 // Internal staged integration gate. The core will supply its actual grass
 // resistance once native receiving movement is wired; no archived path.
 if(groundLeadDecelerationMps2!==null&&(!Number.isFinite(groundLeadDecelerationMps2)||groundLeadDecelerationMps2<=0||!sharedDynamics||interceptionPassSide!==null||(!nativeActionPolicy&&isolatedPassSide===null)))throw new TypeError('Current native ground lead context required');
 if(!['legacy','motion','cushion'].includes(groundControlMode)||
    groundControlMode!=='legacy'&&groundLeadDecelerationMps2===null)
  throw new TypeError('Graded ground control requires current native ground lead context');
 // Preserve the original historical admission checks above. Modern delivery
 // needs the paired physical source and no research control override.
 if(canonicalBehaviorProfile===null?canonicalGroundLeadDecelerationMps2!==null:
    canonicalBehaviorProfile!==CANONICAL_BEHAVIOR_PROFILE||!canonicalBodyContacts||!sharedDynamics||
    !Number.isFinite(canonicalGroundLeadDecelerationMps2)||canonicalGroundLeadDecelerationMps2<=0||
    groundControlMode!=='legacy')
  throw new TypeError('Canonical delivery requires original physical source and no historical control override');
 const effectiveGroundLeadDecelerationMps2=canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?
  canonicalGroundLeadDecelerationMps2:groundLeadDecelerationMps2;
 const terminalBudget=canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&keeperSingleShotSide!==null?
  createNativeTerminalActionBudget({actorId:keeperSingleShotSide+'-10'}):null;
 const modernBehavior=canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE;
 const contestScope=!modernBehavior?null:blockShotSide!==null?Object.freeze({kind:'shot',
  actorId:blockShotSide+'-10',defenderId:(blockShotSide==='home'?'away':'home')+'-2',
  keeperId:(blockShotSide==='home'?'away':'home')+'-1'}):interceptionPassSide!==null?Object.freeze({kind:'pass',
  actorId:interceptionPassSide+'-10',defenderId:(interceptionPassSide==='home'?'away':'home')+'-2',
  recipientId:interceptionPassSide+'-9'}):null;
 const carryScope=!modernBehavior||isolatedDribbleContext===null?null:createNativeCarryRequest({
  actorId:isolatedDribbleContext.attackingSide+'-10',
  opponentId:isolatedDribbleContext.situationId==='carry-solo'?null:(isolatedDribbleContext.attackingSide==='home'?'away':'home')+'-2',
  directed:isolatedDribbleContext.directed===true});
 let pendingDelivery=null,latestCushion=null,interceptionPhase='ready',blockShotTaken=false,sequenceDeliveryApplied=false;
 let firstReceiverChoice=null,firstReceiverTap=null;
 const ensureOpen=()=>{if(closed)throw new Error('Physical action executor disposed');};
 function apply(nextTick,playerFrame,{
  suppressOriginalAction=false,suppressPhysicalBodyContact=false,priorNativeBallVelocity=null,priorNativeBall=null,duelTransition=null,collectiveControl=null,canonicalControl=null,offsideRule=false,keeperDistribution=null,attackPolarity=1,aerialEvidence=null,aerialConflict=false
 }={}){
  ensureOpen();
  validateAttackPolarity(attackPolarity);
  if(attackPolarity!==1&&(!nativeActionPolicy||activePlayerIds?.length!==22))
   throw new TypeError('Reversed executor requires all native full-field participants');
  if(firstTimeShot&&(!priorNativeBallVelocity||!['x','y','z'].every(k=>Number.isFinite(priorNativeBallVelocity[k]))))
   throw new TypeError('First-time shot requires real pre-step velocity');
  if(typeof suppressOriginalAction!=='boolean'||
     typeof suppressPhysicalBodyContact!=='boolean'||
     (suppressPhysicalBodyContact&&!physicalBodyGuardEnabled))
   throw new TypeError('Physical body-contact guard only in opt-in small-sided source');
  const contact=shoeBridge.snapshot();
  if(!Number.isSafeInteger(nextTick)||nextTick!==tick+1||
     !contact||contact.version!==FOOT_CONTACT_VERSION||
     contact.tick!==nextTick)
   throw new RangeError('Current genuine shoe event tick required');
  if(modernBehavior?(!canonicalControl||canonicalControl.tick!==nextTick-1||canonicalControl.officialPossession!==false||
    !['controlled','loose'].includes(canonicalControl.kind)||canonicalControl.kind==='controlled'&&!activePlayerIds.includes(canonicalControl.playerId)||
    (nativeActionPolicy&&canonicalControl!==collectiveControl)):canonicalControl!==null)
   throw new TypeError('Current original native control receipt required by executor');
  const terminalBudgetDenied=terminalBudget!==null&&contact.started.some(id=>!terminalBudget.permitsActor(id));
  if(terminalBudgetDenied)suppressOriginalAction=true;
  // This is called solely by the core after its single Rapier world.step().
  // In the optional GAMEPLAY intent mode, the football remains dynamic but
  // native shoe colliders are non-interacting and cannot masquerade as START.
  if(pendingDelivery&&priorNativeBall)pendingDelivery=nativeDeliveryFlight(pendingDelivery,priorNativeBall,ballRadiusM);
  // Same private executor, same original ball. The core supplies actual
  // post-step head evidence from the guarded body source; never a caller
  // requested action or a second ball. No shoe action on the same contact.
  if(aerialEvidence!==null){
   if(!nativeActionPolicy||!physicalBodyGuardEnabled||!Array.isArray(aerialEvidence)||typeof aerialConflict!=='boolean'||
      aerialEvidence.some(s=>!['me-628-native-aerial-head-v1',NATIVE_AERIAL_CONTROL_VERSION].includes(s.version)||s.tick!==nextTick||
       !activePlayerIds.includes(s.actorId)||s.sameOriginalRapierWorld!==true||
       s.actualNativeSolverContact!==s.contact||s.contactStarted&&!s.contact))
    throw new TypeError('Current native head solver evidence required');
   const heads=aerialEvidence.filter(s=>s.contact);
   if(heads.length){
    const exclusive=exclusiveNativeAerialStart(aerialEvidence,contact.started,contact.active,aerialConflict);
    let result=null;
    const head=heads[0],actor=playerFrame.players.find(p=>p.id===head.actorId&&p.team===head.team&&p.role!=='goalkeeper');
    if(!actor||playerFrame.tick!==nextTick)throw new TypeError('Canonical native header actor required');
    if(!suppressOriginalAction&&exclusive===head&&keeperDistribution===null&&nativeSequenceAerialAllowed(aerialSequence,pendingDelivery,head,nextTick)&&
       nextTick-lastActionTick>=UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS){
     const origin=Object.freeze({...ballBody.translation()}),before=Object.freeze({...ballBody.linvel()});
     const control=head.version===NATIVE_AERIAL_CONTROL_VERSION;
     const participants=playerFrame.players.filter(p=>activePlayerIds.includes(p.id));
     const plan=control?null:chooseNativeHeaderIntent(actor,origin,before,offsideRule?withoutOffsideMates(actor,origin,participants,attackPolarity):participants,attackPolarity,fundamentalMask,{fullField:modernBehavior&&activePlayerIds?.length===22});
     const mass=ballBody.mass();
     if(control){
      const volley=head.surface==='foot'?chooseNativeVolleyIntent(actor,origin,head.incomingVelocity,playerFrame.players.filter(p=>activePlayerIds.includes(p.id)),attackPolarity,fundamentalMask):null;
      const raw=volley&&Number.isFinite(mass)&&mass>0?{x:mass*(volley.desiredVelocity.x-before.x),y:mass*(volley.desiredVelocity.y-before.y),z:mass*(volley.desiredVelocity.z-before.z)}:null;
      const norm=raw?Math.hypot(raw.x,raw.y,raw.z):0;
      if(volley&&permits('volley')&&norm>0.025){
       const scale=Math.min(1,12/norm),impulseNs=Object.freeze({x:raw.x*scale,y:raw.y*scale,z:raw.z*scale});
       ballBody.applyImpulse(impulseNs,true);
       result=Object.freeze({version:NATIVE_AERIAL_CONTROL_VERSION,tick:nextTick,playerId:actor.id,team:actor.team,
        action:'shot',shotProfile:'volley',surface:'foot',recipientId:null,origin,incomingVelocity:head.incomingVelocity,before,after:Object.freeze({...ballBody.linvel()}),
        target:volley.target,impulseNs,nativeExclusiveAerialControlStart:true,nativeVolley:true,actualNativeSolverContact:true,sameOriginalRapierWorld:true,
        appliedByRapier:true,actualPhysicsImpulseApplied:true,officialMatchAction:false,officialPossession:false});
       lastActionTick=nextTick;
      }
      const cushion=result?null:planNativeAerialCushion({surface:head.surface,incoming:head.incomingVelocity,velocity:before,massKg:mass,actor,
       wantedDirection:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?chooseReceivingDirection({receiver:actor,attackPolarity,
        opponents:playerFrame.players.filter(x=>x.team!==actor.team&&(activePlayerIds===null||activePlayerIds.includes(x.id)))}):null});
      if(cushion&&permits('aerial-control')){
       ballBody.applyImpulse(cushion.impulseNs,true);
       result=Object.freeze({version:NATIVE_AERIAL_CONTROL_VERSION,tick:nextTick,playerId:actor.id,team:actor.team,
        action:'aerial-control',surface:head.surface,recipientId:null,origin,before,after:Object.freeze({...ballBody.linvel()}),
        impulseNs:cushion.impulseNs,nativeExclusiveAerialControlStart:true,actualNativeSolverContact:true,sameOriginalRapierWorld:true,
        appliedByRapier:true,actualPhysicsImpulseApplied:true,officialMatchAction:false,officialPossession:false});
       lastActionTick=nextTick;
      }
     }else if(plan&&permits('header')&&permits('header-'+plan.action)&&Number.isFinite(mass)&&mass>0){
      const raw={x:mass*(plan.desiredVelocity.x-before.x),y:mass*(plan.desiredVelocity.y-before.y),z:mass*(plan.desiredVelocity.z-before.z)};
      const norm=Math.hypot(raw.x,raw.y,raw.z),scale=Math.min(1,5/Math.max(norm,1e-9));
      if(norm>0.025){
       const impulseNs=Object.freeze({x:raw.x*scale,y:raw.y*scale,z:raw.z*scale});
       ballBody.applyImpulse(impulseNs,true);
       result=Object.freeze({version:'me-628-native-header-action-v1',tick:nextTick,playerId:actor.id,team:actor.team,
        action:plan.action,recipientId:plan.recipientId,target:plan.target,
        ...(plan.action==='pass'?{passTarget:Object.freeze({recipientId:plan.recipientId})}:{}),
        impulseNs,origin,before,after:Object.freeze({...ballBody.linvel()}),
        nativeExclusiveHeadStart:true,actualNativeSolverContact:true,sameOriginalRapierWorld:true,
        appliedByRapier:true,actualPhysicsImpulseApplied:true,officialMatchAction:false,officialPossession:false});
       lastActionTick=nextTick;
      }
     }
    }
    pendingDelivery=null;latestCushion=null;
    if(result?.action==='pass')pendingDelivery={kind:'pass',tick:nextTick,actorId:result.playerId,
     recipientId:result.recipientId,team:result.team,airborne:true,descending:result.after.z<0,lofted:true,source:'native-head-contact',actualPhysicsImpulseApplied:true};
    tick=nextTick;action=result;audit=Object.freeze({tick,originalRapierBall:true,nativeHeadContacts:heads.length,
     selectedIntent:result!==null,officialMatchAction:false,noActionReason:result?null:'head-contact-not-exclusive-or-not-eligible'});
    return Object.freeze({tick,action,audit});
   }
  }
  // No caller-selected action, injected START, custom impulse or player ID.
  // After the isolated exercise's single action, its recipient keeps
  // playing the ball under the common carry rules; nobody passes again.
  const restrictedDeliveryApplied=modernBehavior&&restriction!==null&&lastActionTick>=0;
  const followOnCarry=restrictedDeliveryApplied&&nativeFollowOnCarryMask(fundamentalMask,restriction,contact.started[0]??null).includes('carry');
  const input={
   tick:nextTick,
   contactStarted:contact.started,contactActive:contact.active,
   playerFrame,ballPosition:ballBody.translation(),
   ballVelocity:ballBody.linvel(),ballRadiusM,lastActionTick,
   allowPhysicalCarry:allowPhysicalCarry||followOnCarry,isolatedDribbleContext,pairedPhysicalSource:contact.nativePairedFeet!==undefined
  };
  // How long this player has been working the ball. A challenge in between
  // does not give him his time back; losing it for long enough does.
  if(modernBehavior&&activePlayerIds?.length===22&&contact.started.length===1){
   const actorId=contact.started[0],spell=ballSpells?.[actorId];
   const sinceTick=ballSpellContinues(ballSpells,actorId,nextTick)?spell.sinceTick:nextTick;
   ballSpells={...ballSpells,[actorId]:{sinceTick,lastTick:nextTick}};
   input.ballHeldTicks=nextTick-sinceTick;
  }
  const gates=inspectPhysicalActionRejection(input);
  // When the private B06b match is PAUSED for a real referee-issued
  // restart, advance this same original executor's tick but do not
  // apply an unrelated uniform impulse over the authentic kickoff.
  // Solo Carry has two REAL native collider sources. The actor-level START
  // is insufficient for an impulse when both shoes touch simultaneously:
  // require one (and only one) actual native foot START and active shoe.
  const solo=isolatedDribbleContext?.situationId==='carry-solo';
  const soloActorId=solo?isolatedDribbleContext.attackingSide+'-10':null;
  const isolatedNativeShoeSourceValid=!solo||(
   (contact.nativePairedFeet?.[soloActorId]??contact.nativeSoloFeet)?.independentColliders===2&&
   hasExclusiveNativeShoeStart(contact,soloActorId));
  const pairedSourceValid=contact.nativePairedFeet===undefined||hasExclusiveNativeShoeStart(contact,contact.started[0]);
  const selectChoice=unplayable=>suppressOriginalAction||suppressPhysicalBodyContact||
   !isolatedNativeShoeSourceValid||!pairedSourceValid?null:
   selectUniformAutonomousContactAction({...input,...(unplayable?{unplayable}:{}),activePlayerIds,allowedFundamentals:restrictedDeliveryApplied?nativeFollowOnCarryMask(fundamentalMask,restriction,contact.started[0]):
     nativeSequenceGroundMask(fundamentalMask,aerialSequence,contact.started[0],sequenceDeliveryApplied),requiredLoftedProfile:aerialSequence?.profile??null,
    nativeCarryParameters:contact.nativePairedFeet!==undefined?{
     ...(playerFrame.soloCarryPhase?.lockedPhase?{
      playerAttributes:playerFrame.soloCarryPhase.carryPlayerAttributes
     }:{}),
      // Current collective Solo Carry has no isolatedDribbleContext.
      // Scope the unlocked profile to the sole active native participant;
      // keep archived/fixed selection and independent START gates intact.
      ...(nativeActionPolicy&&activePlayerIds?.length===1&&activePlayerIds[0]===contact.started[0]&&
       playerFrame.soloCarryPhase?.lockedPhase===undefined&&
       playerFrame.soloCarryPhase?.carryPlayerAttributes?{playerAttributes:playerFrame.soloCarryPhase.carryPlayerAttributes}:{}),
      // Selection follows the existing exclusive START checks.
     // The independent final post-solver direction gate is unchanged.
     contactShoe:contact.nativePairedFeet[contact.started[0]]?.exclusiveFootPosition??null
    }:null,
    smallSidedDecisionContext:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?null:smallSidedDecisionContext,
    isolatedDribbleContext:modernBehavior?null:isolatedDribbleContext,
    keeperSingleShotSide:modernBehavior?null:keeperSingleShotSide,duelTransition,collectiveControl,nativeActionPolicy,attackPolarity,
    ...(weightedGroundPasses?{groundFirst:true}:{}),
    ...(modernBehavior?{canonicalControl,offsideRule,carryRequest:carryScope,playerObjectives,
     contestRequest:contestScope===null?null:createNativeContestRequest({...contestScope,
      phase:contestScope.kind==='shot'?(blockShotTaken?'flight':'ready'):interceptionPhase})}:{}),
    interceptionContext:modernBehavior||interceptionPassSide===null?null:{side:interceptionPassSide,phase:interceptionPhase},
    blockContext:modernBehavior||blockShotSide===null?null:{side:blockShotSide,shotTaken:blockShotTaken},
     ...(modernBehavior&&restriction!==null&&!restrictedDeliveryApplied?
      {actionRestriction:restriction,restrictionAppliedActions:0}:{})});
  let selectedChoice=selectChoice(null);
  const refineChoice=()=>effectiveGroundLeadDecelerationMps2!==null&&selectedChoice?.action==='pass'&&selectedChoice.passTarget?.deliveryProfile!=='lofted'&&
   !(!weightedGroundPasses&&canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&selectedChoice.decisionContext?.rule==='native-permitted-contested-pass')&&
   contact.nativePairedFeet!==undefined&&(weightedGroundPasses?input.ballPosition.z<=WEIGHTED_PASS_BOUNCE.heightM&&Math.abs(input.ballVelocity.z)<=WEIGHTED_PASS_BOUNCE.verticalMps:
    Math.abs(input.ballPosition.z-ballRadiusM)<=0.02&&Math.abs(input.ballVelocity.z)<=0.25)?
   refineNativeGroundPassTarget(selectedChoice,{players:playerFrame.players.filter(p=>activePlayerIds.includes(p.id)),
    ball:input.ballPosition,velocity:input.ballVelocity,spin:ballBody.angvel(),limits:PLAYER_KINEMATIC_LIMITS,
    deceleration:effectiveGroundLeadDecelerationMps2,ballMassKg:ballBody.mass(),ballRadiusM,ballInertiaKgM2:ballBody.principalInertia().x,attackPolarity,
    ...(weightedGroundPasses?{weighted:true}:{})}):selectedChoice;
  let originalChoice=refineChoice();
  // In a full match a pass his touching shoe cannot send is not a decision
  // yet: he looks for the next option with the same real contact. Every
  // physical gate below still judges the final choice.
  if(modernBehavior&&activePlayerIds?.length===22&&originalChoice?.action==='pass'){
   const shoe=contact.nativePairedFeet?.[originalChoice.playerId]?.exclusiveFootPosition,ball=ballBody.translation();
   const unplayable={lofted:false,recipientIds:[],away:shoe?{x:ball.x-shoe.x,y:ball.y-shoe.y}:null,
    toward:{x:originalChoice.impulseNs.x,y:originalChoice.impulseNs.y}};
   for(let look=0;look<PASS_SECOND_LOOKS&&originalChoice?.action==='pass'&&!passLeavesShoe(originalChoice,contact,playerFrame.players);look++){
    if(originalChoice.passTarget?.deliveryProfile==='lofted')unplayable.lofted=true;
    else unplayable.recipientIds.push(originalChoice.recipientId);
    selectedChoice=selectChoice(unplayable);
    originalChoice=refineChoice();
   }
  }
  let orientedCandidate=null,orientedDelivery=null,groundReceivingOrientation=null,groundReceivingOrientationRejected=false;
  if(pendingDelivery&&!nativePendingDeliveryValid(pendingDelivery,nextTick,{shoeStarts:contact.started,shoeActive:contact.active,conflict:suppressPhysicalBodyContact||suppressOriginalAction}))pendingDelivery=null;
  if(sharedDynamics&&pendingDelivery&&nextTick>pendingDelivery.tick){
   const d=pendingDelivery,pos=ballBody.translation(),v=ballBody.linvel();
   const eligible=nativeDeliveryGroundReceptionEligible(d);
   if(contact.started.length){
    // First subsequent native contact consumes the delivery, even an
    // interruption or ambiguous contact. No later assisted trap.
    pendingDelivery=null;
    // Combining attackers may play the arriving ball first time.
    const firstTime=nativePlayerObjective(playerObjectives,d.recipientId)==='combine-and-shoot'&&FIRST_TIME_RULES.includes(selectedChoice?.decisionContext?.rule);
    if(eligible&&!firstTime&&permits('reception')&&!suppressOriginalAction&&!suppressPhysicalBodyContact&&
       contact.started.length===1&&contact.active.length===1&&
       contact.started[0]===d.recipientId&&contact.active[0]===d.recipientId&&pairedSourceValid){
     const p=playerFrame.players.find(x=>x.id===d.recipientId);
     const opponents=playerFrame.players.filter(x=>x.team!==p.team&&
      (activePlayerIds===null||activePlayerIds.includes(x.id)));
     // Authenticate the actual body facing at the native shoe START.
     // A rear contact still belongs to the solver, never to an assisted trap.
     const groundPass=d.kind==='pass'&&!d.lofted;
     if(groundPass){
      groundReceivingOrientation=inspectGroundReceivingOrientation(p,pos);
      groundReceivingOrientationRejected=groundReceivingOrientation?.allowed!==true;
     }
     if(!groundReceivingOrientationRejected){
      const measured={
       ballVelocity:v,playerVelocity:{x:p.vx,y:p.vy},ballCentreZ:pos.z,
       ballRadiusM,ballMassKg:ballBody.mass(),
       realBallPlayerGapM:Math.hypot(pos.x-p.x,pos.y-p.y),
       ballPosition:pos,receiverPosition:p,shoePosition:contact.nativePairedFeet?.[p.id]?.exclusiveFootPosition??footProxyTransform(p),
       attackingSide:p.team,deliveryKind:d.kind,opponents
      };
      orientedCandidate=calculateNativeDeliveryFirstTouch(measured,{
        groundPass,mode:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?'contextual':groundControlMode,
        wantedDirection:chooseReceivingDirection({receiver:p,opponents,attackPolarity})});
     }
     if(orientedCandidate)orientedDelivery=d;
    }
   }else{
    pendingDelivery=nativeDeliveryFlight(d,{position:pos,velocity:v},ballRadiusM);
   }
  }
  // Full match: whoever meets a ball he does not have yet, with room around
  // him, softens the touch and keeps it near. Same real shoe START, same
  // measured first touch as a received pass; under pressure he may still play.
  if(weightedGroundPasses&&activePlayerIds?.length===22&&!orientedCandidate&&!groundReceivingOrientationRejected&&pairedSourceValid&&
     permits('reception')&&permits('carry')&&!suppressOriginalAction&&!suppressPhysicalBodyContact&&
     contact.started.length===1&&contact.active.length===1&&contact.started[0]===contact.active[0]&&selectedChoice?.action!=='shot'){
   const p=playerFrame.players.find(x=>x.id===contact.started[0]),held=canonicalControl??collectiveControl,pos=ballBody.translation();
   const opponents=playerFrame.players.filter(x=>x.team!==p?.team&&activePlayerIds.includes(x.id));
   if(p&&p.role!=='goalkeeper'&&activePlayerIds.includes(p.id)&&!(held?.kind==='controlled'&&held.playerId===p.id)&&!held?.keeperHold&&!(input.ballHeldTicks>LOOSE_TOUCH_FRESH_TICKS)&&
      opponents.every(q=>Math.hypot(q.x-pos.x,q.y-pos.y)>LOOSE_TOUCH_ROOM_M)&&inspectGroundReceivingOrientation(p,pos)?.allowed===true){
    orientedCandidate=calculateNativeDeliveryFirstTouch({ballVelocity:ballBody.linvel(),playerVelocity:{x:p.vx,y:p.vy},ballCentreZ:pos.z,
     ballRadiusM,ballMassKg:ballBody.mass(),realBallPlayerGapM:Math.hypot(pos.x-p.x,pos.y-p.y),ballPosition:pos,receiverPosition:p,
     shoePosition:contact.nativePairedFeet?.[p.id]?.exclusiveFootPosition??footProxyTransform(p),attackingSide:p.team,deliveryKind:'pass',opponents},
     {groundPass:true,mode:'contextual',wantedDirection:chooseReceivingDirection({receiver:p,opponents,attackPolarity})});
    if(orientedCandidate)orientedDelivery={kind:'loose',recipientId:p.id,team:p.team};
   }
  }
  // M27 is triggered ONLY on an existing genuine second shoe START with
  // an existing original clearance selected by the unchanged policy.
  // It changes whether to APPLY that impulse; never manufactures one.
  if(pairedSourceValid&&!orientedCandidate&&
     firstCushion&&!firstReceiverChoice&&
     nextTick>firstCushion.tick&&
     originalChoice?.action==='clearance'&&
     originalChoice.playerId===null&&
     contact.started.length===1&&contact.active.length===1&&
     contact.started[0]===null&&contact.active[0]===null){
   const receiver=playerFrame?.players?.find(p=>p.id===null);
   const opposition=playerFrame?.players?.filter(p=>p.team!==null);
   firstReceiverChoice=choosePhysicalReceiverSecondTouch({
    tick:nextTick,actorId:null,originalChoice,
    realNativeStarts:contact.started,realNativeActive:contact.active,
    ballPosition:ballBody.translation(),ballVelocity:ballBody.linvel(),
    receiver,realOpponents:opposition,verifiedEarlierCushion:firstCushion
   });
  }
  const deferOriginal=firstReceiverChoice?.tick===nextTick&&
   firstReceiverChoice.decision==='defer-clearance-to-keep-ball-near';
  // M30 exclusively uses this real second Rapier START after M27 defers.
  const tapCandidate=permits('carry')&&deferOriginal?
   calculatePhysicalReceiverReleaseTap({
    choice:firstReceiverChoice,earlierCushion:firstCushion,
    nativeStarts:contact.started,nativeActive:contact.active,
    ballPosition:ballBody.translation(),ballVelocity:ballBody.linvel(),
    receiver:playerFrame?.players?.find(p=>p.id===null),
    opponents:playerFrame?.players?.filter(p=>p.team!==null),
    ballRadiusM
   }):null;
  // M25 preempts same-tick action for cushioning. M27 may instead
  // defer an ORIGINAL second-touch clearance with zero additional impulse.
  // Filter existing action authority; never invent a contact or impulse.
  const restrictionRejected=!evaluateNativeActionRestriction(restriction,originalChoice,lastActionTick>=0?1:0)&&
   !(restrictedDeliveryApplied&&nativeFollowOnCarryAllowed(fundamentalMask,restriction,originalChoice));
  const fundamentalRejected=originalChoice!==null&&(!nativePhysicalActionAllowed(fundamentalMask,originalChoice)||!nativeSequenceDeliveryAllowed(aerialSequence,originalChoice)&&
   !(sequenceDeliveryApplied&&nativeFollowOnCarryAllowed(fundamentalMask,aerialSequence,originalChoice)));
  const carrySpacingRejected=contact.nativePairedFeet!==undefined&&
   !nativeOpenCarrySpacingAllowed({choice:originalChoice,lastCarry:lastSharedCarry,lastActionTick,tick:nextTick});
  const passContactDirectionRejected=!nativeGroundPassContactDirectionAllowed({
   choice:originalChoice,contact,ballPosition:ballBody.translation(),ballRadiusM});
  const proposedLoftedCalibration=calibrateLofted(originalChoice);
  const loftedContactDirectionRejected=!nativeLoftedPassContactDirectionAllowed({
   choice:originalChoice,contact,solver:proposedLoftedCalibration?shoeBridge.solver?.():null,
   ballPosition:ballBody.translation(),ballVelocity:ballBody.linvel(),ballMassKg:ballBody.mass(),calibration:proposedLoftedCalibration});
  const brakeSample={choice:originalChoice,contact,ballPosition:ballBody.translation(),
   ballVelocity:ballBody.linvel(),ballMassKg:ballBody.mass(),ballRadiusM};
  const carryBrakeReason=nativeCarryBrakeContactRejection(brakeSample);
  const carryBrakeRejected=carryBrakeReason!==null;
  const brakeEvidence=originalChoice?.action==='carry'&&
   originalChoice.decisionContext?.nativeCarryTouch?.carryIntent?.stop===true?
   Object.freeze({reason:carryBrakeReason,playerId:originalChoice.playerId,
    shoe:contact.nativePairedFeet?.[originalChoice.playerId]?.exclusiveFootPosition??null,
    ballPosition:Object.freeze({...brakeSample.ballPosition}),ballVelocity:Object.freeze({...brakeSample.ballVelocity}),
    impulse:originalChoice.impulseNs??null,ballMassKg:brakeSample.ballMassKg,ballRadiusM}):null;
  const carryDirectionRejected=!nativeExplicitCarryDirectionAllowed({choice:originalChoice,contact,
   ballPosition:ballBody.translation(),ballRadiusM});
  const originalChosen=orientedCandidate||deferOriginal||restrictionRejected||fundamentalRejected||carrySpacingRejected||passContactDirectionRejected||loftedContactDirectionRejected||carryBrakeRejected||carryDirectionRejected?null:originalChoice;
  const chosen=originalChosen;
  if(chosen&&terminalBudget!==null&&!terminalBudget.permitsActor(chosen.playerId))
   throw new Error('Native terminal action budget exhausted before physical application');
  if(chosen&&(!gates.passedInputGates||!pairedSourceValid||
     gates.actorId!==chosen.playerId||
     !contact.started.includes(chosen.playerId)||
     contact.started.length!==1||contact.active.length!==1||
     contact.active[0]!==chosen.playerId))
   throw new Error('Rapier exclusive START and original action gates disagree');
  const currentAudit=Object.freeze({
   ...gates,actionSelected:chosen!==null,
   ...(brakeEvidence?{carryBrakeContactEvidence:brakeEvidence}:{}),
   ...(groundReceivingOrientation||groundReceivingOrientationRejected?{groundReceivingOrientation,groundReceivingOrientationRejected}:{}),
   noActionReason:chosen?null:suppressPhysicalBodyContact?
    'small-sided-native-body-ball-contact-no-extra-shoe-impulse':
    terminalBudgetDenied?'native-terminal-action-budget-exhausted':suppressOriginalAction?
    'b06b-referee-physical-dead-ball-original-action-suppressed':
    !isolatedNativeShoeSourceValid?'solo-ambiguous-real-foot-contact':
    !pairedSourceValid&&contact.started.length?'native-paired-foot-contact-not-exclusive':groundReceivingOrientationRejected?
    'native-ground-reception-rear-orientation':orientedCandidate?
    'current-lab-oriented-first-touch-preempts-uniform-action':(deferOriginal?'m27-native-decision-defers-original-clearance':
    fundamentalRejected?'native-fundamental-not-permitted':restrictionRejected?(restriction.action==='pass'?'isolated-pass-one-original-ground-pass-only':
     restriction.action==='cross'?'isolated-cross-one-original-lofted-cross-only':'isolated-shot-one-original-shot-only'):
    carrySpacingRejected?'native-open-carry-shared-spacing':
     passContactDirectionRejected?'native-ground-pass-ray-through-contact-shoe':
     loftedContactDirectionRejected?'native-lofted-pass-launch-into-contact-manifold':
     carryBrakeRejected?'native-carry-brake-contact-direction-unavailable':
     carryDirectionRejected?'native-carry-explicit-heading-contact-direction-unavailable':(gates.firstFailedGate??'not-selected-after-input-gates'))
  });
  let applied=null;
  if(chosen){
   // The only new physics write; same body and SAME post-collision tick
   // as the original #481, never a future/replayed intent.
   // PASS-01 DEV-only pace candidate after owner visual QA. The prior
   // arrival times 1.77/2.37/3.45s at 6/12/20m were too conservative.
   // Use a simple continuous distance-based boost, bounded even outside
   // the three staged distances. Direction, native START, ground/ball
   // properties and simulation clock are unchanged. This is provisional.
   const loftedCalibration=chosen.action==='pass'&&chosen.passTarget?.deliveryProfile==='lofted'?proposedLoftedCalibration:null;
   if(chosen.passTarget?.deliveryProfile==='lofted'&&!loftedCalibration)throw new Error('Lofted pass outside bounded physical launch envelope');
   const passCalibration=sharedDynamics&&chosen.action==='pass'&&chosen.passTarget&&!loftedCalibration?Object.freeze({
    source:chosen.passTarget.leadTarget?'shared-ground-lead-distance-candidate-v1':'isolated-ground-pass-distance-candidate-v3',
    distanceM:chosen.passTarget.leadTarget?.distanceM??chosen.passTarget.distanceM,
    scale:nativeGroundPassDistanceScale(chosen.passTarget.leadTarget?.distanceM??chosen.passTarget.distanceM),
    originalImpulseNs:chosen.impulseNs,
    officialMatchAction:false
   }):null;
   // CROSS-01: preserve M33 direction and loft; ideal range estimates
   // only the initial impulse. Never steer or teleport the live ball.
   const crossCalibration=sharedDynamics&&chosen.action==='cross'&&chosen.crossTarget?
    calculateNativeCrossImpulse({origin:ballBody.translation(),massKg:ballBody.mass(),target:chosen.crossTarget,originalImpulseNs:chosen.impulseNs,
     profile:selectNativeCrossProfile(fundamentalMask,aerialSequence?.crossProfile??aerialSequence?.surface??null)}):null;
   if(sharedDynamics&&chosen.action==='cross'&&!crossCalibration)throw new Error('Cross outside permitted delivery envelope');
   const shotCalibration=sharedDynamics&&chosen.action==='shot'&&chosen.shotTarget?
     calculateCurrentLabShotCalibration({target:chosen.shotTarget,position:ballBody.translation(),
      velocity:ballBody.linvel(),massKg:ballBody.mass(),ballRadiusM,originalImpulseNs:chosen.impulseNs,
       profile:blockShotSide===chosen.team?'low':isolatedShotProfile,
       ...(chosen.shotTarget.keeperDuelMinimumLaneClearanceM!==undefined?
        {minimumPowerLaneClearanceM:chosen.shotTarget.keeperDuelMinimumLaneClearanceM}:{}),
       ...(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&
        chosen.decisionContext?.rule==='native-permitted-contested-shot'?
        {requestedTargetY:chosen.shotTarget.targetY}:{}),
       opponents:playerFrame.players.filter(p=>p.team!==chosen.team&&!chosen.shotTarget.beatenOpponentIds?.includes(p.id)&&
         (activePlayerIds===null||activePlayerIds.includes(p.id))&&
         (canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE||blockShotSide!==chosen.team||p.role==='goalkeeper'))}):null;
    if(isolatedShotProfile==='tap-in'&&!shotCalibration)throw new Error('Tap-in contact outside calibrated low finishing envelope');
    if(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&chosen.decisionContext?.rule==='native-permitted-contested-shot'&&!shotCalibration)
     throw new Error('Contested low shot requires its original admitted aim and measured geometry');
     const impulse=loftedCalibration?loftedCalibration.impulseNs:shotCalibration?shotCalibration.impulseNs:crossCalibration?Object.freeze({
    x:chosen.impulseNs.x*crossCalibration.scale,
    y:chosen.impulseNs.y*crossCalibration.scale,
    z:chosen.impulseNs.z*crossCalibration.scale
   }):passCalibration?Object.freeze({
    x:chosen.impulseNs.x*passCalibration.scale,
    y:chosen.impulseNs.y*passCalibration.scale,z:0
   }):contact.nativePairedFeet!==undefined?chosen.impulseNs:chosen.impulseNs;
   ballBody.applyImpulse(impulse,true);
   let carrySpin=null;
    if(chosen.action==='carry'&&contact.nativePairedFeet!==undefined&&chosen.decisionContext?.nativeCarryTouch?.rollingContact===true){
     const before=Object.freeze({...ballBody.angvel()});
     const plan=planNativeCarryRollingTorque({impulseNs:impulse,position:ballBody.translation(),
      velocity:ballBody.linvel(),angularVelocity:before,principalInertia:ballBody.principalInertia(),ballRadiusM,
      brake:chosen.decisionContext?.nativeCarryTouch?.carryIntent?.stop===true});
     if(plan){
      ballBody.applyTorqueImpulse(plan.torqueImpulseNms,true);
      carrySpin=Object.freeze({...plan,realPreAngularVelocity:before,realPostAngularVelocity:Object.freeze({...ballBody.angvel()}),nativeContactOnly:true});
     }
    }
    let passSpin=null;
    if(weightedGroundPasses&&chosen.action==='pass'&&chosen.passTarget?.leadTarget?.source===WEIGHTED_GROUND_PASS_SOURCE){
     passSpin=planNativeRollingPassTorque({impulseNs:impulse,velocity:ballBody.linvel(),angularVelocity:ballBody.angvel(),
      principalInertia:ballBody.principalInertia(),ballRadiusM});
     if(passSpin)ballBody.applyTorqueImpulse(passSpin.torqueImpulseNms,true);
    }
    let shotSpin=null;
   if(shotCalibration?.targetAngularVelocity){
    const before=ballBody.angvel(),inertia=ballBody.principalInertia(),target=shotCalibration.targetAngularVelocity;
    const torque={x:(target.x-before.x)*inertia.x,y:(target.y-before.y)*inertia.y,z:(target.z-before.z)*inertia.z};
    const norm=Math.hypot(...Object.values(torque)),limit=shotCalibration.profile==='low'?1.2:shotCalibration.profile==='tap-in'?0.40:0.25;
    const scale=norm>limit?limit/norm:1;
    const torqueImpulseNms=Object.freeze({x:torque.x*scale,y:torque.y*scale,z:torque.z*scale});
    ballBody.applyTorqueImpulse(torqueImpulseNms,true);
    shotSpin=Object.freeze({torqueImpulseNms,angularVelocity:Object.freeze({...ballBody.angvel()}),nativeContactOnly:true});
   }
   applied=Object.freeze({
    ...chosen,
    impulseNs:impulse,
    ...(loftedCalibration?{nativeLoftedPassCalibration:loftedCalibration}:{}),
    ...(passCalibration?{isolatedGroundPassCalibration:passCalibration}:{}),
    ...(crossCalibration?{isolatedCrossCalibration:crossCalibration}:{}),
    ...(shotCalibration?{labShotCalibration:shotCalibration,labShotSpin:shotSpin}:{}),
     ...(carrySpin?{nativeCarrySpin:carrySpin}:{}),
     ...(passSpin?{nativePassSpin:passSpin}:{}),
     ...(firstTimeShot&&shotCalibration?{firstTimeShotEvidence:Object.freeze({
      source:'first-time-native-shoe-v1',priorNativeBallVelocity:Object.freeze({...priorNativeBallVelocity}),
      postSolverVelocity:shotCalibration.preImpulseVelocity,
      appliedImpulseNs:impulse,postStrikeVelocity:Object.freeze({...ballBody.linvel()}),
      ballMassKg:ballBody.mass(),nativeExclusiveShoeStart:true,officialGoal:false,
      ...(contact.nativePairedFeet?{contactFoot:contact.nativePairedFeet[chosen.playerId].started[0],contactFootPosition:contact.nativePairedFeet[chosen.playerId].exclusiveFootPosition}:{})
     })}:{}),
    ...(chosen.action==='carry'&&contact.nativePairedFeet!==undefined?{nativeShoeContactVerified:true}:{}),

    appliedByRapier:true,
    actionSource:'internal-uniform-22-player-ai',
    actualPhysicsImpulseApplied:true
   });
   lastActionTick=nextTick;
   // Sending the ball away ends his spell on it.
   if(ballSpells?.[chosen.playerId]&&chosen.action!=='carry'){const {[chosen.playerId]:_ended,...rest}=ballSpells;ballSpells=rest;}
   lastSharedCarry=chosen.action==='carry'&&chosen.decisionContext?.nativeCarryTouch?.phaseProposal?{actorId:chosen.playerId,tick:nextTick}:null;
  }
  if(orientedCandidate){
   const d=orientedDelivery,before=Object.freeze({...ballBody.linvel()});
   const preSpin=Object.freeze({...ballBody.angvel()});
   ballBody.applyImpulse(orientedCandidate.impulseNs,true);
   const spinCushion=calculateLowCrossSpinCushion({
    angularVelocity:preSpin,principalInertia:ballBody.principalInertia(),
    ballRadiusM,linearImpulseNs:Math.hypot(...Object.values(orientedCandidate.impulseNs)),
    outgoingVelocity:ballBody.linvel()
   });
   if(spinCushion)ballBody.applyTorqueImpulse(spinCushion.torqueImpulseNms,true);
   latestCushion=Object.freeze({...orientedCandidate,
    version:CURRENT_LAB_DYNAMICS_VERSION,tick:nextTick,actorId:d.recipientId,team:d.team,
    ...(d.kind==='loose'?{deliveryKind:'loose'}:d.kind==='pass'?{originalPassTick:d.tick,originalPassActorId:d.actorId}:
     {originalCrossTick:d.tick,originalCrossActorId:d.actorId}),
    spinCushion,realPreAngularVelocity:preSpin,realPostAngularVelocity:Object.freeze({...ballBody.angvel()}),
    nativeExclusiveShoeStart:true,originalRapierBallBody:true,
    ...(groundReceivingOrientation?{groundReceivingOrientation}:{}),
    actualPhysicsImpulseApplied:true,realPreBallVelocity:before,
    realPostBallVelocity:Object.freeze({...ballBody.linvel()}),
    officialMatchAction:false,officialPossession:false,
    verifiedReception:false,verifiedBallControl:false});
   if(!firstCushion&&(isolatedPassSide!==null||isolatedCrossSide!==null||
      (null===d.team&&d.kind==='pass'&&d.actorId===null+'-10'&&d.recipientId===null+'-9')))
    firstCushion=latestCushion;
  }
  if(sharedDynamics&&applied&&['pass','cross'].includes(applied.action)){
   const target=applied.action==='pass'?applied.passTarget:applied.crossTarget;
   if(target?.recipientId){pendingDelivery={kind:applied.action,tick:nextTick,
    actorId:applied.playerId,recipientId:target.recipientId,team:applied.team,
    airborne:false,descending:false,lofted:target.deliveryProfile==='lofted',profile:target.loftedProfile??null,actualPhysicsImpulseApplied:applied.actualPhysicsImpulseApplied===true,
    ...(target.leadTarget?{leadTarget:target.leadTarget}: {})};
    if(aerialSequence!==null)sequenceDeliveryApplied=true;
   }
  }
  if(keeperDistribution!==null){
   const d=keeperDistribution;
   if((!nativeActionPolicy&&canonicalBehaviorProfile!==CANONICAL_BEHAVIOR_PROFILE)||!suppressPhysicalBodyContact||applied||!nativeKeeperDistributionAllowed(fundamentalMask,d,{tick:nextTick,priorHold:(canonicalControl??collectiveControl)?.keeperHold,players:playerFrame.players,activeIds:activePlayerIds}))throw new TypeError('Current authorized confirmed native keeper release required');
   pendingDelivery=null;
   if(d.kind==='pass')pendingDelivery={kind:'pass',tick:nextTick,actorId:d.keeperId,recipientId:d.recipientId,team:d.team,airborne:true,descending:false,lofted:true,source:'native-keeper-grip-release',actualPhysicsImpulseApplied:true};
  }
  if(tapCandidate){
   if(applied!==null||firstReceiverTap||
      !deferOriginal||!gates.passedInputGates||
      gates.actorId!==null)
    throw new TypeError('M30 cannot double-apply an original physical action');
   const before=Object.freeze({...ballBody.linvel()});
   ballBody.applyImpulse(tapCandidate.impulseNs,true);
   const after=Object.freeze({...ballBody.linvel()});
   firstReceiverTap=Object.freeze({
    version:'m30-research-native-release-tap-v1',
    tick:nextTick,originalDecisionTick:firstReceiverChoice.tick,
    actorId:null,team:null,priorCushionTick:firstCushion.tick,
    nativeExclusiveShoeStart:true,actualPhysicsImpulseApplied:true,
    originalClearanceSuppressed:true,...tapCandidate,
    impulseMagnitudeNs:Math.hypot(
     tapCandidate.impulseNs.x,tapCandidate.impulseNs.y),
    realPreBallVelocity:before,realPostBallVelocity:after,
    officialMatchAction:false,verifiedReception:false,
    verifiedControl:false,officialPossession:false,matchAuthority:false
   });
  }
  terminalBudget?.observe(applied,nextTick);
  if(blockShotSide!==null&&applied?.action==='shot')blockShotTaken=true;
  if(interceptionPassSide!==null){
   if(applied?.action==='pass'&&interceptionPhase==='ready')interceptionPhase='flight';
   else if(applied?.action==='interception'&&interceptionPhase==='flight')interceptionPhase='intercepted';
   else if(applied?.action==='carry'&&interceptionPhase==='intercepted')interceptionPhase='collected';
   // A real shoe contact by the defender already ends the pass, even when
   // both feet touch the ball and no additional impulse is authorized.
   else if(modernBehavior&&interceptionPhase==='flight'&&contact.started.includes(contestScope.defenderId))interceptionPhase='intercepted';
   else if(interceptionPhase==='flight'&&contact.started.includes(interceptionPassSide+'-9'))interceptionPhase='received';
  }
  tick=nextTick;action=applied;audit=currentAudit;
  return Object.freeze({tick,action,audit});
 }
 function clearForDeadBall(currentTick){
  ensureOpen();
  if(!nativeActionPolicy||tick!==currentTick||tick<1)throw new TypeError('Current native action tick required for dead ball');
  pendingDelivery=null;latestCushion=null;action=null;
  lastSharedCarry=null;ballSpells=null;
  lastActionTick=tick-UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS;
 }
 return Object.freeze({
  apply,clearForDeadBall,
  canonicalFutureStateSnapshot:()=>{ensureOpen();return structuredClone({tick,lastActionTick,action,audit,lastSharedCarry,...(ballSpells?{ballSpells}:{}),
   actualPriorPass:null,interrupted:false,firstCushion,pendingDelivery,latestCushion,interceptionPhase,blockShotTaken,
   restriction,contestScope,carryScope,effectiveGroundLeadDecelerationMps2,
   sequenceDeliveryApplied,firstReceiverChoice,firstReceiverTap,terminalBudget:terminalBudget?.snapshot()??null});},
  actionSnapshot:()=>{ensureOpen();return action;},
  groundLeadDeliverySnapshot:()=>{ensureOpen();const d=pendingDelivery;
   if(effectiveGroundLeadDecelerationMps2===null||!d?.leadTarget||d.kind!=='pass'||d.lofted||d.airborne||d.actualPhysicsImpulseApplied!==true)return null;
   return Object.freeze({...d,source:'native-executor-pending-ground-lead',observationTick:tick,ballRadiusM,decelerationMps2:effectiveGroundLeadDecelerationMps2});
  },
  rejectionSnapshot:()=>{ensureOpen();return audit;},
  cushionSnapshot:()=>{ensureOpen();return firstCushion;},
  latestReceptionSnapshot:()=>{ensureOpen();return latestCushion;},
  receiverChoiceSnapshot:()=>{ensureOpen();return firstReceiverChoice;},
  receiverTapSnapshot:()=>{ensureOpen();return firstReceiverTap;},
  dispose:()=>{closed=true;}
 });
}
