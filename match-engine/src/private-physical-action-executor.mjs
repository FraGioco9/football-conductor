import {validateAttackPolarity} from './match-directions.mjs';
import {PLAYER_KINEMATIC_LIMITS} from './player-movement.mjs';
import {nativeGroundPassDistanceScale} from './native-ground-lead-pass.mjs';
import {planNativeAerialCushion,NATIVE_AERIAL_CONTROL_VERSION,exclusiveNativeAerialStart} from './small-sided-native-body-guard.mjs';
// Extracted #481 A4.2b.1 physical impulse boundary.
// A private, opt-in adapter for the SAME Rapier ball body and canonical
// 22-shoe event source. No world, policy/mover override or official results.
import {inspectPhysicalActionRejection,selectUniformAutonomousContactAction,chooseNativeHeaderIntent,chooseNativeVolleyIntent,
 UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS,refineNativeGroundPassTarget}
 from './player-ball-uniform-autonomous-action.mjs';
import {FOOT_CONTACT_VERSION,FOOT_CONTACT_CENTER_HEIGHT_M,footProxyTransform} from './player-foot-contact.mjs';
import {hasExclusiveNativeShoeStart} from './rapier-foot-contact-bridge.mjs';
import {CANONICAL_BEHAVIOR_PROFILE,createNativeContestRequest,createNativeCarryRequest,createNativeTerminalActionBudget,createNativeActionRestriction,evaluateNativeActionRestriction,createNativeFundamentalMask,nativeFundamentalAllowed,nativePhysicalActionAllowed,nativeSequenceDeliveryAllowed,nativeSequenceAerialAllowed,nativeSequenceGroundMask,selectNativeCrossProfile,nativeCrossTargetHeight,nativePendingDeliveryValid,nativeDeliveryFlight,nativeDeliveryGroundReceptionEligible,nativeKeeperDistributionAllowed} from './native-fundamental-mask.mjs';
import {chooseIntentSoloCarryTouch} from './intent-driven-solo-carry.mjs';
import {chooseNativeFixedCarryImpulse}
 from './native-fixed-carry-impulse.mjs';
import {calculateRealReceivingCushion,calculateNativeDeliveryFirstTouch,calculateLowCrossSpinCushion,inspectGroundReceivingOrientation,CURRENT_LAB_DYNAMICS_VERSION}
 from './physical-receiving-cushion-m25.mjs';
import {calculateCurrentLabShotCalibration,LAB_SHOT_PROFILES} from './lab-shot-calibration.mjs';
import {choosePhysicalReceiverSecondTouch}
 from './physical-receiver-choice-m27.mjs';
import {calculatePhysicalReceiverReleaseTap} from './physical-receiver-tap-m30.mjs';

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
export const PRIVATE_PHYSICAL_ACTION_EXECUTOR_VERSION=
 'me-action-foundation-real-shoe-impulse-v1';

