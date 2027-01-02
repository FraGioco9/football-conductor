import {BALL_RADIUS} from './core.mjs';
import {teamAttackingEnd,oppositeTeam} from './match-directions.mjs';
// Laws of the game that follow a restart: who may touch the ball next, from
// where a goal counts, and what happens when nobody can say who touched last.
// Pure decisions shared by the referee and the independent match timeline;
// nothing here moves the ball or a player.
export const INDIRECT_FREE_KICK='indirect-free-kick';
export const UNDECIDED_TOUCH_SOURCE='undecided-last-touch-to-defenders';
export const OFFENCE_RULES=Object.freeze(['second-touch','keeper-handled-back-pass','keeper-second-handling','offside']);
const BALL_LEFT_M=1,SPOT_MAX=Object.freeze({x:50.5,y:33}),GOAL_AREA=Object.freeze({x:47,y:9.16});
const clamp=(v,limit)=>Math.max(-limit,Math.min(limit,v));

// A restart phase lives from the take until anybody else touches the ball.
// `left` keeps the several contacts of one single kick from counting twice.
export function beginRestartPhase(take){
 return Object.freeze({takeTick:take.tick,kind:take.type,team:take.team,takerId:take.actorId,left:false});
}
export function advanceRestartPhase(phase,{touchingIds,takerDistanceM}){
 if(!phase||touchingIds.some(id=>id!==phase.takerId))return null;
 return phase.left||!(takerDistanceM>BALL_LEFT_M)?phase:Object.freeze({...phase,left:true});
}
export function isSecondTouch(phase,touch){
 return !!phase&&phase.left&&touch?.playerId===phase.takerId&&touch.tick>phase.takeTick;
}

// The last deliberate ball a team-mate sent to the goalkeeper; it dies as soon
// as anybody other than the sender or that goalkeeper touches the ball.
export function advanceBackPass(backPass,{sent=null,touchingIds}){
 if(sent)return Object.freeze({...sent});
 return backPass&&touchingIds.every(id=>id===backPass.passerId||id===backPass.keeperId)?backPass:null;
}

// A goalkeeper who let go of the ball may not take it in the hands again until
// somebody else has touched it. `holderId` is undefined on a tick whose glove
// contact cannot be read: that is neither a hold nor a release.
export function advanceKeeperHands(hands,{tick,holderId,touchingIds}){
 if(holderId)return Object.freeze({keeperId:holderId,releaseTick:null});
 if(!hands||hands.releaseTick===null&&holderId===undefined)return hands;
 if(!touchingIds.every(id=>id===hands.keeperId))return null;
 return hands.releaseTick===null?Object.freeze({...hands,releaseTick:tick}):hands;
}

// Free kicks are taken where the offence happened. Inside the offender's own
// goal area the spot moves out to the nearest point of the goal-area line.
export function indirectFreeKickSpot(ball,offenderTeam,attackPolarity=1){
 const x=clamp(ball.x,SPOT_MAX.x),y=clamp(ball.y,SPOT_MAX.y);
 const insideGoalArea=Math.abs(x)>GOAL_AREA.x&&Math.abs(y)<GOAL_AREA.y&&teamAttackingEnd(Math.sign(x),attackPolarity)!==offenderTeam;
 return Object.freeze({x:insideGoalArea?Math.sign(x)*GOAL_AREA.x:x,y,z:BALL_RADIUS});
}
export function indirectFreeKick(ball,offenderTeam,attackPolarity=1){
 return Object.freeze({type:INDIRECT_FREE_KICK,team:oppositeTeam(offenderTeam),spot:indirectFreeKickSpot(ball,offenderTeam,attackPolarity),
  ready:true,source:'verified-native-offence',sameBallRapierRestart:true});
}

// No goal straight from a throw-in or an indirect free kick, and no own goal
// straight from any restart.
export function directGoalCounts({kind,team},scoringTeam){
 return team===scoringTeam&&kind!=='throw-in'&&kind!==INDIRECT_FREE_KICK;
}

// The team whose goal is nearer to where the ball left the pitch.
export function defendingTeamAt({axis,side,intersection},attackPolarity=1){
 return oppositeTeam(teamAttackingEnd(axis==='x'?side:intersection.x>=0?1:-1,attackPolarity));
}
// Whoever is named as last toucher so that the defenders get the ball.
export function undecidedTouchTeam(crossing,attackPolarity=1){
 return oppositeTeam(defendingTeamAt(crossing,attackPolarity));
}
