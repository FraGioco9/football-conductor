// Match identities and stadium ends are independent. The canonical
// first-half coordinate convention is home +X / away -X. A second
// period reverses the orientation, NOT the team or player identities.
export function validateAttackPolarity(polarity){
 if(polarity!==1&&polarity!==-1)throw new TypeError('Attack polarity must be +1 or -1');
 return polarity;
}
export function oppositeTeam(team){
 if(team!=='home'&&team!=='away')throw new TypeError('Canonical team required');
 return team==='home'?'away':'home';
}
export function attackDirection(team,polarity=1){
 validateAttackPolarity(polarity);
 if(team!=='home'&&team!=='away')throw new TypeError('Canonical team required');
 return (team==='home'?1:-1)*polarity;
}
export function teamAttackingEnd(end,polarity=1){
 validateAttackPolarity(polarity);
 if(end!==1&&end!==-1)throw new TypeError('Physical goal end must be +1 or -1');
 return end===attackDirection('home',polarity)?'home':'away';
}

// Bounded kickoff readiness: original players in their new own half,
// original keepers in the correct penalty areas. No formation teleport.
function nativePeriodFormationReady(players,takerId,polarity){
 return Array.isArray(players)&&players.length===22&&new Set(players.map(p=>p.id)).size===22&&
 players.every(p=>['home','away'].includes(p.team)&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&
  (p.id===takerId||(p.x*attackDirection(p.team,polarity)<=-1&&
   (p.role!=='goalkeeper'||Math.abs(p.x)>=36&&Math.abs(p.y)<=20.16))));
}

export function nativeHalfFormationReady(players,takerId='away-10'){return nativePeriodFormationReady(players,takerId,-1);}
// Same bounded readiness predicate at original ends; not an official assignment law.
export function nativeOpeningFormationReady(players,takerId='home-10'){return nativePeriodFormationReady(players,takerId,1);}
// The team that does not open the match starts the second half.
export function periodKickoffTeam(openingTeam,periodRestart){
 if(!['home','away'].includes(openingTeam)||!['opening','second-half'].includes(periodRestart))throw new TypeError('Period kickoff requires a drawn team and a period');
 return periodRestart==='opening'?openingTeam:openingTeam==='home'?'away':'home';
}

// Bounded forward bearing toward the opponent's goal centre.
export function goalwardCarryUnit(ball,team,polarity=1){
 const dir=attackDirection(team,polarity);
 if(![ball?.x,ball?.y].every(Number.isFinite))throw new TypeError('Live ball coordinates required');
 const angle=Math.max(-.70,Math.min(.70,Math.atan2(-ball.y,Math.max(1.5,52.5-dir*ball.x))));
 return Object.freeze({x:dir*Math.cos(angle),y:angle===0?0:Math.sin(angle)});
}

// In open space a straight rolling carry remains straight until it needs
// a goalward lane correction. Use the same live bearing for locomotion
// and the next authenticated ground touch; never rotate the ball itself.
export function nativeOpenCarryUnit(ball,team,polarity=1){
 const dir=attackDirection(team,polarity);
 // Correct a wide lane progressively, while there is still space to
 // change bearing. Waiting until the final 12m cannot recover a ball
 // that has already drifted toward the touchline.
 return Math.abs(ball.y)>2.2?
  goalwardCarryUnit(ball,team,polarity):Object.freeze({x:dir,y:0});
}

// Within the open goal mouth a player may reach the painted goal line.
// The ordinary 44cm centre inset is not a physical wall across the mouth.
// This is the same movement-bound calculation for every current carry;
// a player already in the extra space can leave it without a forced snap.
export function nativeCarryBodyMaxX({player,ball,target,carryActive=false,polarity=1}={}){
 const ordinary=52.06,line=52.5;
 const x=Math.abs(player.x);
 const retained=Math.max(ordinary,Math.min(line,x));
 const dir=attackDirection(player.team,polarity);
 const goalDistance=line-dir*ball.x,forward=dir*(ball.x-player.x);
 if(carryActive&&goalDistance>=-.11&&goalDistance<=2&&Math.abs(ball.y)<=3.55&&Math.abs(player.y)<=3.22&&
    forward>=.08&&dir*target.x>ordinary&&dir*player.x>=49.5)return line;
 return retained;
}

// A virtual running waypoint can extend past the ordinary body-centre
// limit near an open goal mouth. The mover uses the corresponding real
// goal-mouth body allowance, but its actual centre never exceeds the line.
export function nativeCarryPursuitTarget({target,player,ball,unit,team,polarity=1}){
 const dir=attackDirection(team,polarity),goalDistance=52.5-dir*ball.x;
 const forward=(ball.x-player.x)*dir;
 const inMouth=goalDistance>=-.11&&goalDistance<=2&&Math.abs(ball.y)<=3.55&&Math.abs(player.y)<=3.22&&forward>=.08&&unit.x*dir>0;
 return Object.freeze({x:inMouth?dir*Math.min(53.5,Math.max(dir*target.x,dir*ball.x)):
  Math.max(-52.06,Math.min(52.06,target.x)),y:Math.max(-33.56,Math.min(33.56,target.y))});
}

// Shared ground-shot approach envelope. This is a range check, not a
// promise of a clear lane or authority to execute a shot.
export const NATIVE_GROUND_SHOT_MAX_RANGE_M=35;
export function inNativeGroundShotRange(ball,team,polarity=1){
 const goal=52.5*attackDirection(team,polarity);
 return Math.abs(goal-ball.x)<=NATIVE_GROUND_SHOT_MAX_RANGE_M&&Math.abs(ball.y)<=20;
}
