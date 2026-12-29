// F1-B1: pure predictions only. No Rapier writes, contact authorization,
// movement commands, fixture identity, or possession/completion authority.
import {advanceFreePlayerKinematics} from './individual-kinematics.mjs';
const finite=n=>Number.isFinite(n);
const xy=p=>p&&finite(p.x)&&finite(p.y);
const frozen=Object.freeze;
const fail=reason=>frozen({status:'unavailable',reason});
const inside=(p,x,y)=>Math.abs(p.x)<=x&&Math.abs(p.y)<=y;

// Same distance candidate as the accepted ground-pass executor. Keep the
// existing stationary path byte-for-byte until integration proves parity.
export function nativeGroundPassDistanceScale(distanceM){
 if(!finite(distanceM)||distanceM<0)throw new TypeError('Finite ground pass distance required');
 return Math.max(1.25,Math.min(3.30,1.25+0.10*distanceM));
}
function rollDistance(speed,deceleration,t){
 const elapsed=Math.min(t,speed/deceleration);
 return Math.max(0,speed*elapsed-0.5*deceleration*elapsed*elapsed);
}
// The solver turns a body by at most a quarter of pi per 60 Hz step, so the ball
// cannot roll faster than this: above it the grass brakes it as a skid (contact
// friction 0.55 plus the usual rolling loss). Measured by
// tests/weighted-ground-pass.test.mjs on the real ball.
export const GROUND_BALL_SKID=frozen({rollingMps:Math.PI/4*60*.11,decelerationMps2:.55*9.81+.8});
export function groundSpeedAfter(speed,deceleration,distance){
 const {rollingMps:r,decelerationMps2:s}=GROUND_BALL_SKID;
 const skid=speed>r?(speed*speed-r*r)/(2*s):0;
 if(distance<=skid)return Math.sqrt(speed*speed-2*s*distance);
 const start=Math.min(speed,r);
 return Math.sqrt(Math.max(0,start*start-2*deceleration*(distance-skid)));
}
export function groundLaunchSpeed(arrival,deceleration,distance){
 const {rollingMps:r,decelerationMps2:s}=GROUND_BALL_SKID;
 const roll=arrival<r?(r*r-arrival*arrival)/(2*deceleration):0;
 return distance<=roll?Math.sqrt(arrival*arrival+2*deceleration*distance):
  Math.sqrt(Math.max(arrival,r)**2+2*s*(distance-roll));
}
function skidTime(speed){
 return Math.max(0,speed-GROUND_BALL_SKID.rollingMps)/GROUND_BALL_SKID.decelerationMps2;
}
function groundStopTime(speed,deceleration){
 return skidTime(speed)+Math.min(speed,GROUND_BALL_SKID.rollingMps)/deceleration;
}
function groundSpeedAtTime(speed,deceleration,t){
 const skid=skidTime(speed);
 return t<=skid?speed-GROUND_BALL_SKID.decelerationMps2*t:
  Math.max(0,Math.min(speed,GROUND_BALL_SKID.rollingMps)-deceleration*(t-skid));
}
function groundDistance(speed,deceleration,t){
 const skid=Math.min(t,skidTime(speed));
 return speed*skid-.5*GROUND_BALL_SKID.decelerationMps2*skid*skid+
  (t>skid?rollDistance(Math.min(speed,GROUND_BALL_SKID.rollingMps),deceleration,t-skid):0);
}
function groundTime(speed,deceleration,distance){
 const {rollingMps:r,decelerationMps2:s}=GROUND_BALL_SKID,end=groundSpeedAfter(speed,deceleration,distance);
 return end>=r?(speed-end)/s:skidTime(speed)+(Math.min(speed,r)-end)/deceleration;
}
function inputValid({ball,velocity,receiver,limits,deceleration,maxTimeS,reachToleranceM}){
 return xy(ball)&&xy(velocity)&&xy(receiver)&&finite(receiver.vx)&&finite(receiver.vy)&&
  limits&&[limits.dt,limits.maxSpeed,limits.acceleration,limits.braking,limits.turnRate,limits.maxX,limits.maxY,deceleration,maxTimeS,reachToleranceM].every(n=>finite(n)&&n>0)&&
  maxTimeS<=3&&limits.dt>=1/120&&limits.dt<=1/30&&reachToleranceM<=0.85&&
  inside(receiver,limits.maxX,limits.maxY);
}
// Effective rolling momentum of the existing thin-shell inertia proxy.
// This is an analytical no-obstacle estimate of post-slip rolling motion,
// not a claim about the exact solver's transient or actual arrival tick.
function rollingMomentum(velocity,spin,mass,radius,inertia){
 return {x:mass*velocity.x+inertia/radius*spin.y,y:mass*velocity.y-inertia/radius*spin.x};
}
function atRollingRay(momentum,unit,impulseNs,effectiveMass){
 const across={x:-unit.y,y:unit.x};
 const lateral=momentum.x*across.x+momentum.y*across.y;
 if(Math.abs(lateral)>=impulseNs)return null;
 const forward=Math.sqrt(impulseNs*impulseNs-lateral*lateral);
 const speed=(momentum.x*unit.x+momentum.y*unit.y+forward)/effectiveMass;
 if(!(speed>0))return null;
 return {speed,impulse:frozen({x:unit.x*forward-across.x*lateral,y:unit.y*forward-across.y*lateral,z:0})};
}