// Preserve original research imports; one generic restriction owner.
export {createNativeActionRestriction,evaluateNativeActionRestriction} from './native-fundamental-mask.mjs';
export function createPrivatePhysicalActionExecutor({
 ballBody,shoeBridge,ballRadiusM,allowPhysicalCarry=false,
 researchReceivingCushionSide=null,researchReceivingDecisionSide=null,
 researchReceiverTapSide=null,activePlayerIds=null,
 smallSidedDecisionContext=null,isolatedDribbleContext=null,isolatedPassSide=null,interceptionPassSide=null,isolatedCrossSide=null,isolatedShotSide=null,isolatedShotProfile='power',firstTimeShot=false,
 physicalBodyGuardEnabled=false,canonicalBodyContacts=false,intentDrivenSoloCarry=false,keeperSingleShotSide=null,blockShotSide=null,
 nativeFixedCarryResearch=false,nativeFixedSprintLongStride=false,latestLabDynamics=false,nativeActionPolicy=false,allowedFundamentals=null,aerialSequence=null,
 groundLeadDecelerationMps2=null,groundControlMode='legacy',canonicalBehaviorProfile=null,canonicalGroundLeadDecelerationMps2=null
}={}){
 const fundamentalMask=createNativeFundamentalMask(allowedFundamentals);
 const permits=kind=>nativeFundamentalAllowed(fundamentalMask,kind);
 if(typeof canonicalBodyContacts!=='boolean'||canonicalBodyContacts&&
    (!physicalBodyGuardEnabled||!Array.isArray(activePlayerIds)||!activePlayerIds.length||
     nativeFixedCarryResearch||intentDrivenSoloCarry||
     !Array.isArray(shoeBridge?.physicalColliderIds)||
     shoeBridge.physicalColliderIds.length!==activePlayerIds.length||
     activePlayerIds.some(id=>!shoeBridge.physicalColliderIds.includes(id))||
     shoeBridge.physicalShoeColliderCount!==2*activePlayerIds.length))
  throw new TypeError('Canonical action contacts require the actual paired native participant source');
 if(typeof nativeActionPolicy!=='boolean'||(nativeActionPolicy&&(!allowPhysicalCarry||!physicalBodyGuardEnabled||!Array.isArray(activePlayerIds)||smallSidedDecisionContext!==null||isolatedDribbleContext!==null||isolatedPassSide!==null||isolatedCrossSide!==null||isolatedShotSide!==null||keeperSingleShotSide!==null||blockShotSide!==null||interceptionPassSide!==null||researchReceivingCushionSide!==null||researchReceivingDecisionSide!==null||researchReceiverTapSide!==null)))throw new TypeError('Native action policy requires guarded physical participants without isolated overrides');
 if(typeof nativeFixedSprintLongStride!=='boolean'||
     (nativeFixedSprintLongStride&&!nativeFixedCarryResearch))
  throw new TypeError('Long stride requires isolated real-shoe calibration');
 if(typeof nativeFixedCarryResearch!=='boolean'||
    (nativeFixedCarryResearch&&(
     intentDrivenSoloCarry||
     isolatedDribbleContext?.situationId!=='carry-solo'||
     physicalBodyGuardEnabled)))
  throw new TypeError('Native fixed Carry is limited to genuine isolated shoe input');
 if(typeof intentDrivenSoloCarry!=='boolean'||
    (intentDrivenSoloCarry&&(
     isolatedDribbleContext?.situationId!=='carry-solo'||
     physicalBodyGuardEnabled||researchReceivingCushionSide!==null||
     researchReceivingDecisionSide!==null||researchReceiverTapSide!==null)))
  throw new TypeError('Intent gameplay touch is exclusive to unopposed DEV Carry Solo');
 if(activePlayerIds!==null&&(!Array.isArray(activePlayerIds)||
    activePlayerIds.length<1||(activePlayerIds.length>7&&!(nativeActionPolicy&&activePlayerIds.length===22))||
    new Set(activePlayerIds).size!==activePlayerIds.length))
  throw new TypeError('Small-sided active physical shoe set is invalid');
 if(interceptionPassSide!==null&&(!['home','away'].includes(interceptionPassSide)||activePlayerIds?.length!==3||
   !activePlayerIds.includes(interceptionPassSide+'-10')||!activePlayerIds.includes(interceptionPassSide+'-9')||
   !activePlayerIds.includes((interceptionPassSide==='home'?'away':'home')+'-2')||isolatedPassSide!==null||isolatedCrossSide!==null||isolatedShotSide!==null||isolatedDribbleContext!==null||smallSidedDecisionContext!==null||allowPhysicalCarry||(physicalBodyGuardEnabled&&!canonicalBodyContacts)||researchReceivingCushionSide!==null||researchReceivingDecisionSide!==null||researchReceiverTapSide!==null))throw new TypeError('Interception pass requires exactly two teammates and one opponent');
 if(isolatedPassSide!==null&&(
    !['home','away'].includes(isolatedPassSide)||
    activePlayerIds?.length!==2||
    !activePlayerIds.includes(isolatedPassSide+'-10')||
    !activePlayerIds.includes(isolatedPassSide+'-9')||
    allowPhysicalCarry||smallSidedDecisionContext!==null||
    isolatedDribbleContext!==null||researchReceivingCushionSide!==null||
    researchReceivingDecisionSide!==null||researchReceiverTapSide!==null))
  throw new TypeError('Isolated pass requires exactly two original teammates');
 if(typeof firstTimeShot!=='boolean'||(firstTimeShot&&isolatedShotSide===null))
  throw new TypeError('First-time shot requires native isolated shooter');
 if(!LAB_SHOT_PROFILES.includes(isolatedShotProfile)||(isolatedShotProfile!=='power'&&isolatedShotSide===null))
  throw new TypeError('Locked shot profile requires isolated native shooter');
 if(isolatedShotSide!==null&&(
    !['home','away'].includes(isolatedShotSide)||activePlayerIds?.length!==1||
    !activePlayerIds.includes(isolatedShotSide+'-10')||isolatedPassSide!==null||
    isolatedCrossSide!==null||allowPhysicalCarry||smallSidedDecisionContext!==null||
    isolatedDribbleContext!==null||researchReceivingCushionSide!==null||
    researchReceivingDecisionSide!==null||researchReceiverTapSide!==null||(physicalBodyGuardEnabled&&!canonicalBodyContacts)))
  throw new TypeError('Isolated shot requires one original shooter and no opponents');
 if(isolatedCrossSide!==null&&(
    !['home','away'].includes(isolatedCrossSide)||activePlayerIds?.length!==2||
    !activePlayerIds.includes(isolatedCrossSide+'-10')||
    !activePlayerIds.includes(isolatedCrossSide+'-9')||
    isolatedPassSide!==null||allowPhysicalCarry||smallSidedDecisionContext!==null||
    isolatedDribbleContext!==null||researchReceivingCushionSide!==null||
    researchReceivingDecisionSide!==null||researchReceiverTapSide!==null||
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
    typeof allowPhysicalCarry!=='boolean'||
    (researchReceivingCushionSide!==null&&
     !['home','away'].includes(researchReceivingCushionSide))||
    (researchReceivingCushionSide!==null&&allowPhysicalCarry)||
    (researchReceivingDecisionSide!==null&&(
     !['home','away'].includes(researchReceivingDecisionSide)||
     researchReceivingDecisionSide!==researchReceivingCushionSide))||
    (researchReceiverTapSide!==null&&(
     !['home','away'].includes(researchReceiverTapSide)||
     researchReceiverTapSide!==researchReceivingDecisionSide)))
  throw new TypeError('Private Rapier body and live shoe source required');
 // Legacy fixture options are validated above and translated once into
 // a common constraint. Calibration, receiving cushion, and the original
 // exclusive physical impulse gate remain shared and unchanged.
 const restriction=isolatedPassSide!==null?createNativeActionRestriction({action:'pass',actorId:isolatedPassSide+'-10',recipientId:isolatedPassSide+'-9',vertical:'ground'}):
  isolatedCrossSide!==null?createNativeActionRestriction({action:'cross',actorId:isolatedCrossSide+'-10',recipientId:isolatedCrossSide+'-9',vertical:'lofted'}):
  isolatedShotSide!==null?createNativeActionRestriction({action:'shot',actorId:isolatedShotSide+'-10'}):null;
 let tick=0,lastActionTick=-UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS;
 let action=null,audit=null,closed=false,lastSharedCarry=null;
 let actualPriorPass=null,interrupted=false,firstCushion=null;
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
    groundControlMode!=='legacy'||researchReceivingCushionSide!==null||
    researchReceivingDecisionSide!==null||researchReceiverTapSide!==null)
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
  suppressOriginalAction=false,suppressPhysicalBodyContact=false,priorNativeBallVelocity=null,priorNativeBall=null,duelTransition=null,collectiveControl=null,canonicalControl=null,keeperDistribution=null,attackPolarity=1,aerialEvidence=null,aerialConflict=false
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
  if(intentDrivenSoloCarry){
   if(contact.started.length!==0||contact.active.length!==0||
      contact.nativeSoloFeet?.started.length!==0||
      contact.nativeSoloFeet?.active.length!==0||
      suppressPhysicalBodyContact)
    throw new Error('Intent-driven Solo Carry must not count native shoe contacts');
   const actor=playerFrame?.players?.find(p=>
    p.id===isolatedDribbleContext.attackingSide+'-10');
   if(playerFrame?.tick!==nextTick)
    throw new TypeError('Same-tick original canonical movement required');
   const proposed=suppressOriginalAction||!permits('carry')?null:chooseIntentSoloCarryTouch({
    tick:nextTick,lastTouchTick:lastActionTick,
    attackingSide:isolatedDribbleContext.attackingSide,
    phase:playerFrame.soloCarryPhase?.phase,
    fixedPhaseLab:playerFrame.soloCarryPhase?.lockedPhase!==undefined,
    playerAttributes:playerFrame.soloCarryPhase?.carryPlayerAttributes??null,
    player:actor,
    ballPosition:ballBody.translation(),ballVelocity:ballBody.linvel(),
    ballRadiusM
   });
   let result=null;
   if(proposed){
    ballBody.applyImpulse(proposed.impulseNs,true);
    result=Object.freeze({...proposed,appliedByRapier:true,
     actualPhysicsImpulseApplied:true,
     actionSource:'internal-solo-gameplay-intent',
     physicalTrigger:'live-player-ball-gap-no-shoe-claim',
     decisionContext:Object.freeze({
      intentDrivenSoloCarry:true,nativeShoeStart:false,
      officialMatchAction:false
     })});
    lastActionTick=nextTick;
   }
   tick=nextTick;action=result;
   audit=Object.freeze({
    tick:nextTick,intentDrivenSoloCarry:true,
    originalRapierBall:true,authenticNativeShoeStarts:0,
    selectedIntent:result!==null,officialMatchAction:false,
    noActionReason:result?null:'not-close-or-not-time-for-next-push'
   });
   return Object.freeze({tick,action,audit});
  }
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
     const plan=control?null:chooseNativeHeaderIntent(actor,origin,before,playerFrame.players.filter(p=>activePlayerIds.includes(p.id)),attackPolarity,fundamentalMask);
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
      const cushion=result?null:planNativeAerialCushion({surface:head.surface,incoming:head.incomingVelocity,velocity:before,massKg:mass,actor});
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
  const input={
   tick:nextTick,
   contactStarted:contact.started,contactActive:contact.active,
   playerFrame,ballPosition:ballBody.translation(),
   ballVelocity:ballBody.linvel(),ballRadiusM,lastActionTick,
   allowPhysicalCarry,isolatedDribbleContext,pairedPhysicalSource:contact.nativePairedFeet!==undefined
  };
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
  const selectedChoice=suppressOriginalAction||suppressPhysicalBodyContact||
   !isolatedNativeShoeSourceValid||!pairedSourceValid?null:
   selectUniformAutonomousContactAction({...input,activePlayerIds,allowedFundamentals:nativeSequenceGroundMask(fundamentalMask,aerialSequence,contact.started[0],sequenceDeliveryApplied),requiredLoftedProfile:aerialSequence?.profile??null,
    nativeCarryParameters:contact.nativePairedFeet!==undefined?{
     ...(playerFrame.soloCarryPhase?.lockedPhase?{
      playerAttributes:playerFrame.soloCarryPhase.carryPlayerAttributes,
      ...(nativeFixedCarryResearch?{phase:playerFrame.soloCarryPhase.lockedPhase,nativeFixedSprintLongStride,historicalFixedCarry:true}:{})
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
    ...(modernBehavior?{canonicalControl,carryRequest:carryScope,
     contestRequest:contestScope===null?null:createNativeContestRequest({...contestScope,
      phase:contestScope.kind==='shot'?(blockShotTaken?'flight':'ready'):interceptionPhase})}:{}),
    interceptionContext:modernBehavior||interceptionPassSide===null?null:{side:interceptionPassSide,phase:interceptionPhase},
    blockContext:modernBehavior||blockShotSide===null?null:{side:blockShotSide,shotTaken:blockShotTaken},
     ...(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&restriction!==null?
      {actionRestriction:restriction,restrictionAppliedActions:lastActionTick>=0?1:0}:{})});
  const originalChoice=effectiveGroundLeadDecelerationMps2!==null&&selectedChoice?.action==='pass'&&selectedChoice.passTarget?.deliveryProfile!=='lofted'&&
   !(canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE&&selectedChoice.decisionContext?.rule==='native-permitted-contested-pass')&&
   contact.nativePairedFeet!==undefined&&Math.abs(input.ballPosition.z-ballRadiusM)<=0.02&&Math.abs(input.ballVelocity.z)<=0.25?
   refineNativeGroundPassTarget(selectedChoice,{players:playerFrame.players.filter(p=>activePlayerIds.includes(p.id)),
    ball:input.ballPosition,velocity:input.ballVelocity,spin:ballBody.angvel(),limits:PLAYER_KINEMATIC_LIMITS,
    deceleration:effectiveGroundLeadDecelerationMps2,ballMassKg:ballBody.mass(),ballRadiusM,ballInertiaKgM2:ballBody.principalInertia().x,attackPolarity}):selectedChoice;
  let orientedCandidate=null,orientedDelivery=null,groundReceivingOrientation=null,groundReceivingOrientationRejected=false;
  if(pendingDelivery&&!nativePendingDeliveryValid(pendingDelivery,nextTick,{shoeStarts:contact.started,shoeActive:contact.active,conflict:suppressPhysicalBodyContact||suppressOriginalAction}))pendingDelivery=null;
  if(sharedDynamics&&pendingDelivery&&nextTick>pendingDelivery.tick){
   const d=pendingDelivery,pos=ballBody.translation(),v=ballBody.linvel();
   const eligible=nativeDeliveryGroundReceptionEligible(d);
   if(contact.started.length){
    // First subsequent native contact consumes the delivery, even an
    // interruption or ambiguous contact. No later assisted trap.
    pendingDelivery=null;
    if(eligible&&permits('reception')&&!suppressOriginalAction&&!suppressPhysicalBodyContact&&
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
        groundPass,mode:canonicalBehaviorProfile===CANONICAL_BEHAVIOR_PROFILE?'contextual':groundControlMode});
     }
     if(orientedCandidate)orientedDelivery=d;
    }
   }else{
    pendingDelivery=nativeDeliveryFlight(d,{position:pos,velocity:v},ballRadiusM);
   }
  }
  let researchCandidate=null;
  const side=researchReceivingCushionSide;
  const receiverId=side===null?null:side+'-9';
  if(side!==null&&!sharedDynamics){
   const opposite=side==='home'?'away':'home';
   // An earlier real shoe touch by ANY other player interrupts the original
   // physical pass before this receiver may try a first-touch cushion.
   if(actualPriorPass&&nextTick>actualPriorPass.tick&&
      contact.started.some(id=>id!==receiverId))
    interrupted=true;
   if(permits('reception')&&pairedSourceValid&&actualPriorPass&&!interrupted&&!firstCushion&&
      nextTick>actualPriorPass.tick&&
      contact.started.length===1&&contact.active.length===1&&
      contact.started[0]===receiverId&&
      contact.active[0]===receiverId&&
      (originalChoice===null||originalChoice.playerId===receiverId)){
    const p=playerFrame?.players?.find(x=>x.id===receiverId);
    const opponents=playerFrame?.players?.filter(x=>x.team===opposite);
    if(!p||p.team!==side||!Array.isArray(opponents)||
       opponents.length!==11||![p.x,p.y,p.vx,p.vy].every(Number.isFinite)||
       opponents.some(x=>![x.x,x.y].every(Number.isFinite)))
     throw new TypeError('M25 requires original 22-player current source');
    const position=ballBody.translation(),velocity=ballBody.linvel();
    researchCandidate=calculateRealReceivingCushion({
     ballVelocity:velocity,playerVelocity:p,
     ballCentreZ:position.z,ballRadiusM,
     realBallPlayerGapM:Math.hypot(position.x-p.x,position.y-p.y),
     nearestOpponentM:Math.min(...opponents.map(x=>
      Math.hypot(x.x-p.x,x.y-p.y)))
    });
   }
  }
  // M27 is triggered ONLY on an existing genuine second shoe START with
  // an existing original clearance selected by the unchanged policy.
  // It changes whether to APPLY that impulse; never manufactures one.
  if(pairedSourceValid&&!orientedCandidate&&researchReceivingDecisionSide===side&&
     firstCushion&&!firstReceiverChoice&&
     nextTick>firstCushion.tick&&
     originalChoice?.action==='clearance'&&
     originalChoice.playerId===receiverId&&
     contact.started.length===1&&contact.active.length===1&&
     contact.started[0]===receiverId&&contact.active[0]===receiverId){
   const receiver=playerFrame?.players?.find(p=>p.id===receiverId);
   const opposition=playerFrame?.players?.filter(p=>p.team!==side);
   firstReceiverChoice=choosePhysicalReceiverSecondTouch({
    tick:nextTick,actorId:receiverId,originalChoice,
    realNativeStarts:contact.started,realNativeActive:contact.active,
    ballPosition:ballBody.translation(),ballVelocity:ballBody.linvel(),
    receiver,realOpponents:opposition,verifiedEarlierCushion:firstCushion
   });
  }
  const deferOriginal=firstReceiverChoice?.tick===nextTick&&
   firstReceiverChoice.decision==='defer-clearance-to-keep-ball-near';
  // M30 exclusively uses this real second Rapier START after M27 defers.
  const tapCandidate=permits('carry')&&researchReceiverTapSide===side&&deferOriginal?
   calculatePhysicalReceiverReleaseTap({
    choice:firstReceiverChoice,earlierCushion:firstCushion,
    nativeStarts:contact.started,nativeActive:contact.active,
    ballPosition:ballBody.translation(),ballVelocity:ballBody.linvel(),
    receiver:playerFrame?.players?.find(p=>p.id===receiverId),
    opponents:playerFrame?.players?.filter(p=>p.team!==side),
    ballRadiusM
   }):null;
  // M25 preempts same-tick action for cushioning. M27 may instead
  // defer an ORIGINAL second-touch clearance with zero additional impulse.
  // Filter existing action authority; never invent a contact or impulse.
  const restrictionRejected=!evaluateNativeActionRestriction(restriction,originalChoice,lastActionTick>=0?1:0);
  const fundamentalRejected=originalChoice!==null&&(!nativePhysicalActionAllowed(fundamentalMask,originalChoice)||!nativeSequenceDeliveryAllowed(aerialSequence,originalChoice));
  const carrySpacingRejected=contact.nativePairedFeet!==undefined&&!nativeFixedCarryResearch&&
   !nativeOpenCarrySpacingAllowed({choice:originalChoice,lastCarry:lastSharedCarry,lastActionTick,tick:nextTick});
  const passContactDirectionRejected=!nativeGroundPassContactDirectionAllowed({
   choice:originalChoice,contact,ballPosition:ballBody.translation(),ballRadiusM});
  const proposedLoftedCalibration=originalChoice?.action==='pass'&&originalChoice.passTarget?.deliveryProfile==='lofted'?
   calculateNativeLoftedPassImpulse({origin:ballBody.translation(),velocity:ballBody.linvel(),target:originalChoice.passTarget,massKg:ballBody.mass()}):null;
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
  const originalChosen=orientedCandidate||researchCandidate||deferOriginal||restrictionRejected||fundamentalRejected||carrySpacingRejected||passContactDirectionRejected||loftedContactDirectionRejected||carryBrakeRejected||carryDirectionRejected?null:originalChoice;
  // The *existing* uniform policy and Rapier exclusive shoe START remain
  // the only action authority. Native phase calibration can adjust that
  // action's impulse or decline it, never generate an extra contact/action.
  const commonPhase=originalChosen?.decisionContext?.nativeCarryTouch?.phaseProposal;
  const nativeTune=nativeFixedCarryResearch&&originalChosen?.action==='carry'?
   contact.nativePairedFeet!==undefined?(commonPhase?Object.freeze({source:'authentic-native-two-shoe-calibrated-impulse',...commonPhase,nativeShoeContactVerified:true,originalFootEventOnly:commonPhase.impulseNs===null,noExtraShoeEvent:true,officialPossession:false,originalRapierBall:true}):null):chooseNativeFixedCarryImpulse({
    phase:playerFrame.soloCarryPhase?.lockedPhase,
    playerAttributes:playerFrame.soloCarryPhase?.carryPlayerAttributes,
    player:playerFrame.players.find(p=>p.id===originalChosen.playerId),
    attackingSide:isolatedDribbleContext.attackingSide,
    ballVelocity:ballBody.linvel(),
    verifiedNativeExclusiveShoeStart:
     hasExclusiveNativeShoeStart(contact,soloActorId),
    contactActorId:contact.started[0],
    nativeFixedSprintLongStride,historicalFixedCarry:true
   }):null;
  const chosen=nativeTune?.impulseNs===null?null:originalChosen;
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
    'current-lab-oriented-first-touch-preempts-uniform-action':researchCandidate?
    'experimental-receiving-cushion-preempts-uniform-action':
    deferOriginal?'m27-native-decision-defers-original-clearance':
    fundamentalRejected?'native-fundamental-not-permitted':restrictionRejected?(restriction.action==='pass'?'isolated-pass-one-original-ground-pass-only':
     restriction.action==='cross'?'isolated-cross-one-original-lofted-cross-only':'isolated-shot-one-original-shot-only'):
    carrySpacingRejected?'native-open-carry-shared-spacing':
     passContactDirectionRejected?'native-ground-pass-ray-through-contact-shoe':
     loftedContactDirectionRejected?'native-lofted-pass-launch-into-contact-manifold':
     carryBrakeRejected?'native-carry-brake-contact-direction-unavailable':
     carryDirectionRejected?'native-carry-explicit-heading-contact-direction-unavailable':nativeTune?.impulseNs===null?
     'native-shoe-contact-no-extra-ball-impulse-needed':
    (gates.firstFailedGate??'not-selected-after-input-gates')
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
     profile:selectNativeCrossProfile(fundamentalMask,aerialSequence?.surface??null)}):null;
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
       opponents:playerFrame.players.filter(p=>p.team!==chosen.team&&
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
   }):contact.nativePairedFeet!==undefined?chosen.impulseNs:nativeTune?.impulseNs??chosen.impulseNs;
   ballBody.applyImpulse(impulse,true);
   let carrySpin=null;
    if(chosen.action==='carry'&&contact.nativePairedFeet!==undefined&&
       !nativeFixedCarryResearch&&chosen.decisionContext?.nativeCarryTouch?.rollingContact===true){
     const before=Object.freeze({...ballBody.angvel()});
     const plan=planNativeCarryRollingTorque({impulseNs:impulse,position:ballBody.translation(),
      velocity:ballBody.linvel(),angularVelocity:before,principalInertia:ballBody.principalInertia(),ballRadiusM,
      brake:chosen.decisionContext?.nativeCarryTouch?.carryIntent?.stop===true});
     if(plan){
      ballBody.applyTorqueImpulse(plan.torqueImpulseNms,true);
      carrySpin=Object.freeze({...plan,realPreAngularVelocity:before,realPostAngularVelocity:Object.freeze({...ballBody.angvel()}),nativeContactOnly:true});
     }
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
     ...(firstTimeShot&&shotCalibration?{firstTimeShotEvidence:Object.freeze({
      source:'first-time-native-shoe-v1',priorNativeBallVelocity:Object.freeze({...priorNativeBallVelocity}),
      postSolverVelocity:shotCalibration.preImpulseVelocity,
      appliedImpulseNs:impulse,postStrikeVelocity:Object.freeze({...ballBody.linvel()}),
      ballMassKg:ballBody.mass(),nativeExclusiveShoeStart:true,officialGoal:false,
      ...(contact.nativePairedFeet?{contactFoot:contact.nativePairedFeet[chosen.playerId].started[0],contactFootPosition:contact.nativePairedFeet[chosen.playerId].exclusiveFootPosition}:{})
     })}:{}),
    ...(chosen.action==='carry'&&contact.nativePairedFeet!==undefined?{nativeShoeContactVerified:true}:{}),
    ...(nativeTune?{
     nativeShoeContactVerified:true,
     nativeFixedPhaseCalibration:nativeTune,
     originalNativeActionImpulseNs:chosen.impulseNs,
     carryTarget:Object.freeze({
      ...chosen.carryTarget,
      source:'original-real-shoe-phase-calibrated-impulse',
      impulseMagnitudeNs:Math.hypot(impulse.x,impulse.y,impulse.z),
      nativeShoeContactVerified:true
     }),
     decisionContext:Object.freeze({
      ...chosen.decisionContext,
      nativeRealShoeVerified:true,
      nativeFixedPhaseResearch:playerFrame.soloCarryPhase.lockedPhase,
      noSyntheticContact:true,
      officialMatchAction:false
     })
    }:{}),
    appliedByRapier:true,
    actionSource:nativeTune?
     'native-original-shoe-start-phase-calibration':
     'internal-uniform-22-player-ai',
    actualPhysicsImpulseApplied:true
   });
   lastActionTick=nextTick;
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
    ...(d.kind==='pass'?{originalPassTick:d.tick,originalPassActorId:d.actorId}:
     {originalCrossTick:d.tick,originalCrossActorId:d.actorId}),
    spinCushion,realPreAngularVelocity:preSpin,realPostAngularVelocity:Object.freeze({...ballBody.angvel()}),
    nativeExclusiveShoeStart:true,originalRapierBallBody:true,
    ...(groundReceivingOrientation?{groundReceivingOrientation}:{}),
    actualPhysicsImpulseApplied:true,realPreBallVelocity:before,
    realPostBallVelocity:Object.freeze({...ballBody.linvel()}),
    officialMatchAction:false,officialPossession:false,
    verifiedReception:false,verifiedBallControl:false});
   if(!firstCushion&&(isolatedPassSide!==null||isolatedCrossSide!==null||
      (side===d.team&&d.kind==='pass'&&d.actorId===side+'-10'&&d.recipientId===side+'-9')))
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
  if(side!==null&&!sharedDynamics){
   if(researchCandidate!==null){
    const before=Object.freeze({...ballBody.linvel()});
    // Exactly one bounded REAL counter-impulse on existing Rapier ball.
    // Original uniform response was not applied this tick.
    ballBody.applyImpulse(researchCandidate.impulseNs,true);
    firstCushion=Object.freeze({
     version:'m25-research-first-touch-impulse-v1',
     tick:nextTick,actorId:receiverId,team:side,
     originalPassTick:actualPriorPass.tick,
     originalPassActorId:actualPriorPass.playerId,
     nativeExclusiveShoeStart:true,originalRapierBallBody:true,
     uniformActionSuppressedForSameRealContact:originalChoice!==null,
     actualPhysicsImpulseApplied:true,...researchCandidate,
     realPreBallVelocity:before,
     realPostBallVelocity:Object.freeze({...ballBody.linvel()}),
     officialMatchAction:false,officialPossession:false,
     verifiedReception:false,verifiedBallControl:false
    });
   }
   if(applied?.action==='pass'&&applied.team===side&&
      applied.playerId===side+'-10'&&
      applied.passTarget?.recipientId===receiverId&&!actualPriorPass)
    actualPriorPass=Object.freeze({tick:nextTick,playerId:applied.playerId});
  }
  if(tapCandidate){
   if(applied!==null||researchCandidate!==null||firstReceiverTap||
      !deferOriginal||!gates.passedInputGates||
      gates.actorId!==receiverId)
    throw new TypeError('M30 cannot double-apply an original physical action');
   const before=Object.freeze({...ballBody.linvel()});
   ballBody.applyImpulse(tapCandidate.impulseNs,true);
   const after=Object.freeze({...ballBody.linvel()});
   firstReceiverTap=Object.freeze({
    version:'m30-research-native-release-tap-v1',
    tick:nextTick,originalDecisionTick:firstReceiverChoice.tick,
    actorId:receiverId,team:side,priorCushionTick:firstCushion.tick,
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
   else if(interceptionPhase==='flight'&&contact.started.includes(interceptionPassSide+'-9'))interceptionPhase='received';
  }
  tick=nextTick;action=applied;audit=currentAudit;
  return Object.freeze({tick,action,audit});
 }
 function clearForDeadBall(currentTick){
  ensureOpen();
  if(!nativeActionPolicy||tick!==currentTick||tick<1)throw new TypeError('Current native action tick required for dead ball');
  pendingDelivery=null;latestCushion=null;action=null;
  lastSharedCarry=null;
  lastActionTick=tick-UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS;
 }
 return Object.freeze({
  apply,clearForDeadBall,
  canonicalFutureStateSnapshot:()=>{ensureOpen();return structuredClone({tick,lastActionTick,action,audit,lastSharedCarry,
   actualPriorPass,interrupted,firstCushion,pendingDelivery,latestCushion,interceptionPhase,blockShotTaken,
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
