import {attackDirection,validateAttackPolarity,nativeHalfFormationReady,nativeOpeningFormationReady,nativeCarryBodyMaxX} from './match-directions.mjs';
import {planPendingNativeGroundLeadReception} from './native-ground-lead-pass.mjs';
import {nativeShieldingWaypointWitness,directedDribbleApproachTarget,planNativeOpposedCarryMotion,planDribbleDefender,resolveDuelActors,isDuelGettingUp,chooseDribbleDefensiveTouch,planShoulderBalanceRecovery,isShoulderCollecting,isSlideCollecting,routeDuelAroundOpponent,planDuelRecoveryApproach,planLooseDuelApproaches,planDuelPostContactAlignment,planDribbleContactRelease,dribbleReleaseApproach,planNativeDefensiveIntervention,isNativeRecoveryLocked} from './isolated-dribble-touches.mjs';
import {createNativeFundamentalMask,nativeLabFundamentalMask,nativeDefensiveInterventionAllowed,nativePermittedAerialSurfaces,NATIVE_AERIAL_APPROACH_HEIGHTS,selectNativeCrossProfile,nativeCrossTargetHeight,nativeLabAerialSequence} from './native-fundamental-mask.mjs';
import {advanceSlidingTackle,planSlidingTackle,SLIDE_MAX_SPEED_MPS,SLIDE_ACCEL_MPS2,SLIDE_BRAKE_MPS2} from './sliding-tackle.mjs';
// ME-PLAYER-01/24 — autonomous movement and current handoff-corridor safety.
// 22 tactical placeholders at fixed 60Hz, using the actual ball XY position.
// Research LAB only. No Rapier bodies, ball contact, official world or club data.
import {advanceFreePlayerKinematics,advancePlayerOrientation,advanceGoalkeeperBallOrientation} from './individual-kinematics.mjs';
import {runningLabIntent,referenceRunningLimits,ordinaryOffBallRunningIntensity,referenceRunningCapacity,historicalRunningCapacity,REFERENCE_RUNNING_PHYSICS} from './running-capacity.mjs';
import {validateCarryMovementIntent,resolveDirectionalCarryRequest,advanceSoloCarryPhase,SOLO_CARRY_PHASES,planNativeOpenCarryMotion,nativeReferenceCarryKinematics,nativeCarryPursuitOffset,nearestNativeCarryOpponent,nativeLooseBallCarryIntent,nativeLooseCarryContinuation,planExplicitCarryLooseApproach,nativeCarryMotionHasPriority,selectNativeOpenCarryPhase,previousNativeCarryPhase} from './solo-carry-phases.mjs';
import {NATIVE_WITNESSED_CARRY_SPEED_MPS} from './native-open-carry-cycle.mjs';
import {nativeCarryActionWitnessTick} from './native-carry-contact-events.mjs';
import {proposeNativeSoleBrakeEntry,advanceNativeSoleBrakeTrial} from './native-sole-brake-policy.mjs';
import {validateSoloCarryAttributes}
 from './solo-carry-attribute-calibration.mjs';
import {projectNativeShoeBodyStep,projectNativeShoeBodyFacing}
 from './native-shoe-body-handoff.mjs';
import {initialResearchShotLineup} from './research-shot-initial-lineup.mjs';
import {smallSidedSetup,keeperDuelAttackerTarget,keeperDuelReboundTarget,
 keeperDuelGoalkeeperTarget,keeperDuelCloseDownTarget,planNativeKeeperCloseDown,planNativeKeeperHighIntercept,planNativeFootballMovement,planNativePermittedAerialContest,supportsNativeOpenPlay} from './small-sided-lab-scenarios.mjs';
import {basicSourcePositiveRestartSetup}
 from './basic-restart-source-lineup-b05b.mjs';
import {initialB06bOpeningLineup} from './basic-opening-kickoff-lineup-b06b.mjs';
import {initialResearchDefensiveLineup}
 from './basic-defensive-physical-actions-b03.mjs';
import {initialResearchGoalkeeperSaveLineup,chooseBasicGoalkeeperDiveTarget}
 from './goalkeeper-save-foundation-b02.mjs';
import {initialResearchControlLineup} from './research-control-initial-lineup.mjs';
import {initialResearchCarryLineup} from './research-carry-initial-lineup.mjs';
import {chooseOriginalOpponentBallReachM32}
 from './original-challenger-ball-reach-m32.mjs';
import {selectObservedSecondaryPressSupport}
 from './secondary-press-support-m20.mjs';
import {initialResearchBodyEncounterLineup,researchBodyEncounterTarget}
 from './research-body-encounter-initial-lineup.mjs';
