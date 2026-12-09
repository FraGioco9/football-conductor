// #1043 — opt-in V28 Sporting Experience arithmetic.
// Trusted fixture inputs only. No official receipt admission or persistence.
import {calculatePositionSuitability} from '../../players-generator-core.mjs';
import {PROGRESSION_ATTRIBUTES,applyAttributeXP} from './attribute-xp.ts';
import {allocateNaturalExperience,allocatePositionExperience,createNaturalAllocationRules,validateProgressionAttributes,type SaturationAllocation} from './position-allocation.ts';
import {createV28Ruleset,v28SeasonBudgets,v28SportingReferenceFactors,V28_ROLE_WEIGHTS,V28_SECONDARY_SHARE_BPS} from './numerical-v28.ts';
import {requirePrivateProgressionContext,type ProgressionContext} from './private-progression-context.ts';
import type {NaturalPlayer} from './natural-development.ts';
import type {StoredProgression} from './private-progression-repository.ts';

export type V28MatchRating=Readonly<{kind:'rated';value:number}|{kind:'unrated'}>;
export type V28MatchExposure=Readonly<
 {kind:'not-selected'}|{kind:'bench'}|
 {kind:'played';position:string;minutes:number;opponentStartingXISuitability:number;rating:V28MatchRating}
>;
const rules=createV28Ruleset();
const roleRules=createNaturalAllocationRules(V28_ROLE_WEIGHTS,V28_SECONDARY_SHARE_BPS);
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
function units(value:number){
 const result=Math.round(value);
 check(Number.isSafeInteger(result)&&result>=0,'unsafe V28 Sporting XP budget');
 return result;
}

/** One position supplied by the future certified match adapter and total
 * played minutes including stoppage/ET (never shootouts). No role-duration
 * splitting, no inferred natural-position fallback, no seasonal cap.
 * The particular selection convention (entry role proposed) belongs to #967.
 * Legitimately unrated is an explicit input, not a missing rating default. */
export function planV28SportingExperience(player:NaturalPlayer,initialSuitability:number,input:V28MatchExposure){
 check(player.careerStatus==='active'&&Number.isSafeInteger(player.playerId)&&player.playerId>0,'ineligible V28 Sporting player');
 validateProgressionAttributes(player.attributes);
 const attrs=player.attributes;
 const reference=v28SeasonBudgets(initialSuitability,player.developmentAptitude,player.age).sporting/25;
 const attendance=allocateNaturalExperience(input.kind==='not-selected'?0:units(reference*.1),attrs,player.primaryPosition,player.secondaryPositions,roleRules);
 let appearance:SaturationAllocation|null=null,time:SaturationAllocation|null=null;
 if(input.kind==='played'){
  check(Number.isFinite(input.minutes)&&input.minutes>0,'invalid played minutes');
  check(input.rating?.kind==='rated'||input.rating?.kind==='unrated','missing or invalid match rating');
  const rating=input.rating.kind==='rated'?input.rating.value:6;
  // Canonical role suitability, with the approved GK 70/30 calibration;
  // clamp only arithmetic boundary noise from validated 1..99 attributes.
  const current=Math.max(1,Math.min(99,calculatePositionSuitability(attrs,player.primaryPosition,'70-30')));
  const factors=v28SportingReferenceFactors(current,input.opponentStartingXISuitability,rating,input.minutes);
  appearance=allocatePositionExperience(units(reference*factors.appearance),attrs,input.position,V28_ROLE_WEIGHTS);
  time=allocatePositionExperience(units(reference*factors.minutes),attrs,input.position,V28_ROLE_WEIGHTS);
 }else check(input.kind==='bench'||input.kind==='not-selected','invalid match exposure');
 const components=[attendance,...(appearance?[appearance]:[]),...(time?[time]:[])];
 const grossUnits=units(components.reduce((s,c)=>s+c.grossUnits,0));
 const discardedUnits=units(components.reduce((s,c)=>s+c.discardedUnits,0));
 const allocated=Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,units(components.reduce((s,c)=>s+c.allocated[a],0))])));
 return Object.freeze({attendance,appearance,time,grossUnits,discardedUnits,allocated});
}

/** Same threshold engine and one frozen snapshot per match. A real match
 * identity, receipt, ordered World Updates and replay protection are required
 * in the future official adapter; deterministic arithmetic alone is not
 * transactional idempotency. */
export async function prepareV28SportingExperience(player:NaturalPlayer,initialSuitability:number,stored:StoredProgression,context:ProgressionContext,input:V28MatchExposure){
 const bound=requirePrivateProgressionContext(context);
 check(bound.rules.version===rules.version&&bound.rules.variationBps===rules.variationBps&&
  bound.rules.referenceThresholds.length===rules.referenceThresholds.length&&
  bound.rules.referenceThresholds.every((t,i)=>t===rules.referenceThresholds[i]),'V28 ruleset mismatch');
 check(stored.state.identity.playerId===player.playerId&&stored.drawKeyVersion===bound.keyVersion&&stored.state.rulesetVersion===rules.version,'V28 Sporting identity mismatch');
 const plan=planV28SportingExperience(player,initialSuitability,input);
 const next=await applyAttributeXP(player.attributes,stored.state,plan.allocated,bound.rules,bound.draw);
 const changes=next.changes.map(c=>({...c,sources:['Sporting Experience'] as const}));
 return {...plan,...next,changes,playerId:player.playerId};
}
