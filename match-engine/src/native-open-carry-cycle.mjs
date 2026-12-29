// Shared open-space Carry controller: an approach to a physical strike,
// a free rolling release, and an interception of the original ball.
// No clock-driven kick, hidden possession, ball transform, synthetic event,
// or alternate physics world. The native shoe bridge owns physical contact.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
// One recovery/contact geometry for the running styles: Moderate and Sprint
// differ only through the player's canonical kinematic configuration.
// Control is the slow, close style (#1112): the same cycle works in a shorter
// space, so the runner stays nearer to the ball and touches it more often.
// With an opponent near the ball (opposed) every style keeps one geometry.
const CARRY_STYLES=new Set(['control','moderate','sprint']);
// Existing witnessed loose-ball eligibility ceiling, shared with the approach guard.
export const NATIVE_WITNESSED_CARRY_SPEED_MPS=7.2;
export const SHARED_CARRY_GEOMETRY=Object.freeze({releaseGap:.72,strikeGap:.59,separationSpeed:.55,catchup:.65,cruiseFraction:.88});
const CONTROL_CARRY_GEOMETRY=Object.freeze({...SHARED_CARRY_GEOMETRY,releaseGap:.60,separationSpeed:.30,catchup:.40});
// How much faster than the runner a Control touch may send the ball (m/s).
export const CONTROL_CARRY_BALL_LEAD_MPS=.80;
const carryGeometry=(phase,opposed)=>phase==='control'&&!opposed?CONTROL_CARRY_GEOMETRY:SHARED_CARRY_GEOMETRY;
// Where the runner settles to cut a ball rolling across a requested turn:
// behind it on its line and inside the new heading (metres), how firmly
// that place is followed (1/s), the speed into the turn once there, the
// reach at which a cut is attempted and the side the boot meets it from.
const TURN_BESIDE_GEOMETRY=Object.freeze({rear:.38,inside:.20,gain:4,entrySpeed:1,cutGap:.48,contactAngleRad:70*Math.PI/180});
// A runner turning the ball keeps running beside it while it still crosses
// the requested heading faster than this (m/s) and is not mostly along it.
const TURN_STILL_CROSSING=Object.freeze({acrossMps:1.2,minAlong:-.1,maxAlong:.6});
// The physical action executor declines a second push within 18 ticks. Do not
// start a swing it would refuse: leave that spacing plus a short swing.
export const DIRECTED_STRIKE_SPACING_TICKS=24;
// The boot that is not striking gives way to a ball rolling onto it (metres of
// clearance), unless the ball is heading for the body itself (metres of miss
// distance from its centre), and steps around a ball that has come between it
// and a body more than a leg's reach away (metres, m/s).
const FREE_BOOT=Object.freeze({yieldClearanceM:.15,guardM:.40,legReachM:.60,stepAroundMps:2});