export const PLAYER_VERSION='me-player-34-observed-duty-measured-pace-v1';
export const PLAYER_DT=1/60;
export const PLAYER_PITCH=Object.freeze({lengthM:105,widthM:68});
export const PLAYER_RADIUS_M=0.44;
export const PLAYER_MIN_SEPARATION_M=2*PLAYER_RADIUS_M+0.10;
// Canonical native-frame safety envelope; ordinary legacy/special duties
// retain their previous 7m/s default, not an automatic speed increase.
export const PLAYER_MAX_SPEED_MPS=referenceRunningCapacity('sprint').maxSpeedMps;
export const PLAYER_ACCEL_MPS2=9;
export const PLAYER_BRAKE_MPS2=12;
export const PLAYER_TURN_RAD_PER_S=6;
export const PLAYER_PRESS_OFFSET_M=1.8;
export const PLAYER_PRESS_SWITCH_ADVANTAGE_M=3;
export const PLAYER_PRESS_START_RANGE_M=30;
export const PLAYER_PRESS_HOLD_RANGE_M=34;
// M12 opt-in source-bound opponent-aware press to the ACTUAL ball, not an
// artificially placed other player. No possession/tackle authority.
export const PLAYER_CONTEST_START_BALL_RANGE_M=6;
export const PLAYER_CONTEST_HOLD_BALL_RANGE_M=9;
export const PLAYER_CONTEST_START_OPPONENT_RANGE_M=12;
export const PLAYER_CONTEST_HOLD_OPPONENT_RANGE_M=15;
export const PLAYER_FLANK_NARROW_MAX=0.16;
export const PLAYER_COVER_GOALSIDE_OFFSET_M=6;
export const PLAYER_COVER_LANE_OFFSET_M=3;
export const PLAYER_COVER_SWITCH_ADVANTAGE_M=3;
export const PLAYER_OWN_THIRD_NARROW_DEFENDERS=0.12;
export const PLAYER_OWN_THIRD_NARROW_MIDFIELDERS=0.06;
export const PLAYER_SCREEN_THREAT_RANGE_M=22;
export const PLAYER_SCREEN_HALF_ADVANCE_M=10;
export const PLAYER_SCREEN_SWITCH_ADVANTAGE_M=3;
export const PLAYER_SCREEN_GOALSIDE_OFFSET_M=4;
export const PLAYER_SCREEN_CHANNEL_OFFSET_M=2.5;
export const PLAYER_SUPPORT_DEPTH_M=8;
export const PLAYER_SUPPORT_LANE_OFFSET_M=11;
export const PLAYER_SUPPORT_ASSIGNMENT_HYSTERESIS_M=3;
export const PLAYER_SUPPORT_LANE_HYSTERESIS_M=2.5;
export const PLAYER_SUPPORT_TEAM_SPACING_M=6;
export const PLAYER_SUPPORT_TEAM_CROWD_PENALTY=2;
export const PLAYER_SUPPORT_TEAM_CLEARANCE_WEIGHT=0.4;
export const PLAYER_KEEPER_MIN_DEPTH_M=2.5;
export const PLAYER_KEEPER_MAX_DEPTH_M=9;
export const PLAYER_KEEPER_DEPTH_GAIN=0.075;
export const PLAYER_KEEPER_MAX_LATERAL_M=5.5;
export const PLAYER_RECOVERY_GOALSIDE_M=4;
export const PLAYER_RECOVERY_LANE_GAIN=0.14;
export const PLAYER_RECOVERY_MAX_LATERAL_M=3;
export const PLAYER_BALANCE_GOALSIDE_M=2;
export const PLAYER_BALANCE_MAX_LATERAL_M=2;
export const PLAYER_BALANCE_LANE_GAIN=0.10;
export const PLAYER_BALANCE_MIN_LANE_DISTANCE_M=10;
export const PLAYER_BALANCE_SWITCH_ADVANTAGE_M=3;
export const PLAYER_LINE_DEFENDER_MAX_EXTRA_M=1.5;
export const PLAYER_LINE_MIDFIELDER_MAX_EXTRA_M=2.5;
export const PLAYER_LINE_DEFENDER_LANE_GAIN=0.06;
export const PLAYER_LINE_MIDFIELDER_LANE_GAIN=0.10;
export const PLAYER_LINE_EXTRA_LANE_MAX_M=1.5;
export const PLAYER_LINE_INTENT_EASE_MPS=8;
export const PLAYER_LINE_INTENT_SETTLED_EPS_M=1e-8;
export const PLAYER_COHESION_MIN_GAP_M=10;
export const PLAYER_COHESION_MAX_GAP_M=19;
export const PLAYER_COHESION_DEFENDER_DEPTH_GAIN=0.22;
export const PLAYER_COHESION_MIDFIELDER_DEPTH_GAIN=0.33;
export const PLAYER_COHESION_DEFENDER_MAX_X_M=1.5;
export const PLAYER_COHESION_MIDFIELDER_MAX_X_M=2.5;
export const PLAYER_COHESION_LATERAL_TOLERANCE_M=6;
export const PLAYER_COHESION_DEFENDER_LATERAL_GAIN=0.16;
export const PLAYER_COHESION_MIDFIELDER_LATERAL_GAIN=0.22;
export const PLAYER_COHESION_DEFENDER_MAX_Y_M=1;
export const PLAYER_COHESION_MIDFIELDER_MAX_Y_M=1.5;
export const PLAYER_TEAMMATE_CLEARANCE_M=5;
export const PLAYER_TEAMMATE_CLEARANCE_GAIN=0.5;
export const PLAYER_TEAMMATE_CLEARANCE_MAX_SHIFT_M=1.25;
export const PLAYER_TEAMMATE_CLEARANCE_SWITCH_ADVANTAGE_M=0.75;
export const PLAYER_CROSSING_LOOKAHEAD_S=1.5;
export const PLAYER_CROSSING_GUARD_M=2.5;
export const PLAYER_CROSSING_MAX_SHIFT_M=0.9;
export const PLAYER_CROSSING_MIN_REL_SPEED_MPS=1;
export const PLAYER_CROSSING_MAX_ABS_HEADING_COS=0.85;
export const PLAYER_CROSSING_MIN_ETA_S=0.1;
export const PLAYER_CROSSING_MAX_NEIGHBOR_M=22;
export const PLAYER_CROSSING_INTENT_EASE_MPS=4;
export const PLAYER_CROSSING_INTENT_SETTLED_EPS_M=1e-8;
export const PLAYER_STALL_CONFIRM_TICKS=12;
export const PLAYER_DETOUR_RELEASE_DISTANCE_M=3.2;
export const PLAYER_DETOUR_WAYPOINT_LATERAL_M=1.8;
export const PLAYER_DETOUR_WAYPOINT_BACK_M=0.25;
export const PLAYER_DETOUR_RETRY_COOLDOWN_TICKS=30;
export const PLAYER_DETOUR_SIDE_CLEARANCE_ADVANTAGE_M=0.25;
export const PLAYER_DETOUR_PROGRESS_MIN_STEP_M=0.005;
export const PLAYER_DETOUR_STAGNANT_WARNING_TICKS=12;
export const PLAYER_DETOUR_STAGNANT_ABORT_TICKS=24;
export const PLAYER_DETOUR_MAX_ACTIVE_TICKS=180;
export const PLAYER_DETOUR_OFF_COURSE_MIN_MOVEMENT_M=0.005;
export const PLAYER_DETOUR_COMPLETION_RADIUS_M=0.65;
export const PLAYER_DETOUR_COMPLETION_BLOCKER_GAP_M=1.25;
export const PLAYER_DETOUR_REJOIN_LOOKAHEAD_M=3;
export const PLAYER_REJOIN_HANDOFF_TICKS=24;
export const PLAYER_REJOIN_HANDOFF_LOOKAHEAD_M=2.5;
export const PLAYER_REJOIN_HANDOFF_MIN_SPEED_MPS=0.5;
export const PLAYER_REJOIN_HANDOFF_MAX_BLEND=0.7;
export const PLAYER_OBSERVED_MOTION_THRESHOLD_MPS=0.2;
export const PLAYER_OBSERVED_VECTOR_SECONDS=0.4;
export const PLAYER_OBSERVED_PATH_WINDOW_TICKS=120;
export const PLAYER_KINEMATIC_LIMITS=Object.freeze({
 dt:PLAYER_DT,maxSpeed:historicalRunningCapacity('sprint').maxSpeedMps,
 acceleration:PLAYER_ACCEL_MPS2,braking:PLAYER_BRAKE_MPS2,
 turnRate:PLAYER_TURN_RAD_PER_S,
 maxX:PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M,
 maxY:PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M
});
// D-01 only: keep the native shoe/player at controllable dribbling pace.
const D01_KINEMATIC_LIMITS=Object.freeze({
 ...PLAYER_KINEMATIC_LIMITS,maxSpeed:4.0,acceleration:6,braking:9
});
// Only a lost (>1.5m) actual dribble ball may be chased at running pace;
// close-contact shoe touch speed and ball impulse remain unchanged.
const D01_CHASE_KINEMATIC_LIMITS=Object.freeze({
 ...D01_KINEMATIC_LIMITS,maxSpeed:6.0,acceleration:9,braking:12
});
// The whole defender moves faster during a slide. Existing physical
// player and shoe dimensions, hard separation and 7 m/s cap are unchanged.
const D08_SLIDE_KINEMATIC_LIMITS=Object.freeze({
 ...D01_KINEMATIC_LIMITS,maxSpeed:SLIDE_MAX_SPEED_MPS,
 acceleration:SLIDE_ACCEL_MPS2,braking:SLIDE_BRAKE_MPS2
});
// After an observed effective deflection, transition immediately into a
// bounded ball recovery run. Same cap and physical separation for both actors.
const D09_RECOVERY_KINEMATIC_LIMITS=Object.freeze({
 ...D01_CHASE_KINEMATIC_LIMITS,maxSpeed:6.5,acceleration:15,braking:15
});
const soloKinematicLimits=(phase,current=false)=>Object.freeze({
 ...D01_KINEMATIC_LIMITS,maxSpeed:phase.maxSpeedMps,
 acceleration:phase.accelerationMps2,braking:phase.brakingMps2,
 ...(current?REFERENCE_RUNNING_PHYSICS:{})
});
const baseFormation=Object.freeze([
 [-48,0],[-35,-22],[-35,-8],[-35,8],[-35,22],
 [-20,-16],[-20,0],[-20,16],[-5,-18],[-5,0],[-5,18]
]);
const role=i=>i===0?'goalkeeper':i<5?'defender':i<8?'midfielder':'forward';
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const INITIAL_PLAYERS=Object.freeze(['home','away'].flatMap(team=>
 baseFormation.map(([x,y],i)=>Object.freeze({
  id:team+'-'+(i+1),team,number:i+1,role:role(i),
  baseX:team==='home'?x:-x,baseY:y,
  x:team==='home'?x:-x,y,
  vx:0,vy:0,blockedBy:null,facingRad:team==='home'?0:Math.PI
 }))
));
const finite=v=>typeof v==='number'&&Number.isFinite(v);
// During a verified throw-in, other actors must not trap its designated
// taker against the touchline. Return a movement target only; keep the
// normal speed, body separation, hand contact and restart take gates.
export function planNativeThrowInClearance(player,taker,target){
 if(!player||!taker||player.id===taker.id||
    ![player.x,player.y,taker.x,taker.y,target?.x,target?.y].every(finite))return target;
 const gap=Math.hypot(player.x-taker.x,player.y-taker.y);
 if(gap>2.2)return target;
 if(taker.blockedBy===player.id||player.blockedBy===taker.id){
  // Yield sideways, away from the actual taker. If near a goal line,
  // choose the available inward side; no teleport or collision bypass.
  const delta=player.x-taker.x;
  let sign=Math.abs(delta)>0.05?Math.sign(delta):Math.sign(target.x-taker.x)||1;
  if(Math.abs(taker.x+sign*1.8)>PLAYER_KINEMATIC_LIMITS.maxX)sign=-sign;
  return Object.freeze({x:clamp(taker.x+sign*1.8,-PLAYER_KINEMATIC_LIMITS.maxX,PLAYER_KINEMATIC_LIMITS.maxX),y:player.y});
 }
 return routeDuelAroundOpponent(player,taker,target).target;
}
// Dead-ball run-up uses the same canonical avoidance router, not a
// teleport or a different collision rule. Resolve only nearby physical
// obstructions, including the opposing keeper at a corner approach.
export function planNativeRestartTakerApproach(player,target,players){
 if(!player||!target||!Array.isArray(players))throw new TypeError('Original restart actors and target required');
 const near=players.filter(q=>q.id!==player.id&&Math.hypot(q.x-player.x,q.y-player.y)<=2.2)
  .sort((a,b)=>Number(b.id===player.blockedBy)-Number(a.id===player.blockedBy)||
   Math.hypot(a.x-player.x,a.y-player.y)-Math.hypot(b.x-player.x,b.y-player.y)||a.id.localeCompare(b.id));
 for(const q of near){
  const route=routeDuelAroundOpponent(player,q,target);
  if(route.detour)return route.target;
 }
 return target;
}
function ballXY(input){
 if(!input||!finite(input.x)||!finite(input.y))
   throw new TypeError('Finite ball XY state required');
 return Object.freeze({x:clamp(input.x,-PLAYER_PITCH.lengthM/2,PLAYER_PITCH.lengthM/2),
  y:clamp(input.y,-PLAYER_PITCH.widthM/2,PLAYER_PITCH.widthM/2)});
}
// Position-only goalkeeper intent: choose a conservative goal-line depth and
// cover the angle towards the REAL ball XY, never claiming a save, interception
// or goalkeeper ball touch. Both goals use the same mirrored 105 m pitch.
export function goalkeeperPosition(team,ballPosition,attackPolarity=1){
 if(team!=='home'&&team!=='away')throw new TypeError('Known goalkeeper team required');
 const dir=attackDirection(team,attackPolarity),ball=ballXY(ballPosition),goalX=-dir*PLAYER_PITCH.lengthM/2;
 const distanceX=Math.abs(ball.x-goalX);
 const depthM=clamp(
  PLAYER_KEEPER_MIN_DEPTH_M+distanceX*PLAYER_KEEPER_DEPTH_GAIN,
  PLAYER_KEEPER_MIN_DEPTH_M,PLAYER_KEEPER_MAX_DEPTH_M);
 const x=goalX+dir*depthM;
 // Project the direction goal-centre -> ball onto the keeper's depth
 // and cap lateral patrol. Never let the target pass the goal line.
 const y=clamp(ball.y*depthM/Math.max(distanceX,PLAYER_KEEPER_MIN_DEPTH_M),
  -PLAYER_KEEPER_MAX_LATERAL_M,PLAYER_KEEPER_MAX_LATERAL_M);
 return Object.freeze({x,y,depthM});
}
// Pre-existing presser remains assigned until a challenger has a meaningful
// formation-proximity advantage. Avoid 60Hz press ping-pong on lane boundaries.
function pressingPlayer(players,team,ball,incumbentId){
 const candidates=players.filter(p=>p.team===team&&p.role!=='goalkeeper');
 let best=null,bestDist=Infinity;
 for(const p of candidates){
  const d=Math.hypot(p.baseX-ball.x,p.baseY-ball.y);
  if(d<bestDist){best=p;bestDist=d;}
 }
 const incumbent=candidates.find(p=>p.id===incumbentId);
 if(incumbent){
  const incumbentDist=Math.hypot(incumbent.baseX-ball.x,incumbent.baseY-ball.y);
  if(incumbentDist<=PLAYER_PRESS_HOLD_RANGE_M&&
    incumbentDist<=bestDist+PLAYER_PRESS_SWITCH_ADVANTAGE_M)return incumbent;
 }
 // A returning presser can remain until the wider hold threshold; only
 // a newly assigned presser must satisfy the narrower start threshold.
 if(bestDist>PLAYER_PRESS_START_RANGE_M)return null;
 return best;
}
// M12: the two ORIGINAL selected pressers may converge on the ACTUAL ball
// when both can physically contest it from their current sampled positions.
// Both teams' real IDs and XY are required. No tactical target is taken
// from an artificial pair, and no ball possession is ever presumed.
export function observedOpposingPressConvergence(players,pressers,ball,previous=null){
 if(!Array.isArray(players)||players.length!==INITIAL_PLAYERS.length||
    !pressers||!ball||![ball.x,ball.y].every(Number.isFinite))
  throw new TypeError('Original 22 current XY and physical ball required');
 const home=players.find(p=>p.id===pressers.home&&p.team==='home'&&
  p.role!=='goalkeeper');
 const away=players.find(p=>p.id===pressers.away&&p.team==='away'&&
  p.role!=='goalkeeper');
 if(!home||!away)return Object.freeze({
  active:false,playerIds:null,opponentGapM:null,
  homeBallGapM:null,awayBallGapM:null
 });
 const pair=Object.freeze([home.id,away.id]);
 const homeBallGapM=Math.hypot(home.x-ball.x,home.y-ball.y);
 const awayBallGapM=Math.hypot(away.x-ball.x,away.y-ball.y);
 const opponentGapM=Math.hypot(home.x-away.x,home.y-away.y);
 const same=previous?.active===true&&
  previous.playerIds?.[0]===pair[0]&&
  previous.playerIds?.[1]===pair[1];
 const ballRange=same?PLAYER_CONTEST_HOLD_BALL_RANGE_M:
  PLAYER_CONTEST_START_BALL_RANGE_M;
 const pairRange=same?PLAYER_CONTEST_HOLD_OPPONENT_RANGE_M:
  PLAYER_CONTEST_START_OPPONENT_RANGE_M;
 return Object.freeze({
  active:homeBallGapM<=ballRange&&awayBallGapM<=ballRange&&
   opponentGapM<=pairRange,
  playerIds:pair,opponentGapM,homeBallGapM,awayBallGapM
 });
}
// A dedicated defensive screen follows the ball on the goal-facing side
// only in the team's own third. Selection is deterministic and hysteretic;
// no possession/contact event or ball ownership is inferred.
function coveringDefender(players,team,ball,presserId,incumbentId){
 const ownThird=team==='home'?'home-third':'away-third';
 if(ballSector(ball).third!==ownThird)return null;
 const desiredX=clamp(ball.x+(team==='home'?
   -PLAYER_COVER_GOALSIDE_OFFSET_M:PLAYER_COVER_GOALSIDE_OFFSET_M),
   -PLAYER_PITCH.lengthM/2+PLAYER_RADIUS_M,
   PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M);
 const eligible=players.filter(p=>p.team===team&&
   p.role==='defender'&&p.id!==presserId);
 let best=null,bestDist=Infinity;
 for(const p of eligible){
  const d=Math.hypot(p.baseX-desiredX,p.baseY-ball.y);
  if(d<bestDist){best=p;bestDist=d;}
 }
 if(!best)return null;
 const incumbent=eligible.find(p=>p.id===incumbentId);
 if(incumbent){
  const incumbentDist=Math.hypot(incumbent.baseX-desiredX,incumbent.baseY-ball.y);
  if(incumbentDist<=bestDist+PLAYER_COVER_SWITCH_ADVANTAGE_M)return incumbent;
 }
 return best;
}
// Opponent-aware *zonal screen*, not marking/tackle/possession.
// A real opponent must have entered our own third and be within the ball's
// local 22m neighborhood. Pick at most one visible threat per defending team.
// Incumbent hysteresis avoids assignment flicker at 60Hz.
function advancedOppositionThreat(players,team,ball,incumbentId){
 const defendingHome=team==='home';
 // An opposing player must have travelled at least 10m into our own
 // half. Require the BALL to be in our own third separately in zonalScreen.
 const threats=players.filter(p=>
  p.team!==team&&p.role!=='goalkeeper'&&
  (defendingHome?p.x< -PLAYER_SCREEN_HALF_ADVANCE_M:
    p.x>PLAYER_SCREEN_HALF_ADVANCE_M)&&
  Math.hypot(p.x-ball.x,p.y-ball.y)<=PLAYER_SCREEN_THREAT_RANGE_M);
 if(!threats.length)return null;
 let best=null,bestDist=Infinity;
 for(const p of threats){
  const d=Math.hypot(p.x-ball.x,p.y-ball.y);
  if(d<bestDist){bestDist=d;best=p;}
 }
 const incumbent=threats.find(p=>p.id===incumbentId);
 if(incumbent){
  const d=Math.hypot(incumbent.x-ball.x,incumbent.y-ball.y);
  if(d<=bestDist+PLAYER_SCREEN_SWITCH_ADVANTAGE_M)return incumbent;
 }
 return best;
}
function zonalScreen(players,team,ball,presserId,covererId,incumbent){
 const ownThird=team==='home'?'home-third':'away-third';
 if(ballSector(ball).third!==ownThird)return null;
 const opponent=advancedOppositionThreat(players,team,ball,incumbent?.opponentId);
 if(!opponent)return null;
 // A different defender from pressing / goal-side covering screens
 // the goal-facing space behind one actual opposing outfield player.
 const defenders=players.filter(p=>p.team===team&&p.role==='defender'&&
  p.id!==presserId&&p.id!==covererId);
 let best=null,bestScore=Infinity;
 const score=p=>Math.abs(p.baseY-opponent.y)+0.2*Math.abs(p.baseX-opponent.x);
 for(const p of defenders){
  const current=score(p);
  if(current<bestScore){bestScore=current;best=p;}
 }
 const incumbentMarker=defenders.find(p=>p.id===incumbent?.defenderId);
 if(incumbentMarker&&score(incumbentMarker)<=
   bestScore+PLAYER_SCREEN_SWITCH_ADVANTAGE_M)best=incumbentMarker;
 return best?Object.freeze({defenderId:best.id,opponentId:opponent.id}):null;
}
// Space occupation is not a possession, pass-receiving, or dribbling event.
// In the opponent's third, one free midfielder/forward per side searches two
// channels behind the ball. All scoring uses real opposing player positions.
// Pure spatial preference with no game authority or player steering.
export function scoreCooperativeSupportSlot(opponentClearanceM,teammateClearanceM,formationOffsetM){
 if(![opponentClearanceM,teammateClearanceM,formationOffsetM].every(
   n=>typeof n==='number'&&Number.isFinite(n)&&n>=0))
  throw new TypeError('Finite nonnegative support distances required');
 return opponentClearanceM-0.12*formationOffsetM+
  PLAYER_SUPPORT_TEAM_CLEARANCE_WEIGHT*Math.min(
   PLAYER_SUPPORT_TEAM_SPACING_M,teammateClearanceM)-
  PLAYER_SUPPORT_TEAM_CROWD_PENALTY*Math.max(
   0,PLAYER_SUPPORT_TEAM_SPACING_M-teammateClearanceM);
}
function supportSpace(players,team,ball,presserId,covererId,screen,incumbent){
 const territory=ballSector(ball).third;
 const otherThird=team==='home'?'away-third':'home-third';
 if(territory!==otherThird)return null;
 const eligible=players.filter(p=>p.team===team&&
  (p.role==='midfielder'||p.role==='forward')&&
  p.id!==presserId&&p.id!==covererId&&p.id!==screen?.defenderId);
 if(!eligible.length)return null;
 let chosen=null,nearest=Infinity;
 const formationDistance=p=>Math.hypot(p.baseX-ball.x,p.baseY-ball.y);
 for(const p of eligible){
  const d=formationDistance(p);
  if(d<nearest){chosen=p;nearest=d;}
 }
 const previous=eligible.find(p=>p.id===incumbent?.playerId);
 if(previous&&formationDistance(previous)<=
   nearest+PLAYER_SUPPORT_ASSIGNMENT_HYSTERESIS_M)chosen=previous;
 const x=clamp(ball.x+(team==='home'?-PLAYER_SUPPORT_DEPTH_M:PLAYER_SUPPORT_DEPTH_M),
  -PLAYER_PITCH.lengthM/2+PLAYER_RADIUS_M,
  PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M);
 const opposition=players.filter(p=>p.team!==team);
 const teammates=players.filter(p=>p.team===team&&p.id!==chosen.id);
 const options=[-1,1].map(sign=>{
  const y=clamp(ball.y+sign*PLAYER_SUPPORT_LANE_OFFSET_M,
    -PLAYER_PITCH.widthM/2+PLAYER_RADIUS_M,
    PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M);
  const clearanceM=Math.min(...opposition.map(p=>Math.hypot(p.x-x,p.y-y)));
  const teammateClearanceM=Math.min(...teammates.map(p=>Math.hypot(p.x-x,p.y-y)));
  // Score actual opponents and teammates using one testable policy;
  // these are positional intentions, not an intervention or contact event.
  const score=scoreCooperativeSupportSlot(
   clearanceM,teammateClearanceM,Math.abs(y-chosen.baseY));
  return {lane:sign<0?'negative-y':'positive-y',x,y,clearanceM,
   teammateClearanceM,score};
 });
 let best=options[0];
 if(options[1].score>best.score)best=options[1];
 const held=options.find(o=>o.lane===incumbent?.lane);
 if(previous===chosen&&held&&held.score>=
   best.score-PLAYER_SUPPORT_LANE_HYSTERESIS_M)best=held;
 return Object.freeze({
  playerId:chosen.id,lane:best.lane,
  target:Object.freeze({x:best.x,y:best.y}),
  clearanceM:best.clearanceM,
  teammateClearanceM:best.teammateClearanceM
 });
}
// Weak-side duty requires a REAL observed opponent in our own third.
// Preserves a defender in the far lane instead of overloading recovery.
function weakSideDefender(players,team,screen,presserId,covererId,incumbent){
 if(!screen)return null;
 const opponent=players.find(p=>p.id===screen.opponentId&&
  p.team!==team&&p.role!=='goalkeeper');
 if(!opponent)return null;
 const eligible=players.filter(p=>p.team===team&&p.role==='defender'&&
  p.id!==presserId&&p.id!==covererId&&p.id!==screen.defenderId);
 const gap=p=>Math.abs(p.baseY-opponent.y);
 let best=null,bestGap=-Infinity;
 for(const p of eligible)if(gap(p)>bestGap){best=p;bestGap=gap(p);}
 if(!best||bestGap<PLAYER_BALANCE_MIN_LANE_DISTANCE_M)return null;
 const held=eligible.find(p=>p.id===incumbent?.playerId);
 if(held&&gap(held)>=PLAYER_BALANCE_MIN_LANE_DISTANCE_M&&
  gap(held)>=bestGap-PLAYER_BALANCE_SWITCH_ADVANTAGE_M)best=held;
 return Object.freeze({playerId:best.id,opponentId:opponent.id});
}
// Position-only, collective defensive recovery: help the existing zonal
// screen by moving otherwise unassigned defenders/midfielders goal-side.
// It activates ONLY for a real opposing outfielder already observed by the
// zonal screen, never from ball territory alone or imagined possession.
function defensiveRecovery(players,team,screen,presserId,covererId,balancerId){
 if(!screen)return null;
 const playerIds=players.filter(p=>p.team===team&&
  (p.role==='defender'||p.role==='midfielder')&&
  p.id!==presserId&&p.id!==covererId&&p.id!==screen.defenderId&&
  p.id!==balancerId
 ).map(p=>p.id);
 if(!playerIds.length)return null;
 return Object.freeze({
  opponentId:screen.opponentId,playerIds:Object.freeze(playerIds)
 });
}
// Testable unassigned support target that deliberately preserves the
// existing goal-side shift / lane narrowing without affecting ball physics.
export function recoverySupportTarget(normalTarget,team,opponentPosition){
 if(team!=='home'&&team!=='away')throw new TypeError('Known team required');
 if(!normalTarget||!finite(normalTarget.x)||!finite(normalTarget.y)||
    !opponentPosition||!finite(opponentPosition.x)||!finite(opponentPosition.y))
  throw new TypeError('Finite recovery support target and opponent required');
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 return Object.freeze({
  x:clamp(normalTarget.x+(team==='home'?
    -PLAYER_RECOVERY_GOALSIDE_M:PLAYER_RECOVERY_GOALSIDE_M),-halfX,halfX),
  y:clamp(normalTarget.y+clamp(
   (opponentPosition.y-normalTarget.y)*PLAYER_RECOVERY_LANE_GAIN,
   -PLAYER_RECOVERY_MAX_LATERAL_M,PLAYER_RECOVERY_MAX_LATERAL_M),-halfY,halfY)
 });
}
// Threat progress is measured from the ACTUAL tracked opponent's XY, not
// possession or any invented match phase. The own-half admission is owned
// by zonalScreen; these pure helpers merely turn an observation into intent.
export function observedThreatProgress(team,opponentPosition){
 if(team!=='home'&&team!=='away')throw new TypeError('Known line-response team required');
 if(!opponentPosition||!finite(opponentPosition.x)||!finite(opponentPosition.y))
  throw new TypeError('Finite observed opponent XY required');
 const depth=team==='home'?-opponentPosition.x:opponentPosition.x;
 return clamp((depth-PLAYER_SCREEN_HALF_ADVANCE_M)/
   (PLAYER_PITCH.lengthM/2-PLAYER_SCREEN_HALF_ADVANCE_M),0,1);
}
function lineExtraDepth(role,progress){
 return (role==='defender'?PLAYER_LINE_DEFENDER_MAX_EXTRA_M:
   PLAYER_LINE_MIDFIELDER_MAX_EXTRA_M)*progress;
}
// Retain ME-PLAYER-08 recovery shift while distinguishing the two lines.
// Free defenders/midfielders share the same true opponent sample but respond
// with separate depth and lane gains; all movement remains bounded kinematic.
export function coordinatedLineTarget(normalTarget,team,role,opponentPosition){
 if(role!=='defender'&&role!=='midfielder')
  throw new TypeError('Only eligible recovery lines can coordinate');
 const base=recoverySupportTarget(normalTarget,team,opponentPosition);
 const progress=observedThreatProgress(team,opponentPosition);
 const direction=team==='home'?-1:1;
 const laneGain=role==='defender'?PLAYER_LINE_DEFENDER_LANE_GAIN:
   PLAYER_LINE_MIDFIELDER_LANE_GAIN;
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 return Object.freeze({
  x:clamp(base.x+direction*lineExtraDepth(role,progress),-halfX,halfX),
  y:clamp(base.y+clamp(
    (opponentPosition.y-base.y)*laneGain,
    -PLAYER_LINE_EXTRA_LANE_MAX_M,PLAYER_LINE_EXTRA_LANE_MAX_M),-halfY,halfY)
 });
}
// Limit the 60Hz CHANGE in each formation-relative tactical offset.
// After screen loss, only the old offset decays: no unobserved opponent
// identity or stale opposing XY is reused as a new tactical source.
export function advanceLineIntentOffset(previous,desired){
 if(!previous||!desired||
  ![previous.x,previous.y,desired.x,desired.y].every(finite))
  throw new TypeError('Finite line-intent offsets required');
 const dx=desired.x-previous.x,dy=desired.y-previous.y;
 const distance=Math.hypot(dx,dy);
 const maxDelta=PLAYER_LINE_INTENT_EASE_MPS*PLAYER_DT;
 if(distance<=maxDelta)return Object.freeze({
  x:Math.abs(desired.x)<=PLAYER_LINE_INTENT_SETTLED_EPS_M?0:desired.x,
  y:Math.abs(desired.y)<=PLAYER_LINE_INTENT_SETTLED_EPS_M?0:desired.y
 });
 const ratio=maxDelta/distance;
 return Object.freeze({x:previous.x+dx*ratio,y:previous.y+dy*ratio});
}
function lineTransitionSummary(players,offsets,recoveries,team){
 let engaging=0,releasing=0,maxOffsetM=0;
 const active=recoveries[team]?.playerIds||[];
 for(const p of players){
  if(p.team!==team||!(p.id in offsets))continue;
  const current=offsets[p.id],m=Math.hypot(current.x,current.y);
  if(m<=PLAYER_LINE_INTENT_SETTLED_EPS_M)continue;
  maxOffsetM=Math.max(maxOffsetM,m);
  if(active.includes(p.id))engaging++;
  else releasing++;
 }
 return Object.freeze({engaging,releasing,maxOffsetM});
}
// Snapshot only the line responsibilities selected from real screen evidence.
// These are target offsets, NOT measured player positions or possession.
function coordinatedLineResponse(players,team,recovery){
 if(!recovery)return null;
 const opponent=players.find(p=>p.id===recovery.opponentId&&
   p.team!==team&&p.role!=='goalkeeper');
 if(!opponent)return null;
 const progress=observedThreatProgress(team,opponent);
 const helpers=recovery.playerIds.map(id=>players.find(p=>p.id===id));
 return Object.freeze({
  opponentId:opponent.id,progress,
  defenders:helpers.filter(p=>p?.role==='defender').length,
  midfielders:helpers.filter(p=>p?.role==='midfielder').length,
  defenderExtraM:lineExtraDepth('defender',progress),
  midfielderExtraM:lineExtraDepth('midfielder',progress)
 });
}
// Pure, read-only positional intent; no physical contact or possession.
export function weakSideBalanceTarget(normalTarget,team,opponentPosition){
 if(team!=='home'&&team!=='away')throw new TypeError('Known balance team required');
 if(!normalTarget||!finite(normalTarget.x)||!finite(normalTarget.y)||
  !opponentPosition||!finite(opponentPosition.x)||!finite(opponentPosition.y))
  throw new TypeError('Finite weak-side target and opponent required');
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 const dy=normalTarget.y-opponentPosition.y;
 return Object.freeze({
  x:clamp(normalTarget.x+(team==='home'?-PLAYER_BALANCE_GOALSIDE_M:
    PLAYER_BALANCE_GOALSIDE_M),-halfX,halfX),
  y:clamp(normalTarget.y+(dy>=0?1:-1)*Math.min(
    PLAYER_BALANCE_MAX_LATERAL_M,Math.abs(dy)*PLAYER_BALANCE_LANE_GAIN),-halfY,halfY)
 });
}
function tacticalTarget(p,ball,isPressing,isCovering,screenOpponent,supportTarget,balanceOpponent,contestedBall=false){
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 // Dedicated keeper intent takes priority over generic shape shifting.
 if(p.role==='goalkeeper')return goalkeeperPosition(p.team,ball);
 if(isPressing){
  // Only M12's independently observed, simultaneous, real opposing
  // pressers can close on the actual ball; original default still holds
  // their opposite-side 1.8m screen. Physical 0.98m guard remains active.
  if(contestedBall)return {
   x:clamp(ball.x,-halfX,halfX),y:clamp(ball.y,-halfY,halfY)
  };
  return {x:clamp(ball.x+(p.team==='home'?-PLAYER_PRESS_OFFSET_M:PLAYER_PRESS_OFFSET_M),-halfX,halfX),
    y:clamp(ball.y,-halfY,halfY)};
 }
 if(isCovering){
  // Cover the goal-facing side, in a distinct channel from the ball presser.
  const goalside=p.team==='home'?-1:1;
  const laneSide=p.baseY<=ball.y?-1:1;
  return {
   x:clamp(ball.x+goalside*PLAYER_COVER_GOALSIDE_OFFSET_M,-halfX,halfX),
   y:clamp(ball.y+laneSide*PLAYER_COVER_LANE_OFFSET_M,-halfY,halfY)
  };
 }
 if(screenOpponent){
  // Intercept the *space* between an opponent and our goal, not their
  // collider. The lateral channel stays separate from direct cover intent.
  const goalside=p.team==='home'?-1:1;
  const laneSide=p.baseY<=screenOpponent.y?-1:1;
  return {
   x:clamp(screenOpponent.x+goalside*PLAYER_SCREEN_GOALSIDE_OFFSET_M,
     -halfX,halfX),
   y:clamp(screenOpponent.y+laneSide*PLAYER_SCREEN_CHANNEL_OFFSET_M,
     -halfY,halfY)
  };
 }
 if(supportTarget)return {...supportTarget};
 const factor=p.role==='goalkeeper'?0.045:p.role==='defender'?0.14:
   p.role==='midfielder'?0.24:0.32;
 const x=p.baseX+ball.x*factor;
 // Supporting players narrow their horizontal shape near the touchline,
 // while maintaining their distinct formation lanes and a lateral ball shift.
 const flank=Math.min(1,Math.abs(ball.y)/(PLAYER_PITCH.widthM/2));
 const ownThird=p.team==='home'?'home-third':'away-third';
 const defendingHere=ballSector(ball).third===ownThird;
 const narrowedOwnThird=defendingHere?(
   p.role==='defender'?PLAYER_OWN_THIRD_NARROW_DEFENDERS:
   p.role==='midfielder'?PLAYER_OWN_THIRD_NARROW_MIDFIELDERS:0):0;
 const y=p.baseY*(1-PLAYER_FLANK_NARROW_MAX*flank-narrowedOwnThird)+ball.y*factor;
 const normal={x:clamp(x,-halfX,halfX),y:clamp(y,-halfY,halfY)};
 if(balanceOpponent)return weakSideBalanceTarget(normal,p.team,balanceOpponent);
 return normal;
}
function ballSector(ball){
 // Ball territory ≠ possession: no collision or owner information is present.
 const third=PLAYER_PITCH.lengthM/6; // 17.5 m from halfway
 const lane=PLAYER_PITCH.widthM/6; // 11.33 m from centre
 return Object.freeze({
  third:ball.x< -third?'home-third':ball.x>third?'away-third':'middle-third',
  lane:ball.y< -lane?'negative-y':ball.y>lane?'positive-y':'central'
 });
}
// Soft line compactness: use ONLY actual teammate outfield XY samples.
// No fictional opponent, possession, or tactical phase. A bounded two-line
// correction is intentional, not a guaranteed spacing constraint: assigned
// pressers, coverers, screeners and balancers keep their higher priorities.
export function measureLineCohesion(players,team){
 if(team!=='home'&&team!=='away')throw new TypeError('Known cohesion team required');
 if(!Array.isArray(players))throw new TypeError('Line players array required');
 const defenders=[],midfielders=[];
 for(const p of players){
  if(p.team!==team||!(p.role==='defender'||p.role==='midfielder'))continue;
  if(!finite(p.x)||!finite(p.y))
   throw new TypeError('Finite teammate XY required');
  (p.role==='defender'?defenders:midfielders).push(p);
 }
 if(!defenders.length||!midfielders.length)return null;
 const mean=(line,axis)=>line.reduce((sum,p)=>sum+p[axis],0)/line.length;
 const defenseX=mean(defenders,'x'),midfieldX=mean(midfielders,'x');
 const defenseY=mean(defenders,'y'),midfieldY=mean(midfielders,'y');
 const direction=team==='home'?1:-1;
 const gapM=direction*(midfieldX-defenseX);
 const lateralDriftM=midfieldY-defenseY;
 const depthError=gapM>PLAYER_COHESION_MAX_GAP_M?
   gapM-PLAYER_COHESION_MAX_GAP_M:
   gapM<PLAYER_COHESION_MIN_GAP_M?gapM-PLAYER_COHESION_MIN_GAP_M:0;
 const lateralError=Math.sign(lateralDriftM)*Math.max(
  0,Math.abs(lateralDriftM)-PLAYER_COHESION_LATERAL_TOLERANCE_M);
 const defenderShift=Object.freeze({
  x:direction*clamp(depthError*PLAYER_COHESION_DEFENDER_DEPTH_GAIN,
   -PLAYER_COHESION_DEFENDER_MAX_X_M,PLAYER_COHESION_DEFENDER_MAX_X_M),
  y:clamp(lateralError*PLAYER_COHESION_DEFENDER_LATERAL_GAIN,
   -PLAYER_COHESION_DEFENDER_MAX_Y_M,PLAYER_COHESION_DEFENDER_MAX_Y_M)
 });
 const midfielderShift=Object.freeze({
  x:-direction*clamp(depthError*PLAYER_COHESION_MIDFIELDER_DEPTH_GAIN,
   -PLAYER_COHESION_MIDFIELDER_MAX_X_M,PLAYER_COHESION_MIDFIELDER_MAX_X_M),
  y:-clamp(lateralError*PLAYER_COHESION_MIDFIELDER_LATERAL_GAIN,
   -PLAYER_COHESION_MIDFIELDER_MAX_Y_M,PLAYER_COHESION_MIDFIELDER_MAX_Y_M)
 });
 return Object.freeze({gapM,lateralDriftM,defenders:defenders.length,
  midfielders:midfielders.length,defenderShift,midfielderShift});
}
// Pure XY target adjustment with explicit role and pitch-bound validation.
// Null evidence -> unchanged target: never fabricate missing line anchors.
export function lineCohesionTarget(normal,team,role,cohesion){
 if(team!=='home'&&team!=='away')throw new TypeError('Known cohesion team required');
 if(role!=='defender'&&role!=='midfielder')
  throw new TypeError('Only eligible line roles can receive cohesion');
 if(!normal||!finite(normal.x)||!finite(normal.y))
  throw new TypeError('Finite cohesion target required');
 const shift=cohesion==null?{x:0,y:0}:
  role==='defender'?cohesion.defenderShift:cohesion.midfielderShift;
 if(!shift||!finite(shift.x)||!finite(shift.y))
  throw new TypeError('Finite cohesion shift required');
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 return Object.freeze({x:clamp(normal.x+shift.x,-halfX,halfX),
  y:clamp(normal.y+shift.y,-halfY,halfY)});
}
// ME-PLAYER-13: evaluate ONLY live, same-team outfield XY from the same
// 60Hz snapshot. One deterministic nearest teammate is sufficient for a
// soft avoidance intention; the independent hard collision rejection stays.
// Select a *currently observed* same-team outfielder, not an inferred
// tactical opponent. Keep the incumbent only while it is STILL within the
// strict 5m clearance zone and no new candidate is at least 0.75m closer.
// Current XY is resampled every tick; no stored/predicted XY is involved.
export function selectTeammateClearanceNeighbor(player,players,incumbentId=null){
 if(!player||!['home','away'].includes(player.team)||player.role==='goalkeeper'||
   !['defender','midfielder','forward'].includes(player.role)||
   typeof player.id!=='string'||!player.id||!finite(player.x)||!finite(player.y))
  throw new TypeError('Valid outfield teammate-clearance player required');
 if(!Array.isArray(players))
  throw new TypeError('Teammate-clearance player array required');
 if(incumbentId!==null&&(typeof incumbentId!=='string'||!incumbentId))
  throw new TypeError('Valid incumbent teammate ID required');
 let best=null,bestDistance=Infinity,incumbent=null,incumbentDistance=Infinity;
 for(const p of players){
  if(p.team!==player.team||p.id===player.id||p.role==='goalkeeper')continue;
  if(typeof p.id!=='string'||!p.id||!finite(p.x)||!finite(p.y))
   throw new TypeError('Finite observed teammate XY required');
  const d=Math.hypot(player.x-p.x,player.y-p.y);
  if(d>=PLAYER_TEAMMATE_CLEARANCE_M)continue;
  if(d<bestDistance-1e-9||
    (Math.abs(d-bestDistance)<=1e-9&&(!best||p.id<best.id))){
   best=p;bestDistance=d;
  }
  if(p.id===incumbentId){incumbent=p;incumbentDistance=d;}
 }
 if(!best)return null;
 const held=incumbent&&incumbentDistance<=
  bestDistance+PLAYER_TEAMMATE_CLEARANCE_SWITCH_ADVANTAGE_M?
   incumbent:best;
 return Object.freeze({id:held.id,distanceM:held===incumbent?
  incumbentDistance:bestDistance});
}
// Existing ME-PLAYER-13 bounded nudge, now with optional hysteretic mate
// selection. Default null preserves the standalone deterministic tie rules.
export function teammateClearanceTarget(normal,player,players,incumbentId=null){
 if(!normal||!finite(normal.x)||!finite(normal.y))
  throw new TypeError('Finite teammate-clearance target required');
 const selection=selectTeammateClearanceNeighbor(player,players,incumbentId);
 if(!selection)return Object.freeze({x:normal.x,y:normal.y});
 const nearest=players.find(p=>p.id===selection.id&&p.team===player.team);
 const dist=selection.distanceM;
 const amount=Math.min(PLAYER_TEAMMATE_CLEARANCE_MAX_SHIFT_M,
   (PLAYER_TEAMMATE_CLEARANCE_M-dist)*PLAYER_TEAMMATE_CLEARANCE_GAIN);
 // A coincident pair uses opposed stable IDs and mirrored directions.
 const dx=dist>1e-9?(player.x-nearest.x)/dist:
   (player.id<nearest.id?-1:1)*(player.team==='home'?1:-1);
 const dy=dist>1e-9?(player.y-nearest.y)/dist:0;
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 return Object.freeze({
  x:clamp(normal.x+dx*amount,-halfX,halfX),
  y:clamp(normal.y+dy*amount,-halfY,halfY)
 });
}
// Short, non-authoritative constant-velocity forecast from CURRENT positions
// and velocities only. No proposed destination, possession or invented
// match event enters this calculation. Local <5m clearance remains dominant.
export function forecastTeammateCrossing(player,players){
 if(!player||!['home','away'].includes(player.team)||
  !['defender','midfielder','forward'].includes(player.role)||
  typeof player.id!=='string'||!player.id||
  ![player.x,player.y,player.vx,player.vy].every(finite))
  throw new TypeError('Finite moving outfield player required');
 if(!Array.isArray(players))
  throw new TypeError('Crossing players array required');
 let best=null,withinClearance=false;
 for(const mate of players){
  if(mate.team!==player.team||mate.id===player.id||mate.role==='goalkeeper')
   continue;
  if(typeof mate.id!=='string'||!mate.id||
    ![mate.x,mate.y,mate.vx,mate.vy].every(finite))
   throw new TypeError('Finite observed moving teammate required');
  const rx=player.x-mate.x,ry=player.y-mate.y;
  const distance=Math.hypot(rx,ry);
  if(distance<PLAYER_TEAMMATE_CLEARANCE_M){
   withinClearance=true;
   continue;
  }
  if(distance>PLAYER_CROSSING_MAX_NEIGHBOR_M)continue;
  // A real crossing must have two moving paths with a meaningful
  // intersection angle. Following/merging in parallel or passing head-on
  // belongs to the existing observed-distance clearance and collision guard.
  const ownSpeed=Math.hypot(player.vx,player.vy);
  const mateSpeed=Math.hypot(mate.vx,mate.vy);
  if(ownSpeed<PLAYER_CROSSING_MIN_REL_SPEED_MPS||
    mateSpeed<PLAYER_CROSSING_MIN_REL_SPEED_MPS)continue;
  const headingCos=(player.vx*mate.vx+player.vy*mate.vy)/
    (ownSpeed*mateSpeed);
  if(Math.abs(headingCos)>PLAYER_CROSSING_MAX_ABS_HEADING_COS)continue;
  const rvx=player.vx-mate.vx,rvy=player.vy-mate.vy;
  const relativeSpeedSq=rvx*rvx+rvy*rvy;
  if(relativeSpeedSq<PLAYER_CROSSING_MIN_REL_SPEED_MPS**2)continue;
  const closing=rx*rvx+ry*rvy;
  if(closing>=0)continue;
  const etaS=-closing/relativeSpeedSq;
  if(etaS<PLAYER_CROSSING_MIN_ETA_S||
    etaS>PLAYER_CROSSING_LOOKAHEAD_S)continue;
  const closestM=Math.hypot(rx+rvx*etaS,ry+rvy*etaS);
  if(closestM>=PLAYER_CROSSING_GUARD_M)continue;
  const candidate={id:mate.id,etaS,closestM};
  if(!best||etaS<best.etaS-1e-9||
    (Math.abs(etaS-best.etaS)<=1e-9&&
      (closestM<best.closestM-1e-9||
       (Math.abs(closestM-best.closestM)<=1e-9&&mate.id<best.id))))
   best=candidate;
 }
 return withinClearance||!best?null:Object.freeze(best);
}
// At most 0.9m *target* offset away from projected closest approach.
// Zero projected separation takes the perpendicular of REAL relative
// velocity: opposed between mirrored players, without randomness.
// No change to Rapier, physical step, or hard collision rejection.
export function teammateCrossingTarget(normal,player,players){
 if(!normal||!finite(normal.x)||!finite(normal.y))
  throw new TypeError('Finite crossing target required');
 const crossing=forecastTeammateCrossing(player,players);
 if(!crossing)return Object.freeze({x:normal.x,y:normal.y});
 const mate=players.find(p=>p.id===crossing.id&&p.team===player.team);
 const rvx=player.vx-mate.vx,rvy=player.vy-mate.vy;
 const px=player.x-mate.x+rvx*crossing.etaS;
 const py=player.y-mate.y+rvy*crossing.etaS;
 const r=Math.hypot(px,py);
 const speed=Math.hypot(rvx,rvy);
 // Mirror the fallback's handedness across the Home/Away X reflection.
 const side=player.team==='home'?1:-1;
 const dx=r>1e-9?px/r:side*-rvy/speed;
 const dy=r>1e-9?py/r:side*rvx/speed;
 const amount=PLAYER_CROSSING_MAX_SHIFT_M*
  (1-crossing.closestM/PLAYER_CROSSING_GUARD_M);
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 return Object.freeze({x:clamp(normal.x+dx*amount,-halfX,halfX),
  y:clamp(normal.y+dy*amount,-halfY,halfY)});
}
// Bounded changes in tactical *target offsets*, not a force or a player
// velocity update. A desired 0 gradually releases the OLD spatial offset
// after observed closing-velocity evidence vanishes; no teammate ID or
// previous velocity sample is reused as a source of a new correction.
export function advanceCrossingIntentOffset(previous,desired){
 if(!previous||!desired||
   ![previous.x,previous.y,desired.x,desired.y].every(finite))
  throw new TypeError('Finite crossing-intent offsets required');
 const length=Math.hypot(desired.x,desired.y);
 const cap=length>PLAYER_CROSSING_MAX_SHIFT_M?
   PLAYER_CROSSING_MAX_SHIFT_M/length:1;
 const dx=desired.x*cap-previous.x;
 const dy=desired.y*cap-previous.y;
 const d=Math.hypot(dx,dy);
 const maxStep=PLAYER_CROSSING_INTENT_EASE_MPS*PLAYER_DT;
 const fraction=d>maxStep?maxStep/d:1;
 const x=previous.x+dx*fraction,y=previous.y+dy*fraction;
 return Object.freeze({
  x:Math.abs(x)<=PLAYER_CROSSING_INTENT_SETTLED_EPS_M?0:x,
  y:Math.abs(y)<=PLAYER_CROSSING_INTENT_SETTLED_EPS_M?0:y
 });
}
function crossingTransitionSummary(players,offsets,activeIds,team){
 let engaging=0,releasing=0,maxOffsetM=0;
 for(const p of players){
  if(p.team!==team||!(p.id in offsets))continue;
  const v=offsets[p.id],m=Math.hypot(v.x,v.y);
  if(m<=PLAYER_CROSSING_INTENT_SETTLED_EPS_M)continue;
  maxOffsetM=Math.max(maxOffsetM,m);
  if(activeIds.has(p.id))engaging++;
  else releasing++;
 }
 return Object.freeze({engaging,releasing,maxOffsetM});
}
// Read-only measured proximity (not a hard distance promise). Count
// unordered outfield pairs once; goalkeeper / opponent collisions are
// handled by the pre-existing non-overlap controller, not this metric.
export function measureTeammateProximity(players,team){
 if(team!=='home'&&team!=='away')
  throw new TypeError('Known teammate-proximity team required');
 if(!Array.isArray(players))
  throw new TypeError('Teammate-proximity player array required');
 const mates=players.filter(p=>p.team===team&&p.role!=='goalkeeper');
 for(const p of mates)if(!finite(p.x)||!finite(p.y))
  throw new TypeError('Finite observed teammate XY required');
 let closePairs=0,minimumM=Infinity;
 for(let i=0;i<mates.length;i++)for(let j=i+1;j<mates.length;j++){
  const d=Math.hypot(mates[i].x-mates[j].x,mates[i].y-mates[j].y);
  minimumM=Math.min(minimumM,d);
  if(d<PLAYER_TEAMMATE_CLEARANCE_M)closePairs++;
 }
 return Object.freeze({closePairs,minimumM:minimumM===Infinity?null:minimumM});
}
// ME-PLAYER-17. The only stall signal is a REAL rejected 60Hz step
// (blockedBy) against the same currently observed teammate. An opponent,
// keeper, absent blocker or changed ID never counts toward confirmation.
export function advanceObservedStall(previous,blockerId){
 if(!previous||!Number.isInteger(previous.ticks)||
   previous.ticks<0||previous.ticks>PLAYER_STALL_CONFIRM_TICKS||
   (previous.blockerId!==null&&
    (typeof previous.blockerId!=='string'||!previous.blockerId)))
  throw new TypeError('Valid observed stall state required');
 if(blockerId!==null&&(typeof blockerId!=='string'||!blockerId))
  throw new TypeError('Valid observed teammate blocker ID required');
 if(blockerId===null)
  return Object.freeze({blockerId:null,ticks:0});
 return Object.freeze({blockerId,ticks:blockerId===previous.blockerId?
  Math.min(PLAYER_STALL_CONFIRM_TICKS,previous.ticks+1):1});
}
// Return a real-blocker-relative *waypoint* to request the ordinary
// kinematic controller approach around the obstruction. Null = release.
// Position is never set directly, no blocker XY is cached, and a stopped
// blocker does not become a fake moving or possession target.
export function observedTeammateDetourTarget(target,player,blocker,side=null){
 if(!target||![target.x,target.y].every(finite))
  throw new TypeError('Finite detour target required');
 if(!player||!['home','away'].includes(player.team)||
   !['defender','midfielder','forward'].includes(player.role)||
   typeof player.id!=='string'||!player.id||
   ![player.x,player.y].every(finite))
  throw new TypeError('Valid moving outfield detour player required');
 if(side!==null&&(side!==1&&side!==-1))
  throw new TypeError('Valid detour side required');
 if(blocker===null)return null;
 if(!blocker||blocker.team!==player.team||
   blocker.id===player.id||typeof blocker.id!=='string'||!blocker.id||
   ![blocker.x,blocker.y].every(finite))
  throw new TypeError('Valid observed same-team detour blocker required');
 const bx=blocker.x-player.x,by=blocker.y-player.y;
 const blockerDistance=Math.hypot(bx,by);
 if(blockerDistance>PLAYER_DETOUR_RELEASE_DISTANCE_M)return null;
 const tx=target.x-player.x,ty=target.y-player.y;
 const targetDistance=Math.hypot(tx,ty);
 if(targetDistance<PLAYER_MIN_SEPARATION_M)return null;
 const ux=tx/targetDistance,uy=ty/targetDistance;
 const along=bx*ux+by*uy;
 // Never orbit a teammate who is already behind the intended direction
 // or whose observed position is beyond the tactical target itself.
 if(along<=0||along>=targetDistance)return null;
 const orientation=(side??(player.id<blocker.id?1:-1))*
  (player.team==='home'?1:-1);
 const nx=-uy*orientation,ny=ux*orientation;
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 const waypoint={x:clamp(blocker.x-ux*PLAYER_DETOUR_WAYPOINT_BACK_M+
   nx*PLAYER_DETOUR_WAYPOINT_LATERAL_M,-halfX,halfX),
  y:clamp(blocker.y-uy*PLAYER_DETOUR_WAYPOINT_BACK_M+
   ny*PLAYER_DETOUR_WAYPOINT_LATERAL_M,-halfY,halfY)};
 // No meaningful way around a pitch boundary or no free displacement.
 if(Math.hypot(waypoint.x-player.x,waypoint.y-player.y)<1e-8)
  return null;
 return Object.freeze(waypoint);
}
// The waypoint has genuinely been reached only if the outfielder's
// CURRENT physical XY is within a small radius of the CURRENT detour
// waypoint, and the currently observed same-team blocker is still at
// least 1.25m away. Neither a previously proposed target nor a phantom
// teammate counts as successful navigation. This is not ball interaction.
export function reachedObservedDetourWaypoint(player,blocker,waypoint){
 if(!player||!['home','away'].includes(player.team)||
  !['defender','midfielder','forward'].includes(player.role)||
  typeof player.id!=='string'||!player.id||
  ![player.x,player.y].every(finite))
  throw new TypeError('Valid observed detour-completion outfielder required');
 if(!blocker||blocker.team!==player.team||blocker.id===player.id||
  typeof blocker.id!=='string'||!blocker.id||
  ![blocker.x,blocker.y].every(finite))
  throw new TypeError('Valid real teammate detour-completion blocker required');
 if(!waypoint||![waypoint.x,waypoint.y].every(finite))
  throw new TypeError('Finite observed detour-completion waypoint required');
 return Math.hypot(player.x-waypoint.x,player.y-waypoint.y)<=
   PLAYER_DETOUR_COMPLETION_RADIUS_M&&
  Math.hypot(player.x-blocker.x,player.y-blocker.y)>=
   PLAYER_DETOUR_COMPLETION_BLOCKER_GAP_M;
}
// Short, observed-XY safety check of only the REAL teammate who caused
// the hard blockedBy stall. The next 3m toward this tick's tactical goal
// is a geometric corridor, not a prediction of teammate motion or a
// guarantee about other players. No remembered positions are accepted.
export function measureObservedDetourRejoinCorridor(player,blocker,tacticalTarget){
 if(!player||!['home','away'].includes(player.team)||
  !['defender','midfielder','forward'].includes(player.role)||
  typeof player.id!=='string'||!player.id||
  ![player.x,player.y].every(finite))
  throw new TypeError('Valid observed detour-rejoin outfielder required');
 if(!blocker||blocker.team!==player.team||blocker.id===player.id||
  typeof blocker.id!=='string'||!blocker.id||
  ![blocker.x,blocker.y].every(finite))
  throw new TypeError('Valid observed same-team rejoin blocker required');
 if(!tacticalTarget||![tacticalTarget.x,tacticalTarget.y].every(finite))
  throw new TypeError('Finite observed rejoin tactical target required');
 const dx=tacticalTarget.x-player.x,dy=tacticalTarget.y-player.y;
 const distance=Math.hypot(dx,dy);
 const observedM=Math.min(PLAYER_DETOUR_REJOIN_LOOKAHEAD_M,distance);
 // Nearest point on a CURRENT finite segment from the actual outfielder
 // toward the currently requested tactical target, clamped to 0–3m.
 const ux=distance>1e-9?dx/distance:0;
 const uy=distance>1e-9?dy/distance:0;
 const along=observedM>1e-9?clamp(
  (blocker.x-player.x)*ux+(blocker.y-player.y)*uy,0,observedM):0;
 const closestX=player.x+ux*along,closestY=player.y+uy*along;
 const minimumGapM=Math.hypot(blocker.x-closestX,blocker.y-closestY);
 return Object.freeze({
  observedM,
  minimumGapM,
  safe:minimumGapM>=PLAYER_DETOUR_COMPLETION_BLOCKER_GAP_M
 });
}
// ME-PLAYER-23. Short, temporary direction cue after a REAL safely reached
// detour. Only the outfielder's current measured VX/VY and this tick's
// tactical destination are used, never a cached absolute waypoint, old
// teammate coordinates, or a scripted trajectory. Hard collision and
// 60Hz turning/acceleration remain authoritative.
export function observedVelocityRejoinTarget(player,tacticalTarget,remainingTicks){
 if(!player||!['home','away'].includes(player.team)||
  !['defender','midfielder','forward'].includes(player.role)||
  typeof player.id!=='string'||!player.id||
  ![player.x,player.y,player.vx,player.vy].every(finite))
  throw new TypeError('Valid current rejoin outfielder XY/velocity required');
 if(!tacticalTarget||![tacticalTarget.x,tacticalTarget.y].every(finite))
  throw new TypeError('Finite current rejoin tactical goal required');
 if(!Number.isInteger(remainingTicks)||remainingTicks<0||
  remainingTicks>PLAYER_REJOIN_HANDOFF_TICKS)
  throw new TypeError('Valid remaining rejoin handoff ticks required');
 const dx=tacticalTarget.x-player.x,dy=tacticalTarget.y-player.y;
 const dist=Math.hypot(dx,dy),speed=Math.hypot(player.vx,player.vy);
 const normal=Object.freeze({x:tacticalTarget.x,y:tacticalTarget.y});
 if(remainingTicks===0||dist<=PLAYER_REJOIN_HANDOFF_LOOKAHEAD_M||
   speed<PLAYER_REJOIN_HANDOFF_MIN_SPEED_MPS||dist<1e-8)
  return normal;
 const nx=dx/dist,ny=dy/dist,ux=player.vx/speed,uy=player.vy/speed;
 // A backwards or perpendicular observed heading cannot generate a
 // detour cue back toward the just-avoided body; use normal tactics.
 const dot=nx*ux+ny*uy;
 if(dot<=0)return normal;
 const mix=PLAYER_REJOIN_HANDOFF_MAX_BLEND*
  remainingTicks/PLAYER_REJOIN_HANDOFF_TICKS;
 const bx=nx*(1-mix)+ux*mix,by=ny*(1-mix)+uy*mix;
 const length=Math.hypot(bx,by);
 if(length<1e-8)return normal;
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 return Object.freeze({
  x:clamp(player.x+PLAYER_REJOIN_HANDOFF_LOOKAHEAD_M*bx/length,
   -halfX,halfX),
  y:clamp(player.y+PLAYER_REJOIN_HANDOFF_LOOKAHEAD_M*by/length,
   -halfY,halfY)
 });
}
// ME-PLAYER-24: evaluate the short CURRENT cue against all REAL player
// bodies, including both teams and goalkeepers. No projected trajectories.
export function measureObservedHandoffCorridor(player,bodies,cue){
 if(!player||!['home','away'].includes(player.team)||
  !['defender','midfielder','forward'].includes(player.role)||
  typeof player.id!=='string'||!player.id||
  ![player.x,player.y].every(finite))
  throw new TypeError('Valid current handoff outfielder required');
 if(!cue||![cue.x,cue.y].every(finite))
  throw new TypeError('Finite current handoff cue required');
 if(!Array.isArray(bodies)||!bodies.length)
  throw new TypeError('Actual observed handoff bodies required');
 const d=Math.hypot(cue.x-player.x,cue.y-player.y);
 const observedM=Math.min(PLAYER_REJOIN_HANDOFF_LOOKAHEAD_M,d);
 const ux=d>1e-9?(cue.x-player.x)/d:0;
 const uy=d>1e-9?(cue.y-player.y)/d:0;
 const ids=new Set();
 let selfObserved=false,nearestId=null,minimumGapM=null;
 for(const body of bodies){
  if(!body||!['home','away'].includes(body.team)||
   typeof body.id!=='string'||!body.id||ids.has(body.id)||
   ![body.x,body.y].every(finite))
   throw new TypeError('Unique finite actual player bodies required');
  ids.add(body.id);
  if(body.id===player.id){
   if(body.team!==player.team||
    Math.hypot(body.x-player.x,body.y-player.y)>1e-9)
    throw new TypeError('Handoff player must match observed body');
   selfObserved=true;
   continue;
  }
  const along=observedM>1e-9?clamp(
   (body.x-player.x)*ux+(body.y-player.y)*uy,0,observedM):0;
  const gap=Math.hypot(body.x-player.x-along*ux,
   body.y-player.y-along*uy);
  if(minimumGapM===null||gap<minimumGapM){
   minimumGapM=gap;nearestId=body.id;
  }
 }
 if(!selfObserved)throw new TypeError('Actual handoff player body missing');
 return Object.freeze({observedM,nearestId,minimumGapM,
  safe:minimumGapM===null||
   minimumGapM>=PLAYER_DETOUR_COMPLETION_BLOCKER_GAP_M});
}
// Choose one of two deterministic detour sides using current observed body
// clearance and field boundaries, then keep that side throughout one detour.
// The old ID-based side is the exact tie fallback and 3-arg helper default.
export function selectObservedDetourSide(target,player,blocker,players){
 if(!Array.isArray(players))
  throw new TypeError('Observed detour bodies array required');
 const preference=player?.id<blocker?.id?1:-1;
 const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 const candidates=[1,-1].map(side=>{
  const waypoint=observedTeammateDetourTarget(target,player,blocker,side);
  if(!waypoint)return null;
  let nearest=Infinity;
  for(const observed of players){
   if(observed.id===player.id)continue;
   if(![observed.x,observed.y].every(finite))
    throw new TypeError('Finite observed detour body XY required');
   const d=Math.hypot(waypoint.x-observed.x,waypoint.y-observed.y);
   nearest=Math.min(nearest,d);
  }
  const fieldSpace=Math.max(0,Math.min(halfX-Math.abs(waypoint.x),
   halfY-Math.abs(waypoint.y)));
  return {side,nearest,score:Math.min(nearest,2*fieldSpace)};
 });
 const a=candidates[0],b=candidates[1];
 if(!a&&!b)return null;
 const qualifying=candidates.filter(Boolean);
 const viable=qualifying.filter(c=>c.nearest>=PLAYER_MIN_SEPARATION_M);
 if(!viable.length)return null;
 const preferred=viable.find(c=>c.side===preference);
 const other=viable.find(c=>c.side!==preference);
 const winner=!preferred?other:other&&
  other.score>preferred.score+PLAYER_DETOUR_SIDE_CLEARANCE_ADVANTAGE_M?
  other:preferred;
 return winner.side;
}
// A released route cannot immediately re-arm on the same real blocker.
// No stale spatial data is retained; the ID only guards an observed re-try.
// New unrelated blockers can still be confirmed and handled independently.
export function advanceDetourRetryCooldown(previous,releasedBlockerId=null){
 if(!previous||!Number.isInteger(previous.remaining)||
  previous.remaining<0||previous.remaining>PLAYER_DETOUR_RETRY_COOLDOWN_TICKS||
  (previous.blockerId!==null&&
   (typeof previous.blockerId!=='string'||!previous.blockerId))||
  (previous.remaining===0&&previous.blockerId!==null)||
  (previous.remaining>0&&previous.blockerId===null))
  throw new TypeError('Valid detour retry state required');
 if(releasedBlockerId!==null&&
  (typeof releasedBlockerId!=='string'||!releasedBlockerId))
  throw new TypeError('Valid released blocker ID required');
 if(releasedBlockerId!==null)
  return Object.freeze({blockerId:releasedBlockerId,
   remaining:PLAYER_DETOUR_RETRY_COOLDOWN_TICKS});
 return previous.remaining>1?
  Object.freeze({blockerId:previous.blockerId,remaining:previous.remaining-1}):
  Object.freeze({blockerId:null,remaining:0});
}
// ME-PLAYER-20: calculate actual signed progress toward this tick's
// genuinely selected waypoint. A sideways or backward real displacement
// must not be misclassified as forward progress by its path length.
// Current waypoint is sampled only for this physical step; it is not
// cached as next tick's teammate prediction or a scripted player route.
export function measureObservedDetourAdvance(start,end,waypoint){
 if(!start||!end||!waypoint||
   ![start.x,start.y,end.x,end.y,waypoint.x,waypoint.y].every(finite))
  throw new TypeError('Finite observed detour positions and waypoint required');
 const before=Math.hypot(start.x-waypoint.x,start.y-waypoint.y);
 const after=Math.hypot(end.x-waypoint.x,end.y-waypoint.y);
 const signed=before-after;
 const movedM=Math.hypot(end.x-start.x,end.y-start.y);
 return Object.freeze({
  movedM,
  advanceM:Math.max(0,signed),
  awayM:Math.max(0,-signed)
 });
}
// ME-PLAYER-19/20: progress depends ONLY on actual physical XY displacement
// in the direction of the current waypoint, after the hard physics guard.
// after collision rejection, never on requested waypoint motion or guessed
// teammate velocity. A sufficiently moving player resets stagnation.
export function advanceObservedDetourProgress(previous,movedM){
 if(!previous||!Number.isInteger(previous.activeTicks)||
  !Number.isInteger(previous.stagnantTicks)||
  previous.activeTicks<0||previous.stagnantTicks<0||
  previous.stagnantTicks>previous.activeTicks||
  previous.activeTicks>PLAYER_DETOUR_MAX_ACTIVE_TICKS||
  !finite(movedM)||movedM<0)
  throw new TypeError('Valid observed detour progress and toward-waypoint advance required');
 return Object.freeze({
  activeTicks:Math.min(PLAYER_DETOUR_MAX_ACTIVE_TICKS,
   previous.activeTicks+1),
  stagnantTicks:movedM<PLAYER_DETOUR_PROGRESS_MIN_STEP_M?
   previous.stagnantTicks+1:0
 });
}
export function shouldAbortObservedDetour(progress){
 if(!progress||!Number.isInteger(progress.activeTicks)||
  !Number.isInteger(progress.stagnantTicks)||
  progress.activeTicks<0||
  progress.stagnantTicks<0||
  progress.stagnantTicks>progress.activeTicks)
  throw new TypeError('Valid observed detour progress required');
 return progress.stagnantTicks>=PLAYER_DETOUR_STAGNANT_ABORT_TICKS||
  progress.activeTicks>=PLAYER_DETOUR_MAX_ACTIVE_TICKS;
}
// ME-PLAYER-26: bounded, actual 60Hz body-position observations.
// There is no velocity extrapolation, waypoint caching or ball coupling.
// This observer stores only immutable historical X/Y/tick samples.
export function createObservedPlayerTrails(maxTicks=PLAYER_OBSERVED_PATH_WINDOW_TICKS){
 if(!Number.isInteger(maxTicks)||maxTicks<1||
    maxTicks>PLAYER_OBSERVED_PATH_WINDOW_TICKS)
  throw new RangeError('Bounded positive observed trail window required');
 let lastTick=null;
 const paths=new Map(INITIAL_PLAYERS.map(p=>[p.id,[]]));
 function record(sample){
  if(!sample||!Number.isInteger(sample.tick)||sample.tick<0||
     !Array.isArray(sample.players)||sample.players.length!==22)
   throw new TypeError('Exactly 22 current player samples with tick required');
  if(lastTick!==null&&sample.tick!==lastTick+1)
   throw new RangeError('Observed player ticks must be contiguous');
  const bodies=new Map();
  const maxX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
  const maxY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
  for(const p of sample.players){
   const original=INITIAL_PLAYERS.find(x=>x.id===p?.id);
   if(!original||p.team!==original.team||bodies.has(p.id)||
      !finite(p.x)||!finite(p.y)||
      Math.abs(p.x)>maxX+1e-8||Math.abs(p.y)>maxY+1e-8)
    throw new TypeError('Unique real player identities and finite pitch XY required');
   bodies.set(p.id,p);
  }
  if(bodies.size!==INITIAL_PLAYERS.length)
   throw new TypeError('Missing observed player body');
  // Commit only after every sample validates: malformed calls are atomic.
  for(const player of INITIAL_PLAYERS){
   const p=bodies.get(player.id),series=paths.get(player.id);
   series.push(Object.freeze({tick:sample.tick,x:p.x,y:p.y}));
   if(series.length>maxTicks+1)series.shift();
  }
  lastTick=sample.tick;
 }
 function snapshot(){
  return Object.freeze({
   tick:lastTick,maxTicks,
   paths:Object.freeze(INITIAL_PLAYERS.map(p=>Object.freeze({
    id:p.id,team:p.team,
    points:Object.freeze(paths.get(p.id).slice())
   })))
  });
 }
 return Object.freeze({record,snapshot,reset:()=>createObservedPlayerTrails(maxTicks)});
}
// ME-PLAYER-27: audit past PHYSICAL distance vs net displacement.
// No steering, future points, ball interaction or movement state mutation.
export function summarizeObservedTrailDistances(history,team){
 if(!history||!['home','away'].includes(team)||
   !Number.isInteger(history.maxTicks)||history.maxTicks<1||
   history.maxTicks>PLAYER_OBSERVED_PATH_WINDOW_TICKS||
   !(history.tick===null||(Number.isInteger(history.tick)&&history.tick>=0))||
   !Array.isArray(history.paths)||history.paths.length!==INITIAL_PLAYERS.length)
  throw new TypeError('Valid bounded observed path history required');
 let sampleCount=null,firstTick=null,travelM=0,netM=0;
 const maxX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const maxY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 for(let i=0;i<INITIAL_PLAYERS.length;i++){
  const path=history.paths[i],expected=INITIAL_PLAYERS[i];
  if(!path||path.id!==expected.id||path.team!==expected.team||
     !Array.isArray(path.points)||path.points.length>history.maxTicks+1)
   throw new TypeError('Canonical 22-body path identities and bounds required');
  const points=path.points;
  if(sampleCount===null)sampleCount=points.length;
  if(sampleCount!==points.length||
     (history.tick===null)!==(points.length===0))
   throw new TypeError('Synchronized physical path samples required');
  let measured=0;
  for(let j=0;j<points.length;j++){
   const p=points[j],previous=points[j-1];
   if(!p||!Number.isInteger(p.tick)||p.tick<0||
      !finite(p.x)||!finite(p.y)||
      Math.abs(p.x)>maxX+1e-8||Math.abs(p.y)>maxY+1e-8)
    throw new TypeError('Finite actual pitch XY and tick required');
   if(firstTick===null)firstTick=p.tick;
   if(p.tick!==firstTick+j||
      (j>0&&p.tick!==previous.tick+1))
    throw new RangeError('No stale, skipped or future physical samples');
   if(previous)measured+=Math.hypot(p.x-previous.x,p.y-previous.y);
  }
  if(points.length&&points.at(-1).tick!==history.tick)
   throw new RangeError('Historical path must end at current tick');
  if(expected.team!==team)continue;
  travelM+=measured;
  if(points.length>1){
   const start=points[0],end=points.at(-1);
   netM+=Math.hypot(end.x-start.x,end.y-start.y);
  }
 }
 return Object.freeze({
  observedTicks:Math.max(0,(sampleCount??0)-1),
  meanTravelM:travelM/11,
  meanDisplacementM:netM/11,
  meanExtraMotionM:Math.max(0,travelM-netM)/11
 });
}
// ME-PLAYER-28: isolated per-player inspection of canonical CURRENT body
// and measured PAST samples. Inspecting never steers or advances the world.
export function inspectObservedPlayer(snapshot,history,id){
 const expected=INITIAL_PLAYERS.find(p=>p.id===id);
 if(!expected||!snapshot||!Array.isArray(snapshot.players)||
    snapshot.players.length!==INITIAL_PLAYERS.length||
    !Number.isInteger(snapshot.tick)||snapshot.tick<0||
    !history||history.tick!==snapshot.tick)
  throw new TypeError('Real current player, tick, and synchronized history required');
 // Validate every recorded body before trusting any individual history.
 summarizeObservedTrailDistances(history,expected.team);
 const matches=snapshot.players.filter(p=>p?.id===id);
 if(matches.length!==1)throw new TypeError('Unique current player required');
 const player=matches[0];
 if(player.team!==expected.team||player.role!==expected.role||
    player.number!==expected.number||
    (player.blockedBy!=null&&
      (!INITIAL_PLAYERS.some(x=>x.id===player.blockedBy)||player.blockedBy===id)))
  throw new TypeError('Canonical player identity and observed blocker required');
 observedPlayerVelocityVector(player);
 const path=history.paths.find(p=>p.id===id);
 if(!path||path.team!==expected.team||!path.points.length||
    path.points.at(-1).tick!==snapshot.tick||
    Math.hypot(path.points.at(-1).x-player.x,
      path.points.at(-1).y-player.y)>1e-8)
  throw new TypeError('Player path must end at actual current XY');
 let travelM=0;
 for(let i=1;i<path.points.length;i++){
  travelM+=Math.hypot(path.points[i].x-path.points[i-1].x,
                       path.points[i].y-path.points[i-1].y);
 }
 const start=path.points[0],end=path.points.at(-1);
 return Object.freeze({
  id,team:expected.team,number:expected.number,role:expected.role,
  x:player.x,y:player.y,
  speedMps:Math.hypot(player.vx,player.vy),
  blockedBy:player.blockedBy??null,
  observedTicks:path.points.length-1,
  travelM,netM:Math.hypot(end.x-start.x,end.y-start.y)
 });
}
// ME-PLAYER-29: read-only assignment labels from the exact current 11v11
// snapshot, never extrapolated intentions or motion. No in-engine writes.
export function currentObservedPlayerAssignments(snapshot,id){
 const original=INITIAL_PLAYERS.find(p=>p.id===id);
 if(!original)throw new TypeError('Known canonical player ID required');
 const side=original.team,other=side==='home'?'away':'home';
 const ids=new Set(INITIAL_PLAYERS.filter(p=>p.team===side).map(p=>p.id));
 const opponentIds=new Set(INITIAL_PLAYERS.filter(p=>p.team===other).map(p=>p.id));
 const tables=['pressers','coverers','screens','supports','balances','recoveries'];
 if(tables.some(name=>!snapshot[name]||
     !Object.prototype.hasOwnProperty.call(snapshot[name],side)))
  throw new TypeError('Complete current tactical assignments required');
 const same=id=>id===null||ids.has(id);
 const against=id=>opponentIds.has(id);
 const press=snapshot.pressers[side],cover=snapshot.coverers[side];
 const screen=snapshot.screens[side],support=snapshot.supports[side];
 const balance=snapshot.balances[side],recovery=snapshot.recoveries[side];
 if(!same(press)||!same(cover))throw new TypeError('Observed team duties must have real teammate IDs');
 if(screen!==null&&(!screen||!ids.has(screen.defenderId)||
    !against(screen.opponentId)))throw new TypeError('Observed screen must name real sides');
 if(support!==null&&(!support||!ids.has(support.playerId)))
  throw new TypeError('Observed support must name real teammate');
 if(balance!==null&&(!balance||!ids.has(balance.playerId)||
    !against(balance.opponentId)))
  throw new TypeError('Observed balance must name real sides');
 if(recovery!==null&&(!recovery||!Array.isArray(recovery.playerIds)||
    !recovery.playerIds.every(x=>ids.has(x))||
    new Set(recovery.playerIds).size!==recovery.playerIds.length||
    !against(recovery.opponentId)))
  throw new TypeError('Observed recovery must name real distinct teammates and opponent');
 const assignments=[],opponents=[];
 if(press===id)assignments.push('Pressing');
 if(cover===id)assignments.push('Covering');
 if(screen?.defenderId===id){assignments.push('Zonal screen');opponents.push(screen.opponentId);}
 if(support?.playerId===id)assignments.push('Space support');
 if(balance?.playerId===id){assignments.push('Weak-side balance');opponents.push(balance.opponentId);}
 if(recovery?.playerIds.includes(id)){assignments.push('Defensive recovery');opponents.push(recovery.opponentId);}
 return Object.freeze({
  id,team:side,
  assignments:Object.freeze(assignments),
  observedOpponents:Object.freeze([...new Set(opponents)]),
  fallback:assignments.length?'':original.role==='goalkeeper'?
   'Goalkeeper role':'No explicit assignment'
 });
}
export function inspectObservedPlayerAssignments(snapshot,history,id){
 inspectObservedPlayer(snapshot,history,id);
 return currentObservedPlayerAssignments(snapshot,id);
}
// ME-PLAYER-30: bounded 60Hz evidence of ACTUAL assignment transitions.
// Records every canonical player, independently of whether a player is selected.
// The observer never controls or alters assignments, positions or physics.
export function createObservedAssignmentTimeline(maxTicks=PLAYER_OBSERVED_PATH_WINDOW_TICKS){
 if(!Number.isInteger(maxTicks)||maxTicks<1||
    maxTicks>PLAYER_OBSERVED_PATH_WINDOW_TICKS)
  throw new RangeError('Bounded positive observed assignment window required');
 const samples=[];
 function record(snapshot){
  if(!snapshot||!Number.isInteger(snapshot.tick)||snapshot.tick<0||
     !Array.isArray(snapshot.players)||snapshot.players.length!==INITIAL_PLAYERS.length)
   throw new TypeError('Exactly 22 canonical live player bodies and tick required');
  if(samples.length&&snapshot.tick!==samples.at(-1).tick+1)
   throw new RangeError('Assignments must be observed at contiguous 60Hz ticks');
  // Atomic validation: malformed current bodies or cross-team duties
  // cannot leave a partial player/tick record.
  for(let i=0;i<INITIAL_PLAYERS.length;i++){
   const p=snapshot.players[i],original=INITIAL_PLAYERS[i];
   if(!p||p.id!==original.id||p.team!==original.team||
      p.role!==original.role||p.number!==original.number)
    throw new TypeError('Canonical ordered physical bodies required');
   observedPlayerVelocityVector(p);
  }
  const assignments=Object.freeze(INITIAL_PLAYERS.map(p=>
   currentObservedPlayerAssignments(snapshot,p.id)));
  samples.push(Object.freeze({tick:snapshot.tick,assignments}));
  if(samples.length>maxTicks+1)samples.shift();
 }
 function snapshot(){
  return Object.freeze({
   tick:samples.length?samples.at(-1).tick:null,maxTicks,
   samples:Object.freeze(samples.slice())
  });
 }
 return Object.freeze({record,snapshot,reset:()=>createObservedAssignmentTimeline(maxTicks)});
}
export function summarizeObservedAssignmentTransitions(timeline,id){
 const expected=INITIAL_PLAYERS.find(p=>p.id===id);
 if(!expected||!timeline||
    !Number.isInteger(timeline.maxTicks)||timeline.maxTicks<1||
    timeline.maxTicks>PLAYER_OBSERVED_PATH_WINDOW_TICKS||
    !Array.isArray(timeline.samples)||
    timeline.samples.length>timeline.maxTicks+1||
    !(timeline.tick===null||
      (Number.isInteger(timeline.tick)&&timeline.tick>=0)))
  throw new TypeError('Valid bounded canonical assignment timeline required');
 const samples=timeline.samples;
 if((timeline.tick===null)!==(samples.length===0))
  throw new TypeError('Synchronized observed assignment ticks required');
 let previous=null,changes=0,lastChange=null;
 const allowed=new Set(['Pressing','Covering','Zonal screen','Space support',
  'Weak-side balance','Defensive recovery']);
 for(let i=0;i<samples.length;i++){
  const sample=samples[i];
  if(!sample||!Number.isInteger(sample.tick)||sample.tick<0||
     sample.tick!==timeline.tick-(samples.length-1-i)||
     !Array.isArray(sample.assignments)||
     sample.assignments.length!==INITIAL_PLAYERS.length)
   throw new TypeError('Contiguous complete real 22-player assignment samples required');
  const seen=new Set();
  for(let j=0;j<INITIAL_PLAYERS.length;j++){
   const a=sample.assignments[j],original=INITIAL_PLAYERS[j];
   if(!a||a.id!==original.id||a.team!==original.team||
      !Array.isArray(a.assignments)||!Array.isArray(a.observedOpponents)||
      typeof a.fallback!=='string'||
      !a.assignments.every(label=>allowed.has(label))||
      new Set(a.assignments).size!==a.assignments.length||
      !a.observedOpponents.every(opp=>INITIAL_PLAYERS.some(p=>
        p.id===opp&&p.team!==original.team))||
      new Set(a.observedOpponents).size!==a.observedOpponents.length||
      seen.has(a.id))
    throw new TypeError('Canonical, unique observed duties and opponent IDs required');
   seen.add(a.id);
  }
  const current=sample.assignments[INITIAL_PLAYERS.indexOf(expected)];
  if(previous){
   const oldKey=JSON.stringify([previous.assignments,previous.observedOpponents]);
   const newKey=JSON.stringify([current.assignments,current.observedOpponents]);
   if(oldKey!==newKey){
    changes++;
    lastChange=Object.freeze({
     tick:sample.tick,
     from:Object.freeze(previous.assignments.slice()),
     to:Object.freeze(current.assignments.slice()),
     fromOpponents:Object.freeze(previous.observedOpponents.slice()),
     toOpponents:Object.freeze(current.observedOpponents.slice())
    });
   }
  }
  previous=current;
 }
 return Object.freeze({
  id,team:expected.team,
  observedTicks:Math.max(0,samples.length-1),
  changes,lastChange
 });
}
// ME-PLAYER-31: strictly elapsed 60Hz intervals from real observed duties.
// The first/oldest sample is a baseline; multiple simultaneous assignments
// each accrue their own interval, without double-counting elapsed seconds.
export function summarizeObservedDutyOccupancy(timeline,id){
 const verified=summarizeObservedAssignmentTransitions(timeline,id);
 const index=INITIAL_PLAYERS.findIndex(p=>p.id===id);
 const labels=['Pressing','Covering','Zonal screen','Space support',
  'Weak-side balance','Defensive recovery'];
 const counts=new Map(labels.map(label=>[label,0]));
 let assignedTicks=0,unassignedTicks=0;
 const entries=timeline.samples;
 for(let i=1;i<entries.length;i++){
  const active=entries[i].assignments[index].assignments;
  if(active.length===0)unassignedTicks++;
  else{
   assignedTicks++;
   for(const label of active)counts.set(label,counts.get(label)+1);
  }
 }
 let currentStreakTicks=0;
 if(entries.length>1){
  const key=a=>JSON.stringify([a.assignments,a.observedOpponents]);
  const recent=key(entries.at(-1).assignments[index]);
  for(let i=entries.length-1;i>=1;i--){
   if(key(entries[i].assignments[index])!==recent)break;
   currentStreakTicks++;
  }
 }
 if(assignedTicks+unassignedTicks!==verified.observedTicks)
  throw new RangeError('Observed 60Hz duty intervals must cover real elapsed ticks');
 return Object.freeze({
  id,team:verified.team,observedTicks:verified.observedTicks,
  assignedTicks,unassignedTicks,currentStreakTicks,
  duties:Object.freeze(labels.filter(label=>counts.get(label)>0)
   .map(label=>Object.freeze({label,ticks:counts.get(label),
    seconds:counts.get(label)*PLAYER_DT})))
 });
}
// ME-PLAYER-32: actual physical distance travelled WHILE each real
// assignment was present; no assertion that a duty CAUSED any motion.
// The measured (previous,current] XY segment belongs to the assignment
// actually recorded at its current tick. Overlapping real duties each
// receive that segment without double-counting total travelled distance.
export function summarizeObservedDutyTravel(timeline,history,id){
 const occupancy=summarizeObservedDutyOccupancy(timeline,id);
 const physical=summarizeObservedTrailDistances(history,occupancy.team);
 const index=INITIAL_PLAYERS.findIndex(p=>p.id===id);
 if(history.tick!==timeline.tick||
    history.maxTicks!==timeline.maxTicks||
    physical.observedTicks!==occupancy.observedTicks||
    history.paths[index]?.id!==id||
    history.paths[index].team!==occupancy.team||
    history.paths[index].points.length!==timeline.samples.length)
  throw new TypeError('Identical bounded real 60Hz duty and XY windows required');
 const points=history.paths[index].points;
 const samples=timeline.samples;
 const meters=new Map(['Pressing','Covering','Zonal screen','Space support',
  'Weak-side balance','Defensive recovery'].map(label=>[label,0]));
 let totalM=0,assignedM=0,unassignedM=0;
 for(let i=0;i<samples.length;i++){
  if(points[i].tick!==samples[i].tick)
   throw new TypeError('Duty and physical XY samples must share every real tick');
  if(!i)continue;
  const d=Math.hypot(points[i].x-points[i-1].x,
                     points[i].y-points[i-1].y);
  totalM+=d;
  const active=samples[i].assignments[index].assignments;
  if(!active.length)unassignedM+=d;
  else{
   assignedM+=d;
   for(const label of active)meters.set(label,meters.get(label)+d);
  }
 }
 const tolerance=1e-8;
 if(Math.abs(assignedM+unassignedM-totalM)>tolerance||
    !Number.isFinite(totalM))
  throw new RangeError('Real interval distance must reconcile without duplication');
 const duties=Object.freeze(occupancy.duties.map(d=>Object.freeze({
  label:d.label,ticks:d.ticks,meters:meters.get(d.label)
 })));
 return Object.freeze({
  id,team:occupancy.team,observedTicks:occupancy.observedTicks,
  totalM,assignedM,unassignedM,duties
 });
}
// ME-PLAYER-33: observed directional COMPONENTS, not additional path
// metres, tactical intent or motion commands. Home attacks +X; Away -X.
// Each real (previous,current] XY segment is assigned to labels at its
// ending tick. Orthogonal components do not sum to Euclidean path metres.
export function summarizeObservedDutyDirections(timeline,history,id){
 const verified=summarizeObservedDutyTravel(timeline,history,id);
 const index=INITIAL_PLAYERS.findIndex(p=>p.id===id);
 const points=history.paths[index].points;
 const samples=timeline.samples;
 const blank=()=>({forwardM:0,backwardM:0,lateralM:0});
 const total=blank(),assigned=blank(),unassigned=blank();
 const perDuty=new Map(verified.duties.map(d=>[d.label,blank()]));
 const direction=verified.team==='home'?1:-1;
 const add=(bucket,components)=>{
  bucket.forwardM+=components.forwardM;
  bucket.backwardM+=components.backwardM;
  bucket.lateralM+=components.lateralM;
 };
 for(let i=1;i<points.length;i++){
  const attackingDx=(points[i].x-points[i-1].x)*direction;
  const components={
   forwardM:Math.max(0,attackingDx),
   backwardM:Math.max(0,-attackingDx),
   lateralM:Math.abs(points[i].y-points[i-1].y)
  };
  add(total,components);
  const duties=samples[i].assignments[index].assignments;
  if(!duties.length)add(unassigned,components);
  else{
   add(assigned,components);
   for(const duty of duties)add(perDuty.get(duty),components);
  }
 }
 for(const name of ['forwardM','backwardM','lateralM']){
  if(!Number.isFinite(total[name])||
     Math.abs(assigned[name]+unassigned[name]-total[name])>1e-8)
   throw new RangeError('Observed component totals must match real segments');
 }
 const freeze=x=>Object.freeze({...x});
 return Object.freeze({
  id,team:verified.team,observedTicks:verified.observedTicks,
  total:freeze(total),assigned:freeze(assigned),
  unassigned:freeze(unassigned),
  duties:Object.freeze(verified.duties.map(d=>Object.freeze({
   label:d.label,ticks:d.ticks,...perDuty.get(d.label)
  })))
 });
}
// ME-PLAYER-34: observed per-tick XY segment speed, not instantaneous
// velocity, sprint effort, physical workload or tactical effectiveness.
// Each real interval is correlated only to the duties recorded at its end.
// Multiple actual labels may share an interval, never the overall time.
export function summarizeObservedDutyPace(timeline,history,id){
 const physical=summarizeObservedDutyTravel(timeline,history,id);
 const index=INITIAL_PLAYERS.findIndex(p=>p.id===id);
 const points=history.paths[index].points,samples=timeline.samples;
 const blank=()=>({ticks:0,movingTicks:0,meters:0,peakMps:0});
 const total=blank(),assigned=blank(),unassigned=blank();
 const perDuty=new Map(physical.duties.map(d=>[d.label,blank()]));
 const add=(bucket,meters,speed)=>{
  bucket.ticks++;
  bucket.meters+=meters;
  if(speed>=PLAYER_OBSERVED_MOTION_THRESHOLD_MPS)bucket.movingTicks++;
  bucket.peakMps=Math.max(bucket.peakMps,speed);
 };
 for(let i=1;i<points.length;i++){
  const meters=Math.hypot(points[i].x-points[i-1].x,
   points[i].y-points[i-1].y);
  const speed=meters/PLAYER_DT;
  if(!Number.isFinite(speed))
   throw new RangeError('Finite actual 60Hz physical step speed required');
  add(total,meters,speed);
  const active=samples[i].assignments[index].assignments;
  if(active.length){
   add(assigned,meters,speed);
   for(const label of active)add(perDuty.get(label),meters,speed);
  }else add(unassigned,meters,speed);
 }
 if(total.ticks!==physical.observedTicks||
    assigned.ticks+unassigned.ticks!==total.ticks||
    assigned.movingTicks+unassigned.movingTicks!==total.movingTicks||
    Math.abs(total.meters-physical.totalM)>1e-8||
    Math.abs(assigned.meters-physical.assignedM)>1e-8||
    Math.abs(unassigned.meters-physical.unassignedM)>1e-8)
  throw new RangeError('Measured motion must reconcile with real duty travel');
 const freeze=b=>Object.freeze({
  ticks:b.ticks,movingTicks:b.movingTicks,
  meanMps:b.ticks?b.meters/(b.ticks*PLAYER_DT):0,
  peakMps:b.peakMps
 });
 return Object.freeze({
  id,team:physical.team,observedTicks:physical.observedTicks,
  total:freeze(total),assigned:freeze(assigned),unassigned:freeze(unassigned),
  duties:Object.freeze(physical.duties.map(d=>{
   const pace=perDuty.get(d.label);
   if(pace.ticks!==d.ticks||Math.abs(pace.meters-d.meters)>1e-8)
    throw new RangeError('Per-duty interval pace must match recorded distance');
   return Object.freeze({label:d.label,...freeze(pace)});
  }))
 });
}
export function observedPlayerVelocityVector(p,allowedMaxX=null){
 if(!p||!['home','away'].includes(p.team)||
  !finite(p.x)||!finite(p.y)||!finite(p.vx)||!finite(p.vy))
  throw new TypeError('Finite current player XY/VX/VY required');
 const ordinary=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
 const maxX=allowedMaxX??ordinary;
 const maxY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
 if(!finite(maxX)||maxX<ordinary-1e-8||maxX>PLAYER_PITCH.lengthM/2+1e-8||
    Math.abs(p.x)>maxX+1e-8||Math.abs(p.y)>maxY+1e-8)
  throw new RangeError('Player outside pitch');
 const speedMps=Math.hypot(p.vx,p.vy);
 if(speedMps<PLAYER_OBSERVED_MOTION_THRESHOLD_MPS)return null;
 const toX=clamp(p.x+p.vx*PLAYER_OBSERVED_VECTOR_SECONDS,-maxX,maxX);
 const toY=clamp(p.y+p.vy*PLAYER_OBSERVED_VECTOR_SECONDS,-maxY,maxY);
 if(Math.hypot(toX-p.x,toY-p.y)<1e-8)return null;
 return Object.freeze({x:p.x,y:p.y,toX,toY,speedMps});
}
export function summarizeObservedPlayerMotion(players,team,goalMouthLimits=null){
 if(!Array.isArray(players)||!['home','away'].includes(team))
  throw new TypeError('Valid observed team required');
 const side=players.filter(p=>p?.team===team);
 if(side.length!==11||new Set(side.map(p=>p.id)).size!==11)
  throw new TypeError('Exactly eleven distinct physical team bodies required');
 let moving=0,blocked=0,total=0;
 for(const p of side){
  if(typeof p.id!=='string'||!p.id.startsWith(team+'-')||
   (p.blockedBy!=null&&typeof p.blockedBy!=='string'))
   throw new TypeError('Valid player ID and blocker required');
  observedPlayerVelocityVector(p,goalMouthLimits?.get(p.id)??null);
  const speed=Math.hypot(p.vx,p.vy);
  if(speed>=PLAYER_OBSERVED_MOTION_THRESHOLD_MPS)moving++;
  if(p.blockedBy!=null)blocked++;
  total+=speed;
 }
 return Object.freeze({moving,stopped:11-moving,blocked,meanSpeedMps:total/11});
}
function teamShape(players,team,presserId){
 const supporters=players.filter(p=>p.team===team&&p.role!=='goalkeeper'&&p.id!==presserId);
 const xs=supporters.map(p=>p.x),ys=supporters.map(p=>p.y);
 const mean=role=>{
  const line=players.filter(p=>p.team===team&&p.role===role&&p.id!==presserId);
  return line.length?line.reduce((sum,p)=>sum+p.x,0)/line.length:null;
 };
 return Object.freeze({
  supporters:supporters.length,
  widthM:Math.max(...ys)-Math.min(...ys),
  depthM:Math.max(...xs)-Math.min(...xs),
  defenderLineX:mean('defender'),
  midfieldLineX:mean('midfielder'),
  forwardLineX:mean('forward')
 });
}
export function createPlayerMovement(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options)||
    Reflect.ownKeys(options).some(k=>k!=='researchRunningScenario'&&k!=='researchRunningSide'&&k!=='researchShotAttacker'&&
     k!=='researchShotBall'&&k!=='researchShotBlockedLane'&&
     k!=='researchShotWideCross'&&
     k!=='researchGoalkeeperSaveSide'&&k!=='researchGoalkeeperSaveBall'&&
     k!=='researchDefensiveSide'&&k!=='researchDefensiveKind'&&
     k!=='researchDefensiveBall'&&
     k!=='researchBasicRestartSource'&&
     k!=='researchBasicRestartAttackSide'&&
     k!=='researchBasicRestartBall'&&
     k!=='researchB06bHalftimeTick'&&
     k!=='researchB06bOpeningKickoffEnabled'&&
     k!=='researchB06bGoalRestartEnabled'&&
     k!=='researchB06bNativeShotSide'&&
     k!=='researchSmallSidedSituation'&&k!=='researchSmallSidedSide'&&
     k!=='researchSmallSidedVariantIndex'&&k!=='researchCollectiveApproaches'&&k!=='researchShoulderStart'&&k!=='researchInterceptionStart'&&k!=='researchBlockStart'&&k!=='researchMovingGroundReceiver'&&k!=='researchTapInStart'&&k!=='researchFirstTimeShot'&&
     k!=='researchNativeFundamentals'&&k!=='researchCarryRunwayStart'&&
     k!=='researchNativeFixedCarry'&&k!=='researchHistoricalCarryMotion'&&
     k!=='researchNativeSoleBrakeTrial'&&
     k!=='researchSoloSprintPursuitLeadM'&&
     k!=='researchSoloCarryLockedPhase'&&
     k!=='researchSoloCarryPlayerAttributes'&&
      k!=='researchSmallSidedBodyFeedback'&&
     k!=='researchControlReceiver'&&k!=='researchControlBall'&&
     k!=='researchControlOpponentFirst'&&
     k!=='researchControlCloseDefender'&&
     k!=='researchControlSpaceDefender'&&
      k!=='researchControlContestDefender'&&
      k!=='researchControlChallengerReach'&&
     k!=='researchControlSide'&&
     k!=='researchCarrySide'&&k!=='researchCarryBall'&&
     k!=='researchBodyEncounter'&&
     k!=='researchOpposingPressConvergence'&&
     k!=='researchUnstagedNativeBodyFeedback'&&
     k!=='researchShoeBodyHandoff'&&
     k!=='researchSecondaryPressSupport')||
    ((Object.hasOwn(options,'researchRunningScenario')||Object.hasOwn(options,'researchRunningSide'))&&
      (Reflect.ownKeys(options).length!==2||options.researchRunningScenario===undefined||options.researchRunningSide===undefined))||
    ((options.researchShotAttacker??null)===null&&
     options.researchRunningScenario===undefined&&
     options.researchControlReceiver===undefined&&
     options.researchCarrySide===undefined&&
     options.researchGoalkeeperSaveSide===undefined&&
     options.researchDefensiveSide===undefined&&
     options.researchBasicRestartSource===undefined&&
     options.researchB06bHalftimeTick===undefined&&
     options.researchSmallSidedSituation===undefined&&
     options.researchBodyEncounter!==true&&
     options.researchOpposingPressConvergence!==true&&
     options.researchUnstagedNativeBodyFeedback!==true&&
     options.researchShoeBodyHandoff!==true&&
     options.researchSecondaryPressSupport!==true&&
     Reflect.ownKeys(options).length>0)||
    (options.researchBodyEncounter!==undefined&&(
     options.researchBodyEncounter!==true||
     Reflect.ownKeys(options).length!==1))||
    (options.researchOpposingPressConvergence!==undefined&&(
     options.researchOpposingPressConvergence!==true||
     (options.researchUnstagedNativeBodyFeedback===true?
      Reflect.ownKeys(options).length!==
       (options.researchShoeBodyHandoff===true?3:2)+
       (options.researchSecondaryPressSupport===true?1:0):
      Reflect.ownKeys(options).length!==
       (options.researchSecondaryPressSupport===true?2:1))))||
    (options.researchUnstagedNativeBodyFeedback!==undefined&&(
     options.researchUnstagedNativeBodyFeedback!==true||
     options.researchOpposingPressConvergence!==true||
     Reflect.ownKeys(options).length!==
      (options.researchShoeBodyHandoff===true?3:2)+
       (options.researchSecondaryPressSupport===true?1:0)))||
    (options.researchShoeBodyHandoff!==undefined&&(
     options.researchShoeBodyHandoff!==true||
     options.researchOpposingPressConvergence!==true||
     options.researchUnstagedNativeBodyFeedback!==true||
     Reflect.ownKeys(options).length!==
      (options.researchSecondaryPressSupport===true?4:3)))||
    (options.researchSecondaryPressSupport!==undefined&&(
     options.researchSecondaryPressSupport!==true||
     options.researchOpposingPressConvergence!==true||
     (options.researchUnstagedNativeBodyFeedback===true&&
      options.researchShoeBodyHandoff!==true)))||
    (options.researchCarrySide!==undefined&&(
     !['home','away'].includes(options.researchCarrySide)||
     !Object.hasOwn(options,'researchCarryBall')||
     options.researchShotAttacker!==undefined||
     options.researchShotBall!==undefined||
     options.researchShotBlockedLane!==undefined||
     options.researchShotWideCross!==undefined||
     options.researchGoalkeeperSaveSide!==undefined||
     options.researchDefensiveSide!==undefined||
     options.researchControlReceiver!==undefined||
     options.researchControlBall!==undefined))||
    (options.researchControlOpponentFirst!==undefined&&(
     options.researchControlOpponentFirst!==true||
     options.researchControlReceiver!==true))||
    (options.researchControlSpaceDefender!==undefined&&(
     options.researchControlSpaceDefender!==true||
     options.researchControlReceiver!==true||
     options.researchControlCloseDefender!==undefined||
     options.researchControlContestDefender!==undefined||
     options.researchControlOpponentFirst!==undefined))||
    (options.researchControlChallengerReach!==undefined&&(
     options.researchControlChallengerReach!==true||
     options.researchControlContestDefender!==true||
     options.researchControlReceiver!==true||
     options.researchControlSpaceDefender!==undefined||
     options.researchControlCloseDefender!==undefined||
     options.researchControlOpponentFirst!==undefined))||
    (options.researchControlContestDefender!==undefined&&(
     options.researchControlContestDefender!==true||
     options.researchControlReceiver!==true||
     options.researchControlSpaceDefender!==undefined||
     options.researchControlCloseDefender!==undefined||
     options.researchControlOpponentFirst!==undefined))||
    (options.researchControlCloseDefender!==undefined&&(
     options.researchControlCloseDefender!==true||
     options.researchControlContestDefender!==undefined||
     options.researchControlReceiver!==true||
     options.researchControlOpponentFirst!==undefined))||
    (options.researchControlSide!==undefined&&(
     !['home','away'].includes(options.researchControlSide)||
     options.researchControlReceiver!==true||
     (options.researchControlSide==='away'&&
      options.researchControlOpponentFirst!==undefined)))||
    (options.researchControlReceiver!==undefined&&(
     options.researchControlReceiver!==true||
     !Object.hasOwn(options,'researchControlBall')||
     options.researchShotAttacker!==undefined||
     options.researchShotBall!==undefined||
     options.researchShotBlockedLane!==undefined||
     options.researchShotWideCross!==undefined||
     options.researchGoalkeeperSaveSide!==undefined||
     options.researchDefensiveSide!==undefined||
     options.researchCarrySide!==undefined||
     options.researchCarryBall!==undefined))||
    (options.researchShotAttacker!==undefined&&
     !['home','away'].includes(options.researchShotAttacker))||
    (options.researchShotAttacker!==undefined&&!Object.hasOwn(options,'researchShotBall'))||
    (options.researchShotBlockedLane!==undefined&&
     (options.researchShotBlockedLane!==true||
      options.researchShotWideCross!==undefined||
      !['home','away'].includes(options.researchShotAttacker)))||
    (options.researchB06bHalftimeTick!==undefined&&(
      !Number.isSafeInteger(options.researchB06bHalftimeTick)||
      options.researchB06bHalftimeTick<120||
      options.researchB06bHalftimeTick>162000||
      Reflect.ownKeys(options).length!==
       (options.researchB06bOpeningKickoffEnabled===true?2:1)+
       (options.researchB06bGoalRestartEnabled===true?1:0)+
       (options.researchB06bNativeShotSide!==undefined?3:0)))||
    (options.researchB06bOpeningKickoffEnabled!==undefined&&
      (options.researchB06bOpeningKickoffEnabled!==true||
       options.researchB06bHalftimeTick===undefined))||
    (options.researchB06bGoalRestartEnabled!==undefined&&
      (options.researchB06bGoalRestartEnabled!==true||
       options.researchB06bHalftimeTick===undefined||
       options.researchB06bOpeningKickoffEnabled===true))||
    (options.researchB06bNativeShotSide!==undefined&&(
      !['home','away'].includes(options.researchB06bNativeShotSide)||
      options.researchB06bGoalRestartEnabled!==true||
      options.researchB06bHalftimeTick===undefined||
      options.researchB06bHalftimeTick===162000||
      options.researchB06bOpeningKickoffEnabled!==undefined||
      options.researchShotAttacker!==options.researchB06bNativeShotSide||
      !Object.hasOwn(options,'researchShotBall')||
      options.researchShotBlockedLane!==undefined||
      options.researchShotWideCross!==undefined))||
    (options.researchSmallSidedSituation!==undefined&&(
      options.researchB06bHalftimeTick!==undefined||
      options.researchShotAttacker!==undefined||
      options.researchBodyEncounter!==undefined||
      Reflect.ownKeys(options).length!==
       (options.researchSmallSidedVariantIndex===undefined?2:3)+
        (options.researchCollectiveApproaches===true?1:0)+
        (options.researchShoulderStart===true?1:0)+
        (options.researchInterceptionStart===true?1:0)+
        (options.researchBlockStart===true?1:0)+
        (options.researchMovingGroundReceiver===true?1:0)+
        (options.researchTapInStart===true?1:0)+
         (options.researchFirstTimeShot===true?1:0)+
        (options.researchSmallSidedBodyFeedback===true?1:0)+
        (options.researchSoloCarryLockedPhase===undefined?0:1)+
        (options.researchSoloCarryPlayerAttributes===undefined?0:1)+
        (options.researchNativeFundamentals===undefined?0:1)+
        (options.researchCarryRunwayStart===true?1:0)+
        (options.researchNativeFixedCarry===true?1:0)+
        (options.researchHistoricalCarryMotion===true?1:0)+
        (options.researchNativeSoleBrakeTrial===true?1:0)+
        (options.researchSoloSprintPursuitLeadM===undefined?0:1)))||
    ((options.researchSmallSidedSituation===undefined)!==
     (options.researchSmallSidedSide===undefined))||
    (options.researchSoloCarryLockedPhase!==undefined&&(
     options.researchSmallSidedSituation!=='carry-solo'||
     !SOLO_CARRY_PHASES.includes(options.researchSoloCarryLockedPhase)))||
    (options.researchSoloCarryPlayerAttributes!==undefined&&
      options.researchSoloCarryLockedPhase===undefined&&!(
       options.researchSmallSidedSituation==='carry-solo'&&options.researchCarryRunwayStart===true&&
       options.researchCollectiveApproaches===true&&options.researchSmallSidedBodyFeedback===true&&
       options.researchNativeFixedCarry===undefined&&options.researchHistoricalCarryMotion===undefined&&
       options.researchNativeSoleBrakeTrial===undefined))||
    (options.researchSoloSprintPursuitLeadM!==undefined&&(
     options.researchSoloSprintPursuitLeadM!==0.25||
     options.researchNativeFixedCarry!==true||
     options.researchSoloCarryLockedPhase!=='sprint'||
     options.researchCarryRunwayStart!==true))||
    (options.researchCollectiveApproaches!==undefined&&(options.researchCollectiveApproaches!==true||!supportsNativeOpenPlay(options.researchSmallSidedSituation)||options.researchSmallSidedBodyFeedback!==true||options.researchBlockStart!==undefined||options.researchShoulderStart!==undefined||options.researchInterceptionStart!==undefined))||
    (options.researchMovingGroundReceiver!==undefined&&(options.researchMovingGroundReceiver!==true||options.researchSmallSidedSituation!=='pass-pair'||options.researchInterceptionStart!==undefined||options.researchCollectiveApproaches!==undefined))||
    (options.researchBlockStart!==undefined&&(options.researchBlockStart!==true||options.researchSmallSidedSituation!=='defender-1v1'||options.researchSmallSidedBodyFeedback!==true))||
    (options.researchInterceptionStart!==undefined&&(options.researchInterceptionStart!==true||options.researchShoulderStart!==undefined||options.researchSmallSidedSituation!=='pass-pair'))||
    (options.researchShoulderStart!==undefined&&(options.researchShoulderStart!==true||options.researchSmallSidedSituation!=='dribble-1v1'||options.researchSmallSidedBodyFeedback!==true))||
    (options.researchFirstTimeShot!==undefined&&(options.researchFirstTimeShot!==true||options.researchSmallSidedSituation!=='shot-solo'))||
    (options.researchTapInStart!==undefined&&(options.researchTapInStart!==true||options.researchSmallSidedSituation!=='shot-solo'))||
    (options.researchSmallSidedVariantIndex!==undefined&&
     options.researchSmallSidedSituation===undefined)||
    (options.researchCarryRunwayStart!==undefined&&
     (options.researchCarryRunwayStart!==true||
      options.researchSmallSidedSituation!=='carry-solo'))||
    (options.researchHistoricalCarryMotion!==undefined&&(options.researchHistoricalCarryMotion!==true||options.researchSmallSidedSituation!=='carry-solo'))||
    (options.researchNativeSoleBrakeTrial!==undefined&&(
     options.researchNativeSoleBrakeTrial!==true||
     options.researchSmallSidedSituation!=='carry-solo'||
     options.researchCarryRunwayStart!==true||
     options.researchCollectiveApproaches!==true||
     options.researchSmallSidedBodyFeedback!==true||
     options.researchNativeFixedCarry!==undefined||
     options.researchHistoricalCarryMotion!==undefined||
     options.researchSoloCarryLockedPhase!==undefined))||
    (options.researchNativeFixedCarry!==undefined&&
     (options.researchNativeFixedCarry!==true||
      options.researchSoloCarryLockedPhase===undefined||
      options.researchCarryRunwayStart!==true||
      options.researchSmallSidedSituation!=='carry-solo'))||
    (options.researchSmallSidedBodyFeedback!==undefined&&
     (options.researchSmallSidedBodyFeedback!==true||
      options.researchSmallSidedSituation===undefined))||
    (options.researchBasicRestartSource!==undefined&&(
      !['throw-in','corner','goal-kick'].includes(options.researchBasicRestartSource)||
      !['home','away'].includes(options.researchBasicRestartAttackSide)||
      !Object.hasOwn(options,'researchBasicRestartBall')||
      Reflect.ownKeys(options).length!==3))||
    ((options.researchBasicRestartAttackSide!==undefined||
      options.researchBasicRestartBall!==undefined)&&
     options.researchBasicRestartSource===undefined)||
    (options.researchDefensiveSide!==undefined&&(
     !['home','away'].includes(options.researchDefensiveSide)||
     !['tackle','interception'].includes(options.researchDefensiveKind)||
     !Object.hasOwn(options,'researchDefensiveBall')||
     Reflect.ownKeys(options).length!==3))||
    ((options.researchDefensiveKind!==undefined||
      options.researchDefensiveBall!==undefined)&&
     options.researchDefensiveSide===undefined)||
    (options.researchGoalkeeperSaveSide!==undefined&&(
     !['home','away'].includes(options.researchGoalkeeperSaveSide)||
     !Object.hasOwn(options,'researchGoalkeeperSaveBall')||
     Reflect.ownKeys(options).length!==2))||
    (options.researchGoalkeeperSaveBall!==undefined&&
     options.researchGoalkeeperSaveSide===undefined)||
    (options.researchShotWideCross!==undefined&&(
      options.researchShotWideCross!==true||
      options.researchShotBlockedLane!==undefined||
      !['home','away'].includes(options.researchShotAttacker))))
  throw new TypeError('Only paired bounded research shot initial positions allowed');
 const b05bStandby=options.researchBasicRestartSource?
   basicSourcePositiveRestartSetup(INITIAL_PLAYERS,
    options.researchBasicRestartAttackSide,options.researchBasicRestartBall,
    options.researchBasicRestartSource):null;
 const researchCarryAttributes=options.researchSoloCarryPlayerAttributes===
  undefined?null:validateSoloCarryAttributes(options.researchSoloCarryPlayerAttributes);
 const runningActor=options.researchRunningScenario===undefined?null:options.researchRunningSide+'-10';
 if(runningActor)runningLabIntent(options.researchRunningScenario,options.researchRunningSide,0);
 const smallSided=options.researchSmallSidedSituation===undefined?null:
  smallSidedSetup(options.researchSmallSidedSituation,
   options.researchSmallSidedSide,INITIAL_PLAYERS,
   {variantIndex:options.researchSmallSidedVariantIndex??0,
    carryRunwayStart:options.researchCarryRunwayStart===true,tapInStart:options.researchTapInStart===true,firstTimeShot:options.researchFirstTimeShot===true,shoulderStart:options.researchShoulderStart===true,interceptionStart:options.researchInterceptionStart===true,blockStart:options.researchBlockStart===true,movingGroundReceiver:options.researchMovingGroundReceiver===true});
 if(smallSided?.fullField&&options.researchCollectiveApproaches!==true)throw new TypeError('Full field requires native open play movement');
 if(options.researchNativeFundamentals!==undefined&&(!smallSided||!Array.isArray(options.researchNativeFundamentals)))throw new TypeError('Native movement mask requires bounded participants');
 const boundNativeFundamentals=options.researchNativeFundamentals===undefined?null:createNativeFundamentalMask(options.researchNativeFundamentals);
 const smallActive=smallSided?new Set(smallSided.activeIds):null;
 const initial=runningActor?INITIAL_PLAYERS.map(p=>p.id===runningActor?Object.freeze({...p,
   x:p.team==='home'?-20:20,y:0,baseX:p.team==='home'?-20:20,baseY:0}):p):smallSided?smallSided.staged:
  options.researchB06bOpeningKickoffEnabled===true?
  initialB06bOpeningLineup(INITIAL_PLAYERS):
  b05bStandby?b05bStandby.players:
  options.researchDefensiveSide?
  initialResearchDefensiveLineup(INITIAL_PLAYERS,
   options.researchDefensiveSide,options.researchDefensiveBall,
   {kind:options.researchDefensiveKind}):
  options.researchGoalkeeperSaveSide?
  initialResearchGoalkeeperSaveLineup(INITIAL_PLAYERS,
   options.researchGoalkeeperSaveSide,options.researchGoalkeeperSaveBall):
  options.researchShotAttacker?
  initialResearchShotLineup(INITIAL_PLAYERS,options.researchShotAttacker,
   options.researchShotBall,{blockedLane:options.researchShotBlockedLane===true,
    wideCross:options.researchShotWideCross===true}):
  options.researchControlReceiver===true?
   initialResearchControlLineup(INITIAL_PLAYERS,options.researchControlBall,
    {opponentFirst:options.researchControlOpponentFirst===true,
     closeDefender:options.researchControlCloseDefender===true,
     spaceDefender:options.researchControlSpaceDefender===true,
     contestDefender:options.researchControlContestDefender===true,
     side:options.researchControlSide??'home'}):
  options.researchCarrySide!==undefined?
   initialResearchCarryLineup(INITIAL_PLAYERS,options.researchCarrySide,
    options.researchCarryBall):
  options.researchBodyEncounter===true?
   initialResearchBodyEncounterLineup(INITIAL_PLAYERS,{
    x:0,y:0,z:0,vx:0,vy:0,vz:0
   }):INITIAL_PLAYERS;
 let tick=0;
 // D-01/solo carry/small-sided: the exact chosen 60Hz movement target for each ACTUAL
 // field participant, not an inferred action, result or second decision engine.
 let lastSmallSidedMovementDecisions=Object.freeze([]);
 let currentSoloCarryPhase=null;
 let duelSlide=null,duelShoulder=null,duelInterception=null,blockApproach=null,defensiveDecision=null;
 let nativeSlides=Object.freeze({}),nativeShoulders=Object.freeze({}),nativeAttackPolarity=1,nativePeriodSwitched=false;
 let nativeHalfRoutes=null,nativeHalfFormationPhase=null;
 const players=initial.map(p=>({...p}));
 let b06bGoalKickoffTarget=null,movingGroundPassReleased=false;
 function queueB06bOriginalGoalKickoff(event){
  const scorer=event?.scoringTeam;
  const required=scorer==='home'?'away':scorer==='away'?'home':null;
  if(options.researchB06bGoalRestartEnabled!==true||
     b06bGoalKickoffTarget!==null||event?.tick!==tick||
     event.kind!=='goal'||event.originalRapierSource!==true||
     event.provisionalGoalScored!==true||
     event.restart?.type!=='kickoff'||
     event.restart?.team!==required||!required)
   throw new TypeError('B06b goal taker requires current exact original goal ticket');
  b06bGoalKickoffTarget=Object.freeze({team:required,sourceTick:tick});
 }
 function finishB06bOriginalGoalKickoff(take){
  if(options.researchB06bGoalRestartEnabled!==true||
     !b06bGoalKickoffTarget||take?.tick!==tick||
     take.sourceEventTick!==b06bGoalKickoffTarget.sourceTick||
     take.team!==b06bGoalKickoffTarget.team||
     take.actorId!==take.team+'-10'||
     take.genuineExclusiveOriginalShoeStart!==true||
     take.originalBallImpulseApplied!==true)
   throw new TypeError('B06b taker cannot finish without original Rapier source receipt');
  b06bGoalKickoffTarget=null;
 }
 let physicallyAppliedResponses=0,lastPhysicalReconciliation=null;
  let smallBodyFeedbackTick=0,smallBodyPrior=null;
  let smallSidedPhysicalFeedback=Object.freeze({
   tick:0,accepted:false,reason:'not-stepped',
   playerIds:Object.freeze([]),adjustedM:0,
   ballProtectionProven:false,successfulPossession:false,tackleWon:false
  });
 let lastFeedbackSource=null,lastFeedbackReconciledTick=0;
 // M16 keeps the physical shoe state sent to Rapier before its body solver.
 // Never replace this source with post-solver canonical coordinates.
 let lastNativeShoeFrame=(options.researchShoeBodyHandoff===true||
   options.researchSmallSidedBodyFeedback===true)?
   initial.map(p=>options.researchSmallSidedBodyFeedback===true&&
    !smallActive.has(p.id)?null:Object.freeze({
     id:p.id,x:p.x,y:p.y,facingRad:p.facingRad
    })):null;
 let shoePositionClamps=0,shoeHeadingClamps=0,shoeFeedbackRejects=0;
 let lastBall={x:0,y:0};
 let goalkeeperDiveIntent=null,goalkeeperDiveIntentTicks=0;
 let pressers={home:'home-10',away:'away-10'};
 let pressSwitches={home:0,away:0};
 let opposingPressConvergence=null;
 let actualContestActiveTicks=0,actualContestStarts=0;
 let m32ChallengerReachedTick=null,m32BallReachActiveTicks=0,
  m32ClosestTruePlayerBallGapM=null,m32BallReachLast=null;
 let secondaryPressSupport={home:null,away:null};
 let secondaryPressSwitches={home:0,away:0};
 let secondaryPressActiveTicks={home:0,away:0};
 let coverers={home:null,away:null};
 let coverSwitches={home:0,away:0};
 let screens={home:null,away:null};
 let screenSwitches={home:0,away:0};
 let supports={home:null,away:null};
 let supportSwitches={home:0,away:0};
 let recoveries={home:null,away:null};
 let recoverySwitches={home:0,away:0};
 let balances={home:null,away:null};
 let balanceSwitches={home:0,away:0};
 let lineResponses={home:null,away:null};
 let clearanceNeighbors=Object.fromEntries(players.filter(p=>
  p.role!=='goalkeeper').map(p=>[p.id,null]));
 let clearanceSwitches={home:0,away:0};
 const stallEvidence=Object.fromEntries(players.filter(p=>
  p.role!=='goalkeeper').map(p=>[p.id,
  Object.freeze({blockerId:null,ticks:0})]));
 const detourBlockers=Object.fromEntries(players.filter(p=>
  p.role!=='goalkeeper').map(p=>[p.id,null]));
 const detourSides=Object.fromEntries(players.filter(p=>
  p.role!=='goalkeeper').map(p=>[p.id,null]));
 const detourProgress=Object.fromEntries(players.filter(p=>
  p.role!=='goalkeeper').map(p=>[p.id,
   Object.freeze({activeTicks:0,stagnantTicks:0})]));
 const detourLastMovement=Object.fromEntries(players.filter(p=>
  p.role!=='goalkeeper').map(p=>[p.id,
   Object.freeze({offCourse:false})]));
 let detourBackwardTicks={home:0,away:0};
 let detourCompletions={home:0,away:0};
 const rejoinHandoffTicks=Object.fromEntries(players.filter(p=>
  p.role!=='goalkeeper').map(p=>[p.id,0]));
 let rejoinHandoffStarts={home:0,away:0};
 let handoffCrowding=Object.freeze({
  home:Object.freeze({blocked:0,cancelled:0}),
  away:Object.freeze({blocked:0,cancelled:0})
 });
 let handoffCrowdingCancels={home:0,away:0};
 let detourRejoin=Object.freeze({
  home:Object.freeze({blocked:0}),
  away:Object.freeze({blocked:0})
 });
 let detourAbandons={home:0,away:0};
 const detourCooldown=Object.fromEntries(players.filter(p=>
  p.role!=='goalkeeper').map(p=>[p.id,
   Object.freeze({blockerId:null,remaining:0})]));
 let detourActivations={home:0,away:0};
 let alternateDetourRoutes={home:0,away:0};
 const crossingOffsets=Object.fromEntries(players.filter(p=>
  p.role!=='goalkeeper').map(p=>[p.id,Object.freeze({x:0,y:0})]));
 let activeCrossingIds=new Set();
 let crossingIntent=Object.freeze({
  home:Object.freeze({active:0,nearestEtaS:null}),
  away:Object.freeze({active:0,nearestEtaS:null})
 });
 const lineOffsets=Object.fromEntries(players.filter(p=>
  p.role==='defender'||p.role==='midfielder').map(p=>[p.id,
  Object.freeze({x:0,y:0})]));
 function snapshot(){
  return Object.freeze({
   version:PLAYER_VERSION,tick,timeS:tick*PLAYER_DT,
   ball:Object.freeze({...lastBall}),
   // Solver feedback may update canonical velocity after the original target
   // choice. The target remains original; velocity is the final observed value.
   ...(smallSided?.id==='carry-solo'?{soloCarryPhase:currentSoloCarryPhase}:{}),
   ...(duelSlide?{duelSlide}:{}),
   ...(options.researchCollectiveApproaches===true?{nativeSlides,nativeShoulders,...(smallSided?.fullField?{attackPolarity:nativeAttackPolarity,nativeHalfFormationPhase}:{})}:{}),
   ...(duelShoulder?{duelShoulder}:{}),
   ...(duelInterception?{duelInterception}:{}),
   ...(blockApproach?{blockApproach}:{}),
   ...(defensiveDecision?{defensiveDecision}:{}),
   ...(smallSided?{smallSidedMovementDecisions:Object.freeze(
    lastSmallSidedMovementDecisions.map(d=>{
     const p=players.find(x=>x.id===d.id);
     return Object.freeze({...d,
      speedMps:Math.hypot(p.vx,p.vy),blockedBy:p.blockedBy??null});
    }))}:{}),
   observedMotion:Object.freeze({
    home:summarizeObservedPlayerMotion(players,'home',new Map(lastSmallSidedMovementDecisions.map(d=>[d.id,d.goalMouthBodyLimitM]))),
    away:summarizeObservedPlayerMotion(players,'away',new Map(lastSmallSidedMovementDecisions.map(d=>[d.id,d.goalMouthBodyLimitM])))
   }),
   pressers:Object.freeze({...pressers}),
   pressSwitches:Object.freeze({...pressSwitches}),
   ...(options.researchSecondaryPressSupport===true?{
    secondaryPressSupport:Object.freeze({...secondaryPressSupport}),
    secondaryPressSwitches:Object.freeze({...secondaryPressSwitches}),
    secondaryPressActiveTicks:Object.freeze({...secondaryPressActiveTicks})
   }:{}),
   ...(options.researchGoalkeeperSaveSide!==undefined?{
    goalkeeperDiveIntent,goalkeeperDiveIntentTicks
   }:{}),
   ...(options.researchControlChallengerReach===true?{
    realBallReachM32:Object.freeze({
     originalPhysicalTapRequired:true,activeTicks:m32BallReachActiveTicks,
     firstActiveTick:m32ChallengerReachedTick,
     minObservedPlayerBallGapM:m32ClosestTruePlayerBallGapM,
     lastRealBallTarget:m32BallReachLast,
     verifiedOpponentShoeContact:false,
     officialPossession:false,readOnly:true
    })
   }:{}),
   ...(options.researchOpposingPressConvergence===true?{
    originalOpposingPressConvergence:opposingPressConvergence,
    actualContestActiveTicks,actualContestStarts
   }:{}),
   coverers:Object.freeze({...coverers}),
   coverSwitches:Object.freeze({...coverSwitches}),
   screens:Object.freeze({...screens}),
   screenSwitches:Object.freeze({...screenSwitches}),
   supports:Object.freeze({...supports}),
   supportSwitches:Object.freeze({...supportSwitches}),
   recoveries:Object.freeze({...recoveries}),
   recoverySwitches:Object.freeze({...recoverySwitches}),
   balances:Object.freeze({...balances}),
   balanceSwitches:Object.freeze({...balanceSwitches}),
   lineResponses:Object.freeze({...lineResponses}),
   detourCompletions:Object.freeze({...detourCompletions}),
   detourRejoin,
    handoffCrowding,
   rejoinHandoffs:Object.freeze({
    home:Object.freeze({
     active:players.filter(p=>p.team==='home'&&
      rejoinHandoffTicks[p.id]>0).length,
     starts:rejoinHandoffStarts.home
    }),
    away:Object.freeze({
     active:players.filter(p=>p.team==='away'&&
      rejoinHandoffTicks[p.id]>0).length,
     starts:rejoinHandoffStarts.away
    })
   }),
   detourStability:Object.freeze({
    home:Object.freeze({
     guarding:players.filter(p=>p.team==='home'&&
      detourCooldown[p.id]?.remaining>0).length,
     alternateRoutes:alternateDetourRoutes.home
    }),
    away:Object.freeze({
     guarding:players.filter(p=>p.team==='away'&&
      detourCooldown[p.id]?.remaining>0).length,
     alternateRoutes:alternateDetourRoutes.away
    })
   }),
   detourAlignment:Object.freeze({
    home:Object.freeze({
     offCourse:players.filter(p=>p.team==='home'&&
      detourBlockers[p.id]!=null&&detourLastMovement[p.id].offCourse).length,
     backwardTicks:detourBackwardTicks.home
    }),
    away:Object.freeze({
     offCourse:players.filter(p=>p.team==='away'&&
      detourBlockers[p.id]!=null&&detourLastMovement[p.id].offCourse).length,
     backwardTicks:detourBackwardTicks.away
    })
   }),
   detourProgress:Object.freeze({
    home:Object.freeze({
     slow:players.filter(p=>p.team==='home'&&detourBlockers[p.id]!=null&&
      detourProgress[p.id].stagnantTicks>=
      PLAYER_DETOUR_STAGNANT_WARNING_TICKS).length,
     abandoned:detourAbandons.home
    }),
    away:Object.freeze({
     slow:players.filter(p=>p.team==='away'&&detourBlockers[p.id]!=null&&
      detourProgress[p.id].stagnantTicks>=
      PLAYER_DETOUR_STAGNANT_WARNING_TICKS).length,
     abandoned:detourAbandons.away
    })
   }),
   detourRecovery:Object.freeze({
    home:Object.freeze({active:players.filter(p=>p.team==='home'&&
     detourBlockers[p.id]!=null).length,
     blocked:players.filter(p=>p.team==='home'&&p.blockedBy&&
      players.some(m=>m.id===p.blockedBy&&m.team==='home')).length,
     activations:detourActivations.home}),
    away:Object.freeze({active:players.filter(p=>p.team==='away'&&
     detourBlockers[p.id]!=null).length,
     blocked:players.filter(p=>p.team==='away'&&p.blockedBy&&
      players.some(m=>m.id===p.blockedBy&&m.team==='away')).length,
     activations:detourActivations.away})
   }),
   crossingIntent,
   crossingTransitions:Object.freeze({
    home:crossingTransitionSummary(players,crossingOffsets,activeCrossingIds,'home'),
    away:crossingTransitionSummary(players,crossingOffsets,activeCrossingIds,'away')
   }),
   teammateAvoidance:Object.freeze({
    home:Object.freeze({active:players.filter(p=>p.team==='home'&&
      clearanceNeighbors[p.id]!=null).length,switches:clearanceSwitches.home}),
    away:Object.freeze({active:players.filter(p=>p.team==='away'&&
      clearanceNeighbors[p.id]!=null).length,switches:clearanceSwitches.away})
   }),
   teammateProximity:Object.freeze({
    home:measureTeammateProximity(players,'home'),
    away:measureTeammateProximity(players,'away')
   }),
   lineCohesion:Object.freeze({
    home:measureLineCohesion(players,'home'),
    away:measureLineCohesion(players,'away')
   }),
   lineTransitions:Object.freeze({
    home:lineTransitionSummary(players,lineOffsets,recoveries,'home'),
    away:lineTransitionSummary(players,lineOffsets,recoveries,'away')
   }),
   keeperTargets:Object.freeze({
    home:goalkeeperPosition('home',lastBall),
    away:goalkeeperPosition('away',lastBall)
   }),
   ballSector:ballSector(lastBall),
   shape:Object.freeze({
    home:teamShape(players,'home',pressers.home),
    away:teamShape(players,'away',pressers.away)
   }),
   players:Object.freeze(players.map(p=>Object.freeze({...p}))),
    ...(options.researchSmallSidedBodyFeedback===true?{
     smallSidedPhysicalFeedback
    }:{}),
   ...((options.researchBodyEncounter===true||
         options.researchUnstagedNativeBodyFeedback===true)?{
    actualNativeResponseCount:physicallyAppliedResponses,
    lastPhysicalReconciliation
   }:{}),
   ...(options.researchShoeBodyHandoff===true?{
    shoeBodyHandoff:Object.freeze({
     preSolverNativeShoes:true,positionClamps:shoePositionClamps,
     headingClamps:shoeHeadingClamps,
     rejectedUnsafeFeedback:shoeFeedbackRejects
    })
   }:{})
  });
 }
 let directedContactRelease=null,directedStallTicks=0,directedBlockedTicks=0,directedLastBall=null,directedBallAnchor=null,directedAnchorTick=0;
 let lastCarryDirectionRequest=null,pendingCarryReversal=null;
 function step(ballPosition={x:0,y:0},priorRealPass=null,
  priorRealTap=null,realBallVelocity=null,priorKeeperRebound=null,keeperCloseDown=false,directedDribble=false,duelTransition=null,interceptionState=null,blockState=null,collectiveControl=null,restartPlacement=null,attackPolarity=1,priorNativeAction=null,carryMovementIntent=null,priorSoleBrakeObservation=null,priorGroundLeadDelivery=null){
  const rawCarryRequest=validateCarryMovementIntent(carryMovementIntent);
  if(smallSided?.movingGroundReceiver&&priorNativeAction?.tick===tick&&priorNativeAction.action==='pass'&&priorNativeAction.playerId===smallSided.side+'-10'&&priorNativeAction.appliedByRapier===true&&priorNativeAction.actualPhysicsImpulseApplied===true)movingGroundPassReleased=true;
  let requestedCarry=rawCarryRequest;
   if(researchCarryAttributes!==null&&options.researchSoloCarryLockedPhase===undefined&&!rawCarryRequest)
    throw new TypeError('Directional Carry profile requires explicit movement input');
  if(requestedCarry&&(smallSided?.id!=='carry-solo'||
     options.researchHistoricalCarryMotion===true||
     options.researchNativeFixedCarry===true||options.researchSoloCarryLockedPhase!==undefined))
   throw new TypeError('Explicit Carry movement requires current unlocked solo');
  // Exercise input addresses only its original attacker; never transfer
  // a requested movement to the defender if control changes hands.
  const explicitCarryActorId=requestedCarry?smallSided.side+'-10':null;
  if(rawCarryRequest&&!rawCarryRequest.stop){
   const actor=players.find(p=>p.id===explicitCarryActorId);
   const resolved=resolveDirectionalCarryRequest({requested:rawCarryRequest,previous:lastCarryDirectionRequest,
    pending:pendingCarryReversal,player:actor,ball:ballPosition,velocity:realBallVelocity});
   requestedCarry=resolved.intent;pendingCarryReversal=resolved.pending;
  }else pendingCarryReversal=null;
  lastCarryDirectionRequest=rawCarryRequest;
  // A proposal from the completed physical step, not a contact or motion
  // command. Ordinary carry and the existing recovery keep their authority.
  const soleBrakeEntry=priorSoleBrakeObservation!==null&&requestedCarry?.stop?
   proposeNativeSoleBrakeEntry({sample:priorSoleBrakeObservation,tick,
    player:players.find(p=>p.id===explicitCarryActorId),intent:requestedCarry,
    ballPosition,ballVelocity:realBallVelocity,configuration:nativeReferenceCarryKinematics(requestedCarry.phase,researchCarryAttributes??undefined)}):null;
  validateAttackPolarity(attackPolarity);
  if(attackPolarity!==1&&(!smallSided?.fullField||options.researchCollectiveApproaches!==true||
     (!restartPlacement&&!nativePeriodSwitched)))
   throw new TypeError('Reversed movement requires full-field placement or authenticated period transition');
  if(nativePeriodSwitched&&attackPolarity!==-1)throw new TypeError('Native second-half direction cannot revert');
  if(options.researchUnstagedNativeBodyFeedback===true&&
     lastFeedbackReconciledTick!==tick)
   throw new TypeError('M13 requires previous same-world Rapier feedback acknowledgment');
  if(options.researchSmallSidedBodyFeedback===true&&
     smallBodyFeedbackTick!==tick)
   throw new TypeError('LAB native feedback requires the prior tick acknowledgment');
  const ball=ballXY(ballPosition);
  if(restartPlacement!==null&&(!smallSided?.fullField||options.researchCollectiveApproaches!==true||
   !['kickoff','corner','goal-kick','throw-in'].includes(restartPlacement.kind)||restartPlacement.deadBallPlacementOnly!==true||
   !players.some(p=>p.id===restartPlacement.takerId&&p.team===restartPlacement.assignedTeam)||
   ![restartPlacement.spot?.x,restartPlacement.spot?.y].every(finite)||
   !Number.isSafeInteger(restartPlacement.tick)||restartPlacement.tick>tick))
   throw new TypeError('Original full-field restart placement required');
  if(restartPlacement?.periodRestart==='opening'&&
     (attackPolarity!==1||restartPlacement.attackPolarity!==1||restartPlacement.tick!==0||
      restartPlacement.assignedTeam!=='home'||restartPlacement.takerId!=='home-10'))
   throw new TypeError('Native opening requires original home kickoff placement');
  if(restartPlacement?.periodRestart==='second-half'&&attackPolarity===-1){
   if(restartPlacement.attackPolarity!==-1||restartPlacement.assignedTeam!=='away'||restartPlacement.takerId!=='away-10')
    throw new TypeError('Native period transition requires original away kickoff placement');
   if(!nativePeriodSwitched){
    nativeSlides=Object.freeze({});nativeShoulders=Object.freeze({});nativePeriodSwitched=true;
    // Assign one distinct longitudinal lane to every original player.
    // Preserve initial lateral order to avoid crossing during lane entry.
    const ordered=[...players].sort((p,q)=>p.y-q.y||p.x-q.x||p.id.localeCompare(q.id));
    nativeHalfRoutes=Object.freeze(Object.fromEntries(ordered.map((p,i)=>[p.id,Object.freeze({
     startX:p.x,laneY:(i-(ordered.length-1)/2)*2.7,
     endX:-INITIAL_PLAYERS.find(q=>q.id===p.id).x
    })])));
    nativeHalfFormationPhase='enter-lanes';
   }
  }
  if(collectiveControl!==null&&(options.researchCollectiveApproaches!==true||collectiveControl.tick!==tick||!['controlled','loose'].includes(collectiveControl.kind)||collectiveControl.officialPossession!==false))throw new TypeError('Previous native collective control required');
  if(blockState!==null&&(!smallSided?.blockStart||!realBallVelocity||!['ready','flight','blocked'].includes(blockState.phase)))throw new TypeError('Original shot-block state required');
  if(interceptionState!==null&&(!smallSided?.interceptionStart||!realBallVelocity||!['ready','flight','intercepted','collected','received'].includes(interceptionState.phase)))throw new TypeError('Original pass interception state required');
  if(typeof directedDribble!=='boolean'||(directedDribble&&(smallSided?.id!=='dribble-1v1'||
     !realBallVelocity||!['x','y'].every(k=>finite(realBallVelocity[k])))))
   throw new TypeError('Directed dribble requires live physical velocity');
  if(duelTransition!==null&&(!directedDribble||duelTransition.tick!==tick||!['attack','recover','counter'].includes(duelTransition.phase)))
   throw new TypeError('Original previous-tick directed transition required');
  if(typeof keeperCloseDown!=='boolean'||(keeperCloseDown&&(smallSided?.id!=='keeper-1v1'||
     !realBallVelocity||!['x','y','z'].every(k=>finite(realBallVelocity[k]))||!finite(ballPosition.z))))
   throw new TypeError('Close-down requires original keeper duel and current physical ball');
  if(priorKeeperRebound!==null&&(!smallSided||smallSided.id!=='keeper-1v1'||
     priorKeeperRebound.tick!==tick||priorKeeperRebound.reboundTick==null||
     priorKeeperRebound.reboundTick>tick||!realBallVelocity||
     ![realBallVelocity.x,realBallVelocity.y].every(finite)))
   throw new TypeError('Keeper rebound pursuit requires the prior original live sample');
  if(smallSided?.id==='carry-solo'){
   if(!realBallVelocity||
      ![realBallVelocity.x,realBallVelocity.y].every(finite))
    throw new TypeError('Solo phase requires the current original Rapier ball velocity');
   const actor=players.find(p=>p.id===smallSided.side+'-10');
   currentSoloCarryPhase=advanceSoloCarryPhase({
    previousPhase:currentSoloCarryPhase?.phase??
     options.researchSoloCarryLockedPhase??'control',tick:tick+1,
    playerSpeedMps:Math.hypot(actor.vx,actor.vy),
    ballSpeedMps:Math.hypot(realBallVelocity.x,realBallVelocity.y),
    ballGapM:Math.hypot(ball.x-actor.x,ball.y-actor.y),
    lockedPhase:options.researchSoloCarryLockedPhase??null,
    playerAttributes:researchCarryAttributes,
     directionalAttributes:researchCarryAttributes!==null&&options.researchSoloCarryLockedPhase===undefined,
     historicalKinematics:options.researchHistoricalCarryMotion===true,
    historicalFixedCarry:options.researchNativeFixedCarry===true,
    previousCycle:options.researchHistoricalCarryMotion===true?null:lastSmallSidedMovementDecisions.find(d=>d.id===actor.id&&d.tick===tick&&d.kind==='carry-ball')?.carryCycle??null
   });
  }
  if(options.researchGoalkeeperSaveSide!==undefined&&(
     !realBallVelocity||
     !['x','y','z'].every(k=>finite(realBallVelocity[k]))))
   throw new TypeError('Live keeper approach requires original Rapier ball velocity');
  // Exact accepted previous positions, before applying ANY new free 60Hz
  // intent. This is the only valid speed reference for an M13 correction.
  if(options.researchUnstagedNativeBodyFeedback===true)
   lastFeedbackSource=Object.freeze({
    nextTick:tick+1,
    players:Object.freeze(players.map(p=>Object.freeze({
     id:p.id,team:p.team,x:p.x,y:p.y
    })))
   });
  if(options.researchSmallSidedBodyFeedback===true)
   smallBodyPrior=Object.freeze({tick:tick+1,
    players:Object.freeze(players.map(p=>Object.freeze({
     id:p.id,team:p.team,x:p.x,y:p.y
    })))});
  // Research-only receiver reaction, never a received-pass award.
  // A kinematic destination is still subject to acceleration, 7m/s speed,
  // turning, and 0.98m kinematic separation enforced by the original mover.
  if(priorRealPass!==null&&(options.researchControlReceiver!==true||
     priorRealPass.action!=='pass'||
     priorRealPass.playerId!==(options.researchControlSide??'home')+'-10'||
     priorRealPass.passTarget?.recipientId!==
      (options.researchControlSide??'home')+'-9'||
     priorRealPass.appliedByRapier!==true||
     priorRealPass.actualPhysicsImpulseApplied!==true||
     !Number.isInteger(priorRealPass.tick)||priorRealPass.tick<1||
     priorRealPass.tick>tick))
   throw new TypeError('Only earlier actual CONTROL research pass intent allowed');
  if(priorRealTap!==null&&(
     options.researchControlChallengerReach!==true||
     !Number.isSafeInteger(priorRealTap.tick)||priorRealTap.tick>tick||
     priorRealTap.tick<1))
   throw new TypeError('M32 rejects stale/future or non-opt-in research tap');
  const opponentFirst=options.researchControlOpponentFirst===true;
  const receiverApproaching=priorRealPass!==null&&!opponentFirst&&
   tick-priorRealPass.tick<180;
  const opponentApproaching=priorRealPass!==null&&opponentFirst&&
   tick-priorRealPass.tick<350;
  const home=pressingPlayer(players,'home',ball,pressers.home);
  const away=pressingPlayer(players,'away',ball,pressers.away);
  const nextPressers={home:home?.id??null,away:away?.id??null};
  // An opt-in pressure *intent*, calculated from the current positions
  // of the two independently selected real pressers, not from possession.
  const currentOpposingContest=options.researchOpposingPressConvergence===true?
   observedOpposingPressConvergence(players,nextPressers,ball,
    opposingPressConvergence):null;
  if(currentOpposingContest?.active){
   actualContestActiveTicks++;
   if(!opposingPressConvergence?.active)actualContestStarts++;
  }
  opposingPressConvergence=currentOpposingContest;
  const coveringHome=coveringDefender(
   players,'home',ball,nextPressers.home,coverers.home);
  const coveringAway=coveringDefender(
   players,'away',ball,nextPressers.away,coverers.away);
  const nextCoverers={home:coveringHome?.id??null,away:coveringAway?.id??null};
  const nextScreens={
   home:zonalScreen(players,'home',ball,nextPressers.home,nextCoverers.home,screens.home),
   away:zonalScreen(players,'away',ball,nextPressers.away,nextCoverers.away,screens.away)
  };
  const nextBalances={
   home:weakSideDefender(players,'home',nextScreens.home,nextPressers.home,
    nextCoverers.home,balances.home),
   away:weakSideDefender(players,'away',nextScreens.away,nextPressers.away,
    nextCoverers.away,balances.away)
  };
  const nextRecoveries={
   home:defensiveRecovery(players,'home',nextScreens.home,nextPressers.home,
    nextCoverers.home,nextBalances.home?.playerId),
   away:defensiveRecovery(players,'away',nextScreens.away,nextPressers.away,
    nextCoverers.away,nextBalances.away?.playerId)
  };
  const nextLineResponses={
   home:coordinatedLineResponse(players,'home',nextRecoveries.home),
   away:coordinatedLineResponse(players,'away',nextRecoveries.away)
  };
  const nextSupports={
   home:supportSpace(players,'home',ball,nextPressers.home,nextCoverers.home,
     nextScreens.home,supports.home),
   away:supportSpace(players,'away',ball,nextPressers.away,nextCoverers.away,
     nextScreens.away,supports.away)
  };
  const nextSecondaryPress={home:null,away:null};
  if(options.researchSecondaryPressSupport===true&&
     currentOpposingContest?.active===true){
   for(const team of ['home','away']){
    const excluded=[
     nextCoverers[team],nextScreens[team]?.defenderId,
     nextBalances[team]?.playerId,nextSupports[team]?.playerId,
     ...(nextRecoveries[team]?.playerIds??[])
    ].filter(Boolean);
    nextSecondaryPress[team]=selectObservedSecondaryPressSupport(
     players,team,ball,nextPressers,{
      excludedIds:excluded,
      incumbentId:secondaryPressSupport[team]?.playerId??null
     });
   }
  }
  // Real teammate positions from the start of this tick; all 22 targets
  // see the same immutable line sample regardless of player update order.
  const cohesion={
   home:measureLineCohesion(players,'home'),
   away:measureLineCohesion(players,'away')
  };
  const nextClearanceNeighbors={...clearanceNeighbors};
  // All cooldowns age exactly one 60Hz tick; no background clock.
  for(const id of Object.keys(detourCooldown))
   detourCooldown[id]=advanceDetourRetryCooldown(detourCooldown[id]);
  const freeOutfielderIds=new Set();
  const releaseDetour=(p)=>{
   const old=detourBlockers[p.id];
   if(old!==null)
    detourCooldown[p.id]=advanceDetourRetryCooldown(detourCooldown[p.id],old);
   detourBlockers[p.id]=null;
   detourSides[p.id]=null;
   detourProgress[p.id]=Object.freeze({activeTicks:0,stagnantTicks:0});
   detourLastMovement[p.id]=Object.freeze({offCourse:false});
   rejoinHandoffTicks[p.id]=0;
  };
  const crowdedHandoffsThisTick={home:0,away:0};
   const continueRejoin=(p,target)=>{
   const remaining=rejoinHandoffTicks[p.id];
   if(!remaining)return target;
   const blockerId=detourCooldown[p.id].blockerId;
   const blocker=players.find(q=>q.id===blockerId&&q.team===p.team);
   const cue=observedVelocityRejoinTarget(p,target,remaining);
   // Moving blockers are always rechecked at CURRENT actual XY.
   // If the cue points into that teammate, or there is no observed
   // blocker or compatible measured velocity, cancel smoothing.
   if(!blocker||(cue.x===target.x&&cue.y===target.y)||
     !measureObservedDetourRejoinCorridor(p,blocker,cue).safe){
    rejoinHandoffTicks[p.id]=0;
    return target;
   }
   if(!measureObservedHandoffCorridor(p,players,cue).safe){
     crowdedHandoffsThisTick[p.team]++;
     handoffCrowdingCancels[p.team]++;
     rejoinHandoffTicks[p.id]=0;
     return target;
    }
    rejoinHandoffTicks[p.id]=remaining-1;
   return cue;
  };
  const blockedRejoinsThisTick={home:0,away:0};
  const detourTarget=(p,target)=>{
   freeOutfielderIds.add(p.id);
   const blockerId=detourBlockers[p.id];
   if(blockerId===null)return continueRejoin(p,target);
   const blocker=players.find(q=>q.id===blockerId&&q.team===p.team);
   if(!blocker){
    releaseDetour(p);
    stallEvidence[p.id]=Object.freeze({blockerId:null,ticks:0});
    return target;
   }
   const waypoint=observedTeammateDetourTarget(target,p,blocker,
    detourSides[p.id]);
   if(!waypoint){
    releaseDetour(p);
    // A stale saturated counter must never immediately re-arm a failed path.
    stallEvidence[p.id]=Object.freeze({blockerId:null,ticks:0});
    return target;
   }
   if(reachedObservedDetourWaypoint(p,blocker,waypoint)){
    const corridor=measureObservedDetourRejoinCorridor(p,blocker,target);
    if(!corridor.safe){
     // The lateral waypoint is physically reached, but a direct
     // return would still pass near the ACTUAL blocker this tick.
     // Retain the detour subject to the normal 24/180-tick watchdog,
     // rather than claiming an unsafe or imagined successful bypass.
     blockedRejoinsThisTick[p.team]++;
     return waypoint;
    }
    // Safe current arrival AND actual short rejoin corridor.
    // Release using the existing same-blocker cooldown path.
    releaseDetour(p);
    stallEvidence[p.id]=Object.freeze({blockerId:null,ticks:0});
    detourCompletions[p.team]++;
    // Brief observed-heading handoff only for otherwise-free outfielders.
    // The same teammate's CURRENT XY must also clear the cue corridor.
    // Duration never exceeds 24 simulated 60Hz ticks.
    const cue=observedVelocityRejoinTarget(p,target,
     PLAYER_REJOIN_HANDOFF_TICKS);
    if((cue.x!==target.x||cue.y!==target.y)&&
      measureObservedDetourRejoinCorridor(p,blocker,cue).safe){
     if(!measureObservedHandoffCorridor(p,players,cue).safe){
       crowdedHandoffsThisTick[p.team]++;
       return target;
      }
      rejoinHandoffTicks[p.id]=PLAYER_REJOIN_HANDOFF_TICKS;
     rejoinHandoffStarts[p.team]++;
     return continueRejoin(p,target);
    }
    return target;
   }
   return waypoint;
  };
  const nextActiveCrossingIds=new Set();
  const clearCrossing=(p)=>{
   if(p.id in crossingOffsets)
    crossingOffsets[p.id]=Object.freeze({x:0,y:0});
  };
  const crossingSummary={home:{active:0,nearestEtaS:null},
   away:{active:0,nearestEtaS:null}};
  const applyClearance=(p,target)=>{
   const chosen=selectTeammateClearanceNeighbor(p,players,
    clearanceNeighbors[p.id]);
   nextClearanceNeighbors[p.id]=chosen?.id??null;
   if(chosen){
    clearCrossing(p);
    return teammateClearanceTarget(target,p,players,chosen.id);
   }
   const crossing=forecastTeammateCrossing(p,players);
   // Only CURRENT evidence creates desired spatial crossing offset.
   // No evidence -> zero desired, easing out any previous offset.
   const current=crossing?teammateCrossingTarget(target,p,players):target;
   const next=advanceCrossingIntentOffset(crossingOffsets[p.id],{
    x:current.x-target.x,y:current.y-target.y
   });
   crossingOffsets[p.id]=next;
   if(crossing){
    nextActiveCrossingIds.add(p.id);
    const summary=crossingSummary[p.team];
    summary.active++;
    summary.nearestEtaS=summary.nearestEtaS===null?crossing.etaS:
     Math.min(summary.nearestEtaS,crossing.etaS);
   }
   const halfX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
   const halfY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
   return Object.freeze({
    x:clamp(target.x+next.x,-halfX,halfX),
    y:clamp(target.y+next.y,-halfY,halfY)
   });
  };
  // Isolated genuine-contact calibration: advance the original runner's
  // TARGET close enough to a grounded stationary ball for an actual native
  // shoe to collide. A Sprint profile initially trails the ball by 0.62m;
  // its existing shoes cannot reach that gap, so the ball never starts.
  // This changes only player steering intent, not shoe/ball position,
  // contact event authority, Rapier dynamics or official gameplay.
  // DEV-only pursuit: a real ball which is still ahead permits a longer
   // canonical runner target. As the player catches up, smoothly remove
   // that lookahead to avoid over-running and repeated shoe-ball impacts.
   // No direct player displacement, shoe event, ball impulse or ownership.
   const sprintPursuitRunner=smallSided?.id==='carry-solo'?
    players.find(p=>p.id===smallSided.side+'-10'):null;
   const nativeFixedOffset=options.researchHistoricalCarryMotion===true&&options.researchNativeFixedCarry===true?
    nativeCarryPursuitOffset({phase:currentSoloCarryPhase.phase,configuration:currentSoloCarryPhase,
     player:sprintPursuitRunner,ball,velocity:realBallVelocity,sprintLeadM:options.researchSoloSprintPursuitLeadM??0,historicalFixedCarry:true}):null;
  const duelActors=directedDribble?resolveDuelActors(players,smallSided.side,duelTransition,ball):null;
  const defensiveMask=boundNativeFundamentals??nativeLabFundamentalMask({id:smallSided?.id,collective:options.researchCollectiveApproaches===true,interceptionStart:smallSided?.interceptionStart,blockStart:smallSided?.blockStart,directedDribble,duelTackleProfile:duelTransition?.profile??'mixed'});
  const permitsDefense=kind=>nativeDefensiveInterventionAllowed(defensiveMask,kind);
  const aerialSurfaces=nativePermittedAerialSurfaces(defensiveMask,smallSided?.aerialSurface??'all',options.researchCollectiveApproaches===true);
  defensiveDecision=null;duelShoulder=null;duelInterception=null;blockApproach=null;
  // Delivery scenarios provide the witnessed trajectory and participants,
  // not their own interception or block geometry.
  if((smallSided?.interceptionStart&&interceptionState?.phase==='flight')||
     (smallSided?.blockStart&&blockState?.phase==='flight')){
   const defender=players.find(p=>p.id===smallSided.opponent+'-2');
   const attacker=players.find(p=>p.id===smallSided.side+'-10');
   const recipient=players.find(p=>p.id===smallSided.side+'-9');
   const planned=planNativeDefensiveIntervention({attacker,recipient,defender,ballPosition,ballVelocity:realBallVelocity,
    context:smallSided.blockStart?'shot':'pass',attackPolarity,allowedFundamentals:defensiveMask});
   defensiveDecision=planned?.decision??null;
   duelInterception=defensiveDecision?.kind==='interception'?planned.interception:null;
   blockApproach=defensiveDecision?.kind==='block'?planned.block:null;
  }
  const postContact=duelActors&&(duelActors.candidateId!==null||
   duelTransition?.lastIntervention&&tick-duelTransition.lastIntervention.tick<=45||
   duelTransition?.sourceTick!=null&&tick-duelTransition.sourceTick<=30);
  const looseDuel=duelActors&&duelTransition?.profile==='mixed'&&duelTransition.ballControl?.kind==='loose';
  const looseApproaches=looseDuel?planLooseDuelApproaches([duelActors.attacker,duelActors.defender],ball,realBallVelocity):null;
  const duelAlignment=postContact?(looseApproaches??planDuelPostContactAlignment({...duelActors,ballPosition:ball,ballVelocity:realBallVelocity})):null;
  if(directedDribble){
   const {attacker,defender,attackingSide}=duelActors;
   const gap=Math.hypot(attacker.x-defender.x,attacker.y-defender.y);
   const closeBall=Math.max(Math.hypot(attacker.x-ball.x,attacker.y-ball.y),Math.hypot(defender.x-ball.x,defender.y-ball.y))<1.8;
   const slow=Math.hypot(realBallVelocity.x,realBallVelocity.y)<0.40&&Math.max(Math.hypot(attacker.vx,attacker.vy),Math.hypot(defender.vx,defender.vy))<0.30;
   const blocked=attacker.blockedBy===defender.id||defender.blockedBy===attacker.id;
   const stagnant=directedLastBall&&Math.hypot(ball.x-directedLastBall.x,ball.y-directedLastBall.y)<0.007;
   // Track net displacement rather than tiny solver oscillations.
   if(!directedBallAnchor||Math.hypot(ball.x-directedBallAnchor.x,ball.y-directedBallAnchor.y)>0.30||!closeBall){
    directedBallAnchor={...ball};directedAnchorTick=tick;
   }
   if(directedContactRelease&&(tick>=directedContactRelease.until||duelTransition?.lastIntervention?.tick===tick&&tick>0)){
    directedContactRelease=null;directedBallAnchor={...ball};directedAnchorTick=tick;
   }
   if(!directedContactRelease&&closeBall&&gap<1.6&&stagnant&&(slow||blocked))directedStallTicks++;
   else directedStallTicks=0;
   const mutualBlock=attacker.blockedBy===defender.id&&defender.blockedBy===attacker.id;
   if(!directedContactRelease&&gap<1.6&&(mutualBlock||closeBall&&blocked))directedBlockedTicks++;
   else directedBlockedTicks=0;
   const gettingUp=smallSided.activeIds.some(id=>isDuelGettingUp(duelTransition,id,tick+1));
   const shoulderCollecting=smallSided.activeIds.some(id=>isShoulderCollecting(duelTransition,id,tick+1));
   const slideCollecting=smallSided.activeIds.some(id=>isSlideCollecting(duelTransition,id,tick+1));
   if(gettingUp||shoulderCollecting||slideCollecting){directedContactRelease=null;directedStallTicks=0;directedBlockedTicks=0;directedBallAnchor={...ball};directedAnchorTick=tick;}
   if(!gettingUp&&!shoulderCollecting&&!slideCollecting&&!directedContactRelease&&(directedStallTicks>=24||directedBlockedTicks>=18||
      closeBall&&gap<1.6&&tick-directedAnchorTick>=60)){
    directedContactRelease={...planDribbleContactRelease({attackingSide,attacker,defender,ball,
     phase:'attack',variantIndex:smallSided.variantIndex}),approachAt:tick+30,until:tick+100};
    directedStallTicks=0;directedBlockedTicks=0;
   }
   if(directedContactRelease){duelShoulder=null;duelInterception=null;}
   directedLastBall={...ball};
   {
    const mixed=duelTransition?.profile==='mixed';
    const source={attackingSide,attacker,defender,ballPosition:ballPosition,ballVelocity:realBallVelocity};
    const unavailable=gettingUp||!!directedContactRelease||duelSlide?.phase==='recovery'||!!planShoulderBalanceRecovery(defender,duelTransition,tick+1);
    const loose=mixed&&duelTransition?.ballControl?.kind==='loose';
    const available=!unavailable&&!loose&&!duelActors.candidateId;
    const sliding=available&&permitsDefense('sliding-tackle')?planSlidingTackle({attackingSide,attacker,defender,ball:ballPosition,velocity:realBallVelocity}):null;
    const {decision,shoulder,interception}=planNativeDefensiveIntervention({...source,unavailable,recovering:loose||!!duelActors.candidateId,activeSlide:duelSlide?.phase==='slide',available,sliding,allowedFundamentals:defensiveMask});
    defensiveDecision=decision;
    // With only one defensive capability, keep the feasible approach
    // candidate even before the strict contact decision becomes eligible.
    // The mixed exercise uses the same candidates and their live ranking.
    duelShoulder=!duelSlide&&(defensiveDecision.kind==='shoulder-challenge'||!mixed&&permitsDefense('shoulder-challenge'))?shoulder:null;
    duelInterception=defensiveDecision.kind==='interception'&&interception?.reachable||!mixed&&permitsDefense('interception')?interception:null;
   }
   duelSlide=advanceSlidingTackle({tick:tick+1,previous:duelSlide,
    source:{attackingSide,attacker,defender,ball:ballPosition,velocity:realBallVelocity},
    allowLaunch:permitsDefense('sliding-tackle')&&!['standing','shoulder','interception'].includes(duelTransition?.profile)&&!gettingUp&&!duelActors.candidateId&&!directedContactRelease&&defensiveDecision?.kind==='sliding-tackle',
    cancel:directedContactRelease!==null||duelSlide!==null&&duelSlide.actorId!==defender.id,
    contact:duelTransition?.lastIntervention??null});
  }
  const shoulderBalance=directedDribble?Object.fromEntries(players.map(p=>[p.id,planShoulderBalanceRecovery(p,duelTransition,tick+1)])):{};
  const collectiveApproaches=options.researchCollectiveApproaches===true?planNativeFootballMovement(players.filter(p=>smallActive.has(p.id)&&p.role!=='goalkeeper'),ball,realBallVelocity??{x:0,y:0},collectiveControl,players.filter(p=>smallActive.has(p.id)&&p.role==='goalkeeper'),attackPolarity):null;
  // Actual delivery provenance permits trajectory-based positioning for
  // any active outfielder. It does not manufacture a block or interception.
  const nativeDeliveryPlans={};
  const groundReceivingFacing=new Map();
  const selectedGroundReceivingFacing=new Map();
  const delivery=collectiveControl?.delivery;
  if(!restartPlacement&&smallSided&&priorGroundLeadDelivery){
   const d=priorGroundLeadDelivery;
   const receiver=players.find(p=>smallActive.has(p.id)&&p.id===d.recipientId&&p.team===d.team);
   const source=players.find(p=>smallActive.has(p.id)&&p.id===d.actorId&&p.team===d.team);
   if(receiver&&source&&(!collectiveApproaches||collectiveControl?.kind==='loose'&&delivery?.tick===d.tick&&delivery.recipientId===d.recipientId)&&!isNativeRecoveryLocked(collectiveControl,receiver.id,tick+1)){
    const plan=planPendingNativeGroundLeadReception({delivery:d,tick,ball:ballPosition,velocity:realBallVelocity,receiver,limits:PLAYER_KINEMATIC_LIMITS,isLegalTarget:()=>true});
    if(plan.status==='candidate')nativeDeliveryPlans[receiver.id]=Object.freeze({kind:'ground-receive-approach',plan});
    // A validated live delivery also calls for body preparation when its
    // last short rolling segment is too close for the sampled run planner.
    // No target, rotation or contact is forced for an invalid delivery.
    if(plan.status==='candidate'||plan.reason==='no-reachable-live-rolling-point')
     groundReceivingFacing.set(receiver.id,Object.freeze({deliveryTick:d.tick,actorId:d.actorId,recipientId:receiver.id,observationTick:tick}));
   }
  }
  if(collectiveApproaches&&collectiveControl.kind==='loose'&&delivery&&Number.isSafeInteger(delivery.tick)&&tick>=delivery.tick&&tick-delivery.tick<180){
   const attacker=players.find(p=>smallActive.has(p.id)&&p.id===delivery.playerId&&p.team===delivery.team);
   const recipient=players.find(p=>smallActive.has(p.id)&&p.id===delivery.recipientId&&p.team===delivery.team);
   // Predict the descending crossing point from the live ball, not the
   // fixture. The receiving player runs there using normal acceleration.
   if((delivery.kind==='cross'||delivery.lofted===true)&&recipient&&[ballPosition.z,realBallVelocity.z].every(Number.isFinite)){
    const preferred=delivery.lofted===true&&aerialSurfaces.includes('foot')?'foot':aerialSurfaces[0];
    const crossProfile=delivery.kind==='cross'?selectNativeCrossProfile(defensiveMask,nativeLabAerialSequence(smallSided)?.surface??null):null;
    const h=crossProfile&&crossProfile!=='landing'?nativeCrossTargetHeight(crossProfile,ballPosition.z):NATIVE_AERIAL_APPROACH_HEIGHTS[preferred]??(delivery.lofted===true?0.85:1.95),z=ballPosition.z,vz=realBallVelocity.z;
    const discriminant=vz*vz+19.62*(z-h);
    if(discriminant>=0){
     const t=(vz+Math.sqrt(discriminant))/9.81;
     if(t>0&&t<=3){
      const px=ball.x+realBallVelocity.x*t,py=ball.y+realBallVelocity.y*t;
      // Receive a descending ball in front of the raised foot, not under
      // the torso/lower-leg proxy. Keep ordinary movement acceleration.
      const speed=Math.hypot(realBallVelocity.x,realBallVelocity.y);
      const offset=h===0.85&&speed>0.15?0.42/speed:0;
      const target=Object.freeze({x:Math.max(-51.99,Math.min(51.99,px+realBallVelocity.x*offset)),
       y:Math.max(-33.49,Math.min(33.49,py+realBallVelocity.y*offset))});
      nativeDeliveryPlans[recipient.id]=Object.freeze({kind:'aerial-approach',plan:Object.freeze({target})});
     }
    }
   }
   if(attacker)for(const defender of players.filter(p=>smallActive.has(p.id)&&p.role!=='goalkeeper'&&p.team!==attacker.team)){
    const plan=planNativeDefensiveIntervention({attacker,recipient,defender,ballPosition,ballVelocity:realBallVelocity,context:delivery.kind,attackPolarity,allowedFundamentals:defensiveMask});
    if(plan?.decision?.plan)nativeDeliveryPlans[defender.id]=plan.decision;
   }
  }
  if(collectiveApproaches&&collectiveControl?.kind==='loose'&&aerialSurfaces.length){
   const aerial=planNativePermittedAerialContest(players.filter(p=>smallActive.has(p.id)&&!isNativeRecoveryLocked(collectiveControl,p.id,tick+1)),ballPosition,realBallVelocity,aerialSurfaces);
   for(const [id,plan] of Object.entries(aerial))if(!nativeDeliveryPlans[id]){
    let receivePlan=plan;
    // A slow, descending loose ball is received in front of the body,
    // not by running underneath its centre. The direction comes from
    // the original player-to-ball geometry, not the LAB or team.
    if(plan.surface==='foot'&&Math.hypot(realBallVelocity.x,realBallVelocity.y)<2){
     const actor=players.find(p=>p.id===id);
     const dx=plan.target.x-actor.x,dy=plan.target.y-actor.y,gap=Math.hypot(dx,dy);
     if(gap>0.05){
      const offset=Math.min(0.42,gap);
      receivePlan=Object.freeze({...plan,target:Object.freeze({x:plan.target.x-dx/gap*offset,y:plan.target.y-dy/gap*offset})});
     }
    }
    nativeDeliveryPlans[id]=Object.freeze({kind:receivePlan.kind,plan:receivePlan});
   }
  }
  const nextNativeSlides={},nextNativeShoulders={},nativeBalance={};
  if(collectiveApproaches){
   const owner=players.find(p=>p.id===collectiveControl?.playerId);
   for(const defender of players.filter(p=>smallActive.has(p.id)&&p.role!=='goalkeeper')){
    const previous=nativeSlides[defender.id]??null;
    const priorOpponent=previous?players.find(p=>p.id===previous.opponentId):null;
    const opponent=owner&&owner.team!==defender.team?owner:priorOpponent;
    const locked=isNativeRecoveryLocked(collectiveControl,defender.id,tick+1);
    const impact=collectiveControl?.shoulderByPlayer?.[defender.id];
    if(impact)nativeBalance[defender.id]=planShoulderBalanceRecovery(defender,{lastShoulder:impact},tick+1);
    if(!opponent)continue;
    const source={attackingSide:opponent.team,attacker:opponent,defender,ball:ballPosition,velocity:realBallVelocity,attackPolarity};
    const available=!!owner&&owner.id===opponent.id&&!locked;
    const sliding=available?planSlidingTackle(source):null;
    const planned=planNativeDefensiveIntervention({attacker:opponent,defender,ballPosition,ballVelocity:realBallVelocity,unavailable:locked,activeSlide:previous?.phase==='slide',available,sliding,attackPolarity,allowedFundamentals:defensiveMask});
    const contact=collectiveControl?.lastInterventions?.[defender.id]??null;
    const next=advanceSlidingTackle({tick:tick+1,previous,source,allowLaunch:permitsDefense('sliding-tackle')&&available&&planned?.decision.kind==='sliding-tackle',cancel:!available||!!previous&&previous.opponentId!==opponent.id,contact});
    if(next)nextNativeSlides[defender.id]=Object.freeze({...next,opponentId:previous?.opponentId??opponent.id});
    else if(available&&planned?.decision.kind==='shoulder-challenge')nextNativeShoulders[defender.id]=planned.shoulder;
   }
  }
  nativeSlides=Object.freeze(nextNativeSlides);nativeShoulders=Object.freeze(nextNativeShoulders);
  // Resolve carry only after higher-priority live movement decisions. Its
  // target, limits and emitted phase must all describe the same decision.
  const openCarryMotion={},opposedCarryMotion={},explicitLooseRecovery={},looseCarryContinuation={};
  let soleBrakeTrial=null;
   const requestProfile=p=>researchCarryAttributes!==null&&options.researchSoloCarryLockedPhase===undefined&&p.id===explicitCarryActorId;
   const planSharedCarryMotion=(p,previousCycle=lastSmallSidedMovementDecisions.find(d=>d.id===p.id&&d.tick===tick&&d.kind==='carry-ball')?.carryCycle??null)=>{
   const activePlayers=players.filter(q=>smallActive.has(q.id));
   const opponent=nearestNativeCarryOpponent(p,ball,activePlayers);
   const motion=planNativeOpenCarryMotion({player:p,ball,velocity:realBallVelocity,opponent,attackPolarity,
    previousPhase:previousNativeCarryPhase(lastSmallSidedMovementDecisions,p.id,tick),
    previousCycle,
    witnessTick:collectiveControl?.playerId===p.id?collectiveControl.sourceTick:null,
    ...(requestedCarry&&p.id===explicitCarryActorId?{carryIntent:requestedCarry,
     pendingReversal:requestedCarry.stop&&pendingCarryReversal!==null,
     priorBrakeApproach:requestedCarry.stop&&lastSmallSidedMovementDecisions.some(d=>d.id===p.id&&d.tick===tick&&d.kind==='approach-ball'&&d.carryRecoveryApproach===true)}:{}),
    ...(p.id===sprintPursuitRunner?.id&&options.researchSoloCarryLockedPhase!==undefined?{phase:options.researchSoloCarryLockedPhase,playerAttributes:researchCarryAttributes}:{}),
     ...(requestProfile(p)?{playerAttributes:researchCarryAttributes}:{})});
   if(motion)openCarryMotion[p.id]=motion;
   else{
    const opposed=planNativeOpposedCarryMotion({player:p,ball,velocity:realBallVelocity,opponent,attackPolarity});
    if(opposed)opposedCarryMotion[p.id]=opposed;
   }
  };
  if(sprintPursuitRunner&&!collectiveApproaches&&options.researchHistoricalCarryMotion!==true){
   // Same proposal as an unopposed collective carrier. Explicit research
   // can lock pace or vary lead; no ordinary LAB-specific movement.
   const motion=planNativeOpenCarryMotion({player:sprintPursuitRunner,ball,velocity:realBallVelocity,
    phase:currentSoloCarryPhase.phase,attackPolarity,
    ...(requestedCarry?{carryIntent:requestedCarry,pendingReversal:requestedCarry.stop&&pendingCarryReversal!==null}:{}),
    previousCycle:lastSmallSidedMovementDecisions.find(d=>d.id===sprintPursuitRunner.id&&d.tick===tick&&d.kind==='carry-ball')?.carryCycle??null,
    // The non-collective adapter has no collective control snapshot. Feed
    // its actual preceding shoe-authorized action to the same rolling cycle.
    // Explicit fixed/archived research keeps its original comparison.
    witnessTick:options.researchSoloCarryLockedPhase===undefined?
     nativeCarryActionWitnessTick(priorNativeAction,sprintPursuitRunner.id,tick):null,
    ...(researchCarryAttributes===null?{}:{playerAttributes:researchCarryAttributes}),
    ...(options.researchNativeFixedCarry===true?{sprintLeadM:options.researchSoloSprintPursuitLeadM??0,historicalFixedCarry:true}:{})});
   if(motion)openCarryMotion[sprintPursuitRunner.id]=motion;
  }
  if(collectiveApproaches){
   const activePlayers=players.filter(p=>smallActive.has(p.id));
   for(const p of activePlayers){
    const kind=collectiveApproaches[p.id]?.kind;
    const request=requestedCarry&&p.id===explicitCarryActorId?requestedCarry:null;
    const approach={player:p,ball:ballPosition,velocity:realBallVelocity,
     opponent:nearestNativeCarryOpponent(p,ball,activePlayers),control:collectiveControl,attackPolarity,
     carryAllowed:defensiveMask.includes('carry'),shotAllowed:defensiveMask.includes('shot'),
     ...(request?{carryIntent:request}:{}),
      ...(requestProfile(p)?{playerAttributes:researchCarryAttributes}:{}),
      previousCycle:lastSmallSidedMovementDecisions.find(d=>d.id===p.id&&d.tick===tick&&d.kind==='carry-ball')?.carryCycle??null};
    const previousDecision=lastSmallSidedMovementDecisions.find(d=>d.id===p.id&&d.tick===tick);
    const continuation=request&&!request.stop?nativeLooseCarryContinuation({...approach,previousDecision,tick,movementKind:kind}):null;
    // A resumed loose approach starts fresh acquisition geometry, not
    // the old strike state. The earlier witness is not a new contact.
    if(continuation&&previousDecision.kind==='approach-ball')
     approach.previousCycle=Object.freeze({phase:continuation.phase,stage:'acquire',witnessTick:continuation.witnessTick});
    const acquire=kind==='approach-ball'&&nativeLooseBallCarryIntent(approach);
    const priority={restartPlacement,recoveryLocked:isNativeRecoveryLocked(collectiveControl,p.id,tick+1),
     balance:nativeBalance[p.id],slide:nativeSlides[p.id],shoulder:nativeShoulders[p.id],deliveryPlan:nativeDeliveryPlans[p.id]};
    if(nativeCarryMotionHasPriority({movementKind:acquire?'carry-ball':kind,...priority})){
     planSharedCarryMotion(p,approach.previousCycle);
    }else if(continuation&&Math.hypot(realBallVelocity.x,realBallVelocity.y)>NATIVE_WITNESSED_CARRY_SPEED_MPS&&
       nativeCarryMotionHasPriority({movementKind:'carry-ball',...priority})){
     looseCarryContinuation[p.id]=continuation;
    }else if(kind==='approach-ball'&&request?.stop&&
       nativeCarryMotionHasPriority({movementKind:'carry-ball',...priority})){
     const recovery=planExplicitCarryLooseApproach(approach);
     if(recovery)explicitLooseRecovery[p.id]=recovery;
    }
   }
  }
  // A private, source-bound trial consumes the real previous paired step.
  // Normal Carry is unchanged when no trial is supplied. Use the same
  // canonical target/mover; a failed arrest returns to the old recovery.
  if(options.researchNativeSoleBrakeTrial===true&&smallActive.size===1&&priorSoleBrakeObservation){
   const actor=players.find(p=>p.id===priorSoleBrakeObservation.actorId);
   const prior=lastSmallSidedMovementDecisions.find(d=>d.id===actor?.id&&d.tick===tick)?.soleBrakeTrial??null;
   const motion=actor?openCarryMotion[actor.id]:null;
   if(motion&&(requestedCarry?.stop||prior?.dispatched)){
    soleBrakeTrial=advanceNativeSoleBrakeTrial({previous:prior,entry:soleBrakeEntry,
     sample:priorSoleBrakeObservation,player:actor,intent:requestedCarry,configuration:motion.configuration,tick});
    if(soleBrakeTrial?.dispatched){
     const u=soleBrakeTrial.heading,d=soleBrakeTrial.bodyDistance;
     const target=Object.freeze({x:actor.x+u.x*d,y:actor.y+u.y*d});
     openCarryMotion[actor.id]=Object.freeze({...motion,target,cycle:Object.freeze({...motion.cycle,
      target,stage:'acquire',strikeReady:false,brakeRequested:true,rearRecovery:false,turnContactHandoff:false})});
    }
   }
  }
  // A reachable rolling ball in the bounded keeper exercise uses the
  // same pursuit and stride as ordinary open play, not a through-ball
  // target that can keep a shoe pushing without independent contacts.
  if(keeperCloseDown&&realBallVelocity&&!priorKeeperRebound&&!restartPlacement){
   const runner=players.find(p=>p.id===smallSided.side+'-10');
   if(runner&&Math.hypot(runner.x-ball.x,runner.y-ball.y)<=1.15&&
    Math.hypot(realBallVelocity.x,realBallVelocity.y)>=0.35&&
    realBallVelocity.x*attackDirection(runner.team,attackPolarity)>0.15&&
    ballPosition.z<=0.23&&!nativeDeliveryPlans[runner.id])planSharedCarryMotion(runner);
  }
  nativeAttackPolarity=attackPolarity;
  const halfPreparation=restartPlacement?.periodRestart==='second-half';
  if(halfPreparation){
   const aligned=(p,x,y)=>Math.hypot(p.x-x,p.y-y)<=0.35&&Math.hypot(p.vx,p.vy)<=0.35;
   if(nativeHalfFormationPhase==='enter-lanes'&&players.every(p=>{
    const route=nativeHalfRoutes[p.id];return aligned(p,route.startX,route.laneY);
   }))nativeHalfFormationPhase='cross-field';
   if(nativeHalfFormationPhase==='cross-field'&&players.every(p=>{
    const route=nativeHalfRoutes[p.id];return aligned(p,route.endX,route.laneY);
   }))nativeHalfFormationPhase='restore-shape';
   if(nativeHalfFormationPhase==='restore-shape'&&nativeHalfFormationReady(players))
    nativeHalfFormationPhase='ready';
  }
  const halfReady=halfPreparation&&nativeHalfFormationPhase==='ready'&&nativeHalfFormationReady(players);
  const openingPreparation=restartPlacement?.periodRestart==='opening';
  const openingReady=openingPreparation&&nativeOpeningFormationReady(players);
  const runningIntent=runningActor?runningLabIntent(options.researchRunningScenario,options.researchRunningSide,tick):null;
  const targets=players.map(p=>{
   if(runningIntent)return p.id===runningActor?runningIntent.target:Object.freeze({x:p.x,y:p.y});
   if(restartPlacement){
    const at=restartPlacement.spot,dir=attackDirection(restartPlacement.assignedTeam,attackPolarity);
    if(p.id===restartPlacement.takerId&&restartPlacement.kind==='throw-in')return Object.freeze({x:clamp(at.x,-PLAYER_KINEMATIC_LIMITS.maxX,PLAYER_KINEMATIC_LIMITS.maxX),y:at.y-Math.sign(at.y)*0.85});
    if(p.id===restartPlacement.takerId&&(!halfPreparation||halfReady)&&(!openingPreparation||openingReady)){
     const destination=Object.freeze({x:clamp(at.x+dir*0.10,-PLAYER_KINEMATIC_LIMITS.maxX,PLAYER_KINEMATIC_LIMITS.maxX),y:clamp(at.y,-PLAYER_KINEMATIC_LIMITS.maxY,PLAYER_KINEMATIC_LIMITS.maxY)});
     // A staged opening taker returning from the opposing half can be
     // trapped behind an actor already at its own base. Reuse the same
     // collision-safe restart router while still remote from the ball.
     // Preserve the established final shoe approach and all take gates.
     const remoteOpeningReturn=openingPreparation&&p.x*dir>1&&Math.hypot(p.x-at.x,p.y-at.y)>2.2;
     return remoteOpeningReturn||['corner','goal-kick'].includes(restartPlacement.kind)?
      planNativeRestartTakerApproach(p,destination,players):destination;
    }
    // First align laterally at the original X, then traverse in separate
    // lanes, then restore the mirrored shape. No crossing traffic head-on.
    if(halfPreparation&&['enter-lanes','cross-field'].includes(nativeHalfFormationPhase)){
     const route=nativeHalfRoutes[p.id];
     return Object.freeze({x:nativeHalfFormationPhase==='enter-lanes'?route.startX:route.endX,y:route.laneY});
    }
    const base=INITIAL_PLAYERS.find(q=>q.id===p.id);
    const baseTarget=Object.freeze({x:attackPolarity*base.x,y:base.y});
    if(restartPlacement.kind==='throw-in'){
     const taker=players.find(q=>q.id===restartPlacement.takerId);
     return planNativeThrowInClearance(p,taker,baseTarget);
    }
    return baseTarget;
   }
   if(smallSided){
    // A genuine reduced-player session: only selected physical shoes can
    // touch the ball; all others retain their own base positions.
    if(!smallActive.has(p.id))
     return Object.freeze({x:p.baseX,y:p.baseY});
    if(directedDribble&&isDuelGettingUp(duelTransition,p.id,tick+1))return Object.freeze({x:p.x,y:p.y});
    if(shoulderBalance[p.id])return shoulderBalance[p.id].target;
    if(directedDribble&&(isShoulderCollecting(duelTransition,p.id,tick+1)||isSlideCollecting(duelTransition,p.id,tick+1))){
     const rival=players.find(q=>smallActive.has(q.id)&&q.id!==p.id);
     return routeDuelAroundOpponent(p,rival,planDuelRecoveryApproach(p,ball,realBallVelocity)).target;
    }
    if(directedDribble&&directedContactRelease?.targets[p.id]){
     if(p.id===directedContactRelease.primaryId&&tick>=directedContactRelease.approachAt)
      return dribbleReleaseApproach(p,ball,directedContactRelease);
     return directedContactRelease.targets[p.id];
    }
    if(directedDribble&&duelSlide?.actorId===p.id){
     if(duelSlide.phase==='slide')return duelSlide.plan.target;
     if(!duelSlide.canPursueDuringRecovery)return Object.freeze({x:p.x,y:p.y});
    }
    if(smallSided.firstTimeShot)return Object.freeze({x:p.baseX,y:p.baseY});
    if(smallSided.blockStart){
     if(p.id===smallSided.side+'-10')return blockState?.phase==='ready'?Object.freeze({x:smallSided.ball.x+(smallSided.side==='home'?0.10:-0.10),y:smallSided.ball.y}):Object.freeze({x:p.x,y:p.y});
     if(p.id===smallSided.opponent+'-2')return (defensiveDecision?.kind==='block'?blockApproach?.target:null)??(blockState?.phase==='blocked'?planDuelRecoveryApproach(p,ball,realBallVelocity):Object.freeze({x:p.x,y:p.y}));
    }
    if(smallSided.interceptionStart){
     if(p.id===smallSided.opponent+'-2'){
      if(['intercepted','collected'].includes(interceptionState?.phase))return planDuelRecoveryApproach(p,ball,realBallVelocity);
      if(interceptionState?.phase==='flight')return (defensiveDecision?.kind==='interception'?duelInterception?.target:null)??planDuelRecoveryApproach(p,ball,realBallVelocity);
      return Object.freeze({x:p.baseX,y:p.baseY});
     }
     if(p.id===smallSided.side+'-10'&&interceptionState?.phase==='ready')return Object.freeze({x:smallSided.ball.x+(smallSided.side==='home'?0.10:-0.10),y:smallSided.ball.y});
     return Object.freeze({x:p.baseX,y:p.baseY});
    }
    if(smallSided.id==='pass-pair'&&nativeDeliveryPlans[p.id]?.kind==='ground-receive-approach')return nativeDeliveryPlans[p.id].plan.target;
    if(p.id===smallSided.movingGroundReceiver?.receiverId)return movingGroundPassReleased?Object.freeze({x:p.x,y:p.y}):smallSided.movingGroundReceiver.target;
    if(['pass-pair','cross-pair','shot-solo'].includes(smallSided.id)){
     // Fixed receiving station and short approach to the INITIAL ball.
     return p.id===smallSided.side+'-10'?
      Object.freeze({x:smallSided.ball.x+(smallSided.side==='home'?0.10:-0.10),
       y:smallSided.ball.y}):
      Object.freeze({x:p.baseX,y:p.baseY});
    }
    if(collectiveApproaches&&p.role==='goalkeeper'){
     if(collectiveControl?.keeperHold?.keeperId===p.id)return Object.freeze({x:p.x,y:p.y});
     const rival=players.filter(q=>smallActive.has(q.id)&&q.team!==p.team).sort((a,b)=>Math.hypot(a.x-ball.x,a.y-ball.y)-Math.hypot(b.x-ball.x,b.y-ball.y)||a.id.localeCompare(b.id))[0];
     const delivery=collectiveControl?.delivery;
     const high=delivery?.team!==p.team&&(delivery?.kind==='cross'||delivery?.lofted===true)?planNativeKeeperHighIntercept(p,ballPosition,realBallVelocity,attackPolarity):null;
     if(high)return high.target;
     const close=delivery?.kind!=='shot'?planNativeKeeperCloseDown(p,rival,ballPosition,realBallVelocity,attackPolarity):null;
     return close??goalkeeperPosition(p.team,ball,attackPolarity);
    }
    if(p.id===smallSided.opponent+'-1'){
     const baseline=goalkeeperPosition(p.team,ball);
     if(collectiveApproaches)return baseline;
     const attacker=players.find(a=>a.id===smallSided.side+'-10');
     if(keeperCloseDown){
      const challenge=keeperDuelCloseDownTarget(smallSided.side,p,attacker,
       ballPosition,realBallVelocity);
      if(challenge)return challenge;
     }
     return smallSided.id==='keeper-1v1'?
      keeperDuelGoalkeeperTarget(smallSided.side,smallSided.variantIndex,
       attacker,ball,baseline):baseline;
    }
    if(collectiveApproaches?.[p.id]){
     if(nativeBalance[p.id])return nativeBalance[p.id].target;
     if(isDuelGettingUp(collectiveControl,p.id,tick+1))return Object.freeze({x:p.x,y:p.y});
     const slide=nativeSlides[p.id];
     if(slide?.phase==='slide')return slide.plan.target;
     if(slide?.phase==='recovery'&&!slide.canPursueDuringRecovery)return Object.freeze({x:p.x,y:p.y});
     if(nativeShoulders[p.id])return nativeShoulders[p.id].target;
    }
    if(nativeDeliveryPlans[p.id]?.plan?.target)return nativeDeliveryPlans[p.id].plan.target;
    if(openCarryMotion[p.id])return openCarryMotion[p.id].target;
    if(opposedCarryMotion[p.id])return opposedCarryMotion[p.id].target;
    if(explicitLooseRecovery[p.id])return explicitLooseRecovery[p.id].target;
    if(collectiveApproaches?.[p.id])return collectiveApproaches[p.id].target;
    const attack=smallSided.side==='home'?1:-1;
    if(duelActors){
     if(duelShoulder?.actorId===p.id)return duelShoulder.target;
     if(duelInterception?.actorId===p.id)return duelInterception.target;
     if(duelAlignment)return duelAlignment[p.id].target;
     if(looseApproaches)return looseApproaches[p.id].target;
     const {attacker,defender,attackingSide}=duelActors;
     return p.id===attacker.id?(duelActors.candidateId===p.id?planDuelRecoveryApproach(p,ball,realBallVelocity):
      directedDribbleApproachTarget(p,ball,realBallVelocity,attackingSide,defender)):
      planDribbleDefender({attackingSide,attacker,defender,ballPosition:ball,ballVelocity:realBallVelocity}).target;
    }
    if(p.team===smallSided.side){
     if(p.id===smallSided.side+'-10')
      return smallSided.id==='keeper-1v1'?
       (priorKeeperRebound?keeperDuelReboundTarget(smallSided.side,smallSided.variantIndex,p,ball,realBallVelocity):
        keeperDuelAttackerTarget(smallSided.side,smallSided.variantIndex,p,ball)):
       Object.freeze({x:ball.x+attack*(smallSided.id==='carry-solo'?
        nativeFixedOffset??currentSoloCarryPhase.ballTargetOffsetM:
        smallSided.id==='dribble-1v1'?-0.40:-0.08),y:ball.y});
     const wing=p.id.endsWith('-9')?-1:1;
     return Object.freeze({x:clamp(ball.x-attack*3,
      -PLAYER_KINEMATIC_LIMITS.maxX,PLAYER_KINEMATIC_LIMITS.maxX),
      y:clamp(ball.y+wing*5,-PLAYER_KINEMATIC_LIMITS.maxY,
       PLAYER_KINEMATIC_LIMITS.maxY)});
    }
    const lane=p.id.endsWith('-3')?-3:p.id.endsWith('-4')?4:0;
    return Object.freeze({x:clamp(ball.x+attack*1.2,
     -PLAYER_KINEMATIC_LIMITS.maxX,PLAYER_KINEMATIC_LIMITS.maxX),
     y:clamp(ball.y+lane,-PLAYER_KINEMATIC_LIMITS.maxY,
      PLAYER_KINEMATIC_LIMITS.maxY)});
   }
   if(b06bGoalKickoffTarget&&p.id===b06bGoalKickoffTarget.team+'-10')
    return Object.freeze({x:p.team==='home'?0.15:-0.15,y:0});
   // H2b2a DEV mini-research: when the other team took an original
   // goal kickoff, its forward may otherwise occupy the centre at
   // HALF-TIME and physically block the authentic AWAY #10 shoe.
   // Vacate that lane through NORMAL original acceleration/turning and
   // player separation; never teleport or force a collision event.
   if(options.researchB06bGoalRestartEnabled===true&&
      options.researchB06bHalftimeTick!==undefined&&
      tick>=Math.max(120,options.researchB06bHalftimeTick-240)&&
      p.id==='home-10'&&!b06bGoalKickoffTarget)
    return Object.freeze({x:-4,y:3});
   if(options.researchB06bHalftimeTick!==undefined&&
      tick>=options.researchB06bHalftimeTick&&p.id==='away-10')
    return Object.freeze({x:-0.15,y:0});
   if(b05bStandby&&p.id===b05bStandby.takerId){
    // Before-tick-zero original #9 holds a real tactical standby
    // destination. Kinematics and native Rapier foot contacts remain
    // the source; no player is moved directly when play stops.
    const original=b05bStandby.players.find(q=>q.id===p.id);
    return Object.freeze({x:original.x,y:original.y});
   }
   if(options.researchGoalkeeperSaveSide===p.team&&
      p.role==='goalkeeper'){
    goalkeeperDiveIntent=chooseBasicGoalkeeperDiveTarget({
     keeper:p,ballPosition,ballVelocity:realBallVelocity
    });
    if(goalkeeperDiveIntent){
     goalkeeperDiveIntentTicks++;
     // Returns only a target. The unchanged original mover still enforces
     // speed, acceleration, turn-rate and 0.98m physical-player spacing.
     return Object.freeze({
      x:goalkeeperDiveIntent.x,y:goalkeeperDiveIntent.y
     });
    }
   }
   if(options.researchControlChallengerReach===true&&
      p.id===((options.researchControlSide??'home')==='home'?
       'away-7':'home-7')){
    const realReach=chooseOriginalOpponentBallReachM32({
     challenger:p,ball,actualReceiverTap:priorRealTap,
     actualPass:priorRealPass,
     receiverTeam:options.researchControlSide??'home',
     active:m32BallReachLast!==null
    });
    m32BallReachLast=realReach;
    if(realReach){
     m32BallReachActiveTicks++;
     if(m32ChallengerReachedTick===null)m32ChallengerReachedTick=tick+1;
     const measuredGap=Math.hypot(p.x-ball.x,p.y-ball.y);
     m32ClosestTruePlayerBallGapM=m32ClosestTruePlayerBallGapM===null?
      measuredGap:Math.min(measuredGap,m32ClosestTruePlayerBallGapM);
     // Never alter actual x/y here. Original acceleration, turning, hard
     // 0.98m body separation and Rapier shoe step remain the ONLY physics.
     return Object.freeze({x:realReach.x,y:realReach.y});
    }
   }
   // M8 only: true 60Hz acceleration, orientation and separation.
   if(options.researchBodyEncounter===true){
    const target=researchBodyEncounterTarget(p.id);
    if(target)return target;
   }
   if(receiverApproaching&&
      p.id===(options.researchControlSide??'home')+'-9')
    return Object.freeze({x:ball.x,y:ball.y});
   if(opponentApproaching&&p.id==='away-7')
    return Object.freeze({x:ball.x,y:ball.y});
   const screen=nextScreens[p.team];
   const observedOpponent=screen?.defenderId===p.id?
     players.find(other=>other.id===screen.opponentId):null;
   const space=nextSupports[p.team];
   const supportTarget=space?.playerId===p.id?space.target:null;
   const recovery=nextRecoveries[p.team];
   const recoveryOpponent=recovery?.playerIds.includes(p.id)?
     players.find(other=>other.id===recovery.opponentId):null;
   const pressing=p.id===nextPressers.home||p.id===nextPressers.away;
   const covering=p.id===nextCoverers.home||p.id===nextCoverers.away;
   const secondary=nextSecondaryPress[p.team]?.playerId===p.id?
    nextSecondaryPress[p.team]:null;
   if(secondary){
    // Same original acceleration/turn/shoe/separation/Rapier authority.
    if(p.id in lineOffsets)
     lineOffsets[p.id]=Object.freeze({x:0,y:0});
    if(p.id in clearanceNeighbors){
     nextClearanceNeighbors[p.id]=null;
     clearCrossing(p);
     releaseDetour(p);
    }
    return secondary.target;
   }
   const balance=nextBalances[p.team];
   const balanceOpponent=balance?.playerId===p.id?
     players.find(other=>other.id===balance.opponentId):null;
   const normal=tacticalTarget(p,ball,pressing,covering,
     observedOpponent,supportTarget,balanceOpponent,
     Boolean(pressing&&currentOpposingContest?.active));
   if(!(p.id in lineOffsets)){
    // Free forwards also maintain space; keepers and higher-priority
    // support, pressing and covering already returned their own target.
    if(p.role==='forward'&&!pressing&&!covering&&!supportTarget)
     return detourTarget(p,applyClearance(p,normal));
    if(p.role!=='goalkeeper'){
     nextClearanceNeighbors[p.id]=null;
     clearCrossing(p);
    }
    if(p.id in detourBlockers)releaseDetour(p);
    return normal;
   }
   // Higher-priority assignments immediately cancel residual recovery
   // intent; never damp pressing, cover, screening, balance or support.
   if(pressing||covering||observedOpponent||supportTarget||balanceOpponent){
    lineOffsets[p.id]=Object.freeze({x:0,y:0});
    nextClearanceNeighbors[p.id]=null;
    clearCrossing(p);
    releaseDetour(p);
    return normal;
   }
   // Soft compactness is sampled only from REAL teammates, and
   // applied only to unassigned defenders/midfielders. A screen still
   // exclusively controls the recovery offset; compactness does not
   // count as a new or persisting observed opponent.
   const compact=lineCohesionTarget(normal,p.team,p.role,cohesion[p.team]);
   const intended=recoveryOpponent?
     coordinatedLineTarget(compact,p.team,p.role,recoveryOpponent):compact;
   const next=advanceLineIntentOffset(lineOffsets[p.id],{
    x:intended.x-compact.x,y:intended.y-compact.y
   });
   lineOffsets[p.id]=next;
   const maxX=PLAYER_PITCH.lengthM/2-PLAYER_RADIUS_M;
   const maxY=PLAYER_PITCH.widthM/2-PLAYER_RADIUS_M;
   const recovered={x:clamp(compact.x+next.x,-maxX,maxX),
    y:clamp(compact.y+next.y,-maxY,maxY)};
   // A single secondary clearance intent comes AFTER current real-threat
   // recovery and line cohesion. It never displaces dedicated duties.
   return detourTarget(p,applyClearance(p,recovered));
  });
  detourRejoin=Object.freeze({
   home:Object.freeze({blocked:blockedRejoinsThisTick.home}),
   away:Object.freeze({blocked:blockedRejoinsThisTick.away})
  });
  handoffCrowding=Object.freeze({
    home:Object.freeze({blocked:crowdedHandoffsThisTick.home,
     cancelled:handoffCrowdingCancels.home}),
    away:Object.freeze({blocked:crowdedHandoffsThisTick.away,
     cancelled:handoffCrowdingCancels.away})
   });
   // Capture current actual XY and this SAME tick's real chosen target;
  // only a shorter actual physical distance to that waypoint counts.
  const detourStartXY=new Map(players.filter(p=>detourBlockers[p.id]!=null)
   .map(p=>[p.id,Object.freeze({
    x:p.x,y:p.y,waypoint:targets[players.indexOf(p)]
   })]));
  // Per-actor actual body limits are recorded with the same-tick movement
  // decision, so native feedback and observation validate the same bounds.
  const goalMouthLimits=new Map();
  const ordinaryRunningIntensities=new Map();
  const selectedShieldingWaypoints=new Map();
  for(let i=0;i<players.length;i++){
   const p=players[i],target=targets[i];
    if(runningActor&&p.id!==runningActor)continue;
   const recoveringDribbleBall=!collectiveApproaches&&(smallSided?.id==='dribble-1v1'||smallSided?.id==='carry-solo')&&
     (duelActors?p.id===duelActors.attacker.id:p.id===smallSided.side+'-10')&&
     Math.hypot(ball.x-p.x,ball.y-p.y)>1.5;
   const sliding=nativeSlides[p.id]?.phase==='slide'||directedDribble&&!directedContactRelease&&duelSlide?.actorId===p.id&&duelSlide.phase==='slide';
   const shoulderPursuit=duelShoulder?.actorId===p.id&&Math.hypot(ball.x-p.x,ball.y-p.y)>1.25;
   const recoveringEffective=directedDribble&&!directedContactRelease&&duelActors.candidateId===p.id&&
    duelTransition?.lastIntervention?.actorId===p.id&&duelTransition.lastIntervention.effective&&
    tick-duelTransition.lastIntervention.tick<=90&&
    (duelSlide?.actorId!==p.id||duelSlide.canPursueDuringRecovery);
   const loosePursuit=looseDuel&&smallActive.has(p.id)&&!directedContactRelease&&
    (duelSlide?.actorId!==p.id||duelSlide.canPursueDuringRecovery);
   const gettingUp=directedDribble&&isDuelGettingUp(duelTransition,p.id,tick+1)||!!collectiveApproaches&&isDuelGettingUp(collectiveControl,p.id,tick+1);
   const balance=nativeBalance[p.id]??shoulderBalance[p.id];
   const shoulderCollection=directedDribble&&(isShoulderCollecting(duelTransition,p.id,tick+1)||isSlideCollecting(duelTransition,p.id,tick+1));
   const limits=gettingUp?{...D01_KINEMATIC_LIMITS,braking:15}:balance?{...D01_KINEMATIC_LIMITS,maxSpeed:balance.maxSpeed,acceleration:12,braking:32}:shoulderCollection?D09_RECOVERY_KINEMATIC_LIMITS:sliding?D08_SLIDE_KINEMATIC_LIMITS:(recoveringEffective||loosePursuit)?D09_RECOVERY_KINEMATIC_LIMITS:(shoulderPursuit||blockApproach?.actorId===p.id||duelInterception?.actorId===p.id||smallSided?.interceptionStart&&p.id===smallSided.opponent+'-2')?D01_CHASE_KINEMATIC_LIMITS:openCarryMotion[p.id]?soloKinematicLimits(openCarryMotion[p.id].configuration,!!openCarryMotion[p.id].cycle):explicitLooseRecovery[p.id]?soloKinematicLimits(explicitLooseRecovery[p.id].configuration,true):!collectiveApproaches&&smallSided?.id==='carry-solo'&&smallActive.has(p.id)?
     // The old generic 6m/s/9m/s² recovery overrides the fixed phase
     // whenever a strong Sprint push opens a >1.5m gap, making Sprint
     // look like Moderate. Fixed DEV LABs keep their own bounded phase
     // limits even while chasing the real, freely rolling Rapier ball.
     options.researchSoloCarryLockedPhase!==undefined?
      soloKinematicLimits(currentSoloCarryPhase,options.researchHistoricalCarryMotion!==true&&options.researchNativeFixedCarry!==true):
      recoveringDribbleBall?D01_CHASE_KINEMATIC_LIMITS:
       soloKinematicLimits(currentSoloCarryPhase,options.researchHistoricalCarryMotion!==true&&options.researchNativeFixedCarry!==true):
    !collectiveApproaches&&smallSided?.id==='dribble-1v1'&&smallActive.has(p.id)?
     recoveringDribbleBall?D01_CHASE_KINEMATIC_LIMITS:D01_KINEMATIC_LIMITS:
     PLAYER_KINEMATIC_LIMITS;
    // Ordinary native support/cover/press only. Contact approach, carry,
    // special delivery, restart, recovery and keeper duties retain priority.
    const ordinaryIntensity=!runningIntent&&!restartPlacement&&collectiveApproaches&&smallActive.has(p.id)&&
     p.role!=='goalkeeper'&&limits===PLAYER_KINEMATIC_LIMITS&&!openCarryMotion[p.id]&&!opposedCarryMotion[p.id]&&
     !nativeDeliveryPlans[p.id]&&!nativeSlides[p.id]&&!nativeShoulders[p.id]&&
     !isNativeRecoveryLocked(collectiveControl,p.id,tick+1)?
     ordinaryOffBallRunningIntensity(collectiveApproaches[p.id]?.kind,Math.hypot(target.x-p.x,target.y-p.y)):null;
    if(ordinaryIntensity)ordinaryRunningIntensities.set(p.id,ordinaryIntensity);
    const baseLimits=runningIntent?referenceRunningLimits(runningIntent.intensity,PLAYER_KINEMATIC_LIMITS):restartPlacement?PLAYER_KINEMATIC_LIMITS:ordinaryIntensity?referenceRunningLimits(ordinaryIntensity,limits):p.id===smallSided?.movingGroundReceiver?.receiverId&&!movingGroundPassReleased?referenceRunningLimits('slow',limits):limits;
    const maxX=smallSided&&smallActive.has(p.id)?
     nativeCarryBodyMaxX({player:p,ball,target,polarity:attackPolarity,
      carryActive:!restartPlacement&&!!openCarryMotion[p.id]?.cycle}):baseLimits.maxX;
    if(maxX>PLAYER_KINEMATIC_LIMITS.maxX+1e-8)goalMouthLimits.set(p.id,maxX);
    const free=advanceFreePlayerKinematics(p,target,maxX>baseLimits.maxX+1e-8?{...baseLimits,maxX}:baseLimits);
    const shielding=nativeShieldingWaypointWitness(target);
    if(shielding?.actorId===p.id&&!restartPlacement&&!gettingUp&&!balance&&!sliding&&!shoulderCollection&&!loosePursuit&&!recoveringEffective)
     selectedShieldingWaypoints.set(p.id,shielding);
   const shoe=lastNativeShoeFrame?.[i];
   if(shoe&&shoe.id!==p.id)
    throw new TypeError('M16 original shoe/player order mismatch');
   const candidate=shoe?projectNativeShoeBodyStep(p,shoe,free,{
    // The 8m/s global frame validator is not permission to accelerate
    // legacy duties or native body feedback beyond their old envelope.
    dt:PLAYER_DT,maxSpeed:Math.max(PLAYER_KINEMATIC_LIMITS.maxSpeed,baseLimits.maxSpeed,Math.hypot(p.vx,p.vy))
   }):free;
   if(shoe&&candidate.clippedM>1e-10)shoePositionClamps++;
   // Solo Carry physically has ONE actor. Inactive canonical identities
   // preserve schema/ordered IDs but are not obstacles on this pitch.
   // Every other LAB keeps the canonical 22-body separation unchanged.
   const findBlocker=()=>players.find(other=>other!==p&&
     (!runningActor||other.id===runningActor)&&
      (smallSided?.id!=='carry-solo'||smallActive.has(other.id))&&
     (candidate.x-other.x)**2+(candidate.y-other.y)**2<
      PLAYER_MIN_SEPARATION_M**2-1e-9);
   const commitMovement=blocker=>{
   // Genuine selected actors still reject same-world physical overlaps.
   p.blockedBy=blocker?.id??null;
   if(blocker){p.vx=0;p.vy=0;}
   else{p.x=candidate.x;p.y=candidate.y;p.vx=candidate.vx;p.vy=candidate.vy;}
   const keeperDuel=collectiveApproaches?p.role==='goalkeeper'&&smallActive.has(p.id):(smallSided?.id==='keeper-1v1'||smallSided?.blockStart)&&p.id===smallSided.opponent+'-1';
   const duelBallGap=Math.hypot(ball.x-p.x,ball.y-p.y);
   const detouring=duelAlignment?.[p.id]?.detour===true&&!directedContactRelease&&duelSlide?.actorId!==p.id;
   const faceDuelBall=directedDribble&&smallActive.has(p.id)&&duelBallGap<1.65&&
    (!detouring||duelBallGap<0.70||Math.hypot(p.vx,p.vy)<0.15);
   const receivingFacing=groundReceivingFacing.get(p.id);
   const faceIncomingGroundBall=!!receivingFacing&&!restartPlacement&&!gettingUp&&!balance&&!sliding&&!nativeShoulders[p.id]&&!shoulderCollection&&!openCarryMotion[p.id]&&!opposedCarryMotion[p.id]&&duelBallGap>1e-6&&
    (!nativeDeliveryPlans[p.id]||nativeDeliveryPlans[p.id].kind==='ground-receive-approach'&&target===nativeDeliveryPlans[p.id].plan.target);
   if(faceIncomingGroundBall)selectedGroundReceivingFacing.set(p.id,Object.freeze({...receivingFacing,ball:Object.freeze({x:ball.x,y:ball.y}),source:'native-ground-receiver-face-live-ball'}));
   const wantedFacing=restartPlacement&&p.id===restartPlacement.takerId&&duelBallGap<1.65?
    advancePlayerOrientation(p.facingRad,ball.x-p.x,ball.y-p.y,PLAYER_KINEMATIC_LIMITS):keeperDuel?
    advanceGoalkeeperBallOrientation(p,ball,PLAYER_KINEMATIC_LIMITS):
    // A close rear recovery may require a short backward/side step.
    // Keep eyes and the shoe approach toward the actual sphere, not
    // the retreat direction. Carry can retain that same orientation
    // through a strike against the live roll; normal running is unchanged.
    (openCarryMotion[p.id]?.cycle?.rearRecovery===true||
     openCarryMotion[p.id]?.cycle?.faceBall===true||
     openCarryMotion[p.id]?.cycle?.turnContactHandoff===true)&&duelBallGap>.12?
     advancePlayerOrientation(p.facingRad,ball.x-p.x,ball.y-p.y,PLAYER_KINEMATIC_LIMITS):
    (faceIncomingGroundBall||faceDuelBall)?advancePlayerOrientation(p.facingRad,ball.x-p.x,ball.y-p.y,PLAYER_KINEMATIC_LIMITS):
    advancePlayerOrientation(p.facingRad,p.vx,p.vy,PLAYER_KINEMATIC_LIMITS);
   if(shoe){
    const facing=projectNativeShoeBodyFacing(
     p.facingRad,shoe.facingRad,wantedFacing,
     PLAYER_TURN_RAD_PER_S*PLAYER_DT);
    if(facing.clippedRad>1e-10)shoeHeadingClamps++;
    p.facingRad=facing.facingRad;
   }else p.facingRad=wantedFacing;
   };
   commitMovement(findBlocker());
  }
  if(lastNativeShoeFrame!==null)
   lastNativeShoeFrame=players.map(p=>
    options.researchSmallSidedBodyFeedback===true&&
    !smallActive.has(p.id)?null:Object.freeze({
     id:p.id,x:p.x,y:p.y,facingRad:p.facingRad
    }));
  // Evaluate progress only after the existing hard kinematic collision
  // guard. A failed path is dropped and enters the ME-PLAYER-18 cooldown.
  for(const p of players){
   if(!(p.id in detourProgress)||detourBlockers[p.id]===null)continue;
   const start=detourStartXY.get(p.id);
   if(!start)continue; // just activated after physics in the previous tick
   const measured=measureObservedDetourAdvance(start,p,start.waypoint);
   detourProgress[p.id]=advanceObservedDetourProgress(
    detourProgress[p.id],measured.advanceM);
   const offCourse=measured.movedM>=
    PLAYER_DETOUR_OFF_COURSE_MIN_MOVEMENT_M&&
    measured.advanceM<PLAYER_DETOUR_PROGRESS_MIN_STEP_M;
   detourLastMovement[p.id]=Object.freeze({offCourse});
   if(measured.awayM>=PLAYER_DETOUR_PROGRESS_MIN_STEP_M)
    detourBackwardTicks[p.team]++;
   if(shouldAbortObservedDetour(detourProgress[p.id])){
    releaseDetour(p);
    stallEvidence[p.id]=Object.freeze({blockerId:null,ticks:0});
    detourAbandons[p.team]++;
   }
  }
  // Confirmation consumes only the just-observed hard collision result.
  // A new obstruction must last 12 consecutive ticks for a free outfielder.
  for(const p of players){
   if(!(p.id in detourBlockers))continue;
   if(!freeOutfielderIds.has(p.id)){
    stallEvidence[p.id]=Object.freeze({blockerId:null,ticks:0});
    releaseDetour(p);
    continue;
   }
   const sameSideBlocker=players.find(q=>
    q.id===p.blockedBy&&q.team===p.team);
   stallEvidence[p.id]=advanceObservedStall(stallEvidence[p.id],
    sameSideBlocker?.id??null);
   if(detourBlockers[p.id]===null&&sameSideBlocker&&
    stallEvidence[p.id].ticks===PLAYER_STALL_CONFIRM_TICKS&&
    !(detourCooldown[p.id].blockerId===sameSideBlocker.id&&
      detourCooldown[p.id].remaining>0)){
    // The target was already determined from this tick's actual teammate
    // data. Side selection is made ONCE, using the new real body positions.
    const side=selectObservedDetourSide(targets[players.indexOf(p)],
     p,sameSideBlocker,players);
    if(side!==null){
     detourBlockers[p.id]=sameSideBlocker.id;
     detourSides[p.id]=side;
     rejoinHandoffTicks[p.id]=0;
     detourActivations[p.team]++;
     if(side!==(p.id<sameSideBlocker.id?1:-1))
      alternateDetourRoutes[p.team]++;
    }
   }
  }
  for(const p of players){
   if(!(p.id in clearanceNeighbors))continue;
   if(clearanceNeighbors[p.id]!==nextClearanceNeighbors[p.id])
    clearanceSwitches[p.team]++;
  }
  clearanceNeighbors=nextClearanceNeighbors;
  activeCrossingIds=nextActiveCrossingIds;
  crossingIntent=Object.freeze({
   home:Object.freeze({...crossingSummary.home}),
   away:Object.freeze({...crossingSummary.away})
  });
  if(pressers.home!==nextPressers.home)pressSwitches.home++;
  if(pressers.away!==nextPressers.away)pressSwitches.away++;
  if(options.researchSecondaryPressSupport===true){
   for(const team of ['home','away']){
    if(secondaryPressSupport[team]?.playerId!==
       nextSecondaryPress[team]?.playerId||
       secondaryPressSupport[team]?.opponentId!==
       nextSecondaryPress[team]?.opponentId)
     secondaryPressSwitches[team]++;
    if(nextSecondaryPress[team])secondaryPressActiveTicks[team]++;
   }
  }
  secondaryPressSupport=nextSecondaryPress;
  if(coverers.home!==nextCoverers.home)coverSwitches.home++;
  if(coverers.away!==nextCoverers.away)coverSwitches.away++;
  for(const team of ['home','away']){
   const previous=screens[team],current=nextScreens[team];
   if(previous?.defenderId!==current?.defenderId||
      previous?.opponentId!==current?.opponentId)screenSwitches[team]++;
  }
  for(const team of ['home','away']){
   const previous=supports[team],current=nextSupports[team];
   if(previous?.playerId!==current?.playerId||
      previous?.lane!==current?.lane)supportSwitches[team]++;
  }
  for(const team of ['home','away']){
   if(recoveries[team]?.opponentId!==nextRecoveries[team]?.opponentId)
    recoverySwitches[team]++;
  }
  for(const team of ['home','away']){
   if(balances[team]?.playerId!==nextBalances[team]?.playerId||
      balances[team]?.opponentId!==nextBalances[team]?.opponentId)
    balanceSwitches[team]++;
  }
  if(smallSided)lastSmallSidedMovementDecisions=Object.freeze(players
   .filter(p=>smallActive.has(p.id)).map(p=>{
    const target=targets[players.indexOf(p)];
    const kind=(collectiveApproaches&&p.role==='goalkeeper'?'goalkeeping':null)??(collectiveApproaches?.[p.id]&&(isDuelGettingUp(collectiveControl,p.id,tick+1)?'getting-up':nativeShoulders[p.id]?'shoulder-challenge':nativeSlides[p.id]?.phase==='slide'?'press-ball':null)||null)??(nativeDeliveryPlans[p.id]?.kind==='block'?'block-shot':nativeDeliveryPlans[p.id]?.kind==='interception'?'intercept-ball':nativeDeliveryPlans[p.id]?.kind==='aerial-approach'?'aerial-approach':nativeDeliveryPlans[p.id]?.kind==='ground-receive-approach'&&target===nativeDeliveryPlans[p.id].plan.target?'ground-receive-approach':null)??(openCarryMotion[p.id]||opposedCarryMotion[p.id]?'carry-ball':null)??collectiveApproaches?.[p.id]?.kind??(smallSided.blockStart&&p.id===smallSided.opponent+'-2'?(blockState?.phase==='blocked'?'press-ball':'block-shot'):smallSided.interceptionStart&&p.id===smallSided.opponent+'-2'?(interceptionState?.phase==='flight'?'intercept-ball':['intercepted','collected'].includes(interceptionState?.phase)?'carry-ball':'press-ball'):duelActors?(isDuelGettingUp(duelTransition,p.id,tick+1)?'getting-up':duelShoulder?.actorId===p.id&&duelShoulder.sideOn?'shoulder-challenge':duelInterception?.actorId===p.id?'intercept-ball':duelTransition?.profile==='mixed'&&duelTransition.ballControl?.kind==='loose'?'press-ball':p.id===duelActors.attacker.id?'carry-ball':'press-ball'):p.id===smallSided.opponent+'-1'?'goalkeeping':
     p.team!==smallSided.side?'press-ball':
     p.id===smallSided.side+'-10'?
      ((smallSided.id==='dribble-1v1'||smallSided.id==='carry-solo'||openCarryMotion[p.id]||opposedCarryMotion[p.id])?'carry-ball':'approach-ball'):
      p.id===smallSided.movingGroundReceiver?.receiverId&&!movingGroundPassReleased?'support-run':['pass-pair','cross-pair','shot-solo'].includes(smallSided.id)?'hold-pass-target':'support-run');
    return Object.freeze({
     tick:tick+1,id:p.id,team:p.team,kind,
     ...(kind==='ground-receive-approach'?{groundLeadApproach:nativeDeliveryPlans[p.id].plan}:{}),
     ...(selectedGroundReceivingFacing.has(p.id)?{groundReceivingFacing:selectedGroundReceivingFacing.get(p.id)}:{}),
     ...(kind==='carry-ball'&&selectedShieldingWaypoints.has(p.id)?{shieldingWaypoint:Object.freeze({tick:tick+1,...selectedShieldingWaypoints.get(p.id),source:'selected-native-shielding-waypoint'})}:{}),
     ...(shoulderBalance[p.id]?{shoulderBalanceRecovery:true,shoulderBalancePhase:shoulderBalance[p.id].phase}:{}),
     ...(isShoulderCollecting(duelTransition,p.id,tick+1)?{shoulderCollection:true}:{}),
     ...(defensiveDecision?.actorId===p.id?{defensiveIntervention: defensiveDecision.kind}:{}),
     ...(duelAlignment?{postContactAlignment:true,alignmentDetour:duelAlignment[p.id].detour&&!directedContactRelease&&duelSlide?.actorId!==p.id}:{}),
     ...(openCarryMotion[p.id]?.carryIntent?{carryPhase:openCarryMotion[p.id].phase}:!collectiveApproaches&&smallSided.id==='carry-solo'?{carryPhase:currentSoloCarryPhase.phase}:openCarryMotion[p.id]?{carryPhase:openCarryMotion[p.id].phase}:opposedCarryMotion[p.id]?{carryPhase:opposedCarryMotion[p.id].phase}:
      !collectiveApproaches&&smallSided.id==='dribble-1v1'&&realBallVelocity&&nativeCarryMotionHasPriority({movementKind:kind,recoveryLocked:isDuelGettingUp(duelTransition,p.id,tick+1),balance:shoulderBalance[p.id],slide:duelSlide?.actorId===p.id?duelSlide:null,shoulder:duelShoulder?.actorId===p.id?duelShoulder:null,deliveryPlan:duelInterception?.actorId===p.id?duelInterception:null})?
       {carryPhase:selectNativeOpenCarryPhase({playerSpeedMps:Math.hypot(p.vx,p.vy),ballSpeedMps:Math.hypot(realBallVelocity.x,realBallVelocity.y),ballGapM:Math.hypot(p.x-ball.x,p.y-ball.y)})}:{}),
     ...(openCarryMotion[p.id]?.cycle?{carryCycle:openCarryMotion[p.id].cycle}:{}),
     ...(openCarryMotion[p.id]?.carryIntent?{carryIntent:openCarryMotion[p.id].carryIntent}:{}),
     ...(explicitLooseRecovery[p.id]?{carryRecoveryApproach:true}:{}),
     ...(kind==='approach-ball'&&looseCarryContinuation[p.id]?{carryLooseContinuation:looseCarryContinuation[p.id]}:{}),
     ...(p.id===explicitCarryActorId&&soleBrakeEntry!==null?{soleBrakeEntry}:{}),
     ...(p.id===priorSoleBrakeObservation?.actorId&&soleBrakeTrial!==null?{soleBrakeTrial}:{}),
     ...(goalMouthLimits.has(p.id)?{goalMouthBodyLimitM:goalMouthLimits.get(p.id)}:{}),
     ...(ordinaryRunningIntensities.has(p.id)?{runningIntensity:ordinaryRunningIntensities.get(p.id)}:{}),
     target:Object.freeze({x:target.x,y:target.y}),
     speedMps:Math.hypot(p.vx,p.vy),
     blockedBy:p.blockedBy??null,
     originalCanonicalMover:true,readOnly:true,
     actionConfirmed:false
    });
   }));
  tick+=1;lastBall=ball;pressers=nextPressers;coverers=nextCoverers;
  screens=nextScreens;supports=nextSupports;recoveries=nextRecoveries;
  balances=nextBalances;lineResponses=nextLineResponses;
  return snapshot();
 }
 // M13: independent unstaged physical feedback, strictly opt-in and
 // completely isolated from M8's staged body-encounter authority.
 // The input must originate from the same original Rapier World and its
 // sole current event queue; no synthetic pair or stale START is accepted.
 function reconcileUnstagedNativeBodyResponse(native){
  if(options.researchUnstagedNativeBodyFeedback!==true||
     native?.tick!==tick||tick<=0||
     lastFeedbackReconciledTick!==tick-1||
     lastFeedbackSource?.nextTick!==tick||
     native.sameOriginalRapierBallWorld!==true||
     native.unstagedFeedbackEnabled!==true||
     native.controlledEncounter!==false||
     native.collisionColliderRadiusM!==PLAYER_MIN_SEPARATION_M/2||
     !Array.isArray(native.physicalActors)||
     native.physicalActors.length!==INITIAL_PLAYERS.length||
     !Array.isArray(native.activePairs)||!Array.isArray(native.events)||
     !Number.isSafeInteger(native.actualNativeStarts)||
     !Number.isSafeInteger(native.appliedMoverResponses)||
     native.appliedMoverResponses!==physicallyAppliedResponses||
     lastFeedbackSource.players.length!==INITIAL_PLAYERS.length)
   throw new TypeError('M13 requires unacknowledged same-tick original native 22-body source');
  const ids=new Set(),seen=new Set();
  for(const label of native.activePairs){
   const duo=typeof label==='string'?label.split('|'):[];
   if(duo.length!==2||duo[0]>=duo[1]||
      seen.has(label)||duo.some(id=>
       !INITIAL_PLAYERS.some(p=>p.id===id)))
    throw new TypeError('M13 rejects synthetic, repeated or invalid native pairs');
   seen.add(label);
   // The LAST event for a still-active native pair must be its genuine
   // Rapier START, with no later native END. If history is unavailable,
   // fail CLOSED; contact-free frames remain unaffected.
   const last=[...native.events].reverse().find(e=>e.pair===label);
   if(!last||last.type!=='rapier-body-start'||
      last.source!=='native-rapier-collision-event'||
      !Number.isSafeInteger(last.tick)||last.tick<1||
      last.tick>tick||native.actualNativeStarts<1)
    throw new TypeError('M13 active pair lacks authenticated Rapier START');
   duo.forEach(id=>ids.add(id));
  }
  const candidate=players.map((p,i)=>{
   const source=lastFeedbackSource.players[i];
   const body=native.physicalActors[i];
   if(source.id!==p.id||source.team!==p.team||
      p.id!==INITIAL_PLAYERS[i].id||
      body?.id!==p.id||body.team!==p.team||
      ![p.x,p.y,p.vx,p.vy,source.x,source.y,
        body.position?.x,body.position?.y].every(finite))
    throw new TypeError('M13 current canonical and original Rapier IDs must match');
   return Object.freeze({
    x:ids.has(p.id)?body.position.x:p.x,
    y:ids.has(p.id)?body.position.y:p.y
   });
  });
  const reject=reason=>{
   lastPhysicalReconciliation=Object.freeze({
    tick,accepted:false,reason,
    playerIds:Object.freeze([...ids].sort())
   });
   lastFeedbackReconciledTick=tick;
   return lastPhysicalReconciliation;
  };
  if(ids.size===0)return reject('no-native-active-pair');
  let minGapM=Infinity;
  for(let i=0;i<players.length;i++){
   const n=candidate[i],prior=lastFeedbackSource.players[i];
   if(Math.abs(n.x)>PLAYER_KINEMATIC_LIMITS.maxX+1e-8||
      Math.abs(n.y)>PLAYER_KINEMATIC_LIMITS.maxY+1e-8||
      Math.hypot(n.x-prior.x,n.y-prior.y)>
       PLAYER_MAX_SPEED_MPS*PLAYER_DT+1e-7)
    return reject('physical-boundary-or-speed');
   for(let j=i+1;j<players.length;j++)
    minGapM=Math.min(minGapM,
     Math.hypot(n.x-candidate[j].x,n.y-candidate[j].y));
  }
  if(minGapM<PLAYER_MIN_SEPARATION_M-1e-8)
   return reject('canonical-separation');
  if(options.researchShoeBodyHandoff===true){
   for(let i=0;i<candidate.length;i++){
    const shoe=lastNativeShoeFrame[i],next=candidate[i];
    if(shoe.id!==players[i].id)
     throw new TypeError('M16 native shoe source ID mismatch');
    if(Math.hypot(next.x-shoe.x,next.y-shoe.y)>
       PLAYER_MAX_SPEED_MPS*PLAYER_DT+1e-8){
     shoeFeedbackRejects++;
     return reject('original-shoe-handoff-unreachable');
    }
   }
  }
  // Every rejection must be fully atomic: even a native contact with
  // zero solver XY correction cannot alter canonical velocities/facing.
  const adjustedM=players.reduce((sum,p,i)=>sum+(
   ids.has(p.id)?Math.hypot(candidate[i].x-p.x,candidate[i].y-p.y):0
  ),0);
  if(adjustedM<=1e-9)return reject('native-contact-no-xy-correction');
  for(let i=0;i<players.length;i++){
   const p=players[i];
   if(!ids.has(p.id))continue;
   const n=candidate[i],prior=lastFeedbackSource.players[i];
   p.x=n.x;p.y=n.y;
   p.vx=(n.x-prior.x)/PLAYER_DT;
   p.vy=(n.y-prior.y)/PLAYER_DT;
   p.facingRad=advancePlayerOrientation(
    p.facingRad,p.vx,p.vy,PLAYER_KINEMATIC_LIMITS);
  }
  physicallyAppliedResponses++;
  lastPhysicalReconciliation=Object.freeze({
   tick,accepted:true,reason:'genuine-unstaged-rapier-body-response',
   playerIds:Object.freeze([...ids].sort()),minGapM,adjustedM
  });
  lastFeedbackReconciledTick=tick;
  return lastPhysicalReconciliation;
 }
 // LAB-VAR-02B/2a: only actual selected-body solver responses may
 // change canonical XY. All-or-nothing validation uses original 22-player
 // separation and pre-tick source; it never claims a football outcome.
 function reconcileSmallSidedNativeBodyResponse(native){
  if(options.researchSmallSidedBodyFeedback!==true||!smallSided||
     native?.tick!==tick||tick<1||smallBodyFeedbackTick!==tick-1||
     smallBodyPrior?.tick!==tick||
     native.version!=='me-628-native-physical-body-guard-v1'||
     native.oneOriginalRapierWorld!==true||
     native.evidenceSource!=='native-rapier-solver-manifold'||
     !Array.isArray(native.selectedColliderIds)||
     !Array.isArray(native.bodies)||
     !Array.isArray(native.lowerLegBallContacts)||
     !Array.isArray(native.nativeOpposingTorsoPairs)||
     native.selectedColliderIds.length!==smallSided.activeIds.length||
     native.bodies.length!==smallSided.activeIds.length||
     native.selectedColliderIds.some((id,i)=>id!==smallSided.activeIds[i]))
   throw new TypeError('LAB requires current selected original native body source');
  const ids=new Set(),pairs=new Set();
  for(const id of native.lowerLegBallContacts){
   if(!smallActive.has(id)||ids.has(id))
    throw new TypeError('Invalid selected original ball-contact source');
   ids.add(id);
  }
  for(const label of native.nativeOpposingTorsoPairs){
   const duo=typeof label==='string'?label.split('|'):[];
   if(duo.length!==2||duo[0]>=duo[1]||pairs.has(label)||
      duo.some(id=>!smallActive.has(id))||
      INITIAL_PLAYERS.find(p=>p.id===duo[0]).team===
       INITIAL_PLAYERS.find(p=>p.id===duo[1]).team)
    throw new TypeError('Invalid original opposing torso manifold');
   pairs.add(label);duo.forEach(id=>ids.add(id));
  }
  let adjustedM=0;
  const candidate=players.map(p=>({x:p.x,y:p.y}));
  for(let i=0;i<native.bodies.length;i++){
   const b=native.bodies[i],id=smallSided.activeIds[i];
   if(b?.id!==id||b.team!==INITIAL_PLAYERS.find(p=>p.id===id).team||
      ![b.position?.x,b.position?.y,b.velocity?.x,b.velocity?.y,
       b.originalCanonicalDriftM].every(Number.isFinite))
    throw new TypeError('Original native body order and finite XY required');
   if(ids.has(id)){
    const index=players.findIndex(p=>p.id===id);
    candidate[index]={x:b.position.x,y:b.position.y};
    adjustedM+=Math.hypot(b.position.x-players[index].x,
     b.position.y-players[index].y);
   }
  }
  const reject=reason=>{
   smallBodyFeedbackTick=tick;smallBodyPrior=null;
   smallSidedPhysicalFeedback=Object.freeze({
    tick,accepted:false,reason,
    playerIds:Object.freeze([...ids].sort()),adjustedM,
    ballProtectionProven:false,successfulPossession:false,tackleWon:false
   });
   return smallSidedPhysicalFeedback;
  };
  if(!ids.size)return reject('no-native-body-manifold');
  if(adjustedM<=1e-9)return reject('no-measured-xy-response');
  for(let i=0;i<players.length;i++){
   const p=players[i],n=candidate[i],old=smallBodyPrior.players[i];
   if(p.id!==old.id||p.team!==old.team)
    throw new TypeError('Original mover history identity mismatch');
   const bound=lastSmallSidedMovementDecisions.find(d=>d.id===p.id&&d.tick===tick)?.goalMouthBodyLimitM??PLAYER_KINEMATIC_LIMITS.maxX;
   const motionCeiling=Math.max(PLAYER_KINEMATIC_LIMITS.maxSpeed,Math.hypot(p.vx,p.vy));
   if(Math.abs(n.x)>bound+1e-8||
      Math.abs(n.y)>PLAYER_KINEMATIC_LIMITS.maxY+1e-8||
      Math.hypot(n.x-old.x,n.y-old.y)>
       motionCeiling*PLAYER_DT+1e-7)
    return reject('original-speed-or-pitch');
   if(ids.has(p.id)){
    const shoe=lastNativeShoeFrame[i];
    if(!shoe||shoe.id!==p.id||
       Math.hypot(n.x-shoe.x,n.y-shoe.y)>
        motionCeiling*PLAYER_DT+1e-8)
     return reject('original-shoe-handoff');
   }
   for(let j=i+1;j<players.length;j++)
    if((smallSided.id!=='carry-solo'||
      (smallActive.has(p.id)&&smallActive.has(players[j].id)))&&
       Math.hypot(n.x-candidate[j].x,n.y-candidate[j].y)<
       PLAYER_MIN_SEPARATION_M-1e-8)
     return reject('original-22-player-separation');
  }
  for(let i=0;i<players.length;i++){
   const p=players[i];if(!ids.has(p.id))continue;
   const n=candidate[i],old=smallBodyPrior.players[i];
   p.x=n.x;p.y=n.y;
   p.vx=(n.x-old.x)/PLAYER_DT;
   p.vy=(n.y-old.y)/PLAYER_DT;
   // The keeper already used its one capped ball-facing turn this tick.
   // A solver translation must not rotate it back towards velocity.
   if(!(options.researchCollectiveApproaches===true&&p.role==='goalkeeper')&&!(smallSided.id==='keeper-1v1'&&p.id===smallSided.opponent+'-1'))
    p.facingRad=advancePlayerOrientation(p.facingRad,p.vx,p.vy,
     PLAYER_KINEMATIC_LIMITS);
  }
  smallBodyFeedbackTick=tick;smallBodyPrior=null;
  smallSidedPhysicalFeedback=Object.freeze({
   tick,accepted:true,reason:'measured-original-native-xy-response',
   playerIds:Object.freeze([...ids].sort()),adjustedM,
   ballProtectionProven:false,successfulPossession:false,tackleWon:false
  });
  return smallSidedPhysicalFeedback;
 }
 // M8 controlled feedback: one real native pair and one same-tick
 // physical XY solution. The canonical minimum gap and speed always win.
 function reconcileNativeBodyResponse(native){
  if(options.researchBodyEncounter!==true||
     native?.tick!==tick||native.sameOriginalRapierBallWorld!==true||
     native.physicalActors?.length!==22||!Array.isArray(native.activePairs))
   throw new TypeError('Original same-world current body response required');
  const ids=new Set();
  for(const pair of native.activePairs){
   if(pair!=='away-10|home-10')
    throw new TypeError('Only genuine staged native body pair can be reconciled');
   ids.add('home-10');ids.add('away-10');
  }
  const candidate=players.map((p,i)=>{
   const body=native.physicalActors[i];
   if(!body||body.id!==p.id||body.team!==p.team)
    throw new TypeError('Ordered original native identity required');
   const x=ids.has(p.id)?body.position?.x:p.x;
   const y=ids.has(p.id)?body.position?.y:p.y;
   if(!finite(x)||!finite(y))throw new TypeError('Finite native XY required');
   return Object.freeze({x,y});
  });
  if(ids.size===0){
   lastPhysicalReconciliation=Object.freeze({tick,accepted:false,
    reason:'no-native-contact'});
   return lastPhysicalReconciliation;
  }
  let minGap=Infinity;
  for(let i=0;i<22;i++){
   const p=players[i],n=candidate[i];
   const oldX=p.x-p.vx*PLAYER_DT,oldY=p.y-p.vy*PLAYER_DT;
   if(Math.abs(n.x)>PLAYER_KINEMATIC_LIMITS.maxX||
      Math.abs(n.y)>PLAYER_KINEMATIC_LIMITS.maxY||
      Math.hypot(n.x-oldX,n.y-oldY)>PLAYER_MAX_SPEED_MPS*PLAYER_DT+1e-7){
    lastPhysicalReconciliation=Object.freeze({tick,accepted:false,
     reason:'physical-boundary-or-speed'});
    return lastPhysicalReconciliation;
   }
   for(let j=i+1;j<22;j++)
    minGap=Math.min(minGap,Math.hypot(
     n.x-candidate[j].x,n.y-candidate[j].y));
  }
  if(minGap<PLAYER_MIN_SEPARATION_M-1e-8){
   lastPhysicalReconciliation=Object.freeze({tick,accepted:false,
    reason:'canonical-separation'});
   return lastPhysicalReconciliation;
  }
  for(let i=0;i<22;i++){
   const p=players[i];if(!ids.has(p.id))continue;
   const oldX=p.x-p.vx*PLAYER_DT,oldY=p.y-p.vy*PLAYER_DT;
   const n=candidate[i];
   p.x=n.x;p.y=n.y;p.vx=(n.x-oldX)/PLAYER_DT;
   p.vy=(n.y-oldY)/PLAYER_DT;
   p.facingRad=advancePlayerOrientation(p.facingRad,p.vx,p.vy,
    PLAYER_KINEMATIC_LIMITS);
  }
  physicallyAppliedResponses++;
  lastPhysicalReconciliation=Object.freeze({tick,accepted:true,
   reason:'native-rapier-body-solution',
   playerIds:Object.freeze([...ids].sort()),minGapM:minGap});
  return lastPhysicalReconciliation;
 }
 return Object.freeze({
  snapshot,step,reset:()=>createPlayerMovement(boundNativeFundamentals===null?options:{...options,researchNativeFundamentals:boundNativeFundamentals}),
  ...(boundNativeFundamentals!==null?{nativeFundamentalsSnapshot:()=>boundNativeFundamentals}:{}),
  ...(options.researchB06bGoalRestartEnabled===true?{
   queueB06bOriginalGoalKickoff,finishB06bOriginalGoalKickoff
  }:{}),
  ...(options.researchBodyEncounter===true?{reconcileNativeBodyResponse}:{}) ,
   ...(options.researchSmallSidedBodyFeedback===true?{
    reconcileSmallSidedNativeBodyResponse
   }:{}),
  ...(options.researchUnstagedNativeBodyFeedback===true?{
   reconcileUnstagedNativeBodyResponse
  }:{})
 });
}
