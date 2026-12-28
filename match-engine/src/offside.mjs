import {attackDirection,oppositeTeam} from './match-directions.mjs';
// Offside, Law 11. Pure geometry on live player and ball positions, shared by
// the referee, the passer and the players who have to stay onside.
// Distances are measured forwards, in the direction the team attacks.
const LEVEL_M=0.1,EXEMPT_RESTARTS=Object.freeze(['goal-kick','throw-in','corner']);

// The line a team may not pass before the ball is played: the furthest forward
// of the halfway line, the ball and the second-last opponent.
export function offsideLine(team,{ball,players,attackPolarity=1}){
 const direction=attackDirection(team,attackPolarity),opponents=oppositeTeam(team);
 const deepest=players.filter(p=>p.team===opponents).map(p=>direction*p.x).sort((a,b)=>b-a);
 return Math.max(0,direction*ball.x,deepest[1]??-Infinity);
}
// Everybody of that team beyond the line; level with it is onside.
export function offsidePlayerIds(team,{ball,players,attackPolarity=1}){
 const direction=attackDirection(team,attackPolarity),line=offsideLine(team,{ball,players,attackPolarity});
 return Object.freeze(players.filter(p=>p.team===team&&direction*p.x>line+LEVEL_M).map(p=>p.id));
}
export function offsideExemptRestart(kind){return EXEMPT_RESTARTS.includes(kind);}

// Positions are frozen at every touch by a team-mate and stay valid until the
// next one, or until an opponent deliberately plays the ball.
export function judgeOffside(toucherId,team,tick,scene){
 const ids=offsidePlayerIds(team,scene).filter(id=>id!==toucherId);
 return ids.length?Object.freeze({tick,passerId:toucherId,team,ids:Object.freeze(ids)}):null;
}
export function isOffsideOffence(offside,touch){
 return !!offside&&touch?.team===offside.team&&touch.tick>offside.tick&&offside.ids.includes(touch.playerId);
}

// What a passer may aim at: everybody except his own team-mates who are beyond
// the line right now. Opponents always stay, they still close the lanes.
export function withoutOffsideMates(player,ball,players,attackPolarity=1){
 const beyond=offsidePlayerIds(player.team,{ball,players,attackPolarity}).filter(id=>id!==player.id);
 return beyond.length?players.filter(p=>!beyond.includes(p.id)):players;
}
// Nobody waiting for a pass stands closer than this to the line.
const ONSIDE_MARGIN_M=0.5;
export function onsideLimits(scene){
 return Object.freeze({home:offsideLine('home',scene)-ONSIDE_MARGIN_M,away:offsideLine('away',scene)-ONSIDE_MARGIN_M});
}
export function onsideX(x,direction,limit){return direction*Math.min(direction*x,limit);}