// Predict continuation at the recipient's observed pace, constrained by the
// existing free-space kinematics and pitch. The target must still pass the
// caller's shared lane/range policy, not a LAB-specific authorization.
export function planNativeGroundLeadPass(input={}){
 const {ball,velocity,spin,receiver,limits,deceleration,maxTimeS=3,reachToleranceM=0.25,
  ballMassKg:mass,ballRadiusM:radius,ballInertiaKgM2:inertia,baseImpulseNs,
  minDistanceM=3,maxDistanceM=25,isLegalTarget}=input;
 if(!inputValid({ball,velocity,receiver,limits,deceleration,maxTimeS,reachToleranceM})||
    !xy(spin)||![mass,radius,inertia,baseImpulseNs,minDistanceM,maxDistanceM].every(n=>finite(n)&&n>0)||
    minDistanceM>maxDistanceM||typeof isLegalTarget!=='function')return fail('invalid-input');
 const pace=Math.hypot(receiver.vx,receiver.vy);
 if(pace<=0.05)return frozen({status:'stationary',reason:'preserve-existing-ground-pass'});
 if(pace>limits.maxSpeed+1e-8||!inside(ball,limits.maxX,limits.maxY))return fail('outside-model');
 const heading={x:receiver.vx/pace,y:receiver.vy/pace};
 const end=frozen({x:Math.max(-limits.maxX,Math.min(limits.maxX,receiver.x+heading.x*(pace*maxTimeS+1))),
  y:Math.max(-limits.maxY,Math.min(limits.maxY,receiver.y+heading.y*(pace*maxTimeS+1)))});
 const paceLimits={...limits,maxSpeed:pace};
 const momentum=rollingMomentum(velocity,spin,mass,radius,inertia);
 const effectiveMass=mass+inertia/(radius*radius);
 let future={...receiver},best=null;
 for(let k=1;k<=Math.floor(maxTimeS/limits.dt);k++){
  future=advanceFreePlayerKinematics(future,end,paceLimits);
  const t=k*limits.dt,target={x:future.x,y:future.y};
  const dx=target.x-ball.x,dy=target.y-ball.y,distance=Math.hypot(dx,dy);
  if(distance<minDistanceM||distance>maxDistanceM||!isLegalTarget(target))continue;
  const magnitude=baseImpulseNs*nativeGroundPassDistanceScale(distance);
  const launch=atRollingRay(momentum,{x:dx/distance,y:dy/distance},magnitude,effectiveMass);
  if(!launch)continue;
  // Do not accept a ball already predicted to have stopped at arrival.
  if(launch.speed-deceleration*t<=0.04)continue;
  const error=Math.abs(rollDistance(launch.speed,deceleration,t)-distance);
  if(error>reachToleranceM||best&&error>=best.estimatedErrorM)continue;
  best=frozen({status:'candidate',source:'shared-ground-lead-prediction-v1',
   target:frozen(target),recipientPosition:frozen({x:receiver.x,y:receiver.y}),
   estimatedArrivalS:t,estimatedErrorM:error,distanceM:distance,
   estimatedRollingSpeedMps:launch.speed,impulseNs:launch.impulse,
   estimatedOnly:true,officialPassCompleted:false,officialPossession:false});
 }
 return best??fail('no-reachable-legal-meeting-point');
}