// Side clearance and extra speed of a ball that is already running ahead (m, m/s).
const PASSING_BALL=Object.freeze({clearM:.26,fasterMps:1});
const STALLED_CARRY=Object.freeze({ticks:60,easeMps:.8});
export function planOpenCarryCycle({phase,configuration,player,ball,velocity,unit,previous=null,witnessTick=null,opposedRecovery=false,directionalReleaseHeading=null,directed=null,tick=null,opposed=false,runWithPassingBall=false}={}){
 const profile=carryGeometry(phase,opposed);
 if(!CARRY_STYLES.has(phase)||![configuration?.maxSpeedMps,configuration?.brakingMps2,player?.x,player?.y,player?.vx,player?.vy,ball?.x,ball?.y,velocity?.x,velocity?.y,unit?.x,unit?.y].every(Number.isFinite)||configuration.brakingMps2<=0||
  Math.abs(Math.hypot(unit.x,unit.y)-1)>1e-6)throw new TypeError('Real carry geometry required');
 const dx=ball.x-player.x,dy=ball.y-player.y,ahead=dx*unit.x+dy*unit.y,lateral=-dx*unit.y+dy*unit.x;
 const forward=velocity.x*unit.x+velocity.y*unit.y,runner=player.vx*unit.x+player.vy*unit.y;
 const gap=Math.hypot(dx,dy),pace=configuration.maxSpeedMps*profile.cruiseFraction;
 const witnessed=Number.isSafeInteger(witnessTick)&&witnessTick>0?witnessTick:null;
 // A change of pace is not a new physical touch. Carry ownership of
 // the ongoing release/intercept and its authenticated witness across phases.
 const prior=CARRY_STYLES.has(previous?.phase)?previous:null;
 const newTouch=witnessed!==null&&witnessed!==prior?.witnessTick;
 const ballAhead=forward>.55&&ahead>0&&Math.abs(lateral)<.45;
 const projected=ahead+Math.max(0,forward-runner)*.20;
 // A witnessed touch starts release. A ball actually accelerating away
 // after a strike attempt also cues safe running geometry, not possession.
 let stage=prior?.stage??'acquire';
 if(!ballAhead)stage='acquire';
 else if(newTouch||(stage==='strike'&&forward-runner>.60&&ahead>.46))stage='release';
 else if(stage==='release'){
  if(ahead>=profile.releaseGap)stage='roll';
  else if(forward<=runner+.12&&forward<=pace+.35)stage='intercept';
  // LOC-08: a real release already outside the strike envelope need
  // not keep braking the runner to manufacture the nominal roll gap.
  // Use the existing slow-roll criterion before that gap is reached.
  // No new strike is ready here; native withdrawal/START still owns it.
  else if(Number.isSafeInteger(prior?.witnessTick)&&prior.witnessTick>0&&
   ahead>profile.strikeGap&&forward<=pace*.60)stage='intercept';
 }else if(stage==='roll'&&forward<=pace+.20&&(forward<=runner+.12||
  // A witnessed, cleared release that has slowed substantially can be
  // intercepted before the runner has matched its speed. Otherwise the
  // roll-following waypoint keeps a slow runner behind a decelerating ball.
  (prior?.witnessTick!=null&&ahead>=profile.releaseGap&&forward<=pace*.60)))stage='intercept';
 else if(stage==='strike'&&gap>profile.strikeGap+.10)stage='intercept';
 else if(stage==='acquire'&&ballAhead)stage='intercept';
 // A fresh prepared transverse push can leave the runner on the side
 // of the new rolling line. Keep the existing .38m safety transition
 // to interception, but align at release speed rather than accelerate
 // toward a separating ball. Resume ordinary release once aligned.
 // No clock, widened reach or new contact witness.
 const alignRelease=directionalReleaseHeading!==null&&ballAhead&&
  ahead>=.30&&ahead<profile.releaseGap&&gap<=.85&&projected<=1.08&&
  forward-runner>.12&&forward<=configuration.maxSpeedMps&&
  (newTouch&&stage==='release'&&Math.abs(lateral)>.38||
   !newTouch&&prior?.directionalReleaseAlignment!=null);
 const lateralReleaseAlignment=alignRelease&&Math.abs(lateral)>.38;
 if(alignRelease&&!lateralReleaseAlignment)stage='release';
 if((stage==='release'||stage==='roll')&&(projected>1.08||Math.abs(lateral)>.38))stage='intercept';
 if(lateralReleaseAlignment)stage='intercept';
 const reachable=gap<=profile.strikeGap&&ahead>=.12&&Math.abs(lateral)<=.24&&
  (forward<=.55||forward-runner<=.45);
 if((stage==='acquire'||stage==='intercept')&&reachable)stage='strike';
 let requestedSpeed;
 if(stage==='release'||lateralReleaseAlignment){
  // Never accelerate merely to reach the new style's cruise speed
  // immediately after a genuine touch. A slower moving ball must not
  // be overtaken by the old minimum-cruise floor. Actual separation,
  // current running momentum and the existing reach guard own release.
  requestedSpeed=Math.min(pace,Math.max(0,forward-profile.separationSpeed),
   Math.max(pace*.78,runner));
 }else if(stage==='roll'){
  // Continue the free rolling episode until relative motion calls for
  // interception. A nominal pace alone cannot end the rolling episode.
  requestedSpeed=clamp(forward+.35*(ahead-profile.releaseGap),0,configuration.maxSpeedMps);
 }else if(stage==='intercept'||stage==='strike'){
  // Approach the predicted intercept, not a fixed distance behind the ball.
  const recovery=profile.catchup+Math.max(0,ahead-profile.releaseGap)*1.6;
  requestedSpeed=forward>.55?Math.min(configuration.maxSpeedMps,Math.max(pace*.83,forward+recovery)):
   Math.min(pace,Math.sqrt(2*configuration.brakingMps2*Math.max(.015,gap-.16)));
 }else requestedSpeed=Math.min(pace,Math.sqrt(2*configuration.brakingMps2*Math.max(.015,gap-.16)));
 // A missed native strike must not turn interception into running
 // through the sphere. The existing runner braking capacity determines
 // how much closing speed is safe before the common rear contact margin.
 // This is a relative stopping-distance bound, not a velocity override.
 if(ballAhead&&(stage==='intercept'||stage==='strike')){
  const closingRoom=Math.max(0,ahead-.30);
  const safeForward=Math.max(0,forward)+Math.sqrt(2*configuration.brakingMps2*closingRoom);
  requestedSpeed=Math.min(requestedSpeed,safeForward);
  // Running level with a ball under the body leaves no room for the boot:
  // after a long spell without a touch, ease off until it is in front again.
  const since=witnessed??prior?.witnessTick??null;
  if(ahead<.30&&Number.isSafeInteger(tick)&&since!==null&&tick-since>STALLED_CARRY.ticks)
   requestedSpeed=Math.min(requestedSpeed,Math.max(0,forward-STALLED_CARRY.easeMps));
 }
 if(!ballAhead&&ahead<.08)requestedSpeed=Math.min(pace,Math.sqrt(2*configuration.brakingMps2*gap));
 // The canonical free mover uses a stopping-distance law. Supply a
 // virtual target on the ball's intended line, not a velocity override.
 const distance=requestedSpeed**2/(2*configuration.brakingMps2);
 const offset=-ahead+Math.sqrt(Math.max(0,distance**2-lateral**2));
 // Recover a stationary or slowly rolling ball from its rear quarter.
 // The generic centre-to-centre chase can leave a player directly on
 // top of the sphere, where neither shoe has a valid forward strike.
 const slowBall=Math.hypot(velocity.x,velocity.y)<=2.5;
 const rearAligned=ahead>=.34&&Math.abs(lateral)<=.20;
 // Preserve a geometric recovery intent until the runner is back
 // behind the ball; changing pace or crossing the .12m trigger must
 // not alternate rear recovery with an immediate new strike.
 // Extend movement-only continuity of an already witnessed opposed
 // rear-quarter approach through the existing loose-ball pursuit envelope.
 // Do not start a new outer recovery, carry a side across a changed
 // bearing, or treat a fresh touch as continuation.
 const sameRecoveryBearing=prior?.opposedRecoveryBearing&&
  prior.opposedRecoveryBearing.x*unit.x+prior.opposedRecoveryBearing.y*unit.y>=1-1e-6;
 const continueOpposed=opposedRecovery&&sameRecoveryBearing&&prior?.rearRecovery===true&&
  Number.isSafeInteger(prior.witnessTick)&&prior.witnessTick>0&&!newTouch&&!rearAligned;
 const rolling=Math.hypot(velocity.x,velocity.y);
 const along=directed?(velocity.x*directed.x+velocity.y*directed.y)/Math.max(.1,rolling):1;
 // Falling back behind a ball that still crosses the turn gives it away.
 const stillCrossing=directed!==null&&Math.abs(velocity.x*directed.y-velocity.y*directed.x)>TURN_STILL_CROSSING.acrossMps&&
  along>TURN_STILL_CROSSING.minAlong&&along<TURN_STILL_CROSSING.maxAlong;
 // A ball already rolling the wanted way, clear of the legs and faster than the
 // runner will be in front on its own: set off with it instead of falling back.
 const passesAhead=runWithPassingBall&&directed===null&&!opposedRecovery&&Math.abs(lateral)>=PASSING_BALL.clearM&&
  ahead>-.45&&forward-runner>=PASSING_BALL.fasterMps;
 const reorient=!stillCrossing&&!passesAhead&&slowBall&&(gap<=.85||continueOpposed&&gap<=1.35)&&
  (ahead<.12||prior?.rearRecovery===true&&!rearAligned);
 let target,recoverySide=null;
 if(reorient){
  stage='acquire';
  recoverySide=prior?.rearRecovery===true&&[1,-1].includes(prior.recoverySide)?
   prior.recoverySide:Math.abs(lateral)>.035?-Math.sign(lateral):Math.sign(unit.x)||1;
  const clearance=ahead<.12?.32:0;
  target={x:ball.x-unit.x*.42-unit.y*recoverySide*clearance,y:ball.y-unit.y*.42+unit.x*recoverySide*clearance};
 }else target=ahead<.08?{x:ball.x,y:ball.y}:{x:ball.x+unit.x*offset,y:ball.y+unit.y*offset};
 // A ball still running across the requested heading cannot be cut from
 // behind its old line. Run with it and settle beside it, on the rear side of
 // the new heading, so that a boot can meet it. This is only a waypoint for
 // the ordinary mover: no contact, reach or ball velocity follows from it.
 let besideRoll=0;
 if(directed&&!reorient){
  const ramp=(value,range)=>clamp(value/range,0,1);
  const speed=Math.hypot(velocity.x,velocity.y),share=(velocity.x*directed.x+velocity.y*directed.y)/Math.max(speed,.1);
  // Only a fast, mostly crosswise roll. A reversal keeps the ordinary
  // approach. Ramps avoid flipping between the two waypoints.
  besideRoll=ramp(speed*Math.sqrt(Math.max(0,1-share**2))-1,.6)*ramp(.75-share,.2)*ramp(share+.2,.15);
  if(besideRoll>0){
   const beside=TURN_BESIDE_GEOMETRY;
   const ex=dx-velocity.x/speed*beside.rear-directed.x*beside.inside;
   const ey=dy-velocity.y/speed*beside.rear-directed.y*beside.inside;
   // Once settled, start moving into the turn together with the push.
   const enter=beside.entrySpeed*(1-ramp(Math.hypot(ex,ey)-.08,.15));
   let vx=velocity.x+beside.gain*ex+enter*directed.x,vy=velocity.y+beside.gain*ey+enter*directed.y;
   const wanted=Math.hypot(vx,vy),limit=Math.min(1,configuration.maxSpeedMps/Math.max(wanted,1e-6));
   vx*=limit;vy*=limit;
   const reach=wanted*limit/(2*configuration.brakingMps2);
   target={x:target.x+besideRoll*(player.x+vx*reach-target.x),y:target.y+besideRoll*(player.y+vy*reach-target.y)};
   requestedSpeed+=besideRoll*(wanted*limit-requestedSpeed);
  }
 }
 // A cut attempted at full reach only grazes the ball. Wait until it is
 // close enough for one push to change its direction.
 const cutTooFar=besideRoll>.5&&gap>TURN_BESIDE_GEOMETRY.cutGap;
 const lastTouch=witnessed??prior?.witnessTick??null;
 const tooSoon=directed!==null&&Number.isSafeInteger(tick)&&lastTouch!==null&&tick-lastTouch<DIRECTED_STRIKE_SPACING_TICKS;
 return Object.freeze({phase,stage,witnessTick:lastTouch,
  ...(lateralReleaseAlignment&&!reorient?{directionalReleaseAlignment:directionalReleaseHeading}:{}),
  ...(reorient?{rearRecovery:true,recoverySide,...(opposedRecovery?{opposedRecoveryBearing:Object.freeze({x:unit.x,y:unit.y})}:{})}:{}),
  ...(besideRoll>0?{besideRoll}:{}),
  ...(passesAhead&&!reorient?{faceBall:true}:{}),
  ...(directed!==null?{directed:true}:{}),
  strikeReady:stage==='strike'&&!cutTooFar&&!tooSoon,requestedSpeedMps:requestedSpeed,releaseGapM:profile.releaseGap,
  aheadM:ahead,relativeForwardMps:forward-runner,target:Object.freeze(target)});
}

