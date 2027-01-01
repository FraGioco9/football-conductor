// Private theoretical maturation only; never ordinary Sporting/A3 or official evidence.
// #1043 — opt-in Sporting Experience arithmetic.
// Trusted fixture inputs only. No official receipt admission or persistence.
import {calculatePositionSuitability} from '../../backend/src/players-generator-core.mjs';
import {PROGRESSION_ATTRIBUTES,applyAttributeXP} from '../../backend/src/domain/progression/attribute-xp.ts';
import {allocateNaturalExperience,allocatePositionExperience,createNaturalAllocationRules,validateProgressionAttributes,type SaturationAllocation} from '../../backend/src/domain/progression/position-allocation.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets,sportingReferenceFactors,PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS} from '../../backend/src/domain/progression/numerical-rules.ts';

type NaturalPlayer={careerStatus:string;playerId:number;attributes:Readonly<Record<string,number>>;primaryPosition:string;secondaryPositions:readonly string[];developmentAptitude:number;age:number};
export type MatchRating=Readonly<{kind:'rated';value:number}|{kind:'unrated'}>;
export type MatchExposure=Readonly<
 {kind:'not-selected'}|{kind:'bench'}|
 {kind:'played';position:string;minutes:number;opponentStartingXISuitability:number;rating:MatchRating}
>;
const rules=createNumericalProgressionRuleset();
const roleRules=createNaturalAllocationRules(PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS);
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
function units(value:number){
 const result=Math.round(value);
 check(Number.isSafeInteger(result)&&result>=0,'unsafe Sporting XP budget');
 return result;
}

/** One position supplied by the future certified match adapter and total
 * played minutes including stoppage/ET (never shootouts). No role-duration
 * splitting, no inferred natural-position fallback, no seasonal cap.
 * The particular selection convention (entry role proposed) belongs to #967.
 * Legitimately unrated is an explicit input, not a missing rating default. */
export function planSportingExperience(player:NaturalPlayer,initialSuitability:number,input:MatchExposure){
 check(player.careerStatus==='active'&&Number.isSafeInteger(player.playerId)&&player.playerId>0,'ineligible Sporting player');
 validateProgressionAttributes(player.attributes);
 const attrs=player.attributes;
 const reference=seasonProgressionBudgets(initialSuitability,player.developmentAptitude,player.age,player.primaryPosition,(player as any).growthSlowdownAge).sporting/25;
 const attendance=allocateNaturalExperience(input.kind==='not-selected'?0:units(reference*.1),attrs,player.primaryPosition,player.secondaryPositions,roleRules);
 let appearance:SaturationAllocation|null=null,time:SaturationAllocation|null=null;
 if(input.kind==='played'){
  check(Number.isFinite(input.minutes)&&input.minutes>0,'invalid played minutes');
  check(input.rating?.kind==='rated'||input.rating?.kind==='unrated','missing or invalid match rating');
  const rating=input.rating.kind==='rated'?input.rating.value:6;
  // Canonical role suitability, with the approved GK 70/30 calibration;
  // clamp only arithmetic boundary noise from validated 1..99 attributes.
  const current=Math.max(1,Math.min(99,calculatePositionSuitability(attrs,player.primaryPosition,'70-30')));
  const factors=sportingReferenceFactors(current,input.opponentStartingXISuitability,rating,input.minutes);
  appearance=allocatePositionExperience(units(reference*factors.appearance),attrs,input.position,PROGRESSION_ROLE_WEIGHTS);
  time=allocatePositionExperience(units(reference*factors.minutes),attrs,input.position,PROGRESSION_ROLE_WEIGHTS);
 }else check(input.kind==='bench'||input.kind==='not-selected','invalid match exposure');
 const components=[attendance,...(appearance?[appearance]:[]),...(time?[time]:[])];
 const grossUnits=units(components.reduce((s,c)=>s+c.grossUnits,0));
 const discardedUnits=units(components.reduce((s,c)=>s+c.discardedUnits,0));
 const allocated=Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,units(components.reduce((s,c)=>s+c.allocated[a],0))])));
 return Object.freeze({attendance,appearance,time,grossUnits,discardedUnits,allocated});
}