// #963: on a full pitch team-mates are spread out, so nobody else stops a pass
// that is struck too hard. Weigh the pass for its distance: pick the
// pace that, after skidding and rolling, still reaches the recipient at a controllable speed, and cancel the
// ball's present motion instead of adding to it. The foot rolls the ball off
// (planNativeRollingPassTorque), so it skids only above the rolling limit. A
// standing recipient gets the ball to feet, a moving one where he is heading.
export const WEIGHTED_GROUND_PASS_SOURCE='shared-weighted-ground-pass-v1';
export const GROUND_PASS_PACE=frozen({arrivalMps:6.5,arrivalPerMetre:.08,maxArrivalMps:8.5,
 minimumArrivalMps:2,maxImpulseNs:2.4*3.30});
export function planWeightedGroundPass(input={}){
 const {ball,velocity,receiver,limits,deceleration,maxTimeS=3,reachToleranceM=0.25,
  ballMassKg:mass,minDistanceM=3,maxDistanceM=25,isLegalTarget}=input;
 if(!inputValid({ball,velocity,receiver,limits,deceleration,maxTimeS,reachToleranceM})||
    ![mass,minDistanceM,maxDistanceM].every(n=>finite(n)&&n>0)||
    minDistanceM>maxDistanceM||typeof isLegalTarget!=='function')return fail('invalid-input');
 const pace=Math.min(limits.maxSpeed,Math.hypot(receiver.vx,receiver.vy)),moving=pace>0.05;
 if(!inside(ball,limits.maxX,limits.maxY))return fail('outside-model');
 const momentum={x:mass*velocity.x,y:mass*velocity.y};
 const pass=target=>{
  const dx=target.x-ball.x,dy=target.y-ball.y,distance=Math.hypot(dx,dy);
  if(distance<minDistanceM||distance>maxDistanceM||!isLegalTarget(target))return null;
  const arrival=Math.min(GROUND_PASS_PACE.maxArrivalMps,GROUND_PASS_PACE.arrivalMps+GROUND_PASS_PACE.arrivalPerMetre*distance);
  const unit={x:dx/distance,y:dy/distance};
  let speed=groundLaunchSpeed(arrival,deceleration,distance);
  let impulse={x:mass*speed*unit.x-momentum.x,y:mass*speed*unit.y-momentum.y,z:0};
  if(Math.hypot(impulse.x,impulse.y)>GROUND_PASS_PACE.maxImpulseNs){
   // The foot cannot turn the ball that hard: strike as hard as allowed.
   const launch=atRollingRay(momentum,unit,GROUND_PASS_PACE.maxImpulseNs,mass);
   if(!launch||groundSpeedAfter(launch.speed,deceleration,distance)<GROUND_PASS_PACE.minimumArrivalMps)return null;
   speed=launch.speed;impulse=launch.impulse;
  }
  if(Math.hypot(impulse.x,impulse.y)<=1e-6)return null;
  const time=groundTime(speed,deceleration,distance);
  return {target,distance,speed,impulse,time};
 };
 const result=(p,error)=>frozen({status:'candidate',source:WEIGHTED_GROUND_PASS_SOURCE,
  target:frozen({x:p.target.x,y:p.target.y}),recipientPosition:frozen({x:receiver.x,y:receiver.y}),
  estimatedArrivalS:p.time,estimatedErrorM:error,distanceM:p.distance,estimatedRollingSpeedMps:p.speed,
  impulseNs:frozen(p.impulse),estimatedOnly:true,officialPassCompleted:false,officialPossession:false});
 if(moving){
  const heading={x:receiver.vx/pace,y:receiver.vy/pace},reach=pace*maxTimeS+1;
  const end=frozen({x:Math.max(-limits.maxX,Math.min(limits.maxX,receiver.x+heading.x*reach)),
   y:Math.max(-limits.maxY,Math.min(limits.maxY,receiver.y+heading.y*reach))});
  const paceLimits={...limits,maxSpeed:pace};
  let future={...receiver},best=null;
  for(let k=1;k<=Math.floor(maxTimeS/limits.dt);k++){
   future=advanceFreePlayerKinematics(future,end,paceLimits);
   const p=pass({x:future.x,y:future.y});
   if(!p)continue;
   const error=Math.abs(p.time-k*limits.dt)*pace;
   if(error<=reachToleranceM&&(!best||error<best.error))best={p,error};
  }
  if(best)return result(best.p,best.error);
 }
 const feet=pass({x:receiver.x,y:receiver.y});
 return feet?result(feet,0):fail('no-legal-weighted-pass');
}

