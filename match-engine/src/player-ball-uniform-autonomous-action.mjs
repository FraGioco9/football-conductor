import {attackDirection,validateAttackPolarity,inNativeGroundShotRange,NATIVE_GROUND_SHOT_MAX_RANGE_M} from './match-directions.mjs';
import {withoutOffsideMates} from './offside.mjs';
import {nearestNativeCarryOpponent} from './solo-carry-phases.mjs';
import {planNativeGroundLeadPass,planWeightedGroundPass,nativeGroundPassDistanceScale} from './native-ground-lead-pass.mjs';
import {createNativeContestRequest,createNativeCarryRequest,createNativeActionRestriction,evaluateNativeActionRestriction,createNativeFundamentalMask,nativeFundamentalAllowed,nativePhysicalActionAllowed} from './native-fundamental-mask.mjs';
import {nativePlayerObjective,objectiveTakesOpponentOn} from './player-objectives.mjs';
import {BALL_MASS_KG} from './core.mjs';
// ME-PB-55 / A4.2b.1: self-contained, uniform 22-player football action
// policy, called ONLY after an INTERNAL genuine Rapier shoe START.
// Pure decision: never applies impulses, never accepts an authenticated
// match command or produces official possession, shots/goals/results.
import {INITIAL_PLAYERS,PLAYER_PITCH,PLAYER_VERSION} from './player-movement.mjs';
import {chooseBasicDefensiveAttempt}
 from './basic-defensive-physical-actions-b03.mjs';
import {chooseSmallSidedContextAction,chooseNativeFootballAction,MAX_GOAL_DISTANCE_M}
 from './small-sided-context-choice.mjs';


import {chooseIsolatedDribbleTouch,chooseSharedDuelTouch,chooseDirectedDribbleTouch,chooseCollectiveDefensiveTouch,isNativeRecoveryLocked,planNativeCarryTouch,chooseNativePassInterceptionTouch} from './isolated-dribble-touches.mjs';
export const UNIFORM_AUTONOMOUS_ACTION_VERSION=
 'me-pb-55-closed-real-contact-uniform-action-v1';
export const UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS=12;
export function nativeActionCooldownTicks({pairedPhysicalSource=false,isolatedDribbleContext=null}={}){
 return !pairedPhysicalSource&&['dribble-1v1','carry-solo'].includes(isolatedDribbleContext?.situationId)?4:UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS;
}
const ACTION_IMPULSE_NS=Object.freeze({pass:2.4,shot:3.0,cross:2.7,save:2.6,tackle:1.9,interception:2.1,clearance:2.7,carry:0.42});
// C3.2a: a small GROUND touch is a real Rapier impulse, NOT a virtual
// dribble or privileged possession. Only isolated autonomousCarry fixtures.
const MAX_GAP_M=0.85;
const MAX_HEIGHT_M=0.12;
const PASS_LANE_MIN_CLEARANCE_M=1.9;
const SHOT_LANE_MIN_CLEARANCE_M=2.4;
// Functional-only provisional CROSS: winger with an actually observed
// goal-area teammate; do not treat a cross attempt as pass completion.
export const CROSS_WING_MIN_ABS_Y_M=20;
export const CROSS_WING_MAX_ABS_Y_M=32;
export const CROSS_ATTACK_MIN_X_M=24;
export const CROSS_ATTACK_MAX_X_M=45;
export const CROSS_LANE_MIN_CLEARANCE_M=1.4;

// C2.3b: realistic medium-range attempts, with near-post lanes selected
// only from LIVE opponent positions; this is tactical geometry, not scoring.
export const SHOT_MAX_RANGE_M=NATIVE_GROUND_SHOT_MAX_RANGE_M;
export const SHOT_HALF_GOAL_AIM_Y_M=3.1;
const IMMEDIATE_PRESSURE_M=3.0;
// Closer than this an opponent can reach the ball before it is under control.
const CLEARANCE_PRESSURE_M=1.5;
export const BASIC_KEEPER_SAVE_VERSION='actions-b02-authentic-keeper-foot-parry-v1';
// No catch, gloves or airborne body simulated yet: one native shoe parry
// of an ACTUAL incoming ball is an attempt, never an official save.
export function eligibleLiveKeeperSave(player,ballPosition,ballVelocity,attackPolarity=1){
 if(player.role!=='goalkeeper')return false;
 const attack=attackDirection(player.team,attackPolarity);
 const ownGoalX=-attack*PLAYER_PITCH.lengthM/2;
 return Math.abs(ownGoalX-ballPosition.x)<=12&&
  Math.abs(ballPosition.y)<=4.5&&
  ballVelocity.x*attack<=-0.5;
}
// Current paired exercises rank the same live options as collective play.
// A current canonical Carry intent is not limited to an arbitrary attacking
// zone. Shot/pass ranking still decides among the permitted affordances;
// the executor still requires exclusive real contact and its existing cap.
export function nativeCarryActionGeometry({ball,velocity,attack,collective=false,liveRanking=false,movement=null,shotAllowed=true,playerId,tick,nearestOpponentM=0}={}){
 if(![ball?.x,ball?.y,velocity?.x,velocity?.y].every(Number.isFinite)||Math.hypot(velocity.x,velocity.y)>8)return false;
 const current=liveRanking&&movement?.id===playerId&&movement.tick===tick&&
  movement.kind==='carry-ball'&&movement.originalCanonicalMover===true&&movement.readOnly===true;
 // Outside the attacking zone too, a player with room keeps the ball at his
 // feet; only an opponent already on top of him justifies a hurried clearance.
 const unhurried=liveRanking&&nearestOpponentM>=CLEARANCE_PRESSURE_M;
 if(current||unhurried||liveRanking&&!shotAllowed)
  return Math.abs(ball.x)<=52.61&&Math.abs(ball.y)<=34.11;
 return Math.abs(ball.y)<=20&&(collective||attack*ball.x>=-30)&&
  attack*ball.x<=45&&Math.abs(52.5*attack-ball.x)>5;
}
export function nativeCarryImpulseAvailable(proposal){
 return proposal!==null&&Number.isFinite(proposal?.magnitudeNs)&&proposal.magnitudeNs>=0.025;
}
export function usesNativeLiveActionRanking({nativeActionPolicy=false,pairedPhysicalSource=false}={}){
 return nativeActionPolicy||pairedPhysicalSource;
}
export const UNIFORM_ACTION_CONTEXT_VERSION='me-pb-55-contextual-lane-observation-v1';
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const ids=Object.freeze(INITIAL_PLAYERS.map(p=>p.id));

