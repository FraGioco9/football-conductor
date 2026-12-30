// #628 Phase M1: deterministic source-only kinematics at canonical fixed 60 Hz.
// The caller chooses targets, owns collisions, and is the ONLY source of actual
// player XY. No ball contact, Rapier shoe event or match action is created here.
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
function validateLimits(limits){
 if(!limits||typeof limits!=='object'||![
  limits.dt,limits.maxSpeed,limits.acceleration,limits.braking,
  limits.turnRate,limits.maxX,limits.maxY
 ].every(n=>finite(n)&&n>0)||
  (limits.arrivalToleranceM!==undefined&&(!finite(limits.arrivalToleranceM)||limits.arrivalToleranceM<0))||
  (limits.accelerationTaper!==undefined&&(!finite(limits.accelerationTaper)||limits.accelerationTaper<0||limits.accelerationTaper>=1))||
  (limits.turnBraking!==undefined&&typeof limits.turnBraking!=='boolean'))
  throw new TypeError('Finite positive canonical kinematic limits required');
}
// Equivalent to the previously inline free-space velocity and pitch-bound step.
// The canonical mover performs 22-player collision rejection AFTER this result.
export function advanceFreePlayerKinematics(player,target,limits){
 validateLimits(limits);
 if(!player||!target||![
  player.x,player.y,player.vx,player.vy,target.x,target.y
 ].every(finite))throw new TypeError('Finite current player and target XY required');
 const dx=target.x-player.x,dy=target.y-player.y,dist=Math.hypot(dx,dy);
 const previousSpeed=Math.hypot(player.vx,player.vy);
 // Opt-in reference locomotion arrival: brake normally to zero within the
 // destination tolerance, without position snapping or a second mover.
 // Existing Carry and legacy callers omit this limit and keep exact behavior.
 const arrived=limits.arrivalToleranceM>0&&dist<=limits.arrivalToleranceM;
 let speedLimit=arrived?0:Math.min(limits.maxSpeed,Math.sqrt(2*limits.braking*dist));
 if(limits.turnBraking===true&&dist>1e-8&&previousSpeed>.05){
  const cosine=clamp((player.vx*dx+player.vy*dy)/(previousSpeed*dist),-1,1);
  // Brake into a change of heading; a full reversal first sheds momentum.
  // This changes requested speed, not position, orientation or collision state.
  speedLimit*=Math.sqrt((1+cosine)/2);
 }
 const targetVx=dist>1e-8?dx/dist*speedLimit:0;
 const targetVy=dist>1e-8?dy/dist*speedLimit:0;
 const dvx=targetVx-player.vx,dvy=targetVy-player.vy,dv=Math.hypot(dvx,dvy);
 const availableAcceleration=limits.accelerationTaper===undefined?limits.acceleration:
  limits.acceleration*(1-limits.accelerationTaper*clamp(previousSpeed/limits.maxSpeed,0,1));
 const maxDelta=(speedLimit<previousSpeed?limits.braking:availableAcceleration)*limits.dt;
 const ratio=dv>maxDelta?maxDelta/dv:1;
 let vx=player.vx+dvx*ratio,vy=player.vy+dvy*ratio;
 if(Math.hypot(vx,vy)<1e-9){vx=0;vy=0;}
 const x=clamp(player.x+vx*limits.dt,-limits.maxX,limits.maxX);
 const y=clamp(player.y+vy*limits.dt,-limits.maxY,limits.maxY);
 // M14 real physical-border correction: when a 60Hz substep is clipped
 // at the actual pitch boundary, its measured displacement may be smaller
 // than the free predicted velocity * dt. Preserve the ORIGINAL source
 // identity vx=(newX-oldX)/dt; otherwise the native Rapier body bridge
 // correctly refuses an internally inconsistent player motion frame.
 // This cannot increase speed: the actual distance was clipped inwards.
 if(Math.abs(x-(player.x+vx*limits.dt))>1e-9)
  vx=(x-player.x)/limits.dt;
 if(Math.abs(y-(player.y+vy*limits.dt))>1e-9)
  vy=(y-player.y)/limits.dt;
 return Object.freeze({x,y,vx,vy});
}
// Turn toward ACTUAL velocity only after any canonical collision rejection.
// When stopped, previous heading remains unchanged.
export function advancePlayerOrientation(facingRad,vx,vy,limits){
 validateLimits(limits);
 if(![facingRad,vx,vy].every(finite))
  throw new TypeError('Finite observed heading and velocity required');
 if(Math.hypot(vx,vy)<=0.05)return facingRad;
 const desired=Math.atan2(vy,vx),angle=wrap(desired-facingRad);
 return wrap(facingRad+clamp(angle,
  -limits.turnRate*limits.dt,limits.turnRate*limits.dt));
}

