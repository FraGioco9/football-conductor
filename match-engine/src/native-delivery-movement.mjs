// SE-04B.7: live delivery movement proposals, shared by every native
// roster. No LAB identity or physical authority enters this function.
import {observePendingNativeGroundReception} from './native-ground-lead-pass.mjs';
import {planNativeDefensiveIntervention,isNativeRecoveryLocked} from './isolated-dribble-touches.mjs';
import {isNativeAfterControl} from './solo-carry-phases.mjs';
import {NATIVE_AERIAL_APPROACH_HEIGHTS,selectNativeCrossProfile,nativeCrossTargetHeight} from './native-fundamental-mask.mjs';
import {planNativeBodyDrop,planNativeDescendingDeliveryTarget,planNativePermittedAerialContest} from './native-aerial-movement.mjs';

export function observeNativeDeliveryMovement({perception,collective=false,sharedControl=false,collectiveControl=null,
 priorGroundLeadDelivery=null,tick,ball,ballPosition,realBallVelocity,defensiveMask,aerialSurfaces,
 crossSurface=null,attackPolarity=1,restart=false,limits}={}){
  // Actual delivery provenance permits trajectory-based positioning for
  // any active outfielder. It does not manufacture a block or interception.
  const nativeDeliveryPlans={};
  const groundReceivingFacing=new Map();
  const delivery=collectiveControl?.delivery;
  if(perception){
   const observed=observePendingNativeGroundReception({delivery:priorGroundLeadDelivery,tick,ball:ballPosition,
    velocity:realBallVelocity,perception,collective:collective||sharedControl,sharedControl,control:collectiveControl,
    restart,limits,
    isRecoveryLocked:id=>isNativeRecoveryLocked(collectiveControl,id,tick+1)});
   if(observed?.plan)nativeDeliveryPlans[observed.receiverId]=observed.plan;
   if(observed?.facing)groundReceivingFacing.set(observed.receiverId,observed.facing);
  }
  if((collective||sharedControl)&&collectiveControl?.kind==='loose'&&delivery&&Number.isSafeInteger(delivery.tick)&&tick>=delivery.tick&&tick-delivery.tick<180){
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
    if(sharedControl&&isNativeRecoveryLocked(collectiveControl,defender.id,tick+1))continue;
    const plan=planNativeDefensiveIntervention({attacker,recipient,defender,ballPosition,ballVelocity:realBallVelocity,context:delivery.kind,attackPolarity,allowedFundamentals:defensiveMask});
    if(plan?.decision?.plan)nativeDeliveryPlans[defender.id]=plan.decision;
   }
  }
  if((collective||sharedControl)&&collectiveControl?.kind==='loose'&&aerialSurfaces.length){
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
   for(const actor of perception.active){
    const drop=!isNativeAfterControl(actor,collectiveControl)||isNativeRecoveryLocked(collectiveControl,actor.id,tick+1)?null:planNativeBodyDrop(actor,ballPosition,realBallVelocity);
    if(drop)nativeDeliveryPlans[actor.id]=Object.freeze({kind:drop.kind,plan:drop});
   }
  }
  return Object.freeze({plans:Object.freeze(nativeDeliveryPlans),facing:groundReceivingFacing});
}


/** A bounded destination request compiled once from initial actor and
 * exercise intent. It cannot grant an action or change physical state. */
export function createNativeDeliveryRequestProvider(request=null){
 if(request===null)return ()=>null;
 const {mode,actorId,defenderId=null,startTarget,movingReceiver=null,firstTime=false,liveGroundReception=false,liveAerialReception=false,liveRecoveryCarry=false}=request;
 if(!['uncontested','contested-shot','contested-pass'].includes(mode)||
    typeof actorId!=='string'||!actorId||![startTarget?.x,startTarget?.y].every(Number.isFinite)||
    (mode!=='uncontested'&&(typeof defenderId!=='string'||defenderId===actorId))||
    typeof firstTime!=='boolean'||typeof liveGroundReception!=='boolean'||typeof liveAerialReception!=='boolean'||typeof liveRecoveryCarry!=='boolean')
  throw new TypeError('Bounded native delivery movement request required');
 const holdBase=Object.freeze({kind:'hold-base'}),holdCurrent=Object.freeze({kind:'hold-current'});
 const destination=target=>Object.freeze({kind:'destination',target});
 const start=destination(startTarget),run=movingReceiver?destination(movingReceiver.target):null;
 return (player,{released=false,deliveryPending=true,liveDelivery=null,liveCarry=null,blockPhase,interceptionPhase,
  defensiveKind,blockTarget,interceptionTarget,recover}={})=>{
  if(mode==='uncontested'){
   if(firstTime)return holdBase;
   if((liveGroundReception&&liveDelivery?.kind==='ground-receive-approach')||
      (liveAerialReception&&liveDelivery?.kind==='aerial-approach'))return destination(liveDelivery.plan.target);
   if(movingReceiver&&player.id===movingReceiver.receiverId){
    // The pass duty ends when the real delivery does. Ordinary carry and
    // loose-ball movement then apply, exactly as for any other player.
    if(released&&!deliveryPending&&liveRecoveryCarry)return null;
    return released?holdCurrent:run;
   }
   return player.id===actorId?start:holdBase;
  }
  if(mode==='contested-shot'){
   if(player.id===actorId)return blockPhase==='ready'?start:holdCurrent;
   if(player.id===defenderId){
    const live=defensiveKind==='block'?blockTarget:null;
    return live!=null?destination(live):blockPhase==='blocked'?destination(recover()):holdCurrent;
   }
   return null;
  }
  if(player.id===defenderId){
   if(['intercepted','collected'].includes(interceptionPhase))return liveRecoveryCarry?liveCarry?.target?destination(liveCarry.target):null:destination(recover());
   if(interceptionPhase==='flight'){
    const live=defensiveKind==='interception'?interceptionTarget:null;
    return destination(live??recover());
   }
   return holdBase;
  }
  return player.id===actorId&&interceptionPhase==='ready'?start:holdBase;
 };
}


export function createNativeDefensiveDeliveryRequestProvider({kind,actorId,defenderId,recipientId=null,modern=false}={}){
 if(!['shot','pass'].includes(kind)||typeof actorId!=='string'||typeof defenderId!=='string'||actorId===defenderId||
    typeof modern!=='boolean'||kind==='pass'&&typeof recipientId!=='string')
  throw new TypeError('Native defensive delivery participants required');
 return ({players,interceptionState,blockState,ballPosition,ballVelocity,attackPolarity,allowedFundamentals,control=null,observationTick=null})=>{
  if((kind==='shot'?blockState:interceptionState)?.phase!=='flight')return null;
  const delivery=control?.delivery;
  if(modern&&!(Number.isSafeInteger(observationTick)&&control?.tick===observationTick&&
     Number.isSafeInteger(delivery?.tick)&&delivery.tick>0&&delivery.tick<=observationTick&&
     control.kind==='loose'&&delivery.kind===kind&&delivery.playerId===actorId&&
     (kind!=='pass'||delivery.recipientId===recipientId)))return null;
  const defender=players.find(p=>p.id===defenderId),attacker=players.find(p=>p.id===actorId),
   recipient=players.find(p=>p.id===recipientId);
  return {attacker,recipient,defender,ballPosition,ballVelocity,context:kind,attackPolarity,allowedFundamentals};
 };
}
