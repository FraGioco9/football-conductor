// SE-03B: one live tick orchestration, not a second physics engine.
// The original mover and Rapier core own every law, action and contact.
// The explicitly named compatibility inputs preserve the current adapter
// semantics; SE-04 removes scenario-dependent selection of those inputs.
const contextKeys=new Set([
 'priorRealPass','priorRealTap','realBallVelocity','priorKeeperRebound',
 'keeperCloseDown','directedDribble','duelTransition','interceptionState',
 'blockState','collectiveControl','restartPlacement','attackPolarity',
 'priorNativeAction','carryMovementIntent','priorSoleBrakeObservation',
 'priorGroundLeadDelivery','runningDestinationIntent','restartTakerId','offsideIds'
]);

export function stepCanonicalTick(engine,mover,prior,{
 context={},physicalFrame=true,reconcileBody=false
}={}){
 if(!engine||!mover||!Number.isSafeInteger(prior?.tick)||!prior.ball?.position||
    !context||Object.getPrototypeOf(context)!==Object.prototype||
    Reflect.ownKeys(context).some(key=>!contextKeys.has(key))||
    typeof physicalFrame!=='boolean'||typeof reconcileBody!=='boolean'||
    reconcileBody&&!physicalFrame)
  throw new TypeError('Invalid canonical tick context');
 const {
  priorRealPass=null,priorRealTap=null,realBallVelocity=null,priorKeeperRebound=null,
  keeperCloseDown=false,directedDribble=false,duelTransition=null,interceptionState=null,
  blockState=null,collectiveControl=null,restartPlacement=null,attackPolarity=1,
  priorNativeAction=null,carryMovementIntent=null,priorSoleBrakeObservation=null,
  priorGroundLeadDelivery=null,runningDestinationIntent=null,restartTakerId=null,offsideIds=null
 }=context;
 if(restartPlacement!==null&&!physicalFrame)throw new TypeError('Restart requires physical frame');
 const topology=engine.canonicalPhysicalTopologySnapshot?.()??null;
 const canonicalBodyFeedback=topology!==null&&topology.bodies.length>0;
 if(canonicalBodyFeedback&&!physicalFrame)throw new TypeError('Canonical participants require original physical frame');
 let frame=mover.step(prior.ball.position,priorRealPass,priorRealTap,
   topology!==null&&physicalFrame?prior.ball.velocity:realBallVelocity,
  priorKeeperRebound,keeperCloseDown,directedDribble,duelTransition,interceptionState,
  blockState,collectiveControl,restartPlacement,attackPolarity,priorNativeAction,
  carryMovementIntent,priorSoleBrakeObservation,priorGroundLeadDelivery,
  ...(offsideIds!==null?[runningDestinationIntent,restartTakerId,offsideIds]:restartTakerId!==null?[runningDestinationIntent,restartTakerId]:runningDestinationIntent===null?[]:[runningDestinationIntent]));
 // Exactly one original core step. The current ball-free world has no
 // physical player bridge and must NOT receive a player frame (core guard).
 const physics=physicalFrame?
  restartPlacement===null?engine.step(frame):engine.step(frame,restartPlacement):
  engine.step();
 if(reconcileBody||canonicalBodyFeedback){
  // Post-solver native body response, never an extra world step/impulse.
  mover.reconcileSmallSidedNativeBodyResponse(engine.smallSidedBodyGuardSnapshot());
  frame=mover.snapshot();
  engine.acknowledgeSmallSidedBodyFeedback(frame);
 }
 if(physics.tick!==prior.tick+1||frame.tick!==physics.tick)
  throw new Error('Canonical simulation requires consecutive physical 60Hz ticks');
 return Object.freeze({physics,frame});
}
