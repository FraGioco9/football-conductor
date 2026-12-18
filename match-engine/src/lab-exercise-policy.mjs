// SE-03C: fixture requests and read-only exercise termination.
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

export function keeperSingleShotFinished(frame,{archiveMode,fixtureId}){
 const audit=frame?.keeperShotAudit;
 if(!archiveMode&&frame?.blockAudit?.shotTick!=null)return frame.physicsTick-frame.blockAudit.shotTick>=240;
 if(archiveMode||fixtureId!=='keeper-1v1'||!audit)return false;
 if(frame.keeperDive?.catchState?.active&&frame.keeperDive.catchState.confirmedTick!==null)return true;
 return audit.shotTick!==null&&(
  (audit.reboundTick!==null&&frame.physicsTick-audit.reboundTick>=24)||frame.physicsTick-audit.shotTick>=240);
}
export function carryPaceExerciseFinished(frame,exercise){
 return exercise==='change-pace'&&frame.physicsTick>=CARRY_MOVEMENT_LABS.find(s=>s.id==='change-pace').durationTicks;
}
