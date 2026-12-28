// The approved match clock (#966, decisions 02A-02G) for the modern 11v11.
// The arithmetic stays in period-clock-a3.mjs: this module only holds the
// versioned values, the opening draw and what counts as a dangerous attack.
import {attackDirection} from './match-directions.mjs';
import {B06_HALF_TICKS} from './basic-match-clock-score-b06.mjs';

const TICKS_PER_SECOND=60;
export const MATCH_HALF_TICKS=B06_HALF_TICKS;
export const MIN_MATCH_HALF_TICKS=30*TICKS_PER_SECOND;

// Time an ordinary restart may take before the excess is added on. The same
// for both teams, close to the median measured from the ball going out of
// play to the kick or throw in simulated matches.
export const RESTART_ALLOWANCE_TICKS=Object.freeze({
 'throw-in':3*TICKS_PER_SECOND,
 'goal-kick':3*TICKS_PER_SECOND,
 corner:6*TICKS_PER_SECOND,
 'indirect-free-kick':4*TICKS_PER_SECOND,
 'free-kick':4*TICKS_PER_SECOND,
 kickoff:12*TICKS_PER_SECOND
});

// An attack is dangerous while the team that last controlled the ball has it
// within this distance of the opposing goal line.
export const DANGEROUS_ATTACK_M=30;
// The longest a dangerous attack may delay the whistle.
export const DANGEROUS_ATTACK_MAX_TICKS=20*TICKS_PER_SECOND;
const HALF_LENGTH_M=52.5;

export function matchClockPolicy(halfTicks=MATCH_HALF_TICKS){
 if(!Number.isSafeInteger(halfTicks)||halfTicks<MIN_MATCH_HALF_TICKS||halfTicks>MATCH_HALF_TICKS)
  throw new RangeError('Match half length outside its bounds');
 return Object.freeze({policyVersion:'match-clock-v1',ordinaryAllowanceTicks:RESTART_ALLOWANCE_TICKS,
  dangerousAttack:true,maxContinuationTicks:DANGEROUS_ATTACK_MAX_TICKS,secondPeriodTicks:halfTicks,
  // Only stops a match that can no longer finish; never reached in play.
  physicalBudgetTicks:halfTicks*4+20*60*TICKS_PER_SECOND});
}

// 50/50 and repeatable: the same match always gives the same draw.
export function drawOpeningTeam(seed){
 if(typeof seed!=='string'||!seed)throw new TypeError('Opening draw requires the match seed');
 let h=0x811c9dc5;
 for(let i=0;i<seed.length;i++)h=Math.imul(h^seed.charCodeAt(i),0x01000193);
 h=Math.imul(h^h>>>16,0x85ebca6b);h=Math.imul(h^h>>>13,0xc2b2ae35);
 return (h^h>>>16)&1?'away':'home';
}

// Follows the attack in progress. `threat` is null when nothing dangerous is
// happening; its id and start never change while the same attack goes on.
export function advanceDangerousAttack(previous,{tick,control,players,ball,attackPolarity}){
 const controller=control?.kind==='controlled'?players.find(p=>p.id===control.playerId)??null:null;
 const team=controller?.team??previous?.team??null;
 if(team===null)return null;
 const dangerous=HALF_LENGTH_M-ball.position.x*attackDirection(team,attackPolarity)<=DANGEROUS_ATTACK_M;
 const same=previous?.team===team&&previous.threat!==null;
 const threat=!dangerous?null:same?previous.threat:
  Object.freeze({id:'attack:'+team+':'+tick,startedAtTick:tick});
 return previous&&previous.team===team&&previous.threat===threat?previous:Object.freeze({team,threat});
}