// A temporary loss of the Carry movement proposal must not abandon an
// unfinished physical withdrawal during an ordinary ground-ball approach.
// A different action (shot, pass, defensive intervention) retains priority.
export function keepOpenCarryWithdrawal({cycle,previousCycleActive,withdrawalPending,activeContact,movementKind,grounded}={}){
 return !!cycle||!!(grounded&&previousCycleActive&&(withdrawalPending||activeContact)&&
  (movementKind==='carry-ball'||movementKind==='approach-ball'));
}

// During witnessed opposed acquisition, the 1.6m/s stride cap is
// relative to the actual body translation, as in receiving Brake.
// The independent whole-shoe 7m/s cap and radial contact guard still
// apply. No new strike, contact, possession or body displacement.
export function opposedCarryStrideBodyStep({player,cycle,intent,velocity}={}){
 const heading=intent?.heading;
 if(intent?.stop!==false||!['acquire','strike'].includes(cycle?.stage)||
  !Number.isSafeInteger(cycle?.witnessTick)||cycle.witnessTick<=0||
  ![heading?.x,heading?.y,velocity?.x,velocity?.y,player?.vx,player?.vy].every(Number.isFinite))return null;
 const speed=Math.hypot(velocity.x,velocity.y);
 if(velocity.x*heading.x+velocity.y*heading.y>=-Math.max(.12,.12*speed))return null;
 return Object.freeze({x:player.vx/60,y:player.vy/60});
}

