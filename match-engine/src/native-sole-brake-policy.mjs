// #893 shared causal sole Brake proposal, validated first in the real
// Rapier contact fixture. Bounded live trial uses the original carry cycle.
// Inputs are measured in a caller-supplied forward frame, in metres,
// seconds and m/s. Commands never grant contact or action authority.
// The numerical margins are research candidates, not anatomical bounds.
const LEAD_BAND_M=.09;
const PRE_CONTACT_RESERVE_M=.26;
const CONTACT_RESERVE_M=.10;
const BODY_STOP_MARGIN_M=.42;
const BODY_SHOE_OFFSET_M=.30;
const BALL_STOP_PROJECTION_MPS2=9;
const stages=new Set(['lift','lower','brake','raise-release','retract','return-ground','done']);
function finite(...values){return values.every(Number.isFinite);}
export function proposeNativeSoleBrakeShoe({stage,shoeForwardM,shoeZ,shoeSpeedMps,
 ballForwardM,ballSpeedMps,bodyForwardM,bodySpeedMps,active,vertical,restTicks,
 tangentHeightM,groundHeightM,withdrawalClearanceM,brakingMps2,dt,alignedTrailingSole=false,projectedTrailingAlignment=false,loweringAllowed=true}){
 if(!stages.has(stage)||!finite(shoeForwardM,shoeZ,shoeSpeedMps,ballForwardM,ballSpeedMps,
  bodyForwardM,bodySpeedMps,tangentHeightM,groundHeightM,withdrawalClearanceM,brakingMps2,dt)||
  ballSpeedMps<0||bodySpeedMps<0||brakingMps2<=0||dt<=0||withdrawalClearanceM<=0||
  typeof active!=='boolean'||typeof vertical!=='boolean'||typeof alignedTrailingSole!=='boolean'||typeof projectedTrailingAlignment!=='boolean'||typeof loweringAllowed!=='boolean'||!Number.isSafeInteger(restTicks)||restTicks<0)
  throw new TypeError('Finite causal sole Brake sample required');
 const transitions=[];
 const setStage=next=>{if(stage!==next){transitions.push(next);stage=next;}};
 const lead=shoeForwardM-ballForwardM,leadError=.06-lead;
 const raise=tangentHeightM+.065,sole=tangentHeightM-.005;
 const relative=shoeSpeedMps-ballSpeedMps;
 // A real paired shoe may reach the rolling ball with its trailing
 // flat sole area rather than the isolated comparator's +.06m lead.
 // Its caller must verify the live lateral alignment and pad geometry.
 // This authorizes only lowering; real solver contact is still required.
 const longitudinallyAligned=Math.abs(leadError)<=.025||
  alignedTrailingSole&&lead>=-LEAD_BAND_M&&lead<=.085;
 if(stage==='lift'&&loweringAllowed&&shoeZ>=raise-1e-8&&longitudinallyAligned&&
    (Math.abs(relative)<=.20||alignedTrailingSole&&projectedTrailingAlignment))setStage('lower');
 if(stage==='lower'&&active)setStage(vertical?'brake':'raise-release');
 if(stage==='brake'&&(!active||restTicks>=3&&Math.abs(shoeSpeedMps)<=.02&&bodySpeedMps<=.12))setStage('raise-release');
 if(stage==='raise-release'&&!active&&shoeZ>=raise-1e-8&&bodySpeedMps<=.12)setStage('retract');
 const retreatX=bodyForwardM-.03;
 if(stage==='retract'&&Math.abs(shoeForwardM-retreatX)<=.002&&ballForwardM-shoeForwardM>=withdrawalClearanceM)setStage('return-ground');
 if(stage==='return-ground'&&shoeZ<=groundHeightM+1e-8)setStage('done');
 let plannedEndpoint=null,targetZ,verticalLimit;
 if(stage==='lift'||stage==='lower'){
  const approach=stage==='lift'?Math.sign(leadError)*Math.min(2.2,Math.sqrt(22*Math.abs(leadError))):
   Math.max(-.25,Math.min(.25,4*leadError));
  const requested=ballSpeedMps+approach;
  shoeSpeedMps+=Math.max(-11*dt,Math.min(11*dt,requested-shoeSpeedMps));
  const alignEta=Math.max(0,Math.abs(leadError)/1.1+Math.abs(relative)/22);
  const liftEta=Math.max(0,raise-shoeZ)/1.5;
  const lowerEta=stage==='lift'?(raise-sole)/.8:Math.max(0,shoeZ-sole)/.8;
  plannedEndpoint=ballForwardM+ballSpeedMps*(Math.max(alignEta,liftEta)+lowerEta)+.06+
   ballSpeedMps**2/(2*brakingMps2)-PRE_CONTACT_RESERVE_M;
  targetZ=stage==='lift'?raise:sole;verticalLimit=stage==='lift'?1.5:.8;
 }else if(stage==='brake'){
  const nominal=Math.max(0,shoeSpeedMps-brakingMps2*dt);
  const predictedLead=lead+(nominal-ballSpeedMps)*dt;
  const desiredLead=Math.max(-LEAD_BAND_M,Math.min(LEAD_BAND_M,predictedLead));
  const requested=nominal+(desiredLead-predictedLead)/dt;
  shoeSpeedMps=Math.max(0,shoeSpeedMps+Math.max(-11*dt,Math.min(11*dt,requested-shoeSpeedMps)));
  plannedEndpoint=shoeForwardM+shoeSpeedMps*dt+shoeSpeedMps**2/(2*brakingMps2)-CONTACT_RESERVE_M;
  targetZ=sole;verticalLimit=.8;
 }else if(stage==='retract'){
  shoeSpeedMps=Math.max(-1.2,Math.min(1.2,(retreatX-shoeForwardM)/dt));
  targetZ=raise;verticalLimit=.8;
 }else{
  shoeSpeedMps=0;targetZ=stage==='return-ground'||stage==='done'?groundHeightM:raise;verticalLimit=.8;
 }
 return Object.freeze({stage,transitions:Object.freeze(transitions),shoeSpeedMps,plannedEndpoint,targetZ,verticalLimit});
}
// Use the bounded shoe centre, not an unattainable target. The original
// canonical mover must integrate the returned distance; this function
// neither moves the body nor sets the ball or shoe pose.
export function proposeNativeSoleBrakeBody({stage,shoeForwardM,shoeSpeedMps,bodyForwardM,
 bodyForwardSpeedMps,ballForwardM,ballSpeedMps,plannedEndpoint,brakingMps2,maxSpeedMps}){
 if(!stages.has(stage)||!finite(shoeForwardM,shoeSpeedMps,bodyForwardM,bodyForwardSpeedMps,
  ballForwardM,ballSpeedMps,brakingMps2,maxSpeedMps)||ballSpeedMps<0||brakingMps2<=0||maxSpeedMps<0||
  plannedEndpoint!==null&&!Number.isFinite(plannedEndpoint))throw new TypeError('Finite sole Brake body sample required');
 const delta=shoeForwardM-bodyForwardM-BODY_SHOE_OFFSET_M;
 const stopSpeedLimit=plannedEndpoint===null?0:Math.sqrt(2*brakingMps2*Math.max(0,plannedEndpoint-BODY_STOP_MARGIN_M-bodyForwardM));
 let bodyPolicyLimit=Infinity;
 if(stage==='brake'){
  bodyPolicyLimit=Math.max(0,bodyForwardSpeedMps);
  const remaining=Math.max(0,ballForwardM-bodyForwardM-.30+ballSpeedMps*ballSpeedMps/(2*BALL_STOP_PROJECTION_MPS2));
  bodyPolicyLimit=Math.min(bodyPolicyLimit,Math.sqrt(2*brakingMps2*remaining));
 }
 const requestedSpeedMps=Math.max(0,Math.min(maxSpeedMps,shoeSpeedMps+4*delta,stopSpeedLimit,bodyPolicyLimit));
 return Object.freeze({requestedSpeedMps,distanceM:requestedSpeedMps**2/(2*brakingMps2)});
}

 // First runtime boundary: derive the initial shared proposal from the
 // actual paired gait. This is intentionally NOT an anatomical reach
 // certificate or permission to dispatch to either native collider.