// Pure geometry: opponent presence is a risk indicator, NEVER proof that
// an interception, tackle or goal occurred. Shared for both teams.
// No opponents means an unobstructed pitch, not invalid infinite geometry.
// 150 m exceeds the pitch diagonal and matches the bounded scorer contract.
// A malformed live coordinate still produces NaN and fails validation.
const OPEN_PITCH_CLEARANCE_M=150;
const nearOpponent=(point,team,players)=>Math.min(
 OPEN_PITCH_CLEARANCE_M,...players.filter(p=>p.team!==team)
  .map(p=>Math.hypot(p.x-point.x,p.y-point.y))
);
function lineClearance(from,to,team,players){
 const dx=to.x-from.x,dy=to.y-from.y,den=dx*dx+dy*dy;
 if(den<=1e-8)return 0;
 return Math.min(OPEN_PITCH_CLEARANCE_M,...players.filter(p=>p.team!==team).map(p=>{
  const projection=Math.max(0,Math.min(1,
   ((p.x-from.x)*dx+(p.y-from.y)*dy)/den));
  return Math.hypot(p.x-(from.x+dx*projection),
   p.y-(from.y+dy*projection));
 }));
}
export function chooseLiveShotLane(ball,goalX,team,players,{minimumClearanceM=SHOT_LANE_MIN_CLEARANCE_M,aimY=null}={}){
 // Centre first, then the two open goal-mouth lanes. Each aim point
 // fits inside 7.32m goal width with the canonical 0.11m ball radius.
 // Ball contact/impulse is still authorized ONLY by Rapier shoe START.
 const candidates=aimY===null?[0,-SHOT_HALF_GOAL_AIM_Y_M,SHOT_HALF_GOAL_AIM_Y_M]:[aimY];
 if(!Number.isFinite(minimumClearanceM)||minimumClearanceM<0||candidates.some(y=>!Number.isFinite(y)||Math.abs(y)>SHOT_HALF_GOAL_AIM_Y_M))return null;
 for(const targetY of candidates){
  const target=Object.freeze({x:goalX,y:targetY});
  const clearance=lineClearance(ball,target,team,players);
  if(clearance>=minimumClearanceM)
   return Object.freeze({target,clearance});
 }
 return null;
}
// Active goalkeeper duel: scoring intent instead of a seeded shot/carry
// lottery. A goalkeeper is a potential blocker, not an impenetrable
// 2.4m exclusion zone. Rank real goal-mouth lanes; allow a contested
// attempt near goal. All contacts and shot outcomes stay physical.
export function rankNativeKeeperGoalLanes(ball,team,players,attackPolarity=1){
 const dir=attackDirection(team,attackPolarity),goalX=dir*52.5,distance=(goalX-ball.x)*dir;
 if(![ball.x,ball.y].every(finite)||distance<=0.25||Math.abs(ball.y)>20||!Array.isArray(players))return null;
 const keepers=players.filter(p=>p.team!==team&&p.role==='goalkeeper');
 if(!keepers.length)return null;
 const field=players.filter(p=>p.team!==team&&p.role!=='goalkeeper');
 const minimum=distance<=7?0:distance<=15?0.40:1.0;
 const candidates=[-3.1,-2.2,-1.1,0,1.1,2.2,3.1].map(y=>{
  const target=Object.freeze({x:goalX,y});
  const keeperClearance=lineClearance(ball,target,team,keepers),fieldClearance=lineClearance(ball,target,team,field);
  return Object.freeze({target,clearance:Math.min(keeperClearance,fieldClearance),keeperClearance,fieldClearance});
 }).sort((a,b)=>b.clearance-a.clearance||Math.abs(a.target.y)-Math.abs(b.target.y)||a.target.y-b.target.y);
 const lane=distance<=26?candidates.find(c=>c.fieldClearance>=SHOT_LANE_MIN_CLEARANCE_M&&c.keeperClearance>=minimum)??null:null;
 return Object.freeze({lane,best:candidates[0],minimum,distance});
}
// Current native shots prefer the greatest measured clearance among
// eligible keeper lanes; identical selection in every paired exercise
// and open play. Ordinary lanes remain the fallback without a keeper.
export function chooseNativeGroundShotLane(ball,team,players,attackPolarity=1){
 const ranked=rankNativeKeeperGoalLanes(ball,team,players,attackPolarity);
 const ordinary=chooseLiveShotLane(ball,attackDirection(team,attackPolarity)*52.5,team,players);
 return Object.freeze({lane:ranked?.lane??ordinary,minimum:ranked?.lane?ranked.minimum:undefined});
}
// Historical unpaired adapter; current paired exercises use live ranking.
export function chooseKeeperDuelAttackIntent(ball,velocity,team,keeper,allowedFundamentals=null,attackPolarity=1){
 const mask=createNativeFundamentalMask(allowedFundamentals);
 if(!keeper||!['home','away'].includes(team)||![ball.x,ball.y,velocity.x,velocity.y,keeper.x,keeper.y].every(finite))return null;
 const ranked=rankNativeKeeperGoalLanes(ball,team,[{...keeper,team:keeper.team??(team==='home'?'away':'home'),role:'goalkeeper'}],attackPolarity);
 if(!ranked)return null;
 const {best,minimum,distance,lane}=ranked,dir=attackDirection(team,attackPolarity);
 if(nativeFundamentalAllowed(mask,'shot')&&lane)
  return Object.freeze({action:'shot',lane,minimum});
 // When the opening is poor, move toward a better shooting position,
 // not repeatedly push the ball in an arbitrary absolute direction.
 const aimY=Math.max(-8,Math.min(8,best.target.y));
 const angle=Math.atan2(aimY-ball.y,Math.max(distance,3));
 const vx=dir*3.0*Math.cos(angle),vy=3.0*Math.sin(angle);
 const dx=vx-velocity.x,dy=vy-velocity.y;
 const correction=Math.hypot(dx,dy);
 if(!nativeFundamentalAllowed(mask,'carry')||correction<0.08)return null;
 return Object.freeze({action:'carry',dx,dy,magnitude:Math.min(0.42,0.43*correction),
  lane:best,minimum});
}
// Distinct high/wide CROSS uses a LIVE same-team penalty-area option.
// Never stages a teammate, creates a contact, or awards a header/goal.
// FULL-FIELD-01: with all 22 on the pitch the winger may cross up to the goal
// line and from a little further inside, to a team-mate who is marked but free
// to jump. The LABs keep their staged window.
const FULL_FIELD_CROSS=Object.freeze({maxX:51,minAbsY:14,minGapM:0.9,minLaneM:0.9,recipientMinX:33,recipientMaxAbsY:14});
export function chooseLiveCrossRecipient(actor,ball,players,attackPolarity=1,requiredRecipientId=null,fullField=false){
 const attack=attackDirection(actor.team,attackPolarity);
 const W=fullField?FULL_FIELD_CROSS:{maxX:CROSS_ATTACK_MAX_X_M,minAbsY:CROSS_WING_MIN_ABS_Y_M,minGapM:1.6,minLaneM:CROSS_LANE_MIN_CLEARANCE_M,recipientMinX:35,recipientMaxAbsY:12};
 if(actor.role==='goalkeeper'||
    attack*ball.x<CROSS_ATTACK_MIN_X_M||
    attack*ball.x>W.maxX||
    Math.abs(ball.y)<W.minAbsY||
    Math.abs(ball.y)>CROSS_WING_MAX_ABS_Y_M)return null;
 const choices=players.filter(p=>p.team===actor.team&&
  p.id!==actor.id&&p.role!=='goalkeeper'&&(requiredRecipientId===null||p.id===requiredRecipientId)&&
  attack*p.x>=W.recipientMinX&&attack*p.x<=49&&Math.abs(p.y)<=W.recipientMaxAbsY)
  .map(p=>{
   const distanceM=Math.hypot(p.x-ball.x,p.y-ball.y);
   return {player:p,distanceM,
    laneClearanceM:lineClearance(ball,p,actor.team,players),
    defenderGapM:nearOpponent(p,actor.team,players)};
  }).filter(p=>p.distanceM>=8&&p.distanceM<=40&&
   p.laneClearanceM>=W.minLaneM&&
   p.defenderGapM>=W.minGapM)
  .sort((a,b)=>b.laneClearanceM-a.laneClearanceM||
   a.distanceM-b.distanceM||
   ids.indexOf(a.player.id)-ids.indexOf(b.player.id));
 return choices[0]??null;
}
// AERIAL-05: a long pass is a pass subtype, never a disguised cross.
// A distant forward teammate with a safe receiving area is preferred only
// when the ordinary short ground pass or a viable shot is not available.
export function chooseNativeLoftedRecipient(actor,ball,players,attackPolarity=1,requiredProfile=null,requiredRecipientId=null){
 if(!actor||actor.role==='goalkeeper'||!Array.isArray(players)||![actor.x,actor.y,ball?.x,ball?.y].every(finite))return null;
 const dir=attackDirection(actor.team,attackPolarity);
 return players.filter(p=>p.team===actor.team&&p.id!==actor.id&&p.role!=='goalkeeper'&&(requiredRecipientId===null||p.id===requiredRecipientId))
  .map(p=>{
   const distanceM=Math.hypot(p.x-ball.x,p.y-ball.y),forwardM=dir*(p.x-ball.x),gapM=nearOpponent(p,actor.team,players);
   const laneClearanceM=lineClearance(ball,p,actor.team,players);
   const switchLane=ball.y*p.y<0&&Math.abs(ball.y)>=12&&Math.abs(p.y)>=12&&Math.abs(ball.y-p.y)>=26&&forwardM>=-8;
   const profile=distanceM>=26&&distanceM<=48&&switchLane?'switch':
    distanceM>=26&&distanceM<=48&&forwardM>=8?'long':
    distanceM>=8&&distanceM<=25&&forwardM>=3&&laneClearanceM<PASS_LANE_MIN_CLEARANCE_M?'short':null;
   // A short loft must actually clear a middle-lane obstruction, not an
   // opponent standing on the ball or at the receiving point.
   const middleBlock=profile==='short'&&players.some(q=>{
    if(q.team===actor.team)return false;
    const dx=p.x-ball.x,dy=p.y-ball.y;
    const u=((q.x-ball.x)*dx+(q.y-ball.y)*dy)/(distanceM*distanceM);
    return u>=0.28&&u<=0.72&&Math.hypot(q.x-ball.x-u*dx,q.y-ball.y-u*dy)<1.65;
   });
   return {player:p,distanceM,forwardM,gapM,laneClearanceM,profile:profile==='short'&&!middleBlock?null:profile};
  })
  .filter(p=>p.profile&&p.gapM>=2.2&&(requiredProfile===null||p.profile===requiredProfile))
  .sort((a,b)=>(Math.min(b.gapM,12)+b.forwardM*0.2-b.distanceM*0.1)-(Math.min(a.gapM,12)+a.forwardM*0.2-a.distanceM*0.1)||a.player.id.localeCompare(b.player.id))[0]??null;
}
export function chooseRecipient(actor,ball,players,attackPolarity=1,{requiredRecipientId=null,minimumLaneClearanceM=PASS_LANE_MIN_CLEARANCE_M,minimumRecipientGapM=1.6}={}){
 const attack=attackDirection(actor.team,attackPolarity);
 const choices=players.filter(p=>p.team===actor.team&&
  p.id!==actor.id&&(requiredRecipientId===null||p.id===requiredRecipientId)).map(p=>{
   const d=Math.hypot(p.x-actor.x,p.y-actor.y);
   // A physical pass starts at the REAL current ball, which can be
   // 0.85m from the authentic shoe actor. The sealed observer requires
   // a 3..25m *ball-origin* target, not merely an actor-origin target.
   const ballDistance=Math.hypot(p.x-ball.x,p.y-ball.y);
   const forward=(p.x-actor.x)*attack;
   const nearestOpponentM=nearOpponent(p,actor.team,players);
   const laneClearanceM=lineClearance(ball,p,actor.team,players);
   return {player:p,d,ballDistance,forward,nearestOpponentM,laneClearanceM,
    score:forward*0.35+Math.min(nearestOpponentM,12)*0.28-
     d*0.12+Math.min(laneClearanceM,8)*0.42};
  }).filter(x=>x.d>=3&&x.d<=25&&
    x.ballDistance>=3&&x.ballDistance<=25&&x.forward>=-3&&
    x.laneClearanceM>=minimumLaneClearanceM&&
    x.nearestOpponentM>=minimumRecipientGapM)
  .sort((a,b)=>b.score-a.score||
   ids.indexOf(a.player.id)-ids.indexOf(b.player.id));
 return choices[0]??null;
}


// On the full field a lofted ball is often lost: while he can still carry the
// ball a player only plays it unhurried and to a team-mate with real room.
const LONG_BALL=Object.freeze({recipientRoomM:7,ownRoomM:3});
function worthTheLongBall(info,nearestOpponentM){
 return info.profile!=='short'&&info.gapM>=LONG_BALL.recipientRoomM&&nearestOpponentM>=LONG_BALL.ownRoomM;
}

// Refine an already selected legal ground pass. No new recipient selection,
// contact authority or movement policy; the executor still owns the sole
// physical application. Preserve original current-recipient audit fields.
export function refineNativeGroundPassTarget(choice,{players,ball,velocity,spin,limits,deceleration,ballMassKg,ballRadiusM,ballInertiaKgM2,attackPolarity=1,weighted=false}={}){
 if(choice?.action!=='pass'||choice.passTarget?.deliveryProfile==='lofted'||choice.impulseNs?.z!==0||!Array.isArray(players))return choice;
 const actor=players.find(p=>p.id===choice.playerId),receiver=players.find(p=>p.id===choice.passTarget?.recipientId);
 if(!actor||!receiver||actor.id===receiver.id||actor.team!==receiver.team||!weighted&&receiver.role==='goalkeeper'||
    !Number.isFinite(receiver.vx)||!Number.isFinite(receiver.vy)||!weighted&&Math.hypot(receiver.vx,receiver.vy)<=0.05)return choice;
 // Never extend a contested special-case lane or change recipient ranking.
 // Both original and proposed target obey the ordinary existing pass policy.
 const legal=chooseRecipient(actor,ball,players,attackPolarity,{requiredRecipientId:receiver.id});
 if(!legal&&!weighted)return choice;
 const dir=attackDirection(actor.team,attackPolarity);
 const shared={ball,velocity,spin,receiver,limits,deceleration,ballMassKg,ballRadiusM,ballInertiaKgM2,
  baseImpulseNs:ACTION_IMPULSE_NS.pass,isLegalTarget:target=>{
   const d=Math.hypot(target.x-actor.x,target.y-actor.y);
   return d>=3&&d<=25&&(target.x-actor.x)*dir>=-3&&
    lineClearance(ball,target,actor.team,players)>=PASS_LANE_MIN_CLEARANCE_M&&nearOpponent(target,actor.team,players)>=1.6;
  }};
 let plan=weighted&&!legal?null:(weighted?planWeightedGroundPass:planNativeGroundLeadPass)(shared);
 // The pass is already chosen: without a better meeting point it still goes to
 // the recipient's feet at a weighed pace, never at full power.
 if(weighted&&plan?.status!=='candidate')plan=planWeightedGroundPass({...shared,maxDistanceM:FULL_FIELD_PLAY.supportMaxM+1,receiver:{...receiver,vx:0,vy:0},isLegalTarget:()=>true});
 if(plan.status!=='candidate')return choice;
 const scale=nativeGroundPassDistanceScale(plan.distanceM);
 // The usual single executor calibration applies the magnitude once.
 const impulseNs=Object.freeze({x:plan.impulseNs.x/scale,y:plan.impulseNs.y/scale,z:0});
 return Object.freeze({...choice,impulseNs,passTarget:Object.freeze({...choice.passTarget,
  leadTarget:Object.freeze({x:plan.target.x,y:plan.target.y,distanceM:plan.distanceM,estimatedArrivalS:plan.estimatedArrivalS,
   estimatedErrorM:plan.estimatedErrorM,estimatedRollingSpeedMps:plan.estimatedRollingSpeedMps,source:plan.source,estimatedOnly:true}),
  recipientMotion:Object.freeze({vx:receiver.vx,vy:receiver.vy})
 })});
}