// A keeper shuffles and backpedals while watching the ball. Facing is
// independent of translation, constrained to the field-facing hemisphere.
// A small forward reference prevents a near-zero/behind-ball vector from
// reversing the body; use the same canonical angular speed cap.
export function advanceGoalkeeperBallOrientation(keeper,ball,limits){
 if(!keeper||!['home','away'].includes(keeper.team)||
    ![keeper.facingRad,keeper.x,keeper.y,ball?.x,ball?.y].every(finite))
  throw new TypeError('Finite original keeper and ball required');
 const forward=keeper.team==='home'?1:-1;
 const dx=ball.x-keeper.x,dy=ball.y-keeper.y;
 return advancePlayerOrientation(keeper.facingRad,
  forward*Math.max(0.75,forward*dx),dy,limits);
}


// SE-04A: explicit live facing intent, with the original angular cap.
export function advanceContextPlayerOrientation(player,ball,limits,mode='velocity'){
 if(mode==='keeper-ball')return advanceGoalkeeperBallOrientation(player,ball,limits);
 if(mode==='ball')return advancePlayerOrientation(player.facingRad,ball.x-player.x,ball.y-player.y,limits);
 // A short adjustment step keeps the body heading while the feet move.
 if(mode==='hold')return player.facingRad;
 if(mode==='velocity')return advancePlayerOrientation(player.facingRad,player.vx,player.vy,limits);
 throw new TypeError('Unknown canonical facing intent');
}

// Active physical participants alone may reject a proposed displacement.
// Preserve canonical iteration order and the original squared-gap tolerance.
// A null set is the explicit legacy/full-roster comparison context.
export function findActivePlayerBlocker(player,candidate,players,activeIds,minSeparationM){
 return players.find(other=>other!==player&&
  (activeIds===null||activeIds.has(other.id))&&
  (candidate.x-other.x)**2+(candidate.y-other.y)**2<minSeparationM**2-1e-9);
}
// Physical body contact stops only the motion INTO the other body. The part of
// the step along the contact line survives, so touching players can slide past
// each other instead of freezing. It never adds speed or closes the distance.
export function slideAlongPlayerContact(player,candidate,blocker,limits){
 if(![player?.x,player?.y,candidate?.vx,candidate?.vy,blocker?.x,blocker?.y,limits?.dt,limits?.maxX,limits?.maxY].every(finite))
  throw new TypeError('Finite player contact slide state required');
 const nx=player.x-blocker.x,ny=player.y-blocker.y,gap=Math.hypot(nx,ny);
 if(gap<1e-6)return null;
 const inward=Math.min(0,(candidate.vx*nx+candidate.vy*ny)/gap);
 const vx=candidate.vx-inward*nx/gap,vy=candidate.vy-inward*ny/gap;
 if(Math.hypot(vx,vy)<1e-6)return null;
 const x=clamp(player.x+vx*limits.dt,-limits.maxX,limits.maxX),y=clamp(player.y+vy*limits.dt,-limits.maxY,limits.maxY);
 return Object.freeze({x,y,vx:(x-player.x)/limits.dt,vy:(y-player.y)/limits.dt});
}
export function activePhysicalPair(a,b,activeIds){
 return activeIds===null||(activeIds.has(a.id)&&activeIds.has(b.id));
}

// Resolve an externally requested destination from the real current player.
// No fixture identity, physical outcome or kinematic override is accepted.
export function resolvePlayerDestinationIntent(player,intent){
 if(intent===null)return null;
 if(!player||!intent)throw new TypeError('Player and destination intent required');
 if(intent.kind==='destination'){
  if(!intent.target||![intent.target.x,intent.target.y].every(finite))
   throw new TypeError('Finite destination required');
  return intent.target;
 }
 const xy=intent.kind==='hold-base'?[player.baseX,player.baseY]:
  intent.kind==='hold-current'?[player.x,player.y]:null;
 if(!xy||!xy.every(finite))throw new TypeError('Invalid destination intent');
 return Object.freeze({x:xy[0],y:xy[1]});
}

// SE-04B.4: read-only selection of current physical participants. Keep
// canonical array order and exact actor references; never promote schema
// slots into live opponents or delivery participants.
export function observeActiveMovementParticipants(players,activeIds){
 const active=Object.freeze(players.filter(p=>activeIds.has(p.id)));
 const outfield=Object.freeze(active.filter(p=>p.role!=='goalkeeper'));
 const goalkeepers=Object.freeze(active.filter(p=>p.role==='goalkeeper'));
 return Object.freeze({active,outfield,goalkeepers,find:(id,team)=>active.find(p=>p.id===id&&p.team===team)});
}
// The existing live proposal priority is independent of fixture and actor
// identity. Preserve the chosen object, including shielding witnesses.
export function selectLiveMovementDestination({delivery,openCarry,opposedCarry,looseRecovery,collective}={}){
 if(delivery?.plan?.target)return delivery.plan.target;
 if(openCarry)return openCarry.target;
 if(opposedCarry)return opposedCarry.target;
 if(looseRecovery)return looseRecovery.target;
 if(collective)return collective.target;
 return null;
}