export function proposeNativeSoleBrakeEntry({sample,tick,player,intent,ballPosition,ballVelocity,configuration}={}){
 const reject=reason=>Object.freeze({tick,reason,proposalAvailable:false,dispatched:false});
 if(!player||intent?.stop!==true||sample?.actorId!==player.id||sample.tick!==tick||
    !Number.isSafeInteger(tick)||tick<1||sample.readOnly!==true||
    !ballPosition||!ballVelocity||!sample.ball?.position||!sample.ball?.velocity||
    !['x','y','z'].every(k=>Number.isFinite(ballPosition[k])&&Number.isFinite(ballVelocity[k])&&
     ballPosition[k]===sample.ball.position[k]&&ballVelocity[k]===sample.ball.velocity[k]))
  return reject('missing-or-stale-native-sample');
 const u=intent.heading;
 if(!u||!finite(u.x,u.y,player.x,player.y,player.vx,player.vy,player.facingRad,
    sample.ballRadiusM,sample.shoeHalfHeightM,sample.shoeHalfLengthM,sample.shoeRoundingM,
    configuration?.brakingMps2,configuration?.maxSpeedMps)||
    configuration.brakingMps2<=0||configuration.maxSpeedMps<=0||
    Math.abs(Math.hypot(u.x,u.y)-1)>1e-6)return reject('invalid-frame');
 if(sample.bodyConflict!==false||sample.otherContact!==false)return reject('competing-contact');
 const feet=['left','right'].map(name=>({name,...sample.feet?.[name]}));
 if(feet.some(f=>!f.position||!f.velocity||!finite(f.position.x,f.position.y,f.position.z,
   f.velocity.x,f.velocity.y,f.velocity.z)||typeof f.active!=='boolean'||!Number.isSafeInteger(f.solverContacts)))
  return reject('missing-paired-shoes');
 if(feet.some(f=>f.active||f.solverContacts>0))return reject('shoe-contact-already-active');
 const forward=p=>p.x*u.x+p.y*u.y;
 const lateral=p=>-p.x*u.y+p.y*u.x;
 const ballSpeed=forward(ballVelocity),bodySpeed=forward({x:player.vx,y:player.vy});
 const gap=forward(ballPosition)-forward(player);
 if(ballSpeed<=.12||bodySpeed<=0||gap<=0||Math.cos(player.facingRad)*u.x+Math.sin(player.facingRad)*u.y<=0||
    ballPosition.z>sample.ballRadiusM+.02)return reject('not-forward-ground-roll');
 const targetForward=forward(ballPosition)+.06,targetLateral=lateral(ballPosition);
 const selected=feet.map(f=>({...f,cost:Math.hypot(forward(f.position)-targetForward,lateral(f.position)-targetLateral)}))
  .sort((a,b)=>a.cost-b.cost)[0];
 const tangentHeightM=2*sample.ballRadiusM+sample.shoeHalfHeightM+sample.shoeRoundingM;
 const input={stage:'lift',shoeForwardM:forward(selected.position),shoeZ:selected.position.z,
  shoeSpeedMps:forward(selected.velocity),ballForwardM:forward(ballPosition),ballSpeedMps:ballSpeed,
  bodyForwardM:forward(player),bodySpeedMps:bodySpeed,active:false,vertical:false,restTicks:0,
  tangentHeightM,groundHeightM:.09,withdrawalClearanceM:sample.ballRadiusM+sample.shoeHalfLengthM+sample.shoeRoundingM,
  brakingMps2:configuration.brakingMps2,dt:1/60};
 const shoe=proposeNativeSoleBrakeShoe(input);
 const body=proposeNativeSoleBrakeBody({stage:shoe.stage,shoeForwardM:input.shoeForwardM,
  shoeSpeedMps:shoe.shoeSpeedMps,bodyForwardM:input.bodyForwardM,bodyForwardSpeedMps:bodySpeed,
  ballForwardM:input.ballForwardM,ballSpeedMps:ballSpeed,plannedEndpoint:shoe.plannedEndpoint,
  brakingMps2:configuration.brakingMps2,maxSpeedMps:configuration.maxSpeedMps});
 return Object.freeze({tick,actorId:player.id,proposalAvailable:true,dispatched:false,
  selectedFoot:selected.name,shoePosition:Object.freeze({...selected.position}),shoeVelocity:Object.freeze({...selected.velocity}),
  bodyForwardM:input.bodyForwardM,bodySpeedMps:bodySpeed,ballForwardM:input.ballForwardM,ballSpeedMps:ballSpeed,
  shoeForwardM:input.shoeForwardM,shoeSpeedMps:input.shoeSpeedMps,
  lateralErrorM:targetLateral-lateral(selected.position),tangentHeightM,shoe,body});
}

 // Conservative trial envelope: the existing ordinary strike target
 // reaches +.16m before the .22m shoe proxy offset. Do NOT infer an
 // anatomical limit from the isolated .67m research trajectory.
