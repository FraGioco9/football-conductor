// SE-03C: fixture requests and read-only exercise termination.
import {isLabDuel,labDuelPlayerIds} from './small-sided-lab-scenarios.mjs';
import {SOLO_CARRY_PHASES,validateCarryMovementIntent} from './solo-carry-phases.mjs';
// #893: LAB inputs only. The five 3s stages request pace changes,
// never schedule a shoe strike, ball impulse, or guaranteed speed.
// Brake exercise requests a normal Moderate run for 3s and then holds
// the stop intent. Recovery remains a shared engine decision, not a LAB event.
export const CARRY_BRAKE_REQUEST_TICK=180;
export function carryBrakeLabIntent(side,tick){
 if(!['home','away'].includes(side)||!Number.isSafeInteger(tick)||tick<0)
  throw new TypeError('Known Carry LAB side and nonnegative tick required');
 return validateCarryMovementIntent({phase:'moderate',
  heading:{x:side==='home'?1:-1,y:0},stop:tick>=CARRY_BRAKE_REQUEST_TICK});
}
export const CARRY_PACE_LAB_STAGES=Object.freeze(['control','moderate','sprint','moderate','control']);
export function carryPaceLabIntent(side,tick){
 if(!['home','away'].includes(side)||!Number.isSafeInteger(tick)||tick<0)
  throw new TypeError('Known Carry LAB side and nonnegative tick required');
 return validateCarryMovementIntent({phase:CARRY_PACE_LAB_STAGES[Math.min(4,Math.floor(tick/180))],
  heading:{x:side==='home'?1:-1,y:0},stop:false});
}
export const CARRY_MOVEMENT_LABS=Object.freeze([
 Object.freeze({id:'brake',title:'Brake',durationTicks:540}),
 Object.freeze({id:'turn',title:'Turn · Control',phase:'control',durationTicks:420}),
 Object.freeze({id:'turn-moderate',title:'Turn · Moderate',phase:'moderate',durationTicks:420}),
 Object.freeze({id:'turn-sprint',title:'Turn · Sprint',phase:'sprint',durationTicks:420}),
 Object.freeze({id:'change-pace',title:'Change pace',durationTicks:900})
]);
export function isCarryTurnLab(id){
 return CARRY_MOVEMENT_LABS.some(s=>s.id===id&&s.phase!==undefined);
}
export function carryTurnLabIntent(side,tick,phase='control'){
 if(!['home','away'].includes(side)||!Number.isSafeInteger(tick)||tick<0||!SOLO_CARRY_PHASES.includes(phase))
  throw new TypeError('Known Carry LAB side, pace and nonnegative tick required');
 const dir=side==='home'?1:-1;
 return validateCarryMovementIntent({phase,
  heading:tick<120?{x:dir,y:0}:tick<300?{x:0,y:dir}:{x:-dir,y:0},stop:false});
}
export function carryMovementLabIntent(id,side,tick){
 if(id==='brake')return carryBrakeLabIntent(side,tick);
 if(id==='change-pace')return carryPaceLabIntent(side,tick);
 const exercise=CARRY_MOVEMENT_LABS.find(s=>s.id===id&&s.phase!==undefined);
 if(exercise)return carryTurnLabIntent(side,tick,exercise.phase);
 throw new TypeError('Known Carry movement LAB required');
}

export function keeperSingleShotFinished(frame,{fixtureId}){
 const audit=frame?.keeperShotAudit;
 if(frame?.blockAudit?.shotTick!=null)return frame.physicsTick-frame.blockAudit.shotTick>=240;
 if(fixtureId!=='keeper-1v1'||!audit)return false;
 if(frame.keeperDive?.catchState?.active&&frame.keeperDive.catchState.confirmedTick!==null)return true;
 return audit.shotTick!==null&&(
  (audit.reboundTick!==null&&frame.physicsTick-audit.reboundTick>=24)||frame.physicsTick-audit.shotTick>=240);
}
export function carryPaceExerciseFinished(frame,exercise){
 return exercise==='change-pace'&&frame.physicsTick>=CARRY_MOVEMENT_LABS.find(s=>s.id==='change-pace').durationTicks;
}
// The two objective 1v1s end once the duel is decided. Goals and balls out
// already end through the referee; this only watches the recorded clearance
// and save, and never touches the simulation. The clearance is followed until
// it lands; a save stays on screen for a moment, so a rebound can still go in.
export const DUEL_SAVE_VIEW_TICKS=75;
const DUEL_CLEARANCE_VIEW=Object.freeze({minimumTicks:45,maximumTicks:300,landedHeightM:.25});
export function createDuelExerciseEnd({fixtureId,duelTackleProfile='mixed',side}){
 if(!isLabDuel(fixtureId)||duelTackleProfile!=='mixed')return null;
 if(!['home','away'].includes(side))throw new TypeError('Known duel attacking side required');
 const other=side==='home'?'away':'home',{attackers,defenders}=labDuelPlayerIds(fixtureId,side),keeper=other+'-1';
 let clearanceTick=null,shotTick=null,saveTick=null,outcome=null;
 return Object.freeze({
  outcome:()=>outcome,
  observe(frame,records=[]){
   if(outcome)return outcome;
   const tick=frame.physicsTick,action=frame.action;
   if(action?.appliedByRapier){
    if(defenders.includes(action.playerId)&&action.action==='clearance')clearanceTick??=tick;
    if(attackers.includes(action.playerId)&&action.action==='shot')shotTick=tick;
   }
   if(shotTick!==null&&clearanceTick===null&&records.some(r=>r.kind==='contact'&&r.actorId===keeper&&r.occurrenceTick>=shotTick))saveTick??=tick;
   if(saveTick!==null&&tick-saveTick>=DUEL_SAVE_VIEW_TICKS)outcome='saved';
   else if(saveTick===null&&clearanceTick!==null){
    const seen=tick-clearanceTick;
    if(seen>=DUEL_CLEARANCE_VIEW.maximumTicks||seen>=DUEL_CLEARANCE_VIEW.minimumTicks&&frame.ball.position.z<=DUEL_CLEARANCE_VIEW.landedHeightM)outcome='cleared';
   }
   return outcome;
  }
 });
}