// After the actual release, forecast from the measured rolling ball again.
// No old lead target steers the ball; the caller must use the existing mover.
// Search a bounded sequence of future samples, simulate free kinematics
// toward each candidate, and return the earliest reachable point.
export function planNativeGroundReceiverApproach(input={}){
 const {ball,velocity,receiver,limits,deceleration,maxTimeS=3,reachToleranceM=0.25,isLegalTarget}=input;
 if(!inputValid({ball,velocity,receiver,limits,deceleration,maxTimeS,reachToleranceM})||
    typeof isLegalTarget!=='function')return fail('invalid-input');
 const speed=Math.hypot(velocity.x,velocity.y);
 if(speed<=0.04)return fail('rolling-ball-stopped');
 const heading={x:velocity.x/speed,y:velocity.y/speed};
 // A 0.1s sample spacing bounds work; actual physical stepping remains 60Hz.
 const stride=Math.max(1,Math.round(0.1/limits.dt));
 for(let k=stride;k<=Math.floor(maxTimeS/limits.dt);k+=stride){
  const t=k*limits.dt;
  if(speed-deceleration*t<=0.04)break;
  const d=rollDistance(speed,deceleration,t);
  const target={x:ball.x+heading.x*d,y:ball.y+heading.y*d};
  if(!inside(target,limits.maxX,limits.maxY))break;
  if(!isLegalTarget(target))continue;
  let predicted=receiver;
  for(let n=0;n<k;n++)predicted=advanceFreePlayerKinematics(predicted,target,limits);
  const error=Math.hypot(predicted.x-target.x,predicted.y-target.y);
  if(error<=reachToleranceM)return frozen({status:'candidate',source:'shared-live-rolling-receiver-prediction-v1',
   target:frozen(target),estimatedArrivalS:t,estimatedErrorM:error,estimatedOnly:true,officialPossession:false});
 }
 return fail('no-reachable-live-rolling-point');
}