export const SOLE_BRAKE_TRIAL_FORWARD_REACH_M=.38;
const clampTrial=(n,a,b)=>Math.max(a,Math.min(b,n));
// Project the earliest plausible ball arrest from the completed physical
// sample. Use the existing runner deceleration and the existing 9m/s²
// ball projection, not a stronger runner brake or a ball command.
// The .30m separation is the existing shared body projection margin.
// Include one canonical step of response delay. This is a conservative
// planning check, not a collision guarantee or an anatomical limit.
export function nativeSoleBrakeLandingBudget({gapM,bodySpeedMps,ballSpeedMps,brakingMps2,descentTimeS}){
 if(!finite(gapM,bodySpeedMps,ballSpeedMps,brakingMps2,descentTimeS)||
    bodySpeedMps<0||ballSpeedMps<0||brakingMps2<=0||descentTimeS<0)
  throw new TypeError('Finite native sole landing budget required');
 const bodyStopM=bodySpeedMps*bodySpeedMps/(2*brakingMps2)+bodySpeedMps/60;
 const ballStopM=ballSpeedMps*descentTimeS+
  ballSpeedMps*ballSpeedMps/(2*BALL_STOP_PROJECTION_MPS2);
 const finalGapM=gapM+ballStopM-bodyStopM;
 const availableM=Math.max(0,gapM+ballStopM-.30);
 const speedLimitMps=Math.max(0,Math.sqrt((brakingMps2/60)**2+2*brakingMps2*availableM)-brakingMps2/60);
 return Object.freeze({allowed:finalGapM>=.30,finalGapM,speedLimitMps});
}
// Keep preparation close enough for a real trailing pad landing. Starting
// to decelerate at the outer edge of reach gives away the remaining pad
// overlap before body and ball are compatible. Hysteresis is derived from
// the same usable flat pad, rather than a new reach or body clearance.
export function nativeSoleBrakePreparation({gapM,leadM,relativeMps,descentTimeS,halfLengthM,
 lateralAligned,raised,previouslyPreparing}){
 if(!finite(gapM,leadM,relativeMps,descentTimeS,halfLengthM)||descentTimeS<0||halfLengthM<=.015||
    ![lateralAligned,raised,previouslyPreparing].every(v=>typeof v==='boolean'))
  throw new TypeError('Finite native sole preparation sample required');
 const pad=Math.min(LEAD_BAND_M,halfLengthM-.015);
 const innerGap=SOLE_BRAKE_TRIAL_FORWARD_REACH_M+pad/2;
 const outerGap=SOLE_BRAKE_TRIAL_FORWARD_REACH_M+pad;
 const aligned=raised&&lateralAligned&&leadM>=-pad&&leadM<=Math.min(pad,.085);
 const projectedLeadM=leadM+relativeMps*descentTimeS;
 const projectedTrailingAlignment=aligned&&projectedLeadM>=-pad&&projectedLeadM<=Math.min(pad,.085);
 const preparing=previouslyPreparing?gapM<=outerGap:
  gapM<=innerGap&&raised&&lateralAligned;
 return Object.freeze({preparing,aligned,projectedTrailingAlignment,projectedLeadM,innerGap,outerGap});
}
// The shoe target is clipped to the actual advancing body, not an
// independently travelling collider. A descent that fits the shoe's
// present lead alone can still lose the ball as the body decelerates.
// Require a usable trailing pad at the projected first contact and
// enough overlap for one further canonical response step.
export function nativeSoleBrakeRetentionBudget({gapM,bodySpeedMps,ballSpeedMps,brakingMps2,descentTimeS,halfLengthM}){
 if(!finite(gapM,bodySpeedMps,ballSpeedMps,brakingMps2,descentTimeS,halfLengthM)||
    bodySpeedMps<0||ballSpeedMps<0||brakingMps2<=0||descentTimeS<0||halfLengthM<=.015)
  throw new TypeError('Finite native sole retention sample required');
 const duration=descentTimeS+1/60;
 const decelTime=Math.min(duration,bodySpeedMps/brakingMps2);
 const bodyTravel=bodySpeedMps*decelTime-.5*brakingMps2*decelTime**2;
 const projectedBodySpeed=Math.max(0,bodySpeedMps-brakingMps2*duration);
 const projectedGapM=gapM+ballSpeedMps*duration-bodyTravel;
 const usableReachM=SOLE_BRAKE_TRIAL_FORWARD_REACH_M+Math.min(LEAD_BAND_M,halfLengthM-.015);
 const responseGapM=projectedGapM+Math.max(0,ballSpeedMps-projectedBodySpeed)/60;
 return Object.freeze({allowed:responseGapM<=usableReachM,projectedGapM,responseGapM,
  usableReachM,projectedBodySpeed});
}
// Derive a velocity interval from both existing landing constraints.
// Holding the body at the upper safe end of a feasible interval avoids
// unnecessarily losing trailing-pad overlap. If the interval is empty,
// preserve the original approach rather than dispatching a descent.
export function nativeSoleBrakePreparationSpeed({gapM,ballSpeedMps,brakingMps2,descentTimeS,halfLengthM,maxSpeedMps}){
 if(!finite(maxSpeedMps)||maxSpeedMps<=0)throw new TypeError('Positive preparation speed limit required');
 const budget={gapM,ballSpeedMps,brakingMps2,descentTimeS};
 const upper=Math.min(maxSpeedMps,nativeSoleBrakeLandingBudget({...budget,bodySpeedMps:0}).speedLimitMps);
 const retains=bodySpeedMps=>nativeSoleBrakeRetentionBudget({...budget,bodySpeedMps,halfLengthM}).allowed;
 if(!retains(upper))return Object.freeze({feasible:false,upperMps:upper,lowerMps:null,targetMps:null});
 let lo=0,hi=upper;
 if(!retains(0))for(let i=0;i<24;i++){
  const mid=(lo+hi)/2;
  if(retains(mid))hi=mid;else lo=mid;
 }else hi=0;
 // Retain a fractional response reserve only if the physical interval
 // has space for it. Never request a speed below its reachable edge.
 const reserve=Math.min(brakingMps2/60,(upper-hi)/2);
 return Object.freeze({feasible:true,upperMps:upper,lowerMps:hi,targetMps:upper-reserve});
}
// Instead of waiting at the outer edge of the sole's reach, close to
// the interior of the physical landing corridor before slowing below
// the ball's speed. Relative stopping distance bounds the approach.
// The extra reserve is a planning allowance for the real solver's
// faster initial arrest, not a change to the .30m separation contract.
const SOLE_APPROACH_CLEARANCE_RESERVE_M=.03;
export function nativeSoleBrakeApproach({gapM,bodySpeedMps,ballSpeedMps,brakingMps2,descentTimeS,
 halfLengthM,maxSpeedMps,aligned,previouslyCommitted}){
 if(!finite(gapM,bodySpeedMps,ballSpeedMps,brakingMps2,descentTimeS,halfLengthM,maxSpeedMps)||
    bodySpeedMps<0||ballSpeedMps<0||brakingMps2<=0||descentTimeS<0||halfLengthM<=.015||maxSpeedMps<=0||
    typeof aligned!=='boolean'||typeof previouslyCommitted!=='boolean')
  throw new TypeError('Finite native sole approach sample required');
 const pad=Math.min(LEAD_BAND_M,halfLengthM-.015);
 const targetGapM=.30+pad/2;
 const closingMps=Math.max(0,bodySpeedMps-ballSpeedMps);
 const projectedGapM=gapM-closingMps**2/(2*brakingMps2)-closingMps/60;
 // Reuse the existing safety and retention projections with a slightly
 // more conservative safety bound; retention uses the actual gap.
 const safeUpper=Math.min(maxSpeedMps,nativeSoleBrakeLandingBudget({
  gapM:gapM-SOLE_APPROACH_CLEARANCE_RESERVE_M,bodySpeedMps:0,
  ballSpeedMps,brakingMps2,descentTimeS}).speedLimitMps);
 const retained=nativeSoleBrakeRetentionBudget({gapM,bodySpeedMps:safeUpper,
  ballSpeedMps,brakingMps2,descentTimeS,halfLengthM}).allowed;
 const committed=retained&&(previouslyCommitted?gapM<=SOLE_BRAKE_TRIAL_FORWARD_REACH_M+pad:
  aligned&&gapM<=targetGapM+pad/6);
 const closingTarget=Math.min(maxSpeedMps,ballSpeedMps+
  Math.sqrt(2*brakingMps2*Math.max(0,gapM-targetGapM)));
 // If already too close, leave room for the ball without setting its
 // velocity or bypassing the canonical acceleration/braking law.
 const approachTarget=gapM<targetGapM?Math.max(0,ballSpeedMps-
  Math.sqrt(2*brakingMps2*(targetGapM-gapM))):closingTarget;
 return Object.freeze({committed,targetGapM,projectedGapM,safeUpperMps:safeUpper,
  targetMps:committed?safeUpper:Math.min(maxSpeedMps,approachTarget)});
}
// After witnessed joint arrest and actual contact END, overlap the
// retreat and ground return when the sole is already clear longitudinally.
// A backward path cannot decrease that clearance while body and ball are
// stationary. Keep the existing raised withdrawal if any premise fails.
export function nativeSoleBrakeGroundReturn({stage,shoeForwardM,bodyForwardM,ballForwardM,
 bodySpeedMps,ballSpeedMps,active,jointStopObserved,withdrawalClearanceM,dt}){
 if(!finite(shoeForwardM,bodyForwardM,ballForwardM,bodySpeedMps,ballSpeedMps,withdrawalClearanceM,dt)||
    bodySpeedMps<0||ballSpeedMps<0||withdrawalClearanceM<=0||dt<=0||
    typeof active!=='boolean'||typeof jointStopObserved!=='boolean')
  throw new TypeError('Finite native sole ground return sample required');
 const eligible=stage==='retract'&&jointStopObserved&&!active&&
  bodySpeedMps<=1e-5&&ballSpeedMps<=1e-5&&shoeForwardM>=bodyForwardM-.03;
 if(!eligible)return Object.freeze({eligible:false,canDescend:false,forwardSpeedMps:null});
 // 2.2m/s is the existing maximum relative shoe approach speed; the
 // bridge still enforces the original 7m/s total and 1.5m/s vertical cap.
 const forwardSpeedMps=Math.max(-2.2,Math.min(0,(bodyForwardM-.03-shoeForwardM)/dt));
 return Object.freeze({eligible:true,canDescend:ballForwardM-shoeForwardM>=withdrawalClearanceM,forwardSpeedMps});
}
const SOLE_REACH_MARGIN_M=.01;
// The bridge's .32m sideways boot bound plus about half a sole width.
const SOLE_LANE_REACH_M=.37;
export const SOLE_BRAKE_RETRY_SPACING_TICKS=18;
export function advanceNativeSoleBrakeTrial({previous=null,entry=null,sample,player,intent,configuration,tick}={}){
 const fail=reason=>Object.freeze({status:'fallback',reason,failedTick:tick,dispatched:false});
 // A failed attempt has already grounded its boot. While the player still
 // asks to stop, a fresh valid entry may lift it again after one ordinary
 // spacing between physical actions. Nothing is carried over from the
 // failed attempt: contact and arrest must be witnessed anew.
 if(previous?.status==='fallback'){
  if(!intent?.stop)return null;
  if(!entry?.proposalAvailable||!Number.isSafeInteger(previous.failedTick)||
     tick-previous.failedTick<SOLE_BRAKE_RETRY_SPACING_TICKS)return previous;
  previous=null;
 }
 if(!previous&&!entry?.proposalAvailable)return null;
 const u=previous?.heading??intent?.heading;
 const selectedFoot=previous?.selectedFoot??entry.selectedFoot;
 const foot=sample?.feet?.[selectedFoot],support=sample?.feet?.[selectedFoot==='left'?'right':'left'];
 if(!u||!player||!foot||!support||sample.actorId!==player.id||sample.tick!==tick||
    !sample.ball?.position||!sample.ball?.velocity)return fail('missing-native-step');
 const forward=p=>p.x*u.x+p.y*u.y,lateral=p=>-p.x*u.y+p.y*u.x;
 const ball=sample.ball.position,v=sample.ball.velocity,position=foot.position;
 const bodySpeed=Math.hypot(player.vx,player.vy),ballSpeed=Math.hypot(v.x,v.y,v.z);
 const reach=forward(position)-forward(player),ballAhead=forward(ball)-forward(player);
 const tangent=2*sample.ballRadiusM+sample.shoeHalfHeightM+sample.shoeRoundingM;
 const raise=Math.min(.34,tangent+.065),ground=.09;
 const clearance=sample.ballRadiusM+sample.shoeHalfLengthM+sample.shoeRoundingM+.035;
 const planarGap=Math.hypot(position.x-ball.x,position.y-ball.y);
 const contact=foot.active&&foot.verticalSolverContacts>0&&!support.active&&!sample.bodyConflict&&!sample.otherContact;
 const witness=previous?.verticalWitnessTick??(contact&&foot.started&&sample.exclusivePhysicalStart?tick:null);
 const restTicks=contact&&ballSpeed<=.12?(previous?.restTicks??0)+1:0;
 const age=tick-(previous?.requestTick??tick);
 // The three-second acquisition/arrest deadline does not have to
 // contain the separate, physically bounded release and ground return.
 // Only observed exclusive vertical contact AND actual settled body
 // and ball can start the release clock. A missed stop gets no extension.
 const jointStopWitnessTick=previous?.jointStopWitnessTick??
  (witness!==null&&contact&&restTicks>=3&&bodySpeed<=.12?tick:null);
 const arrestExpired=jointStopWitnessTick===null&&age>180;
 const withdrawalExpired=jointStopWitnessTick!==null&&
  tick-jointStopWitnessTick>90&&previous?.status!=='rest-observed';
 const base={actorId:player.id,selectedFoot,heading:Object.freeze({...u}),requestTick:previous?.requestTick??tick,
  verticalWitnessTick:witness,jointStopWitnessTick,restTicks,dispatched:true};
 const command=(stage,status,reason,target,bodyDistance,releasedRestTicks=0)=>Object.freeze({...base,stage,status,reason,
  target:Object.freeze(target),bodyDistance,releasedRestTicks});
 const at=(x,y,z)=>({x:u.x*x-u.y*y,y:u.y*x+u.x*y,z});
 const worldForward=forward(position),worldLateral=lateral(position);
 const abortReason=previous?.status==='withdrawing-failed'?previous.reason:
  !intent?.stop||intent.heading.x!==u.x||intent.heading.y!==u.y?'intent-changed':
  sample.bodyConflict?'body-contact':
  sample.otherContact?'other-contact':
  support.active||support.solverContacts>0?'support-contact':
  foot.active&&!contact?'non-vertical-contact':
  contact&&witness===null?'no-exclusive-start':
  reach>SOLE_BRAKE_TRIAL_FORWARD_REACH_M+1e-4||reach<-.38?'reach-envelope':
  ballAhead<.10?'ball-behind-runner':
  forward(v)<-.12?'ball-reversal':
  // A lifted boot cannot cover a ball that rolled across the heading;
  // hovering beside it only delays the ordinary recovery.
  (previous?.stage??'lift')==='lift'&&Math.abs(lateral(ball)-lateral(player))>SOLE_LANE_REACH_M?'ball-out-of-lane':
  arrestExpired?'trial-time-limit':
  withdrawalExpired?'withdrawal-time-limit':null;
 const jointRest=bodySpeed<=.12&&ballSpeed<=.12&&Math.hypot(ball.x-player.x,ball.y-player.y)<=.85;
 if(previous?.status==='rest-observed'&&intent?.stop&&jointRest&&!foot.active&&!support.active&&!sample.bodyConflict&&!sample.otherContact)
  return command('done','rest-observed',null,position,0,previous.releasedRestTicks+1);
 if(abortReason||previous?.status==='rest-observed'&&!jointRest){
  const reason=abortReason??'released-rest-lost';
  // Safe failed-stop exit: raise away from a near sphere, move to the
  // selected boot's own lateral lane, then lower only when clear.
  if(!foot.active&&position.z<=ground+1e-5)return fail(reason);
  const side=selectedFoot==='left'?1:-1;
  const retreat=at(forward(player)+.13,lateral(player)+side*.32,raise);
  if(!foot.active&&planarGap>=clearance)
   return command('abort-ground','withdrawing-failed',reason,{...retreat,z:ground},0);
  return command('abort-raise','withdrawing-failed',reason,
   position.z<raise-1e-5?{x:position.x,y:position.y,z:raise}:retreat,0);
 }
 const stage=previous?.stage??'lift';
 const rollingSpeed=Math.max(0,forward(v));
 // The high sole can contact before reaching its nominal .005m
 // compression target. Estimate travel to the actual sphere top,
 // not all the way to that target. The solver still owns real START.
 const contactHeight=ball.z+sample.ballRadiusM+sample.shoeHalfHeightM+sample.shoeRoundingM;
 const descentTimeS=Math.max(0,(position.z-contactHeight)/.8-1/60);
 const landingBudget=nativeSoleBrakeLandingBudget({gapM:ballAhead,bodySpeedMps:Math.max(0,forward({x:player.vx,y:player.vy})),
  ballSpeedMps:rollingSpeed,brakingMps2:configuration.brakingMps2,descentTimeS});
 const preparation=nativeSoleBrakePreparation({gapM:ballAhead,leadM:worldForward-forward(ball),
  relativeMps:forward(foot.velocity)-rollingSpeed,descentTimeS,halfLengthM:sample.shoeHalfLengthM,
  lateralAligned:Math.abs(lateral(ball)-worldLateral)<=.025&&
   Math.cos(player.facingRad)*u.x+Math.sin(player.facingRad)*u.y>=.99,
  raised:position.z>=raise-1e-5,previouslyPreparing:previous?.landingPreparation?.preparing===true});
 const retentionBudget=nativeSoleBrakeRetentionBudget({gapM:ballAhead,
  bodySpeedMps:Math.max(0,forward({x:player.vx,y:player.vy})),ballSpeedMps:rollingSpeed,
  brakingMps2:configuration.brakingMps2,descentTimeS,halfLengthM:sample.shoeHalfLengthM});
 const approach=stage==='lift'?nativeSoleBrakeApproach({gapM:ballAhead,
  bodySpeedMps:Math.max(0,forward({x:player.vx,y:player.vy})),ballSpeedMps:rollingSpeed,
  brakingMps2:configuration.brakingMps2,descentTimeS,halfLengthM:sample.shoeHalfLengthM,
  maxSpeedMps:configuration.maxSpeedMps,aligned:preparation.aligned,
  previouslyCommitted:previous?.landingPreparation?.approach?.committed===true}):null;
 const shoe=proposeNativeSoleBrakeShoe({stage,shoeForwardM:worldForward,shoeZ:position.z,
  shoeSpeedMps:forward(foot.velocity),ballForwardM:forward(ball),ballSpeedMps:Math.max(0,forward(v)),
  bodyForwardM:forward(player),bodySpeedMps:bodySpeed,active:foot.active,vertical:contact,restTicks,
  tangentHeightM:tangent,groundHeightM:ground,withdrawalClearanceM:clearance,
  brakingMps2:configuration.brakingMps2,dt:1/60,
  loweringAllowed:landingBudget.allowed&&retentionBudget.allowed&&
   (stage!=='lift'||approach?.committed===true&&landingBudget.finalGapM>=.30+SOLE_APPROACH_CLEARANCE_RESERVE_M),
  alignedTrailingSole:preparation.aligned,
  projectedTrailingAlignment:preparation.projectedTrailingAlignment});
 // Keep the lateral target within the same shoe-step limit in the
 // bridge; never rotate the body/ball to satisfy the longitudinal law.
 const side=selectedFoot==='left'?1:-1;
 const targetLateral=['retract','return-ground','done'].includes(shoe.stage)?
  lateral(player)+side*.22:lateral(ball);
 const groundReturn=nativeSoleBrakeGroundReturn({stage:shoe.stage,shoeForwardM:worldForward,
  bodyForwardM:forward(player),ballForwardM:forward(ball),bodySpeedMps:bodySpeed,ballSpeedMps:ballSpeed,
  active:foot.active,jointStopObserved:jointStopWitnessTick!==null,
  withdrawalClearanceM:clearance,dt:1/60});
 // Once the sole is actually clear, lower while completing its backward
 // movement instead of stopping in mid-air at the final stance. The
 // native bridge still owns every actual bounded step and contact.
 const fasterGround=shoe.stage==='return-ground'&&!foot.active&&planarGap>=clearance||
  groundReturn.canDescend;
 const verticalLimit=fasterGround?1.5:shoe.verticalLimit;
 const targetZ=groundReturn.canDescend?ground:shoe.targetZ;
 const dz=clampTrial(targetZ-position.z,-verticalLimit/60,verticalLimit/60);
 // A lifted boot waits inside its reach while the body catches a faster
 // ball. Reach is measured in the requested heading's frame, as below.
 const reachStep=Math.max(0,forward(player)+forward({x:player.vx,y:player.vy})/60+
  SOLE_BRAKE_TRIAL_FORWARD_REACH_M-SOLE_REACH_MARGIN_M-worldForward);
 const forwardStep=groundReturn.eligible?groundReturn.forwardSpeedMps/60:
  shoe.stage==='lift'?Math.min(shoe.shoeSpeedMps/60,reachStep):shoe.shoeSpeedMps/60;
 const lateralStep=clampTrial(targetLateral-worldLateral,-1.6/60,1.6/60);
 const budget=Math.sqrt(Math.max(0,(7/60-1e-6)**2-dz*dz));
 const ratio=Math.min(1,budget/Math.max(1e-9,Math.hypot(forwardStep,lateralStep)));
 const target=at(worldForward+forwardStep*ratio,worldLateral+lateralStep*ratio,
  clampTrial(position.z+dz,ground,.34));
 // In the integrated solver the ball can brake faster than the body
 // as soon as the sole touches it. The original shared pre-contact
 // endpoint assumes both have the player's braking capacity. Reserve
 // the difference in stopping distance BEFORE lowering the sole, using
 // the existing conservative ball-stop projection. Keep the same
 // movement limits, reach cap, and original grass/ball solver.
 const preContact=shoe.stage==='lift'||shoe.stage==='lower';
 const bodyEndpoint=preContact&&shoe.plannedEndpoint!==null?
  shoe.plannedEndpoint-Math.max(0,rollingSpeed**2/(2*configuration.brakingMps2)-
   rollingSpeed**2/(2*BALL_STOP_PROJECTION_MPS2)):shoe.plannedEndpoint;
 const body=proposeNativeSoleBrakeBody({stage:shoe.stage,shoeForwardM:forward(target),
  shoeSpeedMps:forwardStep*ratio*60,bodyForwardM:forward(player),bodyForwardSpeedMps:forward({x:player.vx,y:player.vy}),
  ballForwardM:forward(ball),ballSpeedMps:rollingSpeed,plannedEndpoint:bodyEndpoint,
  brakingMps2:configuration.brakingMps2,maxSpeedMps:configuration.maxSpeedMps});
 // A foot reaching 'done' is not a stopped ball. Require an exclusive
 // observed vertical contact followed by sustained joint released rest.
 if(shoe.stage==='done'){
  if(witness===null||jointStopWitnessTick===null||!jointRest||foot.active||support.active||
     position.z>ground+1e-5)return fail('no-controlled-released-rest');
  const releasedRestTicks=(previous?.releasedRestTicks??0)+1;
  return command('done',releasedRestTicks>=30?'rest-observed':'released-pending',null,target,0,releasedRestTicks);
 }
 // Preserve approach until there is room for the body to slow without
 // leaving the usable pad. Once preparing, do not toggle the brake
 // merely because the instantaneous shoe lead crosses its alignment
 // boundary. Lowering still requires the actual safe landing budget.
 const preparing=preContact&&(preparation.preparing||shoe.stage==='lower');
 // Reserve only one response step, and only while preparing the
 // landing. Excess braking during descent can itself pull the selected
 // pad off the rolling ball. Keep the existing safety speed at lower.
 const responseReserve=configuration.brakingMps2/60;
 const preparedSpeed=Math.max(0,landingBudget.speedLimitMps-
  (shoe.stage==='lift'?responseReserve:0));
 // Once the lifted pad is already in its usable window, plan the
 // body toward the intersection of safety and retention. The old
 // binary preparing flag can drop out just as the ball outruns the
 // foot. Keep the candidate active while geometry is aligned, but
 // never authorize contact using a predicted rather than measured gate.
 const speedWindow=shoe.stage==='lift'&&preparation.aligned?
  nativeSoleBrakePreparationSpeed({gapM:ballAhead,ballSpeedMps:rollingSpeed,
   brakingMps2:configuration.brakingMps2,descentTimeS,halfLengthM:sample.shoeHalfLengthM,
   maxSpeedMps:configuration.maxSpeedMps}):null;
 const landingSpeedLimit=shoe.stage==='lift'&&approach!==null?approach.targetMps:
  preparing?preparedSpeed:configuration.maxSpeedMps;
 // During lifted preparation only, request the feasible speed directly
 // rather than combining two independent, potentially conflicting
 // stopping endpoints. The canonical mover still integrates every step.
 const bodyDistance=shoe.stage==='lift'&&approach!==null?
  landingSpeedLimit**2/(2*configuration.brakingMps2):
  Math.min(body.distanceM,landingSpeedLimit**2/(2*configuration.brakingMps2));
 return Object.freeze({...command(shoe.stage,'active',null,target,bodyDistance),landingBudget,retentionBudget,groundReturn,
  landingPreparation:Object.freeze({...preparation,preparing,preparedSpeedMps:preparedSpeed,commandedLimitMps:landingSpeedLimit,speedWindow,approach})});
}