// AERIAL-02: shared live shot lane and recipient decisions, with a
// provisional bounded redirect after a genuine native head contact.
// No scripted heading outcome, no LAB-specific action selection.
// AERIAL-06: a real raised-foot receiving contact may become a first-time
// shot if live geometry permits. This is only a decision; the private
// executor is the sole authority for the same-tick physical impulse.
export function chooseNativeVolleyIntent(actor,ball,incoming,players,attackPolarity=1,allowedFundamentals=null){
 const mask=createNativeFundamentalMask(allowedFundamentals);
 if(!nativeFundamentalAllowed(mask,'volley'))return null;
 validateAttackPolarity(attackPolarity);
 if(!actor||actor.role==='goalkeeper'||!Array.isArray(players)||!players.some(p=>p.id===actor.id&&p.team===actor.team)||
    ![actor.x,actor.y,ball?.x,ball?.y,ball?.z,incoming?.x,incoming?.y,incoming?.z].every(finite)||
    ball.z<0.55||ball.z>1.15||incoming.z>=-0.15||Math.hypot(incoming.x,incoming.y,incoming.z)>27)return null;
 const dir=attackDirection(actor.team,attackPolarity),goalX=dir*52.5;
 const distance=Math.hypot(goalX-ball.x,ball.y);
 if(dir*(goalX-ball.x)<3||distance>22||nearOpponent(ball,actor.team,players)<1.25)return null;
 const lane=chooseLiveShotLane(ball,goalX,actor.team,players);
 if(!lane)return null;
 const dx=goalX-ball.x,dy=lane.target.y-ball.y;
 const flightS=Math.max(0.25,Math.min(1.05,distance/23));
 const targetZ=0.95;
 return Object.freeze({action:'shot',target:Object.freeze({...lane.target,z:targetZ}),
  desiredVelocity:Object.freeze({x:dx/flightS,y:dy/flightS,z:(targetZ-ball.z)/flightS+4.905*flightS}),
  distanceM:distance,decisionOnly:true});
}
function headerLayOff(actor,ball,players,attackPolarity){
 const pass=chooseFullFieldSupportPass(actor,ball,players.filter(p=>p.role!=='goalkeeper'),attackPolarity,true);
 return pass&&pass.distanceM<=14?{player:pass.player,ballDistance:pass.distanceM}:null;
}
export function chooseNativeHeaderIntent(actor,ball,velocity,players,attackPolarity=1,allowedFundamentals=null,{fullField=false}={}){
 const mask=createNativeFundamentalMask(allowedFundamentals),permits=kind=>nativeFundamentalAllowed(mask,kind);
 if(!permits('header'))return null;
 validateAttackPolarity(attackPolarity);
 if(!actor||actor.role==='goalkeeper'||!Array.isArray(players)||!players.some(p=>p.id===actor.id&&p.team===actor.team)||
    ![actor.x,actor.y,ball?.x,ball?.y,ball?.z,velocity?.x,velocity?.y,velocity?.z].every(finite)||
    ball.z<1.45||ball.z>2.55)return null;
 const dir=attackDirection(actor.team,attackPolarity),goalX=dir*52.5;
 const goalDistance=Math.hypot(goalX-ball.x,ball.y);
 const lane=permits('header-shot')&&goalDistance<=16?chooseLiveShotLane(ball,goalX,actor.team,players):null;
 // On the whole pitch a short header back to a free team-mate is a good one too.
 const recipient=permits('header-pass')?chooseRecipient(actor,ball,players.filter(p=>p.role!=='goalkeeper'),attackPolarity)??
  (fullField?headerLayOff(actor,ball,players,attackPolarity):null):null;
 let action,target,recipientId=null,speed,vz;
 if(lane){action='shot';target=lane.target;speed=11;vz=-1.5;}
 else if(permits('header-clearance')&&dir*ball.x<-32&&nearOpponent(ball,actor.team,players)<4){
  action='clearance';target={x:ball.x+dir*16,y:ball.y*.5};speed=10;vz=1.4;
 }else if(recipient){
  action='pass';target={x:recipient.player.x,y:recipient.player.y};recipientId=recipient.player.id;
  speed=Math.min(9,4+recipient.ballDistance*.28);vz=-1.6;
 }else{
  // Heading it away belongs to defending: elsewhere the ball just comes down.
  if(!permits('header-clearance')||fullField&&(dir*ball.x>0||nearOpponent(ball,actor.team,players)>=4))return null;
  action='clearance';target={x:ball.x+dir*14,y:ball.y*.5};speed=9;vz=0.6;
 }
 const dx=target.x-ball.x,dy=target.y-ball.y,distance=Math.hypot(dx,dy);
 if(distance<1e-8)return null;
 return Object.freeze({action,recipientId,target:Object.freeze({...target}),
  desiredVelocity:Object.freeze({x:speed*dx/distance,y:speed*dy/distance,z:vz}),decisionOnly:true});
}

// P0 ONLY: read-only replay of the EXISTING shot-lane and recipient geometry
// helpers on a completed fixture observation. This is not a second policy:
// neither physical shoe START, action cooldown, ball height/velocity nor
// applied impulses are tested here. Never use to authorize an action.
export const UNIFORM_POLICY_GEOMETRY_VERSION=
 'me-p0-uniform-action-geometry-observation-v1';
// P0: structural analysis of the ORIGINAL pre-impulse physical input gates.
// Read-only; a caller-supplied object cannot authenticate genuine Rapier START.
// Not a replacement for the action selector or an executable P1 affordance.
export const PHYSICAL_REJECTION_REASONS_VERSION=
 'me-p0-physical-rejection-reasons-pure-v1';
export function inspectPhysicalActionRejection({
 tick,contactStarted,contactActive,playerFrame,ballPosition,ballVelocity,
 lastActionTick=-UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS,ballRadiusM,
 allowPhysicalCarry=false,isolatedDribbleContext=null,pairedPhysicalSource=false
}={}){
 if(!Number.isSafeInteger(tick)||tick<1||
    !Array.isArray(contactStarted)||!Array.isArray(contactActive)||
    new Set(contactStarted).size!==contactStarted.length||
    new Set(contactActive).size!==contactActive.length||
    contactStarted.some(id=>!ids.includes(id)||!contactActive.includes(id))||
    contactActive.some(id=>!ids.includes(id))||
    !playerFrame||playerFrame.version!==PLAYER_VERSION||
    playerFrame.tick!==tick||!Array.isArray(playerFrame.players)||
    playerFrame.players.length!==ids.length||
    !ballPosition||!ballVelocity||
    !['x','y','z'].every(k=>finite(ballPosition[k])&&finite(ballVelocity[k]))||
    !Number.isSafeInteger(lastActionTick)||lastActionTick>tick||
    !finite(ballRadiusM)||ballRadiusM<0.05||ballRadiusM>0.2||
    typeof allowPhysicalCarry!=='boolean')
  throw new TypeError('Same-tick canonical input required');
 const players=playerFrame.players;
 if(players.some((p,i)=>!p||p.id!==ids[i]||
    p.team!==INITIAL_PLAYERS[i].team||!finite(p.x)||!finite(p.y)))
  throw new TypeError('Ordered finite 22-player movement required');
 const exclusive=contactStarted.length===1&&contactActive.length===1&&
  contactStarted[0]===contactActive[0];
 const actor=exclusive?players.find(p=>p.id===contactStarted[0]):null;
 const gap=actor?Math.hypot(actor.x-ballPosition.x,actor.y-ballPosition.y):null;
 const requiredCooldown=nativeActionCooldownTicks({pairedPhysicalSource,isolatedDribbleContext});
 const firstFailedGate=!exclusive?'no-exclusive-shoe-start':
  tick-lastActionTick<requiredCooldown?'cooldown':
  ballPosition.z<ballRadiusM-0.015||
   ballPosition.z>ballRadiusM+MAX_HEIGHT_M?'ball-height':
  Math.hypot(ballVelocity.x,ballVelocity.y)>14?'ball-speed':
  !Number.isFinite(gap)||gap>MAX_GAP_M?'shoe-ball-gap':null;
 return Object.freeze({
  version:PHYSICAL_REJECTION_REASONS_VERSION,physicsTick:tick,
  actorId:actor?.id??null,exclusiveShoeStart:exclusive,
  firstFailedGate,passedInputGates:firstFailedGate===null,
  sourceAuthenticatedByShape:false,authorizesPhysicalAction:false,
  physicalActionExecuted:false,readOnly:true,
  authorizedAffordances:Object.freeze([])
 });
}

// An objective clearance is hit high and as far as possible: straight away
// from the own goal unless a body stands in the way (a close opponent's, or
// the kicker's own when he is not clearly behind the ball), then on the narrowest free
// line, in an emergency almost sideways into touch. The strike also absorbs
// the ball's own roll, so the ball leaves along the chosen line.
// With `outsideOnly` (the whole pitch) a wide angle always goes to the nearer
// touchline: a sideways ball never crosses in front of his own goal.
const OBJECTIVE_CLEARANCE=Object.freeze({speedMps:28,elevationRad:.68,opponentLineM:.7,ownBodyLineM:.55,ownBehindM:.12,underBodyM:.32,nearM:4,wideRad:.7,
 anglesRad:Object.freeze([0,.35,-.35,.7,-.7,1.05,-1.05,1.4,-1.4])});
export function planObjectiveClearance(ball,velocity,attack,player,actors,{outsideOnly=false}={}){
 let best=null;
 for(const angle of OBJECTIVE_CLEARANCE.anglesRad){
  if(outsideOnly&&Math.abs(angle)>=OBJECTIVE_CLEARANCE.wideRad&&angle*ball.y<0)continue;
  const ux=attack*Math.cos(angle),uy=Math.sin(angle),dx=ux*OBJECTIVE_CLEARANCE.nearM,dy=uy*OBJECTIVE_CLEARANCE.nearM;
  const ox=player.x-ball.x,oy=player.y-ball.y,own=ox*ux+oy*uy>-OBJECTIVE_CLEARANCE.ownBehindM?Math.abs(ox*uy-oy*ux):Infinity;
  const room=Math.min(lineClearance(ball,{x:ball.x+dx,y:ball.y+dy},player.team,actors)-OBJECTIVE_CLEARANCE.opponentLineM,
   own-OBJECTIVE_CLEARANCE.ownBodyLineM);
  if(best===null||best.room<0&&room>best.room+1e-9||
     room>=0&&Math.abs(angle)===Math.abs(best.angle)&&room>best.room+1e-9)best={dx,dy,room,angle};
 }
 const horizontal=OBJECTIVE_CLEARANCE.speedMps*Math.cos(OBJECTIVE_CLEARANCE.elevationRad)/OBJECTIVE_CLEARANCE.nearM;
 const dx=best.dx*horizontal-velocity.x,dy=best.dy*horizontal-velocity.y;
 const dz=OBJECTIVE_CLEARANCE.speedMps*Math.sin(OBJECTIVE_CLEARANCE.elevationRad)-velocity.z;
 return {dx,dy,vertical:dz/Math.hypot(dx,dy),magnitudeNs:BALL_MASS_KG*Math.hypot(dx,dy,dz)};
}
// An outfield opponent is still to beat while level with or beyond the ball
// and close enough to challenge.
const STILL_TO_BEAT_M=8;
// FULL-FIELD-01: with all 22 on the pitch a player who finds no clean option
// still plays football. Near goal he shoots, otherwise he keeps the ball with a
// back or side pass or a touch into space. Hitting it away is only for a team
// defending its own end under pressure. Choices only: contacts stay physical.
export const FULL_FIELD_PLAY=Object.freeze({closeShotM:18,closeShotClearanceM:0.55,minimumAngle:0.4,shotMps:23,shotRise:0.12,
 clearanceBeyondOwnGoalM:32,clearancePressureM:3,supportMinM:4,supportMaxM:28,supportLaneM:1.2,supportGapM:2.2,
 supportBaseMps:6.5,supportPerMetre:0.3,supportMaximumMps:14,ownGoalMouthM:14,escapeM:6,
 escapeMps:3.8,patienceTicks:200,patiencePressureM:4,maximumHoldTicks:220,knockTicks:260,knockMps:9,hurriedMinM:3,hurriedLaneM:0.8,hurriedGapM:1.5,hurriedShotM:25,hurriedEscapeMps:5,
 lastResortLaneM:0.45,lastResortGapM:0.9,lastResortMarginS:-1.2,turnWeight:4});