// Read-only delivery from the completed executor step. A stale, interrupted,
// airborne or non-lead delivery cannot request receiver movement.
// Meeting a weighed pass: be there a little early and let the ball come. The
// meeting points stay fixed on the grass from tick to tick, and in the last
// moments the receiver holds his place beside the line instead of chasing a
// point further on.
export const GROUND_RECEPTION=frozen({earlyS:.3,holdS:.5,besideM:.5});
export function planWeightedGroundReception({ball,velocity,receiver,limits,deceleration,tick,maxTimeS=3,reachToleranceM=.25}={}){
 if(!inputValid({ball,velocity,receiver,limits,deceleration,maxTimeS,reachToleranceM})||!Number.isSafeInteger(tick))return fail('invalid-input');
 const speed=Math.hypot(velocity.x,velocity.y);
 if(speed<=0.04)return fail('rolling-ball-stopped');
 const heading={x:velocity.x/speed,y:velocity.y/speed};
 const candidate=(target,t,error)=>frozen({status:'candidate',source:'shared-weighted-ground-reception-v1',
  target:frozen(target),estimatedArrivalS:t,estimatedErrorM:error,estimatedOnly:true,officialPossession:false});
 const along=(receiver.x-ball.x)*heading.x+(receiver.y-ball.y)*heading.y;
 const beside=Math.abs((receiver.x-ball.x)*heading.y-(receiver.y-ball.y)*heading.x);
 if(along>0&&beside<=GROUND_RECEPTION.besideM&&along<=groundDistance(speed,deceleration,Math.min(GROUND_RECEPTION.holdS,
   groundStopTime(speed,deceleration))))
  return candidate({x:ball.x+heading.x*along,y:ball.y+heading.y*along},groundTime(speed,deceleration,along),beside);
 const stride=Math.max(1,Math.round(0.1/limits.dt)),early=Math.round(GROUND_RECEPTION.earlyS/limits.dt);
 let onTime=null;
 for(let k=stride-tick%stride;k<=Math.floor(maxTimeS/limits.dt);k+=stride){
  const t=k*limits.dt;
  if(groundSpeedAtTime(speed,deceleration,t)<=0.04)break;
  const d=groundDistance(speed,deceleration,t),target={x:ball.x+heading.x*d,y:ball.y+heading.y*d};
  if(!inside(target,limits.maxX,limits.maxY))break;
  let predicted=receiver,settled=Infinity;
  for(let n=0;n<k;n++){
   if(n===k-early)settled=Math.hypot(predicted.x-target.x,predicted.y-target.y);
   predicted=advanceFreePlayerKinematics(predicted,target,limits);
  }
  if(settled<=reachToleranceM)return candidate(target,t,settled);
  const error=Math.hypot(predicted.x-target.x,predicted.y-target.y);
  if(onTime===null&&error<=reachToleranceM)onTime=candidate(target,t,error);
 }
 return onTime??fail('no-reachable-live-rolling-point');
}
export function planPendingNativeGroundLeadReception({delivery,tick,ball,velocity,receiver,limits,isLegalTarget}={}){
 if(!delivery||delivery.source!=='native-executor-pending-ground-lead'||delivery.observationTick!==tick||
    !Number.isSafeInteger(tick)||!Number.isSafeInteger(delivery.tick)||delivery.tick>tick||tick-delivery.tick>=180||
    delivery.kind!=='pass'||delivery.lofted!==false||delivery.airborne!==false||
    delivery.actualPhysicsImpulseApplied!==true||delivery.leadTarget?.estimatedOnly!==true||
    delivery.recipientId!==receiver?.id||delivery.team!==receiver?.team||delivery.actorId===receiver?.id||
    receiver?.role==='goalkeeper'||!finite(ball?.z)||!finite(velocity?.z)||
    !finite(delivery.ballRadiusM)||delivery.ballRadiusM<=0||Math.abs(ball.z-delivery.ballRadiusM)>0.02||Math.abs(velocity.z)>0.25)
  return fail('no-current-ground-lead-delivery');
 const result=delivery.leadTarget.source===WEIGHTED_GROUND_PASS_SOURCE?
  planWeightedGroundReception({ball,velocity,receiver,limits,deceleration:delivery.decelerationMps2,tick}):
  planNativeGroundReceiverApproach({ball,velocity,receiver,limits,deceleration:delivery.decelerationMps2,isLegalTarget});
 if(result.status!=='candidate')return result;
 return frozen({...result,deliveryTick:delivery.tick,actorId:delivery.actorId,recipientId:delivery.recipientId,observationTick:tick});
}

// SE-04B.5: the same current delivery observation yields the same
// receiver proposal in isolated and collective sessions, provided the
// existing collective provenance gate is satisfied. No fixture identity,
// contact authorization, or official result enters the planner.
export function observePendingNativeGroundReception({delivery:d,tick,ball,velocity,perception,
 collective=false,sharedControl=false,control=null,restart=false,limits,isRecoveryLocked}={}){
 if(restart||!d||!perception)return null;
 const receiver=perception.find(d.recipientId,d.team),source=perception.find(d.actorId,d.team);
 const delivery=control?.delivery;
 if(!receiver||!source||(collective&&!(control?.kind==='loose'&&delivery?.tick===d.tick&&delivery.recipientId===d.recipientId))||
    isRecoveryLocked(receiver.id)||sharedControl&&!(delivery?.kind==='pass'&&!delivery.lofted&&delivery.playerId===d.actorId&&delivery.team===d.team))return null;
 const plan=planPendingNativeGroundLeadReception({delivery:d,tick,ball,velocity,receiver,limits,isLegalTarget:()=>true});
 if(plan.status!=='candidate'&&plan.reason!=='no-reachable-live-rolling-point')return null;
 return frozen({receiverId:receiver.id,plan:plan.status==='candidate'?frozen({kind:'ground-receive-approach',plan}):null,
  facing:frozen({deliveryTick:d.tick,actorId:d.actorId,recipientId:receiver.id,observationTick:tick})});
}
