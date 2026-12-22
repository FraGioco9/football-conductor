// #628 ACTIONS-B03 — original 22-player, physical-ball defensive attempts.
// Formation is changed ONLY before tick zero in DEV isolated scene.
// This module makes NO claim that ball possession or an interception was won.
import {PLAYER_PITCH} from './player-movement.mjs';
const finite=n=>typeof n==='number'&&Number.isFinite(n);
export const BASIC_DEFENSIVE_ACTION_VERSION=
 'actions-b03-real-opponent-physical-defensive-attempt-v1';
export const BASIC_DEFENSIVE_NEAR_OPPONENT_M=3.3;
export const BASIC_DEFENSIVE_AREA_MIN_M=18;
export const BASIC_DEFENSIVE_INTERCEPT_SPEED_MPS=1.25;
export const BASIC_DEFENSIVE_TACKLE_SPEED_MAX_MPS=0.7;
const ids=Object.freeze(['home','away']);
export function chooseBasicDefensiveAttempt({actor,players,ball,velocity}={}){
 if(!actor||!Array.isArray(players)||players.length!==22||
    !ball||!velocity||!ids.includes(actor.team)||
    !['defender','midfielder'].includes(actor.role)||
    !['x','y'].every(k=>finite(actor[k])&&finite(ball[k])&&finite(velocity[k])))
  return null;
 const attack=actor.team==='home'?1:-1;
 const ownGoalX=-attack*PLAYER_PITCH.lengthM/2;
 if(Math.abs(ownGoalX-ball.x)>PLAYER_PITCH.lengthM/2-
    BASIC_DEFENSIVE_AREA_MIN_M||
    attack*ball.x>=-BASIC_DEFENSIVE_AREA_MIN_M||
    Math.abs(ball.y)>20)return null;
 const opponent=players.filter(p=>p.team!==actor.team&&
   p.role!=='goalkeeper'&&finite(p.x)&&finite(p.y))
  .map(p=>({player:p,gapM:Math.hypot(p.x-ball.x,p.y-ball.y)}))
  .sort((a,b)=>a.gapM-b.gapM||
    a.player.id.localeCompare(b.player.id))[0];
 if(!opponent||opponent.gapM>BASIC_DEFENSIVE_NEAR_OPPONENT_M)
  return null;
 const speed=Math.hypot(velocity.x,velocity.y);
 const inbound=velocity.x*attack<=-BASIC_DEFENSIVE_INTERCEPT_SPEED_MPS;
 const kind=speed>=BASIC_DEFENSIVE_INTERCEPT_SPEED_MPS&&inbound?
   'interception':speed<=BASIC_DEFENSIVE_TACKLE_SPEED_MAX_MPS?
    'tackle':null;
 if(!kind)return null;
 const targetY=ball.y>=0?7:-7;
 return Object.freeze({
  version:BASIC_DEFENSIVE_ACTION_VERSION,kind,
  actorId:actor.id,team:actor.team,opponentId:opponent.player.id,
  opponentBallGapM:opponent.gapM,observedBallSpeedMps:speed,
  observedBallVx:velocity.x,observedBallVy:velocity.y,
  observedBallX:ball.x,observedBallY:ball.y,ownGoalX,
  targetX:ball.x+attack*9,targetY:ball.y+targetY,
  actualOpposingPlayerObserved:true,
  nativeRapierShoeStartRequired:true,physicalAttemptOnly:true,
  tackleWon:false,interceptionConfirmed:false,
  officialPossession:false,officialMatchAction:false,
  officialResult:null
 });
}