// Foot intent is explicitly separate from the running gait. The support
// boot cannot aim at the ball; one selected boot can approach it only in
// the strike state. Physical Rapier START/END remains authoritative.
export function planOpenCarryShoeTargets({player,ball,stance,profile,radiusM,forwardOffsetM,cycle,foot=null,withdrawing=false,actualFeet=null,pushHeading=null}={}){
 const c=Math.cos(player.facingRad),s=Math.sin(player.facingRad);
 const dx=ball.x-player.x,dy=ball.y-player.y,ahead=dx*c+dy*s,lateral=-dx*s+dy*c;
 const clearance=radiusM+profile.halfWidthM+profile.roundingM+.035;
 const local=f=>({forward:(f.x-player.x)*c+(f.y-player.y)*s,side:-(f.x-player.x)*s+(f.y-player.y)*c});
 const at=(f,forward,side)=>Object.freeze({...f,x:player.x+forward*c-side*s,y:player.y+forward*s+side*c});
 const receiving=cycle.brakeAnticipation===true&&cycle.brakeRequested===true&&cycle.turnBearing&&actualFeet;
 const receiveCenter=receiving?{x:ball.x-cycle.turnBearing.x*(radiusM+profile.halfLengthM+profile.roundingM),y:ball.y-cycle.turnBearing.y*(radiusM+profile.halfLengthM+profile.roundingM)}:null;
 const distanceToReceive=name=>{
  const f=actualFeet[name];
  return Math.hypot(f.x+forwardOffsetM*Math.cos(f.facingRad)-receiveCenter.x,f.y+forwardOffsetM*Math.sin(f.facingRad)-receiveCenter.y);
 };
 // A braking boot must actually be on its way to the incoming side.
 // Choosing by body-local lateral bearing alone can select the trailing
 // boot while the other one is already at the legal receiving quarter.
 let choose=foot??(receiving?(distanceToReceive('left')<distanceToReceive('right')?'left':'right'):
  Math.abs(lateral)>.045?(lateral>0?'left':'right'):
  local(stance.left).forward>local(stance.right).forward?'left':'right');
 const near=ahead>-.10&&ahead<.88&&Math.abs(lateral)<.38;
 const strike=!withdrawing&&cycle.strikeReady&&ahead>=.12&&ahead<=.69&&Math.abs(lateral)<=.26;
 // Prefer the existing boot on the separating side of a crosswise
 // requested push before locking the ordinary striking foot. No change
 // to shoe targets, readiness or the real post-step direction gate.
 if(strike&&foot===null&&!cycle.brakeRequested&&actualFeet&&pushHeading&&
    Math.abs(c*pushHeading.x+s*pushHeading.y)<Math.SQRT1_2){
  const separating=name=>{
   const f=actualFeet[name];
   if(![f?.x,f?.y,f?.facingRad].every(Number.isFinite))return false;
   const x=ball.x-f.x-forwardOffsetM*Math.cos(f.facingRad);
   const y=ball.y-f.y-forwardOffsetM*Math.sin(f.facingRad);
   return x*pushHeading.x+y*pushHeading.y>.1*Math.hypot(x,y);
  };
  const alternate=choose==='left'?'right':'left';
  if(!separating(choose)&&separating(alternate))choose=alternate;
 }
 // A push across the body needs the boot on the far side of the ball.
 // Directly behind it, the same contact could not send the ball sideways.
 const pushSide=pushHeading?Math.sign(-pushHeading.x*s+pushHeading.y*c):0;
 const outside=strike&&!cycle.brakeRequested&&pushSide!==0&&
  Math.abs(c*pushHeading.x+s*pushHeading.y)<Math.SQRT1_2;
 if(outside&&foot===null)choose=pushSide>0?'right':'left';
 const target=(name,sign)=>{
  const f=stance[name],p=local(f);
  if(strike&&name===choose){
   const reach=forwardOffsetM+profile.halfLengthM+profile.roundingM+radiusM;
   if(receiving){
    const rx=receiveCenter.x-player.x,ry=receiveCenter.y-player.y;
    return at(f,clamp(rx*c+ry*s-forwardOffsetM,-.09,.16),clamp(-rx*s+ry*c,-.16,.16));
   }
   if(outside){
    // Meet the ball on its outer rear quarter with the inner front edge
    // of the boot, mostly from the side.
    const edge=radiusM+profile.roundingM-.015,angle=TURN_BESIDE_GEOMETRY.contactAngleRad;
    return at(f,clamp(ahead-1.15*profile.halfLengthM-Math.cos(angle)*edge-forwardOffsetM,-.09,.28),
     clamp(lateral-pushSide*(profile.halfWidthM+Math.sin(angle)*edge),-.36,.36));
   }
   // The ball rolls on during the step the boot takes: meet it where it will be.
   const roll=cycle.rollMps;
   if(roll)return at(f,clamp(ahead+(roll.x*c+roll.y*s)/60-reach+.015,-.09,.24),clamp(lateral+(roll.y*c-roll.x*s)/60,-.16,.16));
   return at(f,clamp(ahead-reach+.015,-.09,.16),clamp(lateral,-.16,.16));
  }
  if(!near&&!withdrawing)return f;
  const lane=(withdrawing?lateral:clamp(lateral,-.10,.10))+sign*clearance;
  const side=sign>0?Math.max(p.side,lane):Math.min(p.side,lane);
  if(withdrawing&&actualFeet?.[name]){
   // Retreat away from the actual sphere, not blindly backwards along
   // the runner's heading. A shoe ahead of a ball must never retreat
   // through it. Keep the physical shoe orientation during nearby escape.
   const prior=actualFeet[name],pc=Math.cos(prior.facingRad),ps=Math.sin(prior.facingRad);
   const x=prior.x+forwardOffsetM*pc,y=prior.y+forwardOffsetM*ps;
   const dx=x-ball.x,dy=y-ball.y,d=Math.hypot(dx,dy);
   const envelope=radiusM+Math.hypot(profile.halfLengthM,profile.halfWidthM)+profile.roundingM+.035;
   if(d<envelope){
    const ux=d>1e-8?dx/d:-s*sign,uy=d>1e-8?dy/d:c*sign;
    return Object.freeze({...prior,x:prior.x+.08*ux,y:prior.y+.08*uy});
   }
   // After an explicit directional release both actual shoe centres can
   // end up on the same side of the rolling sphere. A direct return to
   // the opposite anatomical lane then crosses the clearance envelope
   // and the independent radial guard can prevent it indefinitely.
   // Route only the displaced shoe around the rear of the actual ball,
   // keeping withdrawal active; END and the existing bilateral clearance
   // gate still decide when a new strike is permitted.
   if(near&&pushHeading&&!cycle.brakeRequested&&actualFeet){
    const other=actualFeet[name==='left'?'right':'left'];
    if([other?.x,other?.y,other?.facingRad,f.facingRad].every(Number.isFinite)){
     const ox=other.x+forwardOffsetM*Math.cos(other.facingRad)-ball.x;
     const oy=other.y+forwardOffsetM*Math.sin(other.facingRad)-ball.y;
     const actualForward=dx*c+dy*s,actualSide=-dx*s+dy*c;
     const otherSide=-ox*s+oy*c;
     if(sign*actualSide<0&&sign*otherSide<0){
      // The target stays behind the existing circumscribed envelope.
      // Permit the lateral leg only after the actual centre reaches
      // the same .025m clearance used by the native withdrawal gate.
      const rearClear=envelope-.010;
      const targetSide=actualForward<=-rearClear?clamp(side,-.42,.42):lateral+actualSide;
      const angle=f.facingRad-player.facingRad;
      return at(f,ahead-envelope-forwardOffsetM*Math.cos(angle),
       targetSide-forwardOffsetM*Math.sin(angle));
     }
    }
   }
   // Once geometrically clear, recover the ordinary lateral running
   // lane. The swept-step guard also protects this return trajectory.
   return at(f,Math.min(p.forward,-.08),clamp(side,-.42,.42));
  }
  return at(f,Math.min(p.forward,withdrawing?-.08:strike?-.10:.015),clamp(side,-.32,.32));
 };
 return Object.freeze({left:target('left',1),right:target('right',-1),
  selectedFoot:strike?choose:null,stage:withdrawing?'withdrawal':cycle.stage,
  source:'shared-native-carry-cycle',realContactsOnly:true,physicsImposed:false});
}

