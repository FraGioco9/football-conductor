// Synthetic results and an optional lineup-based progression rule.
import {applyAttributeXP} from '../../backend/src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets,PROGRESSION_ROLE_WEIGHTS} from '../../backend/src/domain/progression/numerical-rules.ts';
import {allocatePositionExperience} from '../../backend/src/domain/progression/position-allocation.ts';
export const MODE='C1-DIAGNOSTIC-NO-ORDINARY-SPORTING-XP';
export const VERSION='ECOV2-CC-SYN-v3-DIAGNOSTIC-NO-ORDINARY-SPORTING-XP';
export const LINEUP_XP_MODE='LINEUP-DIAGNOSTIC-NEUTRAL-STARTER-XP';
export const LINEUP_XP_VERSION='ECOV2-CC-SYN-v3-DIAGNOSTIC-NEUTRAL-STARTER-XP';
export const LINEUP_XP_POLICY='NEUTRAL_STARTERS';
const rules=createNumericalProgressionRuleset();

export async function prepareLineupXp(player,role,draw){
 const {sporting}=seasonProgressionBudgets(player.initialSuitability,player.developmentAptitude,
  player.age,player.primaryRole,player.growthSlowdownAge);
 // The entire neutral match reference is allocated to the selected role.
 const {allocated}=allocatePositionExperience(Math.round(sporting/25),player.attributes,role,PROGRESSION_ROLE_WEIGHTS);
 const next=await applyAttributeXP(player.attributes,player.privateProgression,allocated,rules,draw);
 return {id:player.id,beforeIdentity:player.progressionIdentity,attributes:next.attributes,privateProgression:next.state};
}
const need=(v,m)=>{if(!v)throw Error(m)};
const pair=(v,max)=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=max);
function resolve(f,r){
 need(f.scope==='synthetic-CC-only'&&f.id===r.fixtureId&&f.home!==f.away&&r.scope===f.scope&&r.kind==='played-outcome-only'&&r.official===false&&r.ordinarySporting?.status==='BLOCKED','diagnostic outcome authority');
 need(['regulation','first-leg','second-leg','single-knockout'].includes(f.mode),'fixture mode');
 need(pair(r.regulation,6)&&pair(r.score,8),'regulation/score');
 const deciding=['second-leg','single-knockout'].includes(f.mode);
 const prior=f.mode==='second-leg'?f.firstLegAwayGoals-f.firstLegHomeGoals:0;
 if(f.mode==='second-leg')need([f.firstLegAwayGoals,f.firstLegHomeGoals].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100),'first leg');
 const initial=r.regulation[0]-r.regulation[1]+prior;
 if(deciding&&initial===0)need(pair(r.extraTime,2),'extra time required');
 else need(r.extraTime===null,'unexpected extra time');
 const et=r.extraTime??[0,0];
 need(r.score.every((n,i)=>n===r.regulation[i]+et[i]),'score reconciliation');
 let diff=r.score[0]-r.score[1]+prior;
 if(deciding&&diff===0){
  need(pair(r.penalties,6)&&Math.max(...r.penalties)>=3&&Math.abs(r.penalties[0]-r.penalties[1])===1,'penalties required');
  diff=r.penalties[0]-r.penalties[1];
 }else need(r.penalties===null,'unexpected penalties');
 const winner=diff===0?null:diff>0?f.home:f.away;
 need(r.winner===winner&&(!deciding||winner!==null),'winner reconciliation');
 return {advance:deciding?winner:null,doubleElimination:false};
}
export function tagDiagnosticOutcome(f,r,lineupXp=false){
 const v=resolve(f,r);
 return {...r,...v,diagnosticMode:lineupXp?LINEUP_XP_MODE:MODE,ordinarySportingXP:lineupXp?LINEUP_XP_POLICY:'NOT_MODELLED',administrative:false,individualAppearances:null,playedMinutes:null};
}
export function validateDiagnosticOutcome(f,r,lineupXp=false){
 const v=resolve(f,r);
 need(r.diagnosticMode===(lineupXp?LINEUP_XP_MODE:MODE)&&r.ordinarySportingXP===(lineupXp?LINEUP_XP_POLICY:'NOT_MODELLED')&&r.administrative===false&&r.individualAppearances===null&&r.playedMinutes===null,'diagnostic isolation');
 need(r.advance===v.advance&&r.doubleElimination===false,'advance reconciliation');
 return v;
}