// How firmly he pushes the ball into space. Long on it with nobody to pass to,
// he knocks it decisively past the crowd and goes after it. With the ball on
// the side of his own goal the shoe can only send it that way: never firmly.
export function fullFieldTouchPaceMps(ballHeldTicks,hurried,homeward=false){
 return ballHeldTicks>=FULL_FIELD_PLAY.knockTicks&&!homeward?FULL_FIELD_PLAY.knockMps:hurried?FULL_FIELD_PLAY.hurriedEscapeMps:FULL_FIELD_PLAY.escapeMps;
}
export function chooseFullFieldCloseShot(ball,team,players,attackPolarity=1){
 const goalX=attackDirection(team,attackPolarity)*PLAYER_PITCH.lengthM/2,depth=Math.abs(goalX-ball.x),distance=Math.hypot(depth,ball.y);
 if(distance>FULL_FIELD_PLAY.closeShotM||depth<FULL_FIELD_PLAY.minimumAngle*Math.abs(ball.y))return null;
 const lanes=[0,-SHOT_HALF_GOAL_AIM_Y_M,SHOT_HALF_GOAL_AIM_Y_M].map(y=>{
  const target=Object.freeze({x:goalX,y});return Object.freeze({target,clearance:lineClearance(ball,target,team,players)});
 }).sort((a,b)=>b.clearance-a.clearance);
 return lanes[0].clearance>=FULL_FIELD_PLAY.closeShotClearanceM?lanes[0]:null;
}
// Someone who has had the ball for a while with an opponent on him stops
// nudging it: an ordinary pass is enough, or he takes it past the opponent.
// After the longest hold he plays on even with nobody near.
export function fullFieldHolderIsHurried(heldTicks,nearestOpponentM){
 return heldTicks>=FULL_FIELD_PLAY.maximumHoldTicks||
  heldTicks>=FULL_FIELD_PLAY.patienceTicks&&nearestOpponentM<FULL_FIELD_PLAY.patiencePressureM;
}
// How long before the first opponent the ball gets past every point of the way
// to a team-mate. The final metres belong to the duel with his marker, so they
// are judged by the recipient's own room instead.
export const FULL_FIELD_PASS_RACE=Object.freeze({ballMps:12,reactionS:0.2,opponentMps:6,reachM:0.7,duelM:2.5,stepM:1,marginS:-0.2,hurriedMarginS:-0.5});
export function fullFieldPassMargin(ball,recipient,team,players){
 const R=FULL_FIELD_PASS_RACE,distance=Math.hypot(recipient.x-ball.x,recipient.y-ball.y),until=distance-R.duelM;
 const unit={x:(recipient.x-ball.x)/distance,y:(recipient.y-ball.y)/distance};
 let margin=Infinity;
 for(const p of players){
  if(p.team===team)continue;
  // Where he is already heading by the time he reacts.
  const from={x:p.x+(p.vx??0)*R.reactionS,y:p.y+(p.vy??0)*R.reactionS};
  for(let m=R.stepM;m<=until;m+=R.stepM)
   margin=Math.min(margin,R.reactionS+Math.max(0,Math.hypot(ball.x+unit.x*m-from.x,ball.y+unit.y*m-from.y)-R.reachM)/R.opponentMps-m/R.ballMps);
 }
 return margin;
}
// From his own penalty area nobody plays the ball through the few metres in
// front of his own goal: a goalkeeper who misses it can only watch it go in.
const OWN_GOAL_DANGER=Object.freeze({fromM:16.5,depthM:5.5,halfWidthM:4.7});
export function passCrossesOwnGoalMouth(ball,target,attack){
 const depth=point=>attack*point.x+PLAYER_PITCH.lengthM/2,{fromM,depthM,halfWidthM}=OWN_GOAL_DANGER;
 if(depth(ball)>fromM)return false;
 // Already there he may only play it out, never further back.
 if(depth(ball)<depthM&&Math.abs(ball.y)<halfWidthM)return depth(target)<=depth(ball);
 const steps=Math.ceil(Math.hypot(target.x-ball.x,target.y-ball.y)*4)||1;
 for(let step=1;step<=steps;step++){
  const part=step/steps,x=ball.x+(target.x-ball.x)*part,y=ball.y+(target.y-ball.y)*part;
  if(depth({x})<depthM&&Math.abs(y)<halfWidthM)return true;
 }
 return false;
}
export function chooseFullFieldSupportPass(actor,ball,players,attackPolarity=1,hurried=false,lastResort=false){
 const R=lastResort?{...FULL_FIELD_PLAY,supportMinM:FULL_FIELD_PLAY.hurriedMinM,supportLaneM:FULL_FIELD_PLAY.lastResortLaneM,supportGapM:FULL_FIELD_PLAY.lastResortGapM}:hurried?{...FULL_FIELD_PLAY,supportMinM:FULL_FIELD_PLAY.hurriedMinM,supportLaneM:FULL_FIELD_PLAY.hurriedLaneM,supportGapM:FULL_FIELD_PLAY.hurriedGapM}:FULL_FIELD_PLAY,attack=attackDirection(actor.team,attackPolarity),pressure=nearOpponent(actor,actor.team,players);
 return players.filter(p=>p.team===actor.team&&p.id!==actor.id).map(p=>{
  const distanceM=Math.hypot(p.x-ball.x,p.y-ball.y),forward=attack*(p.x-ball.x);
  return {player:p,distanceM,forward,laneClearanceM:lineClearance(ball,p,actor.team,players),nearestOpponentM:nearOpponent(p,actor.team,players),marginS:fullFieldPassMargin(ball,p,actor.team,players)};
 }).filter(p=>p.distanceM>=R.supportMinM&&p.marginS>=(lastResort?FULL_FIELD_PLAY.lastResortMarginS:hurried?FULL_FIELD_PASS_RACE.hurriedMarginS:FULL_FIELD_PASS_RACE.marginS)&&p.distanceM<=R.supportMaxM&&p.laneClearanceM>=R.supportLaneM&&
  p.nearestOpponentM>=(hurried?R.supportGapM:Math.max(R.supportGapM,Math.min(4,pressure)))&&
  // Never across his own goal mouth, and the goalkeeper only as a last resort.
  !(attack*p.player.x<-52.5+R.ownGoalMouthM&&Math.abs(p.player.y)<11&&p.player.role!=='goalkeeper')&&
  !(p.player.role==='goalkeeper'&&(p.nearestOpponentM<10||p.laneClearanceM<2.5)))
  .map(p=>({...p,score:p.forward*0.12+Math.min(p.nearestOpponentM,10)*0.35+Math.min(p.laneClearanceM,5)*0.4-p.distanceM*0.05-(p.player.role==='goalkeeper'?4:0)}))
  .sort((a,b)=>b.score-a.score||a.player.id.localeCompare(b.player.id))[0]??null;
}
// No team-mate free: the ball goes a few metres into the emptiest space beside
// or ahead of him, and he goes after it.
// With `away`, the ball can only leave on the open side of the touching shoe.
// With `toward`, he turns the ball the way of the pass his foot could not send.
export function planFullFieldEscape(player,ball,players,attack,away=null,toward=null){
 const wanted=toward?Math.hypot(toward.x,toward.y):0;
 return [0,0.6,-0.6,1.2,-1.2,1.75,-1.75,...(wanted?[2.4,-2.4,3.1]:[])].map(angle=>{
  const dx=attack*Math.cos(angle)*FULL_FIELD_PLAY.escapeM,dy=Math.sin(angle)*FULL_FIELD_PLAY.escapeM,target={x:ball.x+dx,y:ball.y+dy};
  const inside=Math.abs(target.y)<PLAYER_PITCH.widthM/2-1.5&&Math.abs(target.x)<PLAYER_PITCH.lengthM/2-1.5;
  const open=!away||dx*away.x+dy*away.y>0;
  return {dx,dy,score:(inside?0:-10)+(open?0:-10)+Math.min(nearOpponent(target,player.team,players),6)+Math.min(lineClearance(ball,target,player.team,players),2)*1.5+
   (wanted?FULL_FIELD_PLAY.turnWeight*(dx*toward.x+dy*toward.y)/(FULL_FIELD_PLAY.escapeM*wanted):Math.cos(angle))};
 }).sort((a,b)=>b.score-a.score)[0];
}
function opponentStillToBeat(player,ball,attack,actors){
 return actors.some(p=>p.team!==player.team&&p.role!=='goalkeeper'&&attack*(p.x-ball.x)>0&&Math.hypot(p.x-ball.x,p.y-ball.y)<STILL_TO_BEAT_M);
}
// With an opponent closing in ahead, a teammate is better placed when he can be
// found cleanly and is either nearer the goal or clearly has more room.
// His own run counts: a passer who keeps going forward can get the ball back.
const BETTER_PLACED=Object.freeze({closingInM:5,cleanLaneM:2,roomM:2,aheadM:1,moreRoomM:1.5,runSeconds:2.2});
// With two teammates to choose from there is less room for each: a narrower
// lane is enough, and from far out the pass comes before an unhurried shot.
const BETTER_PLACED_IN_GROUP=Object.freeze({closingInM:5,cleanLaneM:1.3,roomM:1.6,aheadM:1,moreRoomM:0.5,runSeconds:1});
const GROUP_BUILD_UP=Object.freeze({beyondM:21,unhurriedM:4});
function teammateBetterPlaced(ball,recipient,attack,actors,team,limits){
 const closest=Math.min(Infinity,...actors.filter(p=>p.team!==team&&p.role!=='goalkeeper'&&attack*(p.x-ball.x)>0)
  .map(p=>Math.hypot(p.x-ball.x,p.y-ball.y)));
 return closest<=limits.closingInM&&recipient.laneClearanceM>=limits.cleanLaneM&&recipient.nearestOpponentM>=limits.roomM&&
  (recipient.forward+attack*(recipient.player.vx??0)*limits.runSeconds>=limits.aheadM||
   recipient.nearestOpponentM>=closest+limits.moreRoomM);
}
// Room to shoot although an opponent is still between ball and goal.
const OBJECTIVE_SHOT=Object.freeze({roomM:1.5,distanceM:25,speedMps:18,rise:0.24});
// A moving ball is played back at a pace the teammate can control, a little
// ahead of his run.
const OBJECTIVE_RETURN_PASS=Object.freeze({movingBallMps:2,baseMps:6,perMetre:0.3,maximumMps:12,leadSeconds:0.4});
// The strike that sends the ball along (dx,dy) at the wanted speed whatever roll
// it arrives with. Contact and flight stay with Rapier.
function strikeAtSpeed(dx,dy,speedMps,rise,ballVelocity){
 const length=Math.hypot(dx,dy),x=dx/length*speedMps-ballVelocity.x,y=dy/length*speedMps-ballVelocity.y,z=rise*speedMps;
 return {dx:x,dy:y,vertical:z/Math.hypot(x,y),magnitudeNs:BALL_MASS_KG*Math.hypot(x,y,z)};
}
export function selectUniformAutonomousContactAction({
 tick,contactStarted,contactActive,playerFrame,ballPosition,ballVelocity,
 lastActionTick=-UNIFORM_AUTONOMOUS_ACTION_COOLDOWN_TICKS,ballHeldTicks=0,ballRadiusM,
 allowPhysicalCarry=false,groundFirst=false,activePlayerIds=null,smallSidedDecisionContext=null,
 isolatedDribbleContext=null,keeperSingleShotSide=null,duelTransition=null,interceptionContext=null,blockContext=null,collectiveControl=null,nativeActionPolicy=false,attackPolarity=1,allowedFundamentals=null,requiredLoftedProfile=null,pairedPhysicalSource=false,nativeCarryParameters=null,actionRestriction=null,restrictionAppliedActions=0,canonicalControl=null,contestRequest=null,carryRequest=null,playerObjectives=null,offsideRule=false,unplayable=null
}){
 const baseMask=createNativeFundamentalMask(allowedFundamentals);
 const restriction=actionRestriction===null?null:createNativeActionRestriction(actionRestriction);
 if(restriction!==null&&(!Number.isSafeInteger(restrictionAppliedActions)||restrictionAppliedActions<0))
  throw new TypeError('Valid native action budget required');
 // Restrict proposals, never physical participants or opponents. The
 // executor independently checks the exact same constraint after selection.
 const mask=restriction===null?baseMask:createNativeFundamentalMask(baseMask.filter(a=>a===restriction.action));
 const permits=kind=>nativeFundamentalAllowed(mask,kind);
 const requiredRecipientId=restriction?.recipientId??null;
 const groundPassAllowed=restriction?.action!=='pass'||restriction.vertical!=='lofted';
 const loftedPassAllowed=unplayable?.lofted!==true&&(restriction?.action!=='pass'||restriction.vertical!=='ground');
 validateAttackPolarity(attackPolarity);
 if(attackPolarity!==1&&(!nativeActionPolicy||activePlayerIds?.length!==22))
  throw new TypeError('Reversed actions require all original native full-field participants');
 if(typeof nativeActionPolicy!=='boolean'||(nativeActionPolicy&&(!allowPhysicalCarry||!Array.isArray(activePlayerIds)||smallSidedDecisionContext!==null||isolatedDribbleContext!==null||keeperSingleShotSide!==null||blockContext!==null||interceptionContext!==null)))throw new TypeError('Native action policy requires explicit physical participants and no isolated action override');
 if(collectiveControl!==null&&(!nativeActionPolicy||collectiveControl.tick!==tick-1||collectiveControl.officialPossession!==false||!['controlled','loose'].includes(collectiveControl.kind)|| (collectiveControl.kind==='controlled'&&!activePlayerIds?.includes(collectiveControl.playerId))))throw new TypeError('Prior native collective control required');
 if(nativeActionPolicy&&collectiveControl===null)throw new TypeError('Collective action needs live control observation');
 if(canonicalControl!==null&&(!pairedPhysicalSource||!Array.isArray(activePlayerIds)||
    canonicalControl.tick!==tick-1||canonicalControl.officialPossession!==false||
    !['controlled','loose'].includes(canonicalControl.kind)||
    (canonicalControl.kind==='controlled'&&!activePlayerIds.includes(canonicalControl.playerId))||
    (collectiveControl!==null&&collectiveControl!==canonicalControl)))
  throw new TypeError('Prior matched native physical control observation required');
 const liveControl=canonicalControl??collectiveControl;
 if((contestRequest!==null||carryRequest!==null)&&
    (canonicalControl===null||blockContext!==null||interceptionContext!==null||isolatedDribbleContext!==null||
     contestRequest!==null&&carryRequest!==null))
  throw new TypeError('Explicit modern request requires original common control and no legacy override');
 const explicitContest=contestRequest===null?null:createNativeContestRequest(contestRequest);
 const explicitCarry=carryRequest===null?null:createNativeCarryRequest(carryRequest);
 if(blockContext!==null&&(!['home','away'].includes(blockContext.side)||typeof blockContext.shotTaken!=='boolean'||activePlayerIds?.length!==3||!activePlayerIds.includes(blockContext.side+'-10')||!activePlayerIds.includes((blockContext.side==='home'?'away':'home')+'-2')||!activePlayerIds.includes((blockContext.side==='home'?'away':'home')+'-1')||interceptionContext!==null||isolatedDribbleContext!==null||smallSidedDecisionContext!==null||keeperSingleShotSide!==null))throw new TypeError('Bounded three-player shot block context required');
 if(interceptionContext!==null&&(!['home','away'].includes(interceptionContext.side)||!['ready','flight','intercepted','collected','received'].includes(interceptionContext.phase)||activePlayerIds?.length!==3||!activePlayerIds.includes(interceptionContext.side+'-10')||!activePlayerIds.includes(interceptionContext.side+'-9')||!activePlayerIds.includes((interceptionContext.side==='home'?'away':'home')+'-2')||isolatedDribbleContext!==null||smallSidedDecisionContext!==null))throw new TypeError('Bounded three-player pass interception context required');
 if(duelTransition!==null&&((isolatedDribbleContext?.directed!==true&&explicitCarry?.directed!==true)||duelTransition.tick!==tick-1||!['attack','recover','counter'].includes(duelTransition.phase)))
  throw new TypeError('Prior real directed duel transition required');
 if(!Number.isSafeInteger(tick)||tick<1||
    !Array.isArray(contactStarted)||new Set(contactStarted).size!==contactStarted.length||
    contactStarted.some(id=>!ids.includes(id))||
    !Array.isArray(contactActive)||
    new Set(contactActive).size!==contactActive.length||
    contactActive.some(id=>!ids.includes(id))||
    contactStarted.some(id=>!contactActive.includes(id))||
    !playerFrame||playerFrame.version!==PLAYER_VERSION||
    playerFrame.tick!==tick||!Array.isArray(playerFrame.players)||
    playerFrame.players.length!==22||
    !ballPosition||!ballVelocity||
    !['x','y','z'].every(k=>finite(ballPosition[k])&&finite(ballVelocity[k]))||
    !Number.isSafeInteger(lastActionTick)||lastActionTick>tick||
    !finite(ballRadiusM)||ballRadiusM<0.05||ballRadiusM>0.2||
    typeof allowPhysicalCarry!=='boolean'||
    (keeperSingleShotSide!==null&&(!['home','away'].includes(keeperSingleShotSide)||
     activePlayerIds?.length!==2||!activePlayerIds.includes(keeperSingleShotSide+'-10')||
     !activePlayerIds.includes((keeperSingleShotSide==='home'?'away':'home')+'-1')))||
    (activePlayerIds!==null&&(!Array.isArray(activePlayerIds)||
      activePlayerIds.length<1||activePlayerIds.length>(nativeActionPolicy?22:7)||
      new Set(activePlayerIds).size!==activePlayerIds.length||
      activePlayerIds.some(id=>!ids.includes(id))))||
    (isolatedDribbleContext!==null&&(
      !['dribble-1v1','carry-solo'].includes(isolatedDribbleContext?.situationId)||
      !['home','away'].includes(isolatedDribbleContext?.attackingSide)||
      !Number.isSafeInteger(isolatedDribbleContext?.variantIndex)||
      isolatedDribbleContext.variantIndex<0||isolatedDribbleContext.variantIndex>29||
      activePlayerIds===null||activePlayerIds.length!==(isolatedDribbleContext.situationId==='carry-solo'?1:2)||
      !activePlayerIds.includes(isolatedDribbleContext.attackingSide+'-10')||
      (isolatedDribbleContext.situationId==='dribble-1v1'&&!activePlayerIds.includes((isolatedDribbleContext.attackingSide==='home'?'away':'home')+'-2'))||
      allowPhysicalCarry!==true))||
    (smallSidedDecisionContext!==null&&(
      activePlayerIds===null||allowPhysicalCarry!==true||
      typeof smallSidedDecisionContext!=='object'||
      !['home','away'].includes(smallSidedDecisionContext.attackingSide)||
      typeof smallSidedDecisionContext.situationId!=='string'||
      !Number.isSafeInteger(smallSidedDecisionContext.variantIndex)||
      smallSidedDecisionContext.variantIndex<1||smallSidedDecisionContext.collective!==undefined||
      smallSidedDecisionContext.variantIndex>29)))
  throw new TypeError('Verified same-tick movement, ball and real Rapier shoe starts required');
  const block=explicitContest?.kind==='shot'?explicitContest:blockContext===null?null:
  createNativeContestRequest({kind:'shot',actorId:blockContext.side+'-10',
   defenderId:(blockContext.side==='home'?'away':'home')+'-2',
   keeperId:(blockContext.side==='home'?'away':'home')+'-1',phase:blockContext.shotTaken?'flight':'ready'});
 const ic=explicitContest?.kind==='pass'?explicitContest:interceptionContext===null?null:
  createNativeContestRequest({kind:'pass',actorId:interceptionContext.side+'-10',
   defenderId:(interceptionContext.side==='home'?'away':'home')+'-2',
   recipientId:interceptionContext.side+'-9',phase:interceptionContext.phase});
 const carryScope=explicitCarry??(isolatedDribbleContext===null?null:{
  actorId:isolatedDribbleContext.attackingSide+'-10',
  opponentId:isolatedDribbleContext.situationId==='carry-solo'?null:(isolatedDribbleContext.attackingSide==='home'?'away':'home')+'-2',
  directed:isolatedDribbleContext.directed===true});
 // A4.2b.3: an ambiguous START/ACTIVE contact cannot confer a right
 // to kick the ball. Require one genuine START and no other active shoe.
 // Multi-contact remains real physics evidence, never a possession award.
 if(contactStarted.length!==1||contactActive.length!==1||
    contactActive[0]!==contactStarted[0])return null;
 const requiredCooldown=nativeActionCooldownTicks({pairedPhysicalSource,isolatedDribbleContext});
 if(tick-lastActionTick<requiredCooldown||
    ballPosition.z<ballRadiusM-0.015||
    ballPosition.z>ballRadiusM+MAX_HEIGHT_M||
    Math.hypot(ballVelocity.x,ballVelocity.y)>14)
  return null;
 // All 22 original identities remain validated; only truly collider-enabled
 // participants enter small-sided tactical choices, never hidden 11v11 actors.
 const allActors=playerFrame.players;
 const actors=activePlayerIds===null?allActors:
  allActors.filter(p=>activePlayerIds.includes(p.id));
 if(explicitContest!==null){
  const actor=actors.find(p=>p.id===explicitContest.actorId),defender=actors.find(p=>p.id===explicitContest.defenderId);
  const receiver=actors.find(p=>p.id===explicitContest.recipientId),keeper=actors.find(p=>p.id===explicitContest.keeperId);
  if(!actor||!defender||actor.team===defender.team||defender.role==='goalkeeper'||
     (explicitContest.kind==='shot'?(!keeper||keeper.role!=='goalkeeper'||keeper.team!==defender.team):
      (!receiver||receiver.team!==actor.team)))
   throw new TypeError('Actual native contest participants required');
 }
 if(explicitCarry!==null){
  const actor=actors.find(p=>p.id===explicitCarry.actorId),rival=actors.find(p=>p.id===explicitCarry.opponentId);
  if(!allowPhysicalCarry||!actor||actor.role==='goalkeeper'||
     (explicitCarry.opponentId!==null&&(!rival||rival.team===actor.team)))
   throw new TypeError('Actual native Carry participants required');
 }
 // Canonical frame is validated separately by createEngine before mutation.
 for(let i=0;i<allActors.length;i++)
  if(allActors[i]?.id!==ids[i]||allActors[i].team!==INITIAL_PLAYERS[i].team)
   throw new TypeError('Trusted ordered 22-person movement required');
 for(const id of contactStarted){
  if(activePlayerIds!==null&&!activePlayerIds.includes(id))
   throw new TypeError('Inactive player has no authenticated Rapier shoe');
  const player=actors.find(p=>p.id===id);
  if(!player)continue;
  // A team-mate in an offside position is no option for a pass.
  const onside=offsideRule?withoutOffsideMates(player,ballPosition,actors,attackPolarity):actors;
  // Team-mates his contacting shoe cannot send this ball to are not options.
  const playable=unplayable?.recipientIds.length?onside.filter(p=>!unplayable.recipientIds.includes(p.id)):onside;
  const receivers=groundFirst&&actors.length===22?playable.filter(p=>p.team!==player.team||p.id===id||
   !passCrossesOwnGoalMouth(ballPosition,p,attackDirection(player.team,attackPolarity))):playable;
  if(restriction!==null&&(id!==restriction.actorId||restrictionAppliedActions>=restriction.maxActions))continue;
  if(block&&!(block.phase==='flight'?player.role==='goalkeeper'&&id===block.keeperId&&eligibleLiveKeeperSave(player,ballPosition,ballVelocity):id===block.actorId))continue;
  const sharedDuel=carryScope?.directed===true&&carryScope.opponentId!==null;
  if(carryScope!==null&&id!==carryScope.actorId&&(!sharedDuel||id!==carryScope.opponentId))
   continue;
  const gap=Math.hypot(player.x-ballPosition.x,player.y-ballPosition.y);
  if(!finite(gap)||gap>MAX_GAP_M)continue;
  const attack=attackDirection(player.team,attackPolarity);
  const goalX=attack*PLAYER_PITCH.lengthM/2;
  const toGoal=goalX-ballPosition.x;
  // Wholly over his own goal line the ball is out: a shoe can still meet it in
  // that instant, but there is nothing left for an attacker to choose.
  const behindOwnGoalLine=Math.abs(toGoal)>MAX_GOAL_DISTANCE_M;
  const nearestOpponentM=nearOpponent(player,player.team,actors);
  const goalTarget=Object.freeze({x:goalX,y:0});
  const shotRange=inNativeGroundShotRange(ballPosition,player.team,attackPolarity);
  const keeperExerciseAttacker=keeperSingleShotSide===player.team&&id===player.team+'-10';
  const activeKeeperAttacker=keeperExerciseAttacker&&!pairedPhysicalSource;
  const duelIntent=activeKeeperAttacker?chooseKeeperDuelAttackIntent(ballPosition,ballVelocity,player.team,
   actors.find(p=>p.team!==player.team&&p.role==='goalkeeper'),mask,attackPolarity):null;
  const blockLane=block&&block.phase==='ready'&&pairedPhysicalSource&&shotRange&&permits('shot')?chooseLiveShotLane(ballPosition,goalX,player.team,actors,{minimumClearanceM:0,aimY:ballPosition.y>=0?2.65:-2.65}):null;
  const nativeShot=usesNativeLiveActionRanking({nativeActionPolicy,pairedPhysicalSource})&&!block&&!activeKeeperAttacker&&permits('shot')&&shotRange?chooseNativeGroundShotLane(ballPosition,player.team,actors,attackPolarity):null;
  const ordinaryLane=permits('shot')&&shotRange?chooseLiveShotLane(ballPosition,goalX,player.team,actors):null;
  const objective=nativePlayerObjective(playerObjectives,id);
  const beating=objectiveTakesOpponentOn(objective),combining=objective==='combine-and-shoot';
  const partners=combining?receivers.filter(p=>p.team===player.team&&p.id!==id&&nativePlayerObjective(playerObjectives,p.id)===objective):[];
  const inGroup=partners.length>1;
  const buildUp=inGroup&&Math.hypot(toGoal,ballPosition.y)>GROUP_BUILD_UP.beyondM&&nearestOpponentM>GROUP_BUILD_UP.unhurriedM;
  // An opponent already beaten chases from behind the ball: near, but not in
  // the way of the shot. Physics still decides whether they reach it.
  const beaten=beating&&!block&&!activeKeeperAttacker&&!nativeShot?.lane&&!ordinaryLane&&permits('shot')&&shotRange&&
   !opponentStillToBeat(player,ballPosition,attack,actors)?actors.filter(p=>p.team!==player.team&&
    p.role!=='goalkeeper'&&attack*(p.x-ballPosition.x)<=0):[];
  const beatenShot=beaten.length?chooseNativeGroundShotLane(ballPosition,player.team,actors.filter(p=>!beaten.includes(p)),attackPolarity):null;
  const chosenShotLane=activeKeeperAttacker?(duelIntent?.action==='shot'?duelIntent.lane:null):nativeShot?.lane??ordinaryLane??beatenShot?.lane??null;
  const keeperMinimum=activeKeeperAttacker?duelIntent?.minimum:nativeShot?.minimum??beatenShot?.minimum;
  const shotLaneM=chosenShotLane?.clearance??
   lineClearance(ballPosition,goalTarget,player.team,actors);
  const collective=nativeActionPolicy;
  const modernLive=canonicalControl!==null;
  const liveRanking=usesNativeLiveActionRanking({nativeActionPolicy,pairedPhysicalSource});
  const owner=liveControl?.kind==='controlled'?actors.find(p=>p.id===liveControl.playerId):null;
  const opponentControl=!!owner&&owner.team!==player.team&&Math.hypot(owner.x-ballPosition.x,owner.y-ballPosition.y)<=1.15;
  const nativeSlide=collective?playerFrame.nativeSlides?.[id]??null:null;
  if((collective||canonicalControl!==null)&&(isNativeRecoveryLocked(liveControl,id,tick)||nativeSlide?.phase==='recovery'))continue;
  const collectiveTouch=(collective||modernLive&&!sharedDuel&&!ic&&!block)?chooseCollectiveDefensiveTouch({player,players:actors,ballPosition,ballVelocity,control:liveControl,tick,slide:nativeSlide,ballRadiusM,attackPolarity,allowedFundamentals:mask}):null;
  if(nativeSlide?.phase==='slide'&&!collectiveTouch)continue;
  const proposedDefense=collective||modernLive?null:chooseBasicDefensiveAttempt({actor:player,players:actors,ball:ballPosition,velocity:ballVelocity});
  const defensiveAttempt=keeperExerciseAttacker&&pairedPhysicalSource&&proposedDefense&&!permits(proposedDefense.kind)?null:proposedDefense;
  // LAB-VAR-02 only: AFTER verified genuine exclusive Rapier shoe START,
  // examine live legitimate affordances. Normal 22-player policy, keeper
  // and defensive priority, and archival V01 remain byte-identical.
  const contextualAttacker=!activeKeeperAttacker&&carryScope===null&&
   (collective||canonicalControl!==null?!opponentControl:keeperExerciseAttacker&&pairedPhysicalSource||smallSidedDecisionContext!==null&&player.team===smallSidedDecisionContext.attackingSide)&&
   player.role!=='goalkeeper'&&!defensiveAttempt&&!collectiveTouch;
  const fullField=modernLive&&actors.length===22&&contextualAttacker&&!beating&&restriction===null&&objective===null&&permits('shot')&&permits('pass')&&permits('carry');
  const closeShot=fullField?chooseFullFieldCloseShot(ballPosition,player.team,actors,attackPolarity):null;
  const contextualRecipient=contextualAttacker&&permits('pass')&&groundPassAllowed&&requiredLoftedProfile===null?
   chooseRecipient(player,ballPosition,receivers,attackPolarity,{requiredRecipientId}):null;
  const movement=playerFrame.smallSidedMovementDecisions?.find(d=>d.id===id&&d.tick===tick);
  const carryGeometryPossible=contextualAttacker&&permits('carry')&&allowPhysicalCarry&&
   nativeCarryActionGeometry({ball:ballPosition,velocity:ballVelocity,attack,collective,liveRanking,movement,shotAllowed:permits('shot'),playerId:id,tick,
    // Historical diagnostic sessions keep their recorded choices.
    ...(modernLive?{nearestOpponentM}:{})});
  const currentCarryIntent=movement?.kind==='carry-ball'&&movement.originalCanonicalMover===true&&
   movement.readOnly===true?movement.carryIntent??null:null;
  const nativeCarryProposal=()=>planNativeCarryTouch({attacker:player,attackingSide:player.team,
   defender:nearestNativeCarryOpponent(player,ballPosition,actors),ballPosition,ballVelocity,attackPolarity,
   phase:(movement?.kind==='carry-ball'?movement.carryPhase:null)??playerFrame.soloCarryPhase?.lockedPhase??null,
   // Preparing an available shot needs the original compact touch, not
   // an automatic long forward release. Same live affordance in all play.
   compactCarry:!beating&&chosenShotLane!==null&&currentCarryIntent===null,evade:beating,...(nativeCarryParameters??{}),
   carryIntent:currentCarryIntent});
  const contextualCarryProposal=carryGeometryPossible&&liveRanking?nativeCarryProposal():null;
  const carryPossible=carryGeometryPossible&&(!liveRanking||nativeCarryImpulseAvailable(contextualCarryProposal));
  if(contextualAttacker&&behindOwnGoalLine)continue;
  const contextualChoice=contextualAttacker?
   (liveRanking?chooseNativeFootballAction:chooseSmallSidedContextAction)({
    ...(!liveRanking?{situationId:smallSidedDecisionContext.situationId,variantIndex:smallSidedDecisionContext.variantIndex,tick,actorId:id,team:player.team,attackingSide:smallSidedDecisionContext.attackingSide}:{}),
    goalDistanceM:Math.abs(toGoal),nearestOpponentM,
    shotLaneClearanceM:chosenShotLane?.clearance??null,
    passLaneClearanceM:contextualRecipient?.laneClearanceM??null,
    recipientOpponentGapM:contextualRecipient?.nearestOpponentM??null,
    passForwardM:contextualRecipient?.forward??null,
    minimumShotLaneClearanceM:keeperMinimum??SHOT_LANE_MIN_CLEARANCE_M,
    canShoot:chosenShotLane!==null,
    canPass:contextualRecipient!==null,
    canCarry:carryPossible,allowedFundamentals:mask
   }):null;
  const slide=sharedDuel&&playerFrame.duelSlide?.actorId===id&&playerFrame.duelSlide.tick===tick?playerFrame.duelSlide:null;
  const opponent=sharedDuel?actors.find(p=>p.id===(id===carryScope.actorId?carryScope.opponentId:carryScope.actorId)):null;
  const sharedTouch=sharedDuel?chooseSharedDuelTouch({player,opponent,ballPosition,ballVelocity,transition:duelTransition,
   slide,defensiveDecision:playerFrame.defensiveDecision?.actorId===id?playerFrame.defensiveDecision:null,variantIndex:isolatedDribbleContext?.variantIndex??0,tick,allowedFundamentals:mask,pairedPhysicalSource,
   ...(modernLive?{nativeCarryProposal}:{} )}):null;
  if(sharedDuel&&(!sharedTouch||modernLive&&!sharedTouch.defensive&&!sharedTouch.carry))continue;
  const defending=ic&&id===ic.defenderId;
  if(ic&&!(ic.phase==='ready'&&id===ic.actorId)&&!(defending&&['flight','intercepted','collected'].includes(ic.phase)))continue;
  let interceptionTouch=null;
  if(defending&&ic.phase==='flight'){
   const recipient=actors.find(p=>p.id===ic.recipientId);
   const passer=actors.find(p=>p.id===ic.actorId);
   if(modernLive&&!(liveControl.kind==='loose'&&liveControl.delivery?.kind==='pass'&&
     liveControl.delivery.playerId===ic.actorId&&liveControl.delivery.recipientId===ic.recipientId))continue;
   interceptionTouch=chooseNativePassInterceptionTouch({passer,recipient,defender:player,ballPosition,ballVelocity,ballRadiusM});
   if(!interceptionTouch)continue;
  }
  const duelDefensiveTouch=collectiveTouch??interceptionTouch??sharedTouch?.defensive??null;
  const currentCarryOnly=pairedPhysicalSource&&carryScope!==null&&!sharedDuel;
  const recoveryCarry=defending&&['intercepted','collected'].includes(ic.phase);
  const dribbleTouch=recoveryCarry?(modernLive?nativeCarryProposal():chooseDirectedDribbleTouch({attackingSide:player.team,attacker:player,defender:actors.find(p=>p.id===ic.recipientId),ballPosition,ballVelocity,variantIndex:0,tick})):sharedDuel?sharedTouch.carry:isolatedDribbleContext===null||currentCarryOnly?null:
   chooseIsolatedDribbleTouch({
    variantIndex:isolatedDribbleContext.variantIndex,tick,
    attackingSide:isolatedDribbleContext.attackingSide,
    ballPosition,ballVelocity,attacker:player,
    solo:isolatedDribbleContext.situationId==='carry-solo',
    defender:isolatedDribbleContext.situationId==='carry-solo'?null:actors.find(p=>p.team!==player.team)
   });
  if(modernLive&&recoveryCarry&&!dribbleTouch)continue;
  const options=!combining||!contextualAttacker||!permits('pass')||!groundPassAllowed||requiredLoftedProfile!==null?[]:
   !inGroup?(contextualRecipient?[contextualRecipient]:[]):
   partners.map(p=>chooseRecipient(player,ballPosition,receivers,attackPolarity,{requiredRecipientId:p.id,minimumLaneClearanceM:BETTER_PLACED_IN_GROUP.cleanLaneM}))
    .filter(Boolean).sort((a,b)=>b.score-a.score);
  const betterPlaced=options.find(r=>teammateBetterPlaced(ballPosition,r,attack,actors,player.team,inGroup?BETTER_PLACED_IN_GROUP:BETTER_PLACED))??null;
  const hurried=fullField&&fullFieldHolderIsHurried(ballHeldTicks,nearestOpponentM);
  // A long ball he decides against leaves no trace on what he plays instead.
  const worthyLongBall=info=>info&&(!groundFirst||!carryPossible||hurried||worthTheLongBall(info,nearestOpponentM))?info:null;
  let action,recipient=null,recipientInfo=null,crossInfo=null,loftedInfo=null,dx,dy,vertical=0,objectiveNs=null,rule,fullFieldShot=null,fullFieldTouch=false;
  if(block&&block.phase==='ready'){
   if(!permits('shot')||pairedPhysicalSource&&!blockLane)continue;
   action='shot';dx=toGoal;dy=(blockLane?.target.y??(ballPosition.y>=0?2.65:-2.65))-ballPosition.y;vertical=0;
   rule=pairedPhysicalSource?'native-permitted-contested-shot':'isolated-block-lab-single-ground-shot';
  }else if(ic?.phase==='ready'){
   if(!permits('pass'))continue;
   recipientInfo=pairedPhysicalSource?chooseRecipient(player,ballPosition,receivers,attackPolarity,{requiredRecipientId:ic.recipientId,minimumLaneClearanceM:0}):null;
   recipient=pairedPhysicalSource?recipientInfo?.player:actors.find(p=>p.id===ic.recipientId);
   if(!recipient)continue;
   action='pass';dx=recipient.x-ballPosition.x;dy=recipient.y-ballPosition.y;
   rule=pairedPhysicalSource?'native-permitted-contested-pass':'isolated-interception-lab-original-ground-pass';
  }else if(duelDefensiveTouch){
   if(!permits(duelDefensiveTouch.kind))continue;
   action=duelDefensiveTouch.kind;dx=duelDefensiveTouch.dx;dy=duelDefensiveTouch.dy;
   rule=collectiveTouch?'collective-native-defensive-ground-touch':'directed-duel-native-defensive-ground-touch';
  }else if(currentCarryOnly){
   if(!permits('carry'))continue;
   action='carry';dx=attack;dy=0;rule='native-permitted-carry';
  }else if(dribbleTouch!==null){
   if(!permits('carry')||!pairedPhysicalSource&&dribbleTouch.magnitudeNs<0.025)continue;
   action='carry';dx=dribbleTouch.dx;dy=dribbleTouch.dy;
   rule=ic?'interception-recovery-native-carry':isolatedDribbleContext?.directed===true?'directed-live-opponent-ground-touch':'isolated-dribble-real-shoe-variable-ground-touch';
  }else if(eligibleLiveKeeperSave(player,ballPosition,ballVelocity,attackPolarity)){
   if(!permits('save'))continue;
   action='save';dx=attack*7;
   dy=ballPosition.y>=0?9:-9;vertical=0.24;
   rule='incoming-goalward-keeper-physical-parry-attempt';
  }else if(activeKeeperAttacker){
   if(!duelIntent)continue;
   action=duelIntent.action;
   if(action==='shot'){dx=toGoal;dy=chosenShotLane.target.y-ballPosition.y;vertical=0.24;
    rule='keeper-duel-best-live-goal-lane';}
   else{dx=duelIntent.dx;dy=duelIntent.dy;rule='keeper-duel-bounded-directed-carry';}
  }else if(defensiveAttempt){
   if(!permits(defensiveAttempt.kind))continue;
   action=defensiveAttempt.kind;
   dx=defensiveAttempt.targetX-ballPosition.x;
   dy=defensiveAttempt.targetY-ballPosition.y;
   vertical=0.16;
   rule=action==='tackle'?
    'observed-near-opponent-ground-ball-poke-attempt':
    'observed-inbound-ball-line-block-attempt';
  }else if((collective||canonicalControl!==null)&&opponentControl&&player.role!=='goalkeeper'){
   // An opponent's controlled ball cannot become a pass/shot just because
   // the challenger reached the shoe gate. A feasible defensive action
   // has already been handled above.
   continue;
  }else if(objective==='clear'&&permits('clearance')){
   // A ball under his own body would only hit his legs: he steps off it first.
   if(gap<OBJECTIVE_CLEARANCE.underBodyM)continue;
   ({dx,dy,vertical,magnitudeNs:objectiveNs}=planObjectiveClearance(ballPosition,ballVelocity,attack,player,actors));
   action='clearance';rule='objective-first-touch-clearance';
  }else if(beating&&chosenShotLane&&!buildUp&&(!opponentStillToBeat(player,ballPosition,attack,actors)||
    combining&&!betterPlaced&&nearestOpponentM>=OBJECTIVE_SHOT.roomM&&Math.abs(toGoal)<=OBJECTIVE_SHOT.distanceM)){
   action='shot';dx=toGoal;dy=chosenShotLane.target.y-ballPosition.y;vertical=0.24;
   rule='objective-shot-past-opponent';
   if(combining)({dx,dy,vertical,magnitudeNs:objectiveNs}=strikeAtSpeed(dx,dy,OBJECTIVE_SHOT.speedMps,OBJECTIVE_SHOT.rise,ballVelocity));
  }else if(betterPlaced){
   recipientInfo=betterPlaced;recipient=recipientInfo.player;
   action='pass';dx=recipient.x-ballPosition.x;dy=recipient.y-ballPosition.y;
   rule='objective-pass-to-better-placed-teammate';
   if(Math.hypot(ballVelocity.x,ballVelocity.y)>OBJECTIVE_RETURN_PASS.movingBallMps){
    dx+=(recipient.vx??0)*OBJECTIVE_RETURN_PASS.leadSeconds;dy+=(recipient.vy??0)*OBJECTIVE_RETURN_PASS.leadSeconds;
    const pace=Math.min(OBJECTIVE_RETURN_PASS.maximumMps,OBJECTIVE_RETURN_PASS.baseMps+Math.hypot(dx,dy)*OBJECTIVE_RETURN_PASS.perMetre);
    ({dx,dy,vertical,magnitudeNs:objectiveNs}=strikeAtSpeed(dx,dy,pace,0,ballVelocity));
   }
  }else if(beating&&carryPossible){
   action='carry';dx=attack*8;dy=0;rule='objective-carry-at-opponent';
  }else if(closeShot){
   fullFieldShot=closeShot;action='shot';rule='full-field-close-range-shot';
   ({dx,dy,vertical,magnitudeNs:objectiveNs}=strikeAtSpeed(toGoal,closeShot.target.y-ballPosition.y,FULL_FIELD_PLAY.shotMps,FULL_FIELD_PLAY.shotRise,ballVelocity));
  }else if((collective||modernLive)&&permits('cross')&&(crossInfo=chooseLiveCrossRecipient(player,ballPosition,receivers,attackPolarity,requiredRecipientId,fullField))){
   // A genuine wide delivery opportunity takes precedence over the
   // generic ground-pass fallback; use the same existing cross profile.
   recipient=crossInfo.player;action='cross';dx=recipient.x-ballPosition.x;
   dy=recipient.y-ballPosition.y;vertical=0.42;rule='wide-live-teammate-lofted-cross';
  }else if((collective||modernLive)&&permits('pass')&&loftedPassAllowed&&contextualAttacker&&!contextualRecipient&&!chosenShotLane&&
    (loftedInfo=worthyLongBall(chooseNativeLoftedRecipient(player,ballPosition,receivers,attackPolarity,requiredLoftedProfile,requiredRecipientId)))){
   recipient=loftedInfo.player;action='pass';dx=recipient.x-ballPosition.x;dy=recipient.y-ballPosition.y;
   vertical=0.65;rule='live-'+loftedInfo.profile+'-teammate-lofted-pass';
  }else if(contextualChoice?.selected==='pass'){
   recipientInfo=contextualRecipient;
   recipient=recipientInfo.player;
   action='pass';dx=recipient.x-ballPosition.x;
   dy=recipient.y-ballPosition.y;
   rule='small-sided-live-context-safe-pass';
  }else if(hurried&&contextualChoice?.selected!=='shot'&&chosenShotLane&&Math.hypot(toGoal,ballPosition.y)<=FULL_FIELD_PLAY.hurriedShotM){
   action='shot';dx=toGoal;dy=chosenShotLane.target.y-ballPosition.y;vertical=0.24;rule='full-field-hurried-shot';
  }else if(contextualChoice?.selected==='carry'&&!hurried){
   action='carry';dx=attack*8;dy=-ballPosition.y*0.12;
   rule='small-sided-live-context-short-physical-touch';
  }else if(chosenShotLane){
   action='shot';dx=toGoal;
   dy=chosenShotLane.target.y-ballPosition.y;vertical=0.24;
   rule=chosenShotLane.target.y===0?
    'unblocked-goal-lane':'unblocked-near-post-lane';
  }else{
   crossInfo=permits('cross')?chooseLiveCrossRecipient(player,ballPosition,receivers,attackPolarity,requiredRecipientId,fullField):null;
   recipientInfo=crossInfo||!permits('pass')||!groundPassAllowed||requiredLoftedProfile!==null?null:chooseRecipient(player,ballPosition,receivers,attackPolarity,{requiredRecipientId});
   if(crossInfo){
    recipient=crossInfo.player;
    action='cross';dx=recipient.x-ballPosition.x;
    dy=recipient.y-ballPosition.y;
    vertical=0.42;
    rule='wide-live-teammate-lofted-cross';
   }else 
   if(recipientInfo){
    recipient=recipientInfo.player;
    action='pass';dx=recipient.x-ballPosition.x;
    dy=recipient.y-ballPosition.y;
    rule=shotRange?'blocked-shot-safe-pass':
     nearestOpponentM<IMMEDIATE_PRESSURE_M?'pressured-safe-pass':
     'open-safe-pass';
   }else if(!hurried&&permits('carry')&&allowPhysicalCarry&&!shotRange&&
    player.role!=='goalkeeper'&&
    Math.abs(ballPosition.y)<=20&&
    attack*ballPosition.x>=-30&&
    attack*ballPosition.x<=30){
    // In this isolated research mode, an outfielder MAY attempt a
    // short controlled touch even under pressure if there is NO safe
    // pass or shot and the Rapier shoe is physically EXCLUSIVE.
    // A pressured attempt is not a confirmed dribble or possession.
    action='carry';dx=attack*8;dy=-ballPosition.y*0.12;
    rule=nearestOpponentM<IMMEDIATE_PRESSURE_M?
     'pressured-short-ground-touch':'open-lane-short-ground-touch';
   }else if(fullField&&(attack*ballPosition.x>-PLAYER_PITCH.lengthM/2+FULL_FIELD_PLAY.clearanceBeyondOwnGoalM||nearestOpponentM>FULL_FIELD_PLAY.clearancePressureM||
     // A ball under his own body cannot be hit away: he gets it out of his feet.
     gap<OBJECTIVE_CLEARANCE.underBodyM)){
    recipientInfo=chooseFullFieldSupportPass(player,ballPosition,receivers,attackPolarity,hurried)??
     // On the ball for long with nobody free: a tighter pass, never a sure loss.
     (ballHeldTicks>=FULL_FIELD_PLAY.patienceTicks?chooseFullFieldSupportPass(player,ballPosition,receivers,attackPolarity,true,true):null);
    if(recipientInfo){
     recipient=recipientInfo.player;action='pass';rule='full-field-support-pass';
     const pace=Math.min(FULL_FIELD_PLAY.supportMaximumMps,FULL_FIELD_PLAY.supportBaseMps+recipientInfo.distanceM*FULL_FIELD_PLAY.supportPerMetre);
     ({dx,dy,vertical,magnitudeNs:objectiveNs}=strikeAtSpeed(recipient.x-ballPosition.x,recipient.y-ballPosition.y,pace,0,ballVelocity));
     // This is already the whole strike: the executor's distance boost must not multiply it again.
     objectiveNs/=nativeGroundPassDistanceScale(Math.hypot(dx,dy));
    }else{
     // A long knock goes where there is room, not towards a mate he cannot reach.
     const toward=ballHeldTicks>=FULL_FIELD_PLAY.knockTicks?null:unplayable?.toward??null;
     const escape=planFullFieldEscape(player,ballPosition,actors,attack,unplayable?.away??null,toward);
     action='carry';rule='full-field-touch-into-space';fullFieldTouch=true;
     ({dx,dy,vertical,magnitudeNs:objectiveNs}=strikeAtSpeed(escape.dx,escape.dy,fullFieldTouchPaceMps(ballHeldTicks,hurried,attack*(ballPosition.x-player.x)<0),0,ballVelocity));
    }
   }else if(fullField){
    ({dx,dy,vertical,magnitudeNs:objectiveNs}=planObjectiveClearance(ballPosition,ballVelocity,attack,player,actors,{outsideOnly:true}));
    action='clearance';rule='full-field-defensive-clearance';
   }else{
    // A runner trying to beat his opponent never gives the ball away.
    if(beating||!permits('clearance')||carryGeometryPossible&&liveRanking&&!carryPossible)continue;
    action='clearance';dx=attack*25;
    dy=-ballPosition.y*0.45;vertical=0.32;
    rule=shotRange?'blocked-shot-no-safe-pass':
     nearestOpponentM<IMMEDIATE_PRESSURE_M?'pressured-no-safe-pass':
     'no-safe-pass';
   }
  }
  // Only a selected native carry gets the common live opponent geometry.
  // No shirt/fixture selection, and no extra impulse for an already
  // satisfactory rolling ball. Other action kinds remain untouched.
  if(!permits(action))continue;
  let nativeCarryTouch=null;
  if((collective||pairedPhysicalSource&&!activeKeeperAttacker)&&action==='carry'&&!fullFieldTouch){
   nativeCarryTouch=contextualCarryProposal??(modernLive&&(sharedDuel||recoveryCarry)?dribbleTouch:null)??nativeCarryProposal();
   if(!nativeCarryImpulseAvailable(nativeCarryTouch))continue;
   dx=nativeCarryTouch.dx;dy=nativeCarryTouch.dy;
   rule='native-live-opponent-ground-touch';
  }
  const length=Math.hypot(dx,dy);
  if(length<1e-5)continue;
  const magnitude=objectiveNs??duelDefensiveTouch?.magnitudeNs??nativeCarryTouch?.magnitudeNs??dribbleTouch?.magnitudeNs??(activeKeeperAttacker&&action==='carry'?duelIntent.magnitude:ACTION_IMPULSE_NS[action]),factor=magnitude/
   Math.hypot(dx,dy,vertical*length);
  const impulseNs=Object.freeze({x:dx*factor,y:dy*factor,
   z:vertical*length*factor});
  // C1.1: the live teammate and ball geometry at THIS movement tick,
  // frozen before Rapier applies the impulse. A target is only intent,
  // never evidence of reception or a completed football pass.
  const defensiveTarget=duelDefensiveTouch?Object.freeze({...duelDefensiveTouch,physicsTick:tick,
   ...(action==='tackle'?{intervention:(slide?.phase==='slide'||nativeSlide?.phase==='slide'&&duelDefensiveTouch.slidingStrike===true)?'sliding-tackle':'standing-tackle'}:{})}):defensiveAttempt&&
   ['tackle','interception'].includes(action)?
   Object.freeze({...defensiveAttempt,physicsTick:tick}):null;
  if(!nativePhysicalActionAllowed(mask,{action,defensiveTarget}))continue;
  const saveTarget=action==='save'?Object.freeze({
   source:BASIC_KEEPER_SAVE_VERSION,
   actorId:id,team:player.team,physicsTick:tick,
   incomingVelocityX:ballVelocity.x,incomingVelocityY:ballVelocity.y,
   originX:ballPosition.x,originY:ballPosition.y,
   ownGoalX:-attack*PLAYER_PITCH.lengthM/2,
   nativeExclusiveShoeRequired:true,
   physicalSaveAttemptOnly:true,saveConfirmed:false,officialSave:false,
   officialGoal:false,officialPossession:false
  }):null;
  const shotTarget=action==='shot'?Object.freeze({
   source:'same-tick-closed-goal-lane-from-live-22-players',
   shooterId:id,team:player.team,physicsTick:tick,
   originX:ballPosition.x,originY:ballPosition.y,
   targetX:block?goalX:(fullFieldShot??chosenShotLane).target.x,targetY:block?ballPosition.y+dy:(fullFieldShot??chosenShotLane).target.y,
   laneClearanceM:block?lineClearance(ballPosition,{x:goalX,y:ballPosition.y+dy},player.team,actors):(fullFieldShot??chosenShotLane).clearance,
   ...(keeperMinimum!==undefined?{keeperDuelMinimumLaneClearanceM:keeperMinimum}:{}),
   ...(beatenShot?.lane?{beatenOpponentIds:Object.freeze(beaten.map(p=>p.id))}:{}),
   attemptOnly:true,shotOnTarget:null,goalScored:null
  }):null;
  const carryTarget=action==='carry'?Object.freeze({
   source:nativeCarryTouch?'native-live-opponent-ground-touch':dribbleTouch?'isolated-dribble-real-rapier-shoe-touch':
    'same-tick-exclusive-rapier-shoe-short-ground-touch',
   actorId:id,team:player.team,physicsTick:tick,
   originX:ballPosition.x,originY:ballPosition.y,
   impulseMagnitudeNs:magnitude,
   shortGroundTouchOnly:true,physicalRecontactObserved:false,
   dribbleConfirmed:null,officialMatchResult:null
  }):null;
  const crossTarget=action==='cross'?Object.freeze({
   source:'same-tick-canonical-wing-and-live-goal-area-teammate',
   originPlayerId:id,recipientId:recipient.id,
   originX:ballPosition.x,originY:ballPosition.y,
   targetX:recipient.x,targetY:recipient.y,
   distanceM:Math.hypot(dx,dy),
   laneClearanceM:crossInfo.laneClearanceM,
   team:player.team,physicsTick:tick,
   physicalCrossAttemptOnly:true,crossCompleted:false,
   officialMatchAction:false,officialGoal:false
  }):null;
  const passTarget=action==='pass'?Object.freeze({
   source:'same-tick-canonical-22-player-positions',
   originPlayerId:id,recipientId:recipient.id,
   originX:ballPosition.x,originY:ballPosition.y,
   recipientX:recipient.x,recipientY:recipient.y,
   distanceM:Math.hypot(dx,dy),
   forwardM:(recipient.x-player.x)*attack,
   team:player.team,physicsTick:tick,
   ...(loftedInfo?{deliveryProfile:'lofted',loftedProfile:loftedInfo.profile,recipientOpponentGapM:loftedInfo.gapM}:{}),
   physicalPassAttemptOnly:true,passCompleted:false
  }):null;
  if(restriction!==null&&!evaluateNativeActionRestriction(restriction,
   {action,playerId:id,impulseNs,passTarget,crossTarget},restrictionAppliedActions))continue;
  return Object.freeze({
   version:UNIFORM_AUTONOMOUS_ACTION_VERSION,tick,
   playerId:id,team:player.team,
   action,recipientId:recipient?.id??null,
   passTarget,shotTarget,crossTarget,saveTarget,defensiveTarget,
    carryTarget,measuredGapM:gap,
   // Same-tick PRE-impulse values from the only existing contact selector.
   // No new eligibility policy or source authentication for caller input.
   physicalPrerequisites:Object.freeze({
    physicsTick:tick,actorId:id,source:'real-selector-inputs-pre-impulse',
    exclusiveShoeStart:true,
    cooldownElapsedTicks:tick-lastActionTick,
    cooldownMinimumTicks:requiredCooldown,
    shoeBallGapM:gap,ballHeightM:ballPosition.z,
    ballRadiusM,ballHorizontalSpeedMps:Math.hypot(ballVelocity.x,ballVelocity.y),
    originalPhysicalGuardsPassed:true,
    authorizesOfficialAction:false,contactAuthenticatedByShape:false
   }),
   physicalTrigger:'same-tick-real-rapier-shoe-start',
   movementSource:'canonical-22-player-autonomous-mover',
   impulseNs,appliedByRapier:false,
   decisionContext:Object.freeze({
    version:UNIFORM_ACTION_CONTEXT_VERSION,
    rule,nearestOpponentM,
    underImmediatePressure:nearestOpponentM<IMMEDIATE_PRESSURE_M,
    shotLaneClearanceM:shotLaneM,shotRange,
    passLaneClearanceM:recipientInfo?.laneClearanceM??null,
    chosenRecipientOpponentGapM:recipientInfo?.nearestOpponentM??
     crossInfo?.defenderGapM??null,
    outcomeNotYetObserved:true,
    opponentTackleProven:false,interceptionProven:false,
    passCompleted:false,goalScored:false,
    ...(contextualChoice?{smallSidedChoice:contextualChoice}:{}),
    ...(dribbleTouch&&!nativeCarryTouch?{isolatedDribbleTouch:dribbleTouch}:{}),
    ...(nativeCarryTouch?{nativeCarryTouch:Object.freeze({...nativeCarryTouch,tick,actorId:id})}:{})
   }),
   temporaryPlayersOnly:true,uniformPlayerStats:true,
   officialMatchAction:false,officialMatchPossession:false,
   officialGoalEvidence:false,officialMatchResult:null
  });
 }
 return null;
}
