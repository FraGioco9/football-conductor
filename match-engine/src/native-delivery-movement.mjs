// SE-04B.7: live delivery movement proposals, shared by every native
// roster. No LAB identity or physical authority enters this function.
import {observePendingNativeGroundReception} from './native-ground-lead-pass.mjs';
import {planNativeDefensiveIntervention,isNativeRecoveryLocked} from './isolated-dribble-touches.mjs';
import {NATIVE_AERIAL_APPROACH_HEIGHTS,selectNativeCrossProfile,nativeCrossTargetHeight} from './native-fundamental-mask.mjs';
import {planNativeDescendingDeliveryTarget,planNativePermittedAerialContest} from './small-sided-lab-scenarios.mjs';

export function observeNativeDeliveryMovement({perception,collective=false,collectiveControl=null,
 priorGroundLeadDelivery=null,tick,ball,ballPosition,realBallVelocity,defensiveMask,aerialSurfaces,
 crossSurface=null,attackPolarity=1,restart=false,limits}={}){
  // Actual delivery provenance permits trajectory-based positioning for
  // any active outfielder. It does not manufacture a block or interception.
  const nativeDeliveryPlans={};
  const groundReceivingFacing=new Map();
  const delivery=collectiveControl?.delivery;
  if(perception){
   const observed=observePendingNativeGroundReception({delivery:priorGroundLeadDelivery,tick,ball:ballPosition,
    velocity:realBallVelocity,perception,collective,control:collectiveControl,
    restart,limits,
    isRecoveryLocked:id=>isNativeRecoveryLocked(collectiveControl,id,tick+1)});
   if(observed?.plan)nativeDeliveryPlans[observed.receiverId]=observed.plan;
   if(observed?.facing)groundReceivingFacing.set(observed.receiverId,observed.facing);
  }
  if(collective&&collectiveControl.kind==='loose'&&delivery&&Number.isSafeInteger(delivery.tick)&&tick>=delivery.tick&&tick-delivery.tick<180){
   const attacker=perception.find(delivery.playerId,delivery.team);
   const recipient=perception.find(delivery.recipientId,delivery.team);
   // Predict the descending crossing point from the live ball, not the
   // fixture. The receiving player runs there using normal acceleration.
   if((delivery.kind==='cross'||delivery.lofted===true)&&recipient&&[ballPosition.z,realBallVelocity.z].every(Number.isFinite)){
    const preferred=delivery.lofted===true&&aerialSurfaces.includes('foot')?'foot':aerialSurfaces[0];
    const crossProfile=delivery.kind==='cross'?selectNativeCrossProfile(defensiveMask,crossSurface):null;
    const h=crossProfile&&crossProfile!=='landing'?nativeCrossTargetHeight(crossProfile,ballPosition.z):NATIVE_AERIAL_APPROACH_HEIGHTS[preferred]??(delivery.lofted===true?0.85:1.95);
    const target=planNativeDescendingDeliveryTarget(ball,ballPosition,realBallVelocity,h);
    if(target)nativeDeliveryPlans[recipient.id]=Object.freeze({kind:'aerial-approach',plan:Object.freeze({target})});
   }
   if(attacker)for(const defender of perception.outfield.filter(p=>p.team!==attacker.team)){
    const plan=planNativeDefensiveIntervention({attacker,recipient,defender,ballPosition,ballVelocity:realBallVelocity,context:delivery.kind,attackPolarity,allowedFundamentals:defensiveMask});
    if(plan?.decision?.plan)nativeDeliveryPlans[defender.id]=plan.decision;
   }
  }
  if(collective&&collectiveControl?.kind==='loose'&&aerialSurfaces.length){
   const aerial=planNativePermittedAerialContest(perception.active.filter(p=>!isNativeRecoveryLocked(collectiveControl,p.id,tick+1)),ballPosition,realBallVelocity,aerialSurfaces);
   for(const [id,plan] of Object.entries(aerial))if(!nativeDeliveryPlans[id]){
    let receivePlan=plan;
    // A slow, descending loose ball is received in front of the body,
    // not by running underneath its centre. The direction comes from
    // the original player-to-ball geometry, not the LAB or team.
    if(plan.surface==='foot'&&Math.hypot(realBallVelocity.x,realBallVelocity.y)<2){
     const actor=perception.active.find(p=>p.id===id);
     const dx=plan.target.x-actor.x,dy=plan.target.y-actor.y,gap=Math.hypot(dx,dy);
     if(gap>0.05){
      const offset=Math.min(0.42,gap);
      receivePlan=Object.freeze({...plan,target:Object.freeze({x:plan.target.x-dx/gap*offset,y:plan.target.y-dy/gap*offset})});
     }
    }
    nativeDeliveryPlans[id]=Object.freeze({kind:receivePlan.kind,plan:receivePlan});
   }
  }
  return Object.freeze({plans:Object.freeze(nativeDeliveryPlans),facing:groundReceivingFacing});
}