// Bound a current open-carry shoe's real proxy trajectory in the ball's
// radial frame. The support/withdrawing boot must not deliberately close
// the gap; the selected strike boot may close at a bounded relative pace.
// This limits only proposed shoe translation (not Rapier, ball or events).
export function boundOpenCarryShoeStep({desired,previous,ball,velocity,profile,radiusM,forwardOffsetM,strike=false,brake=false,bodyStep=null,directionalRoll=false,body=null}={}){
 const center=f=>({x:f.x+forwardOffsetM*Math.cos(f.facingRad),y:f.y+forwardOffsetM*Math.sin(f.facingRad)});
 const a=center(previous),z=center(desired),dx=ball.x-a.x,dy=ball.y-a.y,d=Math.hypot(dx,dy);
 if(d<1e-8)return desired;
 const ux=dx/d,uy=dy/d;
 let sx=z.x-a.x,sy=z.y-a.y;
 const radial=sx*ux+sy*uy,ballRadial=(velocity.x*ux+velocity.y*uy)/60;
 const envelope=radiusM+Math.hypot(profile.halfLengthM,profile.halfWidthM)+profile.roundingM;
 if(d-envelope>Math.hypot(sx,sy)+Math.hypot(velocity.x,velocity.y)/60+.025)return desired;
 // An incoming Brake is a receiving motion, not a forward kick.
 // Yield with the measured incoming sphere instead of driving the
 // selected boot into it at the ordinary 2m/s closing allowance.
 // Restrict only the near-contact kinematic target; the real solver,
 // contact START and independent braking direction gate still decide.
 const cushioning=brake&&strike&&ballRadial<0&&(Math.hypot(velocity.x,velocity.y)<1||bodyStep!==null);
 // The bounding circle is an early warning, not the actual contact
 // surface. Use the existing rounded shoe's planar clearance to close
 // the remaining free space before yielding near its physical surface.
 // This is a conservative movement estimate, never a contact witness.
 const pc=Math.cos(previous.facingRad),ps=Math.sin(previous.facingRad);
 const forward=dx*pc+dy*ps,side=-dx*ps+dy*pc;
 const clearance=Math.max(0,Math.hypot(Math.max(0,Math.abs(forward)-profile.halfLengthM),
  Math.max(0,Math.abs(side)-profile.halfWidthM))-profile.roundingM-radiusM);
 const relativeBudget=Math.max(-ballRadial*.40,Math.min(.9/60,Math.max(0,clearance-.003)));
 // A witnessed, separating directional roll can already be close to
 // the loose-ball speed ceiling. Reserve speed headroom before the
 // selected boot reaches it. Twice the relative radial closing speed
 // is a conservative elastic-contact estimate, NOT a solver prediction:
 // friction, actual contact normal and rotation can change the outcome.
 // Never speed up the shoe, alter the ball, or authorize contact.
 const rollingHeadroom=directionalRoll&&strike&&!brake&&ballRadial>0?
  Math.max(0,NATIVE_WITNESSED_CARRY_SPEED_MPS-Math.hypot(velocity.x,velocity.y))/2:Infinity;
 const closingAllowance=strike?Math.min(2,rollingHeadroom)/60:0;
 // While carrying towards a requested heading (body given), the free boot
 // must not kick a ball that rolls onto it, but it still has to
 // shield a trunk standing in the ball's path relative to the runner.
 const relativeX=velocity.x-(body?.vx??0),relativeY=velocity.y-(body?.vy??0),relativeSpeed=Math.hypot(relativeX,relativeY);
 const bodyX=ball.x-(body?.x??0),bodyY=ball.y-(body?.y??0);
 const guards=relativeSpeed>.05&&bodyX*relativeX+bodyY*relativeY<0&&
  Math.abs(bodyX*relativeY-bodyY*relativeX)/relativeSpeed<FREE_BOOT.guardM;
 const free=body!==null&&!strike&&!brake;
 const yielding=free&&!guards&&ballRadial<0&&clearance<FREE_BOOT.yieldClearanceM;
 const cap=cushioning?ballRadial+relativeBudget:yielding?ballRadial:Math.max(0,ballRadial+closingAllowance);
 let tangent=-sx*uy+sy*ux;
 const tangentCap=cushioning?(clearance>.015?.35:.15)/60:Infinity;
 if(free&&radial>cap){
  const homeX=body.x-a.x,homeY=body.y-a.y;
  if(Math.hypot(homeX,homeY)>FREE_BOOT.legReachM&&homeX*ux+homeY*uy>d){
   const side=homeY*ux-homeX*uy,way=Math.abs(side)>.05?side:relativeX*uy-relativeY*ux;
   tangent=Math.sign(way||1)*Math.max(Math.abs(tangent),FREE_BOOT.stepAroundMps/60);
  }
 }
 if(radial<=cap&&Math.abs(tangent)<=tangentCap)return desired;
 // Project to a tangent/outgoing trajectory; unlike scaling a closing
 // vector to zero, this still allows a genuine lateral release step.
 const safeRadial=Math.min(radial,cap);
 const safeTangent=clamp(tangent,-tangentCap,tangentCap);
 sx=safeRadial*ux-safeTangent*uy;sy=safeRadial*uy+safeTangent*ux;
 const c=Math.cos(desired.facingRad),s=Math.sin(desired.facingRad);
 const lateral=Math.abs(-sx*s+sy*c),length=Math.hypot(sx,sy);
 // The ball-clearance projection must not reintroduce a world-space
 // lateral cap that strands both shoes behind a translating body.
 const bodyLateral=brake&&bodyStep!==null?Math.abs(-bodyStep.x*s+bodyStep.y*c):0;
 const q=Math.min(1,(7/60-1e-6)/Math.max(length,1e-9),(1.6/60+bodyLateral)/Math.max(lateral,1e-9));
 return Object.freeze({...desired,x:a.x+q*sx-forwardOffsetM*c,y:a.y+q*sy-forwardOffsetM*s});
}
